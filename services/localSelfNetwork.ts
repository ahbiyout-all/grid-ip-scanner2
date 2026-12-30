import type { InterfaceInfo } from '../types';

export interface LocalIpState {
  ip: string;
  subnet: string;
  computerName?: string;
  isSyntheticFallback?: boolean;
}

export interface EngineInfoPayloadLike {
  ip?: string;
  subnet?: string;
  computerName?: string;
  desktopRuntime?: boolean;
  interfaces?: InterfaceInfo[];
}

export function isRoutableIpv4(ip?: string | null): boolean {
  if (!ip) return false;
  const trimmed = ip.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return false;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
  }
  if (trimmed === '0.0.0.0') return false;
  if (trimmed.startsWith('127.')) return false;
  if (trimmed.startsWith('169.254.')) return false;
  return true;
}

/**
 * Identifies Go backend's synthetic placeholder NIC synthesized when a host/container
 * only exposes loopback (127.0.0.1) and link-local (169.254.x.x) interfaces.
 */
export function isSyntheticFallbackInterface(
  iface: Partial<InterfaceInfo> | null | undefined,
  desktopRuntime = false
): boolean {
  if (!iface) return false;
  if (iface.isSynthetic) return true;
  const name = (iface.name || '').trim();
  const mac = (iface.mac || '').trim();
  const ip = (iface.ip || '').trim();
  if (
    !desktopRuntime &&
    ip === '192.168.0.1' &&
    !mac &&
    (name === 'Wi-Fi 무선 어댑터 (wlan0)' || name.includes('(wlan0)'))
  ) {
    return true;
  }
  return false;
}

export async function resolveSelfNetworkFromEnginePayload(
  data: EngineInfoPayloadLike | null | undefined,
  manualIp: string | null,
  tryWebRtc?: () => Promise<{ ip: string; subnet: string } | null>
): Promise<{ localIpInfo: LocalIpState; chosenIface: InterfaceInfo | null; interfaces: InterfaceInfo[] }> {
  const updatedInterfaces: InterfaceInfo[] = Array.isArray(data?.interfaces) ? data!.interfaces! : [];
  const desktopRuntime = Boolean(data?.desktopRuntime);

  const manualMatch = manualIp ? updatedInterfaces.find((i) => i.ip === manualIp) || null : null;
  if (manualMatch && manualMatch.ip) {
    const isSynth = isSyntheticFallbackInterface(manualMatch, desktopRuntime);
    return {
      localIpInfo: {
        ip: manualMatch.ip,
        subnet: manualMatch.subnet || '',
        computerName: data?.computerName,
        isSyntheticFallback: isSynth,
      },
      chosenIface: manualMatch,
      interfaces: updatedInterfaces,
    };
  }

  const realPhysicalUp =
    updatedInterfaces.find(
      (i) =>
        i.type === 'physical' &&
        i.status === 'up' &&
        isRoutableIpv4(i.ip) &&
        !isSyntheticFallbackInterface(i, desktopRuntime)
    ) || null;
  const realPhysicalAny =
    realPhysicalUp ||
    updatedInterfaces.find(
      (i) =>
        i.type === 'physical' &&
        isRoutableIpv4(i.ip) &&
        !isSyntheticFallbackInterface(i, desktopRuntime)
    ) ||
    null;

  if (realPhysicalAny) {
    return {
      localIpInfo: {
        ip: realPhysicalAny.ip,
        subnet: realPhysicalAny.subnet,
        computerName: data?.computerName,
        isSyntheticFallback: false,
      },
      chosenIface: realPhysicalAny,
      interfaces: updatedInterfaces,
    };
  }

  const rawIp = (data?.ip || '').trim();
  const rawSubnet = (data?.subnet || '').trim();
  const hasRealBackendOwner =
    Boolean(rawIp) &&
    updatedInterfaces.some(
      (i) => i.ip === rawIp && isRoutableIpv4(i.ip) && !isSyntheticFallbackInterface(i, desktopRuntime)
    );

  let activeIp = rawIp;
  let activeSubnet = rawSubnet;
  let resolvedViaWebRtc = false;

  if (tryWebRtc && !hasRealBackendOwner && (!isRoutableIpv4(rawIp) || rawIp === '192.168.0.1')) {
    const webRtcRes = await tryWebRtc().catch(() => null);
    if (webRtcRes && isRoutableIpv4(webRtcRes.ip)) {
      activeIp = webRtcRes.ip;
      activeSubnet = webRtcRes.subnet;
      resolvedViaWebRtc = true;
    }
  }

  const isSyntheticFallback =
    !resolvedViaWebRtc &&
    !hasRealBackendOwner &&
    (!isRoutableIpv4(activeIp) || activeIp === '192.168.0.1');

  return {
    localIpInfo: {
      ip: activeIp || '192.168.0.1',
      subnet: activeSubnet || '192.168.0',
      computerName: data?.computerName,
      isSyntheticFallback,
    },
    chosenIface: null,
    interfaces: updatedInterfaces,
  };
}

export function reconcileInterfacesWithLocalIp(
  prevList: InterfaceInfo[],
  localIpInfo: LocalIpState | null,
  desktopRuntime = false
): InterfaceInfo[] {
  if (!localIpInfo?.ip || localIpInfo.ip === '127.0.0.1') return prevList;

  const hasMatchingIp = prevList.some((iface) => iface.ip === localIpInfo.ip);

  if (hasMatchingIp) {
    let changed = false;
    const nextList = prevList.map((iface) => {
      const shouldBeDefault = iface.ip === localIpInfo.ip;
      const nextStatus = shouldBeDefault ? ('up' as const) : iface.status;
      if (Boolean(iface.isDefault) === shouldBeDefault && iface.status === nextStatus) {
        return iface;
      }
      changed = true;
      return {
        ...iface,
        isDefault: shouldBeDefault,
        status: nextStatus,
      };
    });
    return changed ? nextList : prevList;
  }

  const syntheticIdx = prevList.findIndex((iface) =>
    isSyntheticFallbackInterface(iface, desktopRuntime)
  );
  if (syntheticIdx !== -1 && !localIpInfo.isSyntheticFallback) {
    return prevList.map((iface, idx) =>
      idx === syntheticIdx
        ? {
            ...iface,
            ip: localIpInfo.ip,
            subnet: localIpInfo.subnet,
            cidr: `${localIpInfo.ip}/24`,
            status: 'up' as const,
            isDefault: true,
            isSynthetic: false,
          }
        : iface.isDefault
        ? { ...iface, isDefault: false }
        : iface
    );
  }

  const newWifiIface: InterfaceInfo = {
    name: 'Wi-Fi 6 / 무선 어댑터 (wlan0)',
    ip: localIpInfo.ip,
    subnet: localIpInfo.subnet,
    cidr: `${localIpInfo.ip}/24`,
    status: 'up',
    type: 'physical',
    mtu: 1500,
    flags: ['UP', 'BROADCAST', 'MULTICAST'],
    isDefault: true,
    ...(localIpInfo.isSyntheticFallback ? { isSynthetic: true } : {}),
  };

  return [
    newWifiIface,
    ...prevList.map((iface) => (iface.isDefault ? { ...iface, isDefault: false } : iface)),
  ];
}
