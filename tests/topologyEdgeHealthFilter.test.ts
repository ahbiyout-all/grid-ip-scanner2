import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOPOLOGY_EDGE_HEALTH_FILTER_PRESETS,
  TOPOLOGY_EDGE_HEALTH_FILTER_STORAGE_KEY,
  classifyTopologyEdgeHealthStatus,
  loadTopologyEdgeHealthFilter,
  matchesTopologyEdgeHealthFilter,
  saveTopologyEdgeHealthFilter,
} from '../services/topologyEdgeHealthFilter';

test('TOPOLOGY_EDGE_HEALTH_FILTER_PRESETS includes All, Healthy, PoE, Warning, and Critical in order', () => {
  assert.deepEqual(
    TOPOLOGY_EDGE_HEALTH_FILTER_PRESETS.map((p) => p.id),
    ['all', 'healthy', 'poe', 'warn', 'critical']
  );
  assert.deepEqual(
    TOPOLOGY_EDGE_HEALTH_FILTER_PRESETS.map((p) => p.labelEn),
    ['All Links', 'Healthy', 'PoE', 'Warning', 'Critical']
  );
});

test('classifyTopologyEdgeHealthStatus prioritizes critical > warn > poe > trace > healthy > idle', () => {
  // Critical fault overrides warn/poe/trace/healthy
  assert.equal(
    classifyTopologyEdgeHealthStatus({
      isFaultPathEdge: true,
      faultEdgeSeverity: 'critical',
      edgeHealth: { severity: 'warn', poePowerMw: 15400 },
      edgeTraffic: { level: 'warn' },
      isSelectedEdge: true,
      isTraceEdge: true,
      isTargetActive: true,
      hasActiveLinkSignal: true,
    }),
    'critical'
  );

  // Critical traffic or critical port health
  assert.equal(
    classifyTopologyEdgeHealthStatus({
      edgeTraffic: { level: 'critical' },
      edgeHealth: { severity: 'normal', poePowerMw: 12000 },
      isTargetActive: true,
      hasActiveLinkSignal: true,
    }),
    'critical'
  );

  // Fault warning ('warning' from faultSet or 'warn') takes priority over PoE
  assert.equal(
    classifyTopologyEdgeHealthStatus({
      isFaultPathEdge: true,
      faultEdgeSeverity: 'warning',
      edgeHealth: { severity: 'normal', poePowerMw: 24000 },
      isTargetActive: true,
      hasActiveLinkSignal: true,
    }),
    'warn'
  );

  // Traffic warn
  assert.equal(
    classifyTopologyEdgeHealthStatus({
      edgeTraffic: { level: 'warn' },
      isTargetActive: true,
      hasActiveLinkSignal: true,
    }),
    'warn'
  );

  // PoE power draw > 0mW when neither critical nor warn
  assert.equal(
    classifyTopologyEdgeHealthStatus({
      edgeHealth: { severity: 'normal', poePowerMw: 15400 },
      isTraceEdge: true,
      isTargetActive: true,
      hasActiveLinkSignal: true,
    }),
    'poe'
  );

  // Selected or traceroute hop edge classifies as trace
  assert.equal(
    classifyTopologyEdgeHealthStatus({
      isTraceEdge: true,
      isTargetActive: true,
      hasActiveLinkSignal: true,
    }),
    'trace'
  );

  // Active healthy link
  assert.equal(
    classifyTopologyEdgeHealthStatus({
      edgeHealth: { severity: 'normal', poePowerMw: 0 },
      edgeTraffic: { level: 'normal' },
      isTargetActive: true,
      hasActiveLinkSignal: true,
    }),
    'healthy'
  );

  // Inactive / timeout link with no faults -> idle
  assert.equal(
    classifyTopologyEdgeHealthStatus({
      isTargetActive: false,
      hasActiveLinkSignal: true,
    }),
    'idle'
  );
  assert.equal(
    classifyTopologyEdgeHealthStatus({
      isTargetActive: true,
      hasActiveLinkSignal: false,
    }),
    'idle'
  );
});

test('matchesTopologyEdgeHealthFilter accurately filters Healthy, PoE, Warning, Critical, and All', () => {
  // All matches every status
  assert.equal(matchesTopologyEdgeHealthFilter('healthy', 'all'), true);
  assert.equal(matchesTopologyEdgeHealthFilter('poe', 'all'), true);
  assert.equal(matchesTopologyEdgeHealthFilter('warn', 'all'), true);
  assert.equal(matchesTopologyEdgeHealthFilter('critical', 'all'), true);
  assert.equal(matchesTopologyEdgeHealthFilter('idle', 'all'), true);

  // Healthy preset includes healthy and trace edges, excludes poe/warn/critical/idle
  assert.equal(matchesTopologyEdgeHealthFilter('healthy', 'healthy'), true);
  assert.equal(matchesTopologyEdgeHealthFilter('trace', 'healthy'), true);
  assert.equal(matchesTopologyEdgeHealthFilter('poe', 'healthy'), false);
  assert.equal(matchesTopologyEdgeHealthFilter('warn', 'healthy'), false);
  assert.equal(matchesTopologyEdgeHealthFilter('critical', 'healthy'), false);
  assert.equal(matchesTopologyEdgeHealthFilter('idle', 'healthy'), false);

  // PoE, Warning, Critical match strictly
  assert.equal(matchesTopologyEdgeHealthFilter('poe', 'poe'), true);
  assert.equal(matchesTopologyEdgeHealthFilter('healthy', 'poe'), false);

  assert.equal(matchesTopologyEdgeHealthFilter('warn', 'warn'), true);
  assert.equal(matchesTopologyEdgeHealthFilter('critical', 'warn'), false);

  assert.equal(matchesTopologyEdgeHealthFilter('critical', 'critical'), true);
  assert.equal(matchesTopologyEdgeHealthFilter('warn', 'critical'), false);
});

test('loadTopologyEdgeHealthFilter & saveTopologyEdgeHealthFilter persist safely with storage fallback', () => {
  const origWindow = (globalThis as any).window;
  try {
    delete (globalThis as any).window;
    assert.equal(loadTopologyEdgeHealthFilter(), 'all');
    saveTopologyEdgeHealthFilter('poe');

    const store = new Map<string, string>();
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    };

    assert.equal(loadTopologyEdgeHealthFilter(), 'all');
    saveTopologyEdgeHealthFilter('critical');
    assert.equal(store.get(TOPOLOGY_EDGE_HEALTH_FILTER_STORAGE_KEY), 'critical');
    assert.equal(loadTopologyEdgeHealthFilter(), 'critical');

    store.set(TOPOLOGY_EDGE_HEALTH_FILTER_STORAGE_KEY, 'invalid-value');
    assert.equal(loadTopologyEdgeHealthFilter(), 'all');

    // Throwing localStorage still falls back safely
    (globalThis as any).window = {
      localStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
    };
    assert.equal(loadTopologyEdgeHealthFilter(), 'all');
    saveTopologyEdgeHealthFilter('warn');
  } finally {
    (globalThis as any).window = origWindow;
  }
});
