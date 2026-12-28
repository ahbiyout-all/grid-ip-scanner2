import { ScanResult } from '../types';
import { classifyDeviceHybrid, DeviceCategoryId } from './ouiClassifier';
import {
  ClassificationRule,
  findMatchingClassificationRule,
  getStoredClassificationRules,
} from './classificationRulesStore';

export type DeviceCategoryFilterId =
  | 'all'
  | 'switch'
  | 'router'
  | 'printer'
  | 'copier'
  | 'fax'
  | 'hvac'
  | 'power'
  | 'plc'
  | 'tv'
  | 'cctv'
  | 'nas'
  | 'iot'
  | 'windows'
  | 'macos'
  | 'linux'
  | 'mobile'
  | 'vm'
  | 'media'
  | 'console'
  | 'generic';

export type ConcreteDeviceCategoryFilterId = Exclude<DeviceCategoryFilterId, 'all'>;

export interface DeviceCategoryMeta {
  id: ConcreteDeviceCategoryFilterId;
  group: 'network' | 'office' | 'facility' | 'endpoint';
  labelKo: string;
  labelEn: string;
  shortKo: string;
  shortEn: string;
  /** Highlighted in the summary card strip even when count is 0 so operators see key facility/office/network buckets at a glance */
  pinnedInSummary?: boolean;
  tone: 'cyan' | 'indigo' | 'blue' | 'violet' | 'purple' | 'teal' | 'amber' | 'orange' | 'emerald' | 'rose' | 'sky' | 'slate';
}

