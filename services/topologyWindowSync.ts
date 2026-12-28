import {
  BatchQueueActionType,
  DeviceAlias,
  LicenseInfo,
  LocalAttachmentInfo,
  NetworkConfig,
  RemoteActionType,
  ResolvedFeatureGates,
  ScanResult,
  SnmpL2MappingResult,
  TopologyTraceResult,
  UnmanagedHubPlacement,
} from '../types';
import { ConflictInfo } from './conflictDetector';
import { getApiUrl, isMobileDeviceBrowser, safeTimeout } from './apiConfig';
import type { SnmpBandwidthThresholds, SnmpPortTrafficRate } from './snmpPollScheduler';
import type {
  SnmpBandwidthBreachEvent,
  SnmpLinkFlapEvent,
  SnmpMacMoveEvent,
  SnmpPortErrorRate,
  SnmpPortHealthEvent,
} from './snmpTrafficMonitor';
import type { SnmpDeviceHistoryRecord } from './snmpHistoryStore';
import type { DeviceLatencySample, TelemetryWarningThresholds } from './deviceTelemetryUtils';

export const TOPOLOGY_SYNC_CHANNEL_NAME = 'grid_ip_scanner2_topology_sync_v1';
export const TOPOLOGY_SNAPSHOT_STORAGE_KEY = 'grid_topology_window_snapshot_v1';

export type TopologyWindowTheme = 'dark' | 'gray' | 'white' | 'beige';
export type TopologyWindowLang = 'ko' | 'en';

export interface TopologySyncSnapshot {
  sessionId?: string;
  version: number;
  updatedAt: number;
  config: NetworkConfig;
  results: Record<string, ScanResult>;
  detectedConflictsEntries: Array<[string, ConflictInfo]>;
  detectedIntruders: Array<{ ip: string; device?: any }>;
  softTrustedDevices: Array<{ ip: string; similarityScore?: number }>;
  aliases: Record<string, DeviceAlias>;
  localIpInfo?: { ip: string; subnet: string; computerName?: string } | null;
  localMacs?: string[];
  localAttachment?: LocalAttachmentInfo | null;
  vlanTag?: string;
  explicitGatewayIp?: string;
  selectedIp: string | null;
  selectedBatchIps?: string[];
  activeTrace?: TopologyTraceResult | null;
  snmpL2Map?: SnmpL2MappingResult | null;
  portTrafficRates?: Record<string, SnmpPortTrafficRate>;
  bwThresholds?: SnmpBandwidthThresholds;
  portErrorRates?: Record<string, SnmpPortErrorRate>;
  linkFlapLogs?: SnmpLinkFlapEvent[];
  macMoveLogs?: SnmpMacMoveEvent[];
  deviceHistory?: SnmpDeviceHistoryRecord[];
  bwBreachLogs?: SnmpBandwidthBreachEvent[];
  portErrorLogs?: SnmpPortHealthEvent[];
  telemetryByIp?: Record<string, DeviceLatencySample[]>;
  telemetryThresholds?: TelemetryWarningThresholds;
  customHubPlacementsByScope?: Record<string, UnmanagedHubPlacement[]>;
  featureGates: ResolvedFeatureGates;
  license: LicenseInfo;
  isScanning: boolean;
  theme: TopologyWindowTheme;
  lang: TopologyWindowLang;
  textScale?: number;
}

