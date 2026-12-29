import type { SnmpL2MappingResult, SnmpL2SwitchSummary } from '../types';
import { getApiUrl } from './apiConfig';
import { getPortTrafficRateKey, SnmpPortTrafficRate } from './snmpPollScheduler';
import {
  PortTrafficSample,
  SnmpLinkFlapEvent,
  SnmpMacMoveEvent,
  SnmpPortErrorRate,
  SnmpPortHealthEvent,
} from './snmpTrafficMonitor';
import {
  formatPortLabelCompact,
  getPortLabelForPort,
  type PortLabelMap,
} from './portLabelStore';

export const SNMP_DEVICE_HISTORY_STORAGE_KEY = 'grid_snmp_device_history_v1';
export const SNMP_PORT_TRAFFIC_HISTORY_STORAGE_KEY = 'grid_snmp_port_traffic_history_v1';
export const MAX_LOCAL_SNMP_DEVICE_HISTORY = 500;
export const MAX_PERSISTED_SPARKLINE_PORTS = 250;
export const MAX_PERSISTED_SPARKLINE_SAMPLES = 30;

export type HistoryComparisonPeriod = '1h' | '24h' | '7d' | 'session_half';

export interface SnmpDeviceHistoryRecord {
  id: string;
  switchIp: string;
  switchName?: string;
  vendorName?: string;
  hardwareModel?: string;
  matchedProfileName?: string;
  snmpVersion?: string;
  timestampMs: number;
  durationMs?: number;
  upPortCount: number;
  totalPorts: number;
  totalFdbCount: number;
  poeBudgetWatts?: number;
  poeAllocatedWatts?: number;
  totalRxBps: number;
  totalTxBps: number;
  peakPortRxBps?: number;
  peakPortTxBps?: number;
  totalInErrors: number;
  totalOutErrors: number;
  totalFcsErrors: number;
  totalDiscards: number;
  errorBurstPorts: number;
  bwBreachCount: number;
  source?: 'auto' | 'manual';
  summary?: string;
}

export interface PeriodAggregateStats {
  sampleCount: number;
  avgTotalRxMbps: number;
  avgTotalTxMbps: number;
  peakPortMbps: number;
  maxErrors: number;
  maxFcsErrors: number;
  maxDiscards: number;
  avgErrorBurstPorts: number;
  avgPoeWatts: number;
  totalBwBreaches: number;
}

export interface DevicePeriodComparisonResult {
  period: HistoryComparisonPeriod;
  currentCount: number;
  baselineCount: number;
  current: PeriodAggregateStats;
  baseline: PeriodAggregateStats;
  rxDeltaPct: number | null;
  txDeltaPct: number | null;
  errorDeltaCount: number;
  fcsDeltaCount: number;
  discardDeltaCount: number;
  poeDeltaWatts: number;
  breachDeltaCount: number;
}

