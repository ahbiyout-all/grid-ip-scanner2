import React from 'react';
import {
  ChevronDown,
  Clock,
  Cpu,
  Flame,
  HelpCircle,
  Key,
  Layers,
  MapPin,
  Maximize2,
  Move,
  Settings,
  ShieldAlert,
  Sliders,
  Tag,
  Wifi,
  X,
} from 'lucide-react';
import { TextScaleControl, TEXT_SCALE_DEFAULT } from './TextScaleControl';
import { resolvePlatformCapabilities } from '../services/platformCapabilities';

export interface HeaderToolsMenuProps {
  menuRef: React.RefObject<HTMLDivElement | null>;
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  lang: 'ko' | 'en';
  theme: 'dark' | 'gray' | 'white' | 'beige';
  textMutedClass: string;
  themeBtnClass: string;
  themeIcon: React.ReactNode;
  themeName: string;
  onCycleTheme: () => void;
  viewMode: string;
  gridExpandedCellMode: boolean;
  onToggleGridExpandedCellMode: () => void;
  gridHeatmapMode: boolean;
  onToggleGridHeatmapMode: () => void;
  gridCanvasMode: 'fit' | 'scroll';
  onToggleGridCanvasMode: () => void;
  sortMode: 'ip' | 'status' | 'name';
  sortModeLabel: string;
  onCycleSortMode: () => void;
  showMultiSubnetWorkspace: boolean;
  isBatchRunning: boolean;
  subnetProfileCount: number;
  onToggleMultiSubnetWorkspace: () => void;
  textScalePct: number;
  onSetTextScalePct: (pct: number) => void;
  onOpenScheduleModal: () => void;
  onOpenIntruderLogModal: () => void;
  onOpenNativeModal: () => void;
  onOpenInterfaceModal: () => void;
  onOpenPreferencesModal: () => void;
  onOpenLicenseModal: () => void;
  onOpenHelpModal: () => void;
  canAccessScheduler: boolean;
  canAccessIntruderGuard: boolean;
  onOpenSiteLocationModal?: () => void;
  siteLocationCount?: number;
  activeSiteName?: string | null;
}

