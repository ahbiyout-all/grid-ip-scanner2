import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveAppleHardwareIdentifier } from '../services/appleModelCatalog';
import {
  SNMP_PRODUCT_OID_PREFIXES,
  matchSnmpProductOidSubtree,
  resolveProductFingerprint,
} from '../services/productFingerprintCatalog';
import { classifyDeviceHybrid } from '../services/ouiClassifier';
import {
  PRESET_CLASSIFICATION_RULE_PACKS,
  addClassificationRule,
  applyPresetClassificationRulePack,
  exportClassificationRulesJson,
  importClassificationRulesJson,
  matchClassificationRule,
  saveClassificationRules,
  toggleClassificationRule,
  type ClassificationRule,
} from '../services/classificationRulesStore';
import { resolveEffectiveDeviceCategory } from '../services/deviceCategoryFilterUtils';
import {
  buildPreparedReportDataset,
  generateCsvReportString,
  generateJsonReportString,
  getDefaultBranding,
  getDefaultReportConfig,
} from '../services/reportBasicService';
import { buildPreparedReportDataset as buildCommercialDataset } from '../commercial/frontend/services/reportCenterService';
import type { DeviceInfo, LicenseInfo, ScanResult } from '../types';

const TEST_LICENSE: LicenseInfo = {
  tier: 'free',
  licenseType: 'free',
  licensedTo: 'Unit Test Suite',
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

const KO_LOCALE = {
  lang: 'ko',
  deviceTypes: {
    switch: '스위칭 허브',
    router: '공유기 / 방화벽 / AP',
    printer: '네트워크 프린터',
    copier: '복사기 / 복합기 (MFP)',
    nas: 'NAS 서버',
    cctv: 'IP 카메라 / CCTV',
    power: '전력제어 / UPS / PDU',
    plc: '산업제어 / PLC / BMS',
    tv: 'TV / 사이니지',
    media: '미디어 / 오디오',
    macos: 'Mac (macOS)',
    appleMobile: 'Apple 모바일',
    linux: '리눅스/서버',
    vm: '가상머신 / 컨테이너',
  },
};

function withMockLocalStorage(fn: () => void): void {
  const hadStorage = typeof (globalThis as any).localStorage !== 'undefined';
  const prevStorage = (globalThis as any).localStorage;
  if (!hadStorage) {
    const map = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, String(v));
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
      clear: () => {
        map.clear();
      },
    };
  }
  try {
    saveClassificationRules([]);
    fn();
  } finally {
    saveClassificationRules([]);
    if (!hadStorage) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = prevStorage;
    }
  }
}

// ============================================================================
// Phase 1 Scenarios: Core Functionality & Positive Paths
// ============================================================================

test('Phase 1 [AppleCatalog]: resolves exact iPhone, iPad, Mac, AppleTV, HomePod & future fallback IDs', () => {
  const cases: Array<[string, string, string]> = [
    ['mdns model=iPhone10,6', 'apple_mobile', 'iPhone X'],
    ['iPhone15,3', 'apple_mobile', 'iPhone 14 Pro Max'],
    ['iPhone16,2', 'apple_mobile', 'iPhone 15 Pro Max'],
    ['iPhone17,2', 'apple_mobile', 'iPhone 16 Pro Max'],
    ['iPhone17,5', 'apple_mobile', 'iPhone 16e'],
    ['iPad16,5', 'apple_mobile', 'iPad Pro 13 (M4)'],
    ['Mac15,6', 'macos', 'MacBook Pro 14 (M3 Pro/Max)'],
    ['Mac14,15', 'macos', 'MacBook Air 15 (M2)'],
    ['Mac16,10', 'macos', 'Mac mini (M4)'],
    ['Mac14,14', 'macos', 'Mac Studio (M2 Ultra)'],
    ['Mac15,4', 'macos', 'iMac 24 (M3)'],
    ['AppleTV14,1', 'media', 'Apple TV 4K (3rd gen)'],
    ['AudioAccessory5,1', 'media', 'HomePod mini'],
    ['AudioAccessory6,1', 'media', 'HomePod (2nd gen)'],
  ];

  for (const [input, expectedCategory, expectedModel] of cases) {
    const matched = resolveAppleHardwareIdentifier(input);
    assert.ok(matched, `Expected match for ${input}`);
    assert.equal(matched.category, expectedCategory, `Category mismatch for ${input}`);
    assert.equal(matched.model, expectedModel, `Model mismatch for ${input}`);
  }

  // Forward-compatibility prefix fallbacks for unreleased hardware revisions
  const futureMac = resolveAppleHardwareIdentifier('Mac19,2');
  assert.equal(futureMac?.category, 'macos');
  assert.match(futureMac?.model || '', /Mac19,2/);

  const futureWatch = resolveAppleHardwareIdentifier('Watch7,5');
  assert.equal(futureWatch?.category, 'apple_mobile');
  assert.equal(futureWatch?.model, 'Apple Watch');

  assert.equal(resolveAppleHardwareIdentifier('non-apple-hostname-01'), null);
});

