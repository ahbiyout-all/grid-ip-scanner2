import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendDeviceSample,
  buildSwitchPortDiagnostics,
  computeDeviceTelemetryStats,
  DEFAULT_TELEMETRY_THRESHOLDS,
  getSwitchPortDiagnosticForDevice,
  loadTelemetryThresholds,
  sanitizeTelemetryThresholds,
  saveTelemetryThresholds,
  TELEMETRY_THRESHOLDS_STORAGE_KEY,
} from '../services/deviceTelemetryUtils';
import type { LocalAttachmentInfo, ScanResult, SnmpL2MappingResult } from '../types';

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

test('sanitizeTelemetryThresholds, loadTelemetryThresholds, and saveTelemetryThresholds enforce sane bounds', () => {
  const storage = makeMemoryStorage();
  assert.deepEqual(loadTelemetryThresholds(storage), DEFAULT_TELEMETRY_THRESHOLDS);

  const saved = saveTelemetryThresholds(
    {
      warnLatencyMs: 80,
      criticalLatencyMs: 50, // lower than warn -> bumped above warn
      warnLossPct: 15,
      criticalLossPct: 10, // lower than warn -> bumped above warn
      warnJitterMs: 30,
    },
    storage
  );
  assert.equal(saved.warnLatencyMs, 80);
  assert.ok(saved.criticalLatencyMs >= 90);
  assert.equal(saved.warnLossPct, 15);
  assert.ok(saved.criticalLossPct >= 20);
  assert.deepEqual(loadTelemetryThresholds(storage), saved);
  assert.ok(storage.getItem(TELEMETRY_THRESHOLDS_STORAGE_KEY));

  const clamped = sanitizeTelemetryThresholds({ warnLatencyMs: -10, warnLossPct: 200 });
  assert.equal(clamped.warnLatencyMs, 5);
  assert.equal(clamped.warnLossPct, 90);
});

test('appendDeviceSample caps rolling sample history and computeDeviceTelemetryStats calculates RTT, jitter, loss, and health level', () => {
  let samples = appendDeviceSample(undefined, { ts: 1, alive: true, latencyMs: 10 }, 4);
  samples = appendDeviceSample(samples, { ts: 2, alive: true, latencyMs: 30 }, 4);
  samples = appendDeviceSample(samples, { ts: 3, alive: false }, 4);
  samples = appendDeviceSample(samples, { ts: 4, alive: true, latencyMs: 70 }, 4);
  samples = appendDeviceSample(samples, { ts: 5, alive: true, latencyMs: 90 }, 4);

  // Kept only last 4 samples (ts 2,3,4,5) -> 3 alive (30, 70, 90), 1 loss -> 25% loss
  assert.equal(samples.length, 4);
  const stats = computeDeviceTelemetryStats(samples, DEFAULT_TELEMETRY_THRESHOLDS);
  assert.equal(stats.sampleCount, 4);
  assert.equal(stats.aliveCount, 3);
  assert.equal(stats.lossCount, 1);
  assert.equal(stats.packetLossPct, 25);
  assert.equal(stats.minLatencyMs, 30);
  assert.equal(stats.maxLatencyMs, 90);
  assert.equal(stats.avgLatencyMs, 63.3);
  assert.equal(stats.latestLatencyMs, 90);
  assert.equal(stats.jitterMs, 30); // (|70-30| + |90-70|) / 2 = 30
  assert.equal(stats.healthLevel, 'critical'); // 25% loss >= criticalLossPct (25%)
  assert.ok(stats.alertReasons.some((r) => r.code === 'loss_critical'));
  assert.ok(stats.alertReasons.some((r) => r.code === 'latency_warn'));
  assert.ok(stats.alertReasons.some((r) => r.code === 'jitter_warn'));
});

test('computeDeviceTelemetryStats uses fallback missCount when rolling samples have not accumulated yet', () => {
  const stats = computeDeviceTelemetryStats(undefined, DEFAULT_TELEMETRY_THRESHOLDS, {
    status: 'active',
    latencyMs: 12,
    missCount: 1,
  });
  assert.equal(stats.packetLossPct, 50);
  assert.equal(stats.healthLevel, 'critical');
});

