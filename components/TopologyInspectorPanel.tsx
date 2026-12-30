import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Box,
  Cable,
  Check,
  ChevronRight,
  Clock,
  Crosshair,
  GitFork,
  Key,
  Lock,
  Monitor,
  Network,
  Pencil,
  RefreshCw,
  Route,
  Router,
  Server,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type { UnmanagedHubModalPreset } from './UnmanagedHubModal';
import {
  L2NeighborProbeResponse,
  LocalAttachmentInfo,
  RemoteActionType,
  ResolvedFeatureGates,
  ScanResult,
  SnmpL2MappingResult,
  TopologyEdge,
  TopologyEdgeRelation,
  TopologyLinkOrigin,
  TopologyNode,
  TopologyNodeTier,
  TopologyRiskState,
  TopologyTraceResult,
} from '../types';
import { TopologyHubSummarySection } from '@edition';
import {
  getLatencyHeatStyle,
  TopologyPathTrace,
  TopologyTheme,
} from '../services/topologyLayoutEngine';
import type { NodeFaultReasonSummary } from '../services/topologySearchAndFaultUtils';
import { countPathHops } from '../services/hubDistanceAndLocatorUtils';
import { detectPreferredSchemeForPort } from '../services/ipPortConnectUtils';
import { HubLocatorAndDistancePanel } from './HubLocatorAndDistancePanel';
import { analyzeSingleSwitchHealth } from '../services/switchHealthAnalytics';
import { formatBitrateBps } from '../services/snmpPollScheduler';
import type { TopologyEdgeHealthOverlay, TopologyEdgeTrafficInfo } from '../services/snmpTrafficMonitor';
import {
  PortLabelMap,
  formatPortLabelCompact,
  getPortLabelForPort,
  loadPortLabels,
  pushPortLabelsToBackend,
  subscribePortLabelsUpdated,
  syncPortLabelsFromBackend,
  upsertPortLabel,
} from '../services/portLabelStore';
import {
  type QuarantineMap,
  formatQuarantineRemaining,
  getQuarantineRecordForHost,
  getQuarantineRecordForPort,
  isHostQuarantined,
  isPortQuarantined,
} from '../services/incidentResponseService';
import type { SecurityGrade } from '../services/securityScoreService';
import { resolvePlatformCapabilities } from '../services/platformCapabilities';

interface TopologyInspectorPanelProps {
  selectedNode: TopologyNode | null;
  selectedScanResult?: ScanResult;
  faultSummary?: NodeFaultReasonSummary | null;
  selectedEdge: TopologyEdge | null;
  edgeFromNode: TopologyNode | null;
  edgeToNode: TopologyNode | null;
  pathTrace: TopologyPathTrace | null;
  localAttachment?: LocalAttachmentInfo | null;
  l2Probe?: L2NeighborProbeResponse | null;
  isProbingL2?: boolean;
  l2FocusRemainingSec?: number;
  onProbeL2Neighbors?: (live?: boolean, showFeedback?: boolean, durationMs?: number) => Promise<void> | void;
  isAdmin?: boolean;
  isElevating?: boolean;
  onElevateAdmin?: () => void;
  nodeByIp: Map<string, TopologyNode>;
  featureGates: ResolvedFeatureGates;
  isAnalyzingNative: boolean;
  isExecutingAction: boolean;
  activeTrace: TopologyTraceResult | null;
  isTracingPath: boolean;
  isProbingTraceHops: boolean;
  traceError: string | null;
  isBatchSelected?: boolean;
  theme: TopologyTheme;
  lang: 'ko' | 'en';
  onClose: () => void;
  onFocusNode: (ip: string) => void;
  onOpenDeviceProfile: (ip: string) => void;
  onExecuteRemoteAction: (ip: string, action: RemoteActionType, port?: number) => void;
  onRunLiveTrace: (ip: string) => void;
  onReprobeTraceHops: () => void;
  onClearTrace: () => void;
  onToggleBatchSelect?: (ip: string) => void;
  onRunNativeGuard: () => void;
  snmpL2Map?: SnmpL2MappingResult | null;
  isRefreshingHub?: boolean;
  onOpenHubPanel?: (switchIp?: string, portName?: string) => void;
  onOpenSnmpConfig?: (targetIp?: string) => void;
  onRefreshHub?: (switchIp: string) => void;
  onRequireSnmpPro?: (context?: string) => void;
  onOpenUnmanagedHubFinder?: (preset?: UnmanagedHubModalPreset) => void;
  onRemoveCustomHub?: (placementId: string) => void;
  edgeTraffic?: TopologyEdgeTrafficInfo | null;
  edgeHealthOverlay?: TopologyEdgeHealthOverlay | null;
  quarantineMap?: QuarantineMap;
  nodeSecurityInfo?: { score: number; grade: SecurityGrade; riskPorts: number[]; quarantined: boolean } | null;
  onToggleQuarantine?: (target: { kind: 'host' | 'port'; ip: string; portName?: string; reason?: string }) => void;
  onCaptureSnapshot?: (switchIp?: string) => void;
  onRediagnoseTarget?: (switchIp?: string) => void;
  onRecheckHostPorts?: (ips?: string[]) => Promise<unknown> | void;
}

function getRiskLabel(risk: TopologyRiskState, isKo: boolean): { text: string; cls: string; icon: React.ReactNode } {
  switch (risk) {
    case 'conflict':
      return {
        text: isKo ? 'IP/MAC 충돌 경보' : 'IP/MAC Conflict',
        cls: 'text-rose-500',
        icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-500" />,
      };
    case 'intruder':
      return {
        text: isKo ? '비인가 단말 주의' : 'Unrecognized Intruder',
        cls: 'text-purple-400',
        icon: <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-purple-400" />,
      };
    case 'proxy_arp':
      return {
        text: isKo ? 'Proxy-ARP 게이트웨이' : 'Proxy-ARP Relay',
        cls: 'text-sky-500',
        icon: <Router className="w-3.5 h-3.5 shrink-0 text-sky-500" />,
      };
    case 'soft_trust':
      return {
        text: isKo ? 'Soft-Trust 유예' : 'Soft-Trust Grace',
        cls: 'text-amber-500',
        icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-amber-500" />,
      };
    default:
      return {
        text: isKo ? '정상 연결' : 'Nominal',
        cls: 'text-emerald-500',
        icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-500" />,
      };
  }
}

function getOriginLabel(origin: TopologyLinkOrigin | undefined, isKo: boolean): string {
  switch (origin) {
    case 'lldp_uplink':
      return isKo ? 'SNMP LLDP 스위치 체인' : 'SNMP LLDP Switch Chain';
    case 'l2_lldp_passive':
      return isKo ? '패시브 L2/MNDP 수신' : 'Passive L2 / MNDP';
    case 'snmp_fdb':
      return isKo ? 'SNMP FDB 물리 포트' : 'SNMP FDB Physical Port';
    case 'unmanaged_hub':
      return isKo ? '비관리형 허브 (다중 MAC 추론)' : 'Unmanaged Hub (Multi-MAC Inference)';
    case 'vm_host':
      return isKo ? '호스트 ↔ 가상화 NIC' : 'Host ↔ Virtual NIC';
    case 'l3_hop':
      return isKo ? 'L3 실측 / 세그먼트 홉' : 'L3 Trace / Segment Hop';
    case 'proxy_arp':
      return isKo ? 'Proxy-ARP 대역 응답' : 'Proxy-ARP Alias';
    default:
      return isKo ? '게이트웨이 직결 업링크' : 'Gateway Direct Uplink';
  }
}

function getEdgeRelationLabel(rel: TopologyEdgeRelation, isKo: boolean): string {
  switch (rel) {
    case 'switch_to_switch':
      return isKo ? 'LLDP 스위치 간 업링크' : 'LLDP Inter-Switch Uplink';
    case 'switch_uplink':
      return isKo ? '코어 스위치 업링크' : 'Core Switch Uplink';
    case 'physical_port':
      return isKo ? 'L2 물리 포트 매핑' : 'L2 Physical Port Link';
    case 'virtual_host_link':
      return isKo ? '가상화 호스트 종속' : 'Virtualization Host Link';
    case 'l3_next_hop':
      return isKo ? 'L3 다단계 홉' : 'L3 Multi-Hop Link';
    case 'trace_hop':
      return isKo ? '실측 L3 Traceroute 홉' : 'Live L3 Traceroute Hop';
    case 'proxy_arp_alias':
      return isKo ? 'Proxy-ARP 릴레이' : 'Proxy-ARP Relay';
    case 'conflict_alert':
      return isKo ? '충돌 위험 링크' : 'Conflict Alert Link';
    case 'soft_trust_link':
      return isKo ? 'Soft-Trust 유예 링크' : 'Soft-Trust Grace Link';
    case 'intruder_link':
      return isKo ? '비인가 침입 의심' : 'Intruder Watch Link';
    default:
      return isKo ? 'L3 기본 업링크' : 'L3 Standard Uplink';
  }
}

function renderNodeTierIcon(tier: TopologyNodeTier, isSwitch?: boolean, isTraceHop?: boolean, isUnmanagedHub?: boolean) {
  if (tier === 'gateway') return <Router className="w-4 h-4 text-emerald-500 shrink-0" />;
  if (isUnmanagedHub) return <GitFork className="w-4 h-4 text-amber-500 shrink-0" />;
  if (isSwitch) return <Network className="w-4 h-4 text-cyan-500 shrink-0" />;
  if (isTraceHop) return <Route className="w-4 h-4 text-sky-500 shrink-0" />;
  if (tier === 'infra') return <Server className="w-4 h-4 text-sky-500 shrink-0" />;
  if (tier === 'vm') return <Box className="w-4 h-4 text-indigo-400 shrink-0" />;
  return <Monitor className="w-4 h-4 text-sky-500 shrink-0" />;
}

