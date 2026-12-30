import assert from 'node:assert/strict';
import { classifyDeviceHybrid, type DeviceCategoryId } from '../services/ouiClassifier';
import { resolveEffectiveDeviceCategory } from '../services/deviceCategoryFilterUtils';
import type { ClassificationRule } from '../services/classificationRulesStore';
import {
  addClassificationRule,
  applyPresetClassificationRulePack,
  toggleClassificationRule,
  exportClassificationRulesJson,
  importClassificationRulesJson,
  removeClassificationRule,
  saveClassificationRules,
} from '../services/classificationRulesStore';
import { buildPreparedReportDataset, getDefaultBranding } from '../services/reportBasicService';
import { buildPreparedReportDataset as buildCommercialDataset } from '../commercial/frontend/services/reportCenterService';
import type { LicenseInfo } from '../types';

const TEST_LICENSE: LicenseInfo = {
  tier: 'free',
  licenseType: 'free',
  licensedTo: 'Test Fixture',
  maxSubnets: 2,
  features: {
    visualGrid: true,
    fastPing: true,
    ouiLookup: true,
    portScanDeep: false,
    diffCompare: false,
    autoMonitor: false,
    exportReport: false,
    multiSubnet: false,
    remoteBoot: false,
    intruderDetection: false,
    variableCidrPro: false,
    variableCidrEnterprise: false,
    deviceTimelinePro: false,
    snmpL2Mapping: false,
    batchOpsQueue: false,
    maxCidrPrefix: 23,
    timelineRetentionDays: 1,
    snmpL2MaxSwitches: 0,
    batchQueueMaxTargets: 0,
  },
  bindingStatus: 'unlicensed',
  hybridMode: 'unverified',
  signatureVerified: false,
  backendAuthoritative: true,
};

interface GoldenCase {
  name: string;
  vendor: string;
  ports: number[];
  ctx: Parameters<typeof classifyDeviceHybrid>[3];
  expected: DeviceCategoryId;
  minConfidence?: number;
  maxConfidence?: number;
}

