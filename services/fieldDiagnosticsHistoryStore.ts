import { getApiUrl, safeTimeout } from './apiConfig';
import type { AutoTestResponse, LinkQualityResponse } from './fieldDiagnosticsService';

export const DIAGNOSTICS_HISTORY_STORAGE_KEY = 'grid_field_diagnostics_history_v1';
const PENDING_DELETES_STORAGE_KEY = 'grid_field_diagnostics_pending_deletes_v1';
const MAX_LOCAL_HISTORY_ENTRIES = 200;

interface PendingDiagnosticsDeletes {
  clearBeforeMs?: number;
  ids: string[];
}

function loadPendingDeletes(): PendingDiagnosticsDeletes {
  if (typeof window === 'undefined' || !window.localStorage) return { ids: [] };
  try {
    const raw = window.localStorage.getItem(PENDING_DELETES_STORAGE_KEY);
    if (!raw) return { ids: [] };
    const parsed = JSON.parse(raw) as Partial<PendingDiagnosticsDeletes> | null;
    if (!parsed || typeof parsed !== 'object') return { ids: [] };
    return {
      clearBeforeMs:
        typeof parsed.clearBeforeMs === 'number' && Number.isFinite(parsed.clearBeforeMs)
          ? parsed.clearBeforeMs
          : undefined,
      ids: Array.isArray(parsed.ids)
        ? Array.from(new Set(parsed.ids.filter((x): x is string => typeof x === 'string' && x.length > 0)))
        : [],
    };
  } catch {
    return { ids: [] };
  }
}

function savePendingDeletes(next: PendingDiagnosticsDeletes): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!next.clearBeforeMs && next.ids.length === 0) {
      window.localStorage.removeItem(PENDING_DELETES_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PENDING_DELETES_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore quota errors
  }
}

export interface DiagnosticsHistoryEntry {
  id: string;
  kind: 'autotest' | 'link_quality';
  timestampMs: number;
  target?: string;
  overallStatus: 'pass' | 'warn' | 'fail';
  score: number;
  grade?: string;
  lossPct?: number;
  avgRttMs?: number;
  p95RttMs?: number;
  jitterMs?: number;
  passCount?: number;
  warnCount?: number;
  failCount?: number;
  summary?: string;
  source?: 'manual' | 'scheduled';
}

export interface DiagnosticsComparisonDiff {
  before: DiagnosticsHistoryEntry;
  after: DiagnosticsHistoryEntry;
  scoreDelta: number;
  lossPctDelta: number | null;
  avgRttMsDelta: number | null;
  p95RttMsDelta: number | null;
  jitterMsDelta: number | null;
  statusChanged: boolean;
  verdict: 'improved' | 'degraded' | 'unchanged';
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function cleanText(raw: string | undefined, maxLen: number): string {
  if (!raw) return '';
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) continue;
    out += raw[i];
    if (out.length >= maxLen) break;
  }
  return out.trim();
}

