import type {
  SnmpHubPortInfo,
  SnmpL2MappingResult,
  TopologyEdge,
} from '../types';
import {
  DEFAULT_SNMP_BANDWIDTH_THRESHOLDS,
  PortThroughputLevel,
  SnmpBandwidthThresholds,
  SnmpPortTrafficRate,
  evaluatePortThroughputLevel,
  formatBitrateBps,
  getPortTrafficRateKey,
} from './snmpPollScheduler';

export const SNMP_BW_ALERT_RULES_KEY = 'grid_snmp_bw_alert_rules_v1';
export const SNMP_BW_BREACH_LOGS_KEY = 'grid_snmp_bw_breach_logs_v1';
export const MAX_PORT_TRAFFIC_SAMPLES = 40;
export const MAX_BW_BREACH_LOGS = 120;
export const SNMP_ALERT_COOLDOWN_PRESETS_MIN = [1, 3, 5, 15, 30] as const;

export interface PortTrafficSample {
  ts: number;
  rxBps: number;
  txBps: number;
  peakBps: number;
  counterReset?: boolean;
}

export interface PortTrafficPeakStat {
  switchIp: string;
  switchName: string;
  ifIndex: number;
  portName: string;
  portAlias?: string;
  speedMbps: number;
  peakRxBps: number;
  peakTxBps: number;
  peakBps: number;
  latestRxBps: number;
  latestTxBps: number;
  peakAtMs: number;
  lastSampleAtMs: number;
  sampleCount: number;
  breachCount: number;
  warnCount: number;
  criticalCount: number;
  lastLevel: PortThroughputLevel;
}

export interface SnmpBandwidthAlertRules {
  notifyDesktop: boolean;
  notifyTray: boolean;
  alertOnWarn: boolean;
  alertOnCritical: boolean;
  cooldownMinutes: number;
}

export const DEFAULT_SNMP_BANDWIDTH_ALERT_RULES: SnmpBandwidthAlertRules = {
  notifyDesktop: true,
  notifyTray: true,
  alertOnWarn: false,
  alertOnCritical: true,
  cooldownMinutes: 5,
};

export interface SnmpBandwidthBreachEvent {
  id: string;
  ts: number;
  switchIp: string;
  switchName: string;
  ifIndex: number;
  portName: string;
  portAlias?: string;
  speedMbps: number;
  level: 'warn' | 'critical';
  rxBps: number;
  txBps: number;
  peakMbps: number;
  thresholdMbps: number;
  direction: 'rx' | 'tx' | 'idle';
  utilizationPct: number | null;
}

export interface PortAlertCooldownEntry {
  ts: number;
  level: 'warn' | 'critical';
}

export interface TopologyEdgeTrafficInfo {
  switchIp: string;
  portName: string;
  ifIndex: number;
  speedMbps: number;
  rxBps: number;
  txBps: number;
  peakBps: number;
  peakMbps: number;
  utilizationPct: number | null;
  level: PortThroughputLevel;
  labelCompact: string;
}

export interface TrafficBottleneckReportRow {
  switchIp: string;
  switchName: string;
  ifIndex: number;
  portName: string;
  portAlias: string;
  speedMbps: number;
  latestRxMbps: number;
  latestTxMbps: number;
  peakRxMbps: number;
  peakTxMbps: number;
  peakMbps: number;
  utilizationPct: number | null;
  level: PortThroughputLevel;
  breachCount: number;
  peakAtMs: number;
  sampleCount: number;
}

export interface TrafficBottleneckReportSummary {
  monitoredPorts: number;
  overThresholdPorts: number;
  criticalPorts: number;
  warnPorts: number;
  highestPeakMbps: number;
  highestPeakPortLabel: string;
}

export function sanitizeSnmpBandwidthAlertRules(raw: unknown): SnmpBandwidthAlertRules {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SNMP_BANDWIDTH_ALERT_RULES };
  }
  const r = raw as Record<string, unknown>;
  const rawCooldown = Number(r.cooldownMinutes);
  const cooldownMinutes = Number.isFinite(rawCooldown)
    ? Math.max(1, Math.min(60, Math.round(rawCooldown)))
    : DEFAULT_SNMP_BANDWIDTH_ALERT_RULES.cooldownMinutes;
  return {
    notifyDesktop:
      typeof r.notifyDesktop === 'boolean'
        ? r.notifyDesktop
        : DEFAULT_SNMP_BANDWIDTH_ALERT_RULES.notifyDesktop,
    notifyTray:
      typeof r.notifyTray === 'boolean'
        ? r.notifyTray
        : DEFAULT_SNMP_BANDWIDTH_ALERT_RULES.notifyTray,
    alertOnWarn:
      typeof r.alertOnWarn === 'boolean'
        ? r.alertOnWarn
        : DEFAULT_SNMP_BANDWIDTH_ALERT_RULES.alertOnWarn,
    alertOnCritical:
      typeof r.alertOnCritical === 'boolean'
        ? r.alertOnCritical
        : DEFAULT_SNMP_BANDWIDTH_ALERT_RULES.alertOnCritical,
    cooldownMinutes,
  };
}

export function loadSnmpBandwidthAlertRules(): SnmpBandwidthAlertRules {
  if (typeof window === 'undefined') return { ...DEFAULT_SNMP_BANDWIDTH_ALERT_RULES };
  try {
    const raw = window.localStorage.getItem(SNMP_BW_ALERT_RULES_KEY);
    if (!raw) return { ...DEFAULT_SNMP_BANDWIDTH_ALERT_RULES };
    return sanitizeSnmpBandwidthAlertRules(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SNMP_BANDWIDTH_ALERT_RULES };
  }
}

export function saveSnmpBandwidthAlertRules(rules: SnmpBandwidthAlertRules): SnmpBandwidthAlertRules {
  const clean = sanitizeSnmpBandwidthAlertRules(rules);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SNMP_BW_ALERT_RULES_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function sanitizeBreachEvent(raw: unknown): SnmpBandwidthBreachEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const switchIp = typeof r.switchIp === 'string' ? r.switchIp.trim() : '';
  const portName = typeof r.portName === 'string' ? r.portName.trim() : '';
  const ifIndex = Number(r.ifIndex);
  const ts = Number(r.ts);
  if (!switchIp || !portName || !Number.isFinite(ifIndex) || !Number.isFinite(ts)) {
    return null;
  }
  const level = r.level === 'critical' ? 'critical' : r.level === 'warn' ? 'warn' : null;
  if (!level) return null;
  const direction = r.direction === 'rx' || r.direction === 'tx' ? r.direction : 'idle';
  return {
    id: typeof r.id === 'string' && r.id ? r.id : `bw_${switchIp}_${ifIndex}_${ts}`,
    ts,
    switchIp,
    switchName: typeof r.switchName === 'string' && r.switchName ? r.switchName : switchIp,
    ifIndex,
    portName,
    portAlias: typeof r.portAlias === 'string' && r.portAlias ? r.portAlias : undefined,
    speedMbps: Number.isFinite(Number(r.speedMbps)) ? Math.max(0, Number(r.speedMbps)) : 0,
    level,
    rxBps: Number.isFinite(Number(r.rxBps)) ? Math.max(0, Number(r.rxBps)) : 0,
    txBps: Number.isFinite(Number(r.txBps)) ? Math.max(0, Number(r.txBps)) : 0,
    peakMbps: Number.isFinite(Number(r.peakMbps)) ? Math.max(0, Number(r.peakMbps)) : 0,
    thresholdMbps: Number.isFinite(Number(r.thresholdMbps)) ? Math.max(0, Number(r.thresholdMbps)) : 0,
    direction,
    utilizationPct:
      typeof r.utilizationPct === 'number' && Number.isFinite(r.utilizationPct)
        ? r.utilizationPct
        : null,
  };
}

export function loadSnmpBandwidthBreachLogs(): SnmpBandwidthBreachEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SNMP_BW_BREACH_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean: SnmpBandwidthBreachEvent[] = [];
    for (const item of parsed) {
      const ev = sanitizeBreachEvent(item);
      if (ev) clean.push(ev);
      if (clean.length >= MAX_BW_BREACH_LOGS) break;
    }
    return clean;
  } catch {
    return [];
  }
}

export function saveSnmpBandwidthBreachLogs(logs: SnmpBandwidthBreachEvent[]): SnmpBandwidthBreachEvent[] {
  const capped = logs.slice(0, MAX_BW_BREACH_LOGS);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SNMP_BW_BREACH_LOGS_KEY, JSON.stringify(capped));
    } catch {
      // ignore storage quota errors
    }
  }
  return capped;
}

export function prependBandwidthBreachLogs(
  prevLogs: SnmpBandwidthBreachEvent[],
  newEvents: SnmpBandwidthBreachEvent[],
  maxItems = MAX_BW_BREACH_LOGS
): SnmpBandwidthBreachEvent[] {
  if (newEvents.length === 0) return prevLogs;
  const seen = new Set(prevLogs.map((l) => l.id));
  const fresh = newEvents.filter((ev) => !seen.has(ev.id));
  if (fresh.length === 0) return prevLogs;
  return [...fresh, ...prevLogs].slice(0, maxItems);
}

