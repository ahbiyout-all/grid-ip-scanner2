import type {
  ScanResult,
  SnmpL2CredentialInput,
  SnmpL2MappingResult,
  SnmpL2SwitchSummary,
} from '../types';
import { mergeSnmpMappingUpdate } from './topologyGraphBuilder';

export const SNMP_POLL_CONFIG_KEY = 'grid_snmp_auto_poll_config_v1';

export const SNMP_POLL_INTERVAL_PRESETS = [15, 30, 60, 120, 300] as const;
export const SNMP_POLL_MIN_INTERVAL_SEC = 15;
export const SNMP_POLL_MAX_INTERVAL_SEC = 300;
const MAX_BACKOFF_MS = 300_000;
const MAX_VALID_SAMPLE_INTERVAL_SEC = 3600;

export interface SnmpAutoPollConfig {
  enabled: boolean;
  intervalSeconds: number;
  pauseWhenHidden: boolean;
}

export interface SnmpPortTrafficRate {
  rxBps: number;
  txBps: number;
  sampleIntervalSec: number;
  updatedAtMs: number;
  counterReset?: boolean;
}

export interface SnmpPollRuntimeStatus {
  isPolling: boolean;
  lastPolledAtMs: number | null;
  nextPollAtMs: number | null;
  lastPollDurationMs: number | null;
  lastPollSwitchCount: number;
  lastPollError: string | null;
  consecutiveFailures: number;
}

export interface SnmpVaultSummaryLike {
  ip: string;
  name?: string;
  version: string;
  hasCredential: boolean;
}

export const DEFAULT_SNMP_AUTO_POLL_CONFIG: SnmpAutoPollConfig = {
  enabled: true,
  intervalSeconds: 60,
  pauseWhenHidden: true,
};

export const INITIAL_SNMP_POLL_STATUS: SnmpPollRuntimeStatus = {
  isPolling: false,
  lastPolledAtMs: null,
  nextPollAtMs: null,
  lastPollDurationMs: null,
  lastPollSwitchCount: 0,
  lastPollError: null,
  consecutiveFailures: 0,
};

export function sanitizeSnmpAutoPollConfig(raw: unknown): SnmpAutoPollConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SNMP_AUTO_POLL_CONFIG };
  }
  const r = raw as Record<string, unknown>;
  const rawInterval = Number(r.intervalSeconds);
  const intervalSeconds = Number.isFinite(rawInterval)
    ? Math.max(SNMP_POLL_MIN_INTERVAL_SEC, Math.min(SNMP_POLL_MAX_INTERVAL_SEC, Math.round(rawInterval)))
    : DEFAULT_SNMP_AUTO_POLL_CONFIG.intervalSeconds;
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_SNMP_AUTO_POLL_CONFIG.enabled,
    intervalSeconds,
    pauseWhenHidden:
      typeof r.pauseWhenHidden === 'boolean'
        ? r.pauseWhenHidden
        : DEFAULT_SNMP_AUTO_POLL_CONFIG.pauseWhenHidden,
  };
}

export function loadSnmpAutoPollConfig(): SnmpAutoPollConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_SNMP_AUTO_POLL_CONFIG };
  try {
    const raw = window.localStorage.getItem(SNMP_POLL_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_SNMP_AUTO_POLL_CONFIG };
    return sanitizeSnmpAutoPollConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SNMP_AUTO_POLL_CONFIG };
  }
}