const CASES: GoldenCase[] = [
  {
    name: 'Random MAC (LAA) with no signals stays generic (no android tie-bias)',
    vendor: 'Unknown Vendor',
    ports: [],
    ctx: { ip: '192.168.0.55', mac: 'DA:11:22:33:44:55', isRandomizedMac: true, lang: 'en' },
    expected: 'generic',
    maxConfidence: 50,
  },
  {
    name: 'Random MAC Windows 11 laptop identified via SMB NTLM OS + TTL',
    vendor: 'Unknown Vendor',
    ports: [445, 135],
    ctx: {
      ip: '192.168.0.56',
      mac: 'DA:11:22:33:44:56',
      isRandomizedMac: true,
      smbOsInfo: 'Windows 11/Server2025 (10.0.22631) | Domain: CORP.LOCAL',
      ttl: 128,
      lang: 'en',
    },
    expected: 'windows',
    minConfidence: 75,
  },
  {
    name: 'Random MAC iPhone identified via Apple MobDev port 62078',
    vendor: 'Unknown Vendor',
    ports: [62078],
    ctx: { ip: '192.168.0.57', mac: 'EA:22:33:44:55:66', isRandomizedMac: true, lang: 'en' },
    expected: 'apple_mobile',
    minConfidence: 65,
  },
  {
    name: 'Random MAC MacBook via mDNS _companion-link + hostname',
    vendor: 'Unknown Vendor',
    ports: [],
    ctx: {
      ip: '192.168.0.58',
      mac: 'FA:22:33:44:55:66',
      isRandomizedMac: true,
      hostname: 'MacBook-Pro',
      mdnsServices: ['_companion-link._tcp.local'],
      lang: 'en',
    },
    expected: 'macos',
    minConfidence: 75,
  },
  {
    name: 'Galaxy S24 Ultra via hostname model pattern',
    vendor: 'Samsung Electronics',
    ports: [],
    ctx: { ip: '192.168.0.59', hostname: 'SM-S928N', lang: 'en' },
    expected: 'android',
    minConfidence: 75,
  },
  {
    name: 'Synology NAS running Samba + SSH stays NAS (not generic Linux/Windows)',
    vendor: 'Synology Incorporated',
    ports: [22, 445, 5000, 5001],
    ctx: {
      ip: '192.168.0.10',
      hostname: 'DiskStation',
      smbOsInfo: 'Samba/POSIX | Workgroup: WORKGROUP',
      tlsCertInfo: 'CN=synology | O=Synology Inc.',
      httpHeaders: 'Server: nginx | Synology DSM',
      lang: 'en',
    },
    expected: 'nas',
    minConfidence: 85,
  },
  {
    name: 'Ubuntu Linux server via SSH banner + TTL 64',
    vendor: 'Intel Corporate',
    ports: [22, 80],
    ctx: {
      ip: '192.168.0.20',
      sshBanner: 'SSH-2.0-OpenSSH_9.6p1 Ubuntu-3ubuntu13',
      ttl: 64,
      lang: 'en',
    },
    expected: 'linux',
    minConfidence: 75,
  },
  {
    name: 'HP Network Printer with SNMP 161 + _ipp._tcp mDNS stays printer (not router)',
    vendor: 'HP Inc.',
    ports: [80, 161, 515, 631, 9100],
    ctx: {
      ip: '192.168.0.30',
      udp161Open: true,
      mdnsServices: ['_ipp._tcp.local', '_printer._tcp.local'],
      hostname: 'HP LaserJet Pro',
      lang: 'en',
    },
    expected: 'printer',
    minConfidence: 85,
  },
  {
    name: 'Ricoh Copier/MFP beats single-function printer',
    vendor: 'Ricoh Company, Ltd.',
    ports: [80, 161, 631, 9100],
    ctx: {
      ip: '192.168.0.31',
      udp161Open: true,
      hostname: 'RICOH IM C3000 MFP',
      snmpSysObjectId: '1.3.6.1.4.1.367.1.1',
      lang: 'en',
    },
    expected: 'copier',
    minConfidence: 85,
  },
  {
    name: 'Dedicated Fax device via HylaFAX port 4559',
    vendor: 'Unknown Vendor',
    ports: [4559, 9100],
    ctx: { ip: '192.168.0.32', hostname: 'Office-Fax', lang: 'en' },
    expected: 'fax',
    minConfidence: 75,
  },
  {
    name: 'ipTIME Router AX model beats switch classification',
    vendor: 'EFM Networks',
    ports: [80, 53],
    ctx: {
      ip: '192.168.0.1',
      webTitle: 'ipTIME AX3000M',
      httpHeaders: 'Server: ipTIME',
      upnpDeviceType: 'urn:schemas-upnp-org:device:InternetGatewayDevice:1',
      lang: 'en',
    },
    expected: 'router',
    minConfidence: 85,
  },
  {
    name: 'FortiGate Firewall classified as router (not switch)',
    vendor: 'Fortinet, Inc.',
    ports: [443, 22],
    ctx: {
      ip: '192.168.0.254',
      tlsCertInfo: 'O=Fortinet | CN=FortiGate-60F',
      hostname: 'FortiGate-60F',
      lang: 'en',
    },
    expected: 'router',
    minConfidence: 80,
  },
  {
    name: 'Cisco Catalyst Switch with LLDP Bridge capability',
    vendor: 'Cisco Systems, Inc',
    ports: [22, 161],
    ctx: {
      ip: '192.168.0.2',
      udp161Open: true,
      snmpSysObjectId: '1.3.6.1.4.1.9.1.1745',
      snmpSysDescr: 'Cisco IOS Software Catalyst C9300',
      lldpCapabilities: ['Bridge'],
      lang: 'en',
    },
    expected: 'switch',
    minConfidence: 90,
  },
  {
    name: 'VoIP IP Phone identified via LLDP Telephone capability',
    vendor: 'Realtek Semiconductor',
    ports: [80, 5060],
    ctx: {
      ip: '192.168.0.40',
      lldpCapabilities: ['Telephone', 'MED:Endpoint Class III'],
      lang: 'en',
    },
    expected: 'iot',
    minConfidence: 75,
  },
  {
    name: 'Hikvision IP Camera via WS-Discovery ONVIF + RTSP 554',
    vendor: 'Hangzhou Hikvision Digital Technology Co.,Ltd.',
    ports: [80, 554, 8000],
    ctx: {
      ip: '192.168.0.60',
      wsdInfo: 'onvif-hw:DS-2CD2143G2 | types:dn:NetworkVideoTransmitter',
      httpHeaders: 'Server: App-webs/',
      lang: 'en',
    },
    expected: 'cctv',
    minConfidence: 85,
  },
  {
    name: 'APC Smart-UPS with SNMP 161 stays power (not router)',
    vendor: 'American Power Conversion',
    ports: [80, 443, 161],
    ctx: {
      ip: '192.168.0.70',
      udp161Open: true,
      snmpSysObjectId: '1.3.6.1.4.1.318.1.3.27',
      snmpSysDescr: 'APC Web/SNMP Management Card Smart-UPS',
      lang: 'en',
    },
    expected: 'power',
    minConfidence: 85,
  },
  {
    name: 'Daikin HVAC controller via BACnet 47808',
    vendor: 'Daikin Industries',
    ports: [80, 47808],
    ctx: { ip: '192.168.0.71', hostname: 'Daikin-HVAC-1F', lang: 'en' },
    expected: 'hvac',
    minConfidence: 80,
  },
  {
    name: 'Siemens PLC via S7 port 102',
    vendor: 'Siemens AG',
    ports: [102, 502],
    ctx: { ip: '192.168.0.72', hostname: 'SIMATIC S7-1500 PLC', lang: 'en' },
    expected: 'plc',
    minConfidence: 80,
  },
  {
    name: 'LG webOS Smart TV beats generic media renderer',
    vendor: 'LG Electronics',
    ports: [3000],
    ctx: {
      ip: '192.168.0.80',
      hostname: 'LG webOS TV OLED65',
      upnpDeviceType: 'urn:schemas-upnp-org:device:MediaRenderer:1',
      lang: 'en',
    },
    expected: 'tv',
    minConfidence: 80,
  },
  {
    name: 'ESPHome IoT sensor via mDNS _esphomelib._tcp',
    vendor: 'Espressif Inc.',
    ports: [80],
    ctx: {
      ip: '192.168.0.90',
      mdnsServices: ['_esphomelib._tcp.local'],
      hostname: 'living-temp-sensor',
      lang: 'en',
    },
    expected: 'iot',
    minConfidence: 80,
  },
  {
    name: 'Word-boundary guard: hostname containing "plug" inside word does not trigger IoT',
    vendor: 'Unknown Vendor',
    ports: [],
    ctx: { ip: '192.168.0.99', hostname: 'unplugged-archive', lang: 'en' },
    expected: 'generic',
  },
  {
    name: 'Single-source confidence cap prevents 99% inflation from one OUI string',
    vendor: 'Cisco Systems, Inc',
    ports: [],
    ctx: { ip: '192.168.0.105', lang: 'en' },
    expected: 'switch',
    maxConfidence: 84,
  },
  {
    name: 'Corporate SSL inspection Issuer CA does not misclassify Windows host as router',
    vendor: 'Dell Inc.',
    ports: [445, 3389, 443],
    ctx: {
      ip: '192.168.0.110',
      tlsCertInfo: 'CN=app.internal | Issuer=Fortinet CA',
      smbOsInfo: 'Windows 11/Server2025 (10.0.22631) | Domain: CORP.LOCAL',
      lang: 'en',
    },
    expected: 'windows',
    minConfidence: 70,
  },
  {
    name: 'L3 switch named core-gateway-sw01 with LLDP Bridge stays switch',
    vendor: 'Aruba Networks',
    ports: [22, 161, 443],
    ctx: {
      ip: '192.168.0.3',
      hostname: 'core-gateway-sw01',
      udp161Open: true,
      lldpCapabilities: ['Bridge'],
      lang: 'en',
    },
    expected: 'switch',
    minConfidence: 75,
  },
];

