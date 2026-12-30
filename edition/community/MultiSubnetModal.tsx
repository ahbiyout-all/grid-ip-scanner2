import React, { useEffect, useState } from 'react';
import {
  X,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
  Play,
  Lock,
  CheckCircle2,
  Radar,
  ArrowUpRight,
  Pencil,
  Check,
} from 'lucide-react';
import {
  DiscoveredSubnetCandidate,
  InterfaceInfo,
  MultiSubnetBatchState,
  ResolvedFeatureGates,
  SubnetProfile,
} from '../../types';
import { discoverLocalSubnets } from '../../services/nativeModulesService';
import {
  buildCandidatesFromInterfaces,
  normalizeSubnetBase,
  normalizeVlanTag,
} from '../../services/multiSubnetManager';
import { isCidrPrefixAllowed, parseCidrOrRange } from '../../services/cidrUtils';

interface MultiSubnetModalProps {
  isOpen: boolean;
  initialTab?: 'dashboard' | 'discover' | 'add';
  onClose: () => void;
  profiles: SubnetProfile[];
  activeProfileId: string;
  interfaces: InterfaceInfo[];
  batchState: MultiSubnetBatchState;
  featureGates: ResolvedFeatureGates;
  onSelectProfile: (profileId: string) => void;
  onAddProfile: (profile: Omit<SubnetProfile, 'id' | 'activeCount' | 'realConflictCount' | 'proxyArpCount' | 'intruderCount'>) => boolean;
  onUpdateProfile: (profileId: string, patch: Partial<Pick<SubnetProfile, 'label' | 'vlanId' | 'gatewayIp'>>) => void;
  onRemoveProfile: (profileId: string) => void;
  onToggleBatchSweep: () => void;
  onRequirePro: (
    featureId: 'multiSubnetUnlimited' | 'multiSubnetBatchSweep' | 'variableCidrPro' | 'variableCidrEnterprise',
    context?: string
  ) => void;
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
}

function isValidIpv4Address(raw: string): boolean {
  const parts = raw.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255);
}