export const DEVICE_CATEGORY_METADATA: DeviceCategoryMeta[] = [
  {
    id: 'switch',
    group: 'network',
    labelKo: '스위칭 허브',
    labelEn: 'Switching Hub',
    shortKo: '스위치',
    shortEn: 'Switch',
    pinnedInSummary: true,
    tone: 'cyan',
  },
  {
    id: 'router',
    group: 'network',
    labelKo: '공유기 / GW / AP',
    labelEn: 'Router / GW / AP',
    shortKo: '공유기/AP',
    shortEn: 'Router/AP',
    pinnedInSummary: true,
    tone: 'indigo',
  },
  {
    id: 'printer',
    group: 'office',
    labelKo: '네트워크 프린터',
    labelEn: 'Network Printer',
    shortKo: '프린터',
    shortEn: 'Printer',
    pinnedInSummary: true,
    tone: 'blue',
  },
  {
    id: 'copier',
    group: 'office',
    labelKo: '복사기 / 복합기',
    labelEn: 'Copier / MFP',
    shortKo: '복사기',
    shortEn: 'Copier',
    pinnedInSummary: true,
    tone: 'violet',
  },
  {
    id: 'fax',
    group: 'office',
    labelKo: '팩스 장비',
    labelEn: 'Fax Device',
    shortKo: '팩스',
    shortEn: 'Fax',
    pinnedInSummary: true,
    tone: 'purple',
  },
  {
    id: 'hvac',
    group: 'facility',
    labelKo: '에어컨 / 공조 (HVAC)',
    labelEn: 'HVAC / A/C',
    shortKo: '에어컨/공조',
    shortEn: 'HVAC',
    pinnedInSummary: true,
    tone: 'teal',
  },
  {
    id: 'power',
    group: 'facility',
    labelKo: '전력제어 / UPS / PDU',
    labelEn: 'Power / UPS / PDU',
    shortKo: '전력제어',
    shortEn: 'Power',
    pinnedInSummary: true,
    tone: 'amber',
  },
  {
    id: 'plc',
    group: 'facility',
    labelKo: '산업제어 / PLC / BMS',
    labelEn: 'PLC / BMS',
    shortKo: 'PLC/제어',
    shortEn: 'PLC',
    pinnedInSummary: true,
    tone: 'orange',
  },
  {
    id: 'tv',
    group: 'facility',
    labelKo: 'TV / 사이니지',
    labelEn: 'TV / Signage',
    shortKo: 'TV',
    shortEn: 'TV',
    pinnedInSummary: true,
    tone: 'rose',
  },
  {
    id: 'cctv',
    group: 'facility',
    labelKo: 'IP 카메라 / CCTV',
    labelEn: 'IP Camera / CCTV',
    shortKo: 'CCTV',
    shortEn: 'CCTV',
    tone: 'rose',
  },
  {
    id: 'nas',
    group: 'network',
    labelKo: 'NAS 스토리지',
    labelEn: 'NAS Storage',
    shortKo: 'NAS',
    shortEn: 'NAS',
    tone: 'emerald',
  },
  {
    id: 'iot',
    group: 'facility',
    labelKo: 'IoT / 센서',
    labelEn: 'IoT / Sensor',
    shortKo: 'IoT',
    shortEn: 'IoT',
    tone: 'emerald',
  },
  {
    id: 'windows',
    group: 'endpoint',
    labelKo: 'Windows PC',
    labelEn: 'Windows PC',
    shortKo: 'Windows',
    shortEn: 'Windows',
    tone: 'sky',
  },
  {
    id: 'macos',
    group: 'endpoint',
    labelKo: 'Mac (macOS)',
    labelEn: 'Mac (macOS)',
    shortKo: 'macOS',
    shortEn: 'macOS',
    tone: 'slate',
  },
  {
    id: 'linux',
    group: 'endpoint',
    labelKo: '리눅스 / 서버',
    labelEn: 'Linux / Server',
    shortKo: 'Linux',
    shortEn: 'Linux',
    tone: 'emerald',
  },
  {
    id: 'mobile',
    group: 'endpoint',
    labelKo: '모바일 단말',
    labelEn: 'Mobile Device',
    shortKo: '모바일',
    shortEn: 'Mobile',
    tone: 'sky',
  },
  {
    id: 'vm',
    group: 'endpoint',
    labelKo: '가상머신 / 컨테이너',
    labelEn: 'VM / Container',
    shortKo: 'VM',
    shortEn: 'VM',
    tone: 'indigo',
  },
  {
    id: 'media',
    group: 'endpoint',
    labelKo: '미디어 / 오디오',
    labelEn: 'Media / Audio',
    shortKo: '미디어',
    shortEn: 'Media',
    tone: 'purple',
  },
  {
    id: 'console',
    group: 'endpoint',
    labelKo: '게임 콘솔',
    labelEn: 'Game Console',
    shortKo: '콘솔',
    shortEn: 'Console',
    tone: 'violet',
  },
  {
    id: 'generic',
    group: 'endpoint',
    labelKo: '기타 노드',
    labelEn: 'Generic Node',
    shortKo: '기타',
    shortEn: 'Other',
    tone: 'slate',
  },
];

const CATEGORY_META_MAP = new Map<ConcreteDeviceCategoryFilterId, DeviceCategoryMeta>(
  DEVICE_CATEGORY_METADATA.map((item) => [item.id, item])
);

export function getDeviceCategoryMeta(id: ConcreteDeviceCategoryFilterId): DeviceCategoryMeta {
  return CATEGORY_META_MAP.get(id) || CATEGORY_META_MAP.get('generic')!;
}

export function isValidConcreteCategoryId(raw?: string | null): raw is ConcreteDeviceCategoryFilterId {
  return Boolean(raw && CATEGORY_META_MAP.has(raw as ConcreteDeviceCategoryFilterId));
}

export function normalizeDeviceCategoryToFilterId(raw?: string | DeviceCategoryId | null): ConcreteDeviceCategoryFilterId {
  if (!raw) return 'generic';
  if (raw === 'apple_mobile' || raw === 'android') return 'mobile';
  if (CATEGORY_META_MAP.has(raw as ConcreteDeviceCategoryFilterId)) {
    return raw as ConcreteDeviceCategoryFilterId;
  }
  return 'generic';
}

function normalizeOverrideLookupKey(mac?: string, ip?: string): string {
  if (mac && mac.trim() && mac.trim().toLowerCase() !== 'unknown') {
    return mac.trim().toUpperCase().replace(/[:-]/g, ':');
  }
  if (ip && ip.trim()) {
    return `IP:${ip.trim()}`;
  }
  return '';
}