let passed = 0;
for (const tc of CASES) {
  const res = classifyDeviceHybrid(tc.vendor, tc.ports, undefined, tc.ctx);
  assert.equal(
    res.deviceCategory,
    tc.expected,
    `[FAIL] ${tc.name}: expected=${tc.expected}, got=${res.deviceCategory} (score=${res.confidenceScore}%, reasons=${res.classificationReasons.map((r) => `${r.source}:${r.weight}`).join(', ')})`
  );
  if (tc.minConfidence !== undefined) {
    assert.ok(
      res.confidenceScore >= tc.minConfidence,
      `[FAIL] ${tc.name}: expected confidence >= ${tc.minConfidence}, got ${res.confidenceScore}`
    );
  }
  if (tc.maxConfidence !== undefined) {
    assert.ok(
      res.confidenceScore <= tc.maxConfidence,
      `[FAIL] ${tc.name}: expected confidence <= ${tc.maxConfidence}, got ${res.confidenceScore}`
    );
  }
  passed++;
}

// Regression assertion: per-source capped positive weights reported in classificationReasons never exceed 58
{
  const cappedRes = classifyDeviceHybrid(
    'Synology Incorporated',
    [22, 80, 443, 445, 5000, 5001],
    undefined,
    {
      ip: '192.168.0.10',
      hostname: 'Synology DiskStation NAS ds920',
      webTitle: 'Synology DiskStation Manager DSM',
      httpHeaders: 'Server: nginx | Synology DSM',
      tlsCertInfo: 'CN=synology | O=Synology Inc.',
      smbOsInfo: 'Samba/POSIX | Workgroup: WORKGROUP',
      lang: 'en',
    }
  );
  const sumBySource = new Map<string, number>();
  for (const r of cappedRes.classificationReasons) {
    if (r.weight > 0) {
      sumBySource.set(r.source, (sumBySource.get(r.source) || 0) + r.weight);
    }
  }
  for (const [src, total] of sumBySource.entries()) {
    assert.ok(
      total <= 58,
      `[FAIL] Per-source capped weight exceeded for ${src}: got ${total} > 58`
    );
  }
}

