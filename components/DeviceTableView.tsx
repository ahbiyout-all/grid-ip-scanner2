import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckSquare,
  Square,
  Cable,
  Zap,
  SearchX,
  RefreshCw,
  AlertTriangle,
  BellRing,
  Edit3,
  Check,
  X,
  Activity,
  Network,
  Printer,
  Copy,
  Phone,
  Wind,
  Cpu,
  Tv,
  Camera,
  HardDrive,
  Monitor,
  Smartphone,
  Server,
  Wifi,
  Layers,
  Box,
} from 'lucide-react';
import {
  DeviceAlias,
  DeviceInfo,
  LocalAttachmentInfo,
  ScanResult,
  SnmpL2MappingResult,
} from '../types';
import { compareIpv4 } from '../services/cidrUtils';
import { ConflictInfo, isConflictAlert } from '../services/conflictDetector';
import { normalizeMacKey } from '../services/deviceAliasManager';
import { compactSwitchPortTag, getEffectiveL2LinkForIp } from '../services/gridL2FilterUtils';
import {
  computeDeviceTelemetryStats,
  DEFAULT_TELEMETRY_THRESHOLDS,
  DeviceLatencySample,
  getSwitchPortDiagnosticForDevice,
  TelemetryWarningThresholds,
} from '../services/deviceTelemetryUtils';
import { RttSparkline } from './RttSparkline';
import {
  computeDeviceCategoryStats,
  type ConcreteDeviceCategoryFilterId,
  type DeviceCategoryFilterId,
  type DeviceCategorySummaryStats,
  getCategoryPillThemeClasses,
  getDeviceCategoryMeta,
  resolveEffectiveDeviceCategory,
  type EffectiveCategoryInfo,
} from '../services/deviceCategoryFilterUtils';
import type { ClassificationRule } from '../services/classificationRulesStore';

function renderTableCategoryIcon(id: ConcreteDeviceCategoryFilterId) {
  switch (id) {
    case 'switch':
      return <Network className="w-3 h-3 shrink-0" />;
    case 'router':
      return <Wifi className="w-3 h-3 shrink-0" />;
    case 'printer':
      return <Printer className="w-3 h-3 shrink-0" />;
    case 'copier':
      return <Copy className="w-3 h-3 shrink-0" />;
    case 'fax':
      return <Phone className="w-3 h-3 shrink-0" />;
    case 'hvac':
      return <Wind className="w-3 h-3 shrink-0" />;
    case 'power':
      return <Zap className="w-3 h-3 shrink-0" />;
    case 'plc':
      return <Cpu className="w-3 h-3 shrink-0" />;
    case 'tv':
      return <Tv className="w-3 h-3 shrink-0" />;
    case 'cctv':
      return <Camera className="w-3 h-3 shrink-0" />;
    case 'nas':
      return <HardDrive className="w-3 h-3 shrink-0" />;
    case 'linux':
      return <Server className="w-3 h-3 shrink-0" />;
    case 'mobile':
      return <Smartphone className="w-3 h-3 shrink-0" />;
    case 'windows':
    case 'macos':
      return <Monitor className="w-3 h-3 shrink-0" />;
    case 'vm':
      return <Layers className="w-3 h-3 shrink-0" />;
    default:
      return <Box className="w-3 h-3 shrink-0" />;
  }
}

interface DeviceTableViewProps {
  ips: string[];
  results: Record<string, ScanResult>;
  selectedIp: string | null;
  onSelectIp: (ip: string) => void;
  onDoubleClickIp?: (ip: string, device?: DeviceInfo) => void;
  onQuickConnectPort: (ip: string, port: number) => void;
  selectedBatchIps: Set<string>;
  onToggleBatchIp: (ip: string) => void;
  onSetBatchIps: (next: Set<string>) => void;
  aliases: Record<string, DeviceAlias>;
  onSaveAlias?: (mac?: string, ip?: string, customName?: string) => void;
  snmpL2Map?: SnmpL2MappingResult | null;
  localIp?: string;
  localAttachment?: LocalAttachmentInfo | null;
  telemetryByIp?: Record<string, DeviceLatencySample[]>;
  telemetryThresholds?: TelemetryWarningThresholds;
  onOpenHubPanel?: (switchIp?: string, portName?: string) => void;
  canOpenHubPanel?: boolean;
  detectedConflicts: Map<string, ConflictInfo>;
  detectedIntruders: Array<{ ip: string }>;
  isScanning: boolean;
  hasStartedScan: boolean;
  searchTerm: string;
  onClearSearch?: () => void;
  selectedCategoryFilter?: DeviceCategoryFilterId;
  onSelectCategoryFilter?: (next: DeviceCategoryFilterId) => void;
  categoryStats?: DeviceCategorySummaryStats;
  categoryOverrides?: Record<string, ConcreteDeviceCategoryFilterId>;
  classificationRules?: ClassificationRule[];
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
}

