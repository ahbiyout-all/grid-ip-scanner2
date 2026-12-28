import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareDiagnosticsSnapshots,
  DiagnosticsHistoryEntry,
} from '../services/fieldDiagnosticsHistoryStore';
import { exportPortLabelsCsv } from '../services/portLabelStore';
import {
  detectSimilarDeviceClusters,
  discoverUnmanagedHubCandidates,
} from '../services/unmanagedHubDiscovery';
import type { NetworkConfig, ScanResult, SnmpL2MappingResult } from '../types';

test('compareDiagnosticsSnapshots computes deltas and verdicts accurately', () => {
  const before: DiagnosticsHistoryEntry = {
    id: 'lq-1',
    kind: 'link_quality',
    timestampMs: 1000,
    overallStatus: 'warn',
    score: 72,
    lossPct: 6.0,
    avgRttMs: 24.5,
    p95RttMs: 42.0,
    jitterMs: 9.5,
  };
  const after: DiagnosticsHistoryEntry = {
    id: 'lq-2',
    kind: 'link_quality',
    timestampMs: 2000,
    overallStatus: 'pass',
    score: 94,
    lossPct: 0.0,
    avgRttMs: 4.5,
    p95RttMs: 8.0,
    jitterMs: 1.5,
  };

  const diff = compareDiagnosticsSnapshots(before, after);
  assert.equal(diff.scoreDelta, 22);
  assert.equal(diff.lossPctDelta, -6);
  assert.equal(diff.avgRttMsDelta, -20);
  assert.equal(diff.statusChanged, true);
  assert.equal(diff.verdict, 'improved');

  const degraded = compareDiagnosticsSnapshots(after, before);
  assert.equal(degraded.verdict, 'degraded');
});

test('exportPortLabelsCsv neutralizes spreadsheet formulas', () => {
  const csv = exportPortLabelsCsv({
    '192.168.0.2::Gi1/0/1': {
      switchIp: '192.168.0.2',
      portName: 'Gi1/0/1',
      patchPanel: '=CMD|calc',
      jackId: '+123',
      cableId: 'C-01',
      room: 'Room "A"',
      notes: '@alert',
      updatedAtMs: 1700000000000,
    },
  });
  assert.ok(csv.includes("'=CMD|calc"));
  assert.ok(csv.includes("'+123"));
  assert.ok(csv.includes("'@alert"));
  assert.ok(csv.includes('"Room ""A"""'));

  const spacedCsv = exportPortLabelsCsv({
    '192.168.0.2::Gi1/0/2': {
      switchIp: '192.168.0.2',
      portName: 'Gi1/0/2',
      notes: '  =1+1',
      updatedAtMs: 1700000000000,
    },
  });
  assert.ok(spacedCsv.includes("'  =1+1"));
});

test('detectSimilarDeviceClusters groups identical cameras and physical-layer signals boost hub score', () => {
  const mkCam = (ip: string): ScanResult => ({
    ip,
    status: 'active',
    device: {
      ip,
      mac: `AA:BB:CC:00:00:${ip.split('.')[3].padStart(2, '0')}`,
      vendor: 'Hanwha Vision',
      realVendor: 'Hanwha Vision',
      deviceCategory: 'cctv',
      latency: 2,
      openPorts: [554, 80],
    },
  } as ScanResult);

  const items: ScanResult[] = [mkCam('192.168.0.51'), mkCam('192.168.0.52'), mkCam('192.168.0.53')];
  const clusters = detectSimilarDeviceClusters(items, '192.168.0.1');
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].ips.length, 3);

  const snmpL2Map: SnmpL2MappingResult = {
    success: true,
    mappedAtMs: Date.now(),
    mappings: [],
    hostMapByIp: {},
    switches: [
      {
        switchIp: '192.168.0.2',
        sysName: 'SW-EDGE',
        totalPorts: 2,
        uplinkPorts: ['Gi1/0/24'],
        lldpNeighbors: [],
        durationMs: 50,
        ports: [
          {
            ifIndex: 5,
            portName: 'Gi1/0/5',
            operStatus: 'up',
            speedMbps: 100,
            macCount: 3,
            duplex: 'half',
            fcsErrors: 20,
            lateCollisions: 4,
            tdrStatus: 'impedance_mismatch',
          },
        ],
      },
    ],
  };

  const resultsRecord: Record<string, ScanResult> = Object.fromEntries(items.map((x) => [x.ip, x]));
  const cands = discoverUnmanagedHubCandidates({
    config: { subnet: '192.168.0.0/24' } as NetworkConfig,
    results: resultsRecord,
    snmpL2Map,
    explicitGatewayIp: '192.168.0.1',
  });
  const snmpCand = cands.find((c) => c.detectedBy === 'snmp_fdb_multi_mac');
  assert.ok(snmpCand);
  assert.ok(snmpCand.signals?.includes('half-duplex'));
  assert.ok(snmpCand.signals?.includes('late-coll:4'));
  assert.ok(snmpCand.signals?.includes('fcs:20'));
  assert.ok((snmpCand.inferenceScore || 0) >= 95);
  assert.ok(cands.some((c) => c.signals?.includes('similar-device-cluster')));

  // When those same 3 camera IPs are already covered by an SNMP multi-MAC port, suppress duplicate cluster
  const dedupCands = discoverUnmanagedHubCandidates({
    config: { subnet: '192.168.0.0/24' } as NetworkConfig,
    results: resultsRecord,
    snmpL2Map: {
      ...snmpL2Map,
      hostMapByIp: {
        '192.168.0.51': { mac: 'AA:BB:CC:00:00:51', ip: '192.168.0.51', switchIp: '192.168.0.2', switchName: 'SW-EDGE', ifIndex: 5, portName: 'Gi1/0/5', macCountOnPort: 3, isUplink: false },
        '192.168.0.52': { mac: 'AA:BB:CC:00:00:52', ip: '192.168.0.52', switchIp: '192.168.0.2', switchName: 'SW-EDGE', ifIndex: 5, portName: 'Gi1/0/5', macCountOnPort: 3, isUplink: false },
        '192.168.0.53': { mac: 'AA:BB:CC:00:00:53', ip: '192.168.0.53', switchIp: '192.168.0.2', switchName: 'SW-EDGE', ifIndex: 5, portName: 'Gi1/0/5', macCountOnPort: 3, isUplink: false },
      },
    },
    explicitGatewayIp: '192.168.0.1',
  });
  assert.ok(!dedupCands.some((c) => c.signals?.includes('similar-device-cluster')));
});