/**
 * Appends newly sampled port rates into rolling per-port history buffers.
 * Skips entries whose `updatedAtMs` is not strictly newer than the last recorded sample.
 */
export function appendPortTrafficHistory(
  prevHistory: Record<string, PortTrafficSample[]>,
  rates: Record<string, SnmpPortTrafficRate>,
  maxSamples = MAX_PORT_TRAFFIC_SAMPLES
): Record<string, PortTrafficSample[]> {
  let changed = false;
  const nextHistory: Record<string, PortTrafficSample[]> = { ...prevHistory };

  for (const [key, rate] of Object.entries(rates)) {
    if (!rate || typeof rate.updatedAtMs !== 'number' || !Number.isFinite(rate.updatedAtMs)) {
      continue;
    }
    const existing = prevHistory[key] || [];
    const last = existing[existing.length - 1];
    if (last && rate.updatedAtMs <= last.ts) {
      continue;
    }
    const rxBps = Number.isFinite(rate.rxBps) && rate.rxBps > 0 ? rate.rxBps : 0;
    const txBps = Number.isFinite(rate.txBps) && rate.txBps > 0 ? rate.txBps : 0;
    const sample: PortTrafficSample = {
      ts: rate.updatedAtMs,
      rxBps,
      txBps,
      peakBps: Math.max(rxBps, txBps),
      ...(rate.counterReset ? { counterReset: true } : {}),
    };
    const combined = [...existing, sample];
    nextHistory[key] =
      combined.length > maxSamples ? combined.slice(combined.length - maxSamples) : combined;
    changed = true;
  }

  return changed ? nextHistory : prevHistory;
}

/**
 * Updates per-port peak throughput and threshold breach counters whenever new rates arrive.
 */
export function accumulatePortTrafficPeaks(
  prevPeaks: Record<string, PortTrafficPeakStat>,
  snmpL2Map: SnmpL2MappingResult | null | undefined,
  rates: Record<string, SnmpPortTrafficRate>,
  thresholds: SnmpBandwidthThresholds = DEFAULT_SNMP_BANDWIDTH_THRESHOLDS
): Record<string, PortTrafficPeakStat> {
  if (!snmpL2Map?.switches || snmpL2Map.switches.length === 0) {
    return prevPeaks;
  }

  let changed = false;
  const nextPeaks: Record<string, PortTrafficPeakStat> = { ...prevPeaks };

  for (const sw of snmpL2Map.switches) {
    if (!sw.switchIp || !Array.isArray(sw.ports)) continue;
    const switchName = sw.sysName || sw.switchIp;
    for (const port of sw.ports) {
      const key = getPortTrafficRateKey(sw.switchIp, port.ifIndex);
      const rate = rates[key];
      if (!rate || rate.counterReset) continue;

      const existing = prevPeaks[key];
      if (existing && rate.updatedAtMs <= existing.lastSampleAtMs) {
        continue;
      }

      const rxBps = Number.isFinite(rate.rxBps) && rate.rxBps > 0 ? rate.rxBps : 0;
      const txBps = Number.isFinite(rate.txBps) && rate.txBps > 0 ? rate.txBps : 0;
      const currentPeakBps = Math.max(rxBps, txBps);
      const evalRes = evaluatePortThroughputLevel(rate, thresholds);

      const isWarn = evalRes.level === 'warn';
      const isCrit = evalRes.level === 'critical';
      const nextPeakBps = existing ? Math.max(existing.peakBps, currentPeakBps) : currentPeakBps;
      const nextPeakAt =
        !existing || currentPeakBps >= existing.peakBps ? rate.updatedAtMs : existing.peakAtMs;

      nextPeaks[key] = {
        switchIp: sw.switchIp,
        switchName,
        ifIndex: port.ifIndex,
        portName: port.portName,
        portAlias: port.alias || existing?.portAlias,
        speedMbps: port.speedMbps > 0 ? port.speedMbps : existing?.speedMbps ?? 0,
        peakRxBps: existing ? Math.max(existing.peakRxBps, rxBps) : rxBps,
        peakTxBps: existing ? Math.max(existing.peakTxBps, txBps) : txBps,
        peakBps: nextPeakBps,
        latestRxBps: rxBps,
        latestTxBps: txBps,
        peakAtMs: nextPeakAt,
        lastSampleAtMs: rate.updatedAtMs,
        sampleCount: (existing?.sampleCount ?? 0) + 1,
        breachCount: (existing?.breachCount ?? 0) + (isWarn || isCrit ? 1 : 0),
        warnCount: (existing?.warnCount ?? 0) + (isWarn ? 1 : 0),
        criticalCount: (existing?.criticalCount ?? 0) + (isCrit ? 1 : 0),
        lastLevel: evalRes.level,
      };
      changed = true;
    }
  }

  return changed ? nextPeaks : prevPeaks;
}

export function computePortUtilizationPct(
  peakBps: number,
  speedMbps: number | undefined
): number | null {
  if (!speedMbps || !Number.isFinite(speedMbps) || speedMbps <= 0 || !Number.isFinite(peakBps) || peakBps < 0) {
    return null;
  }
  const pct = (peakBps / (speedMbps * 1_000_000)) * 100;
  return Math.round(pct * 10) / 10;
}

/**
 * Evaluates current port rates against bandwidth thresholds and alert rules,
 * enforcing per-port cooldown while allowing immediate severity escalation (warn -> critical).
 */
export function evaluateBandwidthBreachAlerts(params: {
  snmpL2Map: SnmpL2MappingResult | null | undefined;
  rates: Record<string, SnmpPortTrafficRate>;
  thresholds: SnmpBandwidthThresholds;
  rules: SnmpBandwidthAlertRules;
  cooldownMap: Record<string, PortAlertCooldownEntry>;
  nowMs?: number;
}): {
  newEvents: SnmpBandwidthBreachEvent[];
  nextCooldownMap: Record<string, PortAlertCooldownEntry>;
} {
  const {
    snmpL2Map,
    rates,
    thresholds,
    rules,
    cooldownMap,
    nowMs = Date.now(),
  } = params;

  if (!thresholds.enabled || !snmpL2Map?.switches || snmpL2Map.switches.length === 0) {
    return { newEvents: [], nextCooldownMap: cooldownMap };
  }

  const cooldownMs = Math.max(1, rules.cooldownMinutes) * 60_000;
  const nextCooldownMap: Record<string, PortAlertCooldownEntry> = { ...cooldownMap };
  const newEvents: SnmpBandwidthBreachEvent[] = [];

  for (const sw of snmpL2Map.switches) {
    if (!sw.switchIp || sw.error || !Array.isArray(sw.ports)) continue;
    const switchName = sw.sysName || sw.switchIp;
    for (const port of sw.ports) {
      const key = getPortTrafficRateKey(sw.switchIp, port.ifIndex);
      const rate = rates[key];
      if (!rate || rate.counterReset) continue;

      const ev = evaluatePortThroughputLevel(rate, thresholds);
      if (ev.level === 'normal') continue;

      if (ev.level === 'warn' && !rules.alertOnWarn) continue;
      if (ev.level === 'critical' && !rules.alertOnCritical) continue;

      const prevCooldown = cooldownMap[key];
      const isEscalation = prevCooldown?.level === 'warn' && ev.level === 'critical';
      const inCooldown =
        prevCooldown && !isEscalation && nowMs - prevCooldown.ts < cooldownMs;
      if (inCooldown) continue;

      const thresholdMbps =
        ev.level === 'critical' ? thresholds.criticalMbps : thresholds.warnMbps;
      const eventTs = rate.updatedAtMs > 0 ? rate.updatedAtMs : nowMs;
      newEvents.push({
        id: `bw_${sw.switchIp}_${port.ifIndex}_${eventTs}_${ev.level}`,
        ts: eventTs,
        switchIp: sw.switchIp,
        switchName,
        ifIndex: port.ifIndex,
        portName: port.portName,
        portAlias: port.alias || undefined,
        speedMbps: port.speedMbps,
        level: ev.level,
        rxBps: rate.rxBps,
        txBps: rate.txBps,
        peakMbps: Math.round(ev.peakMbps * 100) / 100,
        thresholdMbps,
        direction: ev.dominantDirection,
        utilizationPct: computePortUtilizationPct(ev.peakBps, port.speedMbps),
      });
      nextCooldownMap[key] = { ts: nowMs, level: ev.level };
    }
  }

  newEvents.sort((a, b) => {
    if (a.level !== b.level) return a.level === 'critical' ? -1 : 1;
    return b.peakMbps - a.peakMbps;
  });

  return { newEvents, nextCooldownMap };
}

