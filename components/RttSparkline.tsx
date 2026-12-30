import React, { useMemo } from 'react';
import {
  DEFAULT_TELEMETRY_THRESHOLDS,
  DeviceLatencySample,
  TelemetryWarningThresholds,
} from '../services/deviceTelemetryUtils';

interface RttSparklineProps {
  samples: DeviceLatencySample[];
  thresholds?: TelemetryWarningThresholds;
  variant?: 'compact' | 'detailed';
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
}

export const RttSparkline: React.FC<RttSparklineProps> = ({
  samples,
  thresholds = DEFAULT_TELEMETRY_THRESHOLDS,
  variant = 'compact',
  theme,
  lang,
}) => {
  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';

  const width = variant === 'compact' ? 68 : 240;
  const height = variant === 'compact' ? 20 : 62;
  const padX = variant === 'compact' ? 2 : 6;
  const padY = variant === 'compact' ? 3 : 6;

  const geometry = useMemo(() => {
    if (!samples || samples.length === 0) return null;

    const rttValues = samples
      .filter((s) => s.alive && typeof s.latencyMs === 'number' && Number.isFinite(s.latencyMs))
      .map((s) => s.latencyMs as number);

    const maxMeasured = rttValues.length > 0 ? Math.max(...rttValues) : 0;
    const scaleTop = Math.max(
      variant === 'detailed' ? thresholds.criticalLatencyMs * 1.1 : thresholds.warnLatencyMs * 1.25,
      maxMeasured * 1.15,
      20
    );

    const usableW = Math.max(1, width - padX * 2);
    const usableH = Math.max(1, height - padY * 2);
    const count = samples.length;

    const xForIndex = (idx: number) => {
      if (count <= 1) return padX + usableW / 2;
      return padX + (idx / (count - 1)) * usableW;
    };

    const yForRtt = (ms: number) => {
      const ratio = Math.max(0, Math.min(1, ms / scaleTop));
      return padY + usableH - ratio * usableH;
    };

    const points: Array<{
      x: number;
      y: number;
      alive: boolean;
      latencyMs?: number;
      ts: number;
      level: 'normal' | 'warn' | 'critical' | 'loss';
    }> = [];

    const segments: string[] = [];
    let activePolyline: string[] = [];

    samples.forEach((s, idx) => {
      const x = xForIndex(idx);
      if (s.alive && typeof s.latencyMs === 'number' && Number.isFinite(s.latencyMs)) {
        const y = yForRtt(s.latencyMs);
        const level =
          s.latencyMs >= thresholds.criticalLatencyMs
            ? 'critical'
            : s.latencyMs >= thresholds.warnLatencyMs
            ? 'warn'
            : 'normal';
        points.push({ x, y, alive: true, latencyMs: s.latencyMs, ts: s.ts, level });
        activePolyline.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      } else {
        if (activePolyline.length > 1) {
          segments.push(activePolyline.join(' '));
        }
        activePolyline = [];
        points.push({ x, y: padY + 1, alive: false, ts: s.ts, level: 'loss' });
      }
    });
    if (activePolyline.length > 1) {
      segments.push(activePolyline.join(' '));
    }

    const warnY = yForRtt(thresholds.warnLatencyMs);
    const critY = yForRtt(thresholds.criticalLatencyMs);
    const hasCritical = points.some((p) => p.level === 'critical' || p.level === 'loss');
    const hasWarn = points.some((p) => p.level === 'warn');

    return {
      scaleTop,
      points,
      segments,
      warnY,
      critY,
      lineColor: hasCritical ? '#f43f5e' : hasWarn ? '#f59e0b' : '#10b981',
    };
  }, [samples, thresholds.criticalLatencyMs, thresholds.warnLatencyMs, height, padX, padY, variant, width]);

  if (!geometry) {
    return (
      <div
        className={`inline-flex items-center justify-center rounded border text-[9px] font-mono ${
          variant === 'compact' ? 'w-[68px] h-[20px]' : 'w-full h-[62px]'
        } ${
          isLight ? 'border-slate-200 text-slate-400 bg-slate-50' : 'border-white/10 text-slate-500 bg-black/20'
        }`}
      >
        {isKo ? '대기중' : 'No Data'}
      </div>
    );
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={variant === 'compact' ? 'w-[68px] h-[20px] shrink-0 overflow-visible' : 'w-full h-[64px] overflow-visible'}
      role="img"
      aria-label={
        isKo
          ? `RTT 지연 추이 (${samples.length}개 샘플)`
          : `RTT latency trend (${samples.length} samples)`
      }
    >
      {/* Background & baseline grid for detailed view */}
      {variant === 'detailed' && (
        <>
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            rx={6}
            fill={isLight ? 'rgba(15, 23, 42, 0.03)' : 'rgba(0, 0, 0, 0.28)'}
            stroke={isLight ? 'rgba(15, 23, 42, 0.1)' : 'rgba(255, 255, 255, 0.08)'}
          />
          {geometry.warnY >= padY && geometry.warnY <= height - padY && (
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
          {geometry.critY >= padY && geometry.critY <= height - padY && (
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

      {/* Connected polyline segments */}
      {geometry.segments.map((pts, idx) => (
        <polyline
          key={idx}
          fill="none"
          stroke={geometry.lineColor}
          strokeWidth={variant === 'compact' ? 1.5 : 1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pts}
        />
      ))}

      {/* Sample markers & packet-loss drop indicators */}
      {geometry.points.map((pt, idx) =>
        pt.alive ? (
          <circle
            key={idx}
            cx={pt.x}
            cy={pt.y}
            r={variant === 'compact' ? (idx === geometry.points.length - 1 ? 2 : 1.2) : 2.3}
            fill={
              pt.level === 'critical'
                ? '#f43f5e'
                : pt.level === 'warn'
                ? '#f59e0b'
                : '#10b981'
            }
          >
            <title>{`${pt.latencyMs?.toFixed(1)} ms`}</title>
          </circle>
        ) : (
          <line
            key={idx}
            x1={pt.x}
            x2={pt.x}
            y1={padY}
            y2={height - padY}
            stroke="#f43f5e"
            strokeWidth={variant === 'compact' ? 1.4 : 2}
            strokeDasharray={variant === 'compact' ? '2 1' : '3 2'}
            opacity={0.85}
          >
            <title>{isKo ? '패킷 손실 / 타임아웃' : 'Packet loss / timeout'}</title>
          </line>
        )
      )}
    </svg>
  );
};
