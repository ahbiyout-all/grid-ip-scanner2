import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeDeviceCategoryStats,
  doesResultMatchCategoryFilter,
  lookupDeviceCategoryOverride,
  resolveEffectiveDeviceCategory,
} from '../services/deviceCategoryFilterUtils';
import {
  getStoredCategoryOverrides,
  removeCategoryOverride,
  saveCategoryOverride,
  syncCategoryOverridesWithBackend,
} from '../services/deviceCategoryOverrideStore';
import { buildPreparedReportDataset, getDefaultBranding } from '../services/reportBasicService';
import type { LicenseInfo, ScanResult } from '../types';

const FREE_LICENSE: LicenseInfo = {
  tier: 'free',
  status: 'active',
  machineId: 'TEST-MACHINE',
  features: {
    visualGrid: true,
    basicScan: true,
    basicExport: true,
    snapshotDiff: false,
    autoScheduler: false,
    intruderGuard: false,
    remoteBootWoL: false,
    reportAuditExport: false,
    customBranding: false,
    portAuditFull: false,
    multiSubnetLimit: 2,
    cidrMaxHosts: 512,
    snmpL2Mapping: false,
    batchOpsQueue: false,
  },
} as unknown as LicenseInfo;

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mock = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mock,
    configurable: true,
  });
  return mock;
}

test('manual device category overrides persist by MAC and fall back to IP', () => {
  const mock = installMockLocalStorage();
  mock.clear();

  saveCategoryOverride('aa-bb-cc-dd-ee-ff', '192.168.1.50', 'plc');
  let stored = getStoredCategoryOverrides();
  assert.equal(stored['AA:BB:CC:DD:EE:FF'], 'plc');
  assert.equal(lookupDeviceCategoryOverride(stored, 'aa:bb:cc:dd:ee:ff', '192.168.1.99'), 'plc');

  // IP fallback when MAC is unknown
  saveCategoryOverride('Unknown', '192.168.1.77', 'hvac');
  stored = getStoredCategoryOverrides();
  assert.equal(lookupDeviceCategoryOverride(stored, undefined, '192.168.1.77'), 'hvac');

  // Saving with a real MAC removes stale IP fallback entry for that IP
  saveCategoryOverride('11:22:33:44:55:66', '192.168.1.77', 'power');
  stored = getStoredCategoryOverrides();
  assert.equal(stored['IP:192.168.1.77'], undefined);
  assert.equal(stored['11:22:33:44:55:66'], 'power');

  // Removing restores clean state
  removeCategoryOverride('11:22:33:44:55:66', '192.168.1.77');
  stored = getStoredCategoryOverrides();
  assert.equal(lookupDeviceCategoryOverride(stored, '11:22:33:44:55:66', '192.168.1.77'), undefined);
});

test('overrides take precedence across resolution, filtering, stats, and report generation', () => {
  const results: Record<string, ScanResult> = {
    '192.168.0.10': {
      ip: '192.168.0.10',
      status: 'active',
      device: {
        ip: '192.168.0.10',
        mac: '00:11:22:33:44:55',
        vendor: 'Unknown Vendor',
        hostname: 'unit-01',
        openPorts: [80],
      },
    },
    '192.168.0.20': {
      ip: '192.168.0.20',
      status: 'active',
      device: {
        ip: '192.168.0.20',
        mac: 'AA:BB:CC:00:00:20',
        vendor: 'HP Inc.',
        hostname: 'office-printer',
        openPorts: [9100],
      },
    },
  };
  const overrides = {
    '00:11:22:33:44:55': 'plc' as const,
    'AA:BB:CC:00:00:20': 'copier' as const,
  };

  const resolved10 = resolveEffectiveDeviceCategory('192.168.0.10', results['192.168.0.10'], 'ko', undefined, overrides);
  assert.equal(resolved10.filterCategory, 'plc');
  assert.equal(resolved10.isManualOverride, true);
  assert.equal(resolved10.autoCategory, 'generic');

  assert.equal(doesResultMatchCategoryFilter('192.168.0.10', results['192.168.0.10'], 'plc', 'ko', undefined, overrides), true);
  assert.equal(doesResultMatchCategoryFilter('192.168.0.10', results['192.168.0.10'], 'generic', 'ko', undefined, overrides), false);

  const stats = computeDeviceCategoryStats(['192.168.0.10', '192.168.0.20'], results, 'ko', undefined, overrides);
  assert.equal(stats.byCategory.plc, 1);
  assert.equal(stats.byCategory.copier, 1);
  assert.equal(stats.byCategory.printer, 0);

  const dataset = buildPreparedReportDataset({
    scope: 'active',
    sortBy: 'ip',
    sortDir: 'asc',
    subnet: '192.168.0',
    start: 1,
    end: 254,
    allIps: ['192.168.0.10', '192.168.0.20'],
    results,
    categoryOverrides: overrides,
    license: FREE_LICENSE,
    branding: getDefaultBranding('ko'),
    lang: 'ko',
  });

  const row10 = dataset.rows.find((r) => r.ip === '192.168.0.10');
  const row20 = dataset.rows.find((r) => r.ip === '192.168.0.20');
  assert.equal(row10?.deviceCategory, 'plc');
  assert.equal(row20?.deviceCategory, 'copier');
  assert.equal(dataset.categoryBreakdown.some((c) => c.categoryId === 'plc' && c.count === 1), true);
  assert.equal(dataset.categoryBreakdown.some((c) => c.categoryId === 'copier' && c.count === 1), true);
});

test('syncCategoryOverridesWithBackend merges backend entries, preserves local edits, and pushes back diffs', async () => {
  const mockStorage = installMockLocalStorage();
  mockStorage.clear();
  saveCategoryOverride('AA:BB:CC:DD:EE:01', '192.168.1.1', 'plc');

  const origFetch = globalThis.fetch;
  const origWindow = (globalThis as { window?: unknown }).window;
  const calls: Array<{ url: string; method: string; body?: string }> = [];

  Object.defineProperty(globalThis, 'window', {
    value: { location: { origin: 'http://127.0.0.1:3030', protocol: 'http:', hostname: '127.0.0.1', port: '3030' } },
    configurable: true,
  });

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined });
    if (method === 'GET') {
      return new Response(
        JSON.stringify({
          'AA:BB:CC:DD:EE:01': 'generic',
          'AA:BB:CC:DD:EE:02': 'hvac',
          'BAD:KEY': 'not_a_real_category',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const merged = await syncCategoryOverridesWithBackend();
    assert.equal(merged['AA:BB:CC:DD:EE:01'], 'plc');
    assert.equal(merged['AA:BB:CC:DD:EE:02'], 'hvac');
    assert.equal((merged as Record<string, string>)['BAD:KEY'], undefined);

    const stored = getStoredCategoryOverrides();
    assert.deepEqual(stored, merged);

    // Wait one microtask tick for fire-and-forget POST push-back
    await new Promise((r) => setTimeout(r, 0));
    const postCall = calls.find((c) => c.method === 'POST' && c.url.includes('/api/category-overrides'));
    assert.ok(postCall, 'expected POST push-back to /api/category-overrides');
    assert.deepEqual(JSON.parse(postCall.body || '{}'), {
      'AA:BB:CC:DD:EE:01': 'plc',
      'AA:BB:CC:DD:EE:02': 'hvac',
    });
  } finally {
    globalThis.fetch = origFetch;
    if (origWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true });
    }
  }
});

