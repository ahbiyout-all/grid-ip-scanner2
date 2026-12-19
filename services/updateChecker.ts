/**
 * Grid IP Scanner2 - Real-Time GitHub Releases Auto-Update Engine
 * Developer: AhBiYout | GitHub Name / Namespace: AhBiYout-all | Repository: grid-ip-scanner2
 * 
 * Automatically queries official GitHub Releases API, performs Semantic Version
 * comparison, and resolves download URLs for Windows (.exe / Setup.exe),
 * Android (.apk), and Mobile Web/PWA bundles.
 */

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

export const CURRENT_APP_VERSION = '2.11.0';
export const GITHUB_REPO_OWNER = 'AhBiYout-all';
export const GITHUB_REPO_NAME = 'grid-ip-scanner2';
export const GITHUB_API_URL = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;

/**
 * Compare two Semantic Versions: returns 1 if v1 > v2, -1 if v1 < v2, 0 if equal
 */
export function compareSemVer(v1: string, v2: string): number {
  const clean1 = v1.replace(/^v/i, '').trim();
  const clean2 = v2.replace(/^v/i, '').trim();

  const parts1 = clean1.split('.').map(p => parseInt(p, 10) || 0);
  const parts2 = clean2.split('.').map(p => parseInt(p, 10) || 0);

  const len = Math.max(parts1.length, parts2.length);
  for (let i = 0; i < len; i++) {
    const num1 = parts1[i] || 0;
    const num2 = parts2[i] || 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }
  return 0;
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
    const lastCheck = localStorage.getItem(lastCheckKey);
    const cached = localStorage.getItem(cacheKey);
    if (lastCheck && cached) {
      const elapsed = Date.now() - parseInt(lastCheck, 10);
      if (elapsed < THROTTLE_MS) {
        try {
          const parsed: UpdateInfo = JSON.parse(cached);
          const hasUpdate = compareSemVer(parsed.latestVersion, CURRENT_APP_VERSION) > 0;
          return {
            hasUpdate,
            updateInfo: {
              ...parsed,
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
        } catch (e) {
          // ignore cache error and re-fetch
        }
      }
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

    if (!response.ok) {
      throw new Error(`GitHub API 응답 오류 (${response.status}: ${response.statusText})`);
    }

    const data = await response.json();
    const latestTag = (data.tag_name || '').replace(/^v/i, '').trim();
    const hasUpdate = compareSemVer(latestTag, CURRENT_APP_VERSION) > 0;

    const assets: ReleaseAsset[] = (data.assets || [])
      .map((a: any) => ({
        name: String(a.name || ''),
        size: Number(a.size || 0),
        downloadUrl: sanitizeGitHubUrl(a.browser_download_url, ''),
        contentType: String(a.content_type || ''),
        type: categorizeAsset(String(a.name || ''))
      }))
      .filter((a: ReleaseAsset) => a.downloadUrl !== '');

    const portableExe = assets.find(a => a.type === 'portable_exe');
    const installerExe = assets.find(a => a.type === 'installer_exe');
    const androidApk = assets.find(a => a.type === 'android_apk');
    const pwaZip = assets.find(a => a.type === 'pwa_zip');

    const updateInfo: UpdateInfo = {
      currentVersion: CURRENT_APP_VERSION,
      latestVersion: latestTag || CURRENT_APP_VERSION,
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

    localStorage.setItem(lastCheckKey, Date.now().toString());
    localStorage.setItem(cacheKey, JSON.stringify(updateInfo));

    return { hasUpdate, updateInfo };
  } catch (err: any) {
    console.warn('⚠️ GitHub Update Check failed:', err.message);
    return {
      hasUpdate: false,
      updateInfo: null,
      error: err.name === 'AbortError' ? '네트워크 요청 시간 초과' : err.message
    };
  }
}

export interface InAppQuietUpdateResult {
  started: boolean;
  fallbackToDownload: boolean;
  message: string;
}

/**
 * Trigger in-app quiet Windows Setup upgrade via local Go backend (/api/update/install).
 * Falls back gracefully to normal browser download when running outside Windows desktop host.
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
      response = await fetch('/api/update/install', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          downloadUrl: downloadUrl || '',
          version: version || '',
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
      };
    }

    if (response.status === 404 || response.status === 405 || response.status === 501 || data?.unsupported) {
      return {
        started: false,
        fallbackToDownload: true,
        message: String(data?.error || 'Direct installer launch unavailable in browser mode'),
      };
    }

    return {
      started: false,
      fallbackToDownload: true,
      message: String(data?.error || `HTTP ${response.status}`),
    };
  } catch (err: any) {
    return {
      started: false,
      fallbackToDownload: true,
      message: err?.message || 'Unable to reach local updater backend',
    };
  }
}

