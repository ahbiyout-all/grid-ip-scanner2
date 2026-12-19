import {
  LocalAttachmentInfo,
  NativeUnmanagedHubProbeResult,
  NetworkConfig,
  ScanResult,
  SnmpL2MappingResult,
  TopologyGraphPayload,
  UnmanagedHubCandidate,
  UnmanagedHubPlacement,
} from '../types';
import { compareIpv4 } from './cidrUtils';
import { getApiUrl, safeTimeout } from './apiConfig';
import { normalizeMac } from './localAttachmentService';
import { detectSubnetGatewayIp } from './topologyGraphBuilder';
import { isKnownSwitchVendorText } from './switchVendorCatalog';

export const UNMANAGED_HUB_STORAGE_KEY = 'grid_topology_unmanaged_hubs_v1';

interface PersistedUnmanagedHubsStore {
  version: 1;
  byScope: Record<string, UnmanagedHubPlacement[]>;
}

const SWITCH_HUB_NAME_REGEX = /\b(sw|switch|hub|l2|sg\d+|gs\d+|tl-sg|te\d+|des-|dgs-|dxs-|xgs|crs\d+|css\d+|usw-|es-|qsw-|igs-|eds-)\b/i;

function isValidPlacement(raw: unknown): raw is UnmanagedHubPlacement {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    r.id.trim().length > 0 &&
    typeof r.label === 'string' &&
    typeof r.parentIp === 'string' &&
    r.parentIp.trim().length > 0 &&
    Array.isArray(r.childIps)
  );
}

