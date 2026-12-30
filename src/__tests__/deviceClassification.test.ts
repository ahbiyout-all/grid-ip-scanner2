import { describe, expect, it } from 'vitest';
import { analyzeMacStructure, classifyDeviceHybrid } from '../../services/ouiClassifier';
import {
  computeDeviceCategoryStats,
  doesResultMatchCategoryFilter,
  lookupDeviceCategoryOverride,
  normalizeDeviceCategoryToFilterId,
  resolveEffectiveDeviceCategory,
} from '../../services/deviceCategoryFilterUtils';
import {
  PRESET_CLASSIFICATION_RULE_PACKS,
  addClassificationRule,
  applyPresetClassificationRulePack,
  exportClassificationRulesJson,
  importClassificationRulesJson,
  matchClassificationRule,
  removeClassificationRule,
  toggleClassificationRule,
  type ClassificationRule,
} from '../../services/classificationRulesStore';
import type { ScanResult } from '../../types';

describe('ouiClassifier — MAC structure & hybrid device heuristics', () => {
  it('distinguishes global MA-L, randomized LAA, virtual NIC LAA-VM, and malformed MACs', () => {
    const globalMac = analyzeMacStructure('00:1A:2B:3C:4D:5E');
    expect(globalMac.isRandomizedMac).toBe(false);
    expect(globalMac.isMulticast).toBe(false);
    expect(globalMac.ouiPrefix).toBe('00:1A:2B');

    const randomMac = analyzeMacStructure('DE:AD:BE:EF:00:01');
    expect(randomMac.isRandomizedMac).toBe(true);
    expect(randomMac.ouiBlockType).toBe('LAA');

    const dockerMac = analyzeMacStructure('02:42:AC:11:00:02');
    expect(dockerMac.knownVirtualNicVendor).toContain('Docker');
    expect(dockerMac.ouiBlockType).toBe('LAA-VM');
    expect(dockerMac.isRandomizedMac).toBe(false);

    const vmwareMac = analyzeMacStructure('00:50:56:AA:BB:CC');
    expect(vmwareMac.knownVirtualNicVendor).toContain('VMware');
    expect(vmwareMac.isRandomizedMac).toBe(false);

    const invalidMac = analyzeMacStructure('ZZ');
    expect(invalidMac.ouiBlockType).toBe('UNKNOWN');
  });

  it('classifies enterprise switches, routers, printers, CCTV cameras, NAS, and VMs accurately', () => {
    const sw = classifyDeviceHybrid('Cisco Systems, Inc.', [22, 161], { lang: 'en' }, {
      lang: 'en',
      udp161Open: true,
      snmpSysDescr: 'Cisco IOS Software, Catalyst 2960-X Switch',
    });
    expect(sw.deviceCategory).toBe('switch');
    expect(sw.confidenceTier).toBe('high');

    const router = classifyDeviceHybrid('EFM Networks', [80], { lang: 'en' }, {
      lang: 'en',
      hostname: 'ipTIME-A8004T',
      webTitle: 'ipTIME Router Admin',
      ip: '192.168.1.1',
    });
    expect(router.deviceCategory).toBe('router');

    const printer = classifyDeviceHybrid('Epson', [80, 631, 9100], { lang: 'en' }, {
      lang: 'en',
      hostname: 'EPSON-L6290',
    });
    expect(printer.deviceCategory).toBe('printer');

    const cctv = classifyDeviceHybrid('Hikvision Digital Technology', [80, 554], { lang: 'en' }, {
      lang: 'en',
      hostname: 'ipcam-lobby',
    });
    expect(cctv.deviceCategory).toBe('cctv');

    const nas = classifyDeviceHybrid('Synology Incorporated', [80, 443, 5000, 445], { lang: 'en' }, {
      lang: 'en',
      hostname: 'DiskStation-NAS',
      webTitle: 'Synology DiskStation',
    });
    expect(nas.deviceCategory).toBe('nas');

    const vm = classifyDeviceHybrid('Unknown', [22], { lang: 'en' }, {
      lang: 'en',
      mac: '00:50:56:12:34:56',
      hostname: 'app-worker-01',
    });
    expect(vm.deviceCategory).toBe('vm');
  });

  it('classifies Windows, macOS, Linux, and mobile endpoints with sensible fallbacks', () => {
    const win = classifyDeviceHybrid('Dell Inc.', [135, 139, 445, 3389], { lang: 'en' }, {
      lang: 'en',
      hostname: 'DESKTOP-FINANCE01',
      ttl: 128,
    });
    expect(win.deviceCategory).toBe('windows');

    const mac = classifyDeviceHybrid('Apple, Inc.', [22, 548], { lang: 'en' }, {
      lang: 'en',
      hostname: 'MacBook-Pro.local',
      mdns: 'MacBook-Pro.local',
    });
    expect(mac.deviceCategory).toBe('macos');

    const generic = classifyDeviceHybrid('', [], { lang: 'ko' }, { lang: 'ko' });
    expect(generic.deviceCategory).toBe('generic');
    expect(generic.confidenceTier).toBe('low');
  });
});

