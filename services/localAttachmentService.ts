import {
  InterfaceInfo,
  L2NeighborAdvertisement,
  L2NeighborProbeResponse,
  LocalAttachmentInfo,
  LocalAttachmentSource,
  LocalAttachmentUplinkHop,
  ScanResult,
  SnmpL2MappingResult,
  SnmpL2PortMapping,
  SnmpL2SwitchSummary,
} from '../types';
import { getApiUrl } from './apiConfig';

export function normalizeMac(mac?: string | null): string {
  if (!mac) return '';
  return mac.trim().toUpperCase().replace(/-/g, ':');
}

export function isPassiveAttachmentSource(source?: LocalAttachmentSource | null): boolean {
  return (
    source === 'lldp_passive' ||
    source === 'cdp_passive' ||
    source === 'edp_passive' ||
    source === 'fdp_passive' ||
    source === 'mndp_passive'
  );
}

export function mapL2ProtocolToSource(
  protocol?: L2NeighborAdvertisement['protocol']
): LocalAttachmentSource {
  switch (protocol) {
    case 'cdp':
      return 'cdp_passive';
    case 'edp':
      return 'edp_passive';
    case 'fdp':
      return 'fdp_passive';
    case 'mndp':
      return 'mndp_passive';
    default:
      return 'lldp_passive';
  }
}

export function formatL2ProtocolLabel(adv: Pick<L2NeighborAdvertisement, 'protocol' | 'protocolDetail'>): string {
  if (adv.protocolDetail && adv.protocolDetail.trim()) {
    return adv.protocolDetail.trim();
  }
  return (adv.protocol || 'lldp').toUpperCase();
}

export function extractLocalMacs(
  interfaces: InterfaceInfo[] | undefined,
  localIp: string | undefined,
  results?: Record<string, ScanResult>
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  const push = (raw?: string | null) => {
    const norm = normalizeMac(raw);
    if (!norm || norm === '00:00:00:00:00:00') return;
    if (!seen.has(norm)) {
      seen.add(norm);
      ordered.push(norm);
    }
  };

  if (localIp && results?.[localIp]?.device?.mac) {
    push(results[localIp].device?.mac);
  }

  if (Array.isArray(interfaces)) {
    const sorted = [...interfaces].sort((a, b) => {
      const aMatch = a.ip && localIp && a.ip === localIp ? 1 : 0;
      const bMatch = b.ip && localIp && b.ip === localIp ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      const aDef = a.isDefault ? 1 : 0;
      const bDef = b.isDefault ? 1 : 0;
      if (aDef !== bDef) return bDef - aDef;
      return (b.type === 'physical' ? 1 : 0) - (a.type === 'physical' ? 1 : 0);
    });
    for (const iface of sorted) {
      if (iface.type === 'loopback') continue;
      if (iface.status !== 'up' && iface.ip !== localIp) continue;
      push(iface.mac);
    }
  }

  return ordered;
}

export async function probeL2Neighbors(opts?: {
  live?: boolean;
  durationMs?: number;
  adapterHint?: string;
  activeMndp?: boolean;
}): Promise<L2NeighborProbeResponse> {
  const live = Boolean(opts?.live);
  const timeoutMs = live ? Math.max((opts?.durationMs || 4200) + 3500, 7500) : 5000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let res: Response;
    if (live) {
      res = await fetch(getApiUrl('/api/l2-neighbors/probe'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          durationMs: opts?.durationMs || 4200,
          adapterHint: opts?.adapterHint || '',
          activeMndp: opts?.activeMndp ?? true,
        }),
        signal: controller.signal,
      });
    } else {
      res = await fetch(getApiUrl('/api/l2-neighbors/probe'), {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
    }

    const data = (await res.json().catch(() => null)) as L2NeighborProbeResponse | null;
    if (!data) {
      return {
        success: false,
        status: 'error',
        neighbors: [],
        npcapAvailable: false,
        durationMs: 0,
        lastProbedAtMs: Date.now(),
        error: `HTTP ${res.status}`,
      };
    }
    return data;
  } catch (err: any) {
    return {
      success: false,
      status: 'error',
      neighbors: [],
      npcapAvailable: false,
      durationMs: 0,
      lastProbedAtMs: Date.now(),
      error: err?.name === 'AbortError' ? 'Probe request timed out' : String(err?.message || err),
    };
  } finally {
    clearTimeout(timer);
  }
}

