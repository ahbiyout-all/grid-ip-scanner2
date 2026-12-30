import React, { Suspense } from 'react';
import {
  Activity,
  AlertTriangle,
  BellRing,
  Cable,
  Check,
  Clock,
  Copy,
  Cpu,
  Edit3,
  ExternalLink,
  Folder,
  Globe,
  Info,
  Key,
  Layers,
  Lock,
  Monitor,
  Power,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Tag,
  Terminal,
  Zap,
} from 'lucide-react';
import type {
  DeviceAlias,
  DeviceInfo,
  DiffItem,
  DiffStatus,
  LicenseInfo,
  LocalAttachmentInfo,
  PacketInspectionResult,
  PortScanResult,
  RemoteActionType,
  ResolvedFeatureGates,
  ScanResult,
  ScanSnapshot,
  SnmpL2MappingResult,
} from '../../types';
import { IpPortComboBar } from '../IpPortComboBar';
import type { ProLockedFeatureId } from '../ProFeatureLockedModal';
import { RttSparkline } from '../RttSparkline';
import { renderCategoryChipIcon, type AppThemeMode } from './GridCategoryAndDiffBars';
import { pickBestWebPorts } from '../../services/ipPortConnectUtils';
import { isConflictAlert, type ConflictInfo } from '../../services/conflictDetector';
import { classifyDeviceHybrid } from '../../services/ouiClassifier';
import {
  DEVICE_CATEGORY_METADATA,
  getCategoryPillThemeClasses,
  getDeviceCategoryMeta,
  resolveEffectiveDeviceCategory,
  type ConcreteDeviceCategoryFilterId,
} from '../../services/deviceCategoryFilterUtils';
import type { DeviceCategoryOverrideMap } from '../../services/deviceCategoryOverrideStore';
import { removeClassificationRule, type ClassificationRule } from '../../services/classificationRulesStore';
import {
  computeDeviceTelemetryStats,
  getSwitchPortDiagnosticForDevice,
  type DeviceLatencySample,
  type TelemetryWarningThresholds,
} from '../../services/deviceTelemetryUtils';
import type { TopologyFilterMode } from '../../services/topologyLayoutEngine';

const DeviceTimelineTab = React.lazy(() =>
  import('../DeviceTimelineTab').then((m) => ({ default: m.DeviceTimelineTab }))
);

export interface DeviceInspectorBodyProps {
  selectedIp: string;
  results: Record<string, ScanResult>;
  detectedConflicts: Map<string, ConflictInfo>;
  detectedIntruders: ScanResult[];
  softTrustedDevices: ScanResult[];
  viewMode: 'grid' | 'topology' | 'diff' | 'table';
  diffAnalysis: {
    diffMap: Record<string, DiffStatus>;
    items: DiffItem[];
  };
  baselineSnapshot: ScanSnapshot | null | undefined;
  diffBaselineColor: 'sky' | 'indigo' | 'teal' | 'slate';
  getDeviceAlias: (mac: string | undefined, ip: string) => DeviceAlias | undefined;
  theme: AppThemeMode;
  t: {
    textMuted: string;
    input: string;
  };
  lang: 'ko' | 'en';
  s: any;
  inspectorTab: 'profile' | 'timeline';
  onChangeInspectorTab: (tab: 'profile' | 'timeline') => void;
  licenseTier: LicenseInfo['tier'];
  featureGates: ResolvedFeatureGates;
  onRequirePro: (featureId: ProLockedFeatureId, context?: string) => void;
  vendorPriorityMode: 'auto' | 'real' | 'oui';
  onChangeVendorPriorityMode: (mode: 'auto' | 'real' | 'oui') => void;
  onOpenDiffStudioModal: () => void;
  onTrustDevice: (mac: string | undefined, ip: string) => void;
  onTrustAllCurrentDevices: () => void;
  categoryOverrides: DeviceCategoryOverrideMap;
  classificationRules: ClassificationRule[];
  onClassificationRulesChange: (rules: ClassificationRule[]) => void;
  onSetCategoryOverride: (
    mac: string | undefined,
    ip: string,
    category: ConcreteDeviceCategoryFilterId | null
  ) => void;
  deepProbingIp: string | null;
  onDeepProbeDevice: (ip: string) => void | Promise<void>;
  onCreateRuleFromDevice: (device: DeviceInfo, category: ConcreteDeviceCategoryFilterId) => void;
  onOpenClassificationRulesModal: () => void;
  showToast: (msg: string) => void;
  onSaveNickname: (mac: string | undefined, ip: string, customName?: string) => void;
  onDeleteNickname: (mac: string | undefined, ip: string) => void;
  copiedIp: string | null;
  onCopyIpAddress: (ip: string) => void;
  isEditingAlias: boolean;
  onChangeIsEditingAlias: (editing: boolean) => void;
  aliasNicknameInput: string;
  onChangeAliasNicknameInput: (val: string) => void;
  aliasNotesInput: string;
  onChangeAliasNotesInput: (val: string) => void;
  onRemoteAction: (ip: string, action: RemoteActionType, port?: number) => void;
  onOpenQuickConnectPort: (target: { ip: string; port: number }) => void;
  isSendingWol: boolean;
  onSendWakeOnLan: (mac: string | undefined, ip: string) => void;
  localIpInfo: { ip?: string } | null;
  localAttachment: LocalAttachmentInfo | null | undefined;
  snmpL2Map: SnmpL2MappingResult | null | undefined;
  telemetrySamplesByIp: Record<string, DeviceLatencySample[]>;
  telemetryThresholds: TelemetryWarningThresholds;
  onUpdateTelemetryThresholds: (patch: Partial<TelemetryWarningThresholds>) => void;
  onOpenHubPanel: (switchIp: string, portName?: string) => void;
  onFilterSwitchInGrid: (switchIp: string, portName?: string) => void;
  onFocusTopologyWithFilter: (ip: string, filterMode: TopologyFilterMode) => void;
  showAllClassificationReasons: boolean;
  onToggleShowAllClassificationReasons: () => void;
  onCopyVendorName: (vendorName: string) => void;
  showThresholdEditor: boolean;
  onToggleShowThresholdEditor: () => void;
  isRunningRttBurst: boolean;
  onRunDeviceRttBurst: (ip: string) => void | Promise<void>;
  isInspectingPacket: boolean;
  packetInspectMap: Record<string, PacketInspectionResult>;
  onRunPacketInspect: (ip: string, mac?: string) => void;
  isAuditingPorts: boolean;
  portAuditResult: PortScanResult | null;
  onRunDeepPortAudit: (ip: string) => void;
}

