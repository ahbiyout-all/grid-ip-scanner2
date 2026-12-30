import type {
  DeviceInfo,
  LocalAttachmentInfo,
  ScanResult,
  SnmpL2MappingResult,
} from '../types';

export interface L2SwitchFilterOption {
  switchIp: string;
  label: string;
  mappedHostCount: number;
  isLocalAttached: boolean;
  hasAuthRequiredOnly?: boolean;
  ports: Array<{ portName: string; hostCount: number; isUnmanagedHubSuspect?: boolean }>;
}

export interface ExpandedCellLabelResult {
  primaryLabel: string;
  l2Tag: string;
  isAlias: boolean;
}

export function getEffectiveL2LinkForIp(
  ip: string,
  result: ScanResult | undefined,
  snmpL2Map: SnmpL2MappingResult | null | undefined,
  localIp: string | undefined,
  localAttachment: LocalAttachmentInfo | null | undefined
): {
  isSwitchNode: boolean;
  isL2Mapped: boolean;
  switchIp?: string;
  switchName?: string;
  portName?: string;
  vlanId?: number;
  isUnmanagedHubSuspect: boolean;
  isUdp161Open: boolean;
} {
  const isLocalHost = Boolean(localIp && ip === localIp);
  const swMatch = snmpL2Map?.switches?.find((sw) => sw.switchIp === ip);
  const isSwitchNode = Boolean(swMatch);
  const hostMapEntry = snmpL2Map?.hostMapByIp?.[ip];
  const dev = result?.device;

  const switchIp =
    dev?.switchIp ||
    hostMapEntry?.switchIp ||
    (isLocalHost ? localAttachment?.hubIp : undefined);
  const switchName =
    dev?.switchName ||
    hostMapEntry?.switchName ||
    (isLocalHost ? localAttachment?.hubName : undefined) ||
    swMatch?.sysName;
  const portName =
    dev?.switchPort ||
    hostMapEntry?.portName ||
    (isLocalHost ? localAttachment?.portName : undefined);
  const vlanId =
    dev?.switchVlanId ||
    hostMapEntry?.vlanId ||
    (isLocalHost ? localAttachment?.vlanId : undefined);
  const isUnmanagedHubSuspect = Boolean(
    hostMapEntry?.isUnmanagedHubSuspect || (isLocalHost && localAttachment?.viaUnmanagedHub)
  );
  const isUdp161Open = Boolean(dev?.udp161Open);

  const isL2Mapped = Boolean(
    isSwitchNode ||
      portName ||
      switchIp ||
      isUdp161Open ||
      (isLocalHost && Boolean(localAttachment))
  );

  return {
    isSwitchNode,
    isL2Mapped,
    switchIp,
    switchName,
    portName,
    vlanId,
    isUnmanagedHubSuspect,
    isUdp161Open,
  };
}

export function doesIpMatchL2Filter(
  ip: string,
  result: ScanResult | undefined,
  snmpL2Map: SnmpL2MappingResult | null | undefined,
  localIp: string | undefined,
  localAttachment: LocalAttachmentInfo | null | undefined,
  selectedSwitchIp?: string | null,
  selectedPortName?: string | null
): boolean {
  const info = getEffectiveL2LinkForIp(ip, result, snmpL2Map, localIp, localAttachment);
  if (!info.isL2Mapped) return false;

  if (!selectedSwitchIp) {
    if (!selectedPortName) return true;
    return info.portName === selectedPortName;
  }

  if (selectedSwitchIp === '__local_l2__') {
    const isLocalHost = Boolean(localIp && ip === localIp);
    const localHubIp = localAttachment?.hubIp;
    if (selectedPortName) {
      return isLocalHost && localAttachment?.portName === selectedPortName;
    }
    return Boolean(
      (isLocalHost && localAttachment) ||
        (localHubIp && (ip === localHubIp || info.switchIp === localHubIp))
    );
  }

  if (selectedPortName) {
    return info.switchIp === selectedSwitchIp && info.portName === selectedPortName;
  }

  return ip === selectedSwitchIp || info.switchIp === selectedSwitchIp;
}

