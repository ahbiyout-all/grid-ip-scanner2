import type {
  DeviceInfo,
  LocalAttachmentInfo,
  ScanResult,
  SnmpHubPortInfo,
  SnmpL2MappingResult,
} from '../types';
import { getEffectiveL2LinkForIp } from './gridL2FilterUtils';

export interface DeviceLatencySample {
  ts: number;
  alive: boolean;
  latencyMs?: number;
  source?: 'scan' | 'probe' | 'inspect';
}

export interface TelemetryWarningThresholds {
  warnLatencyMs: number;
  criticalLatencyMs: number;
  warnLossPct: number;
  criticalLossPct: number;
  warnJitterMs: number;
}

export type TelemetryHealthLevel = 'normal' | 'warning' | 'critical' | 'unmeasured';

export interface TelemetryAlertReason {
  code: 'latency_critical' | 'latency_warn' | 'loss_critical' | 'loss_warn' | 'jitter_warn' | 'flapping';
  severity: 'warning' | 'critical';
  ko: string;
  en: string;
}

export interface DeviceTelemetryStats {
  sampleCount: number;
  aliveCount: number;
  lossCount: number;
  packetLossPct: number;
  latestLatencyMs: number | null;
  minLatencyMs: number | null;
  avgLatencyMs: number | null;
  maxLatencyMs: number | null;
  jitterMs: number | null;
  healthLevel: TelemetryHealthLevel;
  alertReasons: TelemetryAlertReason[];
}

export interface SwitchPortDiagnosticIssue {
  code:
    | 'snmp_errors'
    | 'snmp_discards'
    | 'link_down'
    | 'poe_fault'
    | 'host_loss'
    | 'host_latency'
    | 'unmanaged_hub';
  severity: 'warning' | 'critical';
  ko: string;
  en: string;
}

export interface SwitchPortDiagnostic {
  switchIp: string;
  portName: string;
  severity: 'healthy' | 'warning' | 'critical';
  errorCount: number;
  discardCount: number;
  attachedIpCount: number;
  warningHostCount: number;
  criticalHostCount: number;
  avgHostLatencyMs: number | null;
  maxHostLossPct: number;
  issues: SwitchPortDiagnosticIssue[];
}

export const TELEMETRY_THRESHOLDS_STORAGE_KEY = 'grid_telemetry_thresholds_v1';
export const MAX_SAMPLES_PER_DEVICE = 24;

export const DEFAULT_TELEMETRY_THRESHOLDS: TelemetryWarningThresholds = {
  warnLatencyMs: 60,
  criticalLatencyMs: 150,
  warnLossPct: 10,
  criticalLossPct: 25,
  warnJitterMs: 25,
};

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function sanitizeTelemetryThresholds(
  raw?: Partial<TelemetryWarningThresholds> | null
): TelemetryWarningThresholds {
  const warnLatencyMs = clampInt(raw?.warnLatencyMs, DEFAULT_TELEMETRY_THRESHOLDS.warnLatencyMs, 5, 2000);
  const criticalLatencyMs = Math.max(
    warnLatencyMs + 10,
    clampInt(raw?.criticalLatencyMs, DEFAULT_TELEMETRY_THRESHOLDS.criticalLatencyMs, 10, 5000)
  );
  const warnLossPct = clampInt(raw?.warnLossPct, DEFAULT_TELEMETRY_THRESHOLDS.warnLossPct, 1, 90);
  const criticalLossPct = Math.max(
    warnLossPct + 5,
    clampInt(raw?.criticalLossPct, DEFAULT_TELEMETRY_THRESHOLDS.criticalLossPct, 5, 100)
  );
  const warnJitterMs = clampInt(raw?.warnJitterMs, DEFAULT_TELEMETRY_THRESHOLDS.warnJitterMs, 2, 1000);

  return {
    warnLatencyMs,
    criticalLatencyMs,
    warnLossPct,
    criticalLossPct,
    warnJitterMs,
  };
}

