import React from 'react';
import {
  Activity,
  Bookmark,
  Copy,
  Download,
  GitFork,
  LocateFixed,
  Lock,
  Map as MapIcon,
  Maximize2,
  Move,
  Pause,
  Play,
  Power,
  RotateCcw,
  SkipBack,
  SkipForward,
  Terminal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  BatchQueueActionType,
  NetworkConfig,
  ResolvedFeatureGates,
  TopologyNode,
} from '../../types';
import type { TopologyComputedLayout, TopologyLayoutMode } from '../../services/topologyLayoutEngine';
import type { CameraState } from '../../services/topologyCanvasUtils';
import type {
  ReplayLiveComparison,
  TopologyReplayBookmark,
  TopologyReplayFrame,
} from '../../services/topologyTimelineReplay';
import { copyTextToClipboard } from '../../services/clipboard';
import type { UnmanagedHubModalPreset } from '../UnmanagedHubModal';
import type { RenderedTopologyEdge } from './TopologySvgEdgeLayer';

interface TopologyBottomLeftControlsProps {
  showMinimap: boolean;
  showLegend: boolean;
  setShowLegend: React.Dispatch<React.SetStateAction<boolean>>;
  floatingSurfaceCls: string;
  mutedCls: string;
  heatmapEnabled: boolean;
  isKo: boolean;
  camera: CameraState;
  zoomPct: number;
  applyZoomAt: (nextZoom: number, anchorX?: number, anchorY?: number) => void;
  fitToScreen: () => void;
  hasCustomPositions: boolean;
  onResetCustomPositions: () => void;
}

