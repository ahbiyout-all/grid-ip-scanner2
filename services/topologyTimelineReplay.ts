import type { SnmpL2MappingResult } from '../types';
import type { SnmpDeviceHistoryRecord } from './snmpHistoryStore';
import type {
  SnmpBandwidthBreachEvent,
  SnmpLinkFlapEvent,
  SnmpMacMoveEvent,
  SnmpPortErrorRate,
  SnmpPortHealthEvent,
} from './snmpTrafficMonitor';
import { getPortTrafficRateKey, type SnmpPortTrafficRate } from './snmpPollScheduler';

export interface ReplaySwitchSnapshot {
  switchIp: string;
  switchName: string;
  rxMbps: number;
  txMbps: number;
  totalErrors: number;
  fcsErrors: number;
  discards: number;
  poeWatts: number;
  bwBreaches: number;
  errorEvents: number;
  flapEvents: number;
  macMoveEvents: number;
  severity: 'normal' | 'warn' | 'critical';
}

export interface TopologyReplayFrame {
  id: string;
  ts: number;
  label: string;
  switches: Record<string, ReplaySwitchSnapshot>;
  totalRxMbps: number;
  totalTxMbps: number;
  totalErrors: number;
  totalFcsErrors: number;
  totalBreaches: number;
  totalFlaps: number;
  totalMacMoves: number;
  severity: 'normal' | 'warn' | 'critical';
  sourceTags: Array<'history' | 'bw' | 'error' | 'flap' | 'mac'>;
}

export interface ReplaySwitchDelta {
  switchIp: string;
  rxDeltaMbps: number;
  txDeltaMbps: number;
  errorDelta: number;
  fcsDelta: number;
  discardDelta: number;
  flapDelta: number;
  macMoveDelta: number;
  statusChanged: boolean;
  direction: 'improved' | 'degraded' | 'shifted' | 'unchanged';
}

export interface ReplayLiveComparison {
  frameTs: number;
  bySwitch: Record<string, ReplaySwitchDelta>;
  changedSwitchCount: number;
  degradedSwitchCount: number;
  improvedSwitchCount: number;
}

const BUCKET_WINDOW_MS = 30_000;

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function elevateSeverity(
  current: 'normal' | 'warn' | 'critical',
  next: 'normal' | 'warn' | 'critical'
): 'normal' | 'warn' | 'critical' {
  if (current === 'critical' || next === 'critical') return 'critical';
  if (current === 'warn' || next === 'warn') return 'warn';
  return 'normal';
}

