import React, { useEffect, useMemo, useState } from 'react';
import {
  GitFork,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { stopHubPortBeacon, triggerHubPortBeacon } from '../services/hubDistanceAndLocatorUtils';
import {
  NativeUnmanagedHubProbeResult,
  ScanResult,
  TopologyNode,
  UnmanagedHubCandidate,
  UnmanagedHubPlacement,
} from '../types';
import { compareIpv4 } from '../services/cidrUtils';

export interface UnmanagedHubModalPreset {
  preselectChildIps?: string[];
  editPlacementId?: string;
  defaultParentIp?: string;
  promoteDeviceIp?: string;
  defaultLabel?: string;
  defaultPort?: string;
}

interface UnmanagedHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  gatewayIp: string;
  nodes: TopologyNode[];
  results: Record<string, ScanResult>;
  candidates: UnmanagedHubCandidate[];
  placements: UnmanagedHubPlacement[];
  nativeProbe?: NativeUnmanagedHubProbeResult | null;
  isProbing: boolean;
  onReprobe: () => void;
  onUpsertPlacement: (placement: UnmanagedHubPlacement) => void;
  onRemovePlacement: (placementId: string) => void;
  preset?: UnmanagedHubModalPreset | null;
  onOpenVirtualHubSim?: () => void;
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
}

function getDetectionMethodLabel(method: UnmanagedHubCandidate['detectedBy'], isKo: boolean): string {
  switch (method) {
    case 'snmp_fdb_multi_mac':
      return isKo ? 'SNMP FDB 다중 MAC' : 'SNMP FDB Multi-MAC';
    case 'passive_l2_anomaly':
      return isKo ? '패시브 L2/포트 이상' : 'Passive L2 Anomaly';
    case 'arp_shared_mac_probe':
      return isKo ? 'ARP 동일 MAC 브리지' : 'ARP Shared MAC';
    case 'infra_hub_device':
      return isKo ? '스위치/허브 장비' : 'Switch/Hub Device';
    case 'subnet_segment_probe':
      return isKo ? 'RTT 세그먼트 군집' : 'RTT Segment Cluster';
    default:
      return isKo ? '수동 배치' : 'Manual Placement';
  }
}