function sanitizeCsvField(val: unknown): string {
  const s = String(val ?? '');
  const safe = /^[\s\uFEFF\xA0]*[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildBandwidthBreachCsv(
  logs: SnmpBandwidthBreachEvent[],
  lang: 'ko' | 'en' = 'ko'
): string {
  const isKo = lang === 'ko';
  const headers = isKo
    ? ['발생시각', '심각도', '스위치명', '스위치IP', '포트', '별칭', '방향', '수신Mbps', '송신Mbps', '최대Mbps', '임계Mbps', '링크속도Mbps', '대역폭점유율(%)']
    : ['Timestamp', 'Severity', 'SwitchName', 'SwitchIP', 'Port', 'Alias', 'Direction', 'RxMbps', 'TxMbps', 'PeakMbps', 'ThresholdMbps', 'SpeedMbps', 'UtilizationPct'];

  const rows = logs.map((ev) => [
    new Date(ev.ts).toISOString(),
    ev.level.toUpperCase(),
    ev.switchName,
    ev.switchIp,
    ev.portName,
    ev.portAlias || '',
    ev.direction.toUpperCase(),
    (ev.rxBps / 1_000_000).toFixed(2),
    (ev.txBps / 1_000_000).toFixed(2),
    ev.peakMbps.toFixed(2),
    ev.thresholdMbps.toFixed(1),
    ev.speedMbps || '',
    ev.utilizationPct !== null ? ev.utilizationPct.toFixed(1) : '',
  ]);

  return [
    headers.map(sanitizeCsvField).join(','),
    ...rows.map((r) => r.map(sanitizeCsvField).join(',')),
  ].join('\r\n');
}

export function formatCompactBitrateLabel(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return '0M';
  if (bps < 1_000_000) {
    const kbps = bps / 1000;
    return `${kbps >= 100 ? Math.round(kbps) : kbps.toFixed(0)}K`;
  }
  if (bps < 1_000_000_000) {
    const mbps = bps / 1_000_000;
    return `${mbps >= 10 ? Math.round(mbps) : mbps.toFixed(1)}M`;
  }
  return `${(bps / 1_000_000_000).toFixed(1)}G`;
}

function findMatchingPortInSwitch(
  ports: SnmpHubPortInfo[],
  portHint?: string
): SnmpHubPortInfo | undefined {
  if (!portHint || ports.length === 0) return undefined;
  const target = portHint.trim();
  const targetLower = target.toLowerCase();
  return (
    ports.find((p) => p.portName === target || p.normalizedPort === target) ||
    ports.find(
      (p) =>
        p.portName.toLowerCase() === targetLower ||
        (p.normalizedPort || '').toLowerCase() === targetLower
    )
  );
}

/**
 * Matches a TopologyEdge to its SNMP physical switch port and evaluates
 * live link bandwidth + bottleneck level.
 */
export function resolveTopologyEdgeTraffic(
  edge: Pick<
    TopologyEdge,
    'fromIp' | 'toIp' | 'relation' | 'switchIp' | 'switchPort' | 'localPort' | 'remotePort'
  >,
  snmpL2Map: SnmpL2MappingResult | null | undefined,
  portTrafficRates: Record<string, SnmpPortTrafficRate> | undefined,
  bwThresholds: SnmpBandwidthThresholds = DEFAULT_SNMP_BANDWIDTH_THRESHOLDS
): TopologyEdgeTrafficInfo | null {
  if (!snmpL2Map?.switches || !portTrafficRates) return null;

  const candidatePairs: Array<{ swIp: string; portHint?: string }> = [];
  if (edge.switchIp) {
    candidatePairs.push({
      swIp: edge.switchIp,
      portHint: edge.switchPort || edge.localPort,
    });
  }
  if (edge.relation === 'switch_to_switch') {
    if (edge.fromIp && edge.localPort) {
      candidatePairs.push({ swIp: edge.fromIp, portHint: edge.localPort });
    }
    if (edge.toIp && edge.remotePort) {
      candidatePairs.push({ swIp: edge.toIp, portHint: edge.remotePort });
    }
  } else if (edge.fromIp && (edge.switchPort || edge.localPort)) {
    candidatePairs.push({
      swIp: edge.fromIp,
      portHint: edge.switchPort || edge.localPort,
    });
  }

  for (const pair of candidatePairs) {
    if (!pair.swIp || !pair.portHint) continue;
    const sw = snmpL2Map.switches.find((s) => s.switchIp === pair.swIp);
    if (!sw?.ports || sw.ports.length === 0) continue;
    const portInfo = findMatchingPortInSwitch(sw.ports, pair.portHint);
    if (!portInfo) continue;

    const rate = portTrafficRates[getPortTrafficRateKey(sw.switchIp, portInfo.ifIndex)];
    if (!rate || rate.counterReset) continue;

    const ev = evaluatePortThroughputLevel(rate, bwThresholds);
    const utilizationPct = computePortUtilizationPct(ev.peakBps, portInfo.speedMbps);

    return {
      switchIp: sw.switchIp,
      portName: portInfo.portName,
      ifIndex: portInfo.ifIndex,
      speedMbps: portInfo.speedMbps,
      rxBps: rate.rxBps,
      txBps: rate.txBps,
      peakBps: ev.peakBps,
      peakMbps: Math.round(ev.peakMbps * 100) / 100,
      utilizationPct,
      level: ev.level,
      labelCompact: `↓${formatCompactBitrateLabel(rate.rxBps)} ↑${formatCompactBitrateLabel(rate.txBps)}`,
    };
  }

  return null;
}

/**
 * Builds sorted Traffic Peak & Overloaded Ports rows + summary for the Report Center.
 */
export function buildTrafficBottleneckReportData(params: {
  snmpL2Map?: SnmpL2MappingResult | null;
  portTrafficRates?: Record<string, SnmpPortTrafficRate>;
  portTrafficPeaks?: Record<string, PortTrafficPeakStat>;
  bwThresholds?: SnmpBandwidthThresholds;
}): {
  rows: TrafficBottleneckReportRow[];
  summary: TrafficBottleneckReportSummary;
} {
  const {
    snmpL2Map,
    portTrafficRates = {},
    portTrafficPeaks = {},
    bwThresholds = DEFAULT_SNMP_BANDWIDTH_THRESHOLDS,
  } = params;

  const rowMap = new Map<string, TrafficBottleneckReportRow>();

  // 1. Seed from recorded port peak stats
  for (const [key, pk] of Object.entries(portTrafficPeaks)) {
    const liveRate = portTrafficRates[key];
    const effectiveRate: SnmpPortTrafficRate = liveRate && !liveRate.counterReset
      ? liveRate
      : {
          rxBps: pk.peakRxBps,
          txBps: pk.peakTxBps,
          sampleIntervalSec: 60,
          updatedAtMs: pk.peakAtMs,
        };
    const peakEval = evaluatePortThroughputLevel(
      {
        rxBps: Math.max(pk.peakRxBps, liveRate?.rxBps ?? 0),
        txBps: Math.max(pk.peakTxBps, liveRate?.txBps ?? 0),
        sampleIntervalSec: effectiveRate.sampleIntervalSec,
        updatedAtMs: effectiveRate.updatedAtMs,
      },
      bwThresholds
    );
    const livePeakBps = liveRate && !liveRate.counterReset ? Math.max(liveRate.rxBps, liveRate.txBps) : 0;
    const peakBps = Math.max(pk.peakBps, livePeakBps);
    const latestRxBps = liveRate && !liveRate.counterReset ? liveRate.rxBps : pk.latestRxBps;
    const latestTxBps = liveRate && !liveRate.counterReset ? liveRate.txBps : pk.latestTxBps;
    rowMap.set(key, {
      switchIp: pk.switchIp,
      switchName: pk.switchName,
      ifIndex: pk.ifIndex,
      portName: pk.portName,
      portAlias: pk.portAlias || '-',
      speedMbps: pk.speedMbps,
      latestRxMbps: Math.round((latestRxBps / 1_000_000) * 100) / 100,
      latestTxMbps: Math.round((latestTxBps / 1_000_000) * 100) / 100,
      peakRxMbps: Math.round((Math.max(pk.peakRxBps, latestRxBps) / 1_000_000) * 100) / 100,
      peakTxMbps: Math.round((Math.max(pk.peakTxBps, latestTxBps) / 1_000_000) * 100) / 100,
      peakMbps: Math.round((peakBps / 1_000_000) * 100) / 100,
      utilizationPct: computePortUtilizationPct(peakBps, pk.speedMbps),
      level: peakEval.level,
      breachCount: pk.breachCount,
      peakAtMs: pk.peakAtMs,
      sampleCount: pk.sampleCount,
    });
  }

  // 2. Include any active rate entries from snmpL2Map switches that aren't in peak stats yet
  for (const sw of snmpL2Map?.switches || []) {
    if (!sw.switchIp || !Array.isArray(sw.ports)) continue;
    for (const port of sw.ports) {
      const key = getPortTrafficRateKey(sw.switchIp, port.ifIndex);
      if (rowMap.has(key)) continue;
      const rate = portTrafficRates[key];
      if (!rate || rate.counterReset) continue;
      const ev = evaluatePortThroughputLevel(rate, bwThresholds);
      if (ev.peakBps <= 0 && port.operStatus !== 'up') continue;
      rowMap.set(key, {
        switchIp: sw.switchIp,
        switchName: sw.sysName || sw.switchIp,
        ifIndex: port.ifIndex,
        portName: port.portName,
        portAlias: port.alias || '-',
        speedMbps: port.speedMbps,
        latestRxMbps: Math.round((rate.rxBps / 1_000_000) * 100) / 100,
        latestTxMbps: Math.round((rate.txBps / 1_000_000) * 100) / 100,
        peakRxMbps: Math.round((rate.rxBps / 1_000_000) * 100) / 100,
        peakTxMbps: Math.round((rate.txBps / 1_000_000) * 100) / 100,
        peakMbps: Math.round((ev.peakBps / 1_000_000) * 100) / 100,
        utilizationPct: computePortUtilizationPct(ev.peakBps, port.speedMbps),
        level: ev.level,
        breachCount: ev.level === 'normal' ? 0 : 1,
        peakAtMs: rate.updatedAtMs,
        sampleCount: 1,
      });
    }
  }

  const levelRank: Record<PortThroughputLevel, number> = {
    critical: 0,
    warn: 1,
    normal: 2,
  };

  const rows = Array.from(rowMap.values()).sort((a, b) => {
    if (levelRank[a.level] !== levelRank[b.level]) {
      return levelRank[a.level] - levelRank[b.level];
    }
    if (b.breachCount !== a.breachCount) {
      return b.breachCount - a.breachCount;
    }
    return b.peakMbps - a.peakMbps || a.ifIndex - b.ifIndex;
  });

  const criticalPorts = rows.filter((r) => r.level === 'critical').length;
  const warnPorts = rows.filter((r) => r.level === 'warn').length;
  const top = rows.reduce<TrafficBottleneckReportRow | null>(
    (best, cur) => (!best || cur.peakMbps > best.peakMbps ? cur : best),
    null
  );

  return {
    rows,
    summary: {
      monitoredPorts: rows.length,
      overThresholdPorts: criticalPorts + warnPorts,
      criticalPorts,
      warnPorts,
      highestPeakMbps: top ? top.peakMbps : 0,
      highestPeakPortLabel: top
        ? `${top.switchName} ${top.portName} (${formatBitrateBps(top.peakMbps * 1_000_000)})`
        : '-',
    },
  };
}

export interface SparklineHistoricalSummary {
  sampleCount: number;
  baselineCount: number;
  avgRxBps: number;
  avgTxBps: number;
  avgPeakBps: number;
  latestRxBps: number;
  latestTxBps: number;
  latestPeakBps: number;
  exceedsAverage: boolean;
  ratioToAverage: number;
  excessDirection: 'rx' | 'tx' | 'both' | 'none';
  surgeSeverity: 'normal' | 'elevated' | 'surge';
}

const MIN_SPARKLINE_EXCEED_BPS = 10_000; // 10 Kbps floor to avoid idle jitter pulsing
const MIN_ZERO_BASELINE_BURST_BPS = 100_000; // 100 Kbps burst above 0 bps idle baseline

/**
 * Evaluates whether the latest valid port traffic sample exceeds the historical average
 * of prior valid samples in the rolling sparkline buffer.
 */
export function evaluateSparklineHistoricalBaseline(
  samples: PortTrafficSample[] | undefined
): SparklineHistoricalSummary {
  if (!samples || samples.length === 0) {
    return {
      sampleCount: 0,
      baselineCount: 0,
      avgRxBps: 0,
      avgTxBps: 0,
      avgPeakBps: 0,
      latestRxBps: 0,
      latestTxBps: 0,
      latestPeakBps: 0,
      exceedsAverage: false,
      ratioToAverage: 0,
      excessDirection: 'none',
      surgeSeverity: 'normal',
    };
  }

  const latestRaw = samples[samples.length - 1];
  const valid = samples.filter((s) => !s.counterReset && Number.isFinite(s.peakBps));
  if (latestRaw?.counterReset || valid.length < 2) {
    const fallback = valid[valid.length - 1];
    const rx = fallback && Number.isFinite(fallback.rxBps) ? Math.max(0, fallback.rxBps) : 0;
    const tx = fallback && Number.isFinite(fallback.txBps) ? Math.max(0, fallback.txBps) : 0;
    const pk = Math.max(rx, tx);
    return {
      sampleCount: samples.length,
      baselineCount: 0,
      avgRxBps: rx,
      avgTxBps: tx,
      avgPeakBps: pk,
      latestRxBps: rx,
      latestTxBps: tx,
      latestPeakBps: pk,
      exceedsAverage: false,
      ratioToAverage: pk > 0 ? 1 : 0,
      excessDirection: 'none',
      surgeSeverity: 'normal',
    };
  }

  const latest = valid[valid.length - 1];
  const prior = valid.slice(0, -1);
  let sumRx = 0;
  let sumTx = 0;
  let sumPeak = 0;

  for (const s of prior) {
    const r = Number.isFinite(s.rxBps) && s.rxBps > 0 ? s.rxBps : 0;
    const t = Number.isFinite(s.txBps) && s.txBps > 0 ? s.txBps : 0;
    sumRx += r;
    sumTx += t;
    sumPeak += Math.max(r, t);
  }

  const avgRxBps = sumRx / prior.length;
  const avgTxBps = sumTx / prior.length;
  const avgPeakBps = sumPeak / prior.length;

  const latestRxBps = Number.isFinite(latest.rxBps) && latest.rxBps > 0 ? latest.rxBps : 0;
  const latestTxBps = Number.isFinite(latest.txBps) && latest.txBps > 0 ? latest.txBps : 0;
  const latestPeakBps = Math.max(latestRxBps, latestTxBps);

  const rxExceeds =
    latestRxBps >= MIN_SPARKLINE_EXCEED_BPS &&
    (avgRxBps > 0 ? latestRxBps > avgRxBps * 1.02 : latestRxBps >= MIN_ZERO_BASELINE_BURST_BPS);
  const txExceeds =
    latestTxBps >= MIN_SPARKLINE_EXCEED_BPS &&
    (avgTxBps > 0 ? latestTxBps > avgTxBps * 1.02 : latestTxBps >= MIN_ZERO_BASELINE_BURST_BPS);

  const peakExceeds =
    latestPeakBps >= MIN_SPARKLINE_EXCEED_BPS &&
    (avgPeakBps > 0 ? latestPeakBps > avgPeakBps * 1.02 : latestPeakBps >= MIN_ZERO_BASELINE_BURST_BPS);

  const exceedsAverage = peakExceeds || rxExceeds || txExceeds;
  const excessDirection: SparklineHistoricalSummary['excessDirection'] =
    rxExceeds && txExceeds ? 'both' : rxExceeds ? 'rx' : txExceeds ? 'tx' : 'none';

  const ratioToAverage =
    avgPeakBps > 0
      ? Math.round((latestPeakBps / avgPeakBps) * 100) / 100
      : latestPeakBps >= MIN_ZERO_BASELINE_BURST_BPS
      ? 2
      : 0;

  let surgeSeverity: SparklineHistoricalSummary['surgeSeverity'] = 'normal';
  if (exceedsAverage) {
    if ((avgPeakBps > 0 && latestPeakBps >= avgPeakBps * 1.5) || (avgPeakBps === 0 && latestPeakBps >= 1_000_000)) {
      surgeSeverity = 'surge';
    } else {
      surgeSeverity = 'elevated';
    }
  }

  return {
    sampleCount: samples.length,
    baselineCount: prior.length,
    avgRxBps,
    avgTxBps,
    avgPeakBps,
    latestRxBps,
    latestTxBps,
    latestPeakBps,
    exceedsAverage,
    ratioToAverage,
    excessDirection,
    surgeSeverity,
  };
}

// ============================================================================
// Port CRC / Drop / Error Packet Real-Time Rate & Alerting (v2.13.0)
// ============================================================================

export const SNMP_PORT_ERROR_THRESHOLDS_KEY = 'grid_snmp_port_error_thresholds_v1';
export const SNMP_PORT_ERROR_LOGS_KEY = 'grid_snmp_port_error_logs_v1';
export const MAX_PORT_ERROR_LOGS = 150;

export interface SnmpPortErrorThresholds {
  enabled: boolean;
  warnErrorDelta: number;
  criticalErrorDelta: number;
  warnDiscardDelta: number;
  criticalDiscardDelta: number;
}

export const DEFAULT_SNMP_PORT_ERROR_THRESHOLDS: SnmpPortErrorThresholds = {
  enabled: true,
  warnErrorDelta: 1,
  criticalErrorDelta: 25,
  warnDiscardDelta: 10,
  criticalDiscardDelta: 100,
};

export interface SnmpPortErrorRate {
  inErrorsDelta: number;
  outErrorsDelta: number;
  fcsErrorsDelta: number;
  alignmentErrorsDelta: number;
  lateCollisionsDelta: number;
  discardsDelta: number;
  totalErrorDelta: number;
  totalFaultDelta: number;
  errorRatePerSec: number;
  discardRatePerSec: number;
  sampleIntervalSec: number;
  updatedAtMs: number;
  level: PortThroughputLevel;
  counterReset?: boolean;
}

export interface SnmpPortHealthEvent {
  id: string;
  ts: number;
  switchIp: string;
  switchName: string;
  ifIndex: number;
  portName: string;
  portAlias?: string;
  level: 'warn' | 'critical';
  inErrorsDelta: number;
  outErrorsDelta: number;
  fcsErrorsDelta: number;
  alignmentErrorsDelta: number;
  lateCollisionsDelta: number;
  discardsDelta: number;
  totalErrorDelta: number;
  errorRatePerSec: number;
  discardRatePerSec: number;
}

export function sanitizeSnmpPortErrorThresholds(raw: unknown): SnmpPortErrorThresholds {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SNMP_PORT_ERROR_THRESHOLDS };
  }
  const r = raw as Record<string, unknown>;
  const clamp = (v: unknown, def: number, min: number, max: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return def;
    return Math.max(min, Math.min(max, Math.round(n)));
  };
  const warnErr = clamp(r.warnErrorDelta, DEFAULT_SNMP_PORT_ERROR_THRESHOLDS.warnErrorDelta, 1, 10000);
  const critErr = Math.max(
    warnErr + 1,
    clamp(r.criticalErrorDelta, DEFAULT_SNMP_PORT_ERROR_THRESHOLDS.criticalErrorDelta, 2, 100000)
  );
  const warnDisc = clamp(r.warnDiscardDelta, DEFAULT_SNMP_PORT_ERROR_THRESHOLDS.warnDiscardDelta, 1, 50000);
  const critDisc = Math.max(
    warnDisc + 1,
    clamp(r.criticalDiscardDelta, DEFAULT_SNMP_PORT_ERROR_THRESHOLDS.criticalDiscardDelta, 2, 500000)
  );
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_SNMP_PORT_ERROR_THRESHOLDS.enabled,
    warnErrorDelta: warnErr,
    criticalErrorDelta: critErr,
    warnDiscardDelta: warnDisc,
    criticalDiscardDelta: critDisc,
  };
}

