import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Clock, Download, History, Trash2, X } from 'lucide-react';
import {
  computeScanDurationSummary,
  exportScanDurationHistoryCsv,
  formatLiveStopwatch,
  formatScanDurationLabel,
  ScanDurationRecord,
} from '../services/scanDurationHistory';

export type DurationTheme = 'dark' | 'gray' | 'white' | 'beige';

interface HeaderScanDurationHistoryProps {
  isScanning: boolean;
  liveElapsedMs: number;
  lastScanDurationMs: number;
  lastScanStartedAt: number | null;
  lastScanEndedAt: number | null;
  currentTargetLabel: string;
  records: ScanDurationRecord[];
  onClearHistory: () => void;
  theme: DurationTheme;
  lang: 'ko' | 'en';
  variant?: 'desktop' | 'mobile';
  openSignal?: number;
}

function formatShortTimestamp(ts: number, lang: 'ko' | 'en'): string {
  try {
    const d = new Date(ts);
    return d.toLocaleString(lang === 'ko' ? 'ko-KR' : 'en-US', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return '-';
  }
}

export const HeaderScanDurationHistory: React.FC<HeaderScanDurationHistoryProps> = ({
  isScanning,
  liveElapsedMs,
  lastScanDurationMs,
  lastScanStartedAt,
  lastScanEndedAt,
  currentTargetLabel,
  records,
  onClearHistory,
  theme,
  lang,
  variant = 'desktop',
  openSignal,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof openSignal === 'number' && openSignal > 0) {
      setIsOpen(true);
    }
  }, [openSignal]);

  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const summary = useMemo(() => computeScanDurationSummary(records), [records]);
  const isLight = theme === 'white' || theme === 'beige';

  const triggerClass = isScanning
    ? isLight
      ? 'bg-sky-50 hover:bg-sky-100 border-sky-300 text-sky-900'
      : 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/35 text-sky-300'
    : theme === 'beige'
    ? 'bg-[#efe8d7] hover:bg-[#e7dec9] border-[#cfc3aa] text-[#3a3328]'
    : theme === 'white'
    ? 'bg-slate-100 hover:bg-slate-200/80 border-slate-300 text-slate-800'
    : theme === 'gray'
    ? 'bg-slate-900/55 hover:bg-slate-900/80 border-slate-600/70 text-slate-200'
    : 'bg-black/30 hover:bg-black/45 border-white/10 text-zinc-200';

  const popoverClass =
    theme === 'beige'
      ? 'bg-[#f8f3e8] border-[#cfc3aa] text-[#2e2820] shadow-xl'
      : theme === 'white'
      ? 'bg-white border-slate-300 text-slate-900 shadow-xl'
      : theme === 'gray'
      ? 'bg-slate-800 border-slate-600 text-slate-100 shadow-2xl'
      : 'bg-zinc-900 border-zinc-700 text-zinc-100 shadow-2xl';

  const subtleBorderClass =
    theme === 'beige'
      ? 'border-[#ded4be]'
      : theme === 'white'
      ? 'border-slate-200'
      : theme === 'gray'
      ? 'border-slate-700'
      : 'border-zinc-800';

  const mutedTextClass =
    theme === 'beige'
      ? 'text-[#6e6352]'
      : theme === 'white'
      ? 'text-slate-500'
      : theme === 'gray'
      ? 'text-slate-400'
      : 'text-zinc-400';

  const surfaceCellClass =
    theme === 'beige'
      ? 'bg-[#f1e9d8] border-[#dfd4bc]'
      : theme === 'white'
      ? 'bg-slate-50 border-slate-200'
      : theme === 'gray'
      ? 'bg-slate-900/60 border-slate-700'
      : 'bg-zinc-950/60 border-zinc-800';

  const effectiveCurrentMs = isScanning
    ? liveElapsedMs
    : lastScanDurationMs > 0
      ? lastScanDurationMs
      : summary.latestDurationMs ?? 0;

  const triggerTimeText = isScanning
    ? formatLiveStopwatch(liveElapsedMs)
    : effectiveCurrentMs > 0
      ? formatScanDurationLabel(effectiveCurrentMs, lang)
      : '0.00s';

  const handleDownloadCsv = () => {
    if (records.length === 0) return;
    const csv = exportScanDurationHistoryCsv(records, lang);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `grid-scan-duration-history-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const getModeLabel = (mode: ScanDurationRecord['scanMode'], deep: boolean) => {
    const base =
      mode === 'fast'
        ? lang === 'ko'
          ? '고속'
          : 'Fast'
        : mode === 'precision'
          ? lang === 'ko'
            ? '정밀'
            : 'Precision'
          : lang === 'ko'
            ? '표준'
            : 'Standard';
    return deep ? `${base}+${lang === 'ko' ? '포트' : 'Deep'}` : base;
  };

  const getStatusLabel = (status: ScanDurationRecord['status']) => {
    if (status === 'stopped') return lang === 'ko' ? '중지됨' : 'Stopped';
    if (status === 'error') return lang === 'ko' ? '오류' : 'Error';
    return lang === 'ko' ? '완료' : 'Done';
  };

  const getStatusTextClass = (status: ScanDurationRecord['status']) => {
    if (status === 'stopped') return isLight ? 'text-amber-700' : 'text-amber-400';
    if (status === 'error') return isLight ? 'text-rose-700' : 'text-rose-400';
    return isLight ? 'text-emerald-700' : 'text-emerald-400';
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        data-testid={
          variant === 'mobile'
            ? 'mobile-header-scan-duration-trigger'
            : 'header-scan-duration-trigger'
        }
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        onClick={() => setIsOpen((prev) => !prev)}
        title={
          lang === 'ko'
            ? `스캔 진행시간 및 기록 (${records.length}건 저장됨)`
            : `Scan elapsed duration & history (${records.length} saved)`
        }
        className={`inline-flex items-center gap-1.5 rounded-md border font-mono tabular-nums whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
          variant === 'mobile' ? 'px-1.5 py-0.5 text-[9.5px]' : 'px-2 py-0.5 text-[10.5px]'
        } font-bold ${triggerClass}`}
      >
        <Clock
          className={`shrink-0 ${variant === 'mobile' ? 'w-3 h-3' : 'w-3.5 h-3.5'} ${
            isScanning
              ? isLight
                ? 'text-sky-600'
                : 'text-sky-400'
              : mutedTextClass
          }`}
        />
        <span>
          {isScanning
            ? variant === 'mobile'
              ? triggerTimeText
              : lang === 'ko'
                ? `진행 ${triggerTimeText}`
                : `Live ${triggerTimeText}`
            : effectiveCurrentMs > 0
              ? variant === 'mobile'
                ? triggerTimeText
                : lang === 'ko'
                  ? `소요 ${triggerTimeText}`
                  : `Time ${triggerTimeText}`
              : lang === 'ko'
                ? '진행시간'
                : 'Timer'}
        </span>
        {variant === 'desktop' && records.length > 0 && (
          <>
            <span className={mutedTextClass} aria-hidden="true">
              ·
            </span>
            <span className={`text-[10px] ${mutedTextClass}`}>
              {lang === 'ko' ? `기록 ${records.length}` : `${records.length} runs`}
            </span>
          </>
        )}
        <ChevronDown
          className={`w-3 h-3 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''} ${mutedTextClass}`}
        />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label={lang === 'ko' ? '스캔 진행시간 및 이력' : 'Scan Duration & History'}
          data-testid="header-scan-duration-popover"
          className={`${
            variant === 'mobile' ? 'fixed right-2.5 top-12' : 'absolute left-0 top-full mt-2'
          } z-[75] w-[380px] max-w-[calc(100vw-1.25rem)] rounded-lg border p-3.5 ${popoverClass}`}
        >
          {/* Header */}
          <div className={`flex items-start justify-between gap-2 pb-2.5 border-b ${subtleBorderClass}`}>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <History
                  className={`w-3.5 h-3.5 shrink-0 ${isLight ? 'text-sky-700' : 'text-sky-400'}`}
                />
                <h3 className="text-xs font-black tracking-tight truncate">
                  {lang === 'ko' ? '스캔 진행시간 · 실행 기록' : 'Scan Duration & History'}
                </h3>
              </div>
              <p className={`mt-0.5 text-[10.5px] font-mono tabular-nums truncate ${mutedTextClass}`}>
                {currentTargetLabel} ·{' '}
                {isScanning
                  ? lang === 'ko'
                    ? `진행 중 (${formatLiveStopwatch(liveElapsedMs)})`
                    : `Running (${formatLiveStopwatch(liveElapsedMs)})`
                  : lastScanEndedAt
                    ? `${lang === 'ko' ? '최근 완료' : 'Last'} ${formatShortTimestamp(lastScanEndedAt, lang)}`
                    : lang === 'ko'
                      ? `누적 ${records.length}건 보관`
                      : `${records.length} recorded run(s)`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={lang === 'ko' ? '닫기' : 'Close'}
              className={`p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer ${mutedTextClass}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Current / Live Timer Banner */}
          <div className={`mt-3 rounded-md border px-3 py-2 flex items-center justify-between gap-3 ${surfaceCellClass}`}>
            <div className="min-w-0">
              <div className={`text-[10px] font-semibold ${mutedTextClass}`}>
                {isScanning
                  ? lang === 'ko'
                    ? '현재 스캔 진행시간'
                    : 'Active Scan Elapsed'
                  : lang === 'ko'
                    ? '최근 스캔 소요시간'
                    : 'Latest Recorded Duration'}
              </div>
              <div className={`text-[10px] font-mono tabular-nums truncate mt-0.5 ${mutedTextClass}`}>
                {isScanning && lastScanStartedAt
                  ? `${lang === 'ko' ? '시작' : 'Started'} ${formatShortTimestamp(lastScanStartedAt, lang)}`
                  : lastScanStartedAt && lastScanEndedAt
                    ? `${formatShortTimestamp(lastScanStartedAt, lang)} → ${formatShortTimestamp(lastScanEndedAt, lang)}`
                    : lang === 'ko'
                      ? '대기 중'
                      : 'Idle'}
              </div>
            </div>
            <div
              data-testid="scan-duration-live-readout"
              className={`text-base font-black font-mono tabular-nums shrink-0 ${
                isScanning
                  ? isLight
                    ? 'text-sky-700'
                    : 'text-sky-400'
                  : ''
              }`}
            >
              {isScanning
                ? formatLiveStopwatch(liveElapsedMs)
                : effectiveCurrentMs > 0
                  ? formatScanDurationLabel(effectiveCurrentMs, lang)
                  : '--'}
            </div>
          </div>

          {/* 4-Cell Summary Strip */}
          <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
            <div className={`rounded border px-1.5 py-1.5 ${surfaceCellClass}`}>
              <div className={`text-[9.5px] ${mutedTextClass}`}>{lang === 'ko' ? '기록 수' : 'Runs'}</div>
              <div className="text-[11px] font-black font-mono tabular-nums mt-0.5">{summary.count}</div>
            </div>
            <div className={`rounded border px-1.5 py-1.5 ${surfaceCellClass}`}>
              <div className={`text-[9.5px] ${mutedTextClass}`}>{lang === 'ko' ? '최근' : 'Latest'}</div>
              <div className="text-[11px] font-black font-mono tabular-nums mt-0.5 truncate">
                {summary.latestDurationMs !== null
                  ? formatScanDurationLabel(summary.latestDurationMs, lang)
                  : '--'}
              </div>
            </div>
            <div className={`rounded border px-1.5 py-1.5 ${surfaceCellClass}`}>
              <div className={`text-[9.5px] ${mutedTextClass}`}>{lang === 'ko' ? '평균' : 'Avg'}</div>
              <div className="text-[11px] font-black font-mono tabular-nums mt-0.5 truncate">
                {summary.avgDurationMs !== null
                  ? formatScanDurationLabel(summary.avgDurationMs, lang)
                  : '--'}
              </div>
            </div>
            <div className={`rounded border px-1.5 py-1.5 ${surfaceCellClass}`}>
              <div className={`text-[9.5px] ${mutedTextClass}`}>{lang === 'ko' ? '최단' : 'Best'}</div>
              <div className="text-[11px] font-black font-mono tabular-nums mt-0.5 truncate">
                {summary.fastestDurationMs !== null
                  ? formatScanDurationLabel(summary.fastestDurationMs, lang)
                  : '--'}
              </div>
            </div>
          </div>

          {/* Recorded Runs List */}
          <div className="mt-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className={`text-[10.5px] font-bold ${mutedTextClass}`}>
                {lang === 'ko' ? '저장된 스캔 시간 기록 (최대 50건)' : 'Saved Scan Timing Log (Up to 50)'}
              </span>
              {records.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium cursor-pointer transition-colors ${subtleBorderClass} hover:bg-black/10 dark:hover:bg-white/10`}
                    title={lang === 'ko' ? 'CSV로 내보내기' : 'Export CSV'}
                  >
                    <Download className="w-2.5 h-2.5" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    data-testid="clear-scan-duration-history-btn"
                    onClick={onClearHistory}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium cursor-pointer transition-colors ${subtleBorderClass} ${
                      isLight ? 'text-rose-700 hover:bg-rose-50' : 'text-rose-400 hover:bg-rose-500/10'
                    }`}
                    title={lang === 'ko' ? '저장된 스캔 기록 삭제' : 'Clear saved scan timing history'}
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                    <span>{lang === 'ko' ? '비우기' : 'Clear'}</span>
                  </button>
                </div>
              )}
            </div>

            {records.length === 0 ? (
              <div className={`rounded-md border px-3 py-5 text-center text-[11px] ${surfaceCellClass} ${mutedTextClass}`}>
                {lang === 'ko'
                  ? '아직 저장된 스캔 시간 기록이 없습니다. 스캔을 실행하면 대상 대역, 발견 장비 수, 정확한 소요 시간이 자동 기록됩니다.'
                  : 'No scan timing records saved yet. Run a scan to automatically log target range, active hosts, and exact duration.'}
              </div>
            ) : (
              <div
                data-testid="scan-duration-history-list"
                className={`max-h-56 overflow-y-auto rounded-md border divide-y ${subtleBorderClass}`}
              >
                {records.map((rec) => (
                  <div
                    key={rec.id}
                    className={`px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] transition-colors ${
                      isLight ? 'hover:bg-black/[0.03]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-mono tabular-nums truncate">
                        <span className="font-semibold truncate">{rec.targetLabel}</span>
                        <span className={mutedTextClass} aria-hidden="true">
                          ·
                        </span>
                        <span className={`text-[10px] shrink-0 ${getStatusTextClass(rec.status)}`}>
                          {getStatusLabel(rec.status)}
                        </span>
                      </div>
                      <div className={`mt-0.5 text-[10px] font-mono tabular-nums truncate ${mutedTextClass}`}>
                        {formatShortTimestamp(rec.endedAt, lang)} · {getModeLabel(rec.scanMode, rec.deepScan)} ·{' '}
                        {lang === 'ko'
                          ? `활성 ${rec.activeCount}/${rec.totalCount}`
                          : `${rec.activeCount}/${rec.totalCount} active`}
                        {rec.isScheduled ? ` · ${rec.scheduleName || (lang === 'ko' ? '예약' : 'Sched')}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className={`font-black text-[11.5px] ${isLight ? 'text-sky-700' : 'text-sky-400'}`}>
                        {formatScanDurationLabel(rec.durationMs, lang)}
                      </div>
                      <div className={`text-[9.5px] ${mutedTextClass}`}>{rec.durationMs}ms</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