export const TopologyInspectorPanel: React.FC<TopologyInspectorPanelProps> = ({
  selectedNode,
  selectedScanResult,
  faultSummary,
  selectedEdge,
  edgeFromNode,
  edgeToNode,
  edgeTraffic,
  edgeHealthOverlay,
  pathTrace,
  localAttachment,
  l2Probe,
  isProbingL2 = false,
  l2FocusRemainingSec = 0,
  onProbeL2Neighbors,
  isAdmin = true,
  isElevating = false,
  onElevateAdmin,
  nodeByIp,
  featureGates,
  isAnalyzingNative,
  isExecutingAction,
  activeTrace,
  isTracingPath,
  isProbingTraceHops,
  traceError,
  isBatchSelected = false,
  theme,
  lang,
  onClose,
  onFocusNode,
  onOpenDeviceProfile,
  onExecuteRemoteAction,
  onRunLiveTrace,
  onReprobeTraceHops,
  onClearTrace,
  onToggleBatchSelect,
  onRunNativeGuard,
  snmpL2Map,
  isRefreshingHub = false,
  onOpenHubPanel,
  onOpenSnmpConfig,
  onRefreshHub,
  onRequireSnmpPro,
  onOpenUnmanagedHubFinder,
  onRemoveCustomHub,
  quarantineMap,
  nodeSecurityInfo,
  onToggleQuarantine,
  onCaptureSnapshot,
  onRediagnoseTarget,
  onRecheckHostPorts,
}) => {
  const [portLabels, setPortLabels] = React.useState<PortLabelMap>(() => loadPortLabels());
  const [editingPatchKey, setEditingPatchKey] = React.useState<string | null>(null);
  const [patchDraft, setPatchDraft] = React.useState({ patchPanel: '', jackId: '', cableId: '', room: '' });

  React.useEffect(() => {
    let active = true;
    const unsub = subscribePortLabelsUpdated((next) => setPortLabels(next));
    void syncPortLabelsFromBackend().then((synced) => {
      if (active && synced) setPortLabels(synced);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  React.useEffect(() => {
    setEditingPatchKey(null);
  }, [selectedNode?.ip, selectedEdge?.id]);

  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';

  if (!selectedNode && !selectedEdge && !activeTrace && !isTracingPath && !traceError) return null;

  const panelCls =
    theme === 'beige'
      ? 'bg-[#fcf8f2] border-[#dcc7a1] text-[#3d2711]'
      : theme === 'white'
      ? 'bg-white border-slate-200 text-slate-900'
      : theme === 'gray'
      ? 'bg-zinc-900 border-zinc-800 text-zinc-100'
      : 'bg-slate-900 border-slate-800 text-slate-100';

  const mutedCls =
    theme === 'beige'
      ? 'text-[#5c4328]'
      : theme === 'white'
      ? 'text-slate-600'
      : 'text-slate-300';

  const dividerCls = isLight ? 'border-slate-200' : 'border-slate-800';
  const hoverRowCls = isLight ? 'hover:bg-slate-100/80' : 'hover:bg-white/5';

  return (
    <aside
      data-topology-ui="true"
      aria-label={isKo ? '토폴로지 컨텍스트 인스펙터' : 'Topology Contextual Inspector'}
      className={`fixed md:relative inset-x-0 bottom-0 md:inset-auto z-40 md:z-10 max-h-[62vh] md:max-h-none md:h-full w-full md:w-[324px] xl:w-[348px] shrink-0 border-t md:border-t-0 md:border-l flex flex-col overflow-hidden animate-in fade-in ${panelCls}`}
    >
      {/* Mobile handle indicator */}
      <div className="md:hidden flex justify-center pt-2 pb-1 shrink-0">
        <span className={`w-10 h-1 rounded-full ${isLight ? 'bg-slate-300' : 'bg-slate-700'}`} />
      </div>

      {/* Inspector Header */}
      <div className={`px-4 py-3 border-b flex items-start justify-between gap-2 shrink-0 ${dividerCls}`}>
        {selectedNode ? (
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              {renderNodeTierIcon(selectedNode.tier, selectedNode.isSwitch, selectedNode.isTraceHop, selectedNode.isUnmanagedHub)}
              <span className="font-mono tabular-nums font-bold text-sm truncate">
                {selectedNode.isTraceTimeout
                  ? `* (Hop ${selectedNode.traceHopNumber ?? '?'})`
                  : selectedNode.isUnmanagedHub && selectedNode.ip.startsWith('unmanaged-hub::')
                  ? `${selectedNode.hubPortName || 'HUB'}`
                  : selectedNode.ip.startsWith('lldp:')
                  ? selectedNode.label
                  : selectedNode.ip}
              </span>
              {selectedNode.isHost && (
                <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold shrink-0">
                  {isKo ? '내 PC' : 'MY PC'}
                </span>
              )}
              {(selectedNode.traceHopNumber !== undefined || selectedNode.hopDepth !== undefined) && (
                <span className={`font-mono tabular-nums text-[11px] shrink-0 ${mutedCls}`}>
                  · Hop {selectedNode.traceHopNumber ?? selectedNode.hopDepth}
                </span>
              )}
            </div>
            <div className="text-[13px] font-semibold truncate mt-0.5">{selectedNode.label}</div>
            <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[11px] font-medium">
              {getRiskLabel(selectedNode.riskState, isKo).icon}
              <span className={getRiskLabel(selectedNode.riskState, isKo).cls}>
                {getRiskLabel(selectedNode.riskState, isKo).text}
              </span>
              {nodeSecurityInfo && (
                <span
                  className={`px-1.5 py-0.5 rounded border font-mono tabular-nums text-[10px] font-bold ${
                    nodeSecurityInfo.score >= 85
                      ? isLight
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                        : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : nodeSecurityInfo.score >= 65
                      ? isLight
                        ? 'bg-amber-50 border-amber-300 text-amber-700'
                        : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      : isLight
                      ? 'bg-rose-50 border-rose-300 text-rose-700'
                      : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                  }`}
                >
                  {isKo ? '보안' : 'SEC'} {nodeSecurityInfo.score} ({nodeSecurityInfo.grade})
                </span>
              )}
              {isHostQuarantined(quarantineMap, selectedNode.ip) && (
                <span
                  className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ${
                    isLight
                      ? 'bg-violet-50 border-violet-300 text-violet-700'
                      : 'bg-violet-500/20 border-violet-500/40 text-violet-300'
                  }`}
                >
                  {isKo ? '감시중' : 'WATCH'} ·{' '}
                  {formatQuarantineRemaining(
                    getQuarantineRecordForHost(quarantineMap, selectedNode.ip)?.expiresAtMs,
                    isKo
                  )}
                </span>
              )}
              {selectedNode.liveStatus && (
                <>
                  <span aria-hidden="true" className={mutedCls}>·</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      selectedNode.liveStatus === 'timeout'
                        ? 'text-rose-500'
                        : selectedNode.liveStatus === 'target'
                        ? 'text-sky-500'
                        : 'text-emerald-500'
                    }`}
                  >
                    {selectedNode.liveStatus === 'timeout'
                      ? isKo
                        ? '시간 초과'
                        : 'Timeout'
                      : selectedNode.liveStatus === 'target'
                      ? isKo
                        ? '최종 대상'
                        : 'Target'
                      : isKo
                      ? '응답 정상'
                      : 'Reachable'}
                  </span>
                </>
              )}
              {typeof (selectedNode.liveRttMs ?? selectedNode.latencyMs) === 'number' &&
                (selectedNode.liveRttMs ?? selectedNode.latencyMs)! >= 0 && (
                  <>
                    <span aria-hidden="true" className={mutedCls}>·</span>
                    <span
                      className="font-mono tabular-nums font-semibold"
                      style={{
                        color: getLatencyHeatStyle(
                          selectedNode.liveRttMs ?? selectedNode.latencyMs,
                          isLight
                        ).color,
                      }}
                    >
                      {selectedNode.liveRttMs ?? selectedNode.latencyMs}ms
                    </span>
                  </>
                )}
            </div>
          </div>
        ) : selectedEdge ? (
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-500">
              <GitFork className="w-3.5 h-3.5 shrink-0" />
              <span>{isKo ? '링크 구간 상세' : 'Link Telemetry'}</span>
            </div>
            <div className="font-mono tabular-nums text-[13px] font-bold mt-1 flex items-center gap-1.5 flex-wrap">
              <span>{selectedEdge.fromIp}</span>
              <ArrowRight className="w-3.5 h-3.5 opacity-60 shrink-0" />
              <span>{selectedEdge.toIp}</span>
            </div>
            <div className={`text-[11px] mt-1 ${mutedCls}`}>
              {getEdgeRelationLabel(selectedEdge.relation, isKo)}
            </div>
          </div>
        ) : (
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-500">
              <Route className="w-3.5 h-3.5 shrink-0" />
              <span>{isKo ? '실제 L3 경로 추적' : 'Live L3 Path Trace'}</span>
            </div>
            <div className="font-mono tabular-nums text-[13px] font-bold truncate mt-1">
              {activeTrace?.targetIp || (isTracingPath ? (isKo ? '경로 탐색 중...' : 'Tracing hops...') : isKo ? '경로 진단' : 'Path Diagnostics')}
            </div>
            {activeTrace && (
              <div className={`text-[11px] font-mono tabular-nums mt-0.5 ${mutedCls}`}>
                {activeTrace.hops.length} {isKo ? '홉' : 'hops'} · {activeTrace.totalDurationMs}ms · {activeTrace.probeMethod}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-1 shrink-0">
          {selectedNode && onToggleBatchSelect && !selectedNode.isTraceTimeout && (
            <button
              type="button"
              onClick={() => onToggleBatchSelect(selectedNode.ip)}
              className={`px-2 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                isBatchSelected
                  ? 'bg-sky-600 border-sky-500 text-white'
                  : `${dividerCls} ${hoverRowCls}`
              }`}
              title={
                isBatchSelected
                  ? isKo
                    ? '다중 선택 해제'
                    : 'Remove from selection'
                  : isKo
                  ? '다중 선택에 추가'
                  : 'Add to multi-select'
              }
            >
              {isBatchSelected ? (
                <Check className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Crosshair className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{isBatchSelected ? (isKo ? '선택됨' : 'Picked') : isKo ? '선택' : 'Pick'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!selectedNode && !selectedEdge) {
                onClearTrace();
              } else {
                onClose();
              }
            }}
            className={`p-1.5 rounded-md cursor-pointer shrink-0 transition-colors ${hoverRowCls}`}
            title={isKo ? '인스펙터 닫기' : 'Close Inspector'}
            aria-label={isKo ? '인스펙터 닫기' : 'Close Inspector'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4 text-xs">
        {/* Live L3 Traceroute & Hop Reachability Section */}
        {(isTracingPath || traceError || activeTrace) && (
          <div className={`pb-3 border-b ${dividerCls} space-y-2`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Route className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span className="font-semibold text-[11.5px] truncate">
                  {isKo ? '실제 L3 경로 추적 · 상태 진단' : 'Live L3 Path Trace & Probe'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {activeTrace && activeTrace.hops.some((h) => Boolean(h.ip)) && (
                  <button
                    type="button"
                    disabled={isProbingTraceHops}
                    onClick={onReprobeTraceHops}
                    className={`px-2 py-1 rounded border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors ${dividerCls} ${hoverRowCls}`}
                    title={isKo ? '추적된 홉 도달성/RTT 실시간 재측정' : 'Re-probe traced hops live'}
                  >
                    <RefreshCw className={`w-3 h-3 text-emerald-500 ${isProbingTraceHops ? 'animate-spin' : ''}`} />
                    <span>{isKo ? '재진단' : 'Probe'}</span>
                  </button>
                )}
                {(activeTrace || traceError) && !isTracingPath && (
                  <button
                    type="button"
                    onClick={onClearTrace}
                    className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer transition-colors ${dividerCls} ${hoverRowCls}`}
                  >
                    {isKo ? '해제' : 'Clear'}
                  </button>
                )}
              </div>
            </div>

            {isTracingPath && (
              <div className="flex items-center gap-2 py-1 text-[11.5px] text-sky-500 font-medium">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>
                  {isKo ? 'ICMP/TTL 홉 경로 탐색 및 RTT 측정 중...' : 'Discovering L3 hops and probing RTT...'}
                </span>
              </div>
            )}

            {traceError && !isTracingPath && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-rose-500">
                <span className="min-w-0 break-words">{traceError}</span>
                {(selectedNode && !selectedNode.isTraceTimeout ? selectedNode.ip : activeTrace?.targetIp) && (
                  <button
                    type="button"
                    onClick={() =>
                      onRunLiveTrace(
                        (selectedNode && !selectedNode.isTraceTimeout
                          ? selectedNode.ip
                          : activeTrace?.targetIp) || ''
                      )
                    }
                    className="text-sky-500 font-semibold hover:underline shrink-0 cursor-pointer"
                  >
                    {isKo ? '재시도' : 'Retry'}
                  </button>
                )}
              </div>
            )}

            {activeTrace && !isTracingPath && (
              <>
                <div className={`text-[10.5px] font-mono tabular-nums ${mutedCls}`}>
                  {activeTrace.targetIp} · {activeTrace.hops.length}{' '}
                  {isKo ? '홉' : activeTrace.hops.length === 1 ? 'hop' : 'hops'} ·{' '}
                  <span className={activeTrace.reached ? 'text-emerald-500 font-semibold' : 'text-amber-500 font-semibold'}>
                    {activeTrace.reached
                      ? isKo
                        ? '도달 완료'
                        : 'Reached'
                      : isKo
                      ? '부분 도달'
                      : 'Partial'}
                  </span>{' '}
                  · {activeTrace.totalDurationMs}ms · {activeTrace.probeMethod}
                </div>

                <div className="max-h-52 overflow-y-auto space-y-0.5 pr-1">
                  {activeTrace.hops.map((hop) => {
                    const isCurrent = Boolean(hop.ip && selectedNode?.ip === hop.ip);
                    const hopRttColor = getLatencyHeatStyle(hop.rttMs, isLight).color;
                    const content = (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`font-mono tabular-nums text-[10px] font-bold w-6 shrink-0 ${mutedCls}`}>
                            H{hop.hopNumber}
                          </span>
                          <div className="min-w-0">
                            <div
                              className={`font-mono tabular-nums text-[11px] truncate ${
                                hop.timedOut ? 'text-amber-500' : 'font-semibold'
                              }`}
                            >
                              {hop.ip || '* (Timeout)'}
                            </div>
                            {hop.hostname && (
                              <div className={`text-[10px] truncate ${mutedCls}`}>{hop.hostname}</div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums text-[10.5px]">
                          <span style={{ color: hop.timedOut ? '#f59e0b' : hopRttColor }} className="font-semibold">
                            {hop.timedOut
                              ? '*'
                              : typeof hop.rttMs === 'number' && hop.rttMs >= 0
                              ? `${hop.rttMs}ms`
                              : '—'}
                          </span>
                          <span
                            className={`text-[10px] ${
                              hop.timedOut
                                ? 'text-amber-500'
                                : hop.status === 'target'
                                ? 'text-sky-500'
                                : 'text-emerald-500'
                            }`}
                          >
                            {hop.timedOut ? 'Timeout' : hop.status === 'target' ? 'Target' : 'OK'}
                          </span>
                        </div>
                      </>
                    );

                    if (hop.ip && !hop.timedOut) {
                      return (
                        <button
                          key={`trace-hop-${hop.hopNumber}-${hop.ip}`}
                          type="button"
                          onClick={() => onFocusNode(hop.ip!)}
                          className={`w-full px-2 py-1.5 rounded-md flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                            isCurrent
                              ? isLight
                                ? 'bg-sky-50 text-sky-900 font-semibold'
                                : 'bg-sky-500/15 text-sky-200 font-semibold'
                              : hoverRowCls
                          }`}
                        >
                          {content}
                        </button>
                      );
                    }

                    return (
                      <div
                        key={`trace-hop-${hop.hopNumber}-timeout`}
                        className="w-full px-2 py-1.5 rounded-md flex items-center justify-between gap-2 opacity-85"
                      >
                        {content}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {selectedNode && (
          <>
            {/* Latency / Packet-Loss / SNMP Port Fault Diagnostic Summary */}
            {faultSummary && (
              <div
                data-testid="topology-inspector-fault-summary"
                className={`p-2.5 rounded-lg border space-y-1 text-[11px] ${
                  faultSummary.severity === 'critical'
                    ? isLight
                      ? 'bg-rose-50 border-rose-300 text-rose-900'
                      : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                    : isLight
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle
                    className={`w-3.5 h-3.5 shrink-0 ${
                      faultSummary.severity === 'critical' ? 'text-rose-500' : 'text-amber-500'
                    }`}
                  />
                  <span>
                    {faultSummary.severity === 'critical'
                      ? isKo
                        ? '장애·위험 경보'
                        : 'Critical Fault Alert'
                      : isKo
                      ? '지연·경고 감지'
                      : 'Warning Signal'}
                  </span>
                </div>
                <ul className="space-y-0.5 pl-5 list-disc font-mono tabular-nums text-[10.5px]">
                  {(isKo ? faultSummary.allReasonsKo : faultSummary.allReasonsEn)
                    .slice(0, 4)
                    .map((reasonText, idx) => (
                      <li key={idx}>{reasonText}</li>
                    ))}
                </ul>
              </div>
            )}

            {/* Distance Estimation, Vendor TDR Guide & Field Port LED Blink Locator */}
            {(() => {
              const { hopCount, unmanagedHubHops } = countPathHops(pathTrace);
              const gwNode = pathTrace?.hops?.[0]?.node;
              const swSummary = snmpL2Map?.switches?.find(
                (sw) =>
                  sw.switchIp === selectedNode.ip ||
                  sw.switchIp === selectedNode.switchIp ||
                  sw.switchIp === selectedNode.parentSwitchIp
              );
              return (
                <>
                  <HubLocatorAndDistancePanel
                    targetIp={
                      selectedNode.isUnmanagedHub && pathTrace?.children?.[0]?.ip
                        ? pathTrace.children[0].ip
                        : selectedNode.ip
                    }
                    targetLabel={selectedNode.label}
                    portName={selectedNode.switchPort || selectedNode.hubPortName}
                    targetRttMs={selectedNode.liveRttMs ?? selectedNode.latencyMs ?? selectedScanResult?.device?.latency}
                    gatewayRttMs={gwNode?.ip !== selectedNode.ip ? gwNode?.latencyMs : undefined}
                    hopCount={hopCount}
                    unmanagedHubHops={unmanagedHubHops}
                    linkSpeedMbps={selectedNode.speedMbps}
                    vendorId={swSummary?.vendorId}
                    sysObjectId={swSummary?.sysObjectId}
                    sysDescr={swSummary?.sysDescr}
                    vendorName={swSummary?.vendorName || selectedNode.switchVendor || selectedNode.vendor}
                    theme={theme}
                    lang={lang}
                  />
                  {swSummary && (() => {
                    const health = analyzeSingleSwitchHealth(swSummary);
                    return (
                      <div
                        data-testid="inspector-switch-health-panel"
                        className={`mt-2 p-2 rounded-md border text-[11px] space-y-1.5 ${
                          health.status === 'critical'
                            ? isLight
                              ? 'bg-rose-50 border-rose-300 text-rose-900'
                              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                            : health.status === 'warn'
                            ? isLight
                              ? 'bg-amber-50 border-amber-300 text-amber-900'
                              : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                            : isLight
                            ? 'bg-slate-50 border-slate-200 text-slate-700'
                            : 'bg-slate-900/60 border-slate-700/70 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-bold">
                          <span>{isKo ? '스위치 포트 건강 요약' : 'Switch Port Health'}</span>
                          <span className="font-mono tabular-nums text-[10.5px]">
                            PoE {health.totalPoeWatts}W · ERR {health.errorPorts} · HDX {health.halfDuplexPorts}
                          </span>
                        </div>
                        {health.anomalies.length === 0 ? (
                          <div className="text-[10.5px] opacity-80">
                            {isKo ? '오류·PoE 결함·Duplex·광 DDM 이상 없음' : 'No errors, PoE faults, duplex, or optical alerts'}
                          </div>
                        ) : (
                          <ul className="space-y-0.5 text-[10.5px]">
                            {health.anomalies.slice(0, 4).map((a, idx) => (
                              <li key={`${a.portName}-${a.kind}-${idx}`} className="truncate font-mono">
                                [{a.portName}] {a.metricValue} · {isKo ? a.messageKo : a.messageEn}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })()}
                </>
              );
            })()}

            {/* One-Click Incident Response Actions (v2.15.0) */}
            {(onToggleQuarantine || onCaptureSnapshot || onRediagnoseTarget || onRecheckHostPorts) && (
              <div className={`pb-3 border-b ${dividerCls} space-y-1.5`}>
                <div className={`text-[10.5px] font-bold uppercase tracking-wider font-mono ${mutedCls}`}>
                  {isKo ? '원클릭 장애·보안 대응' : 'Quick Incident Response'}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onToggleQuarantine && (
                    <button
                      type="button"
                      onClick={() =>
                        onToggleQuarantine({
                          kind: 'host',
                          ip: selectedNode.ip,
                          reason: selectedNode.reason || (selectedNode.riskState !== 'normal' ? selectedNode.riskState : 'manual watch'),
                        })
                      }
                      className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                        isHostQuarantined(quarantineMap, selectedNode.ip)
                          ? isLight
                            ? 'bg-violet-100 border-violet-400 text-violet-800'
                            : 'bg-violet-500/20 border-violet-500/45 text-violet-200'
                          : `${dividerCls} ${hoverRowCls}`
                      }`}
                    >
                      {isHostQuarantined(quarantineMap, selectedNode.ip)
                        ? isKo ? '감시 태그 해제' : 'Remove Watch Tag'
                        : isKo ? '감시 태그 지정' : 'Add Watch Tag'}
                    </button>
                  )}
                  {onRediagnoseTarget && (
                    <button
                      type="button"
                      onClick={() => onRediagnoseTarget(selectedNode.isSwitch ? selectedNode.ip : selectedNode.switchIp)}
                      className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer ${dividerCls} ${hoverRowCls}`}
                    >
                      {isKo ? '재진단' : 'Re-diagnose'}
                    </button>
                  )}
                  {onCaptureSnapshot && (selectedNode.isSwitch || selectedNode.switchIp) && (
                    <button
                      type="button"
                      onClick={() => onCaptureSnapshot(selectedNode.isSwitch ? selectedNode.ip : selectedNode.switchIp)}
                      className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer ${dividerCls} ${hoverRowCls}`}
                    >
                      {isKo ? '스냅샷 캡처' : 'Capture Snapshot'}
                    </button>
                  )}
                  {onRecheckHostPorts && (
                    <button
                      type="button"
                      onClick={() => void onRecheckHostPorts([selectedNode.ip])}
                      className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                        isLight
                          ? 'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100'
                          : 'bg-sky-500/15 border-sky-500/40 text-sky-300 hover:bg-sky-500/25'
                      }`}
                    >
                      {isKo ? '취약포트 재점검' : 'Recheck Ports'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Security / Anomaly Context Notice (if non-normal or SNMP error) */}
            {selectedNode.riskState !== 'normal' && (
              <div className={`pb-3 border-b ${dividerCls} space-y-2`}>
                <div className="flex items-start gap-2">
                  {getRiskLabel(selectedNode.riskState, isKo).icon}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-semibold text-[11.5px]">
                      {selectedNode.reason || getRiskLabel(selectedNode.riskState, isKo).text}
                    </div>
                    <button
                      type="button"
                      disabled={isAnalyzingNative}
                      onClick={onRunNativeGuard}
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                        featureGates.topologySecurityPro
                          ? 'text-sky-500 hover:text-sky-400'
                          : 'text-amber-500 hover:text-amber-400'
                      }`}
                    >
                      {featureGates.topologySecurityPro ? (
                        <RefreshCw className={`w-3 h-3 ${isAnalyzingNative ? 'animate-spin' : ''}`} />
                      ) : (
                        <Lock className="w-3 h-3" />
                      )}
                      <span>
                        {featureGates.topologySecurityPro
                          ? isKo
                            ? '보안 상관분석 재실행'
                            : 'Re-run Native Guard'
                          : isKo
                          ? 'Pro 보안 상관분석 잠금 해제'
                          : 'Unlock Pro Security Guard'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {resolvePlatformCapabilities().supportsL2PassiveCapture && selectedNode.isHost && !localAttachment && (
              <div className={`pb-3 border-b ${dividerCls} space-y-2`}>
                <div className="flex items-center justify-between gap-2 text-[11.5px] font-semibold">
                  <span className="flex items-center gap-1.5 text-amber-500">
                    <Cable className="w-3.5 h-3.5 shrink-0" />
                    <span>{isKo ? '내 PC 스위치·포트 미연결' : 'Local Switch Port Unmapped'}</span>
                  </span>
                  <span className={`font-mono text-[10px] ${mutedCls}`}>
                    {l2Probe?.activeBackend === 'npcap'
                      ? 'Npcap'
                      : l2Probe?.activeBackend === 'builtin_pktmon'
                      ? 'PktMon'
                      : isKo
                      ? '드라이버리스'
                      : 'Driverless'}
                  </span>
                </div>
                <p className={`text-[11px] leading-relaxed ${mutedCls}`}>
                  {l2Probe?.status === 'permission_required'
                    ? isKo
                      ? 'Npcap 미설치 PC에서는 Windows 내장 커널 캡처(PktMon)를 활성화하기 위해 관리자 권한 실행이 필요합니다.'
                      : 'Without Npcap, built-in Windows kernel capture (PktMon) requires Administrator elevation.'
                    : l2Probe?.status === 'pktmon_busy'
                    ? isKo
                      ? '다른 도구가 PktMon 캡처 세션을 사용 중입니다.'
                      : 'Another tool is currently holding the Windows PktMon session.'
                    : isKo
                    ? '더미 허브 경유 또는 LLDP 미송출 환경일 수 있습니다. 30초 집중 청취 또는 스위치 SNMP 수집으로 포트를 추적하세요.'
                    : 'An unmanaged hub or disabled switch LLDP may hide frames. Run a 30s listen or SNMP switch poll.'}
                </p>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {onProbeL2Neighbors && (
                    <button
                      type="button"
                      disabled={isProbingL2}
                      onClick={() => void onProbeL2Neighbors(true, true, 30000)}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${dividerCls} ${hoverRowCls}`}
                    >
                      <Clock className="w-3 h-3 text-cyan-500 shrink-0" />
                      <span className="font-mono tabular-nums">
                        {l2FocusRemainingSec > 0
                          ? `${l2FocusRemainingSec}s`
                          : isKo
                          ? '30초 집중 청취'
                          : '30s Listen'}
                      </span>
                    </button>
                  )}
                  {!isAdmin && onElevateAdmin && (
                    <button
                      type="button"
                      disabled={isElevating}
                      onClick={onElevateAdmin}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                        isLight
                          ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                          : 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                      }`}
                    >
                      <Key className="w-3 h-3 shrink-0" />
                      <span>
                        {isElevating
                          ? isKo
                            ? '요청 중...'
                            : 'Elevating...'
                          : isKo
                          ? '관리자 권한 재실행'
                          : 'Elevate Admin'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {selectedScanResult?.device?.snmpAuthStatus === 'auth_required' &&
              !snmpL2Map?.switches?.some((sw) => sw.switchIp === selectedNode.ip) &&
              !selectedNode.isUnmanagedHub &&
              !selectedNode.ip.startsWith('lldp:') && (
                <div className={`pb-3 border-b ${dividerCls} space-y-2`}>
                  <div className="flex items-center justify-between text-[11.5px] font-semibold text-amber-500">
                    <span className="flex items-center gap-1.5">
                      <Key className="w-3.5 h-3.5 shrink-0" />
                      <span>{isKo ? 'UDP 161 SNMP 응답 · 자격증명 필요' : 'UDP 161 SNMP · Credentials Required'}</span>
                    </span>
                  </div>
                  {(selectedScanResult.device.snmpSysDescr || selectedScanResult.device.snmpSysObjectId) && (
                    <div className={`text-[10.5px] font-mono truncate ${mutedCls}`} title={selectedScanResult.device.snmpSysDescr}>
                      {selectedScanResult.device.snmpSysDescr || selectedScanResult.device.snmpSysObjectId}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!featureGates.snmpL2Mapping) {
                        onRequireSnmpPro?.(selectedNode.ip);
                        return;
                      }
                      onOpenSnmpConfig?.(selectedNode.ip);
                    }}
                    className={`w-full py-1.5 px-3 rounded-md border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      isLight
                        ? 'bg-cyan-50 border-cyan-300 text-cyan-800 hover:bg-cyan-100'
                        : 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25'
                    }`}
                  >
                    {featureGates.snmpL2Mapping ? <Network className="w-3.5 h-3.5 shrink-0" /> : <Lock className="w-3 h-3 shrink-0" />}
                    <span>
                      {isKo ? 'SNMP 자격증명 입력하여 포트/FDB 수집' : 'Enter SNMP Credentials to Collect Ports'}
                    </span>
                  </button>
                </div>
              )}

            {/* L2/L3 Hub Internal Port, FDB, ARP & Routing Summary */}
            {!selectedNode.isUnmanagedHub && !selectedNode.ip.startsWith('lldp:') && (featureGates.snmpL2Mapping ? (
              <TopologyHubSummarySection
                selectedNode={selectedNode}
                snmpL2Map={snmpL2Map}
                featureGates={featureGates}
                theme={theme}
                lang={lang}
                isRefreshing={isRefreshingHub}
                onOpenHubPanel={onOpenHubPanel}
                onOpenSnmpConfig={onOpenSnmpConfig}
                onRefreshHub={onRefreshHub}
                onFocusNode={onFocusNode}
              />
            ) : (
              (selectedNode.isSwitch ||
                selectedNode.tier === 'gateway' ||
                selectedNode.tier === 'infra') &&
              onRequireSnmpPro && (
                <div className={`pb-3 border-b ${dividerCls} space-y-1.5`}>
                  <div className="flex items-center justify-between text-[11.5px] font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Cable className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>{isKo ? 'L2/L3 허브 내부 접속' : 'L2/L3 Hub Internals'}</span>
                    </span>
                    <span className="font-mono text-[10.5px] text-amber-500 font-bold">PRO</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequireSnmpPro(selectedNode.ip)}
                    className={`w-full py-1.5 px-3 rounded-md border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      isLight
                        ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                        : 'bg-amber-500/10 border-amber-500/35 text-amber-300 hover:bg-amber-500/20'
                    }`}
                  >
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>
                      {isKo ? '포트·FDB·ARP·라우팅 수집 잠금 해제' : 'Unlock Hub Port · ARP · Route Inspector'}
                    </span>
                  </button>
                </div>
              )
            ))}

            {selectedNode.isUnmanagedHub && (
              <div className={`pb-3 border-b ${dividerCls} space-y-2`}>
                <div className="flex items-center justify-between text-[11.5px] font-semibold text-amber-500">
                  <span className="flex items-center gap-1.5">
                    <GitFork className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {selectedNode.isCustomUnmanagedHub
                        ? isKo
                          ? '중간 경로 배치 비관리형 허브'
                          : 'Placed Intermediate Unmanaged Hub'
                        : isKo
                        ? '비관리형/더미 허브 자동 추론'
                        : 'Inferred Unmanaged / Dummy Hub'}
                    </span>
                  </span>
                </div>
                <p className={`text-[11px] leading-relaxed ${mutedCls}`}>
                  {selectedNode.isCustomUnmanagedHub
                    ? selectedNode.reason ||
                      (isKo
                        ? `상위 노드(${selectedNode.switchName || selectedNode.parentSwitchIp || 'Gateway'})와 하위 ${selectedNode.attachedDeviceCount ?? pathTrace?.children.length ?? 0}대 사이의 중간 허브 경로로 배치되었습니다.`
                        : `Placed in intermediate path between ${selectedNode.switchName || selectedNode.parentSwitchIp || 'Gateway'} and ${selectedNode.attachedDeviceCount ?? pathTrace?.children.length ?? 0} downstream hosts.`)
                    : isKo
                    ? `상위 스위치(${selectedNode.switchName || selectedNode.parentSwitchIp})의 단일 포트(${selectedNode.hubPortName || '—'})에 LLDP/CDP 응답 없이 ${selectedNode.attachedDeviceCount ?? 0}대의 장치가 공유 학습되어 비관리형 허브가 경유 중인 것으로 추론되었습니다.`
                    : `Inferred unmanaged hub because ${selectedNode.attachedDeviceCount ?? 0} devices share port ${selectedNode.hubPortName || '—'} on ${selectedNode.switchName || selectedNode.parentSwitchIp} with no LLDP/CDP switch neighbor.`}
                </p>
                {onOpenUnmanagedHubFinder && (
                  <div className="flex items-center gap-2 pt-0.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedNode.isCustomUnmanagedHub && selectedNode.hubPlacementId) {
                          onOpenUnmanagedHubFinder({ editPlacementId: selectedNode.hubPlacementId });
                        } else {
                          onOpenUnmanagedHubFinder({
                            defaultLabel: selectedNode.label,
                            defaultParentIp: selectedNode.parentSwitchIp || selectedNode.switchIp,
                            defaultPort: selectedNode.hubPortName,
                            preselectChildIps: (pathTrace?.children || []).map((c) => c.ip),
                          });
                        }
                      }}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${dividerCls} ${hoverRowCls}`}
                    >
                      <Pencil className="w-3 h-3 text-amber-500 shrink-0" />
                      <span>
                        {selectedNode.isCustomUnmanagedHub
                          ? isKo
                            ? '경로 · 하위 장치 편집'
                            : 'Edit Hub Path'
                          : isKo
                          ? '이 허브 커스터마이징'
                          : 'Customize Hub'}
                      </span>
                    </button>
                    {selectedNode.isCustomUnmanagedHub &&
                      selectedNode.hubPlacementId &&
                      onRemoveCustomHub && (
                        <button
                          type="button"
                          onClick={() => onRemoveCustomHub(selectedNode.hubPlacementId!)}
                          className="px-2.5 py-1 rounded-md border border-rose-500/35 text-rose-500 hover:bg-rose-500/10 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3 h-3 shrink-0" />
                          <span>{isKo ? '경로에서 제거' : 'Remove Hub'}</span>
                        </button>
                      )}
                  </div>
                )}
              </div>
            )}

            {/* Uplink Path Breadcrumb (Root Gateway -> Hops -> Target) */}
            {pathTrace && pathTrace.hops.length > 0 && (
              <div className={`pb-3 border-b ${dividerCls} space-y-2`}>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[11.5px]">
                    {isKo ? '업링크 경로 추적' : 'Uplink Path Trace'}
                  </span>
                  <span className={`font-mono tabular-nums text-[11px] ${mutedCls}`}>
                    {pathTrace.hops.length} {isKo ? '홉' : pathTrace.hops.length === 1 ? 'hop' : 'hops'}
                  </span>
                </div>

                <div className="space-y-1">
                  {pathTrace.hops.map((hop, idx) => {
                    const isCurrent = hop.node.ip === selectedNode.ip;
                    const portTag =
                      hop.incomingEdge?.localPort && hop.incomingEdge?.remotePort
                        ? `${hop.incomingEdge.localPort} ↔ ${hop.incomingEdge.remotePort}`
                        : hop.incomingEdge?.switchPort || hop.incomingEdge?.label;
                    return (
                      <div key={hop.node.ip} className="space-y-1">
                        {idx > 0 && portTag && (
                          <div className={`pl-3 text-[10px] font-mono tabular-nums flex items-center gap-1.5 ${mutedCls}`}>
                            <span aria-hidden="true">└─</span>
                            <span className="truncate">{portTag}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => onFocusNode(hop.node.ip)}
                          className={`w-full px-2 py-1.5 rounded-md flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                            isCurrent
                              ? isLight
                                ? 'bg-sky-50 text-sky-900 font-semibold'
                                : 'bg-sky-500/15 text-sky-200 font-semibold'
                              : hoverRowCls
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {renderNodeTierIcon(hop.node.tier, hop.node.isSwitch)}
                            <div className="min-w-0">
                              <div className="font-mono tabular-nums text-[11px] truncate">
                                {hop.node.ip}
                              </div>
                              <div className={`text-[10.5px] truncate ${mutedCls}`}>
                                {hop.node.label}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0 font-mono tabular-nums text-[10.5px]">
                            {typeof hop.node.latencyMs === 'number' && hop.node.latencyMs >= 0 && (
                              <span className={mutedCls}>{hop.node.latencyMs}ms</span>
                            )}
                            {!isCurrent && <ChevronRight className="w-3.5 h-3.5 opacity-50" />}
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Multi-Hop Local Uplink Chain (PC -> Hub -> Access -> Dist/Core) */}
            {selectedNode.isHost && localAttachment?.uplinkChain && localAttachment.uplinkChain.length > 1 && (
              <div className={`pb-3 border-b ${dividerCls} space-y-2`}>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[11.5px]">
                    {isKo ? '내 PC 계층 업링크 경로' : 'Local Uplink Hierarchy'}
                  </span>
                  <span className={`font-mono tabular-nums text-[11px] ${mutedCls}`}>
                    {localAttachment.protocolLabel || localAttachment.source.toUpperCase()}
                  </span>
                </div>
                <div className="space-y-1">
                  {localAttachment.uplinkChain.map((hop, idx) => {
                    const hopIp = hop.ip;
                    const canFocus = Boolean(hopIp && nodeByIp.has(hopIp));
                    const portText =
                      hop.localPort && hop.remotePort
                        ? `${hop.localPort} ↔ ${hop.remotePort}`
                        : hop.remotePort || hop.localPort;
                    return (
                      <div key={`${hop.hopType}-${hop.label}-${idx}`} className="space-y-0.5">
                        {idx > 0 && portText && (
                          <div className={`pl-3 text-[10px] font-mono tabular-nums flex items-center gap-1.5 ${mutedCls}`}>
                            <span aria-hidden="true">└─</span>
                            <span className="truncate">{portText}{hop.protocol ? ` · ${hop.protocol}` : ''}</span>
                          </div>
                        )}
                        {canFocus ? (
                          <button
                            type="button"
                            className={`w-full text-left px-2 py-1.5 rounded-md flex items-center justify-between gap-2 ${hoverRowCls} cursor-pointer`}
                            onClick={() => {
                              if (hopIp) onFocusNode(hopIp);
                            }}
                          >
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium truncate">
                                {hop.label}
                                {hop.vendor ? ` · ${hop.vendor}` : ''}
                              </div>
                              <div className={`text-[10px] font-mono tabular-nums truncate ${mutedCls}`}>
                                {[hop.ip, hop.model].filter(Boolean).join(' · ') ||
                                  (hop.hopType === 'unmanaged_hub'
                                    ? isKo
                                      ? '비관리형/더미 허브 추정'
                                      : 'Inferred Unmanaged Hub'
                                    : hop.hopType)}
                              </div>
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 opacity-45 shrink-0" />
                          </button>
                        ) : (
                          <div className="px-2 py-1.5 rounded-md flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium truncate">
                                {hop.label}
                                {hop.vendor ? ` · ${hop.vendor}` : ''}
                              </div>
                              <div className={`text-[10px] font-mono tabular-nums truncate ${mutedCls}`}>
                                {[hop.ip, hop.model].filter(Boolean).join(' · ') ||
                                  (hop.hopType === 'unmanaged_hub'
                                    ? isKo
                                      ? '비관리형/더미 허브 추정'
                                      : 'Inferred Unmanaged Hub'
                                    : hop.hopType)}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Conflict / Proxy-ARP / Soft-Trust / Device Diagnostic Summary */}
            {!selectedNode.isUnmanagedHub && selectedNode.reason && (
              <div
                className={`pb-3 border-b ${dividerCls} space-y-1`}
              >
                <div className="font-semibold text-[11.5px] flex items-center gap-1.5">
                  <span className={getRiskLabel(selectedNode.riskState, isKo).cls}>
                    {selectedNode.riskState === 'conflict'
                      ? isKo
                        ? '충돌 · 이상 진단'
                        : 'Conflict Diagnostic'
                      : selectedNode.riskState === 'proxy_arp'
                      ? isKo
                        ? 'Proxy-ARP 안내'
                        : 'Proxy-ARP Notice'
                      : selectedNode.riskState === 'soft_trust'
                      ? isKo
                        ? '유예·신뢰 사유'
                        : 'Soft-Trust Note'
                      : selectedNode.riskState === 'intruder'
                      ? isKo
                        ? '미등록 단말 감지'
                        : 'Unrecognized Host'
                      : isKo
                      ? '식별 요약'
                      : 'Diagnostic Summary'}
                  </span>
                </div>
                <p className={`text-[11px] leading-relaxed ${mutedCls}`}>
                  {selectedNode.reason}
                </p>
              </div>
            )}

            {/* Node Telemetry Properties (Unboxed 2-column rows) */}
            <div className={`pb-3 border-b ${dividerCls} space-y-2`}>
              <div className="font-semibold text-[11.5px]">
                {isKo ? '식별 및 연결 정보' : 'Identity & Link'}
              </div>
              <dl className="grid grid-cols-[96px_1fr] gap-y-1.5 gap-x-2 text-[11.5px]">
                <dt className={mutedCls}>{isKo ? '계층 / 구분' : 'Tier'}</dt>
                <dd className="font-medium truncate">
                  {selectedNode.isUnmanagedHub
                    ? isKo
                      ? '비관리형 허브 (추정)'
                      : 'Unmanaged Hub (Inferred)'
                    : selectedNode.isSwitch
                    ? isKo
                      ? 'L2/L3 스위치'
                      : 'L2/L3 Switch'
                    : selectedNode.isVirtualHost
                    ? isKo
                      ? '가상화 호스트'
                      : 'Virtualization Host'
                    : selectedNode.tier === 'gateway'
                    ? isKo
                      ? '코어 게이트웨이'
                      : 'Core Gateway'
                    : selectedNode.tier === 'infra'
                    ? isKo
                      ? '인프라 장비'
                      : 'Infrastructure'
                    : selectedNode.tier === 'vm'
                    ? isKo
                      ? '가상 머신 / 컨테이너'
                      : 'VM / Container'
                    : isKo
                    ? '엔드포인트 단말'
                    : 'Endpoint Host'}
                </dd>

                <dt className={mutedCls}>{isKo ? '연결 근거' : 'Link Origin'}</dt>
                <dd className="font-medium truncate">
                  {getOriginLabel(selectedNode.linkOrigin, isKo)}
                </dd>

                <dt className={mutedCls}>MAC</dt>
                <dd className="font-mono tabular-nums truncate">
                  {selectedNode.mac || (selectedNode.isActive === false ? 'Inferred' : '—')}
                </dd>

                {(selectedNode.switchVendor || selectedNode.vendor) && (
                  <>
                    <dt className={mutedCls}>{isKo ? '제조사' : 'Vendor'}</dt>
                    <dd className="truncate">
                      {[selectedNode.switchVendor || selectedNode.vendor, selectedNode.switchFamily]
                        .filter(Boolean)
                        .join(' · ')}
                    </dd>
                  </>
                )}

                {selectedNode.switchModel && (
                  <>
                    <dt className={mutedCls}>{isKo ? '스위치 모델' : 'Switch Model'}</dt>
                    <dd className="truncate" title={selectedNode.switchModel}>{selectedNode.switchModel}</dd>
                  </>
                )}

                {selectedNode.switchOsVersion && (
                  <>
                    <dt className={mutedCls}>{isKo ? 'OS / 펌웨어' : 'Firmware'}</dt>
                    <dd className="font-mono tabular-nums truncate" title={selectedNode.switchOsVersion}>
                      {selectedNode.switchOsVersion}
                    </dd>
                  </>
                )}

                {selectedNode.switchSerial && (
                  <>
                    <dt className={mutedCls}>{isKo ? '시리얼 번호' : 'Serial'}</dt>
                    <dd className="font-mono tabular-nums truncate" title={selectedNode.switchSerial}>
                      {selectedNode.switchSerial}
                    </dd>
                  </>
                )}

                {(selectedNode.switchPort || selectedNode.hubPortName) && (() => {
                  const targetSwIp = selectedNode.parentSwitchIp || selectedNode.switchIp;
                  const targetPort = selectedNode.switchPort || selectedNode.hubPortName;
                  const existingLbl = getPortLabelForPort(portLabels, targetSwIp, targetPort);
                  const editKey = `${targetSwIp || ''}::${targetPort || ''}`;
                  return (
                    <>
                      <dt className={mutedCls}>{isKo ? '물리 포트' : 'Switch Port'}</dt>
                      <dd className="font-mono tabular-nums text-cyan-500 font-semibold truncate flex items-center gap-1">
                        <Cable className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {selectedNode.switchName || targetSwIp} · {targetPort}
                          {selectedNode.vlanId ? ` · V${selectedNode.vlanId}` : ''}
                          {selectedNode.voiceVlanId ? ` · Voice V${selectedNode.voiceVlanId}` : ''}
                          {selectedNode.speedMbps ? ` · ${selectedNode.speedMbps}M` : ''}
                          {typeof selectedNode.poePowerWatts === 'number' && selectedNode.poePowerWatts > 0
                            ? ` · ${selectedNode.poePowerWatts.toFixed(1)}W`
                            : ''}
                        </span>
                      </dd>
                      {targetSwIp && targetPort && (
                        <>
                          <dt className={mutedCls}>{isKo ? '패치 라벨' : 'Patch Label'}</dt>
                          <dd className="space-y-1">
                            {editingPatchKey === editKey ? (
                              <div className="space-y-1">
                                <div className="grid grid-cols-2 gap-1">
                                  <input
                                    type="text"
                                    placeholder={isKo ? '패널' : 'Panel'}
                                    value={patchDraft.patchPanel}
                                    onChange={(e) => setPatchDraft((d) => ({ ...d, patchPanel: e.target.value }))}
                                    className="px-1.5 py-0.5 rounded border border-current/25 bg-transparent text-[10.5px]"
                                  />
                                  <input
                                    type="text"
                                    placeholder={isKo ? '단자' : 'Jack'}
                                    value={patchDraft.jackId}
                                    onChange={(e) => setPatchDraft((d) => ({ ...d, jackId: e.target.value }))}
                                    className="px-1.5 py-0.5 rounded border border-current/25 bg-transparent text-[10.5px]"
                                  />
                                </div>
                                <div className="flex items-center justify-end gap-1.5 text-[10px]">
                                  <button
                                    type="button"
                                    onClick={() => setEditingPatchKey(null)}
                                    className="opacity-70 hover:opacity-100 cursor-pointer"
                                  >
                                    {isKo ? '취소' : 'Cancel'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = upsertPortLabel(portLabels, targetSwIp, targetPort, patchDraft);
                                      setPortLabels(next);
                                      void pushPortLabelsToBackend(next);
                                      setEditingPatchKey(null);
                                    }}
                                    className="px-1.5 py-0.5 rounded bg-sky-600 text-white font-semibold cursor-pointer"
                                  >
                                    {isKo ? '저장' : 'Save'}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between gap-1 text-[10.5px]">
                                <span className={`truncate inline-flex items-center gap-1 ${existingLbl ? 'text-sky-500 font-semibold' : mutedCls}`}>
                                  <Tag className="w-3 h-3 shrink-0" />
                                  <span className="truncate">
                                    {existingLbl ? formatPortLabelCompact(existingLbl) : isKo ? '미지정' : 'Unlabeled'}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPatchDraft({
                                      patchPanel: existingLbl?.patchPanel || '',
                                      jackId: existingLbl?.jackId || '',
                                      cableId: existingLbl?.cableId || '',
                                      room: existingLbl?.room || '',
                                    });
                                    setEditingPatchKey(editKey);
                                  }}
                                  className="text-[10px] text-sky-500 hover:underline shrink-0 cursor-pointer"
                                >
                                  {existingLbl ? (isKo ? '수정' : 'Edit') : (isKo ? '+추가' : '+Add')}
                                </button>
                              </div>
                            )}
                          </dd>
                        </>
                      )}
                    </>
                  );
                })()}

                {selectedNode.lagParentPort && (
                  <>
                    <dt className={mutedCls}>{isKo ? 'LAG 묶음' : 'LAG Parent'}</dt>
                    <dd className="font-mono tabular-nums truncate">{selectedNode.lagParentPort}</dd>
                  </>
                )}

                {selectedNode.openPorts && selectedNode.openPorts.length > 0 && (
                  <>
                    <dt className={mutedCls}>{isKo ? '열린 포트' : 'Open Ports'}</dt>
                    <dd className="flex flex-wrap gap-1">
                      {selectedNode.openPorts.slice(0, 12).map((port) => {
                        const scheme = detectPreferredSchemeForPort(port);
                        const action: RemoteActionType =
                          scheme === 'https'
                            ? 'web_ssl'
                            : scheme === 'ssh'
                            ? 'ssh'
                            : scheme === 'rdp'
                            ? 'rdp'
                            : scheme === 'smb'
                            ? 'smb'
                            : 'web';
                        return (
                          <button
                            key={port}
                            type="button"
                            disabled={isExecutingAction}
                            onClick={() => onExecuteRemoteAction(selectedNode.ip, action, port)}
                            title={`${scheme}://${selectedNode.ip}:${port}`}
                            className={`px-1.5 py-0.5 rounded border font-mono tabular-nums text-[10px] font-semibold cursor-pointer disabled:opacity-50 transition-colors ${
                              isLight
                                ? 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                                : 'bg-sky-500/15 border-sky-500/30 text-sky-300 hover:bg-sky-500/25'
                            }`}
                          >
                            :{port}
                          </button>
                        );
                      })}
                      {selectedNode.openPorts.length > 12 && (
                        <span className={`font-mono text-[10px] ${mutedCls}`}>
                          +{selectedNode.openPorts.length - 12}
                        </span>
                      )}
                    </dd>
                  </>
                )}
              </dl>
            </div>

            {/* Downstream Connected Children */}
            {pathTrace && pathTrace.children.length > 0 && (
              <div className={`pb-3 border-b ${dividerCls} space-y-2`}>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[11.5px]">
                    {isKo ? '하위 연결 장비' : 'Downstream Devices'}
                  </span>
                  <span className={`font-mono tabular-nums text-[11px] ${mutedCls}`}>
                    {pathTrace.children.length}
                  </span>
                </div>
                <div className="max-h-44 overflow-y-auto space-y-0.5 pr-1">
                  {pathTrace.children.map((child) => (
                    <button
                      key={child.ip}
                      type="button"
                      onClick={() => onFocusNode(child.ip)}
                      className={`w-full h-9 px-2 rounded-md flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${hoverRowCls}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {renderNodeTierIcon(child.tier, child.isSwitch)}
                        <span className="font-mono tabular-nums text-[11px] font-semibold shrink-0">
                          {child.ip}
                        </span>
                        <span className={`text-[11px] truncate ${mutedCls}`}>{child.label}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums text-[10.5px]">
                        {child.switchPort && (
                          <span className="text-cyan-500">{child.switchPort}</span>
                        )}
                        {typeof child.latencyMs === 'number' && child.latencyMs >= 0 && (
                          <span className={mutedCls}>{child.latencyMs}ms</span>
                        )}
                        <ChevronRight className="w-3.5 h-3.5 opacity-45" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Intermediate Unmanaged Hub Placement Shortcuts for Normal / Infra Nodes */}
            {onOpenUnmanagedHubFinder &&
              !selectedNode.isTraceTimeout &&
              !selectedNode.isUnmanagedHub &&
              selectedNode.tier !== 'gateway' &&
              !selectedNode.ip.startsWith('lldp:') && (
                <div className={`pb-3 border-b ${dividerCls} space-y-1.5`}>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[11.5px]">
                      {isKo ? '중간 허브 경로 구성' : 'Intermediate Hub Path'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenUnmanagedHubFinder({
                          preselectChildIps: [selectedNode.ip],
                          defaultParentIp: selectedNode.parentIp,
                        })
                      }
                      className={`flex-1 min-w-[140px] py-1.5 px-2.5 rounded-md border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${dividerCls} ${hoverRowCls}`}
                    >
                      <GitFork className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="whitespace-nowrap">
                        {isKo ? '앞단에 비관리형 허브 삽입' : 'Insert Hub Upstream'}
                      </span>
                    </button>
                    {selectedNode.tier === 'infra' && !selectedNode.isSwitch && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenUnmanagedHubFinder({
                            promoteDeviceIp: selectedNode.ip,
                            defaultParentIp: selectedNode.parentIp,
                            defaultLabel: selectedNode.label,
                          })
                        }
                        className="py-1.5 px-2.5 rounded-md border border-amber-500/40 text-amber-500 hover:bg-amber-500/10 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <GitFork className="w-3 h-3 shrink-0" />
                        <span>{isKo ? '허브로 승격' : 'Promote to Hub'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

            {/* Direct Diagnostic & Profile Actions */}
            {!selectedNode.isTraceTimeout &&
              !selectedNode.ip.startsWith('unmanaged-hub::') &&
              !selectedNode.ip.startsWith('lldp:') && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => onOpenDeviceProfile(selectedNode.ip)}
                  className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span>{isKo ? '장치 프로필 상세 열기' : 'Open Device Profile'}</span>
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isTracingPath}
                    onClick={() => onRunLiveTrace(selectedNode.ip)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${dividerCls} ${hoverRowCls}`}
                  >
                    <Route className={`w-3.5 h-3.5 text-sky-500 shrink-0 ${isTracingPath ? 'animate-pulse' : ''}`} />
                    <span className="whitespace-nowrap">
                      {isTracingPath
                        ? isKo
                          ? '추적 중...'
                          : 'Tracing...'
                        : isKo
                        ? '실제 경로 추적'
                        : 'Live Trace'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={isExecutingAction}
                    onClick={() => onExecuteRemoteAction(selectedNode.ip, 'ping')}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${dividerCls} ${hoverRowCls}`}
                  >
                    <Terminal className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="whitespace-nowrap">{isKo ? '콘솔 핑' : 'Console Ping'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={isExecutingAction}
                  onClick={() => onExecuteRemoteAction(selectedNode.ip, 'traceroute')}
                  className={`w-full py-1 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${mutedCls} hover:text-sky-500`}
                >
                  <Terminal className="w-3 h-3 shrink-0" />
                  <span>{isKo ? '외부 콘솔 tracert 열기' : 'Open external tracert console'}</span>
                </button>
              </div>
            )}
          </>
        )}

        {!selectedNode && selectedEdge && (
          <>
            <div className={`pb-3 border-b ${dividerCls} space-y-2`}>
              <div className="font-semibold text-[11.5px]">
                {isKo ? '연결 속성' : 'Link Attributes'}
              </div>
              <dl className="grid grid-cols-[96px_1fr] gap-y-1.5 gap-x-2 text-[11.5px]">
                <dt className={mutedCls}>{isKo ? '관계 유형' : 'Relation'}</dt>
                <dd className="font-medium">{getEdgeRelationLabel(selectedEdge.relation, isKo)}</dd>

                <dt className={mutedCls}>{isKo ? '추론 근거' : 'Origin'}</dt>
                <dd className="font-medium">{getOriginLabel(selectedEdge.linkOrigin, isKo)}</dd>

                {(selectedEdge.localPort || selectedEdge.remotePort || selectedEdge.switchPort) && (
                  <>
                    <dt className={mutedCls}>{isKo ? '포트 매핑' : 'Ports'}</dt>
                    <dd className="font-mono tabular-nums text-cyan-500 font-semibold">
                      {selectedEdge.localPort && selectedEdge.remotePort
                        ? `${selectedEdge.localPort} ↔ ${selectedEdge.remotePort}`
                        : selectedEdge.switchPort || selectedEdge.localPort || selectedEdge.remotePort}
                    </dd>
                  </>
                )}

                {selectedEdge.vlanId && (
                  <>
                    <dt className={mutedCls}>VLAN</dt>
                    <dd className="font-mono tabular-nums">VLAN {selectedEdge.vlanId}</dd>
                  </>
                )}

                {selectedEdge.speedMbps && (
                  <>
                    <dt className={mutedCls}>{isKo ? '링크 속도' : 'Speed'}</dt>
                    <dd className="font-mono tabular-nums">{selectedEdge.speedMbps} Mbps</dd>
                  </>
                )}

                {typeof (selectedEdge.latencyMs ?? edgeToNode?.latencyMs) === 'number' && (
                  <>
                    <dt className={mutedCls}>{isKo ? '대상 응답' : 'Target RTT'}</dt>
                    <dd className="font-mono tabular-nums flex items-center gap-1">
                      <Activity className="w-3 h-3 text-emerald-500 shrink-0" />
                      <span>{selectedEdge.latencyMs ?? edgeToNode?.latencyMs}ms</span>
                    </dd>
                  </>
                )}

                {edgeTraffic && (
                  <>
                    <dt className={mutedCls}>{isKo ? '실시간 트래픽' : 'Throughput'}</dt>
                    <dd
                      className={`font-mono tabular-nums font-semibold ${
                        edgeTraffic.level === 'critical'
                          ? 'text-rose-500'
                          : edgeTraffic.level === 'warn'
                          ? 'text-amber-500'
                          : 'text-emerald-500'
                      }`}
                    >
                      ↓ {formatBitrateBps(edgeTraffic.rxBps)} / ↑ {formatBitrateBps(edgeTraffic.txBps)}
                    </dd>

                    <dt className={mutedCls}>{isKo ? '포트 점유율' : 'Utilization'}</dt>
                    <dd className="font-mono tabular-nums">
                      {edgeTraffic.utilizationPct !== null
                        ? `${edgeTraffic.utilizationPct.toFixed(1)}%`
                        : '—'}
                      <span className={`ml-1.5 text-[10.5px] uppercase font-bold ${
                        edgeTraffic.level === 'critical'
                          ? 'text-rose-500'
                          : edgeTraffic.level === 'warn'
                          ? 'text-amber-500'
                          : 'text-emerald-500'
                      }`}>
                        ({edgeTraffic.level === 'critical'
                          ? isKo ? '과부하' : 'CRIT'
                          : edgeTraffic.level === 'warn'
                          ? isKo ? '주의' : 'WARN'
                          : isKo ? '정상' : 'OK'})
                      </span>
                    </dd>
                  </>
                )}

                {edgeHealthOverlay && (
                  <>
                    {edgeHealthOverlay.vlanIds.length > 0 && (
                      <>
                        <dt className={mutedCls}>{isKo ? '포함 VLAN' : 'Port VLANs'}</dt>
                        <dd className="font-mono tabular-nums">
                          {edgeHealthOverlay.vlanIds.map((v) => `V${v}`).join(', ')}
                        </dd>
                      </>
                    )}
                    {(edgeHealthOverlay.poeStatus || edgeHealthOverlay.poePowerMw) && (
                      <>
                        <dt className={mutedCls}>PoE</dt>
                        <dd
                          className={`font-mono tabular-nums font-semibold ${
                            edgeHealthOverlay.hasPoeFault
                              ? 'text-rose-500'
                              : (edgeHealthOverlay.poePowerMw ?? 0) > 0
                              ? 'text-amber-500'
                              : mutedCls
                          }`}
                        >
                          {edgeHealthOverlay.poeStatus || 'PoE'}
                          {edgeHealthOverlay.poePowerMw ? ` · ${(edgeHealthOverlay.poePowerMw / 1000).toFixed(1)}W` : ''}
                        </dd>
                      </>
                    )}
                    {(edgeHealthOverlay.fcsErrors > 0 ||
                      edgeHealthOverlay.errorSum > 0 ||
                      edgeHealthOverlay.errorDelta > 0 ||
                      edgeHealthOverlay.discardDelta > 0) && (
                      <>
                        <dt className={mutedCls}>{isKo ? 'CRC·오류' : 'CRC / Err'}</dt>
                        <dd
                          className={`font-mono tabular-nums font-semibold ${
                            edgeHealthOverlay.errorLevel === 'critical'
                              ? 'text-rose-500'
                              : edgeHealthOverlay.errorLevel === 'warn' || edgeHealthOverlay.fcsErrors > 0
                              ? 'text-amber-500'
                              : ''
                          }`}
                        >
                          CRC {edgeHealthOverlay.fcsErrors} · Err {edgeHealthOverlay.errorSum}
                          {edgeHealthOverlay.errorDelta > 0 || edgeHealthOverlay.discardDelta > 0
                            ? ` (Δ +${edgeHealthOverlay.errorDelta} err / +${edgeHealthOverlay.discardDelta} drop)`
                            : ''}
                        </dd>
                      </>
                    )}
                    {(edgeHealthOverlay.flapCount > 0 || edgeHealthOverlay.macMoveCount > 0) && (
                      <>
                        <dt className={mutedCls}>{isKo ? '이상 징후' : 'Anomalies'}</dt>
                        <dd className="font-mono tabular-nums font-semibold text-amber-500">
                          {edgeHealthOverlay.flapCount > 0 ? `FLAP ${edgeHealthOverlay.flapCount}` : ''}
                          {edgeHealthOverlay.flapCount > 0 && edgeHealthOverlay.macMoveCount > 0 ? ' · ' : ''}
                          {edgeHealthOverlay.macMoveCount > 0 ? `MAC MOVE ${edgeHealthOverlay.macMoveCount}` : ''}
                        </dd>
                      </>
                    )}
                    {(() => {
                      const eLbl = getPortLabelForPort(portLabels, edgeHealthOverlay.switchIp, edgeHealthOverlay.portName);
                      if (!eLbl) return null;
                      return (
                        <>
                          <dt className={mutedCls}>{isKo ? '패치 라벨' : 'Patch Label'}</dt>
                          <dd className="text-sky-500 font-semibold truncate inline-flex items-center gap-1">
                            <Tag className="w-3 h-3 shrink-0" />
                            <span className="truncate">{formatPortLabelCompact(eLbl)}</span>
                          </dd>
                        </>
                      );
                    })()}
                  </>
                )}
              </dl>

              {edgeHealthOverlay && (onToggleQuarantine || onRediagnoseTarget || onCaptureSnapshot) && (
                <div className={`mt-2.5 pt-2.5 border-t ${dividerCls} flex flex-wrap items-center gap-1.5`}>
                  {onToggleQuarantine && (
                    <button
                      type="button"
                      onClick={() =>
                        onToggleQuarantine({
                          kind: 'port',
                          ip: edgeHealthOverlay.switchIp,
                          portName: edgeHealthOverlay.portName,
                          reason: edgeHealthOverlay.badgeText || edgeHealthOverlay.severity,
                        })
                      }
                      className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                        isPortQuarantined(quarantineMap, edgeHealthOverlay.switchIp, edgeHealthOverlay.portName)
                          ? isLight
                            ? 'bg-violet-100 border-violet-400 text-violet-800'
                            : 'bg-violet-500/20 border-violet-500/45 text-violet-200'
                          : `${dividerCls} ${hoverRowCls}`
                      }`}
                    >
                      {isPortQuarantined(quarantineMap, edgeHealthOverlay.switchIp, edgeHealthOverlay.portName)
                        ? `${isKo ? '포트 감시 해제' : 'Remove Watch'} (${formatQuarantineRemaining(
                            getQuarantineRecordForPort(quarantineMap, edgeHealthOverlay.switchIp, edgeHealthOverlay.portName)?.expiresAtMs,
                            isKo
                          )})`
                        : isKo ? '포트 감시 태그' : 'Watch Port'}
                    </button>
                  )}
                  {onRediagnoseTarget && (
                    <button
                      type="button"
                      onClick={() => onRediagnoseTarget(edgeHealthOverlay.switchIp)}
                      className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer ${dividerCls} ${hoverRowCls}`}
                    >
                      {isKo ? '허브 재진단' : 'Re-diag Hub'}
                    </button>
                  )}
                  {onCaptureSnapshot && (
                    <button
                      type="button"
                      onClick={() => onCaptureSnapshot(edgeHealthOverlay.switchIp)}
                      className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer ${dividerCls} ${hoverRowCls}`}
                    >
                      {isKo ? '스냅샷' : 'Snapshot'}
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-[11.5px]">
                {isKo ? '양 끝단 노드 이동' : 'Endpoint Nodes'}
              </div>
              {[
                { label: isKo ? '상위(From)' : 'From', node: edgeFromNode, ip: selectedEdge.fromIp },
                { label: isKo ? '하위(To)' : 'To', node: edgeToNode, ip: selectedEdge.toIp },
              ].map((item) => (
                <button
                  key={item.ip}
                  type="button"
                  onClick={() => onFocusNode(item.ip)}
                  className={`w-full p-2.5 rounded-lg border flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${dividerCls} ${hoverRowCls}`}
                >
                  <div className="min-w-0">
                    <div className={`text-[10px] font-medium ${mutedCls}`}>{item.label}</div>
                    <div className="font-mono tabular-nums text-xs font-bold truncate">
                      {item.ip}
                    </div>
                    {item.node?.label && (
                      <div className={`text-[11px] truncate ${mutedCls}`}>{item.node.label}</div>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 opacity-50 shrink-0" />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