export function lookupDeviceCategoryOverride(
  overrides: Record<string, ConcreteDeviceCategoryFilterId> | undefined,
  mac?: string,
  ip?: string
): ConcreteDeviceCategoryFilterId | undefined {
  if (!overrides) return undefined;
  const key = normalizeOverrideLookupKey(mac, ip);
  if (key && isValidConcreteCategoryId(overrides[key])) {
    return overrides[key];
  }
  if (ip && ip.trim()) {
    const ipKey = `IP:${ip.trim()}`;
    if (isValidConcreteCategoryId(overrides[ipKey])) {
      return overrides[ipKey];
    }
  }
  return undefined;
}

export interface EffectiveCategoryInfo {
  rawCategory: DeviceCategoryId;
  filterCategory: ConcreteDeviceCategoryFilterId;
  autoCategory?: ConcreteDeviceCategoryFilterId;
  isManualOverride?: boolean;
  matchedRuleId?: string;
  matchedRuleName?: string;
  label: string;
  shortLabel: string;
  model?: string;
}

export function resolveEffectiveDeviceCategory(
  ip: string,
  result: ScanResult | undefined,
  lang: 'ko' | 'en' = 'ko',
  localeStrings?: any,
  categoryOverrides?: Record<string, ConcreteDeviceCategoryFilterId>,
  customRules?: ClassificationRule[]
): EffectiveCategoryInfo {
  const dev = result?.device;
  const manualOverride = lookupDeviceCategoryOverride(categoryOverrides, dev?.mac, ip);
  if (!dev) {
    const chosenId = manualOverride || 'generic';
    const meta = getDeviceCategoryMeta(chosenId);
    return {
      rawCategory: chosenId === 'mobile' ? 'android' : chosenId,
      filterCategory: chosenId,
      autoCategory: 'generic',
      isManualOverride: Boolean(manualOverride),
      label: lang === 'ko' ? meta.labelKo : meta.labelEn,
      shortLabel: lang === 'ko' ? meta.shortKo : meta.shortEn,
    };
  }

  const hybrid = classifyDeviceHybrid(dev.vendor || '', dev.openPorts || [], localeStrings, {
    ip,
    hostname: dev.hostname,
    mdns: dev.mdns,
    mdnsServices: dev.mdnsServices,
    webTitle: dev.webTitle,
    httpHeaders: dev.httpHeaders,
    tlsCertInfo: dev.tlsCertInfo,
    upnp: dev.upnp,
    upnpDeviceType: dev.upnpDeviceType,
    wsdInfo: dev.wsdInfo,
    smbOsInfo: dev.smbOsInfo,
    sshBanner: dev.sshBanner,
    lldpCapabilities: dev.lldpCapabilities,
    ttl: dev.ttl,
    snmp: dev.snmp,
    udp161Open: dev.udp161Open,
    snmpSysDescr: dev.snmpSysDescr,
    snmpSysObjectId: dev.snmpSysObjectId,
    mac: dev.mac,
    realVendor: dev.realVendor,
    chipsetVendor: dev.chipsetVendor,
    vendorSource: dev.vendorSource,
    ouiBlockType: dev.ouiBlockType,
    ouiPrefix: dev.ouiPrefix,
    isRandomizedMac: dev.isRandomizedMac,
    lang,
  });

  // Prefer fresh granular hybrid classification; if hybrid returned generic but device has a specific stored category, preserve it
  const storedRaw = dev.deviceCategory as DeviceCategoryId | undefined;
  const resolvedAutoRaw: DeviceCategoryId =
    hybrid.deviceCategory && hybrid.deviceCategory !== 'generic'
      ? hybrid.deviceCategory
      : storedRaw && storedRaw !== 'generic'
      ? storedRaw
      : hybrid.deviceCategory || 'generic';

  const autoFilterCategory = normalizeDeviceCategoryToFilterId(resolvedAutoRaw);
  const rulesToCheck = customRules ?? getStoredClassificationRules();
  const matchedRule = !manualOverride ? findMatchingClassificationRule(rulesToCheck, dev) : undefined;
  const filterCategory = manualOverride || matchedRule?.category || autoFilterCategory;
  const rawCategory: DeviceCategoryId =
    manualOverride || matchedRule
      ? filterCategory === 'mobile'
        ? resolvedAutoRaw === 'apple_mobile' || resolvedAutoRaw === 'android'
          ? resolvedAutoRaw
          : 'android'
        : filterCategory
      : resolvedAutoRaw;
  const meta = getDeviceCategoryMeta(filterCategory);

  return {
    rawCategory,
    filterCategory,
    autoCategory: autoFilterCategory,
    isManualOverride: Boolean(manualOverride),
    matchedRuleId: matchedRule?.id,
    matchedRuleName: matchedRule?.name,
    label: lang === 'ko' ? meta.labelKo : meta.labelEn,
    shortLabel: lang === 'ko' ? meta.shortKo : meta.shortEn,
    model: dev.deviceModel || hybrid.model,
  };
}

