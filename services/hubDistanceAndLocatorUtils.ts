import {
  formatVendorTdrCommand,
  resolveSwitchVendorCatalogEntry,
  SwitchTdrSupport,
  SwitchVendorCatalogEntry,
} from './switchVendorCatalog';
import type { TopologyPathTrace } from './topologyLayoutEngine';

export function isStrictIpv4Address(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return false;
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
    if (p.length > 1 && p.startsWith('0')) return false;
  }
  return true;
}

export interface VendorTdrGuidance {
  tdrSupport: SwitchTdrSupport;
  tdrVendorEntry?: SwitchVendorCatalogEntry;
  tdrCliCommand?: string;
  tdrGuidanceKo: string;
  tdrGuidanceEn: string;
}

export function getVendorTdrGuidance(params: {
  portName?: string;
  vendorId?: number;
  sysObjectId?: string;
  sysDescr?: string;
  vendorName?: string;
}): VendorTdrGuidance {
  const { portName, vendorId, sysObjectId, sysDescr, vendorName } = params;
  const entry = resolveSwitchVendorCatalogEntry({
    vendorId,
    sysObjectId,
    sysDescr,
    vendorName,
  });

  return {
    tdrSupport: entry?.tdrSupport || 'none',
    tdrVendorEntry: entry,
    tdrCliCommand: formatVendorTdrCommand(entry, portName || '<PORT>'),
    tdrGuidanceKo:
      entry?.tdrNoteKo ||
      '비관리형 허브 또는 미확인 벤더는 TDR 원격 측정이 불가능하므로 스위치 관리 콘솔이나 물리 케이블 테스터를 사용하세요.',
    tdrGuidanceEn:
      entry?.tdrNoteEn ||
      'Unmanaged hubs and unidentified vendors cannot run remote TDR; use a switch console or physical cable tester.',
  };
}

export function countPathHops(pathTrace: TopologyPathTrace | null | undefined): {
  hopCount: number;
  unmanagedHubHops: number;
} {
  if (!pathTrace || !pathTrace.hops || pathTrace.hops.length === 0) {
    return { hopCount: 1, unmanagedHubHops: 0 };
  }
  const hops = pathTrace.hops;
  return {
    hopCount: Math.max(1, hops.length - 1),
    unmanagedHubHops: hops.filter((h) => h.node.isUnmanagedHub).length,
  };
}
