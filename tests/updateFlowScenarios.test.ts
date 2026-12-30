import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  compareSemVer,
  checkGitHubRelease,
  triggerInAppSilentUpdate,
  normalizeReleaseVersion,
  buildGitHubReleaseAssetUrl,
  CURRENT_APP_VERSION,
} from '../services/updateChecker';
import { setAutoDetectedEngineBaseUrl } from '../services/apiConfig';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(String(key), String(value));
    },
  };
}

// Phase 1 Scenarios (US-1 .. US-5): Core In-App Update Client & Version Flow
test('Scenario US-1: triggerInAppSilentUpdate succeeds when Windows Go backend starts quiet /AUTOUPDATE upgrade', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedMethod = '';
  let capturedBody: Record<string, any> = {};

  globalThis.fetch = (async (input: any, init?: any) => {
    capturedUrl = String(input);
    capturedMethod = String(init?.method || 'GET');
    capturedBody = JSON.parse(String(init?.body || '{}'));
    return new Response(
      JSON.stringify({
        success: true,
        status: 'launching_quiet_update',
        message: '기존 앱을 종료하고 조용한 업데이트 설치를 시작합니다.',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const res = await triggerInAppSilentUpdate(
      'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.11.0/Grid_IP_Scanner2_v2.11.0_Setup.exe',
      '2.11.0'
    );
    assert.equal(capturedUrl, '/api/update/install');
    assert.equal(capturedMethod, 'POST');
    assert.equal(capturedBody.version, '2.11.0');
    assert.equal(res.started, true);
    assert.equal(res.fallbackToDownload, false);
    assert.match(res.message, /조용한 업데이트/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Scenario US-2: triggerInAppSilentUpdate falls back to browser download on non-Windows 501 or missing route 404', async () => {
  const originalFetch = globalThis.fetch;

  for (const status of [501, 404, 405]) {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          success: false,
          unsupported: status === 501,
          error: `Status ${status}`,
        }),
        { status, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    try {
      const res = await triggerInAppSilentUpdate(
        'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.11.0/Grid_IP_Scanner2_v2.11.0_Setup.exe',
        '2.11.0'
      );
      assert.equal(res.started, false);
      assert.equal(res.fallbackToDownload, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
});

test('Scenario US-3: triggerInAppSilentUpdate handles offline/network exception without throwing', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('ECONNREFUSED');
  }) as typeof fetch;

  try {
    const res = await triggerInAppSilentUpdate('https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.11.0/Grid_IP_Scanner2_v2.11.0_Setup.exe', '2.11.0');
    assert.equal(res.started, false);
    assert.equal(res.fallbackToDownload, true);
    assert.match(res.message, /ECONNREFUSED/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Scenario US-4: compareSemVer handles major/minor/patch and v-prefix comparisons accurately', () => {
  assert.equal(compareSemVer('v2.11.0', '2.10.9'), 1);
  assert.equal(compareSemVer('2.10.9', 'v2.10.9'), 0);
  assert.equal(compareSemVer('2.9.99', '2.10.0'), -1);
  assert.equal(compareSemVer('3.0', '2.99.99'), 1);
});

test('Scenario US-5: checkGitHubRelease categorizes Setup.exe vs Portable.exe vs APK and filters untrusted asset hosts', async () => {
  const originalFetch = globalThis.fetch;
  const prevStorage = (globalThis as any).localStorage;
  (globalThis as any).localStorage = createMemoryStorage();

  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        tag_name: 'v9.9.9',
        name: 'Release v9.9.9',
        body: '- Added quiet update',
        published_at: '2026-12-17T00:00:00Z',
        html_url: 'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/tag/v9.9.9',
        assets: [
          {
            name: 'Grid_IP_Scanner2_v9.9.9_Setup.exe',
            size: 12000000,
            browser_download_url: 'https://release-assets.githubusercontent.com/trusted/Grid_IP_Scanner2_v9.9.9_Setup.exe',
            content_type: 'application/octet-stream',
          },
          {
            name: 'Grid_IP_Scanner2_v9.9.9_Portable.exe',
            size: 11000000,
            browser_download_url: 'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v9.9.9/Grid_IP_Scanner2_v9.9.9_Portable.exe',
            content_type: 'application/octet-stream',
          },
          {
            name: 'Evil_Spoof_Setup.exe',
            size: 100,
            browser_download_url: 'https://malicious.attacker.example/Evil_Setup.exe',
            content_type: 'application/octet-stream',
          },
          {
            name: 'Grid_IP_Scanner2_v9.9.9.apk',
            size: 8000000,
            browser_download_url: 'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v9.9.9/Grid_IP_Scanner2_v9.9.9.apk',
            content_type: 'application/vnd.android.package-archive',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  try {
    const res = await checkGitHubRelease(true);
    assert.equal(res.hasUpdate, compareSemVer('9.9.9', CURRENT_APP_VERSION) > 0);
    assert.ok(res.updateInfo);
    assert.equal(
      res.updateInfo!.installerExeUrl,
      'https://release-assets.githubusercontent.com/trusted/Grid_IP_Scanner2_v9.9.9_Setup.exe'
    );
    assert.equal(
      res.updateInfo!.portableExeUrl,
      'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v9.9.9/Grid_IP_Scanner2_v9.9.9_Portable.exe'
    );
    assert.equal(
      res.updateInfo!.androidApkUrl,
      'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v9.9.9/Grid_IP_Scanner2_v9.9.9.apk'
    );
    assert.equal(
      res.updateInfo!.assets.some((a) => a.name === 'Evil_Spoof_Setup.exe'),
      false
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (prevStorage === undefined) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = prevStorage;
    }
  }
});

// Phase 2 Expanded Scenarios (US-6 .. US-8): Edge Cases, Tampered Cache Sanitization & Error Recovery
test('Scenario US-6: checkGitHubRelease sanitizes cached asset URLs within TTL and handles 404 gracefully', async () => {
  const originalFetch = globalThis.fetch;
  const prevStorage = (globalThis as any).localStorage;
  const storage = createMemoryStorage();
  (globalThis as any).localStorage = storage;

  // Populate tampered localStorage cache within 1-hour throttle window
  storage.setItem('grid_update_last_check', String(Date.now()));
  storage.setItem(
    'grid_update_cache',
    JSON.stringify({
      currentVersion: '2.10.0',
      latestVersion: '9.9.9',
      hasUpdate: true,
      releaseTitle: 'Tampered',
      releaseNotes: '',
      publishedAt: '2026-12-17T00:00:00Z',
      htmlUrl: 'javascript:alert(1)',
      installerExeUrl: 'https://evil.example.org/Trojan_Setup.exe',
      portableExeUrl: 'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v9.9.9/Portable.exe',
      assets: [
        {
          name: 'Trojan_Setup.exe',
          size: 10,
          downloadUrl: 'https://evil.example.org/Trojan_Setup.exe',
          contentType: 'application/octet-stream',
          type: 'installer_exe',
        },
      ],
    })
  );

  try {
    const cachedRes = await checkGitHubRelease(false);
    assert.ok(cachedRes.updateInfo);
    assert.equal(cachedRes.updateInfo!.installerExeUrl, undefined);
    assert.equal(cachedRes.updateInfo!.assets.length, 0);
    assert.match(cachedRes.updateInfo!.htmlUrl, /^https:\/\/github\.com\//);
    assert.ok(cachedRes.updateInfo!.portableExeUrl?.startsWith('https://github.com/'));

    // Also test manual check when GitHub returns 404 (no published releases yet)
    globalThis.fetch = (async () => new Response('Not Found', { status: 404 })) as typeof fetch;
    const missingRes = await checkGitHubRelease(true);
    assert.equal(missingRes.hasUpdate, false);
    assert.equal(missingRes.updateInfo?.latestVersion, CURRENT_APP_VERSION);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevStorage === undefined) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = prevStorage;
    }
  }
});

test('Scenario US-7: triggerInAppSilentUpdate surfaces real backend errors (400/500/502) without false download fallback', async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ success: false, error: 'Downloaded asset is not a valid Windows executable' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const badGatewayRes = await triggerInAppSilentUpdate('https://github.com/.../Setup.exe', '2.11.0');
    assert.equal(badGatewayRes.started, false);
    assert.equal(badGatewayRes.fallbackToDownload, false);
    assert.equal(badGatewayRes.httpStatus, 502);
    assert.match(badGatewayRes.message, /not a valid Windows executable/);

    globalThis.fetch = (async () => new Response('<html>500</html>', { status: 500 })) as typeof fetch;
    const emptyBodyRes = await triggerInAppSilentUpdate('', '2.11.0');
    assert.equal(emptyBodyRes.started, false);
    assert.equal(emptyBodyRes.fallbackToDownload, false);
    assert.equal(emptyBodyRes.httpStatus, 500);
    assert.equal(emptyBodyRes.message, 'HTTP 500');

    globalThis.fetch = (async () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    }) as typeof fetch;
    const abortRes = await triggerInAppSilentUpdate('', '2.11.0');
    assert.equal(abortRes.started, false);
    assert.equal(abortRes.fallbackToDownload, false);
    assert.match(abortRes.message, /시간이?\s*초과/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Scenario US-8: checkGitHubRelease resolves Pro/Commercial Setup installer asset correctly', async () => {
  const originalFetch = globalThis.fetch;
  const prevStorage = (globalThis as any).localStorage;
  (globalThis as any).localStorage = createMemoryStorage();

  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        tag_name: 'v2.11.0',
        name: 'Pro v2.11.0',
        body: 'Commercial release',
        published_at: '2026-12-17T00:00:00Z',
        html_url: 'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/tag/v2.11.0',
        assets: [
          {
            name: 'Grid_IP_Scanner2_Pro_v2.11.0_Setup.exe',
            size: 14500000,
            browser_download_url:
              'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.11.0/Grid_IP_Scanner2_Pro_v2.11.0_Setup.exe',
            content_type: 'application/octet-stream',
          },
        ],
      }),
      { status: 200 }
    )) as typeof fetch;

  try {
    const res = await checkGitHubRelease(true);
    assert.equal(
      res.updateInfo?.installerExeUrl,
      'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.11.0/Grid_IP_Scanner2_Pro_v2.11.0_Setup.exe'
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (prevStorage === undefined) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = prevStorage;
    }
  }
});

test('Scenario US-9: UpdateModal and all modal components declare React hooks before early return guards', () => {
  const rootDir = process.cwd();
  const dirs = [
    path.join(rootDir, 'components'),
    path.join(rootDir, 'commercial', 'frontend', 'components'),
  ];
  const hookRe = /\buse(State|Effect|Memo|Callback|Ref|LayoutEffect|Reducer|Context|Id)\s*(<[^>]*>)?\s*\(/;
  const violations: string[] = [];

  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir)) {
      if (!entry.endsWith('.tsx')) continue;
      const fullPath = path.join(dir, entry);
      const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
      let earlyReturnLine = -1;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;
        if (earlyReturnLine === -1 && /^if\s*\([^)]*!isOpen[^)]*\)\s*return\s+null;/.test(trimmed)) {
          earlyReturnLine = i + 1;
          continue;
        }
        if (earlyReturnLine !== -1 && hookRe.test(trimmed)) {
          violations.push(`${entry}:${i + 1} (after early return at :${earlyReturnLine}): ${trimmed}`);
        }
      }
    }
  }

  assert.deepEqual(violations, []);
});