test('Phase 1 [OID Subtree]: longest-prefix match disambiguates multi-product PEN subtrees & leading dots', () => {
  assert.ok(SNMP_PRODUCT_OID_PREFIXES.length >= 35);

  const expectations: Array<[string, string, string]> = [
    ['.1.3.6.1.4.1.11.2.3.7.11.160', 'switch', 'ProCurve'],
    ['1.3.6.1.4.1.11.2.3.9.1', 'printer', 'LaserJet'],
    ['1.3.6.1.4.1.11.2.3.9.4.2', 'printer', 'OfficeJet'],
    ['1.3.6.1.4.1.9.1.1745', 'switch', 'Catalyst'],
    ['1.3.6.1.4.1.9.1.1045', 'router', 'ISR'],
    ['1.3.6.1.4.1.9.1.1902', 'router', 'ASA'],
    ['1.3.6.1.4.1.674.10892.5', 'linux', 'PowerEdge'],
    ['1.3.6.1.4.1.674.10895.5000', 'switch', 'PowerConnect'],
    ['1.3.6.1.4.1.4329.6.3', 'plc', 'SIMATIC'],
    ['1.3.6.1.4.1.4329.20.1', 'switch', 'SCALANCE'],
    ['1.3.6.1.4.1.48690.1.5', 'router', 'RUT'],
    ['1.3.6.1.4.1.48690.2.2', 'switch', 'TSW'],
    ['1.3.6.1.4.1.7367.1.3', 'router', 'Vigor Router'],
    ['1.3.6.1.4.1.7367.2.7', 'switch', 'VigorSwitch'],
    ['.1.3.6.1.4.1.318.1.3.27.2', 'power', 'Smart-UPS'],
    ['1.3.6.1.4.1.318.1.3.4.5', 'power', 'PDU'],
  ];

  for (const [oid, expectedCat, hintPattern] of expectations) {
    const rule = matchSnmpProductOidSubtree(oid);
    assert.ok(rule, `Expected OID rule match for ${oid}`);
    assert.equal(rule.category, expectedCat, `OID ${oid} category mismatch`);
    assert.match(rule.familyHint, new RegExp(hintPattern, 'i'));
  }

  // Fallback to IANA PEN when subtree isn't listed
  const penFallback = resolveProductFingerprint({ snmpSysObjectId: '1.3.6.1.4.1.50536.99.1' });
  assert.equal(penFallback.matched, true);
  assert.equal(penFallback.category, 'nas');
  assert.equal(penFallback.oidSubtreeMatched, undefined);

  // Unknown PEN + empty text -> unmatched
  const unknown = resolveProductFingerprint({ snmpSysObjectId: '1.3.6.1.4.1.999999.1' });
  assert.equal(unknown.matched, false);
});

