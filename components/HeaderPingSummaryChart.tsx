import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, ChevronDown, X } from 'lucide-react';
import type { ScanResult } from '../types';
import { computeSubnetPingSummary } from '../services/pingSummaryStats';

export type HeaderTheme = 'dark' | 'gray' | 'white' | 'beige';

interface HeaderPingSummaryChartProps {
  results: Record<string, ScanResult>;
  subnetLabel: string;
  isScanning: boolean;
  theme: HeaderTheme;
  lang: 'ko' | 'en';
  variant?: 'desktop' | 'mobile';
}

export const HeaderPingSummaryChart: React.FC<HeaderPingSummaryChartProps> = ({
  results,
  subnetLabel,
  isScanning,
  theme,
  lang,
  variant = 'desktop',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const summary = useMemo(() => computeSubnetPingSummary(results), [results]);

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

  const isLight = theme === 'white' || theme === 'beige';

  const triggerClass =
    theme === 'beige'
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

  // Inline mini stacked bar dimensions (SVG attributes only, zero inline CSS styles)
  const miniBarWidth = variant === 'mobile' ? 32 : 48;
  const miniBarHeight = variant === 'mobile' ? 6 : 8;
  const safeTotal = Math.max(summary.total, 1);

  const miniActiveW = (summary.active / safeTotal) * miniBarWidth;
  const miniScanningW = (summary.scanning / safeTotal) * miniBarWidth;
  const miniInactiveW = (summary.inactive / safeTotal) * miniBarWidth;

  // Popover full-width stacked bar dimensions
  const fullBarWidth = 288;
  const fullBarHeight = 10;
  const fullActiveW = (summary.active / safeTotal) * fullBarWidth;
  const fullScanningW = (summary.scanning / safeTotal) * fullBarWidth;
  const fullInactiveW = (summary.inactive / safeTotal) * fullBarWidth;

  // Donut chart geometry (radius 30, circumference = 2 * pi * 30)
  const donutRadius = 30;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutActiveLen = (summary.active / safeTotal) * donutCircumference;
  const donutScanningLen = (summary.scanning / safeTotal) * donutCircumference;
  const donutInactiveLen = (summary.inactive / safeTotal) * donutCircumference;

  const trackStroke = isLight ? '#e2e8f0' : '#27272a';
  const trackFill = isLight ? '#e2e8f0' : '#27272a';
  const inactiveColor = isLight ? '#e11d48' : '#f43f5e';
  const activeColor = '#10b981';
  const scanningColor = '#f59e0b';

  const maxLatencyBucket = Math.max(
    summary.latencyBuckets.fast,
    summary.latencyBuckets.normal,
    summary.latencyBuckets.elevated,
    1
  );

  const responseRateLabel =
    summary.probed > 0 ? `${Math.round(summary.activePercentOfProbed)}%` : '0%';

  const triggerTitle =
    lang === 'ko'
      ? `${subnetLabel} Ping 요약 — 활성 ${summary.active}대 / 비활성 ${summary.inactive}대 (클릭하여 상세 차트 보기)`
      : `${subnetLabel} Ping Summary — ${summary.active} active / ${summary.inactive} inactive (click for breakdown)`;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        data-testid={
          variant === 'mobile' ? 'mobile-header-ping-summary-chart' : 'header-ping-summary-chart'
        }
        aria-expanded={isOpen}
        aria-label={triggerTitle}
        title={triggerTitle}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`inline-flex items-center border rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          variant === 'mobile'
            ? 'gap-1.5 px-1.5 py-0.5 text-[9.5px]'
            : 'gap-2 px-2 py-0.5 text-[10.5px]'
        } font-bold font-mono tabular-nums ${triggerClass}`}
      >
        {variant === 'desktop' && (
          <BarChart3 className={`w-3 h-3 shrink-0 ${isLight ? 'text-sky-700' : 'text-sky-400'}`} />
        )}

        <svg
          width={miniBarWidth}
          height={miniBarHeight}
          viewBox={`0 0 ${miniBarWidth} ${miniBarHeight}`}
          aria-hidden="true"
          className="shrink-0 overflow-hidden rounded-[2px]"
        >
          <rect x={0} y={0} width={miniBarWidth} height={miniBarHeight} fill={trackFill} />
          {miniActiveW > 0 && (
            <rect x={0} y={0} width={miniActiveW} height={miniBarHeight} fill={activeColor} />
          )}
          {miniScanningW > 0 && (
            <rect
              x={miniActiveW}
              y={0}
              width={miniScanningW}
              height={miniBarHeight}
              fill={scanningColor}
            />
          )}
          {miniInactiveW > 0 && (
            <rect
              x={miniActiveW + miniScanningW}
              y={0}
              width={miniInactiveW}
              height={miniBarHeight}
              fill={inactiveColor}
            />
          )}
        </svg>

        <span className="inline-flex items-center gap-1">
          <span className={isLight ? 'text-emerald-700' : 'text-emerald-400'}>
            {lang === 'ko' ? `활성 ${summary.active}` : `ON ${summary.active}`}
          </span>
          <span className={mutedTextClass}>/</span>
          <span className={isLight ? 'text-rose-700' : 'text-rose-400'}>
            {lang === 'ko' ? `미응답 ${summary.inactive}` : `OFF ${summary.inactive}`}
          </span>
          {variant === 'desktop' && (
            <span className={`ml-0.5 text-[9.5px] ${mutedTextClass}`}>
              ({responseRateLabel})
            </span>
          )}
        </span>

        <ChevronDown
          className={`w-3 h-3 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''} ${mutedTextClass}`}
        />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label={lang === 'ko' ? '서브넷 Ping 통계 차트' : 'Subnet Ping Statistics Chart'}
          data-testid="header-ping-summary-popover"
          className={`${
            variant === 'mobile' ? 'fixed left-2.5 top-12' : 'absolute left-0 top-full mt-2'
          } z-[75] w-[328px] max-w-[calc(100vw-1.25rem)] rounded-lg border p-3.5 ${popoverClass}`}
        >
          {/* Popover Header */}
          <div className={`flex items-start justify-between gap-2 pb-2.5 border-b ${subtleBorderClass}`}>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <BarChart3 className={`w-3.5 h-3.5 shrink-0 ${isLight ? 'text-sky-700' : 'text-sky-400'}`} />
                <h3 className="text-xs font-black tracking-tight truncate">
                  {lang === 'ko' ? '서브넷 Ping 응답 요약' : 'Subnet Ping Summary'}
                </h3>
              </div>
              <p className={`mt-0.5 text-[10.5px] font-mono tabular-nums truncate ${mutedTextClass}`}>
                {subnetLabel} · {lang === 'ko' ? '탐색' : 'Probed'} {summary.probed}/{summary.total}
                {isScanning ? (lang === 'ko' ? ' (진행중)' : ' (Live)') : ''}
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

          {/* Donut Ring + Tabular Host Counts */}
          <div className="mt-3 flex items-center gap-3.5">
            <div className="relative shrink-0">
              <svg width={80} height={80} viewBox="0 0 80 80" aria-hidden="true">
                <circle
                  cx={40}
                  cy={40}
                  r={donutRadius}
                  fill="none"
                  stroke={trackStroke}
                  strokeWidth={9}
                />
                {donutActiveLen > 0 && (
                  <circle
                    cx={40}
                    cy={40}
                    r={donutRadius}
                    fill="none"
                    stroke={activeColor}
                    strokeWidth={9}
                    strokeDasharray={`${donutActiveLen} ${donutCircumference}`}
                    strokeDashoffset={0}
                    transform="rotate(-90 40 40)"
                  />
                )}
                {donutScanningLen > 0 && (
                  <circle
                    cx={40}
                    cy={40}
                    r={donutRadius}
                    fill="none"
                    stroke={scanningColor}
                    strokeWidth={9}
                    strokeDasharray={`${donutScanningLen} ${donutCircumference}`}
                    strokeDashoffset={-donutActiveLen}
                    transform="rotate(-90 40 40)"
                  />
                )}
                {donutInactiveLen > 0 && (
                  <circle
                    cx={40}
                    cy={40}
                    r={donutRadius}
                    fill="none"
                    stroke={inactiveColor}
                    strokeWidth={9}
                    strokeDasharray={`${donutInactiveLen} ${donutCircumference}`}
                    strokeDashoffset={-(donutActiveLen + donutScanningLen)}
                    transform="rotate(-90 40 40)"
                  />
                )}
                <text
                  x={40}
                  y={38}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="currentColor"
                  fontSize={14}
                  fontWeight={800}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {responseRateLabel}
                </text>
                <text
                  x={40}
                  y={52}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={isLight ? '#64748b' : '#94a3b8'}
                  fontSize={8}
                  fontWeight={700}
                >
                  {lang === 'ko' ? '응답률' : 'ALIVE'}
                </text>
              </svg>
            </div>

            <div className="flex-1 min-w-0 space-y-1.5 text-[11px] font-mono tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-sans font-semibold">
                  <span className="w-2 h-2 rounded-[2px] bg-emerald-500 shrink-0" />
                  <span>{lang === 'ko' ? '활성 (응답)' : 'Active (ON)'}</span>
                </span>
                <span className="font-bold">
                  {summary.active}{' '}
                  <span className={mutedTextClass}>({summary.activePercentOfTotal}%)</span>
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-sans font-semibold">
                  <span className="w-2 h-2 rounded-[2px] bg-rose-500 shrink-0" />
                  <span>{lang === 'ko' ? '비활성 (미응답)' : 'Inactive (OFF)'}</span>
                </span>
                <span className="font-bold">
                  {summary.inactive}{' '}
                  <span className={mutedTextClass}>({summary.inactivePercentOfTotal}%)</span>
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-sans font-medium">
                  <span
                    className={`w-2 h-2 rounded-[2px] shrink-0 ${
                      summary.scanning > 0
                        ? 'bg-amber-500'
                        : isLight
                        ? 'bg-slate-300'
                        : 'bg-zinc-700'
                    }`}
                  />
                  <span className={mutedTextClass}>
                    {summary.scanning > 0
                      ? lang === 'ko'
                        ? '스캔 중 / 대기'
                        : 'Scanning / Idle'
                      : lang === 'ko'
                      ? '대기 (미탐색)'
                      : 'Idle / Pending'}
                  </span>
                </span>
                <span className={mutedTextClass}>
                  {summary.scanning > 0
                    ? `${summary.scanning} / ${summary.idle}`
                    : summary.idle}
                </span>
              </div>
            </div>
          </div>

          {/* Full Subnet Stacked Ratio Bar */}
          <div className="mt-3">
            <svg
              width="100%"
              height={fullBarHeight}
              viewBox={`0 0 ${fullBarWidth} ${fullBarHeight}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              className="block rounded-[3px] overflow-hidden"
            >
              <rect x={0} y={0} width={fullBarWidth} height={fullBarHeight} fill={trackFill} />
              {fullActiveW > 0 && (
                <rect x={0} y={0} width={fullActiveW} height={fullBarHeight} fill={activeColor} />
              )}
              {fullScanningW > 0 && (
                <rect
                  x={fullActiveW}
                  y={0}
                  width={fullScanningW}
                  height={fullBarHeight}
                  fill={scanningColor}
                />
              )}
              {fullInactiveW > 0 && (
                <rect
                  x={fullActiveW + fullScanningW}
                  y={0}
                  width={fullInactiveW}
                  height={fullBarHeight}
                  fill={inactiveColor}
                />
              )}
            </svg>
          </div>

          {/* Ping RTT Latency Breakdown */}
          <div className={`mt-3 pt-2.5 border-t ${subtleBorderClass}`}>
            <div className="flex items-center justify-between text-[10.5px] mb-2">
              <span className="font-bold">
                {lang === 'ko' ? 'Ping 응답 지연 (RTT)' : 'Ping Latency (RTT)'}
              </span>
              {summary.measuredLatencyCount > 0 ? (
                <span className={`font-mono tabular-nums ${mutedTextClass}`}>
                  {summary.minLatencyMs} / <strong className={isLight ? 'text-slate-900' : 'text-zinc-100'}>{summary.avgLatencyMs}</strong> / {summary.maxLatencyMs} ms
                </span>
              ) : (
                <span className={mutedTextClass}>
                  {lang === 'ko' ? '측정 데이터 없음' : 'No RTT samples'}
                </span>
              )}
            </div>

            {summary.measuredLatencyCount > 0 && (
              <div className="space-y-1.5 text-[10px] font-mono tabular-nums">
                {[
                  {
                    label: '< 15ms',
                    count: summary.latencyBuckets.fast,
                    color: '#10b981',
                  },
                  {
                    label: '15–59ms',
                    count: summary.latencyBuckets.normal,
                    color: '#0ea5e9',
                  },
                  {
                    label: '60ms+',
                    count: summary.latencyBuckets.elevated,
                    color: '#f59e0b',
                  },
                ].map((bucket) => {
                  const barMaxW = 164;
                  const bucketW = (bucket.count / maxLatencyBucket) * barMaxW;
                  return (
                    <div key={bucket.label} className="flex items-center gap-2">
                      <span className={`w-14 shrink-0 ${mutedTextClass}`}>{bucket.label}</span>
                      <svg
                        width={barMaxW}
                        height={6}
                        viewBox={`0 0 ${barMaxW} 6`}
                        aria-hidden="true"
                        className="flex-1 rounded-[2px] overflow-hidden"
                      >
                        <rect x={0} y={0} width={barMaxW} height={6} fill={trackFill} />
                        {bucketW > 0 && (
                          <rect x={0} y={0} width={bucketW} height={6} fill={bucket.color} />
                        )}
                      </svg>
                      <span className="w-7 text-right font-bold">{bucket.count}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default HeaderPingSummaryChart;