export const TopologyBottomLeftControls: React.FC<TopologyBottomLeftControlsProps> = ({
  showMinimap,
  showLegend,
  setShowLegend,
  floatingSurfaceCls,
  mutedCls,
  heatmapEnabled,
  isKo,
  camera,
  zoomPct,
  applyZoomAt,
  fitToScreen,
  hasCustomPositions,
  onResetCustomPositions,
}) => (
  <div
    data-topology-ui="true"
    className={`absolute left-3 z-20 flex flex-col items-start gap-2 transition-all ${
      showMinimap ? 'bottom-[170px] sm:bottom-3' : 'bottom-3'
    }`}
  >
    {showLegend && (
      <div
        className={`p-3 rounded-lg border shadow-lg backdrop-blur-md text-[10.5px] space-y-1.5 max-w-[290px] ${floatingSurfaceCls}`}
      >
        <div className="font-bold">
          {heatmapEnabled
            ? isKo
              ? 'RTT 지연시간 히트맵 범례'
              : 'RTT Latency Heatmap Legend'
            : isKo
            ? '토폴로지 범례'
            : 'Topology Legend'}
        </div>
        {heatmapEnabled ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono tabular-nums">
            <span className="text-emerald-500">━ &lt;15ms {isKo ? '쾌적' : 'Fast'}</span>
            <span className="text-sky-500">━ 15–59ms {isKo ? '보통' : 'Normal'}</span>
            <span className="text-amber-500">━ 60–149ms {isKo ? '지연' : 'Slow'}</span>
            <span className="text-rose-500">━ 150ms+ {isKo ? '병목' : 'High'}</span>
          </div>
        ) : (
          <div className={`grid grid-cols-2 gap-x-3 gap-y-1 font-mono ${mutedCls}`}>
            <span>⬡ Gateway (L3)</span>
            <span className="text-cyan-500">▢ Switch / LLDP</span>
            <span className="text-amber-500">⏢ Dummy Hub</span>
            <span className="text-sky-500">◎ This PC (Host)</span>
            <span className="text-indigo-400">◌ Host ↔ VM</span>
            <span className="text-emerald-500">━ L3 / Uplink</span>
            <span className="text-rose-500">━ Conflict</span>
            <span className="text-purple-400">━ Intruder</span>
          </div>
        )}
        <div className={`text-[10px] pt-1 border-t border-current/10 space-y-0.5 ${mutedCls}`}>
          <div>
            {isKo
              ? '클릭: 인스펙터 · 더블클릭: 상세 프로필 · 선 클릭: 링크 정보'
              : 'Click: Inspector · Double-click: Profile · Click link: Hop info'}
          </div>
          <div className="font-mono">
            {isKo
              ? '단축키: 방향키 이동 · / 검색 · H 장애경로 · F 맞춤 · R RTT · Esc 닫기'
              : 'Keys: Arrows Move · / Search · H Fault Path · F Fit · R RTT · Esc'}
          </div>
        </div>
      </div>
    )}

    <div
      className={`flex items-center gap-1 p-1 rounded-lg border shadow-md backdrop-blur-md ${floatingSurfaceCls}`}
    >
      <button
        type="button"
        onClick={() => applyZoomAt(camera.zoom / 1.18)}
        className="p-2 md:p-1.5 rounded hover:bg-current/10 cursor-pointer"
        title={isKo ? '축소' : 'Zoom Out'}
      >
        <ZoomOut className="w-4 h-4 md:w-3.5 md:h-3.5" />
      </button>
      <span className="text-[11px] font-mono tabular-nums font-bold px-1.5 min-w-[44px] text-center">
        {zoomPct}%
      </span>
      <button
        type="button"
        onClick={() => applyZoomAt(camera.zoom * 1.18)}
        className="p-2 md:p-1.5 rounded hover:bg-current/10 cursor-pointer"
        title={isKo ? '확대' : 'Zoom In'}
      >
        <ZoomIn className="w-4 h-4 md:w-3.5 md:h-3.5" />
      </button>
      <span className="w-px h-4 bg-current opacity-15" aria-hidden="true" />
      <button
        type="button"
        onClick={fitToScreen}
        className="px-2 py-1.5 md:py-1 rounded hover:bg-current/10 cursor-pointer text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
        title={isKo ? '전체 화면 맞춤' : 'Fit to Screen'}
      >
        <Maximize2 className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{isKo ? '맞춤' : 'Fit'}</span>
      </button>
      {hasCustomPositions && (
        <button
          type="button"
          onClick={onResetCustomPositions}
          className="px-2 py-1.5 md:py-1 rounded hover:bg-amber-500/15 text-amber-500 cursor-pointer text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
          title={isKo ? '수동 이동한 노드 위치 초기화' : 'Reset custom node positions'}
        >
          <Move className="w-3.5 h-3.5" />
          <RotateCcw className="w-3 h-3" />
        </button>
      )}
      <span className="w-px h-4 bg-current opacity-15" aria-hidden="true" />
      <button
        type="button"
        onClick={() => setShowLegend((v) => !v)}
        className={`px-2 py-1.5 md:py-1 rounded cursor-pointer text-[11px] font-bold whitespace-nowrap ${
          showLegend ? 'bg-sky-600 text-white' : 'hover:bg-current/10'
        }`}
      >
        {isKo ? '범례' : 'Key'}
      </button>
    </div>
  </div>
);

interface TopologyMinimapOverlayProps {
  showMinimap: boolean;
  setShowMinimap: (v: boolean) => void;
  floatingSurfaceCls: string;
  isKo: boolean;
  isLight: boolean;
  zoomPct: number;
  fitToScreen: () => void;
  minimapRef: React.RefObject<HTMLDivElement | null>;
  minimapSvgRef: React.RefObject<SVGSVGElement | null>;
  minimapTransform: {
    worldMinX: number;
    worldMinY: number;
    miniW: number;
    miniH: number;
    scale: number;
    offsetX: number;
    offsetY: number;
  };
  minimapViewWindow: { x: number; y: number; w: number; h: number };
  minimapMaskId: string;
  camera: CameraState;
  applyZoomAt: (nextZoom: number, anchorX?: number, anchorY?: number) => void;
  minimapDragRef: React.MutableRefObject<
    | {
        mode: 'window';
        startClientX: number;
        startClientY: number;
        origPanX: number;
        origPanY: number;
        scale: number;
        zoom: number;
      }
    | { mode: 'jump' }
    | null
  >;
  jumpCameraToMinimapClientPos: (clientX: number, clientY: number) => void;
  applyMinimapDragMove: (clientX: number, clientY: number) => void;
  isMinimapDragging: boolean;
  setIsMinimapDragging: (v: boolean) => void;
  layoutMode: TopologyLayoutMode;
  layout: TopologyComputedLayout;
  renderedEdges: RenderedTopologyEdge[];
  filteredNodes: TopologyNode[];
  effectiveBatchIps: Set<string>;
  matchedIpSet: Set<string>;
  inspectedNodeIp: string | null;
  traceNodeIds: Set<string>;
  resetViewToCenter: () => void;
  isExportingMinimap: boolean;
  onDownloadMinimap: () => void;
}