export function loadSnmpPortErrorThresholds(): SnmpPortErrorThresholds {
  if (typeof window === 'undefined') return { ...DEFAULT_SNMP_PORT_ERROR_THRESHOLDS };
  try {
    const raw = window.localStorage.getItem(SNMP_PORT_ERROR_THRESHOLDS_KEY);
    if (!raw) return { ...DEFAULT_SNMP_PORT_ERROR_THRESHOLDS };
    return sanitizeSnmpPortErrorThresholds(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SNMP_PORT_ERROR_THRESHOLDS };
  }
}

export function saveSnmpPortErrorThresholds(next: SnmpPortErrorThresholds): SnmpPortErrorThresholds {
  const clean = sanitizeSnmpPortErrorThresholds(next);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SNMP_PORT_ERROR_THRESHOLDS_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function loadSnmpPortErrorLogs(): SnmpPortHealthEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SNMP_PORT_ERROR_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.ts === 'number')
      .slice(0, MAX_PORT_ERROR_LOGS);
  } catch {
    return [];
  }
}

export function saveSnmpPortErrorLogs(logs: SnmpPortHealthEvent[]): SnmpPortHealthEvent[] {
  const trimmed = logs.slice(0, MAX_PORT_ERROR_LOGS);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SNMP_PORT_ERROR_LOGS_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore storage quota errors
    }
  }
  return trimmed;
}

