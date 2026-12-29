import type { SnmpL2MappingResult } from '../types';
import type { SnmpDeviceHistoryRecord } from './snmpHistoryStore';
import type {
  SnmpBandwidthBreachEvent,
  SnmpLinkFlapEvent,
  SnmpMacMoveEvent,
  SnmpPortHealthEvent,
} from './snmpTrafficMonitor';

export type SlaTier = 'healthy' | 'warning' | 'degraded';

export interface SwitchSlaRow {
  switchIp: string;
  switchName: string;
  availabilityPct: number;
  downtimeMinutes: number;
  tier: SlaTier;
  totalSamples: number;
  incidentSamples: number;
  flapCount: number;
  macMoveCount: number;
  errorBurstCount: number;
  bwBreachCount: number;
  totalFaults: number;
}

export interface RepeatFaultPortRow {
  key: string;
  switchIp: string;
  switchName: string;
  portName: string;
  flapCount: number;
  macMoveCount: number;
  errorCount: number;
  bwBreachCount: number;
  totalFaults: number;
  weightedScore: number;
  estimatedAvailabilityPct: number;
  lastSeenTs: number;
  tier: SlaTier;
}

export interface SlaAnalyticsResult {
  windowMs: number;
  windowLabel: string;
  overallAvailabilityPct: number;
  totalSwitches: number;
  totalFaultEvents: number;
  switchRows: SwitchSlaRow[];
  topFaultPorts: RepeatFaultPortRow[];
}

export function slaTierFromPct(pct: number): SlaTier {
  if (pct >= 99.9) return 'healthy';
  if (pct >= 99.0) return 'warning';
  return 'degraded';
}

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 100;
  return Math.max(0, Math.min(100, round2(n)));
}