export function sanitizeHistoryEntry(raw: Partial<DiagnosticsHistoryEntry> | null | undefined): DiagnosticsHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const kind = raw.kind === 'autotest' || raw.kind === 'link_quality' ? raw.kind : null;
  const id = cleanText(typeof raw.id === 'string' ? raw.id : '', 64);
  if (!kind || !id) return null;
  const status = raw.overallStatus === 'pass' || raw.overallStatus === 'warn' || raw.overallStatus === 'fail' ? raw.overallStatus : 'warn';
  const score = Number.isFinite(raw.score) ? Math.max(0, Math.min(100, Math.round(Number(raw.score)))) : 0;
  const ts = Number.isFinite(raw.timestampMs) && Number(raw.timestampMs) > 0 ? Math.round(Number(raw.timestampMs)) : Date.now();
  return {
    id,
    kind,
    timestampMs: ts,
    target: cleanText(raw.target, 96) || undefined,
    overallStatus: status,
    score,
    grade: cleanText(raw.grade, 4).toUpperCase() || undefined,
    lossPct: Number.isFinite(raw.lossPct) ? Math.max(0, Math.min(100, round1(Number(raw.lossPct)))) : undefined,
    avgRttMs: Number.isFinite(raw.avgRttMs) ? Math.max(0, Math.min(60000, round1(Number(raw.avgRttMs)))) : undefined,
    p95RttMs: Number.isFinite(raw.p95RttMs) ? Math.max(0, Math.min(60000, round1(Number(raw.p95RttMs)))) : undefined,
    jitterMs: Number.isFinite(raw.jitterMs) ? Math.max(0, Math.min(60000, round1(Number(raw.jitterMs)))) : undefined,
    passCount: Number.isFinite(raw.passCount) ? Math.max(0, Math.min(100, Math.round(Number(raw.passCount)))) : undefined,
    warnCount: Number.isFinite(raw.warnCount) ? Math.max(0, Math.min(100, Math.round(Number(raw.warnCount)))) : undefined,
    failCount: Number.isFinite(raw.failCount) ? Math.max(0, Math.min(100, Math.round(Number(raw.failCount)))) : undefined,
    summary: cleanText(raw.summary, 240) || undefined,
    source: raw.source === 'scheduled' ? 'scheduled' : 'manual',
  };
}

export function createAutoTestHistoryEntry(
  res: AutoTestResponse,
  source: 'manual' | 'scheduled' = 'manual'
): DiagnosticsHistoryEntry {
  const passCount = res.steps.filter((s) => s.status === 'pass').length;
  const warnCount = res.steps.filter((s) => s.status === 'warn').length;
  const failCount = res.steps.filter((s) => s.status === 'fail').length;
  const gwStep = res.steps.find((s) => s.id === 'gateway');
  const ts = res.testedAtMs > 0 ? res.testedAtMs : Date.now();
  const suffix = Math.random().toString(36).slice(2, 7);
  return {
    id: `at-${ts}-${suffix}`,
    kind: 'autotest',
    timestampMs: ts,
    target: res.gatewayIp || res.localIp || res.interfaceName || 'LAN',
    overallStatus: res.overallStatus,
    score: Math.max(0, Math.min(100, Math.round(res.score))),
    avgRttMs: typeof gwStep?.latencyMs === 'number' && gwStep.latencyMs > 0 ? round1(gwStep.latencyMs) : undefined,
    passCount,
    warnCount,
    failCount,
    summary: `P:${passCount} W:${warnCount} F:${failCount}${res.nearestSwitch?.switchName ? ` · ${res.nearestSwitch.switchName} ${res.nearestSwitch.portId}` : ''}`,
    source,
  };
}

export function createLinkQualityHistoryEntry(
  res: LinkQualityResponse,
  source: 'manual' | 'scheduled' = 'manual'
): DiagnosticsHistoryEntry {
  const status: 'pass' | 'warn' | 'fail' =
    res.qualityGrade === 'A' || res.qualityGrade === 'B'
      ? 'pass'
      : res.qualityGrade === 'C'
      ? 'warn'
      : 'fail';
  const ts = res.testedAtMs > 0 ? res.testedAtMs : Date.now();
  const suffix = Math.random().toString(36).slice(2, 7);
  return {
    id: `lq-${ts}-${suffix}`,
    kind: 'link_quality',
    timestampMs: ts,
    target: res.probePort ? `${res.targetIp}:${res.probePort}` : res.targetIp,
    overallStatus: status,
    score: Math.max(0, Math.min(100, Math.round(res.score))),
    grade: res.qualityGrade,
    lossPct: round1(res.lossPercent),
    avgRttMs: round1(res.avgMs),
    p95RttMs: round1(res.p95Ms),
    jitterMs: round1(res.jitterMs),
    summary: `Grade ${res.qualityGrade} · Loss ${res.lossPercent}% · Avg ${res.avgMs}ms · Jitter ${res.jitterMs}ms`,
    source,
  };
}