test('buildSwitchPortDiagnostics and getSwitchPortDiagnosticForDevice combine SNMP port counters with downstream host RTT/loss', () => {
  const snmpMap: SnmpL2MappingResult = {
    success: true,
    mappedAtMs: 1734000000000,
    mappings: [],
    switches: [
      {
        switchIp: '192.168.0.250',
        sysName: 'CORE-SW-01',
        totalPorts: 3,
        mappedMacCount: 2,
        durationMs: 120,
        uplinkPorts: [],
        lldpNeighbors: [],
        ports: [
          {
            ifIndex: 1,
            portName: 'Gi1/0/1',
            adminStatus: 'up',
            operStatus: 'up',
            speedMbps: 1000,
            macCount: 1,
            inErrors: 14,
            outErrors: 2,
            inDiscards: 0,
            outDiscards: 0,
          },
          {
            ifIndex: 2,
            portName: 'Gi1/0/2',
            adminStatus: 'up',
            operStatus: 'down',
            speedMbps: 0,
            macCount: 0,
            poeStatus: 'fault',
          },
          {
            ifIndex: 3,
            portName: 'Gi1/0/3',
            adminStatus: 'up',
            operStatus: 'up',
            speedMbps: 1000,
            macCount: 1,
          },
        ],
      },
    ],
    hostMapByIp: {
      '192.168.0.10': {
        mac: 'AA:BB:CC:DD:EE:10',
        switchIp: '192.168.0.250',
        switchName: 'CORE-SW-01',
        ifIndex: 1,
        portName: 'Gi1/0/1',
        macCountOnPort: 1,
        isUplink: false,
      },
      '192.168.0.30': {
        mac: 'AA:BB:CC:DD:EE:30',
        switchIp: '192.168.0.250',
        switchName: 'CORE-SW-01',
        ifIndex: 3,
        portName: 'Gi1/0/3',
        macCountOnPort: 1,
        isUplink: false,
      },
    },
  };

  const results: Record<string, ScanResult> = {
    '192.168.0.10': {
      ip: '192.168.0.10',
      status: 'active',
      device: {
        ip: '192.168.0.10',
        mac: 'AA:BB:CC:DD:EE:10',
        latency: 4,
        switchIp: '192.168.0.250',
        switchName: 'CORE-SW-01',
        switchPort: 'Gi1/0/1',
      },
    },
    '192.168.0.30': {
      ip: '192.168.0.30',
      status: 'active',
      device: {
        ip: '192.168.0.30',
        mac: 'AA:BB:CC:DD:EE:30',
        latency: 95,
        switchIp: '192.168.0.250',
        switchName: 'CORE-SW-01',
        switchPort: 'Gi1/0/3',
      },
    },
  };

  const samplesByIp = {
    '192.168.0.10': [{ ts: 1, alive: true, latencyMs: 4 }],
    '192.168.0.30': [
      { ts: 1, alive: true, latencyMs: 85 },
      { ts: 2, alive: false },
      { ts: 3, alive: true, latencyMs: 95 },
    ],
  };

  const portDiags = buildSwitchPortDiagnostics({
    switchIp: '192.168.0.250',
    ports: snmpMap.switches[0].ports!,
    results,
    snmpL2Map: snmpMap,
    samplesByIp,
    thresholds: DEFAULT_TELEMETRY_THRESHOLDS,
  });

  assert.equal(portDiags['Gi1/0/1'].severity, 'critical'); // inErrors + outErrors >= 10
  assert.equal(portDiags['Gi1/0/1'].errorCount, 16);
  assert.equal(portDiags['Gi1/0/2'].severity, 'critical'); // link_down + poe_fault
  assert.ok(portDiags['Gi1/0/2'].issues.some((i) => i.code === 'link_down'));
  assert.ok(portDiags['Gi1/0/2'].issues.some((i) => i.code === 'poe_fault'));
  assert.equal(portDiags['Gi1/0/3'].severity, 'critical'); // 33.3% downstream packet loss >= 25%
  assert.equal(portDiags['Gi1/0/3'].avgHostLatencyMs, 90);

  const localAttachment: LocalAttachmentInfo = {
    source: 'lldp_passive',
    hubIp: '192.168.0.250',
    hubName: 'CORE-SW-01',
    portName: 'Gi1/0/1',
    observedAtMs: 1734000000000,
  };
  const hostDiag = getSwitchPortDiagnosticForDevice({
    ip: '192.168.0.10',
    device: results['192.168.0.10'].device,
    result: results['192.168.0.10'],
    snmpL2Map: snmpMap,
    localIp: '192.168.0.10',
    localAttachment,
    samplesByIp,
    thresholds: DEFAULT_TELEMETRY_THRESHOLDS,
  });
  assert.equal(hostDiag?.errorCount, 16);
  assert.equal(hostDiag?.severity, 'critical');
});