export function prependPortErrorLogs(
  existing: SnmpPortHealthEvent[],
  incoming: SnmpPortHealthEvent[],
  maxLogs: number = MAX_PORT_ERROR_LOGS
): SnmpPortHealthEvent[] {
  if (incoming.length === 0) return existing;
  const merged = [...incoming, ...existing];
  const seen = new Set<string>();
  const deduped: SnmpPortHealthEvent[] = [];
  for (const item of merged) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    deduped.push(item);
    if (deduped.length >= maxLogs) break;
  }
  return deduped;
}

function safeCounterDelta(prevVal: number | undefined, currVal: number | undefined): { delta: number; reset: boolean } {
  if (typeof prevVal !== 'number' || typeof currVal !== 'number' || prevVal < 0 || currVal < 0) {
    return { delta: 0, reset: false };
  }
  if (currVal < prevVal) {
    return { delta: 0, reset: true };
  }
  return { delta: currVal - prevVal, reset: false };
}

export function evaluatePortErrorLevel(
  totalErrorDelta: number,
  discardsDelta: number,
  thresholds: SnmpPortErrorThresholds = DEFAULT_SNMP_PORT_ERROR_THRESHOLDS
): PortThroughputLevel {
  if (!thresholds.enabled) return 'normal';
  if (
    totalErrorDelta >= thresholds.criticalErrorDelta ||
    discardsDelta >= thresholds.criticalDiscardDelta
  ) {
    return 'critical';
  }
  if (
    totalErrorDelta >= thresholds.warnErrorDelta ||
    discardsDelta >= thresholds.warnDiscardDelta
  ) {
    return 'warn';
  }
  return 'normal';
}

/**
 * Computes per-port CRC/FCS, alignment, late-collision, interface error, and discard
 * deltas across consecutive SNMP polling snapshots.
 */
export function computePortErrorRates(
  prev: SnmpL2MappingResult | null | undefined,
  next: SnmpL2MappingResult | null | undefined,
  thresholds: SnmpPortErrorThresholds = DEFAULT_SNMP_PORT_ERROR_THRESHOLDS,
  existing: Record<string, SnmpPortErrorRate> = {}
): Record<string, SnmpPortErrorRate> {
  if (!prev || !next || !Array.isArray(prev.switches) || !Array.isArray(next.switches)) {
    return existing;
  }

  const prevSwitchMap = new Map(prev.switches.map((sw) => [sw.switchIp, sw]));
  const updated: Record<string, SnmpPortErrorRate> = { ...existing };
  let changed = false;

  for (const nextSw of next.switches) {
    if (nextSw.error || !Array.isArray(nextSw.ports)) continue;
    const prevSw = prevSwitchMap.get(nextSw.switchIp);
    if (!prevSw || prevSw.error || !Array.isArray(prevSw.ports)) continue;

    const prevTs = prevSw.polledAtMs || prev.mappedAtMs;
    const nextTs = nextSw.polledAtMs || next.mappedAtMs || Date.now();
    const dtSec = (nextTs - prevTs) / 1000;
    if (!Number.isFinite(dtSec) || dtSec <= 0.5 || dtSec > 3600) {
      continue;
    }

    const prevPorts = new Map(prevSw.ports.map((p) => [p.ifIndex, p]));
    for (const np of nextSw.ports) {
      const pp = prevPorts.get(np.ifIndex);
      if (!pp) continue;

      const dInErr = safeCounterDelta(pp.inErrors ?? 0, np.inErrors ?? 0);
      const dOutErr = safeCounterDelta(pp.outErrors ?? 0, np.outErrors ?? 0);
      const dFcs = safeCounterDelta(pp.fcsErrors ?? 0, np.fcsErrors ?? 0);
      const dAlign = safeCounterDelta(pp.alignmentErrors ?? 0, np.alignmentErrors ?? 0);
      const dLate = safeCounterDelta(pp.lateCollisions ?? 0, np.lateCollisions ?? 0);
      const dInDisc = safeCounterDelta(pp.inDiscards ?? 0, np.inDiscards ?? 0);
      const dOutDisc = safeCounterDelta(pp.outDiscards ?? 0, np.outDiscards ?? 0);

      const counterReset =
        dInErr.reset || dOutErr.reset || dFcs.reset || dAlign.reset || dLate.reset || dInDisc.reset || dOutDisc.reset;

      const totalErrorDelta = dInErr.delta + dOutErr.delta + dFcs.delta + dAlign.delta + dLate.delta;
      const discardsDelta = dInDisc.delta + dOutDisc.delta;
      const totalFaultDelta = totalErrorDelta + discardsDelta;

      const level = counterReset
        ? 'normal'
        : evaluatePortErrorLevel(totalErrorDelta, discardsDelta, thresholds);

      const key = getPortTrafficRateKey(nextSw.switchIp, np.ifIndex);
      updated[key] = {
        inErrorsDelta: dInErr.delta,
        outErrorsDelta: dOutErr.delta,
        fcsErrorsDelta: dFcs.delta,
        alignmentErrorsDelta: dAlign.delta,
        lateCollisionsDelta: dLate.delta,
        discardsDelta,
        totalErrorDelta,
        totalFaultDelta,
        errorRatePerSec: Math.round((totalErrorDelta / dtSec) * 100) / 100,
        discardRatePerSec: Math.round((discardsDelta / dtSec) * 100) / 100,
        sampleIntervalSec: Math.round(dtSec * 10) / 10,
        updatedAtMs: nextTs,
        level,
        counterReset,
      };
      changed = true;
    }
  }

  return changed ? updated : existing;
}

