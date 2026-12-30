import { getApiUrl, safeTimeout } from './apiConfig';

/**
 * Non-destructive software monitoring quarantine tags & incident auto-snapshot throttle.
 * NOTE: Quarantine tags NEVER send SNMP SET packets or mutate switch/router configurations.
 */

export const QUARANTINE_TAGS_STORAGE_KEY = 'grid_quarantine_tags_v1';
export const QUARANTINE_UPDATED_EVENT = 'grid-quarantine-updated';
export const DEFAULT_INCIDENT_SNAPSHOT_COOLDOWN_MS = 120_000;
const MAX_QUARANTINE_TS_MS = 4102444800000; // 2100-01-01T00:00:00Z

export type QuarantineTargetKind = 'host' | 'port';
export type QuarantineTtlPresetId = '1h' | '6h' | '24h' | '7d' | 'permanent';

export const QUARANTINE_TTL_PRESETS: Array<{
  id: QuarantineTtlPresetId;
  labelKo: string;
  labelEn: string;
  durationMs: number;
}> = [
  { id: '1h', labelKo: '1시간', labelEn: '1h', durationMs: 3_600_000 },
  { id: '6h', labelKo: '6시간', labelEn: '6h', durationMs: 6 * 3_600_000 },
  { id: '24h', labelKo: '24시간', labelEn: '24h', durationMs: 24 * 3_600_000 },
  { id: '7d', labelKo: '7일', labelEn: '7d', durationMs: 7 * 24 * 3_600_000 },
  { id: 'permanent', labelKo: '영구', labelEn: 'Permanent', durationMs: 0 },
];

export interface QuarantineRecord {
  key: string;
  kind: QuarantineTargetKind;
  ip: string;
  portName?: string;
  reason?: string;
  createdAtMs: number;
  updatedAtMs?: number;
  expiresAtMs?: number;
  source?: 'manual' | 'alert';
}

export type QuarantineMap = Record<string, QuarantineRecord>;

export function buildHostQuarantineKey(ip: string): string {
  return `host::${ip.trim()}`;
}

export function buildPortQuarantineKey(switchIp: string, portName: string): string {
  return `port::${switchIp.trim()}::${portName.trim().toLowerCase()}`;
}

export function isQuarantineExpired(rec: QuarantineRecord | undefined, nowMs: number = Date.now()): boolean {
  if (!rec) return true;
  return typeof rec.expiresAtMs === 'number' && rec.expiresAtMs > 0 && rec.expiresAtMs <= nowMs;
}

export function formatQuarantineRemaining(
  expiresAtMs: number | undefined,
  isKo: boolean,
  nowMs: number = Date.now()
): string {
  if (!expiresAtMs || expiresAtMs <= 0) return isKo ? '영구' : 'Perm';
  const remMs = expiresAtMs - nowMs;
  if (remMs <= 0) return isKo ? '만료됨' : 'Expired';
  const totalMin = Math.ceil(remMs / 60_000);
  if (totalMin < 60) return isKo ? `${totalMin}분` : `${totalMin}m`;
  const totalHrs = Math.floor(totalMin / 60);
  if (totalHrs < 48) {
    const mins = totalMin % 60;
    return isKo
      ? mins > 0
        ? `${totalHrs}시간 ${mins}분`
        : `${totalHrs}시간`
      : mins > 0
      ? `${totalHrs}h ${mins}m`
      : `${totalHrs}h`;
  }
  const days = Math.round((totalHrs / 24) * 10) / 10;
  return isKo ? `${days}일` : `${days}d`;
}