export type TopologySyncCommand =
  | { type: 'request-snapshot'; source: 'topology'; ts: number }
  | { type: 'select-ip'; source: 'main' | 'topology'; ip: string | null; ts: number }
  | { type: 'batch-select-updated'; source: 'main' | 'topology'; ips: string[]; ts: number }
  | {
      type: 'batch-action-request';
      source: 'topology';
      ips: string[];
      action: BatchQueueActionType;
      ts: number;
    }
  | {
      type: 'trace-updated';
      source: 'main' | 'topology';
      trace: TopologyTraceResult | null;
      ts: number;
    }
  | {
      type: 'layout-updated';
      source: 'main' | 'topology';
      layoutKey: string;
      positions: Record<string, { x: number; y: number }>;
      ts: number;
    }
  | {
      type: 'hub-placements-updated';
      source: 'main' | 'topology';
      scopeKey: string;
      placements: UnmanagedHubPlacement[];
      ts: number;
    }
  | { type: 'start-scan'; source: 'topology'; ts: number }
  | {
      type: 'remote-action-notify';
      source: 'topology';
      ip: string;
      action: RemoteActionType;
      message: string;
      ts: number;
    }
  | {
      type: 'snmp-map-updated';
      source: 'main' | 'topology';
      snmpL2Map: SnmpL2MappingResult;
      ts: number;
    }
  | {
      type: 'license-updated';
      source: 'main' | 'topology';
      license: LicenseInfo;
      ts: number;
    }
  | {
      type: 'capture-history-snapshot';
      source: 'topology';
      switchIp?: string;
      ts: number;
    }
  | {
      type: 'recheck-high-risk-ports';
      source: 'topology';
      ips?: string[];
      ts: number;
    };

export type TopologySyncMessage =
  | { kind: 'snapshot'; snapshot: TopologySyncSnapshot; syncId?: string }
  | { kind: 'command'; command: TopologySyncCommand; syncId?: string };

let outgoingSyncSeq = 0;

function nextSyncMessageId(): string {
  outgoingSyncSeq = (outgoingSyncSeq + 1) % 1000000;
  return `${Date.now().toString(36)}_${outgoingSyncSeq}_${Math.random().toString(36).slice(2, 7)}`;
}

export function isDetachedTopologyWindowUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('window') === 'topology';
  } catch {
    return false;
  }
}

export function buildDetachedTopologyWindowUrl(currentHref?: string): string {
  const fallback = '?window=topology';
  const rawHref =
    typeof currentHref === 'string' && currentHref.trim().length > 0
      ? currentHref
      : typeof window !== 'undefined'
      ? window.location.href
      : '';
  if (!rawHref) return fallback;
  try {
    const parsed = new URL(rawHref, 'http://localhost');
    parsed.searchParams.set('window', 'topology');
    if (typeof currentHref === 'string' && currentHref.startsWith('/')) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
    return parsed.toString();
  } catch {
    return fallback;
  }
}

export function isElectronDesktopApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as any;
  const ua = (window.navigator?.userAgent || '').toLowerCase();
  return Boolean(win.electronAPI?.isElectron || win.electronAPI?.openTopologyWindow || ua.includes('electron'));
}

/**
 * Strictly allows opening the standalone Topology Map window ONLY inside desktop runtimes
 * (Electron desktop app OR native Windows/macOS/Linux Go desktop host served locally).
 * Web browsers, mobile browsers, Capacitor APKs, and standalone PWAs return false.
 */
export function isDesktopTopologyPopoutSupported(backendDesktopRuntime: boolean): boolean {
  if (typeof window === 'undefined') return false;
  if (isMobileDeviceBrowser()) return false;
  try {
    if (window.matchMedia?.('(display-mode: standalone)')?.matches) {
      return false;
    }
  } catch {
    // ignore matchMedia errors
  }

  if (isElectronDesktopApp()) {
    return true;
  }

  if (!backendDesktopRuntime) {
    return false;
  }

  const host = (window.location.hostname || '').toLowerCase();
  return host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
}

export function serializeConflictsMap(
  conflicts: Map<string, ConflictInfo>
): Array<[string, ConflictInfo]> {
  try {
    return Array.from(conflicts.entries());
  } catch {
    return [];
  }
}

export function deserializeConflictsMap(
  entries?: Array<[string, ConflictInfo]>
): Map<string, ConflictInfo> {
  if (!Array.isArray(entries)) {
    return new Map<string, ConflictInfo>();
  }
  try {
    return new Map<string, ConflictInfo>(entries);
  } catch {
    return new Map<string, ConflictInfo>();
  }
}

