import { getApiUrl, safeTimeout } from './apiConfig';
import {
  formatVendorTdrCommand,
  resolveSwitchVendorCatalogEntry,
  SwitchTdrSupport,
  SwitchVendorCatalogEntry,
} from './switchVendorCatalog';
import type { TopologyPathTrace } from './topologyLayoutEngine';

export type HubDistanceBand =
  | 'same_rack'
  | 'same_floor_lan'
  | 'cross_floor_uplink'
  | 'wireless_or_congested'
  | 'unknown';

export function isStrictIpv4Address(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return false;
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
    if (p.length > 1 && p.startsWith('0')) return false;
  }
  return true;
}

export interface HubDistanceEstimate {
  band: HubDistanceBand;
  hopCount: number;
  unmanagedHubHops: number;
  estimatedRangeKo: string;
  estimatedRangeEn: string;
  headlineKo: string;
  headlineEn: string;
  honestyNoteKo: string;
  honestyNoteEn: string;
  minRttMs?: number;
  gatewayRttMs?: number;
  deltaRttMs?: number;
  jitterMs?: number;
  linkSpeedMbps?: number;
  tdrSupport: SwitchTdrSupport;
  tdrVendorEntry?: SwitchVendorCatalogEntry;
  tdrCliCommand?: string;
  tdrGuidanceKo: string;
  tdrGuidanceEn: string;
}

export function estimateHubDistance(params: {
  targetRttMs?: number;
  gatewayRttMs?: number;
  jitterMs?: number;
  hopCount?: number;
  unmanagedHubHops?: number;
  linkSpeedMbps?: number;
  portName?: string;
  vendorId?: number;
  sysObjectId?: string;
  sysDescr?: string;
  vendorName?: string;
}): HubDistanceEstimate {
  const {
    targetRttMs,
    gatewayRttMs,
    jitterMs,
    hopCount = 1,
    unmanagedHubHops = 0,
    linkSpeedMbps,
    portName,
    vendorId,
    sysObjectId,
    sysDescr,
    vendorName,
  } = params;

  const entry = resolveSwitchVendorCatalogEntry({
    vendorId,
    sysObjectId,
    sysDescr,
    vendorName,
  });

  const tdrSupport: SwitchTdrSupport = entry?.tdrSupport || 'none';
  const tdrCliCommand = formatVendorTdrCommand(entry, portName || '<PORT>');
  const tdrGuidanceKo =
    entry?.tdrNoteKo ||
    '비관리형 허브 또는 미확인 벤더는 TDR 원격 측정이 불가능하므로 스위치 관리 콘솔이나 물리 케이블 테스터를 사용하세요.';
  const tdrGuidanceEn =
    entry?.tdrNoteEn ||
    'Unmanaged hubs and unidentified vendors cannot run remote TDR; use a switch console or physical cable tester.';

  const deltaRttMs =
    typeof targetRttMs === 'number' && typeof gatewayRttMs === 'number'
      ? Math.round((targetRttMs - gatewayRttMs) * 10) / 10
      : undefined;

  const honestyNoteKo =
    '구리선(Cat5e/6) 전파 지연은 100m당 약 0.001ms(왕복)로 OS/ICMP 지연 측정(±0.5~2ms)만으로는 정확한 미터(m) 길이를 구분할 수 없습니다. 아래 범위는 홉 수·속도·RTT 기반 논리적 거리 추정이며, 정확한 물리 길이는 스위치 내장 TDR 케이블 진단이 필요합니다.';
  const honestyNoteEn =
    'Copper propagation delay is ~0.001ms round-trip per 100m, far below OS/ICMP timer noise (±0.5–2ms). This range reflects logical distance (hops, link speed, RTT). Use switch TDR cable diagnostics for exact meter measurements.';

  let band: HubDistanceBand = 'unknown';
  let estimatedRangeKo = '측정 데이터 부족';
  let estimatedRangeEn = 'Insufficient RTT data';
  let headlineKo = '거리 추정 불가 (RTT 샘플 필요)';
  let headlineEn = 'Unknown (RTT sample needed)';

  if (typeof targetRttMs === 'number' && targetRttMs >= 0) {
    const highJitter = typeof jitterMs === 'number' && jitterMs >= 4;
    if (targetRttMs >= 15 || highJitter) {
      band = 'wireless_or_congested';
      estimatedRangeKo = '무선 / 고지연 구간 (케이블 길이 환산 불가)';
      estimatedRangeEn = 'Wireless / Congested segment (non-cable latency)';
      headlineKo = `고지연·지터 감지 (${targetRttMs}ms${jitterMs ? ` · 지터 ${jitterMs}ms` : ''})`;
      headlineEn = `High latency / jitter (${targetRttMs}ms${jitterMs ? ` · jitter ${jitterMs}ms` : ''})`;
    } else if (hopCount >= 3 || unmanagedHubHops >= 2 || (typeof deltaRttMs === 'number' && deltaRttMs >= 4)) {
      band = 'cross_floor_uplink';
      estimatedRangeKo = '다단 허브 / 타 층·백본 경유 (100m+ 업링크 구간 추정)';
      estimatedRangeEn = 'Multi-hop / cross-floor backbone (est. 100m+ uplink path)';
      headlineKo = `원격·다단 허브 (${hopCount}홉${unmanagedHubHops > 0 ? ` · 더미허브 ${unmanagedHubHops}` : ''})`;
      headlineEn = `Remote / Multi-hop (${hopCount} hops${unmanagedHubHops > 0 ? ` · ${unmanagedHubHops} hub` : ''})`;
    } else if (targetRttMs <= 1.5 && hopCount <= 1 && (!linkSpeedMbps || linkSpeedMbps >= 1000)) {
      band = 'same_rack';
      estimatedRangeKo = '인접 스위치 / 동일 랙 추정 (~1–20m 범위)';
      estimatedRangeEn = 'Adjacent switch / same rack (est. ~1–20m)';
      headlineKo = `인접 · 동일 랙 구간 (${targetRttMs}ms · ${hopCount}홉)`;
      headlineEn = `Same rack / adjacent (${targetRttMs}ms · ${hopCount} hop)`;
    } else {
      band = 'same_floor_lan';
      estimatedRangeKo = '동일 층 / 사무실 LAN 추정 (~10–100m 범위)';
      estimatedRangeEn = 'Same floor / office LAN (est. ~10–100m)';
      headlineKo = `동일 층 LAN 구간 (${targetRttMs}ms · ${hopCount}홉)`;
      headlineEn = `Same-floor LAN (${targetRttMs}ms · ${hopCount} hops)`;
    }
  }

  return {
    band,
    hopCount,
    unmanagedHubHops,
    estimatedRangeKo,
    estimatedRangeEn,
    headlineKo,
    headlineEn,
    honestyNoteKo,
    honestyNoteEn,
    minRttMs: targetRttMs,
    gatewayRttMs,
    deltaRttMs,
    jitterMs,
    linkSpeedMbps,
    tdrSupport,
    tdrVendorEntry: entry,
    tdrCliCommand,
    tdrGuidanceKo,
    tdrGuidanceEn,
  };
}

