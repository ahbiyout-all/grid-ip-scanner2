import type { DeviceInfo } from '../types';
import type { ConcreteDeviceCategoryFilterId } from './deviceCategoryFilterUtils';
import { isValidConcreteCategoryId } from './deviceCategoryFilterUtils';

export type ClassificationRuleField =
  | 'ouiPrefix'
  | 'vendor'
  | 'hostname'
  | 'webTitle'
  | 'httpHeaders'
  | 'tlsCertInfo'
  | 'snmpSysObjectId'
  | 'snmpSysDescr'
  | 'mdnsServices'
  | 'upnpDeviceType'
  | 'port';

export type ClassificationRuleMatchType = 'contains' | 'prefix' | 'equals';

export interface ClassificationRule {
  id: string;
  name: string;
  enabled: boolean;
  field: ClassificationRuleField;
  matchType: ClassificationRuleMatchType;
  value: string;
  category: ConcreteDeviceCategoryFilterId;
  createdAt: string;
}

export const CLASSIFICATION_RULES_STORAGE_KEY = 'grid_ip_scanner_classification_rules_v1';

const VALID_FIELDS: ReadonlySet<string> = new Set([
  'ouiPrefix',
  'vendor',
  'hostname',
  'webTitle',
  'httpHeaders',
  'tlsCertInfo',
  'snmpSysObjectId',
  'snmpSysDescr',
  'mdnsServices',
  'upnpDeviceType',
  'port',
]);

const VALID_MATCH_TYPES: ReadonlySet<string> = new Set(['contains', 'prefix', 'equals']);

function normalizeMacPrefix(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-F]/g, '');
}

function sanitizeRule(raw: unknown): ClassificationRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.id !== 'string' ||
    typeof r.field !== 'string' ||
    typeof r.matchType !== 'string' ||
    typeof r.value !== 'string' ||
    typeof r.category !== 'string'
  ) {
    return null;
  }
  const value = r.value.trim();
  if (!value || value.length > 160 || /[\x00-\x1f\x7f]/.test(value)) return null;
  if (!VALID_FIELDS.has(r.field) || !VALID_MATCH_TYPES.has(r.matchType)) return null;
  if (!isValidConcreteCategoryId(r.category)) return null;
  return {
    id: r.id.slice(0, 80),
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 80) : `${r.field}: ${value}`,
    enabled: r.enabled !== false,
    field: r.field as ClassificationRuleField,
    matchType: r.matchType as ClassificationRuleMatchType,
    value,
    category: r.category,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
  };
}

let _cachedRulesRaw: string | null | undefined = undefined;
let _cachedRulesValue: ClassificationRule[] = [];

export function getStoredClassificationRules(): ClassificationRule[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CLASSIFICATION_RULES_STORAGE_KEY);
    if (raw === _cachedRulesRaw) return _cachedRulesValue;
    _cachedRulesRaw = raw;
    if (!raw) {
      _cachedRulesValue = [];
      return _cachedRulesValue;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      _cachedRulesValue = [];
      return _cachedRulesValue;
    }
    _cachedRulesValue = parsed.map(sanitizeRule).filter((x): x is ClassificationRule => x !== null).slice(0, 200);
    return _cachedRulesValue;
  } catch {
    _cachedRulesRaw = undefined;
    _cachedRulesValue = [];
    return _cachedRulesValue;
  }
}