test('Scenario US-10: compareSemVer orders prerelease and build metadata according to SemVer 2.0.0', () => {
  assert.equal(compareSemVer('2.20.0-beta.1', '2.20.0'), -1);
  assert.equal(compareSemVer('2.20.0', '2.20.0-rc.1'), 1);
  assert.equal(compareSemVer('2.20.0-alpha.2', '2.20.0-alpha.10'), -1);
  assert.equal(compareSemVer('2.20.0-1', '2.20.0-alpha'), -1);
  assert.equal(compareSemVer('v2.20.0+build.123', '2.20.0'), 0);
  assert.equal(normalizeReleaseVersion('vv2.20.0'), '2.20.0');
  assert.equal(
    buildGitHubReleaseAssetUrl('v2.20.0', 'Grid_IP_Scanner2_v2.20.0_Setup.exe'),
    'https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.20.0/Grid_IP_Scanner2_v2.20.0_Setup.exe'
  );
});

test('Scenario US-11: checkGitHubRelease reports clear rate-limit and invalid tag errors without false up-to-date result', async () => {
  const originalFetch = globalThis.fetch;
  const prevStorage = (globalThis as any).localStorage;
  (globalThis as any).localStorage = createMemoryStorage();

  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
        status: 403,
        headers: {
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 1800),
        },
      })) as typeof fetch;

    const rateLimited = await checkGitHubRelease(true);
    assert.equal(rateLimited.hasUpdate, false);
    assert.equal(rateLimited.updateInfo, null);
    assert.match(String(rateLimited.error || ''), /요청 한도/);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ tag_name: '', assets: [] }), { status: 200 })) as typeof fetch;

    const emptyTag = await checkGitHubRelease(true);
    assert.equal(emptyTag.hasUpdate, false);
    assert.equal(emptyTag.updateInfo, null);
    assert.match(String(emptyTag.error || ''), /버전 태그/);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevStorage === undefined) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = prevStorage;
    }
  }
});

