import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BoxSelect,
  Cable,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc,
  Download,
  Filter,
  GitFork,
  Layers,
  LayoutGrid,
  Lock,
  Maximize2,
  Minimize2,
  RefreshCw,
  Route,
  Save,
  Search,
  SlidersHorizontal,
  Stethoscope,
  X,
  Zap,
} from 'lucide-react';
import {
  BatchQueueActionType,
  DeviceAlias,
  L2NeighborProbeResponse,
  LocalAttachmentInfo,
  NativeUnmanagedHubProbeResult,
  NetworkConfig,
  RemoteActionType,
  ResolvedFeatureGates,
  ScanResult,
  SnmpL2MappingResult,
  TopologyGraphPayload,
  TopologyLinkOrigin,
  TopologyNode,
  TopologyTraceResult,
  UnmanagedHubPlacement,
} from '../types';
import { ConflictInfo } from '../services/conflictDetector';
import {
  buildClientTopologyGraph,
  detectSubnetGatewayIp,
  mergeNativeTopologyOverlay,
  mergeTracerouteOverlay,
} from '../services/topologyGraphBuilder';
import {
  discoverUnmanagedHubCandidates,
  loadAllUnmanagedHubPlacements,
  probeBackendUnmanagedHubs,
  removeUnmanagedHubPlacement,
  saveUnmanagedHubPlacements,
  upsertUnmanagedHubPlacement,
} from '../services/unmanagedHubDiscovery';
import { fetchNativeTopologyMap } from '../services/nativeModulesService';
import { executeRemoteAction } from '../services/remoteActionService';
import {
  type CameraState,
  MAX_ZOOM,
  MIN_ZOOM,
} from '../services/topologyCanvasUtils';
import {
  buildStandaloneTopologySvg,
  buildTopologyExportCsv,
  buildTopologyExportJson,
  computeDefaultCollapsedParents,
  computeTopologyFilterSubset,
  computeTopologyLayout,
  computeUplinkHighlightSet,
  exportMinimapAsPng,
  exportTopologyAsCsv,
  exportTopologyAsJson,
  exportTopologyAsPng,
  exportTopologyAsSvg,
  getLatencyHeatStyle,
  Point2D,
  TopologyFilterMode,
  TopologyLayoutMode,
  traceRootPath,
} from '../services/topologyLayoutEngine';
import {
  DEFAULT_TELEMETRY_THRESHOLDS,
  DeviceLatencySample,
  TelemetryWarningThresholds,
} from '../services/deviceTelemetryUtils';
import {
  buildTopologySearchMatches,
  computeFaultPathHighlightSet,
  computeTopologyKeyboardMove,
  TopologySearchMatch,
} from '../services/topologySearchAndFaultUtils';
import {
  loadPersistedTopologyLayouts,
  PersistedTopologyLayouts,
  savePersistedTopologyLayouts,
} from '../services/topologyLayoutStore';
import {
  applyLiveHopProbesToTrace,
  probeTopologyHopsLive,
  runLiveTopologyTraceroute,
} from '../services/topologyTracerouteService';
import { TopologyInspectorPanel } from './TopologyInspectorPanel';
import {
  TopologyL2CaptureBanner,
  TopologyMobileOverflowSheet,
} from './topology/TopologyMobileAndCaptureBar';
import {
  type RenderedEdgeTelemetry,
  type RenderedTopologyEdge,
  TopologySvgEdgeLayer,
} from './topology/TopologySvgEdgeLayer';
import {
  TopologyBottomLeftControls,
  TopologyMinimapOverlay,
  TopologyMultiSelectBar,
  TopologyReplayScrubber,
} from './topology/TopologyFloatingOverlays';
import type { UnmanagedHubModalPreset } from './UnmanagedHubModal';

const UnmanagedHubModal = React.lazy(() =>
  import('./UnmanagedHubModal').then((m) => ({ default: m.UnmanagedHubModal }))
);
const FieldDiagnosticsModal = React.lazy(() =>
  import('./FieldDiagnosticsModal').then((m) => ({ default: m.FieldDiagnosticsModal }))
);
import {
  DEFAULT_SNMP_BANDWIDTH_THRESHOLDS,
  SnmpBandwidthThresholds,
  SnmpPortTrafficRate,
} from '../services/snmpPollScheduler';
import {
  SnmpLinkFlapEvent,
  SnmpMacMoveEvent,
  SnmpPortErrorRate,
  collectAvailableTopologyVlans,
  collectTopologyVlanCounts,
  computeTopologyVlanFilterSubset,
  resolveTopologyEdgeHealthOverlay,
  resolveTopologyEdgeTraffic,
  type SnmpBandwidthBreachEvent,
  type SnmpPortHealthEvent,
} from '../services/snmpTrafficMonitor';
import type { SnmpDeviceHistoryRecord } from '../services/snmpHistoryStore';
import {
  type QuarantineMap,
  isHostQuarantined,
  loadQuarantineMap,
  pruneExpiredQuarantineRecords,
  saveQuarantineMap,
  subscribeQuarantineUpdated,
  syncQuarantineFromBackend,
  toggleQuarantineTag,
} from '../services/incidentResponseService';
import {
  buildTopologyReplayFrames,
  compareReplayFrameToLive,
  exportReplayTimelineCsv,
  loadReplayBookmarks,
  saveReplayBookmarks,
  toggleReplayBookmark,
  type TopologyReplayBookmark,
} from '../services/topologyTimelineReplay';
import { computeNetworkSecurityScore } from '../services/securityScoreService';
import {
  TOPOLOGY_EDGE_HEALTH_FILTER_PRESETS,
  type TopologyEdgeHealthCounts,
  type TopologyEdgeHealthFilterPreset,
  type TopologyEdgeHealthStatus,
  classifyTopologyEdgeHealthStatus,
  loadTopologyEdgeHealthFilter,
  matchesTopologyEdgeHealthFilter,
  saveTopologyEdgeHealthFilter,
} from '../services/topologyEdgeHealthFilter';

interface TopologyMapViewProps {
  config: NetworkConfig;
  results: Record<string, ScanResult>;
  detectedConflicts: Map<string, ConflictInfo>;
  detectedIntruders: Array<{ ip: string; device?: any }>;
  softTrustedDevices: Array<{ ip: string; similarityScore?: number }>;
  aliases: Record<string, DeviceAlias>;
  localIpInfo?: { ip: string; subnet: string } | null;
  vlanTag?: string;
  explicitGatewayIp?: string;
  selectedIp: string | null;
  onSelectIp: (ip: string) => void;
  onRemoteAction?: (ip: string, action: RemoteActionType, port?: number) => Promise<void> | void;
  onStartScan: () => void;
  onRequirePro: (
    featureId: 'topologySecurityPro' | 'snmpL2Mapping' | 'batchOpsQueue',
    context?: string
  ) => void;
  snmpL2Map?: SnmpL2MappingResult | null;
  localMacs?: string[];
  localAttachment?: LocalAttachmentInfo | null;
  l2Probe?: L2NeighborProbeResponse | null;
  isProbingL2?: boolean;
  l2FocusRemainingSec?: number;
  onProbeL2Neighbors?: (live?: boolean, showFeedback?: boolean, durationMs?: number) => Promise<void> | void;
  isAdmin?: boolean;
  isElevating?: boolean;
  onElevateAdmin?: () => void;
  isAutoPollingSnmp?: boolean;
  autoSnmpDiscovery?: boolean;
  onToggleAutoSnmpDiscovery?: (enabled: boolean) => void;
  onOpenSnmpConfig?: (targetIp?: string) => void;
  onOpenHubPanel?: (switchIp?: string, portName?: string) => void;
  onRefreshHub?: (switchIp: string) => void;
  isRefreshingHub?: boolean;
  featureGates: ResolvedFeatureGates;
  isScanning: boolean;
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
  selectedBatchIps?: Set<string>;
  onToggleBatchIp?: (ip: string) => void;
  onSetBatchIps?: (ips: Set<string>) => void;
  onTriggerBatchAction?: (ips: string[], action: BatchQueueActionType) => void;
  activeTrace?: TopologyTraceResult | null;
  onTraceChange?: (trace: TopologyTraceResult | null) => void;
  initialFilterMode?: TopologyFilterMode;
  filterSyncSignal?: number;
  telemetryByIp?: Record<string, DeviceLatencySample[]>;
  telemetryThresholds?: TelemetryWarningThresholds;
  portTrafficRates?: Record<string, SnmpPortTrafficRate>;
  bwThresholds?: SnmpBandwidthThresholds;
  portErrorRates?: Record<string, SnmpPortErrorRate>;
  linkFlapLogs?: SnmpLinkFlapEvent[];
  macMoveLogs?: SnmpMacMoveEvent[];
  deviceHistory?: SnmpDeviceHistoryRecord[];
  bwBreachLogs?: SnmpBandwidthBreachEvent[];
  portErrorLogs?: SnmpPortHealthEvent[];
  onCaptureHistorySnapshot?: (switchIp?: string) => void;
  onRecheckHighRiskPorts?: (ips?: string[]) => Promise<unknown> | void;
}


type EdgeFilterMode = TopologyFilterMode;

type FocusedEntity =
  | { kind: 'node'; ip: string }
  | { kind: 'edge'; edgeId: string }
  | null;