export function evaluatePortErrorAlerts(params: {
  snmpL2Map: SnmpL2MappingResult | null | undefined;
  errorRates: Record<string, SnmpPortErrorRate>;
  thresholds?: SnmpPortErrorThresholds;
  rules?: SnmpBandwidthAlertRules;
  cooldownMap: Record<string, PortAlertCooldownEntry>;
  nowMs?: number;
}): {
  newEvents: SnmpPortHealthEvent[];
  nextCooldownMap: Record<string, PortAlertCooldownEntry>;
} {
  const {
    snmpL2Map,
    errorRates,
    thresholds = DEFAULT_SNMP_PORT_ERROR_THRESHOLDS,
    rules = DEFAULT_SNMP_BANDWIDTH_ALERT_RULES,
    cooldownMap,
    nowMs = Date.now(),
  } = params;

  const nextCooldownMap: Record<string, PortAlertCooldownEntry> = { ...cooldownMap };
  const newEvents: SnmpPortHealthEvent[] = [];

  if (!snmpL2Map?.switches || !thresholds.enabled) {
    return { newEvents, nextCooldownMap };
  }

  const cooldownMs = Math.max(1, rules.cooldownMinutes) * 60_000;

  for (const sw of snmpL2Map.switches) {
    if (sw.error || !Array.isArray(sw.ports)) continue;
    const swName = sw.sysName || sw.switchIp;

    for (const port of sw.ports) {
      const key = getPortTrafficRateKey(sw.switchIp, port.ifIndex);
      const errRate = errorRates[key];
      if (!errRate || errRate.counterReset) continue;
      if (errRate.level !== 'warn' && errRate.level !== 'critical') continue;

      if (errRate.level === 'warn' && !rules.alertOnWarn && errRate.fcsErrorsDelta === 0) continue;
      if (errRate.level === 'critical' && !rules.alertOnCritical) continue;

      const prevCooldown = cooldownMap[key];
      const escalated =
        prevCooldown && prevCooldown.level === 'warn' && errRate.level === 'critical';
      const cooledDown = !prevCooldown || nowMs - prevCooldown.ts >= cooldownMs || escalated;
      if (!cooledDown) continue;

      newEvents.push({
        id: `err:${key}:${errRate.level}:${nowMs}`,
        ts: nowMs,
        switchIp: sw.switchIp,
        switchName: swName,
        ifIndex: port.ifIndex,
        portName: port.portName,
        portAlias: port.alias || undefined,
        level: errRate.level,
        inErrorsDelta: errRate.inErrorsDelta,
        outErrorsDelta: errRate.outErrorsDelta,
        fcsErrorsDelta: errRate.fcsErrorsDelta,
        alignmentErrorsDelta: errRate.alignmentErrorsDelta,
        lateCollisionsDelta: errRate.lateCollisionsDelta,
        discardsDelta: errRate.discardsDelta,
        totalErrorDelta: errRate.totalErrorDelta,
        errorRatePerSec: errRate.errorRatePerSec,
        discardRatePerSec: errRate.discardRatePerSec,
      });
      nextCooldownMap[key] = { ts: nowMs, level: errRate.level };
    }
  }

  newEvents.sort((a, b) => {
    if (a.level !== b.level) return a.level === 'critical' ? -1 : 1;
    return b.totalErrorDelta - a.totalErrorDelta || b.discardsDelta - a.discardsDelta;
  });

  return { newEvents, nextCooldownMap };
}

export function buildPortHealthCsv(
  logs: SnmpPortHealthEvent[],
  lang: 'ko' | 'en' = 'ko'
): string {
  const isKo = lang === 'ko';
  const headers = isKo
    ? ['발생시각', '심각도', '스위치명', '스위치IP', '포트', '별칭', '수신에러(+)', '송신에러(+)', 'CRC/FCS(+)', '정렬오류(+)', '지연충돌(+)', '드롭(+)', '총오류(+)', '오류율(/s)', '드롭율(/s)']
    : ['Timestamp', 'Severity', 'SwitchName', 'SwitchIP', 'Port', 'Alias', 'InErrDelta', 'OutErrDelta', 'FcsCrcDelta', 'AlignErrDelta', 'LateCollDelta', 'DiscardDelta', 'TotalErrDelta', 'ErrPerSec', 'DiscardPerSec'];

  const rows = logs.map((ev) => [
    new Date(ev.ts).toISOString(),
    ev.level.toUpperCase(),
    ev.switchName,
    ev.switchIp,
    ev.portName,
    ev.portAlias || '',
    ev.inErrorsDelta,
    ev.outErrorsDelta,
    ev.fcsErrorsDelta,
    ev.alignmentErrorsDelta,
    ev.lateCollisionsDelta,
    ev.discardsDelta,
    ev.totalErrorDelta,
    ev.errorRatePerSec.toFixed(2),
    ev.discardRatePerSec.toFixed(2),
  ]);

  return [
    headers.map(sanitizeCsvField).join(','),
    ...rows.map((r) => r.map(sanitizeCsvField).join(',')),
  ].join('\r\n');
}

// ============================================================================
// Port Link Flap & MAC Move Real-Time Detection (v2.14.0)
// ============================================================================

export const SNMP_LINK_FLAP_LOGS_KEY = 'grid_snmp_link_flap_logs_v1';
export const SNMP_MAC_MOVE_LOGS_KEY = 'grid_snmp_mac_move_logs_v1';
export const MAX_ANOMALY_LOGS = 120;
export const LINK_FLAP_WINDOW_MS = 10 * 60_000;

export interface PortFlapTrackerEntry {
  lastStatus: 'up' | 'down' | 'other';
  transitionTimestamps: number[];
}

export interface SnmpLinkFlapEvent {
  id: string;
  ts: number;
  switchIp: string;
  switchName: string;
  ifIndex: number;
  portName: string;
  portAlias?: string;
  fromStatus: 'up' | 'down' | 'other';
  toStatus: 'up' | 'down' | 'other';
  windowTransitions: number;
  level: 'warn' | 'critical';
}

export interface SnmpMacMoveEvent {
  id: string;
  ts: number;
  mac: string;
  switchIp: string;
  switchName: string;
  fromPort: string;
  toPort: string;
  fromVlanId?: number;
  toVlanId?: number;
  level: 'warn' | 'critical';
  involvesUplink?: boolean;
}

export interface TopologyEdgeHealthOverlay {
  switchIp: string;
  portName: string;
  ifIndex: number;
  vlanIds: number[];
  nativeVlanId?: number;
  taggedVlanIds?: number[];
  poeStatus?: string;
  poePowerMw?: number;
  fcsErrors: number;
  errorSum: number;
  errorDelta: number;
  discardDelta: number;
  errorLevel: PortThroughputLevel;
  flapCount: number;
  macMoveCount: number;
  severity: 'normal' | 'warn' | 'critical';
  hasPoeFault: boolean;
  badgeText: string;
}

function normalizeOperStatus(status: string | undefined): 'up' | 'down' | 'other' {
  const s = (status || '').toLowerCase();
  if (s === 'up') return 'up';
  if (s === 'down') return 'down';
  return 'other';
}

export function loadSnmpLinkFlapLogs(): SnmpLinkFlapEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SNMP_LINK_FLAP_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.ts === 'number')
      .slice(0, MAX_ANOMALY_LOGS);
  } catch {
    return [];
  }
}

export function saveSnmpLinkFlapLogs(logs: SnmpLinkFlapEvent[]): SnmpLinkFlapEvent[] {
  const trimmed = logs.slice(0, MAX_ANOMALY_LOGS);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SNMP_LINK_FLAP_LOGS_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore quota error
    }
  }
  return trimmed;
}

export function loadSnmpMacMoveLogs(): SnmpMacMoveEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SNMP_MAC_MOVE_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.ts === 'number')
      .slice(0, MAX_ANOMALY_LOGS);
  } catch {
    return [];
  }
}

export function saveSnmpMacMoveLogs(logs: SnmpMacMoveEvent[]): SnmpMacMoveEvent[] {
  const trimmed = logs.slice(0, MAX_ANOMALY_LOGS);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SNMP_MAC_MOVE_LOGS_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore quota error
    }
  }
  return trimmed;
}

export function prependAnomalyLogs<T extends { id: string }>(
  existing: T[],
  incoming: T[],
  maxLogs = MAX_ANOMALY_LOGS
): T[] {
  if (incoming.length === 0) return existing;
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of [...incoming, ...existing]) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
    if (out.length >= maxLogs) break;
  }
  return out;
}

