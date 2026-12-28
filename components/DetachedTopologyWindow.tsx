import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, Monitor, RefreshCw, X } from 'lucide-react';
import {
  activateLicenseViaBackend,
  BatchQueueDrawer,
  deactivateLicenseViaBackend,
  getStoredLicense,
  LicenseModal,
  refreshLicenseLeaseViaBackend,
  resolveFeatureGates,
  SnmpSwitchConfigModal,
  HubDevicePanel,
  runSnmpL2Mapping,
} from '@edition';
import type { BatchTargetInput } from '@edition';
import { mergeSnmpMappingUpdate } from '../services/topologyGraphBuilder';
import {
  BatchQueueActionType,
  L2NeighborProbeResponse,
  RemoteActionType,
  ScanResult,
  SnmpL2MappingResult,
  TopologyTraceResult,
  UnmanagedHubPlacement,
} from '../types';
import { saveUnmanagedHubPlacements } from '../services/unmanagedHubDiscovery';
import { probeL2Neighbors } from '../services/localAttachmentService';
import { getApiUrl, probeEngineInfo } from '../services/apiConfig';
import { executeRemoteAction } from '../services/remoteActionService';
import { CURRENT_APP_VERSION } from '../services/updateChecker';
import { Point2D } from '../services/topologyLayoutEngine';
import {
  compactTopologySyncResults,
  deserializeConflictsMap,
  focusMainDesktopWindow,
  loadTopologySnapshotFromStorage,
  publishTopologyMessage,
  subscribeTopologySync,
  TopologySyncSnapshot,
} from '../services/topologyWindowSync';
import { ProFeatureLockedModal, ProLockedFeatureId } from './ProFeatureLockedModal';
import { clampTextScalePct, loadStoredTextScalePct } from './TextScaleControl';
import { TopologyMapView } from './TopologyMapView';

function buildFallbackSnapshot(): TopologySyncSnapshot {
  let savedConfig = { subnet: '192.168.0', start: 1, end: 254, timeout: 800 };
  try {
    const rawCfg = localStorage.getItem('grid_saved_config');
    if (rawCfg) {
      const parsed = JSON.parse(rawCfg);
      if (parsed && parsed.subnet) savedConfig = parsed;
    }
  } catch {
    // ignore
  }

  let savedResults: Record<string, ScanResult> = {};
  try {
    const rawRes = localStorage.getItem('grid_saved_scan_results');
    if (rawRes) {
      const parsed = JSON.parse(rawRes);
      if (parsed && typeof parsed === 'object') savedResults = parsed;
    }
  } catch {
    // ignore
  }

  const savedThemeRaw = (() => {
    try {
      const t = localStorage.getItem('grid_app_theme');
      if (t === 'dark' || t === 'gray' || t === 'white' || t === 'beige') return t;
    } catch {
      // ignore
    }
    return 'gray' as const;
  })();

  const savedLangRaw = (() => {
    try {
      const l = localStorage.getItem('grid_app_lang');
      if (l === 'ko' || l === 'en') return l;
    } catch {
      // ignore
    }
    return 'en' as const;
  })();

  const license = getStoredLicense();
  return {
    version: 0,
    updatedAt: 0,
    config: savedConfig,
    results: compactTopologySyncResults(savedResults, null),
    detectedConflictsEntries: [],
    detectedIntruders: [],
    softTrustedDevices: [],
    aliases: {},
    localIpInfo: null,
    localMacs: [],
    localAttachment: null,
    selectedIp: null,
    selectedBatchIps: [],
    activeTrace: null,
    snmpL2Map: null,
    portTrafficRates: {},
    featureGates: resolveFeatureGates(license),
    license,
    isScanning: false,
    theme: savedThemeRaw,
    lang: savedLangRaw,
    textScale: loadStoredTextScalePct(),
  };
}