export function sanitizeQuarantineMap(raw: unknown, nowMs: number = Date.now()): QuarantineMap {
  if (!raw || typeof raw !== 'object') return {};
  const out: QuarantineMap = {};
  let count = 0;
  for (const [, val] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 1024) break;
    if (!val || typeof val !== 'object') continue;
    const r = val as Record<string, unknown>;
    const ip = typeof r.ip === 'string' ? r.ip.trim().slice(0, 64) : '';
    const kind = r.kind === 'port' ? 'port' : r.kind === 'host' ? 'host' : null;
    if (!ip || !kind) continue;
    const portName = typeof r.portName === 'string' && r.portName.trim() ? r.portName.trim().slice(0, 48) : undefined;
    if (kind === 'port' && !portName) continue;
    const expiresAtMs =
      typeof r.expiresAtMs === 'number' && Number.isFinite(r.expiresAtMs) && r.expiresAtMs > 0
        ? Math.min(MAX_QUARANTINE_TS_MS, Math.round(r.expiresAtMs))
        : 0;
    if (expiresAtMs > 0 && expiresAtMs <= nowMs) {
      continue;
    }
    const createdAtMs =
      typeof r.createdAtMs === 'number' && Number.isFinite(r.createdAtMs) && r.createdAtMs > 0
        ? Math.min(MAX_QUARANTINE_TS_MS, Math.round(r.createdAtMs))
        : nowMs;
    const updatedAtMs =
      typeof r.updatedAtMs === 'number' && Number.isFinite(r.updatedAtMs) && r.updatedAtMs > 0
        ? Math.min(MAX_QUARANTINE_TS_MS, Math.round(r.updatedAtMs))
        : createdAtMs;
    const canonicalKey =
      kind === 'port' && portName
        ? buildPortQuarantineKey(ip, portName)
        : buildHostQuarantineKey(ip);
    out[canonicalKey] = {
      key: canonicalKey,
      kind,
      ip,
      portName,
      reason: typeof r.reason === 'string' && r.reason.trim() ? r.reason.trim().slice(0, 180) : undefined,
      createdAtMs,
      updatedAtMs,
      expiresAtMs: expiresAtMs > 0 ? expiresAtMs : undefined,
      source: r.source === 'alert' ? 'alert' : 'manual',
    };
    count++;
  }
  return out;
}

export function pruneExpiredQuarantineRecords(
  map: QuarantineMap,
  nowMs: number = Date.now()
): { nextMap: QuarantineMap; prunedCount: number } {
  const before = Object.keys(map).length;
  const nextMap = sanitizeQuarantineMap(map, nowMs);
  const after = Object.keys(nextMap).length;
  return { nextMap, prunedCount: Math.max(0, before - after) };
}

export function loadQuarantineMap(nowMs: number = Date.now()): QuarantineMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(QUARANTINE_TAGS_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeQuarantineMap(JSON.parse(raw), nowMs);
  } catch {
    return {};
  }
}

export function saveQuarantineMap(map: QuarantineMap, options?: { syncBackend?: boolean; nowMs?: number }): QuarantineMap {
  const clean = sanitizeQuarantineMap(map, options?.nowMs);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(QUARANTINE_TAGS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
    try {
      window.dispatchEvent(new CustomEvent(QUARANTINE_UPDATED_EVENT, { detail: clean }));
    } catch {
      // ignore event dispatch errors
    }
  }
  if (options?.syncBackend) {
    void pushQuarantineToBackend(clean);
  }
  return clean;
}

