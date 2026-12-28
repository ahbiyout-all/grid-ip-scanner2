import { getApiUrl, safeTimeout } from './apiConfig';

export const PORT_LABELS_STORAGE_KEY = 'grid_switch_port_labels_v1';

export interface PortLabelRecord {
  switchIp?: string;
  portName?: string;
  patchPanel?: string;
  jackId?: string;
  cableId?: string;
  room?: string;
  notes?: string;
  updatedAtMs: number;
}

export type PortLabelMap = Record<string, PortLabelRecord>;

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

export function makePortLabelKey(switchIp: string, portName: string): string {
  const ip = cleanText(switchIp, 64);
  const port = cleanText(portName, 48);
  return `${ip}::${port}`.slice(0, 96);
}

export function sanitizePortLabelMap(raw: unknown): PortLabelMap {
  if (!raw || typeof raw !== 'object') return {};
  const out: PortLabelMap = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 2048) break;
    const key = cleanText(k, 96);
    if (!key || !v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    const rec: PortLabelRecord = {
      switchIp: cleanText(typeof r.switchIp === 'string' ? r.switchIp : undefined, 64) || undefined,
      portName: cleanText(typeof r.portName === 'string' ? r.portName : undefined, 48) || undefined,
      patchPanel: cleanText(typeof r.patchPanel === 'string' ? r.patchPanel : undefined, 64) || undefined,
      jackId: cleanText(typeof r.jackId === 'string' ? r.jackId : undefined, 64) || undefined,
      cableId: cleanText(typeof r.cableId === 'string' ? r.cableId : undefined, 64) || undefined,
      room: cleanText(typeof r.room === 'string' ? r.room : undefined, 64) || undefined,
      notes: cleanText(typeof r.notes === 'string' ? r.notes : undefined, 200) || undefined,
      updatedAtMs:
        typeof r.updatedAtMs === 'number' && Number.isFinite(r.updatedAtMs) && r.updatedAtMs > 0
          ? Math.round(r.updatedAtMs)
          : Date.now(),
    };
    if (!rec.patchPanel && !rec.jackId && !rec.cableId && !rec.room && !rec.notes) continue;
    out[key] = rec;
    count++;
  }
  return out;
}

export function loadPortLabels(): PortLabelMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PORT_LABELS_STORAGE_KEY);
    if (!raw) return {};
    return sanitizePortLabelMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export const PORT_LABELS_UPDATED_EVENT = 'grid:port-labels-updated';

export function savePortLabels(map: PortLabelMap): PortLabelMap {
  const clean = sanitizePortLabelMap(map);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PORT_LABELS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
    try {
      window.dispatchEvent(new CustomEvent(PORT_LABELS_UPDATED_EVENT, { detail: clean }));
    } catch {
      // ignore in non-DOM test environments
    }
  }
  return clean;
}

export function subscribePortLabelsUpdated(listener: (map: PortLabelMap) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<PortLabelMap>;
    listener(custom?.detail ? sanitizePortLabelMap(custom.detail) : loadPortLabels());
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === PORT_LABELS_STORAGE_KEY) {
      listener(loadPortLabels());
    }
  };
  window.addEventListener(PORT_LABELS_UPDATED_EVENT, handler);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(PORT_LABELS_UPDATED_EVENT, handler);
    window.removeEventListener('storage', onStorage);
  };
}

export function getPortLabelForPort(
  map: PortLabelMap,
  switchIp: string | undefined,
  portName: string | undefined
): PortLabelRecord | undefined {
  if (!switchIp || !portName) return undefined;
  const exact = map[makePortLabelKey(switchIp, portName)];
  if (exact) return exact;
  const normIp = switchIp.trim().toLowerCase();
  const normPort = portName.trim().toLowerCase();
  for (const [k, rec] of Object.entries(map)) {
    const [kIp, kPort] = k.split('::');
    if ((rec.switchIp || kIp || '').trim().toLowerCase() === normIp && (rec.portName || kPort || '').trim().toLowerCase() === normPort) {
      return rec;
    }
  }
  return undefined;
}

export function formatPortLabelCompact(rec: PortLabelRecord | undefined): string {
  if (!rec) return '';
  return [rec.patchPanel, rec.jackId, rec.cableId].filter(Boolean).join(' · ') || rec.room || '';
}

export function upsertPortLabel(
  existing: PortLabelMap,
  switchIp: string,
  portName: string,
  patch: Partial<Omit<PortLabelRecord, 'switchIp' | 'portName' | 'updatedAtMs'>>
): PortLabelMap {
  const key = makePortLabelKey(switchIp, portName);
  const next: PortLabelMap = { ...existing };
  const merged: PortLabelRecord = {
    switchIp: cleanText(switchIp, 64),
    portName: cleanText(portName, 48),
    patchPanel: cleanText(patch.patchPanel, 64) || undefined,
    jackId: cleanText(patch.jackId, 64) || undefined,
    cableId: cleanText(patch.cableId, 64) || undefined,
    room: cleanText(patch.room, 64) || undefined,
    notes: cleanText(patch.notes, 200) || undefined,
    updatedAtMs: Date.now(),
  };
  if (!merged.patchPanel && !merged.jackId && !merged.cableId && !merged.room && !merged.notes) {
    delete next[key];
    if (key) {
      const pendingDeleted = loadPendingDeletedPortLabels();
      pendingDeleted[key] = Date.now();
      savePendingDeletedPortLabels(pendingDeleted);
    }
  } else {
    next[key] = merged;
    if (key) {
      const pendingDeleted = loadPendingDeletedPortLabels();
      if (key in pendingDeleted) {
        delete pendingDeleted[key];
        savePendingDeletedPortLabels(pendingDeleted);
      }
    }
  }
  return savePortLabels(next);
}

