import type {
  DeviceAlias,
  InterfaceInfo,
  NetworkConfig,
  ScanResult,
  ScanSnapshot,
  SubnetProfile,
  UnmanagedHubPlacement,
} from '../types';
import { enumerateCidrIps, parseCidrOrRange } from './cidrUtils';
import {
  CATEGORY_OVERRIDE_STORAGE_KEY,
  DeviceCategoryOverrideMap,
  getStoredCategoryOverrides,
} from './deviceCategoryOverrideStore';
import type { LocalIpState } from './localSelfNetwork';
import {
  buildDefaultProfileFromConfig,
  normalizeSubnetBase,
  saveActiveSubnetProfileId,
  saveSubnetProfiles,
} from './multiSubnetManager';
import {
  loadPortLabels,
  PortLabelMap,
  savePortLabels,
} from './portLabelStore';
import {
  compactScanResultsForStorage,
  hasScannedResultsData,
  persistScanSessionToLocalStorage,
  restoreScanResultsForConfig,
} from './scanSessionPersistence';
import {
  loadPersistedTopologyLayouts,
  PersistedTopologyLayouts,
  savePersistedTopologyLayouts,
} from './topologyLayoutStore';
import {
  loadAllUnmanagedHubPlacements,
  UNMANAGED_HUB_STORAGE_KEY,
} from './unmanagedHubDiscovery';

export const SITE_LOCATIONS_STORAGE_KEY = 'grid_site_locations_v1';
export const ACTIVE_SITE_LOCATION_STORAGE_KEY = 'grid_active_site_location_v1';

const SNAPSHOTS_STORAGE_KEY = 'grid_ip_scanner_snapshots_v2';
const ALIASES_STORAGE_KEY = 'grid_ip_scanner_aliases_v1';
const TRUSTED_DEVICES_STORAGE_KEY = 'grid_trusted_devices';
const KNOWN_DEVICES_STORAGE_KEY = 'grid_known_devices';

export const MAX_SAVED_SITES = 24;
export const MAX_SITE_IMPORT_BYTES = 8 * 1024 * 1024;
const BUNDLE_SCHEMA_VERSION = 1;

export type SiteLocationCategory = 'office' | 'client' | 'branch' | 'home' | 'field';

export interface SiteWorkspaceBundle {
  config: NetworkConfig;
  results: Record<string, ScanResult>;
  hasStartedScan: boolean;
  activeSubnetId: string;
  subnetProfiles: SubnetProfile[];
  snapshots: ScanSnapshot[];
  baselineSnapshotId: string | null;
  aliases: Record<string, DeviceAlias>;
  trustedDevices: string[];
  categoryOverrides: DeviceCategoryOverrideMap;
  portLabels: PortLabelMap;
  unmanagedHubs: Record<string, UnmanagedHubPlacement[]>;
  topologyLayout: PersistedTopologyLayouts;
}

export interface SiteLocationProfile {
  id: string;
  name: string;
  category: SiteLocationCategory;
  memo?: string;
  knownSubnets: string[];
  knownLocalIps: string[];
  knownGatewayMac?: string;
  knownGatewayIp?: string;
  createdAt: number;
  updatedAt: number;
  lastVisitedAt: number;
  workspace: SiteWorkspaceBundle;
}

export interface SiteNetworkMatch {
  site: SiteLocationProfile;
  score: number;
  matchReason: 'gateway_mac' | 'local_ip' | 'subnet';
}

export interface NetworkEnvironmentChangeResult {
  changed: boolean;
  currentSubnet: string;
  currentLocalIp: string;
  currentGatewayMac?: string;
  matchedSite: SiteNetworkMatch | null;
  signature: string;
}

const VALID_CATEGORIES = new Set<SiteLocationCategory>([
  'office',
  'client',
  'branch',
  'home',
  'field',
]);

const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function stripDangerousKeysDeep<T>(value: unknown, depth = 0): T {
  if (depth > 16 || value === null || typeof value !== 'object') {
    return value as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousKeysDeep(item, depth + 1)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) continue;
    clean[key] = stripDangerousKeysDeep(val, depth + 1);
  }
  return clean as T;
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) continue;
    out += raw[i];
    if (out.length >= maxLen) break;
  }
  return out.trim();
}