export function normalizeHistoryList(list: DiagnosticsHistoryEntry[]): DiagnosticsHistoryEntry[] {
  const seen = new Set<string>();
  const out: DiagnosticsHistoryEntry[] = [];
  for (const item of list) {
    const clean = sanitizeHistoryEntry(item);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    out.push(clean);
  }
  out.sort((a, b) => b.timestampMs - a.timestampMs);
  return out.slice(0, MAX_LOCAL_HISTORY_ENTRIES);
}

export function loadDiagnosticsHistory(): DiagnosticsHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DIAGNOSTICS_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return normalizeHistoryList(parsed);
  } catch {
    return [];
  }
}

export const DIAGNOSTICS_HISTORY_UPDATED_EVENT = 'grid:diagnostics-history-updated';

export function saveDiagnosticsHistory(entries: DiagnosticsHistoryEntry[]): DiagnosticsHistoryEntry[] {
  const clean = normalizeHistoryList(entries);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DIAGNOSTICS_HISTORY_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
    try {
      window.dispatchEvent(new CustomEvent(DIAGNOSTICS_HISTORY_UPDATED_EVENT, { detail: clean }));
    } catch {
      // ignore in non-DOM test environments
    }
  }
  return clean;
}

export function subscribeDiagnosticsHistoryUpdated(
  listener: (entries: DiagnosticsHistoryEntry[]) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<DiagnosticsHistoryEntry[]>;
    listener(Array.isArray(custom?.detail) ? normalizeHistoryList(custom.detail) : loadDiagnosticsHistory());
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === DIAGNOSTICS_HISTORY_STORAGE_KEY) {
      listener(loadDiagnosticsHistory());
    }
  };
  window.addEventListener(DIAGNOSTICS_HISTORY_UPDATED_EVENT, handler);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(DIAGNOSTICS_HISTORY_UPDATED_EVENT, handler);
    window.removeEventListener('storage', onStorage);
  };
}

export function compareDiagnosticsSnapshots(
  before: DiagnosticsHistoryEntry,
  after: DiagnosticsHistoryEntry
): DiagnosticsComparisonDiff {
  const scoreDelta = after.score - before.score;
  const lossPctDelta =
    typeof before.lossPct === 'number' && typeof after.lossPct === 'number'
      ? round1(after.lossPct - before.lossPct)
      : null;
  const avgRttMsDelta =
    typeof before.avgRttMs === 'number' && typeof after.avgRttMs === 'number'
      ? round1(after.avgRttMs - before.avgRttMs)
      : null;
  const p95RttMsDelta =
    typeof before.p95RttMs === 'number' && typeof after.p95RttMs === 'number'
      ? round1(after.p95RttMs - before.p95RttMs)
      : null;
  const jitterMsDelta =
    typeof before.jitterMs === 'number' && typeof after.jitterMs === 'number'
      ? round1(after.jitterMs - before.jitterMs)
      : null;
  const statusRank = { pass: 2, warn: 1, fail: 0 } as const;
  const statusDelta = statusRank[after.overallStatus] - statusRank[before.overallStatus];

  let verdict: 'improved' | 'degraded' | 'unchanged' = 'unchanged';
  if (scoreDelta >= 3 || statusDelta > 0 || (lossPctDelta !== null && lossPctDelta <= -2)) {
    verdict = 'improved';
  } else if (scoreDelta <= -3 || statusDelta < 0 || (lossPctDelta !== null && lossPctDelta >= 2)) {
    verdict = 'degraded';
  }

  return {
    before,
    after,
    scoreDelta,
    lossPctDelta,
    avgRttMsDelta,
    p95RttMsDelta,
    jitterMsDelta,
    statusChanged: before.overallStatus !== after.overallStatus,
    verdict,
  };
}