export const TopologyMapView: React.FC<TopologyMapViewProps> = ({
  config,
  results,
  detectedConflicts,
  detectedIntruders,
  softTrustedDevices,
  aliases,
  localIpInfo,
  vlanTag,
  explicitGatewayIp,
  selectedIp,
  onSelectIp,
  onRemoteAction,
  onStartScan,
  onRequirePro,
  snmpL2Map,
  localMacs,
  localAttachment,
  l2Probe,
  isProbingL2 = false,
  l2FocusRemainingSec = 0,
  onProbeL2Neighbors,
  isAdmin = true,
  isElevating = false,
  onElevateAdmin,
  isAutoPollingSnmp = false,
  onOpenSnmpConfig,
  onOpenHubPanel,
  onRefreshHub,
  isRefreshingHub = false,
  featureGates,
  isScanning,
  theme,
  lang,
  selectedBatchIps,
  onToggleBatchIp,
  onSetBatchIps,
  onTriggerBatchAction,
  activeTrace,
  onTraceChange,
  initialFilterMode,
  filterSyncSignal,
  telemetryByIp,
  telemetryThresholds = DEFAULT_TELEMETRY_THRESHOLDS,
  portTrafficRates,
  bwThresholds = DEFAULT_SNMP_BANDWIDTH_THRESHOLDS,
  portErrorRates,
  linkFlapLogs = [],
  macMoveLogs = [],
  deviceHistory = [],
  bwBreachLogs = [],
  portErrorLogs = [],
  onCaptureHistorySnapshot,
  onRecheckHighRiskPorts,
}) => {
  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';
  const rawReactId = useId();
  const minimapMaskId = `topology-minimap-scrim-${rawReactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setPrefersReducedMotion(event.matches);
    setPrefersReducedMotion(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  // Core topology modes & filters
  const [layoutMode, setLayoutMode] = useState<TopologyLayoutMode>('hierarchical');
  const [filterMode, setFilterMode] = useState<EdgeFilterMode>(initialFilterMode || 'all');
  const [vlanFilter, setVlanFilter] = useState<number | 'all'>('all');
  const [heatmapEnabled, setHeatmapEnabled] = useState<boolean>(false);
  const [trafficOverlayEnabled, setTrafficOverlayEnabled] = useState<boolean>(false);
  const [healthOverlayEnabled, setHealthOverlayEnabled] = useState<boolean>(false);
  const [faultHighlightEnabled, setFaultHighlightEnabled] = useState<boolean>(false);
  const [edgeHealthFilter, setEdgeHealthFilter] = useState<TopologyEdgeHealthFilterPreset>(() =>
    loadTopologyEdgeHealthFilter()
  );
  const handleSelectEdgeHealthFilter = useCallback((preset: TopologyEdgeHealthFilterPreset) => {
    setEdgeHealthFilter((prev) => {
      const next = preset === 'all' ? 'all' : prev === preset ? 'all' : preset;
      saveTopologyEdgeHealthFilter(next);
      return next;
    });
  }, []);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchDropdownOpen, setSearchDropdownOpen] = useState<boolean>(false);
  const [focusedMatchIdx, setFocusedMatchIdx] = useState<number>(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [quarantineMap, setQuarantineMap] = useState<QuarantineMap>(() => loadQuarantineMap());
  const [replayOpen, setReplayOpen] = useState<boolean>(false);
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false);
  const [replayIndex, setReplayIndex] = useState<number>(-1);
  const [replayBookmarks, setReplayBookmarks] = useState<TopologyReplayBookmark[]>(() => loadReplayBookmarks());

  useEffect(() => {
    void syncQuarantineFromBackend().then((synced) => {
      if (synced) setQuarantineMap(synced);
    });
    const unsub = subscribeQuarantineUpdated((next) => setQuarantineMap(next));
    const pruneTimer = window.setInterval(() => {
      setQuarantineMap((prev) => {
        const { nextMap, prunedCount } = pruneExpiredQuarantineRecords(prev);
        if (prunedCount > 0) {
          return saveQuarantineMap(nextMap, { syncBackend: true });
        }
        return prev;
      });
    }, 30_000);
    return () => {
      unsub();
      window.clearInterval(pruneTimer);
    };
  }, []);

  const replayFrames = useMemo(
    () =>
      buildTopologyReplayFrames({
        deviceHistory,
        bwBreachLogs,
        portErrorLogs,
        linkFlapLogs,
        macMoveLogs,
        maxFrames: 60,
      }),
    [deviceHistory, bwBreachLogs, portErrorLogs, linkFlapLogs, macMoveLogs]
  );

  const activeReplayFrame =
    replayOpen && replayIndex >= 0 && replayIndex < replayFrames.length
      ? replayFrames[replayIndex]
      : null;

  const replayComparison = useMemo(
    () =>
      compareReplayFrameToLive({
        frame: activeReplayFrame,
        snmpL2Map,
        portTrafficRates,
        portErrorRates,
        linkFlapLogs,
        macMoveLogs,
      }),
    [activeReplayFrame, snmpL2Map, portTrafficRates, portErrorRates, linkFlapLogs, macMoveLogs]
  );

  const securityScore = useMemo(
    () =>
      computeNetworkSecurityScore({
        results,
        snmpL2Map,
        portErrorRates,
        linkFlapLogs,
        macMoveLogs,
        quarantineMap,
      }),
    [results, snmpL2Map, portErrorRates, linkFlapLogs, macMoveLogs, quarantineMap]
  );

  useEffect(() => {
    if (!replayOpen || !replayPlaying || replayFrames.length === 0) return;
    const timer = window.setInterval(() => {
      setReplayIndex((prev) => {
        if (prev < 0) return 0;
        if (prev + 1 >= replayFrames.length) {
          setReplayPlaying(false);
          return replayFrames.length - 1;
        }
        return prev + 1;
      });
    }, 1400);
    return () => window.clearInterval(timer);
  }, [replayOpen, replayPlaying, replayFrames.length]);

  const handleToggleQuarantine = useCallback(
    (target: { kind: 'host' | 'port'; ip: string; portName?: string; reason?: string }) => {
      const res = toggleQuarantineTag(quarantineMap, {
        ...target,
        source: 'manual',
      });
      setQuarantineMap(saveQuarantineMap(res.nextMap, { syncBackend: true }));
      const label = target.portName ? `${target.ip} (${target.portName})` : target.ip;
      flashFeedback(
        res.quarantined
          ? isKo ? `${label} 감시 태그 지정 (실제 차단 없음)` : `Added watch tag for ${label} (monitoring only)`
          : isKo ? `${label} 감시 태그 해제` : `Removed watch tag from ${label}`
      );
    },
    [isKo, quarantineMap]
  );

  const handleToggleReplayBookmark = useCallback(() => {
    if (!activeReplayFrame) return;
    const { nextBookmarks, added } = toggleReplayBookmark(replayBookmarks, activeReplayFrame);
    setReplayBookmarks(saveReplayBookmarks(nextBookmarks));
    flashFeedback(
      added
        ? isKo ? `장애 시점 북마크 저장 (${activeReplayFrame.label})` : `Bookmarked ${activeReplayFrame.label}`
        : isKo ? `북마크 해제 (${activeReplayFrame.label})` : `Removed bookmark ${activeReplayFrame.label}`
    );
  }, [activeReplayFrame, isKo, replayBookmarks]);

  const handleExportReplayCsv = useCallback(() => {
    if (replayFrames.length === 0) return;
    const csv = exportReplayTimelineCsv(replayFrames, replayBookmarks);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `topology_replay_${(config.subnet || 'network').replace(/[^0-9a-zA-Z._-]/g, '_')}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    flashFeedback(isKo ? '타임라인 CSV 저장됨' : 'Replay CSV saved');
  }, [config.subnet, isKo, replayBookmarks, replayFrames]);

  useEffect(() => {
    if (filterSyncSignal && initialFilterMode) {
      setFilterMode(initialFilterMode);
    }
  }, [filterSyncSignal, initialFilterMode]);

  // Persisted layouts & collapsible state
  const [initialPersisted] = useState<PersistedTopologyLayouts>(() => loadPersistedTopologyLayouts());
  const [focusedEntity, setFocusedEntity] = useState<FocusedEntity>(null);
  const [camera, setCamera] = useState<CameraState>({ panX: 0, panY: 0, zoom: 1 });
  const [customPositionsByKey, setCustomPositionsByKey] = useState<
    Record<string, Record<string, Point2D>>
  >(() => initialPersisted.positionsByLayoutKey);
  const [collapsedParentsByScope, setCollapsedParentsByScope] = useState<Record<string, string[]>>(
    () => initialPersisted.collapsedParentsByScope
  );
  const [collapsedClustersByScope, setCollapsedClustersByScope] = useState<Record<string, string[]>>(
    () => initialPersisted.collapsedClustersByScope
  );
  const [updatedAtByLayoutKey, setUpdatedAtByLayoutKey] = useState<Record<string, number>>(
    () => initialPersisted.updatedAtByLayoutKey
  );
  const autoCollapsedInitRef = useRef<Set<string>>(new Set());

  // Canvas multi-select & marquee box selection
  const [localBatchIps, setLocalBatchIps] = useState<Set<string>>(() => new Set());
  const [marqueeMode, setMarqueeMode] = useState<boolean>(false);
  const [marqueeBox, setMarqueeBox] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);

  // Live L3 traceroute & hop diagnostic state
  const [localTrace, setLocalTrace] = useState<TopologyTraceResult | null>(null);
  const [isTracingPath, setIsTracingPath] = useState<boolean>(false);
  const [isProbingTraceHops, setIsProbingTraceHops] = useState<boolean>(false);
  const [traceError, setTraceError] = useState<string | null>(null);
  const traceAbortRef = useRef<AbortController | null>(null);

  // Popovers & HUD state
  const [showFilterPopover, setShowFilterPopover] = useState<boolean>(false);
  const [showExportPopover, setShowExportPopover] = useState<boolean>(false);
  const [showMobileToolbar, setShowMobileToolbar] = useState<boolean>(false);
  const [isExpandedFullScreen, setIsExpandedFullScreen] = useState<boolean>(false);
  const [hoveredIp, setHoveredIp] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [hoverScreenPos, setHoverScreenPos] = useState<{ x: number; y: number } | null>(null);
  const [showMinimap, setShowMinimap] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [showLegend, setShowLegend] = useState<boolean>(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [isExportingPng, setIsExportingPng] = useState<boolean>(false);
  const [isExportingMinimap, setIsExportingMinimap] = useState<boolean>(false);
  const [isMinimapDragging, setIsMinimapDragging] = useState<boolean>(false);
  const [isExecutingAction, setIsExecutingAction] = useState<boolean>(false);
  const [dismissedDiagBanner, setDismissedDiagBanner] = useState<boolean>(false);

  // PRO native correlation overlay
  const [isAnalyzingNative, setIsAnalyzingNative] = useState(false);
  const [nativeOverlay, setNativeOverlay] = useState<TopologyGraphPayload | null>(null);
  const [nativeError, setNativeError] = useState<string | null>(null);

  // Unmanaged hub discovery & intermediate path placements
  const [customHubPlacementsByScope, setCustomHubPlacementsByScope] = useState<
    Record<string, UnmanagedHubPlacement[]>
  >(() => loadAllUnmanagedHubPlacements());
  const [showUnmanagedHubModal, setShowUnmanagedHubModal] = useState<boolean>(false);
  const [hubModalPreset, setHubModalPreset] = useState<UnmanagedHubModalPreset | null>(null);
  const [showFieldDiagnostics, setShowFieldDiagnostics] = useState<boolean>(false);
  const [nativeHubProbe, setNativeHubProbe] = useState<NativeUnmanagedHubProbeResult | null>(null);
  const [isProbingUnmanagedHubs, setIsProbingUnmanagedHubs] = useState<boolean>(false);
  const hubProbeAbortRef = useRef<AbortController | null>(null);

  // Viewport sizing & gesture refs
  const rootContainerRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLDivElement | null>(null);
  const minimapSvgRef = useRef<SVGSVGElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 960,
    height: 580,
  });

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragSessionRef = useRef<
    | {
        kind: 'pan';
        startX: number;
        startY: number;
        origPanX: number;
        origPanY: number;
        moved: boolean;
      }
    | {
        kind: 'marquee';
        startX: number;
        startY: number;
        curX: number;
        curY: number;
        additive: boolean;
        moved: boolean;
      }
    | {
        kind: 'node';
        ip: string;
        startX: number;
        startY: number;
        origPos: Point2D;
        lastPos?: Point2D;
        startedWithModifier: boolean;
        moved: boolean;
      }
    | {
        kind: 'pinch';
        initialDist: number;
        initialZoom: number;
        initialPanX: number;
        initialPanY: number;
        midX: number;
        midY: number;
      }
    | null
  >(null);
  const [minimapSize, setMinimapSize] = useState<{ width: number; height: number }>({
    width: 176,
    height: 112,
  });
  const minimapDragRef = useRef<
    | {
        mode: 'window';
        startClientX: number;
        startClientY: number;
        origPanX: number;
        origPanY: number;
        scale: number;
        zoom: number;
      }
    | {
        mode: 'jump';
      }
    | null
  >(null);
  const lastTapRef = useRef<{ ip: string; ts: number } | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const pendingFocusIpRef = useRef<string | null>(null);
  const hasMeasuredViewportRef = useRef<boolean>(false);
  const userInteractedRef = useRef<boolean>(false);
  const lastFitSigRef = useRef<string>('');
  const customPositionsRef = useRef(customPositionsByKey);
  customPositionsRef.current = customPositionsByKey;

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      if (traceAbortRef.current) {
        traceAbortRef.current.abort();
        traceAbortRef.current = null;
      }
    };
  }, []);

  const flashFeedback = useCallback((msg: string) => {
    setActionToast(msg);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setActionToast(null);
      feedbackTimerRef.current = null;
    }, 2400);
  }, []);

  const scopeKey = `${config.subnet}:${vlanTag || 'default'}`;
  const layoutKey = `${scopeKey}:${layoutMode}`;
  const customPositions = customPositionsByKey[layoutKey] || {};
  const hasCustomPositions = Object.keys(customPositions).length > 0;

  const effectiveBatchIps = selectedBatchIps ?? localBatchIps;
  const updateBatchIps = useCallback(
    (updater: Set<string> | ((prev: Set<string>) => Set<string>)) => {
      const next = typeof updater === 'function' ? updater(effectiveBatchIps) : updater;
      if (onSetBatchIps) onSetBatchIps(next);
      else setLocalBatchIps(next);
    },
    [effectiveBatchIps, onSetBatchIps]
  );

  const toggleSingleBatchIp = useCallback(
    (ip: string) => {
      if (
        !ip ||
        ip.startsWith('trace-timeout:') ||
        ip.startsWith('unmanaged-hub::') ||
        ip.startsWith('lldp:')
      ) {
        return;
      }
      if (onToggleBatchIp) {
        onToggleBatchIp(ip);
        return;
      }
      updateBatchIps((prev) => {
        const next = new Set(prev);
        if (next.has(ip)) next.delete(ip);
        else next.add(ip);
        return next;
      });
    },
    [onToggleBatchIp, updateBatchIps]
  );

  const effectiveTrace = activeTrace !== undefined ? activeTrace : localTrace;
  const setEffectiveTrace = useCallback(
    (trace: TopologyTraceResult | null) => {
      if (onTraceChange) onTraceChange(trace);
      else setLocalTrace(trace);
    },
    [onTraceChange]
  );

  const collapsedParents = useMemo(
    () => new Set<string>(collapsedParentsByScope[scopeKey] || []),
    [collapsedParentsByScope, scopeKey]
  );
  const collapsedClusters = useMemo(
    () => new Set<string>(collapsedClustersByScope[scopeKey] || []),
    [collapsedClustersByScope, scopeKey]
  );

  // Debounced layout auto-persistence to localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      savePersistedTopologyLayouts({
        version: 1,
        positionsByLayoutKey: customPositionsByKey,
        collapsedParentsByScope,
        collapsedClustersByScope,
        updatedAtByLayoutKey,
      });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [
    customPositionsByKey,
    collapsedParentsByScope,
    collapsedClustersByScope,
    updatedAtByLayoutKey,
  ]);

  const currentScopeHubPlacements = useMemo(
    () => customHubPlacementsByScope[scopeKey] || [],
    [customHubPlacementsByScope, scopeKey]
  );

  const resolvedGatewayIp = useMemo(
    () => detectSubnetGatewayIp(config.subnet, results, explicitGatewayIp),
    [config.subnet, results, explicitGatewayIp]
  );

  const runUnmanagedHubBackendProbe = useCallback(async () => {
    if (hubProbeAbortRef.current) {
      hubProbeAbortRef.current.abort();
    }
    const ctrl = new AbortController();
    hubProbeAbortRef.current = ctrl;
    setIsProbingUnmanagedHubs(true);
    const probeRes = await probeBackendUnmanagedHubs({
      subnet: config.subnet,
      gatewayIp: resolvedGatewayIp,
      localIp: localIpInfo?.ip,
      results,
      signal: ctrl.signal,
    });
    if (hubProbeAbortRef.current !== ctrl) return;
    hubProbeAbortRef.current = null;
    setIsProbingUnmanagedHubs(false);
    if (probeRes) {
      setNativeHubProbe(probeRes);
    }
  }, [config.subnet, localIpInfo?.ip, resolvedGatewayIp, results]);

  useEffect(() => {
    return () => {
      if (hubProbeAbortRef.current) {
        hubProbeAbortRef.current.abort();
        hubProbeAbortRef.current = null;
      }
    };
  }, []);

  const openUnmanagedHubFinder = useCallback(
    (preset?: UnmanagedHubModalPreset) => {
      setHubModalPreset(preset || null);
      setShowUnmanagedHubModal(true);
      void runUnmanagedHubBackendProbe();
    },
    [runUnmanagedHubBackendProbe]
  );

  const handleUpsertCustomHubPlacement = useCallback(
    (placement: UnmanagedHubPlacement) => {
      setCustomHubPlacementsByScope((prev) => {
        const nextList = upsertUnmanagedHubPlacement(prev[scopeKey] || [], placement);
        saveUnmanagedHubPlacements(scopeKey, nextList);
        return { ...prev, [scopeKey]: nextList };
      });
      flashFeedback(
        isKo
          ? `중간 허브 경로 "${placement.label}" 반영됨`
          : `Placed intermediate hub "${placement.label}"`
      );
    },
    [flashFeedback, isKo, scopeKey]
  );

  const handleRemoveCustomHubPlacement = useCallback(
    (placementId: string) => {
      setCustomHubPlacementsByScope((prev) => {
        const nextList = removeUnmanagedHubPlacement(prev[scopeKey] || [], placementId);
        saveUnmanagedHubPlacements(scopeKey, nextList);
        return { ...prev, [scopeKey]: nextList };
      });
      flashFeedback(
        isKo ? '중간 허브 경로가 제거되었습니다.' : 'Removed intermediate hub placement.'
      );
    },
    [flashFeedback, isKo, scopeKey]
  );

  const discoveredHubCandidates = useMemo(
    () =>
      discoverUnmanagedHubCandidates({
        config,
        results,
        localAttachment,
        snmpL2Map,
        nativeProbe: nativeHubProbe,
        existingPlacements: currentScopeHubPlacements,
        explicitGatewayIp,
      }),
    [
      config,
      results,
      localAttachment,
      snmpL2Map,
      nativeHubProbe,
      currentScopeHubPlacements,
      explicitGatewayIp,
    ]
  );

  useEffect(() => {
    setNativeOverlay(null);
    setNativeError(null);
    setTraceError(null);
    setFocusedEntity(null);
    setHoveredIp(null);
    setHoveredEdgeId(null);
    if (traceAbortRef.current) {
      traceAbortRef.current.abort();
      traceAbortRef.current = null;
    }
    setIsTracingPath(false);
  }, [config.subnet, vlanTag]);

  // Close toolbar popovers / marquee / expanded full-screen on Escape or outside click
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const activeTag = (e.target as HTMLElement | null)?.tagName;
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
          return;
        }
        if (
          showFilterPopover ||
          showExportPopover ||
          showLegend ||
          marqueeBox ||
          marqueeMode
        ) {
          setShowFilterPopover(false);
          setShowExportPopover(false);
          setShowLegend(false);
          setMarqueeBox(null);
          setMarqueeMode(false);
          return;
        }
        setFocusedEntity(null);
        if (isExpandedFullScreen) {
          setIsExpandedFullScreen(false);
        }
      }
    };
    const onDocPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-topology-popover="true"]')) {
        setShowFilterPopover(false);
        setShowExportPopover(false);
      }
      if (!target?.closest('[data-topology-search="true"]')) {
        setSearchDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onDocPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onDocPointerDown);
    };
  }, [
    isExpandedFullScreen,
    showFilterPopover,
    showExportPopover,
    showLegend,
    marqueeBox,
    marqueeMode,
  ]);

  const toggleExpandedFullScreen = useCallback(() => {
    lastFitSigRef.current = '';
    userInteractedRef.current = false;
    setIsExpandedFullScreen((prev) => !prev);
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 20 && height > 20) {
          if (!hasMeasuredViewportRef.current) {
            hasMeasuredViewportRef.current = true;
            if (!userInteractedRef.current) {
              lastFitSigRef.current = '';
            }
          }
          setViewportSize((prev) =>
            Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
              ? prev
              : { width, height }
          );
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = minimapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 20 && height > 20) {
          setMinimapSize({ width, height });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [showMinimap]);

  const clientGraph = useMemo(
    () =>
      buildClientTopologyGraph({
        config,
        results,
        detectedConflicts,
        detectedIntruders,
        softTrustedDevices,
        aliases,
        localIpInfo,
        vlanTag,
        explicitGatewayIp,
        snmpL2Map,
        localMacs,
        localAttachment,
        customHubPlacements: currentScopeHubPlacements,
      }),
    [
      config,
      results,
      detectedConflicts,
      detectedIntruders,
      softTrustedDevices,
      aliases,
      localIpInfo,
      vlanTag,
      explicitGatewayIp,
      snmpL2Map,
      localMacs,
      localAttachment,
      currentScopeHubPlacements,
    ]
  );

  const mergedNativeGraph = useMemo(
    () => mergeNativeTopologyOverlay(clientGraph, nativeOverlay),
    [clientGraph, nativeOverlay]
  );

  const {
    graph,
    traceNodeIds,
    traceEdgeIds,
  } = useMemo(
    () => mergeTracerouteOverlay(mergedNativeGraph, effectiveTrace),
    [mergedNativeGraph, effectiveTrace]
  );

  const faultSet = useMemo(
    () =>
      computeFaultPathHighlightSet({
        graph,
        results,
        telemetryByIp,
        telemetryThresholds,
        snmpL2Map,
        localIp: localIpInfo?.ip,
        localAttachment,
      }),
    [graph, results, telemetryByIp, telemetryThresholds, snmpL2Map, localIpInfo?.ip, localAttachment]
  );

  // Recommended Default: auto-collapse Tier 1+ branches with >=16 direct children on >24 node graphs (initial load per scope)
  useEffect(() => {
    if (graph.nodes.length <= 24) return;
    if (autoCollapsedInitRef.current.has(scopeKey)) return;
    const defaults = computeDefaultCollapsedParents(graph, 16);
    autoCollapsedInitRef.current.add(scopeKey);
    if (defaults.size > 0) {
      setCollapsedParentsByScope((prev) => {
        if (prev[scopeKey] !== undefined) return prev;
        return { ...prev, [scopeKey]: Array.from(defaults) };
      });
    }
  }, [graph, scopeKey]);

  const availableVlans = useMemo(
    () => collectAvailableTopologyVlans(graph.nodes, snmpL2Map),
    [graph.nodes, snmpL2Map]
  );

  const vlanDeviceCounts = useMemo(
    () => collectTopologyVlanCounts(graph.nodes),
    [graph.nodes]
  );

  useEffect(() => {
    if (vlanFilter !== 'all' && !availableVlans.includes(vlanFilter)) {
      setVlanFilter('all');
    }
  }, [vlanFilter, availableVlans]);

  const { filteredNodes: baseFilteredNodes, filterMatchedIpSet: modeMatchedIpSet } = useMemo(
    () => computeTopologyFilterSubset(graph.nodes, graph.gatewayIp, filterMode, faultSet.faultNodeIds),
    [graph.nodes, graph.gatewayIp, filterMode, faultSet.faultNodeIds]
  );

  const { filteredNodes, vlanMatchedIpSet } = useMemo(
    () => computeTopologyVlanFilterSubset(baseFilteredNodes, graph.gatewayIp, vlanFilter, snmpL2Map),
    [baseFilteredNodes, graph.gatewayIp, vlanFilter, snmpL2Map]
  );

  const filterMatchedIpSet = useMemo(() => {
    if (vlanFilter === 'all') return modeMatchedIpSet;
    if (filterMode === 'all') return vlanMatchedIpSet;
    const intersection = new Set<string>();
    modeMatchedIpSet.forEach((ip) => {
      if (vlanMatchedIpSet.has(ip)) intersection.add(ip);
    });
    return intersection;
  }, [filterMode, vlanFilter, modeMatchedIpSet, vlanMatchedIpSet]);

  const filteredNodeSet = useMemo(
    () => new Set(filteredNodes.map((n) => n.ip)),
    [filteredNodes]
  );

  const layout = useMemo(
    () =>
      computeTopologyLayout({
        nodes: filteredNodes,
        edges: graph.edges,
        gatewayIp: graph.gatewayIp,
        mode: layoutMode,
        customPositions,
        collapsedClusters,
        collapsedParents,
        isKo,
      }),
    [
      filteredNodes,
      graph.edges,
      graph.gatewayIp,
      layoutMode,
      customPositions,
      collapsedClusters,
      collapsedParents,
      isKo,
    ]
  );

  // Instant Switch / Port / Device Search Matching
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const searchMatches = useMemo(
    () =>
      buildTopologySearchMatches({
        nodes: graph.nodes,
        query: searchQuery,
        aliases,
        visibleIpSet: filteredNodeSet,
      }),
    [graph.nodes, searchQuery, aliases, filteredNodeSet]
  );

  const matchedNodeIps = useMemo(() => searchMatches.map((m) => m.ip), [searchMatches]);
  const visibleMatchedNodeIps = useMemo(
    () => searchMatches.filter((m) => !m.isHiddenByFilter).map((m) => m.ip),
    [searchMatches]
  );
  const matchedIpSet = useMemo(() => new Set(visibleMatchedNodeIps), [visibleMatchedNodeIps]);

  useEffect(() => {
    setFocusedMatchIdx(0);
  }, [normalizedQuery]);

  // Fit graph inside viewport with generous breathing room
  const fitToScreen = useCallback(() => {
    const vw = viewportSize.width;
    const vh = viewportSize.height;
    if (vw < 40 || vh < 40) return;

    const padX = vw < 640 ? 32 : 76;
    const padY = vw < 640 ? 48 : 72;
    const bw = Math.max(220, layout.bounds.width);
    const bh = Math.max(180, layout.bounds.height);
    const scaleX = (vw - padX * 2) / bw;
    const scaleY = (vh - padY * 2) / bh;
    const targetZoom = Math.max(MIN_ZOOM, Math.min(1.2, Math.min(scaleX, scaleY)));

    const centerX = layout.bounds.minX + bw / 2;
    const centerY = layout.bounds.minY + bh / 2;
    setCamera({
      zoom: targetZoom,
      panX: vw / 2 - centerX * targetZoom,
      panY: vh / 2 - centerY * targetZoom,
    });
  }, [layout.bounds, viewportSize]);

  // Auto-fit on subnet/layout/filter/fullscreen changes or initial real viewport measurement
  const autoFitSignature = `${scopeKey}:${layoutMode}:${filterMode}:${vlanFilter}:${isExpandedFullScreen ? 'full' : 'inline'}:${graph.nodes.length > 0 ? 'has' : 'empty'}`;
  useEffect(() => {
    if (graph.nodes.length === 0) return;
    if (lastFitSigRef.current !== autoFitSignature) {
      lastFitSigRef.current = autoFitSignature;
      userInteractedRef.current = false;
      fitToScreen();
    }
  }, [autoFitSignature, fitToScreen, graph.nodes.length, viewportSize]);

  const centerCameraOnPoint = useCallback(
    (pt: Point2D, targetZoom?: number) => {
      const z = targetZoom ?? Math.max(camera.zoom, 0.95);
      setCamera({
        zoom: z,
        panX: viewportSize.width / 2 - pt.x * z,
        panY: viewportSize.height / 2 - pt.y * z,
      });
    },
    [camera.zoom, viewportSize]
  );

  const resetViewToCenter = useCallback(() => {
    const centerX = layout.bounds.minX + layout.bounds.width / 2;
    const centerY = layout.bounds.minY + layout.bounds.height / 2;
    setCamera((prev) => ({
      ...prev,
      panX: viewportSize.width / 2 - centerX * prev.zoom,
      panY: viewportSize.height / 2 - centerY * prev.zoom,
    }));
  }, [layout.bounds, viewportSize]);

  const nodeByIp = useMemo(() => new Map(graph.nodes.map((n) => [n.ip, n])), [graph.nodes]);
  const edgeById = useMemo(() => new Map(graph.edges.map((e) => [e.id, e])), [graph.edges]);
  const clusterById = useMemo(
    () => new Map(layout.clusters.map((c) => [c.id, c])),
    [layout.clusters]
  );

  // Auto-expand ancestor parents & focus node (defers centering if subtree is expanding)
  const focusNodeByIp = useCallback(
    (ip: string, openInspector = true) => {
      const clusterId = layout.nodeToClusterId.get(ip);
      const needsClusterExpand = Boolean(clusterId && collapsedClusters.has(clusterId));
      if (needsClusterExpand && clusterId) {
        setCollapsedClustersByScope((prev) => {
          const cur = (prev[scopeKey] || []).filter((id) => id !== clusterId);
          return { ...prev, [scopeKey]: cur };
        });
      }

      // Walk upward via parentIp and un-collapse any collapsed ancestors
      const ancestorsToExpand: string[] = [];
      let cur = nodeByIp.get(ip)?.parentIp;
      const seen = new Set<string>();
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        if (collapsedParents.has(cur)) {
          ancestorsToExpand.push(cur);
        }
        cur = nodeByIp.get(cur)?.parentIp;
      }
      if (ancestorsToExpand.length > 0) {
        setCollapsedParentsByScope((prev) => {
          const curList = prev[scopeKey] || [];
          const nextList = curList.filter((x) => !ancestorsToExpand.includes(x));
          return { ...prev, [scopeKey]: nextList };
        });
      }

      if (openInspector) {
        setFocusedEntity({ kind: 'node', ip });
      }
      const pt = layout.posMap.get(ip);
      const needsDeferredLayout =
        needsClusterExpand ||
        ancestorsToExpand.length > 0 ||
        layout.hiddenNodeIps.has(ip) ||
        !pt;
      if (needsDeferredLayout) {
        pendingFocusIpRef.current = ip;
      } else if (pt) {
        pendingFocusIpRef.current = null;
        centerCameraOnPoint(pt);
      }
    },
    [
      collapsedClusters,
      collapsedParents,
      layout.hiddenNodeIps,
      layout.nodeToClusterId,
      layout.posMap,
      nodeByIp,
      scopeKey,
      centerCameraOnPoint,
    ]
  );

  useEffect(() => {
    const pendingIp = pendingFocusIpRef.current;
    if (!pendingIp) return;
    if (layout.hiddenNodeIps.has(pendingIp)) return;
    const pt = layout.posMap.get(pendingIp);
    if (pt) {
      pendingFocusIpRef.current = null;
      centerCameraOnPoint(pt);
    }
  }, [layout, centerCameraOnPoint]);

  const handleJumpToSearchMatch = useCallback(
    (match: TopologySearchMatch) => {
      if (match.isHiddenByFilter) {
        setFilterMode('all');
        setVlanFilter('all');
      }
      focusNodeByIp(match.ip, true);
      if (!match.ip.startsWith('unmanaged-hub::') && !match.ip.startsWith('lldp:')) {
        onSelectIp(match.ip);
      }
      setSearchDropdownOpen(false);
    },
    [focusNodeByIp, onSelectIp]
  );

  const handleStepMatch = useCallback(
    (delta: number) => {
      if (searchMatches.length === 0) return;
      const nextIdx =
        (focusedMatchIdx + delta + searchMatches.length) % searchMatches.length;
      setFocusedMatchIdx(nextIdx);
      handleJumpToSearchMatch(searchMatches[nextIdx]);
    },
    [focusedMatchIdx, handleJumpToSearchMatch, searchMatches]
  );

  // Highlight path on hover, inspector selection, or external selectedIp
  const inspectedNodeIp = focusedEntity?.kind === 'node' ? focusedEntity.ip : null;
  const inspectedEdge =
    focusedEntity?.kind === 'edge' ? edgeById.get(focusedEntity.edgeId) || null : null;
  const activeHighlightIp = hoveredIp || inspectedNodeIp || selectedIp;

  // Topology Arrow-Key & Keyboard Shortcut Navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showUnmanagedHubModal) return;
      const targetEl = e.target as HTMLElement | null;
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = targetEl?.tagName || activeEl?.tagName || '';
      const isEditing =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(targetEl?.isContentEditable || activeEl?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        setSearchDropdownOpen(true);
        return;
      }

      if (isEditing) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        setSearchDropdownOpen(true);
        return;
      }

      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight'
      ) {
        const nextIp = computeTopologyKeyboardMove({
          currentIp: inspectedNodeIp || selectedIp || null,
          key: e.key,
          nodes: filteredNodes,
          edges: graph.edges,
          posMap: layout.posMap,
          hiddenNodeIps: layout.hiddenNodeIps,
          gatewayIp: graph.gatewayIp,
        });
        if (nextIp) {
          e.preventDefault();
          focusNodeByIp(nextIp, true);
          if (!nextIp.startsWith('unmanaged-hub::') && !nextIp.startsWith('lldp:')) {
            onSelectIp(nextIp);
          }
        }
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'f') {
        e.preventDefault();
        fitToScreen();
      } else if (lower === 'h') {
        e.preventDefault();
        setFaultHighlightEnabled((v) => !v);
      } else if (lower === 'r') {
        e.preventDefault();
        setHeatmapEnabled((v) => !v);
      } else if (lower === 't') {
        e.preventDefault();
        setTrafficOverlayEnabled((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showUnmanagedHubModal,
    inspectedNodeIp,
    selectedIp,
    filteredNodes,
    graph.edges,
    graph.gatewayIp,
    layout.posMap,
    layout.hiddenNodeIps,
    focusNodeByIp,
    onSelectIp,
    fitToScreen,
  ]);

  const highlightSet = useMemo(() => {
    if (hoveredEdgeId || (focusedEntity?.kind === 'edge' && inspectedEdge)) {
      const targetEdge =
        (hoveredEdgeId && edgeById.get(hoveredEdgeId)) || inspectedEdge;
      if (targetEdge) {
        const upFrom = computeUplinkHighlightSet(targetEdge.fromIp, graph);
        const nodeIds = new Set<string>(upFrom?.nodeIds || [targetEdge.fromIp]);
        const edgeIds = new Set<string>(upFrom?.edgeIds || []);
        nodeIds.add(targetEdge.toIp);
        edgeIds.add(targetEdge.id);
        return { nodeIds, edgeIds };
      }
    }
    return computeUplinkHighlightSet(activeHighlightIp, graph);
  }, [activeHighlightIp, hoveredEdgeId, focusedEntity, inspectedEdge, edgeById, graph]);

  const pathTrace = useMemo(
    () => traceRootPath(inspectedNodeIp, graph),
    [inspectedNodeIp, graph]
  );

  const applyZoomAt = useCallback(
    (nextZoomRaw: number, anchorX?: number, anchorY?: number) => {
      userInteractedRef.current = true;
      const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoomRaw));
      const ax = anchorX ?? viewportSize.width / 2;
      const ay = anchorY ?? viewportSize.height / 2;
      setCamera((prev) => {
        const worldX = (ax - prev.panX) / prev.zoom;
        const worldY = (ay - prev.panY) / prev.zoom;
        return {
          zoom: clamped,
          panX: ax - worldX * clamped,
          panY: ay - worldY * clamped,
        };
      });
    },
    [viewportSize]
  );

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = viewportRef.current?.getBoundingClientRect();
    const ax = rect ? e.clientX - rect.left : viewportSize.width / 2;
    const ay = rect ? e.clientY - rect.top : viewportSize.height / 2;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    applyZoomAt(camera.zoom * factor, ax, ay);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-topology-ui="true"]')) return;
    userInteractedRef.current = true;

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture error
    }

    if (activePointersRef.current.size === 2) {
      setMarqueeBox(null);
      const pts = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const rect = viewportRef.current?.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left || 0);
      const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top || 0);
      dragSessionRef.current = {
        kind: 'pinch',
        initialDist: Math.max(10, Math.hypot(dx, dy)),
        initialZoom: camera.zoom,
        initialPanX: camera.panX,
        initialPanY: camera.panY,
        midX,
        midY,
      };
      return;
    }

    if (activePointersRef.current.size === 1) {
      if (e.shiftKey || marqueeMode) {
        const rect = viewportRef.current?.getBoundingClientRect();
        const vx = rect ? e.clientX - rect.left : e.clientX;
        const vy = rect ? e.clientY - rect.top : e.clientY;
        dragSessionRef.current = {
          kind: 'marquee',
          startX: vx,
          startY: vy,
          curX: vx,
          curY: vy,
          additive: Boolean(e.ctrlKey || e.metaKey),
          moved: false,
        };
        setMarqueeBox({ startX: vx, startY: vy, curX: vx, curY: vy });
        return;
      }

      dragSessionRef.current = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origPanX: camera.panX,
        origPanY: camera.panY,
        moved: false,
      };
    }
  };

  const handleNodePointerDown = (e: React.PointerEvent<SVGGElement>, ip: string) => {
    e.stopPropagation();
    const pt = layout.posMap.get(ip);
    if (!pt) return;

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      viewportRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (activePointersRef.current.size === 1) {
      dragSessionRef.current = {
        kind: 'node',
        ip,
        startX: e.clientX,
        startY: e.clientY,
        origPos: { ...pt },
        startedWithModifier: Boolean(e.ctrlKey || e.metaKey),
        moved: false,
      };
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    const session = dragSessionRef.current;
    if (!session) return;

    if (session.kind === 'pinch' && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, session.initialZoom * (dist / session.initialDist))
      );
      const worldX = (session.midX - session.initialPanX) / session.initialZoom;
      const worldY = (session.midY - session.initialPanY) / session.initialZoom;
      setCamera({
        zoom: nextZoom,
        panX: session.midX - worldX * nextZoom,
        panY: session.midY - worldY * nextZoom,
      });
      return;
    }

    if (session.kind === 'marquee') {
      const rect = viewportRef.current?.getBoundingClientRect();
      const vx = rect ? e.clientX - rect.left : e.clientX;
      const vy = rect ? e.clientY - rect.top : e.clientY;
      session.curX = vx;
      session.curY = vy;
      if (!session.moved && Math.hypot(vx - session.startX, vy - session.startY) >= 5) {
        session.moved = true;
      }
      setMarqueeBox({
        startX: session.startX,
        startY: session.startY,
        curX: vx,
        curY: vy,
      });
      return;
    }

    if (session.kind === 'pan') {
      const dx = e.clientX - session.startX;
      const dy = e.clientY - session.startY;
      if (!session.moved && Math.hypot(dx, dy) >= 5) {
        session.moved = true;
      }
      setCamera((prev) => ({
        ...prev,
        panX: session.origPanX + dx,
        panY: session.origPanY + dy,
      }));
      return;
    }

    if (session.kind === 'node') {
      const dx = e.clientX - session.startX;
      const dy = e.clientY - session.startY;
      if (!session.moved && Math.hypot(dx, dy) < 5) {
        return;
      }
      session.moved = true;
      setHoveredIp(null);
      const nextPos: Point2D = {
        x: Math.round((session.origPos.x + dx / camera.zoom) * 10) / 10,
        y: Math.round((session.origPos.y + dy / camera.zoom) * 10) / 10,
      };
      session.lastPos = nextPos;
      setCustomPositionsByKey((prev) => ({
        ...prev,
        [layoutKey]: {
          ...(prev[layoutKey] || {}),
          [session.ip]: nextPos,
        },
      }));
    }
  };

  const handleNodeActivate = (ip: string) => {
    const now = Date.now();
    const isDoubleClick =
      lastTapRef.current &&
      lastTapRef.current.ip === ip &&
      now - lastTapRef.current.ts < 360;
    lastTapRef.current = { ip, ts: now };

    setFocusedEntity({ kind: 'node', ip });
    if (isDoubleClick && !ip.startsWith('trace-timeout:')) {
      const clickedNode = nodeByIp.get(ip);
      if (clickedNode?.isUnmanagedHub && ip.startsWith('unmanaged-hub::')) {
        if (clickedNode.isCustomUnmanagedHub && clickedNode.hubPlacementId) {
          openUnmanagedHubFinder({ editPlacementId: clickedNode.hubPlacementId });
          return;
        }
        if (clickedNode.parentSwitchIp && onOpenHubPanel && featureGates.snmpL2Mapping) {
          onOpenHubPanel(clickedNode.parentSwitchIp, clickedNode.hubPortName);
          return;
        }
        openUnmanagedHubFinder({
          defaultLabel: clickedNode.label,
          defaultParentIp: clickedNode.parentSwitchIp || clickedNode.switchIp,
          defaultPort: clickedNode.hubPortName,
        });
        return;
      }
      if (ip.startsWith('lldp:')) {
        return;
      }
      onSelectIp(ip);
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (session && session.kind === 'marquee') {
      setMarqueeBox(null);
      if (session.moved) {
        const sMinX = Math.min(session.startX, session.curX);
        const sMaxX = Math.max(session.startX, session.curX);
        const sMinY = Math.min(session.startY, session.curY);
        const sMaxY = Math.max(session.startY, session.curY);

        const wMinX = (sMinX - camera.panX) / camera.zoom;
        const wMaxX = (sMaxX - camera.panX) / camera.zoom;
        const wMinY = (sMinY - camera.panY) / camera.zoom;
        const wMaxY = (sMaxY - camera.panY) / camera.zoom;

        const hitIps: string[] = [];
        filteredNodes.forEach((n) => {
          if (
            layout.hiddenNodeIps.has(n.ip) ||
            n.isTraceTimeout ||
            n.isUnmanagedHub ||
            n.ip.startsWith('lldp:') ||
            !n.ip
          ) {
            return;
          }
          const pt = layout.posMap.get(n.ip);
          if (!pt) return;
          if (
            pt.x >= wMinX - 16 &&
            pt.x <= wMaxX + 16 &&
            pt.y >= wMinY - 16 &&
            pt.y <= wMaxY + 16
          ) {
            hitIps.push(n.ip);
          }
        });

        const nextSet = session.additive
          ? new Set([...Array.from(effectiveBatchIps), ...hitIps])
          : new Set(hitIps);
        updateBatchIps(nextSet);
        if (hitIps.length > 0) {
          flashFeedback(
            isKo ? `${nextSet.size}개 노드 선택됨` : `${nextSet.size} nodes selected`
          );
        }
      } else {
        setFocusedEntity(null);
      }
    } else if (session && session.kind === 'node' && !session.moved) {
      if (session.startedWithModifier || marqueeMode) {
        toggleSingleBatchIp(session.ip);
      } else {
        handleNodeActivate(session.ip);
      }
    } else if (session && session.kind === 'node' && session.moved && session.lastPos) {
      const nowTs = Date.now();
      setUpdatedAtByLayoutKey((prev) => ({ ...prev, [layoutKey]: nowTs }));
    } else if (session && session.kind === 'pan' && !session.moved) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-topology-edge="true"]')) {
        setFocusedEntity(null);
      }
    }

    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size === 0) {
      dragSessionRef.current = null;
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleToggleClusterCollapse = (clusterId: string) => {
    setCollapsedClustersByScope((prev) => {
      const cur = new Set(prev[scopeKey] || []);
      if (cur.has(clusterId)) cur.delete(clusterId);
      else cur.add(clusterId);
      return { ...prev, [scopeKey]: Array.from(cur) };
    });
  };

  const handleToggleParentCollapse = (parentIp: string) => {
    setCollapsedParentsByScope((prev) => {
      const cur = new Set(prev[scopeKey] || []);
      if (cur.has(parentIp)) cur.delete(parentIp);
      else cur.add(parentIp);
      return { ...prev, [scopeKey]: Array.from(cur) };
    });
  };

  const handleExpandAllParents = () => {
    setCollapsedParentsByScope((prev) => ({ ...prev, [scopeKey]: [] }));
    setCollapsedClustersByScope((prev) => ({ ...prev, [scopeKey]: [] }));
  };

  const handleResetCustomPositions = () => {
    const nextPositions = { ...customPositionsByKey };
    delete nextPositions[layoutKey];
    const nextUpdated = { ...updatedAtByLayoutKey };
    delete nextUpdated[layoutKey];
    setCustomPositionsByKey(nextPositions);
    setUpdatedAtByLayoutKey(nextUpdated);
    savePersistedTopologyLayouts({
      version: 1,
      positionsByLayoutKey: nextPositions,
      collapsedParentsByScope,
      collapsedClustersByScope,
      updatedAtByLayoutKey: nextUpdated,
    });
    flashFeedback(isKo ? '노드 배치 초기화됨' : 'Node positions reset');
  };

  const handleSaveLayoutExplicit = () => {
    const nowTs = Date.now();
    const nextUpdated = { ...updatedAtByLayoutKey, [layoutKey]: nowTs };
    setUpdatedAtByLayoutKey(nextUpdated);
    savePersistedTopologyLayouts({
      version: 1,
      positionsByLayoutKey: customPositionsByKey,
      collapsedParentsByScope,
      collapsedClustersByScope,
      updatedAtByLayoutKey: nextUpdated,
    });
    flashFeedback(isKo ? '노드 배치 저장됨' : 'Layout saved');
  };

  const handleRunLiveTrace = async (targetIp: string) => {
    if (
      !targetIp ||
      targetIp.startsWith('trace-timeout:') ||
      targetIp.startsWith('unmanaged-hub::') ||
      targetIp.startsWith('lldp:')
    ) {
      return;
    }
    if (traceAbortRef.current) {
      traceAbortRef.current.abort();
    }
    const controller = new AbortController();
    traceAbortRef.current = controller;
    setIsTracingPath(true);
    setTraceError(null);
    const traceRes = await runLiveTopologyTraceroute({
      targetIp,
      gatewayIp: graph.gatewayIp,
      maxHops: 14,
      timeoutMs: 700,
      signal: controller.signal,
    });
    if (traceAbortRef.current !== controller) {
      return;
    }
    traceAbortRef.current = null;
    setIsTracingPath(false);
    if (!traceRes.success || traceRes.hops.length === 0) {
      setTraceError(
        traceRes.error ||
          (isKo
            ? 'L3 경로 추적 응답을 가져오지 못했습니다. (동일 서브넷 L2 단말은 1홉으로 끝나며, 방화벽/스위치가 ICMP TTL 응답을 차단할 수 있습니다.)'
            : 'Live traceroute failed. (Same-subnet L2 hosts finish in 1 hop; firewalls or switches may block ICMP TTL responses.)')
      );
      return;
    }
    setEffectiveTrace(traceRes);
    setFocusedEntity({ kind: 'node', ip: targetIp });
    flashFeedback(
      isKo
        ? `경로 추적 완료 (${traceRes.hops.length}홉)`
        : `Traced ${traceRes.hops.length} hops`
    );
  };

  const handleReprobeTraceHops = async () => {
    if (!effectiveTrace || isProbingTraceHops) return;
    const hopIps = effectiveTrace.hops.map((h) => h.ip).filter((ip): ip is string => Boolean(ip));
    if (hopIps.length === 0) return;
    setIsProbingTraceHops(true);
    setTraceError(null);
    const probeResp = await probeTopologyHopsLive({ ips: hopIps, timeoutMs: 700 });
    setIsProbingTraceHops(false);
    if (!probeResp.success) {
      setTraceError(probeResp.error || (isKo ? '홉 상태 재진단 실패' : 'Hop re-probe failed'));
      return;
    }
    const updated = applyLiveHopProbesToTrace(effectiveTrace, probeResp.results);
    setEffectiveTrace(updated);
    flashFeedback(isKo ? '홉 RTT·도달성 갱신됨' : 'Hop RTT updated');
  };

  const handleClearTrace = () => {
    if (traceAbortRef.current) {
      traceAbortRef.current.abort();
      traceAbortRef.current = null;
    }
    setIsTracingPath(false);
    setTraceError(null);
    setEffectiveTrace(null);
    if (focusedEntity?.kind === 'node' && focusedEntity.ip.startsWith('trace-timeout:')) {
      setFocusedEntity(null);
    }
  };

  const handleRunNativeGuard = async () => {
    if (!featureGates.topologySecurityPro) {
      onRequirePro('topologySecurityPro', `${config.subnet}.0/24`);
      return;
    }
    setIsAnalyzingNative(true);
    setNativeError(null);
    const current = graph.nodes
      .filter(
        (n) =>
          n.isActive !== false &&
          !n.isUnmanagedHub &&
          !n.isTraceTimeout &&
          !n.ip.startsWith('lldp:')
      )
      .map((n) => ({
        ip: n.ip,
        mac: n.mac,
        hostname: n.label,
        vendor: n.vendor,
        deviceType: n.deviceType,
        latency: n.latencyMs,
        openPorts: n.openPorts || [],
        isHost: n.isHost,
        isGateway: n.tier === 'gateway',
        isProxyArp: n.riskState === 'proxy_arp',
        isConflict: n.riskState === 'conflict',
        isSoftTrust: n.riskState === 'soft_trust',
        isIntruder: n.riskState === 'intruder',
        vlanTag: n.vlanTag,
      }));
    const overlay = await fetchNativeTopologyMap({
      subnet: config.subnet,
      vlanTag,
      gatewayIp: graph.gatewayIp,
      current,
      baseline: [],
    });
    if (overlay) {
      setNativeOverlay(overlay);
      flashFeedback(isKo ? '보안 상관분석 완료' : 'Native Guard updated');
    } else {
      setNativeError(
        isKo
          ? '네이티브 보안 분석 응답이 지연되었습니다. 다시 시도해 주세요.'
          : 'Native topology guard unavailable. Please retry.'
      );
    }
    setIsAnalyzingNative(false);
  };

  const handleInspectorRemoteAction = async (
    ip: string,
    action: RemoteActionType,
    port?: number
  ) => {
    if (onRemoteAction) {
      setIsExecutingAction(true);
      try {
        await onRemoteAction(ip, action, port);
      } finally {
        setIsExecutingAction(false);
      }
      return;
    }
    setIsExecutingAction(true);
    try {
      const res = await executeRemoteAction(ip, action, port);
      flashFeedback(res.message);
    } finally {
      setIsExecutingAction(false);
    }
  };

  const getFilteredExportEdgeIds = (): Set<string> | undefined => {
    if (edgeHealthFilter === 'all') return undefined;
    const allowed = new Set<string>();
    graph.edges.forEach((edge) => {
      const cached = rawEdgeTelemetryById.get(edge.id);
      if (cached) {
        if (matchesTopologyEdgeHealthFilter(cached.filterHealthStatus, edgeHealthFilter)) {
          allowed.add(edge.id);
        }
        return;
      }
      const rawTraffic = resolveTopologyEdgeTraffic(
        edge,
        snmpL2Map,
        portTrafficRates,
        bwThresholds
      );
      const rawHealth = resolveTopologyEdgeHealthOverlay(
        edge,
        snmpL2Map,
        portErrorRates,
        linkFlapLogs,
        macMoveLogs
      );
      const toNode = nodeByIp.get(edge.toIp);
      const status = classifyTopologyEdgeHealthStatus({
        isFaultPathEdge: faultSet.pathEdgeIds.has(edge.id),
        faultEdgeSeverity: faultSet.edgeSeverityById.get(edge.id) ?? null,
        edgeHealth: rawHealth,
        edgeTraffic: rawTraffic,
        isSelectedEdge: focusedEntity?.kind === 'edge' && focusedEntity.edgeId === edge.id,
        isTraceEdge: traceEdgeIds.has(edge.id) || edge.relation === 'trace_hop',
        isTargetActive: toNode?.isActive !== false && !toNode?.isTraceTimeout,
        hasActiveLinkSignal:
          Boolean(rawTraffic) ||
          Boolean(toNode?.isActive) ||
          edge.relation === 'switch_to_switch' ||
          edge.linkOrigin === 'l2_lldp_passive' ||
          edge.linkOrigin === 'snmp_fdb' ||
          edge.linkOrigin === 'lldp_uplink' ||
          (typeof toNode?.latencyMs === 'number' && toNode.latencyMs >= 0),
      });
      if (matchesTopologyEdgeHealthFilter(status, edgeHealthFilter)) {
        allowed.add(edge.id);
      }
    });
    return allowed;
  };

  const handleExportSvg = () => {
    setShowExportPopover(false);
    const markup = buildStandaloneTopologySvg({
      graph,
      visibleNodes: filteredNodes,
      layout,
      theme,
      heatmapEnabled,
      isKo,
      selectedIp: inspectedNodeIp || selectedIp,
      allowedEdgeIds: getFilteredExportEdgeIds(),
    });
    exportTopologyAsSvg(markup, config.subnet, layoutMode);
    flashFeedback(isKo ? 'SVG 저장됨' : 'SVG saved');
  };

  const handleExportPng = async () => {
    setShowExportPopover(false);
    setIsExportingPng(true);
    const markup = buildStandaloneTopologySvg({
      graph,
      visibleNodes: filteredNodes,
      layout,
      theme,
      heatmapEnabled,
      isKo,
      selectedIp: inspectedNodeIp || selectedIp,
      allowedEdgeIds: getFilteredExportEdgeIds(),
    });
    const ok = await exportTopologyAsPng(markup, config.subnet, layoutMode);
    setIsExportingPng(false);
    if (ok) {
      flashFeedback(isKo ? 'PNG 저장됨' : 'PNG saved');
    } else {
      flashFeedback(isKo ? 'PNG 저장에 실패했습니다.' : 'Failed to export PNG');
    }
  };

  const handleExportJson = () => {
    setShowExportPopover(false);
    const jsonText = buildTopologyExportJson({
      graph,
      visibleNodes: filteredNodes,
      layoutMode,
      filterMode,
      allowedEdgeIds: getFilteredExportEdgeIds(),
      edgeHealthFilter,
    });
    exportTopologyAsJson(jsonText, config.subnet, layoutMode);
    flashFeedback(isKo ? '토폴로지 JSON 저장됨' : 'Topology JSON saved');
  };

  const handleExportCsv = () => {
    setShowExportPopover(false);
    const csvText = buildTopologyExportCsv({
      graph,
      visibleNodes: filteredNodes,
      allowedEdgeIds: getFilteredExportEdgeIds(),
    });
    exportTopologyAsCsv(csvText, config.subnet, layoutMode);
    flashFeedback(isKo ? '토폴로지 CSV 저장됨' : 'Topology CSV saved');
  };

  const handleDownloadMinimap = async () => {
    setShowExportPopover(false);
    const svgEl = minimapSvgRef.current;
    if (!svgEl) return;
    setIsExportingMinimap(true);
    const ok = await exportMinimapAsPng({
      svgElement: svgEl,
      width: minimapTransform.miniW,
      height: minimapTransform.miniH,
      theme,
      subnet: config.subnet,
      mode: layoutMode,
      zoomPct: Math.round(camera.zoom * 100),
      isKo,
    });
    setIsExportingMinimap(false);
    if (ok) {
      flashFeedback(isKo ? '미니맵 PNG 저장됨' : 'Minimap PNG saved');
    } else {
      flashFeedback(isKo ? '미니맵 PNG 저장에 실패했습니다.' : 'Failed to export minimap PNG');
    }
  };

  const minimapTransform = useMemo(() => {
    const padWorld = 32;
    const worldMinX = layout.bounds.minX - padWorld;
    const worldMinY = layout.bounds.minY - padWorld;
    const worldW = Math.max(1, layout.bounds.width + padWorld * 2);
    const worldH = Math.max(1, layout.bounds.height + padWorld * 2);
    const miniW = Math.max(80, minimapSize.width);
    const miniH = Math.max(60, minimapSize.height);
    const scale = Math.min(miniW / worldW, miniH / worldH);
    const offsetX = (miniW - worldW * scale) / 2;
    const offsetY = (miniH - worldH * scale) / 2;
    return { worldMinX, worldMinY, worldW, worldH, miniW, miniH, scale, offsetX, offsetY };
  }, [layout.bounds, minimapSize]);

  const minimapViewWindow = useMemo(() => {
    const { worldMinX, worldMinY, scale, offsetX, offsetY } = minimapTransform;
    const viewWorldLeft = -camera.panX / camera.zoom;
    const viewWorldTop = -camera.panY / camera.zoom;
    const viewWorldW = viewportSize.width / camera.zoom;
    const viewWorldH = viewportSize.height / camera.zoom;
    return {
      x: offsetX + (viewWorldLeft - worldMinX) * scale,
      y: offsetY + (viewWorldTop - worldMinY) * scale,
      w: Math.max(14, viewWorldW * scale),
      h: Math.max(10, viewWorldH * scale),
    };
  }, [minimapTransform, camera, viewportSize]);

  const clampCameraToMinimapBounds = useCallback(
    (panX: number, panY: number, zoom: number) => {
      const { worldMinX, worldMinY, worldW, worldH } = minimapTransform;
      const viewCenterX = (viewportSize.width / 2 - panX) / zoom;
      const viewCenterY = (viewportSize.height / 2 - panY) / zoom;
      const clampedCenterX = Math.max(worldMinX, Math.min(worldMinX + worldW, viewCenterX));
      const clampedCenterY = Math.max(worldMinY, Math.min(worldMinY + worldH, viewCenterY));
      return {
        panX: viewportSize.width / 2 - clampedCenterX * zoom,
        panY: viewportSize.height / 2 - clampedCenterY * zoom,
        zoom,
      };
    },
    [minimapTransform, viewportSize]
  );

  const jumpCameraToMinimapClientPos = useCallback(
    (clientX: number, clientY: number) => {
      const el = minimapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const mx = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const my = Math.max(0, Math.min(rect.height, clientY - rect.top));
      const { worldMinX, worldMinY, worldW, worldH, scale, offsetX, offsetY } = minimapTransform;
      const rawWorldX = worldMinX + (mx - offsetX) / scale;
      const rawWorldY = worldMinY + (my - offsetY) / scale;
      const worldX = Math.max(worldMinX, Math.min(worldMinX + worldW, rawWorldX));
      const worldY = Math.max(worldMinY, Math.min(worldMinY + worldH, rawWorldY));
      centerCameraOnPoint({ x: worldX, y: worldY }, camera.zoom);
    },
    [minimapTransform, centerCameraOnPoint, camera.zoom]
  );

  const applyMinimapDragMove = useCallback(
    (clientX: number, clientY: number) => {
      const session = minimapDragRef.current;
      if (!session) return;
      if (session.mode === 'window') {
        const dx = clientX - session.startClientX;
        const dy = clientY - session.startClientY;
        const dWorldX = dx / session.scale;
        const dWorldY = dy / session.scale;
        const nextPanX = session.origPanX - dWorldX * session.zoom;
        const nextPanY = session.origPanY - dWorldY * session.zoom;
        setCamera(clampCameraToMinimapBounds(nextPanX, nextPanY, session.zoom));
      } else {
        jumpCameraToMinimapClientPos(clientX, clientY);
      }
    },
    [clampCameraToMinimapBounds, jumpCameraToMinimapClientPos]
  );

  useEffect(() => {
    if (!isMinimapDragging) return;
    const onWinPointerMove = (ev: PointerEvent) => {
      applyMinimapDragMove(ev.clientX, ev.clientY);
    };
    const endDrag = () => {
      minimapDragRef.current = null;
      setIsMinimapDragging(false);
    };
    window.addEventListener('pointermove', onWinPointerMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, [isMinimapDragging, applyMinimapDragMove]);

  const surfaceCls =
    theme === 'beige'
      ? 'bg-[#fcf8f2] border-[#dcc7a1] text-[#3d2711]'
      : theme === 'white'
      ? 'bg-white border-slate-200 text-slate-900'
      : theme === 'gray'
      ? 'bg-zinc-900 border-zinc-800 text-zinc-100'
      : 'bg-slate-900 border-slate-800 text-slate-100';

  const floatingSurfaceCls =
    theme === 'beige'
      ? 'bg-[#f8f1e4]/95 border-[#d8c198] text-[#3d2711]'
      : theme === 'white'
      ? 'bg-white/95 border-slate-200 text-slate-900'
      : theme === 'gray'
      ? 'bg-zinc-900/95 border-zinc-700 text-zinc-100'
      : 'bg-slate-950/92 border-slate-800 text-slate-100';

  const mutedCls =
    theme === 'beige'
      ? 'text-[#5c4328]'
      : theme === 'white'
      ? 'text-slate-600'
      : 'text-slate-300';

  const canvasBgCls =
    theme === 'beige'
      ? 'bg-[#f6efe2]'
      : theme === 'white'
      ? 'bg-slate-50'
      : theme === 'gray'
      ? 'bg-zinc-950'
      : 'bg-[#070d19]';

  const anomalyCount = graph.nodes.filter(
    (n) => n.riskState === 'conflict' || n.riskState === 'intruder'
  ).length;
  const proxyCount = graph.nodes.filter((n) => n.riskState === 'proxy_arp').length;
  const softTrustCount = graph.nodes.filter((n) => n.riskState === 'soft_trust').length;
  const l2MappedCount = graph.nodes.filter((n) =>
    Boolean(n.isSwitch || n.switchPort || n.isUnmanagedHub)
  ).length;
  const unmanagedHubCount = graph.nodes.filter((n) =>
    Boolean(n.isUnmanagedHub || n.isCustomUnmanagedHub)
  ).length;
  const virtualCount = graph.nodes.filter((n) => Boolean(n.tier === 'vm' || n.isVirtualHost)).length;

  const hasMultiBlockSubnet = useMemo(() => {
    const thirds = new Set(
      graph.nodes
        .filter((n) => !n.isUnmanagedHub && !n.isTraceTimeout && !n.ip.startsWith('lldp:'))
        .map((n) => n.ip.split('.').slice(0, 3).join('.'))
    );
    return thirds.size > 1;
  }, [graph.nodes]);

  const hoveredNode = hoveredIp ? nodeByIp.get(hoveredIp) || null : null;
  const inspectedNode = inspectedNodeIp ? nodeByIp.get(inspectedNodeIp) || null : null;

  const filterOptions: Array<{
    id: EdgeFilterMode;
    labelKo: string;
    labelEn: string;
    count: number;
  }> = [
    { id: 'all', labelKo: '전체', labelEn: 'All', count: graph.nodes.length },
    {
      id: 'fault_warning',
      labelKo: '장애·경고 경로',
      labelEn: 'Fault / Warning',
      count: faultSet.faultNodeIds.size,
    },
    { id: 'threats', labelKo: '위협·충돌', labelEn: 'Threats', count: anomalyCount },
    { id: 'proxy_arp', labelKo: 'Proxy-ARP', labelEn: 'Proxy-ARP', count: proxyCount },
    { id: 'soft_trust', labelKo: '유예·신뢰', labelEn: 'Soft-Trust', count: softTrustCount },
    { id: 'l2_mapped', labelKo: 'L2 스위치·포트', labelEn: 'L2 Switch/Port', count: l2MappedCount },
    { id: 'unmanaged_hub', labelKo: '비관리형 허브', labelEn: 'Unmanaged Hubs', count: unmanagedHubCount },
    { id: 'virtual', labelKo: '가상화·VM', labelEn: 'VM & Host', count: virtualCount },
  ];

  const activeFilterMeta = filterOptions.find((f) => f.id === filterMode);

  if (graph.nodes.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className={`max-w-md w-full p-6 rounded-xl border text-center space-y-3 ${surfaceCls}`}>
          <GitFork className="w-8 h-8 text-sky-500 mx-auto" />
          <h3 className="text-sm font-bold text-balance">
            {isKo ? '표시할 토폴로지 노드가 없습니다' : 'No Topology Nodes to Visualize'}
          </h3>
          <p className={`text-xs leading-relaxed ${mutedCls}`}>
            {isKo
              ? '서브넷 스캔을 먼저 실행하면 게이트웨이, 스위치, 가상화 호스트, 단말 간 다단계 계층 토폴로지와 경로 추적을 시각화합니다.'
              : 'Run a subnet scan to visualize multi-tier gateway, switch, virtualization host, and endpoint topology with path tracing.'}
          </p>
          <button
            type="button"
            disabled={isScanning}
            onClick={onStartScan}
            className="px-4 py-2.5 min-h-[44px] rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isKo ? '현재 대역 스캔 시작' : 'Start Subnet Scan'}
          </button>
        </div>
      </div>
    );
  }

  // Deduplicated edges (respecting collapsed clusters and collapsed subtrees)
  const renderedEdges: RenderedTopologyEdge[] = [];
  const seenClusterPairs = new Set<string>();

  graph.edges.forEach((edge) => {
    if (!filteredNodeSet.has(edge.fromIp) || !filteredNodeSet.has(edge.toIp)) return;
    const fromHidden = layout.hiddenNodeIps.has(edge.fromIp);
    const toHidden = layout.hiddenNodeIps.has(edge.toIp);
    if (layoutMode !== 'cluster' && (fromHidden || toHidden)) return;

    const fromCid = layout.nodeToClusterId.get(edge.fromIp);
    const toCid = layout.nodeToClusterId.get(edge.toIp);
    if (fromHidden && toHidden && fromCid && fromCid === toCid) return;

    const p1 =
      fromHidden && fromCid
        ? (() => {
            const cl = clusterById.get(fromCid);
            return cl ? { x: cl.anchorX, y: cl.anchorY } : layout.posMap.get(edge.fromIp);
          })()
        : layout.posMap.get(edge.fromIp);
    const p2 =
      toHidden && toCid
        ? (() => {
            const cl = clusterById.get(toCid);
            return cl ? { x: cl.anchorX, y: cl.anchorY } : layout.posMap.get(edge.toIp);
          })()
        : layout.posMap.get(edge.toIp);

    if (!p1 || !p2) return;
    if (fromHidden || toHidden) {
      const ck = `${fromHidden ? fromCid : edge.fromIp}->${toHidden ? toCid : edge.toIp}`;
      if (seenClusterPairs.has(ck)) return;
      seenClusterPairs.add(ck);
    }

    renderedEdges.push({
      key: edge.id,
      p1,
      p2,
      fromIp: edge.fromIp,
      toIp: edge.toIp,
      edgeId: edge.id,
      relation: edge.relation,
      linkOrigin: edge.linkOrigin,
      toLatencyMs: nodeByIp.get(edge.toIp)?.latencyMs,
      label: edge.label,
    });
  });

  const rawEdgeTelemetryById = new Map<string, RenderedEdgeTelemetry>();
  const edgeHealthFilterCounts: TopologyEdgeHealthCounts = {
    totalActive: 0,
    healthy: 0,
    poe: 0,
    warn: 0,
    critical: 0,
  };
  let edgeHealthFilterMatchedCount = 0;

  renderedEdges.forEach((edge) => {
    const rawTraffic = resolveTopologyEdgeTraffic(
      edge,
      snmpL2Map,
      portTrafficRates,
      bwThresholds
    );
    const rawHealth = resolveTopologyEdgeHealthOverlay(
      edge,
      snmpL2Map,
      portErrorRates,
      linkFlapLogs,
      macMoveLogs
    );
    const isFaultPathEdge = faultSet.pathEdgeIds.has(edge.edgeId);
    const faultEdgeSev = faultSet.edgeSeverityById.get(edge.edgeId);
    const isSelectedEdge =
      focusedEntity?.kind === 'edge' && focusedEntity.edgeId === edge.edgeId;
    const isTraceEdge = traceEdgeIds.has(edge.edgeId) || edge.relation === 'trace_hop';
    const toNode = nodeByIp.get(edge.toIp);
    const isTargetActive = toNode?.isActive !== false && !toNode?.isTraceTimeout;
    const hasActiveLinkSignal =
      Boolean(rawTraffic) ||
      Boolean(toNode?.isActive) ||
      edge.relation === 'switch_to_switch' ||
      edge.linkOrigin === 'l2_lldp_passive' ||
      edge.linkOrigin === 'snmp_fdb' ||
      edge.linkOrigin === 'lldp_uplink' ||
      (typeof edge.toLatencyMs === 'number' && edge.toLatencyMs >= 0);

    const filterHealthStatus = classifyTopologyEdgeHealthStatus({
      isFaultPathEdge,
      faultEdgeSeverity: faultEdgeSev ?? null,
      edgeHealth: rawHealth,
      edgeTraffic: rawTraffic,
      isSelectedEdge,
      isTraceEdge,
      isTargetActive,
      hasActiveLinkSignal,
    });

    rawEdgeTelemetryById.set(edge.edgeId, {
      rawTraffic,
      rawHealth,
      isFaultPathEdge,
      faultEdgeSev,
      isSelectedEdge,
      isTraceEdge,
      isTargetActive,
      hasActiveLinkSignal,
      filterHealthStatus,
    });

    if (filterHealthStatus !== 'idle') {
      edgeHealthFilterCounts.totalActive += 1;
    }
    if (filterHealthStatus === 'healthy' || filterHealthStatus === 'trace') {
      edgeHealthFilterCounts.healthy += 1;
    } else if (filterHealthStatus === 'poe') {
      edgeHealthFilterCounts.poe += 1;
    } else if (filterHealthStatus === 'warn') {
      edgeHealthFilterCounts.warn += 1;
    } else if (filterHealthStatus === 'critical') {
      edgeHealthFilterCounts.critical += 1;
    }
    if (matchesTopologyEdgeHealthFilter(filterHealthStatus, edgeHealthFilter)) {
      edgeHealthFilterMatchedCount += 1;
    }
  });

  const activeHealthFilterMeta = TOPOLOGY_EDGE_HEALTH_FILTER_PRESETS.find(
    (p) => p.id === edgeHealthFilter
  );

  const zoomPct = Math.round(camera.zoom * 100);
  const totalCollapsedCount =
    layoutMode === 'cluster' ? collapsedClusters.size : collapsedParents.size;
  const sortedBatchIps = Array.from(effectiveBatchIps).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );
  const batchOnlineCount = sortedBatchIps.filter((ip) => {
    const dev = results[ip];
    return dev?.status === 'active' || nodeByIp.get(ip)?.isActive;
  }).length;
  const batchWolEligibleCount = sortedBatchIps.filter((ip) => {
    const mac = results[ip]?.device?.mac || nodeByIp.get(ip)?.mac;
    return Boolean(mac && mac !== 'Unknown');
  }).length;
  const hasPersistableState =
    hasCustomPositions || collapsedParents.size > 0 || collapsedClusters.size > 0;

  return (
    <div
      ref={rootContainerRef}
      data-topology-expanded={isExpandedFullScreen ? 'true' : 'false'}
      className={
        isExpandedFullScreen
          ? `fixed inset-0 z-[80] flex flex-col min-h-0 p-2 md:p-3 gap-2 overflow-hidden ${canvasBgCls}`
          : 'flex-1 flex flex-col min-h-0 p-2 md:p-3 gap-2 overflow-hidden'
      }
    >
      {/* Responsive Single/Wrapped Primary Toolbar (safe at 130% text zoom) */}
      <div
        data-topology-ui="true"
        className={`px-2.5 md:px-3 py-1.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 shrink-0 ${surfaceCls}`}
      >
        {/* Zone 1: Layout Switcher */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-md border border-current/15 shrink-0">
          {(
            [
              {
                id: 'hierarchical' as TopologyLayoutMode,
                labelKo: '계층형',
                labelEn: 'Hierarchy',
                icon: <GitFork className="w-3.5 h-3.5 shrink-0" />,
              },
              {
                id: 'cluster' as TopologyLayoutMode,
                labelKo: '그룹형',
                labelEn: 'Cluster',
                icon: <Layers className="w-3.5 h-3.5 shrink-0" />,
              },
              {
                id: 'radial' as TopologyLayoutMode,
                labelKo: '방사형',
                labelEn: 'Radial',
                icon: <Disc className="w-3.5 h-3.5 shrink-0" />,
              },
            ]
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setLayoutMode(m.id)}
              className={`px-2.5 py-1.5 md:py-1 rounded text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                layoutMode === m.id ? 'bg-sky-600 text-white' : 'opacity-75 hover:opacity-100'
              }`}
            >
              {m.icon}
              <span>{isKo ? m.labelKo : m.labelEn}</span>
            </button>
          ))}
        </div>

        {/* Zone 2: Unified Instant Search + Jump Dropdown + Match Stepper */}
        <div
          data-topology-search="true"
          className="relative flex items-center gap-1.5 flex-1 min-w-[170px] max-w-sm"
        >
          <div className="relative flex-1 min-w-0">
            <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${mutedCls}`} />
            <input
              ref={searchInputRef}
              type="text"
              data-testid="topology-search-input"
              value={searchQuery}
              onFocus={() => setSearchDropdownOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  if (searchMatches.length > 0) {
                    setSearchDropdownOpen(true);
                    setFocusedMatchIdx((prev) => (prev + 1) % searchMatches.length);
                  }
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  if (searchMatches.length > 0) {
                    setSearchDropdownOpen(true);
                    setFocusedMatchIdx((prev) => (prev - 1 + searchMatches.length) % searchMatches.length);
                  }
                } else if (e.key === 'Enter' && searchMatches.length > 0) {
                  e.preventDefault();
                  if (searchDropdownOpen) {
                    const target = searchMatches[focusedMatchIdx] || searchMatches[0];
                    handleJumpToSearchMatch(target);
                  } else {
                    handleStepMatch(e.shiftKey ? -1 : 1);
                  }
                } else if (e.key === 'Escape') {
                  if (searchDropdownOpen) {
                    setSearchDropdownOpen(false);
                  } else if (searchQuery) {
                    setSearchQuery('');
                  } else {
                    searchInputRef.current?.blur();
                  }
                }
              }}
              placeholder={isKo ? '장치·별칭·스위치·포트 (/)' : 'Device, switch, port (/)'}
              className={`w-full pl-8 pr-6 py-1 rounded-md border text-[11px] font-mono bg-transparent outline-none focus:border-sky-500 ${
                isLight ? 'border-slate-300' : 'border-slate-700'
              }`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchDropdownOpen(false);
                }}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                title={isKo ? '검색 초기화' : 'Clear search'}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          {normalizedQuery && (
            <div className="flex items-center gap-0.5 shrink-0 font-mono tabular-nums text-[10.5px]">
              <span className={`px-1 ${searchMatches.length > 0 ? 'text-sky-500 font-bold' : mutedCls}`}>
                {searchMatches.length > 0 ? `${focusedMatchIdx + 1}/${searchMatches.length}` : '0'}
              </span>
              <button
                type="button"
                disabled={searchMatches.length === 0}
                onClick={() => handleStepMatch(-1)}
                className="p-1 rounded border border-current/15 hover:border-sky-500/60 disabled:opacity-35 cursor-pointer"
                title={isKo ? '이전 일치 노드' : 'Previous match'}
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={searchMatches.length === 0}
                onClick={() => handleStepMatch(1)}
                className="p-1 rounded border border-current/15 hover:border-sky-500/60 disabled:opacity-35 cursor-pointer"
                title={isKo ? '다음 일치 노드' : 'Next match'}
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Instant Search & Jump Popover Dropdown */}
          {searchDropdownOpen && normalizedQuery && (
            <div
              data-testid="topology-search-dropdown"
              className={`absolute left-0 top-full mt-1.5 w-full min-w-[260px] sm:min-w-[290px] max-w-[92vw] max-h-72 overflow-y-auto rounded-lg border shadow-2xl z-50 p-1.5 space-y-0.5 ${floatingSurfaceCls}`}
            >
              {searchMatches.length === 0 ? (
                <div className={`px-2.5 py-2 text-[11px] ${mutedCls}`}>
                  {isKo
                    ? '일치하는 장치, 스위치 또는 포트가 없습니다.'
                    : 'No matching device, switch, or port found.'}
                </div>
              ) : (
                <>
                  <div className={`px-2 py-1 text-[10px] font-mono tabular-nums flex items-center justify-between ${mutedCls}`}>
                    <span>
                      {isKo
                        ? `즉시 이동 ${Math.min(12, searchMatches.length)} / ${searchMatches.length}건`
                        : `Quick jump ${Math.min(12, searchMatches.length)} of ${searchMatches.length}`}
                    </span>
                    <span>Enter</span>
                  </div>
                  {searchMatches.slice(0, 12).map((m, idx) => {
                    const isActive = idx === focusedMatchIdx;
                    const fault = faultSet.reasonsByIp.get(m.ip);
                    const catLabel =
                      m.category === 'switch'
                        ? isKo
                          ? '스위치'
                          : 'Switch'
                        : m.category === 'port'
                        ? isKo
                          ? '포트'
                          : 'Port'
                        : isKo
                        ? '장치'
                        : 'Device';
                    return (
                      <button
                        key={m.ip}
                        type="button"
                        data-testid={`topology-jump-item-${m.ip}`}
                        onMouseEnter={() => setFocusedMatchIdx(idx)}
                        onClick={() => handleJumpToSearchMatch(m)}
                        className={`w-full px-2.5 py-1.5 rounded-md text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-sky-600 text-white'
                            : isLight
                            ? 'hover:bg-slate-100'
                            : 'hover:bg-white/10'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0 text-[11px]">
                            <span
                              className={`font-mono text-[10px] font-bold shrink-0 ${
                                isActive
                                  ? 'text-sky-100'
                                  : m.category === 'switch'
                                  ? 'text-cyan-500'
                                  : m.category === 'port'
                                  ? 'text-amber-500'
                                  : 'text-sky-500'
                              }`}
                            >
                              {catLabel}
                            </span>
                            <span aria-hidden="true" className="opacity-45">·</span>
                            <span className="font-mono tabular-nums font-bold truncate">
                              {m.ip}
                            </span>
                            {fault && (
                              <AlertTriangle
                                className={`w-3 h-3 shrink-0 ${
                                  isActive
                                    ? 'text-amber-200'
                                    : fault.severity === 'critical'
                                    ? 'text-rose-500'
                                    : 'text-amber-500'
                                }`}
                              />
                            )}
                          </div>
                          <div
                            className={`text-[10.5px] truncate ${
                              isActive ? 'text-sky-50' : mutedCls
                            }`}
                          >
                            {m.aliasName || m.node.label}
                            {m.portLabel ? ` · ${m.portLabel}` : ''}
                            {` · ${isKo ? m.matchReasonKo : m.matchReasonEn}`}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-mono shrink-0 ${
                            isActive ? 'text-white font-bold' : mutedCls
                          }`}
                        >
                          {m.isHiddenByFilter
                            ? isKo
                              ? '필터해제→'
                              : 'Unfilter→'
                            : isKo
                            ? '이동→'
                            : 'Jump→'}
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>

        {/* Zone 3: Slim Popovers + Pro Gates */}
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {/* Filter Popover */}
          <div className="relative hidden md:block" data-topology-popover="true">
            <button
              type="button"
              onClick={() => {
                setShowExportPopover(false);
                setShowFilterPopover((v) => !v);
              }}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                filterMode !== 'all' || vlanFilter !== 'all'
                  ? 'bg-sky-600 border-sky-500 text-white'
                  : 'border-current/20 opacity-85 hover:opacity-100'
              }`}
            >
              <Filter className="w-3.5 h-3.5 shrink-0" />
              <span>
                {filterMode === 'all'
                  ? vlanFilter !== 'all'
                    ? `V${vlanFilter}`
                    : isKo
                    ? '필터'
                    : 'Filter'
                  : `${isKo ? activeFilterMeta?.labelKo : activeFilterMeta?.labelEn}${vlanFilter !== 'all' ? ` · V${vlanFilter}` : ''}`}
              </span>
              <ChevronDown className="w-3 h-3 opacity-70 shrink-0" />
            </button>

            {showFilterPopover && (
              <div
                className={`absolute right-0 mt-1.5 w-60 p-1.5 rounded-lg border shadow-xl z-50 space-y-0.5 ${floatingSurfaceCls}`}
              >
                {filterOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setFilterMode(opt.id);
                      setShowFilterPopover(false);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2 text-[11.5px] cursor-pointer transition-colors ${
                      filterMode === opt.id
                        ? 'bg-sky-600 text-white font-semibold'
                        : isLight
                        ? 'hover:bg-slate-100'
                        : 'hover:bg-white/5'
                    }`}
                  >
                    <span className="truncate">{isKo ? opt.labelKo : opt.labelEn}</span>
                    <span className="font-mono tabular-nums text-[10.5px] opacity-80">
                      {opt.count}
                    </span>
                  </button>
                ))}
                {availableVlans.length > 0 && (
                  <div className="pt-1.5 mt-1 border-t border-current/15 px-1.5 pb-1">
                    <label className="block text-[10px] font-bold opacity-75 mb-1">
                      {isKo ? 'VLAN ID 필터' : 'VLAN Filter'}
                    </label>
                    <select
                      data-testid="topology-vlan-filter-popover"
                      value={vlanFilter === 'all' ? 'all' : String(vlanFilter)}
                      onChange={(e) => {
                        const v = e.target.value;
                        setVlanFilter(v === 'all' ? 'all' : Number(v));
                        setShowFilterPopover(false);
                      }}
                      className={`w-full px-2 py-1 rounded border text-[11px] font-mono ${
                        isLight
                          ? 'bg-white border-slate-300 text-slate-900'
                          : 'bg-slate-900 border-slate-700 text-slate-100'
                      }`}
                    >
                      <option value="all">{isKo ? '전체 VLAN' : 'All VLANs'}</option>
                      {availableVlans.map((vid) => (
                        <option key={vid} value={vid}>
                          {`VLAN ${vid}${vlanDeviceCounts[vid] ? ` (${vlanDeviceCounts[vid]})` : ''}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Standalone VLAN Filter Dropdown (always accessible on desktop toolbar) */}
          <div className="hidden md:flex items-center">
            <select
              data-testid="topology-vlan-filter"
              aria-label={isKo ? 'VLAN ID별 활성 장치 필터' : 'Filter active devices by VLAN ID'}
              value={vlanFilter === 'all' ? 'all' : String(vlanFilter)}
              disabled={availableVlans.length === 0}
              onChange={(e) => {
                const v = e.target.value;
                setVlanFilter(v === 'all' ? 'all' : Number(v));
              }}
              title={
                availableVlans.length === 0
                  ? isKo
                    ? '감지된 VLAN ID가 아직 없습니다 (SNMP L2 매핑 또는 VLAN 스캔 후 활성화)'
                    : 'No VLAN IDs detected yet (run SNMP L2 mapping or VLAN scan)'
                  : isKo
                  ? '선택한 VLAN ID 소속 활성 장치만 토폴로지에 표시합니다'
                  : 'Filter active devices by VLAN ID'
              }
              className={`px-2 py-1 rounded-md border text-[11px] font-mono font-semibold cursor-pointer transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${
                vlanFilter !== 'all'
                  ? 'bg-sky-600 border-sky-500 text-white'
                  : isLight
                  ? 'bg-white/90 border-slate-300 text-slate-800 hover:border-slate-400'
                  : 'bg-slate-900/90 border-slate-700 text-slate-200 hover:border-slate-500'
              }`}
            >
              <option value="all">
                {availableVlans.length === 0
                  ? isKo
                    ? 'VLAN: 전체 (미감지)'
                    : 'VLAN: All (None)'
                  : isKo
                  ? `VLAN: 전체 (${availableVlans.length})`
                  : `VLAN: All (${availableVlans.length})`}
              </option>
              {availableVlans.map((vid) => (
                <option key={vid} value={vid}>
                  {`VLAN ${vid}${vlanDeviceCounts[vid] ? ` (${vlanDeviceCounts[vid]})` : ''}`}
                </option>
              ))}
            </select>
          </div>

          {/* Fault & Warning Path Highlight Toggle */}
          <button
            type="button"
            data-testid="topology-fault-path-toggle"
            aria-pressed={faultHighlightEnabled}
            onClick={() => setFaultHighlightEnabled((v) => !v)}
            className={`hidden md:flex px-2.5 py-1 rounded-md border text-[11px] font-bold items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              faultHighlightEnabled
                ? faultSet.criticalNodeIds.size > 0
                  ? 'bg-rose-600 border-rose-500 text-white'
                  : 'bg-amber-500 border-amber-400 text-slate-950'
                : faultSet.faultNodeIds.size > 0
                ? isLight
                  ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                : 'border-current/20 opacity-85 hover:opacity-100'
            }`}
            title={
              isKo
                ? '장애·지연·패킷손실·포트오류 노드와 게이트웨이까지의 업링크 경로를 강조합니다 (단축키 H)'
                : 'Highlight fault/warning nodes and their uplink path to gateway (Key H)'
            }
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{isKo ? '장애 경로' : 'Fault Path'}</span>
            {faultSet.faultNodeIds.size > 0 && (
              <span className="font-mono tabular-nums text-[10.5px]">
                {faultSet.faultNodeIds.size}
              </span>
            )}
          </button>

          {/* RTT Heatmap Toggle */}
          <button
            type="button"
            onClick={() => setHeatmapEnabled((v) => !v)}
            className={`hidden md:flex px-2.5 py-1 rounded-md border text-[11px] font-bold items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              heatmapEnabled
                ? 'bg-emerald-600 border-emerald-500 text-white'
                : 'border-current/20 opacity-85 hover:opacity-100'
            }`}
            title={
              isKo
                ? '응답 지연시간(RTT ms) 기반 링크/노드 색상 히트맵 (단축키 R)'
                : 'Toggle RTT latency heatmap (Key R)'
            }
          >
            <Activity className="w-3.5 h-3.5 shrink-0" />
            <span>{isKo ? 'RTT' : 'RTT'}</span>
          </button>

          {/* Bandwidth Bottleneck Link Overlay Toggle */}
          <button
            type="button"
            data-testid="topology-traffic-overlay-toggle"
            aria-pressed={trafficOverlayEnabled}
            onClick={() => setTrafficOverlayEnabled((v) => !v)}
            className={`hidden md:flex px-2.5 py-1 rounded-md border text-[11px] font-bold items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              trafficOverlayEnabled
                ? 'bg-cyan-600 border-cyan-500 text-white'
                : 'border-current/20 opacity-85 hover:opacity-100'
            }`}
            title={
              isKo
                ? 'SNMP 실시간 링크 대역폭 색상 및 병목 강조 (단축키 T)'
                : 'Color links by live SNMP bandwidth & bottlenecks (Key T)'
            }
          >
            <Cable className="w-3.5 h-3.5 shrink-0" />
            <span>{isKo ? '대역폭' : 'Traffic'}</span>
          </button>

          {/* PoE / CRC / Flap / MAC-Move Health Overlay Toggle */}
          <button
            type="button"
            data-testid="topology-health-overlay-toggle"
            aria-pressed={healthOverlayEnabled}
            onClick={() => setHealthOverlayEnabled((v) => !v)}
            className={`hidden md:flex px-2.5 py-1 rounded-md border text-[11px] font-bold items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              healthOverlayEnabled
                ? 'bg-amber-600 border-amber-500 text-white'
                : 'border-current/20 opacity-85 hover:opacity-100'
            }`}
            title={
              isKo
                ? '링크 위 PoE 전력·장애, CRC/오류 패킷, 링크 플랩 및 MAC 이동 오버레이 표시'
                : 'Overlay PoE draw/faults, CRC errors, link flaps, and MAC moves on links'
            }
          >
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span>PoE·CRC</span>
          </button>

          {/* Link Health Status Filter Presets (Healthy | PoE | Warning | Critical) */}
          <div
            data-testid="topology-edge-health-filter-bar"
            role="group"
            aria-label={
              isKo
                ? '링크 상태별 활성 엣지 빠른 필터'
                : 'Filter active topology edges by link health status'
            }
            title={
              isKo
                ? '링크 상태 프리셋(정상 · PoE · 주의 · 심각)으로 활성 엣지를 빠르게 필터링합니다'
                : 'Quickly filter active topology edges by link health status (Healthy, PoE, Warning, Critical)'
            }
            className="hidden md:flex items-center rounded-md border border-current/20 overflow-hidden shrink-0"
          >
            <span
              className="px-1.5 py-1 flex items-center gap-1 text-[10.5px] font-bold opacity-75 border-r border-current/15 select-none"
              aria-hidden="true"
            >
              <Activity className="w-3 h-3 shrink-0" />
              <span className="hidden xl:inline">{isKo ? '링크' : 'Link'}</span>
            </span>
            {TOPOLOGY_EDGE_HEALTH_FILTER_PRESETS.map((preset) => {
              const active = edgeHealthFilter === preset.id;
              const count =
                preset.id === 'all'
                  ? edgeHealthFilterCounts.totalActive
                  : preset.id === 'healthy'
                  ? edgeHealthFilterCounts.healthy
                  : preset.id === 'poe'
                  ? edgeHealthFilterCounts.poe
                  : preset.id === 'warn'
                  ? edgeHealthFilterCounts.warn
                  : edgeHealthFilterCounts.critical;
              const dotColor =
                active && (preset.id === 'poe' || preset.id === 'warn')
                  ? '#0f172a'
                  : active
                  ? '#ffffff'
                  : preset.swatch;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`topology-health-filter-${preset.id}`}
                  aria-pressed={active}
                  onClick={() => handleSelectEdgeHealthFilter(preset.id)}
                  title={
                    isKo
                      ? `${preset.labelKo} 링크 필터 (${count}개)`
                      : `Filter ${preset.labelEn} links (${count})`
                  }
                  className={`px-2 py-1 text-[10.5px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors border-r last:border-r-0 border-current/15 ${
                    active
                      ? preset.activeBgClass
                      : 'opacity-80 hover:opacity-100 hover:bg-current/5'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: dotColor,
                      boxShadow: !active && count > 0 ? `0 0 6px ${preset.swatch}` : undefined,
                    }}
                    aria-hidden="true"
                  />
                  <span>{isKo ? preset.shortKo : preset.shortEn}</span>
                  <span className="font-mono tabular-nums text-[10px] opacity-80">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Timeline Replay Toggle (v2.15.0) */}
          <button
            type="button"
            data-testid="topology-replay-toggle"
            aria-pressed={replayOpen}
            onClick={() => {
              setReplayOpen((prev) => {
                const next = !prev;
                if (next && replayFrames.length > 0 && replayIndex < 0) {
                  setReplayIndex(replayFrames.length - 1);
                }
                if (!next) {
                  setReplayPlaying(false);
                }
                return next;
              });
            }}
            className={`hidden md:flex px-2.5 py-1 rounded-md border text-[11px] font-bold items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              replayOpen
                ? 'bg-violet-600 border-violet-500 text-white'
                : 'border-current/20 opacity-85 hover:opacity-100'
            }`}
            title={
              isKo
                ? '폴링 기반 스냅샷 참고 기록 재생·현재 비교 (실시간 패킷 캡처 아님)'
                : 'Replay polling-based reference snapshots vs live state (not packet capture)'
            }
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>{isKo ? '타임라인' : 'Replay'}</span>
          </button>

          {/* Export Popover */}
          <div className="relative hidden md:block" data-topology-popover="true">
            <button
              type="button"
              onClick={() => {
                setShowFilterPopover(false);
                setShowExportPopover((v) => !v);
              }}
              className="px-2.5 py-1 rounded-md border border-current/20 opacity-85 hover:opacity-100 text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{isKo ? '내보내기' : 'Export'}</span>
            </button>

            {showExportPopover && (
              <div
                className={`absolute right-0 mt-1.5 w-44 p-1.5 rounded-lg border shadow-xl z-50 space-y-0.5 ${floatingSurfaceCls}`}
              >
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className={`w-full px-2.5 py-1.5 rounded-md text-left text-[11.5px] font-medium cursor-pointer ${
                    isLight ? 'hover:bg-slate-100' : 'hover:bg-white/5'
                  }`}
                >
                  {isKo ? '벡터 SVG 저장' : 'Export Vector SVG'}
                </button>
                <button
                  type="button"
                  disabled={isExportingPng}
                  onClick={handleExportPng}
                  className={`w-full px-2.5 py-1.5 rounded-md text-left text-[11.5px] font-medium cursor-pointer disabled:opacity-50 ${
                    isLight ? 'hover:bg-slate-100' : 'hover:bg-white/5'
                  }`}
                >
                  {isExportingPng
                    ? isKo
                      ? 'PNG 렌더링 중...'
                      : 'Rendering PNG...'
                    : isKo
                    ? '고해상도 2× PNG'
                    : 'Export 2× PNG'}
                </button>
                {showMinimap && (
                  <button
                    type="button"
                    disabled={isExportingMinimap}
                    onClick={handleDownloadMinimap}
                    className={`w-full px-2.5 py-1.5 rounded-md text-left text-[11.5px] font-medium cursor-pointer disabled:opacity-50 ${
                      isLight ? 'hover:bg-slate-100' : 'hover:bg-white/5'
                    }`}
                  >
                    {isKo ? '미니맵 PNG' : 'Minimap PNG'}
                  </button>
                )}
                <div className={`my-1 border-t ${isLight ? 'border-slate-200' : 'border-white/10'}`} />
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className={`w-full px-2.5 py-1.5 rounded-md text-left text-[11.5px] font-medium cursor-pointer ${
                    isLight ? 'hover:bg-slate-100' : 'hover:bg-white/5'
                  }`}
                >
                  {isKo ? '토폴로지 CSV 내보내기' : 'Export Topology CSV'}
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className={`w-full px-2.5 py-1.5 rounded-md text-left text-[11.5px] font-medium cursor-pointer ${
                    isLight ? 'hover:bg-slate-100' : 'hover:bg-white/5'
                  }`}
                >
                  {isKo ? '토폴로지 JSON 내보내기' : 'Export Topology JSON'}
                </button>
              </div>
            )}
          </div>

          {/* Box / Marquee Multi-Select Mode Toggle */}
          <button
            type="button"
            onClick={() => setMarqueeMode((v) => !v)}
            className={`hidden md:flex px-2 py-1 rounded-md border text-[11px] font-bold items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              marqueeMode
                ? 'bg-amber-500 border-amber-400 text-slate-950'
                : 'border-current/20 opacity-85 hover:opacity-100'
            }`}
            title={
              isKo
                ? '드래그 영역 다중 선택 모드 (Shift+드래그 또는 Ctrl+클릭)'
                : 'Box multi-select mode (or Shift+Drag / Ctrl+Click)'
            }
          >
            <BoxSelect className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">{isKo ? '영역 선택' : 'Select'}</span>
          </button>

          {/* Explicit Layout Persistence Save */}
          <button
            type="button"
            disabled={!hasPersistableState}
            onClick={handleSaveLayoutExplicit}
            className={`hidden md:flex px-2 py-1 rounded-md border text-[11px] font-bold items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 transition-colors ${
              hasCustomPositions
                ? 'border-sky-500/45 text-sky-500 hover:bg-sky-500/10'
                : 'border-current/20 opacity-85 hover:opacity-100'
            }`}
            title={isKo ? '현재 서브넷·레이아웃 노드 배치 저장' : 'Save current node layout'}
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">{isKo ? '배치 저장' : 'Save'}</span>
          </button>

          {/* Unmanaged Hub Finder & Intermediate Path Placement */}
          <button
            type="button"
            data-testid="topology-hub-finder-button"
            onClick={() => openUnmanagedHubFinder()}
            className={`hidden md:flex px-2 lg:px-2.5 py-1 rounded-md text-[11px] font-bold items-center gap-1.5 cursor-pointer border whitespace-nowrap shrink-0 transition-colors ${
              currentScopeHubPlacements.length > 0 || discoveredHubCandidates.length > 0
                ? isLight
                  ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                : 'border-current/20 opacity-85 hover:opacity-100'
            }`}
            title={
              isKo
                ? '비관리형(더미) 허브를 탐색해 중간 경로에 배치·편집'
                : 'Find unmanaged hubs and insert them into intermediate paths'
            }
          >
            <GitFork className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">{isKo ? '허브 탐색' : 'Find Hubs'}</span>
            <span className="lg:hidden">{isKo ? '허브' : 'Hubs'}</span>
            {(currentScopeHubPlacements.length > 0 || discoveredHubCandidates.length > 0) && (
              <span className="font-mono tabular-nums text-[10.5px]">
                {currentScopeHubPlacements.length + discoveredHubCandidates.length}
              </span>
            )}
          </button>

          {/* Pro: SNMP L2/L3 Config & Hub Port Console */}
          {onOpenSnmpConfig && (
            <button
              type="button"
              onClick={() => {
                if (!featureGates.snmpL2Mapping) {
                  onRequirePro('snmpL2Mapping', `${config.subnet}.0/24`);
                  return;
                }
                onOpenSnmpConfig();
              }}
              className={`hidden md:flex px-2 lg:px-2.5 py-1 rounded-md text-[11px] font-bold items-center gap-1.5 cursor-pointer border whitespace-nowrap shrink-0 transition-colors ${
                featureGates.snmpL2Mapping
                  ? isLight
                    ? 'bg-cyan-50 border-cyan-300 text-cyan-800 hover:bg-cyan-100'
                    : 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25'
                  : isLight
                  ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  : 'bg-amber-500/10 border-amber-500/35 text-amber-300 hover:bg-amber-500/20'
              }`}
            >
              {featureGates.snmpL2Mapping ? (
                <Cable className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Lock className="w-3 h-3 shrink-0" />
              )}
              <span className="hidden lg:inline">
                {featureGates.snmpL2Mapping
                  ? isKo
                    ? 'L2/L3 설정'
                    : 'L2/L3 Config'
                  : isKo
                  ? 'L2 매핑 PRO'
                  : 'L2 Map PRO'}
              </span>
              <span className="lg:hidden">L2</span>
            </button>
          )}
          {onOpenHubPanel && featureGates.snmpL2Mapping && (
            <button
              type="button"
              onClick={() =>
                onOpenHubPanel(
                  (inspectedNode?.isSwitch ? inspectedNode.ip : inspectedNode?.switchIp) ||
                    snmpL2Map?.switches?.[0]?.switchIp
                )
              }
              className={`hidden md:flex px-2 lg:px-2.5 py-1 rounded-md text-[11px] font-bold items-center gap-1.5 cursor-pointer border whitespace-nowrap shrink-0 transition-colors ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                  : 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
              }`}
              title={isKo ? 'L2/L3 허브 포트·FDB·ARP·라우팅 패널 열기' : 'Open L2/L3 Hub Port & Connection Console'}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
              <span className="hidden xl:inline">{isKo ? '허브 포트' : 'Hub Ports'}</span>
              {(snmpL2Map?.switches?.length || 0) > 0 && (
                <span className="font-mono tabular-nums text-cyan-500">
                  {snmpL2Map!.switches.length}
                </span>
              )}
            </button>
          )}

          {/* Field Diagnostics (AutoTest · Link Quality · Switch Health · Report) */}
          <button
            type="button"
            data-testid="open-field-diagnostics-btn"
            onClick={() => setShowFieldDiagnostics(true)}
            className={`hidden sm:flex px-2 lg:px-2.5 py-1 rounded-md text-[11px] font-bold items-center gap-1.5 cursor-pointer border whitespace-nowrap shrink-0 transition-colors ${
              isLight
                ? 'bg-sky-50 border-sky-300 text-sky-900 hover:bg-sky-100'
                : 'bg-sky-500/15 border-sky-500/40 text-sky-300 hover:bg-sky-500/25'
            }`}
            title={isKo ? '원클릭 AutoTest · 링크 품질(손실/지터) · 스위치 건강 · 현장 성적서' : 'Field Diagnostics: AutoTest, Link Quality, Switch Health & Report'}
          >
            <Stethoscope className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span className="hidden xl:inline">{isKo ? '현장 진단' : 'AutoTest'}</span>
          </button>

          {/* Pro: Native Security Guard */}
          <button
            type="button"
            onClick={handleRunNativeGuard}
            disabled={isAnalyzingNative}
            className={`hidden md:flex px-2.5 py-1 rounded-md text-[11px] font-bold items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors ${
              featureGates.topologySecurityPro
                ? 'bg-sky-600 hover:bg-sky-500 text-white'
                : isLight
                ? 'bg-amber-50 border border-amber-300 text-amber-800 hover:bg-amber-100'
                : 'bg-amber-500/10 border border-amber-500/35 text-amber-300 hover:bg-amber-500/20'
            }`}
          >
            {featureGates.topologySecurityPro ? (
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isAnalyzingNative ? 'animate-spin' : ''}`} />
            ) : (
              <Lock className="w-3 h-3 shrink-0" />
            )}
            <span>
              {featureGates.topologySecurityPro
                ? isKo
                  ? '보안 분석'
                  : 'Security Sync'
                : isKo
                ? '보안가드 PRO'
                : 'Guard PRO'}
            </span>
          </button>

          {/* Expanded Full-Screen View Toggle (available in all environments) */}
          <button
            type="button"
            data-testid="topology-fullscreen-toggle"
            aria-pressed={isExpandedFullScreen}
            onClick={toggleExpandedFullScreen}
            className={`hidden md:flex px-2.5 py-1 rounded-md border text-[11px] font-bold items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              isExpandedFullScreen
                ? 'bg-sky-600 border-sky-500 text-white hover:bg-sky-500'
                : isLight
                ? 'border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                : 'border-white/20 text-slate-200 hover:bg-white/10 hover:text-white'
            }`}
            title={
              isExpandedFullScreen
                ? isKo
                  ? '확장 전체 화면 종료 (Esc)'
                  : 'Exit expanded full-screen view (Esc)'
                : isKo
                ? '토폴로지 맵을 화면 전체로 크게 보기'
                : 'Expand topology map to full-screen view'
            }
          >
            {isExpandedFullScreen ? (
              <Minimize2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden lg:inline">
              {isExpandedFullScreen
                ? isKo
                  ? '화면 복귀'
                  : 'Exit Full'
                : isKo
                ? '전체 화면'
                : 'Full Screen'}
            </span>
          </button>

          {/* Compact Feedback */}
          {actionToast && (
            <span className="hidden xl:inline text-[11px] font-mono font-semibold text-emerald-500 whitespace-nowrap">
              {actionToast}
            </span>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setShowMobileToolbar((v) => !v)}
            className="md:hidden p-1.5 rounded-md border border-current/20 cursor-pointer shrink-0"
            title={isKo ? '필터 및 도구' : 'Tools & Filters'}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mobile Overflow Sheet (only when toggled on <md) */}
      <TopologyMobileOverflowSheet
        showMobileToolbar={showMobileToolbar}
        setShowMobileToolbar={setShowMobileToolbar}
        surfaceCls={surfaceCls}
        isKo={isKo}
        isLight={isLight}
        filterOptions={filterOptions}
        filterMode={filterMode}
        setFilterMode={setFilterMode}
        vlanFilter={vlanFilter}
        setVlanFilter={setVlanFilter}
        availableVlans={availableVlans}
        vlanDeviceCounts={vlanDeviceCounts}
        faultHighlightEnabled={faultHighlightEnabled}
        setFaultHighlightEnabled={setFaultHighlightEnabled}
        faultNodeCount={faultSet.faultNodeIds.size}
        criticalNodeCount={faultSet.criticalNodeIds.size}
        heatmapEnabled={heatmapEnabled}
        setHeatmapEnabled={setHeatmapEnabled}
        trafficOverlayEnabled={trafficOverlayEnabled}
        setTrafficOverlayEnabled={setTrafficOverlayEnabled}
        healthOverlayEnabled={healthOverlayEnabled}
        setHealthOverlayEnabled={setHealthOverlayEnabled}
        replayOpen={replayOpen}
        setReplayOpen={setReplayOpen}
        replayFramesLength={replayFrames.length}
        replayIndex={replayIndex}
        setReplayIndex={setReplayIndex}
        setReplayPlaying={setReplayPlaying}
        setShowFieldDiagnostics={setShowFieldDiagnostics}
        marqueeMode={marqueeMode}
        setMarqueeMode={setMarqueeMode}
        edgeHealthFilter={edgeHealthFilter}
        edgeHealthFilterCounts={edgeHealthFilterCounts}
        onSelectEdgeHealthFilter={handleSelectEdgeHealthFilter}
        hasPersistableState={hasPersistableState}
        onSaveLayoutExplicit={handleSaveLayoutExplicit}
        onExportSvg={handleExportSvg}
        onExportPng={() => void handleExportPng()}
        onExportCsv={handleExportCsv}
        onExportJson={handleExportJson}
        onOpenSnmpConfig={onOpenSnmpConfig}
        onOpenHubPanel={onOpenHubPanel}
        inspectedNode={inspectedNode}
        snmpL2Map={snmpL2Map}
        featureGates={featureGates}
        config={config}
        onRequirePro={onRequirePro}
        onOpenUnmanagedHubFinder={openUnmanagedHubFinder}
        onRunNativeGuard={() => void handleRunNativeGuard()}
        isAnalyzingNative={isAnalyzingNative}
        isExpandedFullScreen={isExpandedFullScreen}
        onToggleExpandedFullScreen={toggleExpandedFullScreen}
      />

      {/* Field Switch Discovery & L2 Capture Diagnostics Strip (zero-pill, hairline border) */}
      <TopologyL2CaptureBanner
        snmpL2Map={snmpL2Map}
        results={results}
        localAttachment={localAttachment}
        l2Probe={l2Probe}
        isAutoPollingSnmp={isAutoPollingSnmp}
        dismissedDiagBanner={dismissedDiagBanner}
        setDismissedDiagBanner={setDismissedDiagBanner}
        isKo={isKo}
        isLight={isLight}
        surfaceCls={surfaceCls}
        mutedCls={mutedCls}
        isAdmin={isAdmin}
        isElevating={isElevating}
        onElevateAdmin={onElevateAdmin}
        onProbeL2Neighbors={onProbeL2Neighbors}
        isProbingL2={isProbingL2}
        l2FocusRemainingSec={l2FocusRemainingSec}
        onOpenSnmpConfig={onOpenSnmpConfig}
        featureGates={featureGates}
        onRequirePro={onRequirePro}
      />

      {/* Workspace Body: Expanded Canvas + Optional Contextual Right Inspector */}
      <div className="flex-1 flex min-h-0 gap-0 rounded-xl border overflow-hidden relative" style={{
        borderColor: theme === 'beige' ? '#dcc7a1' : isLight ? '#e2e8f0' : '#1e293b',
      }}>
        {/* Main Interactive Canvas */}
        <div
          ref={viewportRef}
          onWheel={handleWheel}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className={`flex-1 min-w-0 min-h-[300px] relative overflow-hidden touch-none select-none ${
            marqueeMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
          } ${canvasBgCls}`}
          style={{
            backgroundImage: isLight
              ? 'radial-gradient(rgba(15,23,42,0.08) 1px, transparent 1px)'
              : 'radial-gradient(rgba(148,163,184,0.12) 1px, transparent 1px)',
            backgroundSize: '22px 22px',
          }}
        >
          {/* Top-left Clean Unboxed Telemetry Metadata */}
          <div
            data-topology-ui="true"
            className={`absolute top-2.5 left-3 z-20 flex items-center gap-2 flex-wrap text-[11px] font-mono tabular-nums px-2.5 py-1 rounded-md border shadow-sm backdrop-blur-sm ${
              theme === 'beige'
                ? 'bg-[#f8f1e4]/95 border-[#d8c198] text-[#3d2711]'
                : isLight
                ? 'bg-white/92 border-slate-200/90 text-slate-800'
                : 'bg-slate-950/90 border-slate-800/90 text-slate-100'
            }`}
          >
            <span className="pointer-events-none">
              L3 GW <strong className="text-emerald-500">{graph.gatewayIp}</strong>
            </span>
            {vlanTag && (
              <>
                <span aria-hidden="true" className="pointer-events-none">·</span>
                <span className="pointer-events-none">{vlanTag}</span>
              </>
            )}
            <span aria-hidden="true" className="pointer-events-none">·</span>
            <span className="pointer-events-none">
              {filteredNodes.length}/{graph.nodes.length} {isKo ? '노드' : 'nodes'}
            </span>
            <span aria-hidden="true" className="hidden sm:inline pointer-events-none">·</span>
            <span className="hidden sm:inline pointer-events-none opacity-80">
              {layout.maxHopDepth + 1} {isKo ? '계층' : 'tiers'}
            </span>
            {effectiveTrace && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-500 font-semibold flex items-center gap-1">
                  <Route className="w-3 h-3 shrink-0" />
                  <span>
                    {effectiveTrace.targetIp} ({effectiveTrace.hops.length}
                    {isKo ? '홉' : 'h'})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleClearTrace}
                  className="opacity-70 hover:opacity-100 hover:text-rose-500 cursor-pointer"
                  title={isKo ? '경로 추적 해제' : 'Clear live trace'}
                >
                  <X className="w-3 h-3" />
                </button>
              </>
            )}
            {totalCollapsedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={handleExpandAllParents}
                  className="text-sky-500 hover:text-sky-400 font-semibold cursor-pointer underline-offset-2 hover:underline"
                >
                  {isKo ? `축약 ${totalCollapsedCount}개 모두 펼치기` : `Expand ${totalCollapsedCount} collapsed`}
                </button>
              </>
            )}
          </div>

          {/* Marquee Box Selection Overlay */}
          {marqueeBox && (
            <div
              className="absolute pointer-events-none z-30 border-2 border-dashed border-sky-400 bg-sky-500/15 rounded-sm"
              style={{
                left: Math.min(marqueeBox.startX, marqueeBox.curX),
                top: Math.min(marqueeBox.startY, marqueeBox.curY),
                width: Math.abs(marqueeBox.curX - marqueeBox.startX),
                height: Math.abs(marqueeBox.curY - marqueeBox.startY),
              }}
            />
          )}

          {/* Pro Analysis Status / Error Banner */}
          {(isAnalyzingNative || nativeError) && (
            <div
              data-topology-ui="true"
              className={`absolute top-12 left-3 z-20 px-3 py-1.5 rounded-lg border text-[11px] flex items-center gap-2 backdrop-blur-md ${floatingSurfaceCls}`}
            >
              {isAnalyzingNative ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-500 shrink-0" />
                  <span>{isKo ? '토폴로지 보안 상관분석 실행 중...' : 'Running topology security guard...'}</span>
                </>
              ) : (
                <>
                  <span className="text-rose-500 font-medium">{nativeError}</span>
                  <button
                    type="button"
                    onClick={handleRunNativeGuard}
                    className="text-sky-500 font-bold hover:underline cursor-pointer"
                  >
                    {isKo ? '재시도' : 'Retry'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNativeError(null)}
                    className="opacity-60 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
          )}

          {/* Filter Empty Notice (when active filter / VLAN matches zero target hosts) */}
          {(filterMode !== 'all' || vlanFilter !== 'all') && filterMatchedIpSet.size === 0 && graph.nodes.length > 1 && (
            <div
              data-topology-ui="true"
              className={`absolute top-14 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-lg border shadow-md text-xs flex items-center gap-3 ${floatingSurfaceCls}`}
            >
              <span>
                {vlanFilter !== 'all' && filterMode === 'all'
                  ? isKo
                    ? `VLAN ${vlanFilter}에 해당하는 활성 장비가 없습니다.`
                    : `No active devices match VLAN ${vlanFilter}.`
                  : vlanFilter !== 'all'
                  ? isKo
                    ? `'${activeFilterMeta?.labelKo}' 및 VLAN ${vlanFilter} 조건에 해당하는 장비가 없습니다.`
                    : `No devices match '${activeFilterMeta?.labelEn}' and VLAN ${vlanFilter}.`
                  : isKo
                  ? `'${activeFilterMeta?.labelKo}' 조건에 해당하는 장비가 없습니다.`
                  : `No devices match filter '${activeFilterMeta?.labelEn}'.`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setFilterMode('all');
                  setVlanFilter('all');
                }}
                className="text-sky-500 font-bold hover:underline cursor-pointer whitespace-nowrap"
              >
                {isKo ? '필터 초기화' : 'Reset filter'}
              </button>
            </div>
          )}

          {/* Edge Health Preset Empty Notice (when selected link health status matches 0 active edges) */}
          {edgeHealthFilter !== 'all' &&
            edgeHealthFilterMatchedCount === 0 &&
            renderedEdges.length > 0 &&
            filterMatchedIpSet.size > 0 && (
              <div
                data-topology-ui="true"
                data-testid="topology-edge-health-empty-notice"
                className={`absolute top-14 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-lg border shadow-md text-xs flex items-center gap-3 ${floatingSurfaceCls}`}
              >
                <span>
                  {isKo
                    ? `'${activeHealthFilterMeta?.labelKo}' 상태에 해당하는 활성 링크가 없습니다.`
                    : `No active links match '${activeHealthFilterMeta?.labelEn}' status.`}
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectEdgeHealthFilter('all')}
                  className="text-sky-500 font-bold hover:underline cursor-pointer whitespace-nowrap"
                >
                  {isKo ? '전체 링크 보기' : 'Show all links'}
                </button>
              </div>
            )}

          {/* Native SVG Vector Camera Viewport (avoids CSS will-change/scale bitmap blur) */}
          <svg
            width="100%"
            height="100%"
            textRendering="geometricPrecision"
            shapeRendering="geometricPrecision"
            data-edge-health-filter={edgeHealthFilter}
            className="w-full h-full block overflow-hidden ui-scale-reset"
          >
            <defs>
              <filter id="topo-ring-glow" x="-250%" y="-250%" width="600%" height="600%">
                <feGaussianBlur in="SourceGraphic" stdDeviation="2.8" result="outerBlur" />
                <feGaussianBlur in="SourceGraphic" stdDeviation="1.1" result="innerBlur" />
                <feMerge>
                  <feMergeNode in="outerBlur" />
                  <feMergeNode in="innerBlur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter id="topo-pulse-orb-glow" x="-280%" y="-280%" width="660%" height="660%">
                <feGaussianBlur in="SourceGraphic" stdDeviation="3.2" result="orbOuterBlur" />
                <feGaussianBlur in="SourceGraphic" stdDeviation="1.2" result="orbInnerBlur" />
                <feMerge>
                  <feMergeNode in="orbOuterBlur" />
                  <feMergeNode in="orbInnerBlur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <radialGradient id="topo-orb-healthy" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ecfdf5" stopOpacity="1" />
                <stop offset="48%" stopColor="#34d399" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="topo-orb-poe" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fefce8" stopOpacity="1" />
                <stop offset="48%" stopColor="#facc15" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#eab308" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="topo-orb-warn" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fffbeb" stopOpacity="1" />
                <stop offset="48%" stopColor="#fbbf24" stopOpacity="0.98" />
                <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="topo-orb-critical" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fff1f2" stopOpacity="1" />
                <stop offset="45%" stopColor="#fb7185" stopOpacity="1" />
                <stop offset="100%" stopColor="#f43f5e" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="topo-orb-trace" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#f0f9ff" stopOpacity="1" />
                <stop offset="48%" stopColor="#38bdf8" stopOpacity="0.96" />
                <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
              </radialGradient>
            </defs>
            <g
              transform={`translate(${
                Math.abs(camera.zoom - 1) < 0.001
                  ? Math.round(camera.panX)
                  : Math.round(camera.panX * 100) / 100
              }, ${
                Math.abs(camera.zoom - 1) < 0.001
                  ? Math.round(camera.panY)
                  : Math.round(camera.panY * 100) / 100
              }) scale(${Math.round(camera.zoom * 1000) / 1000})`}
            >
              {/* Radial Concentric Guides */}
              {layoutMode === 'radial' && layout.radialCenter && layout.radialRingRadii && (
                <g pointerEvents="none">
                  {layout.radialRingRadii.map((r, i) => (
                    <circle
                      key={`ring-${i}`}
                      cx={layout.radialCenter!.x}
                      cy={layout.radialCenter!.y}
                      r={r}
                      fill="none"
                      stroke={isLight ? '#cbd5e1' : '#1e293b'}
                      strokeWidth={1.2}
                      strokeDasharray="4 6"
                    />
                  ))}
                </g>
              )}

              {/* Cluster Boundary Containers */}
              {layoutMode === 'cluster' &&
                layout.clusters.map((cluster) => {
                  const isCollapsed = cluster.collapsed;
                  const boxBg =
                    theme === 'beige'
                      ? '#f5ecdc'
                      : theme === 'white'
                      ? '#ffffff'
                      : theme === 'gray'
                      ? '#202024'
                      : '#0c1425';
                  const boxStroke =
                    cluster.threatCount > 0
                      ? '#f43f5e'
                      : cluster.kind === 'switch'
                      ? '#06b6d4'
                      : cluster.kind === 'gateway'
                      ? '#10b981'
                      : isLight
                      ? '#cbd5e1'
                      : '#1e293b';
                  const clusterSubColor =
                    theme === 'beige' ? '#5c4328' : isLight ? '#475569' : '#cbd5e1';

                  return (
                    <g key={cluster.id}>
                      <rect
                        x={cluster.x}
                        y={cluster.y}
                        width={cluster.width}
                        height={cluster.height}
                        rx={12}
                        fill={boxBg}
                        fillOpacity={0.92}
                        stroke={boxStroke}
                        strokeWidth={isCollapsed ? 1.8 : 1.2}
                      />
                      {cluster.kind !== 'gateway' ? (
                        <g
                          className="cursor-pointer"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleClusterCollapse(cluster.id);
                          }}
                        >
                          <rect
                            x={cluster.x + 1}
                            y={cluster.y + 1}
                            width={cluster.width - 2}
                            height={40}
                            rx={11}
                            fill="transparent"
                          />
                          <text
                            x={cluster.x + 14}
                            y={cluster.y + 19}
                            fontSize="12.5"
                            fontFamily="var(--font-sans, Inter, 'Malgun Gothic', system-ui, sans-serif)"
                            fontWeight="700"
                            fill={theme === 'beige' ? '#2c1b0b' : isLight ? '#0f172a' : '#f8fafc'}
                          >
                            {isCollapsed ? '+ ' : '− '}
                            {cluster.title.slice(0, 26)}
                          </text>
                          <text
                            x={cluster.x + 14}
                            y={cluster.y + 35}
                            fontSize="10.5"
                            fontFamily="var(--font-mono, 'JetBrains Mono', Consolas, 'Malgun Gothic', monospace)"
                            fontWeight="600"
                            fill={clusterSubColor}
                          >
                            {cluster.subtitle} · {cluster.nodeCount}
                            {isKo ? '대' : ' nodes'}
                            {cluster.avgLatencyMs ? ` · ~${cluster.avgLatencyMs}ms` : ''}
                            {cluster.threatCount > 0 ? ` · ${cluster.threatCount} !` : ''}
                          </text>
                          {isCollapsed && (
                            <text
                              x={cluster.anchorX}
                              y={cluster.y + 62}
                              textAnchor="middle"
                              fontSize="11"
                              fontFamily="var(--font-sans, Inter, 'Malgun Gothic', system-ui, sans-serif)"
                              fontWeight="700"
                              fill={isLight ? '#0284c7' : '#38bdf8'}
                            >
                              {isKo ? '클릭하여 펼치기' : 'Click to expand'}
                            </text>
                          )}
                        </g>
                      ) : (
                        <g pointerEvents="none">
                          <text
                            x={cluster.x + 14}
                            y={cluster.y + 20}
                            fontSize="12"
                            fontFamily="var(--font-sans, Inter, 'Malgun Gothic', system-ui, sans-serif)"
                            fontWeight="700"
                            fill={isLight ? '#059669' : '#10b981'}
                          >
                            {cluster.title}
                          </text>
                          <text
                            x={cluster.x + cluster.width - 14}
                            y={cluster.y + 20}
                            textAnchor="end"
                            fontSize="10.5"
                            fontFamily="var(--font-mono, 'JetBrains Mono', Consolas, 'Malgun Gothic', monospace)"
                            fontWeight="600"
                            fill={clusterSubColor}
                          >
                            {cluster.subtitle}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

              {/* Edges (with wide hit-target for Edge Inspection) */}
              <TopologySvgEdgeLayer
                renderedEdges={renderedEdges}
                rawEdgeTelemetryById={rawEdgeTelemetryById}
                nodeByIp={nodeByIp}
                layoutMode={layoutMode}
                theme={theme}
                isLight={isLight}
                heatmapEnabled={heatmapEnabled}
                trafficOverlayEnabled={trafficOverlayEnabled}
                healthOverlayEnabled={healthOverlayEnabled}
                faultHighlightEnabled={faultHighlightEnabled}
                edgeHealthFilter={edgeHealthFilter}
                focusedEdgeId={focusedEntity?.kind === 'edge' ? focusedEntity.edgeId : null}
                hoveredEdgeId={hoveredEdgeId}
                setHoveredEdgeId={setHoveredEdgeId}
                onSelectEdge={(edgeId) => setFocusedEntity({ kind: 'edge', edgeId })}
                traceEdgeIds={traceEdgeIds}
                faultSet={faultSet}
                highlightSet={highlightSet}
                normalizedQuery={normalizedQuery}
                matchedIpSet={matchedIpSet}
                prefersReducedMotion={prefersReducedMotion}
                inspectedNodeIp={inspectedNodeIp}
                selectedIp={selectedIp}
              />

              {/* Nodes */}
              {filteredNodes.map((n) => {
                if (layout.hiddenNodeIps.has(n.ip)) return null;
                const pt = layout.posMap.get(n.ip);
                if (!pt) return null;

                const isSel = inspectedNodeIp === n.ip || selectedIp === n.ip;
                const isBatchSel = effectiveBatchIps.has(n.ip);
                const isTraceNode = traceNodeIds.has(n.ip) || Boolean(n.isTraceHop);
                const isHov = hoveredIp === n.ip;
                const isMatch = matchedIpSet.has(n.ip);
                const isFocusedMatch =
                  searchMatches.length > 0 && searchMatches[focusedMatchIdx]?.ip === n.ip;
                const nodeFault = faultSet.reasonsByIp.get(n.ip);
                const inFaultPath = faultSet.pathNodeIds.has(n.ip);

                const inPath = highlightSet ? highlightSet.nodeIds.has(n.ip) : true;
                const inSearch = !normalizedQuery || isMatch;

                const isFilterContextOnly =
                  (filterMode !== 'all' || vlanFilter !== 'all') &&
                  n.tier !== 'gateway' &&
                  !filterMatchedIpSet.has(n.ip);

                let nodeOpacity = 1;
                if (faultHighlightEnabled && !inFaultPath && !isSel && !isTraceNode && !isBatchSel) {
                  nodeOpacity = 0.22;
                } else if (highlightSet && !inPath && !isTraceNode && !isBatchSel && !(faultHighlightEnabled && inFaultPath)) {
                  nodeOpacity = 0.28;
                } else if (normalizedQuery && !inSearch) {
                  nodeOpacity = 0.26;
                } else if (isFilterContextOnly) {
                  nodeOpacity = 0.64;
                }

                const captionHaloHex =
                  layoutMode === 'cluster'
                    ? theme === 'beige'
                      ? '#f5ecdc'
                      : theme === 'white'
                      ? '#ffffff'
                      : theme === 'gray'
                      ? '#202024'
                      : '#0c1425'
                    : theme === 'beige'
                    ? '#f6efe2'
                    : theme === 'white'
                    ? '#f8fafc'
                    : theme === 'gray'
                    ? '#09090b'
                    : '#070d19';

                const fill =
                  theme === 'beige'
                    ? '#fcf8f2'
                    : isLight
                    ? '#ffffff'
                    : theme === 'gray'
                    ? '#18181b'
                    : '#0f172a';
                let stroke = isLight ? '#64748b' : '#38bdf8';
                if (n.tier === 'gateway') stroke = '#10b981';
                if (n.isSwitch && n.tier !== 'gateway') stroke = '#06b6d4';
                if (n.isUnmanagedHub) stroke = '#f59e0b';
                if (n.tier === 'vm') stroke = '#818cf8';
                if (n.isTraceHop) stroke = '#0ea5e9';
                if (n.riskState === 'conflict') stroke = '#f43f5e';
                if (n.riskState === 'proxy_arp') stroke = '#0ea5e9';
                if (n.riskState === 'soft_trust' || n.isTraceTimeout) stroke = '#f59e0b';
                if (n.riskState === 'intruder') stroke = '#a855f7';

                const displayRttMs = n.liveRttMs ?? n.latencyMs;
                if (
                  heatmapEnabled &&
                  typeof displayRttMs === 'number' &&
                  displayRttMs >= 0 &&
                  n.riskState === 'normal' &&
                  !n.isTraceTimeout &&
                  !n.isUnmanagedHub
                ) {
                  stroke = getLatencyHeatStyle(displayRttMs, isLight).color;
                }

                const r =
                  n.tier === 'gateway'
                    ? 19
                    : n.isSwitch || n.isVirtualHost || n.isUnmanagedHub
                    ? 16
                    : isSel
                    ? 14
                    : 12;
                const shortIpLabel = n.isTraceTimeout
                  ? `* (H${n.traceHopNumber ?? '?'})`
                  : n.isUnmanagedHub && n.ip.startsWith('unmanaged-hub::')
                  ? (n.hubPortName || 'HUB')
                  : n.ip.startsWith('lldp:')
                  ? 'LLDP SW'
                  : hasMultiBlockSubnet
                  ? n.ip.split('.').slice(-2).join('.')
                  : `.${n.ip.split('.')[3] || n.ip}`;
                const shortHost =
                  n.label && n.label !== n.ip
                    ? n.label.length > 13
                      ? `${n.label.slice(0, 12)}…`
                      : n.label
                    : '';

                const isCollapsible =
                  layoutMode !== 'cluster' && layout.collapsibleParentIps.has(n.ip);
                const collapsedCount = layout.collapsedChildCounts.get(n.ip);
                const isNodeCollapsed = collapsedParents.has(n.ip);

                return (
                  <g
                    key={n.ip}
                    transform={`translate(${pt.x}, ${pt.y})`}
                    opacity={nodeOpacity}
                    className="cursor-pointer"
                    onPointerDown={(e) => handleNodePointerDown(e, n.ip)}
                    onPointerEnter={(e) => {
                      if (dragSessionRef.current) return;
                      const rect = viewportRef.current?.getBoundingClientRect();
                      setHoveredIp(n.ip);
                      if (rect) {
                        setHoverScreenPos({
                          x: e.clientX - rect.left,
                          y: e.clientY - rect.top,
                        });
                      }
                    }}
                    onPointerMove={(e) => {
                      if (dragSessionRef.current || hoveredIp !== n.ip) return;
                      const rect = viewportRef.current?.getBoundingClientRect();
                      if (rect) {
                        setHoverScreenPos({
                          x: e.clientX - rect.left,
                          y: e.clientY - rect.top,
                        });
                      }
                    }}
                    onPointerLeave={() => {
                      if (hoveredIp === n.ip) {
                        setHoveredIp(null);
                      }
                    }}
                  >
                    <circle r={Math.max(22, r + 8)} fill="transparent" />

                    {nodeFault && (faultHighlightEnabled || nodeFault.severity === 'critical') && (
                      <circle
                        data-fault-node={n.ip}
                        r={r + 8}
                        fill="none"
                        stroke={nodeFault.severity === 'critical' ? '#f43f5e' : '#f59e0b'}
                        strokeWidth={faultHighlightEnabled ? 2.4 : 1.7}
                        strokeDasharray={nodeFault.severity === 'critical' ? undefined : '4 2'}
                        opacity={0.95}
                      />
                    )}

                    {isHostQuarantined(quarantineMap, n.ip) && (
                      <circle
                        data-quarantined-node={n.ip}
                        r={r + 11}
                        fill="none"
                        stroke="#8b5cf6"
                        strokeWidth={2}
                        strokeDasharray="3 2.5"
                        opacity={0.95}
                      />
                    )}

                    {activeReplayFrame && replayComparison.bySwitch[n.ip] && replayComparison.bySwitch[n.ip].direction !== 'unchanged' && (
                      <circle
                        data-replay-delta-node={n.ip}
                        r={r + 14}
                        fill="none"
                        stroke={
                          replayComparison.bySwitch[n.ip].direction === 'degraded'
                            ? '#f43f5e'
                            : replayComparison.bySwitch[n.ip].direction === 'improved'
                            ? '#10b981'
                            : '#38bdf8'
                        }
                        strokeWidth={2}
                        strokeDasharray="5 3"
                        opacity={0.88}
                      />
                    )}

                    {(isSel || isFocusedMatch || isMatch || isBatchSel || isTraceNode) && (
                      <circle
                        r={r + (isBatchSel || isFocusedMatch ? 8 : 5)}
                        fill="none"
                        stroke={
                          isBatchSel || isFocusedMatch
                            ? '#f59e0b'
                            : isTraceNode
                            ? '#0ea5e9'
                            : '#38bdf8'
                        }
                        strokeWidth={isBatchSel || isFocusedMatch ? 2.6 : 1.8}
                        strokeDasharray={
                          isBatchSel
                            ? undefined
                            : isMatch && !isSel
                            ? '3 2'
                            : isTraceNode && !isSel
                            ? '4 2'
                            : undefined
                        }
                        opacity={0.92}
                      />
                    )}

                    {n.isHost && (
                      <>
                        <circle
                          r={r + 4}
                          fill="none"
                          stroke="#0ea5e9"
                          strokeWidth={1.6}
                          strokeDasharray="2.5 2"
                          opacity={0.9}
                        />
                        <text
                          y={-r - 6}
                          textAnchor="middle"
                          fontSize="9.5"
                          fontFamily="var(--font-mono, 'JetBrains Mono', Consolas, 'Malgun Gothic', monospace)"
                          fontWeight="800"
                          fill={isLight ? '#0284c7' : '#38bdf8'}
                          paintOrder="stroke"
                          stroke={captionHaloHex}
                          strokeWidth={3}
                          strokeLinejoin="round"
                          pointerEvents="none"
                        >
                          PC
                        </text>
                      </>
                    )}

                    {n.tier === 'gateway' ? (
                      <polygon
                        points="0,-20 18,-10 18,10 0,20 -18,10 -18,-10"
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSel || isHov ? 3.2 : 2.5}
                      />
                    ) : n.isUnmanagedHub ? (
                      <polygon
                        points="-15,-9 15,-9 11,12 -11,12"
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSel || isHov ? 3.2 : 2.3}
                        strokeDasharray="3 2"
                      />
                    ) : n.isSwitch ? (
                      <rect
                        x={-15}
                        y={-15}
                        width={30}
                        height={30}
                        rx={6}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSel || isHov ? 3.2 : 2.3}
                      />
                    ) : n.isVirtualHost ? (
                      <>
                        <rect
                          x={-15}
                          y={-15}
                          width={30}
                          height={30}
                          rx={9}
                          fill={fill}
                          stroke={stroke}
                          strokeWidth={isSel || isHov ? 3.0 : 2.1}
                        />
                        <circle
                          r={11}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={1}
                          strokeDasharray="2 2"
                          opacity={0.55}
                        />
                      </>
                    ) : (
                      <circle
                        r={r}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSel || isHov ? 3.2 : 2.1}
                        strokeDasharray={n.tier === 'vm' || n.isTraceTimeout ? '3 2' : undefined}
                      />
                    )}

                    {/* Center Glyph Label */}
                    <text
                      y={3.5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontFamily="var(--font-mono, 'JetBrains Mono', Consolas, 'Malgun Gothic', monospace)"
                      fontWeight="800"
                      fill={stroke}
                      pointerEvents="none"
                    >
                      {n.isTraceTimeout
                        ? '*'
                        : n.tier === 'gateway'
                        ? 'GW'
                        : n.isUnmanagedHub
                        ? 'HUB'
                        : n.isSwitch
                        ? 'SW'
                        : n.isVirtualHost
                        ? 'HV'
                        : n.tier === 'vm'
                        ? 'VM'
                        : n.isTraceHop && n.traceHopNumber !== undefined
                        ? `H${n.traceHopNumber}`
                        : n.openPortCount > 0
                        ? `${n.openPortCount}p`
                        : ''}
                    </text>

                    {/* Subtree Collapse / Expand Toggle Badge */}
                    {isCollapsible && (
                      <g
                        transform={`translate(${r + 4}, ${-r + 1})`}
                        className="cursor-pointer"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleParentCollapse(n.ip);
                        }}
                      >
                        <rect
                          x={-9}
                          y={-8}
                          width={isNodeCollapsed && collapsedCount ? 26 : 16}
                          height={16}
                          rx={8}
                          fill={isNodeCollapsed ? '#0ea5e9' : fill}
                          stroke={isNodeCollapsed ? '#0ea5e9' : stroke}
                          strokeWidth={1.3}
                        />
                        <text
                          x={isNodeCollapsed && collapsedCount ? 4 : -1}
                          y={3.5}
                          textAnchor="middle"
                          fontSize="10"
                          fontFamily="var(--font-mono, 'JetBrains Mono', Consolas, 'Malgun Gothic', monospace)"
                          fontWeight="800"
                          fill={isNodeCollapsed ? '#ffffff' : isLight ? '#0f172a' : '#f8fafc'}
                        >
                          {isNodeCollapsed && collapsedCount ? `+${collapsedCount}` : '−'}
                        </text>
                      </g>
                    )}

                    {/* IP & Label Caption */}
                    <text
                      y={r + 14}
                      textAnchor="middle"
                      fontSize="11.5"
                      fontFamily="var(--font-mono, 'JetBrains Mono', Consolas, 'Malgun Gothic', monospace)"
                      fontWeight="700"
                      fill={theme === 'beige' ? '#2c1b0b' : isLight ? '#0f172a' : '#ffffff'}
                      paintOrder="stroke"
                      stroke={captionHaloHex}
                      strokeWidth={3.6}
                      strokeLinejoin="round"
                      pointerEvents="none"
                    >
                      {shortIpLabel}
                    </text>
                    {(shortHost ||
                      (heatmapEnabled && typeof displayRttMs === 'number' && displayRttMs >= 0)) && (
                      <text
                        y={r + 27}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="var(--font-sans, Inter, 'Malgun Gothic', system-ui, sans-serif)"
                        fontWeight="600"
                        fill={
                          heatmapEnabled &&
                          typeof displayRttMs === 'number' &&
                          displayRttMs >= 0
                            ? getLatencyHeatStyle(displayRttMs, isLight).color
                            : theme === 'beige'
                            ? '#5c4328'
                            : isLight
                            ? '#334155'
                            : '#cbd5e1'
                        }
                        paintOrder="stroke"
                        stroke={captionHaloHex}
                        strokeWidth={3.2}
                        strokeLinejoin="round"
                        pointerEvents="none"
                      >
                        {heatmapEnabled && typeof displayRttMs === 'number' && displayRttMs >= 0
                          ? `${displayRttMs}ms${shortHost ? ` · ${shortHost}` : ''}`
                          : shortHost}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>

          {/* Desktop Floating Hover Tooltip (suppressed when hovered node is already open in inspector) */}
          {hoveredNode && hoverScreenPos && hoveredNode.ip !== inspectedNodeIp && (
            <div
              data-topology-ui="true"
              className={`hidden md:block absolute z-30 pointer-events-none w-64 p-3 rounded-lg border shadow-xl backdrop-blur-md text-xs ${floatingSurfaceCls}`}
              style={{
                left: Math.min(
                  Math.max(12, hoverScreenPos.x + 16),
                  Math.max(12, viewportSize.width - 272)
                ),
                top: Math.min(
                  Math.max(12, hoverScreenPos.y + 14),
                  Math.max(12, viewportSize.height - 175)
                ),
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono tabular-nums font-bold text-[12.5px] truncate">
                  {hoveredNode.isUnmanagedHub
                    ? isKo
                      ? '비관리형 허브 (추정)'
                      : 'Dummy Hub (Inferred)'
                    : hoveredNode.ip.startsWith('lldp:')
                    ? isKo
                      ? '패시브 LLDP 스위치'
                      : 'Passive LLDP Switch'
                    : hoveredNode.ip}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {hoveredNode.isHost && (
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-500 font-mono text-[10px] font-bold">
                      {isKo ? '내 PC' : 'This PC'}
                    </span>
                  )}
                  {typeof hoveredNode.latencyMs === 'number' && hoveredNode.latencyMs >= 0 && (
                    <span
                      className="font-mono tabular-nums text-[11px] font-bold"
                      style={{ color: getLatencyHeatStyle(hoveredNode.latencyMs, isLight).color }}
                    >
                      {hoveredNode.latencyMs}ms
                    </span>
                  )}
                </div>
              </div>
              <div className="font-semibold truncate mt-0.5">{hoveredNode.label}</div>
              <div className={`text-[10.5px] font-mono tabular-nums mt-1 space-y-0.5 ${mutedCls}`}>
                <div>
                  {hoveredNode.mac ||
                    (hoveredNode.isUnmanagedHub
                      ? `${hoveredNode.attachedDeviceCount || 2} ${isKo ? '대 공유' : 'shared'}`
                      : hoveredNode.isActive === false
                      ? 'Inferred GW'
                      : '—')}
                  {hoveredNode.hopDepth !== undefined ? ` · Hop ${hoveredNode.hopDepth}` : ''}
                </div>
                {hoveredNode.switchModel && <div className="truncate">{hoveredNode.switchModel}</div>}
                {hoveredNode.vendor && <div className="truncate">{hoveredNode.vendor}</div>}
                {hoveredNode.switchPort && (
                  <div className="text-cyan-500 font-bold truncate">
                    {hoveredNode.switchName || hoveredNode.switchIp} · {hoveredNode.switchPort}
                    {hoveredNode.vlanId ? ` · V${hoveredNode.vlanId}` : ''}
                  </div>
                )}
                {hoveredNode.reason && (
                  <div className="text-amber-500 font-semibold truncate">{hoveredNode.reason}</div>
                )}
                {faultSet.reasonsByIp.get(hoveredNode.ip) && (
                  <div
                    className={`font-semibold truncate ${
                      faultSet.reasonsByIp.get(hoveredNode.ip)!.severity === 'critical'
                        ? 'text-rose-500'
                        : 'text-amber-500'
                    }`}
                  >
                    !{' '}
                    {isKo
                      ? faultSet.reasonsByIp.get(hoveredNode.ip)!.labelKo
                      : faultSet.reasonsByIp.get(hoveredNode.ip)!.labelEn}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bottom-Left Camera Controls + Legend Popover */}
          <TopologyBottomLeftControls
            showMinimap={showMinimap}
            showLegend={showLegend}
            setShowLegend={setShowLegend}
            floatingSurfaceCls={floatingSurfaceCls}
            mutedCls={mutedCls}
            heatmapEnabled={heatmapEnabled}
            isKo={isKo}
            camera={camera}
            zoomPct={zoomPct}
            applyZoomAt={applyZoomAt}
            fitToScreen={fitToScreen}
            hasCustomPositions={hasCustomPositions}
            onResetCustomPositions={handleResetCustomPositions}
          />

          {/* Bottom-Right Interactive Minimap Overlay */}
          <TopologyMinimapOverlay
            showMinimap={showMinimap}
            setShowMinimap={setShowMinimap}
            floatingSurfaceCls={floatingSurfaceCls}
            isKo={isKo}
            isLight={isLight}
            zoomPct={zoomPct}
            fitToScreen={fitToScreen}
            minimapRef={minimapRef}
            minimapSvgRef={minimapSvgRef}
            minimapTransform={minimapTransform}
            minimapViewWindow={minimapViewWindow}
            minimapMaskId={minimapMaskId}
            camera={camera}
            applyZoomAt={applyZoomAt}
            minimapDragRef={minimapDragRef}
            jumpCameraToMinimapClientPos={jumpCameraToMinimapClientPos}
            applyMinimapDragMove={applyMinimapDragMove}
            isMinimapDragging={isMinimapDragging}
            setIsMinimapDragging={setIsMinimapDragging}
            layoutMode={layoutMode}
            layout={layout}
            renderedEdges={renderedEdges}
            filteredNodes={filteredNodes}
            effectiveBatchIps={effectiveBatchIps}
            matchedIpSet={matchedIpSet}
            inspectedNodeIp={inspectedNodeIp}
            traceNodeIds={traceNodeIds}
            resetViewToCenter={resetViewToCenter}
            isExportingMinimap={isExportingMinimap}
            onDownloadMinimap={() => void handleDownloadMinimap()}
          />

          {/* Floating Bottom-Center Multi-Select Control Bar */}
          <TopologyMultiSelectBar
            visible={effectiveBatchIps.size > 0}
            floatingSurfaceCls={floatingSurfaceCls}
            isKo={isKo}
            sortedBatchIps={sortedBatchIps}
            batchOnlineCount={batchOnlineCount}
            batchWolEligibleCount={batchWolEligibleCount}
            flashFeedback={flashFeedback}
            featureGates={featureGates}
            config={config}
            onRequirePro={onRequirePro}
            onTriggerBatchAction={onTriggerBatchAction}
            onOpenUnmanagedHubFinder={openUnmanagedHubFinder}
            resolvedGatewayIp={resolvedGatewayIp}
            onClearSelection={() => updateBatchIps(new Set())}
          />

          {/* Bottom Floating Timeline Replay Scrubber (v2.15.0) */}
          <TopologyReplayScrubber
            replayOpen={replayOpen}
            setReplayOpen={setReplayOpen}
            floatingSurfaceCls={floatingSurfaceCls}
            isKo={isKo}
            replayFrames={replayFrames}
            replayIndex={replayIndex}
            setReplayIndex={setReplayIndex}
            replayPlaying={replayPlaying}
            setReplayPlaying={setReplayPlaying}
            activeReplayFrame={activeReplayFrame}
            replayComparison={replayComparison}
            replayBookmarks={replayBookmarks}
            onToggleReplayBookmark={handleToggleReplayBookmark}
            onExportReplayCsv={handleExportReplayCsv}
            onExportPng={handleExportPng}
            isExportingPng={isExportingPng}
          />
        </div>

        {/* Right-Side Contextual Topology Inspector */}
        <TopologyInspectorPanel
          selectedNode={inspectedNode}
          selectedScanResult={inspectedNode ? results[inspectedNode.ip] : undefined}
          faultSummary={inspectedNode ? faultSet.reasonsByIp.get(inspectedNode.ip) || null : null}
          selectedEdge={inspectedEdge}
          edgeFromNode={inspectedEdge ? nodeByIp.get(inspectedEdge.fromIp) || null : null}
          edgeToNode={inspectedEdge ? nodeByIp.get(inspectedEdge.toIp) || null : null}
          pathTrace={pathTrace}
          localAttachment={localAttachment}
          l2Probe={l2Probe}
          isProbingL2={isProbingL2}
          l2FocusRemainingSec={l2FocusRemainingSec}
          onProbeL2Neighbors={onProbeL2Neighbors}
          isAdmin={isAdmin}
          isElevating={isElevating}
          onElevateAdmin={onElevateAdmin}
          nodeByIp={nodeByIp}
          featureGates={featureGates}
          isAnalyzingNative={isAnalyzingNative}
          isExecutingAction={isExecutingAction}
          activeTrace={effectiveTrace}
          isTracingPath={isTracingPath}
          isProbingTraceHops={isProbingTraceHops}
          traceError={traceError}
          isBatchSelected={Boolean(inspectedNode && effectiveBatchIps.has(inspectedNode.ip))}
          theme={theme}
          lang={lang}
          onClose={() => setFocusedEntity(null)}
          onFocusNode={(ip) => focusNodeByIp(ip, true)}
          onOpenDeviceProfile={(ip) => onSelectIp(ip)}
          onExecuteRemoteAction={handleInspectorRemoteAction}
          onRunLiveTrace={handleRunLiveTrace}
          onReprobeTraceHops={handleReprobeTraceHops}
          onClearTrace={handleClearTrace}
          onToggleBatchSelect={toggleSingleBatchIp}
          onRunNativeGuard={handleRunNativeGuard}
          snmpL2Map={snmpL2Map}
          isRefreshingHub={isRefreshingHub}
          onOpenHubPanel={onOpenHubPanel}
          onOpenSnmpConfig={onOpenSnmpConfig}
          onRefreshHub={onRefreshHub}
          onRequireSnmpPro={(ctx) => onRequirePro('snmpL2Mapping', ctx || `${config.subnet}.0/24`)}
          onOpenUnmanagedHubFinder={openUnmanagedHubFinder}
          onRemoveCustomHub={handleRemoveCustomHubPlacement}
          edgeTraffic={
            inspectedEdge
              ? resolveTopologyEdgeTraffic(inspectedEdge, snmpL2Map, portTrafficRates, bwThresholds)
              : null
          }
          edgeHealthOverlay={
            inspectedEdge
              ? resolveTopologyEdgeHealthOverlay(
                  inspectedEdge,
                  snmpL2Map,
                  portErrorRates,
                  linkFlapLogs,
                  macMoveLogs
                )
              : null
          }
          quarantineMap={quarantineMap}
          nodeSecurityInfo={inspectedNode ? securityScore.scoreByIp[inspectedNode.ip] || null : null}
          onToggleQuarantine={handleToggleQuarantine}
          onCaptureSnapshot={onCaptureHistorySnapshot}
          onRediagnoseTarget={onRefreshHub ? (ip) => { if (ip) onRefreshHub(ip); } : undefined}
          onRecheckHostPorts={onRecheckHighRiskPorts}
        />
      </div>

      {/* Unmanaged Hub Finder & Intermediate Path Placement Modal (lazy-loaded) */}
      {showUnmanagedHubModal && (
        <Suspense fallback={null}>
          <UnmanagedHubModal
            isOpen={showUnmanagedHubModal}
            onClose={() => setShowUnmanagedHubModal(false)}
            gatewayIp={resolvedGatewayIp}
            nodes={graph.nodes}
            results={results}
            candidates={discoveredHubCandidates}
            placements={currentScopeHubPlacements}
            nativeProbe={nativeHubProbe}
            isProbing={isProbingUnmanagedHubs}
            onReprobe={() => void runUnmanagedHubBackendProbe()}
            onUpsertPlacement={handleUpsertCustomHubPlacement}
            onRemovePlacement={handleRemoveCustomHubPlacement}
            preset={hubModalPreset}
            theme={theme}
            lang={lang}
          />
        </Suspense>
      )}

      {showFieldDiagnostics && (
        <Suspense fallback={null}>
          <FieldDiagnosticsModal
            isOpen={showFieldDiagnostics}
            onClose={() => setShowFieldDiagnostics(false)}
            defaultTargetIp={inspectedNode?.ip || resolvedGatewayIp}
            defaultGatewayIp={resolvedGatewayIp}
            snmpL2Map={snmpL2Map}
            theme={theme}
            lang={lang}
            onStatusToast={flashFeedback}
          />
        </Suspense>
      )}
    </div>
  );
};