describe('deviceCategoryFilterUtils & classificationRulesStore', () => {
  const sampleResults: Record<string, ScanResult> = {
    '192.168.1.10': {
      ip: '192.168.1.10',
      status: 'active',
      device: {
        ip: '192.168.1.10',
        mac: 'AA:BB:CC:11:22:33',
        hostname: 'OFFICE-MFP-01',
        vendor: 'Unknown Vendor',
        openPorts: [80, 9100],
      },
    },
    '192.168.1.20': {
      ip: '192.168.1.20',
      status: 'active',
      device: {
        ip: '192.168.1.20',
        mac: '00:11:22:33:44:55',
        hostname: 'UPS-FLOOR2',
        vendor: 'APC',
        openPorts: [80, 161],
      },
    },
  };

  it('normalizes mobile subcategories into the unified mobile filter id', () => {
    expect(normalizeDeviceCategoryToFilterId('apple_mobile')).toBe('mobile');
    expect(normalizeDeviceCategoryToFilterId('android')).toBe('mobile');
    expect(normalizeDeviceCategoryToFilterId('invalid_id')).toBe('generic');
  });

  it('respects precedence: manual override > custom rule > auto classification', () => {
    const customRule: ClassificationRule = {
      id: 'rule-mfp',
      name: 'MFP Prefix',
      enabled: true,
      field: 'hostname',
      matchType: 'prefix',
      value: 'OFFICE-MFP',
      category: 'copier',
      createdAt: new Date().toISOString(),
    };

    const byRule = resolveEffectiveDeviceCategory(
      '192.168.1.10',
      sampleResults['192.168.1.10'],
      'en',
      undefined,
      undefined,
      [customRule]
    );
    expect(byRule.filterCategory).toBe('copier');
    expect(byRule.matchedRuleId).toBe('rule-mfp');
    expect(byRule.isManualOverride).toBe(false);

    const byOverride = resolveEffectiveDeviceCategory(
      '192.168.1.10',
      sampleResults['192.168.1.10'],
      'en',
      undefined,
      { 'AA:BB:CC:11:22:33': 'fax' },
      [customRule]
    );
    expect(byOverride.filterCategory).toBe('fax');
    expect(byOverride.isManualOverride).toBe(true);
    expect(lookupDeviceCategoryOverride({ 'AA:BB:CC:11:22:33': 'fax' }, 'aa-bb-cc-11-22-33')).toBe('fax');
  });

  it('computes accurate category counts and matches filters', () => {
    expect(
      doesResultMatchCategoryFilter('192.168.1.20', sampleResults['192.168.1.20'], 'all', 'en', undefined, undefined, [])
    ).toBe(true);

    const stats = computeDeviceCategoryStats(
      ['192.168.1.10', '192.168.1.20'],
      sampleResults,
      'en',
      undefined,
      { 'AA:BB:CC:11:22:33': 'printer', '00:11:22:33:44:55': 'power' },
      []
    );
    expect(stats.totalActive).toBe(2);
    expect(stats.byCategory.printer).toBe(1);
    expect(stats.byCategory.power).toBe(1);
    expect(stats.detectedCategoriesCount).toBe(2);
    expect(stats.items.find((i) => i.id === 'printer')?.sharePct).toBe('50.0');
  });

  it('supports rule matching modes, CRUD persistence, JSON roundtrip, and preset packs', () => {
    const dev = { ip: '192.168.1.77', hostname: 'CAM-LOBBY-01', vendor: 'Hanwha Vision', openPorts: [554] };
    expect(
      matchClassificationRule(
        { id: '1', name: 'Contains', enabled: true, field: 'vendor', matchType: 'contains', value: 'hanwha', category: 'cctv', createdAt: new Date().toISOString() },
        dev
      )
    ).toBe(true);
    expect(
      matchClassificationRule(
        { id: '2', name: 'Equals', enabled: true, field: 'hostname', matchType: 'equals', value: 'CAM-LOBBY-01', category: 'cctv', createdAt: new Date().toISOString() },
        dev
      )
    ).toBe(true);
    expect(
      matchClassificationRule(
        { id: '3', name: 'Disabled', enabled: false, field: 'hostname', matchType: 'prefix', value: 'CAM', category: 'cctv', createdAt: new Date().toISOString() },
        dev
      )
    ).toBe(false);

    let rules = addClassificationRule({
      name: 'Lobby Cam',
      field: 'hostname',
      matchType: 'prefix',
      value: 'CAM-',
      category: 'cctv',
    });
    expect(rules).toHaveLength(1);
    rules = toggleClassificationRule(rules[0].id);
    expect(rules[0].enabled).toBe(false);

    const exported = exportClassificationRulesJson(rules);
    const imported = importClassificationRulesJson(exported);
    expect(imported).toHaveLength(1);
    expect(imported[0].name).toBe('Lobby Cam');

    rules = removeClassificationRule(rules[0].id);
    expect(rules).toHaveLength(0);

    const packId = PRESET_CLASSIFICATION_RULE_PACKS[0].id;
    const presetResult = applyPresetClassificationRulePack(packId);
    expect(presetResult.addedCount).toBeGreaterThan(0);
    expect(presetResult.rules.length).toBeGreaterThan(0);
  });
});