export function normalizeSiteMac(mac?: string | null): string {
  if (!mac) return '';
  const cleaned = mac.trim().toUpperCase().replace(/-/g, ':');
  const hex = cleaned.replace(/[^A-F0-9]/g, '');
  if (hex.length !== 12 || hex === '000000000000' || hex === 'FFFFFFFFFFFF') {
    return '';
  }
  return hex.match(/.{2}/g)?.join(':') || '';
}

export function extractGatewayFingerprint(
  subnet: string,
  results: Record<string, ScanResult>,
  explicitGatewayIp?: string
): { gatewayIp?: string; gatewayMac?: string } {
  const normSubnet = normalizeSubnetBase(subnet);
  const candidateIps = [
    explicitGatewayIp,
    `${normSubnet}.1`,
    `${normSubnet}.254`,
    `${normSubnet}.253`,
  ].filter((ip): ip is string => Boolean(ip && ip.trim()));

  for (const ip of candidateIps) {
    const item = results[ip];
    if (item?.status === 'active') {
      const mac = normalizeSiteMac(item.device?.mac);
      if (mac) {
        return { gatewayIp: ip, gatewayMac: mac };
      }
    }
  }

  for (const item of Object.values(results)) {
    if (item?.status !== 'active' || !item.device) continue;
    if (!item.ip || !item.ip.startsWith(`${normSubnet}.`)) continue;
    const cat = (item.device.deviceCategory || '').toLowerCase();
    if (cat === 'router' || cat === 'gateway' || cat === 'firewall') {
      const mac = normalizeSiteMac(item.device.mac);
      if (mac) {
        return { gatewayIp: item.ip, gatewayMac: mac };
      }
    }
  }

  return {};
}

export function createBlankSiteWorkspace(
  baseConfig: Pick<NetworkConfig, 'subnet' | 'start' | 'end' | 'cidr' | 'timeout'>,
  iface?: InterfaceInfo | null
): SiteWorkspaceBundle {
  const subnet = normalizeSubnetBase(iface?.subnet || baseConfig.subnet || '192.168.0');
  const start = Math.max(0, Math.min(255, Number(baseConfig.start ?? 1)));
  const end = Math.max(start, Math.min(255, Number(baseConfig.end ?? 254)));
  const nextConfig: NetworkConfig = {
    subnet,
    start,
    end,
    cidr: undefined,
    timeout: Number(baseConfig.timeout || 1500),
  };
  const plan = parseCidrOrRange(nextConfig.cidr || nextConfig.subnet, nextConfig.start, nextConfig.end);
  const results: Record<string, ScanResult> = {};
  if (plan) {
    for (const ip of enumerateCidrIps(plan)) {
      results[ip] = { ip, status: 'idle' };
    }
  }
  const defaultProfile = buildDefaultProfileFromConfig(nextConfig, iface);
  return {
    config: nextConfig,
    results,
    hasStartedScan: false,
    activeSubnetId: defaultProfile.id,
    subnetProfiles: [defaultProfile],
    snapshots: [],
    baselineSnapshotId: null,
    aliases: {},
    trustedDevices: [],
    categoryOverrides: {},
    portLabels: {},
    unmanagedHubs: {},
    topologyLayout: {
      version: 1,
      positionsByLayoutKey: {},
      collapsedParentsByScope: {},
      collapsedClustersByScope: {},
      updatedAtByLayoutKey: {},
    },
  };
}

export interface LiveWorkspaceCaptureInput {
  config: NetworkConfig;
  results: Record<string, ScanResult>;
  hasStartedScan: boolean;
  activeSubnetId: string;
  subnetProfiles: SubnetProfile[];
  snapshots: ScanSnapshot[];
  baselineSnapshotId: string | null;
  aliases: Record<string, DeviceAlias>;
  trustedDevices: Set<string> | string[];
}