export const DeviceInspectorBody: React.FC<DeviceInspectorBodyProps> = ({
  selectedIp,
  results,
  detectedConflicts,
  detectedIntruders,
  softTrustedDevices,
  viewMode,
  diffAnalysis,
  baselineSnapshot,
  diffBaselineColor,
  getDeviceAlias,
  theme,
  t,
  lang,
  s,
  inspectorTab,
  onChangeInspectorTab,
  licenseTier,
  featureGates,
  onRequirePro,
  vendorPriorityMode,
  onChangeVendorPriorityMode,
  onOpenDiffStudioModal,
  onTrustDevice,
  onTrustAllCurrentDevices,
  categoryOverrides,
  classificationRules,
  onClassificationRulesChange,
  onSetCategoryOverride,
  deepProbingIp,
  onDeepProbeDevice,
  onCreateRuleFromDevice,
  onOpenClassificationRulesModal,
  showToast,
  onSaveNickname,
  onDeleteNickname,
  copiedIp,
  onCopyIpAddress,
  isEditingAlias,
  onChangeIsEditingAlias,
  aliasNicknameInput,
  onChangeAliasNicknameInput,
  aliasNotesInput,
  onChangeAliasNotesInput,
  onRemoteAction,
  onOpenQuickConnectPort,
  isSendingWol,
  onSendWakeOnLan,
  localIpInfo,
  localAttachment,
  snmpL2Map,
  telemetrySamplesByIp,
  telemetryThresholds,
  onUpdateTelemetryThresholds,
  onOpenHubPanel,
  onFilterSwitchInGrid,
  onFocusTopologyWithFilter,
  showAllClassificationReasons,
  onToggleShowAllClassificationReasons,
  onCopyVendorName,
  showThresholdEditor,
  onToggleShowThresholdEditor,
  isRunningRttBurst,
  onRunDeviceRttBurst,
  isInspectingPacket,
  packetInspectMap,
  onRunPacketInspect,
  isAuditingPorts,
  portAuditResult,
  onRunDeepPortAudit,
}) => {
  const selectedResult = results[selectedIp];
  const selectedDevice = selectedResult?.device;
  const selectedConflict = detectedConflicts.get(selectedIp);
  const isSelectedIntruder = detectedIntruders.some((d) => d.ip === selectedIp);
  const selectedSoftTrust = softTrustedDevices.find((d) => d.ip === selectedIp);

  const selectedDiffStatus = viewMode === 'diff' ? diffAnalysis.diffMap[selectedIp] : undefined;
  const selectedBaselineResult =
    viewMode === 'diff' && baselineSnapshot ? baselineSnapshot.results[selectedIp] : undefined;
  const selectedBaselineDevice = selectedBaselineResult?.device;
  const selectedDiffItem =
    viewMode === 'diff' ? diffAnalysis.items.find((item) => item.ip === selectedIp) : undefined;
  const effectiveDevice = selectedDevice || selectedBaselineDevice;
  const effectiveMac = selectedDevice?.mac || selectedBaselineDevice?.mac;
  const selectedMac = effectiveMac;
  const selectedAlias = getDeviceAlias(effectiveMac, selectedIp);

  return (
    <div className="space-y-5">
      {/* Inspector Section Switcher: Profile & Control vs Event Timeline */}
      <div
        className={`grid grid-cols-2 gap-1 p-1 rounded-lg border text-[11px] font-black ${
          theme === 'beige'
            ? 'bg-[#efe4d2] border-[#dcc7a1]'
            : theme === 'white'
            ? 'bg-slate-200/80 border-slate-300'
            : 'bg-black/45 border-white/10'
        }`}
      >
        <button
          type="button"
          onClick={() => onChangeInspectorTab('profile')}
          className={`py-1.5 px-2 rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            inspectorTab === 'profile'
              ? 'bg-sky-600 text-white shadow-sm'
              : theme === 'beige'
              ? 'text-[#5c4a37] hover:bg-white/60'
              : theme === 'white'
              ? 'text-slate-600 hover:bg-white/80'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Monitor className="w-3.5 h-3.5 shrink-0" />
          <span>{lang === 'ko' ? '프로필 · 제어' : 'Profile & Control'}</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeInspectorTab('timeline')}
          className={`py-1.5 px-2 rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            inspectorTab === 'timeline'
              ? 'bg-sky-600 text-white shadow-sm'
              : theme === 'beige'
              ? 'text-[#5c4a37] hover:bg-white/60'
              : theme === 'white'
              ? 'text-slate-600 hover:bg-white/80'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{lang === 'ko' ? '이력 타임라인' : 'Timeline'}</span>
        </button>
      </div>

      {inspectorTab === 'timeline' ? (
        <Suspense fallback={<div className={`p-4 text-xs font-mono ${t.textMuted}`}>Loading…</div>}>
          <DeviceTimelineTab
            ip={selectedIp}
            mac={effectiveMac}
            tier={licenseTier}
            featureGates={featureGates}
            onRequirePro={(fid, ctx) => onRequirePro(fid, ctx)}
            theme={theme}
            lang={lang}
          />
        </Suspense>
      ) : (
        <div className="space-y-5">
          {/* Top Header Control: Data Source Confidence Priority Toggle Switch */}
          <div
            className={`p-2.5 rounded-xl border ${
              theme === 'beige'
                ? 'bg-[#fcf8f2] border-[#e6d0a7]'
                : theme === 'white'
                ? 'bg-slate-100 border-slate-300 text-slate-800'
                : 'bg-slate-900/90 border-slate-800 text-slate-200'
            } space-y-2 shadow-sm`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 min-w-0">
                <Sliders className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className={`text-[10px] font-black ${t.textMuted} uppercase tracking-wider truncate`}>
                  {lang === 'ko' ? '데이터 소스 신뢰도 강조' : 'Data Source Confidence Focus'}
                </span>
              </div>
              <span
                className={`text-[8.5px] font-mono font-bold px-1.5 py-0.2 rounded shrink-0 ${
                  vendorPriorityMode === 'auto'
                    ? theme === 'beige' || theme === 'white'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : vendorPriorityMode === 'real'
                    ? theme === 'beige' || theme === 'white'
                      ? 'bg-sky-100 text-sky-800 border border-sky-300'
                      : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                    : theme === 'beige' || theme === 'white'
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                }`}
              >
                {vendorPriorityMode === 'auto'
                  ? lang === 'ko'
                    ? '⭐ 자동 최적'
                    : '⭐ Auto Smart'
                  : vendorPriorityMode === 'real'
                  ? lang === 'ko'
                    ? '완제품 98%'
                    : 'Real Brand'
                  : lang === 'ko'
                  ? '칩셋 85%'
                  : 'OUI Hardware'}
              </span>
            </div>

            {/* 3-Way Segmented Control Switch */}
            <div
              className={`grid grid-cols-3 gap-1 p-1 rounded-lg border text-[10px] font-black ${
                theme === 'beige'
                  ? 'bg-[#efe4d2] border-[#dcc7a1]'
                  : theme === 'white'
                  ? 'bg-slate-200/80 border-slate-300'
                  : 'bg-black/45 border-white/5'
              }`}
            >
              <button
                type="button"
                onClick={() => onChangeVendorPriorityMode('auto')}
                className={`py-1.5 px-1 rounded-md transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  vendorPriorityMode === 'auto'
                    ? 'bg-emerald-500 text-black shadow-md font-black ring-1 ring-emerald-300'
                    : theme === 'beige'
                    ? 'text-[#5c4a37] hover:text-[#2c1d11] hover:bg-white/60'
                    : theme === 'white'
                    ? 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
                title={
                  lang === 'ko' ? '신뢰도 점수 기반 자동 최적 강조 (추천)' : 'Auto-select highest confidence source'
                }
              >
                <Sparkles className="w-3 h-3 shrink-0" />
                <span className="truncate">{lang === 'ko' ? '자동 최적' : 'Auto'}</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeVendorPriorityMode('real')}
                className={`py-1.5 px-1 rounded-md transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  vendorPriorityMode === 'real'
                    ? 'bg-sky-500 text-black shadow-md font-black ring-1 ring-sky-300'
                    : theme === 'beige'
                    ? 'text-[#5c4a37] hover:text-[#2c1d11] hover:bg-white/60'
                    : theme === 'white'
                    ? 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
                title={
                  lang === 'ko'
                    ? 'SSDP/mDNS 기반 실제 완제품 브랜드 강조 (신뢰도 98%)'
                    : 'Focus on SSDP/mDNS real product brand (98% confidence)'
                }
              >
                <Globe className="w-3 h-3 shrink-0" />
                <span className="truncate">{lang === 'ko' ? '완제품 98%' : 'Brand 98%'}</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeVendorPriorityMode('oui')}
                className={`py-1.5 px-1 rounded-md transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  vendorPriorityMode === 'oui'
                    ? 'bg-amber-500 text-black shadow-md font-black ring-1 ring-amber-300'
                    : theme === 'beige'
                    ? 'text-[#5c4a37] hover:text-[#2c1d11] hover:bg-white/60'
                    : theme === 'white'
                    ? 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
                title={
                  lang === 'ko'
                    ? 'IEEE OUI 기반 하드웨어 칩셋 제조사 강조 (신뢰도 85%)'
                    : 'Focus on IEEE OUI hardware chipset (85% confidence)'
                }
              >
                <Cpu className="w-3 h-3 shrink-0" />
                <span className="truncate">{lang === 'ko' ? '칩셋 85%' : 'OUI 85%'}</span>
              </button>
            </div>
          </div>

          {/* Snapshot Diff Diagnostic Card (When in Diff Mode) */}
          {viewMode === 'diff' && selectedDiffStatus && (
            <div
              className={`p-3.5 rounded-xl border flex flex-col gap-2.5 shadow-lg animate-in fade-in ${
                selectedDiffStatus === 'new'
                  ? theme === 'beige' || theme === 'white'
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                    : 'bg-emerald-500/20 border-emerald-500/50 text-emerald-100'
                  : selectedDiffStatus === 'offline'
                  ? theme === 'beige' || theme === 'white'
                    ? 'bg-rose-50 border-rose-400 text-rose-950'
                    : 'bg-rose-500/20 border-rose-500/50 text-rose-100'
                  : selectedDiffStatus === 'changed'
                  ? theme === 'beige' || theme === 'white'
                    ? 'bg-amber-50 border-amber-400 text-amber-950'
                    : 'bg-amber-500/20 border-amber-500/50 text-amber-100'
                  : diffBaselineColor === 'sky'
                  ? theme === 'beige' || theme === 'white'
                    ? 'bg-sky-50 border-sky-400 text-sky-950'
                    : 'bg-sky-500/20 border-sky-500/50 text-sky-100'
                  : diffBaselineColor === 'indigo'
                  ? theme === 'beige' || theme === 'white'
                    ? 'bg-indigo-50 border-indigo-400 text-indigo-950'
                    : 'bg-indigo-500/20 border-indigo-500/50 text-indigo-100'
                  : diffBaselineColor === 'teal'
                  ? theme === 'beige' || theme === 'white'
                    ? 'bg-teal-50 border-teal-400 text-teal-950'
                    : 'bg-teal-500/20 border-teal-500/50 text-teal-100'
                  : theme === 'beige'
                  ? 'bg-[#f0e6d6] border-[#cfbea6] text-[#523d28]'
                  : theme === 'white'
                  ? 'bg-slate-100 border-slate-300 text-slate-800'
                  : 'bg-slate-500/15 border-slate-500/30 text-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b pb-2 border-current border-opacity-15">
                <div className="flex items-center gap-2">
                  {selectedDiffStatus === 'new' && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500 text-white font-black text-xs shadow-sm">
                      ✚ NEW
                    </span>
                  )}
                  {selectedDiffStatus === 'offline' && (
                    <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-black text-xs shadow-sm">
                      ━ OFF
                    </span>
                  )}
                  {selectedDiffStatus === 'changed' && (
                    <span className="px-2 py-0.5 rounded bg-amber-500 text-black font-black text-xs shadow-sm">
                      ▲ CHG
                    </span>
                  )}
                  {selectedDiffStatus === 'same' && (
                    <span
                      className={`px-2 py-0.5 rounded font-black text-xs shadow-sm ${
                        diffBaselineColor === 'sky'
                          ? 'bg-sky-500 text-black'
                          : diffBaselineColor === 'indigo'
                          ? 'bg-indigo-600 text-white'
                          : diffBaselineColor === 'teal'
                          ? 'bg-teal-500 text-black'
                          : 'bg-slate-600 text-white'
                      }`}
                    >
                      = BASE
                    </span>
                  )}
                  <div>
                    <h4 className="font-black text-xs leading-tight">
                      {selectedDiffStatus === 'new' &&
                        (lang === 'ko' ? '신규 감지 노드 (+NEW)' : 'New Node Detected (+NEW)')}
                      {selectedDiffStatus === 'offline' &&
                        (lang === 'ko' ? '기기 연결 끊김 (-OFFLINE)' : 'Device Disconnected (-OFFLINE)')}
                      {selectedDiffStatus === 'changed' &&
                        (lang === 'ko' ? '기기 식별자 변동 (!CHANGED)' : 'Device Identifier Changed (!CHANGED)')}
                      {selectedDiffStatus === 'same' &&
                        (lang === 'ko' ? '기준점 상태 동일 유지 (=SAME)' : 'Identical to Baseline (=SAME)')}
                    </h4>
                    <span className="text-[10px] opacity-80 font-medium">
                      {baselineSnapshot
                        ? lang === 'ko'
                          ? `기준: ${baselineSnapshot.label}`
                          : `Baseline: ${baselineSnapshot.label}`
                        : lang === 'ko'
                        ? '기준점 대비 비교'
                        : 'Compare vs Baseline'}
                    </span>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${
                    selectedDiffStatus === 'new'
                      ? theme === 'beige' || theme === 'white'
                        ? 'bg-emerald-200/80 text-emerald-900 border border-emerald-400'
                        : 'bg-emerald-500/30 text-emerald-400 border border-emerald-500/40'
                      : selectedDiffStatus === 'offline'
                      ? theme === 'beige' || theme === 'white'
                        ? 'bg-rose-200/80 text-rose-900 border border-rose-400'
                        : 'bg-rose-500/30 text-rose-400 border border-rose-500/40'
                      : selectedDiffStatus === 'changed'
                      ? theme === 'beige' || theme === 'white'
                        ? 'bg-amber-200/80 text-amber-900 border border-amber-400 animate-pulse'
                        : 'bg-amber-500/30 text-amber-400 border border-amber-500/40 animate-pulse'
                      : diffBaselineColor === 'sky'
                      ? theme === 'beige' || theme === 'white'
                        ? 'bg-sky-200/80 text-sky-900 border border-sky-400'
                        : 'bg-sky-500/30 text-sky-300 border border-sky-500/40'
                      : diffBaselineColor === 'indigo'
                      ? theme === 'beige' || theme === 'white'
                        ? 'bg-indigo-200/80 text-indigo-900 border border-indigo-400'
                        : 'bg-indigo-500/30 text-indigo-300 border border-indigo-500/40'
                      : diffBaselineColor === 'teal'
                      ? theme === 'beige' || theme === 'white'
                        ? 'bg-teal-200/80 text-teal-900 border border-teal-400'
                        : 'bg-teal-500/30 text-teal-300 border border-teal-500/40'
                      : theme === 'beige' || theme === 'white'
                      ? 'bg-slate-200 text-slate-800 border border-slate-400'
                      : 'bg-slate-500/30 text-slate-400 border border-slate-500/40'
                  }`}
                >
                  {selectedDiffStatus.toUpperCase()}
                </span>
              </div>

              {/* Snapshot Diff Diagnostic Details */}
              {selectedDiffStatus === 'new' && (
                <div className="text-[11px] space-y-1.5">
                  <p className="leading-relaxed opacity-95">
                    {lang === 'ko'
                      ? '기준 스냅샷 캡처 당시에는 존재하지 않았던 새로운 기기입니다. 정상 접속 기기인지 확인 후 신뢰 등록을 진행하세요.'
                      : 'This device was not present when the baseline was captured. Verify if authorized and add to trusted list.'}
                  </p>
                  <div
                    className={`${
                      theme === 'beige' || theme === 'white'
                        ? 'bg-white/85 border-emerald-300 text-slate-800'
                        : 'bg-black/25 border-white/5'
                    } p-2.5 rounded-lg font-mono text-[10px] space-y-1 mt-1 border`}
                  >
                    <div>
                      • {lang === 'ko' ? '현재 응답:' : 'Status:'}{' '}
                      <span
                        className={`${
                          theme === 'beige' || theme === 'white' ? 'text-emerald-700' : 'text-emerald-400'
                        } font-bold`}
                      >
                        {lang === 'ko'
                          ? `온라인 활성 (${selectedDevice?.latency || 1}ms)`
                          : `Online (${selectedDevice?.latency || 1}ms)`}
                      </span>
                    </div>
                    <div>• MAC: {selectedDevice?.mac || 'Unknown'}</div>
                    <div>
                      • {lang === 'ko' ? '제조사:' : 'Vendor:'} {selectedDevice?.vendor || 'Unknown'}
                    </div>
                  </div>
                </div>
              )}

              {selectedDiffStatus === 'offline' && (
                <div className="text-[11px] space-y-1.5">
                  <p className="leading-relaxed opacity-95">
                    {lang === 'ko'
                      ? '기준 스냅샷에서는 정상 작동 중이었으나, 현재 네트워크 스캔에서 응답하지 않습니다. (장비 전원 차단, LAN 케이블 분리 또는 IP 변경 의심)'
                      : 'Device was active in the baseline snapshot, but does not respond in current scan (Powered off, cable disconnected, or IP changed).'}
                  </p>
                  <div
                    className={`${
                      theme === 'beige' || theme === 'white'
                        ? 'bg-white/85 border-rose-300 text-slate-800'
                        : 'bg-black/25 border-white/5'
                    } p-2.5 rounded-lg font-mono text-[10px] space-y-1 border`}
                  >
                    <div
                      className={`${
                        theme === 'beige' || theme === 'white' ? 'text-rose-700' : 'text-rose-400'
                      } font-bold`}
                    >
                      • {lang === 'ko' ? '이전 기준 상태: 정상 작동 중이었음' : 'Baseline Status: Active'}
                    </div>
                    <div>
                      • {lang === 'ko' ? '이전 MAC:' : 'Baseline MAC:'} {selectedBaselineDevice?.mac || 'N/A'}
                    </div>
                    <div>
                      • {lang === 'ko' ? '이전 제조사:' : 'Baseline Vendor:'}{' '}
                      {selectedBaselineDevice?.vendor || 'Unknown'}
                    </div>
                    <div>
                      • {lang === 'ko' ? '이전 호스트:' : 'Baseline Host:'}{' '}
                      {selectedBaselineDevice?.hostname || 'Unknown'}
                    </div>
                  </div>
                </div>
              )}

              {selectedDiffStatus === 'changed' && (
                <div className="text-[11px] space-y-1.5">
                  <p
                    className={`leading-relaxed font-bold ${
                      theme === 'beige' || theme === 'white' ? 'text-amber-900' : 'text-amber-300'
                    }`}
                  >
                    ⚠️{' '}
                    {lang === 'ko'
                      ? '동일한 IP에서 기준 스냅샷과 다른 하드웨어 식별자가 감지되었습니다!'
                      : 'Different hardware identifier detected on the same IP address compared to baseline!'}
                  </p>
                  <div
                    className={`${
                      theme === 'beige' || theme === 'white'
                        ? 'bg-white/85 border-amber-300 text-slate-800'
                        : 'bg-black/30 border-white/5'
                    } p-2.5 rounded-lg font-mono text-[10px] space-y-1 border`}
                  >
                    {selectedDiffItem?.changeDetails && selectedDiffItem.changeDetails.length > 0 ? (
                      selectedDiffItem.changeDetails.map((detail, idx) => (
                        <div
                          key={idx}
                          className={`${
                            theme === 'beige' || theme === 'white' ? 'text-amber-900' : 'text-amber-200'
                          } leading-tight`}
                        >
                          {detail}
                        </div>
                      ))
                    ) : (
                      <div className={theme === 'beige' || theme === 'white' ? 'text-amber-900' : 'text-amber-200'}>
                        {lang === 'ko' ? 'MAC 주소 또는 호스트명 변동 감지됨' : 'MAC address or hostname change detected'}
                      </div>
                    )}
                    <div
                      className={`grid grid-cols-2 gap-2 pt-2 border-t ${
                        theme === 'beige' || theme === 'white' ? 'border-amber-200' : 'border-white/10'
                      } text-[9.5px]`}
                    >
                      <div>
                        <span className="opacity-70 block">
                          {lang === 'ko' ? '기준점 MAC:' : 'Baseline MAC:'}
                        </span>
                        <span className="font-bold">{selectedBaselineDevice?.mac || 'N/A'}</span>
                      </div>
                      <div>
                        <span
                          className={`opacity-80 block ${
                            theme === 'beige' || theme === 'white' ? 'text-amber-700' : 'text-amber-400'
                          }`}
                        >
                          {lang === 'ko' ? '현재 MAC:' : 'Current MAC:'}
                        </span>
                        <span
                          className={`font-bold ${
                            theme === 'beige' || theme === 'white' ? 'text-amber-900' : 'text-amber-300'
                          }`}
                        >
                          {selectedDevice?.mac || 'N/A'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {selectedDiffStatus === 'same' && (
                <div className="text-[11px] space-y-1">
                  <p className="leading-relaxed opacity-90">
                    {lang === 'ko'
                      ? '기준 스냅샷 시점과 현재 네트워크 상태가 완벽히 일치하며 안정적으로 운영되고 있습니다.'
                      : 'Network state perfectly matches baseline snapshot and is operating stably.'}
                  </p>
                </div>
              )}

              {/* Button to open Snapshot Diff Studio directly (PRO) */}
              <button
                onClick={() => {
                  if (!featureGates.snapshotDiff) {
                    onRequirePro('snapshotDiff');
                    return;
                  }
                  onOpenDiffStudioModal();
                }}
                className={`w-full mt-1.5 py-1.5 text-[11px] px-3 rounded-lg ${
                  theme === 'beige' || theme === 'white'
                    ? 'bg-white/80 hover:bg-white border-black/15 text-slate-900'
                    : 'bg-white/10 hover:bg-white/20 border-white/15'
                } border font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm`}
              >
                <Layers
                  className={`w-4 h-4 ${
                    theme === 'beige' || theme === 'white' ? 'text-indigo-600' : 'text-indigo-400'
                  }`}
                />
                <span>{lang === 'ko' ? '스냅샷 1:1 대조 스튜디오 열기' : 'Open Snapshot Diff Studio'}</span>
              </button>
            </div>
          )}

          {/* IP Conflict Warning / Gateway Proxy-ARP Info Banner */}
          {selectedConflict &&
            (selectedConflict.isGatewayProxyArp || !isConflictAlert(selectedConflict) ? (
              <div
                className={`p-3.5 rounded-xl border space-y-1.5 shadow-sm ${
                  theme === 'beige' || theme === 'white'
                    ? 'border-sky-400 bg-sky-50 text-sky-950'
                    : 'border-sky-500/50 bg-sky-500/15 text-sky-100'
                }`}
              >
                <div
                  className={`flex items-center gap-1.5 font-black ${
                    theme === 'beige' || theme === 'white' ? 'text-sky-700' : 'text-sky-300'
                  } text-xs`}
                >
                  <Info className="w-4 h-4 text-sky-500 shrink-0" />
                  <span>
                    ℹ️ {lang === 'ko' ? '게이트웨이 Proxy-ARP 공유 (정상)' : 'Gateway Proxy-ARP Sharing (Normal)'}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed opacity-95">{selectedConflict.reason}</p>
                <div
                  className={`text-[10px] ${
                    theme === 'beige' || theme === 'white'
                      ? 'bg-sky-100 text-sky-800'
                      : 'text-sky-200/90 bg-black/30'
                  } p-2 rounded mt-1`}
                >
                  💡{' '}
                  {lang === 'ko'
                    ? '안내: 학교/기업 L3 라우터·방화벽이 여러 IP 대역을 대리 응답(Proxy-ARP)하거나 보조 IP를 함께 운영할 때 나타나는 정상 동작입니다.'
                    : 'Note: Normal behavior when an L3 gateway/router answers Proxy-ARP or secondary IPs without real conflict.'}
                </div>
              </div>
            ) : (
              <div
                className={`p-3.5 rounded-xl border space-y-1.5 animate-pulse shadow-lg ${
                  theme === 'beige' || theme === 'white'
                    ? 'border-rose-400 bg-rose-50 text-rose-950'
                    : 'border-rose-500/60 bg-rose-500/20 text-rose-200'
                }`}
              >
                <div
                  className={`flex items-center gap-1.5 ${
                    theme === 'beige' || theme === 'white' ? 'text-rose-700' : 'text-rose-400'
                  } font-black text-xs`}
                >
                  <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>⚠️ {lang === 'ko' ? 'IP 충돌 경고 (IP Conflict)' : 'IP Conflict Warning'}</span>
                </div>
                <p className="text-[11px] leading-relaxed opacity-95">{selectedConflict.reason}</p>
                <div
                  className={`text-[10px] ${
                    theme === 'beige' || theme === 'white'
                      ? 'bg-rose-100 text-rose-900'
                      : 'text-rose-300/90 bg-black/30'
                  } p-2 rounded mt-1`}
                >
                  💡{' '}
                  {lang === 'ko'
                    ? '해결 가이드: 고정 IP 중복 여부 확인 또는 DHCP 라우터 임대 목록을 갱신하세요.'
                    : 'Resolution: Check for static IP duplication or renew DHCP router lease.'}
                </div>
              </div>
            ))}

          {/* New Intruder Device Banner */}
          {isSelectedIntruder && (
            <div className="p-3.5 rounded-xl border border-purple-500/50 bg-purple-500/20 text-purple-200 flex flex-col gap-2.5 shadow-lg">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <BellRing className="w-4 h-4 text-purple-400 animate-bounce shrink-0" />
                  <div className="truncate">
                    <div className="text-[11.5px] font-black text-purple-300">
                      {lang === 'ko' ? '신규 감지 낯선 기기' : 'Newly Detected Unknown Device'}
                    </div>
                    <div className="text-[10px] opacity-85 truncate">
                      {lang === 'ko' ? '신뢰 목록에 없는 기기입니다.' : 'Not found in trusted devices list.'}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => onTrustDevice(effectiveMac, selectedIp)}
                  className="px-3 py-1 text-[11px] bg-purple-600 hover:bg-purple-500 text-white font-black rounded-lg shrink-0 shadow cursor-pointer"
                >
                  {lang === 'ko' ? '이 기기 신뢰 등록' : 'Trust Device'}
                </button>
              </div>
              <button
                onClick={onTrustAllCurrentDevices}
                className="w-full py-1 text-[10.5px] bg-purple-900/50 hover:bg-purple-800/60 border border-purple-500/30 text-purple-200 font-bold rounded-lg transition-colors text-center cursor-pointer"
              >
                {lang === 'ko' ? '⚡ 현재 탐색된 모든 기기를 정상 기기로 등록' : '⚡ Trust All Discovered Devices'}
              </button>
              {!featureGates.intruderGuard && (
                <div className="pt-1 border-t border-purple-500/20 flex items-center justify-between text-[10px] text-purple-300">
                  <span>
                    🔔 {lang === 'ko' ? '백그라운드 감시/알림은 PRO 전용' : 'Background monitoring is PRO only'}
                  </span>
                  <button
                    onClick={() => onRequirePro('intruderGuard')}
                    className="underline font-black text-purple-200 hover:text-white transition-colors cursor-pointer"
                  >
                    {lang === 'ko' ? 'PRO 업그레이드' : 'Upgrade to PRO'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Soft Trust Grace Period Banner */}
          {selectedSoftTrust && !isSelectedIntruder && (
            <div className="p-3.5 rounded-xl border border-amber-500/50 bg-amber-500/20 text-amber-100 flex flex-col gap-2.5 shadow-lg">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Shield className="w-4 h-4 text-amber-400 shrink-0" />
                  <div className="truncate">
                    <div className="text-[11.5px] font-black text-amber-300 flex items-center gap-1">
                      <span>{lang === 'ko' ? '소프트 신뢰 유예 중' : 'Soft Trust Grace Period'}</span>
                      {(selectedSoftTrust.softTrustInfo?.similarityScore ?? 0) > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/30 text-amber-200 text-[9px] font-mono font-bold">
                          {Math.round((selectedSoftTrust.softTrustInfo?.similarityScore ?? 0) * 100)}%{' '}
                          {lang === 'ko' ? '매칭' : 'Match'}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] opacity-90 leading-tight mt-0.5">
                      {selectedSoftTrust.softTrustInfo?.reason ||
                        (lang === 'ko'
                          ? '식별자 변동 유예 중인 기존 신뢰 기기'
                          : 'Existing trusted device with identifier shift')}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => onTrustDevice(effectiveMac, selectedIp)}
                  className="px-3 py-1 text-[11px] bg-amber-500 hover:bg-amber-400 text-black font-black rounded-lg shrink-0 shadow cursor-pointer"
                >
                  {lang === 'ko' ? '정식 신뢰 등록' : 'Confirm Trust'}
                </button>
              </div>
            </div>
          )}

          {/* Identity Card */}
          {(() => {
            const inspectorCat = resolveEffectiveDeviceCategory(
              selectedIp,
              selectedResult?.device ? selectedResult : { ip: selectedIp, status: 'active', device: effectiveDevice },
              lang,
              s,
              categoryOverrides,
              classificationRules
            );
            const inspectorCatMeta = getDeviceCategoryMeta(inspectorCat.filterCategory);
            const inspectorCatBadgeClasses = getCategoryPillThemeClasses(inspectorCatMeta.tone, false, theme);
            const categoryGroups: Array<{ key: 'network' | 'office' | 'facility' | 'endpoint'; ko: string; en: string }> =
              [
                { key: 'network', ko: '네트워크 인프라', en: 'Network' },
                { key: 'office', ko: '사무기기', en: 'Office' },
                { key: 'facility', ko: '설비 · 산업 · 디스플레이', en: 'Facility / OT' },
                { key: 'endpoint', ko: '단말 · 서버', en: 'Endpoints' },
              ];
            return (
              <section className="space-y-2">
                <div
                  className={`p-4 ${
                    theme === 'beige' ? 'bg-[#f5ebd6]/50 border-[#e6d0a7]' : 'bg-sky-500/10 border-sky-500/30'
                  } rounded-2xl border flex flex-col items-center text-center shadow-sm`}
                >
                  {renderCategoryChipIcon(inspectorCat.filterCategory, 'w-8 h-8 text-sky-500 mb-2')}
                  <span className={`text-[10px] font-black ${t.textMuted} uppercase tracking-wider mb-1`}>
                    {s.networkIdentity}
                  </span>
                  {effectiveDevice && (
                    <div className="mb-2 w-full flex flex-col items-center gap-1.5">
                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                        <span
                          data-testid="inspector-device-category-badge"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold ${inspectorCatBadgeClasses}`}
                        >
                          {renderCategoryChipIcon(inspectorCat.filterCategory, 'w-3 h-3 shrink-0')}
                          <span>{inspectorCat.label}</span>
                        </span>
                        {inspectorCat.isManualOverride && (
                          <span
                            data-testid="inspector-category-manual-tag"
                            className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${
                              theme === 'beige' || theme === 'white'
                                ? 'bg-amber-100 border-amber-300 text-amber-900'
                                : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                            }`}
                          >
                            {lang === 'ko' ? '수동 지정' : 'Manual'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-center gap-1.5 flex-wrap w-full max-w-[260px]">
                        <select
                          data-testid="inspector-category-override-select"
                          aria-label={lang === 'ko' ? '장비 분류 수동 지정' : 'Override device category'}
                          value={inspectorCat.isManualOverride ? inspectorCat.filterCategory : '__auto__'}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '__auto__') {
                              onSetCategoryOverride(effectiveMac, selectedIp, null);
                            } else {
                              onSetCategoryOverride(
                                effectiveMac,
                                selectedIp,
                                val as ConcreteDeviceCategoryFilterId
                              );
                            }
                          }}
                          className={`flex-1 min-w-[140px] px-2 py-1 rounded-lg border text-[10.5px] font-bold outline-none cursor-pointer ${
                            theme === 'beige'
                              ? 'bg-[#fcf8f2] border-[#d4be9c] text-[#3d2711]'
                              : theme === 'white'
                              ? 'bg-white border-slate-300 text-slate-800'
                              : 'bg-zinc-900/90 border-white/15 text-slate-200'
                          }`}
                        >
                          <option value="__auto__">
                            {lang === 'ko'
                              ? `자동 판별 (${getDeviceCategoryMeta(inspectorCat.autoCategory || 'generic').shortKo})`
                              : `Auto (${getDeviceCategoryMeta(inspectorCat.autoCategory || 'generic').shortEn})`}
                          </option>
                          {categoryGroups.map((grp) => (
                            <optgroup key={grp.key} label={lang === 'ko' ? grp.ko : grp.en}>
                              {DEVICE_CATEGORY_METADATA.filter((m) => m.group === grp.key).map((meta) => (
                                <option key={meta.id} value={meta.id}>
                                  {lang === 'ko' ? meta.labelKo : meta.labelEn}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                        {inspectorCat.isManualOverride && (
                          <button
                            type="button"
                            data-testid="inspector-category-override-reset"
                            onClick={() => onSetCategoryOverride(effectiveMac, selectedIp, null)}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer shrink-0 ${
                              theme === 'beige' || theme === 'white'
                                ? 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                                : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {lang === 'ko' ? '복원' : 'Reset'}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          data-testid="inspector-deep-probe-btn"
                          disabled={deepProbingIp === selectedIp}
                          onClick={() => void onDeepProbeDevice(selectedIp)}
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                            theme === 'beige' || theme === 'white'
                              ? 'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100'
                              : 'bg-sky-500/15 border-sky-500/35 text-sky-300 hover:bg-sky-500/25'
                          }`}
                        >
                          {deepProbingIp === selectedIp
                            ? lang === 'ko'
                              ? '정밀 탐색 중...'
                              : 'Probing...'
                            : lang === 'ko'
                            ? '정밀 재탐색'
                            : 'Deep Probe'}
                        </button>
                        {inspectorCat.isManualOverride &&
                          effectiveDevice &&
                          (() => {
                            const cleanRuleMac = (effectiveDevice.mac || '')
                              .toUpperCase()
                              .replace(/[^0-9A-F]/g, '');
                            const canCreateRule =
                              (!effectiveDevice.isRandomizedMac && cleanRuleMac.length >= 6) ||
                              Boolean(effectiveDevice.webTitle?.trim());
                            if (!canCreateRule) return null;
                            return (
                              <button
                                type="button"
                                data-testid="inspector-save-rule-btn"
                                onClick={() => onCreateRuleFromDevice(effectiveDevice, inspectorCat.filterCategory)}
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer transition-colors ${
                                  theme === 'beige' || theme === 'white'
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                                    : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
                                }`}
                              >
                                {lang === 'ko' ? '동일 OUI/타이틀 규칙 추가' : 'Save Match Rule'}
                              </button>
                            );
                          })()}
                        {inspectorCat.matchedRuleName && !inspectorCat.isManualOverride && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-bold bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                            title={inspectorCat.matchedRuleName}
                          >
                            <span>{lang === 'ko' ? '규칙 일치' : 'Rule'}</span>
                            {inspectorCat.matchedRuleId && (
                              <button
                                type="button"
                                data-testid="inspector-delete-rule-btn"
                                aria-label={lang === 'ko' ? '규칙 삭제' : 'Delete rule'}
                                title={
                                  lang === 'ko'
                                    ? `규칙 삭제: ${inspectorCat.matchedRuleName}`
                                    : `Delete rule: ${inspectorCat.matchedRuleName}`
                                }
                                onClick={() => {
                                  const ruleId = inspectorCat.matchedRuleId;
                                  const ruleName = inspectorCat.matchedRuleName;
                                  if (!ruleId) return;
                                  onClassificationRulesChange(removeClassificationRule(ruleId));
                                  showToast(
                                    lang === 'ko'
                                      ? `사용자 규칙 삭제됨: ${ruleName}`
                                      : `Custom rule deleted: ${ruleName}`
                                  );
                                }}
                                className="ml-0.5 leading-none text-emerald-200 hover:text-rose-300 cursor-pointer"
                              >
                                ×
                              </button>
                            )}
                          </span>
                        )}
                        <button
                          type="button"
                          data-testid="inspector-manage-rules-btn"
                          onClick={onOpenClassificationRulesModal}
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer transition-colors ${
                            theme === 'beige' || theme === 'white'
                              ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                              : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          {lang === 'ko' ? `규칙(${classificationRules.length})` : `Rules(${classificationRules.length})`}
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-center gap-1.5 flex-wrap">
                    <span className="text-base md:text-lg font-black text-sky-500 break-all leading-tight">
                      {selectedAlias?.nickname
                        ? selectedAlias.nickname
                        : effectiveDevice?.hostname || selectedIp}
                    </span>
                    {selectedAlias?.nickname ? (
                      <span className="px-1.5 py-0.5 rounded font-black text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/40">
                        {lang === 'ko' ? '별칭' : 'Alias'}
                      </span>
                    ) : effectiveDevice?.nameSource && effectiveDevice.nameSource !== 'UNKNOWN' ? (
                      <button
                        type="button"
                        onClick={() => onSaveNickname(effectiveMac, selectedIp, effectiveDevice.hostname)}
                        className={`px-1.5 py-0.5 rounded font-black text-[9px] border shrink-0 transition-all hover:scale-105 active:scale-95 cursor-pointer ${
                          effectiveDevice.nameSource === 'SMB'
                            ? 'bg-blue-500/20 text-blue-400 border-blue-500/40 hover:bg-blue-500/30'
                            : effectiveDevice.nameSource === 'NETBIOS'
                            ? 'bg-indigo-500/20 text-indigo-400 border-indigo-500/40 hover:bg-indigo-500/30'
                            : effectiveDevice.nameSource === 'MDNS'
                            ? 'bg-purple-500/20 text-purple-400 border-purple-500/40 hover:bg-purple-500/30'
                            : effectiveDevice.nameSource === 'WSD' || effectiveDevice.nameSource === 'UPNP'
                            ? 'bg-amber-500/20 text-amber-400 border-amber-500/40 hover:bg-amber-500/30'
                            : effectiveDevice.nameSource === 'SNMP'
                            ? 'bg-orange-500/20 text-orange-400 border-orange-500/40 hover:bg-orange-500/30'
                            : effectiveDevice.nameSource === 'WEB'
                            ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/30'
                            : 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40 hover:bg-cyan-500/30'
                        }`}
                        title={
                          lang === 'ko'
                            ? `클릭하여 감지된 프로토콜 이름 ('${effectiveDevice.hostname}')을 이 장치 이름으로 적용`
                            : `Click to apply discovered protocol name ('${effectiveDevice.hostname}')`
                        }
                      >
                        {effectiveDevice.nameSource} ↵
                      </button>
                    ) : null}
                  </div>
                  {(selectedAlias?.nickname || selectedDevice?.hostname || selectedBaselineDevice?.hostname) && (
                    <span className="text-[11px] opacity-75 font-mono mt-1">
                      {selectedAlias?.nickname
                        ? effectiveDevice?.hostname || selectedIp
                        : selectedDiffStatus === 'offline'
                        ? `(${lang === 'ko' ? '이전 기준' : 'Baseline'}: ${
                            selectedBaselineDevice?.hostname ||
                            selectedBaselineDevice?.vendor ||
                            (lang === 'ko' ? '장치' : 'Device')
                          })`
                        : selectedDevice?.hostname}
                    </span>
                  )}
                  {effectiveDevice?.webTitle && (
                    <div
                      className={`mt-2 px-3 py-1.5 ${
                        theme === 'beige' ? 'bg-[#fcf8f2] border-[#e6d0a7]' : 'bg-black/40 border-slate-800'
                      } border rounded-lg italic text-[11px] ${t.textMuted}`}
                    >
                      "{effectiveDevice.webTitle}"
                    </div>
                  )}
                  <div className="mt-3 flex items-center space-x-2">
                    <div
                      className={`w-2.5 h-2.5 rounded-full ${
                        selectedDiffStatus === 'offline'
                          ? 'bg-rose-500'
                          : selectedDiffStatus === 'new'
                          ? 'bg-emerald-500 animate-pulse'
                          : selectedDiffStatus === 'changed'
                          ? 'bg-amber-500 animate-pulse'
                          : selectedResult?.status === 'active'
                          ? 'bg-emerald-500 animate-pulse'
                          : 'bg-zinc-500'
                      }`}
                    />
                    <span className="text-[11px] font-bold opacity-90">
                      {selectedDiffStatus === 'offline'
                        ? lang === 'ko'
                          ? '연결 끊김 (기준 스냅샷 대비 오프라인)'
                          : 'Disconnected (Offline vs Baseline)'
                        : selectedDiffStatus === 'new'
                        ? `${lang === 'ko' ? '온라인 활성 (+NEW)' : 'Online Active (+NEW)'} - ${selectedDevice?.latency || 1}ms`
                        : selectedDiffStatus === 'changed'
                        ? `${lang === 'ko' ? '온라인 활성 (!CHG 변동)' : 'Online Active (!CHG Changed)'} - ${
                            selectedDevice?.latency || 1
                          }ms`
                        : selectedResult?.status === 'active'
                        ? `${s.active} - ${selectedDevice?.latency || 1}ms`
                        : lang === 'ko'
                        ? '비활성 / 꺼짐 (Offline)'
                        : 'Offline / Inactive'}
                    </span>
                  </div>

                  {/* Copy IP Address Action Button */}
                  <button
                    type="button"
                    onClick={() => onCopyIpAddress(selectedIp)}
                    className={`mt-3.5 w-full py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-2 transition-all duration-200 transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer shadow-sm ${
                      copiedIp === selectedIp
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50 ring-1 ring-emerald-500/30'
                        : theme === 'beige'
                        ? 'bg-[#fcf8f2] hover:bg-[#f5ebd6] border-[#dfcaa7] text-[#5c4a37]'
                        : theme === 'white'
                        ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                        : 'bg-black/30 hover:bg-white/10 border-white/10 text-sky-300 hover:text-white'
                    }`}
                    title={
                      lang === 'ko'
                        ? `IP 주소 (${selectedIp}) 클립보드에 복사`
                        : `Copy IP address (${selectedIp}) to clipboard`
                    }
                  >
                    {copiedIp === selectedIp ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="font-mono text-emerald-400">
                          {lang === 'ko' ? 'IP 주소 복사 완료!' : 'IP Address Copied!'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-sky-400 shrink-0" />
                        <span>{s.copyIpAddress || (lang === 'ko' ? 'IP 주소 복사' : 'Copy IP Address')}</span>
                        <span className="font-mono opacity-65 text-[11px]">({selectedIp})</span>
                      </>
                    )}
                  </button>
                </div>
              </section>
            );
          })()}

          {/* Feature 3: Custom Nickname & Memo Section */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className={`text-[10px] font-black ${t.textMuted} uppercase tracking-wider flex items-center gap-1`}>
                <Tag className="w-3.5 h-3.5 text-amber-500" />
                <span>{s.customNickname}</span>
              </span>
              {!isEditingAlias ? (
                <button
                  onClick={() => {
                    onChangeAliasNicknameInput(selectedAlias?.nickname || '');
                    onChangeAliasNotesInput(selectedAlias?.notes || '');
                    onChangeIsEditingAlias(true);
                  }}
                  className="px-2.5 py-1 rounded text-[11px] font-bold bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>{selectedAlias?.nickname ? (lang === 'ko' ? '수정' : 'Edit') : lang === 'ko' ? '+ 별칭 추가' : '+ Add Alias'}</span>
                </button>
              ) : (
                <button
                  onClick={() => onChangeIsEditingAlias(false)}
                  className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  {lang === 'ko' ? '취소' : 'Cancel'}
                </button>
              )}
            </div>

            {isEditingAlias ? (
              <div
                className={`p-3.5 rounded-xl border ${
                  theme === 'beige' ? 'bg-[#fcf8f2] border-[#e6d0a7]' : 'bg-black/40 border-amber-500/30'
                } space-y-3 animate-in fade-in`}
              >
                <div>
                  <label className="text-[10px] font-bold opacity-75 block mb-1">
                    {lang === 'ko'
                      ? '기기 별칭 (예: 거실 공기청정기, 메인 NAS)'
                      : 'Device Nickname (e.g. Living Room TV, Main NAS)'}
                  </label>
                  <input
                    type="text"
                    value={aliasNicknameInput}
                    onChange={(e) => onChangeAliasNicknameInput(e.target.value)}
                    placeholder={lang === 'ko' ? '별칭 입력...' : 'Enter nickname...'}
                    className={`w-full px-3 py-1.5 text-xs rounded-lg border outline-none ${t.input}`}
                    autoFocus
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold opacity-75 block mb-1">
                    {lang === 'ko' ? '관리자 메모' : 'Admin Notes'}
                  </label>
                  <textarea
                    value={aliasNotesInput}
                    onChange={(e) => onChangeAliasNotesInput(e.target.value)}
                    placeholder={lang === 'ko' ? '설치 위치, 담당자 연락처, 특이사항 등...' : 'Location, manager contact, notes...'}
                    rows={2}
                    className={`w-full px-3 py-1.5 text-xs rounded-lg border outline-none resize-none ${t.input}`}
                  />
                </div>
                <div className="flex items-center justify-between pt-1">
                  {selectedAlias && (
                    <button
                      onClick={() => onDeleteNickname(selectedMac, selectedIp)}
                      className="text-[11px] text-rose-400 hover:text-rose-300 font-bold cursor-pointer"
                    >
                      {lang === 'ko' ? '삭제' : 'Delete'}
                    </button>
                  )}
                  <div className="flex gap-2 ml-auto">
                    <button
                      onClick={() => onChangeIsEditingAlias(false)}
                      className="px-3 py-1.5 rounded text-[11px] font-bold bg-white/5 hover:bg-white/10 cursor-pointer"
                    >
                      {lang === 'ko' ? '취소' : 'Cancel'}
                    </button>
                    <button
                      onClick={() => onSaveNickname(selectedMac, selectedIp)}
                      className="px-3.5 py-1.5 rounded text-[11px] font-black bg-amber-500 hover:bg-amber-400 text-black shadow cursor-pointer"
                    >
                      {lang === 'ko' ? '저장' : 'Save'}
                    </button>
                  </div>
                </div>
              </div>
            ) : selectedAlias ? (
              <div
                className={`p-3.5 rounded-xl border ${
                  theme === 'beige'
                    ? 'bg-amber-50/80 border-amber-200 text-[#4a341e]'
                    : 'bg-amber-500/10 border-amber-500/20 text-amber-200'
                } space-y-1.5`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-amber-400">🏷️ {selectedAlias.nickname}</span>
                  <span className="text-[9px] opacity-60 mono">{selectedAlias.updatedAt.split('T')[0]}</span>
                </div>
                {selectedAlias.notes && (
                  <p className="text-[11px] opacity-85 leading-relaxed pt-1.5 border-t border-amber-500/20">
                    📝 {selectedAlias.notes}
                  </p>
                )}
              </div>
            ) : null}
          </section>

          {/* Feature 1: Quick Remote Actions */}
          {(() => {
            const bestPorts = pickBestWebPorts(effectiveDevice?.openPorts);
            const httpPort = bestPorts.httpPort;
            const httpsPort = bestPorts.httpsPort;
            const sshPort = bestPorts.sshPort;
            const rdpPort = bestPorts.rdpPort;
            const httpUrlPreview = `http://${selectedIp}${httpPort !== 80 ? `:${httpPort}` : ''}`;
            const httpsUrlPreview = `https://${selectedIp}${httpsPort !== 443 ? `:${httpsPort}` : ''}`;
            return (
              <section className="space-y-2">
                <span className={`text-[10px] font-black ${t.textMuted} uppercase tracking-wider flex items-center gap-1`}>
                  <Zap className="w-4 h-4 text-sky-400" />
                  <span>{s.quickRemoteActions}</span>
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => onRemoteAction(selectedIp, 'web', httpPort)}
                    className="p-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 font-bold text-[11.5px] flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
                    title={lang === 'ko' ? `기본 웹 브라우저로 접속 (${httpUrlPreview})` : `Open in web browser (${httpUrlPreview})`}
                  >
                    <Globe className="w-4 h-4 text-sky-400 shrink-0" />
                    <span className="truncate">
                      {s.remoteWeb}
                      {httpPort !== 80 ? ` :${httpPort}` : ''}
                    </span>
                  </button>

                  <button
                    onClick={() => onRemoteAction(selectedIp, 'web_ssl', httpsPort)}
                    className="p-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 font-bold text-[11.5px] flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
                    title={lang === 'ko' ? `보안 웹(HTTPS) 접속 (${httpsUrlPreview})` : `Open HTTPS web (${httpsUrlPreview})`}
                  >
                    <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span className="truncate">
                      {s.remoteWebSSL}
                      {httpsPort !== 443 ? ` :${httpsPort}` : ''}
                    </span>
                  </button>

                  <button
                    onClick={() => onRemoteAction(selectedIp, 'rdp', rdpPort)}
                    className="p-2.5 rounded-xl border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 font-bold text-[11.5px] flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
                    title={
                      lang === 'ko'
                        ? `Windows 원격 데스크톱(mstsc /v:${selectedIp}${rdpPort !== 3389 ? `:${rdpPort}` : ''})`
                        : `Launch Windows Remote Desktop (${selectedIp}${rdpPort !== 3389 ? `:${rdpPort}` : ''})`
                    }
                  >
                    <Monitor className="w-4 h-4 text-blue-400 shrink-0" />
                    <span className="truncate">
                      {s.remoteRdp}
                      {rdpPort !== 3389 ? ` :${rdpPort}` : ''}
                    </span>
                  </button>

                  <button
                    onClick={() => onRemoteAction(selectedIp, 'ssh', sshPort)}
                    className="p-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 font-bold text-[11.5px] flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
                    title={
                      lang === 'ko'
                        ? `SSH 콘솔/PuTTY 세션 호출 (${selectedIp}:${sshPort})`
                        : `Launch SSH Console (${selectedIp}:${sshPort})`
                    }
                  >
                    <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="truncate">
                      {s.remoteSsh}
                      {sshPort !== 22 ? ` :${sshPort}` : ''}
                    </span>
                  </button>

                  <button
                    onClick={() => onRemoteAction(selectedIp, 'smb', 445)}
                    className="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 font-bold text-[11.5px] flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
                    title={
                      lang === 'ko'
                        ? 'Windows 탐색기로 SMB 공유 폴더 (\\\\IP) 열기'
                        : 'Open SMB Shared Folder (\\\\IP)'
                    }
                  >
                    <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="truncate">{s.remoteSmb}</span>
                  </button>

                  <button
                    onClick={() => onRemoteAction(selectedIp, 'ping')}
                    className="p-2.5 rounded-xl border border-zinc-500/30 bg-zinc-500/10 hover:bg-zinc-500/20 text-zinc-300 font-bold text-[11.5px] flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
                    title={lang === 'ko' ? '연속 콘솔 Ping 진단 (ping -t IP)' : 'Continuous Console Ping (ping -t IP)'}
                  >
                    <Activity className="w-4 h-4 text-zinc-400 shrink-0" />
                    <span className="truncate">{s.remotePing}</span>
                  </button>
                </div>

                <IpPortComboBar
                  ip={selectedIp}
                  openPorts={effectiveDevice?.openPorts}
                  theme={theme}
                  lang={lang}
                  showToast={showToast}
                  onOpenQuickConnectModal={(targetIp, targetPort) =>
                    onOpenQuickConnectPort({ ip: targetIp, port: targetPort })
                  }
                />
              </section>
            );
          })()}

          {/* Feature 2: Wake-on-LAN (WoL) */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className={`text-[10px] font-black ${t.textMuted} uppercase tracking-wider flex items-center gap-1`}>
                <Power className="w-4 h-4 text-amber-400" />
                <span>{s.wolTitle}</span>
              </span>
              {!featureGates.remoteBootWoL ? (
                <button
                  onClick={() => onRequirePro('remoteBootWoL', selectedIp)}
                  className="px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/40 hover:bg-amber-500/30 transition-all flex items-center gap-1 cursor-pointer"
                  title="Pro 라이선스 활성화 필요"
                >
                  <Key className="w-3 h-3" />
                  <span>{lang === 'ko' ? 'PRO 전용' : 'PRO Only'}</span>
                </button>
              ) : (
                <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  {lang === 'ko' ? 'PRO 활성' : 'PRO Active'}
                </span>
              )}
            </div>
            <button
              onClick={() => onSendWakeOnLan(effectiveMac, selectedIp)}
              disabled={isSendingWol || (featureGates.remoteBootWoL && (!effectiveMac || effectiveMac === 'Unknown'))}
              className={`w-full py-2.5 text-xs px-3 rounded-xl border font-black uppercase flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer ${
                !featureGates.remoteBootWoL
                  ? theme === 'beige' || theme === 'white'
                    ? 'border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-800 active:scale-98'
                    : 'border-amber-500/40 bg-gradient-to-r from-amber-500/10 via-amber-500/20 to-amber-500/10 hover:border-amber-400 text-amber-300 hover:shadow-amber-500/10 active:scale-98'
                  : !effectiveMac || effectiveMac === 'Unknown'
                  ? theme === 'beige' || theme === 'white'
                    ? 'opacity-50 cursor-not-allowed border-slate-300 bg-slate-100 text-slate-500'
                    : 'opacity-40 cursor-not-allowed border-zinc-700 bg-zinc-800 text-zinc-400'
                  : theme === 'beige' || theme === 'white'
                  ? 'border-amber-400 bg-amber-100 hover:bg-amber-200 active:scale-95 text-amber-900'
                  : 'border-amber-500/50 bg-amber-500/20 hover:bg-amber-500/30 active:scale-95 text-amber-300'
              }`}
              title={
                !featureGates.remoteBootWoL
                  ? lang === 'ko'
                    ? '원격 부팅(WoL)은 PRO 라이선스 전용 기능입니다. 클릭하여 Pro 라이선스를 활성화하세요.'
                    : 'Remote Boot (WoL) requires PRO license. Click to activate.'
                  : effectiveMac && effectiveMac !== 'Unknown'
                  ? lang === 'ko'
                    ? 'UDP 9/7 브로드캐스트로 Magic Packet을 발송하여 원격 장비를 부팅합니다'
                    : 'Broadcast Magic Packet over UDP 9/7 to boot remote device'
                  : lang === 'ko'
                  ? 'MAC 주소가 확인되지 않아 WoL을 발송할 수 없습니다'
                  : 'Cannot send WoL because MAC address is unknown'
              }
            >
              {!featureGates.remoteBootWoL ? (
                <>
                  <Key className="w-4 h-4 text-amber-400" />
                  <span>
                    {s.wolSendBtn} ({lang === 'ko' ? 'PRO 필요' : 'Requires PRO'})
                  </span>
                </>
              ) : (
                <>
                  <Zap className={`w-4 h-4 text-amber-400 ${isSendingWol ? 'animate-bounce' : ''}`} />
                  <span>
                    {isSendingWol ? (lang === 'ko' ? '매직 패킷 발송 중...' : 'Sending Magic Packet...') : s.wolSendBtn}
                  </span>
                </>
              )}
            </button>
            {!featureGates.remoteBootWoL ? (
              <div
                className={`text-[9.5px] ${
                  theme === 'beige' || theme === 'white' ? 'text-amber-700' : 'text-amber-400/80'
                } text-center`}
              >
                💡{' '}
                {lang === 'ko'
                  ? 'PC/서버 원격 부팅(WoL)은 PRO 에디션 이상에서 이용하실 수 있습니다.'
                  : 'Remote Boot (WoL) is available in PRO edition.'}
              </div>
            ) : (
              effectiveMac &&
              effectiveMac !== 'Unknown' && (
                <div className="text-[9.5px] opacity-60 text-center mono">
                  Target MAC: {effectiveMac}{' '}
                  {selectedDiffStatus === 'offline' && (lang === 'ko' ? '(이전 기록)' : '(Previous)')} (Broadcast UDP
                  9/7)
                </div>
              )
            )}
          </section>

          {/* Technical Details */}
          <section className="space-y-2">
            <span className={`text-[10px] font-black ${t.textMuted} uppercase tracking-wider`}>
              {s.technicalDetails}
            </span>
            <div
              className={`p-4 ${
                theme === 'beige'
                  ? 'bg-[#fcf8f2] border-[#e6d0a7]'
                  : theme === 'white'
                  ? 'bg-slate-50 border-slate-200 text-slate-800'
                  : 'bg-slate-950 border-slate-800'
              } rounded-xl border space-y-3.5 shadow-sm`}
            >
              <div className="flex justify-between items-center">
                <span className={`${t.textMuted} text-[10px] uppercase font-bold`}>{s.address}</span>
                <div className="flex items-center gap-1.5">
                  <a
                    href={`http://${selectedIp}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-black mono text-sky-500 hover:text-sky-400 hover:underline flex items-center gap-1 group/link"
                    title={lang === 'ko' ? '새 탭에서 열기' : 'Open in new tab'}
                  >
                    {selectedIp}
                    <ExternalLink className="w-3.5 h-3.5 opacity-50 group-hover/link:opacity-100 inline transition-opacity" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onCopyIpAddress(selectedIp)}
                    className={`p-1 px-1.5 rounded-lg border text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                      copiedIp === selectedIp
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 ring-1 ring-emerald-500/30'
                        : theme === 'beige'
                        ? 'bg-[#f5ebd6] hover:bg-[#ebdcc0] border-[#dfcaa7] text-[#5c4a37]'
                        : theme === 'white'
                        ? 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                        : 'bg-white/5 hover:bg-white/15 border-white/10 text-zinc-300 hover:text-white'
                    }`}
                    title={lang === 'ko' ? `IP 주소 (${selectedIp}) 복사` : `Copy IP Address (${selectedIp})`}
                  >
                    {copiedIp === selectedIp ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3 text-sky-400" />
                    )}
                    <span>
                      {copiedIp === selectedIp
                        ? lang === 'ko'
                          ? '복사됨'
                          : 'Copied'
                        : lang === 'ko'
                        ? '복사'
                        : 'Copy'}
                    </span>
                  </button>
                </div>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className={`${t.textMuted} text-[10px] uppercase font-bold shrink-0`}>{s.macInfo}</span>
                <div className="text-right min-w-0">
                  <span className="text-xs font-black font-mono tabular-nums text-emerald-500">
                    {effectiveMac || 'Unknown'}
                  </span>
                  {selectedDiffStatus === 'offline' && effectiveMac && (
                    <span className="text-[8.5px] text-rose-400 font-bold ml-1">
                      ({lang === 'ko' ? '이전 기준' : 'Baseline'})
                    </span>
                  )}
                </div>
              </div>
              {(effectiveDevice?.switchPort || (selectedIp === localIpInfo?.ip && localAttachment)) &&
                (() => {
                  const isLocalHost = selectedIp === localIpInfo?.ip;
                  const matchedSnmpSw = effectiveDevice?.switchIp
                    ? snmpL2Map?.switches?.find((sw) => sw.switchIp === effectiveDevice.switchIp)
                    : undefined;
                  const matchedSnmpPort = matchedSnmpSw?.ports?.find((p) => p.portName === effectiveDevice?.switchPort);
                  const vlan = effectiveDevice?.switchPort ? effectiveDevice.switchVlanId : localAttachment?.vlanId;
                  const voiceVlan = isLocalHost ? localAttachment?.voiceVlanId : undefined;
                  const speed = effectiveDevice?.switchPort
                    ? effectiveDevice.switchPortSpeedMbps
                    : localAttachment?.speedMbps;
                  const poeWatts = matchedSnmpPort?.poePowerMw
                    ? Number((matchedSnmpPort.poePowerMw / 1000).toFixed(1))
                    : isLocalHost
                    ? localAttachment?.poePowerWatts
                    : undefined;
                  const lagParent =
                    matchedSnmpPort?.lagParentPort || (isLocalHost ? localAttachment?.lagParentPort : undefined);
                  const vendorStr =
                    matchedSnmpSw?.vendorName || (isLocalHost ? localAttachment?.hubVendor : undefined);
                  const modelStr =
                    matchedSnmpSw?.hardwareModel || (isLocalHost ? localAttachment?.hubModel : undefined);
                  const osStr =
                    matchedSnmpSw?.firmwareVersion || (isLocalHost ? localAttachment?.hubOsVersion : undefined);
                  const protoLabel =
                    isLocalHost && localAttachment?.protocolLabel
                      ? localAttachment.protocolLabel
                      : effectiveDevice?.switchPort
                      ? 'SNMP L2'
                      : 'Passive L2';
                  const isHubSuspect = Boolean(
                    snmpL2Map?.hostMapByIp?.[selectedIp]?.isUnmanagedHubSuspect ||
                      (isLocalHost && localAttachment?.viaUnmanagedHub)
                  );
                  return (
                    <div className="border-t border-current border-opacity-5 pt-3 space-y-1.5">
                      <div className="flex justify-between items-start gap-2">
                        <span
                          className={`${t.textMuted} text-[10px] uppercase font-bold shrink-0 flex items-center gap-1`}
                        >
                          <Cable className="w-3.5 h-3.5 text-cyan-400" />
                          <span>{protoLabel}</span>
                        </span>
                        <div className="text-right min-w-0 font-mono tabular-nums">
                          <span className="text-[11px] font-black text-cyan-400 truncate block">
                            {effectiveDevice?.switchPort
                              ? `${effectiveDevice.switchName || effectiveDevice.switchIp} · ${effectiveDevice.switchPort}`
                              : `${localAttachment?.hubName}${
                                  localAttachment?.hubIp ? ` (${localAttachment.hubIp})` : ''
                                } · ${localAttachment?.portName}`}
                          </span>
                          {[
                            vendorStr,
                            modelStr,
                            osStr,
                            vlan ? `VLAN ${vlan}` : '',
                            voiceVlan ? `Voice V${voiceVlan}` : '',
                            speed ? `${speed}Mbps` : '',
                            typeof poeWatts === 'number' && poeWatts > 0 ? `PoE ${poeWatts.toFixed(1)}W` : '',
                            lagParent ? `LAG ${lagParent}` : '',
                            isHubSuspect ? (lang === 'ko' ? '비관리형 허브 경유 추정' : 'Via Unmanaged Hub') : '',
                          ].filter(Boolean).length > 0 && (
                            <span className="text-[9.5px] opacity-75 block truncate">
                              {[
                                vendorStr,
                                modelStr,
                                osStr,
                                vlan ? `VLAN ${vlan}` : '',
                                voiceVlan ? `Voice V${voiceVlan}` : '',
                                speed ? `${speed}Mbps` : '',
                                typeof poeWatts === 'number' && poeWatts > 0 ? `PoE ${poeWatts.toFixed(1)}W` : '',
                                lagParent ? `LAG ${lagParent}` : '',
                                isHubSuspect ? (lang === 'ko' ? '비관리형 허브 경유 추정' : 'Via Unmanaged Hub') : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </div>
                      </div>
                      {isLocalHost && localAttachment?.uplinkChain && localAttachment.uplinkChain.length > 1 && (
                        <div className="text-[9.5px] font-mono tabular-nums opacity-75 text-right truncate">
                          {localAttachment.uplinkChain
                            .map((h) => (h.remotePort ? `${h.label}(${h.remotePort})` : h.label))
                            .join(' → ')}
                        </div>
                      )}
                      {(() => {
                        const portDiag = getSwitchPortDiagnosticForDevice({
                          ip: selectedIp,
                          device: effectiveDevice,
                          result: selectedResult,
                          snmpL2Map,
                          localIp: localIpInfo?.ip,
                          localAttachment,
                          samplesByIp: telemetrySamplesByIp,
                          thresholds: telemetryThresholds,
                        });
                        if (!portDiag || portDiag.severity === 'healthy') return null;
                        const isCrit = portDiag.severity === 'critical';
                        return (
                          <div
                            className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-bold flex items-start gap-1.5 ${
                              isCrit
                                ? theme === 'beige' || theme === 'white'
                                  ? 'bg-rose-50 border-rose-300 text-rose-800'
                                  : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                                : theme === 'beige' || theme === 'white'
                                ? 'bg-amber-50 border-amber-300 text-amber-800'
                                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <div>{lang === 'ko' ? '스위치 포트 장애/경고 감지' : 'Switch Port Diagnostic Alert'}</div>
                              <div className="font-mono text-[9.5px] font-normal opacity-90">
                                {portDiag.issues.map((iss) => (lang === 'ko' ? iss.ko : iss.en)).join(' · ')}
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                      {(() => {
                        const targetSwIp =
                          effectiveDevice?.switchIp || (isLocalHost ? localAttachment?.hubIp : undefined);
                        const targetPort =
                          effectiveDevice?.switchPort || (isLocalHost ? localAttachment?.portName : undefined);
                        return (
                          <div className="flex items-center justify-end gap-1.5 pt-1 flex-wrap">
                            {targetSwIp && featureGates.snmpL2Mapping && (
                              <button
                                type="button"
                                onClick={() => onOpenHubPanel(targetSwIp, targetPort)}
                                className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer transition-colors ${
                                  theme === 'beige' || theme === 'white'
                                    ? 'border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-800'
                                    : 'border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-400'
                                }`}
                              >
                                {lang === 'ko' ? '허브 콘솔' : 'Hub Console'}
                              </button>
                            )}
                            {targetSwIp && (
                              <button
                                type="button"
                                onClick={() => onFilterSwitchInGrid(targetSwIp, targetPort)}
                                className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer transition-colors ${
                                  theme === 'beige' || theme === 'white'
                                    ? 'border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800'
                                    : 'border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-400'
                                }`}
                              >
                                {targetPort
                                  ? lang === 'ko'
                                    ? '같은 포트 필터'
                                    : 'Filter Port'
                                  : lang === 'ko'
                                  ? '같은 스위치 필터'
                                  : 'Filter Switch'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onFocusTopologyWithFilter(selectedIp, 'l2_mapped')}
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer transition-colors ${
                                theme === 'beige' || theme === 'white'
                                  ? 'border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                                  : 'border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400'
                              }`}
                            >
                              {lang === 'ko' ? '토폴로지 L2' : 'Topo L2'}
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })()}
              {/* Manufacturer & Hybrid OUI Classification Profile */}
              <div className="border-t border-current border-opacity-5 pt-3 space-y-2.5">
                {(() => {
                  const liveClass = classifyDeviceHybrid(effectiveDevice?.vendor || '', effectiveDevice?.openPorts || [], s, {
                    ip: selectedIp,
                    hostname: effectiveDevice?.hostname,
                    mdns: effectiveDevice?.mdns,
                    mdnsServices: effectiveDevice?.mdnsServices,
                    webTitle: effectiveDevice?.webTitle,
                    httpHeaders: effectiveDevice?.httpHeaders,
                    tlsCertInfo: effectiveDevice?.tlsCertInfo,
                    upnp: effectiveDevice?.upnp,
                    upnpDeviceType: effectiveDevice?.upnpDeviceType,
                    wsdInfo: effectiveDevice?.wsdInfo,
                    smbOsInfo: effectiveDevice?.smbOsInfo,
                    sshBanner: effectiveDevice?.sshBanner,
                    lldpCapabilities: effectiveDevice?.lldpCapabilities,
                    ttl: effectiveDevice?.ttl,
                    snmp: effectiveDevice?.snmp,
                    udp161Open: effectiveDevice?.udp161Open,
                    snmpSysDescr: effectiveDevice?.snmpSysDescr,
                    snmpSysObjectId: effectiveDevice?.snmpSysObjectId,
                    mac: effectiveMac,
                    realVendor: effectiveDevice?.realVendor,
                    chipsetVendor: effectiveDevice?.chipsetVendor,
                    vendorSource: effectiveDevice?.vendorSource,
                    ouiBlockType: effectiveDevice?.ouiBlockType,
                    ouiPrefix: effectiveDevice?.ouiPrefix,
                    isRandomizedMac: effectiveDevice?.isRandomizedMac,
                    lang,
                  });
                  const hasRealBrand = Boolean(
                    effectiveDevice?.realVendor &&
                      effectiveDevice.realVendor !== (effectiveDevice.chipsetVendor || effectiveDevice.vendor)
                  );
                  const isRealPrimary =
                    vendorPriorityMode === 'real' || (vendorPriorityMode === 'auto' && hasRealBrand);
                  const blockType = effectiveDevice?.ouiBlockType || liveClass.ouiBlockType || 'UNKNOWN';
                  const ouiPrefix =
                    effectiveDevice?.ouiPrefix ||
                    liveClass.ouiPrefix ||
                    (effectiveMac && effectiveMac.length >= 8 ? effectiveMac.substring(0, 8).toUpperCase() : '');
                  const isRandomMac = effectiveDevice?.isRandomizedMac ?? liveClass.isRandomizedMac ?? false;
                  const isChipsetOem = effectiveDevice?.isChipsetOem ?? liveClass.isChipsetOem ?? false;
                  const reasons = effectiveDevice?.classificationReasons?.length
                    ? effectiveDevice.classificationReasons
                    : liveClass.classificationReasons || [];
                  const overallConfidence = effectiveDevice?.confidenceScore || liveClass.confidenceScore || 75;
                  const visibleReasons = showAllClassificationReasons ? reasons : reasons.slice(0, 3);
                  const blockLabel =
                    blockType === 'MA-S'
                      ? lang === 'ko'
                        ? 'MA-S (36비트 정밀)'
                        : 'MA-S (36-bit)'
                      : blockType === 'MA-M'
                      ? lang === 'ko'
                        ? 'MA-M (28비트 중형)'
                        : 'MA-M (28-bit)'
                      : blockType === 'MA-L'
                      ? lang === 'ko'
                        ? 'MA-L (24비트 표준)'
                        : 'MA-L (24-bit)'
                      : blockType === 'LAA'
                      ? lang === 'ko'
                        ? 'LAA (랜덤 MAC)'
                        : 'LAA (Randomized)'
                      : blockType === 'LAA-VM'
                      ? lang === 'ko'
                        ? '가상화 LAA NIC'
                        : 'Virtual LAA NIC'
                      : blockType === 'PRIVATE'
                      ? lang === 'ko'
                        ? 'IEEE Private 블록'
                        : 'IEEE Private Block'
                      : lang === 'ko'
                      ? '미등록 OUI'
                      : 'Unregistered OUI';
                  const isLightTheme = theme === 'white' || theme === 'beige';

                  return (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`${t.textMuted} text-[10px] uppercase font-black tracking-wider flex items-center gap-1`}>
                          <Cpu className="w-3.5 h-3.5 text-sky-400" />
                          <span>{lang === 'ko' ? '제조사 및 칩셋 프로필' : 'Vendor & Chipset Profile'}</span>
                        </span>
                        <span
                          className={`text-[10px] font-mono tabular-nums font-bold ${
                            isRandomMac
                              ? 'text-amber-500'
                              : hasRealBrand
                              ? isRealPrimary
                                ? 'text-sky-500'
                                : 'text-amber-500'
                              : 'text-emerald-500'
                          }`}
                        >
                          {isRandomMac
                            ? lang === 'ko'
                              ? 'LAA 랜덤 MAC 감지'
                              : 'LAA Random MAC'
                            : hasRealBrand
                            ? isRealPrimary
                              ? lang === 'ko'
                                ? `완제품 우선 · ${effectiveDevice?.realVendorConfidence || 99}%`
                                : `Brand Focus · ${effectiveDevice?.realVendorConfidence || 99}%`
                              : lang === 'ko'
                              ? `칩셋 OUI 우선 · ${effectiveDevice?.chipsetConfidence || 85}%`
                              : `OUI Focus · ${effectiveDevice?.chipsetConfidence || 85}%`
                            : lang === 'ko'
                            ? `${blockType} 식별 · ${effectiveDevice?.chipsetConfidence || liveClass.chipsetConfidence}%`
                            : `${blockType} Matched · ${effectiveDevice?.chipsetConfidence || liveClass.chipsetConfidence}%`}
                        </span>
                      </div>

                      {/* LAA Randomized MAC Backtracking Notice (unboxed clean alert strip) */}
                      {isRandomMac && (
                        <div
                          className={`px-3 py-2 rounded-lg border text-[11px] leading-snug ${
                            isLightTheme
                              ? 'bg-amber-50 border-amber-200 text-amber-900'
                              : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                          }`}
                        >
                          <div className="font-bold flex items-center justify-between gap-2">
                            <span>
                              {lang === 'ko' ? '프라이버시 랜덤 MAC (LAA) 감지' : 'Privacy Randomized MAC (LAA)'}
                            </span>
                            <span className="font-mono tabular-nums text-[10px] opacity-80">{ouiPrefix}</span>
                          </div>
                          <p className="text-[10px] opacity-80 mt-0.5">
                            {lang === 'ko'
                              ? '스마트폰·노트북의 MAC 무작위화 주소입니다. mDNS·호스트명·포트 신호를 역추적하여 기기 유형을 보정했습니다.'
                              : 'Locally administered randomized MAC. Device identity restored via mDNS, hostname, and port backtracking.'}
                          </p>
                        </div>
                      )}

                      {hasRealBrand ? (
                        <div className="space-y-2">
                          {/* Card 1: Real Manufacturer (SSDP / mDNS) */}
                          <div
                            className={`p-3 rounded-xl transition-all duration-200 relative border ${
                              isRealPrimary
                                ? isLightTheme
                                  ? 'bg-sky-50 border-sky-400 text-slate-900'
                                  : 'bg-sky-500/15 border-sky-400 text-sky-100'
                                : isLightTheme
                                ? 'bg-white border-slate-200 text-slate-700 opacity-85 hover:opacity-100'
                                : 'bg-sky-950/20 border-sky-500/20 opacity-80 hover:opacity-100'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <div className="flex items-center gap-1.5 min-w-0 text-[10px]">
                                <span
                                  className={`font-black uppercase tracking-wide ${
                                    isRealPrimary ? (isLightTheme ? 'text-sky-700' : 'text-sky-300') : 'text-sky-500'
                                  }`}
                                >
                                  {lang === 'ko' ? '실제 완제품 제조사' : 'Real Brand'}
                                </span>
                                <span aria-hidden="true" className="opacity-40">
                                  ·
                                </span>
                                <span className="font-mono text-[10px] opacity-75 truncate">
                                  {effectiveDevice?.vendorSource || 'UPnP XML'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onCopyVendorName(effectiveDevice?.realVendor || '')}
                                  className="p-1 rounded text-[9px] font-bold bg-sky-500/20 hover:bg-sky-500/40 text-sky-400 border border-sky-500/30 transition-all cursor-pointer flex items-center gap-0.5"
                                  title={
                                    lang === 'ko'
                                      ? `실제 제조사명 '${effectiveDevice?.realVendor}' 복사`
                                      : 'Copy brand name'
                                  }
                                >
                                  <Copy className="w-2.5 h-2.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSaveNickname(effectiveMac, selectedIp, effectiveDevice?.realVendor)}
                                  className="px-1.5 py-0.5 rounded text-[9px] font-black bg-sky-500 hover:bg-sky-400 text-black border border-sky-400 transition-all cursor-pointer shadow-sm active:scale-95 shrink-0"
                                  title={
                                    lang === 'ko'
                                      ? `실제 제조사 '${effectiveDevice?.realVendor}'를 이 장치 이름으로 설정`
                                      : `Set '${effectiveDevice?.realVendor}' as device name`
                                  }
                                >
                                  {lang === 'ko' ? '적용 ↵' : 'Apply ↵'}
                                </button>
                              </div>
                            </div>
                            <div className="text-sm font-black truncate">{effectiveDevice?.realVendor}</div>
                            <div className="flex items-center justify-between text-[10px] opacity-75 mt-1 border-t border-sky-500/15 pt-1">
                              <span>
                                {lang === 'ko' ? 'UPnP/mDNS 프로토콜 분석 기반' : 'Identified via UPnP/mDNS payloads'}
                              </span>
                              <span className="font-mono tabular-nums font-bold text-sky-500">
                                {effectiveDevice?.realVendorConfidence || 99}%
                              </span>
                            </div>
                          </div>

                          {/* Card 2: Chipset Vendor (IEEE OUI) */}
                          <div
                            className={`p-3 rounded-xl transition-all duration-200 relative border ${
                              !isRealPrimary
                                ? isLightTheme
                                  ? 'bg-amber-50 border-amber-400 text-slate-900'
                                  : 'bg-amber-500/15 border-amber-400 text-amber-100'
                                : isLightTheme
                                ? 'bg-white border-slate-200 text-slate-700 opacity-85 hover:opacity-100'
                                : 'bg-zinc-900/50 border-zinc-800 text-zinc-300 opacity-80 hover:opacity-100'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <div className="flex items-center gap-1.5 min-w-0 text-[10px]">
                                <span
                                  className={`font-black uppercase tracking-wide ${
                                    !isRealPrimary ? 'text-amber-500' : 'opacity-75'
                                  }`}
                                >
                                  {isChipsetOem
                                    ? lang === 'ko'
                                      ? '칩셋 OEM (OUI)'
                                      : 'Chipset OEM (OUI)'
                                    : lang === 'ko'
                                    ? '하드웨어 OUI'
                                    : 'Hardware OUI'}
                                </span>
                                {ouiPrefix && (
                                  <>
                                    <span aria-hidden="true" className="opacity-40">
                                      ·
                                    </span>
                                    <span className="font-mono tabular-nums opacity-75">
                                      {ouiPrefix} / {blockType}
                                    </span>
                                  </>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  onCopyVendorName(effectiveDevice?.chipsetVendor || effectiveDevice?.vendor || '')
                                }
                                className="p-1 rounded text-[9px] font-bold bg-zinc-500/15 hover:bg-zinc-500/25 border border-current/15 transition-all cursor-pointer flex items-center gap-0.5 shrink-0"
                                title={lang === 'ko' ? '칩셋 제조사명 복사' : 'Copy chipset vendor'}
                              >
                                <Copy className="w-2.5 h-2.5" />
                              </button>
                            </div>
                            <div className="text-xs font-bold truncate">
                              {effectiveDevice?.chipsetVendor || effectiveDevice?.vendor || 'Unknown Hardware Vendor'}
                            </div>
                            <div className="flex items-center justify-between text-[10px] opacity-75 mt-1 border-t border-current/10 pt-1">
                              <span>{blockLabel}</span>
                              <span className="font-mono tabular-nums text-amber-500 font-bold">
                                {effectiveDevice?.chipsetConfidence || liveClass.chipsetConfidence}%
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        /* Single Unified Vendor Card */
                        <div
                          className={`p-3 rounded-xl border relative space-y-1 ${
                            theme === 'beige'
                              ? 'bg-[#f5ebd6]/70 border-[#dfcaa7] text-[#3d2914]'
                              : theme === 'white'
                              ? 'bg-white border-slate-200 text-slate-900'
                              : 'bg-zinc-900/50 border-zinc-800 text-zinc-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[10px] min-w-0">
                              <span className={`${t.textMuted} uppercase font-bold`}>
                                {isRandomMac
                                  ? lang === 'ko'
                                    ? '랜덤 MAC 식별'
                                    : 'Randomized MAC'
                                  : isChipsetOem
                                  ? lang === 'ko'
                                    ? '칩셋 OEM 제조사'
                                    : 'Chipset OEM (OUI)'
                                  : lang === 'ko'
                                  ? '통합 제조사 (IEEE OUI)'
                                  : 'Vendor (IEEE OUI)'}
                              </span>
                              {ouiPrefix && (
                                <>
                                  <span aria-hidden="true" className="opacity-40">
                                    ·
                                  </span>
                                  <span className="font-mono tabular-nums opacity-75">{ouiPrefix}</span>
                                </>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => onCopyVendorName(effectiveDevice?.vendor || 'Unknown')}
                              className="p-1 rounded text-[9px] font-bold bg-zinc-500/15 hover:bg-zinc-500/25 border border-current/15 transition-all cursor-pointer flex items-center gap-0.5 shrink-0"
                              title={lang === 'ko' ? '제조사명 복사' : 'Copy vendor name'}
                            >
                              <Copy className="w-2.5 h-2.5" />
                            </button>
                          </div>
                          <div className="text-sm font-bold truncate">
                            {effectiveDevice?.vendor || 'Unknown Vendor'}
                          </div>
                          <div className="flex items-center justify-between text-[10px] opacity-75 border-t border-current/10 pt-1">
                            <span>
                              {blockLabel}
                              {isChipsetOem ? (lang === 'ko' ? ' · 칩셋 모듈' : ' · Chipset OEM') : ''}
                            </span>
                            <span className="font-mono tabular-nums text-emerald-500 font-bold">
                              {effectiveDevice?.chipsetConfidence || liveClass.chipsetConfidence}%
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Classification Confidence & Evidence Breakdown */}
                      <div
                        className={`p-3 rounded-xl border space-y-2 ${
                          theme === 'beige'
                            ? 'bg-[#fcf8f2] border-[#e6d0a7] text-[#3d2914]'
                            : theme === 'white'
                            ? 'bg-white border-slate-200 text-slate-900'
                            : 'bg-black/25 border-white/10 text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`${t.textMuted} text-[10px] uppercase font-black tracking-wider`}>
                            {lang === 'ko' ? '장치 구분 신뢰도 & 판별 근거' : 'Classification Confidence & Evidence'}
                          </span>
                          <span
                            className={`font-mono tabular-nums text-xs font-black ${
                              overallConfidence >= 85
                                ? 'text-emerald-500'
                                : overallConfidence >= 65
                                ? 'text-sky-500'
                                : 'text-amber-500'
                            }`}
                          >
                            {overallConfidence}% (
                            {overallConfidence >= 85
                              ? lang === 'ko'
                                ? '높음'
                                : 'High'
                              : overallConfidence >= 65
                              ? lang === 'ko'
                                ? '보통'
                                : 'Medium'
                              : lang === 'ko'
                              ? '추정'
                              : 'Estimated'}
                            )
                          </span>
                        </div>

                        <div className="w-full h-1.5 rounded-full overflow-hidden bg-zinc-500/20">
                          <div
                            className={`h-full transition-all duration-300 ${
                              overallConfidence >= 85
                                ? 'bg-emerald-500'
                                : overallConfidence >= 65
                                ? 'bg-sky-500'
                                : 'bg-amber-500'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(8, overallConfidence))}%` }}
                          />
                        </div>

                        {reasons.length > 0 ? (
                          <div className="space-y-1.5 pt-1 border-t border-current/10">
                            {visibleReasons.map((reason, rIdx) => (
                              <div
                                key={`${reason.source}-${rIdx}`}
                                className="flex items-start justify-between gap-2 text-[11px] leading-snug"
                              >
                                <div className="flex items-baseline gap-1.5 min-w-0">
                                  <span className="font-mono tabular-nums text-[9.5px] font-bold uppercase text-sky-500 shrink-0">
                                    [{reason.source}]
                                  </span>
                                  <span className="opacity-90 break-words">{reason.detail}</span>
                                </div>
                                <span className="font-mono tabular-nums text-[10px] font-bold text-emerald-500 shrink-0">
                                  +{reason.weight}
                                </span>
                              </div>
                            ))}
                            {reasons.length > 3 && (
                              <button
                                type="button"
                                onClick={onToggleShowAllClassificationReasons}
                                className="text-[10px] font-bold text-sky-500 hover:text-sky-400 transition-colors cursor-pointer pt-0.5"
                              >
                                {showAllClassificationReasons
                                  ? lang === 'ko'
                                    ? '근거 접기 ▲'
                                    : 'Show less ▲'
                                  : lang === 'ko'
                                  ? `모든 근거 보기 (+${reasons.length - 3}건) ▼`
                                  : `Show all evidence (+${reasons.length - 3}) ▼`}
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="text-[10.5px] opacity-65 pt-1 border-t border-current/10">
                            {lang === 'ko'
                              ? '단일 기본 응답만 수신되었습니다. 정밀 스캔 실행 시 포트 및 mDNS 근거가 보강됩니다.'
                              : 'Only basic response received. Enable Deep Scan to gather port and mDNS signals.'}
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
              <div className="flex justify-between items-center border-t border-current border-opacity-5 pt-3">
                <span className={`${t.textMuted} text-[10px] uppercase font-bold`}>{s.os}</span>
                <span className="text-xs font-bold">{effectiveDevice?.os || 'Unknown'}</span>
              </div>
              {(effectiveDevice?.deviceModel || effectiveDevice?.deviceType) && (
                <div className="flex justify-between items-center border-t border-current border-opacity-5 pt-3">
                  <span className={`${t.textMuted} text-[10px] uppercase font-bold`}>
                    {lang === 'ko' ? '기기 모델/분류' : 'Device Model / Type'}
                  </span>
                  <div className="flex items-center gap-1.5 min-w-0 ml-4">
                    <span className="text-xs font-black text-sky-400 truncate text-right">
                      {effectiveDevice.deviceModel
                        ? `${effectiveDevice.deviceModel} (${effectiveDevice.deviceType})`
                        : effectiveDevice.deviceType}
                    </span>
                    {effectiveDevice.deviceModel && (
                      <button
                        type="button"
                        onClick={() => onSaveNickname(effectiveMac, selectedIp, effectiveDevice.deviceModel)}
                        className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-500/20 hover:bg-sky-500/40 text-sky-300 border border-sky-500/30 shrink-0 transition-colors cursor-pointer"
                        title={
                          lang === 'ko'
                            ? `기기 모델 '${effectiveDevice.deviceModel}'을 이 장치 이름으로 설정`
                            : `Set model '${effectiveDevice.deviceModel}' as device name`
                        }
                      >
                        {lang === 'ko' ? '적용 ↵' : 'Apply ↵'}
                      </button>
                    )}
                  </div>
                </div>
              )}
              {effectiveDevice?.mdns && (
                <div className="flex justify-between items-center border-t border-current border-opacity-5 pt-3">
                  <span className={`${t.textMuted} text-[10px] uppercase font-bold`}>mDNS</span>
                  <div className="flex items-center gap-1.5 min-w-0 ml-4">
                    <span className="text-xs font-bold truncate text-sky-500">{effectiveDevice.mdns}</span>
                    <button
                      type="button"
                      onClick={() => onSaveNickname(effectiveMac, selectedIp, effectiveDevice.mdns)}
                      className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-500/20 hover:bg-sky-500/40 text-sky-300 border border-sky-500/30 shrink-0 transition-colors cursor-pointer"
                      title={
                        lang === 'ko'
                          ? `mDNS 이름 '${effectiveDevice.mdns}'을 이 장치 이름으로 설정`
                          : `Set mDNS name '${effectiveDevice.mdns}' as device name`
                      }
                    >
                      {lang === 'ko' ? '적용 ↵' : 'Apply ↵'}
                    </button>
                  </div>
                </div>
              )}
              {effectiveDevice?.upnp && (
                <div className="flex justify-between items-center border-t border-current border-opacity-5 pt-3">
                  <span className={`${t.textMuted} text-[10px] uppercase font-bold`}>UPnP</span>
                  <div className="flex items-center gap-1.5 min-w-0 ml-4">
                    <span className="text-xs font-bold truncate text-purple-500">{effectiveDevice.upnp}</span>
                    <button
                      type="button"
                      onClick={() => onSaveNickname(effectiveMac, selectedIp, effectiveDevice.upnp)}
                      className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-purple-500/20 hover:bg-purple-500/40 text-purple-300 border border-purple-500/30 shrink-0 transition-colors cursor-pointer"
                      title={
                        lang === 'ko'
                          ? `UPnP 이름 '${effectiveDevice.upnp}'을 이 장치 이름으로 설정`
                          : `Set UPnP name '${effectiveDevice.upnp}' as device name`
                      }
                    >
                      {lang === 'ko' ? '적용 ↵' : 'Apply ↵'}
                    </button>
                  </div>
                </div>
              )}
              {effectiveDevice?.snmp && (
                <div className="flex justify-between items-center border-t border-current border-opacity-5 pt-3">
                  <span className={`${t.textMuted} text-[10px] uppercase font-bold`}>SNMP</span>
                  <div className="flex items-center gap-1.5 min-w-0 ml-4">
                    <span className="text-xs font-bold truncate text-amber-500">{effectiveDevice.snmp}</span>
                    <button
                      type="button"
                      onClick={() => onSaveNickname(effectiveMac, selectedIp, effectiveDevice.snmp)}
                      className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 hover:bg-amber-500/40 text-amber-300 border border-amber-500/30 shrink-0 transition-colors cursor-pointer"
                      title={
                        lang === 'ko'
                          ? `SNMP 이름 '${effectiveDevice.snmp}'을 이 장치 이름으로 설정`
                          : `Set SNMP name '${effectiveDevice.snmp}' as device name`
                      }
                    >
                      {lang === 'ko' ? '적용 ↵' : 'Apply ↵'}
                    </button>
                  </div>
                </div>
              )}
              {effectiveDevice?.nameSource && effectiveDevice.nameSource !== 'UNKNOWN' && (
                <div className="flex justify-between items-center border-t border-current border-opacity-5 pt-3">
                  <span className={`${t.textMuted} text-[10px] uppercase font-bold`}>
                    {lang === 'ko' ? '이름 식별 출처' : 'Name Source'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSaveNickname(effectiveMac, selectedIp, effectiveDevice.hostname)}
                    className={`px-2 py-0.5 rounded font-black text-xs border transition-all hover:scale-105 active:scale-95 cursor-pointer ${
                      effectiveDevice.nameSource === 'SMB'
                        ? 'bg-blue-500/20 text-blue-400 border-blue-500/40 hover:bg-blue-500/30'
                        : effectiveDevice.nameSource === 'NETBIOS'
                        ? 'bg-indigo-500/20 text-indigo-400 border-indigo-500/40 hover:bg-indigo-500/30'
                        : effectiveDevice.nameSource === 'MDNS'
                        ? 'bg-purple-500/20 text-purple-400 border-purple-500/40 hover:bg-purple-500/30'
                        : effectiveDevice.nameSource === 'WSD' || effectiveDevice.nameSource === 'UPNP'
                        ? 'bg-amber-500/20 text-amber-400 border-amber-500/40 hover:bg-amber-500/30'
                        : effectiveDevice.nameSource === 'SNMP'
                        ? 'bg-orange-500/20 text-orange-400 border-orange-500/40 hover:bg-orange-500/30'
                        : effectiveDevice.nameSource === 'WEB'
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/30'
                        : 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40 hover:bg-cyan-500/30'
                    }`}
                    title={
                      lang === 'ko'
                        ? `클릭하여 "${effectiveDevice.hostname}"(출처: ${effectiveDevice.nameSource})을 이 장치 이름으로 적용`
                        : `Click to apply "${effectiveDevice.hostname}" (Source: ${effectiveDevice.nameSource})`
                    }
                  >
                    {effectiveDevice.nameSource} (
                    {effectiveDevice.nameSource === 'SMB'
                      ? 'SMB NTLMSSP'
                      : effectiveDevice.nameSource === 'NETBIOS'
                      ? 'NetBIOS UDP 137'
                      : effectiveDevice.nameSource === 'MDNS'
                      ? 'mDNS Bonjour'
                      : effectiveDevice.nameSource === 'WSD'
                      ? 'WS-Discovery'
                      : effectiveDevice.nameSource === 'UPNP'
                      ? 'UPnP SSDP'
                      : effectiveDevice.nameSource === 'SNMP'
                      ? 'SNMP sysName'
                      : effectiveDevice.nameSource === 'WEB'
                      ? 'Web Title / TLS'
                      : 'DNS PTR'}
                    ) ↵
                  </button>
                </div>
              )}
              {effectiveDevice?.hostnameSources && Object.keys(effectiveDevice.hostnameSources).length > 0 && (
                <div className="border-t border-current border-opacity-5 pt-3 space-y-1.5">
                  <span className={`${t.textMuted} text-[9.5px] uppercase font-bold block`}>
                    {lang === 'ko'
                      ? `탐색된 프로토콜별 이름 목록 (${Object.keys(effectiveDevice.hostnameSources).length}개 채널) - 클릭 시 즉시 적용`
                      : `Discovered Protocol Names (${Object.keys(effectiveDevice.hostnameSources).length} channels) - Click to apply`}
                  </span>
                  <div
                    className={`space-y-1 p-2.5 rounded-lg font-mono text-[11px] border ${
                      theme === 'white'
                        ? 'bg-slate-100 border-slate-200'
                        : theme === 'beige'
                        ? 'bg-[#f5ebd6]/60 border-[#e6d0a7]'
                        : 'bg-black/20 border-white/5'
                    }`}
                  >
                    {Object.entries(effectiveDevice.hostnameSources).map(([src, nm]) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => onSaveNickname(effectiveMac, selectedIp, nm)}
                        className="w-full flex justify-between items-center py-1 px-1.5 rounded hover:bg-white/10 active:bg-white/20 transition-all cursor-pointer group/nameitem text-left border border-transparent hover:border-sky-500/30"
                        title={
                          lang === 'ko'
                            ? `클릭하여 "${nm}" 이름(출처: ${src})을 이 장치의 기본 별칭/이름으로 지정`
                            : `Click to assign "${nm}" (${src}) as device name`
                        }
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`px-1.5 py-0.2 rounded font-black text-[9px] border shrink-0 ${
                              src === 'SMB'
                                ? 'bg-blue-500/20 text-blue-400 border-blue-500/30'
                                : src === 'NETBIOS'
                                ? 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30'
                                : src === 'MDNS'
                                ? 'bg-purple-500/20 text-purple-400 border-purple-500/30'
                                : src === 'WSD' || src === 'UPNP'
                                ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                                : src === 'SNMP'
                                ? 'bg-orange-500/20 text-orange-400 border-orange-500/30'
                                : src === 'WEB'
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                : 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30'
                            }`}
                          >
                            [{src}]
                          </span>
                          <span className="font-bold text-sky-400 group-hover/nameitem:text-sky-300 truncate max-w-[170px]">
                            {nm}
                          </span>
                        </div>
                        <span className="text-[9.5px] font-bold text-emerald-400 opacity-60 group-hover/nameitem:opacity-100 transition-opacity shrink-0 ml-1">
                          {lang === 'ko' ? '적용 ↵' : 'Apply ↵'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Listening Ports & Port Security Audit */}
          {effectiveDevice?.openPorts && effectiveDevice.openPorts.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[10px] font-black ${t.textMuted} uppercase tracking-wider`}>
                  {s.listeningPorts}{' '}
                  {selectedDiffStatus === 'offline' && (
                    <span className="text-[8.5px] text-rose-400 font-bold ml-1">
                      ({lang === 'ko' ? '이전 기준' : 'Baseline'})
                    </span>
                  )}
                </span>
                <span className="text-[9px] opacity-65 font-mono">
                  {lang === 'ko' ? '클릭: IP:포트 조합 연결' : 'Click: IP:Port connect'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {effectiveDevice.openPorts.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => selectedIp && onOpenQuickConnectPort({ ip: selectedIp, port: p })}
                    title={
                      lang === 'ko'
                        ? `${selectedIp}:${p} 조합 연결 열기`
                        : `Open IP:Port combo connect (${selectedIp}:${p})`
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black mono transition-all cursor-pointer flex items-center gap-1 group/port ${
                      theme === 'beige'
                        ? 'bg-[#f5ebd6] text-[#b45309] hover:bg-[#e2cca7] border border-[#d4be94]'
                        : 'bg-sky-500/20 text-sky-400 border border-sky-500/30 hover:bg-sky-500/30 hover:border-sky-400 hover:text-sky-300 shadow-sm'
                    }`}
                  >
                    <span>:{p}</span>
                    <ExternalLink className="w-2.5 h-2.5 opacity-60 group-hover/port:opacity-100 transition-opacity" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Real-Time RTT Trend, Packet Loss & Warning Thresholds */}
          {(() => {
            const samples = telemetrySamplesByIp[selectedIp] || [];
            const tStats = computeDeviceTelemetryStats(samples, telemetryThresholds, {
              status: selectedResult?.status,
              latencyMs: effectiveDevice?.latency,
              missCount: selectedResult?.missCount,
            });
            const isLightTheme = theme === 'beige' || theme === 'white';
            const badgeCls =
              tStats.healthLevel === 'critical'
                ? isLightTheme
                  ? 'bg-rose-50 border-rose-300 text-rose-800'
                  : 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                : tStats.healthLevel === 'warning'
                ? isLightTheme
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                : tStats.healthLevel === 'normal'
                ? isLightTheme
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : isLightTheme
                ? 'bg-slate-100 border-slate-300 text-slate-600'
                : 'bg-white/5 border-white/10 text-slate-400';

            return (
              <section className="space-y-2 pt-2 border-t border-white/5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <Activity className="w-4 h-4 text-emerald-400" />
                    <span className={`text-[10px] font-black ${t.textMuted} uppercase tracking-wider`}>
                      {lang === 'ko' ? '실시간 RTT 추이 · 손실 추적' : 'Live RTT Trend & Loss'}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono font-bold ${badgeCls}`}>
                      {tStats.healthLevel === 'critical'
                        ? lang === 'ko'
                          ? '위험'
                          : 'CRITICAL'
                        : tStats.healthLevel === 'warning'
                        ? lang === 'ko'
                          ? '경고'
                          : 'WARN'
                        : tStats.healthLevel === 'normal'
                        ? lang === 'ko'
                          ? '정상'
                          : 'HEALTHY'
                        : lang === 'ko'
                        ? '대기'
                        : 'IDLE'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onToggleShowThresholdEditor}
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer transition-colors ${
                        isLightTheme
                          ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                      }`}
                      title={lang === 'ko' ? '지연 및 손실 경고 임계치 조정' : 'Adjust RTT & packet-loss thresholds'}
                    >
                      {lang === 'ko' ? '경고 기준' : 'Thresholds'}
                    </button>
                    <button
                      type="button"
                      data-testid="inspector-rtt-burst-btn"
                      onClick={() => void onRunDeviceRttBurst(selectedIp)}
                      disabled={isRunningRttBurst}
                      className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase tracking-tight cursor-pointer disabled:opacity-50 flex items-center gap-1 transition-colors ${
                        isLightTheme
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                      }`}
                    >
                      <RefreshCw className={`w-3 h-3 ${isRunningRttBurst ? 'animate-spin' : ''}`} />
                      <span>
                        {isRunningRttBurst
                          ? lang === 'ko'
                            ? '추적 중...'
                            : 'Probing...'
                          : lang === 'ko'
                          ? '5회 추적'
                          : '5x Probe'}
                      </span>
                    </button>
                  </div>
                </div>

                <div
                  className={`p-3 rounded-xl border space-y-2 ${
                    theme === 'beige'
                      ? 'bg-[#fcf8f2] border-[#e6d0a7] text-[#3d2711]'
                      : theme === 'white'
                      ? 'bg-slate-50 border-slate-200 text-slate-800'
                      : 'bg-black/30 border-white/10 text-slate-200'
                  }`}
                >
                  <RttSparkline
                    samples={samples}
                    thresholds={telemetryThresholds}
                    variant="detailed"
                    theme={theme}
                    lang={lang}
                  />

                  <div className="grid grid-cols-4 gap-1.5 font-mono tabular-nums text-[10px] text-center">
                    <div className="p-1.5 rounded bg-black/10">
                      <span className="opacity-65 block text-[9px]">{lang === 'ko' ? '최근' : 'Latest'}</span>
                      <strong>{tStats.latestLatencyMs !== null ? `${tStats.latestLatencyMs}ms` : '-'}</strong>
                    </div>
                    <div className="p-1.5 rounded bg-black/10">
                      <span className="opacity-65 block text-[9px]">{lang === 'ko' ? '평균/최대' : 'Avg/Max'}</span>
                      <strong>
                        {tStats.avgLatencyMs !== null ? `${tStats.avgLatencyMs}` : '-'}/
                        {tStats.maxLatencyMs !== null ? `${tStats.maxLatencyMs}ms` : '-'}
                      </strong>
                    </div>
                    <div className="p-1.5 rounded bg-black/10">
                      <span className="opacity-65 block text-[9px]">{lang === 'ko' ? '지터' : 'Jitter'}</span>
                      <strong>{tStats.jitterMs !== null ? `${tStats.jitterMs}ms` : '-'}</strong>
                    </div>
                    <div className="p-1.5 rounded bg-black/10">
                      <span className="opacity-65 block text-[9px]">{lang === 'ko' ? '패킷 손실' : 'Loss'}</span>
                      <strong
                        className={
                          tStats.packetLossPct >= telemetryThresholds.criticalLossPct
                            ? 'text-rose-500'
                            : tStats.packetLossPct >= telemetryThresholds.warnLossPct
                            ? 'text-amber-500'
                            : ''
                        }
                      >
                        {tStats.packetLossPct.toFixed(0)}% ({tStats.lossCount}/{tStats.sampleCount})
                      </strong>
                    </div>
                  </div>

                  {tStats.alertReasons.length > 0 && (
                    <div className="text-[10px] font-mono space-y-0.5 pt-0.5">
                      {tStats.alertReasons.map((reason) => (
                        <div
                          key={reason.code}
                          className={
                            reason.severity === 'critical'
                              ? isLightTheme
                                ? 'text-rose-700 font-bold'
                                : 'text-rose-400 font-bold'
                              : isLightTheme
                              ? 'text-amber-700 font-bold'
                              : 'text-amber-400 font-bold'
                          }
                        >
                          • {lang === 'ko' ? reason.ko : reason.en}
                        </div>
                      ))}
                    </div>
                  )}

                  {showThresholdEditor && (
                    <div className="pt-2 border-t border-current/10 grid grid-cols-3 gap-2 text-[10px]">
                      <label className="space-y-0.5">
                        <span className="opacity-70 block">{lang === 'ko' ? '경고 RTT(ms)' : 'Warn RTT'}</span>
                        <input
                          type="number"
                          min={5}
                          max={2000}
                          value={telemetryThresholds.warnLatencyMs}
                          onChange={(e) => onUpdateTelemetryThresholds({ warnLatencyMs: Number(e.target.value) })}
                          className={`w-full px-1.5 py-1 rounded border font-mono ${t.input}`}
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="opacity-70 block">{lang === 'ko' ? '위험 RTT(ms)' : 'Crit RTT'}</span>
                        <input
                          type="number"
                          min={10}
                          max={5000}
                          value={telemetryThresholds.criticalLatencyMs}
                          onChange={(e) => onUpdateTelemetryThresholds({ criticalLatencyMs: Number(e.target.value) })}
                          className={`w-full px-1.5 py-1 rounded border font-mono ${t.input}`}
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="opacity-70 block">{lang === 'ko' ? '손실 경고(%)' : 'Warn Loss%'}</span>
                        <input
                          type="number"
                          min={1}
                          max={90}
                          value={telemetryThresholds.warnLossPct}
                          onChange={(e) => onUpdateTelemetryThresholds({ warnLossPct: Number(e.target.value) })}
                          className={`w-full px-1.5 py-1 rounded border font-mono ${t.input}`}
                        />
                      </label>
                    </div>
                  )}
                </div>
              </section>
            );
          })()}

          {/* Native Packet Telemetry Inspector (v2.6.2) */}
          <section className="space-y-2.5 pt-2 border-t border-white/5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-1.5">
                <Activity className="w-4 h-4 text-teal-400" />
                <span className={`text-[10px] font-black ${t.textMuted} uppercase tracking-wider`}>
                  {lang === 'ko' ? '패킷 정밀 프로파일 (Telemetry)' : 'Packet Telemetry Profile'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onRunPacketInspect(selectedIp, effectiveDevice?.mac)}
                disabled={isInspectingPacket}
                className="px-2.5 py-1 text-[10.5px] bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/40 text-teal-400 rounded-lg font-black uppercase tracking-wider transition-all disabled:opacity-50 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isInspectingPacket ? 'animate-spin' : ''}`} />
                <span>
                  {isInspectingPacket
                    ? lang === 'ko'
                      ? '계측 중...'
                      : 'Probing...'
                    : lang === 'ko'
                    ? '패킷 계측'
                    : 'Inspect'}
                </span>
              </button>
            </div>

            {packetInspectMap[selectedIp] ? (
              (() => {
                const pkt = packetInspectMap[selectedIp];
                return (
                  <div
                    className={`p-3 rounded-xl border text-[11px] space-y-2 ${
                      theme === 'beige'
                        ? 'bg-[#fcf8f2] border-[#e6d0a7] text-[#3d2711]'
                        : theme === 'white'
                        ? 'bg-slate-50 border-slate-200 text-slate-800'
                        : 'bg-black/30 border-white/10 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                      <span className="font-bold text-teal-400">
                        {pkt.osGuess} ({pkt.confidence}%)
                      </span>
                      <span className="opacity-65 text-[10px]">{pkt.capturedVia}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums text-[10.5px]">
                      <div>
                        <span className="opacity-60 block">{lang === 'ko' ? 'TTL / 경유 홉' : 'TTL / Hops'}</span>
                        <strong>
                          {pkt.ttl || '-'} / Init {pkt.estimatedInitialTtl || '-'} ({pkt.estimatedHops}h)
                        </strong>
                      </div>
                      <div>
                        <span className="opacity-60 block">{lang === 'ko' ? 'RTT avg / 지터' : 'RTT Avg / Jitter'}</span>
                        <strong>
                          {pkt.rttAvgMs.toFixed(1)}ms / {pkt.jitterMs.toFixed(1)}ms
                        </strong>
                      </div>
                      <div>
                        <span className="opacity-60 block">TCP SYN-ACK</span>
                        <strong>
                          {pkt.tcpHandshakeMs > 0
                            ? `${pkt.tcpHandshakeMs.toFixed(1)}ms (:${pkt.tcpProbePort || '-'})`
                            : lang === 'ko'
                            ? '응답 없음'
                            : 'No Reply'}
                        </strong>
                      </div>
                      <div>
                        <span className="opacity-60 block">L2 ARP {lang === 'ko' ? '무결성' : 'Guard'}</span>
                        <strong className={!pkt.arpConsistent ? 'text-rose-400' : 'text-emerald-400'}>
                          {!pkt.arpConsistent
                            ? lang === 'ko'
                              ? '⚠️ 스푸핑 의심'
                              : '⚠️ Spoof Alert'
                            : lang === 'ko'
                            ? '✅ 정상'
                            : '✅ Clean'}
                        </strong>
                      </div>
                    </div>

                    {pkt.spoofAlert && (
                      <div className="text-[10px] opacity-75 leading-relaxed border-t border-current/10 pt-1.5">
                        {pkt.spoofAlert}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <div
                className={`text-[10.5px] opacity-65 ${
                  theme === 'white' || theme === 'beige' ? 'text-slate-600' : 'text-slate-400'
                }`}
              >
                {lang === 'ko'
                  ? 'ICMP TTL 홉·TCP SYN-ACK 지터·실시간 L2 ARP 검증을 즉시 계측합니다.'
                  : 'Probe ICMP TTL hops, TCP SYN-ACK jitter, and live L2 ARP verification.'}
              </div>
            )}

            {!featureGates.packetContinuousGuard && (
              <button
                type="button"
                onClick={() => onRequirePro('topologySecurityPro', selectedIp)}
                className="w-full py-1.5 px-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-amber-400 text-[10px] font-bold flex items-center justify-between hover:bg-amber-500/20 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  <span>{lang === 'ko' ? '상시 ARP 스푸핑 연속 감시' : 'Continuous ARP Spoof Guard'}</span>
                </span>
                <span className="font-mono font-black">PRO</span>
              </button>
            )}
          </section>

          {/* Deep Port Security Audit Section */}
          <section className="space-y-3 pt-2 border-t border-white/5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-500" />
                <span className={`text-[10px] font-black ${t.textMuted} uppercase tracking-wider`}>
                  {s.deepPortAuditBtn}
                </span>
              </div>
              <button
                onClick={() => onRunDeepPortAudit(selectedIp)}
                disabled={isAuditingPorts}
                className="px-3 py-1 text-[11px] bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-400 rounded-lg font-black uppercase tracking-wider transition-all disabled:opacity-50 flex items-center gap-1 cursor-pointer"
              >
                {isAuditingPorts ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{lang === 'ko' ? '분석 중...' : 'Auditing...'}</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    <span>{lang === 'ko' ? '정밀 진단' : 'Audit Ports'}</span>
                  </>
                )}
              </button>
            </div>

            {portAuditResult && portAuditResult.ip === selectedIp && (
              <div
                className={`p-3.5 rounded-xl border ${
                  theme === 'beige'
                    ? 'bg-[#fcf8f2] border-[#e6d0a7]'
                    : theme === 'white'
                    ? 'bg-slate-50 border-slate-200 text-slate-800'
                    : 'bg-black/30 border-white/10'
                } space-y-2 animate-in fade-in`}
              >
                <div className="flex justify-between items-center text-[10px] opacity-75">
                  <span>
                    {lang === 'ko'
                      ? `점검 포트: ${portAuditResult.totalChecked}개`
                      : `Checked: ${portAuditResult.totalChecked} ports`}
                  </span>
                  <span>
                    {lang === 'ko'
                      ? `탐지: ${portAuditResult.openPorts.length}개`
                      : `Detected: ${portAuditResult.openPorts.length}`}
                  </span>
                </div>
                {portAuditResult.openPorts.length > 0 ? (
                  <div className="space-y-2 max-h-48 overflow-y-auto no-scrollbar">
                    {portAuditResult.openPorts.map((item) => (
                      <div
                        key={item.port}
                        className={`p-2.5 rounded-lg border flex flex-col space-y-1 ${
                          theme === 'white'
                            ? 'bg-white border-slate-200'
                            : theme === 'beige'
                            ? 'bg-white/80 border-[#e6d0a7]'
                            : 'bg-white/5 border-white/5'
                        }`}
                      >
                        <div className="flex justify-between items-center">
                          <span className="text-[11px] font-black mono text-sky-400">
                            {item.port} / {item.service}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[8.5px] font-black uppercase ${
                              item.risk === 'high'
                                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                : item.risk === 'medium'
                                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            }`}
                          >
                            {item.risk.toUpperCase()}
                          </span>
                        </div>
                        <span className="text-[10px] opacity-75">{item.description}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-emerald-400 py-1.5 text-center font-bold">
                    {lang === 'ko'
                      ? '✓ 점검 결과 주의 대상 포트가 닫혀있습니다.'
                      : '✓ All target security ports are securely closed.'}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