export function buildL2SwitchFilterOptions(
  results: Record<string, ScanResult>,
  snmpL2Map: SnmpL2MappingResult | null | undefined,
  localIp: string | undefined,
  localAttachment: LocalAttachmentInfo | null | undefined
): { totalL2MappedCount: number; switches: L2SwitchFilterOption[] } {
  const switchMap = new Map<
    string,
    {
      label: string;
      hostIps: Set<string>;
      isLocalAttached: boolean;
      hasAuthRequiredOnly: boolean;
      portCounts: Map<string, { hostCount: number; isUnmanagedHubSuspect?: boolean }>;
    }
  >();

  const ensureSwitch = (switchIp: string, label?: string, authOnly = false) => {
    const existing = switchMap.get(switchIp);
    if (existing) {
      if (label && existing.label === switchIp) existing.label = label;
      if (!authOnly) existing.hasAuthRequiredOnly = false;
      return existing;
    }
    const created = {
      label: label || switchIp,
      hostIps: new Set<string>(),
      isLocalAttached: Boolean(localAttachment?.hubIp && localAttachment.hubIp === switchIp),
      hasAuthRequiredOnly: authOnly,
      portCounts: new Map<string, { hostCount: number; isUnmanagedHubSuspect?: boolean }>(),
    };
    switchMap.set(switchIp, created);
    return created;
  };

  for (const sw of snmpL2Map?.switches || []) {
    const entry = ensureSwitch(sw.switchIp, sw.sysName || sw.vendorName || sw.switchIp, false);
    for (const p of sw.ports || []) {
      if ((p.macCount ?? 0) > 0 || p.isUnmanagedHubSuspect) {
        if (!entry.portCounts.has(p.portName)) {
          entry.portCounts.set(p.portName, {
            hostCount: 0,
            isUnmanagedHubSuspect: p.isUnmanagedHubSuspect,
          });
        }
      }
    }
  }

  let totalL2MappedCount = 0;
  for (const [ip, res] of Object.entries(results)) {
    const info = getEffectiveL2LinkForIp(ip, res, snmpL2Map, localIp, localAttachment);
    if (!info.isL2Mapped) continue;
    totalL2MappedCount += 1;

    if (info.isUdp161Open && !info.isSwitchNode) {
      const authReq = res.device?.snmpAuthStatus === 'auth_required';
      ensureSwitch(ip, res.device?.hostname || res.device?.vendor || ip, authReq);
    }

    if (info.switchIp && !info.isSwitchNode) {
      const entry = ensureSwitch(info.switchIp, info.switchName || info.switchIp, false);
      entry.hostIps.add(ip);
      if (localIp && ip === localIp && localAttachment?.hubIp === info.switchIp) {
        entry.isLocalAttached = true;
      }
      if (info.portName) {
        const cur = entry.portCounts.get(info.portName) || {
          hostCount: 0,
          isUnmanagedHubSuspect: info.isUnmanagedHubSuspect,
        };
        cur.hostCount += 1;
        if (info.isUnmanagedHubSuspect) cur.isUnmanagedHubSuspect = true;
        entry.portCounts.set(info.portName, cur);
      }
    }
  }

  const switches: L2SwitchFilterOption[] = Array.from(switchMap.entries())
    .map(([switchIp, entry]) => ({
      switchIp,
      label: entry.label,
      mappedHostCount: entry.hostIps.size,
      isLocalAttached: entry.isLocalAttached,
      hasAuthRequiredOnly: entry.hasAuthRequiredOnly,
      ports: Array.from(entry.portCounts.entries())
        .map(([portName, meta]) => ({
          portName,
          hostCount: meta.hostCount,
          isUnmanagedHubSuspect: meta.isUnmanagedHubSuspect,
        }))
        .filter((p) => p.hostCount > 0 || p.isUnmanagedHubSuspect)
        .sort((a, b) => b.hostCount - a.hostCount || a.portName.localeCompare(b.portName, undefined, { numeric: true })),
    }))
    .sort((a, b) => b.mappedHostCount - a.mappedHostCount || a.switchIp.localeCompare(b.switchIp));

  return { totalL2MappedCount, switches };
}

export function compactSwitchPortTag(portName: string | undefined): string {
  if (!portName) return '';
  const trimmed = portName.trim();
  if (!trimmed) return '';
  return trimmed
    .replace(/^GigabitEthernet/i, 'Gi')
    .replace(/^TenGigabitEthernet/i, 'Te')
    .replace(/^TwentyFiveGigE/i, '25G')
    .replace(/^FastEthernet/i, 'Fa')
    .replace(/^Ethernet/i, 'Eth')
    .replace(/^Port-channel/i, 'Po')
    .replace(/^Port\s*/i, 'P');
}

function cleanHostnameForCell(rawHostname: string): string {
  return rawHostname
    .trim()
    .replace(/\.(local|lan|home|internal|arpa)\.?$/i, '')
    .trim();
}

function cleanVendorForCell(device: DeviceInfo | undefined): string {
  const raw = (device?.realVendor || device?.vendor || device?.deviceModel || '').trim();
  if (!raw) return '';
  if (/unknown/i.test(raw)) return '';
  const firstPart = raw.split(/[,(/]/)[0].trim();
  return firstPart.replace(/\b(Inc\.?|Corp\.?|Corporation|Co\.?,?\s*Ltd\.?|Ltd\.?|LLC|Technologies|Technology|Electronics)\b/gi, '').trim();
}

export function formatExpandedCellLabel(params: {
  ip: string;
  device?: DeviceInfo;
  customNickname?: string;
  isLocalHost?: boolean;
  localAttachment?: LocalAttachmentInfo | null;
  isKo?: boolean;
}): ExpandedCellLabelResult {
  const { device, customNickname, isLocalHost, localAttachment, isKo = true } = params;
  const alias = customNickname?.trim();
  const hostname = device?.hostname ? cleanHostnameForCell(device.hostname) : '';
  const vendor = cleanVendorForCell(device);

  let primaryLabel = '';
  let isAlias = false;
  if (alias) {
    primaryLabel = alias;
    isAlias = true;
  } else if (hostname) {
    primaryLabel = hostname;
  } else if (isLocalHost) {
    primaryLabel = isKo ? '내 PC' : 'This PC';
  } else if (vendor) {
    primaryLabel = vendor;
  } else if (device?.deviceType) {
    primaryLabel = device.deviceType.trim();
  }

  const rawPort = device?.switchPort || (isLocalHost ? localAttachment?.portName : undefined);
  const l2Tag = compactSwitchPortTag(rawPort);

  return {
    primaryLabel,
    l2Tag,
    isAlias,
  };
}
