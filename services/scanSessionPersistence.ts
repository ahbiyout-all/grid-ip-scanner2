import { NetworkConfig, ScanResult } from '../types';
import { enumerateCidrIps, parseCidrOrRange } from './cidrUtils';

export type ScanFilterMode = 'all' | 'active' | 'conflict' | 'intruder' | 'soft_trust' | 'alias' | 'l2_mapped';

export interface PersistedScanSessionSnapshot {
  updatedAtMs: number;
  config: NetworkConfig;
  results: Record<string, ScanResult>;
  searchTerm: string;
  filterMode: ScanFilterMode;
  selectedIp: string | null;
  hasStartedScan: boolean;
  showSummary: boolean;
  elapsedTime: number;
  lastScanDurationMs: number;
  lastScanStartedAt: number | null;
  lastScanEndedAt: number | null;
  activeSubnetId?: string | null;
}

export const SCAN_SESSION_STORAGE_KEYS = {
  config: 'grid_saved_config',
  results: 'grid_saved_scan_results',
  searchTerm: 'grid_saved_search_term',
  filterMode: 'grid_saved_filter_mode',
  selectedIp: 'grid_saved_selected_ip',
  hasStarted: 'grid_saved_has_started',
  showSummary: 'grid_saved_show_summary',
  elapsedTime: 'grid_saved_elapsed_time',
  durationMs: 'grid_saved_duration_ms',
  scanStartedAt: 'grid_saved_scan_started_at',
  scanEndedAt: 'grid_saved_scan_ended_at',
  updatedAtMs: 'grid_saved_session_updated_at',
  userConfigSet: 'grid_config_user_set',
} as const;

const VALID_FILTER_MODES = new Set<ScanFilterMode>([
  'all',
  'active',
  'conflict',
  'intruder',
  'soft_trust',
  'alias',
  'l2_mapped',
]);

export function sanitizeFilterMode(raw: unknown): ScanFilterMode {
  if (typeof raw === 'string' && VALID_FILTER_MODES.has(raw as ScanFilterMode)) {
    return raw as ScanFilterMode;
  }
  return 'all';
}

/**
 * Computes the canonical range identity key shared by ref initialization,
 * range-change effects, scheduled scan transitions, and multi-subnet switches.
 */
export function buildGridRangeKey(
  config: Pick<NetworkConfig, 'cidr' | 'subnet' | 'start' | 'end'>
): string {
  const rawTarget = config.cidr || config.subnet || '192.168.0';
  const plan = parseCidrOrRange(rawTarget, config.start, config.end);
  if (!plan) {
    return `${config.subnet}:${config.start}:${config.end}`;
  }
  const hasExplicitCidr =
    Boolean(config.cidr && config.cidr.includes('/')) ||
    String(config.subnet || '').includes('/');
  return `${plan.normalizedCidr}:${plan.prefixLen === 24 && !hasExplicitCidr ? `${config.start}:${config.end}` : 'cidr'}`;
}

export function hasScannedResultsData(results?: Record<string, ScanResult> | null): boolean {
  if (!results || typeof results !== 'object') return false;
  for (const item of Object.values(results)) {
    if (item && (item.status === 'active' || item.status === 'inactive')) {
      return true;
    }
  }
  return false;
}

export function extractProcessedIpsFromResults(results?: Record<string, ScanResult> | null): Set<string> {
  const out = new Set<string>();
  if (!results || typeof results !== 'object') return out;
  for (const [ip, item] of Object.entries(results)) {
    if (item && (item.status === 'active' || item.status === 'inactive')) {
      out.add(ip);
    }
  }
  return out;
}

export const BEACON_SAFE_MAX_BYTES = 58 * 1024;

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return unescape(encodeURIComponent(text)).length;
}

/**
 * Strips redundant 'idle' slots (and normalizes 'scanning') to keep localStorage & HTTP payloads compact.
 * Note: 'inactive' entries are preserved in full mode so processed counts & scanned status survive restore,
 * and can be dropped in activeOnly fallback if browser storage quota or beacon payload limits are tight.
 */
