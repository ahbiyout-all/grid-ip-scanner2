export type ScanRunMode = 'fast' | 'standard' | 'precision';
export type ScanRunStatus = 'completed' | 'stopped' | 'error';

export interface ScanDurationRecord {
  id: string;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  targetLabel: string;
  activeCount: number;
  scannedCount: number;
  totalCount: number;
  scanMode: ScanRunMode;
  deepScan: boolean;
  status: ScanRunStatus;
  isScheduled?: boolean;
  scheduleName?: string;
}

export interface AppendScanDurationInput {
  id?: string;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  targetLabel: string;
  activeCount: number;
  scannedCount: number;
  totalCount: number;
  scanMode: ScanRunMode;
  deepScan: boolean;
  status: ScanRunStatus;
  isScheduled?: boolean;
  scheduleName?: string;
}

export interface ScanDurationSummaryStats {
  count: number;
  latestDurationMs: number | null;
  avgDurationMs: number | null;
  fastestDurationMs: number | null;
  slowestDurationMs: number | null;
}

export const SCAN_DURATION_HISTORY_STORAGE_KEY = 'grid_scan_duration_history_v1';
export const MAX_SCAN_DURATION_HISTORY_RECORDS = 50;

function getDefaultStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage access failure
  }
  return null;
}

/**
 * Formats milliseconds as a live tabular stopwatch string:
 * - < 1 hour: MM:SS.d (e.g. 00:01.4)
 * - >= 1 hour: HH:MM:SS (e.g. 01:04:12)
 */
export function formatLiveStopwatch(ms: number): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalTenths = Math.floor(safeMs / 100);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

/**
 * Formats completed scan duration cleanly for human reading with consistent precision.
 */
export function formatScanDurationLabel(ms: number, lang: 'ko' | 'en'): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  if (safeMs < 1000) {
    return `${Math.round(safeMs)}ms`;
  }
  const totalSeconds = safeMs / 1000;
  if (totalSeconds < 60) {
    return lang === 'ko' ? `${totalSeconds.toFixed(2)}초` : `${totalSeconds.toFixed(2)}s`;
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return lang === 'ko'
      ? `${hours}시간 ${minutes}분 ${Math.floor(seconds)}초`
      : `${hours}h ${minutes}m ${Math.floor(seconds)}s`;
  }
  return lang === 'ko'
    ? `${minutes}분 ${seconds.toFixed(1)}초`
    : `${minutes}m ${seconds.toFixed(1)}s`;
}

function sanitizeScanMode(raw: unknown): ScanRunMode {
  if (raw === 'fast' || raw === 'standard' || raw === 'precision') {
    return raw;
  }
  return 'fast';
}

function sanitizeScanStatus(raw: unknown): ScanRunStatus {
  if (raw === 'completed' || raw === 'stopped' || raw === 'error') {
    return raw;
  }
  return 'completed';
}

function normalizeRecord(raw: unknown): ScanDurationRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const startedAt = Number(item.startedAt);
  const endedAt = Number(item.endedAt);
  const rawDuration = Number(item.durationMs);
  const durationMs =
    Number.isFinite(rawDuration) && rawDuration >= 0
      ? rawDuration
      : Number.isFinite(startedAt) && Number.isFinite(endedAt) && endedAt >= startedAt
        ? endedAt - startedAt
        : 0;
  if (!Number.isFinite(endedAt) || endedAt <= 0) return null;
  const targetLabel =
    typeof item.targetLabel === 'string' && item.targetLabel.trim() !== ''
      ? item.targetLabel.trim()
      : '192.168.0.1-254';
  const safeStartedAt =
    Number.isFinite(startedAt) && startedAt > 0 ? startedAt : Math.max(0, endedAt - durationMs);
  const id =
    typeof item.id === 'string' && item.id.trim() !== ''
      ? item.id.trim()
      : `scan_${safeStartedAt}_${endedAt}`;

  return {
    id,
    startedAt: safeStartedAt,
    endedAt,
    durationMs: Math.max(1, Math.round(durationMs)),
    targetLabel,
    activeCount: Math.max(0, Math.round(Number(item.activeCount) || 0)),
    scannedCount: Math.max(0, Math.round(Number(item.scannedCount) || 0)),
    totalCount: Math.max(0, Math.round(Number(item.totalCount) || 0)),
    scanMode: sanitizeScanMode(item.scanMode),
    deepScan: Boolean(item.deepScan),
    status: sanitizeScanStatus(item.status),
    ...(item.isScheduled ? { isScheduled: true } : {}),
    ...(typeof item.scheduleName === 'string' && item.scheduleName.trim() !== ''
      ? { scheduleName: item.scheduleName.trim() }
      : {}),
  };
}

