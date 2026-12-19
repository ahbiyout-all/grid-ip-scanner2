import type {
  DeviceAlias,
  LocalAttachmentInfo,
  ScanResult,
  SnmpL2MappingResult,
  TopologyEdge,
  TopologyGraphPayload,
  TopologyNode,
} from '../types';
import { normalizeMacKey } from './deviceAliasManager';
import {
  computeDeviceTelemetryStats,
  DEFAULT_TELEMETRY_THRESHOLDS,
  DeviceLatencySample,
  evaluateSnmpPortCounters,
  getSwitchPortDiagnosticForDevice,
  TelemetryWarningThresholds,
} from './deviceTelemetryUtils';
import type { Point2D } from './topologyLayoutEngine';

export type TopologySearchCategory = 'switch' | 'port' | 'device';

export interface TopologySearchMatch {
  ip: string;
  node: TopologyNode;
  category: TopologySearchCategory;
  matchReasonKo: string;
  matchReasonEn: string;
  aliasName?: string;
  switchLabel?: string;
  portLabel?: string;
  score: number;
  isHiddenByFilter: boolean;
}

export interface NodeFaultReasonSummary {
  severity: 'warning' | 'critical';
  labelKo: string;
  labelEn: string;
  allReasonsKo: string[];
  allReasonsEn: string[];
}

export interface TopologyFaultHighlightSet {
  faultNodeIds: Set<string>;
  criticalNodeIds: Set<string>;
  warningNodeIds: Set<string>;
  pathNodeIds: Set<string>;
  pathEdgeIds: Set<string>;
  edgeSeverityById: Map<string, 'warning' | 'critical'>;
  reasonsByIp: Map<string, NodeFaultReasonSummary>;
}

function getAliasForNode(
  node: TopologyNode,
  aliases?: Record<string, DeviceAlias>
): DeviceAlias | undefined {
  if (!aliases) return undefined;
  const macKey = normalizeMacKey(node.mac, node.ip);
  return (macKey ? aliases[macKey] : undefined) || aliases[`IP:${node.ip}`];
}