export function compactScanResultsForStorage(
  results: Record<string, ScanResult> | null | undefined,
  options?: { activeOnly?: boolean; stripHeavyMetadata?: boolean; minimalDevice?: boolean }
): Record<string, ScanResult> {
  const compact: Record<string, ScanResult> = {};
  if (!results || typeof results !== 'object') return compact;
  const activeOnly = Boolean(options?.activeOnly);
  const stripHeavy = Boolean(options?.stripHeavyMetadata || options?.minimalDevice);
  const minimalDevice = Boolean(options?.minimalDevice);

  for (const [ip, item] of Object.entries(results)) {
    if (!item || typeof item !== 'object') continue;
    const status = item.status === 'scanning' ? 'idle' : item.status;
    if (activeOnly) {
      if (status !== 'active') continue;
    } else if (status !== 'active' && status !== 'inactive') {
      continue;
    }

    if (status === 'inactive') {
      compact[ip] = item.missCount ? { ip, status: 'inactive', missCount: item.missCount } : { ip, status: 'inactive' };
      continue;
    }

    if (minimalDevice && item.device) {
      compact[ip] = {
        ip,
        status: 'active',
        ...(item.missCount ? { missCount: item.missCount } : {}),
        device: {
          ip: item.device.ip || ip,
          mac: item.device.mac,
          vendor: item.device.vendor,
          realVendor: item.device.realVendor,
          hostname: item.device.hostname,
          latency: item.device.latency,
          deviceCategory: item.device.deviceCategory,
          deviceType: item.device.deviceType,
          isConflict: item.device.isConflict,
          isNewDevice: item.device.isNewDevice,
          switchIp: item.device.switchIp,
          switchName: item.device.switchName,
          switchPort: item.device.switchPort,
          switchVlanId: item.device.switchVlanId,
        },
      };
    } else if (stripHeavy && item.device) {
      const {
        classificationReasons: _omitReasons,
        hostnameSources: _omitHostSources,
        mdnsServices: _omitMdns,
        banners: _omitBanners,
        ...restDevice
      } = item.device as typeof item.device & { mdnsServices?: unknown; banners?: unknown };
      compact[ip] = {
        ip,
        status: 'active',
        ...(item.missCount ? { missCount: item.missCount } : {}),
        device: restDevice,
      };
    } else {
      compact[ip] = {
        ...item,
        ip,
        status: 'active',
      };
    }
  }
  return compact;
}

/**
 * Serializes a UI session snapshot for `/api/ui-session`.
 * When `maxBytes` is set (e.g. `BEACON_SAFE_MAX_BYTES` for Chromium's 64 KiB `sendBeacon`/`keepalive` cap),
 * progressively compacts heavy metadata and inactive slots so unload persistence always succeeds.
 */
export function serializeUiSessionPayload(
  snapshot: PersistedScanSessionSnapshot,
  options?: { maxBytes?: number }
): string {
  const buildJson = (resultsObj: Record<string, ScanResult>) =>
    JSON.stringify({
      updatedAtMs: snapshot.updatedAtMs,
      config: snapshot.config,
      results: resultsObj,
      searchTerm: snapshot.searchTerm,
      filterMode: sanitizeFilterMode(snapshot.filterMode),
      selectedIp: snapshot.selectedIp,
      hasStartedScan: snapshot.hasStartedScan,
      showSummary: snapshot.showSummary,
      elapsedTime: snapshot.elapsedTime,
      lastScanDurationMs: snapshot.lastScanDurationMs,
      lastScanStartedAt: snapshot.lastScanStartedAt,
      lastScanEndedAt: snapshot.lastScanEndedAt,
      activeSubnetId: snapshot.activeSubnetId,
    });

  const maxBytes = options?.maxBytes;
  const fullCompact = compactScanResultsForStorage(snapshot.results);
  const fullJson = buildJson(fullCompact);
  if (!maxBytes || utf8ByteLength(fullJson) <= maxBytes) {
    return fullJson;
  }

  const candidateOpts = [
    { stripHeavyMetadata: true },
    { activeOnly: true },
    { activeOnly: true, stripHeavyMetadata: true },
    { activeOnly: true, minimalDevice: true },
  ];

  let candidateJson = fullJson;
  for (const opts of candidateOpts) {
    candidateJson = buildJson(compactScanResultsForStorage(snapshot.results, opts));
    if (utf8ByteLength(candidateJson) <= maxBytes) {
      return candidateJson;
    }
  }

  // Last-resort cap on active entries so sendBeacon/keepalive never exceeds Chromium's 64 KiB limit
  const minimalMap = compactScanResultsForStorage(snapshot.results, { activeOnly: true, minimalDevice: true });
  const entries = Object.entries(minimalMap);
  let low = 0;
  let high = entries.length;
  let bestJson = buildJson({});
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const sliced = Object.fromEntries(entries.slice(0, mid));
    const json = buildJson(sliced);
    if (utf8ByteLength(json) <= maxBytes) {
      bestJson = json;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return bestJson;
}

/**
 * Reconstructs the full IP grid for `config` and overlays any persisted scanned records.
 */
export function restoreScanResultsForConfig(
  savedResults: Record<string, ScanResult> | null | undefined,
  config: Pick<NetworkConfig, 'cidr' | 'subnet' | 'start' | 'end'>
): Record<string, ScanResult> {
  const plan = parseCidrOrRange(config.cidr || config.subnet, config.start, config.end);
  const restored: Record<string, ScanResult> = {};
  if (plan) {
    for (const ip of enumerateCidrIps(plan)) {
      restored[ip] = { ip, status: 'idle' };
    }
  }

  if (!savedResults || typeof savedResults !== 'object') {
    return restored;
  }

  const hasPlanGrid = Object.keys(restored).length > 0;
  for (const [ip, item] of Object.entries(savedResults)) {
    if (!item || typeof item !== 'object') continue;
    const normalized: ScanResult =
      item.status === 'scanning' ? { ...item, ip, status: 'idle' } : { ...item, ip };
    if (!hasPlanGrid || ip in restored || normalized.status === 'active') {
      restored[ip] = normalized;
    }
  }
  return restored;
}

function getDefaultStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore restricted storage
  }
  return null;
}

