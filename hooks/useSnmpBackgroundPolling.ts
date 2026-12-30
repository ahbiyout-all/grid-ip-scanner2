import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchSnmpVaultSummaries,
  runSnmpL2Mapping,
} from '@edition';
import type {
  ResolvedFeatureGates,
  ScanResult,
  SnmpL2MappingResult,
} from '../types';
import { mergeSnmpMappingUpdate } from '../services/topologyGraphBuilder';
import {
  INITIAL_SNMP_POLL_STATUS,
  SnmpAutoPollConfig,
  SnmpBandwidthThresholds,
  SnmpPollRuntimeStatus,
  SnmpPortTrafficRate,
  buildAutoPollSwitchCredentials,
  computePortTrafficRates,
  formatBitrateBps,
  getBackoffDelayMs,
  loadSnmpAutoPollConfig,
  loadSnmpBandwidthThresholds,
  mergeBackgroundSnmpUpdate,
  saveSnmpAutoPollConfig,
  saveSnmpBandwidthThresholds,
} from '../services/snmpPollScheduler';
import {
  PortAlertCooldownEntry,
  PortFlapTrackerEntry,
  PortTrafficPeakStat,
  PortTrafficSample,
  SnmpBandwidthAlertRules,
  SnmpBandwidthBreachEvent,
  SnmpLinkFlapEvent,
  SnmpMacMoveEvent,
  SnmpPortErrorRate,
  SnmpPortErrorThresholds,
  SnmpPortHealthEvent,
  accumulatePortTrafficPeaks,
  appendPortTrafficHistory,
  computePortErrorRates,
  detectMacMoves,
  detectPortLinkFlaps,
  evaluateBandwidthBreachAlerts,
  evaluatePortErrorAlerts,
  loadSnmpBandwidthAlertRules,
  loadSnmpBandwidthBreachLogs,
  loadSnmpLinkFlapLogs,
  loadSnmpMacMoveLogs,
  loadSnmpPortErrorLogs,
  loadSnmpPortErrorThresholds,
  prependAnomalyLogs,
  prependBandwidthBreachLogs,
  prependPortErrorLogs,
  saveSnmpBandwidthAlertRules,
  saveSnmpBandwidthBreachLogs,
  saveSnmpLinkFlapLogs,
  saveSnmpMacMoveLogs,
  saveSnmpPortErrorLogs,
  saveSnmpPortErrorThresholds,
} from '../services/snmpTrafficMonitor';
import {
  SnmpDeviceHistoryRecord,
  buildSwitchHistorySnapshot,
  deleteBackendSnmpHistory,
  fetchBackendSnmpHistory,
  loadPersistedPortTrafficHistory,
  loadPersistedSnmpHistory,
  mergeDeviceHistoryRecords,
  postBackendSnmpHistory,
  savePersistedPortTrafficHistory,
  savePersistedSnmpHistory,
  shouldRecordAutomaticSnapshot,
} from '../services/snmpHistoryStore';
import { reportTrayEvents } from '../services/nativeModulesService';
import {
  DEFAULT_INCIDENT_SNAPSHOT_COOLDOWN_MS,
  shouldAutoCaptureIncidentSnapshot,
} from '../services/incidentResponseService';

export interface UseSnmpBackgroundPollingParams {
  featureGates: ResolvedFeatureGates;
  resultsRef: React.MutableRefObject<Record<string, ScanResult>>;
  setResults: React.Dispatch<React.SetStateAction<Record<string, ScanResult>>>;
  isScanningRef: React.MutableRefObject<boolean>;
  isTrayDndActive: boolean;
  lang: 'ko' | 'en';
  showToast: (msg: string) => void;
  onRequireSnmpPro: (context?: string) => void;
  onRefreshTrayState?: () => void;
}