export function compactTopologySyncResults(
  results: Record<string, ScanResult> | undefined | null,
  selectedIp?: string | null
): Record<string, ScanResult> {
  if (!results || typeof results !== 'object') {
    return {};
  }
  const compacted: Record<string, ScanResult> = {};
  for (const [ip, item] of Object.entries(results)) {
    if (!item) continue;
    if (item.status === 'active' || item.isConflict || (selectedIp && ip === selectedIp)) {
      compacted[ip] = item;
    }
  }
  return compacted;
}

function compactTelemetryByIp(
  telemetryByIp?: Record<string, DeviceLatencySample[]>
): Record<string, DeviceLatencySample[]> | undefined {
  if (!telemetryByIp || typeof telemetryByIp !== 'object') return undefined;
  const out: Record<string, DeviceLatencySample[]> = {};
  for (const [ip, samples] of Object.entries(telemetryByIp)) {
    if (!Array.isArray(samples) || samples.length === 0) continue;
    out[ip] = samples.length > 20 ? samples.slice(-20) : samples;
  }
  return out;
}

export function saveTopologySnapshotToStorage(snapshot: TopologySyncSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: TopologySyncSnapshot = {
      ...snapshot,
      results: compactTopologySyncResults(snapshot.results, snapshot.selectedIp),
      linkFlapLogs: snapshot.linkFlapLogs?.slice(0, 60),
      macMoveLogs: snapshot.macMoveLogs?.slice(0, 60),
      deviceHistory: snapshot.deviceHistory?.slice(-80),
      bwBreachLogs: snapshot.bwBreachLogs?.slice(0, 60),
      portErrorLogs: snapshot.portErrorLogs?.slice(0, 60),
      telemetryByIp: compactTelemetryByIp(snapshot.telemetryByIp),
    };
    window.localStorage.setItem(TOPOLOGY_SNAPSHOT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota or storage access errors
  }
}

export function loadTopologySnapshotFromStorage(): TopologySyncSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TOPOLOGY_SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.config && parsed.results) {
      return parsed as TopologySyncSnapshot;
    }
  } catch {
    // ignore malformed snapshot
  }
  return null;
}

export function publishTopologyMessage(message: TopologySyncMessage): void {
  if (typeof window === 'undefined') return;

  const stampedMessage: TopologySyncMessage = message.syncId
    ? message
    : { ...message, syncId: nextSyncMessageId() };

  if (stampedMessage.kind === 'snapshot') {
    saveTopologySnapshotToStorage(stampedMessage.snapshot);
  }

  // 1. Electron IPC cross-BrowserWindow relay (required for file:// origins)
  let sentViaElectronIpc = false;
  try {
    const api = (window as any).electronAPI;
    if (typeof api?.sendTopologySync === 'function') {
      api.sendTopologySync(stampedMessage);
      sentViaElectronIpc = true;
    }
  } catch {
    // ignore IPC error
  }

  // 2. Same-origin BroadcastChannel (instant sync across Chromium --app windows; skipped when IPC already relayed)
  if (!sentViaElectronIpc && typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(TOPOLOGY_SYNC_CHANNEL_NAME);
      ch.postMessage(stampedMessage);
      ch.close();
    } catch {
      // ignore BroadcastChannel error
    }
  }
}