// Verify Custom Rule priority: manual override > custom rule > auto
const sampleRules: ClassificationRule[] = [
  {
    id: 'r1',
    name: 'Lab Power Strips',
    enabled: true,
    field: 'ouiPrefix',
    matchType: 'prefix',
    value: 'AA:BB:CC',
    category: 'power',
    createdAt: '2026-12-28T00:00:00Z',
  },
];
const ruleMatched = resolveEffectiveDeviceCategory(
  '192.168.0.150',
  {
    ip: '192.168.0.150',
    status: 'active',
    device: { ip: '192.168.0.150', mac: 'AA:BB:CC:11:22:33', vendor: 'Unknown Vendor' },
  },
  'en',
  undefined,
  {},
  sampleRules
);
assert.equal(ruleMatched.filterCategory, 'power', 'Custom OUI rule should apply when no manual override exists');
assert.equal(ruleMatched.matchedRuleId, 'r1');

const overrideWins = resolveEffectiveDeviceCategory(
  '192.168.0.150',
  {
    ip: '192.168.0.150',
    status: 'active',
    device: { ip: '192.168.0.150', mac: 'AA:BB:CC:11:22:33', vendor: 'Unknown Vendor' },
  },
  'en',
  undefined,
  { 'AA:BB:CC:11:22:33': 'hvac' },
  sampleRules
);
assert.equal(overrideWins.filterCategory, 'hvac', 'Manual override must take precedence over custom rules');
assert.equal(overrideWins.isManualOverride, true);