export function captureLiveSiteWorkspace(
  input: LiveWorkspaceCaptureInput,
  storageOptions?: { activeOnly?: boolean; stripHeavyMetadata?: boolean; minimalDevice?: boolean }
): SiteWorkspaceBundle {
  const trustedList = Array.isArray(input.trustedDevices)
    ? input.trustedDevices
    : Array.from(input.trustedDevices);

  return {
    config: { ...input.config },
    results: compactScanResultsForStorage(input.results, storageOptions),
    hasStartedScan: Boolean(input.hasStartedScan || hasScannedResultsData(input.results)),
    activeSubnetId: input.activeSubnetId || input.subnetProfiles[0]?.id || '',
    subnetProfiles: input.subnetProfiles.map((p) => ({ ...p })),
    snapshots: input.snapshots.slice(0, 12).map((snap) => ({
      ...snap,
      results: compactScanResultsForStorage(snap.results, {
        activeOnly: true,
        stripHeavyMetadata: true,
      }),
    })),
    baselineSnapshotId: input.baselineSnapshotId,
    aliases: { ...input.aliases },
    trustedDevices: Array.from(new Set(trustedList.filter((item) => typeof item === 'string' && item.trim()))),
    categoryOverrides: getStoredCategoryOverrides(),
    portLabels: loadPortLabels(),
    unmanagedHubs: loadAllUnmanagedHubPlacements(),
    topologyLayout: loadPersistedTopologyLayouts(),
  };
}

export function applySiteWorkspaceToStorage(
  workspace: SiteWorkspaceBundle,
  activeSiteId: string | null,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): SiteWorkspaceBundle {
  const nextConfig: NetworkConfig = {
    subnet: normalizeSubnetBase(workspace.config?.subnet || '192.168.0'),
    start: Math.max(0, Math.min(255, Number(workspace.config?.start ?? 1))),
    end: Math.max(0, Math.min(255, Number(workspace.config?.end ?? 254))),
    cidr: workspace.config?.cidr,
    timeout: Number(workspace.config?.timeout || 1500),
  };
  const restoredResults = restoreScanResultsForConfig(workspace.results, nextConfig);
  const profiles =
    Array.isArray(workspace.subnetProfiles) && workspace.subnetProfiles.length > 0
      ? workspace.subnetProfiles.map((p) => ({ ...p }))
      : [buildDefaultProfileFromConfig(nextConfig, null)];
  const activeSubnetId =
    workspace.activeSubnetId && profiles.some((p) => p.id === workspace.activeSubnetId)
      ? workspace.activeSubnetId
      : profiles[0]?.id || '';

  if (storage) {
    try {
      storage.setItem(ALIASES_STORAGE_KEY, JSON.stringify(workspace.aliases || {}));
    } catch {}
    try {
      const trustedArr = Array.from(new Set(workspace.trustedDevices || []));
      if (trustedArr.length > 0) {
        storage.setItem(TRUSTED_DEVICES_STORAGE_KEY, JSON.stringify(trustedArr));
        storage.setItem(KNOWN_DEVICES_STORAGE_KEY, JSON.stringify(trustedArr));
      } else {
        storage.removeItem(TRUSTED_DEVICES_STORAGE_KEY);
        storage.removeItem(KNOWN_DEVICES_STORAGE_KEY);
      }
    } catch {}
    try {
      if (Array.isArray(workspace.snapshots) && workspace.snapshots.length > 0) {
        storage.setItem(SNAPSHOTS_STORAGE_KEY, JSON.stringify(workspace.snapshots));
      } else {
        storage.removeItem(SNAPSHOTS_STORAGE_KEY);
      }
    } catch {}
    try {
      storage.setItem(
        CATEGORY_OVERRIDE_STORAGE_KEY,
        JSON.stringify(workspace.categoryOverrides || {})
      );
    } catch {}
    try {
      storage.setItem(
        UNMANAGED_HUB_STORAGE_KEY,
        JSON.stringify({ version: 1, byScope: workspace.unmanagedHubs || {} })
      );
    } catch {}
  }

  savePortLabels(workspace.portLabels || {});
  savePersistedTopologyLayouts(
    workspace.topologyLayout || {
      version: 1,
      positionsByLayoutKey: {},
      collapsedParentsByScope: {},
      collapsedClustersByScope: {},
      updatedAtByLayoutKey: {},
    }
  );
  saveSubnetProfiles(profiles);
  saveActiveSubnetProfileId(activeSubnetId);
  if (activeSiteId) {
    setActiveSiteLocationId(activeSiteId, storage);
  }

  const nextHasStarted = Boolean(workspace.hasStartedScan || hasScannedResultsData(restoredResults));
  persistScanSessionToLocalStorage(
    {
      updatedAtMs: Date.now(),
      config: nextConfig,
      results: restoredResults,
      searchTerm: '',
      filterMode: 'all',
      selectedIp: null,
      hasStartedScan: nextHasStarted,
      showSummary: false,
      elapsedTime: 0,
      lastScanDurationMs: 0,
      lastScanStartedAt: null,
      lastScanEndedAt: null,
      activeSubnetId,
    },
    storage
  );

  return {
    ...workspace,
    config: nextConfig,
    results: restoredResults,
    hasStartedScan: nextHasStarted,
    activeSubnetId,
    subnetProfiles: profiles,
  };
}

