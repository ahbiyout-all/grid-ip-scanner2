import {
  DeviceAlias,
  LocalAttachmentInfo,
  NetworkConfig,
  ScanResult,
  SnmpL2MappingResult,
  TopologyEdge,
  TopologyEdgeRelation,
  TopologyGraphPayload,
  TopologyLinkOrigin,
  TopologyNode,
  TopologyNodeTier,
  TopologyRiskState,
  TopologyTraceResult,
  UnmanagedHubPlacement,
} from '../types';
import { compareIpv4 } from './cidrUtils';
import { ConflictInfo, isConflictAlert } from './conflictDetector';
import { isPassiveAttachmentSource, normalizeMac } from './localAttachmentService';
import { matchSwitchVendorPriority } from './switchVendorCatalog';

const INFRA_KEYWORDS = [
  'cisco',
  'hpe',
  'hewlett',
  'procurve',
  'aruba',
  'fortinet',
  'fortiswitch',
  'juniper',
  'palo alto',
  'ahnlab',
  'genians',
  'iptime',
  'efm',
  'mikrotik',
  'routeros',
  'swos',
  'ubiquiti',
  'unifi',
  'edgeswitch',
  'dasan',
  'ubiquoss',
  'corecess',
  'allied telesis',
  'extreme',
  'brocade',
  'ruckus',
  'huawei',
  'h3c',
  'arista',
  'ruijie',
  'netgear',
  'd-link',
  'zyxel',
  'tp-link',
  'asus',
  'gateway',
  'router',
  'switch',
  'firewall',
  'access point',
  'ap-',
  'nas',
  'synology',
  'qnap',
  'proxmox',
  'esxi',
];

const VM_KEYWORDS = [
  'vmware',
  'virtualbox',
  'qemu',
  'kvm',
  'docker',
  'hyper-v',
  'parallels',
  'virtual',
  'proxmox',
  'wsl',
  'container',
];

const HYPERVISOR_HOST_KEYWORDS = [
  'proxmox',
  'pve',
  'esxi',
  'hyper-v',
  'docker',
  'synology',
  'qnap',
  'unraid',
  'truenas',
  'nas',
  'server',
];

const HYPERVISOR_PORTS = new Set([8006, 2375, 2376, 902, 5000, 5001, 2377, 16509]);

export function detectSubnetGatewayIp(
  subnet: string,
  results: Record<string, ScanResult>,
  explicitGatewayIp?: string
): string {
  if (explicitGatewayIp && explicitGatewayIp.startsWith(`${subnet}.`)) {
    return explicitGatewayIp;
  }
  const dot1 = `${subnet}.1`;
  const dot254 = `${subnet}.254`;
  const dot253 = `${subnet}.253`;
  if (results[dot1]?.status === 'active') return dot1;
  if (results[dot254]?.status === 'active') return dot254;
  if (results[dot253]?.status === 'active') return dot253;
  return dot1;
}

function getSubnetPrefix(ip: string): string {
  const parts = ip.split('.');
  return parts.length >= 3 ? `${parts[0]}.${parts[1]}.${parts[2]}` : ip;
}

function normalizeSysName(name: string | undefined): string {
  if (!name) return '';
  return name.trim().toLowerCase().split('.')[0];
}

function isHypervisorCandidate(node: TopologyNode): boolean {
  if (node.tier === 'gateway' || node.isSwitch || node.tier === 'vm') return false;
  if (node.isHost) return true;
  const hay = `${node.label} ${node.vendor || ''} ${node.deviceType || ''}`.toLowerCase();
  if (HYPERVISOR_HOST_KEYWORDS.some((kw) => hay.includes(kw))) return true;
  if ((node.openPorts || []).some((p) => HYPERVISOR_PORTS.has(p))) return true;
  return false;
}

function resolveTier(
  ip: string,
  gatewayIp: string,
  vendor: string,
  hostname: string,
  deviceType: string,
  isProxyArp: boolean,
  isLaaVm: boolean
): TopologyNodeTier {
  if (ip === gatewayIp) return 'gateway';
  const haystack = `${vendor} ${hostname} ${deviceType}`.toLowerCase();
  const looksHypervisor =
    haystack.includes('proxmox') ||
    haystack.includes('esxi') ||
    haystack.includes('synology') ||
    haystack.includes('qnap');
  if (isProxyArp || INFRA_KEYWORDS.some((kw) => haystack.includes(kw))) {
    return 'infra';
  }
  if (!looksHypervisor && (isLaaVm || VM_KEYWORDS.some((kw) => haystack.includes(kw)))) {
    return 'vm';
  }
  return 'endpoint';
}

function getRiskEdgeRelation(riskState: TopologyRiskState): {
  relation: TopologyEdgeRelation;
  label?: string;
} {
  if (riskState === 'proxy_arp') {
    return { relation: 'proxy_arp_alias', label: 'Proxy-ARP' };
  }
  if (riskState === 'conflict') {
    return { relation: 'conflict_alert', label: 'Conflict' };
  }
  if (riskState === 'soft_trust') {
    return { relation: 'soft_trust_link', label: 'Soft Trust' };
  }
  if (riskState === 'intruder') {
    return { relation: 'intruder_link', label: 'Intruder' };
  }
  return { relation: 'uplink', label: undefined };
}