export function loadTelemetryThresholds(storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null): TelemetryWarningThresholds {
  if (!storage) return DEFAULT_TELEMETRY_THRESHOLDS;
  try {
    const raw = storage.getItem(TELEMETRY_THRESHOLDS_STORAGE_KEY);
    if (!raw) return DEFAULT_TELEMETRY_THRESHOLDS;
    return sanitizeTelemetryThresholds(JSON.parse(raw));
  } catch {
    return DEFAULT_TELEMETRY_THRESHOLDS;
  }
}

export function saveTelemetryThresholds(
  thresholds: TelemetryWarningThresholds,
  storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null
): TelemetryWarningThresholds {
  const clean = sanitizeTelemetryThresholds(thresholds);
  if (storage) {
    try {
      storage.setItem(TELEMETRY_THRESHOLDS_STORAGE_KEY, JSON.stringify(clean));
    } catch {}
  }
  return clean;
}

export function appendDeviceSample(
  existing: DeviceLatencySample[] | undefined,
  sample: DeviceLatencySample,
  maxSamples = MAX_SAMPLES_PER_DEVICE
): DeviceLatencySample[] {
  const prev = existing ? existing.slice(-(maxSamples - 1)) : [];
  return [...prev, sample];
}

export function computeDeviceTelemetryStats(
  samples: DeviceLatencySample[] | undefined,
  thresholds: TelemetryWarningThresholds,
  fallback?: {
    status?: string;
    latencyMs?: number;
    missCount?: number;
  }
): DeviceTelemetryStats {
  const list = samples && samples.length > 0 ? samples : [];
  const sampleCount = list.length;

  let aliveCount = 0;
  let lossCount = 0;
  const rtts: number[] = [];

  for (const s of list) {
    if (s.alive) {
      aliveCount += 1;
      if (typeof s.latencyMs === 'number' && Number.isFinite(s.latencyMs) && s.latencyMs >= 0) {
        rtts.push(Math.round(s.latencyMs * 10) / 10);
      }
    } else {
      lossCount += 1;
    }
  }

  // Fallback before rolling samples build up
  if (sampleCount === 0 && fallback) {
    if (fallback.status === 'active') {
      aliveCount = 1;
      if (typeof fallback.latencyMs === 'number' && Number.isFinite(fallback.latencyMs) && fallback.latencyMs >= 0) {
        rtts.push(Math.round(fallback.latencyMs * 10) / 10);
      }
    }
    if ((fallback.missCount ?? 0) > 0) {
      lossCount = fallback.missCount!;
    }
  }

  const effectiveTotal = sampleCount > 0 ? sampleCount : aliveCount + lossCount;
  const packetLossPct =
    effectiveTotal > 0 ? Math.round((lossCount / effectiveTotal) * 1000) / 10 : 0;

  let minLatencyMs: number | null = null;
  let maxLatencyMs: number | null = null;
  let avgLatencyMs: number | null = null;
  let jitterMs: number | null = null;
  const latestLatencyMs = rtts.length > 0 ? rtts[rtts.length - 1] : null;

  if (rtts.length > 0) {
    let sum = 0;
    for (const v of rtts) {
      sum += v;
      if (minLatencyMs === null || v < minLatencyMs) minLatencyMs = v;
      if (maxLatencyMs === null || v > maxLatencyMs) maxLatencyMs = v;
    }
    avgLatencyMs = Math.round((sum / rtts.length) * 10) / 10;

    if (rtts.length >= 2) {
      let diffSum = 0;
      for (let i = 1; i < rtts.length; i++) {
        diffSum += Math.abs(rtts[i] - rtts[i - 1]);
      }
      jitterMs = Math.round((diffSum / (rtts.length - 1)) * 10) / 10;
    } else {
      jitterMs = 0;
    }
  }

  const alertReasons: TelemetryAlertReason[] = [];
  const checkRtt = latestLatencyMs ?? avgLatencyMs;

  if (packetLossPct >= thresholds.criticalLossPct) {
    alertReasons.push({
      code: 'loss_critical',
      severity: 'critical',
      ko: `패킷 손실 위험 (${packetLossPct.toFixed(0)}% >= ${thresholds.criticalLossPct}%)`,
      en: `Critical Packet Loss (${packetLossPct.toFixed(0)}% >= ${thresholds.criticalLossPct}%)`,
    });
  } else if (packetLossPct >= thresholds.warnLossPct) {
    alertReasons.push({
      code: 'loss_warn',
      severity: 'warning',
      ko: `패킷 손실 주의 (${packetLossPct.toFixed(0)}% >= ${thresholds.warnLossPct}%)`,
      en: `Elevated Packet Loss (${packetLossPct.toFixed(0)}% >= ${thresholds.warnLossPct}%)`,
    });
  } else if ((fallback?.missCount ?? 0) > 0) {
    alertReasons.push({
      code: 'flapping',
      severity: 'warning',
      ko: `일시 무응답 (${fallback?.missCount}회 누락)`,
      en: `Intermittent Miss (${fallback?.missCount} missed)`,
    });
  }

  if (checkRtt !== null) {
    if (checkRtt >= thresholds.criticalLatencyMs) {
      alertReasons.push({
        code: 'latency_critical',
        severity: 'critical',
        ko: `고지연 위험 (${checkRtt}ms >= ${thresholds.criticalLatencyMs}ms)`,
        en: `Critical Latency (${checkRtt}ms >= ${thresholds.criticalLatencyMs}ms)`,
      });
    } else if (checkRtt >= thresholds.warnLatencyMs) {
      alertReasons.push({
        code: 'latency_warn',
        severity: 'warning',
        ko: `지연 주의 (${checkRtt}ms >= ${thresholds.warnLatencyMs}ms)`,
        en: `High Latency (${checkRtt}ms >= ${thresholds.warnLatencyMs}ms)`,
      });
    }
  }

  if (jitterMs !== null && jitterMs >= thresholds.warnJitterMs && rtts.length >= 2) {
    alertReasons.push({
      code: 'jitter_warn',
      severity: 'warning',
      ko: `지터 불안정 (${jitterMs}ms >= ${thresholds.warnJitterMs}ms)`,
      en: `High Jitter (${jitterMs}ms >= ${thresholds.warnJitterMs}ms)`,
    });
  }

  let healthLevel: TelemetryHealthLevel = 'normal';
  if (alertReasons.some((r) => r.severity === 'critical')) {
    healthLevel = 'critical';
  } else if (alertReasons.length > 0) {
    healthLevel = 'warning';
  } else if (effectiveTotal === 0 || (rtts.length === 0 && lossCount === 0)) {
    healthLevel = 'unmeasured';
  }

  return {
    sampleCount: effectiveTotal,
    aliveCount,
    lossCount,
    packetLossPct,
    latestLatencyMs,
    minLatencyMs,
    avgLatencyMs,
    maxLatencyMs,
    jitterMs,
    healthLevel,
    alertReasons,
  };
}