/**
 * Detects port operStatus transitions (Link Up/Down flapping) across consecutive SNMP polls.
 * Tracks a rolling window of transitions per port to classify warn (2-3) vs critical (>=4).
 */
export function detectPortLinkFlaps(params: {
  prevMap: SnmpL2MappingResult | null | undefined;
  nextMap: SnmpL2MappingResult | null | undefined;
  tracker: Record<string, PortFlapTrackerEntry>;
  nowMs?: number;
  windowMs?: number;
}): {
  newEvents: SnmpLinkFlapEvent[];
  nextTracker: Record<string, PortFlapTrackerEntry>;
} {
  const {
    prevMap,
    nextMap,
    tracker,
    nowMs = Date.now(),
    windowMs = LINK_FLAP_WINDOW_MS,
  } = params;

  if (!nextMap?.switches || nextMap.switches.length === 0) {
    return { newEvents: [], nextTracker: tracker };
  }

  const nextTracker: Record<string, PortFlapTrackerEntry> = { ...tracker };
  const prevSwitchMap = new Map((prevMap?.switches || []).map((s) => [s.switchIp, s]));
  const newEvents: SnmpLinkFlapEvent[] = [];

  for (const sw of nextMap.switches) {
    if (!sw.switchIp || sw.error || !Array.isArray(sw.ports)) continue;
    const swName = sw.sysName || sw.switchIp;
    const prevSw = prevSwitchMap.get(sw.switchIp);
    const prevPortMap = new Map((prevSw?.ports || []).map((p) => [p.ifIndex, p]));

    for (const port of sw.ports) {
      const key = getPortTrafficRateKey(sw.switchIp, port.ifIndex);
      const currStatus = normalizeOperStatus(port.operStatus);
      const prevEntry = nextTracker[key];
      const prevPort = prevPortMap.get(port.ifIndex);
      const priorStatus = prevEntry?.lastStatus ?? (prevPort ? normalizeOperStatus(prevPort.operStatus) : undefined);

      const recentTs = (prevEntry?.transitionTimestamps || []).filter((t) => nowMs - t <= windowMs);

      if (priorStatus && priorStatus !== currStatus && (priorStatus === 'up' || currStatus === 'up')) {
        const nextTsList = [...recentTs, nowMs];
        const count = nextTsList.length;
        const level: 'warn' | 'critical' = count >= 4 ? 'critical' : 'warn';
        newEvents.push({
          id: `flap:${key}:${nowMs}:${currStatus}`,
          ts: nowMs,
          switchIp: sw.switchIp,
          switchName: swName,
          ifIndex: port.ifIndex,
          portName: port.portName,
          portAlias: port.alias || undefined,
          fromStatus: priorStatus,
          toStatus: currStatus,
          windowTransitions: count,
          level,
        });
        nextTracker[key] = {
          lastStatus: currStatus,
          transitionTimestamps: nextTsList,
        };
      } else {
        nextTracker[key] = {
          lastStatus: currStatus,
          transitionTimestamps: recentTs,
        };
      }
    }
  }

  return { newEvents, nextTracker };
}

/**
 * Detects MAC address movements between distinct ports on the same switch across polls.
 * Useful for catching loops, rogue bridges, or unplanned patch-cable re-plugging.
 */
export function detectMacMoves(params: {
  prevMap: SnmpL2MappingResult | null | undefined;
  nextMap: SnmpL2MappingResult | null | undefined;
  nowMs?: number;
}): SnmpMacMoveEvent[] {
  const { prevMap, nextMap, nowMs = Date.now() } = params;
  if (!prevMap?.switches || !nextMap?.switches) return [];

  const prevSwitchMap = new Map(prevMap.switches.map((s) => [s.switchIp, s]));
  const events: SnmpMacMoveEvent[] = [];

  for (const sw of nextMap.switches) {
    if (!sw.switchIp || sw.error || !Array.isArray(sw.fdbEntries) || sw.fdbEntries.length === 0) continue;
    const prevSw = prevSwitchMap.get(sw.switchIp);
    if (!prevSw || prevSw.error || !Array.isArray(prevSw.fdbEntries) || prevSw.fdbEntries.length === 0) continue;

    const uplinkPorts = new Set<string>();
    for (const p of sw.ports || []) {
      if (p.isUplink || p.isTrunk) {
        uplinkPorts.add(p.portName);
        if (p.normalizedPort) uplinkPorts.add(p.normalizedPort);
      }
    }

    const prevMacPort = new Map<string, { portName: string; vlanId?: number }>();
    for (const entry of prevSw.fdbEntries) {
      const mac = (entry.mac || '').trim().toUpperCase();
      if (!mac || !entry.portName) continue;
      if (!prevMacPort.has(mac)) {
        prevMacPort.set(mac, { portName: entry.portName, vlanId: entry.vlanId });
      }
    }

    const seenInCurr = new Set<string>();
    for (const entry of sw.fdbEntries) {
      const mac = (entry.mac || '').trim().toUpperCase();
      if (!mac || !entry.portName || seenInCurr.has(mac)) continue;
      seenInCurr.add(mac);

      const prevLoc = prevMacPort.get(mac);
      if (!prevLoc) continue;
      if (prevLoc.portName.toLowerCase() === entry.portName.toLowerCase()) continue;

      const involvesUplink = uplinkPorts.has(prevLoc.portName) || uplinkPorts.has(entry.portName);
      events.push({
        id: `macmove:${sw.switchIp}:${mac}:${entry.portName}:${nowMs}`,
        ts: nowMs,
        mac,
        switchIp: sw.switchIp,
        switchName: sw.sysName || sw.switchIp,
        fromPort: prevLoc.portName,
        toPort: entry.portName,
        fromVlanId: prevLoc.vlanId,
        toVlanId: entry.vlanId,
        level: involvesUplink ? 'warn' : 'critical',
        involvesUplink,
      });
    }
  }

  return events.slice(0, 40);
}

export function buildLinkFlapCsv(logs: SnmpLinkFlapEvent[], lang: 'ko' | 'en' = 'ko'): string {
  const isKo = lang === 'ko';
  const headers = isKo
    ? ['발생시각', '심각도', '스위치명', '스위치IP', '포트', '별칭', '이전상태', '변경상태', '10분전환수']
    : ['Timestamp', 'Severity', 'SwitchName', 'SwitchIP', 'Port', 'Alias', 'FromStatus', 'ToStatus', 'Transitions10m'];
  const rows = logs.map((ev) => [
    new Date(ev.ts).toISOString(),
    ev.level.toUpperCase(),
    ev.switchName,
    ev.switchIp,
    ev.portName,
    ev.portAlias || '',
    ev.fromStatus.toUpperCase(),
    ev.toStatus.toUpperCase(),
    ev.windowTransitions,
  ]);
  return [
    headers.map(sanitizeCsvField).join(','),
    ...rows.map((r) => r.map(sanitizeCsvField).join(',')),
  ].join('\r\n');
}

export function buildMacMoveCsv(logs: SnmpMacMoveEvent[], lang: 'ko' | 'en' = 'ko'): string {
  const isKo = lang === 'ko';
  const headers = isKo
    ? ['발생시각', '심각도', 'MAC주소', '스위치명', '스위치IP', '이전포트', '이동포트', '이전VLAN', '이동VLAN', '업링크포함']
    : ['Timestamp', 'Severity', 'MAC', 'SwitchName', 'SwitchIP', 'FromPort', 'ToPort', 'FromVLAN', 'ToVLAN', 'InvolvesUplink'];
  const rows = logs.map((ev) => [
    new Date(ev.ts).toISOString(),
    ev.level.toUpperCase(),
    ev.mac,
    ev.switchName,
    ev.switchIp,
    ev.fromPort,
    ev.toPort,
    ev.fromVlanId ?? '',
    ev.toVlanId ?? '',
    ev.involvesUplink ? 'YES' : 'NO',
  ]);
  return [
    headers.map(sanitizeCsvField).join(','),
    ...rows.map((r) => r.map(sanitizeCsvField).join(',')),
  ].join('\r\n');
}

/**
 * Collects all distinct VLAN IDs known across topology nodes and SNMP switch ports.
 */
