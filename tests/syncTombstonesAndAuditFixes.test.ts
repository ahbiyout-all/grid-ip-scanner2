import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getStoredAliases,
  removeDeviceAlias,
  saveDeviceAlias,
  syncAliasesWithBackend,
} from '../services/deviceAliasManager';
import {
  getStoredCategoryOverrides,
  removeCategoryOverride,
  saveCategoryOverride,
  syncCategoryOverridesWithBackend,
} from '../services/deviceCategoryOverrideStore';
import {
  loadPortLabels,
  makePortLabelKey,
  pushPortLabelsToBackend,
  removePortLabel,
  syncPortLabelsFromBackend,
  upsertPortLabel,
} from '../services/portLabelStore';
import {
  deleteDiagnosticsHistoryFromBackend,
  loadDiagnosticsHistory,
  saveDiagnosticsHistory,
  syncDiagnosticsHistoryFromBackend,
  type DiagnosticsHistoryEntry,
} from '../services/fieldDiagnosticsHistoryStore';
import {
  buildHostQuarantineKey,
  loadQuarantineMap,
  pushQuarantineToBackend,
  saveQuarantineMap,
  syncQuarantineFromBackend,
  toggleQuarantineTag,
} from '../services/incidentResponseService';
import {
  deleteBackendSnmpHistory,
  fetchBackendSnmpHistory,
  type SnmpDeviceHistoryRecord,
} from '../services/snmpHistoryStore';

function withMockBrowserEnv(
  fn: (ctx: {
    storage: Map<string, string>;
    setFetch: (impl: typeof fetch) => void;
  }) => Promise<void> | void
) {
  return async () => {
    const storage = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, String(v));
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
      clear: () => {
        storage.clear();
      },
      key: (i: number) => Array.from(storage.keys())[i] ?? null,
      get length() {
        return storage.size;
      },
    };

    const origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const origWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origFetch = globalThis.fetch;

    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: mockStorage,
        location: {
          origin: 'http://127.0.0.1:3030',
          protocol: 'http:',
          hostname: '127.0.0.1',
          port: '3030',
        },
        dispatchEvent: () => true,
        addEventListener: () => {},
        removeEventListener: () => {},
      },
      configurable: true,
    });

    const setFetch = (impl: typeof fetch) => {
      globalThis.fetch = impl;
    };

    try {
      await fn({ storage, setFetch });
    } finally {
      globalThis.fetch = origFetch;
      if (origLocalStorage) {
        Object.defineProperty(globalThis, 'localStorage', origLocalStorage);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
      if (origWindow) {
        Object.defineProperty(globalThis, 'window', origWindow);
      } else {
        delete (globalThis as { window?: unknown }).window;
      }
    }
  };
}