export function saveClassificationRules(rules: ClassificationRule[]): ClassificationRule[] {
  const clean = rules.map(sanitizeRule).filter((x): x is ClassificationRule => x !== null).slice(0, 200);
  if (typeof localStorage !== 'undefined') {
    try {
      const serialized = JSON.stringify(clean);
      localStorage.setItem(CLASSIFICATION_RULES_STORAGE_KEY, serialized);
      _cachedRulesRaw = serialized;
      _cachedRulesValue = clean;
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function addClassificationRule(
  input: Omit<ClassificationRule, 'id' | 'createdAt' | 'enabled'> & { enabled?: boolean }
): ClassificationRule[] {
  const current = getStoredClassificationRules();
  const nextRule: ClassificationRule = {
    id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: input.name.trim() || `${input.field}: ${input.value.trim()}`,
    enabled: input.enabled !== false,
    field: input.field,
    matchType: input.matchType,
    value: input.value.trim(),
    category: input.category,
    createdAt: new Date().toISOString(),
  };
  return saveClassificationRules([nextRule, ...current]);
}

export function removeClassificationRule(ruleId: string): ClassificationRule[] {
  return saveClassificationRules(getStoredClassificationRules().filter((r) => r.id !== ruleId));
}

export function toggleClassificationRule(ruleId: string): ClassificationRule[] {
  return saveClassificationRules(
    getStoredClassificationRules().map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r))
  );
}

export function matchClassificationRule(
  rule: ClassificationRule,
  device: Partial<DeviceInfo> | undefined
): boolean {
  if (!rule.enabled || !device) return false;
  const target = rule.value.trim();
  if (!target) return false;

  if (rule.field === 'port') {
    const portNum = parseInt(target, 10);
    if (!Number.isFinite(portNum) || portNum <= 0 || portNum > 65535) return false;
    return Array.isArray(device.openPorts) && device.openPorts.includes(portNum);
  }

  if (rule.field === 'ouiPrefix') {
    const macNorm = normalizeMacPrefix(device.mac || device.ouiPrefix || '');
    const ruleNorm = normalizeMacPrefix(target);
    if (!macNorm || !ruleNorm) return false;
    return rule.matchType === 'equals' ? macNorm === ruleNorm : macNorm.startsWith(ruleNorm);
  }

  let candidate = '';
  switch (rule.field) {
    case 'vendor':
      candidate = `${device.realVendor || ''} ${device.vendor || ''}`.trim();
      break;
    case 'hostname':
      candidate = device.hostname || '';
      break;
    case 'webTitle':
      candidate = device.webTitle || '';
      break;
    case 'httpHeaders':
      candidate = device.httpHeaders || '';
      break;
    case 'tlsCertInfo':
      candidate = device.tlsCertInfo || '';
      break;
    case 'snmpSysObjectId':
      candidate = device.snmpSysObjectId || '';
      break;
    case 'snmpSysDescr':
      candidate = `${device.snmpSysDescr || ''} ${device.snmp || ''}`.trim();
      break;
    case 'mdnsServices':
      candidate = `${(device.mdnsServices || []).join(' ')} ${device.mdns || ''}`.trim();
      break;
    case 'upnpDeviceType':
      candidate = `${device.upnpDeviceType || ''} ${device.upnp || ''}`.trim();
      break;
    default:
      return false;
  }

  const hay = candidate.toLowerCase();
  const needle = target.toLowerCase();
  if (!hay || !needle) return false;
  if (rule.matchType === 'equals') return hay === needle;
  if (rule.matchType === 'prefix') return hay.startsWith(needle);
  return hay.includes(needle);
}

export function findMatchingClassificationRule(
  rules: ClassificationRule[] | undefined,
  device: Partial<DeviceInfo> | undefined
): ClassificationRule | undefined {
  if (!rules || rules.length === 0 || !device) return undefined;
  return rules.find((rule) => matchClassificationRule(rule, device));
}

export function exportClassificationRulesJson(rules: ClassificationRule[]): string {
  return JSON.stringify({ version: 1, rules }, null, 2);
}

export function importClassificationRulesJson(jsonText: string): ClassificationRule[] {
  const parsed = JSON.parse(jsonText);
  const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.rules) ? parsed.rules : [];
  return saveClassificationRules(arr);
}

export interface ClassificationRulePresetPack {
  id: 'kr_infra' | 'security_cctv' | 'office_print' | 'ot_facility';
  labelKo: string;
  labelEn: string;
  rules: Array<Omit<ClassificationRule, 'id' | 'createdAt' | 'enabled'>>;
}

