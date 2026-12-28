import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cable,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileText,
  History,
  Play,
  RefreshCw,
  ShieldAlert,
  Stethoscope,
  Tag,
  X,
  XCircle,
} from 'lucide-react';
import type { SnmpL2MappingResult } from '../types';
import {
  AutoTestResponse,
  LinkQualityResponse,
  buildFieldVerificationHtml,
  buildFieldVerificationJson,
  buildFieldVerificationSummaryText,
  runFieldAutoTest,
  runFieldLinkQualityTest,
} from '../services/fieldDiagnosticsService';
import {
  DiagnosticsHistoryEntry,
  compareDiagnosticsSnapshots,
  createAutoTestHistoryEntry,
  createLinkQualityHistoryEntry,
  deleteDiagnosticsHistoryFromBackend,
  loadDiagnosticsHistory,
  pushDiagnosticsHistoryEntryToBackend,
  saveDiagnosticsHistory,
  syncDiagnosticsHistoryFromBackend,
  subscribeDiagnosticsHistoryUpdated,
} from '../services/fieldDiagnosticsHistoryStore';
import {
  PortLabelMap,
  loadPortLabels,
  pushPortLabelsToBackend,
  removePortLabel,
  syncPortLabelsFromBackend,
  upsertPortLabel,
} from '../services/portLabelStore';
import { analyzeSwitchHealthReport } from '../services/switchHealthAnalytics';
import { copyTextToClipboard } from '../services/clipboard';
import { DiagnosticsHistoryTab } from './field-diagnostics/DiagnosticsHistoryTab';
import { PortLabelsTab } from './field-diagnostics/PortLabelsTab';
import { VendorDiagnosticsTab } from './field-diagnostics/VendorDiagnosticsTab';

type DiagnosticsTabId = 'run' | 'history' | 'labels' | 'vendors';