test(
  'deviceAliasManager preserves later deletion tombstone during overlapping POST requests',
  withMockBrowserEnv(async ({ storage, setFetch }) => {
    const resolvers: Array<() => void> = [];
    const postBodies: Array<Record<string, unknown>> = [];

    // Seed aliases A and B while backend accepts immediately
    setFetch((async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        postBodies.push(JSON.parse(String(init.body || '{}')));
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as typeof fetch);

    saveDeviceAlias({ mac: 'AA:BB:CC:00:00:01', ip: '192.168.0.1', nickname: 'Alpha', notes: '' });
    saveDeviceAlias({ mac: 'AA:BB:CC:00:00:02', ip: '192.168.0.2', nickname: 'Beta', notes: '' });
    await new Promise((r) => setTimeout(r, 0));

    // Hold POST responses to simulate overlapping deletions A then B
    setFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST' && url.includes('/api/aliases')) {
        postBodies.push(JSON.parse(String(init.body || '{}')));
        await new Promise<void>((resolve) => {
          resolvers.push(resolve);
        });
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          'AA:BB:CC:00:00:01': { mac: 'AA:BB:CC:00:00:01', ip: '192.168.0.1', nickname: 'Alpha', notes: '' },
          'AA:BB:CC:00:00:02': { mac: 'AA:BB:CC:00:00:02', ip: '192.168.0.2', nickname: 'Beta', notes: '' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch);

    removeDeviceAlias('AA:BB:CC:00:00:01', '192.168.0.1'); // POST #1 holds B
    removeDeviceAlias('AA:BB:CC:00:00:02', '192.168.0.2'); // POST #2 holds neither

    // Resolve ONLY POST #1 (which still contained Beta!)
    assert.equal(resolvers.length, 2);
    resolvers[0]();
    await new Promise((r) => setTimeout(r, 10));

    const pendingAfterFirst = JSON.parse(storage.get('grid_ip_scanner_aliases_deleted_v1') || '[]') as string[];
    assert.ok(!pendingAfterFirst.includes('AA:BB:CC:00:00:01'), 'Alpha tombstone should be cleared after POST #1');
    assert.ok(pendingAfterFirst.includes('AA:BB:CC:00:00:02'), 'Beta tombstone MUST survive POST #1');

    // Resolve POST #2 so Beta tombstone clears
    resolvers[1]();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(storage.get('grid_ip_scanner_aliases_deleted_v1'), undefined);

    // Offline delete + sync must NOT resurrect deleted alias
    setFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        throw new Error('offline');
      }
      if (String(input).includes('/api/aliases')) {
        return new Response(
          JSON.stringify({
            'AA:BB:CC:00:00:03': { mac: 'AA:BB:CC:00:00:03', ip: '192.168.0.3', nickname: 'Gamma', notes: '' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch);

    saveDeviceAlias({ mac: 'AA:BB:CC:00:00:03', ip: '192.168.0.3', nickname: 'Gamma', notes: '' });
    removeDeviceAlias('AA:BB:CC:00:00:03', '192.168.0.3');
    const synced = await syncAliasesWithBackend();
    assert.equal(synced['AA:BB:CC:00:00:03'], undefined);
    assert.equal(getStoredAliases()['AA:BB:CC:00:00:03'], undefined);
  })
);

test(
  'deviceCategoryOverrideStore preserves later deletion tombstone during overlapping POST requests',
  withMockBrowserEnv(async ({ storage, setFetch }) => {
    const resolvers: Array<() => void> = [];

    setFetch((async () => new Response(JSON.stringify({ success: true }), { status: 200 })) as typeof fetch);
    saveCategoryOverride('AA:BB:CC:11:11:01', '192.168.1.1', 'plc');
    saveCategoryOverride('AA:BB:CC:11:11:02', '192.168.1.2', 'hvac');
    await new Promise((r) => setTimeout(r, 0));

    setFetch((async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        await new Promise<void>((resolve) => {
          resolvers.push(resolve);
        });
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          'AA:BB:CC:11:11:01': 'plc',
          'AA:BB:CC:11:11:02': 'hvac',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch);

    removeCategoryOverride('AA:BB:CC:11:11:01', '192.168.1.1');
    removeCategoryOverride('AA:BB:CC:11:11:02', '192.168.1.2');

    assert.equal(resolvers.length, 2);
    resolvers[0]();
    await new Promise((r) => setTimeout(r, 10));

    const pendingAfterFirst = JSON.parse(
      storage.get('grid_ip_scanner_category_overrides_deleted_v1') || '[]'
    ) as string[];
    assert.ok(!pendingAfterFirst.includes('AA:BB:CC:11:11:01'));
    assert.ok(pendingAfterFirst.includes('AA:BB:CC:11:11:02'));

    // Sync while second tombstone is still pending must not resurrect it
    const synced = await syncCategoryOverridesWithBackend();
    assert.equal(synced['AA:BB:CC:11:11:02'], undefined);
    assert.equal(getStoredCategoryOverrides()['AA:BB:CC:11:11:02'], undefined);

    // Resolve remaining POSTs
    while (resolvers.length > 1) {
      const r = resolvers.pop();
      r?.();
    }
    await new Promise((r) => setTimeout(r, 10));
  })
);

test(
  'portLabelStore timestamped tombstones block older remote records, allow newer remote records, and survive concurrent re-deletes',
  withMockBrowserEnv(async ({ storage, setFetch }) => {
    const key = makePortLabelKey('192.168.0.254', 'Gi1/0/1');
    const saved = upsertPortLabel({}, '192.168.0.254', 'Gi1/0/1', { patchPanel: 'PP-A', jackId: 'J01' });
    const afterRemove = removePortLabel(saved, key);
    assert.equal(afterRemove[key], undefined);

    const tombstones = JSON.parse(storage.get('grid_port_labels_deleted_v1') || '{}') as Record<string, number>;
    const delTs = tombstones[key];
    assert.ok(Number.isFinite(delTs));

    let pushedBody: Record<string, unknown> | null = null;
    setFetch((async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        pushedBody = JSON.parse(String(init.body || '{}'));
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          [key]: {
            switchIp: '192.168.0.254',
            portName: 'Gi1/0/1',
            patchPanel: 'OLD-REMOTE',
            updatedAtMs: delTs - 5000,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch);

    const syncedOld = await syncPortLabelsFromBackend();
    assert.equal(syncedOld?.[key], undefined, 'older remote record must not resurrect deleted port label');
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(pushedBody && !(key in pushedBody), 'deletion should push back to backend');

    // Re-add a tombstone with a known timestamp, verify a newer remote record overrides it
    storage.set('grid_port_labels_deleted_v1', JSON.stringify({ [key]: 1000 }));
    setFetch((async () =>
      new Response(
        JSON.stringify({
          [key]: {
            switchIp: '192.168.0.254',
            portName: 'Gi1/0/1',
            patchPanel: 'NEW-REMOTE',
            updatedAtMs: 5000,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch);

    const syncedNew = await syncPortLabelsFromBackend();
    assert.equal(syncedNew?.[key]?.patchPanel, 'NEW-REMOTE');
    assert.equal(loadPortLabels()[key]?.patchPanel, 'NEW-REMOTE');

    // Concurrent re-deletion while an earlier POST is in flight must keep the newer tombstone timestamp
    let releaseFirstPost!: () => void;
    setFetch((async () => {
      await new Promise<void>((resolve) => {
        releaseFirstPost = resolve;
      });
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }) as typeof fetch);

    storage.set('grid_port_labels_deleted_v1', JSON.stringify({ [key]: 2000 }));
    const pushPromise = pushPortLabelsToBackend({});
    // Simulate re-delete updating timestamp while POST is in flight
    storage.set('grid_port_labels_deleted_v1', JSON.stringify({ [key]: 3000 }));
    releaseFirstPost();
    await pushPromise;

    const remainingTombstones = JSON.parse(storage.get('grid_port_labels_deleted_v1') || '{}') as Record<string, number>;
    assert.equal(remainingTombstones[key], 3000, 'newer tombstone timestamp must not be cleared by older POST');
  })
);

test(
  'fieldDiagnosticsHistoryStore replays offline delete tombstones and preserves newer remote entries on clear-all',
  withMockBrowserEnv(async ({ setFetch }) => {
    const oldEntry: DiagnosticsHistoryEntry = {
      id: 'at-old',
      kind: 'autotest',
      timestampMs: 1000,
      overallStatus: 'pass',
      score: 90,
    };
    const newEntry: DiagnosticsHistoryEntry = {
      id: 'at-new',
      kind: 'autotest',
      timestampMs: Date.now() + 60_000,
      overallStatus: 'pass',
      score: 98,
    };
    saveDiagnosticsHistory([oldEntry]);

    // Offline single delete records tombstone and returns false
    setFetch((async () => {
      throw new Error('offline');
    }) as typeof fetch);
    assert.equal(await deleteDiagnosticsHistoryFromBackend('at-old'), false);

    // Sync replays DELETE ?id=at-old and suppresses it
    const deletedIds: string[] = [];
    setFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'DELETE') {
        const parsed = new URL(url, 'http://127.0.0.1');
        const id = parsed.searchParams.get('id');
        if (id) deletedIds.push(id);
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ success: true, entries: [oldEntry, newEntry] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch);

    const afterSingleSync = await syncDiagnosticsHistoryFromBackend();
    assert.deepEqual(deletedIds, ['at-old']);
    assert.equal(afterSingleSync?.some((e) => e.id === 'at-old'), false);
    assert.equal(afterSingleSync?.some((e) => e.id === 'at-new'), true);

    // Offline clear-all with newer remote entry must NOT wipe the newer entry
    saveDiagnosticsHistory([oldEntry]);
    setFetch((async () => {
      throw new Error('offline');
    }) as typeof fetch);
    assert.equal(await deleteDiagnosticsHistoryFromBackend(), false);

    const replayDeletes: string[] = [];
    setFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'DELETE') {
        replayDeletes.push(url);
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ success: true, entries: [oldEntry, newEntry] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch);

    const afterClearSync = await syncDiagnosticsHistoryFromBackend();
    assert.equal(replayDeletes.some((u) => !u.includes('id=')), false, 'must not issue blanket DELETE when newer entry exists');
    assert.equal(replayDeletes.some((u) => u.includes('id=at-old')), true, 'must delete older entry individually');
    assert.equal(afterClearSync?.some((e) => e.id === 'at-new'), true, 'newer entry must remain intact');
    assert.equal(loadDiagnosticsHistory().some((e) => e.id === 'at-new'), true);
  })
);

test(
  'incidentResponseService quarantine tombstones suppress older remote tags and guard concurrent re-delete timestamps',
  withMockBrowserEnv(async ({ storage, setFetch }) => {
    const key = buildHostQuarantineKey('192.168.0.55');
    const added = toggleQuarantineTag({}, { kind: 'host', ip: '192.168.0.55', nowMs: 1000 });
    saveQuarantineMap(added.nextMap, { nowMs: 1000 });

    const removed = toggleQuarantineTag(added.nextMap, { kind: 'host', ip: '192.168.0.55', nowMs: 2000 });
    saveQuarantineMap(removed.nextMap, { nowMs: 2000 });
    assert.equal(removed.quarantined, false);

    let pushedBack = false;
    setFetch((async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        pushedBack = true;
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          [key]: {
            key,
            kind: 'host',
            ip: '192.168.0.55',
            createdAtMs: 1000,
            updatedAtMs: 1500,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch);

    const synced = await syncQuarantineFromBackend();
    assert.equal(synced?.[key], undefined, 'older remote quarantine tag must stay deleted');
    assert.equal(loadQuarantineMap()[key], undefined);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(pushedBack, true);

    // Concurrent re-deletion timestamp guard
    let releaseFirstPost!: () => void;
    setFetch((async () => {
      await new Promise<void>((resolve) => {
        releaseFirstPost = resolve;
      });
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }) as typeof fetch);

    storage.set('grid_quarantine_tags_deleted_v1', JSON.stringify({ [key]: 2000 }));
    const pushPromise = pushQuarantineToBackend({});
    storage.set('grid_quarantine_tags_deleted_v1', JSON.stringify({ [key]: 4000 }));
    releaseFirstPost();
    await pushPromise;

    const remaining = JSON.parse(storage.get('grid_quarantine_tags_deleted_v1') || '{}') as Record<string, number>;
    assert.equal(remaining[key], 4000);
  })
);

test(
  'snmpHistoryStore offline clear tombstones filter older remote records and preserve newer records on fetch',
  withMockBrowserEnv(async ({ setFetch }) => {
    const oldSw1: SnmpDeviceHistoryRecord = {
      id: 'h-1',
      switchIp: '192.168.0.10',
      timestampMs: 1000,
      upPortCount: 10,
      totalPorts: 24,
      totalFdbCount: 12,
      totalRxBps: 0,
      totalTxBps: 0,
      totalInErrors: 0,
      totalOutErrors: 0,
      totalFcsErrors: 0,
      totalDiscards: 0,
      errorBurstPorts: 0,
      bwBreachCount: 0,
    };
    const newSw1: SnmpDeviceHistoryRecord = {
      ...oldSw1,
      id: 'h-2',
      timestampMs: Date.now() + 60_000,
    };
    const sw2: SnmpDeviceHistoryRecord = {
      ...oldSw1,
      id: 'h-3',
      switchIp: '192.168.0.20',
      timestampMs: 2000,
    };

    // Offline delete for single switch records tombstone
    setFetch((async () => {
      throw new Error('offline');
    }) as typeof fetch);
    assert.equal(await deleteBackendSnmpHistory('192.168.0.10'), null);

    // Fetch with both old & new records for switch 1 preserves only newer record and switch 2
    setFetch((async () =>
      new Response(
        JSON.stringify({ records: [oldSw1, newSw1, sw2] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch);

    const fetched = await fetchBackendSnmpHistory();
    assert.deepEqual(
      fetched.map((r) => r.id).sort(),
      ['h-2', 'h-3']
    );

    // Offline delete followed by fetch where only old records remain replays DELETE and clears them
    let replayedDeleteUrl = '';
    setFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'DELETE') {
        replayedDeleteUrl = url;
        return new Response(JSON.stringify({ records: [sw2] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ records: [oldSw1, sw2] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch);

    const fetchedAfterReplay = await fetchBackendSnmpHistory();
    assert.ok(replayedDeleteUrl.includes('switchIp=192.168.0.10'));
    assert.deepEqual(
      fetchedAfterReplay.map((r) => r.id),
      ['h-3']
    );
  })
);