export const DetachedTopologyWindow: React.FC = () => {
  const [snapshot, setSnapshot] = useState<TopologySyncSnapshot>(() => {
    return loadTopologySnapshotFromStorage() || buildFallbackSnapshot();
  });
  const [hasReceivedLiveSync, setHasReceivedLiveSync] = useState<boolean>(() => {
    return Boolean(loadTopologySnapshotFromStorage());
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showSnmpModal, setShowSnmpModal] = useState(false);
  const [snmpTargetIp, setSnmpTargetIp] = useState<string | null>(null);
  const [showHubPanel, setShowHubPanel] = useState(false);
  const [hubPanelSwitchIp, setHubPanelSwitchIp] = useState<string | null>(null);
  const [hubPanelPortName, setHubPanelPortName] = useState<string | null>(null);
  const [isRefreshingHub, setIsRefreshingHub] = useState(false);
  const [l2Probe, setL2Probe] = useState<L2NeighborProbeResponse | null>(null);
  const [isProbingL2, setIsProbingL2] = useState(false);
  const [l2FocusRemainingSec, setL2FocusRemainingSec] = useState(0);
  const l2FocusTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [showBatchQueueDrawer, setShowBatchQueueDrawer] = useState(false);
  const [batchDefaultAction, setBatchDefaultAction] = useState<BatchQueueActionType>('batch_wol');
  const [externalLayoutUpdate, setExternalLayoutUpdate] = useState<{
    layoutKey: string;
    positions: Record<string, Point2D>;
    ts: number;
  } | null>(null);
  const [externalHubPlacementsUpdate, setExternalHubPlacementsUpdate] = useState<{
    scopeKey: string;
    placements: UnmanagedHubPlacement[];
    ts: number;
  } | null>(null);
  const [lockedFeaturePrompt, setLockedFeaturePrompt] = useState<{
    featureId: ProLockedFeatureId;
    context?: string;
  } | null>(null);
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [licenseKeyInput, setLicenseKeyInput] = useState('');
  const [isLicenseBusy, setIsLicenseBusy] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRevisionRef = useRef<number>(snapshot.version || 0);
  const lastSessionIdRef = useRef<string>(snapshot.sessionId || '');
  const pendingLocalSelectRef = useRef<{ ip: string | null; ts: number } | null>(null);
  const pendingLocalBatchRef = useRef<{ ips: string[]; ts: number } | null>(null);
  const pendingLocalTraceRef = useRef<{ ts: number } | null>(null);

  const isKo = snapshot.lang === 'ko';
  const theme = snapshot.theme;

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    void probeEngineInfo(3000);
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (l2FocusTimerRef.current) {
        clearInterval(l2FocusTimerRef.current);
        l2FocusTimerRef.current = null;
      }
    };
  }, []);

  // Deterministic window title so Windows Go tray logic cleanly distinguishes this window from the Main Window
  useEffect(() => {
    document.title = isKo ? 'Grid IP Scanner2 - 토폴로지 맵' : 'Grid IP Scanner2 - Topology Map';
  }, [isKo]);

  // Keep UI text scale synchronized with main window preference
  useEffect(() => {
    const scalePct = clampTextScalePct(snapshot.textScale ?? loadStoredTextScalePct());
    document.documentElement.style.setProperty('--ui-text-scale', (scalePct / 100).toFixed(2));
    document.documentElement.dataset.uiTextScale = String(scalePct);
  }, [snapshot.textScale]);

  // Bidirectional sync subscription + initial handshake request
  useEffect(() => {
    const unsub = subscribeTopologySync((msg) => {
      if (msg.kind === 'snapshot') {
        const nextSnap = msg.snapshot;
        const incomingSessionId = nextSnap.sessionId || '';
        const isLiveSession = nextSnap.version > 0;
        const isInitialFallback = nextSnap.version === 0 && lastRevisionRef.current === 0 && !lastSessionIdRef.current;
        const isSessionChanged = Boolean(incomingSessionId && incomingSessionId !== lastSessionIdRef.current);

        if (isInitialFallback || (isLiveSession && (isSessionChanged || nextSnap.version >= lastRevisionRef.current))) {
          if (incomingSessionId) {
            lastSessionIdRef.current = incomingSessionId;
          }
          lastRevisionRef.current = isSessionChanged
            ? nextSnap.version
            : Math.max(lastRevisionRef.current, nextSnap.version || 0);
          setSnapshot((prev) => {
            const nowTs = Date.now();
            const pendingSelect = pendingLocalSelectRef.current;
            let resolvedSelectedIp = nextSnap.selectedIp;
            if (pendingSelect && nowTs - pendingSelect.ts < 800) {
              if (nextSnap.selectedIp === pendingSelect.ip) {
                pendingLocalSelectRef.current = null;
              } else {
                resolvedSelectedIp = prev.selectedIp;
              }
            } else {
              pendingLocalSelectRef.current = null;
            }

            const pendingBatch = pendingLocalBatchRef.current;
            const resolvedBatchIps =
              pendingBatch && nowTs - pendingBatch.ts < 800
                ? pendingBatch.ips
                : nextSnap.selectedBatchIps ?? [];
            if (pendingBatch && nowTs - pendingBatch.ts >= 800) {
              pendingLocalBatchRef.current = null;
            }

            const pendingTrace = pendingLocalTraceRef.current;
            const resolvedTrace =
              pendingTrace && nowTs - pendingTrace.ts < 1200
                ? prev.activeTrace
                : nextSnap.activeTrace ?? null;
            if (pendingTrace && nowTs - pendingTrace.ts >= 1200) {
              pendingLocalTraceRef.current = null;
            }

            if (nextSnap.customHubPlacementsByScope) {
              for (const [sk, pls] of Object.entries(nextSnap.customHubPlacementsByScope)) {
                saveUnmanagedHubPlacements(sk, pls);
              }
            }
            return {
              ...nextSnap,
              selectedIp: resolvedSelectedIp,
              selectedBatchIps: resolvedBatchIps,
              activeTrace: resolvedTrace,
            };
          });
          setHasReceivedLiveSync(true);
        }
      } else if (msg.kind === 'command') {
        const cmd = msg.command;
        if (cmd.type === 'select-ip' && cmd.source === 'main') {
          pendingLocalSelectRef.current = null;
          setSnapshot((prev) => (prev.selectedIp === cmd.ip ? prev : { ...prev, selectedIp: cmd.ip }));
        } else if (cmd.type === 'batch-select-updated' && cmd.source === 'main') {
          pendingLocalBatchRef.current = null;
          setSnapshot((prev) => ({ ...prev, selectedBatchIps: cmd.ips || [] }));
        } else if (cmd.type === 'trace-updated' && cmd.source === 'main') {
          pendingLocalTraceRef.current = null;
          setSnapshot((prev) => ({ ...prev, activeTrace: cmd.trace ?? null }));
        } else if (cmd.type === 'layout-updated' && cmd.source === 'main') {
          setExternalLayoutUpdate({
            layoutKey: cmd.layoutKey,
            positions: cmd.positions || {},
            ts: cmd.ts,
          });
        } else if (cmd.type === 'hub-placements-updated' && cmd.source === 'main') {
          saveUnmanagedHubPlacements(cmd.scopeKey, cmd.placements || []);
          setExternalHubPlacementsUpdate({
            scopeKey: cmd.scopeKey,
            placements: cmd.placements || [],
            ts: cmd.ts,
          });
        } else if (cmd.type === 'snmp-map-updated' && cmd.source === 'main') {
          setSnapshot((prev) => ({ ...prev, snmpL2Map: cmd.snmpL2Map }));
        } else if (cmd.type === 'license-updated' && cmd.source === 'main') {
          setSnapshot((prev) => ({
            ...prev,
            license: cmd.license,
            featureGates: resolveFeatureGates(cmd.license),
          }));
        }
      }
    });

    publishTopologyMessage({
      kind: 'command',
      command: { type: 'request-snapshot', source: 'topology', ts: Date.now() },
    });

    return () => unsub();
  }, []);

  const detectedConflicts = useMemo(
    () => deserializeConflictsMap(snapshot.detectedConflictsEntries),
    [snapshot.detectedConflictsEntries]
  );

  const activeCount = useMemo(() => {
    let count = 0;
    for (const item of Object.values(snapshot.results || {})) {
      if (item?.status === 'active') count++;
    }
    return count;
  }, [snapshot.results]);

  const selectedBatchSet = useMemo(
    () => new Set<string>(snapshot.selectedBatchIps || []),
    [snapshot.selectedBatchIps]
  );

  const batchQueueTargets: BatchTargetInput[] = useMemo(() => {
    return Array.from(selectedBatchSet)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((ip) => {
        const dev = snapshot.results?.[ip]?.device;
        return {
          ip,
          mac: dev?.mac,
          hostname: dev?.hostname,
          openPorts: dev?.openPorts,
        };
      });
  }, [selectedBatchSet, snapshot.results]);

  const handleSelectIp = useCallback((ip: string) => {
    pendingLocalSelectRef.current = { ip, ts: Date.now() };
    setSnapshot((prev) => ({ ...prev, selectedIp: ip }));
    publishTopologyMessage({
      kind: 'command',
      command: { type: 'select-ip', source: 'topology', ip, ts: Date.now() },
    });
  }, []);

  const handleSetBatchIps = useCallback((nextSet: Set<string>) => {
    const ips = Array.from(nextSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    pendingLocalBatchRef.current = { ips, ts: Date.now() };
    setSnapshot((prev) => ({ ...prev, selectedBatchIps: ips }));
    publishTopologyMessage({
      kind: 'command',
      command: { type: 'batch-select-updated', source: 'topology', ips, ts: Date.now() },
    });
  }, []);

  const handleToggleBatchIp = useCallback(
    (ip: string) => {
      const next = new Set<string>(snapshot.selectedBatchIps || []);
      if (next.has(ip)) next.delete(ip);
      else next.add(ip);
      handleSetBatchIps(next);
    },
    [handleSetBatchIps, snapshot.selectedBatchIps]
  );

  const handleTraceChange = useCallback((trace: TopologyTraceResult | null) => {
    pendingLocalTraceRef.current = { ts: Date.now() };
    setSnapshot((prev) => ({ ...prev, activeTrace: trace }));
    publishTopologyMessage({
      kind: 'command',
      command: { type: 'trace-updated', source: 'topology', trace, ts: Date.now() },
    });
  }, []);

  const handlePersistLayoutSync = useCallback(
    (layoutKey: string, positions: Record<string, Point2D>) => {
      publishTopologyMessage({
        kind: 'command',
        command: { type: 'layout-updated', source: 'topology', layoutKey, positions, ts: Date.now() },
      });
    },
    []
  );

  const handlePersistHubPlacementsSync = useCallback(
    (scopeKey: string, placements: UnmanagedHubPlacement[]) => {
      publishTopologyMessage({
        kind: 'command',
        command: {
          type: 'hub-placements-updated',
          source: 'topology',
          scopeKey,
          placements,
          ts: Date.now(),
        },
      });
    },
    []
  );

  const handleStartScan = useCallback(() => {
    if (snapshot.isScanning) return;
    publishTopologyMessage({
      kind: 'command',
      command: { type: 'start-scan', source: 'topology', ts: Date.now() },
    });
    showToast(isKo ? '메인 창에 네트워크 스캔을 요청했습니다.' : 'Requested network scan in main window.');
  }, [isKo, showToast, snapshot.isScanning]);

  const handleRemoteAction = useCallback(
    async (ip: string, action: RemoteActionType, port?: number) => {
      try {
        const res = await executeRemoteAction(ip, action, port);
        showToast(res.message);
        publishTopologyMessage({
          kind: 'command',
          command: {
            type: 'remote-action-notify',
            source: 'topology',
            ip,
            action,
            message: res.message,
            ts: Date.now(),
          },
        });
      } catch (err: any) {
        showToast(err?.message || (isKo ? '원격 동작 실행 중 오류가 발생했습니다.' : 'Failed to execute remote action.'));
      }
    },
    [isKo, showToast]
  );

  const handleApplySnmpMapping = useCallback((res: SnmpL2MappingResult) => {
    setSnapshot((prev) => {
      const nextResults = { ...prev.results };
      const polledSwitchIps = new Set((res.switches || []).map((sw) => sw.switchIp));
      const hostMap = res.hostMapByIp || {};

      for (const [ip, existing] of Object.entries(nextResults)) {
        if (!existing?.device) continue;
        const mapping = hostMap[ip];
        if (mapping) {
          nextResults[ip] = {
            ...existing,
            device: {
              ...existing.device,
              switchIp: mapping.switchIp,
              switchName: mapping.switchName,
              switchPort: mapping.portName,
              switchVlanId: mapping.vlanId,
              switchPortSpeedMbps: mapping.speedMbps,
              isUplink: mapping.isUplink,
            },
          };
        } else if (
          existing.device.switchIp &&
          (polledSwitchIps.size === 0 || polledSwitchIps.has(existing.device.switchIp))
        ) {
          nextResults[ip] = {
            ...existing,
            device: {
              ...existing.device,
              switchIp: undefined,
              switchName: undefined,
              switchPort: undefined,
              switchVlanId: undefined,
              switchPortSpeedMbps: undefined,
              isUplink: undefined,
            },
          };
        }
      }
      return { ...prev, snmpL2Map: res, results: nextResults };
    });

    publishTopologyMessage({
      kind: 'command',
      command: {
        type: 'snmp-map-updated',
        source: 'topology',
        snmpL2Map: res,
        ts: Date.now(),
      },
    });
  }, []);

  const handleOpenSnmpConfig = useCallback(
    (targetIp?: string) => {
      if (!snapshot.featureGates.snmpL2Mapping) {
        setLockedFeaturePrompt({
          featureId: 'snmpL2Mapping',
          context: targetIp || snapshot.config.cidr || `${snapshot.config.subnet}.0/24`,
        });
        return;
      }
      setSnmpTargetIp(targetIp || null);
      setShowSnmpModal(true);
    },
    [snapshot.config.cidr, snapshot.config.subnet, snapshot.featureGates.snmpL2Mapping]
  );

  const handleOpenHubPanel = useCallback(
    (switchIp?: string, portName?: string) => {
      if (!snapshot.featureGates.snmpL2Mapping) {
        setLockedFeaturePrompt({
          featureId: 'snmpL2Mapping',
          context: switchIp || snapshot.config.cidr || `${snapshot.config.subnet}.0/24`,
        });
        return;
      }
      setHubPanelSwitchIp(switchIp || null);
      setHubPanelPortName(portName || null);
      setShowHubPanel(true);
    },
    [snapshot.config.cidr, snapshot.config.subnet, snapshot.featureGates.snmpL2Mapping]
  );

  const handleRefreshSingleHub = useCallback(
    async (switchIp: string) => {
      if (!snapshot.featureGates.snmpL2Mapping) {
        setLockedFeaturePrompt({ featureId: 'snmpL2Mapping', context: switchIp });
        return;
      }
      const existingSw = snapshot.snmpL2Map?.switches?.find((s) => s.switchIp === switchIp);
      const version =
        existingSw?.snmpVersion === 'v1' || existingSw?.snmpVersion === 'v3'
          ? existingSw.snmpVersion
          : 'v2c';
      setIsRefreshingHub(true);
      try {
        const res = await runSnmpL2Mapping(
          [
            {
              ip: switchIp,
              name: existingSw?.sysName || '',
              version,
              community: '',
              saveInMemoryVault: false,
            },
          ],
          snapshot.results
        );
        if (!res.success && res.error) {
          showToast(res.error);
          return;
        }
        const merged = mergeSnmpMappingUpdate(snapshot.snmpL2Map, res);
        handleApplySnmpMapping(merged);
        showToast(
          isKo
            ? `허브 (${switchIp}) MIB 상태가 갱신되었습니다.`
            : `Refreshed MIB telemetry for hub ${switchIp}.`
        );
      } finally {
        setIsRefreshingHub(false);
      }
    },
    [handleApplySnmpMapping, isKo, showToast, snapshot.featureGates.snmpL2Mapping, snapshot.results, snapshot.snmpL2Map]
  );

  const handleProbeL2Neighbors = useCallback(
    async (live = false, notify = false, durationMs = 4500) => {
      setIsProbingL2(true);
      if (l2FocusTimerRef.current) {
        clearInterval(l2FocusTimerRef.current);
        l2FocusTimerRef.current = null;
      }
      if (live && durationMs >= 10000) {
        setL2FocusRemainingSec(Math.ceil(durationMs / 1000));
        l2FocusTimerRef.current = setInterval(() => {
          setL2FocusRemainingSec((prev) => (prev > 1 ? prev - 1 : 0));
        }, 1000);
      } else {
        setL2FocusRemainingSec(0);
      }
      try {
        const res = await probeL2Neighbors({ live, durationMs, activeMndp: true });
        setL2Probe(res);
        if (notify) {
          const count = res.neighbors?.length ?? 0;
          showToast(
            count > 0
              ? isKo
                ? `L2 이웃 ${count}대 감지됨`
                : `Detected ${count} L2 neighbor(s)`
              : isKo
              ? '감지된 LLDP/CDP/MNDP 프레임이 없습니다.'
              : 'No LLDP/CDP/MNDP frames detected.'
          );
        }
      } catch {
        if (notify) {
          showToast(
            isKo
              ? 'L2 이웃 탐색에 실패했습니다.'
              : 'Failed to probe L2 neighbors.'
          );
        }
      } finally {
        if (l2FocusTimerRef.current) {
          clearInterval(l2FocusTimerRef.current);
          l2FocusTimerRef.current = null;
        }
        setL2FocusRemainingSec(0);
        setIsProbingL2(false);
      }
    },
    [isKo, showToast]
  );

  const handleCaptureHistorySnapshot = useCallback(
    (switchIp?: string) => {
      publishTopologyMessage({
        kind: 'command',
        command: {
          type: 'capture-history-snapshot',
          source: 'topology',
          switchIp,
          ts: Date.now(),
        },
      });
      showToast(
        isKo
          ? '메인 창에 스위치 이력 스냅샷 저장을 요청했습니다.'
          : 'Requested switch history snapshot capture.'
      );
    },
    [isKo, showToast]
  );

  const handleRecheckHighRiskPorts = useCallback(
    (ips?: string[]) => {
      publishTopologyMessage({
        kind: 'command',
        command: {
          type: 'recheck-high-risk-ports',
          source: 'topology',
          ips,
          ts: Date.now(),
        },
      });
      showToast(
        isKo
          ? '메인 창에 고위험 포트 재검사를 요청했습니다.'
          : 'Requested high-risk port recheck.'
      );
    },
    [isKo, showToast]
  );

  useEffect(() => {
    void handleProbeL2Neighbors(false, false);
  }, [handleProbeL2Neighbors]);

  const handleActivateLicense = useCallback(async () => {
    if (isLicenseBusy) return;
    setIsLicenseBusy(true);
    try {
      const res = await activateLicenseViaBackend(licenseKeyInput, getApiUrl);
      if (res.license) {
        const nextLicense = res.license;
        setSnapshot((prev) => ({
          ...prev,
          license: nextLicense,
          featureGates: resolveFeatureGates(nextLicense),
        }));
        publishTopologyMessage({
          kind: 'command',
          command: { type: 'license-updated', source: 'topology', license: nextLicense, ts: Date.now() },
        });
      }
      showToast(res.message);
      if (res.success) setLicenseKeyInput('');
    } finally {
      setIsLicenseBusy(false);
    }
  }, [isLicenseBusy, licenseKeyInput, showToast]);

  const handleRefreshLicenseLease = useCallback(async () => {
    if (isLicenseBusy) return;
    setIsLicenseBusy(true);
    try {
      const res = await refreshLicenseLeaseViaBackend(getApiUrl);
      if (res.license) {
        const nextLicense = res.license;
        setSnapshot((prev) => ({
          ...prev,
          license: nextLicense,
          featureGates: resolveFeatureGates(nextLicense),
        }));
        publishTopologyMessage({
          kind: 'command',
          command: { type: 'license-updated', source: 'topology', license: nextLicense, ts: Date.now() },
        });
      }
      showToast(res.message);
    } finally {
      setIsLicenseBusy(false);
    }
  }, [isLicenseBusy, showToast]);

  const handleResetLicense = useCallback(async () => {
    if (isLicenseBusy) return;
    setIsLicenseBusy(true);
    try {
      const res = await deactivateLicenseViaBackend(getApiUrl);
      if (res.success && res.license) {
        const nextLicense = res.license;
        setSnapshot((prev) => ({
          ...prev,
          license: nextLicense,
          featureGates: resolveFeatureGates(nextLicense),
        }));
        publishTopologyMessage({
          kind: 'command',
          command: { type: 'license-updated', source: 'topology', license: nextLicense, ts: Date.now() },
        });
      }
      showToast(
        res.message ||
          (res.success
            ? isKo ? '라이선스 바인딩이 해제되었습니다.' : 'License binding released.'
            : isKo ? '라이선스 해제에 실패했습니다.' : 'Failed to release license.')
      );
    } finally {
      setIsLicenseBusy(false);
    }
  }, [isLicenseBusy, isKo, showToast]);

  const handleFocusMain = useCallback(async () => {
    const focused = await focusMainDesktopWindow();
    if (!focused) {
      showToast(isKo ? '메인 창을 찾을 수 없습니다.' : 'Could not locate main window.');
    }
  }, [isKo, showToast]);

  const handleCloseWindow = useCallback(() => {
    try {
      window.close();
    } catch {
      // ignore close restrictions
    }
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const handleToggleNativeFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement?.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      showToast(
        isKo
          ? '브라우저 정책으로 OS 전체 화면 전환이 제한되었습니다. 맵 툴바의 전체 화면 버튼을 이용해 주세요.'
          : 'OS fullscreen was blocked by browser policy. Use the map toolbar Full Screen button.'
      );
    }
  }, [isKo, showToast]);

  const t = {
    dark: {
      bg: 'bg-zinc-950',
      header: 'bg-zinc-900 border-zinc-800',
      text: 'text-zinc-100',
      textMuted: 'text-zinc-400',
      panel: 'bg-zinc-900 border-zinc-800',
    },
    gray: {
      bg: 'bg-[#1e1f22]',
      header: 'bg-[#2b2d31] border-[#18191c]',
      text: 'text-[#f2f3f5]',
      textMuted: 'text-[#b5bac1]',
      panel: 'bg-[#2b2d31] border-[#18191c]',
    },
    white: {
      bg: 'bg-slate-50',
      header: 'bg-white border-slate-200',
      text: 'text-slate-900',
      textMuted: 'text-slate-600',
      panel: 'bg-white border-slate-200',
    },
    beige: {
      bg: 'bg-[#faf5eb]',
      header: 'bg-[#f4ebd9] border-[#d4be9c]',
      text: 'text-[#1a0f05]',
      textMuted: 'text-[#5c4a37]',
      panel: 'bg-[#ebdcb9] border-[#d4be9c]',
    },
  }[theme];

  const cidrLabel = snapshot.config?.cidr || `${snapshot.config?.subnet || '192.168.0'}.0/24`;

  const licenseModalStrings = {
    licenseTitle: isKo ? 'Grid IP Scanner2 에디션 및 라이선스' : 'Grid IP Scanner2 Edition & License',
    currentTier: isKo ? '현재 에디션 티어' : 'Current Tier',
    activateBtn: isKo ? '라이선스 활성화' : 'Activate License',
    done: isKo ? '완료' : 'Done',
  };

  return (
    <div className={`h-screen h-[100dvh] w-full flex flex-col overflow-hidden font-sans ${t.bg} ${t.text}`}>
      {/* Slim 3-Zone Top Header Bar */}
      <header className={`px-3 md:px-4 py-2 border-b flex items-center justify-between gap-4 shrink-0 ${t.header}`}>
        {/* Zone 1: Brand Title & Unboxed Contextual Metadata */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className="text-sm font-bold tracking-tight whitespace-nowrap shrink-0">
            Grid IP Scanner2
          </span>
          <div className={`hidden sm:flex items-center gap-2 text-xs min-w-0 overflow-hidden ${t.textMuted}`}>
            <span aria-hidden="true" className="shrink-0">·</span>
            <span className="truncate min-w-0">{isKo ? '토폴로지 맵 독립 창' : 'Detached Topology Window'}</span>
            <span aria-hidden="true" className="shrink-0">·</span>
            <span className="font-mono tabular-nums whitespace-nowrap shrink-0">{cidrLabel}</span>
            {snapshot.vlanTag && (
              <>
                <span aria-hidden="true" className="shrink-0">·</span>
                <span className="font-mono tabular-nums whitespace-nowrap shrink-0">VLAN {snapshot.vlanTag}</span>
              </>
            )}
            <span aria-hidden="true" className="shrink-0">·</span>
            <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
              {isKo ? `${activeCount}대 온라인` : `${activeCount} online`}
            </span>
            {snapshot.localAttachment && (
              <>
                <span aria-hidden="true" className="shrink-0">·</span>
                <span
                  className="font-mono tabular-nums text-cyan-500 font-semibold truncate max-w-[260px]"
                  title={[
                    snapshot.localAttachment.protocolLabel,
                    snapshot.localAttachment.hubVendor,
                    snapshot.localAttachment.hubName,
                    snapshot.localAttachment.hubModel,
                    snapshot.localAttachment.portName,
                    snapshot.localAttachment.vlanId ? `VLAN ${snapshot.localAttachment.vlanId}` : '',
                    snapshot.localAttachment.poePowerWatts ? `PoE ${snapshot.localAttachment.poePowerWatts}W` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                >
                  {isKo ? '내 접속:' : 'Uplink:'}{' '}
                  {snapshot.localAttachment.hubVendor ? `${snapshot.localAttachment.hubVendor} ` : ''}
                  {snapshot.localAttachment.hubName} · {snapshot.localAttachment.portName}
                  {snapshot.localAttachment.vlanId ? ` · V${snapshot.localAttachment.vlanId}` : ''}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Zone 2: Sync State Text & Rescan Action */}
        <div className="flex items-center gap-3 shrink-0">
          <span className={`hidden md:inline text-xs font-medium whitespace-nowrap ${t.textMuted}`}>
            {snapshot.isScanning
              ? isKo
                ? '스캔 동기화 진행 중'
                : 'Live scan syncing'
              : hasReceivedLiveSync
              ? isKo
                ? `실시간 동기화 (v${CURRENT_APP_VERSION})`
                : `Live synced (v${CURRENT_APP_VERSION})`
              : isKo
              ? '초기 스냅샷 대기 중'
              : 'Waiting for snapshot'}
          </span>
          <button
            type="button"
            disabled={snapshot.isScanning}
            onClick={handleStartScan}
            className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${snapshot.isScanning ? 'animate-spin' : ''}`} />
            <span>
              {snapshot.isScanning
                ? isKo
                  ? '스캔 중'
                  : 'Scanning'
                : isKo
                ? '다시 스캔'
                : 'Rescan'}
            </span>
          </button>
        </div>

        {/* Zone 3: Full Screen, Main Window Focus & Close */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="detached-window-fullscreen-toggle"
            onClick={() => void handleToggleNativeFullscreen()}
            className={`px-3 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              isNativeFullscreen
                ? 'bg-sky-600 border-sky-500 text-white hover:bg-sky-500'
                : theme === 'white'
                ? 'border-slate-300 text-slate-700 hover:bg-slate-100'
                : theme === 'beige'
                ? 'border-[#c8ae95] text-[#4a341e] hover:bg-[#eadcc3]'
                : 'border-white/15 text-zinc-200 hover:bg-white/10'
            }`}
            title={
              isNativeFullscreen
                ? isKo
                  ? '브라우저 전체 화면 종료 (Esc)'
                  : 'Exit fullscreen (Esc)'
                : isKo
                ? '창 전체 화면으로 보기'
                : 'View detached window in fullscreen'
            }
          >
            {isNativeFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {isNativeFullscreen
                ? isKo
                  ? '전체 화면 종료'
                  : 'Exit Full'
                : isKo
                ? '전체 화면'
                : 'Full Screen'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleFocusMain}
            className={`px-3 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              theme === 'white'
                ? 'border-slate-300 text-slate-700 hover:bg-slate-100'
                : theme === 'beige'
                ? 'border-[#c8ae95] text-[#4a341e] hover:bg-[#eadcc3]'
                : 'border-white/15 text-zinc-200 hover:bg-white/10'
            }`}
          >
            <Monitor className="w-3.5 h-3.5 shrink-0" />
            <span>{isKo ? '메인 창 보기' : 'Main Window'}</span>
          </button>
          <button
            type="button"
            onClick={handleCloseWindow}
            className={`px-3 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              theme === 'white'
                ? 'border-slate-300 text-slate-700 hover:bg-slate-100'
                : theme === 'beige'
                ? 'border-[#c8ae95] text-[#4a341e] hover:bg-[#eadcc3]'
                : 'border-white/15 text-zinc-300 hover:bg-white/10'
            }`}
            title={isKo ? '독립 토폴로지 창 닫기' : 'Close topology window'}
          >
            <X className="w-3.5 h-3.5 shrink-0" />
            <span>{isKo ? '창 닫기' : 'Close'}</span>
          </button>
        </div>
      </header>

      {/* Main Full-Bleed Topology Canvas + Context Inspector */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <TopologyMapView
          config={snapshot.config}
          results={snapshot.results}
          detectedConflicts={detectedConflicts}
          detectedIntruders={snapshot.detectedIntruders}
          softTrustedDevices={snapshot.softTrustedDevices}
          aliases={snapshot.aliases}
          localIpInfo={snapshot.localIpInfo}
          localMacs={snapshot.localMacs}
          localAttachment={snapshot.localAttachment}
          vlanTag={snapshot.vlanTag}
          explicitGatewayIp={snapshot.explicitGatewayIp}
          selectedIp={snapshot.selectedIp}
          onSelectIp={handleSelectIp}
          onRemoteAction={handleRemoteAction}
          onStartScan={handleStartScan}
          onRequirePro={(fid, ctx) => setLockedFeaturePrompt({ featureId: fid, context: ctx })}
          snmpL2Map={snapshot.snmpL2Map}
          portTrafficRates={snapshot.portTrafficRates}
          bwThresholds={snapshot.bwThresholds}
          portErrorRates={snapshot.portErrorRates}
          linkFlapLogs={snapshot.linkFlapLogs}
          macMoveLogs={snapshot.macMoveLogs}
          deviceHistory={snapshot.deviceHistory}
          bwBreachLogs={snapshot.bwBreachLogs}
          portErrorLogs={snapshot.portErrorLogs}
          telemetryByIp={snapshot.telemetryByIp}
          telemetryThresholds={snapshot.telemetryThresholds}
          l2Probe={l2Probe}
          isProbingL2={isProbingL2}
          l2FocusRemainingSec={l2FocusRemainingSec}
          onProbeL2Neighbors={handleProbeL2Neighbors}
          onCaptureHistorySnapshot={handleCaptureHistorySnapshot}
          onRecheckHighRiskPorts={handleRecheckHighRiskPorts}
          onOpenSnmpConfig={handleOpenSnmpConfig}
          onOpenHubPanel={handleOpenHubPanel}
          onRefreshHub={handleRefreshSingleHub}
          isRefreshingHub={isRefreshingHub}
          featureGates={snapshot.featureGates}
          isScanning={snapshot.isScanning}
          theme={snapshot.theme}
          lang={snapshot.lang}
          isDetachedWindow={true}
          selectedBatchIps={selectedBatchSet}
          onToggleBatchIp={handleToggleBatchIp}
          onSetBatchIps={handleSetBatchIps}
          onTriggerBatchAction={(_ips, action) => {
            if (!snapshot.featureGates.batchOpsQueue) {
              setLockedFeaturePrompt({ featureId: 'batchOpsQueue', context: cidrLabel });
              return;
            }
            setBatchDefaultAction(action);
            setShowBatchQueueDrawer(true);
          }}
          activeTrace={snapshot.activeTrace ?? null}
          onTraceChange={handleTraceChange}
          externalLayoutUpdate={externalLayoutUpdate}
          onPersistLayoutSync={handlePersistLayoutSync}
          externalHubPlacementsUpdate={externalHubPlacementsUpdate}
          onPersistHubPlacementsSync={handlePersistHubPlacementsSync}
        />
      </main>

      {/* Non-blocking Feedback Toast */}
      {toastMessage && (
        <div className="fixed bottom-4 right-4 bg-zinc-900 text-zinc-100 px-3.5 py-2 rounded-lg shadow-xl z-[250] flex items-center gap-3 border border-white/15 text-xs">
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* PRO Gate Modal inside Detached Window */}
      <ProFeatureLockedModal
        isOpen={Boolean(lockedFeaturePrompt)}
        featureId={lockedFeaturePrompt?.featureId || null}
        customContext={lockedFeaturePrompt?.context}
        currentTier={snapshot.license.tier}
        theme={theme}
        lang={snapshot.lang}
        onClose={() => setLockedFeaturePrompt(null)}
        onActivatePro={() => {
          setLockedFeaturePrompt(null);
          setShowLicenseModal(true);
        }}
      />

      {/* License Activation Modal */}
      <LicenseModal
        isOpen={showLicenseModal}
        onClose={() => setShowLicenseModal(false)}
        license={snapshot.license}
        featureGates={snapshot.featureGates}
        licenseKeyInput={licenseKeyInput}
        setLicenseKeyInput={setLicenseKeyInput}
        isLicenseBusy={isLicenseBusy}
        onActivateLicense={handleActivateLicense}
        onRefreshLease={handleRefreshLicenseLease}
        onResetLicense={handleResetLicense}
        theme={theme}
        lang={snapshot.lang}
        s={licenseModalStrings}
        panelClass={t.panel}
      />

      {/* SNMP L2/L3 Hub Switch Modal */}
      <SnmpSwitchConfigModal
        isOpen={showSnmpModal}
        onClose={() => {
          setShowSnmpModal(false);
          setSnmpTargetIp(null);
        }}
        results={snapshot.results}
        featureGates={snapshot.featureGates}
        onRequirePro={(fid, ctx) => setLockedFeaturePrompt({ featureId: fid, context: ctx })}
        onApplyMappingResult={handleApplySnmpMapping}
        initialTargetIp={snmpTargetIp}
        onOpenHubPanel={(swIp) => handleOpenHubPanel(swIp)}
        theme={theme}
        lang={snapshot.lang}
        showToast={showToast}
      />

      {/* L2/L3 Hub Port & Connection Telemetry Console */}
      <HubDevicePanel
        isOpen={showHubPanel}
        onClose={() => setShowHubPanel(false)}
        snmpL2Map={snapshot.snmpL2Map}
        initialSwitchIp={hubPanelSwitchIp}
        initialPortName={hubPanelPortName}
        results={snapshot.results}
        localMacs={snapshot.localMacs}
        localIp={snapshot.localIpInfo?.ip}
        featureGates={snapshot.featureGates}
        onRequirePro={(fid, ctx) => setLockedFeaturePrompt({ featureId: fid, context: ctx })}
        onOpenSnmpConfig={(targetIp) => {
          setShowHubPanel(false);
          handleOpenSnmpConfig(targetIp);
        }}
        onApplyMappingResult={handleApplySnmpMapping}
        onFocusTopologyNode={(ip) => handleSelectIp(ip)}
        portTrafficRates={snapshot.portTrafficRates}
        bwThresholds={snapshot.bwThresholds}
        theme={theme}
        lang={snapshot.lang}
        showToast={showToast}
      />

      {/* Batch WoL & Remote Ops Queue Drawer inside Detached Window */}
      <BatchQueueDrawer
        isOpen={showBatchQueueDrawer}
        onClose={() => setShowBatchQueueDrawer(false)}
        initialTargets={batchQueueTargets}
        initialAction={batchDefaultAction}
        featureGates={snapshot.featureGates}
        onRequirePro={(fid, ctx) => setLockedFeaturePrompt({ featureId: fid, context: ctx })}
        theme={theme}
        lang={snapshot.lang}
        showToast={showToast}
      />
    </div>
  );
};