function l2ProtocolRank(protocol: L2NeighborAdvertisement['protocol'] | string): number {
  switch (protocol) {
    case 'lldp':
      return 0;
    case 'cdp':
      return 1;
    case 'edp':
      return 2;
    case 'fdp':
      return 3;
    case 'mndp':
      return 4;
    default:
      return 5;
  }
}

function pickBestL2Neighbor(
  probe: L2NeighborProbeResponse | null | undefined,
  localIp?: string,
  localMacs: string[] = []
): L2NeighborAdvertisement | null {
  if (!probe || !Array.isArray(probe.neighbors) || probe.neighbors.length === 0) {
    return probe?.primaryNeighbor || null;
  }
  const macSet = new Set(localMacs.map((m) => normalizeMac(m)));
  const sorted = [...probe.neighbors].sort((a, b) => {
    const aIp = localIp && a.adapterIp === localIp ? 0 : 1;
    const bIp = localIp && b.adapterIp === localIp ? 0 : 1;
    if (aIp !== bIp) return aIp - bIp;

    const aMac = a.adapterMac && macSet.has(normalizeMac(a.adapterMac)) ? 0 : 1;
    const bMac = b.adapterMac && macSet.has(normalizeMac(b.adapterMac)) ? 0 : 1;
    if (aMac !== bMac) return aMac - bMac;

    const rA = l2ProtocolRank(a.protocol);
    const rB = l2ProtocolRank(b.protocol);
    if (rA !== rB) return rA - rB;

    const aHasPort = a.portId && !a.portId.toLowerCase().includes('udp') ? 0 : 1;
    const bHasPort = b.portId && !b.portId.toLowerCase().includes('udp') ? 0 : 1;
    return aHasPort - bHasPort;
  });

  return sorted[0] || probe.primaryNeighbor || null;
}

function findSnmpMappingForLocalHost(
  snmpL2Map: SnmpL2MappingResult | null | undefined,
  localIp?: string,
  localMacs: string[] = []
): SnmpL2PortMapping | null {
  if (!snmpL2Map) return null;

  if (localIp && snmpL2Map.hostMapByIp?.[localIp]) {
    return snmpL2Map.hostMapByIp[localIp];
  }

  const macSet = new Set(localMacs.map((m) => normalizeMac(m)));
  if (macSet.size === 0) return null;

  const allEntries: SnmpL2PortMapping[] = [];
  if (Array.isArray(snmpL2Map.mappings)) {
    allEntries.push(...snmpL2Map.mappings);
  }
  for (const sw of snmpL2Map.switches || []) {
    if (Array.isArray(sw.fdbEntries)) {
      allEntries.push(...sw.fdbEntries);
    }
  }

  let best: SnmpL2PortMapping | null = null;
  for (const entry of allEntries) {
    if (!macSet.has(normalizeMac(entry.mac))) continue;
    if (!best) {
      best = entry;
      continue;
    }
    const bestNonUp = best.isUplink ? 0 : 1;
    const candNonUp = entry.isUplink ? 0 : 1;
    if (candNonUp !== bestNonUp) {
      if (candNonUp > bestNonUp) best = entry;
      continue;
    }
    const bestMacs = best.macCountOnPort > 0 ? best.macCountOnPort : 9999;
    const candMacs = entry.macCountOnPort > 0 ? entry.macCountOnPort : 9999;
    if (candMacs < bestMacs) {
      best = entry;
    }
  }
  return best;
}

function normalizeSwitchKey(name?: string): string {
  return (name || '').trim().toLowerCase().split('.')[0];
}

function findMatchingSnmpSwitch(
  switches: SnmpL2SwitchSummary[],
  mgmtIp?: string,
  sysName?: string
): SnmpL2SwitchSummary | undefined {
  if (mgmtIp) {
    const byIp = switches.find((s) => s.switchIp === mgmtIp);
    if (byIp) return byIp;
  }
  const norm = normalizeSwitchKey(sysName);
  if (norm) {
    return switches.find((s) => normalizeSwitchKey(s.sysName) === norm);
  }
  return undefined;
}