function sanitizeSiteWorkspace(raw: unknown): SiteWorkspaceBundle {
  const clean = stripDangerousKeysDeep<Partial<SiteWorkspaceBundle>>(raw || {});
  const fallbackCfg: NetworkConfig = {
    subnet: normalizeSubnetBase(clean?.config?.subnet || '192.168.0'),
    start: Math.max(0, Math.min(255, Number(clean?.config?.start ?? 1))),
    end: Math.max(0, Math.min(255, Number(clean?.config?.end ?? 254))),
    cidr: typeof clean?.config?.cidr === 'string' && clean.config.cidr.trim() ? clean.config.cidr.trim() : undefined,
    timeout: Math.max(100, Math.min(30000, Number(clean?.config?.timeout ?? 1500))),
  };
  if (fallbackCfg.end < fallbackCfg.start) {
    fallbackCfg.end = fallbackCfg.start;
  }

  const profiles =
    Array.isArray(clean?.subnetProfiles) && clean.subnetProfiles.length > 0
      ? clean.subnetProfiles.slice(0, 32).map((p) => ({
          ...p,
          id: cleanText(p?.id, 80) || `prof_${fallbackCfg.subnet.replace(/\./g, '_')}`,
          label: cleanText(p?.label, 64) || `${fallbackCfg.subnet}.0/24`,
          subnet: normalizeSubnetBase(p?.subnet || fallbackCfg.subnet),
          start: Math.max(0, Math.min(255, Number(p?.start ?? 1))),
          end: Math.max(0, Math.min(255, Number(p?.end ?? 254))),
          activeCount: Number(p?.activeCount ?? 0),
          realConflictCount: Number(p?.realConflictCount ?? 0),
          proxyArpCount: Number(p?.proxyArpCount ?? 0),
          intruderCount: Number(p?.intruderCount ?? 0),
        }))
      : [buildDefaultProfileFromConfig(fallbackCfg, null)];

  const rawAliases = clean?.aliases && typeof clean.aliases === 'object' ? clean.aliases : {};
  const aliases: Record<string, DeviceAlias> = {};
  for (const [k, v] of Object.entries(rawAliases)) {
    const key = cleanText(k, 64);
    if (!key || !v || typeof v !== 'object') continue;
    const nickname = cleanText((v as DeviceAlias).nickname, 80);
    const notes = cleanText((v as DeviceAlias).notes, 400);
    if (!nickname && !notes) continue;
    aliases[key] = {
      ip: cleanText((v as DeviceAlias).ip, 64) || undefined,
      mac: cleanText((v as DeviceAlias).mac, 64),
      nickname,
      notes,
      updatedAt: cleanText((v as DeviceAlias).updatedAt, 64) || new Date().toISOString(),
    };
  }

  const trustedDevices = Array.isArray(clean?.trustedDevices)
    ? Array.from(
        new Set(
          clean.trustedDevices
            .map((item) => cleanText(item, 64))
            .filter(Boolean)
        )
      )
    : [];

  const snapshots = Array.isArray(clean?.snapshots)
    ? clean.snapshots
        .filter((s) => s && typeof s === 'object' && typeof s.id === 'string' && s.results && typeof s.results === 'object')
        .slice(0, 12)
        .map((s) => ({
          ...s,
          id: cleanText(s.id, 80),
          label: cleanText(s.label, 80) || 'Snapshot',
          subnet: normalizeSubnetBase(s.subnet || fallbackCfg.subnet),
          results: compactScanResultsForStorage(s.results),
        }))
    : [];

  const results = compactScanResultsForStorage(
    clean?.results && typeof clean.results === 'object' ? clean.results : {}
  );

  return {
    config: fallbackCfg,
    results,
    hasStartedScan: Boolean(clean?.hasStartedScan || hasScannedResultsData(results)),
    activeSubnetId:
      typeof clean?.activeSubnetId === 'string' &&
      profiles.some((p) => p.id === clean.activeSubnetId)
        ? clean.activeSubnetId
        : profiles[0]?.id || '',
    subnetProfiles: profiles,
    snapshots,
    baselineSnapshotId:
      typeof clean?.baselineSnapshotId === 'string' &&
      snapshots.some((s) => s.id === clean.baselineSnapshotId)
        ? clean.baselineSnapshotId
        : null,
    aliases,
    trustedDevices,
    categoryOverrides:
      clean?.categoryOverrides && typeof clean.categoryOverrides === 'object'
        ? (clean.categoryOverrides as DeviceCategoryOverrideMap)
        : {},
    portLabels:
      clean?.portLabels && typeof clean.portLabels === 'object'
        ? (clean.portLabels as PortLabelMap)
        : {},
    unmanagedHubs:
      clean?.unmanagedHubs && typeof clean.unmanagedHubs === 'object'
        ? (clean.unmanagedHubs as Record<string, UnmanagedHubPlacement[]>)
        : {},
    topologyLayout:
      clean?.topologyLayout && typeof clean.topologyLayout === 'object'
        ? (clean.topologyLayout as PersistedTopologyLayouts)
        : {
            version: 1,
            positionsByLayoutKey: {},
            collapsedParentsByScope: {},
            collapsedClustersByScope: {},
            updatedAtByLayoutKey: {},
          },
  };
}