interface FieldDiagnosticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTargetIp?: string;
  defaultGatewayIp?: string;
  snmpL2Map?: SnmpL2MappingResult | null;
  theme?: 'dark' | 'gray' | 'white' | 'beige';
  lang?: 'ko' | 'en';
  onStatusToast?: (msg: string) => void;
}

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const FieldDiagnosticsModal: React.FC<FieldDiagnosticsModalProps> = ({
  isOpen,
  onClose,
  defaultTargetIp = '',
  defaultGatewayIp = '',
  snmpL2Map,
  theme = 'dark',
  lang = 'ko',
  onStatusToast,
}) => {
  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';

  const [activeTab, setActiveTab] = useState<DiagnosticsTabId>('run');

  const [autoTest, setAutoTest] = useState<AutoTestResponse | null>(null);
  const [autoTesting, setAutoTesting] = useState(false);
  const [autoError, setAutoError] = useState('');

  const [targetIp, setTargetIp] = useState(defaultTargetIp || defaultGatewayIp || '');
  const [sampleCount, setSampleCount] = useState(15);
  const [linkQuality, setLinkQuality] = useState<LinkQualityResponse | null>(null);
  const [lqRunning, setLqRunning] = useState(false);
  const [lqError, setLqError] = useState('');

  const [siteName, setSiteName] = useState('');
  const [technician, setTechnician] = useState('');
  const [notes, setNotes] = useState('');

  const [history, setHistory] = useState<DiagnosticsHistoryEntry[]>(() => loadDiagnosticsHistory());
  const [portLabels, setPortLabels] = useState<PortLabelMap>(() => loadPortLabels());

  const autoAbortRef = useRef<AbortController | null>(null);
  const lqAbortRef = useRef<AbortController | null>(null);
  const prevOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onToastRef = useRef(onStatusToast);
  const targetIpRef = useRef(targetIp);
  const defaultTargetIpRef = useRef(defaultTargetIp);
  const defaultGatewayIpRef = useRef(defaultGatewayIp);
  onCloseRef.current = onClose;
  onToastRef.current = onStatusToast;
  targetIpRef.current = targetIp;
  defaultTargetIpRef.current = defaultTargetIp;
  defaultGatewayIpRef.current = defaultGatewayIp;

  const recordHistoryEntry = useCallback((entry: DiagnosticsHistoryEntry) => {
    setHistory((prev) => saveDiagnosticsHistory([entry, ...prev]));
    void pushDiagnosticsHistoryEntryToBackend(entry);
  }, []);

  const executeAutoTest = useCallback(
    async () => {
      autoAbortRef.current?.abort();
      const ctrl = new AbortController();
      autoAbortRef.current = ctrl;
      setAutoTesting(true);
      setAutoError('');
      try {
        const res = await runFieldAutoTest({
          gatewayIp: defaultGatewayIpRef.current || undefined,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;

        setAutoTest(res);
        if (!targetIpRef.current && res.gatewayIp) setTargetIp(res.gatewayIp);

        const entry = createAutoTestHistoryEntry(res, 'manual');
        recordHistoryEntry(entry);

        onToastRef.current?.(
          isKo
            ? `AutoTest 완료: ${res.overallStatus.toUpperCase()} (${res.score}/100)`
            : `AutoTest complete: ${res.overallStatus.toUpperCase()} (${res.score}/100)`
        );
      } catch (err: any) {
        if (!ctrl.signal.aborted && err?.name !== 'AbortError') {
          setAutoError(err?.message || (isKo ? '진단 요청 실패' : 'Diagnostics failed'));
        }
      } finally {
        if (autoAbortRef.current === ctrl) {
          autoAbortRef.current = null;
          setAutoTesting(false);
        }
      }
    },
    [isKo, recordHistoryEntry]
  );

  // Sync persisted history & port labels from backend when opened
  useEffect(() => {
    if (!isOpen) {
      prevOpenRef.current = false;
      autoAbortRef.current?.abort();
      autoAbortRef.current = null;
      lqAbortRef.current?.abort();
      lqAbortRef.current = null;
      setAutoTesting(false);
      setLqRunning(false);
      return;
    }
    if (!prevOpenRef.current) {
      if (defaultTargetIpRef.current) setTargetIp(defaultTargetIpRef.current);
      else if (defaultGatewayIpRef.current) setTargetIp(defaultGatewayIpRef.current);
      prevOpenRef.current = true;
      void syncDiagnosticsHistoryFromBackend().then((synced) => {
        if (synced) setHistory(synced);
      });
      void syncPortLabelsFromBackend().then((synced) => {
        if (synced) setPortLabels(synced);
      });
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      autoAbortRef.current?.abort();
      autoAbortRef.current = null;
      lqAbortRef.current?.abort();
      lqAbortRef.current = null;
    };
  }, [isOpen]);

  // Sync diagnostics history updates across views
  useEffect(() => {
    const unsubHistory = subscribeDiagnosticsHistoryUpdated((next) => {
      setHistory(next);
    });
    return () => {
      unsubHistory();
    };
  }, []);

  const switchHealth = useMemo(() => analyzeSwitchHealthReport(snmpL2Map), [snmpL2Map]);

  const latestAutoDiff = useMemo(() => {
    const autos = history.filter((h) => h.kind === 'autotest');
    if (autos.length < 2) return null;
    return compareDiagnosticsSnapshots(autos[1], autos[0]);
  }, [history]);

  if (!isOpen) return null;

  const surfaceCls = isLight
    ? theme === 'beige'
      ? 'bg-[#f6f1e7] border-[#d6c9b2] text-[#2c251c]'
      : 'bg-white border-slate-300 text-slate-900'
    : 'bg-slate-950 border-slate-700 text-slate-100';

  const cardCls = isLight
    ? theme === 'beige'
      ? 'bg-[#efe8da] border-[#d6c9b2]'
      : 'bg-slate-50 border-slate-200'
    : 'bg-slate-900/70 border-slate-800';

  const inputCls = isLight
    ? 'bg-white border-slate-300 text-slate-900 focus:border-sky-500'
    : 'bg-slate-950 border-slate-700 text-slate-100 focus:border-sky-500';

  const mutedCls = isLight ? 'text-slate-600' : 'text-slate-400';

  const handleRunLinkQuality = async () => {
    const ip = targetIp.trim();
    if (!ip) {
      setLqError(isKo ? '대상 IPv4를 입력하세요.' : 'Enter a target IPv4 address.');
      return;
    }
    lqAbortRef.current?.abort();
    const ctrl = new AbortController();
    lqAbortRef.current = ctrl;
    setLqRunning(true);
    setLqError('');
    try {
      const res = await runFieldLinkQualityTest({
        ip,
        count: sampleCount,
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      setLinkQuality(res);
      recordHistoryEntry(createLinkQualityHistoryEntry(res, 'manual'));
      onStatusToast?.(
        isKo
          ? `링크 품질 ${res.qualityGrade}등급 (${res.score}점 · 손실 ${res.lossPercent}%)`
          : `Link quality grade ${res.qualityGrade} (${res.score} · loss ${res.lossPercent}%)`
      );
    } catch (err: any) {
      if (!ctrl.signal.aborted && err?.name !== 'AbortError') {
        setLqError(err?.message || (isKo ? '링크 품질 테스트 실패' : 'Link quality test failed'));
      }
    } finally {
      if (lqAbortRef.current === ctrl) {
        setLqRunning(false);
        lqAbortRef.current = null;
      }
    }
  };

  const reportCtx = { siteName, technician, notes, autoTest, linkQuality, switchHealth, portLabels, lang };

  const handleCopySummary = async () => {
    const ok = await copyTextToClipboard(buildFieldVerificationSummaryText(reportCtx));
    onStatusToast?.(
      ok
        ? isKo
          ? '현장 검증 요약을 복사했습니다.'
          : 'Field report summary copied.'
        : isKo
        ? '클립보드 복사에 실패했습니다.'
        : 'Failed to copy to clipboard.'
    );
  };

  const handleDownloadJson = () => {
    downloadTextFile(
      `field-verification-${Date.now()}.json`,
      buildFieldVerificationJson(reportCtx),
      'application/json;charset=utf-8'
    );
  };

  const handleDownloadHtml = () => {
    downloadTextFile(
      `field-verification-${Date.now()}.html`,
      buildFieldVerificationHtml(reportCtx),
      'text/html;charset=utf-8'
    );
  };

  const handleDeleteHistoryEntry = (id: string) => {
    setHistory((prev) => saveDiagnosticsHistory(prev.filter((item) => item.id !== id)));
    void deleteDiagnosticsHistoryFromBackend(id).then((synced) => {
      if (!synced) {
        onStatusToast?.(
          isKo
            ? '로컬에서 삭제되었으며, 서버 연결 시 자동 반영됩니다.'
            : 'Deleted locally; backend deletion will sync on reconnect.'
        );
      }
    });
  };

  const handleClearHistory = () => {
    setHistory(saveDiagnosticsHistory([]));
    void deleteDiagnosticsHistoryFromBackend().then((synced) => {
      onStatusToast?.(
        synced
          ? isKo
            ? '진단 이력을 모두 삭제했습니다.'
            : 'Cleared all diagnostics history.'
          : isKo
          ? '로컬 이력을 비웠으며, 서버 연결 시 자동 반영됩니다.'
          : 'Cleared locally; backend deletion will sync on reconnect.'
      );
    });
  };

  const handleSavePortLabel = (
    switchIp: string,
    portName: string,
    patch: { patchPanel?: string; jackId?: string; cableId?: string; room?: string; notes?: string }
  ) => {
    const next = upsertPortLabel(portLabels, switchIp, portName, patch);
    setPortLabels(next);
    void pushPortLabelsToBackend(next);
    onStatusToast?.(isKo ? `${portName} 라벨을 저장했습니다.` : `Saved label for ${portName}.`);
  };

  const handleDeletePortLabel = (key: string) => {
    const next = removePortLabel(portLabels, key);
    setPortLabels(next);
    void pushPortLabelsToBackend(next);
  };

  const renderStatusIcon = (status: string) => {
    if (status === 'pass' || status === 'healthy') return <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />;
    if (status === 'warn') return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />;
    if (status === 'fail' || status === 'critical') return <XCircle className="w-4 h-4 text-rose-500 shrink-0" />;
    return <Activity className="w-4 h-4 text-slate-400 shrink-0" />;
  };

  const sparkMax = linkQuality
    ? Math.max(1, ...linkQuality.samples.filter((s) => s.success && typeof s.rttMs === 'number').map((s) => s.rttMs || 0))
    : 1;

  const tabs: Array<{ id: DiagnosticsTabId; labelKo: string; labelEn: string; icon: React.ReactNode; count?: number }> = [
    { id: 'run', labelKo: '점검 실행', labelEn: 'Run', icon: <Stethoscope className="w-3.5 h-3.5" /> },
    { id: 'history', labelKo: '이력 비교', labelEn: 'History & Diff', icon: <History className="w-3.5 h-3.5" />, count: history.length },
    { id: 'labels', labelKo: '패치·단자함 라벨', labelEn: 'Port Labels', icon: <Tag className="w-3.5 h-3.5" />, count: Object.keys(portLabels).length },
    { id: 'vendors', labelKo: '제조사 TDR·광 진단', labelEn: 'Vendor TDR/DOM', icon: <Cable className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={isKo ? '현장 네트워크 진단 (AutoTest)' : 'Field Network Diagnostics (AutoTest)'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`w-full max-w-5xl max-h-[90vh] flex flex-col border rounded-lg shadow-2xl overflow-hidden ${surfaceCls}`}>
        {/* Header */}
        <div className={`flex items-center justify-between px-4 py-3 border-b ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <Stethoscope className="w-4.5 h-4.5 text-sky-500 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">
                {isKo ? '현장 네트워크 진단 센터 (AutoTest · 이력 비교 · 라벨 · 다중 제조사 진단)' : 'Field Diagnostics Center (AutoTest · History · Labels · Multi-Vendor)'}
              </h2>
              <p className={`text-[11px] truncate ${mutedCls}`}>
                {isKo
                  ? '원클릭 연결 점검, 결과 이력 비교, 패치 패널 라벨 매핑 및 제조사별 TDR/광 DOM 진단'
                  : 'One-click AutoTest, snapshot diffing, patch panel labeling, and multi-vendor TDR/DOM'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-md cursor-pointer ${isLight ? 'hover:bg-slate-200' : 'hover:bg-slate-800'}`}
            aria-label={isKo ? '닫기' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className={`flex items-center gap-1 px-4 pt-2 border-b overflow-x-auto ${isLight ? 'border-slate-200 bg-slate-50/70' : 'border-slate-800 bg-slate-900/50'}`}>
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`field-diag-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 text-[11.5px] font-semibold flex items-center gap-1.5 border-b-2 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'border-sky-500 text-sky-500'
                    : `border-transparent ${mutedCls} ${isLight ? 'hover:text-slate-900' : 'hover:text-slate-200'}`
                }`}
              >
                {tab.icon}
                <span>{isKo ? tab.labelKo : tab.labelEn}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span className={`font-mono text-[10px] px-1 rounded-md tabular-nums ${isLight ? 'bg-slate-200 text-slate-700' : 'bg-slate-800 text-slate-300'}`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {activeTab === 'run' && (
            <>
              {/* 1. AutoTest Section */}
              <section className={`border rounded-md p-3 space-y-3 ${cardCls}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold">
                      {isKo ? '1. 원클릭 AutoTest (링크 → IP/DHCP → 게이트웨이 → DNS → 인터넷 → 인접 스위치)' : '1. One-Click AutoTest (Link → IP/DHCP → Gateway → DNS → Internet → Switch)'}
                    </h3>
                    {autoTest && (
                      <div className={`flex flex-wrap items-center gap-2 text-[11px] tabular-nums mt-0.5 ${mutedCls}`}>
                        <span>
                          {autoTest.overallStatus.toUpperCase()} · {autoTest.score}/100 · {autoTest.durationMs}ms · {autoTest.engine}
                        </span>
                        {latestAutoDiff && (
                          <span
                            className={`font-semibold ${
                              latestAutoDiff.scoreDelta > 0
                                ? 'text-emerald-500'
                                : latestAutoDiff.scoreDelta < 0
                                ? 'text-rose-500'
                                : ''
                            }`}
                          >
                            ({isKo ? '이전 대비' : 'vs prev'} {latestAutoDiff.scoreDelta > 0 ? '+' : ''}
                            {latestAutoDiff.scoreDelta})
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid="run-autotest-btn"
                    onClick={() => void executeAutoTest()}
                    disabled={autoTesting}
                    className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {autoTesting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{autoTesting ? (isKo ? '점검 중...' : 'Testing...') : (isKo ? 'AutoTest 실행' : 'Run AutoTest')}</span>
                  </button>
                </div>

                {autoError && <div className="text-[11px] text-rose-500">{autoError}</div>}

                {autoTest && (
                  <div className="divide-y divide-slate-700/30 border-t border-slate-700/30">
                    {autoTest.steps.map((step) => (
                      <div key={step.id} className="py-1.5 flex items-center gap-2 text-[11.5px]">
                        {renderStatusIcon(step.status)}
                        <span className="font-semibold w-44 shrink-0 truncate">{isKo ? step.labelKo : step.labelEn}</span>
                        <span className={`font-mono text-[11px] w-36 shrink-0 truncate ${mutedCls}`}>{step.value || '—'}</span>
                        <span className={`flex-1 truncate ${mutedCls}`}>{step.detail}</span>
                        <span className="font-mono tabular-nums text-[11px] w-16 text-right shrink-0">
                          {typeof step.latencyMs === 'number' && step.latencyMs > 0 ? `${step.latencyMs}ms` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 2. Link Quality Test */}
              <section className={`border rounded-md p-3 space-y-3 ${cardCls}`}>
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div className="space-y-1 flex-1 min-w-[200px]">
                    <h3 className="text-xs font-bold">
                      {isKo ? '2. 경량 링크 품질 테스트 (손실률 · 지터 · P95 · 인터페이스 MTU)' : '2. Link Quality Test (Loss · Jitter · P95 · Interface MTU)'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={targetIp}
                        onChange={(e) => setTargetIp(e.target.value)}
                        placeholder="192.168.0.1"
                        className={`px-2 py-1 text-[11.5px] font-mono border rounded-md w-40 outline-none ${inputCls}`}
                      />
                      <select
                        value={sampleCount}
                        onChange={(e) => setSampleCount(Number(e.target.value))}
                        className={`px-2 py-1 text-[11.5px] border rounded-md outline-none ${inputCls}`}
                      >
                        <option value={10}>{isKo ? '10회 프로브' : '10 probes'}</option>
                        <option value={15}>{isKo ? '15회 프로브' : '15 probes'}</option>
                        <option value={30}>{isKo ? '30회 프로브' : '30 probes'}</option>
                      </select>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="run-link-quality-btn"
                    onClick={handleRunLinkQuality}
                    disabled={lqRunning}
                    className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {lqRunning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
                    <span>{lqRunning ? (isKo ? '측정 중...' : 'Measuring...') : (isKo ? '품질 측정' : 'Test Link')}</span>
                  </button>
                </div>

                {lqError && <div className="text-[11px] text-rose-500">{lqError}</div>}

                {linkQuality && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px] tabular-nums">
                      <div className={`border rounded-md p-2 ${surfaceCls}`}>
                        <div className={mutedCls}>{isKo ? '등급 / 점수' : 'Grade / Score'}</div>
                        <div className="text-sm font-bold">{linkQuality.qualityGrade} · {linkQuality.score}</div>
                      </div>
                      <div className={`border rounded-md p-2 ${surfaceCls}`}>
                        <div className={mutedCls}>{isKo ? '손실률' : 'Packet Loss'}</div>
                        <div className="text-sm font-bold">{linkQuality.lossPercent}% ({linkQuality.lost}/{linkQuality.sent})</div>
                      </div>
                      <div className={`border rounded-md p-2 ${surfaceCls}`}>
                        <div className={mutedCls}>{isKo ? '평균 RTT' : 'Avg RTT'}</div>
                        <div className="text-sm font-bold">{linkQuality.avgMs} ms</div>
                      </div>
                      <div className={`border rounded-md p-2 ${surfaceCls}`}>
                        <div className={mutedCls}>{isKo ? '최소 / 최대' : 'Min / Max'}</div>
                        <div className="text-sm font-bold">{linkQuality.minMs} / {linkQuality.maxMs}</div>
                      </div>
                      <div className={`border rounded-md p-2 ${surfaceCls}`}>
                        <div className={mutedCls}>{isKo ? '지터 / P95' : 'Jitter / P95'}</div>
                        <div className="text-sm font-bold">{linkQuality.jitterMs} / {linkQuality.p95Ms}</div>
                      </div>
                      <div className={`border rounded-md p-2 ${surfaceCls}`}>
                        <div className={mutedCls}>{isKo ? '인터페이스 MTU' : 'Interface MTU'}</div>
                        <div className="text-sm font-bold">{linkQuality.interfaceMtu ? linkQuality.interfaceMtu : '—'}</div>
                      </div>
                    </div>

                    <div className={`border rounded-md p-2 ${surfaceCls}`}>
                      <svg
                        viewBox={`0 0 ${Math.max(1, linkQuality.samples.length) * 10} 48`}
                        preserveAspectRatio="none"
                        className="w-full h-12 block"
                        role="img"
                        aria-label={isKo ? 'RTT 응답 시간 막대 그래프' : 'RTT latency sparkline'}
                      >
                        {linkQuality.samples.map((s, idx) => {
                          const h = s.success
                            ? Math.max(6, Math.round(((s.rttMs || 0) / sparkMax) * 48))
                            : 48;
                          const y = 48 - h;
                          return (
                            <rect
                              key={s.seq}
                              x={idx * 10 + 1}
                              y={y}
                              width={8}
                              height={h}
                              rx={1}
                              className={s.success ? 'fill-sky-500/80' : 'fill-rose-500/80'}
                            >
                              <title>{s.success ? `#${s.seq}: ${s.rttMs}ms (${s.method})` : `#${s.seq}: LOST`}</title>
                            </rect>
                          );
                        })}
                      </svg>
                    </div>
                  </div>
                )}
              </section>

              {/* 3. Switch Health Summary */}
              <section className={`border rounded-md p-3 space-y-2.5 ${cardCls}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                    <span>{isKo ? '3. 관리형 스위치 포트 건강 점검 (PoE · FCS/충돌 · Duplex · 광 DDM · TDR)' : '3. Switch Port Health (PoE · FCS/Collisions · Duplex · Optical DDM · TDR)'}</span>
                  </h3>
                  <span className={`text-[11px] tabular-nums ${mutedCls}`}>
                    {isKo
                      ? `스위치 ${switchHealth.switches.length}대 · PoE ${switchHealth.totalPoeWatts}W · FCS ${switchHealth.totalFcsErrorPorts} · 지연충돌 ${switchHealth.totalLateCollisionPorts} · 경보 ${switchHealth.anomalies.length}건`
                      : `${switchHealth.switches.length} sw · PoE ${switchHealth.totalPoeWatts}W · FCS ${switchHealth.totalFcsErrorPorts} · LateColl ${switchHealth.totalLateCollisionPorts} · ${switchHealth.anomalies.length} alerts`}
                  </span>
                </div>

                {switchHealth.switches.length === 0 ? (
                  <p className={`text-[11px] ${mutedCls}`}>
                    {isKo
                      ? '수집된 SNMP 스위치 데이터가 없습니다. 스위치 폴링 후 오류·PoE·Duplex·광 파워 이상이 자동 표시됩니다.'
                      : 'No SNMP switch data loaded yet. Poll managed switches to surface error, PoE, duplex, optical DDM, and TDR alerts.'}
                  </p>
                ) : switchHealth.anomalies.length === 0 ? (
                  <div className="text-[11px] text-emerald-500 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isKo ? '감지된 포트 오류·PoE·Duplex·광 DDM 이상이 없습니다.' : 'No port errors, PoE faults, duplex mismatches, or optical warnings detected.'}</span>
                  </div>
                ) : (
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-700/30 border-t border-slate-700/30">
                    {switchHealth.anomalies.slice(0, 20).map((a, idx) => (
                      <div key={`${a.switchIp}-${a.portName}-${a.kind}-${idx}`} className="py-1.5 flex items-center gap-2 text-[11px]">
                        {renderStatusIcon(a.severity)}
                        <span className="font-semibold truncate max-w-[140px]">{a.switchName}</span>
                        <span className="font-mono shrink-0">{a.portName}</span>
                        <span className="font-mono text-amber-500 shrink-0 tabular-nums">{a.metricValue}</span>
                        <span className={`flex-1 truncate ${mutedCls}`}>{isKo ? a.messageKo : a.messageEn}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 4. Report Export */}
              <section className={`border rounded-md p-3 space-y-2.5 ${cardCls}`}>
                <h3 className="text-xs font-bold flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-sky-500" />
                  <span>{isKo ? '4. 현장 검증 성적서 내보내기 (라벨 매핑 포함)' : '4. Field Verification Report Export (includes port labels)'}</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={siteName}
                    onChange={(e) => setSiteName(e.target.value)}
                    placeholder={isKo ? '현장/위치 (예: 본사 3층 MDF)' : 'Site / Location (e.g., Floor 3 MDF)'}
                    className={`px-2 py-1.5 text-[11.5px] border rounded-md outline-none ${inputCls}`}
                  />
                  <input
                    type="text"
                    value={technician}
                    onChange={(e) => setTechnician(e.target.value)}
                    placeholder={isKo ? '점검자명' : 'Technician name'}
                    className={`px-2 py-1.5 text-[11.5px] border rounded-md outline-none ${inputCls}`}
                  />
                </div>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isKo ? '현장 메모, 교체 작업 내용, 특이 사항' : 'Notes, corrective actions, observations'}
                  className={`w-full px-2 py-1.5 text-[11.5px] border rounded-md outline-none resize-none ${inputCls}`}
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopySummary()}
                    className={`px-3 py-1.5 rounded-md border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
                      isLight ? 'bg-white border-slate-300 hover:bg-slate-100' : 'bg-slate-900 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    <span>{isKo ? '요약 복사' : 'Copy Summary'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className={`px-3 py-1.5 rounded-md border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
                      isLight ? 'bg-white border-slate-300 hover:bg-slate-100' : 'bg-slate-900 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadHtml}
                    className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{isKo ? '인쇄용 성적서(HTML)' : 'Printable Report (HTML)'}</span>
                  </button>
                </div>
              </section>
            </>
          )}

          {activeTab === 'history' && (
            <DiagnosticsHistoryTab
              entries={history}
              onDeleteEntry={handleDeleteHistoryEntry}
              onClearAll={handleClearHistory}
              isLight={isLight}
              cardCls={cardCls}
              surfaceCls={surfaceCls}
              inputCls={inputCls}
              mutedCls={mutedCls}
              lang={lang}
            />
          )}

          {activeTab === 'labels' && (
            <PortLabelsTab
              labels={portLabels}
              snmpL2Map={snmpL2Map}
              onSaveLabel={handleSavePortLabel}
              onDeleteLabel={handleDeletePortLabel}
              onDownloadCsv={(name, content) => downloadTextFile(name, content, 'text/csv;charset=utf-8')}
              isLight={isLight}
              cardCls={cardCls}
              inputCls={inputCls}
              mutedCls={mutedCls}
              lang={lang}
            />
          )}

          {activeTab === 'vendors' && (
            <VendorDiagnosticsTab
              snmpL2Map={snmpL2Map}
              onStatusToast={onStatusToast}
              isLight={isLight}
              cardCls={cardCls}
              surfaceCls={surfaceCls}
              inputCls={inputCls}
              mutedCls={mutedCls}
              lang={lang}
            />
          )}
        </div>
      </div>
    </div>
  );
};