function buildLocalUplinkChain(params: {
  localIp?: string;
  adapterName?: string;
  viaUnmanagedHub: boolean;
  hubName: string;
  hubIp?: string;
  hubVendor?: string;
  hubModel?: string;
  portName: string;
  protocolLabel?: string;
  accessSwitchSummary?: SnmpL2SwitchSummary;
  snmpL2Map?: SnmpL2MappingResult | null;
  results?: Record<string, ScanResult>;
}): LocalAttachmentUplinkHop[] {
  const {
    localIp,
    adapterName,
    viaUnmanagedHub,
    hubName,
    hubIp,
    hubVendor,
    hubModel,
    portName,
    protocolLabel,
    accessSwitchSummary,
    snmpL2Map,
    results,
  } = params;

  const chain: LocalAttachmentUplinkHop[] = [
    {
      hopType: 'my_pc',
      label: (localIp && results?.[localIp]?.device?.hostname) || adapterName || localIp || 'My PC',
      ip: localIp,
      localPort: adapterName,
    },
  ];

  if (viaUnmanagedHub) {
    chain.push({
      hopType: 'unmanaged_hub',
      label: 'Unmanaged / Dummy Hub',
    });
  }

  const isAccessCoreRouter =
    accessSwitchSummary?.deviceRole === 'router' ||
    (hubIp && (hubIp.endsWith('.1') || hubIp.endsWith('.254')));

  chain.push({
    hopType: isAccessCoreRouter ? 'core_router' : 'access_switch',
    label: hubName,
    ip: hubIp,
    vendor: hubVendor,
    model: hubModel,
    remotePort: portName,
    protocol: protocolLabel,
  });

  const switches = snmpL2Map?.switches || [];
  const visitedKeys = new Set<string>();
  if (hubIp) visitedKeys.add(hubIp);
  if (hubName) visitedKeys.add(normalizeSwitchKey(hubName));

  let curSwitch =
    accessSwitchSummary || findMatchingSnmpSwitch(switches, hubIp, hubName);

  for (let depth = 0; depth < 4 && curSwitch; depth++) {
    const uplinkSet = new Set((curSwitch.uplinkPorts || []).map((p) => p.trim()));
    const neighbors = curSwitch.lldpNeighbors || [];
    if (neighbors.length === 0) break;

    // Prefer an unvisited uplink neighbor that either maps to another managed switch or looks like distribution/core infra
    const candidate =
      neighbors.find((nb) => {
        const keyIp = nb.remoteManagementIp;
        const keyName = normalizeSwitchKey(nb.remoteSysName);
        if ((keyIp && visitedKeys.has(keyIp)) || (keyName && visitedKeys.has(keyName))) {
          return false;
        }
        const matched = findMatchingSnmpSwitch(switches, keyIp, nb.remoteSysName);
        return Boolean(matched && uplinkSet.has(nb.localPort));
      }) ||
      neighbors.find((nb) => {
        const keyIp = nb.remoteManagementIp;
        const keyName = normalizeSwitchKey(nb.remoteSysName);
        if ((keyIp && visitedKeys.has(keyIp)) || (keyName && visitedKeys.has(keyName))) {
          return false;
        }
        return Boolean(findMatchingSnmpSwitch(switches, keyIp, nb.remoteSysName));
      }) ||
      neighbors.find((nb) => {
        const keyIp = nb.remoteManagementIp;
        const keyName = normalizeSwitchKey(nb.remoteSysName);
        if ((keyIp && visitedKeys.has(keyIp)) || (keyName && visitedKeys.has(keyName))) {
          return false;
        }
        return uplinkSet.has(nb.localPort) || (nb.localPort || '') !== portName;
      });

    if (!candidate) break;

    if (candidate.remoteManagementIp) visitedKeys.add(candidate.remoteManagementIp);
    const normRemoteName = normalizeSwitchKey(candidate.remoteSysName);
    if (normRemoteName) visitedKeys.add(normRemoteName);

    const nextSwitch = findMatchingSnmpSwitch(
      switches,
      candidate.remoteManagementIp,
      candidate.remoteSysName
    );
    const nextIp = nextSwitch?.switchIp || candidate.remoteManagementIp;
    const isCore =
      nextSwitch?.deviceRole === 'router' ||
      nextSwitch?.deviceRole === 'l3_switch' ||
      Boolean(nextIp && (nextIp.endsWith('.1') || nextIp.endsWith('.254'))) ||
      /core|gw|gateway|router|firewall|fw/i.test(candidate.remoteSysName || '');

    chain.push({
      hopType: isCore ? 'core_router' : 'distribution_switch',
      label: nextSwitch?.sysName || candidate.remoteSysName || nextIp || 'Upstream Switch',
      ip: nextIp,
      vendor: nextSwitch?.vendorName,
      model: nextSwitch?.hardwareModel || candidate.remotePlatform,
      localPort: candidate.localPort,
      remotePort: candidate.remotePort,
      protocol: (candidate.protocol || 'lldp').toUpperCase(),
    });

    curSwitch = nextSwitch;
  }

  return chain;
}