export function evaluateSnmpPortCounters(
  port: SnmpHubPortInfo | undefined
): {
  errorCount: number;
  discardCount: number;
  issues: SwitchPortDiagnosticIssue[];
} {
  if (!port) {
    return { errorCount: 0, discardCount: 0, issues: [] };
  }
  const errorCount = (port.inErrors || 0) + (port.outErrors || 0);
  const discardCount = (port.inDiscards || 0) + (port.outDiscards || 0);
  const issues: SwitchPortDiagnosticIssue[] = [];

  if (errorCount > 0) {
    issues.push({
      code: 'snmp_errors',
      severity: errorCount >= 10 ? 'critical' : 'warning',
      ko: `SNMP 프레임 오류 ${errorCount}건`,
      en: `SNMP Frame Errors (${errorCount})`,
    });
  }
  if (discardCount > 0) {
    issues.push({
      code: 'snmp_discards',
      severity: discardCount >= 20 ? 'critical' : 'warning',
      ko: `패킷 폐기(Discard) ${discardCount}건`,
      en: `Port Discards (${discardCount})`,
    });
  }
  if (port.adminStatus === 'up' && port.operStatus === 'down') {
    issues.push({
      code: 'link_down',
      severity: 'critical',
      ko: '관리 UP 상태이나 링크 DOWN',
      en: 'Admin UP / Link DOWN',
    });
  }
  if (port.poeStatus === 'fault') {
    issues.push({
      code: 'poe_fault',
      severity: 'critical',
      ko: 'PoE 전원 공급 장애',
      en: 'PoE Power Fault',
    });
  }
  if (port.isUnmanagedHubSuspect && !port.isUplink) {
    issues.push({
      code: 'unmanaged_hub',
      severity: 'warning',
      ko: `비관리형 허브 분기 의심 (${port.macCount} MAC)`,
      en: `Unmanaged Hub Suspect (${port.macCount} MACs)`,
    });
  }

  return { errorCount, discardCount, issues };
}