export function sanitizeSiteLocationProfile(raw: unknown): SiteLocationProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const clean = stripDangerousKeysDeep<Partial<SiteLocationProfile>>(raw);
  const id = cleanText(clean.id, 80);
  const name = cleanText(clean.name, 80);
  if (!id || !name) return null;

  const category: SiteLocationCategory = VALID_CATEGORIES.has(clean.category as SiteLocationCategory)
    ? (clean.category as SiteLocationCategory)
    : 'office';

  const workspace = sanitizeSiteWorkspace(clean.workspace);
  const rawSubnets = Array.isArray(clean.knownSubnets)
    ? clean.knownSubnets.map((s) => normalizeSubnetBase(String(s || ''))).filter(Boolean)
    : [];
  const knownSubnets = Array.from(
    new Set([...rawSubnets, normalizeSubnetBase(workspace.config.subnet)])
  ).slice(0, 12);

  const knownLocalIps = Array.isArray(clean.knownLocalIps)
    ? Array.from(
        new Set(clean.knownLocalIps.map((ip) => cleanText(ip, 48)).filter(Boolean))
      ).slice(0, 12)
    : [];

  const now = Date.now();
  const createdAt =
    typeof clean.createdAt === 'number' && Number.isFinite(clean.createdAt) && clean.createdAt > 0
      ? clean.createdAt
      : now;
  const updatedAt =
    typeof clean.updatedAt === 'number' && Number.isFinite(clean.updatedAt) && clean.updatedAt > 0
      ? clean.updatedAt
      : now;
  const lastVisitedAt =
    typeof clean.lastVisitedAt === 'number' &&
    Number.isFinite(clean.lastVisitedAt) &&
    clean.lastVisitedAt > 0
      ? clean.lastVisitedAt
      : updatedAt;

  return {
    id,
    name,
    category,
    memo: cleanText(clean.memo, 240) || undefined,
    knownSubnets,
    knownLocalIps,
    knownGatewayMac: normalizeSiteMac(clean.knownGatewayMac) || undefined,
    knownGatewayIp: cleanText(clean.knownGatewayIp, 48) || undefined,
    createdAt,
    updatedAt,
    lastVisitedAt,
    workspace,
  };
}

export function loadSiteLocations(
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): SiteLocationProfile[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(SITE_LOCATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => sanitizeSiteLocationProfile(item))
      .filter((item): item is SiteLocationProfile => Boolean(item))
      .slice(0, MAX_SAVED_SITES);
  } catch {
    return [];
  }
}