export function buildClientTopologyGraph(params: {
  config: NetworkConfig;
  results: Record<string, ScanResult>;
  detectedConflicts: Map<string, ConflictInfo>;
  detectedIntruders: Array<{ ip: string }>;
  softTrustedDevices: Array<{ ip: string; similarityScore?: number }>;
  aliases: Record<string, DeviceAlias>;
  localIpInfo?: { ip: string; subnet: string } | null;
  localMacs?: string[];
  localAttachment?: LocalAttachmentInfo | null;
  vlanTag?: string;
  explicitGatewayIp?: string;
  snmpL2Map?: SnmpL2MappingResult | null;
  customHubPlacements?: UnmanagedHubPlacement[];
}): TopologyGraphPayload {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const {
    config,
    results,
    detectedConflicts,
    detectedIntruders,
    softTrustedDevices,
    aliases,
    localIpInfo,
    localMacs = [],
    localAttachment,
    vlanTag,
    explicitGatewayIp,
    snmpL2Map,
    customHubPlacements = [],
  } = params;

  const gatewayIp = detectSubnetGatewayIp(config.subnet, results, explicitGatewayIp);
  const primaryPrefix = getSubnetPrefix(gatewayIp || `${config.subnet}.1`);
  const intruderSet = new Set(detectedIntruders.map((d) => d.ip));
  const softTrustMap = new Map(softTrustedDevices.map((d) => [d.ip, d]));
  const localMacSet = new Set(localMacs.map((m) => normalizeMac(m)).filter(Boolean));

  const activeItems = Object.values(results).filter((r) => r.status === 'active');
  const nodes: TopologyNode[] = [];
  const edges: TopologyEdge[] = [];

  const hasGatewayActive = activeItems.some((item) => item.ip === gatewayIp);
  if (!hasGatewayActive && activeItems.length > 0 && gatewayIp) {
    nodes.push({
      id: gatewayIp,
      ip: gatewayIp,
      label: 'Gateway / L3 Router',
      tier: 'gateway',
      riskState: 'normal',
      openPortCount: 0,
      vlanTag,
      isActive: false,
      hopDepth: 0,
      childCount: 0,
    });
  }

  const switchIps = new Set<string>((snmpL2Map?.switches || []).map((sw) => sw.switchIp));
  const nodeByIp = new Map<string, TopologyNode>();
  nodes.forEach((n) => nodeByIp.set(n.ip, n));

  const switchSummaryPreMap = new Map<string, NonNullable<SnmpL2MappingResult['switches']>[number]>();
  (snmpL2Map?.switches || []).forEach((sw) => {
    if (sw.switchIp) switchSummaryPreMap.set(sw.switchIp, sw);
  });

  activeItems
    .sort((a, b) => compareIpv4(a.ip, b.ip))
    .forEach((item) => {
      const dev = item.device;
      const conflict = detectedConflicts.get(item.ip);
      const isProxyArp = Boolean(conflict?.isGatewayProxyArp);
      const isRealConflict = Boolean(isConflictAlert(conflict));
      const isSoftTrust = softTrustMap.has(item.ip);
      const isIntruder = intruderSet.has(item.ip);

      let riskState: TopologyRiskState = 'normal';
      let reason = '';
      if (isRealConflict) {
        riskState = 'conflict';
        reason = conflict?.reason || 'IP/MAC conflict detected';
      } else if (isProxyArp) {
        riskState = 'proxy_arp';
        reason = conflict?.reason || 'Benign Gateway/Infra Proxy-ARP';
      } else if (isSoftTrust) {
        riskState = 'soft_trust';
        const sim = softTrustMap.get(item.ip)?.similarityScore;
        reason = sim ? `Soft-Trust LAA Grace (${sim}%)` : 'Soft-Trust LAA Grace';
      } else if (isIntruder) {
        riskState = 'intruder';
        reason = 'Unrecognized Host (Intruder Watch)';
      }

      const macClean = (dev?.mac || '').replace(/[:\-]/g, '').toUpperCase();
      const alias = (macClean && aliases[macClean]) || aliases[item.ip];
      const displayLabel =
        alias?.nickname ||
        (dev?.hostname && dev.hostname !== 'Unknown' ? dev.hostname : '') ||
        dev?.realVendor ||
        dev?.vendor ||
        item.ip;

      const l2Mapping = snmpL2Map?.hostMapByIp?.[item.ip];
      const matchedSwitch = l2Mapping?.switchIp ? switchSummaryPreMap.get(l2Mapping.switchIp) : undefined;
      const matchedPort = matchedSwitch?.ports?.find((p) => p.portName === l2Mapping?.portName);
      const snmpVendorPriority = matchSwitchVendorPriority({
        sysObjectId: dev?.snmpSysObjectId,
        sysDescr: dev?.snmpSysDescr || dev?.snmp,
        vendor: dev?.realVendor || dev?.vendor,
        hostname: dev?.hostname,
        webTitle: dev?.webTitle,
        deviceType: dev?.deviceType,
        openPorts: dev?.openPorts,
      });
      const devCatLower = (dev?.deviceCategory || '').toLowerCase();
      const isNonSwitchCat = ['printer', 'copier', 'fax', 'hvac', 'power', 'tv', 'plc', 'cctv', 'nas'].includes(devCatLower);
      const snmpTextHint = `${dev?.snmp || ''} ${dev?.snmpSysDescr || ''} ${dev?.deviceType || ''} ${dev?.deviceModel || ''} ${dev?.realVendor || ''} ${dev?.vendor || ''}`.toLowerCase();
      const snmpDiscoveredSwitch = Boolean(
        !isNonSwitchCat &&
          !snmpVendorPriority.excludedAsNonSwitch &&
          dev?.udp161Open &&
          (snmpVendorPriority.matched ||
            Boolean(dev?.snmpSysObjectId) ||
            /\b(switch|catalyst|procurve|fortiswitch|edgeswitch|dasan|ubiquoss|swos|routeros|omniswitch|scalance|jetnet)\b/.test(snmpTextHint))
      );
      const isSwitch = switchIps.has(item.ip) || snmpDiscoveredSwitch || devCatLower === 'switch';
      const isLaaVm = dev?.ouiBlockType === 'LAA-VM';
      const resolvedTier =
        isSwitch && item.ip !== gatewayIp
          ? 'infra'
          : resolveTier(
              item.ip,
              gatewayIp,
              dev?.realVendor || dev?.vendor || '',
              dev?.hostname || '',
              `${dev?.deviceType || ''} ${dev?.snmpSysDescr || ''}`,
              isProxyArp,
              isLaaVm
            );

      const isHostMatch = Boolean(
        (localIpInfo?.ip && localIpInfo.ip === item.ip) ||
          (dev?.mac && localMacSet.has(normalizeMac(dev.mac)))
      );

      const snmpNodeReason =
        !reason && dev?.snmpAuthStatus === 'auth_required'
          ? 'UDP 161 active · SNMP credentials required'
          : !reason && dev?.snmpSysDescr
          ? dev.snmpSysDescr.slice(0, 72)
          : reason;

      const node: TopologyNode = {
        id: item.ip,
        ip: item.ip,
        label: displayLabel,
        mac: dev?.mac,
        vendor: dev?.realVendor || dev?.vendor,
        deviceType: dev?.deviceType || (snmpDiscoveredSwitch ? 'Managed Switch' : undefined),
        tier: resolvedTier,
        riskState,
        latencyMs: dev?.latency,
        openPorts: dev?.openPorts,
        openPortCount: dev?.openPorts?.length || 0,
        reason: snmpNodeReason,
        vlanTag,
        isHost: isHostMatch,
        isActive: true,
        isSwitch,
        switchIp: l2Mapping?.switchIp || dev?.switchIp,
        switchName: l2Mapping?.switchName || dev?.switchName,
        switchPort: l2Mapping?.portName || dev?.switchPort,
        switchVendor: matchedSwitch?.vendorName,
        switchFamily: matchedSwitch?.productFamily,
        switchModel: matchedSwitch?.hardwareModel || (snmpDiscoveredSwitch ? dev?.deviceModel : undefined),
        switchOsVersion: matchedSwitch?.firmwareVersion,
        vlanId: l2Mapping?.vlanId ?? dev?.switchVlanId,
        speedMbps: l2Mapping?.speedMbps ?? dev?.switchPortSpeedMbps,
        poePowerWatts: matchedPort?.poePowerMw
          ? Number((matchedPort.poePowerMw / 1000).toFixed(1))
          : undefined,
        lagParentPort: matchedPort?.lagParentPort || undefined,
        isUplink: l2Mapping?.isUplink ?? dev?.isUplink,
        hopDepth: resolvedTier === 'gateway' ? 0 : undefined,
        childCount: 0,
      };
      nodes.push(node);
      nodeByIp.set(item.ip, node);
    });

  // 1. Register every polled SNMP L2 switch and build LLDP inter-switch hierarchy (Pro)
  const switches = snmpL2Map?.switches || [];
  const switchSummaryByIp = new Map<string, (typeof switches)[number]>();
  const switchIpByName = new Map<string, string>();

  switches.forEach((sw) => {
    if (!sw.switchIp) return;
    switchSummaryByIp.set(sw.switchIp, sw);

    let swNode = nodeByIp.get(sw.switchIp);
    const roleDeviceType =
      sw.deviceRole === 'router'
        ? 'L3 Router'
        : sw.deviceRole === 'l3_switch'
        ? 'L3 Switch'
        : 'L2 Switch';
    const hwModel = sw.hardwareModel || (sw.sysDescr ? sw.sysDescr.slice(0, 64) : undefined);
    if (!swNode) {
      swNode = {
        id: sw.switchIp,
        ip: sw.switchIp,
        label: sw.sysName || `Switch ${sw.switchIp}`,
        vendor: sw.vendorName,
        switchVendor: sw.vendorName,
        switchFamily: sw.productFamily,
        switchModel: hwModel,
        switchOsVersion: sw.firmwareVersion,
        switchSerial: sw.serialNumber,
        deviceType: roleDeviceType,
        tier: sw.switchIp === gatewayIp ? 'gateway' : 'infra',
        riskState: sw.error ? 'conflict' : 'normal',
        reason: sw.error
          ? `SNMP: ${sw.error}`
          : `${[sw.vendorName, sw.productFamily].filter(Boolean).join(' · ')}${sw.vendorName ? ' · ' : ''}${sw.upPortCount ?? sw.totalPorts}/${sw.totalPorts} ports · FDB ${sw.totalFdbCount ?? sw.mappedMacCount}`,
        openPortCount: 0,
        vlanTag,
        isActive: !sw.error,
        isSwitch: true,
        hopDepth: sw.switchIp === gatewayIp ? 0 : undefined,
        childCount: 0,
      };
      nodes.push(swNode);
      nodeByIp.set(sw.switchIp, swNode);
    } else {
      swNode.isSwitch = true;
      if (sw.vendorName) {
        swNode.switchVendor = sw.vendorName;
        if (!swNode.vendor) swNode.vendor = sw.vendorName;
      }
      if (sw.productFamily) swNode.switchFamily = sw.productFamily;
      if (hwModel) swNode.switchModel = hwModel;
      if (sw.firmwareVersion) swNode.switchOsVersion = sw.firmwareVersion;
      if (sw.serialNumber) swNode.switchSerial = sw.serialNumber;
      if (!swNode.deviceType || swNode.deviceType === 'L2 Switch') {
        swNode.deviceType = roleDeviceType;
      }
      if (sw.sysName && swNode.label === sw.switchIp) {
        swNode.label = sw.sysName;
      }
      if (swNode.tier !== 'gateway') {
        swNode.tier = 'infra';
      }
    }

    const normSys = normalizeSysName(sw.sysName);
    const normLabel = normalizeSysName(swNode.label);
    if (normSys) switchIpByName.set(normSys, sw.switchIp);
    if (normLabel) switchIpByName.set(normLabel, sw.switchIp);
    switchIpByName.set(sw.switchIp, sw.switchIp);
  });

  // Build undirected LLDP switch-to-switch neighbor links
  interface LldpPeerLink {
    peerIp: string;
    localPort: string;
    remotePort: string;
  }
  const lldpAdj = new Map<string, LldpPeerLink[]>();
  const addLldpLink = (a: string, b: string, localPort: string, remotePort: string) => {
    if (!a || !b || a === b) return;
    const list = lldpAdj.get(a) || [];
    if (!list.some((x) => x.peerIp === b)) {
      list.push({ peerIp: b, localPort, remotePort });
      lldpAdj.set(a, list);
    }
  };

  switches.forEach((sw) => {
    if (!sw.switchIp || !Array.isArray(sw.lldpNeighbors)) return;
    sw.lldpNeighbors.forEach((nb) => {
      const targetIp =
        (nb.remoteManagementIp && switchSummaryByIp.has(nb.remoteManagementIp)
          ? nb.remoteManagementIp
          : undefined) ||
        switchIpByName.get(normalizeSysName(nb.remoteSysName)) ||
        switchIpByName.get((nb.remoteSysName || '').trim());
      if (targetIp && targetIp !== sw.switchIp) {
        addLldpLink(sw.switchIp, targetIp, nb.localPort || '', nb.remotePort || '');
        addLldpLink(targetIp, sw.switchIp, nb.remotePort || '', nb.localPort || '');
      }
    });
  });

  // Choose core/root switches connected directly to gatewayIp via BFS so inter-switch chains stay acyclic
  const gwNode = gatewayIp ? nodeByIp.get(gatewayIp) : undefined;
  const gwMappingSwitchIp =
    (gatewayIp && snmpL2Map?.hostMapByIp?.[gatewayIp]?.switchIp) || gwNode?.switchIp;
  const rootSwitchIps = new Set<string>();

  if (gatewayIp && switchSummaryByIp.has(gatewayIp)) {
    rootSwitchIps.add(gatewayIp);
  }
  if (gwMappingSwitchIp && switchSummaryByIp.has(gwMappingSwitchIp)) {
    rootSwitchIps.add(gwMappingSwitchIp);
  }
  const gwNameNorm = normalizeSysName(gwNode?.label);
  switches.forEach((sw) => {
    if (!sw.switchIp) return;
    const pointsToGateway = (sw.lldpNeighbors || []).some((nb) => {
      const rNorm = normalizeSysName(nb.remoteSysName);
      return (
        nb.remoteSysName === gatewayIp ||
        (gwNameNorm && rNorm === gwNameNorm)
      );
    });
    if (pointsToGateway) {
      rootSwitchIps.add(sw.switchIp);
    }
  });

  // For any disconnected switch component without a gateway-facing root, pick the highest-MAC switch as its uplink root
  const switchVisited = new Set<string>();
  const switchParent = new Map<string, { parentIp: string; localPort?: string; remotePort?: string; isInterSwitch: boolean }>();

  const bfsSwitchQueue: string[] = [];
  rootSwitchIps.forEach((ip) => {
    switchVisited.add(ip);
    bfsSwitchQueue.push(ip);
    if (ip !== gatewayIp && gatewayIp) {
      const sw = switchSummaryByIp.get(ip);
      switchParent.set(ip, {
        parentIp: gatewayIp,
        localPort: sw?.uplinkPorts?.[0],
        isInterSwitch: false,
      });
    }
  });

  const runSwitchBfs = () => {
    while (bfsSwitchQueue.length > 0) {
      const curIp = bfsSwitchQueue.shift()!;
      const peers = lldpAdj.get(curIp) || [];
      peers.forEach((p) => {
        if (!switchVisited.has(p.peerIp)) {
          switchVisited.add(p.peerIp);
          switchParent.set(p.peerIp, {
            parentIp: curIp,
            localPort: p.localPort,
            remotePort: p.remotePort,
            isInterSwitch: true,
          });
          bfsSwitchQueue.push(p.peerIp);
        }
      });
    }
  };
  runSwitchBfs();

  // Handle remaining switches not reached from explicit root switches
  const remainingSwitches = [...switches]
    .filter((sw) => sw.switchIp && !switchVisited.has(sw.switchIp))
    .sort((a, b) => (b.mappedMacCount || 0) - (a.mappedMacCount || 0) || compareIpv4(a.switchIp, b.switchIp));

  remainingSwitches.forEach((sw) => {
    if (switchVisited.has(sw.switchIp)) return;
    switchVisited.add(sw.switchIp);
    if (sw.switchIp !== gatewayIp && gatewayIp) {
      switchParent.set(sw.switchIp, {
        parentIp: gatewayIp,
        localPort: sw.uplinkPorts?.[0],
        isInterSwitch: false,
      });
    }
    bfsSwitchQueue.push(sw.switchIp);
    runSwitchBfs();
  });

  switchParent.forEach((info, swIp) => {
    const swNode = nodeByIp.get(swIp);
    const sw = switchSummaryByIp.get(swIp);
    if (info.isInterSwitch) {
      const portPair =
        info.localPort && info.remotePort
          ? `${info.localPort} ↔ ${info.remotePort}`
          : info.localPort || info.remotePort || 'LLDP Uplink';
      edges.push({
        id: `${info.parentIp}->${swIp}:lldp`,
        fromIp: info.parentIp,
        toIp: swIp,
        relation: 'switch_to_switch',
        switchIp: info.parentIp,
        localPort: info.localPort,
        remotePort: info.remotePort,
        isUplink: true,
        linkOrigin: 'lldp_uplink',
        latencyMs: swNode?.latencyMs,
        label: portPair,
      });
    } else {
      edges.push({
        id: `${info.parentIp}->${swIp}:switch_uplink`,
        fromIp: info.parentIp,
        toIp: swIp,
        relation: 'switch_uplink',
        switchIp: swIp,
        localPort: info.localPort,
        isUplink: true,
        linkOrigin: 'lldp_uplink',
        latencyMs: swNode?.latencyMs,
        label: sw?.uplinkPorts?.length ? `Uplink (${sw.uplinkPorts[0]})` : 'Switch Uplink',
      });
    }
  });

  // 1.5 Free Passive L2/UDP Switch Attachment (LLDP/LLDP-MED/CDP/EDP/FDP/MNDP when no SNMP FDB switch already mapped our local PC)
  if (localAttachment && isPassiveAttachmentSource(localAttachment.source)) {
    const passiveProto =
      localAttachment.protocolLabel ||
      (localAttachment.source === 'cdp_passive'
        ? 'CDP'
        : localAttachment.source === 'edp_passive'
        ? 'EDP'
        : localAttachment.source === 'fdp_passive'
        ? 'FDP'
        : localAttachment.source === 'mndp_passive'
        ? 'MNDP'
        : 'LLDP');
    let hostNode =
      nodes.find((n) => n.isHost) || (localIpInfo?.ip ? nodeByIp.get(localIpInfo.ip) : undefined);

    if (!hostNode && nodes.length > 0 && localIpInfo?.ip) {
      hostNode = {
        id: localIpInfo.ip,
        ip: localIpInfo.ip,
        label: localAttachment.adapterName || 'My PC',
        mac: localAttachment.adapterMac || localMacs[0],
        tier: 'endpoint',
        riskState: 'normal',
        openPortCount: 0,
        vlanTag,
        isHost: true,
        isActive: true,
        childCount: 0,
      };
      nodes.push(hostNode);
      nodeByIp.set(hostNode.ip, hostNode);
    }

    if (hostNode) {
      if (localAttachment.hubModel && !hostNode.switchModel) {
        hostNode.switchModel = localAttachment.hubModel;
      }
      if (localAttachment.hubVendor && !hostNode.switchVendor) {
        hostNode.switchVendor = localAttachment.hubVendor;
      }
      if (localAttachment.hubOsVersion && !hostNode.switchOsVersion) {
        hostNode.switchOsVersion = localAttachment.hubOsVersion;
      }
      if (localAttachment.hubSerial && !hostNode.switchSerial) {
        hostNode.switchSerial = localAttachment.hubSerial;
      }
      if (localAttachment.poePowerWatts && !hostNode.poePowerWatts) {
        hostNode.poePowerWatts = localAttachment.poePowerWatts;
      }
      if (localAttachment.voiceVlanId && !hostNode.voiceVlanId) {
        hostNode.voiceVlanId = localAttachment.voiceVlanId;
      }
      if (!hostNode.switchIp) {
        const swId =
          (localAttachment.hubIp && localAttachment.hubIp.trim()) ||
          `lldp:${(localAttachment.hubName || 'switch').trim()}`;
        let passiveSw = nodeByIp.get(swId);
        if (!passiveSw) {
          passiveSw = {
            id: swId,
            ip: swId,
            label: localAttachment.hubName || swId,
            vendor: localAttachment.hubVendor,
            switchVendor: localAttachment.hubVendor,
            switchFamily: localAttachment.hubFamily,
            switchModel: localAttachment.hubModel,
            switchOsVersion: localAttachment.hubOsVersion,
            switchSerial: localAttachment.hubSerial,
            deviceType: `L2 Switch (${passiveProto})`,
            tier: swId === gatewayIp ? 'gateway' : 'infra',
            riskState: 'normal',
            openPortCount: 0,
            vlanTag,
            isActive: true,
            isSwitch: true,
            linkOrigin: 'l2_lldp_passive',
            hopDepth: swId === gatewayIp ? 0 : undefined,
            childCount: 0,
          };
          nodes.push(passiveSw);
          nodeByIp.set(swId, passiveSw);
        } else {
          passiveSw.isSwitch = true;
          if (localAttachment.hubVendor && !passiveSw.switchVendor) {
            passiveSw.switchVendor = localAttachment.hubVendor;
          }
          if (localAttachment.hubVendor && !passiveSw.vendor) {
            passiveSw.vendor = localAttachment.hubVendor;
          }
          if (localAttachment.hubModel && !passiveSw.switchModel) {
            passiveSw.switchModel = localAttachment.hubModel;
          }
          if (localAttachment.hubOsVersion && !passiveSw.switchOsVersion) {
            passiveSw.switchOsVersion = localAttachment.hubOsVersion;
          }
          if (localAttachment.hubSerial && !passiveSw.switchSerial) {
            passiveSw.switchSerial = localAttachment.hubSerial;
          }
          if (passiveSw.label === passiveSw.ip && localAttachment.hubName) {
            passiveSw.label = localAttachment.hubName;
          }
          if (passiveSw.tier !== 'gateway') {
            passiveSw.tier = 'infra';
          }
        }
        if (
          swId !== gatewayIp &&
          gatewayIp &&
          !switchParent.has(swId) &&
          !edges.some((e) => e.toIp === swId)
        ) {
          edges.push({
            id: `${gatewayIp}->${swId}:lldp_passive_sw`,
            fromIp: gatewayIp,
            toIp: swId,
            relation: 'switch_uplink',
            switchIp: swId,
            linkOrigin: 'l2_lldp_passive',
            latencyMs: passiveSw.latencyMs,
            label: `${passiveProto} Passive`,
          });
        }

        if (swId !== hostNode.ip) {
          hostNode.switchIp = swId;
          hostNode.switchName = localAttachment.hubName || passiveSw.label;
          hostNode.switchPort = localAttachment.portName;
          hostNode.switchVendor = localAttachment.hubVendor;
          hostNode.switchFamily = localAttachment.hubFamily;
          hostNode.switchModel = localAttachment.hubModel;
          hostNode.switchOsVersion = localAttachment.hubOsVersion;
          hostNode.switchSerial = localAttachment.hubSerial;
          hostNode.vlanId = hostNode.vlanId ?? localAttachment.vlanId;
          hostNode.voiceVlanId = hostNode.voiceVlanId ?? localAttachment.voiceVlanId;
          hostNode.speedMbps = hostNode.speedMbps ?? localAttachment.speedMbps;
          hostNode.poePowerWatts = hostNode.poePowerWatts ?? localAttachment.poePowerWatts;
          hostNode.lagParentPort = hostNode.lagParentPort ?? localAttachment.lagParentPort;
          hostNode.linkOrigin = 'l2_lldp_passive';
        }
      }
    }
  }

  // 1.75 Cross-match remaining unmapped nodes via SNMP switch FDB MAC entries
  if (switches.length > 0) {
    const nodeByNormMac = new Map<string, TopologyNode>();
    nodes.forEach((n) => {
      const m = normalizeMac(n.mac);
      if (m) nodeByNormMac.set(m, n);
    });
    switches.forEach((sw) => {
      if (!sw.switchIp || !Array.isArray(sw.fdbEntries)) return;
      sw.fdbEntries.forEach((entry) => {
        if (entry.isUplink || !entry.portName) return;
        const targetNode =
          (entry.ip && nodeByIp.get(entry.ip)) ||
          (entry.mac ? nodeByNormMac.get(normalizeMac(entry.mac)) : undefined);
        if (
          targetNode &&
          !targetNode.isSwitch &&
          !targetNode.switchIp &&
          targetNode.ip !== sw.switchIp &&
          targetNode.ip !== gatewayIp
        ) {
          targetNode.switchIp = sw.switchIp;
          targetNode.switchName = sw.sysName || sw.switchIp;
          targetNode.switchPort = entry.portName;
          targetNode.vlanId = targetNode.vlanId ?? entry.vlanId;
          targetNode.speedMbps = targetNode.speedMbps ?? entry.speedMbps;
          targetNode.isUplink = entry.isUplink;
        }
      });
    });
  }

  // 2. Identify Multi-Subnet / Proxy-ARP Segment Routers & Virtualization Hosts (Free + Pro)
  const segmentRouterByPrefix = new Map<string, string>();
  const byPrefix = new Map<string, TopologyNode[]>();
  nodes.forEach((n) => {
    const prefix = getSubnetPrefix(n.ip);
    const list = byPrefix.get(prefix) || [];
    list.push(n);
    byPrefix.set(prefix, list);
  });

  byPrefix.forEach((prefixNodes, prefix) => {
    if (prefix === primaryPrefix) return;
    const candidate =
      prefixNodes.find((n) => n.ip === `${prefix}.1`) ||
      prefixNodes.find((n) => n.ip === `${prefix}.254`) ||
      prefixNodes.find((n) => n.ip === `${prefix}.253`) ||
      prefixNodes.find((n) => n.riskState === 'proxy_arp' || (n.tier === 'infra' && !n.isSwitch));
    if (candidate) {
      if (candidate.tier === 'endpoint' || candidate.tier === 'vm') {
        candidate.tier = 'infra';
      }
      segmentRouterByPrefix.set(prefix, candidate.ip);
    }
  });

  // Mark virtualization / hypervisor hosts & index by subnet prefix and switch+port
  const segmentRouterIps = new Set(segmentRouterByPrefix.values());
  const virtualHostsByPrefix = new Map<string, TopologyNode[]>();
  const physicalHostsBySwitchPort = new Map<string, TopologyNode>();
  const switchPortAccessChildren = new Map<string, TopologyNode[]>();

  nodes.forEach((n) => {
    if (!segmentRouterIps.has(n.ip) && isHypervisorCandidate(n)) {
      n.isVirtualHost = true;
      const prefix = getSubnetPrefix(n.ip);
      const list = virtualHostsByPrefix.get(prefix) || [];
      list.push(n);
      virtualHostsByPrefix.set(prefix, list);
    }
    if (!n.isSwitch && !n.isUnmanagedHub && n.tier !== 'vm' && n.switchIp && n.switchPort) {
      const spKey = `${n.switchIp}::${n.switchPort}`;
      const swSummary = switchSummaryByIp.get(n.switchIp);
      const portInfo = swSummary?.ports?.find((p) => p.portName === n.switchPort);
      const otherUplinks = (swSummary?.uplinkPorts || []).filter((up) => up !== n.switchPort).length;
      const eligibleDesktopUplink =
        Boolean(n.isUplink) &&
        Boolean(portInfo) &&
        !portInfo!.hasLldpNeighbor &&
        !portInfo!.isTrunk &&
        otherUplinks > 0 &&
        (portInfo!.macCount ?? 0) >= 2 &&
        (portInfo!.macCount ?? 0) <= 24;

      if (!n.isUplink) {
        const existing = physicalHostsBySwitchPort.get(spKey);
        if (!existing || n.isHost || (!segmentRouterIps.has(n.ip) && isHypervisorCandidate(n))) {
          physicalHostsBySwitchPort.set(spKey, n);
        }
      }
      if (!n.isUplink || eligibleDesktopUplink) {
        const group = switchPortAccessChildren.get(spKey) || [];
        group.push(n);
        switchPortAccessChildren.set(spKey, group);
      }
    }
  });

  // Sort hypervisor candidates per prefix: dedicated hypervisor/NAS first, then local scanner host
  virtualHostsByPrefix.forEach((list) => {
    list.sort((a, b) => {
      const aDedicated = !a.isHost && a.tier === 'infra' ? 0 : a.isHost ? 1 : 2;
      const bDedicated = !b.isHost && b.tier === 'infra' ? 0 : b.isHost ? 1 : 2;
      if (aDedicated !== bDedicated) return aDedicated - bDedicated;
      return compareIpv4(a.ip, b.ip);
    });
  });

  // 2.5 Unmanaged / Dummy Hub Virtual Node Synthesis (2+ MACs, passive viaUnmanagedHub, or suspect switch access port)
  const unmanagedHubBySwitchPort = new Map<string, string>();
  const registerVirtualSwitchPortHub = (
    swIp: string,
    portName: string,
    groupNodes: TopologyNode[],
    learnedMacCount: number,
    portInfo?: NonNullable<NonNullable<SnmpL2MappingResult['switches']>[number]['ports']>[number],
    extraReason?: string
  ) => {
    const spKey = `${swIp}::${portName}`;
    if (!nodeByIp.has(swIp)) return;
    const hubId = `unmanaged-hub::${swIp}::${portName}`;
    if (nodeByIp.has(hubId)) return;

    const swNode = nodeByIp.get(swIp);
    const hubNode: TopologyNode = {
      id: hubId,
      ip: hubId,
      label: portInfo?.alias ? `Hub · ${portInfo.alias}` : `Hub · ${portName}`,
      deviceType: 'Unmanaged / Dummy Hub',
      tier: 'infra',
      riskState: 'normal',
      openPortCount: 0,
      vlanTag,
      vlanId: portInfo?.nativeVlanId ?? groupNodes[0]?.vlanId,
      speedMbps: portInfo?.speedMbps ?? groupNodes[0]?.speedMbps,
      isActive: true,
      isSwitch: false,
      isUnmanagedHub: true,
      switchIp: swIp,
      parentSwitchIp: swIp,
      switchName: swNode?.label || groupNodes[0]?.switchName || swIp,
      hubPortName: portName,
      attachedDeviceCount: learnedMacCount,
      reason:
        extraReason ||
        `${learnedMacCount} MACs sharing non-LLDP port ${portName}`,
      linkOrigin: 'unmanaged_hub',
      childCount: 0,
    };

    nodes.push(hubNode);
    nodeByIp.set(hubId, hubNode);
    unmanagedHubBySwitchPort.set(spKey, hubId);

    edges.push({
      id: `${swIp}->${hubId}:unmanaged_hub`,
      fromIp: swIp,
      toIp: hubId,
      relation: 'physical_port',
      switchIp: swIp,
      switchPort: portName,
      vlanId: hubNode.vlanId,
      speedMbps: hubNode.speedMbps,
      linkOrigin: 'unmanaged_hub',
      label: `${portName} · Dummy Hub`,
    });
  };

  switchPortAccessChildren.forEach((groupNodes, spKey) => {
    const swIp = groupNodes[0].switchIp!;
    const portName = groupNodes[0].switchPort!;
    if (!nodeByIp.has(swIp)) return;

    const swSummary = switchSummaryByIp.get(swIp);
    const portInfo = swSummary?.ports?.find((p) => p.portName === portName);
    const hasLldp = Boolean(portInfo?.hasLldpNeighbor);
    const isTrunk = Boolean(portInfo?.isTrunk);
    const otherUplinks = (swSummary?.uplinkPorts || []).filter((up) => up !== portName).length;
    const carriesGateway = groupNodes.some((gn) => gn.ip === gatewayIp || gn.isSwitch);
    const learnedMacCount = Math.max(groupNodes.length, portInfo?.macCount ?? 0);
    const isLargeDesktopHubPort =
      Boolean(portInfo?.isUplink) &&
      !hasLldp &&
      !isTrunk &&
      !carriesGateway &&
      otherUplinks > 0 &&
      learnedMacCount >= 2 &&
      learnedMacCount <= 24;

    const isEffectiveUplink = Boolean(portInfo?.isUplink) && !isLargeDesktopHubPort;
    const hasPassiveViaHub = Boolean(
      localAttachment?.viaUnmanagedHub &&
        groupNodes.some((gn) => gn.isHost) &&
        localAttachment.portName === portName
    );
    const hasSuspectFlag = Boolean(
      portInfo?.isUnmanagedHubSuspect ||
        hasPassiveViaHub ||
        groupNodes.some((gn) => snmpL2Map?.hostMapByIp?.[gn.ip]?.isUnmanagedHubSuspect)
    );
    if (hasLldp || isTrunk || isEffectiveUplink) return;
    if (groupNodes.length < 2 && !(hasSuspectFlag || learnedMacCount >= 2)) return;

    registerVirtualSwitchPortHub(
      swIp,
      portName,
      groupNodes,
      learnedMacCount,
      portInfo,
      hasPassiveViaHub
        ? `Passive L2 + multi-MAC port ${portName} (${learnedMacCount} MACs)`
        : undefined
    );
  });

  // 2.6 Synthesize zero-scanned-host suspect hub ports discovered via SNMP FDB/ports
  switchSummaryByIp.forEach((sw, swIp) => {
    if (!nodeByIp.has(swIp) || !Array.isArray(sw.ports)) return;
    sw.ports.forEach((portInfo) => {
      if (portInfo.hasLldpNeighbor || portInfo.isTrunk) return;
      const otherUplinks = (sw.uplinkPorts || []).filter((up) => up !== portInfo.portName).length;
      const macCount = portInfo.macCount ?? 0;
      const desktopHubUplink = Boolean(portInfo.isUplink) && otherUplinks > 0 && macCount >= 2 && macCount <= 24;
      if (portInfo.isUplink && !desktopHubUplink) return;
      if (!portInfo.isUnmanagedHubSuspect && macCount < 2) return;
      const spKey = `${swIp}::${portInfo.portName}`;
      if (unmanagedHubBySwitchPort.has(spKey)) return;
      registerVirtualSwitchPortHub(
        swIp,
        portInfo.portName,
        [],
        portInfo.macCount || 2,
        portInfo,
        `${portInfo.macCount || 2} MACs learned behind ${portInfo.portName} (un-pinged endpoints)`
      );
    });
  });

  // 2.75 Custom / Confirmed Unmanaged Hub Intermediate Path Placements (User-inserted or Promoted hardware)
  interface CustomHubChildRouting {
    hubId: string;
    hubLabel: string;
    upstreamPort?: string;
    speedMbps?: number;
  }
  interface CustomHubParentOverride {
    parentIp: string;
    upstreamPort?: string;
    speedMbps?: number;
  }
  const customChildToHub = new Map<string, CustomHubChildRouting>();
  const customHubParentMap = new Map<string, CustomHubParentOverride>();
  const hubAncestorCheckMap = new Map<string, string>();

  const wouldCreateHubCycle = (candidateParentIp: string, hubOrChildIp: string): boolean => {
    let cur: string | undefined = candidateParentIp;
    let steps = 0;
    while (cur && steps < 32) {
      if (cur === hubOrChildIp) return true;
      cur = hubAncestorCheckMap.get(cur) || customHubParentMap.get(cur)?.parentIp || nodeByIp.get(cur)?.switchIp;
      steps++;
    }
    return false;
  };

  [...customHubPlacements]
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.id.localeCompare(b.id))
    .forEach((placement) => {
      if (!placement?.id) return;
      const candidateChildren = Array.from(new Set(placement.childIps || [])).filter(
        (cIp) =>
          cIp &&
          cIp !== gatewayIp &&
          cIp !== placement.existingDeviceIp &&
          nodeByIp.has(cIp) &&
          !customChildToHub.has(cIp)
      );

      const promotedTarget =
        placement.existingDeviceIp &&
        placement.existingDeviceIp !== gatewayIp &&
        nodeByIp.has(placement.existingDeviceIp)
          ? nodeByIp.get(placement.existingDeviceIp)
          : undefined;

      const isPromotedRealDevice = Boolean(promotedTarget && !promotedTarget.isSwitch);
      const hubId = isPromotedRealDevice
        ? promotedTarget!.ip
        : `unmanaged-hub::custom::${placement.id}`;

      const excludeParentSet = new Set<string>([hubId, ...candidateChildren]);
      let resolvedParentIp =
        placement.parentIp &&
        nodeByIp.has(placement.parentIp) &&
        !excludeParentSet.has(placement.parentIp) &&
        !placement.parentIp.startsWith('trace-timeout:')
          ? placement.parentIp
          : gatewayIp && nodeByIp.has(gatewayIp) && !excludeParentSet.has(gatewayIp)
          ? gatewayIp
          : '';

      if (!resolvedParentIp || wouldCreateHubCycle(resolvedParentIp, hubId)) {
        return;
      }

      const validChildren = candidateChildren.filter(
        (cIp) => cIp !== resolvedParentIp && !wouldCreateHubCycle(resolvedParentIp, cIp)
      );

      const parentNode = nodeByIp.get(resolvedParentIp);
      const sourceMethod =
        placement.source === 'manual' ? 'manual_intermediate' : placement.source;

      if (isPromotedRealDevice && promotedTarget) {
        promotedTarget.isUnmanagedHub = true;
        promotedTarget.isCustomUnmanagedHub = true;
        promotedTarget.hubPlacementId = placement.id;
        promotedTarget.hubSourceMethod = sourceMethod;
        promotedTarget.hubModelHint = placement.modelHint;
        promotedTarget.tier = 'infra';
        promotedTarget.linkOrigin = 'unmanaged_hub';
        if (placement.label) {
          promotedTarget.label = placement.label;
        }
        promotedTarget.parentSwitchIp = resolvedParentIp;
        promotedTarget.switchName = parentNode?.label || resolvedParentIp;
        promotedTarget.hubPortName =
          placement.upstreamPort || promotedTarget.hubPortName || promotedTarget.switchPort || 'Hub';
        if (placement.speedMbps) {
          promotedTarget.speedMbps = placement.speedMbps;
        }
        promotedTarget.attachedDeviceCount = validChildren.length;
        if (placement.evidence) {
          promotedTarget.reason = placement.evidence;
        }
        customHubParentMap.set(hubId, {
          parentIp: resolvedParentIp,
          upstreamPort: placement.upstreamPort || promotedTarget.switchPort,
          speedMbps: placement.speedMbps ?? promotedTarget.speedMbps,
        });
        hubAncestorCheckMap.set(hubId, resolvedParentIp);
      } else {
        if (nodeByIp.has(hubId)) return;
        const virtualHub: TopologyNode = {
          id: hubId,
          ip: hubId,
          label: placement.label || 'Unmanaged Hub',
          deviceType: placement.modelHint || 'Unmanaged / Dummy Hub',
          tier: 'infra',
          riskState: 'normal',
          openPortCount: 0,
          vlanTag,
          speedMbps: placement.speedMbps,
          isActive: true,
          isSwitch: false,
          isUnmanagedHub: true,
          isCustomUnmanagedHub: true,
          hubPlacementId: placement.id,
          hubSourceMethod: sourceMethod,
          hubModelHint: placement.modelHint,
          switchIp: parentNode?.isSwitch ? resolvedParentIp : undefined,
          parentSwitchIp: resolvedParentIp,
          switchName: parentNode?.label || resolvedParentIp,
          hubPortName: placement.upstreamPort || placement.label || 'Hub',
          attachedDeviceCount: validChildren.length,
          reason:
            placement.evidence ||
            `Intermediate unmanaged hub (${validChildren.length} attached)`,
          linkOrigin: 'unmanaged_hub',
          childCount: 0,
        };
        nodes.push(virtualHub);
        nodeByIp.set(hubId, virtualHub);
        hubAncestorCheckMap.set(hubId, resolvedParentIp);
        edges.push({
          id: `${resolvedParentIp}->${hubId}:custom_hub`,
          fromIp: resolvedParentIp,
          toIp: hubId,
          relation: 'physical_port',
          switchIp: parentNode?.isSwitch ? resolvedParentIp : undefined,
          switchPort: placement.upstreamPort,
          speedMbps: placement.speedMbps,
          linkOrigin: 'unmanaged_hub',
          label: placement.upstreamPort
            ? `${placement.upstreamPort} · Dummy Hub`
            : placement.speedMbps
            ? `${placement.speedMbps}M Hub`
            : 'Dummy Hub',
        });
      }

      validChildren.forEach((cIp) => {
        customChildToHub.set(cIp, {
          hubId,
          hubLabel: placement.label || 'Dummy Hub',
          upstreamPort: placement.upstreamPort,
          speedMbps: placement.speedMbps,
        });
        hubAncestorCheckMap.set(cIp, hubId);
      });
    });

  // 3. Connect remaining nodes with multi-tier parent precedence:
  //    a) Promoted real-IP custom hub -> its confirmed upstream parent
  //    b) User/Confirmed custom unmanaged hub child (preserving VM->Hypervisor when under same hub)
  //    c) Guest VM sharing same non-uplink switch port as a physical host -> Host -> VM
  //    d) SNMP L2 physical port (or inferred Unmanaged Hub) / Passive LLDP switch -> Node
  //    e) Unmapped VM -> Hypervisor / Local Host -> VM (Free L2/Virtual hierarchy!)
  //    f) Multi-subnet / Proxy-ARP segment router -> Endpoint (Free L3 multi-hop!)
  //    g) Gateway direct uplink (preserving risk relations)
  nodes.forEach((node) => {
    if (node.ip === gatewayIp) return;
    if (node.isSwitch) {
      if (gatewayIp && !edges.some((e) => e.toIp === node.ip)) {
        edges.push({
          id: `${gatewayIp}->${node.ip}:switch_uplink_fallback`,
          fromIp: gatewayIp,
          toIp: node.ip,
          relation: 'switch_uplink',
          switchIp: node.ip,
          linkOrigin: 'gateway',
          latencyMs: node.latencyMs,
          label: 'Switch Uplink',
        });
      }
      return;
    }

    const promotedParent = customHubParentMap.get(node.ip);
    if (promotedParent) {
      const risk = getRiskEdgeRelation(node.riskState);
      edges.push({
        id: `${promotedParent.parentIp}->${node.ip}:promoted_hub`,
        fromIp: promotedParent.parentIp,
        toIp: node.ip,
        relation: node.riskState === 'normal' ? 'physical_port' : risk.relation,
        switchIp: nodeByIp.get(promotedParent.parentIp)?.isSwitch
          ? promotedParent.parentIp
          : undefined,
        switchPort: promotedParent.upstreamPort,
        speedMbps: promotedParent.speedMbps,
        linkOrigin: 'unmanaged_hub',
        latencyMs: node.latencyMs,
        label:
          risk.label ||
          (promotedParent.upstreamPort
            ? `${promotedParent.upstreamPort} · Dummy Hub`
            : 'Dummy Hub'),
      });
      return;
    }

    if (node.isUnmanagedHub) return;

    const customHubRoute = customChildToHub.get(node.ip);
    if (customHubRoute && nodeByIp.has(customHubRoute.hubId)) {
      if (node.tier === 'vm') {
        const prefix = getSubnetPrefix(node.ip);
        const candidates =
          virtualHostsByPrefix.get(prefix) || virtualHostsByPrefix.get(primaryPrefix) || [];
        const sameHubHypervisor = candidates.find(
          (c) => c.ip !== node.ip && customChildToHub.get(c.ip)?.hubId === customHubRoute.hubId
        );
        if (sameHubHypervisor) {
          const risk = getRiskEdgeRelation(node.riskState);
          edges.push({
            id: `${sameHubHypervisor.ip}->${node.ip}:vm_host`,
            fromIp: sameHubHypervisor.ip,
            toIp: node.ip,
            relation: node.riskState === 'normal' ? 'virtual_host_link' : risk.relation,
            linkOrigin: 'vm_host',
            latencyMs: node.latencyMs,
            label: risk.label || (sameHubHypervisor.isHost ? 'Local VM' : 'Guest VM'),
          });
          return;
        }
      }

      const risk = getRiskEdgeRelation(node.riskState);
      edges.push({
        id: `${customHubRoute.hubId}->${node.ip}:custom_hub_child`,
        fromIp: customHubRoute.hubId,
        toIp: node.ip,
        relation: node.riskState === 'normal' ? 'physical_port' : risk.relation,
        switchPort: customHubRoute.upstreamPort,
        speedMbps: customHubRoute.speedMbps ?? node.speedMbps,
        linkOrigin: 'unmanaged_hub',
        latencyMs: node.latencyMs,
        label: risk.label || customHubRoute.hubLabel,
      });
      return;
    }

    // 3a. Shared switch port hypervisor-VM nesting
    if (node.tier === 'vm' && node.switchIp && node.switchPort && !node.isUplink) {
      const spHost = physicalHostsBySwitchPort.get(`${node.switchIp}::${node.switchPort}`);
      if (spHost && spHost.ip !== node.ip) {
        const risk = getRiskEdgeRelation(node.riskState);
        edges.push({
          id: `${spHost.ip}->${node.ip}:vm_host`,
          fromIp: spHost.ip,
          toIp: node.ip,
          relation: node.riskState === 'normal' ? 'virtual_host_link' : risk.relation,
          linkOrigin: 'vm_host',
          latencyMs: node.latencyMs,
          label: risk.label || 'Virtual NIC',
        });
        return;
      }
    }

    // 3b. SNMP L2 physical port / Inferred Unmanaged Hub / Passive LLDP link
    if (node.switchIp && node.switchPort && nodeByIp.has(node.switchIp) && node.switchIp !== node.ip) {
      const spKey = `${node.switchIp}::${node.switchPort}`;
      const dummyHubId = unmanagedHubBySwitchPort.get(spKey);
      const risk = getRiskEdgeRelation(node.riskState);

      if (dummyHubId) {
        edges.push({
          id: `${dummyHubId}->${node.ip}:hub_child`,
          fromIp: dummyHubId,
          toIp: node.ip,
          relation: node.riskState === 'normal' ? 'physical_port' : risk.relation,
          switchIp: node.switchIp,
          switchPort: node.switchPort,
          vlanId: node.vlanId,
          speedMbps: node.speedMbps,
          linkOrigin: 'unmanaged_hub',
          latencyMs: node.latencyMs,
          label: risk.label || 'Dummy Hub',
        });
        return;
      }

      const origin: TopologyLinkOrigin =
        node.linkOrigin === 'l2_lldp_passive' ? 'l2_lldp_passive' : 'snmp_fdb';
      const passiveTag =
        origin === 'l2_lldp_passive'
          ? ` (${localAttachment?.protocolLabel || 'L2'})`
          : '';
      const portLabel = `${node.switchPort}${node.vlanId ? ` · V${node.vlanId}` : ''}${passiveTag}`;
      edges.push({
        id: `${node.switchIp}->${node.ip}:l2`,
        fromIp: node.switchIp,
        toIp: node.ip,
        relation: node.riskState === 'normal' ? 'physical_port' : risk.relation,
        switchIp: node.switchIp,
        switchPort: node.switchPort,
        vlanId: node.vlanId,
        speedMbps: node.speedMbps,
        isUplink: node.isUplink,
        linkOrigin: origin,
        latencyMs: node.latencyMs,
        label: risk.label ? `${node.switchPort} · ${risk.label}` : portLabel,
      });
      return;
    }

    // 3c. Client-side Hypervisor / Local Host -> VM nesting (Free Tier)
    if (node.tier === 'vm' && segmentRouterByPrefix.get(getSubnetPrefix(node.ip)) !== node.ip) {
      const prefix = getSubnetPrefix(node.ip);
      const candidates =
        virtualHostsByPrefix.get(prefix) ||
        virtualHostsByPrefix.get(primaryPrefix) ||
        [];
      const hostParent = candidates.find((c) => c.ip !== node.ip);
      if (hostParent) {
        const risk = getRiskEdgeRelation(node.riskState);
        edges.push({
          id: `${hostParent.ip}->${node.ip}:vm_host`,
          fromIp: hostParent.ip,
          toIp: node.ip,
          relation: node.riskState === 'normal' ? 'virtual_host_link' : risk.relation,
          linkOrigin: 'vm_host',
          latencyMs: node.latencyMs,
          label: risk.label || (hostParent.isHost ? 'Local VM' : 'Guest VM'),
        });
        return;
      }
    }

    // 3d. Multi-subnet segment router / gateway hop (Free Tier L3)
    const nodePrefix = getSubnetPrefix(node.ip);
    const segRouterIp = segmentRouterByPrefix.get(nodePrefix);
    if (segRouterIp && segRouterIp !== node.ip) {
      const risk = getRiskEdgeRelation(node.riskState);
      edges.push({
        id: `${segRouterIp}->${node.ip}:l3_hop`,
        fromIp: segRouterIp,
        toIp: node.ip,
        relation: node.riskState === 'normal' ? 'l3_next_hop' : risk.relation,
        linkOrigin: 'l3_hop',
        latencyMs: node.latencyMs,
        label: risk.label || `${nodePrefix}.0/24`,
      });
      return;
    }

    // 3e. Direct uplink to Primary Gateway
    if (gatewayIp) {
      const risk = getRiskEdgeRelation(node.riskState);
      const isSegRouter = segRouterIp === node.ip;
      const relation: TopologyEdgeRelation =
        isSegRouter && node.riskState === 'normal' ? 'l3_next_hop' : risk.relation;
      const linkOrigin: TopologyLinkOrigin =
        node.riskState === 'proxy_arp'
          ? 'proxy_arp'
          : isSegRouter
          ? 'l3_hop'
          : 'gateway';
      edges.push({
        id: `${gatewayIp}->${node.ip}`,
        fromIp: gatewayIp,
        toIp: node.ip,
        relation,
        linkOrigin,
        latencyMs: node.latencyMs,
        label: isSegRouter && !risk.label ? `L3 Hop (${nodePrefix})` : risk.label,
      });
    }
  });

  // 4. Compute deterministic acyclic parentIp, hopDepth, linkOrigin, and childCount via BFS from gatewayIp
  const outgoing = new Map<string, TopologyEdge[]>();
  edges.forEach((e) => {
    const list = outgoing.get(e.fromIp) || [];
    list.push(e);
    outgoing.set(e.fromIp, list);
  });

  const depthVisited = new Set<string>();
  const childCountMap = new Map<string, number>();
  const bfsQueue: string[] = [];

  if (gatewayIp && nodeByIp.has(gatewayIp)) {
    const root = nodeByIp.get(gatewayIp)!;
    root.hopDepth = 0;
    root.parentIp = undefined;
    root.linkOrigin = 'gateway';
    depthVisited.add(gatewayIp);
    bfsQueue.push(gatewayIp);
  }

  while (bfsQueue.length > 0) {
    const curIp = bfsQueue.shift()!;
    const curDepth = nodeByIp.get(curIp)?.hopDepth ?? 0;
    const outEdges = outgoing.get(curIp) || [];
    outEdges.forEach((e) => {
      if (!depthVisited.has(e.toIp)) {
        depthVisited.add(e.toIp);
        const child = nodeByIp.get(e.toIp);
        if (child) {
          child.parentIp = curIp;
          child.hopDepth = curDepth + 1;
          child.linkOrigin = e.linkOrigin || 'gateway';
          child.remotePort = e.remotePort;
          childCountMap.set(curIp, (childCountMap.get(curIp) || 0) + 1);
          bfsQueue.push(e.toIp);
        }
      }
    });
  }

  // Fallback depth assignment for any isolated nodes
  nodes.forEach((n) => {
    if (n.hopDepth === undefined) {
      n.hopDepth = n.tier === 'gateway' ? 0 : n.tier === 'infra' ? 1 : n.tier === 'vm' ? 3 : 2;
    }
    n.childCount = childCountMap.get(n.ip) || 0;
  });

  const elapsedUs = Math.max(
    10,
    Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 1000)
  );

  return {
    subnet: config.subnet,
    vlanTag,
    gatewayIp,
    nodes,
    edges,
    engine: 'client_topology_correlator',
    elapsedMicroseconds: elapsedUs,
  };
}

