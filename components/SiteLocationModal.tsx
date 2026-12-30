import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Briefcase,
  Check,
  Compass,
  Download,
  Edit3,
  FolderPlus,
  Home,
  MapPin,
  Network,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { InterfaceInfo, NetworkConfig, ScanResult } from '../types';
import type { LocalIpState } from '../services/localSelfNetwork';
import {
  downloadTextBlob,
  sanitizeDownloadFilename,
} from '../services/reportSharedUtils';
import {
  exportSitesBundleJson,
  extractGatewayFingerprint,
  MAX_SITE_IMPORT_BYTES,
  parseAndValidateSitesBundleJson,
  SiteLocationCategory,
  SiteLocationProfile,
} from '../services/siteLocationManager';

export interface SiteLocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  sites: SiteLocationProfile[];
  activeSiteId: string | null;
  localIpInfo: LocalIpState | null;
  activeInterface: InterfaceInfo | null;
  config: NetworkConfig;
  results: Record<string, ScanResult>;
  isScanning: boolean;
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
  showToast: (msg: string) => void;
  onCreateSite: (params: {
    name: string;
    category: SiteLocationCategory;
    memo?: string;
    mode: 'clone' | 'blank';
  }) => void;
  onUpdateSiteMeta: (
    siteId: string,
    patch: { name: string; category: SiteLocationCategory; memo?: string }
  ) => void;
  onSaveCurrentToActiveSite: () => void;
  onSwitchSite: (siteId: string) => void;
  onDeleteSite: (siteId: string) => void;
  onImportSites: (imported: SiteLocationProfile[]) => void;
  onSyncConfigToCurrentNetwork: () => void;
}

const CATEGORY_OPTIONS: Array<{
  id: SiteLocationCategory;
  labelKo: string;
  labelEn: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'office', labelKo: '본사 · 사무실', labelEn: 'Office', Icon: Building2 },
  { id: 'client', labelKo: '고객사 현장', labelEn: 'Client Site', Icon: Briefcase },
  { id: 'branch', labelKo: '지점 · 분소', labelEn: 'Branch', Icon: Compass },
  { id: 'home', labelKo: '재택 · 개인', labelEn: 'Home', Icon: Home },
  { id: 'field', labelKo: '외근 · 공용망', labelEn: 'Field / Mobile', Icon: MapPin },
];

function getCategoryLabel(cat: SiteLocationCategory, lang: 'ko' | 'en'): string {
  const found = CATEGORY_OPTIONS.find((c) => c.id === cat);
  if (!found) return cat;
  return lang === 'ko' ? found.labelKo : found.labelEn;
}

function formatVisitDate(ts: number, lang: 'ko' | 'en'): string {
  if (!ts || !Number.isFinite(ts)) return '-';
  try {
    return new Date(ts).toLocaleString(lang === 'ko' ? 'ko-KR' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ts).toISOString().slice(0, 16);
  }
}