export function buildTopologySearchMatches(params: {
  nodes: TopologyNode[];
  query: string;
  aliases?: Record<string, DeviceAlias>;
  visibleIpSet?: Set<string>;
}): TopologySearchMatch[] {
  const { nodes, query, aliases, visibleIpSet } = params;
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const matches: TopologySearchMatch[] = [];

  for (const node of nodes) {
    const alias = getAliasForNode(node, aliases);
    const aliasName = alias?.nickname?.trim() || '';
    const aliasNotes = alias?.notes?.trim() || '';

    const ipLower = node.ip.toLowerCase();
    const macLower = (node.mac || '').toLowerCase();
    const labelLower = (node.label || '').toLowerCase();
    const vendorLower = (node.switchVendor || node.vendor || '').toLowerCase();
    const typeLower = (node.deviceType || '').toLowerCase();
    const switchNameLower = (node.switchName || '').toLowerCase();
    const switchIpLower = (node.switchIp || node.parentSwitchIp || '').toLowerCase();
    const switchModelLower = (node.switchModel || '').toLowerCase();
    const portLower = (node.switchPort || node.hubPortName || '').toLowerCase();
    const vlanStr = node.vlanId ? `vlan${node.vlanId} v${node.vlanId}` : '';
    const portsStr = (node.openPorts || []).join(',');
    const aliasLower = aliasName.toLowerCase();
    const notesLower = aliasNotes.toLowerCase();

    const switchMatched =
      Boolean(switchNameLower && switchNameLower.includes(q)) ||
      Boolean(switchIpLower && switchIpLower.includes(q)) ||
      Boolean(switchModelLower && switchModelLower.includes(q)) ||
      ((node.isSwitch || node.isUnmanagedHub) &&
        (ipLower.includes(q) || labelLower.includes(q) || aliasLower.includes(q)));

    const portMatched =
      Boolean(portLower && portLower.includes(q)) ||
      Boolean(vlanStr && vlanStr.includes(q));

    const deviceMatched =
      ipLower.includes(q) ||
      macLower.includes(q) ||
      labelLower.includes(q) ||
      vendorLower.includes(q) ||
      typeLower.includes(q) ||
      aliasLower.includes(q) ||
      notesLower.includes(q) ||
      portsStr.includes(q);

    if (!switchMatched && !portMatched && !deviceMatched) {
      continue;
    }

    let category: TopologySearchCategory = 'device';
    let matchReasonKo = '장치 정보';
    let matchReasonEn = 'Device';
    let score = 40;

    if (portMatched && !ipLower.includes(q)) {
      category = 'port';
      const portTag = node.switchPort || node.hubPortName || (node.vlanId ? `VLAN ${node.vlanId}` : '');
      matchReasonKo = portTag ? `포트 ${portTag}` : '스위치 포트';
      matchReasonEn = portTag ? `Port ${portTag}` : 'Switch Port';
      score = portLower === q ? 98 : 82;
    } else if (switchMatched && (node.isSwitch || node.isUnmanagedHub || !ipLower.includes(q))) {
      category = 'switch';
      const swTag = node.switchName || node.switchIp || node.label;
      matchReasonKo = node.isSwitch || node.isUnmanagedHub ? '스위치 · 허브' : `연결 스위치 (${swTag})`;
      matchReasonEn = node.isSwitch || node.isUnmanagedHub ? 'Switch / Hub' : `Switch (${swTag})`;
      score =
        node.isSwitch || node.isUnmanagedHub
          ? ipLower === q || labelLower === q
            ? 100
            : 88
          : 74;
    } else {
      category = 'device';
      if (ipLower === q) {
        score = 100;
        matchReasonKo = 'IP 정확 일치';
        matchReasonEn = 'Exact IP';
      } else if (ipLower.includes(q)) {
        score = 92;
        matchReasonKo = 'IP';
        matchReasonEn = 'IP';
      } else if (aliasLower && aliasLower.includes(q)) {
        score = 90;
        matchReasonKo = `별칭 (${aliasName})`;
        matchReasonEn = `Alias (${aliasName})`;
      } else if (labelLower.includes(q)) {
        score = 84;
        matchReasonKo = '호스트명';
        matchReasonEn = 'Hostname';
      } else if (macLower.includes(q)) {
        score = 78;
        matchReasonKo = 'MAC';
        matchReasonEn = 'MAC';
      } else if (portsStr.includes(q)) {
        score = 70;
        matchReasonKo = `개방 포트 (${portsStr})`;
        matchReasonEn = `Open Port (${portsStr})`;
      } else {
        score = 64;
        matchReasonKo = vendorLower.includes(q) ? '제조사' : '메모/유형';
        matchReasonEn = vendorLower.includes(q) ? 'Vendor' : 'Meta/Notes';
      }
    }

    if (node.isSwitch) score += 4;
    if (node.tier === 'gateway') score += 5;

    matches.push({
      ip: node.ip,
      node,
      category,
      matchReasonKo,
      matchReasonEn,
      aliasName: aliasName || undefined,
      switchLabel: node.switchName || node.switchIp || node.parentSwitchIp || undefined,
      portLabel: node.switchPort || node.hubPortName || undefined,
      score,
      isHiddenByFilter: visibleIpSet ? !visibleIpSet.has(node.ip) : false,
    });
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.ip.localeCompare(b.ip, undefined, { numeric: true });
  });

  return matches;
}