export function resolveLocalAttachment(params: {
  l2Probe?: L2NeighborProbeResponse | null;
  snmpL2Map?: SnmpL2MappingResult | null;
  localIp?: string;
  interfaces?: InterfaceInfo[];
  results?: Record<string, ScanResult>;
}): LocalAttachmentInfo | null {
  const { l2Probe, snmpL2Map, localIp, interfaces, results } = params;
  const localMacs = extractLocalMacs(interfaces, localIp, results);

  const lldpNeighbor = pickBestL2Neighbor(l2Probe, localIp, localMacs);
  const snmpMatch = findSnmpMappingForLocalHost(snmpL2Map, localIp, localMacs);

  const matchedSnmpSwitch = snmpMatch
    ? snmpL2Map?.switches?.find((sw) => sw.switchIp === snmpMatch.switchIp)
    : undefined;
  const matchedSnmpPort = matchedSnmpSwitch?.ports?.find((p) => p.portName === snmpMatch?.portName);

  const snmpSpeedMbps = snmpMatch?.speedMbps || matchedSnmpPort?.speedMbps;
  const snmpViaUnmanaged = Boolean(snmpMatch?.isUnmanagedHubSuspect || matchedSnmpPort?.isUnmanagedHubSuspect);

  if (lldpNeighbor) {
    const correlatedSwitch =
      (lldpNeighbor.managementIp
        ? snmpL2Map?.switches?.find((sw) => sw.switchIp === lldpNeighbor.managementIp)
        : undefined) ||
      (lldpNeighbor.switchName
        ? snmpL2Map?.switches?.find(
            (sw) =>
              normalizeSwitchKey(sw.sysName) === normalizeSwitchKey(lldpNeighbor.switchName)
          )
        : undefined) ||
      matchedSnmpSwitch;

    const matchesSameSnmpSwitch = Boolean(
      correlatedSwitch &&
        ((lldpNeighbor.managementIp && lldpNeighbor.managementIp === correlatedSwitch.switchIp) ||
          (lldpNeighbor.switchName &&
            correlatedSwitch.sysName &&
            normalizeSwitchKey(lldpNeighbor.switchName) === normalizeSwitchKey(correlatedSwitch.sysName)))
    );

    const sameHubPort = matchesSameSnmpSwitch
      ? correlatedSwitch?.ports?.find(
          (p) =>
            p.portName === lldpNeighbor.portId ||
            p.normalizedPort === lldpNeighbor.portId ||
            p.portName === snmpMatch?.portName
        ) || matchedSnmpPort
      : undefined;

    const resolvedHubIp =
      lldpNeighbor.managementIp ||
      (matchesSameSnmpSwitch ? correlatedSwitch?.switchIp : undefined);
    const hubName = lldpNeighbor.switchName || resolvedHubIp || lldpNeighbor.chassisId || 'Switch';
    const hubVendor = lldpNeighbor.vendorName || (matchesSameSnmpSwitch ? correlatedSwitch?.vendorName : undefined);
    const hubFamily = matchesSameSnmpSwitch ? correlatedSwitch?.productFamily : undefined;
    const hubModel =
      lldpNeighbor.hardwareModel ||
      lldpNeighbor.switchModel ||
      (matchesSameSnmpSwitch ? correlatedSwitch?.hardwareModel : undefined) ||
      lldpNeighbor.switchDescr ||
      undefined;
    const hubOsVersion =
      lldpNeighbor.firmwareRev ||
      (matchesSameSnmpSwitch ? correlatedSwitch?.firmwareVersion : undefined) ||
      undefined;
    const hubSerial =
      lldpNeighbor.serialNumber ||
      (matchesSameSnmpSwitch ? correlatedSwitch?.serialNumber : undefined) ||
      undefined;
    const protocolLabel = formatL2ProtocolLabel(lldpNeighbor);
    const portName = lldpNeighbor.portId || lldpNeighbor.portDescr || 'Unknown';
    const poePowerWatts =
      lldpNeighbor.poePowerWatts ||
      (sameHubPort?.poePowerMw ? Number((sameHubPort.poePowerMw / 1000).toFixed(1)) : undefined);
    const lagParentPort = sameHubPort?.lagParentPort || undefined;
    const adapterName = lldpNeighbor.adapterName || undefined;
    const adapterIp = lldpNeighbor.adapterIp || localIp || undefined;

    const viaDummyHub = Boolean(
      matchesSameSnmpSwitch &&
        (snmpViaUnmanaged ||
          sameHubPort?.isUnmanagedHubSuspect ||
          ((sameHubPort?.macCount ?? 0) >= 2 && !sameHubPort?.hasLldpNeighbor && !sameHubPort?.isTrunk))
    );

    return {
      source: mapL2ProtocolToSource(lldpNeighbor.protocol),
      hubName,
      hubIp: resolvedHubIp,
      hubVendor,
      hubFamily,
      hubModel,
      hubOsVersion,
      hubSerial,
      protocolLabel,
      portName,
      portDescr: lldpNeighbor.portDescr || sameHubPort?.alias || undefined,
      vlanId: lldpNeighbor.nativeVlanId || sameHubPort?.nativeVlanId || (matchesSameSnmpSwitch ? snmpMatch?.vlanId : undefined) || undefined,
      voiceVlanId: lldpNeighbor.voiceVlanId || undefined,
      speedMbps: lldpNeighbor.portSpeedMbps || sameHubPort?.speedMbps || (matchesSameSnmpSwitch ? snmpSpeedMbps : undefined),
      poePowerWatts,
      lagParentPort,
      adapterName,
      adapterIp,
      adapterMac: lldpNeighbor.adapterMac || localMacs[0] || undefined,
      viaUnmanagedHub: viaDummyHub,
      uplinkChain: buildLocalUplinkChain({
        localIp: adapterIp,
        adapterName,
        viaUnmanagedHub: viaDummyHub,
        hubName,
        hubIp: resolvedHubIp,
        hubVendor,
        hubModel,
        portName,
        protocolLabel,
        accessSwitchSummary: matchesSameSnmpSwitch ? correlatedSwitch : undefined,
        snmpL2Map,
        results,
      }),
      observedAtMs: lldpNeighbor.observedAtMs || l2Probe?.lastProbedAtMs || Date.now(),
    };
  }

  if (snmpMatch) {
    const adapterIface = interfaces?.find((i) => i.ip === localIp) || interfaces?.find((i) => i.isDefault);
    const hubName = snmpMatch.switchName || matchedSnmpSwitch?.sysName || snmpMatch.switchIp;
    const hubVendor = matchedSnmpSwitch?.vendorName;
    const hubFamily = matchedSnmpSwitch?.productFamily;
    const hubModel =
      matchedSnmpSwitch?.hardwareModel ||
      (matchedSnmpSwitch?.sysDescr ? matchedSnmpSwitch.sysDescr.slice(0, 64) : undefined);
    const hubOsVersion = matchedSnmpSwitch?.firmwareVersion;
    const hubSerial = matchedSnmpSwitch?.serialNumber;
    const poePowerWatts = matchedSnmpPort?.poePowerMw
      ? Number((matchedSnmpPort.poePowerMw / 1000).toFixed(1))
      : undefined;
    const adapterIp = localIp || adapterIface?.ip;
    const protocolLabel = matchedSnmpSwitch?.perVlanWalkUsed ? 'SNMP Per-VLAN FDB' : 'SNMP FDB';

    return {
      source: 'snmp_fdb',
      hubName,
      hubIp: snmpMatch.switchIp,
      hubVendor,
      hubFamily,
      hubModel,
      hubOsVersion,
      hubSerial,
      protocolLabel,
      portName: snmpMatch.portName,
      portDescr: matchedSnmpPort?.alias || matchedSnmpPort?.ifDescr || undefined,
      vlanId: snmpMatch.vlanId || matchedSnmpPort?.nativeVlanId || undefined,
      speedMbps: snmpSpeedMbps,
      poePowerWatts,
      lagParentPort: matchedSnmpPort?.lagParentPort || undefined,
      adapterName: adapterIface?.name,
      adapterIp,
      adapterMac: normalizeMac(snmpMatch.mac) || localMacs[0],
      viaUnmanagedHub: snmpViaUnmanaged,
      uplinkChain: buildLocalUplinkChain({
        localIp: adapterIp,
        adapterName: adapterIface?.name,
        viaUnmanagedHub: snmpViaUnmanaged,
        hubName,
        hubIp: snmpMatch.switchIp,
        hubVendor,
        hubModel,
        portName: snmpMatch.portName,
        protocolLabel,
        accessSwitchSummary: matchedSnmpSwitch,
        snmpL2Map,
        results,
      }),
      observedAtMs: snmpL2Map?.mappedAtMs || Date.now(),
    };
  }

  return null;
}