export function doesResultMatchCategoryFilter(
  ip: string,
  result: ScanResult | undefined,
  filter: DeviceCategoryFilterId,
  lang: 'ko' | 'en' = 'ko',
  localeStrings?: any,
  categoryOverrides?: Record<string, ConcreteDeviceCategoryFilterId>,
  customRules?: ClassificationRule[]
): boolean {
  if (filter === 'all') return true;
  if (!result || result.status !== 'active' || !result.device) return false;
  const resolved = resolveEffectiveDeviceCategory(ip, result, lang, localeStrings, categoryOverrides, customRules);
  return resolved.filterCategory === filter;
}

export interface DeviceCategoryCountEntry extends DeviceCategoryMeta {
  count: number;
  sharePct: string;
}

export interface DeviceCategorySummaryStats {
  totalActive: number;
  byCategory: Record<ConcreteDeviceCategoryFilterId, number>;
  items: DeviceCategoryCountEntry[];
  detectedCategoriesCount: number;
}

export function computeDeviceCategoryStats(
  ips: string[],
  results: Record<string, ScanResult>,
  lang: 'ko' | 'en' = 'ko',
  localeStrings?: any,
  categoryOverrides?: Record<string, ConcreteDeviceCategoryFilterId>,
  customRules?: ClassificationRule[]
): DeviceCategorySummaryStats {
  const counts = {} as Record<ConcreteDeviceCategoryFilterId, number>;
  for (const meta of DEVICE_CATEGORY_METADATA) {
    counts[meta.id] = 0;
  }

  let totalActive = 0;
  for (const ip of ips) {
    const res = results[ip];
    if (!res || res.status !== 'active' || !res.device) continue;
    totalActive += 1;
    const resolved = resolveEffectiveDeviceCategory(ip, res, lang, localeStrings, categoryOverrides, customRules);
    counts[resolved.filterCategory] = (counts[resolved.filterCategory] || 0) + 1;
  }

  let detectedCategoriesCount = 0;
  const items: DeviceCategoryCountEntry[] = DEVICE_CATEGORY_METADATA.map((meta) => {
    const count = counts[meta.id] || 0;
    if (count > 0) detectedCategoriesCount += 1;
    const sharePct = totalActive > 0 ? ((count / totalActive) * 100).toFixed(1) : '0.0';
    return {
      ...meta,
      count,
      sharePct,
    };
  });

  return {
    totalActive,
    byCategory: counts,
    items,
    detectedCategoriesCount,
  };
}