export function mergeNativeTopologyOverlay(
  clientGraph: TopologyGraphPayload,
  nativeGraph: TopologyGraphPayload | null
): TopologyGraphPayload {
  if (!nativeGraph || !Array.isArray(nativeGraph.nodes) || nativeGraph.subnet !== clientGraph.subnet) {
    return clientGraph;
  }
  const nativeNodeMap = new Map(nativeGraph.nodes.map((n) => [n.ip, n]));
  const mergedNodes: TopologyNode[] = clientGraph.nodes.map((node) => {
    const nat = nativeNodeMap.get(node.ip);
    if (!nat) return node;
    return {
      ...node,
      tier: nat.tier || node.tier,
      riskState:
        node.riskState === 'normal' && nat.riskState !== 'normal'
          ? nat.riskState
          : node.riskState,
      anomalyMask: nat.anomalyMask ?? node.anomalyMask,
      reason: nat.reason || node.reason,
    };
  });

  const edgeMap = new Map(nativeGraph.edges.map((e) => [e.id, e]));
  const mergedNodeMap = new Map(mergedNodes.map((n) => [n.ip, n]));
  const mergedEdges: TopologyEdge[] = clientGraph.edges.map((edge) => {
    const nat = edgeMap.get(edge.id);
    const natToNode = mergedNodeMap.get(edge.toIp);
    let nextRelation = edge.relation;
    if (edge.relation === 'uplink' && nat && nat.relation !== 'uplink') {
      nextRelation = nat.relation;
    } else if (
      natToNode &&
      natToNode.riskState !== 'normal' &&
      (edge.relation === 'uplink' ||
        edge.relation === 'physical_port' ||
        edge.relation === 'virtual_host_link' ||
        edge.relation === 'l3_next_hop')
    ) {
      const risk = getRiskEdgeRelation(natToNode.riskState);
      if (risk.relation !== 'uplink') {
        nextRelation = risk.relation;
      }
    }
    return {
      ...edge,
      relation: nextRelation,
      label: edge.label || nat?.label,
    };
  });

  return {
    ...clientGraph,
    nodes: mergedNodes,
    edges: mergedEdges,
    engine: nativeGraph.engine || clientGraph.engine,
    elapsedMicroseconds: nativeGraph.elapsedMicroseconds || clientGraph.elapsedMicroseconds,
    summary: nativeGraph.summary ?? clientGraph.summary,
  };
}