const PENDING_DELETED_PORT_LABELS_KEY = 'grid_port_labels_deleted_v1';

function loadPendingDeletedPortLabels(): Record<string, number> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(PENDING_DELETED_PORT_LABELS_KEY);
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

function savePendingDeletedPortLabels(map: Record<string, number>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (Object.keys(map).length === 0) {
      window.localStorage.removeItem(PENDING_DELETED_PORT_LABELS_KEY);
    } else {
      window.localStorage.setItem(PENDING_DELETED_PORT_LABELS_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore quota errors
  }
}

export function removePortLabel(existing: PortLabelMap, key: string): PortLabelMap {
  const next: PortLabelMap = { ...existing };
  delete next[key];
  const pendingDeleted = loadPendingDeletedPortLabels();
  pendingDeleted[key] = Date.now();
  savePendingDeletedPortLabels(pendingDeleted);
  return savePortLabels(next);
}

function escapeCsvCell(raw: string | undefined): string {
  let val = String(raw || '');
  // Neutralize spreadsheet formula triggers on export (including leading whitespace)
  if (/^\s*[=+\-@\t\r]/.test(val)) {
    val = `'${val}`;
  }
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function exportPortLabelsCsv(map: PortLabelMap): string {
  const headers = ['Switch IP', 'Port', 'Patch Panel', 'Jack ID', 'Cable ID', 'Room', 'Notes', 'Updated At'];
  const rows = [headers.join(',')];
  const entries = Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  for (const [key, rec] of entries) {
    const [fallbackIp, fallbackPort] = key.split('::');
    rows.push(
      [
        escapeCsvCell(rec.switchIp || fallbackIp),
        escapeCsvCell(rec.portName || fallbackPort),
        escapeCsvCell(rec.patchPanel),
        escapeCsvCell(rec.jackId),
        escapeCsvCell(rec.cableId),
        escapeCsvCell(rec.room),
        escapeCsvCell(rec.notes),
        escapeCsvCell(new Date(rec.updatedAtMs).toISOString()),
      ].join(',')
    );
  }
  return rows.join('\n');
}

export async function syncPortLabelsFromBackend(): Promise<PortLabelMap | null> {
  try {
    const res = await fetch(getApiUrl('/api/port-labels'), {
      method: 'GET',
      signal: safeTimeout(2500),
    });
    if (!res.ok) return null;
    const remote = sanitizePortLabelMap(await res.json().catch(() => ({})));
    const local = loadPortLabels();
    const pendingDeleted = loadPendingDeletedPortLabels();
    const nextPendingDeleted: Record<string, number> = {};
    const merged: PortLabelMap = { ...local };
    let changed = false;
    let shouldPushBack = false;

    for (const [delKey, delTs] of Object.entries(pendingDeleted)) {
      const remoteRec = remote[delKey];
      if (!remoteRec) continue;
      if (remoteRec.updatedAtMs <= delTs) {
        shouldPushBack = true;
        nextPendingDeleted[delKey] = delTs;
        if (delKey in merged) {
          delete merged[delKey];
          changed = true;
        }
      }
    }

    for (const [k, rec] of Object.entries(remote)) {
      const delTs = nextPendingDeleted[k];
      if (delTs !== undefined && rec.updatedAtMs <= delTs) continue;
      const existing = merged[k];
      if (
        !existing ||
        rec.updatedAtMs > existing.updatedAtMs ||
        (rec.updatedAtMs === existing.updatedAtMs && JSON.stringify(rec) !== JSON.stringify(existing))
      ) {
        merged[k] = rec;
        changed = true;
      }
    }

    savePendingDeletedPortLabels(nextPendingDeleted);
    if (shouldPushBack) {
      void pushPortLabelsToBackend(merged);
    }
    return changed ? savePortLabels(merged) : local;
  } catch {
    return null;
  }
}

export async function pushPortLabelsToBackend(map: PortLabelMap): Promise<boolean> {
  try {
    const sanitized = sanitizePortLabelMap(map);
    const deletedAtSend = loadPendingDeletedPortLabels();
    const res = await fetch(getApiUrl('/api/port-labels'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitized),
      signal: safeTimeout(2500),
    });
    if (res.ok) {
      const pendingDeleted = loadPendingDeletedPortLabels();
      let dirty = false;
      for (const delKey of Object.keys(pendingDeleted)) {
        if (
          delKey in deletedAtSend &&
          pendingDeleted[delKey] === deletedAtSend[delKey] &&
          !(delKey in sanitized)
        ) {
          delete pendingDeleted[delKey];
          dirty = true;
        }
      }
      if (dirty) {
        savePendingDeletedPortLabels(pendingDeleted);
      }
    }
    return res.ok;
  } catch {
    return false;
  }
}
