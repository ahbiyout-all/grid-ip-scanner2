import React from 'react';
import {
  Activity,
  AlertTriangle,
  BoxSelect,
  Cable,
  Clock,
  GitFork,
  Key,
  LayoutGrid,
  Lock,
  Maximize2,
  Minimize2,
  Network,
  RefreshCw,
  Save,
  Stethoscope,
  X,
  Zap,
} from 'lucide-react';
import type {
  L2NeighborProbeResponse,
  LocalAttachmentInfo,
  NetworkConfig,
  ScanResult,
  SnmpL2MappingResult,
  TopologyNode,
  ResolvedFeatureGates,
} from '../../types';
import type { TopologyFilterMode } from '../../services/topologyLayoutEngine';
import { resolvePlatformCapabilities } from '../../services/platformCapabilities';
import {
  TOPOLOGY_EDGE_HEALTH_FILTER_PRESETS,
  type TopologyEdgeHealthCounts,
  type TopologyEdgeHealthFilterPreset,
} from '../../services/topologyEdgeHealthFilter';
import type { UnmanagedHubModalPreset } from '../UnmanagedHubModal';

export interface TopologyFilterOptionItem {
  id: TopologyFilterMode;
  labelKo: string;
  labelEn: string;
  count: number;
}

interface TopologyMobileOverflowSheetProps {
  showMobileToolbar: boolean;
  setShowMobileToolbar: React.Dispatch<React.SetStateAction<boolean>>;
  surfaceCls: string;
  isKo: boolean;
  isLight: boolean;
  filterOptions: TopologyFilterOptionItem[];
  filterMode: TopologyFilterMode;
  setFilterMode: (mode: TopologyFilterMode) => void;
  vlanFilter: number | 'all';
  setVlanFilter: (vlan: number | 'all') => void;
  availableVlans: number[];
  vlanDeviceCounts: Record<number, number>;
  faultHighlightEnabled: boolean;
  setFaultHighlightEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  faultNodeCount: number;
  criticalNodeCount: number;
  heatmapEnabled: boolean;
  setHeatmapEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  trafficOverlayEnabled: boolean;
  setTrafficOverlayEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  healthOverlayEnabled: boolean;
  setHealthOverlayEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  replayOpen: boolean;
  setReplayOpen: React.Dispatch<React.SetStateAction<boolean>>;
  replayFramesLength: number;
  replayIndex: number;
  setReplayIndex: (index: number) => void;
  setReplayPlaying: (playing: boolean) => void;
  setShowFieldDiagnostics: (open: boolean) => void;
  marqueeMode: boolean;
  setMarqueeMode: React.Dispatch<React.SetStateAction<boolean>>;
  edgeHealthFilter: TopologyEdgeHealthFilterPreset;
  edgeHealthFilterCounts: TopologyEdgeHealthCounts;
  onSelectEdgeHealthFilter: (preset: TopologyEdgeHealthFilterPreset) => void;
  hasPersistableState: boolean;
  onSaveLayoutExplicit: () => void;
  onExportSvg: () => void;
  onExportPng: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onOpenSnmpConfig?: (targetIp?: string) => void;
  onOpenHubPanel?: (switchIp?: string, portName?: string) => void;
  inspectedNode: TopologyNode | null;
  snmpL2Map?: SnmpL2MappingResult | null;
  featureGates: ResolvedFeatureGates;
  config: NetworkConfig;
  onRequirePro: (
    featureId: 'topologySecurityPro' | 'snmpL2Mapping' | 'batchOpsQueue',
    context?: string
  ) => void;
  onOpenUnmanagedHubFinder: (preset?: UnmanagedHubModalPreset) => void;
  onRunNativeGuard: () => void;
  isAnalyzingNative: boolean;
  isExpandedFullScreen: boolean;
  onToggleExpandedFullScreen: () => void;
}