export function loadScanDurationHistory(
  storage: Storage | null = getDefaultStorage()
): ScanDurationRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(SCAN_DURATION_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeRecord)
      .filter((r): r is ScanDurationRecord => r !== null)
      .sort((a, b) => b.endedAt - a.endedAt)
      .slice(0, MAX_SCAN_DURATION_HISTORY_RECORDS);
  } catch {
    return [];
  }
}

export function saveScanDurationHistory(
  records: ScanDurationRecord[],
  storage: Storage | null = getDefaultStorage()
): ScanDurationRecord[] {
  const sanitized = records
    .map(normalizeRecord)
    .filter((r): r is ScanDurationRecord => r !== null)
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, MAX_SCAN_DURATION_HISTORY_RECORDS);
  if (storage) {
    try {
      storage.setItem(SCAN_DURATION_HISTORY_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // fallback: keep fewer entries if storage is tight
      try {
        storage.setItem(SCAN_DURATION_HISTORY_STORAGE_KEY, JSON.stringify(sanitized.slice(0, 15)));
      } catch {
        // ignore
      }
    }
  }
  return sanitized;
}

export function appendScanDurationRecord(
  input: AppendScanDurationInput,
  storage: Storage | null = getDefaultStorage()
): ScanDurationRecord[] {
  const existing = loadScanDurationHistory(storage);
  const generatedId =
    input.id && input.id.trim() !== ''
      ? input.id.trim()
      : `scan_${input.startedAt}_${Math.random().toString(36).slice(2, 7)}`;
  const nextRecord = normalizeRecord({
    ...input,
    id: generatedId,
  });
  if (!nextRecord) return existing;

  const deduped = existing.filter(
    (item) =>
      item.id !== nextRecord.id &&
      !(item.startedAt === nextRecord.startedAt && item.targetLabel === nextRecord.targetLabel)
  );
  return saveScanDurationHistory([nextRecord, ...deduped], storage);
}

export function clearScanDurationHistory(
  storage: Storage | null = getDefaultStorage()
): ScanDurationRecord[] {
  if (storage) {
    try {
      storage.removeItem(SCAN_DURATION_HISTORY_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return [];
}

export function computeScanDurationSummary(
  records: ScanDurationRecord[]
): ScanDurationSummaryStats {
  if (!Array.isArray(records) || records.length === 0) {
    return {
      count: 0,
      latestDurationMs: null,
      avgDurationMs: null,
      fastestDurationMs: null,
      slowestDurationMs: null,
    };
  }
  let sum = 0;
  let fastest = Number.POSITIVE_INFINITY;
  let slowest = 0;
  for (const rec of records) {
    const ms = Math.max(0, Number(rec.durationMs) || 0);
    sum += ms;
    if (ms < fastest) fastest = ms;
    if (ms > slowest) slowest = ms;
  }
  return {
    count: records.length,
    latestDurationMs: Math.max(0, Number(records[0].durationMs) || 0),
    avgDurationMs: Math.round(sum / records.length),
    fastestDurationMs: Number.isFinite(fastest) ? fastest : null,
    slowestDurationMs: slowest,
  };
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportScanDurationHistoryCsv(
  records: ScanDurationRecord[],
  lang: 'ko' | 'en'
): string {
  const headers =
    lang === 'ko'
      ? ['시작시각', '종료시각', '스캔대상', '소요시간(ms)', '소요시간', '스캔모드', '정밀스캔', '상태', '활성장비', '스캔IP', '전체IP', '스케줄']
      : ['Started At', 'Ended At', 'Target Range', 'Duration (ms)', 'Duration', 'Mode', 'Deep Scan', 'Status', 'Active', 'Scanned', 'Total', 'Schedule'];

  const rows = records.map((rec) => [
    new Date(rec.startedAt).toISOString(),
    new Date(rec.endedAt).toISOString(),
    rec.targetLabel,
    rec.durationMs,
    formatScanDurationLabel(rec.durationMs, lang),
    rec.scanMode,
    rec.deepScan ? 'YES' : 'NO',
    rec.status,
    rec.activeCount,
    rec.scannedCount,
    rec.totalCount,
    rec.isScheduled ? rec.scheduleName || 'Scheduled' : 'Manual',
  ]);

  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}
