import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BEACON_SAFE_MAX_BYTES,
  buildGridRangeKey,
  clearSavedScanSessionFromLocalStorage,
  compactScanResultsForStorage,
  extractProcessedIpsFromResults,
  hasScannedResultsData,
  loadSavedSessionUpdatedAtMs,
  persistScanSessionToLocalStorage,
  restoreScanResultsForConfig,
  sanitizeFilterMode,
  SCAN_SESSION_STORAGE_KEYS,
  serializeUiSessionPayload,
} from '../services/scanSessionPersistence';
import { NetworkConfig, ScanResult } from '../types';

function createMemoryStorage(options?: { failOnKeyIfLengthExceeds?: Record<string, number> }): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      const limit = options?.failOnKeyIfLengthExceeds?.[key];
      if (typeof limit === 'number' && value.length > limit) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(key, value);
    },
  };
}

test('buildGridRangeKey produces identical key across initial ref and range-sync effect for /24 and CIDR configs', () => {
  const default24: NetworkConfig = { subnet: '192.168.0', start: 1, end: 254, timeout: 1000 };
  const normalizedFromEffect = buildGridRangeKey({
    cidr: default24.cidr,
    subnet: default24.subnet,
    start: default24.start,
    end: default24.end,
  });
  const keyFromMountRef = buildGridRangeKey(default24);
  assert.equal(keyFromMountRef, '192.168.0.0/24:1:254');
  assert.equal(keyFromMountRef, normalizedFromEffect);

  const explicitCidr: NetworkConfig = {
    subnet: '10.20.0.0/22',
    cidr: '10.20.0.0/22',
    start: 1,
    end: 254,
    timeout: 1000,
  };
  assert.equal(buildGridRangeKey(explicitCidr), '10.20.0.0/22:cidr');
});

test('compactScanResultsForStorage and restoreScanResultsForConfig preserve scanned results across tray restore', () => {
  const cfg: NetworkConfig = { subnet: '192.168.0', start: 1, end: 254, timeout: 1000 };
  const fullGrid: Record<string, ScanResult> = {};
  for (let i = 1; i <= 254; i++) {
    fullGrid[`192.168.0.${i}`] = { ip: `192.168.0.${i}`, status: 'idle' };
  }
  fullGrid['192.168.0.1'] = {
    ip: '192.168.0.1',
    status: 'active',
    device: {
      ip: '192.168.0.1',
      mac: 'AA:BB:CC:DD:EE:01',
      vendor: 'Cisco',
      hostname: 'gw-core',
      classificationReasons: ['SNMP sysObjectID match', 'OUI prefix match'],
    },
  };
  fullGrid['192.168.0.50'] = { ip: '192.168.0.50', status: 'inactive', missCount: 2 };
  fullGrid['192.168.0.77'] = { ip: '192.168.0.77', status: 'scanning' };

  const compacted = compactScanResultsForStorage(fullGrid);
  assert.equal(Object.keys(compacted).length, 2);
  assert.equal(compacted['192.168.0.1']?.status, 'active');
  assert.equal(compacted['192.168.0.50']?.status, 'inactive');
  assert.equal(compacted['192.168.0.50']?.missCount, 2);
  assert.equal(compacted['192.168.0.77'], undefined);

  const restored = restoreScanResultsForConfig(compacted, cfg);
  assert.equal(Object.keys(restored).length, 254);
  assert.equal(restored['192.168.0.1']?.status, 'active');
  assert.equal(restored['192.168.0.1']?.device?.hostname, 'gw-core');
  assert.equal(restored['192.168.0.50']?.status, 'inactive');
  assert.equal(restored['192.168.0.77']?.status, 'idle');

  assert.equal(hasScannedResultsData(restored), true);
  const processed = extractProcessedIpsFromResults(restored);
  assert.equal(processed.size, 2);
  assert.equal(processed.has('192.168.0.1'), true);
  assert.equal(processed.has('192.168.0.50'), true);
});