export const TopologyMobileOverflowSheet: React.FC<TopologyMobileOverflowSheetProps> = ({
  showMobileToolbar,
  setShowMobileToolbar,
  surfaceCls,
  isKo,
  isLight,
  filterOptions,
  filterMode,
  setFilterMode,
  vlanFilter,
  setVlanFilter,
  availableVlans,
  vlanDeviceCounts,
  faultHighlightEnabled,
  setFaultHighlightEnabled,
  faultNodeCount,
  criticalNodeCount,
  heatmapEnabled,
  setHeatmapEnabled,
  trafficOverlayEnabled,
  setTrafficOverlayEnabled,
  healthOverlayEnabled,
  setHealthOverlayEnabled,
  replayOpen,
  setReplayOpen,
  replayFramesLength,
  replayIndex,
  setReplayIndex,
  setReplayPlaying,
  setShowFieldDiagnostics,
  marqueeMode,
  setMarqueeMode,
  edgeHealthFilter,
  edgeHealthFilterCounts,
  onSelectEdgeHealthFilter,
  hasPersistableState,
  onSaveLayoutExplicit,
  onExportSvg,
  onExportPng,
  onExportCsv,
  onExportJson,
  onOpenSnmpConfig,
  onOpenHubPanel,
  inspectedNode,
  snmpL2Map,
  featureGates,
  config,
  onRequirePro,
  onOpenUnmanagedHubFinder,
  onRunNativeGuard,
  isAnalyzingNative,
  isExpandedFullScreen,
  onToggleExpandedFullScreen,
}) => {
  if (!showMobileToolbar) return null;

  return (
    <div
      data-topology-ui="true"
      className={`md:hidden p-2.5 rounded-lg border flex flex-col gap-2 shrink-0 ${surfaceCls}`}
    >
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {filterOptions.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setFilterMode(opt.id)}
            className={`px-2.5 py-1.5 rounded text-[11px] font-mono tabular-nums font-bold whitespace-nowrap shrink-0 cursor-pointer ${
              filterMode === opt.id ? 'bg-sky-600 text-white' : 'border border-current/15 opacity-80'
            }`}
          >
            {isKo ? opt.labelKo : opt.labelEn} ({opt.count})
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <select
          data-testid="topology-vlan-filter-mobile"
          aria-label={isKo ? 'VLAN ID별 활성 장치 필터' : 'Filter active devices by VLAN ID'}
          value={vlanFilter === 'all' ? 'all' : String(vlanFilter)}
          disabled={availableVlans.length === 0}
          onChange={(e) => {
            const v = e.target.value;
            setVlanFilter(v === 'all' ? 'all' : Number(v));
          }}
          className={`w-full px-2.5 py-1.5 rounded-md border text-[11px] font-mono font-semibold disabled:opacity-55 ${
            vlanFilter !== 'all'
              ? 'bg-sky-600 border-sky-500 text-white'
              : isLight
              ? 'bg-white border-slate-300 text-slate-900'
              : 'bg-slate-900 border-slate-700 text-slate-100'
          }`}
        >
          <option value="all">
            {availableVlans.length === 0
              ? isKo
                ? 'VLAN 필터: 전체 (감지된 VLAN 없음)'
                : 'VLAN Filter: All (No VLANs detected)'
              : isKo
              ? `VLAN 필터: 전체 (${availableVlans.length})`
              : `VLAN Filter: All (${availableVlans.length})`}
          </option>
          {availableVlans.map((vid) => (
            <option key={vid} value={vid}>
              {`VLAN ${vid}${vlanDeviceCounts[vid] ? ` (${vlanDeviceCounts[vid]})` : ''}`}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={() => setFaultHighlightEnabled((v) => !v)}
          className={`px-2.5 py-1.5 rounded-md border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
            faultHighlightEnabled
              ? criticalNodeCount > 0
                ? 'bg-rose-600 border-rose-500 text-white'
                : 'bg-amber-500 border-amber-400 text-slate-950'
              : 'border-current/20'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>
            {isKo ? '장애 경로' : 'Fault Path'}
            {faultNodeCount > 0 ? ` (${faultNodeCount})` : ''}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setHeatmapEnabled((v) => !v)}
          className={`px-2.5 py-1.5 rounded-md border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
            heatmapEnabled ? 'bg-emerald-600 border-emerald-500 text-white' : 'border-current/20'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>{isKo ? 'RTT 히트맵' : 'RTT Heatmap'}</span>
        </button>
        <button
          type="button"
          data-testid="topology-traffic-overlay-mobile"
          aria-pressed={trafficOverlayEnabled}
          onClick={() => setTrafficOverlayEnabled((v) => !v)}
          className={`px-2.5 py-1.5 rounded-md border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
            trafficOverlayEnabled ? 'bg-cyan-600 border-cyan-500 text-white' : 'border-current/20'
          }`}
        >
          <Cable className="w-3.5 h-3.5" />
          <span>{isKo ? '대역폭' : 'Traffic'}</span>
        </button>
        <button
          type="button"
          data-testid="topology-health-overlay-mobile"
          aria-pressed={healthOverlayEnabled}
          onClick={() => setHealthOverlayEnabled((v) => !v)}
          className={`px-2.5 py-1.5 rounded-md border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
            healthOverlayEnabled ? 'bg-amber-600 border-amber-500 text-white' : 'border-current/20'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span>PoE·CRC</span>
        </button>
        <button
          type="button"
          data-testid="topology-replay-mobile"
          aria-pressed={replayOpen}
          onClick={() => {
            setShowMobileToolbar(false);
            setReplayOpen((prev) => {
              const next = !prev;
              if (next && replayFramesLength > 0 && replayIndex < 0) {
                setReplayIndex(replayFramesLength - 1);
              }
              if (!next) {
                setReplayPlaying(false);
              }
              return next;
            });
          }}
          className={`px-2.5 py-1.5 rounded-md border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
            replayOpen ? 'bg-violet-600 border-violet-500 text-white' : 'border-current/20'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>{isKo ? '타임라인' : 'Replay'}</span>
        </button>
        <button
          type="button"
          data-testid="open-field-diagnostics-mobile"
          onClick={() => {
            setShowMobileToolbar(false);
            setShowFieldDiagnostics(true);
          }}
          className="px-2.5 py-1.5 rounded-md border border-sky-500/40 text-sky-500 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
        >
          <Stethoscope className="w-3.5 h-3.5" />
          <span>{isKo ? '현장 진단' : 'AutoTest'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMarqueeMode((v) => !v);
            setShowMobileToolbar(false);
          }}
          className={`px-2.5 py-1.5 rounded-md border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
            marqueeMode ? 'bg-amber-500 border-amber-400 text-slate-950' : 'border-current/20'
          }`}
        >
          <BoxSelect className="w-3.5 h-3.5" />
          <span>{isKo ? '영역 선택' : 'Select'}</span>
        </button>
        <div
          data-testid="topology-edge-health-filter-mobile"
          role="group"
          aria-label={
            isKo
              ? '링크 상태별 활성 엣지 빠른 필터'
              : 'Filter active topology edges by link health status'
          }
          className="flex flex-wrap items-center rounded-md border border-current/20 overflow-hidden"
        >
          <span className="px-2 py-1.5 text-[10.5px] font-bold opacity-75 flex items-center gap-1 border-r border-current/15">
            <Activity className="w-3 h-3 shrink-0" />
            <span>{isKo ? '링크' : 'Link'}</span>
          </span>
          {TOPOLOGY_EDGE_HEALTH_FILTER_PRESETS.map((preset) => {
            const active = edgeHealthFilter === preset.id;
            const count =
              preset.id === 'all'
                ? edgeHealthFilterCounts.totalActive
                : preset.id === 'healthy'
                ? edgeHealthFilterCounts.healthy
                : preset.id === 'poe'
                ? edgeHealthFilterCounts.poe
                : preset.id === 'warn'
                ? edgeHealthFilterCounts.warn
                : edgeHealthFilterCounts.critical;
            const dotColor =
              active && (preset.id === 'poe' || preset.id === 'warn')
                ? '#0f172a'
                : active
                ? '#ffffff'
                : preset.swatch;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectEdgeHealthFilter(preset.id)}
                className={`px-2 py-1.5 text-[10.5px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer border-r last:border-r-0 border-current/15 ${
                  active ? preset.activeBgClass : 'opacity-80'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: dotColor }}
                  aria-hidden="true"
                />
                <span>{isKo ? preset.shortKo : preset.shortEn}</span>
                <span className="font-mono tabular-nums text-[10px] opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={!hasPersistableState}
          onClick={onSaveLayoutExplicit}
          className="px-2.5 py-1.5 rounded-md border border-current/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{isKo ? '배치 저장' : 'Save'}</span>
        </button>
        <button
          type="button"
          onClick={onExportSvg}
          className="px-2.5 py-1.5 rounded-md border border-current/20 text-[11px] font-bold cursor-pointer"
        >
          SVG
        </button>
        <button
          type="button"
          onClick={onExportPng}
          className="px-2.5 py-1.5 rounded-md border border-current/20 text-[11px] font-bold cursor-pointer"
        >
          PNG
        </button>
        <button
          type="button"
          onClick={onExportCsv}
          className="px-2.5 py-1.5 rounded-md border border-current/20 text-[11px] font-bold cursor-pointer"
        >
          CSV
        </button>
        <button
          type="button"
          onClick={onExportJson}
          className="px-2.5 py-1.5 rounded-md border border-current/20 text-[11px] font-bold cursor-pointer"
        >
          JSON
        </button>
        {onOpenSnmpConfig && (
          <button
            type="button"
            onClick={() => {
              if (!featureGates.snmpL2Mapping) {
                onRequirePro('snmpL2Mapping', `${config.subnet}.0/24`);
                return;
              }
              onOpenSnmpConfig();
            }}
            className="px-2.5 py-1.5 rounded-md border border-cyan-500/40 text-cyan-500 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            {featureGates.snmpL2Mapping ? (
              <Cable className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3 h-3" />
            )}
            <span>{isKo ? 'L2/L3 설정' : 'L2/L3 Config'}</span>
          </button>
        )}
        {onOpenHubPanel && featureGates.snmpL2Mapping && (
          <button
            type="button"
            onClick={() => {
              setShowMobileToolbar(false);
              onOpenHubPanel(
                (inspectedNode?.isSwitch ? inspectedNode.ip : inspectedNode?.switchIp) ||
                  snmpL2Map?.switches?.[0]?.switchIp
              );
            }}
            className="px-2.5 py-1.5 rounded-md border border-current/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-cyan-500" />
            <span>{isKo ? '허브 포트' : 'Hub Ports'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setShowMobileToolbar(false);
            onOpenUnmanagedHubFinder();
          }}
          className="px-2.5 py-1.5 rounded-md border border-amber-500/40 text-amber-500 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <GitFork className="w-3.5 h-3.5" />
          <span>{isKo ? '허브 탐색' : 'Find Hubs'}</span>
        </button>
        <button
          type="button"
          onClick={onRunNativeGuard}
          className="px-2.5 py-1.5 rounded-md bg-sky-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
        >
          {featureGates.topologySecurityPro ? (
            <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzingNative ? 'animate-spin' : ''}`} />
          ) : (
            <Lock className="w-3 h-3" />
          )}
          <span>{isKo ? '보안 분석' : 'Security Sync'}</span>
        </button>
        <button
          type="button"
          data-testid="mobile-topology-fullscreen-toggle"
          onClick={() => {
            setShowMobileToolbar(false);
            onToggleExpandedFullScreen();
          }}
          className={`px-2.5 py-1.5 rounded-md border text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
            isExpandedFullScreen ? 'bg-sky-600 border-sky-500 text-white' : 'border-current/20'
          }`}
        >
          {isExpandedFullScreen ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
          <span>
            {isExpandedFullScreen
              ? isKo
                ? '화면 복귀'
                : 'Exit Full'
              : isKo
              ? '전체 화면'
              : 'Full Screen'}
          </span>
        </button>
      </div>
    </div>
  );
};

interface TopologyL2CaptureBannerProps {
  snmpL2Map?: SnmpL2MappingResult | null;
  results: Record<string, ScanResult>;
  localAttachment?: LocalAttachmentInfo | null;
  l2Probe?: L2NeighborProbeResponse | null;
  isAutoPollingSnmp: boolean;
  dismissedDiagBanner: boolean;
  setDismissedDiagBanner: (v: boolean) => void;
  isKo: boolean;
  isLight: boolean;
  surfaceCls: string;
  mutedCls: string;
  isAdmin: boolean;
  isElevating: boolean;
  onElevateAdmin?: () => void;
  onProbeL2Neighbors?: (live?: boolean, showFeedback?: boolean, durationMs?: number) => Promise<void> | void;
  isProbingL2: boolean;
  l2FocusRemainingSec: number;
  onOpenSnmpConfig?: (targetIp?: string) => void;
  featureGates: ResolvedFeatureGates;
  onRequirePro: (
    featureId: 'topologySecurityPro' | 'snmpL2Mapping' | 'batchOpsQueue',
    context?: string
  ) => void;
}

export const TopologyL2CaptureBanner: React.FC<TopologyL2CaptureBannerProps> = ({
  snmpL2Map,
  results,
  localAttachment,
  l2Probe,
  isAutoPollingSnmp,
  dismissedDiagBanner,
  setDismissedDiagBanner,
  isKo,
  isLight,
  surfaceCls,
  mutedCls,
  isAdmin,
  isElevating,
  onElevateAdmin,
  onProbeL2Neighbors,
  isProbingL2,
  l2FocusRemainingSec,
  onOpenSnmpConfig,
  featureGates,
  onRequirePro,
}) => {
  const polledSwitchSet = new Set((snmpL2Map?.switches || []).map((sw) => sw.switchIp));
  const authReqSwitches = Object.values(results).filter(
    (r) =>
      r.status === 'active' &&
      r.device?.snmpAuthStatus === 'auth_required' &&
      !polledSwitchSet.has(r.ip)
  );
  const l2DiagIssue =
    resolvePlatformCapabilities().supportsL2PassiveCapture &&
    !localAttachment &&
    (l2Probe?.status === 'permission_required' ||
      l2Probe?.status === 'pktmon_busy' ||
      l2Probe?.status === 'no_frames' ||
      l2Probe?.status === 'npcap_required');
  const showSnmpAuthNotice = authReqSwitches.length > 0;
  const showBanner =
    isAutoPollingSnmp || (!dismissedDiagBanner && (l2DiagIssue || showSnmpAuthNotice));
  if (!showBanner) return null;

  let statusText = '';
  if (isAutoPollingSnmp) {
    statusText = isKo
      ? 'Pro 자동 SNMP L2/FDB 스위치 수집 진행 중...'
      : 'Pro Auto-SNMP switch L2/FDB discovery running...';
  } else if (l2Probe?.status === 'permission_required') {
    statusText = isKo
      ? 'Npcap 미설치 PC · 내장 Windows L2(LLDP/CDP) 커널 캡처를 켜려면 관리자 권한 실행이 필요합니다'
      : 'Npcap absent · Administrator elevation required to enable built-in Windows PktMon L2 capture';
  } else if (l2Probe?.status === 'pktmon_busy') {
    statusText = isKo
      ? '다른 네트워크 도구가 Windows PktMon 세션을 점유 중입니다'
      : 'Another tool is currently using Windows PktMon';
  } else if (showSnmpAuthNotice) {
    statusText = isKo
      ? `UDP 161 SNMP 응답 스위치 ${authReqSwitches.length}대(${authReqSwitches[0].ip}) 감지 · 자격증명 입력 필요`
      : `Detected ${authReqSwitches.length} UDP 161 SNMP switch(es) (${authReqSwitches[0].ip}) · Credentials required`;
  } else {
    statusText = isKo
      ? 'LLDP·CDP 프레임 미수신 · 30초 집중 청취 또는 비관리형(더미) 허브 경유 환경을 확인하세요'
      : 'No LLDP/CDP frames seen · Try 30s focused listen or check for an unmanaged hub';
  }

  return (
    <div
      data-topology-ui="true"
      className={`px-3 py-1.5 rounded-lg border flex items-center justify-between gap-2 flex-wrap shrink-0 text-[11px] ${surfaceCls}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {isAutoPollingSnmp ? (
          <RefreshCw className="w-3.5 h-3.5 text-cyan-500 animate-spin shrink-0" />
        ) : (
          <Cable
            className={`w-3.5 h-3.5 shrink-0 ${
              l2Probe?.status === 'permission_required' || showSnmpAuthNotice
                ? 'text-amber-500'
                : 'text-cyan-500'
            }`}
          />
        )}
        <span className="font-medium truncate">{statusText}</span>
        {showSnmpAuthNotice &&
          (l2Probe?.status === 'permission_required' || l2Probe?.status === 'no_frames') && (
            <span className={`hidden lg:inline font-mono tabular-nums shrink-0 ${mutedCls}`}>
              · SNMP {authReqSwitches.length}
            </span>
          )}
      </div>
      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
        {!isAdmin && onElevateAdmin && l2DiagIssue && (
          <button
            type="button"
            disabled={isElevating}
            onClick={onElevateAdmin}
            className={`px-2.5 py-1 rounded border text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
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
                ? '관리자 권한으로 L2 켜기'
                : 'Elevate L2'}
            </span>
          </button>
        )}
        {onProbeL2Neighbors && !localAttachment && (
          <button
            type="button"
            disabled={isProbingL2}
            onClick={() => void onProbeL2Neighbors(true, true, 30000)}
            className="px-2.5 py-1 rounded border border-cyan-500/40 hover:bg-cyan-500/15 text-cyan-500 text-[11px] font-mono tabular-nums font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Clock className="w-3 h-3 shrink-0" />
            <span>
              {l2FocusRemainingSec > 0
                ? `${l2FocusRemainingSec}s`
                : isKo
                ? '30초 집중 청취'
                : '30s Listen'}
            </span>
          </button>
        )}
        {showSnmpAuthNotice && onOpenSnmpConfig && (
          <button
            type="button"
            onClick={() => {
              if (!featureGates.snmpL2Mapping) {
                onRequirePro('snmpL2Mapping', authReqSwitches[0].ip);
                return;
              }
              onOpenSnmpConfig(authReqSwitches[0].ip);
            }}
            className="px-2.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Network className="w-3 h-3 shrink-0" />
            <span>{isKo ? 'SNMP 자격증명 입력' : 'Enter SNMP Creds'}</span>
          </button>
        )}
        {!isAutoPollingSnmp && (
          <button
            type="button"
            onClick={() => setDismissedDiagBanner(true)}
            className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