function sanitizeHistoryCsvCell(val: unknown): string {
  const s = String(val ?? '');
  const safe = /^[\s\uFEFF\xA0]*[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildSwitchHistorySnapshot(params: {
  sw: SnmpL2SwitchSummary;
  rates?: Record<string, SnmpPortTrafficRate>;
  errorRates?: Record<string, SnmpPortErrorRate>;
  bwBreachCount?: number;
  source?: 'auto' | 'manual';
  nowMs?: number;
}): SnmpDeviceHistoryRecord {
  const {
    sw,
    rates = {},
    errorRates = {},
    bwBreachCount = 0,
    source = 'auto',
    nowMs = Date.now(),
  } = params;

  const ts = sw.polledAtMs && sw.polledAtMs > 0 ? sw.polledAtMs : nowMs;
  let totalRxBps = 0;
  let totalTxBps = 0;
  let peakPortRxBps = 0;
  let peakPortTxBps = 0;
  let totalInErrors = 0;
  let totalOutErrors = 0;
  let totalFcsErrors = 0;
  let totalDiscards = 0;
  let errorBurstPorts = 0;

  for (const port of sw.ports || []) {
    const key = getPortTrafficRateKey(sw.switchIp, port.ifIndex);
    const rate = rates[key];
    if (rate && !rate.counterReset) {
      totalRxBps += Math.max(0, rate.rxBps);
      totalTxBps += Math.max(0, rate.txBps);
      if (rate.rxBps > peakPortRxBps) peakPortRxBps = rate.rxBps;
      if (rate.txBps > peakPortTxBps) peakPortTxBps = rate.txBps;
    }
    totalInErrors += port.inErrors ?? 0;
    totalOutErrors += port.outErrors ?? 0;
    totalFcsErrors += port.fcsErrors ?? 0;
    totalDiscards += (port.inDiscards ?? 0) + (port.outDiscards ?? 0);

    const errRate = errorRates[key];
    if (errRate && !errRate.counterReset && errRate.level !== 'normal') {
      errorBurstPorts++;
    }
  }

  return {
    id: `hist:${sw.switchIp}:${ts}:${Math.random().toString(36).slice(2, 6)}`,
    switchIp: sw.switchIp,
    switchName: sw.sysName || sw.switchIp,
    vendorName: sw.vendorName || '',
    hardwareModel: sw.hardwareModel || sw.productFamily || '',
    matchedProfileName: sw.matchedProfileName || '',
    snmpVersion: sw.snmpVersion || 'v2c',
    timestampMs: ts,
    durationMs: sw.durationMs,
    upPortCount: sw.upPortCount ?? 0,
    totalPorts: sw.totalPorts ?? 0,
    totalFdbCount: sw.totalFdbCount ?? 0,
    poeBudgetWatts: sw.poeBudgetWatts ?? 0,
    poeAllocatedWatts: sw.poeAllocatedWatts ?? 0,
    totalRxBps: Math.round(totalRxBps),
    totalTxBps: Math.round(totalTxBps),
    peakPortRxBps: Math.round(peakPortRxBps),
    peakPortTxBps: Math.round(peakPortTxBps),
    totalInErrors,
    totalOutErrors,
    totalFcsErrors,
    totalDiscards,
    errorBurstPorts,
    bwBreachCount,
    source,
    summary: `Up ${sw.upPortCount ?? 0}/${sw.totalPorts ?? 0} · FDB ${sw.totalFdbCount ?? 0}${
      (sw.poeAllocatedWatts ?? 0) > 0 ? ` · PoE ${sw.poeAllocatedWatts}W` : ''
    }`,
  };
}

export function loadPersistedSnmpHistory(): SnmpDeviceHistoryRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SNMP_DEVICE_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r === 'object' && typeof r.switchIp === 'string' && typeof r.timestampMs === 'number')
      .sort((a, b) => b.timestampMs - a.timestampMs)
      .slice(0, MAX_LOCAL_SNMP_DEVICE_HISTORY);
  } catch {
    return [];
  }
}

export function savePersistedSnmpHistory(records: SnmpDeviceHistoryRecord[]): SnmpDeviceHistoryRecord[] {
  const deduped = mergeDeviceHistoryRecords([], records);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SNMP_DEVICE_HISTORY_STORAGE_KEY, JSON.stringify(deduped));
    } catch {
      // ignore storage quota errors
    }
  }
  return deduped;
}

export function mergeDeviceHistoryRecords(
  existing: SnmpDeviceHistoryRecord[],
  incoming: SnmpDeviceHistoryRecord[],
  maxRecords: number = MAX_LOCAL_SNMP_DEVICE_HISTORY
): SnmpDeviceHistoryRecord[] {
  const byId = new Map<string, SnmpDeviceHistoryRecord>();
  for (const r of existing) {
    if (r?.id && r?.switchIp) byId.set(r.id, r);
  }
  for (const r of incoming) {
    if (r?.id && r?.switchIp) byId.set(r.id, r);
  }
  return Array.from(byId.values())
    .sort((a, b) => b.timestampMs - a.timestampMs)
    .slice(0, maxRecords);
}

const PENDING_SNMP_HISTORY_CLEAR_KEY = 'grid_snmp_history_pending_clear_v1';

interface PendingSnmpHistoryClear {
  clearAllBeforeMs?: number;
  bySwitchIp: Record<string, number>;
}