test('Phase 1 [Series Patterns]: detects routers/firewalls, hypervisors, NAS, TVs, audio, printers, and PLCs', () => {
  const scenarios: Array<{
    input: Parameters<typeof resolveProductFingerprint>[0];
    category: string;
    modelMatch: RegExp;
  }> = [
    { input: { hostname: 'PA-440-EDGE' }, category: 'router', modelMatch: /PA-440/i },
    { input: { webTitle: 'SonicWall TZ470 Admin' }, category: 'router', modelMatch: /TZ470/i },
    { input: { webTitle: 'WatchGuard Firebox M290' }, category: 'router', modelMatch: /M290/i },
    { input: { webTitle: 'TP-Link Archer AX73' }, category: 'router', modelMatch: /ARCHER AX73/i },
    { input: { hostname: 'NETGEAR RAXE500' }, category: 'router', modelMatch: /RAXE500/i },
    { input: { hostname: 'ASUSTOR-AS5402T' }, category: 'nas', modelMatch: /AS5402T/i },
    { input: { webTitle: 'Proxmox VE Node 01' }, category: 'vm', modelMatch: /Proxmox/i },
    { input: { webTitle: 'VMware ESXi 8.0' }, category: 'vm', modelMatch: /ESXi/i },
    { input: { upnp: 'OLED65C3PUA WebOS' }, category: 'tv', modelMatch: /OLED65C3PUA/i },
    { input: { mdns: 'Sonos Beam Living Room' }, category: 'media', modelMatch: /Sonos Beam/i },
    { input: { webTitle: 'Xerox VersaLink C405' }, category: 'copier', modelMatch: /VersaLink C405/i },
    { input: { hostname: 'ZEBRA-ZT411-SHIPPING' }, category: 'printer', modelMatch: /ZT411/i },
    { input: { hostname: 'SIMATIC S7-1500 Line1' }, category: 'plc', modelMatch: /S7-1500/i },
    { input: { wsdInfo: 'onvif-hw:DS-2CD2143G2 | types:dn:NetworkVideoTransmitter' }, category: 'cctv', modelMatch: /DS-2CD2143G2/i },
  ];

  for (const sc of scenarios) {
    const res = resolveProductFingerprint(sc.input);
    assert.equal(res.matched, true, `Expected pattern match for ${JSON.stringify(sc.input)}`);
    assert.equal(res.category, sc.category, `Category mismatch for ${JSON.stringify(sc.input)}`);
    assert.match(res.model || '', sc.modelMatch);
  }
});

test('Phase 1 [RulesStore & Presets]: applies all 4 preset packs idempotently and matches every field type', () => {
  withMockLocalStorage(() => {
    let totalExpected = 0;
    for (const pack of PRESET_CLASSIFICATION_RULE_PACKS) {
      const first = applyPresetClassificationRulePack(pack.id);
      assert.equal(first.addedCount, pack.rules.length, `Pack ${pack.id} first apply count mismatch`);
      totalExpected += pack.rules.length;
      assert.equal(first.rules.length, totalExpected);

      const second = applyPresetClassificationRulePack(pack.id);
      assert.equal(second.addedCount, 0, `Pack ${pack.id} must be idempotent`);
      assert.equal(second.rules.length, totalExpected);
    }

    // Verify all 11 rule fields match accurately
    const allFieldTests: Array<[ClassificationRule['field'], ClassificationRule['matchType'], string, Partial<DeviceInfo>]> = [
      ['ouiPrefix', 'prefix', '00:11:22', { mac: '00:11:22:33:44:55' }],
      ['vendor', 'contains', 'Hanwha', { realVendor: 'Hanwha Vision', vendor: 'Intel Corporate' }],
      ['hostname', 'prefix', 'CORE-SW', { hostname: 'core-sw-1f' }],
      ['webTitle', 'contains', 'ipTIME SG', { webTitle: 'ipTIME SG2400M' }],
      ['httpHeaders', 'contains', 'App-webs', { httpHeaders: 'Server: App-webs/' }],
      ['tlsCertInfo', 'contains', 'O=Synology', { tlsCertInfo: 'CN=nas | O=Synology Inc.' }],
      ['snmpSysObjectId', 'prefix', '1.3.6.1.4.1.318.', { snmpSysObjectId: '1.3.6.1.4.1.318.1.3.27' }],
      ['snmpSysDescr', 'contains', 'TiFRONT', { snmpSysDescr: 'PIOLINK TiFRONT-CS2428G' }],
      ['mdnsServices', 'contains', '_ipp._tcp', { mdnsServices: ['_ipp._tcp.local'] }],
      ['upnpDeviceType', 'contains', 'InternetGatewayDevice', { upnpDeviceType: 'urn:schemas-upnp-org:device:InternetGatewayDevice:1' }],
      ['port', 'equals', '502', { openPorts: [80, 502] }],
    ];

    allFieldTests.forEach(([field, matchType, value, device], idx) => {
      const rule: ClassificationRule = {
        id: `t_${idx}`,
        name: `Test ${field}`,
        enabled: true,
        field,
        matchType,
        value,
        category: 'switch',
        createdAt: '2026-12-28T00:00:00Z',
      };
      assert.equal(matchClassificationRule(rule, device), true, `Expected rule field ${field} to match`);
      assert.equal(
        matchClassificationRule({ ...rule, enabled: false }, device),
        false,
        `Disabled rule ${field} must not match`
      );
    });
  });
});