export async function syncDiagnosticsHistoryFromBackend(): Promise<DiagnosticsHistoryEntry[] | null> {
  try {
    const res = await fetch(getApiUrl('/api/diagnostics-history'), {
      method: 'GET',
      signal: safeTimeout(2500),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { success?: boolean; entries?: DiagnosticsHistoryEntry[] } | null;
    if (!data?.entries || !Array.isArray(data.entries)) return null;

    let pending = loadPendingDeletes();
    let remoteEntries = data.entries;

    if (pending.clearBeforeMs) {
      const clearBefore = pending.clearBeforeMs;
      const hasNewerRemote = remoteEntries.some((entry) => entry.timestampMs > clearBefore);
      if (!hasNewerRemote) {
        try {
          const delRes = await fetch(getApiUrl('/api/diagnostics-history'), {
            method: 'DELETE',
            signal: safeTimeout(2500),
          });
          if (delRes.ok) {
            remoteEntries = [];
            pending = { ids: pending.ids };
          }
        } catch {
          // keep tombstone for next sync
        }
      } else {
        // Delete only entries older than or equal to clearBefore so newer remote items are preserved
        const remainingIds = new Set(pending.ids);
        for (const entry of remoteEntries) {
          if (entry.timestampMs <= clearBefore) {
            remainingIds.add(entry.id);
          }
        }
        pending = { ids: Array.from(remainingIds) };
      }
    }

    const replayedDeletedIds = new Set<string>();
    if (pending.ids.length > 0) {
      const stillPending: string[] = [];
      for (const id of pending.ids) {
        const existsOnRemote = remoteEntries.some((entry) => entry.id === id);
        if (!existsOnRemote) continue;
        try {
          const delRes = await fetch(getApiUrl(`/api/diagnostics-history?id=${encodeURIComponent(id)}`), {
            method: 'DELETE',
            signal: safeTimeout(2500),
          });
          if (delRes.ok) {
            replayedDeletedIds.add(id);
          } else {
            stillPending.push(id);
          }
        } catch {
          stillPending.push(id);
        }
      }
      pending = { clearBeforeMs: pending.clearBeforeMs, ids: stillPending };
    }

    savePendingDeletes(pending);

    const blockedIds = new Set(pending.ids);
    const filteredRemote = remoteEntries.filter((entry) => {
      if (blockedIds.has(entry.id) || replayedDeletedIds.has(entry.id)) return false;
      if (pending.clearBeforeMs && entry.timestampMs <= pending.clearBeforeMs) return false;
      return true;
    });

    const filteredLocal = loadDiagnosticsHistory().filter((entry) => {
      if (blockedIds.has(entry.id) || replayedDeletedIds.has(entry.id)) return false;
      if (pending.clearBeforeMs && entry.timestampMs <= pending.clearBeforeMs) return false;
      return true;
    });
    const merged = normalizeHistoryList([...filteredRemote, ...filteredLocal]);
    return saveDiagnosticsHistory(merged);
  } catch {
    return null;
  }
}

export async function pushDiagnosticsHistoryEntryToBackend(entry: DiagnosticsHistoryEntry): Promise<void> {
  try {
    await fetch(getApiUrl('/api/diagnostics-history'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry }),
      signal: safeTimeout(2500),
    });
  } catch {
    // Graceful offline fallback — already saved in localStorage
  }
}

export async function deleteDiagnosticsHistoryFromBackend(id?: string): Promise<boolean> {
  try {
    const qs = id ? `?id=${encodeURIComponent(id)}` : '';
    const res = await fetch(getApiUrl(`/api/diagnostics-history${qs}`), {
      method: 'DELETE',
      signal: safeTimeout(2500),
    });
    if (res.ok) {
      const pending = loadPendingDeletes();
      if (id) {
        savePendingDeletes({
          clearBeforeMs: pending.clearBeforeMs,
          ids: pending.ids.filter((item) => item !== id),
        });
      } else {
        savePendingDeletes({ ids: [] });
      }
      return true;
    }
  } catch {
    // Fall through to record tombstone for deferred backend replay
  }

  const pending = loadPendingDeletes();
  if (id) {
    if (!pending.ids.includes(id)) {
      savePendingDeletes({
        clearBeforeMs: pending.clearBeforeMs,
        ids: [...pending.ids, id],
      });
    }
  } else {
    savePendingDeletes({
      clearBeforeMs: Date.now(),
      ids: [],
    });
  }
  return false;
}