function loadPendingSnmpHistoryClear(): PendingSnmpHistoryClear {
  if (typeof window === 'undefined' || !window.localStorage) return { bySwitchIp: {} };
  try {
    const raw = window.localStorage.getItem(PENDING_SNMP_HISTORY_CLEAR_KEY);
    if (!raw) return { bySwitchIp: {} };
    const parsed = JSON.parse(raw) as Partial<PendingSnmpHistoryClear> | null;
    if (!parsed || typeof parsed !== 'object') return { bySwitchIp: {} };
    const bySwitchIp: Record<string, number> = {};
    if (parsed.bySwitchIp && typeof parsed.bySwitchIp === 'object') {
      for (const [k, v] of Object.entries(parsed.bySwitchIp)) {
        if (typeof k === 'string' && typeof v === 'number' && Number.isFinite(v)) {
          bySwitchIp[k] = v;
        }
      }
    }
    return {
      clearAllBeforeMs:
        typeof parsed.clearAllBeforeMs === 'number' && Number.isFinite(parsed.clearAllBeforeMs)
          ? parsed.clearAllBeforeMs
          : undefined,
      bySwitchIp,
    };
  } catch {
    return { bySwitchIp: {} };
  }
}

function savePendingSnmpHistoryClear(next: PendingSnmpHistoryClear): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!next.clearAllBeforeMs && Object.keys(next.bySwitchIp).length === 0) {
      window.localStorage.removeItem(PENDING_SNMP_HISTORY_CLEAR_KEY);
    } else {
      window.localStorage.setItem(PENDING_SNMP_HISTORY_CLEAR_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore quota errors
  }
}

