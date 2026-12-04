import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Box,
  Cable,
  ChevronRight,
  GitFork,
  Lock,
  Monitor,
  Network,
  RefreshCw,
  Route,
  Router,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import {
  RemoteActionType,
  ResolvedFeatureGates,
  TopologyEdge,
  TopologyEdgeRelation,
  TopologyLinkOrigin,
  TopologyNode,
  TopologyNodeTier,
  TopologyRiskState,
} from '../types';
import {
  getLatencyHeatStyle,
  TopologyPathTrace,
  TopologyTheme,
} from '../services/topologyLayoutEngine';

interface TopologyInspectorPanelProps {
  selectedNode: TopologyNode | null;
  selectedEdge: TopologyEdge | null;
  edgeFromNode: TopologyNode | null;
  edgeToNode: TopologyNode | null;
  pathTrace: TopologyPathTrace | null;
  nodeByIp: Map<string, TopologyNode>;
  featureGates: ResolvedFeatureGates;
  isAnalyzingNative: boolean;
  isExecutingAction: boolean;
  theme: TopologyTheme;
  lang: 'ko' | 'en';
  onClose: () => void;
  onFocusNode: (ip: string) => void;
  onOpenDeviceProfile: (ip: string) => void;
  onExecuteRemoteAction: (ip: string, action: RemoteActionType, port?: number) => void;
  onRunNativeGuard: () => void;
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
    case 'snmp_fdb':
      return isKo ? 'SNMP FDB 물리 포트' : 'SNMP FDB Physical Port';
    case 'vm_host':
      return isKo ? '호스트 ↔ 가상화 NIC' : 'Host ↔ Virtual NIC';
    case 'l3_hop':
      return isKo ? 'L3 세그먼트 라우터 홉' : 'L3 Segment Router Hop';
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

function renderNodeTierIcon(tier: TopologyNodeTier, isSwitch?: boolean) {
  if (tier === 'gateway') return <Router className="w-4 h-4 text-emerald-500 shrink-0" />;
  if (isSwitch) return <Network className="w-4 h-4 text-cyan-500 shrink-0" />;
  if (tier === 'infra') return <Server className="w-4 h-4 text-sky-500 shrink-0" />;
  if (tier === 'vm') return <Box className="w-4 h-4 text-indigo-400 shrink-0" />;
  return <Monitor className="w-4 h-4 text-sky-500 shrink-0" />;
}

export const TopologyInspectorPanel: React.FC<TopologyInspectorPanelProps> = ({
  selectedNode,
  selectedEdge,
  edgeFromNode,
  edgeToNode,
  pathTrace,
  featureGates,
  isAnalyzingNative,
  isExecutingAction,
  theme,
  lang,
  onClose,
  onFocusNode,
  onOpenDeviceProfile,
  onExecuteRemoteAction,
  onRunNativeGuard,
}) => {
  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';

  if (!selectedNode && !selectedEdge) return null;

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
      ? 'text-[#7c6244]'
      : theme === 'white'
      ? 'text-slate-500'
      : 'text-slate-400';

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
              {renderNodeTierIcon(selectedNode.tier, selectedNode.isSwitch)}
              <span className="font-mono tabular-nums font-bold text-sm truncate">
                {selectedNode.ip}
              </span>
              {selectedNode.hopDepth !== undefined && (
                <span className={`font-mono tabular-nums text-[11px] shrink-0 ${mutedCls}`}>
                  · Hop {selectedNode.hopDepth}
                </span>
              )}
            </div>
            <div className="text-[13px] font-semibold truncate mt-0.5">{selectedNode.label}</div>
            <div className="flex items-center gap-1.5 mt-1 text-[11px] font-medium">
              {getRiskLabel(selectedNode.riskState, isKo).icon}
              <span className={getRiskLabel(selectedNode.riskState, isKo).cls}>
                {getRiskLabel(selectedNode.riskState, isKo).text}
              </span>
              {typeof selectedNode.latencyMs === 'number' && selectedNode.latencyMs >= 0 && (
                <>
                  <span aria-hidden="true" className={mutedCls}>·</span>
                  <span
                    className="font-mono tabular-nums font-semibold"
                    style={{ color: getLatencyHeatStyle(selectedNode.latencyMs, isLight).color }}
                  >
                    {selectedNode.latencyMs}ms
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
        ) : null}

        <button
          type="button"
          onClick={onClose}
          className={`p-1.5 rounded-md cursor-pointer shrink-0 transition-colors ${hoverRowCls}`}
          title={isKo ? '인스펙터 닫기' : 'Close Inspector'}
          aria-label={isKo ? '인스펙터 닫기' : 'Close Inspector'}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4 text-xs">
        {selectedNode && (
          <>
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

            {/* Node Telemetry Properties (Unboxed 2-column rows) */}
            <div className={`pb-3 border-b ${dividerCls} space-y-2`}>
              <div className="font-semibold text-[11.5px]">
                {isKo ? '식별 및 연결 정보' : 'Identity & Link'}
              </div>
              <dl className="grid grid-cols-[96px_1fr] gap-y-1.5 gap-x-2 text-[11.5px]">
                <dt className={mutedCls}>{isKo ? '계층 / 구분' : 'Tier'}</dt>
                <dd className="font-medium truncate">
                  {selectedNode.isSwitch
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

                {selectedNode.vendor && (
                  <>
                    <dt className={mutedCls}>{isKo ? '제조사' : 'Vendor'}</dt>
                    <dd className="truncate">{selectedNode.vendor}</dd>
                  </>
                )}

                {selectedNode.switchPort && (
                  <>
                    <dt className={mutedCls}>{isKo ? '물리 포트' : 'Switch Port'}</dt>
                    <dd className="font-mono tabular-nums text-cyan-500 font-semibold truncate flex items-center gap-1">
                      <Cable className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {selectedNode.switchName || selectedNode.switchIp} · {selectedNode.switchPort}
                        {selectedNode.vlanId ? ` · V${selectedNode.vlanId}` : ''}
                        {selectedNode.speedMbps ? ` · ${selectedNode.speedMbps}M` : ''}
                      </span>
                    </dd>
                  </>
                )}

                {selectedNode.openPorts && selectedNode.openPorts.length > 0 && (
                  <>
                    <dt className={mutedCls}>{isKo ? '열린 포트' : 'Open Ports'}</dt>
                    <dd className="font-mono tabular-nums break-words">
                      {selectedNode.openPorts.slice(0, 10).join(' · ')}
                      {selectedNode.openPorts.length > 10
                        ? ` (+${selectedNode.openPorts.length - 10})`
                        : ''}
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

            {/* Direct Diagnostic & Profile Actions */}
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
                  disabled={isExecutingAction}
                  onClick={() => onExecuteRemoteAction(selectedNode.ip, 'ping')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${dividerCls} ${hoverRowCls}`}
                >
                  <Terminal className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="whitespace-nowrap">{isKo ? '콘솔 핑' : 'Console Ping'}</span>
                </button>
                <button
                  type="button"
                  disabled={isExecutingAction}
                  onClick={() => onExecuteRemoteAction(selectedNode.ip, 'traceroute')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${dividerCls} ${hoverRowCls}`}
                >
                  <Route className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <span className="whitespace-nowrap">{isKo ? '경로 추적' : 'Traceroute'}</span>
                </button>
              </div>
            </div>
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
              </dl>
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