function escapeCsvCell(raw: unknown): string {
  let val = String(raw ?? '');
  if (/^\s*[=+\-@\t\r]/.test(val)) {
    val = `'${val}`;
  }
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

/**
 * Estimates switch & port SLA availability and ranks repeat-faulting ports within a rolling window.
 */
export function computeSlaAndRepeatFaults(params: {
  snmpL2Map?: SnmpL2MappingResult | null;
  deviceHistory?: SnmpDeviceHistoryRecord[];
  bwBreachLogs?: SnmpBandwidthBreachEvent[];
  portErrorLogs?: SnmpPortHealthEvent[];
  linkFlapLogs?: SnmpLinkFlapEvent[];
  macMoveLogs?: SnmpMacMoveEvent[];
  windowMs?: number;
  topN?: number;
  nowMs?: number;
}): SlaAnalyticsResult {
  const {
    snmpL2Map,
    deviceHistory = [],
    bwBreachLogs = [],
    portErrorLogs = [],
    linkFlapLogs = [],
    macMoveLogs = [],
    windowMs = 24 * 60 * 60 * 1000,
    topN = 5,
    nowMs = Date.now(),
  } = params;

  const cutoff = nowMs - Math.max(60_000, windowMs);
  const windowMinutes = Math.max(1, windowMs / 60_000);
  const windowLabel =
    windowMs >= 7 * 24 * 3600_000
      ? '7d'
      : windowMs >= 24 * 3600_000
      ? '24h'
      : `${Math.round(windowMs / 3600_000)}h`;

  const switchMeta = new Map<string, string>();
  const ensureSwitchName = (ip: string, name?: string) => {
    const clean = (ip || '').trim();
    if (!clean) return;
    const prev = switchMeta.get(clean);
    if (!prev || (prev === clean && name && name.trim())) {
      switchMeta.set(clean, name?.trim() || clean);
    }
  };

  for (const sw of snmpL2Map?.switches || []) {
    ensureSwitchName(sw.switchIp, sw.sysName);
  }

  interface SwAgg {
    samples: number;
    incidentSamples: number;
    flapCount: number;
    macMoveCount: number;
    errorBurstCount: number;
    bwBreachCount: number;
    downtimeMinutes: number;
  }

  const swAggMap = new Map<string, SwAgg>();
  const getSwAgg = (ip: string, name?: string): SwAgg => {
    ensureSwitchName(ip, name);
    let agg = swAggMap.get(ip);
    if (!agg) {
      agg = {
        samples: 0,
        incidentSamples: 0,
        flapCount: 0,
        macMoveCount: 0,
        errorBurstCount: 0,
        bwBreachCount: 0,
        downtimeMinutes: 0,
      };
      swAggMap.set(ip, agg);
    }
    return agg;
  };

  for (const sw of snmpL2Map?.switches || []) {
    if (sw.switchIp) getSwAgg(sw.switchIp, sw.sysName);
  }

  for (const h of deviceHistory) {
    if (!h?.switchIp || !Number.isFinite(h.timestampMs) || h.timestampMs < cutoff) continue;
    const agg = getSwAgg(h.switchIp, h.switchName);
    agg.samples += 1;
    const isIncident =
      (h.errorBurstPorts ?? 0) > 0 ||
      (h.totalFcsErrors ?? 0) > 0 ||
      (h.summary || '').includes('[INCIDENT');
    if (isIncident) {
      agg.incidentSamples += 1;
      agg.downtimeMinutes += 0.5; // conservative 30s degraded slot per incident sample
    }
  }

  interface PortAgg {
    switchIp: string;
    switchName: string;
    portName: string;
    flapCount: number;
    macMoveCount: number;
    errorCount: number;
    bwBreachCount: number;
    weightedScore: number;
    downtimeMinutes: number;
    lastSeenTs: number;
  }

  const portAggMap = new Map<string, PortAgg>();
  const getPortAgg = (switchIp: string, switchName: string | undefined, portName: string): PortAgg => {
    ensureSwitchName(switchIp, switchName);
    const resolvedName = switchMeta.get(switchIp) || switchIp;
    const key = `${switchIp}::${portName.trim().toLowerCase()}`;
    let p = portAggMap.get(key);
    if (!p) {
      p = {
        switchIp,
        switchName: resolvedName,
        portName: portName.trim(),
        flapCount: 0,
        macMoveCount: 0,
        errorCount: 0,
        bwBreachCount: 0,
        weightedScore: 0,
        downtimeMinutes: 0,
        lastSeenTs: 0,
      };
      portAggMap.set(key, p);
    }
    return p;
  };

  let totalFaultEvents = 0;

  for (const ev of linkFlapLogs) {
    if (!ev?.switchIp || !Number.isFinite(ev.ts) || ev.ts < cutoff) continue;
    const sw = getSwAgg(ev.switchIp, ev.switchName);
    sw.flapCount += 1;
    const dt = ev.level === 'critical' ? 2.5 : 1.0;
    sw.downtimeMinutes += dt;
    totalFaultEvents += 1;

    if (ev.portName) {
      const p = getPortAgg(ev.switchIp, ev.switchName, ev.portName);
      p.flapCount += 1;
      p.weightedScore += ev.level === 'critical' ? 5 : 3;
      p.downtimeMinutes += dt;
      p.lastSeenTs = Math.max(p.lastSeenTs, ev.ts);
    }
  }

  for (const ev of macMoveLogs) {
    if (!ev?.switchIp || !Number.isFinite(ev.ts) || ev.ts < cutoff) continue;
    const sw = getSwAgg(ev.switchIp, ev.switchName);
    sw.macMoveCount += 1;
    const dt = ev.level === 'critical' ? 1.5 : 0.5;
    sw.downtimeMinutes += dt;
    totalFaultEvents += 1;

    const targetPort = ev.toPort || ev.fromPort;
    if (targetPort) {
      const p = getPortAgg(ev.switchIp, ev.switchName, targetPort);
      p.macMoveCount += 1;
      p.weightedScore += ev.level === 'critical' ? 5 : 2;
      p.downtimeMinutes += dt;
      p.lastSeenTs = Math.max(p.lastSeenTs, ev.ts);
    }
  }

  for (const ev of portErrorLogs) {
    if (!ev?.switchIp || !Number.isFinite(ev.ts) || ev.ts < cutoff) continue;
    const sw = getSwAgg(ev.switchIp, ev.switchName);
    sw.errorBurstCount += 1;
    const dt = ev.level === 'critical' ? 2.0 : 0.75;
    sw.downtimeMinutes += dt;
    totalFaultEvents += 1;

    if (ev.portName) {
      const p = getPortAgg(ev.switchIp, ev.switchName, ev.portName);
      p.errorCount += 1;
      p.weightedScore += ev.level === 'critical' ? 4 : 2;
      p.downtimeMinutes += dt;
      p.lastSeenTs = Math.max(p.lastSeenTs, ev.ts);
    }
  }

  for (const ev of bwBreachLogs) {
    if (!ev?.switchIp || !Number.isFinite(ev.ts) || ev.ts < cutoff) continue;
    const sw = getSwAgg(ev.switchIp, ev.switchName);
    sw.bwBreachCount += 1;
    const dt = ev.level === 'critical' ? 0.5 : 0.15;
    sw.downtimeMinutes += dt;
    totalFaultEvents += 1;

    if (ev.portName) {
      const p = getPortAgg(ev.switchIp, ev.switchName, ev.portName);
      p.bwBreachCount += 1;
      p.weightedScore += ev.level === 'critical' ? 2 : 1;
      p.downtimeMinutes += dt;
      p.lastSeenTs = Math.max(p.lastSeenTs, ev.ts);
    }
  }

  const switchRows: SwitchSlaRow[] = [];
  for (const [ip, agg] of swAggMap.entries()) {
    const downtime = Math.min(windowMinutes, round2(agg.downtimeMinutes));
    const pct = clampPct(((windowMinutes - downtime) / windowMinutes) * 100);
    const totalFaults = agg.flapCount + agg.macMoveCount + agg.errorBurstCount + agg.bwBreachCount;
    switchRows.push({
      switchIp: ip,
      switchName: switchMeta.get(ip) || ip,
      availabilityPct: pct,
      downtimeMinutes: downtime,
      tier: slaTierFromPct(pct),
      totalSamples: agg.samples,
      incidentSamples: agg.incidentSamples,
      flapCount: agg.flapCount,
      macMoveCount: agg.macMoveCount,
      errorBurstCount: agg.errorBurstCount,
      bwBreachCount: agg.bwBreachCount,
      totalFaults,
    });
  }

  switchRows.sort((a, b) => a.availabilityPct - b.availabilityPct || b.totalFaults - a.totalFaults);

  const overallAvailabilityPct =
    switchRows.length > 0
      ? clampPct(switchRows.reduce((sum, r) => sum + r.availabilityPct, 0) / switchRows.length)
      : 100;

  const topFaultPorts: RepeatFaultPortRow[] = Array.from(portAggMap.entries())
    .map(([key, p]) => {
      const downtime = Math.min(windowMinutes, round2(p.downtimeMinutes));
      const pct = clampPct(((windowMinutes - downtime) / windowMinutes) * 100);
      const totalFaults = p.flapCount + p.macMoveCount + p.errorCount + p.bwBreachCount;
      return {
        key,
        switchIp: p.switchIp,
        switchName: p.switchName,
        portName: p.portName,
        flapCount: p.flapCount,
        macMoveCount: p.macMoveCount,
        errorCount: p.errorCount,
        bwBreachCount: p.bwBreachCount,
        totalFaults,
        weightedScore: p.weightedScore,
        estimatedAvailabilityPct: pct,
        lastSeenTs: p.lastSeenTs,
        tier: slaTierFromPct(pct),
      };
    })
    .filter((p) => p.totalFaults > 0)
    .sort((a, b) => b.weightedScore - a.weightedScore || b.totalFaults - a.totalFaults || b.lastSeenTs - a.lastSeenTs)
    .slice(0, Math.max(1, topN));

  return {
    windowMs,
    windowLabel,
    overallAvailabilityPct,
    totalSwitches: switchRows.length,
    totalFaultEvents,
    switchRows,
    topFaultPorts,
  };
}

export function exportSlaReportCsv(result: SlaAnalyticsResult): string {
  const lines: string[] = [
    ['Section', 'Switch Name', 'Switch IP', 'Port', 'Est. Availability % (Ref)', 'Est. Downtime (min)', 'Flaps', 'MAC Moves', 'Errors', 'BW Breaches', 'Total Faults', 'Tier'].join(','),
  ];
  for (const r of result.switchRows) {
    lines.push(
      [
        'SWITCH',
        escapeCsvCell(r.switchName),
        escapeCsvCell(r.switchIp),
        '',
        r.availabilityPct.toFixed(2),
        r.downtimeMinutes.toFixed(2),
        r.flapCount,
        r.macMoveCount,
        r.errorBurstCount,
        r.bwBreachCount,
        r.totalFaults,
        r.tier.toUpperCase(),
      ].join(',')
    );
  }
  for (const p of result.topFaultPorts) {
    lines.push(
      [
        'TOP_PORT',
        escapeCsvCell(p.switchName),
        escapeCsvCell(p.switchIp),
        escapeCsvCell(p.portName),
        p.estimatedAvailabilityPct.toFixed(2),
        '',
        p.flapCount,
        p.macMoveCount,
        p.errorCount,
        p.bwBreachCount,
        p.totalFaults,
        p.tier.toUpperCase(),
      ].join(',')
    );
  }
  return lines.join('\n');
}