export const TopologyMinimapOverlay: React.FC<TopologyMinimapOverlayProps> = ({
  showMinimap,
  setShowMinimap,
  floatingSurfaceCls,
  isKo,
  isLight,
  zoomPct,
  fitToScreen,
  minimapRef,
  minimapSvgRef,
  minimapTransform,
  minimapViewWindow,
  minimapMaskId,
  camera,
  applyZoomAt,
  minimapDragRef,
  jumpCameraToMinimapClientPos,
  applyMinimapDragMove,
  isMinimapDragging,
  setIsMinimapDragging,
  layoutMode,
  layout,
  renderedEdges,
  filteredNodes,
  effectiveBatchIps,
  matchedIpSet,
  inspectedNodeIp,
  traceNodeIds,
  resetViewToCenter,
  isExportingMinimap,
  onDownloadMinimap,
}) => (
  <div
    data-topology-ui="true"
    className="absolute bottom-3 right-3 z-20 flex flex-col items-end gap-1.5"
  >
    {showMinimap ? (
      <div className={`p-1.5 rounded-lg border shadow-lg backdrop-blur-md ${floatingSurfaceCls}`}>
        <div className="flex items-center justify-between gap-1.5 px-1 pb-1 text-[10px] font-mono">
          <div className="flex items-center gap-1 min-w-0">
            <MapIcon className="w-3 h-3 text-sky-500 shrink-0" />
            <span className="font-bold opacity-85 truncate">{isKo ? '미니맵' : 'Minimap'}</span>
            <span className="opacity-55 tabular-nums shrink-0">{zoomPct}%</span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={fitToScreen}
              className="px-1.5 py-0.5 rounded opacity-70 hover:opacity-100 hover:bg-current/10 cursor-pointer text-[9.5px] font-semibold whitespace-nowrap transition-colors"
              title={isKo ? '전체 맞춤' : 'Fit Graph'}
            >
              Fit
            </button>
            <button
              type="button"
              onClick={() => setShowMinimap(false)}
              className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
              title={isKo ? '미니맵 닫기' : 'Hide minimap'}
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
        <div
          ref={minimapRef}
          onDoubleClick={(e) => {
            e.stopPropagation();
            fitToScreen();
          }}
          onWheel={(e) => {
            e.stopPropagation();
            const factor = e.deltaY < 0 ? 1.12 : 0.89;
            applyZoomAt(camera.zoom * factor);
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            const el = minimapRef.current;
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;

            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Window-level pointer listeners handle fallback automatically
            }

            const hitPad = 4;
            const insideWindow =
              mx >= minimapViewWindow.x - hitPad &&
              mx <= minimapViewWindow.x + minimapViewWindow.w + hitPad &&
              my >= minimapViewWindow.y - hitPad &&
              my <= minimapViewWindow.y + minimapViewWindow.h + hitPad;

            if (insideWindow) {
              minimapDragRef.current = {
                mode: 'window',
                startClientX: e.clientX,
                startClientY: e.clientY,
                origPanX: camera.panX,
                origPanY: camera.panY,
                scale: minimapTransform.scale,
                zoom: camera.zoom,
              };
            } else {
              minimapDragRef.current = { mode: 'jump' };
              jumpCameraToMinimapClientPos(e.clientX, e.clientY);
            }
            setIsMinimapDragging(true);
          }}
          onPointerMove={(e) => {
            if (!minimapDragRef.current) return;
            e.stopPropagation();
            applyMinimapDragMove(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            minimapDragRef.current = null;
            setIsMinimapDragging(false);
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
          }}
          onPointerCancel={(e) => {
            minimapDragRef.current = null;
            setIsMinimapDragging(false);
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
          }}
          className={`relative w-52 h-24 sm:w-56 sm:h-28 rounded border overflow-hidden select-none touch-none ${
            isMinimapDragging ? 'cursor-grabbing' : 'cursor-crosshair'
          } ${isLight ? 'bg-slate-100 border-slate-300' : 'bg-slate-950 border-slate-800'}`}
        >
          <svg
            ref={minimapSvgRef}
            width={minimapTransform.miniW}
            height={minimapTransform.miniH}
            viewBox={`0 0 ${minimapTransform.miniW} ${minimapTransform.miniH}`}
            className="w-full h-full block"
          >
            <defs>
              <mask id={minimapMaskId}>
                <rect
                  x={0}
                  y={0}
                  width={minimapTransform.miniW}
                  height={minimapTransform.miniH}
                  fill="#ffffff"
                />
                <rect
                  x={minimapViewWindow.x}
                  y={minimapViewWindow.y}
                  width={minimapViewWindow.w}
                  height={minimapViewWindow.h}
                  rx={2}
                  fill="#000000"
                />
              </mask>
            </defs>

            <g
              transform={`translate(${minimapTransform.offsetX}, ${minimapTransform.offsetY}) scale(${minimapTransform.scale}) translate(${-minimapTransform.worldMinX}, ${-minimapTransform.worldMinY})`}
              pointerEvents="none"
            >
              {layoutMode === 'radial' && layout.radialCenter && layout.radialRingRadii && (
                <g>
                  {layout.radialRingRadii.map((r, i) => (
                    <circle
                      key={`mini-ring-${i}`}
                      cx={layout.radialCenter!.x}
                      cy={layout.radialCenter!.y}
                      r={r}
                      fill="none"
                      stroke={isLight ? '#cbd5e1' : '#1e293b'}
                      strokeWidth={1 / minimapTransform.scale}
                    />
                  ))}
                </g>
              )}

              {layoutMode === 'cluster' &&
                layout.clusters.map((c) => (
                  <rect
                    key={`mini-c-${c.id}`}
                    x={c.x}
                    y={c.y}
                    width={c.width}
                    height={c.height}
                    rx={8}
                    fill={isLight ? 'rgba(255,255,255,0.6)' : 'rgba(15,23,42,0.7)'}
                    stroke={
                      c.threatCount > 0 ? '#f43f5e' : isLight ? '#94a3b8' : '#334155'
                    }
                    strokeWidth={1 / minimapTransform.scale}
                  />
                ))}

              {renderedEdges.length <= 800 &&
                renderedEdges.map((edge) => (
                  <line
                    key={`mini-e-${edge.key}`}
                    x1={edge.p1.x}
                    y1={edge.p1.y}
                    x2={edge.p2.x}
                    y2={edge.p2.y}
                    stroke={isLight ? '#cbd5e1' : '#1e293b'}
                    strokeWidth={0.8 / minimapTransform.scale}
                    opacity={0.7}
                  />
                ))}

              {filteredNodes.map((n) => {
                if (layout.hiddenNodeIps.has(n.ip)) return null;
                const pt = layout.posMap.get(n.ip);
                if (!pt) return null;
                let fill = '#38bdf8';
                let rPx = 2.1;
                if (effectiveBatchIps.has(n.ip)) {
                  fill = '#f59e0b';
                  rPx = 3.2;
                } else if (n.tier === 'gateway') {
                  fill = '#10b981';
                  rPx = 3.4;
                } else if (n.riskState === 'conflict') {
                  fill = '#f43f5e';
                  rPx = 3.0;
                } else if (n.riskState === 'intruder') {
                  fill = '#a855f7';
                  rPx = 3.0;
                } else if (n.isUnmanagedHub) {
                  fill = '#f59e0b';
                  rPx = 2.8;
                } else if (n.isSwitch) {
                  fill = '#06b6d4';
                  rPx = 2.8;
                } else if (n.isHost) {
                  fill = '#0ea5e9';
                  rPx = 2.8;
                } else if (
                  matchedIpSet.has(n.ip) ||
                  inspectedNodeIp === n.ip ||
                  traceNodeIds.has(n.ip)
                ) {
                  fill = '#f59e0b';
                  rPx = 3.0;
                }
                return (
                  <circle
                    key={`mini-${n.ip}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={rPx / minimapTransform.scale}
                    fill={fill}
                  />
                );
              })}
            </g>

            <rect
              x={0}
              y={0}
              width={minimapTransform.miniW}
              height={minimapTransform.miniH}
              fill={isLight ? 'rgba(15,23,42,0.16)' : 'rgba(2,6,23,0.52)'}
              mask={`url(#${minimapMaskId})`}
              pointerEvents="none"
            />

            <rect
              data-testid="minimap-view-window"
              x={minimapViewWindow.x}
              y={minimapViewWindow.y}
              width={minimapViewWindow.w}
              height={minimapViewWindow.h}
              rx={2}
              fill={isMinimapDragging ? 'rgba(56,189,248,0.20)' : 'rgba(56,189,248,0.09)'}
              stroke="#38bdf8"
              strokeWidth={isMinimapDragging ? 2.1 : 1.6}
              className={isMinimapDragging ? 'cursor-grabbing' : 'cursor-grab'}
              onPointerDown={(e) => {
                e.stopPropagation();
                try {
                  minimapRef.current?.setPointerCapture(e.pointerId);
                } catch {
                  // Window-level pointer listeners handle fallback automatically
                }
                minimapDragRef.current = {
                  mode: 'window',
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origPanX: camera.panX,
                  origPanY: camera.panY,
                  scale: minimapTransform.scale,
                  zoom: camera.zoom,
                };
                setIsMinimapDragging(true);
              }}
            />
          </svg>
        </div>
        <div className="pt-1 flex items-center gap-1">
          <button
            type="button"
            onClick={resetViewToCenter}
            className="px-2 py-1 rounded border border-current/15 hover:border-sky-500/60 hover:bg-sky-500/10 text-[10px] font-mono font-bold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors shrink-0"
            title={isKo ? '중앙 초기화' : 'Reset Center'}
          >
            <LocateFixed className="w-3 h-3 shrink-0 text-sky-500" />
            <span>{isKo ? '중앙 초기화' : 'Reset Center'}</span>
          </button>
          <button
            type="button"
            disabled={isExportingMinimap}
            onClick={onDownloadMinimap}
            className="flex-1 px-2 py-1 rounded border border-current/15 hover:border-sky-500/60 hover:bg-sky-500/10 text-[10px] font-mono font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
            title={isKo ? '미니맵 PNG 다운로드' : 'Download Minimap'}
          >
            <Download className="w-3 h-3 shrink-0 text-sky-500" />
            <span>{isExportingMinimap ? '...' : isKo ? 'PNG 저장' : 'Save PNG'}</span>
          </button>
        </div>
      </div>
    ) : (
      <button
        type="button"
        onClick={() => setShowMinimap(true)}
        className={`p-2 rounded-lg border shadow-md backdrop-blur-md cursor-pointer flex items-center gap-1.5 text-[11px] font-bold ${floatingSurfaceCls}`}
        title={isKo ? '미니맵 열기' : 'Show Minimap'}
      >
        <MapIcon className="w-4 h-4 md:w-3.5 md:h-3.5 text-sky-500" />
        <span className="hidden sm:inline">{isKo ? '미니맵' : 'Minimap'}</span>
      </button>
    )}
  </div>
);

interface TopologyMultiSelectBarProps {
  visible: boolean;
  floatingSurfaceCls: string;
  isKo: boolean;
  sortedBatchIps: string[];
  batchOnlineCount: number;
  batchWolEligibleCount: number;
  flashFeedback: (msg: string) => void;
  featureGates: ResolvedFeatureGates;
  config: NetworkConfig;
  onRequirePro: (
    featureId: 'topologySecurityPro' | 'snmpL2Mapping' | 'batchOpsQueue',
    context?: string
  ) => void;
  onTriggerBatchAction?: (ips: string[], action: BatchQueueActionType) => void;
  onOpenUnmanagedHubFinder: (preset?: UnmanagedHubModalPreset) => void;
  resolvedGatewayIp?: string;
  onClearSelection: () => void;
}

export const TopologyMultiSelectBar: React.FC<TopologyMultiSelectBarProps> = ({
  visible,
  floatingSurfaceCls,
  isKo,
  sortedBatchIps,
  batchOnlineCount,
  batchWolEligibleCount,
  flashFeedback,
  featureGates,
  config,
  onRequirePro,
  onTriggerBatchAction,
  onOpenUnmanagedHubFinder,
  resolvedGatewayIp,
  onClearSelection,
}) => {
  if (!visible) return null;

  return (
    <div
      data-topology-ui="true"
      className={`absolute bottom-14 lg:bottom-3 left-1/2 -translate-x-1/2 z-30 px-3 py-1.5 rounded-xl border shadow-2xl backdrop-blur-md flex items-center gap-2 flex-wrap max-w-[94%] ${floatingSurfaceCls}`}
    >
      <span className="font-mono tabular-nums text-[11px] font-bold px-1 whitespace-nowrap">
        {isKo
          ? `선택 ${sortedBatchIps.length}대 · 온라인 ${batchOnlineCount} · WoL ${batchWolEligibleCount}`
          : `${sortedBatchIps.length} selected · ${batchOnlineCount} online · ${batchWolEligibleCount} WoL`}
      </span>
      <span className="w-px h-4 bg-current opacity-15" aria-hidden="true" />
      <button
        type="button"
        onClick={() => {
          const payload = sortedBatchIps.join('\n');
          void copyTextToClipboard(payload).then((ok) => {
            flashFeedback(
              ok
                ? isKo
                  ? `${sortedBatchIps.length}개 IP 복사됨`
                  : `Copied ${sortedBatchIps.length} IPs`
                : isKo
                ? '클립보드 복사에 실패했습니다.'
                : 'Failed to copy to clipboard.'
            );
          });
        }}
        className="px-2 py-1 rounded-md border border-current/20 hover:bg-current/10 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
      >
        <Copy className="w-3.5 h-3.5 shrink-0" />
        <span>{isKo ? 'IP 복사' : 'Copy IPs'}</span>
      </button>
      <button
        type="button"
        onClick={() => {
          if (!featureGates.batchOpsQueue) {
            onRequirePro('batchOpsQueue', `${config.subnet}.0/24`);
            return;
          }
          onTriggerBatchAction?.(sortedBatchIps, 'batch_wol');
        }}
        className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
      >
        {featureGates.batchOpsQueue ? (
          <Power className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Lock className="w-3 h-3 shrink-0" />
        )}
        <span>{isKo ? '일괄 WoL' : 'Batch WoL'}</span>
      </button>
      <button
        type="button"
        onClick={() => {
          if (!featureGates.batchOpsQueue) {
            onRequirePro('batchOpsQueue', `${config.subnet}.0/24`);
            return;
          }
          onTriggerBatchAction?.(sortedBatchIps, 'batch_ping');
        }}
        className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
      >
        {featureGates.batchOpsQueue ? (
          <Activity className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Lock className="w-3 h-3 shrink-0" />
        )}
        <span>{isKo ? '일괄 Ping' : 'Batch Ping'}</span>
      </button>
      <button
        type="button"
        onClick={() => {
          if (!featureGates.batchOpsQueue) {
            onRequirePro('batchOpsQueue', `${config.subnet}.0/24`);
            return;
          }
          onTriggerBatchAction?.(sortedBatchIps, 'batch_remote_probe');
        }}
        className="px-2.5 py-1 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
      >
        {featureGates.batchOpsQueue ? (
          <Terminal className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Lock className="w-3 h-3 shrink-0" />
        )}
        <span>{isKo ? '원격 프로브' : 'Port Probe'}</span>
      </button>
      <button
        type="button"
        onClick={() =>
          onOpenUnmanagedHubFinder({
            preselectChildIps: sortedBatchIps,
            defaultParentIp: resolvedGatewayIp,
          })
        }
        className="px-2.5 py-1 rounded-md border border-amber-500/45 text-amber-500 hover:bg-amber-500/15 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
      >
        <GitFork className="w-3.5 h-3.5 shrink-0" />
        <span>{isKo ? '허브에 묶기' : 'Insert Hub'}</span>
      </button>
      <button
        type="button"
        onClick={onClearSelection}
        className="px-2 py-1 rounded-md border border-current/15 hover:bg-current/10 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
      >
        {isKo ? '선택 해제' : 'Clear'}
      </button>
    </div>
  );
};

interface TopologyReplayScrubberProps {
  replayOpen: boolean;
  setReplayOpen: (v: boolean) => void;
  floatingSurfaceCls: string;
  isKo: boolean;
  replayFrames: TopologyReplayFrame[];
  replayIndex: number;
  setReplayIndex: React.Dispatch<React.SetStateAction<number>>;
  replayPlaying: boolean;
  setReplayPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  activeReplayFrame: TopologyReplayFrame | null;
  replayComparison: ReplayLiveComparison;
  replayBookmarks: TopologyReplayBookmark[];
  onToggleReplayBookmark: () => void;
  onExportReplayCsv: () => void;
  onExportPng: () => void;
  isExportingPng: boolean;
}

export const TopologyReplayScrubber: React.FC<TopologyReplayScrubberProps> = ({
  replayOpen,
  setReplayOpen,
  floatingSurfaceCls,
  isKo,
  replayFrames,
  replayIndex,
  setReplayIndex,
  replayPlaying,
  setReplayPlaying,
  activeReplayFrame,
  replayComparison,
  replayBookmarks,
  onToggleReplayBookmark,
  onExportReplayCsv,
  onExportPng,
  isExportingPng,
}) => {
  if (!replayOpen) return null;

  return (
    <div
      data-testid="topology-replay-bar"
      className={`absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(94%,740px)] px-3 py-2 rounded-xl border shadow-2xl backdrop-blur-md flex flex-col gap-1.5 text-[11px] font-mono ${floatingSurfaceCls}`}
    >
      {replayFrames.length === 0 ? (
        <div className="flex items-center justify-between gap-3">
          <span className="opacity-80">
            {isKo
              ? '재생할 폴링 기반 스냅샷 기록이 아직 없습니다. SNMP 폴링 또는 스냅샷 캡처 후 참고용으로 비교하세요.'
              : 'No polling-based reference snapshots recorded yet. Run SNMP polling or capture snapshots first.'}
          </span>
          <button
            type="button"
            onClick={() => setReplayOpen(false)}
            className="p-1 rounded border border-current/20 hover:opacity-100 opacity-75 cursor-pointer"
            aria-label={isKo ? '닫기' : 'Close'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex((i) => Math.max(0, (i < 0 ? replayFrames.length - 1 : i) - 1));
                }}
                className="p-1 rounded border border-current/20 hover:opacity-100 opacity-85 cursor-pointer"
                aria-label={isKo ? '이전 시점' : 'Previous frame'}
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!replayPlaying && replayIndex >= replayFrames.length - 1) {
                    setReplayIndex(0);
                  }
                  setReplayPlaying((p) => !p);
                }}
                className="px-2 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                {replayPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{replayPlaying ? (isKo ? '일시정지' : 'Pause') : isKo ? '재생' : 'Play'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex((i) => Math.min(replayFrames.length - 1, (i < 0 ? 0 : i) + 1));
                }}
                className="p-1 rounded border border-current/20 hover:opacity-100 opacity-85 cursor-pointer"
                aria-label={isKo ? '다음 시점' : 'Next frame'}
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <span className="font-bold tabular-nums ml-1">
                {activeReplayFrame ? activeReplayFrame.label : isKo ? '현재(LIVE)' : 'LIVE'}
              </span>
              {activeReplayFrame && (
                <span
                  className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${
                    activeReplayFrame.severity === 'critical'
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                      : activeReplayFrame.severity === 'warn'
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                      : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                  }`}
                >
                  {activeReplayFrame.severity.toUpperCase()}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {activeReplayFrame && (
                <span className="text-[10px] tabular-nums opacity-85">
                  {isKo
                    ? `현재 대비: 악화 ${replayComparison.degradedSwitchCount} · 개선 ${replayComparison.improvedSwitchCount} · 변화 ${replayComparison.changedSwitchCount}`
                    : `vs Live: ↓${replayComparison.degradedSwitchCount} ↑${replayComparison.improvedSwitchCount} Δ${replayComparison.changedSwitchCount}`}
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex(-1);
                }}
                className="px-2 py-0.5 rounded border border-current/20 text-[10px] font-semibold hover:opacity-100 opacity-85 cursor-pointer"
              >
                {isKo ? '현재로 복귀' : 'Back to Live'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayOpen(false);
                }}
                className="p-0.5 rounded border border-current/20 hover:opacity-100 opacity-75 cursor-pointer"
                aria-label={isKo ? '닫기' : 'Close'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {activeReplayFrame && (
              <button
                type="button"
                data-testid="topology-replay-bookmark-btn"
                onClick={onToggleReplayBookmark}
                className={`px-2 py-0.5 rounded border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  replayBookmarks.some((b) => b.frameId === activeReplayFrame.id)
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                    : 'border-current/20 hover:opacity-100 opacity-85'
                }`}
              >
                <Bookmark className="w-3 h-3" />
                <span>
                  {replayBookmarks.some((b) => b.frameId === activeReplayFrame.id)
                    ? isKo
                      ? '북마크 해제'
                      : 'Unbookmark'
                    : isKo
                    ? '북마크'
                    : 'Bookmark'}
                </span>
              </button>
            )}
            <button
              type="button"
              data-testid="topology-replay-csv-btn"
              onClick={onExportReplayCsv}
              className="px-2 py-0.5 rounded border border-current/20 text-[10px] font-semibold inline-flex items-center gap-1 hover:opacity-100 opacity-85 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              data-testid="topology-replay-png-btn"
              onClick={() => void onExportPng()}
              disabled={isExportingPng}
              className="px-2 py-0.5 rounded border border-current/20 text-[10px] font-semibold inline-flex items-center gap-1 hover:opacity-100 opacity-85 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3 h-3" />
              <span>PNG</span>
            </button>
            {replayBookmarks.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto max-w-[340px]">
                {replayBookmarks.map((bm) => {
                  const targetIdx = replayFrames.findIndex((f) => f.id === bm.frameId);
                  const isCurrent = activeReplayFrame?.id === bm.frameId;
                  return (
                    <button
                      key={bm.id}
                      type="button"
                      disabled={targetIdx < 0}
                      onClick={() => {
                        if (targetIdx < 0) return;
                        setReplayPlaying(false);
                        setReplayIndex(targetIdx);
                      }}
                      className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-35 ${
                        isCurrent
                          ? 'bg-amber-500/30 border-amber-400 text-amber-200'
                          : bm.severity === 'critical'
                          ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                          : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                      }`}
                      title={bm.note || bm.label}
                    >
                      ★ {bm.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={Math.max(0, replayFrames.length - 1)}
              value={
                replayIndex < 0
                  ? replayFrames.length - 1
                  : Math.min(replayIndex, replayFrames.length - 1)
              }
              onChange={(e) => {
                setReplayPlaying(false);
                setReplayIndex(Number(e.target.value));
              }}
              className="flex-1 accent-violet-500 cursor-pointer"
              aria-label={isKo ? '타임라인 시점 슬라이더' : 'Timeline frame scrubber'}
            />
            <span className="text-[10px] tabular-nums opacity-80 shrink-0">
              {activeReplayFrame
                ? `Rx ${activeReplayFrame.totalRxMbps.toFixed(1)}M · Tx ${activeReplayFrame.totalTxMbps.toFixed(1)}M · CRC ${activeReplayFrame.totalFcsErrors} · Flap ${activeReplayFrame.totalFlaps} · MAC ${activeReplayFrame.totalMacMoves}`
                : `${replayFrames.length} frames`}
            </span>
          </div>
        </>
      )}
    </div>
  );
};