// ============================================================================
// Phase 2 Expanded Scenarios: Edge Cases, Security Sanitization, Conflicts & E2E
// ============================================================================

test('Phase 2 [Edge & Security]: sanitizes malformed rules, rejects control chars, validates ports & MAC formats', () => {
  withMockLocalStorage(() => {
    // 1. Seed a valid rule first
    const seeded = addClassificationRule({
      name: 'Valid Switch',
      field: 'hostname',
      matchType: 'contains',
      value: 'sw01',
      category: 'switch',
    });
    assert.equal(seeded.length, 1);

    // 2. Corrupted JSON throws without wiping existing valid stored rules
    assert.throws(() => importClassificationRulesJson('{bad-json'));

    // 3. Adversarial JSON payload: control chars, oversized value, invalid category, prototype key
    const adversarialPayload = JSON.stringify({
      version: 1,
      rules: [
        { id: 'bad1', field: 'hostname', matchType: 'contains', value: 'ok\nnewline', category: 'switch' },
        { id: 'bad2', field: 'hostname', matchType: 'contains', value: 'x'.repeat(200), category: 'switch' },
        { id: 'bad3', field: 'hostname', matchType: 'contains', value: 'valid', category: '__proto__' },
        { id: 'bad4', field: 'unknownField', matchType: 'contains', value: 'valid', category: 'switch' },
        { id: 'bad5', field: 'hostname', matchType: 'regex', value: 'valid', category: 'switch' },
        { id: 'good1', name: 'Safe PLC', field: 'port', matchType: 'equals', value: '502', category: 'plc' },
      ],
    });
    const imported = importClassificationRulesJson(adversarialPayload);
    assert.equal(imported.length, 1);
    assert.equal(imported[0].id, 'good1');

    // 4. Invalid port values never falsely match
    for (const invalidPort of ['0', '-1', '65536', 'not-a-port', '']) {
      assert.equal(
        matchClassificationRule(
          {
            id: 'p_bad',
            name: 'Invalid Port',
            enabled: true,
            field: 'port',
            matchType: 'equals',
            value: invalidPort,
            category: 'plc',
            createdAt: '2026-12-28T00:00:00Z',
          },
          { openPorts: [0, 80, 502] }
        ),
        false
      );
    }

    // 5. OUI normalization across hyphen/colon/compact and equals vs prefix
    const ouiPrefixRule: ClassificationRule = {
      id: 'oui_p',
      name: 'OUI Prefix',
      enabled: true,
      field: 'ouiPrefix',
      matchType: 'prefix',
      value: 'aa-bb-cc',
      category: 'power',
      createdAt: '2026-12-28T00:00:00Z',
    };
    assert.equal(matchClassificationRule(ouiPrefixRule, { mac: 'AA:BB:CC:11:22:33' }), true);
    assert.equal(matchClassificationRule(ouiPrefixRule, { mac: 'AABBCC445566' }), true);
    assert.equal(
      matchClassificationRule({ ...ouiPrefixRule, matchType: 'equals' }, { mac: 'AA:BB:CC:11:22:33' }),
      false
    );
    assert.equal(
      matchClassificationRule({ ...ouiPrefixRule, matchType: 'equals', value: 'AABBCC112233' }, { mac: 'AA:BB:CC:11:22:33' }),
      true
    );

    // 6. Toggle off/on & export roundtrip
    const toggledOff = toggleClassificationRule('good1');
    assert.equal(toggledOff[0].enabled, false);
    const exported = exportClassificationRulesJson(toggledOff);
    const parsedExport = JSON.parse(exported);
    assert.equal(parsedExport.version, 1);
    assert.equal(parsedExport.rules.length, 1);
    assert.equal(parsedExport.rules[0].enabled, false);

    // 7. Max 200 rules guard
    const manyRules: ClassificationRule[] = Array.from({ length: 230 }, (_, i) => ({
      id: `bulk_${i}`,
      name: `Bulk ${i}`,
      enabled: true,
      field: 'hostname',
      matchType: 'contains',
      value: `host-${i}`,
      category: 'linux',
      createdAt: '2026-12-28T00:00:00Z',
    }));
    const savedMany = saveClassificationRules(manyRules);
    assert.equal(savedMany.length, 200);
  });
});