export const SiteLocationModal: React.FC<SiteLocationModalProps> = ({
  isOpen,
  onClose,
  sites,
  activeSiteId,
  localIpInfo,
  activeInterface,
  config,
  results,
  isScanning,
  theme,
  lang,
  showToast,
  onCreateSite,
  onUpdateSiteMeta,
  onSaveCurrentToActiveSite,
  onSwitchSite,
  onDeleteSite,
  onImportSites,
  onSyncConfigToCurrentNetwork,
}) => {
  const isLight = theme === 'white' || theme === 'beige';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<SiteLocationCategory>('client');
  const [formMemo, setFormMemo] = useState('');
  const [createMode, setCreateMode] = useState<'clone' | 'blank'>('clone');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setFormOpen(false);
      setEditingSiteId(null);
      setConfirmDeleteId(null);
      setImportError(null);
    }
  }, [isOpen]);

  const observedGateway = useMemo(
    () => extractGatewayFingerprint(config.subnet, results),
    [config.subnet, results]
  );

  const activeSite = useMemo(
    () => (activeSiteId ? sites.find((s) => s.id === activeSiteId) || null : null),
    [sites, activeSiteId]
  );

  const filteredSites = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...sites].sort((a, b) => {
      if (a.id === activeSiteId) return -1;
      if (b.id === activeSiteId) return 1;
      return b.lastVisitedAt - a.lastVisitedAt;
    });
    if (!q) return sorted;
    return sorted.filter((site) => {
      const hay = [
        site.name,
        site.memo || '',
        getCategoryLabel(site.category, lang),
        ...site.knownSubnets,
        ...site.knownLocalIps,
        site.knownGatewayMac || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [sites, searchQuery, activeSiteId, lang]);

  if (!isOpen) return null;

  const isRealHostNetwork = Boolean(
    localIpInfo &&
      !localIpInfo.isSyntheticFallback &&
      localIpInfo.ip &&
      !localIpInfo.ip.startsWith('127.') &&
      !localIpInfo.ip.startsWith('169.254.')
  );
  const currentHostSubnet =
    isRealHostNetwork && localIpInfo?.subnet ? localIpInfo.subnet : config.subnet;
  const needsSubnetSync = Boolean(
    isRealHostNetwork && localIpInfo?.subnet && localIpInfo.subnet !== config.subnet
  );

  const openCreateForm = () => {
    setEditingSiteId(null);
    setFormName('');
    setFormCategory('client');
    setFormMemo('');
    setCreateMode('clone');
    setFormOpen(true);
    setImportError(null);
  };

  const openEditForm = (site: SiteLocationProfile) => {
    setEditingSiteId(site.id);
    setFormName(site.name);
    setFormCategory(site.category);
    setFormMemo(site.memo || '');
    setFormOpen(true);
    setImportError(null);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = formName.trim() || `${currentHostSubnet}.0/24`;
    if (editingSiteId) {
      onUpdateSiteMeta(editingSiteId, {
        name: trimmedName,
        category: formCategory,
        memo: formMemo.trim() || undefined,
      });
    } else {
      onCreateSite({
        name: trimmedName,
        category: formCategory,
        memo: formMemo.trim() || undefined,
        mode: createMode,
      });
    }
    setFormOpen(false);
    setEditingSiteId(null);
  };

  const handleExportSites = (targetSiteId?: string) => {
    if (sites.length === 0) {
      showToast(
        lang === 'ko' ? '내보낼 저장된 장소가 없습니다.' : 'No saved site workspaces to export.'
      );
      return;
    }
    try {
      const target = targetSiteId ? sites.find((s) => s.id === targetSiteId) : null;
      const dateStr = new Date().toISOString().slice(0, 10);
      const rawFilename = target
        ? `GridIPScanner2_Site_${target.name}_${dateStr}.json`
        : `GridIPScanner2_Sites_All_${dateStr}.json`;
      const filename = sanitizeDownloadFilename(rawFilename, `GridIPScanner2_Sites_${dateStr}.json`);
      const jsonContent = exportSitesBundleJson(sites, targetSiteId);
      downloadTextBlob(jsonContent, filename, 'application/json;charset=utf-8;');
      showToast(
        lang === 'ko'
          ? `장소 백업 파일(${filename})이 생성되었습니다.`
          : `Exported site backup (${filename}).`
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : lang === 'ko'
          ? '장소 백업 파일 생성에 실패했습니다.'
          : 'Failed to export site backup.'
      );
    }
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    if (file.size > MAX_SITE_IMPORT_BYTES) {
      setImportError(
        lang === 'ko'
          ? '파일 크기가 8MB를 초과하여 가져올 수 없습니다.'
          : 'File exceeds the 8MB import size limit.'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const parsed = parseAndValidateSitesBundleJson(text);
        onImportSites(parsed.sites);
      } catch (err) {
        setImportError(
          err instanceof Error
            ? err.message
            : lang === 'ko'
            ? '장소 백업 파일을 읽지 못했습니다.'
            : 'Failed to parse site backup file.'
        );
      }
    };
    reader.onerror = () => {
      setImportError(
        lang === 'ko'
          ? '파일을 읽는 중 브라우저 오류가 발생했습니다.'
          : 'Failed to read selected file.'
      );
    };
    reader.readAsText(file, 'utf-8');
  };

  const modalShellClass =
    theme === 'beige'
      ? 'bg-[#fcf8f0] border-[#dec8a4] text-[#2a1f14]'
      : theme === 'white'
      ? 'bg-white border-slate-200 text-slate-900'
      : theme === 'gray'
      ? 'bg-[#1f242c] border-white/15 text-slate-100'
      : 'bg-[#0f172a] border-white/15 text-slate-100';

  const subtleSurfaceClass =
    theme === 'beige'
      ? 'bg-[#f4ecdc] border-[#e2cfad]'
      : theme === 'white'
      ? 'bg-slate-50 border-slate-200'
      : 'bg-white/[0.04] border-white/10';

  const mutedTextClass =
    theme === 'beige'
      ? 'text-[#6e5a44]'
      : theme === 'white'
      ? 'text-slate-500'
      : 'text-slate-400';

  const inputClass =
    theme === 'beige'
      ? 'bg-white border-[#d8c19c] text-[#2a1f14] placeholder:text-[#9c866e]'
      : theme === 'white'
      ? 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
      : 'bg-black/30 border-white/15 text-slate-100 placeholder:text-slate-500';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'ko' ? '장소 및 이동 작업공간 관리' : 'Site & Location Workspaces'}
      data-testid="site-location-modal"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-3xl max-h-[88vh] flex flex-col rounded-xl border shadow-2xl overflow-hidden ${modalShellClass}`}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-current/10 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-sky-500 shrink-0" />
              <h2 className="text-[15px] font-bold tracking-tight truncate">
                {lang === 'ko' ? '장소 · 이동 작업공간 관리' : 'Site & Location Workspaces'}
              </h2>
            </div>
            <p className={`mt-1 text-[12px] leading-relaxed ${mutedTextClass}`}>
              {lang === 'ko'
                ? '사무실·고객사·지점·가정 등 장소별로 스캔 맵, 기기 별칭, 신뢰 목록, 스냅샷 및 토폴로지 배치를 분리 보관합니다.'
                : 'Isolate scan grids, device aliases, trusted lists, snapshots, and topology layouts per physical location.'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleExportSites()}
              disabled={sites.length === 0}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap ${subtleSurfaceClass}`}
              title={lang === 'ko' ? '전체 장소 프로파일 JSON 백업' : 'Export all sites to JSON'}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'ko' ? '전체 백업' : 'Export All'}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${subtleSurfaceClass}`}
              title={lang === 'ko' ? '장소 백업 JSON 가져오기' : 'Import site backup JSON'}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{lang === 'ko' ? '가져오기' : 'Import'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFileChange}
              className="hidden"
              data-testid="site-location-import-input"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'ko' ? '닫기' : 'Close'}
              className="p-1.5 rounded-lg opacity-70 hover:opacity-100 hover:bg-current/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {importError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-400 text-[12px]"
            >
              <span>{importError}</span>
              <button
                type="button"
                onClick={() => setImportError(null)}
                className="p-0.5 hover:opacity-80 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Current Network Detection Summary */}
          <div className={`p-3.5 rounded-lg border ${subtleSurfaceClass}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-[12px] font-semibold">
                  <Network className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <span>
                    {lang === 'ko' ? '현재 연결 네트워크' : 'Current Network Environment'}
                  </span>
                  <span className={`font-normal ${mutedTextClass}`}>
                    {activeSite
                      ? `· ${lang === 'ko' ? '활성 장소' : 'Active'}: ${activeSite.name}`
                      : `· ${lang === 'ko' ? '임시 작업공간 (미저장)' : 'Unsaved Workspace'}`}
                  </span>
                </div>
                <div className={`text-[12px] font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5 ${mutedTextClass}`}>
                  <span>
                    {lang === 'ko' ? '내 IP' : 'Host IP'}:{' '}
                    {isRealHostNetwork && localIpInfo?.ip
                      ? localIpInfo.ip
                      : lang === 'ko'
                      ? '오프라인/미감지'
                      : 'Unavailable'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {lang === 'ko' ? '감지 대역' : 'Detected'}: {currentHostSubnet}.0/24
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {lang === 'ko' ? '현재 그리드' : 'Active Grid'}:{' '}
                    {config.cidr || `${config.subnet}.${config.start}-${config.end}`}
                  </span>
                  {observedGateway.gatewayMac && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>GW MAC: {observedGateway.gatewayMac}</span>
                    </>
                  )}
                  {activeInterface?.name && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[200px]">{activeInterface.name}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {needsSubnetSync && (
                  <button
                    type="button"
                    data-testid="site-modal-sync-network-btn"
                    disabled={isScanning}
                    onClick={onSyncConfigToCurrentNetwork}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{lang === 'ko' ? '현재 망으로 맞추기' : 'Sync to Current Net'}</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="site-modal-new-site-btn"
                  onClick={openCreateForm}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>{lang === 'ko' ? '새 장소 추가' : 'Add Site'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Create / Edit Site Form */}
          {formOpen && (
            <form
              onSubmit={handleSubmitForm}
              data-testid="site-location-form"
              className={`p-4 rounded-lg border space-y-3 ${subtleSurfaceClass}`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-bold">
                  {editingSiteId
                    ? lang === 'ko'
                      ? '장소 정보 수정'
                      : 'Edit Site Details'
                    : lang === 'ko'
                    ? '새 장소 프로파일 저장'
                    : 'Save New Site Profile'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setEditingSiteId(null);
                  }}
                  className={`text-[12px] cursor-pointer ${mutedTextClass} hover:underline`}
                >
                  {lang === 'ko' ? '취소' : 'Cancel'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className={`text-[11.5px] font-medium ${mutedTextClass}`}>
                    {lang === 'ko' ? '장소 이름' : 'Site Name'}
                  </span>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder={
                      lang === 'ko'
                        ? `예: 강남 고객사 A (${currentHostSubnet}.0/24)`
                        : `e.g., Client Office (${currentHostSubnet}.0/24)`
                    }
                    maxLength={80}
                    autoFocus
                    data-testid="site-name-input"
                    className={`w-full px-3 py-1.5 rounded-lg border text-[12.5px] outline-none focus:ring-2 focus:ring-sky-500/40 ${inputClass}`}
                  />
                </label>

                <label className="block space-y-1">
                  <span className={`text-[11.5px] font-medium ${mutedTextClass}`}>
                    {lang === 'ko' ? '현장 메모 (선택)' : 'Notes (Optional)'}
                  </span>
                  <input
                    type="text"
                    value={formMemo}
                    onChange={(e) => setFormMemo(e.target.value)}
                    placeholder={
                      lang === 'ko'
                        ? '예: 3층 네트워크실 · 공유기 .1'
                        : 'e.g., 3F Server Room · Gateway .1'
                    }
                    maxLength={240}
                    className={`w-full px-3 py-1.5 rounded-lg border text-[12.5px] outline-none focus:ring-2 focus:ring-sky-500/40 ${inputClass}`}
                  />
                </label>
              </div>

              <div className="space-y-1">
                <span className={`text-[11.5px] font-medium block ${mutedTextClass}`}>
                  {lang === 'ko' ? '장소 분류' : 'Category'}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORY_OPTIONS.map(({ id, labelKo, labelEn, Icon }) => {
                    const active = formCategory === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setFormCategory(id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-sky-600 border-sky-500 text-white'
                            : isLight
                            ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                            : 'bg-black/20 border-white/10 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{lang === 'ko' ? labelKo : labelEn}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!editingSiteId && (
                <div className="space-y-1.5 pt-1">
                  <span className={`text-[11.5px] font-medium block ${mutedTextClass}`}>
                    {lang === 'ko' ? '초기 작업공간 구성' : 'Initial Workspace State'}
                  </span>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateMode('clone')}
                      className={`flex-1 text-left px-3 py-2 rounded-lg border text-[12px] transition-colors cursor-pointer ${
                        createMode === 'clone'
                          ? isLight
                            ? 'bg-sky-50 border-sky-400 text-sky-900 font-semibold'
                            : 'bg-sky-500/15 border-sky-500/50 text-sky-200 font-semibold'
                          : isLight
                          ? 'bg-white border-slate-200 text-slate-600'
                          : 'bg-black/20 border-white/10 text-slate-300'
                      }`}
                    >
                      {lang === 'ko'
                        ? '현재 스캔 결과 · 별칭 · 신뢰 기기 그대로 저장'
                        : 'Save with current scan results, aliases & trusted list'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreateMode('blank')}
                      className={`flex-1 text-left px-3 py-2 rounded-lg border text-[12px] transition-colors cursor-pointer ${
                        createMode === 'blank'
                          ? isLight
                            ? 'bg-sky-50 border-sky-400 text-sky-900 font-semibold'
                            : 'bg-sky-500/15 border-sky-500/50 text-sky-200 font-semibold'
                          : isLight
                          ? 'bg-white border-slate-200 text-slate-600'
                          : 'bg-black/20 border-white/10 text-slate-300'
                      }`}
                    >
                      {lang === 'ko'
                        ? `새 빈 장소로 시작 (대역 ${currentHostSubnet}.0/24 적용)`
                        : `Start clean workspace (use ${currentHostSubnet}.0/24)`}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="submit"
                  data-testid="site-form-submit-btn"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[12px] font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {editingSiteId
                      ? lang === 'ko'
                        ? '변경 저장'
                        : 'Save Changes'
                      : lang === 'ko'
                      ? '장소 저장'
                      : 'Save Site'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Site List Toolbar */}
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[13px] font-bold">
              {lang === 'ko'
                ? `저장된 장소 목록 (${sites.length})`
                : `Saved Site Profiles (${sites.length})`}
            </h3>
            {sites.length > 0 && (
              <div className="relative w-56 max-w-full">
                <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${mutedTextClass}`} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={lang === 'ko' ? '장소명 · 대역 · MAC 검색' : 'Search site, subnet, MAC'}
                  className={`w-full pl-8 pr-2.5 py-1 rounded-lg border text-[12px] outline-none ${inputClass}`}
                />
              </div>
            )}
          </div>

          {/* Site Profiles List / Empty State */}
          {sites.length === 0 ? (
            <div className={`p-6 rounded-lg border text-center space-y-2.5 ${subtleSurfaceClass}`}>
              <p className="text-[13px] font-semibold">
                {lang === 'ko'
                  ? '아직 저장된 장소 프로파일이 없습니다.'
                  : 'No site workspaces saved yet.'}
              </p>
              <p className={`text-[12px] max-w-lg mx-auto leading-relaxed ${mutedTextClass}`}>
                {lang === 'ko'
                  ? '현재 네트워크를 첫 장소로 저장해 두면, 다른 사무실이나 고객사로 이동했을 때 기존 기기 별칭·신뢰 목록·스냅샷이 섞이지 않고 1클릭으로 전환할 수 있습니다.'
                  : 'Save your current network as a site workspace so moving between offices or client sites keeps each inventory, alias list, trusted baseline, and topology cleanly separated.'}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[12px] font-semibold cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'ko'
                      ? '현재 네트워크를 첫 장소로 저장'
                      : 'Save Current Network as First Site'}
                  </span>
                </button>
              </div>
            </div>
          ) : filteredSites.length === 0 ? (
            <div className={`p-5 rounded-lg border text-center text-[12px] ${mutedTextClass} ${subtleSurfaceClass}`}>
              {lang === 'ko' ? '검색 조건과 일치하는 장소가 없습니다.' : 'No matching sites found.'}
            </div>
          ) : (
            <div className="divide-y divide-current/10 rounded-lg border border-current/10 overflow-hidden">
              {filteredSites.map((site) => {
                const isActive = site.id === activeSiteId;
                const activeDevicesCount = Object.values(site.workspace.results || {}).filter(
                  (r) => r?.status === 'active'
                ).length;
                const aliasCount = Object.keys(site.workspace.aliases || {}).length;
                const trustedCount = (site.workspace.trustedDevices || []).length;
                const snapshotCount = (site.workspace.snapshots || []).length;
                const catMeta = CATEGORY_OPTIONS.find((c) => c.id === site.category) || CATEGORY_OPTIONS[0];
                const CatIcon = catMeta.Icon;

                return (
                  <div
                    key={site.id}
                    data-testid={`site-row-${site.id}`}
                    className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      isActive
                        ? isLight
                          ? 'bg-sky-50/75'
                          : 'bg-sky-500/10'
                        : isLight
                        ? 'bg-white hover:bg-slate-50/70'
                        : 'bg-transparent hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <CatIcon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-sky-500' : mutedTextClass
                          }`}
                        />
                        <span className="text-[13.5px] font-bold truncate">{site.name}</span>
                        <span className={`text-[11.5px] ${mutedTextClass}`}>
                          · {lang === 'ko' ? catMeta.labelKo : catMeta.labelEn}
                        </span>
                        {isActive && (
                          <span className="text-[11.5px] font-semibold text-sky-500">
                            · {lang === 'ko' ? '현재 활성' : 'Active'}
                          </span>
                        )}
                      </div>

                      {site.memo && (
                        <p className={`text-[12px] truncate ${mutedTextClass}`}>{site.memo}</p>
                      )}

                      <div
                        className={`text-[11.5px] font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5 ${mutedTextClass}`}
                      >
                        <span>
                          {site.knownSubnets.map((s) => `${s}.0/24`).join(', ')}
                        </span>
                        {site.knownGatewayMac && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>GW {site.knownGatewayMac}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>
                          {lang === 'ko'
                            ? `장비 ${activeDevicesCount}대 · 별칭 ${aliasCount} · 신뢰 ${trustedCount} · 스냅샷 ${snapshotCount}`
                            : `${activeDevicesCount} active · ${aliasCount} aliases · ${trustedCount} trusted · ${snapshotCount} snaps`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {lang === 'ko' ? '최근' : 'Last'}: {formatVisitDate(site.lastVisitedAt, lang)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      {isActive ? (
                        <button
                          type="button"
                          data-testid={`site-save-live-${site.id}`}
                          onClick={onSaveCurrentToActiveSite}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer whitespace-nowrap ${
                            isLight
                              ? 'bg-white border-sky-300 text-sky-700 hover:bg-sky-50'
                              : 'bg-sky-500/15 border-sky-500/40 text-sky-300 hover:bg-sky-500/25'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{lang === 'ko' ? '현재 상태 동기화' : 'Sync Live State'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`site-switch-${site.id}`}
                          disabled={isScanning}
                          onClick={() => onSwitchSite(site.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11.5px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          <span>{lang === 'ko' ? '전환' : 'Switch'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditForm(site)}
                        title={lang === 'ko' ? '장소 정보 수정' : 'Edit site info'}
                        className={`p-1.5 rounded-lg border cursor-pointer ${subtleSurfaceClass}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleExportSites(site.id)}
                        title={lang === 'ko' ? '이 장소만 JSON 내보내기' : 'Export this site'}
                        className={`p-1.5 rounded-lg border cursor-pointer ${subtleSurfaceClass}`}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>

                      {confirmDeleteId === site.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            data-testid={`site-confirm-delete-${site.id}`}
                            onClick={() => {
                              onDeleteSite(site.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            {lang === 'ko' ? '삭제 확인' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className={`px-2 py-1 rounded-lg border text-[11px] cursor-pointer whitespace-nowrap ${subtleSurfaceClass}`}
                          >
                            {lang === 'ko' ? '취소' : 'Cancel'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          data-testid={`site-delete-${site.id}`}
                          onClick={() => setConfirmDeleteId(site.id)}
                          title={lang === 'ko' ? '장소 삭제' : 'Delete site'}
                          className={`p-1.5 rounded-lg border text-rose-500 hover:bg-rose-500/10 cursor-pointer ${subtleSurfaceClass}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SiteLocationModal;