export const HeaderToolsMenu: React.FC<HeaderToolsMenuProps> = ({
  menuRef,
  isOpen,
  onToggleOpen,
  onClose,
  lang,
  theme,
  textMutedClass,
  themeBtnClass,
  themeIcon,
  themeName,
  onCycleTheme,
  viewMode,
  gridExpandedCellMode,
  onToggleGridExpandedCellMode,
  gridHeatmapMode,
  onToggleGridHeatmapMode,
  gridCanvasMode,
  onToggleGridCanvasMode,
  sortMode,
  sortModeLabel,
  onCycleSortMode,
  showMultiSubnetWorkspace,
  isBatchRunning,
  subnetProfileCount,
  onToggleMultiSubnetWorkspace,
  textScalePct,
  onSetTextScalePct,
  onOpenScheduleModal,
  onOpenIntruderLogModal,
  onOpenNativeModal,
  onOpenInterfaceModal,
  onOpenPreferencesModal,
  onOpenLicenseModal,
  onOpenHelpModal,
  canAccessScheduler,
  canAccessIntruderGuard,
  onOpenSiteLocationModal,
  siteLocationCount = 0,
  activeSiteName,
}) => {
  const isLight = theme === 'beige' || theme === 'white';
  const hasActiveToolFlag =
    gridExpandedCellMode ||
    (viewMode === 'grid' && gridHeatmapMode) ||
    gridCanvasMode === 'scroll' ||
    showMultiSubnetWorkspace ||
    isBatchRunning ||
    textScalePct !== TEXT_SCALE_DEFAULT ||
    sortMode !== 'ip';

  const launchAndClose = (fn: () => void) => {
    onClose();
    fn();
  };

  const quickActionClass = `flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[10.5px] font-bold cursor-pointer transition-colors ${
    isLight
      ? 'border-slate-200 hover:bg-slate-50 text-slate-800'
      : 'border-white/10 hover:bg-white/5 text-slate-200'
  }`;

  return (
    <div ref={menuRef} className="relative shrink-0">
      <button
        type="button"
        data-testid="header-tools-menu-btn"
        aria-expanded={isOpen}
        onClick={onToggleOpen}
        title={
          lang === 'ko'
            ? '보기 옵션 · 정렬 · 글자 배율 · 테마 · 도구 · 설정 메뉴'
            : 'View Options, Sort, Text Scale, Theme, Tools & Settings'
        }
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-black tracking-tight transition-all shrink-0 cursor-pointer ${
          isOpen || hasActiveToolFlag
            ? isLight
              ? 'bg-sky-50 border-sky-300 text-sky-800'
              : 'bg-sky-500/15 border-sky-500/40 text-sky-300'
            : themeBtnClass
        }`}
      >
        <Sliders className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        <span>{lang === 'ko' ? '보기·도구' : 'Tools'}</span>
        {hasActiveToolFlag && (
          <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
        )}
        <ChevronDown
          className={`w-3 h-3 opacity-70 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && (
        <div
          data-testid="header-tools-menu-popover"
          role="dialog"
          aria-label={lang === 'ko' ? '보기 및 보조 도구' : 'View & Secondary Tools'}
          className={`absolute right-0 top-full mt-1.5 z-[75] w-[304px] max-w-[92vw] rounded-xl border shadow-2xl p-3 space-y-2.5 text-[11px] ${
            isLight
              ? 'bg-white border-slate-200 text-slate-900'
              : 'bg-[#0f172a] border-white/15 text-slate-100'
          }`}
        >
          <div className="flex items-center justify-between pb-1.5 border-b border-current/10">
            <span className="text-[11px] font-black tracking-tight">
              {lang === 'ko' ? '보기 · 레이아웃 · 보조 도구' : 'View & Workspace Tools'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
              aria-label="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onToggleGridExpandedCellMode}
              className={`flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold cursor-pointer transition-colors ${
                gridExpandedCellMode
                  ? isLight
                    ? 'bg-cyan-50 border-cyan-400 text-cyan-800'
                    : 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                  : 'border-current/15 opacity-85 hover:opacity-100'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <Tag className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ko' ? '확장 셀 라벨' : 'Expanded Cells'}</span>
              </span>
              <span className="font-mono text-[9px]">{gridExpandedCellMode ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleGridHeatmapMode}
              className={`flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold cursor-pointer transition-colors ${
                viewMode === 'grid' && gridHeatmapMode
                  ? isLight
                    ? 'bg-amber-50 border-amber-400 text-amber-800'
                    : 'bg-amber-500/20 border-amber-500/50 text-amber-400'
                  : 'border-current/15 opacity-85 hover:opacity-100'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <Flame className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ko' ? '지연 히트맵' : 'RTT Heatmap'}</span>
              </span>
              <span className="font-mono text-[9px]">
                {viewMode === 'grid' && gridHeatmapMode ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleGridCanvasMode}
              className={`flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold cursor-pointer transition-colors ${
                gridCanvasMode === 'scroll'
                  ? isLight
                    ? 'bg-sky-50 border-sky-400 text-sky-800'
                    : 'bg-sky-500/20 border-sky-500/50 text-sky-400'
                  : 'border-current/15 opacity-85 hover:opacity-100'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                {gridCanvasMode === 'scroll' ? (
                  <Move className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {gridCanvasMode === 'scroll'
                    ? lang === 'ko'
                      ? '스크롤 (2D)'
                      : '2D Scroll'
                    : lang === 'ko'
                    ? '화면 맞춤'
                    : 'Fit Screen'}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={onCycleSortMode}
              className="flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg border border-current/15 text-[10.5px] font-bold cursor-pointer opacity-85 hover:opacity-100 transition-colors"
            >
              <span className="flex items-center gap-1.5 truncate">
                <Sliders className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span>{sortModeLabel}</span>
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleMultiSubnetWorkspace}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold cursor-pointer transition-colors ${
              showMultiSubnetWorkspace || isBatchRunning
                ? isLight
                  ? 'bg-sky-50 border-sky-400 text-sky-800'
                  : 'bg-sky-500/20 border-sky-500/50 text-sky-400'
                : 'border-current/15 opacity-85 hover:opacity-100'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>
                {lang === 'ko' ? '다중 서브넷 · VLAN 작업 바' : 'Multi-Subnet & VLAN Bar'}
              </span>
            </span>
            <span className="font-mono tabular-nums text-[9.5px] opacity-85">
              {subnetProfileCount} {showMultiSubnetWorkspace || isBatchRunning ? '· ON' : ''}
            </span>
          </button>

          {onOpenSiteLocationModal && (
            <button
              type="button"
              data-testid="header-menu-site-locations"
              onClick={() => launchAndClose(onOpenSiteLocationModal)}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold cursor-pointer transition-colors ${
                activeSiteName
                  ? isLight
                    ? 'bg-sky-50 border-sky-300 text-sky-900'
                    : 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'border-current/15 opacity-85 hover:opacity-100'
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate">
                  {lang === 'ko' ? '장소 · 이동 작업공간' : 'Site & Location Profiles'}
                </span>
              </span>
              <span className="font-mono tabular-nums text-[9.5px] opacity-85 shrink-0">
                {activeSiteName ? `${activeSiteName} · ${siteLocationCount}` : siteLocationCount}
              </span>
            </button>
          )}

          <div className="pt-2 border-t border-current/10 space-y-1.5">
            <div className={`text-[10px] font-black uppercase tracking-wider ${textMutedClass}`}>
              {lang === 'ko' ? '도구 · 설정 바로가기' : 'Tools & Settings'}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="header-menu-schedule"
                onClick={() => launchAndClose(onOpenScheduleModal)}
                className={quickActionClass}
              >
                <Clock className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span className="truncate">{lang === 'ko' ? '정기 스캔' : 'Schedule'}</span>
                {!canAccessScheduler && (
                  <span className="ml-auto text-[8px] font-black px-1 rounded bg-purple-500/20 text-purple-300">
                    PRO
                  </span>
                )}
              </button>

              <button
                type="button"
                data-testid="header-menu-intruder-log"
                onClick={() => launchAndClose(onOpenIntruderLogModal)}
                className={quickActionClass}
              >
                <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="truncate">{lang === 'ko' ? '침입 로그' : 'Intruder Log'}</span>
                {!canAccessIntruderGuard && (
                  <span className="ml-auto text-[8px] font-black px-1 rounded bg-purple-500/20 text-purple-300">
                    PRO
                  </span>
                )}
              </button>

              {resolvePlatformCapabilities().supportsNativeModulesModal && (
                <button
                  type="button"
                  data-testid="header-menu-native-modules"
                  onClick={() => launchAndClose(onOpenNativeModal)}
                  className={quickActionClass}
                >
                  <Cpu className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="truncate">{lang === 'ko' ? '네이티브 모듈' : 'Native DLLs'}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="header-menu-interfaces"
                onClick={() => launchAndClose(onOpenInterfaceModal)}
                className={quickActionClass}
              >
                <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">{lang === 'ko' ? '인터페이스' : 'Interfaces'}</span>
              </button>

              {resolvePlatformCapabilities().supportsSystemTray && (
                <button
                  type="button"
                  data-testid="header-menu-preferences"
                  onClick={() => launchAndClose(onOpenPreferencesModal)}
                  className={quickActionClass}
                >
                  <Settings className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">{lang === 'ko' ? '환경설정·트레이' : 'Preferences'}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="header-menu-help"
                onClick={() => launchAndClose(onOpenHelpModal)}
                className={quickActionClass}
              >
                <HelpCircle className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate">{lang === 'ko' ? '도움말' : 'Help'}</span>
              </button>
            </div>
            <button
              type="button"
              data-testid="header-menu-license"
              onClick={() => launchAndClose(onOpenLicenseModal)}
              className={`w-full ${quickActionClass} justify-center`}
            >
              <Key className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{lang === 'ko' ? '라이선스 및 에디션 관리' : 'Manage License & Edition'}</span>
            </button>
          </div>

          <div className="pt-2 border-t border-current/10 flex items-center justify-between gap-2">
            <span className={`text-[10.5px] font-semibold ${textMutedClass}`}>
              {lang === 'ko' ? 'UI 글자 배율' : 'Text Scale'}
            </span>
            <TextScaleControl
              scalePct={textScalePct}
              onChange={onSetTextScalePct}
              theme={theme}
              lang={lang}
              variant="header"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className={`text-[10.5px] font-semibold ${textMutedClass}`}>
              {lang === 'ko' ? '화면 테마' : 'Theme'}
            </span>
            <button
              type="button"
              onClick={onCycleTheme}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wider cursor-pointer ${themeBtnClass}`}
            >
              {themeIcon}
              <span>{themeName}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
