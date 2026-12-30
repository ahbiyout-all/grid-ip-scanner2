/**
 * Grid IP Scanner2 - Real-Time GitHub Releases Auto-Update Engine
 * Developer: AhBiYout | GitHub Name / Namespace: AhBiYout-all | Repository: grid-ip-scanner2
 * 
 * Automatically queries official GitHub Releases API, performs Semantic Version
 * comparison, and resolves download URLs for Windows (.exe / Setup.exe),
 * Android (.apk), and Mobile Web/PWA bundles.
 */

import { getApiUrl } from './apiConfig';

export interface ReleaseAsset {
  name: string;
  size: number;
  downloadUrl: string;
  contentType: string;
  type: 'portable_exe' | 'installer_exe' | 'android_apk' | 'pwa_zip' | 'other';
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseTitle: string;
  releaseNotes: string;
  publishedAt: string;
  htmlUrl: string;
  assets: ReleaseAsset[];
  portableExeUrl?: string;
  installerExeUrl?: string;
  androidApkUrl?: string;
  pwaZipUrl?: string;
}

export const CURRENT_APP_VERSION = '2.20.3';
export const GITHUB_REPO_OWNER = 'AhBiYout-all';
export const GITHUB_REPO_NAME = 'grid-ip-scanner2';
export const GITHUB_API_URL = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;

interface ParsedSemVer {
  core: number[];
  prerelease: string[];
}

function parseSemVer(raw: string): ParsedSemVer {
  const withoutPrefix = String(raw || '').trim().replace(/^v+/i, '');
  const withoutBuild = withoutPrefix.split('+')[0] || '';
  const dashIdx = withoutBuild.indexOf('-');
  const corePart = dashIdx >= 0 ? withoutBuild.slice(0, dashIdx) : withoutBuild;
  const prePart = dashIdx >= 0 ? withoutBuild.slice(dashIdx + 1) : '';
  const core = corePart
    .split('.')
    .map((p) => {
      const m = p.match(/^\d+/);
      return m ? parseInt(m[0], 10) : 0;
    });
  const prerelease = prePart
    ? prePart.split('.').map((s) => s.trim()).filter(Boolean)
    : [];
  return { core, prerelease };
}

/**
 * Compare two Semantic Versions: returns 1 if v1 > v2, -1 if v1 < v2, 0 if equal.
 * Supports v-prefixes, build metadata (+...), and prerelease identifiers (-alpha.1 < -beta < stable).
 */
export function compareSemVer(v1: string, v2: string): number {
  const a = parseSemVer(v1);
  const b = parseSemVer(v2);

  const len = Math.max(a.core.length, b.core.length);
  for (let i = 0; i < len; i++) {
    const num1 = a.core[i] || 0;
    const num2 = b.core[i] || 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }

  // Stable release has higher precedence than prerelease of the same core version
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;

  const preLen = Math.max(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < preLen; i++) {
    if (i >= a.prerelease.length) return -1;
    if (i >= b.prerelease.length) return 1;
    const id1 = a.prerelease[i];
    const id2 = b.prerelease[i];
    if (id1 === id2) continue;
    const isNum1 = /^\d+$/.test(id1);
    const isNum2 = /^\d+$/.test(id2);
    if (isNum1 && isNum2) {
      const n1 = parseInt(id1, 10);
      const n2 = parseInt(id2, 10);
      if (n1 !== n2) return n1 > n2 ? 1 : -1;
    } else if (isNum1 !== isNum2) {
      // SemVer 2.0.0: numeric identifiers always have lower precedence than non-numeric
      return isNum1 ? -1 : 1;
    } else {
      return id1 > id2 ? 1 : -1;
    }
  }
  return 0;
}

/**
 * Normalize a release tag string (strip leading v/V prefixes and whitespace).
 */
export function normalizeReleaseVersion(rawTag: string | undefined | null): string {
  return String(rawTag || '').trim().replace(/^v+/i, '').trim();
}

/**
 * Build a trusted GitHub Releases asset download URL for fallback links.
 */
export function buildGitHubReleaseAssetUrl(version: string, filename: string): string {
  const cleanVer = normalizeReleaseVersion(version) || CURRENT_APP_VERSION;
  return `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/download/v${cleanVer}/${filename}`;
}

/**
 * Categorize GitHub release asset by filename
 */
function categorizeAsset(filename: string): ReleaseAsset['type'] {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.apk')) return 'android_apk';
  if (lower.includes('setup') && lower.endsWith('.exe')) return 'installer_exe';
  if (lower.endsWith('.exe')) return 'portable_exe';
  if ((lower.includes('mobile') || lower.includes('pwa')) && (lower.endsWith('.zip') || lower.endsWith('.tar.gz'))) {
    return 'pwa_zip';
  }
  return 'other';
}

