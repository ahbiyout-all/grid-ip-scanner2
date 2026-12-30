import React from 'react';
import type { TopologyEdgeRelation, TopologyLinkOrigin, TopologyNode } from '../../types';
import { getTopologyNodeVisualRadius, resolveEdgePortRingPoints } from '../../services/topologyCanvasUtils';
import { getEdgeStrokeStyle, type Point2D, type TopologyLayoutMode } from '../../services/topologyLayoutEngine';
import type {
  TopologyEdgeHealthOverlay,
  TopologyEdgeTrafficInfo,
} from '../../services/snmpTrafficMonitor';
import {
  type TopologyEdgeHealthFilterPreset,
  type TopologyEdgeHealthStatus,
  matchesTopologyEdgeHealthFilter,
} from '../../services/topologyEdgeHealthFilter';
import type { TopologyFaultHighlightSet } from '../../services/topologySearchAndFaultUtils';

export interface RenderedTopologyEdge {
  key: string;
  p1: Point2D;
  p2: Point2D;
  fromIp: string;
  toIp: string;
  edgeId: string;
  relation: TopologyEdgeRelation;
  linkOrigin?: TopologyLinkOrigin;
  toLatencyMs?: number;
  label?: string;
}

export interface RenderedEdgeTelemetry {
  rawTraffic: TopologyEdgeTrafficInfo | null;
  rawHealth: TopologyEdgeHealthOverlay | null;
  isFaultPathEdge: boolean;
  faultEdgeSev: 'warning' | 'critical' | undefined;
  isSelectedEdge: boolean;
  isTraceEdge: boolean;
  isTargetActive: boolean;
  hasActiveLinkSignal: boolean;
  filterHealthStatus: TopologyEdgeHealthStatus;
}

interface TopologySvgEdgeLayerProps {
  renderedEdges: RenderedTopologyEdge[];
  rawEdgeTelemetryById: Map<string, RenderedEdgeTelemetry>;
  nodeByIp: Map<string, TopologyNode>;
  layoutMode: TopologyLayoutMode;
  theme: 'dark' | 'gray' | 'white' | 'beige';
  isLight: boolean;
  heatmapEnabled: boolean;
  trafficOverlayEnabled: boolean;
  healthOverlayEnabled: boolean;
  faultHighlightEnabled: boolean;
  edgeHealthFilter: TopologyEdgeHealthFilterPreset;
  focusedEdgeId: string | null;
  hoveredEdgeId: string | null;
  setHoveredEdgeId: (edgeId: string | null) => void;
  onSelectEdge: (edgeId: string) => void;
  traceEdgeIds: Set<string>;
  faultSet: TopologyFaultHighlightSet;
  highlightSet: { nodeIds: Set<string>; edgeIds: Set<string> } | null;
  normalizedQuery: string;
  matchedIpSet: Set<string>;
  prefersReducedMotion: boolean;
  inspectedNodeIp: string | null;
  selectedIp: string | null;
}