export const PRESET_CLASSIFICATION_RULE_PACKS: readonly ClassificationRulePresetPack[] = [
  {
    id: 'kr_infra',
    labelKo: '기업·공공망 스위치/방화벽',
    labelEn: 'Enterprise Switches & Firewalls',
    rules: [
      { name: 'Piolink TiFRONT Switch', field: 'snmpSysDescr', matchType: 'contains', value: 'TiFRONT', category: 'switch' },
      { name: 'HanDreamnet SubGATE Switch', field: 'snmpSysDescr', matchType: 'contains', value: 'SubGATE', category: 'switch' },
      { name: 'Dasan / Ubiquoss Switch', field: 'vendor', matchType: 'contains', value: 'Dasan', category: 'switch' },
      { name: 'ipTIME Managed Switch', field: 'webTitle', matchType: 'contains', value: 'ipTIME SG', category: 'switch' },
      { name: 'AhnLab / SECUI / Future Firewall', field: 'hostname', matchType: 'contains', value: 'TrusGuard', category: 'router' },
    ],
  },
  {
    id: 'security_cctv',
    labelKo: 'CCTV · NVR · 출입통제',
    labelEn: 'CCTV · NVR · Access Control',
    rules: [
      { name: 'Hanwha Wisenet Camera/NVR', field: 'vendor', matchType: 'contains', value: 'Hanwha', category: 'cctv' },
      { name: 'Hikvision DS Camera/NVR', field: 'webTitle', matchType: 'contains', value: 'DS-2CD', category: 'cctv' },
      { name: 'RTSP Streaming Node (554)', field: 'port', matchType: 'equals', value: '554', category: 'cctv' },
      { name: 'Suprema BioStation Access', field: 'hostname', matchType: 'contains', value: 'BioStation', category: 'iot' },
    ],
  },
  {
    id: 'office_print',
    labelKo: '사무용 프린터 · 복합기',
    labelEn: 'Office Printers & MFPs',
    rules: [
      { name: 'Sindoh / Ricoh MFP (Copy/Print)', field: 'vendor', matchType: 'contains', value: 'Sindoh', category: 'copier' },
      { name: 'Canon imageRUNNER MFP', field: 'snmpSysDescr', matchType: 'contains', value: 'imageRUNNER', category: 'copier' },
      { name: 'Zebra Industrial Label Printer', field: 'vendor', matchType: 'contains', value: 'Zebra', category: 'printer' },
      { name: 'IPP Network Printer (_ipp._tcp)', field: 'mdnsServices', matchType: 'contains', value: '_ipp._tcp', category: 'printer' },
    ],
  },
  {
    id: 'ot_facility',
    labelKo: '공장 PLC · UPS전력 · 공조',
    labelEn: 'Industrial PLC · Power · HVAC',
    rules: [
      { name: 'Siemens SIMATIC / S7 PLC', field: 'hostname', matchType: 'contains', value: 'SIMATIC', category: 'plc' },
      { name: 'Modbus TCP OT Controller (502)', field: 'port', matchType: 'equals', value: '502', category: 'plc' },
      { name: 'BACnet HVAC / BMS (47808)', field: 'port', matchType: 'equals', value: '47808', category: 'hvac' },
      { name: 'APC Smart-UPS / Rack PDU', field: 'snmpSysObjectId', matchType: 'prefix', value: '1.3.6.1.4.1.318.', category: 'power' },
    ],
  },
];

export function applyPresetClassificationRulePack(
  packId: ClassificationRulePresetPack['id']
): { rules: ClassificationRule[]; addedCount: number } {
  const pack = PRESET_CLASSIFICATION_RULE_PACKS.find((p) => p.id === packId);
  const current = getStoredClassificationRules();
  if (!pack) return { rules: current, addedCount: 0 };

  const existingKeys = new Set(
    current.map((r) => `${r.field}|${r.matchType}|${r.value.trim().toLowerCase()}|${r.category}`)
  );
  const nowIso = new Date().toISOString();
  const toAdd: ClassificationRule[] = [];

  for (let i = 0; i < pack.rules.length; i++) {
    const template = pack.rules[i];
    const key = `${template.field}|${template.matchType}|${template.value.trim().toLowerCase()}|${template.category}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    toAdd.push({
      id: `preset_${packId}_${Date.now()}_${i}`,
      name: template.name,
      enabled: true,
      field: template.field,
      matchType: template.matchType,
      value: template.value,
      category: template.category,
      createdAt: nowIso,
    });
  }

  if (toAdd.length === 0) return { rules: current, addedCount: 0 };
  const saved = saveClassificationRules([...toAdd, ...current]);
  return { rules: saved, addedCount: toAdd.length };
}