export function getCategoryPillThemeClasses(
  tone: DeviceCategoryMeta['tone'],
  selected: boolean,
  theme: 'dark' | 'gray' | 'white' | 'beige'
): string {
  const isLight = theme === 'white' || theme === 'beige';
  if (selected) {
    switch (tone) {
      case 'cyan':
        return 'bg-cyan-600 border-cyan-500 text-white shadow-sm';
      case 'indigo':
        return 'bg-indigo-600 border-indigo-500 text-white shadow-sm';
      case 'blue':
        return 'bg-blue-600 border-blue-500 text-white shadow-sm';
      case 'violet':
        return 'bg-violet-600 border-violet-500 text-white shadow-sm';
      case 'purple':
        return 'bg-purple-600 border-purple-500 text-white shadow-sm';
      case 'teal':
        return 'bg-teal-600 border-teal-500 text-white shadow-sm';
      case 'amber':
        return 'bg-amber-600 border-amber-500 text-white shadow-sm';
      case 'orange':
        return 'bg-orange-600 border-orange-500 text-white shadow-sm';
      case 'emerald':
        return 'bg-emerald-600 border-emerald-500 text-white shadow-sm';
      case 'rose':
        return 'bg-rose-600 border-rose-500 text-white shadow-sm';
      case 'sky':
        return 'bg-sky-600 border-sky-500 text-white shadow-sm';
      default:
        return 'bg-slate-600 border-slate-500 text-white shadow-sm';
    }
  }

  if (isLight) {
    const lightBase = theme === 'beige' ? 'hover:bg-[#f2e7d5]' : 'hover:bg-slate-100';
    switch (tone) {
      case 'cyan':
        return `bg-cyan-50 border-cyan-300 text-cyan-900 ${lightBase}`;
      case 'indigo':
        return `bg-indigo-50 border-indigo-300 text-indigo-900 ${lightBase}`;
      case 'blue':
        return `bg-blue-50 border-blue-300 text-blue-900 ${lightBase}`;
      case 'violet':
        return `bg-violet-50 border-violet-300 text-violet-900 ${lightBase}`;
      case 'purple':
        return `bg-purple-50 border-purple-300 text-purple-900 ${lightBase}`;
      case 'teal':
        return `bg-teal-50 border-teal-300 text-teal-900 ${lightBase}`;
      case 'amber':
        return `bg-amber-50 border-amber-300 text-amber-900 ${lightBase}`;
      case 'orange':
        return `bg-orange-50 border-orange-300 text-orange-900 ${lightBase}`;
      case 'emerald':
        return `bg-emerald-50 border-emerald-300 text-emerald-900 ${lightBase}`;
      case 'rose':
        return `bg-rose-50 border-rose-300 text-rose-900 ${lightBase}`;
      case 'sky':
        return `bg-sky-50 border-sky-300 text-sky-900 ${lightBase}`;
      default:
        return theme === 'beige'
          ? 'bg-[#fcf8f2] border-[#dcc7a1] text-[#4a341e] hover:bg-[#f2e7d5]'
          : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100';
    }
  }

  switch (tone) {
    case 'cyan':
      return 'bg-cyan-500/10 border-cyan-500/35 text-cyan-300 hover:bg-cyan-500/20';
    case 'indigo':
      return 'bg-indigo-500/10 border-indigo-500/35 text-indigo-300 hover:bg-indigo-500/20';
    case 'blue':
      return 'bg-blue-500/10 border-blue-500/35 text-blue-300 hover:bg-blue-500/20';
    case 'violet':
      return 'bg-violet-500/10 border-violet-500/35 text-violet-300 hover:bg-violet-500/20';
    case 'purple':
      return 'bg-purple-500/10 border-purple-500/35 text-purple-300 hover:bg-purple-500/20';
    case 'teal':
      return 'bg-teal-500/10 border-teal-500/35 text-teal-300 hover:bg-teal-500/20';
    case 'amber':
      return 'bg-amber-500/10 border-amber-500/35 text-amber-300 hover:bg-amber-500/20';
    case 'orange':
      return 'bg-orange-500/10 border-orange-500/35 text-orange-300 hover:bg-orange-500/20';
    case 'emerald':
      return 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/20';
    case 'rose':
      return 'bg-rose-500/10 border-rose-500/35 text-rose-300 hover:bg-rose-500/20';
    case 'sky':
      return 'bg-sky-500/10 border-sky-500/35 text-sky-300 hover:bg-sky-500/20';
    default:
      return 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10';
  }
}