export const TopologySvgEdgeLayer: React.FC<TopologySvgEdgeLayerProps> = ({
  renderedEdges,
  rawEdgeTelemetryById,
  nodeByIp,
  layoutMode,
  theme,
  isLight,
  heatmapEnabled,
  trafficOverlayEnabled,
  healthOverlayEnabled,
  faultHighlightEnabled,
  edgeHealthFilter,
  focusedEdgeId,
  hoveredEdgeId,
  setHoveredEdgeId,
  onSelectEdge,
  traceEdgeIds,
  faultSet,
  highlightSet,
  normalizedQuery,
  matchedIpSet,
  prefersReducedMotion,
  inspectedNodeIp,
  selectedIp,
}) => {
  return (
    <>
      {renderedEdges.map((edge) => {
        const style = getEdgeStrokeStyle(
          edge.relation,
          isLight,
          edge.toLatencyMs,
          heatmapEnabled,
          edge.linkOrigin
        );
        const telemetry = rawEdgeTelemetryById.get(edge.edgeId);
        const rawTraffic = telemetry?.rawTraffic ?? null;
        const rawHealth = telemetry?.rawHealth ?? null;
        const filterHealthStatus = telemetry?.filterHealthStatus ?? 'idle';
        const matchesHealthFilter = matchesTopologyEdgeHealthFilter(
          filterHealthStatus,
          edgeHealthFilter
        );
        const isHealthFilterMatch = edgeHealthFilter !== 'all' && matchesHealthFilter;

        const edgeTraffic: TopologyEdgeTrafficInfo | null = trafficOverlayEnabled
          ? rawTraffic
          : null;
        const edgeHealth: TopologyEdgeHealthOverlay | null = healthOverlayEnabled
          ? rawHealth
          : null;

        const isSelectedEdge =
          telemetry?.isSelectedEdge ?? focusedEdgeId === edge.edgeId;
        const isHoveredEdge = hoveredEdgeId === edge.edgeId;
        const isTraceEdge =
          telemetry?.isTraceEdge ??
          (traceEdgeIds.has(edge.edgeId) || edge.relation === 'trace_hop');
        const isFaultPathEdge =
          telemetry?.isFaultPathEdge ?? faultSet.pathEdgeIds.has(edge.edgeId);
        const faultEdgeSev =
          telemetry?.faultEdgeSev ?? faultSet.edgeSeverityById.get(edge.edgeId);
        const inPath = highlightSet ? highlightSet.edgeIds.has(edge.edgeId) : false;
        const searchActive = Boolean(normalizedQuery);
        const inSearch =
          !searchActive ||
          matchedIpSet.has(edge.fromIp) ||
          matchedIpSet.has(edge.toIp);

        let opacity = isTraceEdge ? 0.98 : style.baseOpacity;
        if (faultHighlightEnabled && !highlightSet && !searchActive) {
          opacity = isFaultPathEdge || isSelectedEdge ? 1 : 0.14;
        } else if (highlightSet) {
          opacity =
            inPath || isSelectedEdge || (faultHighlightEnabled && isFaultPathEdge)
              ? 1
              : isTraceEdge
              ? 0.78
              : 0.14;
        } else if (searchActive) {
          opacity = inSearch ? 0.92 : 0.14;
        }

        if (edgeHealthFilter !== 'all') {
          if (!matchesHealthFilter) {
            if (!isSelectedEdge && !isHoveredEdge) {
              opacity = 0.08;
            }
          } else if (!searchActive && !highlightSet) {
            opacity = Math.max(opacity, 0.94);
          }
        }

        const visualHealth = isHealthFilterMatch ? rawHealth : edgeHealth;
        const visualTraffic = isHealthFilterMatch ? rawTraffic : edgeTraffic;
        const applyFaultVisuals =
          (faultHighlightEnabled || isHealthFilterMatch) && isFaultPathEdge;

        const healthColor =
          visualHealth?.severity === 'critical'
            ? '#f43f5e'
            : visualHealth?.severity === 'warn'
            ? '#f59e0b'
            : visualHealth?.poePowerMw && visualHealth.poePowerMw > 0
            ? '#eab308'
            : null;

        const trafficColor =
          visualTraffic?.level === 'critical'
            ? '#f43f5e'
            : visualTraffic?.level === 'warn'
            ? '#f59e0b'
            : visualTraffic
            ? '#10b981'
            : null;

        const effectiveStroke = isSelectedEdge
          ? '#38bdf8'
          : applyFaultVisuals
          ? faultEdgeSev === 'critical'
            ? '#f43f5e'
            : '#f59e0b'
          : healthColor || trafficColor || style.stroke;

        const baseEdgeWidth =
          visualHealth?.severity === 'critical' || visualTraffic?.level === 'critical'
            ? style.strokeWidth + 2
            : visualHealth?.severity === 'warn' || visualTraffic?.level === 'warn'
            ? style.strokeWidth + 1.1
            : visualTraffic || healthColor
            ? style.strokeWidth + 0.5
            : style.strokeWidth;

        let d: string;
        if (layoutMode === 'radial') {
          d = `M ${edge.p1.x} ${edge.p1.y} L ${edge.p2.x} ${edge.p2.y}`;
        } else {
          const midY = (edge.p1.y + edge.p2.y) / 2;
          d = `M ${edge.p1.x} ${edge.p1.y} C ${edge.p1.x} ${midY}, ${edge.p2.x} ${midY}, ${edge.p2.x} ${edge.p2.y}`;
        }

        const midLabelX = (edge.p1.x + edge.p2.x) / 2;
        const midLabelY = (edge.p1.y + edge.p2.y) / 2;
        const edgeTextParts = [
          heatmapEnabled && typeof edge.toLatencyMs === 'number' && edge.toLatencyMs >= 0
            ? `${edge.toLatencyMs}ms`
            : '',
          visualTraffic ? visualTraffic.labelCompact : '',
          visualHealth?.badgeText ? visualHealth.badgeText : '',
          edge.label || '',
        ].filter(Boolean);
        const composedEdgeLabel = edgeTextParts.join(' · ');

        const isCriticalEdge =
          (applyFaultVisuals && faultEdgeSev === 'critical') ||
          visualHealth?.severity === 'critical' ||
          visualTraffic?.level === 'critical';
        const isWarnEdge =
          !isCriticalEdge &&
          ((applyFaultVisuals && faultEdgeSev !== 'critical') ||
            visualHealth?.severity === 'warn' ||
            visualTraffic?.level === 'warn');
        const isPoeActiveEdge =
          !isCriticalEdge &&
          !isWarnEdge &&
          Boolean(visualHealth?.poePowerMw && visualHealth.poePowerMw > 0);
        const fromNode = nodeByIp.get(edge.fromIp);
        const toNode = nodeByIp.get(edge.toIp);
        const isTargetActive =
          telemetry?.isTargetActive ??
          (toNode?.isActive !== false && !toNode?.isTraceTimeout);
        const isActiveHealthyEdge =
          !isCriticalEdge &&
          !isWarnEdge &&
          !isPoeActiveEdge &&
          isTargetActive &&
          (telemetry?.hasActiveLinkSignal ??
            (Boolean(edgeTraffic) ||
              Boolean(toNode?.isActive) ||
              edge.relation === 'switch_to_switch' ||
              edge.linkOrigin === 'l2_lldp_passive' ||
              edge.linkOrigin === 'snmp_fdb' ||
              edge.linkOrigin === 'lldp_uplink' ||
              (typeof edge.toLatencyMs === 'number' && edge.toLatencyMs >= 0)));

        const linkHealthStatus:
          | 'critical'
          | 'warn'
          | 'poe'
          | 'trace'
          | 'healthy'
          | 'idle' = isHealthFilterMatch
          ? filterHealthStatus
          : isCriticalEdge
          ? 'critical'
          : isWarnEdge
          ? 'warn'
          : isPoeActiveEdge
          ? 'poe'
          : isSelectedEdge || isTraceEdge
          ? 'trace'
          : isActiveHealthyEdge
          ? 'healthy'
          : 'idle';

        const isVisiblyDimmed =
          (opacity < 0.25 || !matchesHealthFilter) && !isSelectedEdge && !isHoveredEdge;
        const glowColor =
          linkHealthStatus === 'critical'
            ? '#f43f5e'
            : linkHealthStatus === 'warn'
            ? '#f59e0b'
            : linkHealthStatus === 'poe'
            ? '#eab308'
            : linkHealthStatus === 'trace'
            ? '#38bdf8'
            : linkHealthStatus === 'healthy'
            ? isLight
              ? '#059669'
              : '#10b981'
            : null;
        const glowClass =
          linkHealthStatus === 'critical'
            ? 'topology-edge-glow-critical'
            : linkHealthStatus === 'warn'
            ? 'topology-edge-glow-warn'
            : linkHealthStatus === 'poe'
            ? 'topology-edge-glow-poe'
            : linkHealthStatus === 'trace'
            ? 'topology-edge-glow-trace'
            : linkHealthStatus === 'healthy'
            ? 'topology-edge-glow-healthy'
            : undefined;
        const flowClass =
          linkHealthStatus === 'critical'
            ? 'topology-edge-flow-critical'
            : linkHealthStatus === 'warn'
            ? 'topology-edge-flow-warn'
            : linkHealthStatus === 'poe'
            ? 'topology-edge-flow-poe'
            : linkHealthStatus === 'trace'
            ? 'topology-edge-flow-trace'
            : linkHealthStatus === 'healthy'
            ? 'topology-edge-flow-normal'
            : undefined;
        const flowDash =
          linkHealthStatus === 'critical'
            ? '8 12'
            : linkHealthStatus === 'warn'
            ? '6 19'
            : linkHealthStatus === 'poe'
            ? '5 20'
            : linkHealthStatus === 'trace'
            ? '6 14'
            : '4 16';

        const coreAnimClass =
          linkHealthStatus === 'critical'
            ? 'topology-edge-smooth topology-edge-core-critical'
            : linkHealthStatus === 'warn'
            ? 'topology-edge-smooth topology-edge-core-warn'
            : 'topology-edge-smooth';

        const endpointRingClass =
          linkHealthStatus === 'critical'
            ? 'topology-endpoint-ring-critical'
            : linkHealthStatus === 'warn'
            ? 'topology-endpoint-ring-warn'
            : linkHealthStatus === 'poe'
            ? 'topology-endpoint-ring-poe'
            : linkHealthStatus === 'trace'
            ? 'topology-endpoint-ring-trace'
            : linkHealthStatus === 'healthy'
            ? 'topology-endpoint-ring-healthy'
            : undefined;
        const endpointRingSecondaryClass =
          linkHealthStatus === 'critical'
            ? 'topology-endpoint-ring-secondary-critical'
            : linkHealthStatus === 'warn'
            ? 'topology-endpoint-ring-secondary-warn'
            : linkHealthStatus === 'poe'
            ? 'topology-endpoint-ring-secondary-poe'
            : linkHealthStatus === 'trace'
            ? 'topology-endpoint-ring-secondary-trace'
            : undefined;
        const endpointHaloClass =
          linkHealthStatus === 'critical'
            ? 'topology-endpoint-halo-critical'
            : linkHealthStatus === 'warn'
            ? 'topology-endpoint-halo-warn'
            : linkHealthStatus === 'poe'
            ? 'topology-endpoint-halo-poe'
            : linkHealthStatus === 'trace'
            ? 'topology-endpoint-halo-trace'
            : linkHealthStatus === 'healthy'
            ? 'topology-endpoint-halo-healthy'
            : undefined;
        const midRingClass =
          linkHealthStatus === 'critical'
            ? 'topology-mid-ring-critical'
            : linkHealthStatus === 'warn'
            ? 'topology-mid-ring-warn'
            : linkHealthStatus === 'poe'
            ? 'topology-mid-ring-poe'
            : linkHealthStatus === 'trace'
            ? 'topology-mid-ring-trace'
            : linkHealthStatus === 'healthy'
            ? 'topology-mid-ring-healthy'
            : undefined;
        const midHaloClass =
          linkHealthStatus === 'critical'
            ? 'topology-mid-halo-critical'
            : linkHealthStatus === 'warn'
            ? 'topology-mid-halo-warn'
            : linkHealthStatus === 'poe'
            ? 'topology-mid-halo-poe'
            : linkHealthStatus === 'trace'
            ? 'topology-mid-halo-trace'
            : linkHealthStatus === 'healthy'
            ? 'topology-mid-halo-healthy'
            : undefined;
        const orbGradientId =
          linkHealthStatus === 'critical'
            ? 'url(#topo-orb-critical)'
            : linkHealthStatus === 'warn'
            ? 'url(#topo-orb-warn)'
            : linkHealthStatus === 'poe'
            ? 'url(#topo-orb-poe)'
            : linkHealthStatus === 'trace'
            ? 'url(#topo-orb-trace)'
            : linkHealthStatus === 'healthy'
            ? 'url(#topo-orb-healthy)'
            : undefined;
        const pulseOrbDurationSec =
          linkHealthStatus === 'critical'
            ? 1.45
            : linkHealthStatus === 'warn'
            ? 2.2
            : linkHealthStatus === 'poe'
            ? 2.85
            : linkHealthStatus === 'trace'
            ? 2.5
            : 3.9;
        const particleStreamClass =
          linkHealthStatus === 'critical'
            ? 'topology-edge-particle-stream-critical'
            : linkHealthStatus === 'warn'
            ? 'topology-edge-particle-stream-warn'
            : linkHealthStatus === 'poe'
            ? 'topology-edge-particle-stream-poe'
            : linkHealthStatus === 'trace'
            ? 'topology-edge-particle-stream-trace'
            : linkHealthStatus === 'healthy'
            ? 'topology-edge-particle-stream-normal'
            : undefined;
        const particleBurstClass =
          linkHealthStatus === 'critical'
            ? 'topology-edge-particle-burst-critical'
            : linkHealthStatus === 'warn'
            ? 'topology-edge-particle-burst-warn'
            : linkHealthStatus === 'poe'
            ? 'topology-edge-particle-burst-poe'
            : linkHealthStatus === 'trace'
            ? 'topology-edge-particle-burst-trace'
            : linkHealthStatus === 'healthy'
            ? 'topology-edge-particle-burst-normal'
            : undefined;
        const baseCssFlowDur =
          linkHealthStatus === 'critical'
            ? 1.15
            : linkHealthStatus === 'warn'
            ? 2.0
            : linkHealthStatus === 'poe'
            ? 2.8
            : linkHealthStatus === 'trace'
            ? 2.4
            : 4.0;
        const baseCssParticleDur =
          linkHealthStatus === 'critical'
            ? 1.05
            : linkHealthStatus === 'warn'
            ? 1.75
            : linkHealthStatus === 'poe'
            ? 2.35
            : linkHealthStatus === 'trace'
            ? 2.0
            : 3.4;
        const baseCssBurstShimmerDur =
          linkHealthStatus === 'critical'
            ? 0.95
            : linkHealthStatus === 'warn'
            ? 1.45
            : linkHealthStatus === 'poe'
            ? 1.95
            : linkHealthStatus === 'trace'
            ? 1.7
            : 2.5;
        const scaledFlowDurSec = Math.max(0.45, baseCssFlowDur).toFixed(2);
        const scaledParticleDurSec = Math.max(0.4, baseCssParticleDur).toFixed(2);
        const scaledBurstShimmerSec = Math.max(0.45, baseCssBurstShimmerDur).toFixed(2);
        const effectiveOrbDurSec = Math.max(0.55, Number(pulseOrbDurationSec.toFixed(2)));
        const effectiveParticleGlowColor = glowColor;
        const effectiveEdgeAuraColor = glowColor;
        const effectiveFlowStrokeColor =
          linkHealthStatus === 'critical'
            ? '#ffe4e6'
            : linkHealthStatus === 'warn'
            ? '#fef3c7'
            : linkHealthStatus === 'poe'
            ? '#fef9c3'
            : linkHealthStatus === 'trace'
            ? '#e0f2fe'
            : isLight
            ? '#059669'
            : '#a7f3d0';
        const effectiveOrbGradientId = orbGradientId;
        const edgeSpeedStyle = {
          '--topo-flow-dur': `${scaledFlowDurSec}s`,
          '--topo-particle-dur': `${scaledParticleDurSec}s`,
          '--topo-burst-dur': `${scaledParticleDurSec}s`,
          '--topo-burst-shimmer-dur': `${scaledBurstShimmerSec}s`,
        } as React.CSSProperties;
        const pulseOrbRadius =
          linkHealthStatus === 'critical'
            ? 7.0
            : linkHealthStatus === 'warn'
            ? 6.2
            : linkHealthStatus === 'poe' || linkHealthStatus === 'trace'
            ? 5.6
            : 5.0;
        const edgeLength = Math.hypot(edge.p2.x - edge.p1.x, edge.p2.y - edge.p1.y);
        const isPriorityAnimatedEdge =
          linkHealthStatus !== 'healthy' ||
          isHealthFilterMatch ||
          isSelectedEdge ||
          isHoveredEdge ||
          inPath ||
          Boolean(visualTraffic) ||
          edge.relation === 'switch_to_switch' ||
          edge.linkOrigin === 'l2_lldp_passive' ||
          edge.linkOrigin === 'lldp_uplink';
        const allowLeafEffects =
          renderedEdges.length <= 160 || edgeHealthFilter !== 'all' || isPriorityAnimatedEdge;
        const fromRadius = getTopologyNodeVisualRadius(
          fromNode,
          inspectedNodeIp === edge.fromIp || selectedIp === edge.fromIp
        );
        const toRadius = getTopologyNodeVisualRadius(
          toNode,
          inspectedNodeIp === edge.toIp || selectedIp === edge.toIp
        );
        const portRingPoints =
          glowColor && endpointRingClass && endpointHaloClass && !isVisiblyDimmed && allowLeafEffects
            ? resolveEdgePortRingPoints(
                edge.p1,
                edge.p2,
                fromRadius,
                toRadius,
                layoutMode === 'radial'
              )
            : null;
        const showMidpointHealthRing =
          Boolean(glowColor && midRingClass && midHaloClass) &&
          !isVisiblyDimmed &&
          edgeLength >= 48 &&
          isPriorityAnimatedEdge;
        const showDualPulseOrbs =
          linkHealthStatus !== 'healthy' || isSelectedEdge || isHoveredEdge;

        return (
          <g
            key={edge.key}
            data-topology-edge="true"
            data-fault-edge={isFaultPathEdge ? faultEdgeSev : undefined}
            data-traffic-level={visualTraffic?.level}
            data-health-status={linkHealthStatus}
            data-health-filter-status={filterHealthStatus}
            data-health-filter-match={matchesHealthFilter ? 'true' : 'false'}
            style={edgeSpeedStyle}
            className="cursor-pointer"
            onPointerEnter={() => setHoveredEdgeId(edge.edgeId)}
            onPointerLeave={() => {
              if (hoveredEdgeId === edge.edgeId) setHoveredEdgeId(null);
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSelectEdge(edge.edgeId);
            }}
          >
            <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
            {effectiveEdgeAuraColor && !isVisiblyDimmed && (
              <>
                <path
                  d={d}
                  fill="none"
                  stroke={effectiveEdgeAuraColor}
                  strokeWidth={
                    linkHealthStatus === 'critical'
                      ? baseEdgeWidth + 11
                      : linkHealthStatus === 'warn'
                      ? baseEdgeWidth + 8.5
                      : linkHealthStatus === 'poe' || linkHealthStatus === 'trace'
                      ? baseEdgeWidth + 7.5
                      : baseEdgeWidth + 5.5
                  }
                  strokeLinecap="round"
                  opacity={
                    linkHealthStatus === 'healthy'
                      ? isLight
                        ? 0.14
                        : 0.18
                      : isLight
                      ? 0.22
                      : 0.28
                  }
                  className={`topology-edge-smooth ${glowClass ?? ''}`}
                  pointerEvents="none"
                />
                <path
                  d={d}
                  fill="none"
                  stroke={effectiveEdgeAuraColor}
                  strokeWidth={
                    linkHealthStatus === 'critical'
                      ? baseEdgeWidth + 5.5
                      : linkHealthStatus === 'warn'
                      ? baseEdgeWidth + 4.2
                      : linkHealthStatus === 'poe' || linkHealthStatus === 'trace'
                      ? baseEdgeWidth + 3.6
                      : baseEdgeWidth + 2.6
                  }
                  strokeLinecap="round"
                  opacity={
                    linkHealthStatus === 'healthy'
                      ? isLight
                        ? 0.24
                        : 0.32
                      : 0.48
                  }
                  className={`topology-edge-smooth ${glowClass ?? ''}`}
                  pointerEvents="none"
                />
              </>
            )}
            <path
              d={d}
              fill="none"
              stroke={effectiveStroke}
              strokeWidth={
                isSelectedEdge ||
                inPath ||
                isHoveredEdge ||
                isTraceEdge ||
                (faultHighlightEnabled && isFaultPathEdge)
                  ? baseEdgeWidth + 1.8
                  : baseEdgeWidth
              }
              strokeDasharray={style.dash}
              opacity={
                !matchesHealthFilter && !isSelectedEdge && !isHoveredEdge
                  ? 0.08
                  : isCriticalEdge || isWarnEdge
                  ? Math.max(opacity, 0.96)
                  : opacity
              }
              strokeLinecap="round"
              className={coreAnimClass}
            />
            {glowColor && flowClass && !isVisiblyDimmed && (
              <path
                d={d}
                pathLength={100}
                fill="none"
                stroke={effectiveFlowStrokeColor}
                strokeWidth={
                  linkHealthStatus === 'critical'
                    ? Math.max(2.3, baseEdgeWidth * 0.74)
                    : linkHealthStatus === 'warn' || linkHealthStatus === 'poe'
                    ? Math.max(1.9, baseEdgeWidth * 0.66)
                    : Math.max(1.35, baseEdgeWidth * 0.56)
                }
                strokeDasharray={flowDash}
                strokeLinecap="round"
                opacity={
                  linkHealthStatus === 'critical'
                    ? 0.95
                    : linkHealthStatus === 'warn'
                    ? 0.88
                    : linkHealthStatus === 'poe' || linkHealthStatus === 'trace'
                    ? 0.84
                    : isLight
                    ? 0.52
                    : 0.64
                }
                className={`topology-edge-smooth ${flowClass}`}
                pointerEvents="none"
              />
            )}
            {glowColor && particleStreamClass && !isVisiblyDimmed && (
              <>
                {particleBurstClass && (
                  <>
                    <path
                      d={d}
                      pathLength={100}
                      fill="none"
                      stroke={effectiveParticleGlowColor || glowColor}
                      strokeWidth={
                        linkHealthStatus === 'critical'
                          ? baseEdgeWidth + 3.6
                          : linkHealthStatus === 'warn' || linkHealthStatus === 'poe'
                          ? baseEdgeWidth + 2.8
                          : baseEdgeWidth + 2.1
                      }
                      strokeDasharray="0.1 0.9 0.14 0.96 0.16 17.74"
                      strokeDashoffset={12.75}
                      strokeLinecap="round"
                      opacity={linkHealthStatus === 'healthy' ? (isLight ? 0.5 : 0.65) : 0.84}
                      className={`topology-edge-smooth ${particleBurstClass}`}
                      data-topology-particle-burst="halo"
                      pointerEvents="none"
                    />
                    <path
                      d={d}
                      pathLength={100}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={
                        linkHealthStatus === 'critical'
                          ? 1.85
                          : linkHealthStatus === 'warn' || linkHealthStatus === 'poe'
                          ? 1.55
                          : 1.25
                      }
                      strokeDasharray="0.1 0.9 0.14 0.96 0.16 17.74"
                      strokeDashoffset={12.75}
                      strokeLinecap="round"
                      opacity={linkHealthStatus === 'healthy' ? (isLight ? 0.58 : 0.76) : 0.88}
                      className={`topology-edge-smooth ${particleBurstClass}`}
                      data-topology-particle-burst="core"
                      pointerEvents="none"
                    />
                  </>
                )}
                <path
                  d={d}
                  pathLength={100}
                  fill="none"
                  stroke={effectiveParticleGlowColor || glowColor}
                  strokeWidth={
                    linkHealthStatus === 'critical'
                      ? baseEdgeWidth + 5.6
                      : linkHealthStatus === 'warn'
                      ? baseEdgeWidth + 4.8
                      : linkHealthStatus === 'poe' || linkHealthStatus === 'trace'
                      ? baseEdgeWidth + 4.2
                      : baseEdgeWidth + 3.4
                  }
                  strokeDasharray="0.18 19.82"
                  strokeDashoffset={10}
                  strokeLinecap="round"
                  opacity={linkHealthStatus === 'healthy' ? (isLight ? 0.52 : 0.68) : 0.85}
                  className={`topology-edge-smooth ${particleStreamClass}`}
                  pointerEvents="none"
                />
                <path
                  d={d}
                  pathLength={100}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={
                    linkHealthStatus === 'critical'
                      ? 2.8
                      : linkHealthStatus === 'warn' || linkHealthStatus === 'poe'
                      ? 2.4
                      : 2.0
                  }
                  strokeDasharray="0.18 19.82"
                  strokeDashoffset={10}
                  strokeLinecap="round"
                  opacity={linkHealthStatus === 'healthy' ? (isLight ? 0.72 : 0.88) : 0.96}
                  className={`topology-edge-smooth ${particleStreamClass}`}
                  pointerEvents="none"
                />
              </>
            )}
            {effectiveParticleGlowColor &&
              effectiveOrbGradientId &&
              !isVisiblyDimmed &&
              !prefersReducedMotion &&
              allowLeafEffects &&
              (() => {
                const wake1Lag = 0.08;
                const wake2Lag = 0.16;
                const wake3Lag = 0.24;
                const wake1Begin = `${-Math.max(0.03, effectiveOrbDurSec - wake1Lag).toFixed(2)}s`;
                const wake2Begin = `${-Math.max(0.03, effectiveOrbDurSec - wake2Lag).toFixed(2)}s`;
                const wake3Begin = `${-Math.max(0.03, effectiveOrbDurSec - wake3Lag).toFixed(2)}s`;
                const burstCycleDur = Math.max(
                  0.45,
                  Number((effectiveOrbDurSec * 0.42).toFixed(2))
                );
                const dualBegin = (effectiveOrbDurSec / 2).toFixed(2);
                const dualWake1Begin = `${-Math.max(0.03, effectiveOrbDurSec / 2 - wake1Lag).toFixed(2)}s`;
                return (
                  <g
                    key="orb-default"
                    pointerEvents="none"
                    data-svg-pulse-orb={linkHealthStatus}
                    className="topology-edge-particle-cluster"
                  >
                    <circle
                      r={Math.max(1.1, pulseOrbRadius * 0.31)}
                      fill={effectiveOrbGradientId}
                    >
                      <animateMotion
                        dur={`${effectiveOrbDurSec}s`}
                        begin={wake3Begin}
                        repeatCount="indefinite"
                        calcMode="spline"
                        keyPoints="0;1"
                        keyTimes="0;1"
                        keySplines="0.37 0 0.63 1"
                        path={d}
                      />
                      <animate
                        attributeName="opacity"
                        values="0;0.3;0.3;0"
                        keyTimes="0;0.18;0.8;1"
                        dur={`${effectiveOrbDurSec}s`}
                        begin={wake3Begin}
                        repeatCount="indefinite"
                      />
                    </circle>
                    <circle
                      r={Math.max(1.5, pulseOrbRadius * 0.45)}
                      fill={effectiveOrbGradientId}
                    >
                      <animateMotion
                        dur={`${effectiveOrbDurSec}s`}
                        begin={wake2Begin}
                        repeatCount="indefinite"
                        calcMode="spline"
                        keyPoints="0;1"
                        keyTimes="0;1"
                        keySplines="0.37 0 0.63 1"
                        path={d}
                      />
                      <animate
                        attributeName="opacity"
                        values="0;0.48;0.48;0"
                        keyTimes="0;0.16;0.82;1"
                        dur={`${effectiveOrbDurSec}s`}
                        begin={wake2Begin}
                        repeatCount="indefinite"
                      />
                    </circle>
                    <circle
                      r={pulseOrbRadius * 0.7}
                      fill="none"
                      stroke={effectiveParticleGlowColor}
                      strokeWidth={linkHealthStatus === 'critical' ? 1.7 : 1.3}
                      data-svg-trailing-burst-ring={linkHealthStatus}
                    >
                      <animateMotion
                        dur={`${effectiveOrbDurSec}s`}
                        begin={wake1Begin}
                        repeatCount="indefinite"
                        calcMode="spline"
                        keyPoints="0;1"
                        keyTimes="0;1"
                        keySplines="0.37 0 0.63 1"
                        path={d}
                      />
                      <animate
                        attributeName="r"
                        values={`${(pulseOrbRadius * 0.52).toFixed(2)};${(pulseOrbRadius * 1.85).toFixed(2)}`}
                        dur={`${burstCycleDur}s`}
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.82;0.24;0"
                        keyTimes="0;0.55;1"
                        dur={`${burstCycleDur}s`}
                        repeatCount="indefinite"
                      />
                    </circle>
                    <circle
                      r={Math.max(2.1, pulseOrbRadius * 0.68)}
                      fill={effectiveOrbGradientId}
                      filter="url(#topo-pulse-orb-glow)"
                    >
                      <animateMotion
                        dur={`${effectiveOrbDurSec}s`}
                        begin={wake1Begin}
                        repeatCount="indefinite"
                        calcMode="spline"
                        keyPoints="0;1"
                        keyTimes="0;1"
                        keySplines="0.37 0 0.63 1"
                        path={d}
                      />
                      <animate
                        attributeName="opacity"
                        values="0;0.72;0.72;0"
                        keyTimes="0;0.15;0.83;1"
                        dur={`${effectiveOrbDurSec}s`}
                        begin={wake1Begin}
                        repeatCount="indefinite"
                      />
                    </circle>
                    <circle
                      r={pulseOrbRadius}
                      fill={effectiveOrbGradientId}
                      filter="url(#topo-pulse-orb-glow)"
                    >
                      <animateMotion
                        dur={`${effectiveOrbDurSec}s`}
                        repeatCount="indefinite"
                        calcMode="spline"
                        keyPoints="0;1"
                        keyTimes="0;1"
                        keySplines="0.37 0 0.63 1"
                        path={d}
                      />
                      <animate
                        attributeName="r"
                        values={`${(pulseOrbRadius * 0.88).toFixed(2)};${(pulseOrbRadius * 1.18).toFixed(2)};${(pulseOrbRadius * 0.88).toFixed(2)}`}
                        dur={`${Math.max(0.5, effectiveOrbDurSec * 0.5).toFixed(2)}s`}
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0;0.98;0.98;0"
                        keyTimes="0;0.12;0.86;1"
                        dur={`${effectiveOrbDurSec}s`}
                        repeatCount="indefinite"
                      />
                    </circle>
                    <circle r={Math.max(1.45, pulseOrbRadius * 0.36)} fill="#ffffff">
                      <animateMotion
                        dur={`${effectiveOrbDurSec}s`}
                        repeatCount="indefinite"
                        calcMode="spline"
                        keyPoints="0;1"
                        keyTimes="0;1"
                        keySplines="0.37 0 0.63 1"
                        path={d}
                      />
                      <animate
                        attributeName="opacity"
                        values="0;0.96;0.96;0"
                        keyTimes="0;0.12;0.86;1"
                        dur={`${effectiveOrbDurSec}s`}
                        repeatCount="indefinite"
                      />
                    </circle>
                    {showDualPulseOrbs && (
                      <>
                        <circle
                          r={Math.max(1.9, pulseOrbRadius * 0.6)}
                          fill={effectiveOrbGradientId}
                          filter="url(#topo-pulse-orb-glow)"
                        >
                          <animateMotion
                            dur={`${effectiveOrbDurSec}s`}
                            begin={dualWake1Begin}
                            repeatCount="indefinite"
                            calcMode="spline"
                            keyPoints="0;1"
                            keyTimes="0;1"
                            keySplines="0.37 0 0.63 1"
                            path={d}
                          />
                          <animate
                            attributeName="opacity"
                            values="0;0.64;0.64;0"
                            keyTimes="0;0.15;0.83;1"
                            dur={`${effectiveOrbDurSec}s`}
                            begin={dualWake1Begin}
                            repeatCount="indefinite"
                          />
                        </circle>
                        <circle
                          r={pulseOrbRadius * 0.92}
                          fill={effectiveOrbGradientId}
                          filter="url(#topo-pulse-orb-glow)"
                        >
                          <animateMotion
                            dur={`${effectiveOrbDurSec}s`}
                            begin={`${dualBegin}s`}
                            repeatCount="indefinite"
                            calcMode="spline"
                            keyPoints="0;1"
                            keyTimes="0;1"
                            keySplines="0.37 0 0.63 1"
                            path={d}
                          />
                          <animate
                            attributeName="opacity"
                            values="0;0.94;0.94;0"
                            keyTimes="0;0.12;0.86;1"
                            dur={`${effectiveOrbDurSec}s`}
                            begin={`${dualBegin}s`}
                            repeatCount="indefinite"
                          />
                        </circle>
                        <circle r={Math.max(1.25, pulseOrbRadius * 0.32)} fill="#ffffff">
                          <animateMotion
                            dur={`${effectiveOrbDurSec}s`}
                            begin={`${dualBegin}s`}
                            repeatCount="indefinite"
                            calcMode="spline"
                            keyPoints="0;1"
                            keyTimes="0;1"
                            keySplines="0.37 0 0.63 1"
                            path={d}
                          />
                          <animate
                            attributeName="opacity"
                            values="0;0.92;0.92;0"
                            keyTimes="0;0.12;0.86;1"
                            dur={`${effectiveOrbDurSec}s`}
                            begin={`${dualBegin}s`}
                            repeatCount="indefinite"
                          />
                        </circle>
                      </>
                    )}
                  </g>
                );
              })()}
            {showMidpointHealthRing && glowColor && midRingClass && midHaloClass && (
              <g
                transform={`translate(${midLabelX}, ${midLabelY})`}
                pointerEvents="none"
                data-midpoint-health-ring={linkHealthStatus}
              >
                <circle
                  cx={0}
                  cy={0}
                  r={linkHealthStatus === 'critical' ? 6.2 : linkHealthStatus === 'warn' ? 5.4 : 4.6}
                  fill="none"
                  stroke={glowColor}
                  strokeWidth={linkHealthStatus === 'critical' ? 2 : 1.5}
                  opacity={isLight ? 0.52 : 0.76}
                  filter="url(#topo-ring-glow)"
                  className={midHaloClass}
                />
                <circle
                  cx={0}
                  cy={0}
                  r={linkHealthStatus === 'critical' ? 5.2 : 4.4}
                  fill="none"
                  stroke={glowColor}
                  strokeWidth={linkHealthStatus === 'critical' ? 1.7 : 1.3}
                  className={midRingClass}
                />
                <circle
                  cx={0}
                  cy={0}
                  r={linkHealthStatus === 'critical' ? 2.8 : 2.3}
                  fill={glowColor}
                  filter="url(#topo-ring-glow)"
                />
                <circle
                  cx={0}
                  cy={0}
                  r={linkHealthStatus === 'critical' ? 1.15 : 0.9}
                  fill="#ffffff"
                  opacity={0.92}
                />
              </g>
            )}
            {portRingPoints && glowColor && endpointRingClass && endpointHaloClass && (
              <g pointerEvents="none" data-endpoint-health-rings={linkHealthStatus}>
                {portRingPoints.map((pt, idx) => {
                  const baseR =
                    linkHealthStatus === 'critical'
                      ? 5.0
                      : linkHealthStatus === 'warn'
                      ? 4.4
                      : linkHealthStatus === 'poe' || linkHealthStatus === 'trace'
                      ? 4.0
                      : 3.4;
                  const isHealthy = linkHealthStatus === 'healthy';
                  return (
                    <g key={idx} transform={`translate(${pt.x}, ${pt.y})`}>
                      <circle
                        cx={0}
                        cy={0}
                        r={baseR + 0.7}
                        fill="none"
                        stroke={glowColor}
                        strokeWidth={
                          linkHealthStatus === 'critical'
                            ? 2.0
                            : isHealthy
                            ? 1.35
                            : 1.65
                        }
                        opacity={isHealthy ? (isLight ? 0.42 : 0.62) : isLight ? 0.68 : 0.86}
                        filter="url(#topo-ring-glow)"
                        className={endpointHaloClass}
                      />
                      <circle
                        cx={0}
                        cy={0}
                        r={baseR}
                        fill="none"
                        stroke={glowColor}
                        strokeWidth={
                          linkHealthStatus === 'critical'
                            ? 1.85
                            : isHealthy
                            ? 1.15
                            : 1.45
                        }
                        className={endpointRingClass}
                      />
                      {endpointRingSecondaryClass && (
                        <circle
                          cx={0}
                          cy={0}
                          r={baseR}
                          fill="none"
                          stroke={glowColor}
                          strokeWidth={linkHealthStatus === 'critical' ? 1.35 : 1.1}
                          className={endpointRingSecondaryClass}
                        />
                      )}
                      <circle
                        cx={0}
                        cy={0}
                        r={isHealthy ? 1.9 : linkHealthStatus === 'critical' ? 2.5 : 2.2}
                        fill={glowColor}
                        filter="url(#topo-ring-glow)"
                      />
                      <circle
                        cx={0}
                        cy={0}
                        r={isHealthy ? 0.75 : 0.95}
                        fill="#ffffff"
                        opacity={isHealthy ? 0.76 : 0.94}
                      />
                    </g>
                  );
                })}
              </g>
            )}
            {(inPath ||
              isSelectedEdge ||
              isTraceEdge ||
              isHealthFilterMatch ||
              Boolean(visualTraffic) ||
              Boolean(visualHealth?.badgeText) ||
              edge.relation === 'switch_to_switch' ||
              edge.linkOrigin === 'unmanaged_hub' ||
              edge.linkOrigin === 'l2_lldp_passive') &&
              composedEdgeLabel && (
                <text
                  x={midLabelX}
                  y={showMidpointHealthRing ? midLabelY - 9 : midLabelY - 4}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontFamily="var(--font-mono, 'JetBrains Mono', Consolas, 'Malgun Gothic', monospace)"
                  fontWeight="700"
                  className={
                    isCriticalEdge
                      ? 'topology-edge-label-critical'
                      : isWarnEdge
                      ? 'topology-edge-label-warn'
                      : undefined
                  }
                  fill={
                    isCriticalEdge
                      ? '#f43f5e'
                      : isWarnEdge
                      ? '#f59e0b'
                      : isPoeActiveEdge
                      ? isLight
                        ? '#a16207'
                        : '#facc15'
                      : theme === 'beige'
                      ? '#2c1b0b'
                      : isLight
                      ? '#0f172a'
                      : '#f8fafc'
                  }
                  paintOrder="stroke"
                  stroke={
                    theme === 'beige'
                      ? '#f6efe2'
                      : isLight
                      ? '#f8fafc'
                      : theme === 'gray'
                      ? '#09090b'
                      : '#070d19'
                  }
                  strokeWidth={3.5}
                  strokeLinejoin="round"
                  opacity={
                    inPath ||
                    isSelectedEdge ||
                    isTraceEdge ||
                    isHealthFilterMatch ||
                    visualTraffic ||
                    visualHealth
                      ? 1
                      : 0.94
                  }
                  pointerEvents="none"
                >
                  {composedEdgeLabel}
                </text>
              )}
          </g>
        );
      })}
    </>
  );
};