test('Phase 2 [Conflict & False-Positive Guards]: SSL Issuer CA, Gateway .254 switch, LAA Mac, and generic r404 hostname', () => {
  // 1. Generic hostname "host-r404" must NOT trigger NETGEAR router pattern
  const nonRouter = resolveProductFingerprint({ hostname: 'host-r404-stage' });
  assert.equal(nonRouter.matched, false);
  const realNetgear = resolveProductFingerprint({ hostname: 'NETGEAR R7000' });
  assert.equal(realNetgear.matched, true);
  assert.equal(realNetgear.category, 'router');

  // 2. TLS inspection CA Issuer=Fortinet CA on a Windows SMB host must stay Windows
  const inspectedWin = classifyDeviceHybrid('Dell Inc.', [445, 3389, 443], KO_LOCALE, {
    ip: '10.10.0.45',
    mac: '18:66:DA:11:22:33',
    tlsCertInfo: 'CN=workstation.corp | Issuer=Fortinet CA',
    smbOsInfo: 'Windows 11 Pro (10.0.22631) | Domain: CORP',
    ttl: 128,
    lang: 'ko',
  });
  assert.equal(inspectedWin.deviceCategory, 'windows');

  // 3. Switch OID at .254 IP must beat subnet gateway (.254) router heuristic
  const gwIpSwitch = classifyDeviceHybrid('Cisco Systems, Inc', [22, 161], KO_LOCALE, {
    ip: '192.168.100.254',
    mac: '00:1A:2B:AA:BB:CC',
    snmpSysObjectId: '1.3.6.1.4.1.9.1.1745',
    lang: 'ko',
  });
  assert.equal(gwIpSwitch.deviceCategory, 'switch');

  // 4. Priority resolution chain: disabled custom rule skipped, enabled custom rule beats auto, manual override beats custom rule
  const disabledRule: ClassificationRule = {
    id: 'r_disabled',
    name: 'Disabled Rule',
    enabled: false,
    field: 'hostname',
    matchType: 'contains',
    value: 'MacBook',
    category: 'iot',
    createdAt: '2026-12-28T00:00:00Z',
  };
  const activeRule: ClassificationRule = {
    id: 'r_active',
    name: 'Active Lab Override Rule',
    enabled: true,
    field: 'hostname',
    matchType: 'contains',
    value: 'MacBook',
    category: 'vm',
    createdAt: '2026-12-28T00:00:00Z',
  };
  const macScanResult: ScanResult = {
    ip: '192.168.1.50',
    status: 'active',
    device: {
      ip: '192.168.1.50',
      mac: 'FA:11:22:33:44:55',
      isRandomizedMac: true,
      vendor: 'Unknown Vendor',
      hostname: 'MacBook-Dev',
      mdns: 'MacBook-Dev (model=Mac15,6)',
      mdnsServices: ['_companion-link._tcp.local'],
    },
  };

  const withDisabled = resolveEffectiveDeviceCategory('192.168.1.50', macScanResult, 'ko', KO_LOCALE, {}, [disabledRule]);
  assert.equal(withDisabled.filterCategory, 'macos');

  const withEnabled = resolveEffectiveDeviceCategory('192.168.1.50', macScanResult, 'ko', KO_LOCALE, {}, [disabledRule, activeRule]);
  assert.equal(withEnabled.filterCategory, 'vm');
  assert.equal(withEnabled.matchedRuleId, 'r_active');

  const withManualOverride = resolveEffectiveDeviceCategory(
    '192.168.1.50',
    macScanResult,
    'ko',
    KO_LOCALE,
    { 'FA:11:22:33:44:55': 'linux' },
    [activeRule]
  );
  assert.equal(withManualOverride.filterCategory, 'linux');
  assert.equal(withManualOverride.isManualOverride, true);
});

