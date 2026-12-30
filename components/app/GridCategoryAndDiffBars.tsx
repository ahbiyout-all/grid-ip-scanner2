import React from 'react';
import {
  Box,
  Camera,
  Copy,
  Cpu,
  Filter,
  Flame,
  HardDrive,
  Layers,
  Monitor,
  Network,
  Phone,
  Printer,
  Server,
  Smartphone,
  Tag,
  Trash2,
  Tv,
  Wifi,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import type { ScanSnapshot } from '../../types';
import {
  computeDeviceCategoryStats,
  getCategoryPillThemeClasses,
  type ConcreteDeviceCategoryFilterId,
  type DeviceCategoryFilterId,
} from '../../services/deviceCategoryFilterUtils';

export type AppThemeMode = 'dark' | 'gray' | 'white' | 'beige';

export function renderCategoryChipIcon(id: ConcreteDeviceCategoryFilterId, className = 'w-3 h-3 shrink-0') {
  switch (id) {
    case 'switch':
      return <Network className={className} />;
    case 'router':
      return <Wifi className={className} />;
    case 'printer':
      return <Printer className={className} />;
    case 'copier':
      return <Copy className={className} />;
    case 'fax':
      return <Phone className={className} />;
    case 'hvac':
      return <Wind className={className} />;
    case 'power':
      return <Zap className={className} />;
    case 'plc':
      return <Cpu className={className} />;
    case 'tv':
      return <Tv className={className} />;
    case 'cctv':
      return <Camera className={className} />;
    case 'nas':
      return <HardDrive className={className} />;
    case 'linux':
      return <Server className={className} />;
    case 'mobile':
      return <Smartphone className={className} />;
    case 'windows':
    case 'macos':
      return <Monitor className={className} />;
    case 'vm':
      return <Layers className={className} />;
    default:
      return <Box className={className} />;
  }
}

export interface SnapshotDiffSubHeaderProps {
  theme: AppThemeMode;
  lang: 'ko' | 'en';
  s: any;
  snapshots: ScanSnapshot[];
  baselineSnapshot: ScanSnapshot | null | undefined;
  onSelectBaselineSnapshotId: (id: string) => void;
  onDeleteSnapshot: (id: string) => void;
  onSaveSnapshot: () => void;
  diffFilter: 'all' | 'new' | 'offline' | 'changed' | 'same';
  onChangeDiffFilter: (next: 'all' | 'new' | 'offline' | 'changed' | 'same') => void;
  diffAnalysisSummary: {
    newCount: number;
    offlineCount: number;
    changedCount: number;
    sameCount: number;
  };
  hasSnapshotDiffFeature: boolean;
  onOpenProLockedModal: () => void;
  onOpenDiffStudioModal: () => void;
  onReturnToGrid: () => void;
}

export const SnapshotDiffSubHeader: React.FC<SnapshotDiffSubHeaderProps> = ({
  theme,
  lang,
  s,
  snapshots,
  baselineSnapshot,
  onSelectBaselineSnapshotId,
  onDeleteSnapshot,
  onSaveSnapshot,
  diffFilter,
  onChangeDiffFilter,
  diffAnalysisSummary,
  hasSnapshotDiffFeature,
  onOpenProLockedModal,
  onOpenDiffStudioModal,
  onReturnToGrid,
}) => {
  return (
    <div
      className={`w-full border-b shrink-0 z-20 transition-all shadow-sm ${
        theme === 'beige'
          ? 'bg-[#f8f1e5] border-[#dfcaa7] text-[#4a341e]'
          : theme === 'white'
          ? 'bg-white border-slate-200 text-slate-800'
          : 'bg-slate-900/95 backdrop-blur border-indigo-500/30 text-indigo-100'
      }`}
    >
      <div className="max-w-7xl mx-auto px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
        {/* Left: Mode Badge, Baseline Selector & Quick Capture */}
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-[10.5px] font-black shrink-0">
            <Camera className="w-3.5 h-3.5 text-indigo-400" />
            <span>{s.diffMode}</span>
          </div>

          {snapshots.length > 0 ? (
            <div
              className={`flex items-center gap-1 border rounded-lg px-2 py-0.5 shrink-0 ${
                theme === 'beige'
                  ? 'bg-white/90 border-[#d8c09a] text-[#4a341e]'
                  : theme === 'white'
                  ? 'bg-slate-50 border-slate-300 text-slate-800'
                  : 'bg-black/40 border-white/15 text-zinc-100'
              }`}
            >
              <span className="text-[9.5px] font-black opacity-60 uppercase">
                {lang === 'ko' ? '기준:' : 'Base:'}
              </span>
              <select
                value={baselineSnapshot?.id || ''}
                onChange={(e) => onSelectBaselineSnapshotId(e.target.value)}
                className={`bg-transparent text-[10.5px] font-black outline-none cursor-pointer py-0.5 pr-1 max-w-[150px] sm:max-w-[220px] truncate ${
                  theme === 'beige' ? 'text-[#3d2711]' : theme === 'white' ? 'text-slate-900' : 'text-zinc-100'
                }`}
                title={lang === 'ko' ? '비교 기준 스냅샷 선택' : 'Select baseline snapshot'}
              >
                {snapshots.map((snap) => (
                  <option
                    key={snap.id}
                    value={snap.id}
                    className={
                      theme === 'beige'
                        ? 'bg-[#fcf7ee] text-[#3d2711]'
                        : theme === 'white'
                        ? 'bg-white text-slate-900'
                        : 'bg-zinc-900 text-zinc-100'
                    }
                  >
                    {snap.label} ({snap.activeCount})
                  </option>
                ))}
              </select>
              {baselineSnapshot && (
                <button
                  onClick={() => onDeleteSnapshot(baselineSnapshot.id)}
                  className="p-0.5 rounded hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 transition-colors"
                  title={lang === 'ko' ? '현재 선택된 기준 스냅샷 삭제' : 'Delete selected baseline snapshot'}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ) : (
            <span className="text-[10px] font-bold text-amber-400 px-2 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
              {lang === 'ko' ? '기준 없음 (캡처 필요)' : 'No baseline'}
            </span>
          )}

          <button
            onClick={onSaveSnapshot}
            className="px-2 py-1 bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white rounded-lg text-[10px] font-black uppercase tracking-tight shadow flex items-center gap-1 transition-all shrink-0 cursor-pointer"
            title={
              lang === 'ko'
                ? '현재 스캔 결과를 새 기준 스냅샷으로 캡처 및 저장'
                : 'Capture current scan as baseline snapshot'
            }
          >
            <Camera className="w-3 h-3" />
            <span>{lang === 'ko' ? '캡처' : 'Capture'}</span>
          </button>
        </div>

        {/* Center: Interactive Diff Filter Counters */}
        <div className="flex flex-wrap items-center gap-1 font-black text-[10px]">
          <button
            onClick={() => onChangeDiffFilter(diffFilter === 'new' ? 'all' : 'new')}
            className={`px-2 py-0.5 rounded-md border flex items-center gap-1 transition-all cursor-pointer ${
              diffFilter === 'new'
                ? 'ring-2 ring-emerald-400 bg-emerald-500 text-white border-emerald-300'
                : theme === 'beige' || theme === 'white'
                ? 'bg-emerald-100/90 text-emerald-900 border-emerald-300 hover:bg-emerald-200'
                : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/30'
            }`}
          >
            <span>+{s.diffNewBadge}</span>
            <span className="mono">{diffAnalysisSummary.newCount}</span>
          </button>

          <button
            onClick={() => onChangeDiffFilter(diffFilter === 'offline' ? 'all' : 'offline')}
            className={`px-2 py-0.5 rounded-md border flex items-center gap-1 transition-all cursor-pointer ${
              diffFilter === 'offline'
                ? 'ring-2 ring-rose-400 bg-rose-600 text-white border-rose-300'
                : theme === 'beige' || theme === 'white'
                ? 'bg-rose-100/90 text-rose-900 border-rose-300 hover:bg-rose-200'
                : 'bg-rose-500/20 text-rose-400 border-rose-500/40 hover:bg-rose-500/30'
            }`}
          >
            <span>-{s.diffGoneBadge}</span>
            <span className="mono">{diffAnalysisSummary.offlineCount}</span>
          </button>

          <button
            onClick={() => onChangeDiffFilter(diffFilter === 'changed' ? 'all' : 'changed')}
            className={`px-2 py-0.5 rounded-md border flex items-center gap-1 transition-all cursor-pointer ${
              diffFilter === 'changed'
                ? 'ring-2 ring-amber-400 bg-amber-500 text-black border-amber-300'
                : theme === 'beige' || theme === 'white'
                ? 'bg-amber-100/90 text-amber-900 border-amber-300 hover:bg-amber-200'
                : 'bg-amber-500/20 text-amber-400 border-amber-500/40 hover:bg-amber-500/30'
            }`}
          >
            <span>!{s.diffChangedBadge}</span>
            <span className="mono">{diffAnalysisSummary.changedCount}</span>
          </button>

          <button
            onClick={() => onChangeDiffFilter(diffFilter === 'same' ? 'all' : 'same')}
            className={`px-2 py-0.5 rounded-md border flex items-center gap-1 transition-all cursor-pointer ${
              diffFilter === 'same'
                ? 'ring-2 ring-sky-400 bg-sky-500 text-black border-sky-300'
                : theme === 'beige'
                ? 'bg-sky-100/90 text-sky-900 border-sky-300 hover:bg-sky-200'
                : 'bg-sky-500/20 text-sky-400 border-sky-500/40 hover:bg-sky-500/30'
            }`}
          >
            <span>={s.diffSameBadge}</span>
            <span className="mono">{diffAnalysisSummary.sameCount}</span>
          </button>

          {diffFilter !== 'all' && (
            <button
              onClick={() => onChangeDiffFilter('all')}
              className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-indigo-600 hover:bg-indigo-500 text-white transition-all cursor-pointer"
            >
              {lang === 'ko' ? '전체' : 'All'}
            </button>
          )}
        </div>

        {/* Right: Studio & Return to Grid */}
        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <button
            onClick={() => {
              if (!hasSnapshotDiffFeature) {
                onOpenProLockedModal();
                return;
              }
              onOpenDiffStudioModal();
            }}
            className="px-2.5 py-1 bg-gradient-to-r from-indigo-600 via-indigo-500 to-sky-600 hover:from-indigo-500 hover:to-sky-500 active:scale-95 text-white rounded-lg text-[10px] font-black uppercase tracking-tight shadow flex items-center gap-1 transition-all shrink-0 cursor-pointer ring-1 ring-sky-400/40"
            title={
              lang === 'ko'
                ? '임의의 두 스냅샷 간 1:1 대조 테이블 및 사용법 가이드'
                : '1:1 Snapshot Diff Studio & Guide'
            }
          >
            <Layers className="w-3 h-3" />
            <span>{lang === 'ko' ? '1:1 스튜디오' : '1:1 Studio'}</span>
          </button>

          <button
            onClick={onReturnToGrid}
            className={`px-2 py-1 rounded-lg border text-[10px] font-black uppercase tracking-tight flex items-center gap-1 transition-all shadow-sm cursor-pointer ${
              theme === 'beige'
                ? 'bg-rose-100 hover:bg-rose-200 border-rose-300 text-rose-800'
                : theme === 'white'
                ? 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700'
                : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/40 text-rose-300'
            }`}
            title={lang === 'ko' ? '스냅샷 비교 종료 및 기본 그리드로 복귀' : 'Exit diff view and return to grid'}
          >
            <X className="w-3 h-3" />
            <span>{lang === 'ko' ? '그리드' : 'Grid'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export interface GridCategorySummaryBarProps {
  theme: AppThemeMode;
  lang: 'ko' | 'en';
  deviceCategoryStats: ReturnType<typeof computeDeviceCategoryStats>;
  selectedCategoryFilter: DeviceCategoryFilterId;
  onSelectCategoryFilter: React.Dispatch<React.SetStateAction<DeviceCategoryFilterId>>;
  showAllCategoryFilters: boolean;
  onToggleShowAllCategoryFilters: () => void;
  classificationRulesCount: number;
  onOpenClassificationRulesModal: () => void;
}

export const GridCategorySummaryBar: React.FC<GridCategorySummaryBarProps> = ({
  theme,
  lang,
  deviceCategoryStats,
  selectedCategoryFilter,
  onSelectCategoryFilter,
  showAllCategoryFilters,
  onToggleShowAllCategoryFilters,
  classificationRulesCount,
  onOpenClassificationRulesModal,
}) => {
  const visibleCategoryCards = showAllCategoryFilters
    ? deviceCategoryStats.items
    : deviceCategoryStats.items.filter(
        (c) => c.count > 0 || c.pinnedInSummary || c.id === selectedCategoryFilter
      );
  const isLight = theme === 'white' || theme === 'beige';

  return (
    <div
      data-testid="grid-category-summary-bar"
      className={`px-3 lg:px-4 py-2 border-b shrink-0 space-y-1.5 ${
        theme === 'beige'
          ? 'bg-[#f8f1e5]/90 border-[#e6d0a7] text-[#3d2711]'
          : theme === 'white'
          ? 'bg-slate-50/95 border-slate-200 text-slate-900'
          : theme === 'gray'
          ? 'bg-zinc-900/90 border-zinc-800 text-zinc-100'
          : 'bg-slate-950/70 border-white/10 text-slate-100'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <span className="inline-flex items-center gap-1.5 font-extrabold tracking-tight">
            <Filter className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span>
              {lang === 'ko' ? '장비 분류 통계 · 빠른 필터' : 'Equipment Categories & Quick Filters'}
            </span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-md border font-mono tabular-nums text-[10px] font-bold ${
              isLight ? 'bg-white border-slate-300 text-slate-700' : 'bg-white/5 border-white/10 text-slate-300'
            }`}
          >
            {lang === 'ko'
              ? `활성 ${deviceCategoryStats.totalActive}대 · ${deviceCategoryStats.detectedCategoriesCount}종 분류`
              : `${deviceCategoryStats.totalActive} active · ${deviceCategoryStats.detectedCategoriesCount} types`}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {selectedCategoryFilter !== 'all' && (
            <button
              type="button"
              data-testid="grid-category-filter-clear"
              onClick={() => onSelectCategoryFilter('all')}
              className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                isLight
                  ? 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100'
                  : 'bg-rose-500/15 border-rose-500/35 text-rose-300 hover:bg-rose-500/25'
              }`}
            >
              <X className="w-3 h-3 shrink-0" />
              <span>{lang === 'ko' ? '분류 필터 해제' : 'Clear Category'}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="grid-classification-rules-btn"
            onClick={onOpenClassificationRulesModal}
            className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold cursor-pointer inline-flex items-center gap-1 ${
              theme === 'beige'
                ? 'bg-[#fcf8f2] border-[#d4be9c] text-[#4a341e] hover:bg-[#efe4d2]'
                : theme === 'white'
                ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Tag className="w-3 h-3 shrink-0 text-emerald-500" />
            <span>
              {lang === 'ko'
                ? `규칙 관리${classificationRulesCount > 0 ? ` (${classificationRulesCount})` : ''}`
                : `Rules${classificationRulesCount > 0 ? ` (${classificationRulesCount})` : ''}`}
            </span>
          </button>
          <button
            type="button"
            data-testid="grid-category-expand-toggle"
            onClick={onToggleShowAllCategoryFilters}
            className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
              theme === 'beige'
                ? 'bg-[#fcf8f2] border-[#d4be9c] text-[#4a341e] hover:bg-[#efe4d2]'
                : theme === 'white'
                ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
            }`}
          >
            {showAllCategoryFilters
              ? lang === 'ko'
                ? '핵심·탐지 분류만'
                : 'Key & Detected'
              : lang === 'ko'
              ? `전체 ${deviceCategoryStats.items.length}분류 보기`
              : `All ${deviceCategoryStats.items.length} Types`}
          </button>
        </div>
      </div>

      {/* Summary Cards / Quick Filter Strip */}
      <div className="flex flex-wrap items-stretch gap-1.5">
        <button
          type="button"
          data-testid="grid-category-card-all"
          onClick={() => onSelectCategoryFilter('all')}
          aria-pressed={selectedCategoryFilter === 'all'}
          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors tabular-nums min-w-0 ${
            selectedCategoryFilter === 'all'
              ? 'bg-sky-600 border-sky-500 text-white shadow-sm'
              : theme === 'beige'
              ? 'bg-[#fcf8f2] border-[#dcc7a1] text-[#3d2711] hover:bg-[#f2e7d5]'
              : theme === 'white'
              ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
              : 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
          }`}
        >
          <span>{lang === 'ko' ? '전체 장비' : 'All Devices'}</span>
          <span className="font-mono opacity-85">({deviceCategoryStats.totalActive})</span>
        </button>

        {visibleCategoryCards.map((cat) => {
          const isSelected = selectedCategoryFilter === cat.id;
          const label = lang === 'ko' ? cat.shortKo : cat.shortEn;
          const fullLabel = lang === 'ko' ? cat.labelKo : cat.labelEn;
          const toneCls = getCategoryPillThemeClasses(cat.tone, isSelected, theme);
          return (
            <button
              key={cat.id}
              type="button"
              data-testid={`grid-category-card-${cat.id}`}
              aria-pressed={isSelected}
              onClick={() => onSelectCategoryFilter((prev) => (prev === cat.id ? 'all' : cat.id))}
              title={
                lang === 'ko'
                  ? `${fullLabel}: ${cat.count}대 (${cat.sharePct}%) — 클릭하여 그리드 필터`
                  : `${fullLabel}: ${cat.count} (${cat.sharePct}%) — Click to filter grid`
              }
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors tabular-nums min-w-0 ${toneCls} ${
                cat.count === 0 && !isSelected ? 'opacity-65 hover:opacity-100' : ''
              }`}
            >
              {renderCategoryChipIcon(cat.id)}
              <span className="truncate">{label}</span>
              <span className="font-mono font-extrabold">
                {cat.count}
                {cat.count > 0 && deviceCategoryStats.totalActive > 0 ? (
                  <span className="opacity-75 font-normal ml-0.5 text-[10px]">
                    ({Math.round((cat.count / deviceCategoryStats.totalActive) * 100)}%)
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface GridHeatmapLegendBarProps {
  theme: AppThemeMode;
  lang: 'ko' | 'en';
  stats: {
    fast: number;
    normal: number;
    elevated: number;
    critical: number;
    unstable: number;
    unknown: number;
  };
  onTurnOffHeatmap: () => void;
}

export const GridHeatmapLegendBar: React.FC<GridHeatmapLegendBarProps> = ({
  theme,
  lang,
  stats,
  onTurnOffHeatmap,
}) => {
  return (
    <div
      className={`px-3 py-1.5 border-b flex items-center justify-between gap-2 flex-wrap text-[10px] shrink-0 ${
        theme === 'beige'
          ? 'bg-[#f8f1e5]/90 border-[#e6d0a7] text-[#5c4a37]'
          : theme === 'white'
          ? 'bg-white/95 border-slate-200 text-slate-700'
          : 'bg-black/25 border-white/10 text-zinc-200'
      }`}
    >
      <div className="flex items-center gap-2.5 flex-wrap">
        <span className="inline-flex items-center gap-1 font-black uppercase tracking-wider text-amber-400">
          <Flame className="w-3 h-3" />
          <span>{lang === 'ko' ? '지연시간 히트맵' : 'RTT Heatmap'}</span>
        </span>
        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
          <span className="w-2 h-2 rounded-xs bg-emerald-500 inline-block" />
          <span>&lt;15ms</span>
          <span className="opacity-65">({stats.fast})</span>
        </span>
        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
          <span className="w-2 h-2 rounded-xs bg-sky-500 inline-block" />
          <span>15–59ms</span>
          <span className="opacity-65">({stats.normal})</span>
        </span>
        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
          <span className="w-2 h-2 rounded-xs bg-amber-500 inline-block" />
          <span>60–149ms</span>
          <span className="opacity-65">({stats.elevated})</span>
        </span>
        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
          <span className="w-2 h-2 rounded-xs bg-rose-500 inline-block" />
          <span>{lang === 'ko' ? '150ms+ / 불안정' : '150ms+ / Unstable'}</span>
          <span className="opacity-65">({stats.critical})</span>
        </span>
        {stats.unknown > 0 && (
          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
            <span className="w-2 h-2 rounded-xs bg-slate-400 inline-block" />
            <span>{lang === 'ko' ? '미측정' : 'No RTT'}</span>
            <span className="opacity-65">({stats.unknown})</span>
          </span>
        )}
        {stats.unstable > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-400 font-bold font-mono tabular-nums text-[9px]">
            {lang === 'ko' ? `응답 누락 ${stats.unstable}대` : `${stats.unstable} flapping`}
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={onTurnOffHeatmap}
        className="px-2 py-0.5 rounded border border-current/20 opacity-75 hover:opacity-100 text-[9px] font-black uppercase tracking-wider cursor-pointer"
        title={lang === 'ko' ? '히트맵 끄기' : 'Turn off heatmap'}
      >
        {lang === 'ko' ? '끄기' : 'Off'}
      </button>
    </div>
  );
};
