import React, { useMemo } from 'react';
import {
  DEFAULT_SNMP_BANDWIDTH_THRESHOLDS,
  SnmpBandwidthThresholds,
  formatBitrateBps,
} from '../services/snmpPollScheduler';
import {
  type PortTrafficSample,
  evaluateSparklineHistoricalBaseline,
} from '../services/snmpTrafficMonitor';

export interface TrafficSparklineProps {
  samples: PortTrafficSample[];
  thresholds?: SnmpBandwidthThresholds;
  variant?: 'compact' | 'detailed';
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
}

export const TrafficSparkline: React.FC<TrafficSparklineProps> = ({
  samples,
  thresholds = DEFAULT_SNMP_BANDWIDTH_THRESHOLDS,
  variant = 'compact',
  theme,
  lang,
}) => {
  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';

  const width = variant === 'compact' ? 68 : 260;
  const height = variant === 'compact' ? 20 : 68;
  const padX = variant === 'compact' ? 2 : 6;
  const padY = variant === 'compact' ? 2 : 6;

  const baseline = useMemo(() => evaluateSparklineHistoricalBaseline(samples), [samples]);

  const geometry = useMemo(() => {
    if (!samples || samples.length === 0) return null;

    const activePeaks = samples
      .filter((s) => !s.counterReset && Number.isFinite(s.peakBps))
      .map((s) => s.peakBps);

    const maxMeasured = activePeaks.length > 0 ? Math.max(...activePeaks) : 0;
    const warnBps = thresholds.enabled ? thresholds.warnMbps * 1_000_000 : 0;
    const critBps = thresholds.enabled ? thresholds.criticalMbps * 1_000_000 : 0;
    const scaleTop = Math.max(
      variant === 'detailed' ? critBps * 1.1 : warnBps * 1.2,
      maxMeasured * 1.15,
      1_000_000
    );

    const usableW = Math.max(1, width - padX * 2);
    const usableH = Math.max(1, height - padY * 2);
    const count = samples.length;

    const xForIndex = (idx: number) => {
      if (count <= 1) return padX + usableW / 2;
      return padX + (idx / (count - 1)) * usableW;
    };

    const yForBps = (bps: number) => {
      const ratio = Math.max(0, Math.min(1, bps / scaleTop));
      return padY + usableH - ratio * usableH;
    };

    const rxSegments: string[] = [];
    const txSegments: string[] = [];
    let rxActive: string[] = [];
    let txActive: string[] = [];

    const points: Array<{
      x: number;
      rxY: number;
      txY: number;
      peakY: number;
      rxBps: number;
      txBps: number;
      peakBps: number;
      counterReset: boolean;
      level: 'normal' | 'warn' | 'critical';
    }> = [];

    samples.forEach((s, idx) => {
      const x = xForIndex(idx);
      if (s.counterReset) {
        if (rxActive.length > 1) rxSegments.push(rxActive.join(' '));
        if (txActive.length > 1) txSegments.push(txActive.join(' '));
        rxActive = [];
        txActive = [];
        points.push({
          x,
          rxY: padY + usableH,
          txY: padY + usableH,
          peakY: padY + 2,
          rxBps: 0,
          txBps: 0,
          peakBps: 0,
          counterReset: true,
          level: 'normal',
        });
        return;
      }

      const rx = Number.isFinite(s.rxBps) && s.rxBps > 0 ? s.rxBps : 0;
      const tx = Number.isFinite(s.txBps) && s.txBps > 0 ? s.txBps : 0;
      const peak = Math.max(rx, tx);
      const rxY = yForBps(rx);
      const txY = yForBps(tx);
      const peakY = yForBps(peak);
      const level =
        thresholds.enabled && peak >= critBps
          ? 'critical'
          : thresholds.enabled && peak >= warnBps
          ? 'warn'
          : 'normal';

      rxActive.push(`${x.toFixed(1)},${rxY.toFixed(1)}`);
      txActive.push(`${x.toFixed(1)},${txY.toFixed(1)}`);
      points.push({
        x,
        rxY,
        txY,
        peakY,
        rxBps: rx,
        txBps: tx,
        peakBps: peak,
        counterReset: false,
        level,
      });
    });

    if (rxActive.length > 1) rxSegments.push(rxActive.join(' '));
    if (txActive.length > 1) txSegments.push(txActive.join(' '));

    return {
      rxSegments,
      txSegments,
      points,
      avgY: baseline.baselineCount > 0 ? yForBps(baseline.avgPeakBps) : null,
      warnY: warnBps > 0 ? yForBps(warnBps) : null,
      critY: critBps > 0 ? yForBps(critBps) : null,
    };
  }, [
    samples,
    baseline.baselineCount,
    baseline.avgPeakBps,
    thresholds.enabled,
    thresholds.warnMbps,
    thresholds.criticalMbps,
    width,
    height,
    padX,
    padY,
    variant,
  ]);

  if (!geometry) {
    return (
      <div
        className={`inline-flex items-center justify-center rounded border text-[9px] font-mono ${
          variant === 'compact' ? 'w-[68px] h-[20px]' : 'w-full h-[68px]'
        } ${
          isLight ? 'border-slate-200 text-slate-400 bg-slate-50' : 'border-white/10 text-slate-500 bg-black/20'
        }`}
      >
        {isKo ? '대기중' : 'No Data'}
      </div>
    );
  }

  const latestPoint = geometry.points[geometry.points.length - 1];
  const isPulseActive = baseline.exceedsAverage && Boolean(latestPoint && !latestPoint.counterReset);
  const isSurge = baseline.surgeSeverity === 'surge';
  const haloAnimCls = isSurge ? 'sparkline-halo-surge' : 'sparkline-halo-elevated';
  const beaconRingCls = isSurge ? 'sparkline-beacon-ring-surge' : 'sparkline-beacon-ring-elevated';
  const beaconCoreCls = isSurge ? 'sparkline-beacon-core-surge' : 'sparkline-beacon-core-elevated';
  const auraAnimCls = isSurge ? 'sparkline-aura-surge' : 'sparkline-aura-elevated';

  const pulseAccentColor =
    latestPoint?.level === 'critical'
      ? '#f43f5e'
      : latestPoint?.level === 'warn' || isSurge
      ? '#f59e0b'
      : '#22d3ee';

  const auraFill =
    latestPoint?.level === 'critical'
      ? isLight
        ? 'rgba(244, 63, 94, 0.14)'
        : 'rgba(244, 63, 94, 0.16)'
      : isSurge
      ? isLight
        ? 'rgba(245, 158, 11, 0.14)'
        : 'rgba(245, 158, 11, 0.14)'
      : isLight
      ? 'rgba(6, 182, 212, 0.12)'
      : 'rgba(34, 211, 238, 0.12)';

  const avgDeltaPct =
    baseline.avgPeakBps > 0
      ? Math.round(((baseline.latestPeakBps - baseline.avgPeakBps) / baseline.avgPeakBps) * 100)
      : baseline.exceedsAverage
      ? 100
      : 0;

  const sparklineTitle =
    baseline.baselineCount > 0
      ? isKo
        ? `현재 ↓ ${formatBitrateBps(baseline.latestRxBps)} / ↑ ${formatBitrateBps(baseline.latestTxBps)} · 평균 ${formatBitrateBps(baseline.avgPeakBps)}${
            baseline.exceedsAverage ? ` (평균 대비 +${avgDeltaPct}% 상승)` : ''
          }`
        : `Live ↓ ${formatBitrateBps(baseline.latestRxBps)} / ↑ ${formatBitrateBps(baseline.latestTxBps)} · Avg ${formatBitrateBps(baseline.avgPeakBps)}${
            baseline.exceedsAverage ? ` (+${avgDeltaPct}% above avg)` : ''
          }`
      : isKo
      ? `포트 트래픽 추이 (${samples.length}개 샘플)`
      : `Port traffic trend (${samples.length} samples)`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={variant === 'compact' ? 'w-[68px] h-[20px] shrink-0 overflow-visible' : 'w-full h-[68px] overflow-visible'}
      role="img"
      aria-label={sparklineTitle}
    >
      <title>{sparklineTitle}</title>

      {variant === 'detailed' && (
        <rect
          x={0}
          y={0}
          width={width}
          height={height}
          rx={6}
          fill={isLight ? 'rgba(15, 23, 42, 0.03)' : 'rgba(0, 0, 0, 0.28)'}
          stroke={
            isPulseActive
              ? pulseAccentColor
              : isLight
              ? 'rgba(15, 23, 42, 0.1)'
              : 'rgba(255, 255, 255, 0.08)'
          }
          strokeOpacity={isPulseActive ? 0.45 : 1}
          className="sparkline-transition"
        />
      )}

      {/* Smooth Ambient Aura when packet rates exceed historical average */}
      {isPulseActive && (
        <rect
          x={variant === 'compact' ? 0 : 1}
          y={variant === 'compact' ? 0 : 1}
          width={variant === 'compact' ? width : width - 2}
          height={variant === 'compact' ? height : height - 2}
          rx={variant === 'compact' ? 3 : 5}
          fill={auraFill}
          className={`sparkline-transition pointer-events-none ${auraAnimCls}`}
        />
      )}

      {variant === 'detailed' && (
        <>
          {geometry.warnY !== null && geometry.warnY >= padY && geometry.warnY <= height - padY && (
            <line
              x1={padX}
              x2={width - padX}
              y1={geometry.warnY}
              y2={geometry.warnY}
              stroke="#f59e0b"
              strokeWidth={0.9}
              strokeDasharray="3 2"
              opacity={0.7}
            />
          )}
          {geometry.critY !== null && geometry.critY >= padY && geometry.critY <= height - padY && (
            <line
              x1={padX}
              x2={width - padX}
              y1={geometry.critY}
              y2={geometry.critY}
              stroke="#f43f5e"
              strokeWidth={0.9}
              strokeDasharray="3 2"
              opacity={0.75}
            />
          )}
        </>
      )}

      {/* Historical Average Reference Line */}
      {geometry.avgY !== null && geometry.avgY >= padY && geometry.avgY <= height - padY && (
        <line
          x1={padX}
          x2={width - padX}
          y1={geometry.avgY}
          y2={geometry.avgY}
          stroke={isPulseActive ? pulseAccentColor : isLight ? '#64748b' : '#94a3b8'}
          strokeWidth={variant === 'compact' ? 0.75 : 1}
          strokeDasharray="2 2"
          opacity={isPulseActive ? 0.65 : 0.42}
          className="sparkline-transition"
        />
      )}

      {/* Animated Halo Under-Strokes when Tx / Rx exceed historical averages */}
      {isPulseActive &&
        (baseline.excessDirection === 'tx' || baseline.excessDirection === 'both') &&
        geometry.txSegments.map((pts, idx) => (
          <polyline
            key={`tx-halo-${idx}`}
            fill="none"
            stroke="#818cf8"
            strokeWidth={variant === 'compact' ? 3.2 : 4.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={pts}
            className={`sparkline-transition ${haloAnimCls}`}
          />
        ))}

      {isPulseActive &&
        (baseline.excessDirection === 'rx' ||
          baseline.excessDirection === 'both' ||
          baseline.excessDirection === 'none') &&
        geometry.rxSegments.map((pts, idx) => (
          <polyline
            key={`rx-halo-${idx}`}
            fill="none"
            stroke={pulseAccentColor}
            strokeWidth={variant === 'compact' ? 3.4 : 4.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={pts}
            className={`sparkline-transition ${haloAnimCls}`}
          />
        ))}

      {/* Tx Series (Indigo) */}
      {geometry.txSegments.map((pts, idx) => (
        <polyline
          key={`tx-${idx}`}
          fill="none"
          stroke="#818cf8"
          strokeWidth={variant === 'compact' ? (isPulseActive ? 1.45 : 1.25) : isPulseActive ? 2.05 : 1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pts}
          className="sparkline-transition"
        />
      ))}

      {/* Rx Series (Cyan) */}
      {geometry.rxSegments.map((pts, idx) => (
        <polyline
          key={`rx-${idx}`}
          fill="none"
          stroke="#06b6d4"
          strokeWidth={variant === 'compact' ? (isPulseActive ? 1.65 : 1.4) : isPulseActive ? 2.25 : 1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pts}
          className="sparkline-transition"
        />
      ))}

      {/* Sample markers & counter resets */}
      {geometry.points.map((pt, idx) => {
        if (pt.counterReset) {
          return (
            <line
              key={`rst-${idx}`}
              x1={pt.x}
              x2={pt.x}
              y1={padY}
              y2={height - padY}
              stroke="#f59e0b"
              strokeWidth={variant === 'compact' ? 1.2 : 1.8}
              strokeDasharray="2 2"
              opacity={0.8}
            >
              <title>{isKo ? 'SNMP 카운터 초기화' : 'SNMP Counter Reset'}</title>
            </line>
          );
        }

        const isLatest = idx === geometry.points.length - 1;
        const shouldRender = variant === 'detailed' || pt.level !== 'normal' || isLatest;
        if (!shouldRender) return null;

        const dotColor =
          pt.level === 'critical'
            ? '#f43f5e'
            : pt.level === 'warn'
            ? '#f59e0b'
            : isLatest && isPulseActive
            ? pulseAccentColor
            : '#10b981';

        const dotRadius =
          variant === 'compact'
            ? pt.level === 'critical' || (isLatest && isSurge)
              ? 2.1
              : 1.5
            : pt.level === 'critical' || (isLatest && isSurge)
            ? 3
            : 2.1;

        return (
          <g key={`pt-${idx}`}>
            {isLatest && isPulseActive && (
              <circle
                cx={pt.x}
                cy={pt.peakY}
                r={variant === 'compact' ? 2.4 : 3.4}
                fill="none"
                stroke={pulseAccentColor}
                strokeWidth={variant === 'compact' ? 1.1 : 1.5}
                className={beaconRingCls}
              />
            )}
            <circle
              cx={pt.x}
              cy={pt.peakY}
              r={dotRadius}
              fill={dotColor}
              className={`sparkline-transition ${isLatest && isPulseActive ? beaconCoreCls : ''}`}
            >
              <title>{`↓ ${formatBitrateBps(pt.rxBps)} / ↑ ${formatBitrateBps(pt.txBps)}`}</title>
            </circle>
          </g>
        );
      })}
    </svg>
  );
};