export function subscribeQuarantineUpdated(listener: (map: QuarantineMap) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = (ev: Event) => {
    const detail = (ev as CustomEvent<QuarantineMap>).detail;
    listener(detail ? sanitizeQuarantineMap(detail) : loadQuarantineMap());
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === QUARANTINE_TAGS_STORAGE_KEY) {
      listener(loadQuarantineMap());
    }
  };
  window.addEventListener(QUARANTINE_UPDATED_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(QUARANTINE_UPDATED_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

const PENDING_DELETED_QUARANTINE_KEY = 'grid_quarantine_tags_deleted_v1';

function loadPendingDeletedQuarantine(): Record<string, number> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(PENDING_DELETED_QUARANTINE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof k === 'string' && typeof v === 'number' && Number.isFinite(v)) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function savePendingDeletedQuarantine(map: Record<string, number>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (Object.keys(map).length === 0) {
      window.localStorage.removeItem(PENDING_DELETED_QUARANTINE_KEY);
    } else {
      window.localStorage.setItem(PENDING_DELETED_QUARANTINE_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore quota errors
  }
}

export function toggleQuarantineTag(
  current: QuarantineMap,
  target: {
    kind: QuarantineTargetKind;
    ip: string;
    portName?: string;
    reason?: string;
    source?: 'manual' | 'alert';
    ttlMs?: number;
    nowMs?: number;
  }
): { nextMap: QuarantineMap; quarantined: boolean; key: string } {
  const nowMs = target.nowMs ?? Date.now();
  const ip = target.ip.trim();
  const isPort = target.kind === 'port' && Boolean(target.portName?.trim());
  const key = isPort
    ? buildPortQuarantineKey(ip, target.portName!)
    : buildHostQuarantineKey(ip);
  const nextMap: QuarantineMap = { ...sanitizeQuarantineMap(current, nowMs) };
  const pendingDeleted = loadPendingDeletedQuarantine();
  if (nextMap[key]) {
    delete nextMap[key];
    pendingDeleted[key] = nowMs;
    savePendingDeletedQuarantine(pendingDeleted);
    return { nextMap, quarantined: false, key };
  }
  if (key in pendingDeleted) {
    delete pendingDeleted[key];
    savePendingDeletedQuarantine(pendingDeleted);
  }
  const ttlMs = typeof target.ttlMs === 'number' && Number.isFinite(target.ttlMs) && target.ttlMs > 0 ? target.ttlMs : 0;
  nextMap[key] = {
    key,
    kind: isPort ? 'port' : 'host',
    ip,
    portName: isPort ? target.portName!.trim() : undefined,
    reason: target.reason?.trim() ? target.reason.trim().slice(0, 180) : undefined,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    expiresAtMs: ttlMs > 0 ? Math.min(MAX_QUARANTINE_TS_MS, nowMs + Math.round(ttlMs)) : undefined,
    source: target.source ?? 'manual',
  };
  return { nextMap, quarantined: true, key };
}

export function isHostQuarantined(map: QuarantineMap | undefined, ip: string | undefined): boolean {
  if (!map || !ip) return false;
  const rec = map[buildHostQuarantineKey(ip)];
  return Boolean(rec && !isQuarantineExpired(rec));
}

export function isPortQuarantined(
  map: QuarantineMap | undefined,
  switchIp: string | undefined,
  portName: string | undefined
): boolean {
  if (!map || !switchIp || !portName) return false;
  const rec = map[buildPortQuarantineKey(switchIp, portName)];
  return Boolean(rec && !isQuarantineExpired(rec));
}

export function getQuarantineRecordForHost(
  map: QuarantineMap | undefined,
  ip: string | undefined
): QuarantineRecord | null {
  if (!map || !ip) return null;
  const rec = map[buildHostQuarantineKey(ip)];
  return rec && !isQuarantineExpired(rec) ? rec : null;
}

export function getQuarantineRecordForPort(
  map: QuarantineMap | undefined,
  switchIp: string | undefined,
  portName: string | undefined
): QuarantineRecord | null {
  if (!map || !switchIp || !portName) return null;
  const rec = map[buildPortQuarantineKey(switchIp, portName)];
  return rec && !isQuarantineExpired(rec) ? rec : null;
}

/**
 * Throttles automatic incident telemetry snapshots per switch so bursts of flaps,
 * MAC moves, or CRC errors capture context without spamming storage or backend endpoints.
 */
export function shouldAutoCaptureIncidentSnapshot(
  lastBySwitch: Record<string, number>,
  switchIp: string,
  nowMs: number = Date.now(),
  cooldownMs: number = DEFAULT_INCIDENT_SNAPSHOT_COOLDOWN_MS
): boolean {
  const ip = switchIp.trim();
  if (!ip || !Number.isFinite(nowMs)) return false;
  const last = lastBySwitch[ip];
  if (typeof last !== 'number' || !Number.isFinite(last) || last <= 0) return true;
  return nowMs - last >= Math.max(10_000, cooldownMs);
}

export async function syncQuarantineFromBackend(): Promise<QuarantineMap | null> {
  try {
    const res = await fetch(getApiUrl('/api/quarantine-tags'), {
      method: 'GET',
      signal: safeTimeout(2500),
    });
    if (!res.ok) return null;
    const nowMs = Date.now();
    const remote = sanitizeQuarantineMap(await res.json().catch(() => ({})), nowMs);
    const local = loadQuarantineMap(nowMs);
    const pendingDeleted = loadPendingDeletedQuarantine();
    const nextPendingDeleted: Record<string, number> = {};
    const merged: QuarantineMap = { ...local };
    let shouldPushBack = false;

    for (const [delKey, delTs] of Object.entries(pendingDeleted)) {
      const remRec = remote[delKey];
      if (!remRec) continue;
      const remTs = remRec.updatedAtMs ?? remRec.createdAtMs;
      if (remTs <= delTs) {
        shouldPushBack = true;
        nextPendingDeleted[delKey] = delTs;
        delete merged[delKey];
      }
    }

    for (const [k, rec] of Object.entries(remote)) {
      const existing = merged[k];
      const remTs = rec.updatedAtMs ?? rec.createdAtMs;
      const delTs = nextPendingDeleted[k];
      if (delTs !== undefined && remTs <= delTs) continue;
      const locTs = existing ? (existing.updatedAtMs ?? existing.createdAtMs) : 0;
      if (!existing || remTs >= locTs) {
        merged[k] = rec;
      }
    }

    savePendingDeletedQuarantine(nextPendingDeleted);
    if (shouldPushBack) {
      void pushQuarantineToBackend(merged);
    }
    return saveQuarantineMap(merged, { nowMs });
  } catch {
    return null;
  }
}

export async function pushQuarantineToBackend(map: QuarantineMap): Promise<boolean> {
  try {
    const clean = sanitizeQuarantineMap(map);
    const deletedAtSend = loadPendingDeletedQuarantine();
    const res = await fetch(getApiUrl('/api/quarantine-tags'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(clean),
      signal: safeTimeout(2500),
    });
    if (res.ok) {
      const pendingDeleted = loadPendingDeletedQuarantine();
      let dirty = false;
      for (const delKey of Object.keys(pendingDeleted)) {
        if (
          delKey in deletedAtSend &&
          pendingDeleted[delKey] === deletedAtSend[delKey] &&
          !(delKey in clean)
        ) {
          delete pendingDeleted[delKey];
          dirty = true;
        }
      }
      if (dirty) {
        savePendingDeletedQuarantine(pendingDeleted);
      }
    }
    return res.ok;
  } catch {
    return false;
  }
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

export function exportQuarantineTagsCsv(map: QuarantineMap, nowMs: number = Date.now()): string {
  const headers = ['Kind', 'IP', 'Port', 'Reason', 'Source', 'Created At', 'Expires At'];
  const rows = [headers.join(',')];
  const entries = Object.values(sanitizeQuarantineMap(map, nowMs)).sort((a, b) => b.createdAtMs - a.createdAtMs);
  for (const r of entries) {
    rows.push(
      [
        escapeCsvCell(r.kind),
        escapeCsvCell(r.ip),
        escapeCsvCell(r.portName || ''),
        escapeCsvCell(r.reason || ''),
        escapeCsvCell(r.source || 'manual'),
        escapeCsvCell(new Date(r.createdAtMs).toISOString()),
        escapeCsvCell(r.expiresAtMs ? new Date(r.expiresAtMs).toISOString() : 'PERMANENT'),
      ].join(',')
    );
  }
  return rows.join('\n');
}