test('Phase 2 [E2E Report Parity]: Basic & Commercial datasets match across Apple ID, OID Subtree, WSD, Custom Rules, JSON & CSV', () => {
  const customRules: ClassificationRule[] = [
    {
      id: 'rule_edge_pdu',
      name: 'Edge Rack PDU by OUI',
      enabled: true,
      field: 'ouiPrefix',
      matchType: 'prefix',
      value: 'CC:DD:EE',
      category: 'power',
      createdAt: '2026-12-28T00:00:00Z',
    },
  ];

  const results: Record<string, ScanResult> = {
    '192.168.50.10': {
      ip: '192.168.50.10',
      status: 'active',
      device: {
        ip: '192.168.50.10',
        mac: 'AC:BC:32:00:00:10',
        vendor: 'Apple, Inc.',
        mdns: 'DevPhone (model=iPhone16,2)',
        openPorts: [],
      },
    },
    '192.168.50.20': {
      ip: '192.168.50.20',
      status: 'active',
      device: {
        ip: '192.168.50.20',
        mac: '00:11:0A:00:00:20',
        vendor: 'Hewlett Packard',
        snmpSysObjectId: '1.3.6.1.4.1.11.2.3.9.1',
        openPorts: [80, 161, 9100],
      },
    },
    '192.168.50.30': {
      ip: '192.168.50.30',
      status: 'active',
      device: {
        ip: '192.168.50.30',
        mac: 'CC:DD:EE:00:00:30',
        vendor: 'Unknown Vendor',
        hostname: 'rack-a-node',
        openPorts: [80],
      },
    },
    '192.168.50.40': {
      ip: '192.168.50.40',
      status: 'active',
      device: {
        ip: '192.168.50.40',
        mac: '00:0A:B7:00:00:40',
        vendor: 'Unknown Vendor',
        sshBanner: 'SSH-2.0-OpenSSH_9.6p1 Ubuntu',
        ttl: 64,
        openPorts: [22],
      },
    },
  };

  const sharedInput = {
    scope: 'active' as const,
    sortBy: 'ip' as const,
    sortDir: 'asc' as const,
    subnet: '192.168.50',
    start: 1,
    end: 254,
    allIps: Object.keys(results),
    results,
    categoryOverrides: {},
    classificationRules: customRules,
    license: TEST_LICENSE,
    branding: getDefaultBranding('ko'),
    lang: 'ko' as const,
  };

  const basic = buildPreparedReportDataset(sharedInput);
  const comm = buildCommercialDataset(sharedInput);

  assert.equal(basic.rows.length, 4);
  assert.equal(comm.rows.length, 4);

  const expectedByIp: Record<string, string> = {
    '192.168.50.10': 'mobile',
    '192.168.50.20': 'printer',
    '192.168.50.30': 'power',
    '192.168.50.40': 'linux',
  };

  for (const ip of Object.keys(expectedByIp)) {
    const bRow = basic.rows.find((r) => r.ip === ip);
    const cRow = comm.rows.find((r) => r.ip === ip);
    assert.equal(bRow?.deviceCategory, expectedByIp[ip], `Basic report mismatch for ${ip}`);
    assert.equal(cRow?.deviceCategory, expectedByIp[ip], `Commercial report mismatch for ${ip}`);
  }

  // Verify Apple model & OS surfaced in report rows and category breakdown parity
  const iphoneRow = basic.rows.find((r) => r.ip === '192.168.50.10');
  const commIphoneRow = comm.rows.find((r) => r.ip === '192.168.50.10');
  assert.equal(iphoneRow?.deviceModel, 'iPhone 15 Pro Max');
  assert.equal(commIphoneRow?.deviceModel, 'iPhone 15 Pro Max');
  assert.equal(iphoneRow?.os, 'Apple iOS');
  assert.deepEqual(basic.categoryBreakdown, comm.categoryBreakdown);

  // Verify JSON & CSV export include classified rows cleanly
  const reportConfig = getDefaultReportConfig('ko');
  const jsonReport = JSON.parse(generateJsonReportString(basic, reportConfig));
  assert.equal(jsonReport.devices.length, 4);
  assert.equal(jsonReport.devices.find((d: any) => d.ip === '192.168.50.30')?.deviceCategory, 'power');
  const csvReport = generateCsvReportString(basic, reportConfig);
  assert.match(csvReport, /192\.168\.50\.10/);
  assert.match(csvReport, /192\.168\.50\.20/);
});