export function collectAvailableTopologyVlans(
  nodes: Array<{ vlanId?: number; voiceVlanId?: number }>,
  snmpL2Map: SnmpL2MappingResult | null | undefined
): number[] {
  const set = new Set<number>();
  for (const n of nodes) {
    if (typeof n.vlanId === 'number' && n.vlanId > 0) set.add(n.vlanId);
    if (typeof n.voiceVlanId === 'number' && n.voiceVlanId > 0) set.add(n.voiceVlanId);
  }
  for (const sw of snmpL2Map?.switches || []) {
    for (const p of sw.ports || []) {
      if (typeof p.nativeVlanId === 'number' && p.nativeVlanId > 0) set.add(p.nativeVlanId);
      for (const tv of p.taggedVlanIds || []) {
        if (typeof tv === 'number' && tv > 0) set.add(tv);
      }
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

/**
 * Counts how many non-gateway active/discovered devices belong to each VLAN ID.
 */
export function collectTopologyVlanCounts(
  nodes: Array<{ ip: string; vlanId?: number; voiceVlanId?: number; isGateway?: boolean; isActive?: boolean; tier?: string }>
): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const n of nodes) {
    if (n.isGateway || n.tier === 'gateway') continue;
    if (n.isActive === false) continue;
    const seenForNode = new Set<number>();
    if (typeof n.vlanId === 'number' && n.vlanId > 0) seenForNode.add(n.vlanId);
    if (typeof n.voiceVlanId === 'number' && n.voiceVlanId > 0) seenForNode.add(n.voiceVlanId);
    for (const vid of seenForNode) {
      counts[vid] = (counts[vid] || 0) + 1;
    }
  }
  return counts;
}

/**
 * Resolves PoE draw/fault, CRC/error/drop deltas, tagged VLANs, and recent flap/MAC-move counts
 * for a TopologyEdge to power the PoE/CRC overlay and Inspector detail strip.
 */
export function resolveTopologyEdgeHealthOverlay(
  edge: Pick<
    TopologyEdge,
    'fromIp' | 'toIp' | 'relation' | 'switchIp' | 'switchPort' | 'localPort' | 'remotePort' | 'vlanId'
  >,
  snmpL2Map: SnmpL2MappingResult | null | undefined,
  portErrorRates: Record<string, SnmpPortErrorRate> | undefined,
  linkFlapLogs: SnmpLinkFlapEvent[] = [],
  macMoveLogs: SnmpMacMoveEvent[] = []
): TopologyEdgeHealthOverlay | null {
  if (!snmpL2Map?.switches) return null;

  const candidatePairs: Array<{ swIp: string; portHint?: string }> = [];
  if (edge.switchIp) {
    candidatePairs.push({ swIp: edge.switchIp, portHint: edge.switchPort || edge.localPort });
  }
  if (edge.relation === 'switch_to_switch') {
    if (edge.fromIp && edge.localPort) candidatePairs.push({ swIp: edge.fromIp, portHint: edge.localPort });
    if (edge.toIp && edge.remotePort) candidatePairs.push({ swIp: edge.toIp, portHint: edge.remotePort });
  } else if (edge.fromIp && (edge.switchPort || edge.localPort)) {
    candidatePairs.push({ swIp: edge.fromIp, portHint: edge.switchPort || edge.localPort });
  }

  for (const pair of candidatePairs) {
    if (!pair.swIp || !pair.portHint) continue;
    const sw = snmpL2Map.switches.find((s) => s.switchIp === pair.swIp);
    if (!sw?.ports || sw.ports.length === 0) continue;
    const portInfo = findMatchingPortInSwitch(sw.ports, pair.portHint);
    if (!portInfo) continue;

    const rateKey = getPortTrafficRateKey(sw.switchIp, portInfo.ifIndex);
    const errRate = portErrorRates?.[rateKey];
    const vlanSet = new Set<number>();
    if (typeof edge.vlanId === 'number' && edge.vlanId > 0) vlanSet.add(edge.vlanId);
    if (typeof portInfo.nativeVlanId === 'number' && portInfo.nativeVlanId > 0) vlanSet.add(portInfo.nativeVlanId);
    for (const tv of portInfo.taggedVlanIds || []) {
      if (tv > 0) vlanSet.add(tv);
    }

    const fcsErrors = portInfo.fcsErrors ?? 0;
    const errorSum = (portInfo.inErrors ?? 0) + (portInfo.outErrors ?? 0);
    const errorDelta = errRate && !errRate.counterReset ? errRate.totalErrorDelta : 0;
    const discardDelta = errRate && !errRate.counterReset ? errRate.discardsDelta : 0;
    const errorLevel: PortThroughputLevel = errRate && !errRate.counterReset ? errRate.level : 'normal';
    const hasPoeFault = portInfo.poeStatus === 'fault';
    const portNorm = portInfo.portName.toLowerCase();

    const flapCount = linkFlapLogs.filter(
      (f) => f.switchIp === sw.switchIp && f.portName.toLowerCase() === portNorm
    ).length;
    const macMoveCount = macMoveLogs.filter(
      (m) =>
        m.switchIp === sw.switchIp &&
        (m.fromPort.toLowerCase() === portNorm || m.toPort.toLowerCase() === portNorm)
    ).length;

    let severity: 'normal' | 'warn' | 'critical' = 'normal';
    if (hasPoeFault || errorLevel === 'critical' || flapCount >= 4) {
      severity = 'critical';
    } else if (errorLevel === 'warn' || flapCount > 0 || macMoveCount > 0 || fcsErrors > 0) {
      severity = 'warn';
    }

    const parts: string[] = [];
    if (hasPoeFault) parts.push('PoE!');
    else if (portInfo.poePowerMw && portInfo.poePowerMw > 0) {
      parts.push(`${(portInfo.poePowerMw / 1000).toFixed(1)}W`);
    }
    if (errorDelta > 0) parts.push(`ERR+${errorDelta}`);
    else if (fcsErrors > 0) parts.push(`CRC:${fcsErrors}`);
    if (flapCount > 0) parts.push(`FLAP:${flapCount}`);
    if (macMoveCount > 0) parts.push(`MOV:${macMoveCount}`);

    return {
      switchIp: sw.switchIp,
      portName: portInfo.portName,
      ifIndex: portInfo.ifIndex,
      vlanIds: Array.from(vlanSet).sort((a, b) => a - b),
      nativeVlanId: portInfo.nativeVlanId,
      taggedVlanIds: portInfo.taggedVlanIds,
      poeStatus: portInfo.poeStatus,
      poePowerMw: portInfo.poePowerMw,
      fcsErrors,
      errorSum,
      errorDelta,
      discardDelta,
      errorLevel,
      flapCount,
      macMoveCount,
      severity,
      hasPoeFault,
      badgeText: parts.join(' '),
    };
  }

  return null;
}

/**
 * Checks whether a topology node belongs to the selected VLAN ID filter.
 * Always keeps gateway/core root nodes visible so hierarchy edges remain interpretable.
 */
export function doesNodeMatchVlanFilter(
  node: { ip: string; vlanId?: number; voiceVlanId?: number; isGateway?: boolean; isSwitch?: boolean },
  vlanId: number | 'all',
  snmpL2Map: SnmpL2MappingResult | null | undefined
): boolean {
  if (vlanId === 'all') return true;
  if (node.isGateway) return true;
  if (node.vlanId === vlanId || node.voiceVlanId === vlanId) return true;
  if (node.isSwitch && snmpL2Map?.switches) {
    const sw = snmpL2Map.switches.find((s) => s.switchIp === node.ip);
    if (sw?.ports?.some((p) => p.nativeVlanId === vlanId || (p.taggedVlanIds || []).includes(vlanId))) {
      return true;
    }
  }
  return false;
}

/**
 * Filters topology nodes by selected VLAN ID while preserving ancestor uplink chains
 * (intermediate unmanaged hubs / switches up to gateway) so filtered active devices remain connected.
 */
export function computeTopologyVlanFilterSubset<
  T extends {
    ip: string;
    parentIp?: string;
    tier?: string;
    vlanId?: number;
    voiceVlanId?: number;
    isGateway?: boolean;
    isSwitch?: boolean;
    isActive?: boolean;
  }
>(
  nodes: T[],
  gatewayIp: string | undefined,
  vlanId: number | 'all',
  snmpL2Map: SnmpL2MappingResult | null | undefined
): { filteredNodes: T[]; vlanMatchedIpSet: Set<string> } {
  if (vlanId === 'all') {
    return {
      filteredNodes: nodes,
      vlanMatchedIpSet: new Set(nodes.map((n) => n.ip)),
    };
  }

  const byIp = new Map(nodes.map((n) => [n.ip, n]));
  const matched = new Set<string>();
  for (const n of nodes) {
    const isGw = Boolean(n.isGateway || n.tier === 'gateway' || (gatewayIp && n.ip === gatewayIp));
    if (isGw) continue;
    if (n.isActive === false) continue;
    if (doesNodeMatchVlanFilter(n, vlanId, snmpL2Map)) {
      matched.add(n.ip);
    }
  }

  const keep = new Set<string>();
  if (gatewayIp && byIp.has(gatewayIp)) {
    keep.add(gatewayIp);
  }
  for (const n of nodes) {
    if (n.isGateway || n.tier === 'gateway') {
      keep.add(n.ip);
    }
  }

  matched.forEach((ip) => {
    keep.add(ip);
    let cur = byIp.get(ip)?.parentIp;
    const seen = new Set<string>([ip]);
    while (cur && !seen.has(cur) && byIp.has(cur)) {
      seen.add(cur);
      keep.add(cur);
      cur = byIp.get(cur)?.parentIp;
    }
  });

  return {
    filteredNodes: nodes.filter((n) => keep.has(n.ip)),
    vlanMatchedIpSet: matched,
  };
}