export function computeFaultPathHighlightSet(params: {
  graph: TopologyGraphPayload;
  results: Record<string, ScanResult>;
  telemetryByIp?: Record<string, DeviceLatencySample[]>;
  telemetryThresholds?: TelemetryWarningThresholds;
  snmpL2Map?: SnmpL2MappingResult | null;
  localIp?: string;
  localAttachment?: LocalAttachmentInfo | null;
}): TopologyFaultHighlightSet {
  const {
    graph,
    results,
    telemetryByIp,
    telemetryThresholds = DEFAULT_TELEMETRY_THRESHOLDS,
    snmpL2Map,
    localIp,
    localAttachment,
  } = params;

  const faultNodeIds = new Set<string>();
  const criticalNodeIds = new Set<string>();
  const warningNodeIds = new Set<string>();
  const pathNodeIds = new Set<string>();
  const pathEdgeIds = new Set<string>();
  const edgeSeverityById = new Map<string, 'warning' | 'critical'>();
  const reasonsByIp = new Map<string, NodeFaultReasonSummary>();

  const nodeByIp = new Map(graph.nodes.map((n) => [n.ip, n]));
  const incomingByTo = new Map<string, TopologyEdge[]>();
  for (const edge of graph.edges) {
    const list = incomingByTo.get(edge.toIp) || [];
    list.push(edge);
    incomingByTo.set(edge.toIp, list);
  }

  for (const node of graph.nodes) {
    const reasonsKo: string[] = [];
    const reasonsEn: string[] = [];
    let highest: 'warning' | 'critical' | null = null;

    const raise = (sev: 'warning' | 'critical', ko: string, en: string) => {
      reasonsKo.push(ko);
      reasonsEn.push(en);
      if (sev === 'critical' || highest === null) {
        if (highest !== 'critical') highest = sev;
      }
    };

    // 1. Security / risk / trace timeout signals
    if (node.riskState === 'conflict') {
      raise('critical', node.reason || 'IP/MAC 충돌 경보', node.reason || 'IP/MAC Conflict');
    } else if (node.riskState === 'intruder') {
      raise('critical', node.reason || '비인가 낯선 단말', node.reason || 'Unrecognized Host');
    } else if (node.riskState === 'soft_trust') {
      raise('warning', node.reason || '식별자 변동 유예', node.reason || 'Soft-Trust Grace');
    }

    if (node.isTraceTimeout || node.liveStatus === 'timeout') {
      raise('warning', '트레이스 홉 응답 시간 초과', 'Trace Hop Timeout');
    }

    // 2. Telemetry RTT / Packet-Loss / Jitter warnings
    const scanRes = results[node.ip];
    const stats = computeDeviceTelemetryStats(telemetryByIp?.[node.ip], telemetryThresholds, {
      status: scanRes?.status,
      latencyMs: node.liveRttMs ?? node.latencyMs ?? scanRes?.device?.latency,
      missCount: scanRes?.missCount,
    });
    for (const reason of stats.alertReasons) {
      raise(reason.severity, reason.ko, reason.en);
    }

    // 3. Switch SNMP port counter diagnostics (for switch nodes themselves & attached hosts)
    if (node.isSwitch) {
      const sw = snmpL2Map?.switches?.find((s) => s.switchIp === node.ip);
      if (sw) {
        for (const p of sw.ports || []) {
          const evaluated = evaluateSnmpPortCounters(p);
          for (const issue of evaluated.issues) {
            raise(issue.severity, `${p.portName}: ${issue.ko}`, `${p.portName}: ${issue.en}`);
          }
        }
      }
    } else {
      const portDiag = getSwitchPortDiagnosticForDevice({
        ip: node.ip,
        device: scanRes?.device,
        result: scanRes,
        snmpL2Map,
        localIp,
        localAttachment,
        samplesByIp: telemetryByIp,
        thresholds: telemetryThresholds,
      });
      if (portDiag) {
        for (const issue of portDiag.issues) {
          // Avoid duplicating host_loss/host_latency already captured by telemetry stats
          if (issue.code === 'host_loss' || issue.code === 'host_latency') continue;
          raise(issue.severity, `${portDiag.portName}: ${issue.ko}`, `${portDiag.portName}: ${issue.en}`);
        }
      }
    }

    if (highest && reasonsKo.length > 0) {
      faultNodeIds.add(node.ip);
      pathNodeIds.add(node.ip);
      if (highest === 'critical') {
        criticalNodeIds.add(node.ip);
      } else {
        warningNodeIds.add(node.ip);
      }
      reasonsByIp.set(node.ip, {
        severity: highest,
        labelKo: reasonsKo[0],
        labelEn: reasonsEn[0],
        allReasonsKo: reasonsKo,
        allReasonsEn: reasonsEn,
      });
    }
  }

  // Propagate fault paths upward along edges to root gateway
  for (const faultIp of faultNodeIds) {
    const faultSev = criticalNodeIds.has(faultIp) ? 'critical' : 'warning';
    const queue = [faultIp];
    const visited = new Set<string>([faultIp]);

    while (queue.length > 0) {
      const cur = queue.shift()!;
      const incoming = incomingByTo.get(cur) || [];
      if (incoming.length > 0) {
        for (const edge of incoming) {
          pathEdgeIds.add(edge.id);
          const prevSev = edgeSeverityById.get(edge.id);
          if (prevSev !== 'critical') {
            edgeSeverityById.set(edge.id, faultSev);
          }
          pathNodeIds.add(edge.fromIp);
          if (!visited.has(edge.fromIp)) {
            visited.add(edge.fromIp);
            queue.push(edge.fromIp);
          }
        }
      } else {
        const parentIp = nodeByIp.get(cur)?.parentIp;
        if (parentIp && nodeByIp.has(parentIp) && !visited.has(parentIp)) {
          pathNodeIds.add(parentIp);
          visited.add(parentIp);
          queue.push(parentIp);
        }
      }
    }
  }

  return {
    faultNodeIds,
    criticalNodeIds,
    warningNodeIds,
    pathNodeIds,
    pathEdgeIds,
    edgeSeverityById,
    reasonsByIp,
  };
}