export function saveSiteLocations(
  sites: SiteLocationProfile[],
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): boolean {
  if (!storage) return false;
  const sanitized = sites
    .map((item) => sanitizeSiteLocationProfile(item))
    .filter((item): item is SiteLocationProfile => Boolean(item))
    .sort((a, b) => b.lastVisitedAt - a.lastVisitedAt)
    .slice(0, MAX_SAVED_SITES);

  const compactionAttempts: Array<{
    activeOnly?: boolean;
    stripHeavyMetadata?: boolean;
    minimalDevice?: boolean;
  } | null> = [
    null,
    { activeOnly: true },
    { activeOnly: true, stripHeavyMetadata: true },
    { activeOnly: true, minimalDevice: true },
  ];

  for (const opts of compactionAttempts) {
    try {
      const payload = opts
        ? sanitized.map((s) => ({
            ...s,
            workspace: {
              ...s.workspace,
              results: compactScanResultsForStorage(s.workspace.results, opts),
              snapshots: s.workspace.snapshots.slice(0, opts.minimalDevice ? 2 : 6),
            },
          }))
        : sanitized;
      storage.setItem(SITE_LOCATIONS_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch {
      // retry with smaller payload
    }
  }
  return false;
}

export function getActiveSiteLocationId(
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): string | null {
  if (!storage) return null;
  try {
    const val = storage.getItem(ACTIVE_SITE_LOCATION_STORAGE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setActiveSiteLocationId(
  siteId: string | null,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    if (siteId && siteId.trim()) {
      storage.setItem(ACTIVE_SITE_LOCATION_STORAGE_KEY, siteId.trim());
    } else {
      storage.removeItem(ACTIVE_SITE_LOCATION_STORAGE_KEY);
    }
  } catch {}
}

export function buildSiteLocationProfile(params: {
  id?: string;
  name: string;
  category: SiteLocationCategory;
  memo?: string;
  localIpInfo?: LocalIpState | null;
  explicitGatewayIp?: string;
  workspace: SiteWorkspaceBundle;
  existing?: SiteLocationProfile | null;
}): SiteLocationProfile {
  const now = Date.now();
  const baseSubnet = normalizeSubnetBase(
    params.localIpInfo && !params.localIpInfo.isSyntheticFallback && params.localIpInfo.subnet
      ? params.localIpInfo.subnet
      : params.workspace.config.subnet
  );
  const gwInfo = extractGatewayFingerprint(
    params.workspace.config.subnet,
    params.workspace.results,
    params.explicitGatewayIp
  );

  const knownSubnets = Array.from(
    new Set([
      ...(params.existing?.knownSubnets || []),
      normalizeSubnetBase(params.workspace.config.subnet),
      baseSubnet,
    ])
  ).slice(0, 12);

  const localIpCandidate =
    params.localIpInfo && !params.localIpInfo.isSyntheticFallback ? params.localIpInfo.ip : '';
  const knownLocalIps = Array.from(
    new Set([...(params.existing?.knownLocalIps || []), ...(localIpCandidate ? [localIpCandidate] : [])])
  ).slice(0, 12);

  return {
    id:
      params.id ||
      params.existing?.id ||
      `site_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name: cleanText(params.name, 80) || `${baseSubnet}.0/24`,
    category: params.category,
    memo: cleanText(params.memo, 240) || undefined,
    knownSubnets,
    knownLocalIps,
    knownGatewayMac: gwInfo.gatewayMac || params.existing?.knownGatewayMac,
    knownGatewayIp: gwInfo.gatewayIp || params.existing?.knownGatewayIp,
    createdAt: params.existing?.createdAt || now,
    updatedAt: now,
    lastVisitedAt: now,
    workspace: params.workspace,
  };
}

export function findBestMatchingSiteLocation(
  sites: SiteLocationProfile[],
  params: {
    currentSubnet: string;
    currentLocalIp?: string;
    currentGatewayMac?: string;
    excludeSiteId?: string | null;
  }
): SiteNetworkMatch | null {
  const normSubnet = normalizeSubnetBase(params.currentSubnet);
  const normGwMac = normalizeSiteMac(params.currentGatewayMac);
  const normLocalIp = (params.currentLocalIp || '').trim();

  let best: SiteNetworkMatch | null = null;

  for (const site of sites) {
    if (params.excludeSiteId && site.id === params.excludeSiteId) continue;

    const siteGwMac = normalizeSiteMac(site.knownGatewayMac);
    const hasMacMatch = Boolean(normGwMac && siteGwMac && normGwMac === siteGwMac);

    // Critical disambiguation: when we know BOTH routers' MAC addresses and they differ,
    // do NOT falsely match two distinct 192.168.1.0/24 sites just because they share RFC1918 numbering.
    if (normGwMac && siteGwMac && !hasMacMatch) {
      continue;
    }

    const hasSubnetMatch =
      site.knownSubnets.some((s) => normalizeSubnetBase(s) === normSubnet) ||
      normalizeSubnetBase(site.workspace.config.subnet) === normSubnet;
    const hasIpMatch = Boolean(normLocalIp && site.knownLocalIps.includes(normLocalIp));

    if (!hasMacMatch && !hasSubnetMatch && !hasIpMatch) {
      continue;
    }

    let score = 0;
    let matchReason: SiteNetworkMatch['matchReason'] = 'subnet';

    if (hasMacMatch) {
      score += 100;
      matchReason = 'gateway_mac';
    }
    if (hasSubnetMatch) {
      score += 30;
    }
    if (hasIpMatch) {
      score += 20;
      if (!hasMacMatch) {
        matchReason = 'local_ip';
      }
    }

    if (
      !best ||
      score > best.score ||
      (score === best.score && site.lastVisitedAt > best.site.lastVisitedAt)
    ) {
      best = { site, score, matchReason };
    }
  }

  return best;
}

export function detectNetworkEnvironmentChange(params: {
  localIpInfo: LocalIpState | null;
  config: NetworkConfig;
  results: Record<string, ScanResult>;
  sites: SiteLocationProfile[];
  activeSiteId: string | null;
  explicitGatewayIp?: string;
  dismissedSignature?: string | null;
}): NetworkEnvironmentChangeResult {
  const localInfo = params.localIpInfo;
  if (
    !localInfo ||
    localInfo.isSyntheticFallback ||
    !localInfo.ip ||
    localInfo.ip.startsWith('127.') ||
    localInfo.ip.startsWith('169.254.')
  ) {
    return {
      changed: false,
      currentSubnet: normalizeSubnetBase(params.config.subnet),
      currentLocalIp: '',
      matchedSite: null,
      signature: '',
    };
  }

  const currentSubnet = normalizeSubnetBase(localInfo.subnet || localInfo.ip);
  const configSubnet = normalizeSubnetBase(params.config.subnet);
  const { gatewayMac: observedGatewayMac } = extractGatewayFingerprint(
    currentSubnet,
    params.results,
    currentSubnet === configSubnet ? params.explicitGatewayIp : undefined
  );

  const activeSite = params.activeSiteId
    ? params.sites.find((s) => s.id === params.activeSiteId) || null
    : null;
  const activeSiteGwMac = normalizeSiteMac(activeSite?.knownGatewayMac);

  let isSameCidrBlock = currentSubnet === configSubnet;
  if (!isSameCidrBlock && params.config.cidr) {
    const plan = parseCidrOrRange(params.config.cidr, params.config.start, params.config.end);
    if (plan) {
      isSameCidrBlock = plan.blocks.some((b) => b.subnet === currentSubnet);
    }
  }

  const gatewayMacShiftedOnActiveSite = Boolean(
    activeSite &&
      activeSiteGwMac &&
      observedGatewayMac &&
      activeSiteGwMac !== observedGatewayMac
  );

  const matchedSite = findBestMatchingSiteLocation(params.sites, {
    currentSubnet,
    currentLocalIp: localInfo.ip,
    currentGatewayMac: observedGatewayMac,
    excludeSiteId: !isSameCidrBlock || gatewayMacShiftedOnActiveSite ? params.activeSiteId : undefined,
  });

  // If the current workspace matches another saved site better (e.g., overlapping 192.168.1.0/24
  // or user opened at a site whose profile was already saved while activeSiteId is unset/different):
  const switchedToDifferentKnownSite = Boolean(
    matchedSite &&
      (!params.activeSiteId || matchedSite.site.id !== params.activeSiteId) &&
      (matchedSite.matchReason === 'gateway_mac' || !isSameCidrBlock || !hasScannedResultsData(params.results))
  );

  const changed = Boolean(!isSameCidrBlock || gatewayMacShiftedOnActiveSite || switchedToDifferentKnownSite);
  const signature = `${currentSubnet}|${localInfo.ip}|${observedGatewayMac || ''}|${matchedSite?.site.id || ''}`;

  if (!changed || (params.dismissedSignature && params.dismissedSignature === signature)) {
    return {
      changed: false,
      currentSubnet,
      currentLocalIp: localInfo.ip,
      currentGatewayMac: observedGatewayMac || undefined,
      matchedSite,
      signature,
    };
  }

  return {
    changed: true,
    currentSubnet,
    currentLocalIp: localInfo.ip,
    currentGatewayMac: observedGatewayMac || undefined,
    matchedSite,
    signature,
  };
}

export function syncConfigToCurrentNetwork(
  prevConfig: NetworkConfig,
  localIpInfo: LocalIpState | null,
  iface?: InterfaceInfo | null
): NetworkConfig {
  const rawSubnet = iface?.subnet || localIpInfo?.subnet || localIpInfo?.ip || prevConfig.subnet;
  const nextSubnet = normalizeSubnetBase(rawSubnet);
  let nextCidr: string | undefined;

  if (iface?.cidr && iface.cidr.includes('/')) {
    const plan = parseCidrOrRange(iface.cidr, 1, 254);
    if (plan && plan.prefixLen !== 24 && plan.prefixLen >= 16 && plan.prefixLen <= 30) {
      nextCidr = plan.normalizedCidr;
    }
  }

  return {
    ...prevConfig,
    subnet: nextSubnet,
    start: 1,
    end: 254,
    cidr: nextCidr,
  };
}

export interface SiteExportEnvelope {
  schema: 'grid-ip-scanner2-site-bundle';
  schemaVersion: number;
  exportedAt: string;
  sites: SiteLocationProfile[];
}

export function exportSitesBundleJson(
  sites: SiteLocationProfile[],
  targetSiteId?: string
): string {
  const filtered = targetSiteId
    ? sites.filter((s) => s.id === targetSiteId)
    : sites;
  const envelope: SiteExportEnvelope = {
    schema: 'grid-ip-scanner2-site-bundle',
    schemaVersion: BUNDLE_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    sites: filtered.map((s) => ({
      ...s,
      workspace: {
        ...s.workspace,
        results: compactScanResultsForStorage(s.workspace.results),
      },
    })),
  };
  return JSON.stringify(envelope, null, 2);
}

export function parseAndValidateSitesBundleJson(rawJson: string): {
  sites: SiteLocationProfile[];
  warnings: string[];
} {
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    throw new Error('파일 내용이 비어 있습니다.');
  }
  if (rawJson.length > MAX_SITE_IMPORT_BYTES) {
    throw new Error('가져올 파일 크기가 허용 한도(8MB)를 초과했습니다.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('올바른 JSON 형식의 장소 백업 파일이 아닙니다.');
  }

  const cleaned = stripDangerousKeysDeep<Record<string, unknown>>(parsed);
  if (!cleaned || typeof cleaned !== 'object' || Array.isArray(cleaned)) {
    throw new Error('유효한 장소 번들 객체가 아닙니다.');
  }

  let rawSites: unknown[] = [];
  if (
    cleaned.schema === 'grid-ip-scanner2-site-bundle' &&
    Array.isArray(cleaned.sites)
  ) {
    rawSites = cleaned.sites;
  } else if (typeof cleaned.id === 'string' && typeof cleaned.name === 'string' && cleaned.workspace) {
    rawSites = [cleaned];
  } else {
    throw new Error('Grid IP Scanner2 장소 백업 스키마와 일치하지 않습니다.');
  }

  const warnings: string[] = [];
  const validSites: SiteLocationProfile[] = [];
  for (const item of rawSites.slice(0, MAX_SAVED_SITES)) {
    const sanitized = sanitizeSiteLocationProfile(item);
    if (sanitized) {
      validSites.push(sanitized);
    } else {
      warnings.push('유효하지 않은 장소 항목 1건을 건너뛰었습니다.');
    }
  }

  if (validSites.length === 0) {
    throw new Error('가져올 수 있는 유효한 장소 프로파일이 없습니다.');
  }

  return { sites: validSites, warnings };
}