export function getSwitchPortDiagnosticForDevice(params: {
  ip: string;
  device?: DeviceInfo;
  result?: ScanResult;
  snmpL2Map?: SnmpL2MappingResult | null;
  localIp?: string;
  localAttachment?: LocalAttachmentInfo | null;
  samplesByIp?: Record<string, DeviceLatencySample[]>;
  thresholds: TelemetryWarningThresholds;
}): SwitchPortDiagnostic | null {
  const {
    ip,
    device,
    result,
    snmpL2Map,
    localIp,
    localAttachment,
    samplesByIp,
    thresholds,
  } = params;

  const link = getEffectiveL2LinkForIp(
    ip,
    result ?? (device ? { ip, status: 'active', device } : undefined),
    snmpL2Map,
    localIp,
    localAttachment
  );

  if (!link.switchIp || !link.portName) return null;

  const matchedSw = snmpL2Map?.switches?.find((sw) => sw.switchIp === link.switchIp);
  const matchedPort = matchedSw?.ports?.find((p) => p.portName === link.portName);
  const snmpCounters = evaluateSnmpPortCounters(matchedPort);

  const stats = computeDeviceTelemetryStats(samplesByIp?.[ip], thresholds, {
    status: result?.status,
    latencyMs: device?.latency,
    missCount: result?.missCount,
  });

  const issues: SwitchPortDiagnosticIssue[] = [...snmpCounters.issues];
  if (stats.packetLossPct >= thresholds.warnLossPct) {
    issues.push({
      code: 'host_loss',
      severity: stats.packetLossPct >= thresholds.criticalLossPct ? 'critical' : 'warning',
      ko: `단말 손실 ${stats.packetLossPct.toFixed(0)}%`,
      en: `Host Loss ${stats.packetLossPct.toFixed(0)}%`,
    });
  }
  if (stats.avgLatencyMs !== null && stats.avgLatencyMs >= thresholds.warnLatencyMs) {
    issues.push({
      code: 'host_latency',
      severity: stats.avgLatencyMs >= thresholds.criticalLatencyMs ? 'critical' : 'warning',
      ko: `단말 평균 ${stats.avgLatencyMs}ms`,
      en: `Host Avg ${stats.avgLatencyMs}ms`,
    });
  }

  let severity: SwitchPortDiagnostic['severity'] = 'healthy';
  if (issues.some((i) => i.severity === 'critical')) {
    severity = 'critical';
  } else if (issues.length > 0) {
    severity = 'warning';
  }

  return {
    switchIp: link.switchIp,
    portName: link.portName,
    severity,
    errorCount: snmpCounters.errorCount,
    discardCount: snmpCounters.discardCount,
    attachedIpCount: 1,
    warningHostCount: stats.healthLevel === 'warning' ? 1 : 0,
    criticalHostCount: stats.healthLevel === 'critical' ? 1 : 0,
    avgHostLatencyMs: stats.avgLatencyMs,
    maxHostLossPct: stats.packetLossPct,
    issues,
  };
}