export function computeTopologyKeyboardMove(params: {
  currentIp: string | null;
  key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  posMap: Map<string, Point2D>;
  hiddenNodeIps: Set<string>;
  gatewayIp?: string;
}): string | null {
  const { currentIp, key, nodes, edges, posMap, hiddenNodeIps, gatewayIp } = params;
  const visibleNodes = nodes.filter((n) => !hiddenNodeIps.has(n.ip) && posMap.has(n.ip));
  if (visibleNodes.length === 0) return null;

  const visibleByIp = new Map(visibleNodes.map((n) => [n.ip, n]));

  if (!currentIp || !visibleByIp.has(currentIp)) {
    if (gatewayIp && visibleByIp.has(gatewayIp)) return gatewayIp;
    return visibleNodes[0].ip;
  }

  const incomingParent = new Map<string, string>();
  const childrenByParent = new Map<string, string[]>();
  for (const edge of edges) {
    if (!visibleByIp.has(edge.fromIp) || !visibleByIp.has(edge.toIp)) continue;
    if (!incomingParent.has(edge.toIp)) {
      incomingParent.set(edge.toIp, edge.fromIp);
    }
    const list = childrenByParent.get(edge.fromIp) || [];
    if (!list.includes(edge.toIp)) {
      list.push(edge.toIp);
      childrenByParent.set(edge.fromIp, list);
    }
  }

  const sortByXThenIp = (ips: string[]) =>
    [...ips].sort((a, b) => {
      const pa = posMap.get(a);
      const pb = posMap.get(b);
      if (pa && pb && Math.abs(pa.x - pb.x) > 1) return pa.x - pb.x;
      return a.localeCompare(b, undefined, { numeric: true });
    });

  const curNode = visibleByIp.get(currentIp)!;
  const parentIp = incomingParent.get(currentIp) || (curNode.parentIp && visibleByIp.has(curNode.parentIp) ? curNode.parentIp : undefined);

  if (key === 'ArrowUp') {
    if (parentIp && visibleByIp.has(parentIp)) return parentIp;
    // Fallback to spatially closest node above
    const curPos = posMap.get(currentIp)!;
    const above = visibleNodes
      .filter((n) => n.ip !== currentIp && posMap.get(n.ip)!.y < curPos.y - 8)
      .sort((a, b) => {
        const pa = posMap.get(a.ip)!;
        const pb = posMap.get(b.ip)!;
        return Math.hypot(pa.x - curPos.x, pa.y - curPos.y) - Math.hypot(pb.x - curPos.x, pb.y - curPos.y);
      });
    return above[0]?.ip || null;
  }

  if (key === 'ArrowDown') {
    const children = sortByXThenIp(childrenByParent.get(currentIp) || []);
    if (children.length > 0) return children[0];
    const curPos = posMap.get(currentIp)!;
    const below = visibleNodes
      .filter((n) => n.ip !== currentIp && posMap.get(n.ip)!.y > curPos.y + 8)
      .sort((a, b) => {
        const pa = posMap.get(a.ip)!;
        const pb = posMap.get(b.ip)!;
        return Math.hypot(pa.x - curPos.x, pa.y - curPos.y) - Math.hypot(pb.x - curPos.x, pb.y - curPos.y);
      });
    return below[0]?.ip || null;
  }

  // ArrowLeft / ArrowRight: cycle siblings under same parent, or same hopDepth peers
  const rawPeers = parentIp
    ? childrenByParent.get(parentIp) || []
    : visibleNodes
        .filter((n) => (n.hopDepth ?? 0) === (curNode.hopDepth ?? 0))
        .map((n) => n.ip);

  const peers = sortByXThenIp(rawPeers.includes(currentIp) ? rawPeers : [currentIp, ...rawPeers]);
  if (peers.length <= 1) return null;
  const idx = peers.indexOf(currentIp);
  if (idx < 0) return peers[0];
  const delta = key === 'ArrowLeft' ? -1 : 1;
  return peers[(idx + delta + peers.length) % peers.length];
}

export function computeGridTableKeyboardStep(params: {
  currentIp: string | null;
  key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End';
  visibleIps: string[];
  mode: 'grid' | 'table';
  gridColumns?: number;
}): string | null {
  const { currentIp, key, visibleIps, mode, gridColumns = 16 } = params;
  if (visibleIps.length === 0) return null;

  if (key === 'Home') return visibleIps[0];
  if (key === 'End') return visibleIps[visibleIps.length - 1];

  const idx = currentIp ? visibleIps.indexOf(currentIp) : -1;
  if (idx < 0) {
    return key === 'ArrowUp' || key === 'ArrowLeft'
      ? visibleIps[visibleIps.length - 1]
      : visibleIps[0];
  }

  if (key === 'ArrowLeft') {
    return visibleIps[Math.max(0, idx - 1)];
  }
  if (key === 'ArrowRight') {
    return visibleIps[Math.min(visibleIps.length - 1, idx + 1)];
  }
  if (key === 'ArrowUp') {
    const step = mode === 'grid' ? gridColumns : 1;
    return visibleIps[Math.max(0, idx - step)];
  }
  // ArrowDown
  const step = mode === 'grid' ? gridColumns : 1;
  return visibleIps[Math.min(visibleIps.length - 1, idx + step)];
}