test('persistScanSessionToLocalStorage handles quota pressure with activeOnly and metadata stripping fallbacks', () => {
  const cfg: NetworkConfig = { subnet: '192.168.1', start: 1, end: 254, timeout: 1000 };
  const results: Record<string, ScanResult> = {};
  for (let i = 1; i <= 120; i++) {
    results[`192.168.1.${i}`] = { ip: `192.168.1.${i}`, status: 'inactive', missCount: 1 };
  }
  results['192.168.1.10'] = {
    ip: '192.168.1.10',
    status: 'active',
    device: {
      ip: '192.168.1.10',
      mac: '11:22:33:44:55:66',
      vendor: 'Synology',
      hostname: 'nas01',
      classificationReasons: Array.from({ length: 40 }, (_, idx) => `long diagnostic reason ${idx}`),
    },
  };

  // Tight cap rejects full (inactive + active + classificationReasons) payload,
  // forcing fallback to activeOnly -> activeOnly + stripHeavyMetadata.
  const tightStorage = createMemoryStorage({
    failOnKeyIfLengthExceeds: {
      [SCAN_SESSION_STORAGE_KEYS.results]: 350,
    },
  });
  tightStorage.setItem('grid_subnet_results_cache_v1', 'cached-subnets');

  const ok = persistScanSessionToLocalStorage(
    {
      updatedAtMs: 1734000000123,
      config: cfg,
      results,
      searchTerm: 'nas',
      filterMode: 'active',
      selectedIp: '192.168.1.10',
      hasStartedScan: true,
      showSummary: true,
      elapsedTime: 12,
      lastScanDurationMs: 4200,
      lastScanStartedAt: 1734000000000,
      lastScanEndedAt: 1734000004200,
    },
    tightStorage
  );

  assert.equal(ok, true);
  assert.equal(tightStorage.getItem(SCAN_SESSION_STORAGE_KEYS.searchTerm), 'nas');
  assert.equal(tightStorage.getItem(SCAN_SESSION_STORAGE_KEYS.filterMode), 'active');
  assert.equal(tightStorage.getItem(SCAN_SESSION_STORAGE_KEYS.selectedIp), '192.168.1.10');
  assert.equal(tightStorage.getItem(SCAN_SESSION_STORAGE_KEYS.userConfigSet), 'true');
  assert.equal(loadSavedSessionUpdatedAtMs(tightStorage), 1734000000123);

  const savedResults = JSON.parse(tightStorage.getItem(SCAN_SESSION_STORAGE_KEYS.results) || '{}') as Record<
    string,
    ScanResult
  >;
  assert.equal(savedResults['192.168.1.10']?.status, 'active');
  assert.equal(savedResults['192.168.1.10']?.device?.hostname, 'nas01');
  assert.equal(savedResults['192.168.1.10']?.device?.classificationReasons, undefined);

  clearSavedScanSessionFromLocalStorage(tightStorage);
  assert.equal(tightStorage.getItem(SCAN_SESSION_STORAGE_KEYS.results), null);
  assert.equal(tightStorage.getItem(SCAN_SESSION_STORAGE_KEYS.filterMode), null);
  assert.equal(loadSavedSessionUpdatedAtMs(tightStorage), 0);
  assert.equal(sanitizeFilterMode('intruder'), 'intruder');
  assert.equal(sanitizeFilterMode('l2_mapped'), 'l2_mapped');
  assert.equal(sanitizeFilterMode('unexpected-mode'), 'all');
});

test('serializeUiSessionPayload keeps unload beacon payload under 64KB browser limit even for /22 scans', () => {
  const cfg: NetworkConfig = { subnet: '10.20.0.0/22', cidr: '10.20.0.0/22', start: 1, end: 254, timeout: 800 };
  const hugeResults: Record<string, ScanResult> = {};
  for (let block = 0; block < 4; block++) {
    for (let host = 1; host <= 254; host++) {
      const ip = `10.20.${block}.${host}`;
      if (host % 3 === 0) {
        hugeResults[ip] = {
          ip,
          status: 'active',
          device: {
            ip,
            mac: `AA:BB:CC:0${block}:${String(host % 99).padStart(2, '0')}:11`,
            vendor: 'Cisco Systems',
            hostname: `host-${block}-${host}`,
            latency: 4,
            classificationReasons: Array.from({ length: 12 }, (_, idx) => `Detailed classification signal #${idx}`),
            mdnsServices: ['_http._tcp.local', '_workstation._tcp.local'],
          },
        };
      } else {
        hugeResults[ip] = { ip, status: 'inactive', missCount: 1 };
      }
    }
  }

  const beaconPayload = serializeUiSessionPayload(
    {
      updatedAtMs: 1734000009999,
      config: cfg,
      results: hugeResults,
      searchTerm: 'cisco',
      filterMode: 'active',
      selectedIp: '10.20.0.3',
      hasStartedScan: true,
      showSummary: false,
      elapsedTime: 18,
      lastScanDurationMs: 5200,
      lastScanStartedAt: 1734000000000,
      lastScanEndedAt: 1734000005200,
      activeSubnetId: 'corp-22',
    },
    { maxBytes: BEACON_SAFE_MAX_BYTES }
  );

  const byteLen = new TextEncoder().encode(beaconPayload).length;
  assert.ok(byteLen <= BEACON_SAFE_MAX_BYTES, `Expected beacon payload <= ${BEACON_SAFE_MAX_BYTES} bytes, got ${byteLen}`);
  const parsed = JSON.parse(beaconPayload);
  assert.equal(parsed.searchTerm, 'cisco');
  assert.equal(parsed.activeSubnetId, 'corp-22');
  assert.ok(Object.keys(parsed.results).length > 50);
});
