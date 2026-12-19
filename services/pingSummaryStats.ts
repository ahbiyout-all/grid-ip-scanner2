import type { ScanResult } from '../types';

export interface LatencyBuckets {
  fast: number; // < 15ms
  normal: number; // 15ms - 59ms
  elevated: number; // >= 60ms
  unmeasured: number; // active hosts without numeric latency
}

export interface SubnetPingSummary {
  total: number;
  active: number;
  inactive: number;
  scanning: number;
  idle: number;
  probed: number;
  activePercentOfTotal: number;
  inactivePercentOfTotal: number;
  activePercentOfProbed: number;
  inactivePercentOfProbed: number;
  measuredLatencyCount: number;
  minLatencyMs: number | null;
  avgLatencyMs: number | null;
  maxLatencyMs: number | null;
  latencyBuckets: LatencyBuckets;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

export function computeSubnetPingSummary(results: Record<string, ScanResult>): SubnetPingSummary {
  const entries = Object.values(results);
  const total = entries.length;

  let active = 0;
  let inactive = 0;
  let scanning = 0;
  let idle = 0;

  let latencySum = 0;
  let measuredLatencyCount = 0;
  let minLatencyMs: number | null = null;
  let maxLatencyMs: number | null = null;

  const latencyBuckets: LatencyBuckets = {
    fast: 0,
    normal: 0,
    elevated: 0,
    unmeasured: 0,
  };

  for (const entry of entries) {
    if (entry.status === 'active') {
      active += 1;
      const rtt = entry.device?.latency;
      if (typeof rtt === 'number' && Number.isFinite(rtt) && rtt >= 0) {
        measuredLatencyCount += 1;
        latencySum += rtt;
        if (minLatencyMs === null || rtt < minLatencyMs) {
          minLatencyMs = rtt;
        }
        if (maxLatencyMs === null || rtt > maxLatencyMs) {
          maxLatencyMs = rtt;
        }
        if (rtt < 15) {
          latencyBuckets.fast += 1;
        } else if (rtt < 60) {
          latencyBuckets.normal += 1;
        } else {
          latencyBuckets.elevated += 1;
        }
      } else {
        latencyBuckets.unmeasured += 1;
      }
    } else if (entry.status === 'inactive' || entry.status === 'error') {
      inactive += 1;
    } else if (entry.status === 'scanning') {
      scanning += 1;
    } else {
      idle += 1;
    }
  }

  const probed = active + inactive;
  const activePercentOfTotal = total > 0 ? roundOneDecimal((active / total) * 100) : 0;
  const inactivePercentOfTotal = total > 0 ? roundOneDecimal((inactive / total) * 100) : 0;
  const activePercentOfProbed = probed > 0 ? roundOneDecimal((active / probed) * 100) : 0;
  const inactivePercentOfProbed = probed > 0 ? roundOneDecimal((inactive / probed) * 100) : 0;

  const avgLatencyMs =
    measuredLatencyCount > 0 ? roundOneDecimal(latencySum / measuredLatencyCount) : null;

  return {
    total,
    active,
    inactive,
    scanning,
    idle,
    probed,
    activePercentOfTotal,
    inactivePercentOfTotal,
    activePercentOfProbed,
    inactivePercentOfProbed,
    measuredLatencyCount,
    minLatencyMs,
    avgLatencyMs,
    maxLatencyMs,
    latencyBuckets,
  };
}