export const UnmanagedHubModal: React.FC<UnmanagedHubModalProps> = ({
  isOpen,
  onClose,
  gatewayIp,
  nodes,
  results,
  candidates,
  placements,
  nativeProbe,
  isProbing,
  onReprobe,
  onUpsertPlacement,
  onRemovePlacement,
  preset,
  onOpenVirtualHubSim,
  theme,
  lang,
}) => {
  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';

  const [editingId, setEditingId] = useState<string | null>(null);
  const [labelInput, setLabelInput] = useState<string>('');
  const [parentIpInput, setParentIpInput] = useState<string>(gatewayIp);
  const [upstreamPortInput, setUpstreamPortInput] = useState<string>('');
  const [speedInput, setSpeedInput] = useState<string>('');
  const [promoteIpInput, setPromoteIpInput] = useState<string>('');
  const [modelHintInput, setModelHintInput] = useState<string>('');
  const [selectedChildren, setSelectedChildren] = useState<Set<string>>(() => new Set());
  const [childSearch, setChildSearch] = useState<string>('');
  const [sourceTag, setSourceTag] = useState<UnmanagedHubPlacement['source']>('manual_intermediate');
  const [evidenceText, setEvidenceText] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [pulsingCandId, setPulsingCandId] = useState<string | null>(null);

  const editingPlacement = useMemo(
    () => (editingId ? placements.find((p) => p.id === editingId) || null : null),
    [editingId, placements]
  );

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setChildSearch('');

    if (preset?.editPlacementId) {
      const target = placements.find((p) => p.id === preset.editPlacementId);
      if (target) {
        setEditingId(target.id);
        setLabelInput(target.label);
        setParentIpInput(target.parentIp || gatewayIp);
        setUpstreamPortInput(target.upstreamPort || '');
        setSpeedInput(target.speedMbps ? String(target.speedMbps) : '');
        setPromoteIpInput(target.existingDeviceIp || '');
        setModelHintInput(target.modelHint || '');
        setSelectedChildren(new Set(target.childIps));
        setSourceTag(target.source || 'manual_intermediate');
        setEvidenceText(target.evidence || '');
        return;
      }
    }

    setEditingId(null);
    const promotedNode = preset?.promoteDeviceIp
      ? nodes.find((n) => n.ip === preset.promoteDeviceIp)
      : undefined;
    setLabelInput(
      preset?.defaultLabel ||
        (promotedNode ? `${promotedNode.label} (Hub)` : isKo ? '비관리형 허브' : 'Unmanaged Hub')
    );
    setParentIpInput(preset?.defaultParentIp || gatewayIp);
    setUpstreamPortInput(preset?.defaultPort || '');
    setSpeedInput('');
    setPromoteIpInput(preset?.promoteDeviceIp || '');
    setModelHintInput(promotedNode?.deviceType || promotedNode?.vendor || '');
    setSelectedChildren(new Set(preset?.preselectChildIps || []));
    setSourceTag('manual_intermediate');
    setEvidenceText('');
  }, [isOpen, preset, placements, gatewayIp, nodes, isKo]);

  // Valid upstream parent candidates (exclude selected children and promoted node to prevent cycles)
  const parentOptions = useMemo(() => {
    return nodes
      .filter(
        (n) =>
          !n.isTraceTimeout &&
          !selectedChildren.has(n.ip) &&
          (!promoteIpInput || n.ip !== promoteIpInput) &&
          (n.tier === 'gateway' ||
            n.isSwitch ||
            n.isUnmanagedHub ||
            n.tier === 'infra' ||
            n.ip === gatewayIp)
      )
      .sort((a, b) => {
        if (a.tier === 'gateway') return -1;
        if (b.tier === 'gateway') return 1;
        if (Boolean(a.isSwitch) !== Boolean(b.isSwitch)) return a.isSwitch ? -1 : 1;
        return compareIpv4(a.ip, b.ip);
      });
  }, [nodes, selectedChildren, promoteIpInput, gatewayIp]);

  // Active devices eligible for promotion to intermediate hub
  const promotableDeviceOptions = useMemo(() => {
    return nodes
      .filter(
        (n) =>
          !n.isTraceTimeout &&
          !n.isSwitch &&
          !n.ip.startsWith('unmanaged-hub::') &&
          !n.ip.startsWith('lldp:') &&
          n.ip !== gatewayIp &&
          !selectedChildren.has(n.ip)
      )
      .sort((a, b) => {
        const aInfra = a.tier === 'infra' ? 0 : 1;
        const bInfra = b.tier === 'infra' ? 0 : 1;
        if (aInfra !== bInfra) return aInfra - bInfra;
        return compareIpv4(a.ip, b.ip);
      });
  }, [nodes, gatewayIp, selectedChildren]);

  // Eligible downstream endpoints for the checklist
  const downstreamCandidateNodes = useMemo(() => {
    const q = childSearch.trim().toLowerCase();
    return nodes
      .filter(
        (n) =>
          !n.isTraceTimeout &&
          !n.isSwitch &&
          !n.ip.startsWith('unmanaged-hub::') &&
          !n.ip.startsWith('lldp:') &&
          n.ip !== gatewayIp &&
          n.ip !== parentIpInput &&
          (!promoteIpInput || n.ip !== promoteIpInput)
      )
      .filter((n) => {
        if (!q) return true;
        return (
          n.ip.toLowerCase().includes(q) ||
          n.label.toLowerCase().includes(q) ||
          (n.vendor || '').toLowerCase().includes(q) ||
          (n.mac || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => compareIpv4(a.ip, b.ip));
  }, [nodes, childSearch, gatewayIp, parentIpInput, promoteIpInput]);

  if (!isOpen) return null;

  const modalCls =
    theme === 'beige'
      ? 'bg-[#fcf8f2] border-[#d8c198] text-[#3d2711]'
      : theme === 'white'
      ? 'bg-white border-slate-200 text-slate-900'
      : theme === 'gray'
      ? 'bg-zinc-900 border-zinc-700 text-zinc-100'
      : 'bg-slate-900 border-slate-700 text-slate-100';

  const mutedCls =
    theme === 'beige'
      ? 'text-[#63492c]'
      : theme === 'white'
      ? 'text-slate-600'
      : 'text-slate-300';

  const borderCls = isLight ? 'border-slate-200' : 'border-slate-800';
  const inputCls = isLight
    ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-500'
    : 'bg-slate-950/70 border-slate-700 text-slate-100 placeholder-slate-500 focus:border-sky-400';

  const handleLoadCandidateToForm = (cand: UnmanagedHubCandidate) => {
    setEditingId(null);
    setLabelInput(cand.label);
    setParentIpInput(cand.parentIp || gatewayIp);
    setUpstreamPortInput(cand.upstreamPort || '');
    setSpeedInput(cand.speedMbps ? String(cand.speedMbps) : '');
    setPromoteIpInput(cand.existingDeviceIp || '');
    setModelHintInput(cand.modelHint || '');
    setSelectedChildren(new Set(cand.childIps));
    setSourceTag(cand.detectedBy);
    setEvidenceText(isKo ? cand.evidenceKo : cand.evidenceEn);
    setFormError(null);
  };

  const handleQuickInsertCandidate = (cand: UnmanagedHubCandidate) => {
    const now = Date.now();
    const id = `hub-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    onUpsertPlacement({
      id,
      label: cand.label,
      parentIp: cand.parentIp || gatewayIp,
      upstreamPort: cand.upstreamPort,
      childIps: cand.childIps,
      existingDeviceIp: cand.existingDeviceIp,
      speedMbps: cand.speedMbps,
      modelHint: cand.modelHint,
      source: cand.detectedBy,
      evidence: isKo ? cand.evidenceKo : cand.evidenceEn,
      createdAt: now,
      updatedAt: now,
    });
  };

  const handleEditPlacement = (pl: UnmanagedHubPlacement) => {
    setEditingId(pl.id);
    setLabelInput(pl.label);
    setParentIpInput(pl.parentIp || gatewayIp);
    setUpstreamPortInput(pl.upstreamPort || '');
    setSpeedInput(pl.speedMbps ? String(pl.speedMbps) : '');
    setPromoteIpInput(pl.existingDeviceIp || '');
    setModelHintInput(pl.modelHint || '');
    setSelectedChildren(new Set(pl.childIps));
    setSourceTag(pl.source || 'manual_intermediate');
    setEvidenceText(pl.evidence || '');
    setFormError(null);
  };

  const handleResetForm = () => {
    setEditingId(null);
    setLabelInput(isKo ? '비관리형 허브' : 'Unmanaged Hub');
    setParentIpInput(gatewayIp);
    setUpstreamPortInput('');
    setSpeedInput('');
    setPromoteIpInput('');
    setModelHintInput('');
    setSelectedChildren(new Set());
    setSourceTag('manual_intermediate');
    setEvidenceText('');
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLabel = labelInput.trim() || (isKo ? '비관리형 허브' : 'Unmanaged Hub');
    const resolvedParent = parentIpInput.trim() || gatewayIp;
    const childList = Array.from(selectedChildren).filter(
      (ip) => ip !== resolvedParent && ip !== promoteIpInput
    );

    if (!resolvedParent) {
      setFormError(isKo ? '상위 연결 노드(부모)를 선택하세요.' : 'Select an upstream parent node.');
      return;
    }
    if (childList.length === 0 && !promoteIpInput) {
      setFormError(
        isKo
          ? '최소 1대 이상의 하위 연결 장치를 선택하거나 기존 장비를 승격하세요.'
          : 'Select at least 1 downstream device or promote an existing device.'
      );
      return;
    }

    const now = Date.now();
    const parsedSpeed = Number(speedInput);
    onUpsertPlacement({
      id: editingId || `hub-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label: trimmedLabel,
      parentIp: resolvedParent,
      upstreamPort: upstreamPortInput.trim() || undefined,
      childIps: childList.sort(compareIpv4),
      existingDeviceIp: promoteIpInput.trim() || undefined,
      speedMbps: Number.isFinite(parsedSpeed) && parsedSpeed > 0 ? parsedSpeed : undefined,
      modelHint: modelHintInput.trim() || undefined,
      source: sourceTag,
      evidence:
        evidenceText.trim() ||
        (promoteIpInput
          ? isKo
            ? `기존 장비(${promoteIpInput})를 중간 허브 노드로 승격`
            : `Promoted device ${promoteIpInput} to intermediate hub`
          : isKo
          ? `사용자 지정 중간 허브 (${childList.length}대 연결)`
          : `User-placed intermediate hub (${childList.length} connected)`),
      createdAt: editingPlacement?.createdAt || now,
      updatedAt: now,
    });
    handleResetForm();
  };

  const toggleChild = (ip: string) => {
    setSelectedChildren((prev) => {
      const next = new Set(prev);
      if (next.has(ip)) next.delete(ip);
      else next.add(ip);
      return next;
    });
  };

  return (
    <div
      data-topology-ui="true"
      className="fixed inset-0 z-[220] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 md:p-6"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-5xl max-h-[88vh] rounded-xl border shadow-2xl flex flex-col overflow-hidden ${modalCls}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className={`px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0 ${borderCls}`}>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <GitFork className="w-4 h-4 text-amber-500 shrink-0" />
              <h2 className="text-sm font-bold tracking-tight truncate">
                {isKo
                  ? '비관리형 허브 탐색 및 중간 경로 배치'
                  : 'Unmanaged Hub Finder & Intermediate Path Placement'}
              </h2>
              {nativeProbe && (
                <span className={`hidden sm:inline font-mono tabular-nums text-[11px] ${mutedCls}`}>
                  · {nativeProbe.probeLatencyMs}ms
                </span>
              )}
            </div>
            <p className={`text-[11px] mt-0.5 truncate ${mutedCls}`}>
              {isKo
                ? 'SNMP FDB 다중 MAC · 패시브 L2 · ARP 공유 MAC · 스위치 장비 단서를 탐색해 상위 노드와 단말 사이에 배치합니다.'
                : 'Discover hubs from SNMP FDB, passive L2, ARP shared MAC, or switch signatures and insert them between parent and endpoints.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            {onOpenVirtualHubSim && (
              <button
                type="button"
                data-testid="unmanaged-modal-virtual-hub-btn"
                onClick={onOpenVirtualHubSim}
                className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  isLight
                    ? 'bg-sky-50 border-sky-300 text-sky-900 hover:bg-sky-100'
                    : 'bg-sky-500/15 border-sky-500/40 text-sky-300 hover:bg-sky-500/25'
                }`}
              >
                <Radio className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{isKo ? '가상 8P LED' : 'Virtual 8P LED'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={isProbing}
              onClick={onReprobe}
              className="px-3 py-1.5 rounded-md border border-amber-500/45 text-amber-500 hover:bg-amber-500/10 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isProbing ? 'animate-spin' : ''}`} />
              <span>{isProbing ? (isKo ? '탐색 중...' : 'Probing...') : isKo ? '허브 다시 탐색' : 'Re-Probe'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md opacity-70 hover:opacity-100 hover:bg-current/10 cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: 2-Column Responsive Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Column: Discovered Candidates & Placed Hubs */}
          <div className={`lg:col-span-5 border-b lg:border-b-0 lg:border-r overflow-y-auto p-4 space-y-4 ${borderCls}`}>
            {/* Discovered Candidates */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold">
                  {isKo ? '탐지된 비관리형 허브 후보' : 'Detected Hub Candidates'}
                </h3>
                <span className={`font-mono tabular-nums text-[11px] ${mutedCls}`}>
                  {candidates.length}
                </span>
              </div>

              {candidates.length === 0 ? (
                <div className={`p-3 rounded-lg border text-[11.5px] leading-relaxed ${borderCls} ${mutedCls}`}>
                  {isKo
                    ? '현재 스캔 결과에서 자동 추론된 신규 허브 후보가 없습니다. 오른쪽 양식에서 직접 허브를 만들어 중간 경로에 삽입하거나 상단 [허브 다시 탐색]을 실행하세요.'
                    : 'No unplaced unmanaged hub candidates detected automatically. Use the form on the right to place a custom intermediate hub or run Re-Probe.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {candidates.map((cand) => (
                    <div
                      key={cand.id}
                      className={`p-3 rounded-lg border space-y-2 ${borderCls}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${
                                cand.confidence === 'high'
                                  ? 'border-amber-500/50 text-amber-500'
                                  : 'border-sky-500/40 text-sky-500'
                              }`}
                            >
                              {getDetectionMethodLabel(cand.detectedBy, isKo)}
                            </span>
                            <span className="text-xs font-bold truncate">{cand.label}</span>
                            {typeof cand.inferenceScore === 'number' && (
                              <span
                                data-testid={`hub-candidate-score-${cand.id}`}
                                className={`font-mono tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                  cand.inferenceScore >= 80
                                    ? 'border-amber-500/60 text-amber-500'
                                    : cand.inferenceScore >= 55
                                    ? 'border-sky-500/50 text-sky-500'
                                    : 'border-current/20 opacity-75'
                                }`}
                              >
                                {isKo ? `신뢰 ${cand.inferenceScore}점` : `${cand.inferenceScore}/100`}
                              </span>
                            )}
                          </div>
                          {cand.signals && cand.signals.length > 0 && (
                            <div className={`text-[9.5px] font-mono tabular-nums mt-1 ${mutedCls}`}>
                              {cand.signals.join(' · ')}
                            </div>
                          )}
                          <div className={`text-[10.5px] font-mono tabular-nums mt-1 ${mutedCls}`}>
                            {cand.parentIp}
                            {cand.upstreamPort ? ` (${cand.upstreamPort})` : ''} → [{cand.existingDeviceIp || 'HUB'}] →{' '}
                            {cand.childIps.length > 0
                              ? `${cand.childIps.length}${isKo ? '대' : ' hosts'}`
                              : cand.existingDeviceIp
                              ? isKo
                                ? '장비 승격'
                                : 'Promote IP'
                              : isKo
                              ? '하위 선택 필요'
                              : 'Select children'}
                          </div>
                        </div>
                      </div>

                      <p className={`text-[11px] leading-snug ${mutedCls}`}>
                        {isKo ? cand.evidenceKo : cand.evidenceEn}
                      </p>

                      <div className="flex items-center gap-2 pt-0.5 flex-wrap">
                        {(cand.childIps.length > 0 || cand.existingDeviceIp) && (
                          <button
                            type="button"
                            onClick={() => handleQuickInsertCandidate(cand)}
                            className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <Plus className="w-3 h-3 shrink-0" />
                            <span>{isKo ? '중간 경로에 넣기' : 'Insert in Path'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleLoadCandidateToForm(cand)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap cursor-pointer ${borderCls} hover:bg-current/5`}
                        >
                          {isKo ? '세부 편집' : 'Customize'}
                        </button>
                        {(cand.childIps[0] || cand.existingDeviceIp) && (
                          <button
                            type="button"
                            onClick={async () => {
                              const targetIp = cand.childIps[0] || cand.existingDeviceIp!;
                              if (pulsingCandId === cand.id) {
                                setPulsingCandId(null);
                                await stopHubPortBeacon({ targetIp });
                                return;
                              }
                              setPulsingCandId(cand.id);
                              await triggerHubPortBeacon({
                                targetIp,
                                pattern: 'double_blink',
                                durationSec: 12,
                                portHint: cand.upstreamPort,
                              });
                              setPulsingCandId((cur) => (cur === cand.id ? null : cur));
                            }}
                            title={
                              isKo
                                ? '후보 하위 단말로 2연타 LED 점멸 신호를 보내 실제 허브 위치를 확인합니다'
                                : 'Send a double-blink LED beacon to verify the physical hub port'
                            }
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                              pulsingCandId === cand.id
                                ? 'bg-rose-600 border-rose-500 text-white animate-pulse'
                                : 'border-amber-500/40 text-amber-500 hover:bg-amber-500/10'
                            }`}
                          >
                            <Radio className="w-3 h-3 shrink-0" />
                            <span>
                              {pulsingCandId === cand.id
                                ? isKo
                                  ? '점멸 중단'
                                  : 'Stop LED'
                                : isKo
                                ? 'LED 확인'
                                : 'LED Test'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Active Placed Custom Hubs */}
            <div className={`pt-3 border-t space-y-2 ${borderCls}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold">
                  {isKo ? '배치된 중간 경로 허브' : 'Placed Intermediate Hubs'}
                </h3>
                <span className={`font-mono tabular-nums text-[11px] ${mutedCls}`}>
                  {placements.length}
                </span>
              </div>

              {placements.length === 0 ? (
                <p className={`text-[11px] ${mutedCls}`}>
                  {isKo
                    ? '아직 사용자 정의/승격된 중간 허브가 없습니다.'
                    : 'No custom or promoted intermediate hubs placed yet.'}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {placements.map((pl) => (
                    <div
                      key={pl.id}
                      className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${borderCls}`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate flex items-center gap-1.5">
                          <span className="truncate">{pl.label}</span>
                          {pl.existingDeviceIp && (
                            <span className="font-mono text-[10px] text-amber-500 shrink-0">
                              ({pl.existingDeviceIp})
                            </span>
                          )}
                        </div>
                        <div className={`text-[10.5px] font-mono tabular-nums truncate ${mutedCls}`}>
                          {pl.parentIp}
                          {pl.upstreamPort ? ` · ${pl.upstreamPort}` : ''} → {pl.childIps.length}
                          {isKo ? '대 연결' : ' linked'}
                          {pl.speedMbps ? ` · ${pl.speedMbps}M` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditPlacement(pl)}
                          className="p-1.5 rounded hover:bg-current/10 cursor-pointer"
                          title={isKo ? '편집' : 'Edit'}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingId === pl.id) handleResetForm();
                            onRemovePlacement(pl.id);
                          }}
                          className="p-1.5 rounded text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          title={isKo ? '제거' : 'Remove'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Interactive Create / Edit Form */}
          <form onSubmit={handleSubmit} className="lg:col-span-7 overflow-y-auto p-4 space-y-3.5 flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold">
                {editingId
                  ? isKo
                    ? '배치된 허브 경로 편집'
                    : 'Edit Intermediate Hub Path'
                  : isKo
                  ? '새 비관리형 허브 중간 경로 삽입'
                  : 'Insert New Intermediate Unmanaged Hub'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="text-[11px] font-semibold text-sky-500 hover:underline cursor-pointer"
                >
                  {isKo ? '새로 만들기 전환' : 'Switch to New'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-[11px]">
                <span className={`font-semibold block ${mutedCls}`}>
                  {isKo ? '허브 표시 이름' : 'Hub Label'}
                </span>
                <input
                  type="text"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder={isKo ? '예: 3층 회의실 8포트 허브' : 'e.g. Floor 3 8-Port Hub'}
                  className={`w-full px-2.5 py-1.5 rounded-md border text-xs outline-none ${inputCls}`}
                />
              </label>

              <label className="space-y-1 text-[11px]">
                <span className={`font-semibold block ${mutedCls}`}>
                  {isKo ? '기존 스캔 장비 승격 (선택)' : 'Promote Existing IP (Optional)'}
                </span>
                <select
                  value={promoteIpInput}
                  onChange={(e) => {
                    const ip = e.target.value;
                    setPromoteIpInput(ip);
                    if (ip) {
                      const n = nodes.find((x) => x.ip === ip);
                      if (n) {
                        setLabelInput(n.label || ip);
                        setModelHintInput(n.deviceType || n.vendor || '');
                        if (n.switchIp) setParentIpInput(n.switchIp);
                        if (n.switchPort) setUpstreamPortInput(n.switchPort);
                      }
                      setSelectedChildren((prev) => {
                        const next = new Set(prev);
                        next.delete(ip);
                        return next;
                      });
                    }
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-md border text-xs outline-none ${inputCls}`}
                >
                  <option value="">
                    {isKo ? '가상 비관리형 허브 노드 생성' : 'Synthesize Virtual Unmanaged Hub'}
                  </option>
                  {promotableDeviceOptions.map((n) => (
                    <option key={n.ip} value={n.ip}>
                      {n.ip} · {n.label}
                      {n.vendor && n.vendor !== 'Unknown' ? ` (${n.vendor})` : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-[11px]">
                <span className={`font-semibold block ${mutedCls}`}>
                  {isKo ? '상위 연결 노드 (Upstream)' : 'Upstream Parent Node'}
                </span>
                <select
                  value={parentIpInput}
                  onChange={(e) => setParentIpInput(e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-md border text-xs font-mono outline-none ${inputCls}`}
                >
                  {parentOptions.map((p) => (
                    <option key={p.ip} value={p.ip}>
                      {p.ip} · {p.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px]">
                  <span className={`font-semibold block ${mutedCls}`}>
                    {isKo ? '상위 포트 (선택)' : 'Uplink Port'}
                  </span>
                  <input
                    type="text"
                    value={upstreamPortInput}
                    onChange={(e) => setUpstreamPortInput(e.target.value)}
                    placeholder="Gi0/5"
                    className={`w-full px-2.5 py-1.5 rounded-md border text-xs font-mono outline-none ${inputCls}`}
                  />
                </label>

                <label className="space-y-1 text-[11px]">
                  <span className={`font-semibold block ${mutedCls}`}>
                    {isKo ? '링크 속도' : 'Link Speed'}
                  </span>
                  <select
                    value={speedInput}
                    onChange={(e) => setSpeedInput(e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-md border text-xs font-mono outline-none ${inputCls}`}
                  >
                    <option value="">{isKo ? '자동' : 'Auto'}</option>
                    <option value="100">100M</option>
                    <option value="1000">1G (1000M)</option>
                    <option value="2500">2.5G</option>
                    <option value="10000">10G</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Downstream Child Endpoints Multi-Select */}
            <div className="flex-1 min-h-[180px] flex flex-col space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold">
                  {isKo
                    ? `하위 연결 장치 (${selectedChildren.size}대 선택됨)`
                    : `Downstream Devices (${selectedChildren.size} selected)`}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const unmapped = downstreamCandidateNodes
                        .filter((n) => !n.switchIp && n.tier === 'endpoint')
                        .map((n) => n.ip);
                      setSelectedChildren(new Set(unmapped));
                    }}
                    className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer ${borderCls} hover:bg-current/5`}
                  >
                    {isKo ? '미매핑 단말 전체' : 'Unmapped Endpoints'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedChildren(new Set())}
                    className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer ${borderCls} hover:bg-current/5`}
                  >
                    {isKo ? '선택 비우기' : 'Clear'}
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 opacity-55 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={childSearch}
                  onChange={(e) => setChildSearch(e.target.value)}
                  placeholder={isKo ? 'IP, 호스트명, MAC, 제조사 필터...' : 'Filter IP, hostname, MAC, vendor...'}
                  className={`w-full pl-8 pr-3 py-1.5 rounded-md border text-xs outline-none ${inputCls}`}
                />
              </div>

              <div className={`flex-1 min-h-[140px] max-h-[240px] overflow-y-auto rounded-lg border divide-y ${borderCls} ${isLight ? 'divide-slate-100' : 'divide-slate-800/70'}`}>
                {downstreamCandidateNodes.length === 0 ? (
                  <div className={`p-3 text-xs text-center ${mutedCls}`}>
                    {isKo ? '조건에 맞는 연결 대상 장치가 없습니다.' : 'No matching devices available.'}
                  </div>
                ) : (
                  downstreamCandidateNodes.map((n) => {
                    const checked = selectedChildren.has(n.ip);
                    const scanDev = results[n.ip]?.device;
                    return (
                      <label
                        key={n.ip}
                        className={`px-3 py-1.5 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                          checked
                            ? isLight
                              ? 'bg-amber-50/90'
                              : 'bg-amber-500/10'
                            : isLight
                            ? 'hover:bg-slate-50'
                            : 'hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleChild(n.ip)}
                            className="accent-amber-500 rounded cursor-pointer shrink-0"
                          />
                          <span className="font-mono tabular-nums font-bold shrink-0">{n.ip}</span>
                          <span className="truncate font-medium">{n.label}</span>
                        </div>
                        <div className={`flex items-center gap-2 shrink-0 font-mono tabular-nums text-[10.5px] ${mutedCls}`}>
                          {n.parentIp && (
                            <span className="hidden sm:inline truncate max-w-[110px]">
                              ← {n.parentIp}
                            </span>
                          )}
                          {typeof (n.latencyMs ?? scanDev?.latency) === 'number' && (
                            <span>{n.latencyMs ?? scanDev?.latency}ms</span>
                          )}
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            {formError && (
              <div className="text-xs font-semibold text-rose-500">{formError}</div>
            )}

            <div className={`pt-2 border-t flex items-center justify-end gap-2 shrink-0 ${borderCls}`}>
              <button
                type="button"
                onClick={onClose}
                className={`px-3 py-1.5 rounded-md border text-xs font-semibold cursor-pointer ${borderCls} hover:bg-current/5`}
              >
                {isKo ? '닫기' : 'Close'}
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <GitFork className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {editingId
                    ? isKo
                      ? '중간 경로 저장'
                      : 'Save Hub Path'
                    : isKo
                    ? '중간 경로에 허브 배치'
                    : 'Place Hub in Path'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