export function mergeTracerouteOverlay(
  baseGraph: TopologyGraphPayload,
  trace: TopologyTraceResult | null
): {
  graph: TopologyGraphPayload;
  traceNodeIds: Set<string>;
  traceEdgeIds: Set<string>;
} {
  const traceNodeIds = new Set<string>();
  const traceEdgeIds = new Set<string>();

  if (!trace || !trace.success || !Array.isArray(trace.hops) || trace.hops.length === 0) {
    return { graph: baseGraph, traceNodeIds, traceEdgeIds };
  }

  const nextNodes: TopologyNode[] = baseGraph.nodes.map((n) => ({ ...n }));
  const nextEdges: TopologyEdge[] = baseGraph.edges.map((e) => ({ ...e }));
  const nodeByIp = new Map<string, TopologyNode>();
  nextNodes.forEach((n) => nodeByIp.set(n.ip, n));

  const existingEdgeKeys = new Set<string>();
  nextEdges.forEach((e) => existingEdgeKeys.add(`${e.fromIp}->${e.toIp}:${e.relation}`));

  const gatewayExists = Boolean(baseGraph.gatewayIp && nodeByIp.has(baseGraph.gatewayIp));
  const firstHop = trace.hops[0];
  let prevKey: string | undefined =
    gatewayExists && firstHop && firstHop.ip !== baseGraph.gatewayIp
      ? baseGraph.gatewayIp
      : undefined;

  if (prevKey) {
    traceNodeIds.add(prevKey);
  }

  trace.hops.forEach((hop) => {
    const isTimeout = Boolean(hop.timedOut || !hop.ip);
    const nodeKey = isTimeout
      ? `trace-timeout:${trace.targetIp}:h${hop.hopNumber}`
      : hop.ip!;

    let node = nodeByIp.get(nodeKey);
    if (!node) {
      node = {
        id: nodeKey,
        ip: nodeKey,
        label: isTimeout
          ? `* (Hop ${hop.hopNumber})`
          : hop.hostname || `L3 Hop #${hop.hopNumber}`,
        tier: 'infra',
        riskState: isTimeout ? 'soft_trust' : 'normal',
        latencyMs: typeof hop.rttMs === 'number' && hop.rttMs > 0 ? Math.round(hop.rttMs) : undefined,
        openPortCount: 0,
        vlanTag: baseGraph.vlanTag,
        isActive: !isTimeout,
        parentIp: prevKey,
        hopDepth: hop.hopNumber,
        linkOrigin: 'l3_hop',
        childCount: 0,
        isTraceHop: true,
        isTraceTimeout: isTimeout,
        traceHopNumber: hop.hopNumber,
        liveStatus: hop.status,
        liveRttMs: hop.rttMs,
        liveCheckedAtMs: hop.lastCheckedMs,
        reason: isTimeout
          ? `Hop #${hop.hopNumber} ICMP/TTL Timed Out (*)`
          : `L3 Traceroute Hop #${hop.hopNumber}`,
      };
      nextNodes.push(node);
      nodeByIp.set(nodeKey, node);
    } else {
      node.isTraceHop = true;
      node.traceHopNumber = hop.hopNumber;
      node.liveStatus = hop.status;
      if (typeof hop.rttMs === 'number' && hop.rttMs >= 0) {
        node.liveRttMs = hop.rttMs;
        if (node.latencyMs === undefined) {
          node.latencyMs = Math.round(hop.rttMs);
        }
      }
      if (hop.lastCheckedMs) {
        node.liveCheckedAtMs = hop.lastCheckedMs;
      }
      if (hop.hostname && node.label === node.ip) {
        node.label = hop.hostname;
      }
    }

    traceNodeIds.add(nodeKey);

    if (prevKey && prevKey !== nodeKey) {
      const edgeId = `trace:${trace.targetIp}:${prevKey}->${nodeKey}:h${hop.hopNumber}`;
      const rttLabel = isTimeout
        ? `H${hop.hopNumber} · *`
        : typeof hop.rttMs === 'number' && hop.rttMs > 0
        ? `H${hop.hopNumber} · ${hop.rttMs}ms`
        : `H${hop.hopNumber}`;

      if (!existingEdgeKeys.has(`${prevKey}->${nodeKey}:trace_hop`)) {
        nextEdges.push({
          id: edgeId,
          fromIp: prevKey,
          toIp: nodeKey,
          relation: 'trace_hop',
          linkOrigin: 'l3_hop',
          latencyMs: typeof hop.rttMs === 'number' && hop.rttMs > 0 ? Math.round(hop.rttMs) : undefined,
          label: rttLabel,
        });
        existingEdgeKeys.add(`${prevKey}->${nodeKey}:trace_hop`);
      }
      traceEdgeIds.add(edgeId);
    }

    prevKey = nodeKey;
  });

  // Update child counts safely for new trace nodes
  const childCountByIp = new Map<string, number>();
  nextEdges.forEach((e) => {
    childCountByIp.set(e.fromIp, (childCountByIp.get(e.fromIp) || 0) + 1);
  });
  nextNodes.forEach((n) => {
    if (n.isTraceHop) {
      n.childCount = childCountByIp.get(n.ip) || 0;
    }
  });

  return {
    graph: {
      ...baseGraph,
      nodes: nextNodes,
      edges: nextEdges,
    },
    traceNodeIds,
    traceEdgeIds,
  };
}