// Verify Report Dataset parity with custom rules + enriched telemetry fields (lldpCapabilities, smbOsInfo)
{
  const reportResults: any = {
    '192.168.0.150': {
      ip: '192.168.0.150',
      status: 'active',
      device: {
        ip: '192.168.0.150',
        mac: 'AA:BB:CC:11:22:33',
        vendor: 'Unknown Vendor',
        hostname: 'lab-pdu-01',
        openPorts: [80],
      },
    },
    '192.168.0.56': {
      ip: '192.168.0.56',
      status: 'active',
      device: {
        ip: '192.168.0.56',
        mac: 'DA:11:22:33:44:56',
        isRandomizedMac: true,
        vendor: 'Unknown Vendor',
        smbOsInfo: 'Windows 11/Server2025 (10.0.22631) | Domain: CORP.LOCAL',
        ttl: 128,
        openPorts: [445, 135],
      },
    },
  };
  const baseDataset = buildPreparedReportDataset({
    scope: 'active',
    sortBy: 'ip',
    sortDir: 'asc',
    subnet: '192.168.0',
    start: 1,
    end: 254,
    allIps: ['192.168.0.56', '192.168.0.150'],
    results: reportResults,
    categoryOverrides: {},
    classificationRules: sampleRules,
    license: TEST_LICENSE,
    branding: getDefaultBranding('en'),
    lang: 'en',
  });
  const row150 = baseDataset.rows.find((r) => r.ip === '192.168.0.150');
  const row56 = baseDataset.rows.find((r) => r.ip === '192.168.0.56');
  assert.equal(row150?.deviceCategory, 'power', 'Basic report must apply custom classificationRules');
  assert.equal(row56?.deviceCategory, 'windows', 'Basic report must forward smbOsInfo & ttl');

  const commDataset = buildCommercialDataset({
    scope: 'active',
    sortBy: 'ip',
    sortDir: 'asc',
    subnet: '192.168.0',
    start: 1,
    end: 254,
    allIps: ['192.168.0.56', '192.168.0.150'],
    results: reportResults,
    categoryOverrides: {},
    classificationRules: sampleRules,
    license: TEST_LICENSE,
    branding: getDefaultBranding('en'),
    lang: 'en',
  });
  const commRow150 = commDataset.rows.find((r) => r.ip === '192.168.0.150');
  const commRow56 = commDataset.rows.find((r) => r.ip === '192.168.0.56');
  assert.equal(commRow150?.deviceCategory, 'power', 'Commercial report must apply custom classificationRules');
  assert.equal(commRow56?.deviceCategory, 'windows', 'Commercial report must forward smbOsInfo & ttl');
}

// Verify classificationRulesStore CRUD, toggle, export, and import
{
  const hadStorage = typeof (globalThis as any).localStorage !== 'undefined';
  const prevStorage = (globalThis as any).localStorage;
  if (!hadStorage) {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, String(v)); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => { store.clear(); },
    };
  }
  try {
    saveClassificationRules([]);
    const added = addClassificationRule({
      name: 'Modbus PLC',
      field: 'port',
      matchType: 'equals',
      value: '502',
      category: 'plc',
    });
    assert.equal(added.length, 1);
    assert.equal(added[0].enabled, true);

    const toggled = toggleClassificationRule(added[0].id);
    assert.equal(toggled[0].enabled, false);

    const json = exportClassificationRulesJson(toggled);
    saveClassificationRules([]);
    const imported = importClassificationRulesJson(json);
    assert.equal(imported.length, 1);
    assert.equal(imported[0].category, 'plc');
    assert.equal(imported[0].enabled, false);

    const remaining = removeClassificationRule(imported[0].id);
    assert.equal(remaining.length, 0);

    const firstPack = applyPresetClassificationRulePack('security_cctv');
    assert.ok(firstPack.addedCount >= 3);
    const secondPack = applyPresetClassificationRulePack('security_cctv');
    assert.equal(secondPack.addedCount, 0, 'Re-applying the same preset pack must not create duplicates');
    saveClassificationRules([]);
  } finally {
    if (!hadStorage) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = prevStorage;
    }
  }
}

console.log(`PASS: ${passed}/${CASES.length} golden classification cases + 1 source-cap + 2 report-parity + 2 rule-priority + rules-CRUD/preset assertions passed.`);