export async function fetchBackendSnmpHistory(switchIp?: string): Promise<SnmpDeviceHistoryRecord[]> {
  try {
    const url = switchIp
      ? `/api/snmp/history?switchIp=${encodeURIComponent(switchIp)}`
      : '/api/snmp/history';
    const res = await fetch(getApiUrl(url), { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    let records: SnmpDeviceHistoryRecord[] = Array.isArray(data?.records) ? data.records : [];

    const pending = loadPendingSnmpHistoryClear();
    let nextClearAll = pending.clearAllBeforeMs;
    const nextBySwitch: Record<string, number> = { ...pending.bySwitchIp };
    let dirty = false;

    if (!switchIp && nextClearAll) {
      const hasNewer = records.some((r) => r.timestampMs > nextClearAll!);
      if (!hasNewer && records.length > 0) {
        try {
          const delRes = await fetch(getApiUrl('/api/snmp/history'), { method: 'DELETE' });
          if (delRes.ok) {
            records = [];
            nextClearAll = undefined;
            dirty = true;
          }
        } catch {
          // keep pending tombstone
        }
      } else if (records.length === 0) {
        nextClearAll = undefined;
        dirty = true;
      }
    }

    const targets = switchIp ? (nextBySwitch[switchIp] ? [switchIp] : []) : Object.keys(nextBySwitch);
    for (const swIp of targets) {
      const cutoff = nextBySwitch[swIp];
      const swRecords = records.filter((r) => r.switchIp === swIp);
      if (swRecords.length === 0) {
        delete nextBySwitch[swIp];
        dirty = true;
        continue;
      }
      const hasNewer = swRecords.some((r) => r.timestampMs > cutoff);
      if (!hasNewer) {
        try {
          const delRes = await fetch(
            getApiUrl(`/api/snmp/history?switchIp=${encodeURIComponent(swIp)}`),
            { method: 'DELETE' }
          );
          if (delRes.ok) {
            records = records.filter((r) => r.switchIp !== swIp);
            delete nextBySwitch[swIp];
            dirty = true;
          }
        } catch {
          // keep pending tombstone
        }
      }
    }

    if (dirty) {
      savePendingSnmpHistoryClear({ clearAllBeforeMs: nextClearAll, bySwitchIp: nextBySwitch });
    }

    return records.filter((r) => {
      if (nextClearAll && r.timestampMs <= nextClearAll) return false;
      const swCutoff = nextBySwitch[r.switchIp];
      if (swCutoff !== undefined && r.timestampMs <= swCutoff) return false;
      return true;
    });
  } catch {
    return [];
  }
}

export async function postBackendSnmpHistory(records: SnmpDeviceHistoryRecord[]): Promise<SnmpDeviceHistoryRecord[] | null> {
  if (records.length === 0) return null;
  try {
    const body = records.length === 1 ? { record: records[0] } : { records };
    const res = await fetch(getApiUrl('/api/snmp/history'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.records) ? data.records : null;
  } catch {
    return null;
  }
}

export async function deleteBackendSnmpHistory(switchIp?: string): Promise<SnmpDeviceHistoryRecord[] | null> {
  try {
    const url = switchIp
      ? `/api/snmp/history?switchIp=${encodeURIComponent(switchIp)}`
      : '/api/snmp/history';
    const res = await fetch(getApiUrl(url), { method: 'DELETE' });
    if (res.ok) {
      const pending = loadPendingSnmpHistoryClear();
      if (switchIp) {
        delete pending.bySwitchIp[switchIp];
        savePendingSnmpHistoryClear(pending);
      } else {
        savePendingSnmpHistoryClear({ bySwitchIp: {} });
      }
      const data = await res.json().catch(() => null);
      return Array.isArray(data?.records) ? data.records : [];
    }
  } catch {
    // Fall through to persist pending clear tombstone
  }

  const pending = loadPendingSnmpHistoryClear();
  const nowMs = Date.now();
  if (switchIp) {
    pending.bySwitchIp[switchIp] = nowMs;
    savePendingSnmpHistoryClear(pending);
  } else {
    savePendingSnmpHistoryClear({ clearAllBeforeMs: nowMs, bySwitchIp: {} });
  }
  return null;
}

export function loadPersistedPortTrafficHistory(): Record<string, PortTrafficSample[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SNMP_PORT_TRAFFIC_HISTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, PortTrafficSample[]> = {};
    for (const [k, arr] of Object.entries(parsed)) {
      if (Array.isArray(arr)) {
        out[k] = arr.slice(-MAX_PERSISTED_SPARKLINE_SAMPLES);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function savePersistedPortTrafficHistory(
  history: Record<string, PortTrafficSample[]>
): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(history).slice(0, MAX_PERSISTED_SPARKLINE_PORTS);
    const compacted: Record<string, PortTrafficSample[]> = {};
    for (const [k, list] of entries) {
      if (Array.isArray(list) && list.length > 0) {
        compacted[k] = list.slice(-MAX_PERSISTED_SPARKLINE_SAMPLES);
      }
    }
    window.localStorage.setItem(SNMP_PORT_TRAFFIC_HISTORY_STORAGE_KEY, JSON.stringify(compacted));
  } catch {
    // ignore storage quota errors
  }
}

function emptyAggregate(): PeriodAggregateStats {
  return {
    sampleCount: 0,
    avgTotalRxMbps: 0,
    avgTotalTxMbps: 0,
    peakPortMbps: 0,
    maxErrors: 0,
    maxFcsErrors: 0,
    maxDiscards: 0,
    avgErrorBurstPorts: 0,
    avgPoeWatts: 0,
    totalBwBreaches: 0,
  };
}

function aggregateRecords(records: SnmpDeviceHistoryRecord[]): PeriodAggregateStats {
  if (records.length === 0) return emptyAggregate();
  let sumRx = 0;
  let sumTx = 0;
  let peakPort = 0;
  let maxErr = 0;
  let maxFcs = 0;
  let maxDisc = 0;
  let sumBurst = 0;
  let sumPoe = 0;
  let sumBreaches = 0;

  for (const r of records) {
    sumRx += r.totalRxBps;
    sumTx += r.totalTxBps;
    peakPort = Math.max(peakPort, r.peakPortRxBps ?? 0, r.peakPortTxBps ?? 0);
    maxErr = Math.max(maxErr, (r.totalInErrors ?? 0) + (r.totalOutErrors ?? 0));
    maxFcs = Math.max(maxFcs, r.totalFcsErrors ?? 0);
    maxDisc = Math.max(maxDisc, r.totalDiscards ?? 0);
    sumBurst += r.errorBurstPorts ?? 0;
    sumPoe += r.poeAllocatedWatts ?? 0;
    sumBreaches += r.bwBreachCount ?? 0;
  }

  const n = records.length;
  return {
    sampleCount: n,
    avgTotalRxMbps: Math.round(((sumRx / n) / 1_000_000) * 100) / 100,
    avgTotalTxMbps: Math.round(((sumTx / n) / 1_000_000) * 100) / 100,
    peakPortMbps: Math.round((peakPort / 1_000_000) * 100) / 100,
    maxErrors: maxErr,
    maxFcsErrors: maxFcs,
    maxDiscards: maxDisc,
    avgErrorBurstPorts: Math.round((sumBurst / n) * 10) / 10,
    avgPoeWatts: Math.round((sumPoe / n) * 10) / 10,
    totalBwBreaches: sumBreaches,
  };
}

function pctDelta(cur: number, base: number): number | null {
  if (base <= 0) return cur > 0 ? 100 : null;
  return Math.round(((cur - base) / base) * 1000) / 10;
}

/**
 * Compares the current time window against the preceding baseline window
 * (e.g., last 1h vs prior 1h, 24h vs prior 24h, 7d vs prior 7d, or recent half vs older half).
 */
export function compareDeviceHistoryPeriods(
  records: SnmpDeviceHistoryRecord[],
  switchIp: string,
  period: HistoryComparisonPeriod,
  nowMs: number = Date.now()
): DevicePeriodComparisonResult {
  const swRecords = records
    .filter((r) => r.switchIp === switchIp)
    .sort((a, b) => a.timestampMs - b.timestampMs);

  let currentRecords: SnmpDeviceHistoryRecord[] = [];
  let baselineRecords: SnmpDeviceHistoryRecord[] = [];

  if (period === 'session_half') {
    if (swRecords.length >= 2) {
      const mid = Math.floor(swRecords.length / 2);
      baselineRecords = swRecords.slice(0, mid);
      currentRecords = swRecords.slice(mid);
    } else {
      currentRecords = swRecords;
    }
  } else {
    const windowMs =
      period === '1h' ? 3_600_000 : period === '24h' ? 86_400_000 : 7 * 86_400_000;
    const curStart = nowMs - windowMs;
    const baseStart = nowMs - windowMs * 2;
    currentRecords = swRecords.filter((r) => r.timestampMs >= curStart);
    baselineRecords = swRecords.filter(
      (r) => r.timestampMs >= baseStart && r.timestampMs < curStart
    );
  }

  const current = aggregateRecords(currentRecords);
  const baseline = aggregateRecords(baselineRecords);

  return {
    period,
    currentCount: currentRecords.length,
    baselineCount: baselineRecords.length,
    current,
    baseline,
    rxDeltaPct: baselineRecords.length > 0 ? pctDelta(current.avgTotalRxMbps, baseline.avgTotalRxMbps) : null,
    txDeltaPct: baselineRecords.length > 0 ? pctDelta(current.avgTotalTxMbps, baseline.avgTotalTxMbps) : null,
    errorDeltaCount: baselineRecords.length > 0 ? current.maxErrors - baseline.maxErrors : 0,
    fcsDeltaCount: baselineRecords.length > 0 ? current.maxFcsErrors - baseline.maxFcsErrors : 0,
    discardDeltaCount: baselineRecords.length > 0 ? current.maxDiscards - baseline.maxDiscards : 0,
    poeDeltaWatts: baselineRecords.length > 0 ? Math.round((current.avgPoeWatts - baseline.avgPoeWatts) * 10) / 10 : 0,
    breachDeltaCount: baselineRecords.length > 0 ? current.totalBwBreaches - baseline.totalBwBreaches : 0,
  };
}

export function buildDeviceHistoryCsv(
  records: SnmpDeviceHistoryRecord[],
  lang: 'ko' | 'en' = 'ko'
): string {
  const isKo = lang === 'ko';
  const headers = isKo
    ? ['수집시각', '스위치명', '스위치IP', '프로파일', '활성포트', '총포트', 'MAC수', 'PoE사용(W)', 'PoE예산(W)', '총수신(Mbps)', '총송신(Mbps)', '최대포트수신(Mbps)', '최대포트송신(Mbps)', 'In/Out에러', 'CRC/FCS에러', '드롭패킷', '오류급증포트', '대역폭초과수']
    : ['Timestamp', 'SwitchName', 'SwitchIP', 'Profile', 'UpPorts', 'TotalPorts', 'FDBCount', 'PoEDrawW', 'PoEBudgetW', 'TotalRxMbps', 'TotalTxMbps', 'PeakPortRxMbps', 'PeakPortTxMbps', 'InOutErrors', 'FcsCrcErrors', 'Discards', 'ErrorBurstPorts', 'BwBreaches'];

  const rows = records.map((r) => [
    new Date(r.timestampMs).toISOString(),
    r.switchName || r.switchIp,
    r.switchIp,
    r.matchedProfileName || '-',
    r.upPortCount,
    r.totalPorts,
    r.totalFdbCount,
    (r.poeAllocatedWatts ?? 0).toFixed(1),
    (r.poeBudgetWatts ?? 0).toFixed(1),
    (r.totalRxBps / 1_000_000).toFixed(2),
    (r.totalTxBps / 1_000_000).toFixed(2),
    ((r.peakPortRxBps ?? 0) / 1_000_000).toFixed(2),
    ((r.peakPortTxBps ?? 0) / 1_000_000).toFixed(2),
    (r.totalInErrors ?? 0) + (r.totalOutErrors ?? 0),
    r.totalFcsErrors ?? 0,
    r.totalDiscards ?? 0,
    r.errorBurstPorts ?? 0,
    r.bwBreachCount ?? 0,
  ]);

  return [
    headers.map(sanitizeHistoryCsvCell).join(','),
    ...rows.map((r) => r.map(sanitizeHistoryCsvCell).join(',')),
  ].join('\r\n');
}

export function shouldRecordAutomaticSnapshot(
  lastSavedBySwitch: Record<string, number>,
  sw: SnmpL2SwitchSummary,
  nowMs: number = Date.now(),
  minIntervalMs: number = 60_000
): boolean {
  if (sw.error || !sw.switchIp) return false;
  const lastTs = lastSavedBySwitch[sw.switchIp] ?? 0;
  return nowMs - lastTs >= minIntervalMs;
}

export interface SnmpPortHealthReportRow {
  switchName: string;
  switchIp: string;
  ifIndex: number;
  portName: string;
  portAlias: string;
  patchLabel: string;
  operStatus: string;
  speedMbps: number;
  nativeVlanId: number | null;
  taggedVlans: string;
  poeStatus: string;
  poeWatts: number;
  inOutErrors: number;
  fcsErrors: number;
  discards: number;
  liveErrorDelta: number;
  liveDiscardDelta: number;
  flapCount: number;
  macMoveCount: number;
  healthLevel: 'critical' | 'warn' | 'normal';
}

export interface SnmpPeriodCompareReportRow {
  switchName: string;
  switchIp: string;
  period: '1h' | '24h' | '7d';
  currentSamples: number;
  baselineSamples: number;
  avgRxMbps: number;
  avgTxMbps: number;
  rxDeltaPct: number | null;
  txDeltaPct: number | null;
  peakPortMbps: number;
  maxErrors: number;
  errorDeltaCount: number;
  maxFcsErrors: number;
  fcsDeltaCount: number;
  maxDiscards: number;
  discardDeltaCount: number;
  avgPoeWatts: number;
  poeDeltaWatts: number;
  totalBwBreaches: number;
  breachDeltaCount: number;
}

export interface SnmpHealthAndHistoryReportData {
  portHealthRows: SnmpPortHealthReportRow[];
  periodCompareRows: SnmpPeriodCompareReportRow[];
  anomalySummary: {
    errorEventCount: number;
    linkFlapCount: number;
    macMoveCount: number;
    poeDeliveringPorts: number;
    poeFaultPorts: number;
    totalPoeWatts: number;
    crcErrorPorts: number;
  };
}

export function buildSnmpHealthAndHistoryReportData(params: {
  snmpL2Map?: SnmpL2MappingResult | null;
  portErrorRates?: Record<string, SnmpPortErrorRate>;
  portErrorLogs?: SnmpPortHealthEvent[];
  linkFlapLogs?: SnmpLinkFlapEvent[];
  macMoveLogs?: SnmpMacMoveEvent[];
  deviceHistory?: SnmpDeviceHistoryRecord[];
  portLabels?: PortLabelMap;
  nowMs?: number;
}): SnmpHealthAndHistoryReportData {
  const {
    snmpL2Map,
    portErrorRates = {},
    portErrorLogs = [],
    linkFlapLogs = [],
    macMoveLogs = [],
    deviceHistory = [],
    portLabels = {},
    nowMs = Date.now(),
  } = params;

  const flapCountByPort = new Map<string, number>();
  for (const ev of linkFlapLogs) {
    const k = `${ev.switchIp}::${ev.portName.toLowerCase()}`;
    flapCountByPort.set(k, (flapCountByPort.get(k) ?? 0) + 1);
  }

  const macMoveCountByPort = new Map<string, number>();
  for (const ev of macMoveLogs) {
    const fromKey = `${ev.switchIp}::${ev.fromPort.toLowerCase()}`;
    const toKey = `${ev.switchIp}::${ev.toPort.toLowerCase()}`;
    macMoveCountByPort.set(fromKey, (macMoveCountByPort.get(fromKey) ?? 0) + 1);
    macMoveCountByPort.set(toKey, (macMoveCountByPort.get(toKey) ?? 0) + 1);
  }

  const portHealthRows: SnmpPortHealthReportRow[] = [];
  let poeDeliveringPorts = 0;
  let poeFaultPorts = 0;
  let totalPoeWatts = 0;
  let crcErrorPorts = 0;

  const switchMetaByIp = new Map<string, string>();
  for (const sw of snmpL2Map?.switches || []) {
    if (!sw.switchIp) continue;
    const swName = sw.sysName || sw.switchIp;
    switchMetaByIp.set(sw.switchIp, swName);

    for (const port of sw.ports || []) {
      const rateKey = getPortTrafficRateKey(sw.switchIp, port.ifIndex);
      const errRate = portErrorRates[rateKey];
      const poeW = Math.round(((port.poePowerMw ?? 0) / 1000) * 100) / 100;
      const inOutErrors = (port.inErrors ?? 0) + (port.outErrors ?? 0);
      const fcsErrors = port.fcsErrors ?? 0;
      const discards = (port.inDiscards ?? 0) + (port.outDiscards ?? 0);
      const liveErrorDelta = errRate && !errRate.counterReset ? errRate.totalErrorDelta : 0;
      const liveDiscardDelta = errRate && !errRate.counterReset ? errRate.discardsDelta : 0;
      const portLookupKey = `${sw.switchIp}::${port.portName.toLowerCase()}`;
      const flapCount = flapCountByPort.get(portLookupKey) ?? 0;
      const macMoveCount = macMoveCountByPort.get(portLookupKey) ?? 0;

      if (port.poeStatus === 'delivering') poeDeliveringPorts++;
      if (port.poeStatus === 'fault') poeFaultPorts++;
      totalPoeWatts += poeW;
      if (fcsErrors > 0) crcErrorPorts++;

      const isCritical =
        port.poeStatus === 'fault' ||
        errRate?.level === 'critical' ||
        flapCount >= 4 ||
        macMoveCount >= 3;
      const isWarn =
        !isCritical &&
        (errRate?.level === 'warn' ||
          fcsErrors > 0 ||
          inOutErrors > 0 ||
          discards > 0 ||
          flapCount > 0 ||
          macMoveCount > 0);

      const labelRec = getPortLabelForPort(portLabels, sw.switchIp, port.portName);
      const patchLabel = labelRec ? formatPortLabelCompact(labelRec) : '';

      const taggedVlans =
        Array.isArray(port.taggedVlanIds) && port.taggedVlanIds.length > 0
          ? port.taggedVlanIds.slice(0, 12).join(',')
          : '';

      const hasInterestingData =
        isCritical ||
        isWarn ||
        poeW > 0 ||
        Boolean(port.poeStatus && port.poeStatus !== 'disabled') ||
        Boolean(patchLabel) ||
        Boolean(port.nativeVlanId) ||
        Boolean(taggedVlans);

      if (!hasInterestingData) continue;

      portHealthRows.push({
        switchName: swName,
        switchIp: sw.switchIp,
        ifIndex: port.ifIndex,
        portName: port.portName,
        portAlias: port.alias || '-',
        patchLabel: patchLabel || '-',
        operStatus: port.operStatus,
        speedMbps: port.speedMbps ?? 0,
        nativeVlanId: port.nativeVlanId ?? null,
        taggedVlans: taggedVlans || '-',
        poeStatus: port.poeStatus || 'disabled',
        poeWatts: poeW,
        inOutErrors,
        fcsErrors,
        discards,
        liveErrorDelta,
        liveDiscardDelta,
        flapCount,
        macMoveCount,
        healthLevel: isCritical ? 'critical' : isWarn ? 'warn' : 'normal',
      });
    }
  }

  const levelRank = { critical: 3, warn: 2, normal: 1 };
  portHealthRows.sort((a, b) => {
    const lr = levelRank[b.healthLevel] - levelRank[a.healthLevel];
    if (lr !== 0) return lr;
    if (b.fcsErrors !== a.fcsErrors) return b.fcsErrors - a.fcsErrors;
    if (b.flapCount !== a.flapCount) return b.flapCount - a.flapCount;
    if (b.inOutErrors !== a.inOutErrors) return b.inOutErrors - a.inOutErrors;
    return b.poeWatts - a.poeWatts;
  });

  // Period comparisons for every switch present in deviceHistory
  const switchIps = new Set<string>();
  for (const r of deviceHistory) {
    if (r?.switchIp) {
      switchIps.add(r.switchIp);
      if (!switchMetaByIp.has(r.switchIp) && r.switchName) {
        switchMetaByIp.set(r.switchIp, r.switchName);
      }
    }
  }

  const periodCompareRows: SnmpPeriodCompareReportRow[] = [];
  const periods: Array<'1h' | '24h' | '7d'> = ['1h', '24h', '7d'];
  for (const switchIp of Array.from(switchIps).sort()) {
    const switchName = switchMetaByIp.get(switchIp) || switchIp;
    for (const period of periods) {
      const cmp = compareDeviceHistoryPeriods(deviceHistory, switchIp, period, nowMs);
      if (cmp.currentCount === 0 && cmp.baselineCount === 0) continue;
      periodCompareRows.push({
        switchName,
        switchIp,
        period,
        currentSamples: cmp.currentCount,
        baselineSamples: cmp.baselineCount,
        avgRxMbps: cmp.current.avgTotalRxMbps,
        avgTxMbps: cmp.current.avgTotalTxMbps,
        rxDeltaPct: cmp.rxDeltaPct,
        txDeltaPct: cmp.txDeltaPct,
        peakPortMbps: cmp.current.peakPortMbps,
        maxErrors: cmp.current.maxErrors,
        errorDeltaCount: cmp.errorDeltaCount,
        maxFcsErrors: cmp.current.maxFcsErrors,
        fcsDeltaCount: cmp.fcsDeltaCount,
        maxDiscards: cmp.current.maxDiscards,
        discardDeltaCount: cmp.discardDeltaCount,
        avgPoeWatts: cmp.current.avgPoeWatts,
        poeDeltaWatts: cmp.poeDeltaWatts,
        totalBwBreaches: cmp.current.totalBwBreaches,
        breachDeltaCount: cmp.breachDeltaCount,
      });
    }
  }

  return {
    portHealthRows,
    periodCompareRows,
    anomalySummary: {
      errorEventCount: portErrorLogs.length,
      linkFlapCount: linkFlapLogs.length,
      macMoveCount: macMoveLogs.length,
      poeDeliveringPorts,
      poeFaultPorts,
      totalPoeWatts: Math.round(totalPoeWatts * 100) / 100,
      crcErrorPorts,
    },
  };
}

