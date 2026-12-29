import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDeviceCategoryStats,
  DEVICE_CATEGORY_METADATA,
  doesResultMatchCategoryFilter,
  getCategoryPillThemeClasses,
  normalizeDeviceCategoryToFilterId,
  resolveEffectiveDeviceCategory,
} from '../services/deviceCategoryFilterUtils';
import {
  buildPreparedReportDataset,
  generateCsvReportString,
  generateJsonReportString,
  generateMarkdownReportString,
  generatePrintableAuditHtml,
  getDefaultBranding,
  getDefaultReportConfig,
} from '../services/reportBasicService';
import {
  buildPreparedReportDataset as buildCenterDataset,
  generateMarkdownReportString as generateCenterMarkdown,
} from '../commercial/frontend/services/reportCenterService';
import { LicenseInfo, ScanResult } from '../types';

function makeScanResult(
  ip: string,
  overrides: Partial<NonNullable<ScanResult['device']>>
): ScanResult {
  return {
    ip,
    status: 'active',
    device: {
      ip,
      mac: '00:11:22:33:44:55',
      vendor: 'Generic Vendor',
      hostname: 'host',
      latency: 4,
      openPorts: [],
      ...overrides,
    },
  };
}

function makeProLicense(): LicenseInfo {
  return {
    tier: 'pro',
    licenseType: 'pro',
    licensedTo: 'QA Lab',
    maxSubnets: 10,
    features: {
      visualGrid: true,
      fastPing: true,
      ouiLookup: true,
      portScanDeep: true,
      diffCompare: true,
      autoMonitor: true,
      exportReport: true,
      multiSubnet: true,
      remoteBoot: true,
      intruderDetection: true,
    },
    bindingStatus: 'valid',
    hybridMode: 'online_verified',
    signatureVerified: true,
    backendAuthoritative: true,
  };
}

test('resolveEffectiveDeviceCategory classifies granular network, office, and facility devices including SNMP evidence', () => {
  const switchRes = makeScanResult('192.168.10.254', {
    vendor: 'Advantech',
    udp161Open: true,
    snmpSysDescr: 'Advantech EKI-7712G-4FMPI Industrial Managed Ethernet Switch',
    openPorts: [80, 161],
  });
  assert.equal(resolveEffectiveDeviceCategory('192.168.10.254', switchRes, 'ko').filterCategory, 'switch');

  const copierRes = makeScanResult('192.168.10.30', {
    vendor: 'Ricoh',
    hostname: 'ricoh-im-c3000',
    webTitle: 'RICOH IM C3000 Web Image Monitor',
    openPorts: [80, 9100],
  });
  assert.equal(resolveEffectiveDeviceCategory('192.168.10.30', copierRes, 'ko').filterCategory, 'copier');

  const faxRes = makeScanResult('192.168.10.31', {
    vendor: 'Brother Industries',
    hostname: 'fax-office-1f',
    webTitle: 'Super G3 Network Fax Server',
    openPorts: [80, 9100],
  });
  assert.equal(resolveEffectiveDeviceCategory('192.168.10.31', faxRes, 'ko').filterCategory, 'fax');

  const hvacRes = makeScanResult('192.168.10.40', {
    vendor: 'Daikin Industries',
    hostname: 'daikin-vrv-bacnet',
    openPorts: [80, 47808],
  });
  assert.equal(resolveEffectiveDeviceCategory('192.168.10.40', hvacRes, 'ko').filterCategory, 'hvac');

  const powerRes = makeScanResult('192.168.10.50', {
    vendor: 'APC by Schneider Electric',
    hostname: 'rack-ups-01',
    webTitle: 'APC Smart-UPS Network Management Card',
    openPorts: [80, 161],
  });
  assert.equal(resolveEffectiveDeviceCategory('192.168.10.50', powerRes, 'ko').filterCategory, 'power');

  const tvRes = makeScanResult('192.168.10.60', {
    vendor: 'LG Electronics',
    hostname: 'lg-webos-signage',
    mdns: '_airplay._tcp.local',
    webTitle: 'LG WebOS Signage TV',
    openPorts: [3000, 8008],
  });
  assert.equal(resolveEffectiveDeviceCategory('192.168.10.60', tvRes, 'ko').filterCategory, 'tv');
});

test('normalizeDeviceCategoryToFilterId folds mobile OS subtypes cleanly and preserves bilingual metadata', () => {
  assert.equal(normalizeDeviceCategoryToFilterId('apple_mobile'), 'mobile');
  assert.equal(normalizeDeviceCategoryToFilterId('android'), 'mobile');
  assert.equal(normalizeDeviceCategoryToFilterId('hvac'), 'hvac');
  assert.equal(normalizeDeviceCategoryToFilterId('unknown_foo'), 'generic');

  for (const meta of DEVICE_CATEGORY_METADATA) {
    assert.ok(meta.labelKo.length > 0);
    assert.ok(meta.labelEn.length > 0);
    assert.ok(meta.shortKo.length > 0);
    assert.ok(meta.shortEn.length > 0);
  }
});