export function subscribeTopologySync(
  onMessage: (message: TopologySyncMessage) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const unsubs: Array<() => void> = [];
  const seenSyncIds = new Set<string>();
  const seenSyncOrder: string[] = [];
  let latestDispatchedSnapshotKey = '';

  const dispatchOnce = (msg: TopologySyncMessage, viaStorageEvent = false) => {
    if (!msg || typeof msg !== 'object' || !('kind' in msg)) return;

    if (msg.syncId) {
      if (seenSyncIds.has(msg.syncId)) return;
      seenSyncIds.add(msg.syncId);
      seenSyncOrder.push(msg.syncId);
      if (seenSyncOrder.length > 200) {
        const oldest = seenSyncOrder.shift();
        if (oldest) seenSyncIds.delete(oldest);
      }
    }

    if (msg.kind === 'snapshot' && msg.snapshot) {
      const snapKey = `${msg.snapshot.version || 0}:${msg.snapshot.updatedAt || 0}`;
      if (viaStorageEvent && snapKey === latestDispatchedSnapshotKey) {
        return;
      }
      latestDispatchedSnapshotKey = snapKey;
    }

    onMessage(msg);
  };

  // 1. Electron IPC listener
  try {
    const api = (window as any).electronAPI;
    if (typeof api?.onTopologySync === 'function') {
      const unsub = api.onTopologySync((payload: TopologySyncMessage) => {
        dispatchOnce(payload, false);
      });
      if (typeof unsub === 'function') {
        unsubs.push(unsub);
      }
    }
  } catch {
    // ignore
  }

  // 2. BroadcastChannel listener
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(TOPOLOGY_SYNC_CHANNEL_NAME);
      const listener = (ev: MessageEvent) => {
        const data = ev?.data as TopologySyncMessage | undefined;
        if (data && typeof data === 'object' && ('kind' in data)) {
          dispatchOnce(data, false);
        }
      };
      channel.addEventListener('message', listener);
      unsubs.push(() => {
        try {
          channel.removeEventListener('message', listener);
          channel.close();
        } catch {
          // ignore
        }
      });
    } catch {
      // ignore
    }
  }

  // 3. localStorage fallback listener for snapshot changes
  const storageListener = (ev: StorageEvent) => {
    if (ev.key === TOPOLOGY_SNAPSHOT_STORAGE_KEY && ev.newValue) {
      try {
        const parsed = JSON.parse(ev.newValue);
        if (parsed && typeof parsed === 'object' && parsed.config && parsed.results) {
          dispatchOnce({ kind: 'snapshot', snapshot: parsed as TopologySyncSnapshot }, true);
        }
      } catch {
        // ignore parse failure
      }
    }
  };
  window.addEventListener('storage', storageListener);
  unsubs.push(() => window.removeEventListener('storage', storageListener));

  return () => {
    unsubs.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
  };
}

export async function openDesktopTopologyWindow(): Promise<{
  success: boolean;
  mode?: string;
  error?: string;
}> {
  if (typeof window === 'undefined') {
    return { success: false, error: 'Window unavailable' };
  }

  const win = window as any;
  if (typeof win.electronAPI?.openTopologyWindow === 'function') {
    try {
      const res = await win.electronAPI.openTopologyWindow();
      if (res?.success) {
        return { success: true, mode: res.mode || 'electron' };
      }
      return { success: false, error: res?.error || 'Electron window open failed' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Electron IPC failed' };
    }
  }

  try {
    const res = await fetch(getApiUrl('/api/topology-window/open'), {
      method: 'POST',
      signal: safeTimeout(5000),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success) {
      return { success: true, mode: data.mode || 'desktop' };
    }
    return {
      success: false,
      error: data?.error || `HTTP ${res.status}`,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Desktop backend unreachable',
    };
  }
}

export async function focusMainDesktopWindow(): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const win = window as any;
  if (typeof win.electronAPI?.focusMainWindow === 'function') {
    try {
      const res = await win.electronAPI.focusMainWindow();
      return Boolean(res?.success);
    } catch {
      return false;
    }
  }

  try {
    const res = await fetch(getApiUrl('/api/topology-window/focus-main'), {
      method: 'POST',
      signal: safeTimeout(4000),
    });
    const data = await res.json().catch(() => null);
    return Boolean(res.ok && data?.success);
  } catch {
    return false;
  }
}