function formatFrameLabel(ts: number): string {
  try {
    const d = new Date(ts);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${mm}/${dd} ${hh}:${mi}:${ss}`;
  } catch {
    return String(ts);
  }
}

function ensureSwitchSlot(
  frame: TopologyReplayFrame,
  switchIp: string,
  switchName?: string
): ReplaySwitchSnapshot {
  if (!frame.switches[switchIp]) {
    frame.switches[switchIp] = {
      switchIp,
      switchName: switchName || switchIp,
      rxMbps: 0,
      txMbps: 0,
      totalErrors: 0,
      fcsErrors: 0,
      discards: 0,
      poeWatts: 0,
      bwBreaches: 0,
      errorEvents: 0,
      flapEvents: 0,
      macMoveEvents: 0,
      severity: 'normal',
    };
  } else if (switchName && frame.switches[switchIp].switchName === switchIp) {
    frame.switches[switchIp].switchName = switchName;
  }
  return frame.switches[switchIp];
}

function addSourceTag(
  frame: TopologyReplayFrame,
  tag: 'history' | 'bw' | 'error' | 'flap' | 'mac'
) {
  if (!frame.sourceTags.includes(tag)) {
    frame.sourceTags.push(tag);
  }
}

/**
 * Builds chronologically sorted replay frames by bucketing switch telemetry history
 * and anomaly/breach logs into 30-second windows.
 */
export function buildTopologyReplayFrames(params: {
  deviceHistory?: SnmpDeviceHistoryRecord[];
  bwBreachLogs?: SnmpBandwidthBreachEvent[];
  portErrorLogs?: SnmpPortHealthEvent[];
  linkFlapLogs?: SnmpLinkFlapEvent[];
  macMoveLogs?: SnmpMacMoveEvent[];
  maxFrames?: number;
}): TopologyReplayFrame[] {
  const {
    deviceHistory = [],
    bwBreachLogs = [],
    portErrorLogs = [],
    linkFlapLogs = [],
    macMoveLogs = [],
    maxFrames = 60,
  } = params;

  const buckets = new Map<number, TopologyReplayFrame>();
  const getOrCreate = (ts: number): TopologyReplayFrame => {
    const bucketTs = Math.floor(ts / BUCKET_WINDOW_MS) * BUCKET_WINDOW_MS;
    let frame = buckets.get(bucketTs);
    if (!frame) {
      frame = {
        id: `frame:${bucketTs}`,
        ts: bucketTs,
        label: formatFrameLabel(bucketTs),
        switches: {},
        totalRxMbps: 0,
        totalTxMbps: 0,
        totalErrors: 0,
        totalFcsErrors: 0,
        totalBreaches: 0,
        totalFlaps: 0,
        totalMacMoves: 0,
        severity: 'normal',
        sourceTags: [],
      };
      buckets.set(bucketTs, frame);
    }
    return frame;
  };

  for (const h of deviceHistory) {
    if (!h?.switchIp || !Number.isFinite(h.timestampMs)) continue;
    const frame = getOrCreate(h.timestampMs);
    if (h.timestampMs > frame.ts) {
      frame.ts = h.timestampMs;
      frame.label = formatFrameLabel(frame.ts);
    }
    const slot = ensureSwitchSlot(frame, h.switchIp, h.switchName);
    slot.rxMbps = Math.max(slot.rxMbps, round2((h.totalRxBps || 0) / 1_000_000));
    slot.txMbps = Math.max(slot.txMbps, round2((h.totalTxBps || 0) / 1_000_000));
    slot.totalErrors = Math.max(slot.totalErrors, (h.totalInErrors ?? 0) + (h.totalOutErrors ?? 0));
    slot.fcsErrors = Math.max(slot.fcsErrors, h.totalFcsErrors ?? 0);
    slot.discards = Math.max(slot.discards, h.totalDiscards ?? 0);
    slot.poeWatts = Math.max(slot.poeWatts, round2(h.poeAllocatedWatts ?? 0));
    slot.bwBreaches += h.bwBreachCount ?? 0;
    if ((h.errorBurstPorts ?? 0) > 0 || (h.totalFcsErrors ?? 0) > 0) {
      slot.severity = elevateSeverity(slot.severity, (h.errorBurstPorts ?? 0) >= 2 ? 'critical' : 'warn');
    }
    if ((h.bwBreachCount ?? 0) > 0) {
      slot.severity = elevateSeverity(slot.severity, 'warn');
    }
    addSourceTag(frame, 'history');
  }

  for (const ev of bwBreachLogs) {
    if (!ev?.switchIp || !Number.isFinite(ev.ts)) continue;
    const frame = getOrCreate(ev.ts);
    const slot = ensureSwitchSlot(frame, ev.switchIp, ev.switchName);
    slot.bwBreaches += 1;
    slot.rxMbps = Math.max(slot.rxMbps, round2((ev.rxBps || 0) / 1_000_000));
    slot.txMbps = Math.max(slot.txMbps, round2((ev.txBps || 0) / 1_000_000));
    slot.severity = elevateSeverity(slot.severity, ev.level === 'critical' ? 'critical' : 'warn');
    addSourceTag(frame, 'bw');
  }

  for (const ev of portErrorLogs) {
    if (!ev?.switchIp || !Number.isFinite(ev.ts)) continue;
    const frame = getOrCreate(ev.ts);
    const slot = ensureSwitchSlot(frame, ev.switchIp, ev.switchName);
    slot.errorEvents += 1;
    slot.totalErrors += ev.totalErrorDelta ?? 0;
    slot.fcsErrors += ev.fcsErrorsDelta ?? 0;
    slot.discards += ev.discardsDelta ?? 0;
    slot.severity = elevateSeverity(slot.severity, ev.level === 'critical' ? 'critical' : 'warn');
    addSourceTag(frame, 'error');
  }

  for (const ev of linkFlapLogs) {
    if (!ev?.switchIp || !Number.isFinite(ev.ts)) continue;
    const frame = getOrCreate(ev.ts);
    const slot = ensureSwitchSlot(frame, ev.switchIp, ev.switchName);
    slot.flapEvents += 1;
    slot.severity = elevateSeverity(slot.severity, ev.level === 'critical' ? 'critical' : 'warn');
    addSourceTag(frame, 'flap');
  }

  for (const ev of macMoveLogs) {
    if (!ev?.switchIp || !Number.isFinite(ev.ts)) continue;
    const frame = getOrCreate(ev.ts);
    const slot = ensureSwitchSlot(frame, ev.switchIp, ev.switchName);
    slot.macMoveEvents += 1;
    slot.severity = elevateSeverity(slot.severity, ev.level === 'critical' ? 'critical' : 'warn');
    addSourceTag(frame, 'mac');
  }

  const frames = Array.from(buckets.values())
    .map((frame) => {
      let totalRxMbps = 0;
      let totalTxMbps = 0;
      let totalErrors = 0;
      let totalFcsErrors = 0;
      let totalBreaches = 0;
      let totalFlaps = 0;
      let totalMacMoves = 0;
      let severity: 'normal' | 'warn' | 'critical' = 'normal';

      for (const sw of Object.values(frame.switches)) {
        totalRxMbps += sw.rxMbps;
        totalTxMbps += sw.txMbps;
        totalErrors += sw.totalErrors;
        totalFcsErrors += sw.fcsErrors;
        totalBreaches += sw.bwBreaches;
        totalFlaps += sw.flapEvents;
        totalMacMoves += sw.macMoveEvents;
        severity = elevateSeverity(severity, sw.severity);
      }

      return {
        ...frame,
        totalRxMbps: round2(totalRxMbps),
        totalTxMbps: round2(totalTxMbps),
        totalErrors,
        totalFcsErrors,
        totalBreaches,
        totalFlaps,
        totalMacMoves,
        severity,
      };
    })
    .sort((a, b) => a.ts - b.ts);

  if (frames.length > maxFrames) {
    return frames.slice(frames.length - maxFrames);
  }
  return frames;
}

/**
 * Compares a historical replay frame against current live SNMP telemetry state.
 */
export function compareReplayFrameToLive(params: {
  frame: TopologyReplayFrame | null | undefined;
  snmpL2Map?: SnmpL2MappingResult | null;
  portTrafficRates?: Record<string, SnmpPortTrafficRate>;
  portErrorRates?: Record<string, SnmpPortErrorRate>;
  linkFlapLogs?: SnmpLinkFlapEvent[];
  macMoveLogs?: SnmpMacMoveEvent[];
}): ReplayLiveComparison {
  const {
    frame,
    snmpL2Map,
    portTrafficRates = {},
    portErrorRates = {},
    linkFlapLogs = [],
    macMoveLogs = [],
  } = params;

  if (!frame) {
    return {
      frameTs: 0,
      bySwitch: {},
      changedSwitchCount: 0,
      degradedSwitchCount: 0,
      improvedSwitchCount: 0,
    };
  }

  const liveFlapsBySwitch = new Map<string, number>();
  for (const f of linkFlapLogs) {
    if (f.ts >= frame.ts - BUCKET_WINDOW_MS) {
      liveFlapsBySwitch.set(f.switchIp, (liveFlapsBySwitch.get(f.switchIp) ?? 0) + 1);
    }
  }
  const liveMovesBySwitch = new Map<string, number>();
  for (const m of macMoveLogs) {
    if (m.ts >= frame.ts - BUCKET_WINDOW_MS) {
      liveMovesBySwitch.set(m.switchIp, (liveMovesBySwitch.get(m.switchIp) ?? 0) + 1);
    }
  }

  const liveSwitchMap = new Map((snmpL2Map?.switches || []).map((s) => [s.switchIp, s]));
  const allIps = new Set<string>([
    ...Object.keys(frame.switches),
    ...Array.from(liveSwitchMap.keys()),
  ]);

  const bySwitch: Record<string, ReplaySwitchDelta> = {};
  let changedSwitchCount = 0;
  let degradedSwitchCount = 0;
  let improvedSwitchCount = 0;

  for (const ip of allIps) {
    const past = frame.switches[ip];
    const liveSw = liveSwitchMap.get(ip);

    let liveRxBps = 0;
    let liveTxBps = 0;
    let liveErrors = 0;
    let liveFcs = 0;
    let liveDiscards = 0;
    let liveErrorLevel: 'normal' | 'warn' | 'critical' = 'normal';

    if (liveSw && Array.isArray(liveSw.ports)) {
      for (const p of liveSw.ports) {
        const key = getPortTrafficRateKey(ip, p.ifIndex);
        const r = portTrafficRates[key];
        if (r && !r.counterReset) {
          liveRxBps += Math.max(0, r.rxBps);
          liveTxBps += Math.max(0, r.txBps);
        }
        liveErrors += (p.inErrors ?? 0) + (p.outErrors ?? 0);
        liveFcs += p.fcsErrors ?? 0;
        liveDiscards += (p.inDiscards ?? 0) + (p.outDiscards ?? 0);
        const er = portErrorRates[key];
        if (er && !er.counterReset) {
          liveErrorLevel = elevateSeverity(liveErrorLevel, er.level);
        }
      }
    }

    const liveRxMbps = round2(liveRxBps / 1_000_000);
    const liveTxMbps = round2(liveTxBps / 1_000_000);
    const liveFlaps = liveFlapsBySwitch.get(ip) ?? 0;
    const liveMoves = liveMovesBySwitch.get(ip) ?? 0;

    const rxDeltaMbps = round2(liveRxMbps - (past?.rxMbps ?? 0));
    const txDeltaMbps = round2(liveTxMbps - (past?.txMbps ?? 0));
    const errorDelta = liveErrors - (past?.totalErrors ?? 0);
    const fcsDelta = liveFcs - (past?.fcsErrors ?? 0);
    const discardDelta = liveDiscards - (past?.discards ?? 0);
    const flapDelta = liveFlaps - (past?.flapEvents ?? 0);
    const macMoveDelta = liveMoves - (past?.macMoveEvents ?? 0);

    const statusChanged =
      !past ||
      !liveSw ||
      (past.severity !== liveErrorLevel && (past.severity !== 'normal' || liveErrorLevel !== 'normal'));

    let direction: ReplaySwitchDelta['direction'] = 'unchanged';
    if (errorDelta > 0 || fcsDelta > 0 || flapDelta > 0 || macMoveDelta > 0 || liveErrorLevel === 'critical') {
      direction = 'degraded';
    } else if (
      errorDelta < 0 ||
      fcsDelta < 0 ||
      (past && past.severity !== 'normal' && liveErrorLevel === 'normal')
    ) {
      direction = 'improved';
    } else if (Math.abs(rxDeltaMbps) >= 1 || Math.abs(txDeltaMbps) >= 1 || statusChanged) {
      direction = 'shifted';
    }

    if (direction !== 'unchanged') {
      changedSwitchCount++;
      if (direction === 'degraded') degradedSwitchCount++;
      if (direction === 'improved') improvedSwitchCount++;
    }

    bySwitch[ip] = {
      switchIp: ip,
      rxDeltaMbps,
      txDeltaMbps,
      errorDelta,
      fcsDelta,
      discardDelta,
      flapDelta,
      macMoveDelta,
      statusChanged,
      direction,
    };
  }

  return {
    frameTs: frame.ts,
    bySwitch,
    changedSwitchCount,
    degradedSwitchCount,
    improvedSwitchCount,
  };
}

export const REPLAY_BOOKMARKS_STORAGE_KEY = 'grid_topology_replay_bookmarks_v1';

export interface TopologyReplayBookmark {
  id: string;
  frameId: string;
  ts: number;
  label: string;
  note?: string;
  severity: 'normal' | 'warn' | 'critical';
  createdAtMs: number;
}

export function sanitizeReplayBookmarks(raw: unknown): TopologyReplayBookmark[] {
  if (!Array.isArray(raw)) return [];
  const out: TopologyReplayBookmark[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= 64) break;
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    const frameId = typeof b.frameId === 'string' ? b.frameId.trim().slice(0, 64) : '';
    const ts = typeof b.ts === 'number' && Number.isFinite(b.ts) && b.ts > 0 ? Math.round(b.ts) : 0;
    if (!frameId || !ts || seen.has(frameId)) continue;
    seen.add(frameId);
    const severity = b.severity === 'critical' ? 'critical' : b.severity === 'warn' ? 'warn' : 'normal';
    out.push({
      id: typeof b.id === 'string' && b.id.trim() ? b.id.trim().slice(0, 64) : `bm:${frameId}`,
      frameId,
      ts,
      label: typeof b.label === 'string' && b.label.trim() ? b.label.trim().slice(0, 64) : formatFrameLabel(ts),
      note: typeof b.note === 'string' && b.note.trim() ? b.note.trim().slice(0, 140) : undefined,
      severity,
      createdAtMs:
        typeof b.createdAtMs === 'number' && Number.isFinite(b.createdAtMs) && b.createdAtMs > 0
          ? Math.round(b.createdAtMs)
          : Date.now(),
    });
  }
  return out.sort((a, b) => a.ts - b.ts);
}

export function loadReplayBookmarks(): TopologyReplayBookmark[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(REPLAY_BOOKMARKS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeReplayBookmarks(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveReplayBookmarks(bookmarks: TopologyReplayBookmark[]): TopologyReplayBookmark[] {
  const clean = sanitizeReplayBookmarks(bookmarks);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(REPLAY_BOOKMARKS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function toggleReplayBookmark(
  current: TopologyReplayBookmark[],
  frame: TopologyReplayFrame,
  note?: string,
  nowMs: number = Date.now()
): { nextBookmarks: TopologyReplayBookmark[]; added: boolean } {
  const clean = sanitizeReplayBookmarks(current);
  const exists = clean.some((b) => b.frameId === frame.id);
  if (exists) {
    return {
      nextBookmarks: clean.filter((b) => b.frameId !== frame.id),
      added: false,
    };
  }
  const next: TopologyReplayBookmark[] = [
    ...clean,
    {
      id: `bm:${frame.id}`,
      frameId: frame.id,
      ts: frame.ts,
      label: frame.label,
      note: note?.trim() ? note.trim().slice(0, 140) : undefined,
      severity: frame.severity,
      createdAtMs: nowMs,
    },
  ];
  return {
    nextBookmarks: sanitizeReplayBookmarks(next),
    added: true,
  };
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

export function exportReplayTimelineCsv(
  frames: TopologyReplayFrame[],
  bookmarks: TopologyReplayBookmark[] = []
): string {
  const bmByFrame = new Map(bookmarks.map((b) => [b.frameId, b]));
  const header = [
    'Frame ID',
    'Timestamp ISO',
    'Label',
    'Severity',
    'Rx Mbps',
    'Tx Mbps',
    'Total Errors',
    'CRC/FCS',
    'BW Breaches',
    'Link Flaps',
    'MAC Moves',
    'Switches',
    'Sources',
    'Bookmarked',
    'Bookmark Note',
  ].join(',');

  const rows = frames.map((f) => {
    const bm = bmByFrame.get(f.id);
    return [
      escapeCsvCell(f.id),
      escapeCsvCell(new Date(f.ts).toISOString()),
      escapeCsvCell(f.label),
      escapeCsvCell(f.severity.toUpperCase()),
      f.totalRxMbps.toFixed(2),
      f.totalTxMbps.toFixed(2),
      f.totalErrors,
      f.totalFcsErrors,
      f.totalBreaches,
      f.totalFlaps,
      f.totalMacMoves,
      Object.keys(f.switches).length,
      escapeCsvCell(f.sourceTags.join('|')),
      bm ? 'YES' : 'NO',
      escapeCsvCell(bm?.note || ''),
    ].join(',');
  });

  return [header, ...rows].join('\n');
}