function sanitizeGitHubUrl(rawUrl: unknown, fallback: string): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return fallback;
  try {
    const parsed = new URL(rawUrl.trim());
    const allowedHosts = new Set([
      'github.com',
      'objects.githubusercontent.com',
      'release-assets.githubusercontent.com',
      'codeload.github.com',
    ]);
    if (parsed.protocol === 'https:' && allowedHosts.has(parsed.hostname.toLowerCase())) {
      return parsed.toString();
    }
  } catch {
    // fallback below
  }
  return fallback;
}

/**
 * Check GitHub Releases for newer version
 * @param manual If true, ignores cache and forces API request
 */
export async function checkGitHubRelease(manual: boolean = false): Promise<{
  hasUpdate: boolean;
  updateInfo: UpdateInfo | null;
  error?: string;
}> {
  const cacheKey = 'grid_update_cache';
  const lastCheckKey = 'grid_update_last_check';
  const THROTTLE_MS = 1000 * 60 * 60; // 1 hour throttle for automatic background checks
  const defaultReleasesUrl = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`;

  // Background throttle check (avoid GitHub 60 req/hr anonymous rate limit)
  if (!manual) {
    try {
      const lastCheck = typeof localStorage !== 'undefined' ? localStorage.getItem(lastCheckKey) : null;
      const cached = typeof localStorage !== 'undefined' ? localStorage.getItem(cacheKey) : null;
      if (lastCheck && cached) {
        const elapsed = Date.now() - parseInt(lastCheck, 10);
        if (elapsed >= 0 && elapsed < THROTTLE_MS) {
          const parsed: UpdateInfo = JSON.parse(cached);
          if (parsed && typeof parsed.latestVersion === 'string' && parsed.latestVersion.trim()) {
            const normalizedLatest = normalizeReleaseVersion(parsed.latestVersion);
            const hasUpdate = compareSemVer(normalizedLatest, CURRENT_APP_VERSION) > 0;
            return {
              hasUpdate,
              updateInfo: {
                ...parsed,
                latestVersion: normalizedLatest,
                hasUpdate,
                currentVersion: CURRENT_APP_VERSION,
                htmlUrl: sanitizeGitHubUrl(parsed.htmlUrl, defaultReleasesUrl),
                assets: Array.isArray(parsed.assets)
                  ? parsed.assets
                      .map((a) => ({
                        ...a,
                        downloadUrl: sanitizeGitHubUrl(a?.downloadUrl, ''),
                      }))
                      .filter((a) => a.downloadUrl !== '')
                  : [],
                portableExeUrl: parsed.portableExeUrl ? sanitizeGitHubUrl(parsed.portableExeUrl, '') || undefined : undefined,
                installerExeUrl: parsed.installerExeUrl ? sanitizeGitHubUrl(parsed.installerExeUrl, '') || undefined : undefined,
                androidApkUrl: parsed.androidApkUrl ? sanitizeGitHubUrl(parsed.androidApkUrl, '') || undefined : undefined,
                pwaZipUrl: parsed.pwaZipUrl ? sanitizeGitHubUrl(parsed.pwaZipUrl, '') || undefined : undefined,
              },
            };
          }
        }
      }
    } catch {
      // ignore storage/cache errors and re-fetch
    }
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    let response: Response;
    try {
      response = await fetch(GITHUB_API_URL, {
        signal: controller.signal,
        headers: {
          'Accept': 'application/vnd.github.v3+json'
        }
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (response.status === 404) {
      // Repository has no releases yet
      return {
        hasUpdate: false,
        updateInfo: {
          currentVersion: CURRENT_APP_VERSION,
          latestVersion: CURRENT_APP_VERSION,
          hasUpdate: false,
          releaseTitle: `Grid IP Scanner2 v${CURRENT_APP_VERSION} (최신 버전)`,
          releaseNotes: '현재 사용 중인 버전이 최신 공식 빌드입니다.',
          publishedAt: new Date().toISOString(),
          htmlUrl: defaultReleasesUrl,
          assets: []
        }
      };
    }

    if (response.status === 403 || response.status === 429) {
      const remaining = response.headers?.get?.('x-ratelimit-remaining');
      const resetRaw = response.headers?.get?.('x-ratelimit-reset');
      if (response.status === 429 || remaining === '0') {
        let resetHint = '';
        const resetEpoch = resetRaw ? parseInt(resetRaw, 10) : NaN;
        if (Number.isFinite(resetEpoch) && resetEpoch > 0) {
          const resetDate = new Date(resetEpoch * 1000);
          resetHint = ` (${resetDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} 이후 재시도)`;
        }
        throw new Error(`GitHub API 요청 한도를 초과했습니다${resetHint}.`);
      }
    }

    if (!response.ok) {
      const statusDetail = response.statusText ? `: ${response.statusText}` : '';
      throw new Error(`GitHub API 응답 오류 (${response.status}${statusDetail})`);
    }

    const data = await response.json();
    const latestTag = normalizeReleaseVersion(data?.tag_name);
    if (!latestTag || !/^\d+\.\d+/.test(latestTag)) {
      throw new Error('유효한 릴리즈 버전 태그를 확인하지 못했습니다.');
    }
    const hasUpdate = compareSemVer(latestTag, CURRENT_APP_VERSION) > 0;

    const assets: ReleaseAsset[] = (Array.isArray(data?.assets) ? data.assets : [])
      .map((a: any) => ({
        name: String(a?.name || ''),
        size: Number(a?.size || 0),
        downloadUrl: sanitizeGitHubUrl(a?.browser_download_url, ''),
        contentType: String(a?.content_type || ''),
        type: categorizeAsset(String(a?.name || ''))
      }))
      .filter((a: ReleaseAsset) => a.downloadUrl !== '');

    const portableExe = assets.find(a => a.type === 'portable_exe');
    const installerExe = assets.find(a => a.type === 'installer_exe');
    const androidApk = assets.find(a => a.type === 'android_apk');
    const pwaZip = assets.find(a => a.type === 'pwa_zip');

    const updateInfo: UpdateInfo = {
      currentVersion: CURRENT_APP_VERSION,
      latestVersion: latestTag,
      hasUpdate,
      releaseTitle: data.name || `Grid IP Scanner2 v${latestTag}`,
      releaseNotes: data.body || '릴리즈 변경 내역이 제공되지 않았습니다.',
      publishedAt: data.published_at || new Date().toISOString(),
      htmlUrl: sanitizeGitHubUrl(data.html_url, defaultReleasesUrl),
      assets,
      portableExeUrl: portableExe?.downloadUrl,
      installerExeUrl: installerExe?.downloadUrl,
      androidApkUrl: androidApk?.downloadUrl,
      pwaZipUrl: pwaZip?.downloadUrl
    };

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(lastCheckKey, Date.now().toString());
        localStorage.setItem(cacheKey, JSON.stringify(updateInfo));
      }
    } catch {
      // ignore storage quota/security errors
    }

    return { hasUpdate, updateInfo };
  } catch (err: any) {
    console.warn('⚠️ GitHub Update Check failed:', err?.message || err);
    return {
      hasUpdate: false,
      updateInfo: null,
      error: err?.name === 'AbortError' ? '네트워크 요청 시간 초과' : (err?.message || '알 수 없는 오류')
    };
  }
}

export interface InAppQuietUpdateResult {
  started: boolean;
  fallbackToDownload: boolean;
  message: string;
  httpStatus?: number;
}

/**
 * Trigger in-app quiet Windows Setup upgrade via local Go backend (/api/update/install).
 * Falls back gracefully to normal browser download only when running outside a Windows desktop host
 * or when the local updater route is unreachable. Real backend errors (400/500/502) are surfaced cleanly.
 */
export async function triggerInAppSilentUpdate(
  downloadUrl?: string,
  version?: string
): Promise<InAppQuietUpdateResult> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 180000);
    let response: Response;
    try {
      response = await fetch(getApiUrl('/api/update/install'), {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          downloadUrl: downloadUrl || '',
          version: normalizeReleaseVersion(version),
        }),
      });
    } finally {
      clearTimeout(timeoutId);
    }

    const data = await response.json().catch(() => ({} as Record<string, any>));
    if (response.ok && data?.success) {
      return {
        started: true,
        fallbackToDownload: false,
        message: String(data.message || '조용한 업데이트를 시작합니다.'),
        httpStatus: response.status,
      };
    }

    if (response.status === 404 || response.status === 405 || response.status === 501 || data?.unsupported) {
      return {
        started: false,
        fallbackToDownload: true,
        message: String(data?.error || 'Direct installer launch unavailable in browser mode'),
        httpStatus: response.status,
      };
    }

    // Real desktop backend errors (400 invalid URL, 500 launcher/UAC failure, 502 download/PE failure)
    // must be surfaced directly instead of falsely claiming browser download succeeded.
    return {
      started: false,
      fallbackToDownload: false,
      message: String(data?.error || `HTTP ${response.status}`),
      httpStatus: response.status,
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return {
        started: false,
        fallbackToDownload: false,
        message: '자동 업데이트 다운로드 시간이 초과되었습니다. 네트워크 상태를 확인하거나 수동 다운로드를 이용해 주세요.',
      };
    }
    return {
      started: false,
      fallbackToDownload: true,
      message: err?.message || 'Unable to reach local updater backend',
    };
  }
}

