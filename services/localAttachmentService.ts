import {
  InterfaceInfo,
  L2NeighborAdvertisement,
  L2NeighborProbeResponse,
  LocalAttachmentInfo,
  ScanResult,
  SnmpL2MappingResult,
  SnmpL2PortMapping,
} from '../types';
import { getApiUrl } from './apiConfig';

export function normalizeMac(mac?: string | null): string {
  if (!mac) return '';
  return mac.trim().toUpperCase().replace(/-/g, ':');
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
      return (a.type === 'physical' ? 1 : 0) - (b.type === 'physical' ? 1 : 0);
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

function pickBestL2Neighbor(
  probe: L2NeighborProbeResponse | null | undefined,
  localIp?: string,
  localMacs: string[] = []
): L2NeighborAdvertisement | null {
  if (!probe || !Array.isArray(probe.neighbors) || probe.neighbors.length === 0) {
    return probe?.primaryNeighbor || null;
  }
  const macSet = new Set(localMacs.map((m) => normalizeMac(m)));
  const exactIp = localIp ? probe.neighbors.find((n) => n.adapterIp === localIp) : undefined;
  if (exactIp) return exactIp;

  const exactMac = probe.neighbors.find((n) => n.adapterMac && macSet.has(normalizeMac(n.adapterMac)));
  if (exactMac) return exactMac;

  return probe.primaryNeighbor || probe.neighbors[0] || null;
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
    // Check if an unmanaged/dummy hub is inferred between our LLDP-free uplink or matched switch port
    const matchesSameSnmpSwitch = Boolean(
      snmpMatch &&
        ((lldpNeighbor.managementIp && lldpNeighbor.managementIp === snmpMatch.switchIp) ||
          (lldpNeighbor.switchName &&
            matchedSnmpSwitch?.sysName &&
            lldpNeighbor.switchName.trim().toLowerCase() === matchedSnmpSwitch.sysName.trim().toLowerCase()))
    );
    const sameHubSpeed = matchesSameSnmpSwitch ? snmpSpeedMbps : undefined;
    const resolvedHubIp = lldpNeighbor.managementIp || (matchesSameSnmpSwitch ? snmpMatch?.switchIp : undefined);

    return {
      source: lldpNeighbor.protocol === 'cdp' ? 'cdp_passive' : 'lldp_passive',
      hubName: lldpNeighbor.switchName || resolvedHubIp || lldpNeighbor.chassisId || 'Switch',
      hubIp: resolvedHubIp,
      hubModel: lldpNeighbor.switchModel || lldpNeighbor.switchDescr || undefined,
      portName: lldpNeighbor.portId || lldpNeighbor.portDescr || 'Unknown',
      portDescr: lldpNeighbor.portDescr || undefined,
      vlanId: lldpNeighbor.nativeVlanId || (matchesSameSnmpSwitch ? snmpMatch?.vlanId : undefined) || undefined,
      speedMbps: sameHubSpeed,
      adapterName: lldpNeighbor.adapterName || undefined,
      adapterIp: lldpNeighbor.adapterIp || localIp || undefined,
      adapterMac: lldpNeighbor.adapterMac || localMacs[0] || undefined,
      viaUnmanagedHub: false,
      observedAtMs: lldpNeighbor.observedAtMs || l2Probe?.lastProbedAtMs || Date.now(),
    };
  }

  if (snmpMatch) {
    const adapterIface = interfaces?.find((i) => i.ip === localIp) || interfaces?.find((i) => i.isDefault);
    return {
      source: 'snmp_fdb',
      hubName: snmpMatch.switchName || matchedSnmpSwitch?.sysName || snmpMatch.switchIp,
      hubIp: snmpMatch.switchIp,
      hubModel: matchedSnmpSwitch?.sysDescr ? matchedSnmpSwitch.sysDescr.slice(0, 64) : undefined,
      portName: snmpMatch.portName,
      portDescr: matchedSnmpPort?.alias || matchedSnmpPort?.ifDescr || undefined,
      vlanId: snmpMatch.vlanId || matchedSnmpPort?.nativeVlanId || undefined,
      speedMbps: snmpSpeedMbps,
      adapterName: adapterIface?.name,
      adapterIp: localIp || adapterIface?.ip,
      adapterMac: normalizeMac(snmpMatch.mac) || localMacs[0],
      viaUnmanagedHub: snmpViaUnmanaged,
      observedAtMs: snmpL2Map?.mappedAtMs || Date.now(),
    };
  }

  return null;
}