type TableSortCol = 'ip' | 'status' | 'category' | 'host' | 'vendor' | 'rtt' | 'switch' | 'ports';
type QuickStatusFilter = 'all' | 'active' | 'with_ports' | 'l2_mapped' | 'fault_or_loss';

export const DeviceTableView: React.FC<DeviceTableViewProps> = ({
  ips,
  results,
  selectedIp,
  onSelectIp,
  onDoubleClickIp,
  onQuickConnectPort,
  selectedBatchIps,
  onToggleBatchIp,
  onSetBatchIps,
  aliases,
  onSaveAlias,
  snmpL2Map,
  localIp,
  localAttachment,
  telemetryByIp,
  telemetryThresholds = DEFAULT_TELEMETRY_THRESHOLDS,
  onOpenHubPanel,
  canOpenHubPanel = false,
  detectedConflicts,
  detectedIntruders,
  isScanning,
  hasStartedScan,
  searchTerm,
  onClearSearch,
  selectedCategoryFilter,
  onSelectCategoryFilter,
  categoryStats,
  categoryOverrides,
  classificationRules,
  theme,
  lang,
}) => {
  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';

  const [sortCol, setSortCol] = useState<TableSortCol>('ip');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [quickFilter, setQuickFilter] = useState<QuickStatusFilter>('all');
  const [internalCategoryFilter, setInternalCategoryFilter] = useState<DeviceCategoryFilterId>('all');
  const activeCategoryFilter = selectedCategoryFilter ?? internalCategoryFilter;
  const setCategoryFilter = onSelectCategoryFilter ?? setInternalCategoryFilter;

  // Inline Alias Editor State
  const [editingAliasIp, setEditingAliasIp] = useState<string | null>(null);
  const [editingAliasValue, setEditingAliasValue] = useState<string>('');

  const intruderSet = useMemo(() => new Set(detectedIntruders.map((d) => d.ip)), [detectedIntruders]);

  const diagnosticsByIp = useMemo(() => {
    const out: Record<
      string,
      {
        link: ReturnType<typeof getEffectiveL2LinkForIp>;
        telemetry: ReturnType<typeof computeDeviceTelemetryStats>;
        portDiag: ReturnType<typeof getSwitchPortDiagnosticForDevice>;
        category: EffectiveCategoryInfo;
        hasIssue: boolean;
      }
    > = {};

    for (const ip of ips) {
      const res = results[ip];
      const dev = res?.device;
      const link = getEffectiveL2LinkForIp(ip, res, snmpL2Map, localIp, localAttachment);
      const telemetry = computeDeviceTelemetryStats(telemetryByIp?.[ip], telemetryThresholds, {
        status: res?.status,
        latencyMs: dev?.latency,
        missCount: res?.missCount,
      });
      const portDiag = getSwitchPortDiagnosticForDevice({
        ip,
        device: dev,
        result: res,
        snmpL2Map,
        localIp,
        localAttachment,
        samplesByIp: telemetryByIp,
        thresholds: telemetryThresholds,
      });
      const category = resolveEffectiveDeviceCategory(ip, res, lang, undefined, categoryOverrides, classificationRules);
      const hasIssue =
        telemetry.healthLevel === 'warning' ||
        telemetry.healthLevel === 'critical' ||
        (portDiag !== null && portDiag.severity !== 'healthy');
      out[ip] = { link, telemetry, portDiag, category, hasIssue };
    }
    return out;
  }, [ips, results, snmpL2Map, localIp, localAttachment, telemetryByIp, telemetryThresholds, lang, categoryOverrides, classificationRules]);

  const computedTableCategoryStats = useMemo(
    () => computeDeviceCategoryStats(ips, results, lang, undefined, categoryOverrides, classificationRules),
    [ips, results, lang, categoryOverrides, classificationRules]
  );
  const tableCategoryStats = categoryStats ?? computedTableCategoryStats;

  const rows = useMemo(() => {
    const filtered = ips.filter((ip) => {
      const r = results[ip];
      if (!r) return false;
      const meta = diagnosticsByIp[ip];
      if (quickFilter === 'active' && r.status !== 'active') return false;
      if (quickFilter === 'with_ports' && (!r.device?.openPorts || r.device.openPorts.length === 0)) return false;
      if (quickFilter === 'l2_mapped' && !meta?.link.isL2Mapped) return false;
      if (quickFilter === 'fault_or_loss' && !meta?.hasIssue) return false;
      if (
        !onSelectCategoryFilter &&
        activeCategoryFilter !== 'all' &&
        (r.status !== 'active' || meta?.category.filterCategory !== activeCategoryFilter)
      ) {
        return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      const ra = results[a];
      const rb = results[b];
      const da = ra?.device;
      const db = rb?.device;
      const ma = diagnosticsByIp[a];
      const mb = diagnosticsByIp[b];
      let cmp = 0;

      if (sortCol === 'ip') {
        cmp = compareIpv4(a, b);
      } else if (sortCol === 'status') {
        const rank = (s?: string) => (s === 'active' ? 0 : s === 'scanning' ? 1 : s === 'inactive' ? 2 : 3);
        cmp = rank(ra?.status) - rank(rb?.status) || compareIpv4(a, b);
      } else if (sortCol === 'category') {
        const ca = (ma?.category.label || '').toLowerCase();
        const cb = (mb?.category.label || '').toLowerCase();
        cmp = ca.localeCompare(cb) || compareIpv4(a, b);
      } else if (sortCol === 'host') {
        const ka = normalizeMacKey(da?.mac, a);
        const kb = normalizeMacKey(db?.mac, b);
        const ha = ((ka && aliases[ka]?.nickname) || aliases[`IP:${a}`]?.nickname || da?.hostname || '').toLowerCase();
        const hb = ((kb && aliases[kb]?.nickname) || aliases[`IP:${b}`]?.nickname || db?.hostname || '').toLowerCase();
        cmp = ha.localeCompare(hb) || compareIpv4(a, b);
      } else if (sortCol === 'vendor') {
        const va = (da?.realVendor || da?.vendor || '').toLowerCase();
        const vb = (db?.realVendor || db?.vendor || '').toLowerCase();
        cmp = va.localeCompare(vb) || compareIpv4(a, b);
      } else if (sortCol === 'rtt') {
        const la =
          ma?.telemetry.latestLatencyMs ??
          (ra?.status === 'active' && da?.latency !== undefined ? da.latency : Number.MAX_SAFE_INTEGER);
        const lb =
          mb?.telemetry.latestLatencyMs ??
          (rb?.status === 'active' && db?.latency !== undefined ? db.latency : Number.MAX_SAFE_INTEGER);
        cmp = la - lb || compareIpv4(a, b);
      } else if (sortCol === 'switch') {
        const sa = ma?.link.portName
          ? `${ma.link.switchName || ma.link.switchIp || ''} ${ma.link.portName}`
          : ma?.link.isSwitchNode
          ? `${ma.link.switchName || a}`
          : 'zzz';
        const sb = mb?.link.portName
          ? `${mb.link.switchName || mb.link.switchIp || ''} ${mb.link.portName}`
          : mb?.link.isSwitchNode
          ? `${mb.link.switchName || b}`
          : 'zzz';
        cmp = sa.localeCompare(sb) || compareIpv4(a, b);
      } else if (sortCol === 'ports') {
        const pa = da?.openPorts?.length || 0;
        const pb = db?.openPorts?.length || 0;
        cmp = pb - pa || compareIpv4(a, b);
      }
      return sortDir === 'desc' ? -cmp : cmp;
    });

    return sorted;
  }, [ips, results, diagnosticsByIp, quickFilter, activeCategoryFilter, onSelectCategoryFilter, sortCol, sortDir, aliases]);

  const toggleSort = (col: TableSortCol) => {
    if (sortCol === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  const allVisibleSelected = rows.length > 0 && rows.every((ip) => selectedBatchIps.has(ip));

  const handleToggleAllVisible = () => {
    const next = new Set(selectedBatchIps);
    if (allVisibleSelected) {
      rows.forEach((ip) => next.delete(ip));
    } else {
      rows.forEach((ip) => next.add(ip));
    }
    onSetBatchIps(next);
  };

  const handleSelectActive = () => {
    const next = new Set(selectedBatchIps);
    rows.forEach((ip) => {
      if (results[ip]?.status === 'active') next.add(ip);
    });
    onSetBatchIps(next);
  };

  const handleSelectWithMac = () => {
    const next = new Set(selectedBatchIps);
    rows.forEach((ip) => {
      const mac = results[ip]?.device?.mac;
      if (mac && mac !== 'Unknown') next.add(ip);
    });
    onSetBatchIps(next);
  };

  const startInlineAliasEdit = (ip: string, currentNickname?: string) => {
    setEditingAliasIp(ip);
    setEditingAliasValue(currentNickname || '');
  };

  const commitInlineAliasEdit = (mac: string | undefined, ip: string) => {
    if (onSaveAlias) {
      onSaveAlias(mac, ip, editingAliasValue.trim());
    }
    setEditingAliasIp(null);
    setEditingAliasValue('');
  };

  const cancelInlineAliasEdit = () => {
    setEditingAliasIp(null);
    setEditingAliasValue('');
  };

  const surfaceCls =
    theme === 'beige'
      ? 'bg-[#fcf8f2] border-[#dcc7a1] text-[#3d2711]'
      : theme === 'white'
      ? 'bg-white border-slate-200 text-slate-900'
      : theme === 'gray'
      ? 'bg-zinc-900 border-zinc-800 text-zinc-100'
      : 'bg-slate-900/90 border-slate-800 text-slate-100';

  const headerRowCls =
    theme === 'beige'
      ? 'bg-[#f6ede0] border-[#dcc7a1] text-[#5c4a37]'
      : theme === 'white'
      ? 'bg-slate-50 border-slate-200 text-slate-600'
      : theme === 'gray'
      ? 'bg-zinc-950/90 border-zinc-800 text-zinc-400'
      : 'bg-slate-950/95 border-slate-800 text-slate-400';

  const hairlineCls =
    theme === 'beige'
      ? 'border-[#e6d5b8]'
      : theme === 'white'
      ? 'border-slate-200'
      : theme === 'gray'
      ? 'border-zinc-800'
      : 'border-slate-800';

  const mutedCls =
    theme === 'beige'
      ? 'text-[#7c6244]'
      : theme === 'white'
      ? 'text-slate-600'
      : 'text-slate-400';

  const subtleBtnCls =
    theme === 'beige'
      ? 'bg-white border-[#d4be9c] text-[#4a341e] hover:bg-[#efe4d2]'
      : theme === 'white'
      ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10';

  const activeTotal = useMemo(() => ips.filter((ip) => results[ip]?.status === 'active').length, [ips, results]);
  const mappedTotal = useMemo(
    () => ips.filter((ip) => Boolean(diagnosticsByIp[ip]?.link.isL2Mapped)).length,
    [ips, diagnosticsByIp]
  );
  const issueTotal = useMemo(
    () => ips.filter((ip) => Boolean(diagnosticsByIp[ip]?.hasIssue)).length,
    [ips, diagnosticsByIp]
  );

  // Empty state (never scanned and no results)
  if (ips.length === 0 && !isScanning) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className={`max-w-md w-full p-6 rounded-xl border text-center space-y-2 ${surfaceCls}`}>
          <SearchX className="w-8 h-8 text-sky-500 mx-auto" />
          <h3 className="text-sm font-bold">
            {searchTerm
              ? isKo
                ? '검색 조건에 일치하는 단말이 없습니다'
                : 'No Matching Devices Found'
              : isKo
              ? '스캔된 IP 대상이 없습니다'
              : 'No Scanned IP Targets'}
          </h3>
          <p className={`text-xs ${mutedCls}`}>
            {searchTerm
              ? isKo
                ? `"${searchTerm}" 필터와 일치하는 장비가 없습니다.`
                : `No hosts matched "${searchTerm}".`
              : isKo
              ? '좌측 사이드바에서 서브넷 또는 CIDR(/23, /22, /20)을 입력하고 스캔을 시작하세요.'
              : 'Enter a subnet or CIDR (/23, /22, /20) in the sidebar and start scanning.'}
          </p>
          {searchTerm && onClearSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="mt-2 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
            >
              {isKo ? '검색 필터 초기화' : 'Clear Filter'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 p-3 md:p-4 gap-2.5 overflow-hidden">
      {/* Top Action & Filter Bar */}
      <div className={`px-3.5 py-2 rounded-lg border flex flex-col gap-2 shrink-0 ${surfaceCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'all', labelKo: `표시 (${ips.length})`, labelEn: `Shown (${ips.length})` },
                { id: 'active', labelKo: `활성 (${activeTotal})`, labelEn: `Active (${activeTotal})` },
                { id: 'with_ports', labelKo: '포트 열림', labelEn: 'Open Ports' },
                { id: 'l2_mapped', labelKo: `L2 매핑 (${mappedTotal})`, labelEn: `L2 Mapped (${mappedTotal})` },
                { id: 'fault_or_loss', labelKo: `지연·손실/장애 (${issueTotal})`, labelEn: `Faults/Loss (${issueTotal})` },
              ] as const
            ).map((f) => {
              const isAlertPill = f.id === 'fault_or_loss';
              const activeBg = isAlertPill ? 'bg-amber-600 text-white' : 'bg-sky-600 text-white';
              const inactiveAlertCls =
                isAlertPill && issueTotal > 0
                  ? isLight
                    ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                    : 'bg-amber-500/15 border-amber-500/35 text-amber-300 hover:bg-amber-500/25'
                  : `${subtleBtnCls} border`;
              return (
                <button
                  key={f.id}
                  type="button"
                  data-testid={`table-filter-${f.id}`}
                  onClick={() => setQuickFilter(f.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold font-mono tabular-nums cursor-pointer transition-colors ${
                    quickFilter === f.id ? activeBg : inactiveAlertCls
                  }`}
                >
                  {isKo ? f.labelKo : f.labelEn}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`hidden lg:inline-flex items-center gap-1 text-[10px] font-mono tabular-nums mr-1 ${mutedCls}`}>
              <Activity className="w-3 h-3 text-amber-500" />
              <span>
                {isKo
                  ? `경고 기준: ≥${telemetryThresholds.warnLatencyMs}ms / 손실 ≥${telemetryThresholds.warnLossPct}%`
                  : `Warn: ≥${telemetryThresholds.warnLatencyMs}ms / Loss ≥${telemetryThresholds.warnLossPct}%`}
              </span>
            </span>
            <span className={`hidden xl:inline-flex items-center text-[10px] font-mono mr-1 opacity-75 ${mutedCls}`}>
              {isKo ? '↑↓ 이동 · P 핑 · E 별칭' : '↑↓ Move · P Probe · E Alias'}
            </span>
            <button
              type="button"
              onClick={handleSelectActive}
              className={`px-2.5 py-1 rounded border text-[11px] font-bold cursor-pointer ${subtleBtnCls}`}
            >
              {isKo ? '활성 장비 전체 선택' : 'Select Active'}
            </button>
            <button
              type="button"
              onClick={handleSelectWithMac}
              className={`px-2.5 py-1 rounded border text-[11px] font-bold cursor-pointer ${subtleBtnCls}`}
            >
              {isKo ? 'MAC 보유 선택' : 'Select w/ MAC'}
            </button>
            {selectedBatchIps.size > 0 && (
              <button
                type="button"
                onClick={() => onSetBatchIps(new Set())}
                className={`px-2.5 py-1 rounded border text-[11px] font-bold text-rose-500 cursor-pointer ${subtleBtnCls}`}
              >
                {isKo ? `선택 해제 (${selectedBatchIps.size})` : `Clear (${selectedBatchIps.size})`}
              </button>
            )}
          </div>
        </div>

        {/* Granular Equipment Category Filter Strip */}
        {(tableCategoryStats.totalActive > 0 || activeCategoryFilter !== 'all') && (
          <div
            data-testid="table-category-filter-bar"
            className={`pt-1.5 border-t flex flex-wrap items-center gap-1.5 ${hairlineCls}`}
          >
            <span className={`text-[10.5px] font-bold mr-1 ${mutedCls}`}>
              {isKo ? '장비 분류:' : 'Category:'}
            </span>
            <button
              type="button"
              data-testid="table-category-all"
              onClick={() => setCategoryFilter('all')}
              className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold cursor-pointer tabular-nums ${
                activeCategoryFilter === 'all'
                  ? 'bg-sky-600 border-sky-500 text-white'
                  : subtleBtnCls
              }`}
            >
              {isKo ? `전체 (${tableCategoryStats.totalActive})` : `All (${tableCategoryStats.totalActive})`}
            </button>
            {tableCategoryStats.items
              .filter((c) => c.count > 0 || c.pinnedInSummary || c.id === activeCategoryFilter)
              .map((cat) => {
                const isSel = activeCategoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`table-category-${cat.id}`}
                    onClick={() => setCategoryFilter(isSel ? 'all' : cat.id)}
                    className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer tabular-nums ${getCategoryPillThemeClasses(
                      cat.tone,
                      isSel,
                      theme
                    )} ${cat.count === 0 && !isSel ? 'opacity-60 hover:opacity-100' : ''}`}
                  >
                    {renderTableCategoryIcon(cat.id)}
                    <span>{isKo ? cat.shortKo : cat.shortEn}</span>
                    <span className="font-mono">{cat.count}</span>
                  </button>
                );
              })}
          </div>
        )}
      </div>

      {/* Dense Scrollable Table */}
      <div className={`flex-1 rounded-xl border overflow-auto min-h-0 ${surfaceCls}`}>
        {isScanning && !hasStartedScan && rows.length === 0 ? (
          <div className="h-48 flex items-center justify-center gap-2 text-xs">
            <RefreshCw className="w-4 h-4 animate-spin text-sky-500" />
            <span>{isKo ? '네트워크 대역을 스캔하는 중입니다...' : 'Scanning subnet targets...'}</span>
          </div>
        ) : rows.length === 0 ? (
          <div className="h-48 flex flex-col items-center justify-center gap-2 text-xs p-4 text-center">
            <p className={mutedCls}>
              {isKo ? '선택한 테이블 필터 조건에 해당하는 장비가 없습니다.' : 'No devices match this table filter.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setQuickFilter('all');
                setCategoryFilter('all');
                if (searchTerm) {
                  onClearSearch?.();
                }
              }}
              className="px-3 py-1 rounded bg-sky-600 text-white font-bold cursor-pointer"
            >
              {isKo ? '전체 보기' : 'Show All'}
            </button>
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead className={`sticky top-0 z-10 border-b text-[10.5px] font-bold uppercase tracking-wider ${headerRowCls}`}>
              <tr>
                <th className="w-9 px-3 py-2.5">
                  <button
                    type="button"
                    onClick={handleToggleAllVisible}
                    aria-label={isKo ? '표시된 행 모두 선택' : 'Select all visible rows'}
                    className="flex items-center justify-center cursor-pointer hover:text-sky-500"
                  >
                    {allVisibleSelected ? (
                      <CheckSquare className="w-4 h-4 text-sky-500" />
                    ) : (
                      <Square className="w-4 h-4 opacity-60" />
                    )}
                  </button>
                </th>
                <th className="px-2.5 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('ip')} className="inline-flex items-center gap-1 cursor-pointer hover:text-sky-500">
                    <span>IP</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="px-2.5 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('status')} className="inline-flex items-center gap-1 cursor-pointer hover:text-sky-500">
                    <span>{isKo ? '상태' : 'Status'}</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="px-2.5 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('category')} className="inline-flex items-center gap-1 cursor-pointer hover:text-sky-500">
                    <span>{isKo ? '장비 분류' : 'Category'}</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="px-2.5 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('host')} className="inline-flex items-center gap-1 cursor-pointer hover:text-sky-500">
                    <span>{isKo ? '호스트명 / 별칭 (인라인 편집)' : 'Hostname / Alias (Inline)'}</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="px-2.5 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('vendor')} className="inline-flex items-center gap-1 cursor-pointer hover:text-sky-500">
                    <span>{isKo ? 'MAC · 제조사' : 'MAC · Vendor'}</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="px-2.5 py-2.5 whitespace-nowrap text-right">
                  <button type="button" onClick={() => toggleSort('rtt')} className="inline-flex items-center gap-1 cursor-pointer hover:text-sky-500">
                    <span>{isKo ? 'RTT 추이 · 손실' : 'RTT Trend · Loss'}</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="px-2.5 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('switch')} className="inline-flex items-center gap-1 cursor-pointer hover:text-sky-500">
                    <span>{isKo ? 'L2 스위치 · 포트 · 상태' : 'L2 Switch · Port · Health'}</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="px-2.5 py-2.5 whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort('ports')} className="inline-flex items-center gap-1 cursor-pointer hover:text-sky-500">
                    <span>{isKo ? '개방 포트 (빠른 연결)' : 'Open Ports'}</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className={`divide-y ${hairlineCls}`}>
              {rows.map((ip) => {
                const res = results[ip];
                const dev = res?.device;
                const isSelectedRow = selectedIp === ip;
                const isBatchChecked = selectedBatchIps.has(ip);
                const key = normalizeMacKey(dev?.mac, ip);
                const alias = (key && aliases[key]) || aliases[`IP:${ip}`];
                const conflict = detectedConflicts.get(ip);
                const hasRealConflict = isConflictAlert(conflict);
                const isIntruder = intruderSet.has(ip);

                const diag = diagnosticsByIp[ip];
                const link = diag.link;
                const tStats = diag.telemetry;
                const portDiag = diag.portDiag;
                const samples = telemetryByIp?.[ip] || [];
                const isEditingRow = editingAliasIp === ip;

                const statusLabel =
                  res?.status === 'active'
                    ? isKo
                      ? '활성'
                      : 'ACTIVE'
                    : res?.status === 'scanning'
                    ? isKo
                      ? '스캔중'
                      : 'SCAN'
                    : res?.status === 'inactive'
                    ? isKo
                      ? '비활성'
                      : 'OFF'
                    : isKo
                    ? '대기'
                    : 'IDLE';

                const rttTextCls =
                  tStats.healthLevel === 'critical'
                    ? isLight
                      ? 'text-rose-700 font-black'
                      : 'text-rose-400 font-black'
                    : tStats.healthLevel === 'warning'
                    ? isLight
                      ? 'text-amber-700 font-bold'
                      : 'text-amber-400 font-bold'
                    : '';

                const catInfo = diag.category;
                const catMeta = getDeviceCategoryMeta(catInfo.filterCategory);

                return (
                  <tr
                    key={ip}
                    data-table-ip={ip}
                    onClick={() => onSelectIp(ip)}
                    onDoubleClick={() => onDoubleClickIp && onDoubleClickIp(ip, dev)}
                    className={`group/row min-h-[calc(2.7rem*var(--ui-text-scale))] transition-colors cursor-pointer ${
                      isSelectedRow
                        ? isLight
                          ? 'bg-sky-50'
                          : 'bg-sky-500/15'
                        : isLight
                        ? 'hover:bg-slate-50'
                        : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td
                      className="px-3 py-1.5"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleBatchIp(ip);
                      }}
                    >
                      <button
                        type="button"
                        aria-label={`Select ${ip}`}
                        className="flex items-center justify-center cursor-pointer"
                      >
                        {isBatchChecked ? (
                          <CheckSquare className="w-4 h-4 text-sky-500" />
                        ) : (
                          <Square className="w-4 h-4 opacity-40 hover:opacity-80" />
                        )}
                      </button>
                    </td>

                    <td className="px-2.5 py-1.5 font-mono tabular-nums font-bold whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className={res?.status === 'active' ? 'text-sky-500' : mutedCls}>{ip}</span>
                        {hasRealConflict && (
                          <span title={conflict?.reason}>
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                          </span>
                        )}
                        {isIntruder && (
                          <span title={isKo ? '신규 낯선 기기' : 'New unrecognized host'}>
                            <BellRing className="w-3.5 h-3.5 text-purple-400" />
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-2.5 py-1.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                          res?.status === 'active'
                            ? isLight
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-emerald-500/15 text-emerald-400'
                            : res?.status === 'scanning'
                            ? 'bg-amber-500/20 text-amber-400'
                            : isLight
                            ? 'bg-slate-100 text-slate-500'
                            : 'bg-white/5 text-slate-500'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </td>

                    <td className="px-2.5 py-1.5 whitespace-nowrap">
                      {res?.status === 'active' && dev ? (
                        <span
                          title={
                            catInfo.isManualOverride
                              ? isKo
                                ? `${catInfo.label} (사용자 수동 지정)`
                                : `${catInfo.label} (Manual override)`
                              : catInfo.model
                              ? `${catInfo.label} · ${catInfo.model}`
                              : catInfo.label
                          }
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] font-bold ${getCategoryPillThemeClasses(
                            catMeta.tone,
                            false,
                            theme
                          )}`}
                        >
                          {renderTableCategoryIcon(catInfo.filterCategory)}
                          <span>{catInfo.shortLabel}</span>
                          {catInfo.isManualOverride && (
                            <span className="text-[9px] font-black opacity-75" aria-label={isKo ? '수동 지정' : 'Manual'}>
                              *
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className={mutedCls}>-</span>
                      )}
                    </td>

                    {/* Hostname / Inline Alias Editor Column */}
                    <td
                      className="px-2.5 py-1.5 max-w-[260px]"
                      onClick={(e) => {
                        if (isEditingRow) e.stopPropagation();
                      }}
                      onDoubleClick={(e) => {
                        if (isEditingRow) e.stopPropagation();
                      }}
                    >
                      {isEditingRow ? (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            autoFocus
                            data-testid={`inline-alias-input-${ip}`}
                            value={editingAliasValue}
                            onChange={(e) => setEditingAliasValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitInlineAliasEdit(dev?.mac, ip);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                cancelInlineAliasEdit();
                              }
                            }}
                            placeholder={isKo ? '별칭 입력 (빈 값=삭제)...' : 'Enter alias (empty=clear)...'}
                            className={`w-36 px-2 py-0.5 rounded border text-[11px] outline-none ${
                              isLight
                                ? 'bg-white border-sky-400 text-slate-900'
                                : 'bg-black/50 border-sky-500/60 text-white'
                            }`}
                          />
                          <button
                            type="button"
                            data-testid={`inline-alias-save-${ip}`}
                            onClick={() => commitInlineAliasEdit(dev?.mac, ip)}
                            title={isKo ? '저장 (Enter)' : 'Save (Enter)'}
                            className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shrink-0"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={cancelInlineAliasEdit}
                            title={isKo ? '취소 (Esc)' : 'Cancel (Esc)'}
                            className={`p-1 rounded border cursor-pointer shrink-0 ${subtleBtnCls}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                          <div className="truncate min-w-0 flex items-center gap-1.5">
                            {alias?.nickname ? (
                              <>
                                <span
                                  className={`font-bold truncate ${
                                    isLight ? 'text-amber-700' : 'text-amber-400'
                                  }`}
                                >
                                  {alias.nickname}
                                </span>
                                {dev?.hostname && (
                                  <span className={`text-[10.5px] font-mono truncate ${mutedCls}`}>
                                    ({dev.hostname})
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className={dev?.hostname ? 'font-medium truncate' : mutedCls}>
                                {dev?.hostname || '-'}
                              </span>
                            )}
                          </div>
                          {onSaveAlias && (
                            <button
                              type="button"
                              data-testid={`inline-alias-edit-${ip}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                startInlineAliasEdit(ip, alias?.nickname);
                              }}
                              title={isKo ? '별칭 빠른 편집' : 'Quick edit alias'}
                              className={`opacity-65 group-hover/row:opacity-100 px-1.5 py-0.5 rounded border text-[9.5px] font-bold inline-flex items-center gap-0.5 shrink-0 cursor-pointer transition-opacity ${
                                isLight
                                  ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                              }`}
                            >
                              <Edit3 className="w-2.5 h-2.5" />
                              <span className="hidden xl:inline">{alias?.nickname ? (isKo ? '수정' : 'Edit') : (isKo ? '별칭' : 'Alias')}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="px-2.5 py-1.5 max-w-[240px] truncate">
                      {dev?.mac ? (
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="font-mono tabular-nums text-[11px]">{dev.mac}</span>
                          <span className={`truncate text-[11px] ${mutedCls}`}>
                            {dev.realVendor || dev.vendor || ''}
                          </span>
                        </div>
                      ) : (
                        <span className={mutedCls}>-</span>
                      )}
                    </td>

                    {/* Real-Time RTT Trend + Packet Loss + Warning Threshold Column */}
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {tStats.sampleCount > 0 || (res?.status === 'active' && dev?.latency !== undefined) ? (
                        <div className="inline-flex items-center justify-end gap-2">
                          {samples.length > 0 && (
                            <RttSparkline
                              samples={samples}
                              thresholds={telemetryThresholds}
                              variant="compact"
                              theme={theme}
                              lang={lang}
                            />
                          )}
                          <div className="text-right leading-tight min-w-[56px]">
                            <div className={`text-[11px] ${rttTextCls}`}>
                              {tStats.latestLatencyMs !== null
                                ? `${tStats.latestLatencyMs}ms`
                                : dev?.latency !== undefined
                                ? `${dev.latency}ms`
                                : '-'}
                            </div>
                            {tStats.packetLossPct > 0 ? (
                              <span
                                className={`inline-block px-1 rounded text-[9px] font-bold ${
                                  tStats.packetLossPct >= telemetryThresholds.criticalLossPct
                                    ? isLight
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-rose-500/20 text-rose-300'
                                    : isLight
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-amber-500/20 text-amber-300'
                                }`}
                                title={tStats.alertReasons.map((r) => (isKo ? r.ko : r.en)).join(' · ')}
                              >
                                {isKo ? `손실 ${tStats.packetLossPct.toFixed(0)}%` : `Loss ${tStats.packetLossPct.toFixed(0)}%`}
                              </span>
                            ) : tStats.jitterMs !== null && tStats.jitterMs >= telemetryThresholds.warnJitterMs ? (
                              <span className={`text-[9px] ${isLight ? 'text-amber-700' : 'text-amber-400'}`}>
                                ±{tStats.jitterMs}ms
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ) : (
                        <span className={mutedCls}>-</span>
                      )}
                    </td>

                    {/* L2 Switch · Port · Fault Diagnostic Column */}
                    <td className="px-2.5 py-1.5 whitespace-nowrap">
                      {link.isL2Mapped ? (
                        <div className="inline-flex items-center gap-1.5 flex-wrap">
                          {link.portName ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                if (onOpenHubPanel && canOpenHubPanel && link.switchIp) {
                                  e.stopPropagation();
                                  onOpenHubPanel(link.switchIp, link.portName);
                                }
                              }}
                              disabled={!onOpenHubPanel || !canOpenHubPanel || !link.switchIp}
                              title={
                                link.switchIp && onOpenHubPanel && canOpenHubPanel
                                  ? isKo
                                    ? `${link.switchName || link.switchIp} · ${link.portName} 허브 콘솔에서 포트 점검`
                                    : `Inspect ${link.switchName || link.switchIp} · ${link.portName} in Hub Console`
                                  : `${link.switchName || link.switchIp || ''} · ${link.portName}`
                              }
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono tabular-nums text-[10.5px] font-semibold transition-colors ${
                                isLight
                                  ? 'bg-cyan-50 border-cyan-300 text-cyan-800 hover:bg-cyan-100 disabled:hover:bg-cyan-50'
                                  : 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300 hover:bg-cyan-500/25 disabled:hover:bg-cyan-500/15'
                              } ${onOpenHubPanel && canOpenHubPanel && link.switchIp ? 'cursor-pointer' : 'cursor-default'}`}
                            >
                              <Cable className="w-3 h-3 shrink-0" />
                              <span>
                                {link.switchName || link.switchIp || (isKo ? '로컬 스위치' : 'Local SW')} ·{' '}
                                {compactSwitchPortTag(link.portName)}
                                {link.vlanId ? ` · V${link.vlanId}` : ''}
                              </span>
                            </button>
                          ) : link.isSwitchNode || link.isUdp161Open ? (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono tabular-nums text-[10.5px] font-semibold ${
                                isLight
                                  ? 'bg-sky-50 border-sky-300 text-sky-800'
                                  : 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                              }`}
                            >
                              <Cable className="w-3 h-3 shrink-0" />
                              <span>{link.isSwitchNode ? (isKo ? 'SNMP 스위치 노드' : 'SNMP Switch') : 'UDP 161 SNMP'}</span>
                            </span>
                          ) : (
                            <span className={mutedCls}>L2</span>
                          )}

                          {portDiag && portDiag.severity !== 'healthy' && (
                            <span
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border font-mono text-[9.5px] font-bold ${
                                portDiag.severity === 'critical'
                                  ? isLight
                                    ? 'bg-rose-50 border-rose-300 text-rose-800'
                                    : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                                  : isLight
                                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                              }`}
                              title={portDiag.issues.map((iss) => (isKo ? iss.ko : iss.en)).join(' · ')}
                            >
                              <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                              <span>{isKo ? portDiag.issues[0].ko : portDiag.issues[0].en}</span>
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className={mutedCls}>-</span>
                      )}
                    </td>

                    <td className="px-2.5 py-1.5">
                      {dev?.openPorts && dev.openPorts.length > 0 ? (
                        <div className="flex items-center gap-1 flex-wrap">
                          {dev.openPorts.slice(0, 6).map((port) => (
                            <button
                              key={port}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onQuickConnectPort(ip, port);
                              }}
                              title={isKo ? `포트 ${port} 빠른 연결` : `Quick connect port ${port}`}
                              className={`px-1.5 py-0.5 rounded border font-mono tabular-nums text-[10.5px] font-bold inline-flex items-center gap-0.5 cursor-pointer transition-colors ${
                                isLight
                                  ? 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                                  : 'bg-sky-500/15 border-sky-500/30 text-sky-400 hover:bg-sky-500/25'
                              }`}
                            >
                              <span>{port}</span>
                              <Zap className="w-2.5 h-2.5 opacity-60" />
                            </button>
                          ))}
                          {dev.openPorts.length > 6 && (
                            <span className={`font-mono text-[10px] ${mutedCls}`}>
                              +{dev.openPorts.length - 6}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className={mutedCls}>-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