export function saveSnmpAutoPollConfig(config: SnmpAutoPollConfig): SnmpAutoPollConfig {
  const clean = sanitizeSnmpAutoPollConfig(config);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SNMP_POLL_CONFIG_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export const SNMP_BANDWIDTH_THRESHOLDS_KEY = 'grid_snmp_bw_thresholds_v1';
export const SNMP_BW_MIN_MBPS = 0.1;
export const SNMP_BW_MAX_MBPS = 100_000;

export interface SnmpBandwidthThresholds {
  enabled: boolean;
  warnMbps: number;
  criticalMbps: number;
}

export type PortThroughputLevel = 'normal' | 'warn' | 'critical';

export interface PortThroughputEvaluation {
  level: PortThroughputLevel;
  peakBps: number;
  peakMbps: number;
  rxExceeded: boolean;
  txExceeded: boolean;
  dominantDirection: 'rx' | 'tx' | 'idle';
  /** Normalized 0..100 scale across [0 -> criticalMbps * 1.25] for gradient bar width */
  intensityPct: number;
  /** Ratio relative to active threshold (peakMbps / warnMbps, 0 when idle/disabled) */
  thresholdRatio: number;
}

export const DEFAULT_SNMP_BANDWIDTH_THRESHOLDS: SnmpBandwidthThresholds = {
  enabled: true,
  warnMbps: 50,
  criticalMbps: 200,
};

export const SNMP_BANDWIDTH_PRESETS: ReadonlyArray<{
  label: string;
  warnMbps: number;
  criticalMbps: number;
}> = [
  { label: '1 / 5M', warnMbps: 1, criticalMbps: 5 },
  { label: '10 / 50M', warnMbps: 10, criticalMbps: 50 },
  { label: '50 / 200M', warnMbps: 50, criticalMbps: 200 },
  { label: '100 / 500M', warnMbps: 100, criticalMbps: 500 },
  { label: '500 / 1G', warnMbps: 500, criticalMbps: 1000 },
];

function clampMbps(raw: unknown, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(SNMP_BW_MIN_MBPS, Math.min(SNMP_BW_MAX_MBPS, Math.round(n * 10) / 10));
}

export function sanitizeSnmpBandwidthThresholds(raw: unknown): SnmpBandwidthThresholds {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SNMP_BANDWIDTH_THRESHOLDS };
  }
  const r = raw as Record<string, unknown>;
  const warnMbps = clampMbps(r.warnMbps, DEFAULT_SNMP_BANDWIDTH_THRESHOLDS.warnMbps);
  const rawCrit = clampMbps(r.criticalMbps, DEFAULT_SNMP_BANDWIDTH_THRESHOLDS.criticalMbps);
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_SNMP_BANDWIDTH_THRESHOLDS.enabled,
    warnMbps,
    criticalMbps: Math.max(warnMbps, rawCrit),
  };
}

export function loadSnmpBandwidthThresholds(): SnmpBandwidthThresholds {
  if (typeof window === 'undefined') return { ...DEFAULT_SNMP_BANDWIDTH_THRESHOLDS };
  try {
    const raw = window.localStorage.getItem(SNMP_BANDWIDTH_THRESHOLDS_KEY);
    if (!raw) return { ...DEFAULT_SNMP_BANDWIDTH_THRESHOLDS };
    return sanitizeSnmpBandwidthThresholds(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SNMP_BANDWIDTH_THRESHOLDS };
  }
}