export function countPathHops(pathTrace: TopologyPathTrace | null | undefined): {
  hopCount: number;
  unmanagedHubHops: number;
} {
  if (!pathTrace || !pathTrace.hops || pathTrace.hops.length === 0) {
    return { hopCount: 1, unmanagedHubHops: 0 };
  }
  const hops = pathTrace.hops;
  return {
    hopCount: Math.max(1, hops.length - 1),
    unmanagedHubHops: hops.filter((h) => h.node.isUnmanagedHub).length,
  };
}

export type PortBeaconPattern = 'steady_fast' | 'double_blink' | 'sos_pulse';

export interface PortBeaconResult {
  success: boolean;
  sessionId?: string;
  targetIp: string;
  pattern: PortBeaconPattern;
  durationSec: number;
  packetsSent: number;
  elapsedMs: number;
  portHint?: string;
  stopped?: boolean;
  error?: string;
}

export async function triggerHubPortBeacon(params: {
  targetIp: string;
  pattern?: PortBeaconPattern;
  durationSec?: number;
  portHint?: string;
  signal?: AbortSignal;
}): Promise<PortBeaconResult> {
  const { targetIp, pattern = 'steady_fast', durationSec = 10, portHint, signal } = params;
  const fallback = safeTimeout((durationSec + 5) * 1000);
  const controller = new AbortController();
  const onExtAbort = () => controller.abort();
  const onTimerAbort = () => controller.abort();

  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onExtAbort, { once: true });
  }
  if (fallback) {
    fallback.addEventListener('abort', onTimerAbort, { once: true });
  }

  try {
    const res = await fetch(getApiUrl('/api/hub/port-beacon'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetIp, pattern, durationSec, portHint }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as PortBeaconResult | null;
    if (!res.ok || !data || !data.success) {
      return {
        success: false,
        targetIp,
        pattern,
        durationSec,
        packetsSent: 0,
        elapsedMs: 0,
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return data;
  } catch (err: any) {
    return {
      success: false,
      targetIp,
      pattern,
      durationSec,
      packetsSent: 0,
      elapsedMs: 0,
      stopped: err?.name === 'AbortError',
      error: err?.name === 'AbortError' ? 'Beacon cancelled' : err?.message || 'Backend unreachable',
    };
  } finally {
    if (signal) signal.removeEventListener('abort', onExtAbort);
    if (fallback) fallback.removeEventListener('abort', onTimerAbort);
  }
}

export async function stopHubPortBeacon(params: {
  sessionId?: string;
  targetIp?: string;
}): Promise<void> {
  try {
    await fetch(getApiUrl('/api/hub/port-beacon/stop'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: safeTimeout(2500),
    });
  } catch {
    // ignore stop failures
  }
}