export function buildSwitchPortDiagnostics(params: {
  switchIp: string;
  ports: SnmpHubPortInfo[];
  results: Record<string, ScanResult>;
  snmpL2Map?: SnmpL2MappingResult | null;
  localIp?: string;
  localAttachment?: LocalAttachmentInfo | null;
  samplesByIp?: Record<string, DeviceLatencySample[]>;
  thresholds: TelemetryWarningThresholds;
}): Record<string, SwitchPortDiagnostic> {
  const {
    switchIp,
    ports,
    results,
    snmpL2Map,
    localIp,
    localAttachment,
    samplesByIp,
    thresholds,
  } = params;

  const hostsByPort = new Map<string, Array<{ ip: string; stats: DeviceTelemetryStats }>>();

  for (const [ip, res] of Object.entries(results)) {
    const link = getEffectiveL2LinkForIp(ip, res, snmpL2Map, localIp, localAttachment);
    if (link.switchIp !== switchIp || !link.portName) continue;
    const stats = computeDeviceTelemetryStats(samplesByIp?.[ip], thresholds, {
      status: res.status,
      latencyMs: res.device?.latency,
      missCount: res.missCount,
    });
    const list = hostsByPort.get(link.portName) || [];
    list.push({ ip, stats });
    hostsByPort.set(link.portName, list);
  }

  const map: Record<string, SwitchPortDiagnostic> = {};

  for (const port of ports) {
    const counters = evaluateSnmpPortCounters(port);
    const attached = hostsByPort.get(port.portName) || [];
    const issues: SwitchPortDiagnosticIssue[] = [...counters.issues];

    let warningHostCount = 0;
    let criticalHostCount = 0;
    let rttSum = 0;
    let rttCount = 0;
    let maxHostLossPct = 0;

    for (const item of attached) {
      if (item.stats.healthLevel === 'warning') warningHostCount += 1;
      if (item.stats.healthLevel === 'critical') criticalHostCount += 1;
      if (item.stats.avgLatencyMs !== null) {
        rttSum += item.stats.avgLatencyMs;
        rttCount += 1;
      }
      if (item.stats.packetLossPct > maxHostLossPct) {
        maxHostLossPct = item.stats.packetLossPct;
      }
    }

    const avgHostLatencyMs = rttCount > 0 ? Math.round((rttSum / rttCount) * 10) / 10 : null;

    if (maxHostLossPct >= thresholds.warnLossPct) {
      issues.push({
        code: 'host_loss',
        severity: maxHostLossPct >= thresholds.criticalLossPct ? 'critical' : 'warning',
        ko: `연결 단말 패킷 손실 최대 ${maxHostLossPct.toFixed(0)}%`,
        en: `Max Downstream Loss ${maxHostLossPct.toFixed(0)}%`,
      });
    }
    if (avgHostLatencyMs !== null && avgHostLatencyMs >= thresholds.warnLatencyMs) {
      issues.push({
        code: 'host_latency',
        severity: avgHostLatencyMs >= thresholds.criticalLatencyMs ? 'critical' : 'warning',
        ko: `연결 단말 평균 RTT ${avgHostLatencyMs}ms`,
        en: `Downstream Avg RTT ${avgHostLatencyMs}ms`,
      });
    }

    let severity: SwitchPortDiagnostic['severity'] = 'healthy';
    if (issues.some((i) => i.severity === 'critical')) {
      severity = 'critical';
    } else if (issues.length > 0) {
      severity = 'warning';
    }

    map[port.portName] = {
      switchIp,
      portName: port.portName,
      severity,
      errorCount: counters.errorCount,
      discardCount: counters.discardCount,
      attachedIpCount: attached.length,
      warningHostCount,
      criticalHostCount,
      avgHostLatencyMs,
      maxHostLossPct,
      issues,
    };
  }

  return map;
}