export function saveSnmpBandwidthThresholds(
  thresholds: SnmpBandwidthThresholds
): SnmpBandwidthThresholds {
  const clean = sanitizeSnmpBandwidthThresholds(thresholds);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SNMP_BANDWIDTH_THRESHOLDS_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function evaluatePortThroughputLevel(
  rate: SnmpPortTrafficRate | undefined,
  thresholds: SnmpBandwidthThresholds
): PortThroughputEvaluation {
  if (!rate || rate.counterReset) {
    return {
      level: 'normal',
      peakBps: 0,
      peakMbps: 0,
      rxExceeded: false,
      txExceeded: false,
      dominantDirection: 'idle',
      intensityPct: 0,
      thresholdRatio: 0,
    };
  }
  const rxBps = Number.isFinite(rate.rxBps) && rate.rxBps > 0 ? rate.rxBps : 0;
  const txBps = Number.isFinite(rate.txBps) && rate.txBps > 0 ? rate.txBps : 0;
  const peakBps = Math.max(rxBps, txBps);
  const peakMbps = peakBps / 1_000_000;
  const dominantDirection: 'rx' | 'tx' | 'idle' =
    peakBps === 0 ? 'idle' : rxBps >= txBps ? 'rx' : 'tx';

  if (!thresholds.enabled) {
    return {
      level: 'normal',
      peakBps,
      peakMbps,
      rxExceeded: false,
      txExceeded: false,
      dominantDirection,
      intensityPct: 0,
      thresholdRatio: 0,
    };
  }

  const rxMbps = rxBps / 1_000_000;
  const txMbps = txBps / 1_000_000;
  const rxExceeded = rxMbps >= thresholds.warnMbps;
  const txExceeded = txMbps >= thresholds.warnMbps;

  let level: PortThroughputLevel = 'normal';
  if (peakMbps >= thresholds.criticalMbps) {
    level = 'critical';
  } else if (peakMbps >= thresholds.warnMbps) {
    level = 'warn';
  }

  const thresholdRatio =
    thresholds.warnMbps > 0 ? Math.round((peakMbps / thresholds.warnMbps) * 100) / 100 : 0;
  const scaleCeilingMbps = Math.max(thresholds.criticalMbps * 1.15, thresholds.warnMbps * 1.5, 0.1);
  const intensityPct =
    peakMbps <= 0 ? 0 : Math.min(100, Math.max(5, Math.round((peakMbps / scaleCeilingMbps) * 100)));

  return {
    level,
    peakBps,
    peakMbps,
    rxExceeded,
    txExceeded,
    dominantDirection,
    intensityPct,
    thresholdRatio,
  };
}

export function getPortTrafficRateKey(switchIp: string, ifIndex: number): string {
  return `${switchIp}::${ifIndex}`;
}

export function getBackoffDelayMs(intervalSeconds: number, consecutiveFailures: number): number {
  const clampedSec = Math.max(
    SNMP_POLL_MIN_INTERVAL_SEC,
    Math.min(SNMP_POLL_MAX_INTERVAL_SEC, Math.round(Number.isFinite(intervalSeconds) ? intervalSeconds : 60))
  );
  const baseMs = clampedSec * 1000;
  if (!Number.isFinite(consecutiveFailures) || consecutiveFailures <= 0) {
    return baseMs;
  }
  const factor = Math.pow(2, Math.min(4, Math.floor(consecutiveFailures)));
  return Math.min(MAX_BACKOFF_MS, baseMs * factor);
}

export function formatBitrateBps(bps: number | undefined): string {
  if (typeof bps !== 'number' || !Number.isFinite(bps) || bps < 0) return '—';
  if (bps === 0) return '0 bps';
  if (bps < 1000) return `${Math.round(bps)} bps`;
  if (bps < 1_000_000) {
    const kbps = bps / 1000;
    return `${kbps >= 100 ? Math.round(kbps) : kbps.toFixed(1)} Kbps`;
  }
  if (bps < 1_000_000_000) {
    const mbps = bps / 1_000_000;
    return `${mbps >= 100 ? Math.round(mbps) : mbps.toFixed(1)} Mbps`;
  }
  const gbps = bps / 1_000_000_000;
  return `${gbps.toFixed(2)} Gbps`;
}

function getSwitchPollTimestamp(sw: SnmpL2SwitchSummary, fallbackMs: number): number {
  return typeof sw.polledAtMs === 'number' && Number.isFinite(sw.polledAtMs) && sw.polledAtMs > 0
    ? sw.polledAtMs
    : fallbackMs;
}

export function computePortTrafficRates(
  prevMap: SnmpL2MappingResult | null | undefined,
  nextMap: SnmpL2MappingResult | null | undefined,
  existingRates: Record<string, SnmpPortTrafficRate> = {}
): Record<string, SnmpPortTrafficRate> {
  if (!nextMap || !Array.isArray(nextMap.switches) || nextMap.switches.length === 0) {
    return existingRates;
  }
  if (!prevMap || !Array.isArray(prevMap.switches) || prevMap.switches.length === 0) {
    return existingRates;
  }

  const prevSwitchByIp = new Map<string, SnmpL2SwitchSummary>();
  for (const sw of prevMap.switches) {
    if (sw.switchIp && !sw.error && Array.isArray(sw.ports) && sw.ports.length > 0) {
      prevSwitchByIp.set(sw.switchIp, sw);
    }
  }

  const nextRates: Record<string, SnmpPortTrafficRate> = { ...existingRates };

  for (const nextSw of nextMap.switches) {
    if (!nextSw.switchIp || nextSw.error || !Array.isArray(nextSw.ports) || nextSw.ports.length === 0) {
      continue;
    }
    const prevSw = prevSwitchByIp.get(nextSw.switchIp);
    if (!prevSw || !prevSw.ports) continue;

    const prevTs = getSwitchPollTimestamp(prevSw, prevMap.mappedAtMs);
    const nextTs = getSwitchPollTimestamp(nextSw, nextMap.mappedAtMs);
    const dtSec = (nextTs - prevTs) / 1000;
    if (!Number.isFinite(dtSec) || dtSec < 1 || dtSec > MAX_VALID_SAMPLE_INTERVAL_SEC) {
      continue;
    }

    const prevPortByIdx = new Map(prevSw.ports.map((p) => [p.ifIndex, p]));
    for (const nextPort of nextSw.ports) {
      const prevPort = prevPortByIdx.get(nextPort.ifIndex);
      if (!prevPort) continue;
      if (
        typeof prevPort.inOctets !== 'number' ||
        typeof nextPort.inOctets !== 'number' ||
        typeof prevPort.outOctets !== 'number' ||
        typeof nextPort.outOctets !== 'number'
      ) {
        continue;
      }

      const key = getPortTrafficRateKey(nextSw.switchIp, nextPort.ifIndex);
      const inDelta = nextPort.inOctets - prevPort.inOctets;
      const outDelta = nextPort.outOctets - prevPort.outOctets;

      if (inDelta < 0 || outDelta < 0) {
        nextRates[key] = {
          rxBps: 0,
          txBps: 0,
          sampleIntervalSec: Math.round(dtSec),
          updatedAtMs: nextTs,
          counterReset: true,
        };
        continue;
      }

      const rawRxBps = (inDelta * 8) / dtSec;
      const rawTxBps = (outDelta * 8) / dtSec;
      if (!Number.isFinite(rawRxBps) || !Number.isFinite(rawTxBps)) continue;

      const maxReasonableBps =
        nextPort.speedMbps > 0 ? nextPort.speedMbps * 1_000_000 * 1.2 : Number.POSITIVE_INFINITY;
      if (rawRxBps > maxReasonableBps || rawTxBps > maxReasonableBps) {
        continue;
      }

      nextRates[key] = {
        rxBps: rawRxBps,
        txBps: rawTxBps,
        sampleIntervalSec: Math.round(dtSec),
        updatedAtMs: nextTs,
      };
    }
  }

  return nextRates;
}

function normalizeSnmpVersion(raw?: string): 'v1' | 'v2c' | 'v3' {
  const v = (raw || '').toLowerCase().trim();
  if (v === 'v1' || v === 'v3') return v;
  return 'v2c';
}

export function buildAutoPollSwitchCredentials(
  snmpL2Map: SnmpL2MappingResult | null | undefined,
  results: Record<string, ScanResult>,
  vaultSummaries: SnmpVaultSummaryLike[],
  maxSwitches: number
): SnmpL2CredentialInput[] {
  if (!Number.isFinite(maxSwitches) || maxSwitches <= 0) return [];

  const vaultMap = new Map<string, SnmpVaultSummaryLike>();
  for (const entry of vaultSummaries) {
    const ip = entry.ip?.trim();
    if (ip && entry.hasCredential) {
      vaultMap.set(ip, entry);
    }
  }

  const creds: SnmpL2CredentialInput[] = [];
  const seenIps = new Set<string>();

  // 1. Prioritize already-discovered switching hubs in snmpL2Map
  for (const sw of snmpL2Map?.switches || []) {
    const ip = sw.switchIp?.trim();
    if (!ip || seenIps.has(ip)) continue;

    const vault = vaultMap.get(ip);
    if (vault) {
      seenIps.add(ip);
      creds.push({
        ip,
        name: vault.name || sw.sysName || ip,
        version: normalizeSnmpVersion(vault.version),
        community: '',
        saveInMemoryVault: false,
      });
      continue;
    }

    const version = normalizeSnmpVersion(sw.snmpVersion);
    const dev = results[ip]?.device;
    if (version !== 'v3' && dev?.snmpAuthStatus === 'matched') {
      seenIps.add(ip);
      creds.push({
        ip,
        name: sw.sysName || dev.hostname || ip,
        version,
        community: 'public',
        saveInMemoryVault: false,
      });
    }
  }

  // 2. Also include active vault-registered switches not yet in snmpL2Map
  for (const [ip, vault] of vaultMap.entries()) {
    if (seenIps.has(ip)) continue;
    if (results[ip]?.status !== 'active') continue;
    seenIps.add(ip);
    creds.push({
      ip,
      name: vault.name || results[ip]?.device?.hostname || ip,
      version: normalizeSnmpVersion(vault.version),
      community: '',
      saveInMemoryVault: false,
    });
  }

  return creds.slice(0, maxSwitches);
}

/**
 * Merges a background SNMP refresh into the current map while preserving
 * the previous switch's port counters if a transient poll error occurred.
 */
export function mergeBackgroundSnmpUpdate(
  prev: SnmpL2MappingResult | null | undefined,
  incoming: SnmpL2MappingResult
): SnmpL2MappingResult {
  const stampedSwitches = (incoming.switches || []).map((sw) => {
    const prevSw = prev?.switches?.find((p) => p.switchIp === sw.switchIp);
    if (sw.error && prevSw && Array.isArray(prevSw.ports) && prevSw.ports.length > 0) {
      return prevSw;
    }
    if (sw.error) {
      return sw;
    }
    return {
      ...sw,
      polledAtMs: incoming.mappedAtMs > 0 ? incoming.mappedAtMs : Date.now(),
    };
  });

  const healthyIps = new Set(
    (incoming.switches || []).filter((sw) => !sw.error).map((sw) => sw.switchIp)
  );
  const preservedMappings = (prev?.mappings || []).filter((m) => !healthyIps.has(m.switchIp));
  const incomingHealthyMappings = (incoming.mappings || []).filter((m) => healthyIps.has(m.switchIp));

  if (!prev || !Array.isArray(prev.switches) || prev.switches.length === 0) {
    return {
      ...incoming,
      switches: stampedSwitches,
    };
  }

  const effectiveIncoming: SnmpL2MappingResult = {
    ...incoming,
    switches: stampedSwitches,
    mappings: [...preservedMappings.filter((m) => stampedSwitches.some((s) => s.switchIp === m.switchIp)), ...incomingHealthyMappings],
  };

  return mergeSnmpMappingUpdate(prev, effectiveIncoming);
}
