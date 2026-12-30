import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  FileDown,
  FileSpreadsheet,
  FileText,
  FileCode,
  Globe,
  Sliders,
  Columns,
  Palette,
  History,
  Copy,
  Check,
  ArrowUpDown,
  Lock,
} from 'lucide-react';
import {
  AutoExportFormat,
  DeviceAlias,
  LicenseInfo,
  ReportColumnKey,
  ReportConfig,
  ReportFormat,
  ReportScope,
  ReportSortKey,
  ScanResult,
  ScanSnapshot,
  SnmpL2MappingResult,
} from '../../types';
import type { SnmpBandwidthThresholds, SnmpPortTrafficRate } from '../../services/snmpPollScheduler';
import type {
  PortTrafficPeakStat,
  SnmpBandwidthBreachEvent,
  SnmpLinkFlapEvent,
  SnmpMacMoveEvent,
  SnmpPortErrorRate,
  SnmpPortHealthEvent,
} from '../../services/snmpTrafficMonitor';
import type { SnmpDeviceHistoryRecord } from '../../services/snmpHistoryStore';
import {
  DEFAULT_SELECTED_COLUMNS,
  REPORT_COLUMNS_META,
  XLSX_MIME_TYPE,
  buildPreparedReportDataset,
  buildReportFilename,
  copyReportText,
  downloadBinaryBlob,
  downloadTextBlob,
  formatTimestampLocal,
  generateBasicGridXlsxBuffer,
  generateCsvReportString,
  generateInteractiveGridHtml,
  generateJsonReportString,
  generateMarkdownReportString,
  getColumnHeader,
  getColumnValue,
  getDefaultBranding,
  getStoredReportConfig,
  saveReportConfig,
} from '../../services/reportBasicService';
import { exportDatasetToPDF } from '../../services/reportGenerator';
import { ProLockedFeatureId } from '../../components/ProFeatureLockedModal';

interface ReportCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialScope?: ReportScope;
  initialFormat?: ReportFormat;
  initialCenterTab?: 'preview' | 'archive';
  subnet: string;
  start: number;
  end: number;
  allIps: string[];
  filteredIps: string[];
  searchQuery: string;
  results: Record<string, ScanResult>;
  aliases: Record<string, DeviceAlias>;
  snapshots: ScanSnapshot[];
  activeBaselineSnapshotId: string | null;
  license: LicenseInfo;
  scanStartTimestamp: number | null;
  scanEndTimestamp: number | null;
  totalScanDurationMs: number;
  totalScannedIpCount: number;
  isScanning: boolean;
  localIp?: string;
  snmpL2Map?: SnmpL2MappingResult | null;
  portTrafficRates?: Record<string, SnmpPortTrafficRate>;
  portTrafficPeaks?: Record<string, PortTrafficPeakStat>;
  bwThresholds?: SnmpBandwidthThresholds;
  bwBreachLogs?: SnmpBandwidthBreachEvent[];
  portErrorRates?: Record<string, SnmpPortErrorRate>;
  portErrorLogs?: SnmpPortHealthEvent[];
  linkFlapLogs?: SnmpLinkFlapEvent[];
  macMoveLogs?: SnmpMacMoveEvent[];
  deviceHistory?: SnmpDeviceHistoryRecord[];
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
  s: any;
  showToast: (msg: string) => void;
  onRequireProLicense: (featureId?: ProLockedFeatureId) => void;
  onOpenScheduleReport?: (preset: { formats: AutoExportFormat[]; scope: ReportScope }) => void;
}

