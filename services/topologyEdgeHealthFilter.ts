import type { TopologyEdgeHealthOverlay, TopologyEdgeTrafficInfo } from './snmpTrafficMonitor';

export type TopologyEdgeHealthStatus =
  | 'critical'
  | 'warn'
  | 'poe'
  | 'trace'
  | 'healthy'
  | 'idle';

export type TopologyEdgeHealthFilterPreset =
  | 'all'
  | 'healthy'
  | 'poe'
  | 'warn'
  | 'critical';

export interface TopologyEdgeHealthFilterPresetMeta {
  id: TopologyEdgeHealthFilterPreset;
  labelEn: string;
  labelKo: string;
  shortEn: string;
  shortKo: string;
  swatch: string;
  activeBgClass: string;
}

export const TOPOLOGY_EDGE_HEALTH_FILTER_PRESETS: readonly TopologyEdgeHealthFilterPresetMeta[] = [
  {
    id: 'all',
    labelEn: 'All Links',
    labelKo: '전체 링크',
    shortEn: 'All',
    shortKo: '전체',
    swatch: '#94a3b8',
    activeBgClass: 'bg-sky-600 text-white',
  },
  {
    id: 'healthy',
    labelEn: 'Healthy',
    labelKo: '정상',
    shortEn: 'Healthy',
    shortKo: '정상',
    swatch: '#10b981',
    activeBgClass: 'bg-emerald-600 text-white',
  },
  {
    id: 'poe',
    labelEn: 'PoE',
    labelKo: 'PoE',
    shortEn: 'PoE',
    shortKo: 'PoE',
    swatch: '#eab308',
    activeBgClass: 'bg-yellow-500 text-slate-950',
  },
  {
    id: 'warn',
    labelEn: 'Warning',
    labelKo: '주의',
    shortEn: 'Warning',
    shortKo: '주의',
    swatch: '#f59e0b',
    activeBgClass: 'bg-amber-500 text-slate-950',
  },
  {
    id: 'critical',
    labelEn: 'Critical',
    labelKo: '심각',
    shortEn: 'Critical',
    shortKo: '심각',
    swatch: '#f43f5e',
    activeBgClass: 'bg-rose-600 text-white',
  },
];

export const TOPOLOGY_EDGE_HEALTH_FILTER_STORAGE_KEY = 'grid_topo_edge_health_filter_v1';

export function loadTopologyEdgeHealthFilter(): TopologyEdgeHealthFilterPreset {
  if (typeof window === 'undefined') return 'all';
  try {
    const raw = window.localStorage.getItem(TOPOLOGY_EDGE_HEALTH_FILTER_STORAGE_KEY);
    if (raw === 'healthy' || raw === 'poe' || raw === 'warn' || raw === 'critical') {
      return raw;
    }
  } catch {
    // ignore storage read errors
  }
  return 'all';
}

export function saveTopologyEdgeHealthFilter(preset: TopologyEdgeHealthFilterPreset): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOPOLOGY_EDGE_HEALTH_FILTER_STORAGE_KEY, preset);
  } catch {
    // ignore storage write errors
  }
}

export interface TopologyEdgeHealthClassificationInput {
  isFaultPathEdge?: boolean;
  faultEdgeSeverity?: 'warn' | 'warning' | 'critical' | null;
  edgeHealth?: Pick<TopologyEdgeHealthOverlay, 'severity' | 'poePowerMw'> | null;
  edgeTraffic?: Pick<TopologyEdgeTrafficInfo, 'level'> | null;
  isSelectedEdge?: boolean;
  isTraceEdge?: boolean;
  isTargetActive: boolean;
  hasActiveLinkSignal: boolean;
}

export function classifyTopologyEdgeHealthStatus(
  input: TopologyEdgeHealthClassificationInput
): TopologyEdgeHealthStatus {
  const isCritical =
    (Boolean(input.isFaultPathEdge) && input.faultEdgeSeverity === 'critical') ||
    input.edgeHealth?.severity === 'critical' ||
    input.edgeTraffic?.level === 'critical';

  if (isCritical) return 'critical';

  const isWarn =
    (Boolean(input.isFaultPathEdge) && input.faultEdgeSeverity !== 'critical') ||
    input.edgeHealth?.severity === 'warn' ||
    input.edgeTraffic?.level === 'warn';

  if (isWarn) return 'warn';

  const isPoe = Boolean(input.edgeHealth?.poePowerMw && input.edgeHealth.poePowerMw > 0);
  if (isPoe) return 'poe';

  if (input.isSelectedEdge || input.isTraceEdge) return 'trace';

  if (input.isTargetActive && input.hasActiveLinkSignal) return 'healthy';

  return 'idle';
}

export function matchesTopologyEdgeHealthFilter(
  status: TopologyEdgeHealthStatus,
  filter: TopologyEdgeHealthFilterPreset
): boolean {
  if (filter === 'all') return true;
  if (filter === 'healthy') return status === 'healthy' || status === 'trace';
  return status === filter;
}

export interface TopologyEdgeHealthCounts {
  totalActive: number;
  healthy: number;
  poe: number;
  warn: number;
  critical: number;
}