export function loadUnmanagedHubPlacements(scopeKey: string): UnmanagedHubPlacement[] {
  if (typeof window === 'undefined' || !scopeKey) return [];
  try {
    const raw = window.localStorage.getItem(UNMANAGED_HUB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<PersistedUnmanagedHubsStore>;
    if (!parsed || typeof parsed !== 'object' || !parsed.byScope) return [];
    const list = parsed.byScope[scopeKey];
    if (!Array.isArray(list)) return [];
    return list.filter(isValidPlacement).map((item) => ({
      ...item,
      childIps: Array.from(
        new Set(item.childIps.filter((ip): ip is string => typeof ip === 'string' && ip.trim().length > 0))
      ),
    }));
  } catch {
    return [];
  }
}

export function loadAllUnmanagedHubPlacements(): Record<string, UnmanagedHubPlacement[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(UNMANAGED_HUB_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<PersistedUnmanagedHubsStore>;
    if (!parsed || typeof parsed !== 'object' || !parsed.byScope) return {};
    const out: Record<string, UnmanagedHubPlacement[]> = {};
    for (const [k, v] of Object.entries(parsed.byScope)) {
      if (!Array.isArray(v)) continue;
      out[k] = v.filter(isValidPlacement);
    }
    return out;
  } catch {
    return {};
  }
}

export function saveUnmanagedHubPlacements(
  scopeKey: string,
  placements: UnmanagedHubPlacement[]
): void {
  if (typeof window === 'undefined' || !scopeKey) return;
  try {
    const existingAll = loadAllUnmanagedHubPlacements();
    const cleaned = placements.filter(isValidPlacement);
    const nextByScope: Record<string, UnmanagedHubPlacement[]> = {
      ...existingAll,
      [scopeKey]: cleaned,
    };
    if (cleaned.length === 0) {
      delete nextByScope[scopeKey];
    }
    const payload: PersistedUnmanagedHubsStore = {
      version: 1,
      byScope: nextByScope,
    };
    window.localStorage.setItem(UNMANAGED_HUB_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function upsertUnmanagedHubPlacement(
  list: UnmanagedHubPlacement[],
  incoming: UnmanagedHubPlacement
): UnmanagedHubPlacement[] {
  const claimedChildren = new Set(incoming.childIps);
  const next = list
    .filter((item) => item.id !== incoming.id)
    .map((item) => ({
      ...item,
      childIps: item.childIps.filter((ip) => !claimedChildren.has(ip) && ip !== incoming.existingDeviceIp),
    }));
  next.push({
    ...incoming,
    childIps: Array.from(claimedChildren).filter((ip) => ip !== incoming.parentIp && ip !== incoming.existingDeviceIp),
  });
  return next.sort((a, b) => a.createdAt - b.createdAt);
}

export function removeUnmanagedHubPlacement(
  list: UnmanagedHubPlacement[],
  placementId: string
): UnmanagedHubPlacement[] {
  return list.filter((item) => item.id !== placementId);
}

export async function probeBackendUnmanagedHubs(params: {
  subnet: string;
  gatewayIp: string;
  localIp?: string;
  results: Record<string, ScanResult>;
  signal?: AbortSignal;
}): Promise<NativeUnmanagedHubProbeResult | null> {
  try {
    const activeTargets = Object.values(params.results)
      .filter((r) => r.status === 'active')
      .sort((a, b) => compareIpv4(a.ip, b.ip))
      .slice(0, 256)
      .map((r) => ({
        ip: r.ip,
        mac: r.device?.mac || '',
        hostname: r.device?.hostname || '',
        vendor: r.device?.realVendor || r.device?.vendor || '',
        latency: r.device?.latency ?? 0,
        openPorts: r.device?.openPorts || [],
        switchIp: r.device?.switchIp || '',
        switchPort: r.device?.switchPort || '',
      }));

    if (activeTargets.length === 0) {
      return null;
    }

    const res = await fetch(getApiUrl('/api/topology/discover-unmanaged-hubs'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subnet: params.subnet,
        gatewayIp: params.gatewayIp,
        localIp: params.localIp || '',
        targets: activeTargets,
      }),
      signal: params.signal || safeTimeout(2200),
    });
    if (res.ok) {
      const data = (await res.json()) as NativeUnmanagedHubProbeResult;
      if (data?.success) {
        return data;
      }
    }
  } catch {
    // Graceful client fallback
  }
  return null;
}

export function discoverUnmanagedHubCandidates(params: {
  config: NetworkConfig;
  results: Record<string, ScanResult>;
  localAttachment?: LocalAttachmentInfo | null;
  snmpL2Map?: SnmpL2MappingResult | null;
  graph?: TopologyGraphPayload | null;
  nativeProbe?: NativeUnmanagedHubProbeResult | null;
  existingPlacements?: UnmanagedHubPlacement[];
  explicitGatewayIp?: string;
}): UnmanagedHubCandidate[] {
  const {
    config,
    results,
    localAttachment,
    snmpL2Map,
    nativeProbe,
    existingPlacements = [],
    explicitGatewayIp,
  } = params;

  const gatewayIp = detectSubnetGatewayIp(config.subnet, results, explicitGatewayIp);
  const candidates: UnmanagedHubCandidate[] = [];
  const seenKeys = new Set<string>();
  const placedChildIps = new Set<string>();
  const placedDeviceIps = new Set<string>();
  const placedSwitchPorts = new Set<string>();

  for (const p of existingPlacements) {
    p.childIps.forEach((ip) => placedChildIps.add(ip));
    if (p.existingDeviceIp) placedDeviceIps.add(p.existingDeviceIp);
    if (p.parentIp && p.upstreamPort) placedSwitchPorts.add(`${p.parentIp}::${p.upstreamPort}`);
  }

  const activeItems = Object.values(results)
    .filter((r) => r.status === 'active')
    .sort((a, b) => compareIpv4(a.ip, b.ip));

  const polledSwitchSet = new Set((snmpL2Map?.switches || []).map((sw) => sw.switchIp));

  // 1. SNMP FDB Multi-MAC Ports (High confidence physical port sharing)
  (snmpL2Map?.switches || []).forEach((sw) => {
    const hostMappings = Object.values(snmpL2Map?.hostMapByIp || {}).filter(
      (m) => m.switchIp === sw.switchIp
    );
    const ipsByPort = new Map<string, string[]>();
    hostMappings.forEach((m) => {
      if (!m.portName || !m.ip || m.ip === sw.switchIp || m.ip === gatewayIp) return;
      const list = ipsByPort.get(m.portName) || [];
      if (!list.includes(m.ip)) list.push(m.ip);
      ipsByPort.set(m.portName, list);
    });

    (sw.ports || []).forEach((port) => {
      if (port.hasLldpNeighbor || port.isTrunk) return;
      const childIps = (ipsByPort.get(port.portName) || []).sort(compareIpv4);
      const macCount = Math.max(port.macCount || 0, childIps.length);
      const otherUplinkCount = (sw.uplinkPorts || []).filter((up) => up !== port.portName).length;
      const isMultiMacAccess =
        port.isUnmanagedHubSuspect ||
        (!port.isUplink && macCount >= 2) ||
        (macCount >= 2 && macCount <= 24 && !childIps.includes(gatewayIp) && otherUplinkCount > 0);

      if (!isMultiMacAccess) return;
      const spKey = `${sw.switchIp}::${port.portName}`;
      if (placedSwitchPorts.has(spKey) || seenKeys.has(`snmp:${spKey}`)) return;
      seenKeys.add(`snmp:${spKey}`);

      const errSum = (port.inErrors || 0) + (port.outErrors || 0) + (port.inDiscards || 0) + (port.outDiscards || 0);
      const isLegacy100M = port.speedMbps > 0 && port.speedMbps <= 100 && macCount >= 2;
      const signals: string[] = ['no-lldp', `multi-mac:${macCount}`];
      let score = 56 + Math.min(20, (macCount - 1) * 5);
      if (isLegacy100M) {
        score += 12;
        signals.push('100m-legacy');
      }
      if (errSum > 0) {
        score += 8;
        signals.push(`err:${errSum}`);
      }
      if (port.isUnmanagedHubSuspect) {
        score += 6;
      }
      score = Math.min(98, score);

      candidates.push({
        id: `cand-snmp-${sw.switchIp}-${port.portName}`,
        label: port.alias ? `${port.alias} (${port.portName})` : `Hub · ${port.portName}`,
        parentIp: sw.switchIp,
        upstreamPort: port.portName,
        childIps,
        detectedBy: 'snmp_fdb_multi_mac',
        confidence: 'high',
        speedMbps: port.speedMbps,
        learnedMacCount: macCount,
        portAlias: port.alias,
        modelHint: isLegacy100M ? '100M Legacy Dummy Hub' : 'Unmanaged / Dummy Hub',
        inferenceScore: score,
        signals,
        evidenceKo: `스위치 ${sw.sysName || sw.switchIp} 포트 ${port.portName}에 LLDP 응답 없이 MAC ${macCount}개(${childIps.length}대 활성 IP) 학습됨${isLegacy100M ? ' · 100Mbps 저속 링크(구형 허브 의심)' : ''}${errSum > 0 ? ` · 오류/폐기 ${errSum}건` : ''}`,
        evidenceEn: `Switch ${sw.sysName || sw.switchIp} port ${port.portName} learned ${macCount} MACs (${childIps.length} active IPs) with no LLDP neighbor${isLegacy100M ? ' · 100Mbps legacy link' : ''}${errSum > 0 ? ` · ${errSum} errors/discards` : ''}`,
      });
    });
  });

  // 2. Passive L2 / PktMon / LLDP viaUnmanagedHub anomaly (works with or without SNMP)
  if (localAttachment?.viaUnmanagedHub && localAttachment.adapterIp) {
    const parentIp = localAttachment.hubIp || gatewayIp;
    const spKey = `${parentIp}::${localAttachment.portName}`;
    if (!placedSwitchPorts.has(spKey) && !seenKeys.has(`passive:${spKey}`)) {
      seenKeys.add(`passive:${spKey}`);
      candidates.push({
        id: `cand-passive-${localAttachment.portName}`,
        label: `Dummy Hub · ${localAttachment.portName}`,
        parentIp,
        upstreamPort: localAttachment.portName,
        childIps: [localAttachment.adapterIp],
        detectedBy: 'passive_l2_anomaly',
        confidence: 'high',
        speedMbps: localAttachment.speedMbps,
        modelHint: 'Desktop Unmanaged Hub',
        inferenceScore: 82,
        signals: ['passive-l2', 'local-via-hub'],
        evidenceKo: `패시브 ${localAttachment.protocolLabel || 'L2'} + 스위치 포트(${localAttachment.portName}) 다중 MAC 공유로 비관리형 허브 경유 확인`,
        evidenceEn: `Passive ${localAttachment.protocolLabel || 'L2'} + switch port ${localAttachment.portName} multi-MAC indicates local PC is behind an unmanaged hub`,
      });
    }
  } else if (nativeProbe && nativeProbe.l2SwitchHints.length >= 2) {
    const first = nativeProbe.l2SwitchHints[0];
    const parentIp = first.managementIp || gatewayIp;
    const key = `passive-multi:${parentIp}:${first.portId}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      candidates.push({
        id: `cand-l2-anomaly-${first.portId || 'port'}`,
        label: `Hub · ${first.switchName} (${first.portId || 'L2'})`,
        parentIp,
        upstreamPort: first.portId || undefined,
        childIps: [],
        detectedBy: 'passive_l2_anomaly',
        confidence: 'medium',
        modelHint: 'Pass-through L2 Hub',
        inferenceScore: 68,
        signals: ['multi-l2-frames'],
        evidenceKo: `단일 NIC에서 서로 다른 L2 인접 프레임 ${nativeProbe.l2SwitchHints.length}종 수신 (${nativeProbe.l2SwitchHints.map((h) => h.switchName).join(', ')})`,
        evidenceEn: `${nativeProbe.l2SwitchHints.length} distinct passive L2 neighbor frames heard (${nativeProbe.l2SwitchHints.map((h) => h.switchName).join(', ')})`,
      });
    }
  }

  // 3. Shared Non-Gateway MAC (Client ARP / Backend ARP Probe — repeater/bridge/dummy hub)
  const macToIpsClient = new Map<string, { ips: string[]; vendor?: string }>();
  activeItems.forEach((item) => {
    if (item.ip === gatewayIp || item.device?.ouiBlockType === 'LAA-VM') return;
    const mac = normalizeMac(item.device?.mac);
    if (!mac || mac === '00:00:00:00:00:00' || mac === 'FF:FF:FF:FF:FF:FF') return;
    const entry = macToIpsClient.get(mac) || { ips: [], vendor: item.device?.realVendor || item.device?.vendor };
    if (!entry.ips.includes(item.ip)) entry.ips.push(item.ip);
    macToIpsClient.set(mac, entry);
  });

  (nativeProbe?.duplicateMacGroups || []).forEach((grp) => {
    const normMac = normalizeMac(grp.mac);
    if (!normMac || grp.ips.length < 2) return;
    const entry = macToIpsClient.get(normMac) || { ips: [], vendor: grp.vendor };
    grp.ips.forEach((ip) => {
      if (ip !== gatewayIp && !entry.ips.includes(ip)) entry.ips.push(ip);
    });
    if (!entry.vendor && grp.vendor) entry.vendor = grp.vendor;
    macToIpsClient.set(normMac, entry);
  });

  macToIpsClient.forEach((grp, mac) => {
    if (grp.ips.length < 2) return;
    const sortedIps = [...grp.ips].sort(compareIpv4);
    const key = `dup-mac:${mac}`;
    if (seenKeys.has(key)) return;
    if (sortedIps.every((ip) => placedChildIps.has(ip))) return;
    seenKeys.add(key);

    const vendorTag = grp.vendor && grp.vendor !== 'Unknown' ? grp.vendor : 'Bridge/Hub';
    candidates.push({
      id: `cand-mac-${mac.replace(/:/g, '')}`,
      label: `${vendorTag} Hub (${mac.slice(-5)})`,
      parentIp: gatewayIp,
      childIps: sortedIps,
      detectedBy: 'arp_shared_mac_probe',
      confidence: 'high',
      modelHint: 'Transparent Bridge / Repeater Hub',
      inferenceScore: Math.min(92, 66 + sortedIps.length * 4),
      signals: ['shared-mac', `hosts:${sortedIps.length}`],
      evidenceKo: `동일 MAC(${mac})으로 ${sortedIps.length}대(${sortedIps.slice(0, 3).join(', ')})가 ARP 응답 — L2 브리지/더미 허브 추정`,
      evidenceEn: `${sortedIps.length} hosts (${sortedIps.slice(0, 3).join(', ')}) share MAC ${mac} — likely transparent bridge or repeater hub`,
    });
  });

  // 4. Non-SNMP Switching-Hub / Web-Smart Hub Hardware Devices (promote existing IP to intermediate node!)
  const probeSwitchByIp = new Map(
    (nativeProbe?.switchDeviceCandidates || []).map((c) => [c.ip, c])
  );

  activeItems.forEach((item) => {
    if (item.ip === gatewayIp || polledSwitchSet.has(item.ip) || placedDeviceIps.has(item.ip)) {
      return;
    }
    const dev = item.device;
    const vendor = dev?.realVendor || dev?.vendor || '';
    const hostname = dev?.hostname && dev.hostname !== 'Unknown' ? dev.hostname : '';
    const devType = dev?.deviceType || '';
    const hay = `${vendor} ${hostname} ${devType}`.trim();
    const probeMatch = probeSwitchByIp.get(item.ip);
    const hasMgmtPort = (dev?.openPorts || []).some((p) => [80, 443, 8080, 8443, 22, 23, 161].includes(p));
    const looksLikeHubHardware =
      Boolean(probeMatch) ||
      Boolean(dev?.udp161Open) ||
      SWITCH_HUB_NAME_REGEX.test(hostname) ||
      SWITCH_HUB_NAME_REGEX.test(devType) ||
      (isKnownSwitchVendorText(hay) && hasMgmtPort);

    if (!looksLikeHubHardware) return;
    const key = `infra-dev:${item.ip}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    const parentIp =
      dev?.switchIp && dev.switchIp !== item.ip ? dev.switchIp : gatewayIp;
    const labelBase = hostname || (vendor && vendor !== 'Unknown' ? `${vendor} Hub` : `Hub ${item.ip}`);
    const devSignals: string[] = [];
    let devScore = 40;
    if (dev?.udp161Open) {
      devScore += 28;
      devSignals.push('udp-161');
    }
    if (isKnownSwitchVendorText(hay)) {
      devScore += 16;
      devSignals.push('switch-vendor');
    }
    if (hasMgmtPort) {
      devScore += 10;
      devSignals.push('mgmt-port');
    }
    if (probeMatch) {
      devScore += 10;
      devSignals.push('native-match');
    }
    candidates.push({
      id: `cand-device-${item.ip}`,
      label: labelBase,
      parentIp,
      upstreamPort: dev?.switchPort || undefined,
      childIps: [],
      existingDeviceIp: item.ip,
      detectedBy: 'infra_hub_device',
      confidence: dev?.udp161Open || probeMatch ? 'high' : 'medium',
      speedMbps: dev?.switchPortSpeedMbps,
      modelHint: dev?.deviceModel || devType || (vendor ? `${vendor} Switching Hub` : 'Switching Hub'),
      inferenceScore: Math.min(96, devScore),
      signals: devSignals,
      evidenceKo: `${item.ip} (${hay || '네트워크 장비'})가 SNMP L2 미매핑 스위치/허브로 식별됨 — 중간 경로 노드로 승격 가능`,
      evidenceEn: `${item.ip} (${hay || 'network device'}) looks like an unmapped switching hub — promote to intermediate node`,
    });
  });

  // 5. Subnet RTT Segment Clusters (honest latency-band grouping for manual verification)
  (nativeProbe?.rttClusters || []).forEach((cluster, idx) => {
    const unplaced = cluster.ips.filter((ip) => ip !== gatewayIp && !placedChildIps.has(ip));
    if (unplaced.length < 3) return;
    const key = `rtt:${cluster.minMs}-${cluster.maxMs}:${unplaced.join(',')}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    candidates.push({
      id: `cand-rtt-${idx}-${cluster.minMs}`,
      label: `Segment Hub (${cluster.minMs}–${cluster.maxMs}ms)`,
      parentIp: gatewayIp,
      childIps: unplaced,
      detectedBy: 'subnet_segment_probe',
      confidence: 'medium',
      modelHint: 'Latency Segment / Remote Hub',
      inferenceScore: Math.min(58, 28 + unplaced.length * 4),
      signals: ['rtt-cluster', `${cluster.minMs}-${cluster.maxMs}ms`],
      evidenceKo: `게이트웨이 대비 +4ms 이상 지연 대역(${cluster.minMs}–${cluster.maxMs}ms)에 단말 ${unplaced.length}대 밀집 (현장 LED 점멸 확인 권장)`,
      evidenceEn: `${unplaced.length} unmapped hosts clustered at ${cluster.minMs}–${cluster.maxMs}ms RTT above gateway (verify with LED beacon)`,
    });
  });

  // Sort: Highest inferenceScore first, then confidence, method rank, child count
  const rankMethod = {
    snmp_fdb_multi_mac: 0,
    passive_l2_anomaly: 1,
    arp_shared_mac_probe: 2,
    infra_hub_device: 3,
    subnet_segment_probe: 4,
    manual_intermediate: 5,
  } as const;

  return candidates.sort((a, b) => {
    const scoreDiff = (b.inferenceScore ?? 0) - (a.inferenceScore ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    const confDiff = (a.confidence === 'high' ? 0 : 1) - (b.confidence === 'high' ? 0 : 1);
    if (confDiff !== 0) return confDiff;
    const methodDiff = rankMethod[a.detectedBy] - rankMethod[b.detectedBy];
    if (methodDiff !== 0) return methodDiff;
    if (b.childIps.length !== a.childIps.length) return b.childIps.length - a.childIps.length;
    return compareIpv4(a.parentIp, b.parentIp);
  });
}