export const MultiSubnetModal: React.FC<MultiSubnetModalProps> = ({
  isOpen,
  initialTab = 'dashboard',
  onClose,
  profiles,
  activeProfileId,
  interfaces,
  featureGates,
  onSelectProfile,
  onAddProfile,
  onUpdateProfile,
  onRemoveProfile,
  onRequirePro,
  theme,
  lang,
}) => {
  const isKo = lang === 'ko';
  const [tab, setTab] = useState<'dashboard' | 'discover' | 'add'>(initialTab);
  const [candidates, setCandidates] = useState<DiscoveredSubnetCandidate[]>([]);
  const [isDiscovering, setIsDiscovering] = useState(false);

  const [label, setLabel] = useState('');
  const [subnetInput, setSubnetInput] = useState('192.168.10');
  const [startInput, setStartInput] = useState(1);
  const [endInput, setEndInput] = useState(254);
  const [vlanInput, setVlanInput] = useState('');
  const [gatewayInput, setGatewayInput] = useState('');
  const [formError, setFormError] = useState('');

  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editVlan, setEditVlan] = useState('');
  const [editGateway, setEditGateway] = useState('');
  const [editError, setEditError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setFormError('');
      setEditingProfileId(null);
      setEditError('');
    }
  }, [isOpen, initialTab]);

  const runDiscovery = async () => {
    setIsDiscovering(true);
    const remote = await discoverLocalSubnets();
    if (remote.length > 0) {
      setCandidates(remote);
    } else {
      setCandidates(buildCandidatesFromInterfaces(interfaces));
    }
    setIsDiscovering(false);
  };

  useEffect(() => {
    if (isOpen && tab === 'discover') {
      void runDiscovery();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, tab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const surfaceCls =
    theme === 'beige'
      ? 'bg-[#fcf8f2] text-[#4a3723] border-[#dcc7a1]'
      : theme === 'white'
      ? 'bg-white text-slate-900 border-slate-200'
      : theme === 'gray'
      ? 'bg-zinc-900 text-zinc-100 border-zinc-700'
      : 'bg-slate-900 text-slate-100 border-slate-800';

  const hairlineCls =
    theme === 'beige'
      ? 'border-[#e6d5b8]'
      : theme === 'white'
      ? 'border-slate-200'
      : theme === 'gray'
      ? 'border-zinc-800'
      : 'border-slate-800';

  const subtleCardCls =
    theme === 'beige'
      ? 'bg-[#f6ede0] border-[#e0cea8]'
      : theme === 'white'
      ? 'bg-slate-50 border-slate-200'
      : 'bg-slate-950/60 border-slate-800';

  const inputCls =
    theme === 'beige'
      ? 'bg-white border-[#d4be9c] text-[#3d2711]'
      : theme === 'white'
      ? 'bg-white border-slate-300 text-slate-900'
      : 'bg-black/40 border-slate-700 text-white';

  const mutedCls =
    theme === 'beige'
      ? 'text-[#7c6244]'
      : theme === 'white'
      ? 'text-slate-600'
      : 'text-slate-400';

  const maxProfiles = featureGates.maxSubnets || 2;
  const atQuotaLimit = profiles.length >= maxProfiles;

  const handleSaveNewProfile = () => {
    setFormError('');
    if (atQuotaLimit) {
      onRequirePro('multiSubnetUnlimited', `${profiles.length}/${maxProfiles}`);
      return;
    }

    const rawTrimmed = subnetInput.trim();
    if (rawTrimmed.includes('/')) {
      const plan = parseCidrOrRange(rawTrimmed);
      if (!plan) {
        setFormError(isKo ? '올바른 CIDR 형식이 아닙니다. 예: 192.168.10.0/24' : 'Invalid CIDR format.');
        return;
      }
      if (!isCidrPrefixAllowed(plan.prefixLen, featureGates.maxCidrPrefix)) {
        onRequirePro(plan.prefixLen <= 21 ? 'variableCidrEnterprise' : 'variableCidrPro', `/${plan.prefixLen}`);
        return;
      }
      const firstBlock = plan.blocks[0];
      const ok = onAddProfile({
        label: label.trim() || plan.normalizedCidr,
        cidr: plan.normalizedCidr,
        subnet: firstBlock.subnet,
        start: firstBlock.start,
        end: firstBlock.end,
        vlanId: normalizeVlanTag(vlanInput),
        gatewayIp: isValidIpv4Address(gatewayInput) ? gatewayInput.trim() : undefined,
      });
      if (ok) setTab('dashboard');
      return;
    }

    const normSub = normalizeSubnetBase(rawTrimmed);
    if (!normSub) {
      setFormError(isKo ? '서브넷 3옥텟 또는 CIDR을 입력하세요 (예: 192.168.10)' : 'Enter subnet prefix (e.g. 192.168.10).');
      return;
    }
    const ok = onAddProfile({
      label: label.trim() || `${normSub}.0/24`,
      subnet: normSub,
      start: Math.max(1, Math.min(254, Number(startInput) || 1)),
      end: Math.max(1, Math.min(254, Number(endInput) || 254)),
      vlanId: normalizeVlanTag(vlanInput),
      gatewayIp: isValidIpv4Address(gatewayInput) ? gatewayInput.trim() : undefined,
    });
    if (ok) setTab('dashboard');
  };

  return (
    <div
      className="fixed inset-0 z-[240] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150 mobile-notch-modal"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-3xl max-h-[86vh] rounded-2xl border shadow-2xl overflow-hidden flex flex-col ${surfaceCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`px-6 py-4 border-b ${hairlineCls} flex items-center justify-between gap-3 shrink-0`}>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-sky-500/15 text-sky-500 border border-sky-500/30">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-black text-base tracking-tight">
                {isKo ? '다중 서브넷 & VLAN 프로파일' : 'Multi-Subnet & VLAN Profiles'}
              </h2>
              <p className={`text-[11px] font-mono ${mutedCls}`}>
                {profiles.length} / {maxProfiles} {isKo ? '개 프로파일 (Community 한도)' : 'Profiles (Community Limit)'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onRequirePro('multiSubnetBatchSweep')}
              className="px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-amber-500 text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-amber-500/20"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isKo ? '일괄 순차 스캔' : 'Batch Sweep'}</span>
              <Lock className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-lg cursor-pointer ${mutedCls} hover:opacity-80`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className={`flex border-b ${hairlineCls} text-xs font-bold px-6 gap-6 shrink-0`}>
          <button
            type="button"
            onClick={() => setTab('dashboard')}
            className={`py-3 border-b-2 cursor-pointer ${
              tab === 'dashboard' ? 'border-sky-500 text-sky-500' : `border-transparent ${mutedCls}`
            }`}
          >
            {isKo ? '프로파일 목록' : 'Profiles'} ({profiles.length}/{maxProfiles})
          </button>
          <button
            type="button"
            onClick={() => setTab('discover')}
            className={`py-3 border-b-2 cursor-pointer flex items-center gap-1.5 ${
              tab === 'discover' ? 'border-sky-500 text-sky-500' : `border-transparent ${mutedCls}`
            }`}
          >
            <Radar className="w-3.5 h-3.5" />
            <span>{isKo ? '로컬 어댑터 자동 탐색' : 'Auto Discover'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('add')}
            className={`py-3 border-b-2 cursor-pointer flex items-center gap-1.5 ${
              tab === 'add' ? 'border-sky-500 text-sky-500' : `border-transparent ${mutedCls}`
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isKo ? '새 대역 추가' : 'Add Subnet'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {tab === 'dashboard' && (
            <div className="space-y-3">
              {profiles.map((prof) => {
                const isActive = prof.id === activeProfileId;
                const isEditing = editingProfileId === prof.id;
                return (
                  <div
                    key={prof.id}
                    className={`p-4 rounded-xl border transition-colors ${
                      isActive ? 'border-sky-500 bg-sky-500/10' : subtleCardCls
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            value={editLabel}
                            onChange={(e) => setEditLabel(e.target.value)}
                            placeholder={isKo ? '이름' : 'Label'}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                          />
                          <input
                            value={editVlan}
                            onChange={(e) => setEditVlan(e.target.value)}
                            placeholder="VLAN (e.g. VLAN 10)"
                            className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                          />
                          <input
                            value={editGateway}
                            onChange={(e) => setEditGateway(e.target.value)}
                            placeholder="Gateway IP"
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono ${inputCls}`}
                          />
                        </div>
                        {editError && <div className="text-rose-500 text-[11px]">{editError}</div>}
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingProfileId(null)}
                            className={`px-3 py-1 rounded-lg border text-xs cursor-pointer ${hairlineCls}`}
                          >
                            {isKo ? '취소' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (editGateway.trim() && !isValidIpv4Address(editGateway)) {
                                setEditError(isKo ? '게이트웨이 IPv4 형식이 올바르지 않습니다.' : 'Invalid Gateway IP.');
                                return;
                              }
                              onUpdateProfile(prof.id, {
                                label: editLabel.trim() || prof.label,
                                vlanId: normalizeVlanTag(editVlan),
                                gatewayIp: editGateway.trim() || undefined,
                              });
                              setEditingProfileId(null);
                            }}
                            className="px-3 py-1 rounded-lg bg-sky-600 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isKo ? '저장' : 'Save'}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 font-bold text-sm">
                            <span>{prof.label}</span>
                            {prof.vlanId && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-500 font-mono text-[10px]">
                                {prof.vlanId}
                              </span>
                            )}
                            {isActive && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-500 font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                {isKo ? '활성' : 'Active'}
                              </span>
                            )}
                          </div>
                          <div className={`font-mono text-[11px] mt-1 ${mutedCls}`}>
                            {prof.cidr || `${prof.subnet}.${prof.start}~.${prof.end}`} · Active: {prof.activeCount}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectProfile(prof.id);
                                onClose();
                              }}
                              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                            >
                              <span>{isKo ? '전환' : 'Switch'}</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProfileId(prof.id);
                              setEditLabel(prof.label);
                              setEditVlan(prof.vlanId || '');
                              setEditGateway(prof.gatewayIp || '');
                              setEditError('');
                            }}
                            className={`p-1.5 rounded-lg border cursor-pointer ${hairlineCls} ${mutedCls}`}
                            aria-label="Edit"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {profiles.length > 1 && (
                            <button
                              type="button"
                              onClick={() => onRemoveProfile(prof.id)}
                              className={`p-1.5 rounded-lg border cursor-pointer ${hairlineCls} text-rose-500 hover:bg-rose-500/10`}
                              aria-label="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {atQuotaLimit && (
                <div className={`p-3.5 rounded-xl border border-amber-500/35 bg-amber-500/10 flex items-center justify-between gap-3`}>
                  <div className="text-[11px] leading-relaxed">
                    {isKo
                      ? `Community Edition은 최대 ${maxProfiles}개의 서브넷 프로파일을 전환할 수 있습니다.`
                      : `Community Edition supports switching up to ${maxProfiles} subnet profiles.`}
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequirePro('multiSubnetUnlimited')}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 text-black font-black text-xs shrink-0 cursor-pointer"
                  >
                    {isKo ? '확장 안내' : 'Upgrade'}
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'discover' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className={mutedCls}>
                  {isKo ? '감지된 로컬 네트워크 대역 후보:' : 'Detected local subnet candidates:'}
                </span>
                <button
                  type="button"
                  onClick={runDiscovery}
                  disabled={isDiscovering}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${hairlineCls}`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isDiscovering ? 'animate-spin' : ''}`} />
                  <span>{isKo ? '새로고침' : 'Refresh'}</span>
                </button>
              </div>

              {candidates.map((cand, idx) => (
                <div key={`${cand.subnet}-${idx}`} className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${subtleCardCls}`}>
                  <div>
                    <div className="font-bold">{cand.interfaceName || cand.cidr}</div>
                    <div className={`font-mono text-[11px] ${mutedCls}`}>
                      {cand.subnet}.{cand.start}~.{cand.end} {cand.vlanHint ? `· ${cand.vlanHint}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (atQuotaLimit) {
                        onRequirePro('multiSubnetUnlimited');
                        return;
                      }
                      const ok = onAddProfile({
                        label: cand.interfaceName || cand.cidr,
                        cidr: cand.cidr,
                        subnet: cand.subnet,
                        start: cand.start,
                        end: cand.end,
                        vlanId: cand.vlanHint,
                        gatewayIp: cand.gatewayIp,
                        interfaceName: cand.interfaceName,
                      });
                      if (ok) setTab('dashboard');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer"
                  >
                    {isKo ? '추가' : 'Add'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'add' && (
            <div className={`p-4 rounded-xl border space-y-3 ${subtleCardCls}`}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold mb-1 opacity-80">{isKo ? '프로파일 이름' : 'Profile Label'}</label>
                  <input
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Office LAN / VLAN 20"
                    className={`w-full px-3 py-2 rounded-lg border text-xs ${inputCls}`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1 opacity-80">{isKo ? '서브넷 또는 CIDR' : 'Subnet or CIDR'}</label>
                  <input
                    value={subnetInput}
                    onChange={(e) => setSubnetInput(e.target.value)}
                    placeholder="192.168.10 or 192.168.10.0/23"
                    className={`w-full px-3 py-2 rounded-lg border text-xs font-mono ${inputCls}`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1 opacity-80">{isKo ? '시작 ~ 종료 호스트' : 'Start ~ End Octet'}</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={254}
                      value={startInput}
                      onChange={(e) => setStartInput(Number(e.target.value))}
                      className={`w-full px-3 py-2 rounded-lg border text-xs font-mono ${inputCls}`}
                    />
                    <span>~</span>
                    <input
                      type="number"
                      min={1}
                      max={254}
                      value={endInput}
                      onChange={(e) => setEndInput(Number(e.target.value))}
                      className={`w-full px-3 py-2 rounded-lg border text-xs font-mono ${inputCls}`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1 opacity-80">VLAN / Gateway (Optional)</label>
                  <div className="flex gap-2">
                    <input
                      value={vlanInput}
                      onChange={(e) => setVlanInput(e.target.value)}
                      placeholder="VLAN 10"
                      className={`w-1/2 px-3 py-2 rounded-lg border text-xs ${inputCls}`}
                    />
                    <input
                      value={gatewayInput}
                      onChange={(e) => setGatewayInput(e.target.value)}
                      placeholder="192.168.10.1"
                      className={`w-1/2 px-3 py-2 rounded-lg border text-xs font-mono ${inputCls}`}
                    />
                  </div>
                </div>
              </div>

              {formError && <div className="text-rose-500 text-[11px] font-semibold">{formError}</div>}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveNewProfile}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer"
                >
                  {isKo ? '프로파일 등록' : 'Add Profile'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