test('computeDeviceCategoryStats and doesResultMatchCategoryFilter accurately aggregate counts and percentages', () => {
  const results: Record<string, ScanResult> = {
    '192.168.10.1': makeScanResult('192.168.10.1', { vendor: 'Cisco Systems', hostname: 'core-sw01', openPorts: [22, 161], udp161Open: true }),
    '192.168.10.2': makeScanResult('192.168.10.2', { vendor: 'Xerox', hostname: 'workcentre-7845', openPorts: [80, 9100] }),
    '192.168.10.3': makeScanResult('192.168.10.3', { vendor: 'Daikin Industries', hostname: 'ac-controller', openPorts: [47808] }),
    '192.168.10.4': makeScanResult('192.168.10.4', { vendor: 'Eaton', hostname: 'pdu-rack2', openPorts: [80, 161], webTitle: 'Eaton ePDU' }),
  };
  const ips = Object.keys(results);
  const stats = computeDeviceCategoryStats(ips, results, 'en');

  assert.equal(stats.totalActive, 4);
  assert.equal(stats.byCategory.switch, 1);
  assert.equal(stats.byCategory.copier, 1);
  assert.equal(stats.byCategory.hvac, 1);
  assert.equal(stats.byCategory.power, 1);
  assert.equal(stats.detectedCategoriesCount, 4);
  assert.equal(doesResultMatchCategoryFilter('192.168.10.2', results['192.168.10.2'], 'copier', 'en'), true);
  assert.equal(doesResultMatchCategoryFilter('192.168.10.2', results['192.168.10.2'], 'hvac', 'en'), false);
  assert.equal(doesResultMatchCategoryFilter('192.168.10.2', results['192.168.10.2'], 'all', 'en'), true);
});

test('getCategoryPillThemeClasses produces distinct high-contrast tokens across all 4 themes', () => {
  const themes: Array<'beige' | 'white' | 'gray' | 'dark'> = ['beige', 'white', 'gray', 'dark'];
  for (const t of themes) {
    const idle = getCategoryPillThemeClasses('cyan', false, t);
    const active = getCategoryPillThemeClasses('cyan', true, t);
    assert.ok(idle.length > 0);
    assert.ok(active.includes('text-white'));
    if (t === 'beige' || t === 'white') {
      assert.ok(idle.includes('text-cyan-900'));
    } else {
      assert.ok(idle.includes('text-cyan-300'));
    }
  }
});

test('Report pipeline includes granular categoryBreakdown and deviceCategory across JSON, Markdown, CSV, and HTML', () => {
  const results: Record<string, ScanResult> = {
    '10.0.0.254': makeScanResult('10.0.0.254', {
      vendor: 'Tenda',
      hostname: 'sw-floor2',
      udp161Open: true,
      snmpSysDescr: 'Tenda TEGManaged Gigabit Switch',
      openPorts: [80, 161],
    }),
    '10.0.0.50': makeScanResult('10.0.0.50', {
      vendor: 'APC',
      hostname: 'ups-server-room',
      webTitle: 'APC Smart-UPS 3000',
      openPorts: [80],
    }),
  };

  const config = getDefaultReportConfig();
  const branding = getDefaultBranding('ko');
  const allIps = ['10.0.0.50', '10.0.0.254'];
  const dataset = buildPreparedReportDataset({
    results,
    aliases: {},
    detectedConflicts: new Map(),
    detectedIntruders: [],
    softTrustedDevices: [],
    subnet: '10.0.0',
    start: 1,
    end: 254,
    allIps,
    filteredIps: allIps,
    searchQuery: '',
    scope: 'active',
    sortBy: 'ip',
    sortDir: 'asc',
    vlanTag: '',
    license: makeProLicense(),
    branding,
    config,
    lang: 'ko',
  });

  assert.ok(dataset.categoryBreakdown.length >= 2);
  assert.ok(dataset.categoryBreakdown.some((c) => c.categoryId === 'switch' && c.count === 1));
  assert.ok(dataset.categoryBreakdown.some((c) => c.categoryId === 'power' && c.count === 1));
  assert.ok(dataset.rows.every((d) => Boolean(d.deviceCategory)));

  const jsonParsed = JSON.parse(generateJsonReportString(dataset, config));
  assert.ok(Array.isArray(jsonParsed.analytics.categoryBreakdown));
  assert.ok(jsonParsed.analytics.categoryBreakdown.some((c: any) => c.categoryId === 'power'));

  const md = generateMarkdownReportString(dataset, config);
  assert.ok(md.includes('장비 분류 분포'));

  const csv = generateCsvReportString(dataset, config);
  assert.ok(csv.includes('장비 분류 요약'));

  const html = generatePrintableAuditHtml(dataset, config);
  assert.ok(html.includes('세분화된 장비 분류 현황'));

  const centerDataset = buildCenterDataset({
    results,
    aliases: {},
    detectedConflicts: new Map(),
    detectedIntruders: [],
    softTrustedDevices: [],
    subnet: '10.0.0',
    start: 1,
    end: 254,
    allIps,
    filteredIps: allIps,
    searchQuery: '',
    scope: 'active',
    sortBy: 'ip',
    sortDir: 'asc',
    vlanTag: '',
    license: makeProLicense(),
    branding,
    config,
    lang: 'ko',
  });
  const mdOut = generateCenterMarkdown(centerDataset, config);
  assert.ok(mdOut.length > 0);
  assert.ok(centerDataset.categoryBreakdown.length > 0);
});
