import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDetachedTopologyWindowUrl,
  compactTopologySyncResults,
  deserializeConflictsMap,
  loadTopologySnapshotFromStorage,
  publishTopologyMessage,
  saveTopologySnapshotToStorage,
  serializeConflictsMap,
  subscribeTopologySync,
  type TopologySyncMessage,
  type TopologySyncSnapshot,
} from '../services/topologyWindowSync';
import type { ResolvedFeatureGates, ScanResult } from '../types';
import type { ConflictInfo } from '../services/conflictDetector';

test('buildDetachedTopologyWindowUrl constructs detached window query URL cleanly', () => {
  assert.equal(buildDetachedTopologyWindowUrl(''), '?window=topology');
  assert.equal(
    buildDetachedTopologyWindowUrl('http://127.0.0.1:3000/?lang=ko'),
    'http://127.0.0.1:3000/?lang=ko&window=topology'
  );
  assert.equal(
    buildDetachedTopologyWindowUrl('https://example.com/scanner?window=other&theme=dark'),
    'https://example.com/scanner?window=topology&theme=dark'
  );
  assert.equal(buildDetachedTopologyWindowUrl('/app?theme=gray'), '/app?theme=gray&window=topology');
});

test('compactTopologySyncResults keeps active, conflict, and selected IPs only', () => {
  const results: Record<string, ScanResult> = {
    '192.168.1.1': { ip: '192.168.1.1', status: 'active', device: { ip: '192.168.1.1' } },
    '192.168.1.2': { ip: '192.168.1.2', status: 'inactive' },
    '192.168.1.3': { ip: '192.168.1.3', status: 'idle', isConflict: true },
    '192.168.1.4': { ip: '192.168.1.4', status: 'idle' },
  };

  const compacted = compactTopologySyncResults(results, '192.168.1.4');
  assert.deepEqual(Object.keys(compacted).sort(), [
    '192.168.1.1',
    '192.168.1.3',
    '192.168.1.4',
  ]);
});

test('serializeConflictsMap and deserializeConflictsMap roundtrip conflict entries', () => {
  const map = new Map<string, ConflictInfo>();
  map.set('192.168.1.50', {
    ip: '192.168.1.50',
    macs: ['00:11:22:33:44:55', 'AA:BB:CC:DD:EE:FF'],
    severity: 'critical',
    kind: 'real_conflict',
    reason: 'Duplicate MAC responses',
  });

  const entries = serializeConflictsMap(map);
  const restored = deserializeConflictsMap(entries);
  assert.equal(restored.size, 1);
  assert.equal(restored.get('192.168.1.50')?.kind, 'real_conflict');
});

test('Scenario TS-5: cross-window sync preserves customHubPlacementsByScope in snapshot and relays hub-placements-updated commands without duplicates', () => {
  const store = new Map<string, string>();
  const ipcListeners: Array<(msg: TopologySyncMessage) => void> = [];
  const ipcSent: TopologySyncMessage[] = [];
  const origWindow = (globalThis as any).window;

  (globalThis as any).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    electronAPI: {
      sendTopologySync: (msg: TopologySyncMessage) => {
        ipcSent.push(msg);
        ipcListeners.forEach((fn) => fn(msg));
      },
      onTopologySync: (cb: (msg: TopologySyncMessage) => void) => {
        ipcListeners.push(cb);
        return () => {};
      },
    },
  };

  try {
    const snapshot: TopologySyncSnapshot = {
      version: 1,
      updatedAt: 123456,
      config: { subnet: '192.168.10', start: 1, end: 254, timeout: 800 },
      results: {
        '192.168.10.1': { ip: '192.168.10.1', status: 'active', device: { ip: '192.168.10.1' } },
        '192.168.10.99': { ip: '192.168.10.99', status: 'inactive' },
      },
      detectedConflictsEntries: [],
      detectedIntruders: [],
      softTrustedDevices: [],
      aliases: {},
      selectedIp: null,
      customHubPlacementsByScope: {
        '192.168.10': [
          {
            id: 'hub-sync-1',
            label: 'Detached Window Hub',
            parentIp: '192.168.10.1',
            childIps: ['192.168.10.50'],
            source: 'manual_intermediate',
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      },
      featureGates: {
        isCommercial: false,
        canAccessDashboard: false,
        canExportReports: false,
        canConfigureAlerts: false,
        canUseAuditHistory: false,
        canUseTopologyPro: false,
      } as ResolvedFeatureGates,
      license: { tier: 'free', status: 'active' } as any,
      isScanning: false,
      theme: 'dark',
      lang: 'ko',
    };

    saveTopologySnapshotToStorage(snapshot);
    const loaded = loadTopologySnapshotFromStorage();
    assert.ok(loaded);
    assert.equal(loaded.customHubPlacementsByScope?.['192.168.10']?.[0]?.label, 'Detached Window Hub');
    // Inactive 192.168.10.99 compacted out while customHubPlacementsByScope preserved
    assert.equal(loaded.results['192.168.10.99'], undefined);

    const received: TopologySyncMessage[] = [];
    const unsub = subscribeTopologySync((msg) => received.push(msg));

    const cmdMsg: TopologySyncMessage = {
      kind: 'command',
      syncId: 'dup-sync-id',
      command: {
        type: 'hub-placements-updated',
        source: 'topology',
        scopeKey: '192.168.10',
        placements: loaded.customHubPlacementsByScope!['192.168.10'],
        ts: 999,
      },
    };
    publishTopologyMessage(cmdMsg);
    // Duplicate syncId delivery must be deduplicated
    publishTopologyMessage(cmdMsg);
    unsub();

    assert.equal(received.length, 1);
    assert.equal(received[0].kind, 'command');
    if (received[0].kind === 'command' && received[0].command.type === 'hub-placements-updated') {
      assert.equal(received[0].command.scopeKey, '192.168.10');
      assert.equal(received[0].command.placements.length, 1);
    } else {
      assert.fail('expected hub-placements-updated command');
    }
  } finally {
    (globalThis as any).window = origWindow;
  }
});