export const ReportCenterModal: React.FC<ReportCenterModalProps> = ({
  isOpen,
  onClose,
  initialScope,
  initialFormat,
  subnet,
  start,
  end,
  allIps,
  filteredIps,
  searchQuery,
  results,
  aliases,
  license,
  scanStartTimestamp,
  scanEndTimestamp,
  totalScanDurationMs,
  totalScannedIpCount,
  isScanning,
  localIp,
  snmpL2Map,
  portTrafficRates,
  portTrafficPeaks,
  bwThresholds,
  bwBreachLogs,
  theme,
  lang,
  s,
  showToast,
  onRequireProLicense,
}) => {
  const isKo = lang === 'ko';
  const [config, setConfig] = useState<ReportConfig>(() => {
    const base = getStoredReportConfig();
    return {
      ...base,
      scope: base.scope === 'audit' || base.scope === 'diff' ? 'active' : base.scope,
      format: base.format === 'html_audit' ? 'html_grid' : base.format,
      baselineSnapshotId: null,
    };
  });
  const [leftTab, setLeftTab] = useState<'data' | 'columns'>('data');
  const [isExporting, setIsExporting] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setConfig((prev) => {
      const nextScope =
        initialScope && initialScope !== 'audit' && initialScope !== 'diff'
          ? initialScope
          : prev.scope === 'audit' || prev.scope === 'diff'
          ? 'active'
          : prev.scope;
      const nextFormat =
        initialFormat && initialFormat !== 'html_audit'
          ? initialFormat
          : prev.format === 'html_audit'
          ? 'html_grid'
          : prev.format;
      return {
        ...prev,
        scope: nextScope,
        format: nextFormat,
        baselineSnapshotId: null,
      };
    });
  }, [isOpen, initialScope, initialFormat]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !isExporting) {
        if (document.querySelector('[aria-labelledby="pro-locked-modal-title"], [data-modal-layer="license"]')) {
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isExporting, onClose]);

  useEffect(() => {
    if (isOpen) saveReportConfig(config);
  }, [config, isOpen]);

  const branding = useMemo(() => getDefaultBranding(lang), [lang]);

  const dataset = useMemo(() => {
    return buildPreparedReportDataset({
      scope: config.scope,
      sortBy: config.sortBy,
      sortDir: config.sortDir,
      subnet,
      start,
      end,
      allIps,
      filteredIps,
      searchQuery,
      results,
      aliases,
      license,
      branding,
      baselineSnapshot: null,
      includeDiffSection: false,
      scanStartTimestamp,
      scanEndTimestamp,
      totalScanDurationMs,
      totalScannedIpCount,
      isScanning,
      lang,
      s,
      allowBrandingLogo: false,
      allowDiffCompare: false,
      snmpL2Map,
      portTrafficRates,
      portTrafficPeaks,
      bwThresholds,
      bwBreachLogs,
    });
  }, [
    config.scope,
    config.sortBy,
    config.sortDir,
    subnet,
    start,
    end,
    allIps,
    filteredIps,
    searchQuery,
    results,
    aliases,
    license,
    branding,
    scanStartTimestamp,
    scanEndTimestamp,
    totalScanDurationMs,
    totalScannedIpCount,
    isScanning,
    lang,
    s,
    snmpL2Map,
    portTrafficRates,
    portTrafficPeaks,
    bwThresholds,
    bwBreachLogs,
  ]);

  const isBeige = theme === 'beige';
  const isWhite = theme === 'white';
  const isLight = isBeige || isWhite;

  const surfaceCls = isBeige
    ? 'bg-[#fcf8f2] text-[#4a3723] border-[#dcc7a1]'
    : isWhite
    ? 'bg-white text-slate-900 border-slate-200'
    : theme === 'gray'
    ? 'bg-zinc-900 text-zinc-100 border-zinc-700'
    : 'bg-slate-900 text-slate-100 border-slate-800';

  const borderCls = isBeige
    ? 'border-[#e6d5b8]'
    : isWhite
    ? 'border-slate-200'
    : theme === 'gray'
    ? 'border-zinc-800'
    : 'border-slate-800';

  const sidebarBgCls = isBeige
    ? 'bg-[#f6ede0]'
    : isWhite
    ? 'bg-slate-50'
    : theme === 'gray'
    ? 'bg-zinc-950/60'
    : 'bg-slate-950/60';

  const mutedCls = isBeige ? 'text-[#7c6244]' : isWhite ? 'text-slate-600' : 'text-slate-400';

  if (!isOpen) return null;

  const toggleColumn = (col: ReportColumnKey) => {
    setConfig((prev) => {
      const exists = prev.selectedColumns.includes(col);
      if (exists && prev.selectedColumns.length <= 1) return prev;
      return {
        ...prev,
        selectedColumns: exists
          ? prev.selectedColumns.filter((c) => c !== col)
          : [...prev.selectedColumns, col],
      };
    });
  };

  const handleDownload = async () => {
    if (isExporting) return;
    if (config.scope !== 'summary' && dataset.rows.length === 0 && Object.keys(results).length === 0) {
      showToast(isKo ? '내보낼 스캔 데이터가 없습니다. 먼저 스캔을 실행하세요.' : 'No scan data available to export.');
      return;
    }

    setIsExporting(true);
    try {
      const fmt = config.format;
      const filename = buildReportFilename(dataset, fmt, false);
      if (fmt === 'pdf') {
        showToast(s.exportGeneratingPdf || (isKo ? 'PDF 리포트를 생성하는 중...' : 'Generating PDF report...'));
        const res = await exportDatasetToPDF(dataset, activeCols, { filename });
        if (!res.success) {
          showToast(res.error || (isKo ? 'PDF 내보내기에 실패했습니다.' : 'PDF export failed.'));
        } else {
          showToast(`📄 ${res.filename}`);
        }
      } else if (fmt === 'xlsx' || fmt === 'excel') {
        const buf = await generateBasicGridXlsxBuffer(dataset);
        downloadBinaryBlob(buf, filename, XLSX_MIME_TYPE);
        showToast(`📊 ${filename}`);
      } else if (fmt === 'csv') {
        downloadTextBlob(generateCsvReportString(dataset, config), filename, 'text/csv;charset=utf-8;');
        showToast(`📊 ${filename}`);
      } else if (fmt === 'json') {
        downloadTextBlob(generateJsonReportString(dataset, config), filename, 'application/json;charset=utf-8;');
        showToast(`🧾 ${filename}`);
      } else if (fmt === 'markdown') {
        downloadTextBlob(generateMarkdownReportString(dataset, config), filename, 'text/markdown;charset=utf-8;');
        showToast(`📝 ${filename}`);
      } else {
        downloadTextBlob(generateInteractiveGridHtml(dataset, localIp), filename, 'text/html;charset=utf-8;');
        showToast(`🌐 ${filename}`);
      }
    } catch (err: any) {
      showToast((isKo ? '내보내기 오류: ' : 'Export error: ') + (err?.message || String(err)));
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyPreviewText = async () => {
    const text =
      config.format === 'json'
        ? generateJsonReportString(dataset, config)
        : config.format === 'csv'
        ? generateCsvReportString(dataset, config)
        : generateMarkdownReportString(dataset, config);
    const ok = await copyReportText(text);
    if (ok) {
      setIsCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setIsCopied(false), 1800);
      showToast(isKo ? '리포트 내용이 클립보드에 복사되었습니다.' : 'Report copied to clipboard.');
    }
  };

  const freeScopes: Array<{ id: ReportScope; ko: string; en: string }> = [
    { id: 'active', ko: '온라인 활성 장비', en: 'Active Devices' },
    { id: 'summary', ko: '핵심 스캔 요약', en: 'Executive Summary' },
    { id: 'search', ko: '검색 / 필터 결과', en: 'Filtered Devices' },
    { id: 'all', ko: '전체 서브넷 범위', en: 'Full Subnet Range' },
  ];

  const freeFormats: Array<{ id: ReportFormat; label: string; badge?: string; icon: React.ReactNode }> = [
    { id: 'pdf', label: 'A4 PDF', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'xlsx', label: 'Excel (.xlsx 16×16 Grid)', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
    { id: 'csv', label: 'CSV', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
    { id: 'json', label: 'JSON', icon: <FileCode className="w-3.5 h-3.5" /> },
    { id: 'markdown', label: 'Markdown', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'html_grid', label: 'HTML 16×16 Grid', icon: <Globe className="w-3.5 h-3.5" /> },
  ];

  const activeCols = config.selectedColumns.length > 0 ? config.selectedColumns : DEFAULT_SELECTED_COLUMNS;

  return (
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150 mobile-notch-modal"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-6xl h-[88vh] rounded-2xl border shadow-2xl overflow-hidden flex flex-col ${surfaceCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`px-5 py-3.5 border-b ${borderCls} flex items-center justify-between gap-3 shrink-0`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={`p-2 rounded-xl border ${isLight ? 'bg-sky-50 border-sky-200 text-sky-600' : 'bg-sky-500/15 border-sky-500/30 text-sky-400'}`}>
              <FileDown className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-sm sm:text-base truncate">
                {isKo ? '통합 리포트 내보내기 센터' : 'Report Export Center'}
              </h2>
              <p className={`text-[11px] font-mono truncate ${mutedCls}`}>
                {subnet}.0/24 ({subnet}.{start}~.{end}) · {dataset.kpis.activeDeviceCount}/{dataset.kpis.totalDeviceCount} Active · Community Edition
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onRequireProLicense('autoReportArchive')}
              className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${borderCls} ${mutedCls} hover:opacity-80`}
            >
              <History className="w-3.5 h-3.5" />
              <span>{isKo ? '자동 아카이브' : 'Archive'}</span>
              <Lock className="w-3 h-3 text-amber-500" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-lg cursor-pointer ${mutedCls} hover:opacity-80`}
              aria-label={isKo ? '닫기' : 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body Split */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Controls */}
          <div className={`w-full lg:w-80 shrink-0 border-b lg:border-b-0 lg:border-r ${borderCls} ${sidebarBgCls} flex flex-col min-h-0`}>
            <div className={`grid grid-cols-3 border-b ${borderCls} text-[11px] font-bold shrink-0`}>
              <button
                type="button"
                onClick={() => setLeftTab('data')}
                className={`py-2.5 flex items-center justify-center gap-1 cursor-pointer border-b-2 ${
                  leftTab === 'data' ? 'border-sky-500 text-sky-500' : `border-transparent ${mutedCls}`
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>{isKo ? '범위·포맷' : 'Format'}</span>
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('columns')}
                className={`py-2.5 flex items-center justify-center gap-1 cursor-pointer border-b-2 ${
                  leftTab === 'columns' ? 'border-sky-500 text-sky-500' : `border-transparent ${mutedCls}`
                }`}
              >
                <Columns className="w-3.5 h-3.5" />
                <span>{isKo ? '컬럼·정렬' : 'Columns'}</span>
              </button>
              <button
                type="button"
                onClick={() => onRequireProLicense('reportBrandingLogo')}
                className={`py-2.5 flex items-center justify-center gap-1 cursor-pointer border-b-2 border-transparent ${mutedCls} hover:text-amber-500`}
              >
                <Palette className="w-3.5 h-3.5" />
                <span>{isKo ? '브랜딩' : 'Brand'}</span>
                <Lock className="w-2.5 h-2.5 text-amber-500" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {leftTab === 'data' ? (
                <>
                  <div className="space-y-1.5">
                    <div className="font-bold text-[11px] uppercase tracking-wider opacity-70">
                      {isKo ? '보고서 범위 (Scope)' : 'Report Scope'}
                    </div>
                    <div className="space-y-1">
                      {freeScopes.map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => setConfig((p) => ({ ...p, scope: sc.id }))}
                          className={`w-full text-left px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer flex items-center justify-between ${
                            config.scope === sc.id
                              ? 'border-sky-500 bg-sky-500/15 text-sky-500'
                              : `${borderCls} hover:border-sky-500/40`
                          }`}
                        >
                          <span>{isKo ? sc.ko : sc.en}</span>
                          {config.scope === sc.id && <Check className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => onRequireProLicense('reportAuditExport')}
                        className={`w-full text-left px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer flex items-center justify-between opacity-75 ${borderCls}`}
                      >
                        <span>{isKo ? '정밀 보안 감사 범위' : 'Security Audit Scope'}</span>
                        <Lock className="w-3.5 h-3.5 text-amber-500" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequireProLicense('reportDiffCompare')}
                        className={`w-full text-left px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer flex items-center justify-between opacity-75 ${borderCls}`}
                      >
                        <span>{isKo ? '스냅샷 변화 비교' : 'Snapshot Diff Scope'}</span>
                        <Lock className="w-3.5 h-3.5 text-amber-500" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-bold text-[11px] uppercase tracking-wider opacity-70">
                      {isKo ? '출력 포맷 (Format)' : 'Output Format'}
                    </div>
                    <div className="space-y-1">
                      {freeFormats.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setConfig((p) => ({ ...p, format: f.id }))}
                          className={`w-full text-left px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer flex items-center justify-between ${
                            config.format === f.id
                              ? 'border-sky-500 bg-sky-500/15 text-sky-500'
                              : `${borderCls} hover:border-sky-500/40`
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            {f.icon}
                            <span>{f.label}</span>
                          </span>
                          {config.format === f.id && <Check className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => onRequireProLicense('reportAuditExport')}
                        className={`w-full text-left px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer flex items-center justify-between opacity-75 ${borderCls}`}
                      >
                        <span className="flex items-center gap-2">
                          <Globe className="w-3.5 h-3.5" />
                          <span>{isKo ? 'HTML 보안 감사 보고서' : 'HTML Printable Audit'}</span>
                        </span>
                        <Lock className="w-3.5 h-3.5 text-amber-500" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequireProLicense('reportExcelFullWorkbook')}
                        className={`w-full text-left px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer flex items-center justify-between opacity-75 ${borderCls}`}
                      >
                        <span className="flex items-center gap-2">
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          <span>{isKo ? '멀티시트 전체 보고서 엑셀' : 'Full Multi-Sheet Excel'}</span>
                        </span>
                        <Lock className="w-3.5 h-3.5 text-amber-500" />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-2">
                    <div className="font-bold text-[11px] uppercase tracking-wider opacity-70 flex items-center gap-1.5">
                      <ArrowUpDown className="w-3.5 h-3.5" />
                      <span>{isKo ? '정렬 기준' : 'Sort Order'}</span>
                    </div>
                    <div className="flex gap-2">
                      <select
                        value={config.sortBy}
                        onChange={(e) => setConfig((p) => ({ ...p, sortBy: e.target.value as ReportSortKey }))}
                        className={`flex-1 px-2.5 py-2 rounded-lg border text-xs ${borderCls} ${isLight ? 'bg-white' : 'bg-black/30'}`}
                      >
                        <option value="ip">IP Address</option>
                        <option value="status">Status</option>
                        <option value="hostname">Hostname</option>
                        <option value="latency">RTT Latency</option>
                        <option value="ports">Open Ports</option>
                        <option value="risk">Risk Level</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setConfig((p) => ({ ...p, sortDir: p.sortDir === 'asc' ? 'desc' : 'asc' }))}
                        className={`px-3 py-2 rounded-lg border font-mono font-bold cursor-pointer ${borderCls}`}
                      >
                        {config.sortDir.toUpperCase()}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-bold text-[11px] uppercase tracking-wider opacity-70">
                      {isKo ? '포함 컬럼 선택' : 'Included Columns'}
                    </div>
                    <div className="space-y-1">
                      {REPORT_COLUMNS_META.map((col) => {
                        const checked = activeCols.includes(col.key);
                        return (
                          <label
                            key={col.key}
                            className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                              checked ? 'border-sky-500/40 bg-sky-500/5' : borderCls
                            }`}
                          >
                            <span className="text-xs font-medium">{isKo ? col.labelKo : col.labelEn}</span>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleColumn(col.key)}
                              className="accent-sky-500"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right Preview Area */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            <div className={`px-5 py-3 border-b ${borderCls} flex flex-wrap items-center justify-between gap-2 shrink-0`}>
              <div className="text-xs font-bold flex items-center gap-3">
                <span>{dataset.scopeLabel}</span>
                <span className={`font-mono text-[11px] ${mutedCls}`}>
                  {dataset.rows.length} {isKo ? '개 행' : 'rows'} · {formatTimestampLocal(dataset.generatedAt)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPreviewText}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${borderCls}`}
                >
                  {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{isKo ? '텍스트 복사' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={isExporting}
                  className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{isExporting ? '...' : isKo ? '내보내기 저장' : 'Export File'}</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-5 space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className={`p-3 rounded-xl border ${borderCls} ${sidebarBgCls}`}>
                  <div className={`text-[10px] font-bold uppercase ${mutedCls}`}>{isKo ? '총 스캔 IP' : 'Scanned IPs'}</div>
                  <div className="text-lg font-black font-mono mt-0.5">{dataset.kpis.totalScannedIpCount}</div>
                </div>
                <div className={`p-3 rounded-xl border ${borderCls} ${sidebarBgCls}`}>
                  <div className={`text-[10px] font-bold uppercase ${mutedCls}`}>{isKo ? '활성 장비' : 'Active'}</div>
                  <div className="text-lg font-black font-mono text-emerald-500 mt-0.5">{dataset.kpis.activeDeviceCount}</div>
                </div>
                <div className={`p-3 rounded-xl border ${borderCls} ${sidebarBgCls}`}>
                  <div className={`text-[10px] font-bold uppercase ${mutedCls}`}>{isKo ? '개방 포트' : 'Open Ports'}</div>
                  <div className="text-lg font-black font-mono text-sky-500 mt-0.5">{dataset.kpis.totalOpenPorts}</div>
                </div>
                <div className={`p-3 rounded-xl border ${borderCls} ${sidebarBgCls}`}>
                  <div className={`text-[10px] font-bold uppercase ${mutedCls}`}>{isKo ? '보안 주의 포트' : 'Risk Alerts'}</div>
                  <div className={`text-lg font-black font-mono mt-0.5 ${dataset.kpis.highRiskAlertCount > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                    {dataset.kpis.highRiskAlertCount}
                  </div>
                </div>
              </div>

              {/* Preview Table */}
              <div className={`rounded-xl border ${borderCls} overflow-hidden`}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className={`${sidebarBgCls} border-b ${borderCls}`}>
                        {activeCols.map((col) => (
                          <th key={col} className="px-3 py-2 font-bold whitespace-nowrap">
                            {getColumnHeader(col, lang)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${borderCls}`}>
                      {dataset.rows.slice(0, 100).map((row) => (
                        <tr key={row.ip} className="hover:bg-sky-500/5">
                          {activeCols.map((col) => (
                            <td
                              key={col}
                              className={`px-3 py-1.5 whitespace-nowrap ${
                                col === 'ip' || col === 'mac' || col === 'latency' ? 'font-mono' : ''
                              }`}
                            >
                              {getColumnValue(row, col, lang)}
                            </td>
                          ))}
                        </tr>
                      ))}
                      {dataset.rows.length === 0 && (
                        <tr>
                          <td colSpan={activeCols.length} className={`px-4 py-8 text-center ${mutedCls}`}>
                            {isKo ? '표시할 스캔 결과가 없습니다.' : 'No scan rows to preview.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