export function mergeSnmpMappingUpdate(
  prev: SnmpL2MappingResult | null | undefined,
  incoming: SnmpL2MappingResult
): SnmpL2MappingResult {
  if (!prev || !Array.isArray(prev.switches) || prev.switches.length === 0) {
    return incoming;
  }
  const updatedIps = new Set(incoming.switches.map((sw) => sw.switchIp));
  const stampedIncoming = incoming.switches.map((sw) =>
    typeof sw.polledAtMs === 'number' && sw.polledAtMs > 0
      ? sw
      : !sw.error && incoming.mappedAtMs > 0
      ? { ...sw, polledAtMs: incoming.mappedAtMs }
      : sw
  );
  const mergedSwitches = [
    ...prev.switches.filter((sw) => !updatedIps.has(sw.switchIp)),
    ...stampedIncoming,
  ].sort((a, b) => compareIpv4(a.switchIp, b.switchIp));

  const mergedMappings = [
    ...(prev.mappings || []).filter((m) => !updatedIps.has(m.switchIp)),
    ...(incoming.mappings || []),
  ];

  const hostMapByIp: Record<string, (typeof mergedMappings)[number]> = {};
  for (const m of mergedMappings) {
    if (!m.ip) continue;
    const existing = hostMapByIp[m.ip];
    const preferNew =
      !existing ||
      (existing.isUplink && !m.isUplink) ||
      (existing.isUplink === m.isUplink &&
        m.macCountOnPort > 0 &&
        (existing.macCountOnPort === 0 || m.macCountOnPort < existing.macCountOnPort));
    if (preferNew) {
      hostMapByIp[m.ip] = m;
    }
  }

  return {
    success: incoming.success,
    mappedAtMs: incoming.mappedAtMs,
    switches: mergedSwitches,
    mappings: mergedMappings,
    hostMapByIp,
    error: incoming.error,
  };
}