export function useSnmpBackgroundPolling({
  featureGates,
  resultsRef,
  setResults,
  isScanningRef,
  isTrayDndActive,
  lang,
  showToast,
  onRequireSnmpPro,
  onRefreshTrayState,
}: UseSnmpBackgroundPollingParams) {
  const [snmpL2Map, setSnmpL2Map] = useState<SnmpL2MappingResult | null>(null);
  const snmpL2MapRef = useRef<SnmpL2MappingResult | null>(null);
  snmpL2MapRef.current = snmpL2Map;

  const [autoSnmpDiscovery, setAutoSnmpDiscovery] = useState<boolean>(true);
  const [isAutoPollingSnmp, setIsAutoPollingSnmp] = useState<boolean>(false);
  const isAutoPollingSnmpRef = useRef<boolean>(false);
  const lastAutoSnmpCycleKeyRef = useRef<string>('');
  const [isRefreshingHub, setIsRefreshingHub] = useState<boolean>(false);

  const [snmpAutoPollConfig, setSnmpAutoPollConfig] = useState<SnmpAutoPollConfig>(() =>
    loadSnmpAutoPollConfig()
  );
  const snmpAutoPollConfigRef = useRef<SnmpAutoPollConfig>(snmpAutoPollConfig);
  snmpAutoPollConfigRef.current = snmpAutoPollConfig;

  const [snmpPollStatus, setSnmpPollStatus] = useState<SnmpPollRuntimeStatus>(
    INITIAL_SNMP_POLL_STATUS
  );
  const snmpPollFailuresRef = useRef<number>(0);
  const [snmpPollCycleSeq, setSnmpPollCycleSeq] = useState<number>(0);

  const [portTrafficRates, setPortTrafficRates] = useState<Record<string, SnmpPortTrafficRate>>({});
  const portTrafficRatesRef = useRef<Record<string, SnmpPortTrafficRate>>({});
  portTrafficRatesRef.current = portTrafficRates;

  const [portTrafficHistory, setPortTrafficHistory] = useState<Record<string, PortTrafficSample[]>>(
    () => loadPersistedPortTrafficHistory()
  );
  const portTrafficHistoryRef = useRef<Record<string, PortTrafficSample[]>>(portTrafficHistory);
  portTrafficHistoryRef.current = portTrafficHistory;

  const [portTrafficPeaks, setPortTrafficPeaks] = useState<Record<string, PortTrafficPeakStat>>({});
  const portTrafficPeaksRef = useRef<Record<string, PortTrafficPeakStat>>({});
  portTrafficPeaksRef.current = portTrafficPeaks;

  const [bwThresholds, setBwThresholds] = useState<SnmpBandwidthThresholds>(() =>
    loadSnmpBandwidthThresholds()
  );
  const bwThresholdsRef = useRef<SnmpBandwidthThresholds>(bwThresholds);
  bwThresholdsRef.current = bwThresholds;

  const [bwAlertRules, setBwAlertRules] = useState<SnmpBandwidthAlertRules>(() =>
    loadSnmpBandwidthAlertRules()
  );
  const bwAlertRulesRef = useRef<SnmpBandwidthAlertRules>(bwAlertRules);
  bwAlertRulesRef.current = bwAlertRules;

  const [bwBreachLogs, setBwBreachLogs] = useState<SnmpBandwidthBreachEvent[]>(() =>
    loadSnmpBandwidthBreachLogs()
  );
  const bwCooldownMapRef = useRef<Record<string, PortAlertCooldownEntry>>({});

  const [portErrorRates, setPortErrorRates] = useState<Record<string, SnmpPortErrorRate>>({});
  const portErrorRatesRef = useRef<Record<string, SnmpPortErrorRate>>({});
  portErrorRatesRef.current = portErrorRates;

  const [portErrorThresholds, setPortErrorThresholds] = useState<SnmpPortErrorThresholds>(() =>
    loadSnmpPortErrorThresholds()
  );
  const portErrorThresholdsRef = useRef<SnmpPortErrorThresholds>(portErrorThresholds);
  portErrorThresholdsRef.current = portErrorThresholds;

  const [portErrorLogs, setPortErrorLogs] = useState<SnmpPortHealthEvent[]>(() =>
    loadSnmpPortErrorLogs()
  );
  const portErrorCooldownMapRef = useRef<Record<string, PortAlertCooldownEntry>>({});

  const [linkFlapLogs, setLinkFlapLogs] = useState<SnmpLinkFlapEvent[]>(() =>
    loadSnmpLinkFlapLogs()
  );
  const [macMoveLogs, setMacMoveLogs] = useState<SnmpMacMoveEvent[]>(() =>
    loadSnmpMacMoveLogs()
  );
  const portFlapTrackerRef = useRef<Record<string, PortFlapTrackerEntry>>({});

  const [deviceHistory, setDeviceHistory] = useState<SnmpDeviceHistoryRecord[]>(() =>
    loadPersistedSnmpHistory()
  );
  const deviceHistoryRef = useRef<SnmpDeviceHistoryRecord[]>(deviceHistory);
  deviceHistoryRef.current = deviceHistory;
  const lastHistoryCaptureBySwitchRef = useRef<Record<string, number>>({});
  const lastIncidentCaptureBySwitchRef = useRef<Record<string, number>>({});

  const isTrayDndActiveRef = useRef<boolean>(isTrayDndActive);
  isTrayDndActiveRef.current = isTrayDndActive;

  const langRef = useRef(lang);
  langRef.current = lang;

  const onRefreshTrayStateRef = useRef(onRefreshTrayState);
  onRefreshTrayStateRef.current = onRefreshTrayState;

  const handleUpdateBwThresholds = useCallback((next: SnmpBandwidthThresholds) => {
    const saved = saveSnmpBandwidthThresholds(next);
    bwThresholdsRef.current = saved;
    setBwThresholds(saved);
  }, []);

  const handleUpdateBwAlertRules = useCallback((next: SnmpBandwidthAlertRules) => {
    const saved = saveSnmpBandwidthAlertRules(next);
    bwAlertRulesRef.current = saved;
    setBwAlertRules(saved);
  }, []);

  const handleClearBwBreachLogs = useCallback(() => {
    saveSnmpBandwidthBreachLogs([]);
    setBwBreachLogs([]);
    bwCooldownMapRef.current = {};
  }, []);

  const handleUpdatePortErrorThresholds = useCallback((next: SnmpPortErrorThresholds) => {
    const saved = saveSnmpPortErrorThresholds(next);
    portErrorThresholdsRef.current = saved;
    setPortErrorThresholds(saved);
  }, []);

  const handleClearPortErrorLogs = useCallback(() => {
    saveSnmpPortErrorLogs([]);
    setPortErrorLogs([]);
    portErrorCooldownMapRef.current = {};
  }, []);

  const handleClearAnomalyLogs = useCallback((kind?: 'flap' | 'mac_move') => {
    if (!kind || kind === 'flap') {
      saveSnmpLinkFlapLogs([]);
      setLinkFlapLogs([]);
      portFlapTrackerRef.current = {};
    }
    if (!kind || kind === 'mac_move') {
      saveSnmpMacMoveLogs([]);
      setMacMoveLogs([]);
    }
  }, []);

  const handleCaptureManualSnapshot = useCallback((targetSwitchIp?: string) => {
    const map = snmpL2MapRef.current;
    if (!map?.switches?.length) return;
    const now = Date.now();
    const captured: SnmpDeviceHistoryRecord[] = [];
    for (const sw of map.switches) {
      if (sw.error) continue;
      if (targetSwitchIp && sw.switchIp !== targetSwitchIp) continue;
      lastHistoryCaptureBySwitchRef.current[sw.switchIp] = now;
      captured.push(
        buildSwitchHistorySnapshot({
          sw,
          rates: portTrafficRatesRef.current,
          errorRates: portErrorRatesRef.current,
          source: 'manual',
          nowMs: now,
        })
      );
    }
    if (captured.length === 0) return;
    const merged = savePersistedSnmpHistory(
      mergeDeviceHistoryRecords(deviceHistoryRef.current, captured)
    );
    deviceHistoryRef.current = merged;
    setDeviceHistory(merged);
    void postBackendSnmpHistory(captured);
    showToast(
      langRef.current === 'ko'
        ? `스위치 텔레메트리 스냅샷 ${captured.length}건이 영구 저장되었습니다.`
        : `Saved ${captured.length} persistent switch telemetry snapshot(s).`
    );
  }, [showToast]);

  const handleClearDeviceHistory = useCallback((targetSwitchIp?: string) => {
    const remaining = targetSwitchIp
      ? deviceHistoryRef.current.filter((r) => r.switchIp !== targetSwitchIp)
      : [];
    const saved = savePersistedSnmpHistory(remaining);
    deviceHistoryRef.current = saved;
    setDeviceHistory(saved);
    void deleteBackendSnmpHistory(targetSwitchIp);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchBackendSnmpHistory().then((remote) => {
      if (cancelled || remote.length === 0) return;
      const merged = savePersistedSnmpHistory(
        mergeDeviceHistoryRecords(deviceHistoryRef.current, remote)
      );
      deviceHistoryRef.current = merged;
      setDeviceHistory(merged);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const dispatchBreachNotifications = useCallback((events: SnmpBandwidthBreachEvent[]) => {
    if (events.length === 0) return;
    const rules = bwAlertRulesRef.current;
    const isKo = langRef.current === 'ko';
    const dndActive = isTrayDndActiveRef.current;
    if (dndActive) return;

    const primary = events[0];
    const extraCount = events.length - 1;
    const sevLabel =
      primary.level === 'critical'
        ? isKo
          ? '위험 임계 초과'
          : 'CRITICAL Bandwidth'
        : isKo
        ? '경고 임계 초과'
        : 'WARN Bandwidth';
    const dirLabel =
      primary.direction === 'rx' ? 'Rx' : primary.direction === 'tx' ? 'Tx' : 'Peak';
    const peakStr = formatBitrateBps(Math.max(primary.rxBps, primary.txBps));
    const title =
      extraCount > 0
        ? isKo
          ? `[${sevLabel}] ${primary.switchName} ${primary.portName} 외 ${extraCount}건`
          : `[${sevLabel}] ${primary.switchName} ${primary.portName} (+${extraCount})`
        : isKo
        ? `[${sevLabel}] ${primary.switchName} ${primary.portName}`
        : `[${sevLabel}] ${primary.switchName} ${primary.portName}`;
    const body = isKo
      ? `${dirLabel} ${peakStr} (임계 ${primary.thresholdMbps} Mbps${
          primary.utilizationPct !== null ? ` · 점유율 ${primary.utilizationPct}%` : ''
        })`
      : `${dirLabel} ${peakStr} (Threshold ${primary.thresholdMbps} Mbps${
          primary.utilizationPct !== null ? ` · Util ${primary.utilizationPct}%` : ''
        })`;

    if (
      rules.notifyDesktop &&
      typeof window !== 'undefined' &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(title, {
          body,
          tag: `bw_alert_${primary.switchIp}_${primary.ifIndex}`,
        });
      } catch {
        // ignore browser notification error
      }
    }

    if (rules.notifyTray) {
      const trayPayload = events.slice(0, 5).map((ev) => ({
        type: 'system' as const,
        severity: ev.level === 'critical' ? ('critical' as const) : ('warning' as const),
        dedupKey: `bw:${ev.switchIp}:${ev.ifIndex}:${ev.level}`,
        title:
          ev.level === 'critical'
            ? isKo
              ? `[SNMP 대역폭 위험] ${ev.switchName} ${ev.portName}`
              : `[SNMP BW Critical] ${ev.switchName} ${ev.portName}`
            : isKo
            ? `[SNMP 대역폭 경고] ${ev.switchName} ${ev.portName}`
            : `[SNMP BW Warn] ${ev.switchName} ${ev.portName}`,
        message: isKo
          ? `${ev.direction.toUpperCase()} ${formatBitrateBps(Math.max(ev.rxBps, ev.txBps))} ≥ ${ev.thresholdMbps} Mbps`
          : `${ev.direction.toUpperCase()} ${formatBitrateBps(Math.max(ev.rxBps, ev.txBps))} ≥ ${ev.thresholdMbps} Mbps`,
        ip: ev.switchIp,
      }));
      void reportTrayEvents(trayPayload).then((recorded) => {
        if (recorded.length > 0 && onRefreshTrayStateRef.current) {
          onRefreshTrayStateRef.current();
        }
      });
    }
  }, []);

  const dispatchPortErrorNotifications = useCallback((events: SnmpPortHealthEvent[]) => {
    if (events.length === 0) return;
    const rules = bwAlertRulesRef.current;
    const isKo = langRef.current === 'ko';
    if (isTrayDndActiveRef.current) return;

    const primary = events[0];
    const extraCount = events.length - 1;
    const sevLabel =
      primary.level === 'critical'
        ? isKo
          ? '포트 오류 위험'
          : 'CRITICAL Port Errors'
        : isKo
        ? '포트 CRC/오류 감지'
        : 'Port CRC/Errors';
    const title =
      extraCount > 0
        ? `[${sevLabel}] ${primary.switchName} ${primary.portName} (+${extraCount})`
        : `[${sevLabel}] ${primary.switchName} ${primary.portName}`;
    const body = isKo
      ? `CRC +${primary.fcsErrorsDelta} · 오류 +${primary.totalErrorDelta} (${primary.errorRatePerSec}/s) · 드롭 +${primary.discardsDelta}`
      : `CRC +${primary.fcsErrorsDelta} · Err +${primary.totalErrorDelta} (${primary.errorRatePerSec}/s) · Drop +${primary.discardsDelta}`;

    if (
      rules.notifyDesktop &&
      typeof window !== 'undefined' &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(title, {
          body,
          tag: `port_err_${primary.switchIp}_${primary.ifIndex}`,
        });
      } catch {
        // ignore browser notification error
      }
    }

    if (rules.notifyTray) {
      const trayPayload = events.slice(0, 5).map((ev) => ({
        type: 'system' as const,
        severity: ev.level === 'critical' ? ('critical' as const) : ('warning' as const),
        dedupKey: `porterr:${ev.switchIp}:${ev.ifIndex}:${ev.level}`,
        title: `[${sevLabel}] ${ev.switchName} ${ev.portName}`,
        message: `CRC +${ev.fcsErrorsDelta} / Err +${ev.totalErrorDelta} / Drop +${ev.discardsDelta}`,
        ip: ev.switchIp,
      }));
      void reportTrayEvents(trayPayload).then((recorded) => {
        if (recorded.length > 0 && onRefreshTrayStateRef.current) {
          onRefreshTrayStateRef.current();
        }
      });
    }
  }, []);

  const dispatchAnomalyNotifications = useCallback(
    (flaps: SnmpLinkFlapEvent[], macMoves: SnmpMacMoveEvent[]) => {
      if ((flaps.length === 0 && macMoves.length === 0) || isTrayDndActiveRef.current) return;
      const rules = bwAlertRulesRef.current;
      const isKo = langRef.current === 'ko';
      const trayPayload: Array<{
        type: 'system';
        severity: 'warning' | 'critical';
        dedupKey: string;
        title: string;
        message: string;
        ip: string;
      }> = [];

      if (flaps.length > 0) {
        const f = flaps[0];
        const title = isKo
          ? `[링크 플랩] ${f.switchName} ${f.portName}`
          : `[Link Flap] ${f.switchName} ${f.portName}`;
        const body = isKo
          ? `${f.fromStatus.toUpperCase()} → ${f.toStatus.toUpperCase()} (10분 내 ${f.windowTransitions}회 전환)`
          : `${f.fromStatus.toUpperCase()} → ${f.toStatus.toUpperCase()} (${f.windowTransitions} flips/10m)`;
        if (
          rules.notifyDesktop &&
          typeof window !== 'undefined' &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          try {
            new Notification(title, { body, tag: `flap_${f.switchIp}_${f.ifIndex}` });
          } catch {
            // ignore
          }
        }
        if (rules.notifyTray) {
          for (const ev of flaps.slice(0, 3)) {
            trayPayload.push({
              type: 'system',
              severity: ev.level === 'critical' ? 'critical' : 'warning',
              dedupKey: `flap:${ev.switchIp}:${ev.ifIndex}:${ev.level}`,
              title: isKo
                ? `[링크 플랩] ${ev.switchName} ${ev.portName}`
                : `[Link Flap] ${ev.switchName} ${ev.portName}`,
              message: `${ev.fromStatus.toUpperCase()}→${ev.toStatus.toUpperCase()} (${ev.windowTransitions}/10m)`,
              ip: ev.switchIp,
            });
          }
        }
      }

      if (macMoves.length > 0) {
        const m = macMoves[0];
        const title = isKo
          ? `[MAC 이동 감지] ${m.switchName} ${m.mac}`
          : `[MAC Move] ${m.switchName} ${m.mac}`;
        const body = `${m.fromPort} → ${m.toPort}${macMoves.length > 1 ? ` (+${macMoves.length - 1})` : ''}`;
        if (
          rules.notifyDesktop &&
          typeof window !== 'undefined' &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          try {
            new Notification(title, { body, tag: `macmove_${m.switchIp}_${m.mac}` });
          } catch {
            // ignore
          }
        }
        if (rules.notifyTray) {
          for (const ev of macMoves.slice(0, 3)) {
            trayPayload.push({
              type: 'system',
              severity: ev.level === 'critical' ? 'critical' : 'warning',
              dedupKey: `macmove:${ev.switchIp}:${ev.mac}`,
              title: isKo
                ? `[MAC 이동] ${ev.switchName}`
                : `[MAC Move] ${ev.switchName}`,
              message: `${ev.mac}: ${ev.fromPort} → ${ev.toPort}`,
              ip: ev.switchIp,
            });
          }
        }
      }

      if (trayPayload.length > 0) {
        void reportTrayEvents(trayPayload).then((recorded) => {
          if (recorded.length > 0 && onRefreshTrayStateRef.current) {
            onRefreshTrayStateRef.current();
          }
        });
      }
    },
    []
  );

  const handleApplySnmpMapping = useCallback(
    (res: SnmpL2MappingResult) => {
      const prevMap = snmpL2MapRef.current;
      const nextRates = computePortTrafficRates(prevMap, res, portTrafficRatesRef.current);
      if (nextRates !== portTrafficRatesRef.current) {
        portTrafficRatesRef.current = nextRates;
        setPortTrafficRates(nextRates);
      }

      const nextHistory = appendPortTrafficHistory(portTrafficHistoryRef.current, nextRates);
      if (nextHistory !== portTrafficHistoryRef.current) {
        portTrafficHistoryRef.current = nextHistory;
        setPortTrafficHistory(nextHistory);
        savePersistedPortTrafficHistory(nextHistory);
      }

      const activeThresholds = bwThresholdsRef.current;
      const nextPeaks = accumulatePortTrafficPeaks(
        portTrafficPeaksRef.current,
        res,
        nextRates,
        activeThresholds
      );
      if (nextPeaks !== portTrafficPeaksRef.current) {
        portTrafficPeaksRef.current = nextPeaks;
        setPortTrafficPeaks(nextPeaks);
      }

      const { newEvents, nextCooldownMap } = evaluateBandwidthBreachAlerts({
        snmpL2Map: res,
        rates: nextRates,
        thresholds: activeThresholds,
        rules: bwAlertRulesRef.current,
        cooldownMap: bwCooldownMapRef.current,
      });
      bwCooldownMapRef.current = nextCooldownMap;
      if (newEvents.length > 0) {
        setBwBreachLogs((prev) => saveSnmpBandwidthBreachLogs(prependBandwidthBreachLogs(prev, newEvents)));
        dispatchBreachNotifications(newEvents);
      }

      const nextErrorRates = computePortErrorRates(
        prevMap,
        res,
        portErrorThresholdsRef.current,
        portErrorRatesRef.current
      );
      if (nextErrorRates !== portErrorRatesRef.current) {
        portErrorRatesRef.current = nextErrorRates;
        setPortErrorRates(nextErrorRates);
      }

      const { newEvents: newErrEvents, nextCooldownMap: nextErrCooldown } = evaluatePortErrorAlerts({
        snmpL2Map: res,
        errorRates: nextErrorRates,
        thresholds: portErrorThresholdsRef.current,
        rules: bwAlertRulesRef.current,
        cooldownMap: portErrorCooldownMapRef.current,
      });
      portErrorCooldownMapRef.current = nextErrCooldown;
      if (newErrEvents.length > 0) {
        setPortErrorLogs((prev) => saveSnmpPortErrorLogs(prependPortErrorLogs(prev, newErrEvents)));
        dispatchPortErrorNotifications(newErrEvents);
      }

      const nowAnomalyMs = Date.now();
      const { newEvents: newFlapEvents, nextTracker: nextFlapTracker } = detectPortLinkFlaps({
        prevMap,
        nextMap: res,
        tracker: portFlapTrackerRef.current,
        nowMs: nowAnomalyMs,
      });
      portFlapTrackerRef.current = nextFlapTracker;
      if (newFlapEvents.length > 0) {
        setLinkFlapLogs((prev) => saveSnmpLinkFlapLogs(prependAnomalyLogs(prev, newFlapEvents)));
      }

      const newMacMoveEvents = detectMacMoves({
        prevMap,
        nextMap: res,
        nowMs: nowAnomalyMs,
      });
      if (newMacMoveEvents.length > 0) {
        setMacMoveLogs((prev) => saveSnmpMacMoveLogs(prependAnomalyLogs(prev, newMacMoveEvents)));
      }
      if (newFlapEvents.length > 0 || newMacMoveEvents.length > 0) {
        dispatchAnomalyNotifications(newFlapEvents, newMacMoveEvents);
      }

      const nowSnapMs = Date.now();
      const autoSnapshots: SnmpDeviceHistoryRecord[] = [];
      const bwBySwitch = new Map<string, number>();
      for (const ev of newEvents) {
        bwBySwitch.set(ev.switchIp, (bwBySwitch.get(ev.switchIp) ?? 0) + 1);
      }
      const criticalIncidentSwitches = new Map<string, string>();
      for (const ev of newErrEvents) {
        if (ev.level === 'critical') {
          criticalIncidentSwitches.set(ev.switchIp, `CRC/ERR ${ev.portName}`);
        }
      }
      for (const ev of newFlapEvents) {
        if (ev.level === 'critical') {
          criticalIncidentSwitches.set(ev.switchIp, `FLAP ${ev.portName}`);
        }
      }
      for (const ev of newMacMoveEvents) {
        if (ev.level === 'critical') {
          criticalIncidentSwitches.set(ev.switchIp, `MAC_MOVE ${ev.fromPort}->${ev.toPort}`);
        }
      }

      for (const sw of res.switches || []) {
        const incidentReason = criticalIncidentSwitches.get(sw.switchIp);
        const shouldCaptureIncident =
          Boolean(incidentReason) &&
          !sw.error &&
          shouldAutoCaptureIncidentSnapshot(
            lastIncidentCaptureBySwitchRef.current,
            sw.switchIp,
            nowSnapMs,
            DEFAULT_INCIDENT_SNAPSHOT_COOLDOWN_MS
          );
        const shouldCapturePeriodic = shouldRecordAutomaticSnapshot(
          lastHistoryCaptureBySwitchRef.current,
          sw,
          nowSnapMs,
          60_000
        );
        if (shouldCaptureIncident || shouldCapturePeriodic) {
          lastHistoryCaptureBySwitchRef.current[sw.switchIp] = nowSnapMs;
          if (shouldCaptureIncident) {
            lastIncidentCaptureBySwitchRef.current[sw.switchIp] = nowSnapMs;
          }
          const snap = buildSwitchHistorySnapshot({
            sw,
            rates: nextRates,
            errorRates: nextErrorRates,
            bwBreachCount: bwBySwitch.get(sw.switchIp) ?? 0,
            source: 'auto',
            nowMs: nowSnapMs,
          });
          if (shouldCaptureIncident && incidentReason) {
            snap.summary = `[INCIDENT: ${incidentReason}] ${snap.summary || ''}`.trim();
          }
          autoSnapshots.push(snap);
        }
      }
      if (autoSnapshots.length > 0) {
        const mergedHist = savePersistedSnmpHistory(
          mergeDeviceHistoryRecords(deviceHistoryRef.current, autoSnapshots)
        );
        deviceHistoryRef.current = mergedHist;
        setDeviceHistory(mergedHist);
        void postBackendSnmpHistory(autoSnapshots);
      }

      snmpL2MapRef.current = res;
      setSnmpL2Map(res);

      const polledSwitchIps = new Set((res.switches || []).map((sw) => sw.switchIp));
      const hostMap = res.hostMapByIp || {};
      const nextResults = { ...resultsRef.current };
      let updatedCount = 0;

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
          updatedCount++;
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
          updatedCount++;
        }
      }

      if (updatedCount > 0) {
        resultsRef.current = nextResults;
        setResults(nextResults);
      }
    },
    [dispatchAnomalyNotifications, dispatchBreachNotifications, dispatchPortErrorNotifications, resultsRef, setResults]
  );

  const handleApplySnmpMappingRef = useRef(handleApplySnmpMapping);
  handleApplySnmpMappingRef.current = handleApplySnmpMapping;

  const handleRefreshSingleHub = useCallback(
    async (switchIp: string) => {
      if (!featureGates.snmpL2Mapping) {
        onRequireSnmpPro(switchIp);
        return;
      }
      const existingSw = snmpL2MapRef.current?.switches?.find((s) => s.switchIp === switchIp);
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
          resultsRef.current
        );
        if (!res.success && res.error) {
          showToast(res.error);
          return;
        }
        const merged = mergeSnmpMappingUpdate(snmpL2MapRef.current, res);
        handleApplySnmpMappingRef.current(merged);
        showToast(
          lang === 'ko'
            ? `허브 (${switchIp}) MIB 상태가 갱신되었습니다.`
            : `Refreshed MIB telemetry for hub ${switchIp}.`
        );
      } finally {
        setIsRefreshingHub(false);
      }
    },
    [featureGates.snmpL2Mapping, lang, onRequireSnmpPro, resultsRef, showToast]
  );

  const handleUpdateSnmpAutoPollConfig = useCallback((next: SnmpAutoPollConfig) => {
    const saved = saveSnmpAutoPollConfig(next);
    snmpAutoPollConfigRef.current = saved;
    snmpPollFailuresRef.current = 0;
    setSnmpAutoPollConfig(saved);
    setSnmpPollStatus((prev) => ({
      ...prev,
      consecutiveFailures: 0,
      lastPollError: saved.enabled ? prev.lastPollError : null,
      nextPollAtMs: saved.enabled ? Date.now() + saved.intervalSeconds * 1000 : null,
    }));
  }, []);

  const runBackgroundSnmpTrafficPoll = useCallback(async () => {
    const cfg = snmpAutoPollConfigRef.current;
    if (!featureGates.snmpL2Mapping || !cfg.enabled) return;
    if (isAutoPollingSnmpRef.current || isScanningRef.current) {
      setSnmpPollCycleSeq((n) => n + 1);
      return;
    }
    if (
      cfg.pauseWhenHidden &&
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden'
    ) {
      setSnmpPollCycleSeq((n) => n + 1);
      return;
    }
    const currentMap = snmpL2MapRef.current;
    if (!currentMap || !Array.isArray(currentMap.switches) || currentMap.switches.length === 0) {
      setSnmpPollStatus((prev) => ({ ...prev, nextPollAtMs: null }));
      return;
    }

    isAutoPollingSnmpRef.current = true;
    setIsAutoPollingSnmp(true);
    setSnmpPollStatus((prev) => ({ ...prev, isPolling: true }));
    const startedAt = Date.now();
    try {
      const vaultList = await fetchSnmpVaultSummaries();
      const targets = buildAutoPollSwitchCredentials(
        snmpL2MapRef.current,
        resultsRef.current,
        vaultList,
        featureGates.snmpL2MaxSwitches || 2
      );
      if (targets.length === 0) {
        setSnmpPollStatus((prev) => ({
          ...prev,
          isPolling: false,
          nextPollAtMs: null,
        }));
        return;
      }

      const snmpRes = await runSnmpL2Mapping(targets, resultsRef.current);
      const durationMs = Math.max(0, Date.now() - startedAt);
      const healthyCount = (snmpRes.switches || []).filter((sw) => !sw.error).length;
      const erroredSwitch = (snmpRes.switches || []).find((sw) => Boolean(sw.error));

      if (snmpRes.success && healthyCount > 0) {
        const merged = mergeBackgroundSnmpUpdate(snmpL2MapRef.current, snmpRes);
        handleApplySnmpMappingRef.current(merged);
        snmpPollFailuresRef.current = 0;
        setSnmpPollStatus({
          isPolling: false,
          lastPolledAtMs: snmpRes.mappedAtMs || Date.now(),
          nextPollAtMs: Date.now() + getBackoffDelayMs(cfg.intervalSeconds, 0),
          lastPollDurationMs: durationMs,
          lastPollSwitchCount: healthyCount,
          lastPollError: erroredSwitch?.error || null,
          consecutiveFailures: 0,
        });
      } else {
        const nextFail = snmpPollFailuresRef.current + 1;
        snmpPollFailuresRef.current = nextFail;
        const errMsg = snmpRes.error || erroredSwitch?.error || 'SNMP background poll failed';
        setSnmpPollStatus((prev) => ({
          ...prev,
          isPolling: false,
          lastPollDurationMs: durationMs,
          lastPollError: errMsg,
          consecutiveFailures: nextFail,
          nextPollAtMs: Date.now() + getBackoffDelayMs(cfg.intervalSeconds, nextFail),
        }));
      }
    } catch {
      const nextFail = snmpPollFailuresRef.current + 1;
      snmpPollFailuresRef.current = nextFail;
      setSnmpPollStatus((prev) => ({
        ...prev,
        isPolling: false,
        lastPollDurationMs: Math.max(0, Date.now() - startedAt),
        lastPollError:
          lang === 'ko' ? '백그라운드 SNMP 폴링 연결 오류' : 'Background SNMP poll connection error',
        consecutiveFailures: nextFail,
        nextPollAtMs: Date.now() + getBackoffDelayMs(cfg.intervalSeconds, nextFail),
      }));
    } finally {
      isAutoPollingSnmpRef.current = false;
      setIsAutoPollingSnmp(false);
      setSnmpPollCycleSeq((n) => n + 1);
    }
  }, [featureGates.snmpL2Mapping, featureGates.snmpL2MaxSwitches, isScanningRef, lang, resultsRef]);

  const discoveredSwitchCount = snmpL2Map?.switches?.length ?? 0;

  useEffect(() => {
    if (!featureGates.snmpL2Mapping || !snmpAutoPollConfig.enabled || discoveredSwitchCount === 0) {
      setSnmpPollStatus((prev) =>
        prev.nextPollAtMs === null ? prev : { ...prev, nextPollAtMs: null }
      );
      return;
    }

    const delayMs = getBackoffDelayMs(
      snmpAutoPollConfig.intervalSeconds,
      snmpPollFailuresRef.current
    );
    setSnmpPollStatus((prev) => ({
      ...prev,
      nextPollAtMs: Date.now() + delayMs,
    }));

    const timerId = window.setTimeout(() => {
      void runBackgroundSnmpTrafficPoll();
    }, delayMs);

    const handleVisibilityChange = () => {
      if (
        snmpAutoPollConfigRef.current.pauseWhenHidden &&
        document.visibilityState === 'visible' &&
        !isAutoPollingSnmpRef.current &&
        !isScanningRef.current
      ) {
        const lastMs = snmpL2MapRef.current?.mappedAtMs ?? 0;
        if (Date.now() - lastMs >= delayMs) {
          void runBackgroundSnmpTrafficPoll();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [
    discoveredSwitchCount,
    featureGates.snmpL2Mapping,
    isScanningRef,
    runBackgroundSnmpTrafficPoll,
    snmpAutoPollConfig.enabled,
    snmpAutoPollConfig.intervalSeconds,
    snmpPollCycleSeq,
  ]);

  return {
    snmpL2Map,
    snmpL2MapRef,
    autoSnmpDiscovery,
    setAutoSnmpDiscovery,
    isAutoPollingSnmp,
    setIsAutoPollingSnmp,
    isAutoPollingSnmpRef,
    lastAutoSnmpCycleKeyRef,
    isRefreshingHub,
    snmpAutoPollConfig,
    handleUpdateSnmpAutoPollConfig,
    snmpPollStatus,
    portTrafficRates,
    portTrafficHistory,
    portTrafficPeaks,
    bwThresholds,
    handleUpdateBwThresholds,
    bwAlertRules,
    handleUpdateBwAlertRules,
    bwBreachLogs,
    handleClearBwBreachLogs,
    portErrorRates,
    portErrorThresholds,
    handleUpdatePortErrorThresholds,
    portErrorLogs,
    handleClearPortErrorLogs,
    linkFlapLogs,
    macMoveLogs,
    handleClearAnomalyLogs,
    deviceHistory,
    handleCaptureManualSnapshot,
    handleClearDeviceHistory,
    handleApplySnmpMapping,
    handleApplySnmpMappingRef,
    handleRefreshSingleHub,
    runBackgroundSnmpTrafficPoll,
  };
}