test('Scenario US-12: triggerInAppSilentUpdate resolves API base URL via apiConfig for Electron / custom-port hosts', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedVersion = '';

  setAutoDetectedEngineBaseUrl('http://127.0.0.1:3031');
  globalThis.fetch = (async (input: any, init?: any) => {
    capturedUrl = String(input);
    capturedVersion = JSON.parse(String(init?.body || '{}')).version;
    return new Response(JSON.stringify({ success: true, message: 'started' }), { status: 200 });
  }) as typeof fetch;

  try {
    const res = await triggerInAppSilentUpdate('', 'v2.21.0');
    assert.equal(capturedUrl, 'http://127.0.0.1:3031/api/update/install');
    assert.equal(capturedVersion, '2.21.0');
    assert.equal(res.started, true);
  } finally {
    setAutoDetectedEngineBaseUrl(null);
    globalThis.fetch = originalFetch;
  }
});

test('Scenario US-13: installer scripts avoid blind pre-sweep taskkill /T during /AUTOUPDATE and auto-update.bat enforces TLS 1.2 & non-downgrade', () => {
  const rootDir = process.cwd();
  const iss = fs.readFileSync(path.join(rootDir, 'installer', 'Grid_IP_Scanner2_Dedicated_Setup.iss'), 'utf8');
  assert.doesNotMatch(iss, /Exec\('taskkill\.exe',\s*'\/F \/T \/IM Grid_IP_Scanner2\.exe'/);
  assert.match(iss, /\$protectedPids/);
  assert.match(iss, /taskkill\.exe \/F \/PID \$procId/);

  const setupGo = fs.readFileSync(path.join(rootDir, 'installer', 'setup_builder.go'), 'utf8');
  assert.doesNotMatch(setupGo, /execHidden\("taskkill\.exe",\s*"\/F",\s*"\/T",\s*"\/IM",\s*exeName\)/);
  assert.match(setupGo, /\$protectedPids/);
  assert.match(setupGo, /taskkill\.exe \/F \/PID \$procId/);

  const bat = fs.readFileSync(path.join(rootDir, 'scripts', 'auto-update.bat'), 'utf8');
  assert.match(bat, /SecurityProtocolType\]::Tls12/);
  assert.match(bat, /-UseBasicParsing/);
  assert.match(bat, /%~dp0\.\.\\package\.json/);
  assert.match(bat, /Downgrade skipped/);
  assert.match(bat, /set LOCAL_VER=\d+\.\d+\.\d+/i);
});