export function loadSavedSessionUpdatedAtMs(storage: Storage | null = getDefaultStorage()): number {
  if (!storage) return 0;
  try {
    const raw = Number(storage.getItem(SCAN_SESSION_STORAGE_KEYS.updatedAtMs) || 0);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export function persistScanSessionToLocalStorage(
  snapshot: PersistedScanSessionSnapshot,
  storage: Storage | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SCAN_SESSION_STORAGE_KEYS.config, JSON.stringify(snapshot.config));
    storage.setItem(SCAN_SESSION_STORAGE_KEYS.searchTerm, snapshot.searchTerm ?? '');
    storage.setItem(SCAN_SESSION_STORAGE_KEYS.filterMode, sanitizeFilterMode(snapshot.filterMode));
    if (snapshot.selectedIp) {
      storage.setItem(SCAN_SESSION_STORAGE_KEYS.selectedIp, snapshot.selectedIp);
    } else {
      storage.removeItem(SCAN_SESSION_STORAGE_KEYS.selectedIp);
    }
    storage.setItem(SCAN_SESSION_STORAGE_KEYS.hasStarted, String(Boolean(snapshot.hasStartedScan)));
    storage.setItem(SCAN_SESSION_STORAGE_KEYS.showSummary, String(Boolean(snapshot.showSummary)));
    storage.setItem(SCAN_SESSION_STORAGE_KEYS.elapsedTime, String(Math.max(0, snapshot.elapsedTime || 0)));
    storage.setItem(SCAN_SESSION_STORAGE_KEYS.durationMs, String(Math.max(0, snapshot.lastScanDurationMs || 0)));
    if (snapshot.lastScanStartedAt) {
      storage.setItem(SCAN_SESSION_STORAGE_KEYS.scanStartedAt, String(snapshot.lastScanStartedAt));
    } else {
      storage.removeItem(SCAN_SESSION_STORAGE_KEYS.scanStartedAt);
    }
    if (snapshot.lastScanEndedAt) {
      storage.setItem(SCAN_SESSION_STORAGE_KEYS.scanEndedAt, String(snapshot.lastScanEndedAt));
    } else {
      storage.removeItem(SCAN_SESSION_STORAGE_KEYS.scanEndedAt);
    }
    storage.setItem(
      SCAN_SESSION_STORAGE_KEYS.updatedAtMs,
      String(snapshot.updatedAtMs > 0 ? snapshot.updatedAtMs : Date.now())
    );
    if (snapshot.hasStartedScan || hasScannedResultsData(snapshot.results)) {
      storage.setItem(SCAN_SESSION_STORAGE_KEYS.userConfigSet, 'true');
    }
  } catch {
    // Continue to attempt compact results save
  }

  const compactCandidates = [
    compactScanResultsForStorage(snapshot.results),
    compactScanResultsForStorage(snapshot.results, { activeOnly: true }),
    compactScanResultsForStorage(snapshot.results, { activeOnly: true, stripHeavyMetadata: true }),
  ];

  for (let i = 0; i < compactCandidates.length; i++) {
    const payloadObj = compactCandidates[i];
    if (Object.keys(payloadObj).length === 0) {
      if (snapshot.hasStartedScan) {
        try {
          storage.setItem(SCAN_SESSION_STORAGE_KEYS.results, '{}');
          return true;
        } catch {
          return false;
        }
      }
      return true;
    }
    try {
      storage.setItem(SCAN_SESSION_STORAGE_KEYS.results, JSON.stringify(payloadObj));
      return true;
    } catch {
      if (i === compactCandidates.length - 1) {
        // Last resort: reclaim space from multi-subnet cache and retry active-only payload
        try {
          storage.removeItem('grid_subnet_results_cache_v1');
          storage.setItem(SCAN_SESSION_STORAGE_KEYS.results, JSON.stringify(payloadObj));
          return true;
        } catch {
          return false;
        }
      }
    }
  }
  return false;
}

export function clearSavedScanSessionFromLocalStorage(
  storage: Storage | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(SCAN_SESSION_STORAGE_KEYS.results);
    storage.removeItem(SCAN_SESSION_STORAGE_KEYS.hasStarted);
    storage.removeItem(SCAN_SESSION_STORAGE_KEYS.showSummary);
    storage.removeItem(SCAN_SESSION_STORAGE_KEYS.elapsedTime);
    storage.removeItem(SCAN_SESSION_STORAGE_KEYS.durationMs);
    storage.removeItem(SCAN_SESSION_STORAGE_KEYS.scanStartedAt);
    storage.removeItem(SCAN_SESSION_STORAGE_KEYS.scanEndedAt);
    storage.removeItem(SCAN_SESSION_STORAGE_KEYS.searchTerm);
    storage.removeItem(SCAN_SESSION_STORAGE_KEYS.filterMode);
    storage.removeItem(SCAN_SESSION_STORAGE_KEYS.selectedIp);
    storage.removeItem(SCAN_SESSION_STORAGE_KEYS.updatedAtMs);
  } catch {
    // ignore storage errors
  }
}
