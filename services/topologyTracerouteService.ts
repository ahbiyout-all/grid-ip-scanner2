import {
  TopologyHopProbeEntry,
  TopologyHopProbeResponse,
  TopologyTraceResult,
} from '../types';
import { getApiUrl, safeTimeout } from './apiConfig';

export async function runLiveTopologyTraceroute(params: {
  targetIp: string;
  gatewayIp?: string;
  maxHops?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<TopologyTraceResult> {
  const { targetIp, gatewayIp, maxHops = 14, timeoutMs = 700, signal } = params;
  const fallbackTimeout = safeTimeout(22000);
  const controller = new AbortController();

  const abortFromExternal = () => controller.abort();
  const abortFromTimer = () => controller.abort();

  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', abortFromExternal, { once: true });
  }
  if (fallbackTimeout) {
    fallbackTimeout.addEventListener('abort', abortFromTimer, { once: true });
  }

  try {
    const res = await fetch(getApiUrl('/api/topology-traceroute'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetIp, gatewayIp, maxHops, timeoutMs }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as TopologyTraceResult | null;
    if (!res.ok || !data || !data.success) {
      return {
        success: false,
        targetIp,
        gatewayIp,
        probeMethod: 'error',
        maxHops,
        totalDurationMs: 0,
        reached: false,
        executedAt: Date.now(),
        hops: [],
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return data;
  } catch (err: any) {
    return {
      success: false,
      targetIp,
      gatewayIp,
      probeMethod: 'error',
      maxHops,
      totalDurationMs: 0,
      reached: false,
      executedAt: Date.now(),
      hops: [],
      error: err?.name === 'AbortError' ? 'Traceroute cancelled or timed out' : err?.message || 'Network error',
    };
  } finally {
    if (signal) signal.removeEventListener('abort', abortFromExternal);
    if (fallbackTimeout) {
      fallbackTimeout.removeEventListener('abort', abortFromTimer);
    }
  }
}

export async function probeTopologyHopsLive(params: {
  ips: string[];
  timeoutMs?: number;
}): Promise<TopologyHopProbeResponse> {
  const uniqueIps = Array.from(new Set(params.ips.filter(Boolean))).slice(0, 32);
  if (uniqueIps.length === 0) {
    return {
      success: true,
      checkedAtMs: Date.now(),
      results: [],
    };
  }

  try {
    const res = await fetch(getApiUrl('/api/topology-hop-probe'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ips: uniqueIps, timeoutMs: params.timeoutMs ?? 700 }),
      signal: safeTimeout(10000),
    });
    const data = (await res.json().catch(() => null)) as TopologyHopProbeResponse | null;
    if (!res.ok || !data || !data.success) {
      return {
        success: false,
        checkedAtMs: Date.now(),
        results: [],
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return data;
  } catch (err: any) {
    return {
      success: false,
      checkedAtMs: Date.now(),
      results: [],
      error: err?.message || 'Probe failed',
    };
  }
}

export function applyLiveHopProbesToTrace(
  trace: TopologyTraceResult,
  probes: TopologyHopProbeEntry[]
): TopologyTraceResult {
  if (!probes || probes.length === 0) return trace;
  const probeByIp = new Map<string, TopologyHopProbeEntry>();
  probes.forEach((p) => {
    probeByIp.set(p.ip, p);
  });

  const nextHops = trace.hops.map((hop) => {
    if (!hop.ip) return hop;
    const live = probeByIp.get(hop.ip);
    if (!live) return hop;
    const isTarget = Boolean(hop.isTarget || hop.ip === trace.targetIp);
    const timedOut = !live.reachable;
    return {
      ...hop,
      hostname: live.hostname || hop.hostname,
      rttMs: live.reachable && typeof live.rttMs === 'number' ? live.rttMs : timedOut ? undefined : hop.rttMs,
      timedOut,
      status: (timedOut ? 'timeout' : isTarget ? 'target' : 'reachable') as 'reachable' | 'timeout' | 'target',
      lastCheckedMs: live.checkedAtMs,
    };
  });

  const reached = nextHops.some((h) => (h.isTarget || h.ip === trace.targetIp) && !h.timedOut);

  return {
    ...trace,
    hops: nextHops,
    reached,
    executedAt: Date.now(),
  };
}
