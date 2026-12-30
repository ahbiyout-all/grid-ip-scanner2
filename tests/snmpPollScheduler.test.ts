import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SNMP_AUTO_POLL_CONFIG,
  DEFAULT_SNMP_BANDWIDTH_THRESHOLDS,
  buildAutoPollSwitchCredentials,
  computePortTrafficRates,
  evaluatePortThroughputLevel,
  formatBitrateBps,
  getBackoffDelayMs,
  getPortTrafficRateKey,
  mergeBackgroundSnmpUpdate,
  sanitizeSnmpAutoPollConfig,
  sanitizeSnmpBandwidthThresholds,
} from '../services/snmpPollScheduler';
import type { ScanResult, SnmpL2MappingResult, SnmpL2SwitchSummary } from '../types';

function makeSwitch(overrides: Partial<SnmpL2SwitchSummary> = {}): SnmpL2SwitchSummary {
  return {
    switchIp: '192.168.0.2',
    sysName: 'SW-CORE',
    snmpVersion: 'v2c',
    totalPorts: 1,
    mappedMacCount: 1,
    uplinkPorts: [],
    lldpNeighbors: [],
    durationMs: 42,
    ports: [
      {
        ifIndex: 1,
        portName: 'Gi1/0/1',
        operStatus: 'up',
        speedMbps: 1000,
        macCount: 1,
        inOctets: 1_000_000,
        outOctets: 500_000,
      },
    ],
    ...overrides,
  };
}

function makeMap(switches: SnmpL2SwitchSummary[], mappedAtMs: number): SnmpL2MappingResult {
  return {
    success: true,
    mappedAtMs,
    switches,
    mappings: [],
    hostMapByIp: {},
  };
}

describe('snmpPollScheduler', () => {
  it('sanitizes and clamps auto-poll config safely', () => {
    assert.deepEqual(sanitizeSnmpAutoPollConfig(null), DEFAULT_SNMP_AUTO_POLL_CONFIG);
    assert.deepEqual(
      sanitizeSnmpAutoPollConfig({ enabled: false, intervalSeconds: 3, pauseWhenHidden: false }),
      { enabled: false, intervalSeconds: 15, pauseWhenHidden: false }
    );
    assert.deepEqual(
      sanitizeSnmpAutoPollConfig({ enabled: true, intervalSeconds: 9999 }),
      { enabled: true, intervalSeconds: 300, pauseWhenHidden: true }
    );
    assert.deepEqual(
      sanitizeSnmpAutoPollConfig({ enabled: true, intervalSeconds: Number.NaN }),
      { enabled: true, intervalSeconds: 60, pauseWhenHidden: true }
    );
  });

  it('computes exponential backoff delay capped at 300s', () => {
    assert.equal(getBackoffDelayMs(30, 0), 30_000);
    assert.equal(getBackoffDelayMs(30, 1), 60_000);
    assert.equal(getBackoffDelayMs(30, 2), 120_000);
    assert.equal(getBackoffDelayMs(30, 5), 300_000);
    assert.equal(getBackoffDelayMs(5, 0), 15_000);
  });

  it('formats bitrates cleanly', () => {
    assert.equal(formatBitrateBps(undefined), '—');
    assert.equal(formatBitrateBps(0), '0 bps');
    assert.equal(formatBitrateBps(512), '512 bps');
    assert.equal(formatBitrateBps(14_250), '14.3 Kbps');
    assert.equal(formatBitrateBps(3_800_000), '3.8 Mbps');
    assert.equal(formatBitrateBps(1_250_000_000), '1.25 Gbps');
  });

  it('computes Rx/Tx bps deltas and handles counter resets and implausible spikes', () => {
    const prev = makeMap([makeSwitch({ polledAtMs: 100_000 })], 100_000);
    const next = makeMap(
      [
        makeSwitch({
          polledAtMs: 110_000, // 10s elapsed
          ports: [
            {
              ifIndex: 1,
              portName: 'Gi1/0/1',
              operStatus: 'up',
              speedMbps: 1000,
              macCount: 1,
              inOctets: 1_000_000 + 1_250_000, // +1.25MB in 10s => 1 Mbps
              outOctets: 500_000 + 250_000, // +250KB in 10s => 200 Kbps
            },
            {
              ifIndex: 2,
              portName: 'Gi1/0/2',
              operStatus: 'up',
              speedMbps: 100,
              macCount: 1,
              inOctets: 100,
              outOctets: 100,
            },
          ],
        }),
      ],
      110_000
    );

    const rates = computePortTrafficRates(prev, next);
    const r1 = rates[getPortTrafficRateKey('192.168.0.2', 1)];
    assert.ok(r1);
    assert.equal(r1.rxBps, 1_000_000);
    assert.equal(r1.txBps, 200_000);
    assert.equal(r1.sampleIntervalSec, 10);

    // Negative delta indicates counter reset
    const resetNext = makeMap(
      [
        makeSwitch({
          polledAtMs: 120_000,
          ports: [
            {
              ifIndex: 1,
              portName: 'Gi1/0/1',
              operStatus: 'up',
              speedMbps: 1000,
              macCount: 1,
              inOctets: 100,
              outOctets: 50,
            },
          ],
        }),
      ],
      120_000
    );
    const resetRates = computePortTrafficRates(next, resetNext, rates);
    assert.equal(resetRates[getPortTrafficRateKey('192.168.0.2', 1)].counterReset, true);
    assert.equal(resetRates[getPortTrafficRateKey('192.168.0.2', 1)].rxBps, 0);

    // Too-short interval (<1s) is ignored
    const tooFast = makeMap([makeSwitch({ polledAtMs: 100_500 })], 100_500);
    assert.deepEqual(computePortTrafficRates(prev, tooFast), {});

    // Spike beyond port speed * 1.2 is ignored
    const spikeNext = makeMap(
      [
        makeSwitch({
          polledAtMs: 110_000,
          ports: [
            {
              ifIndex: 1,
              portName: 'Gi1/0/1',
              operStatus: 'up',
              speedMbps: 10,
              macCount: 1,
              inOctets: 1_000_000 + 500_000_000,
              outOctets: 500_000,
            },
          ],
        }),
      ],
      110_000
    );
    assert.deepEqual(computePortTrafficRates(prev, spikeNext), {});
  });

  it('builds auto-poll credentials prioritizing vault, matched public, skipping unauthenticated v3, and honoring maxSwitches', () => {
    const map = makeMap(
      [
        makeSwitch({ switchIp: '192.168.0.2', snmpVersion: 'v3', sysName: 'V3-VAULT' }),
        makeSwitch({ switchIp: '192.168.0.3', snmpVersion: 'v2c', sysName: 'PUB-SW' }),
        makeSwitch({ switchIp: '192.168.0.4', snmpVersion: 'v3', sysName: 'V3-NO-VAULT' }),
        makeSwitch({ switchIp: '192.168.0.5', snmpVersion: 'v2c', sysName: 'THIRD-SW' }),
      ],
      1000
    );
    const results: Record<string, ScanResult> = {
      '192.168.0.3': { ip: '192.168.0.3', status: 'active', device: { ip: '192.168.0.3', snmpAuthStatus: 'matched' } },
      '192.168.0.4': { ip: '192.168.0.4', status: 'active', device: { ip: '192.168.0.4', snmpAuthStatus: 'matched' } },
      '192.168.0.5': { ip: '192.168.0.5', status: 'active', device: { ip: '192.168.0.5', snmpAuthStatus: 'matched' } },
    };
    const vault = [{ ip: '192.168.0.2', name: 'Core V3', version: 'v3', hasCredential: true }];

    const creds = buildAutoPollSwitchCredentials(map, results, vault, 2);
    assert.equal(creds.length, 2);
    assert.equal(creds[0].ip, '192.168.0.2');
    assert.equal(creds[0].version, 'v3');
    assert.equal(creds[0].community, ''); // backend injects from vault
    assert.equal(creds[1].ip, '192.168.0.3');
    assert.equal(creds[1].community, 'public');

    assert.equal(buildAutoPollSwitchCredentials(map, results, vault, 0).length, 0);
  });

  it('preserves previous healthy port counters when a background poll returns a transient error', () => {
    const prevSw = makeSwitch({
      switchIp: '192.168.0.2',
      polledAtMs: 100_000,
      ports: [
        {
          ifIndex: 1,
          portName: 'Gi1/0/1',
          operStatus: 'up',
          speedMbps: 1000,
          macCount: 2,
          inOctets: 9999,
          outOctets: 8888,
        },
      ],
    });
    const prev = makeMap([prevSw], 100_000);
    const incomingErr = makeMap(
      [
        makeSwitch({
          switchIp: '192.168.0.2',
          error: 'timeout',
          ports: [],
        }),
      ],
      160_000
    );

    const merged = mergeBackgroundSnmpUpdate(prev, incomingErr);
    assert.equal(merged.switches.length, 1);
    assert.equal(merged.switches[0].error, undefined);
    assert.equal(merged.switches[0].ports?.[0].inOctets, 9999);
    assert.equal(merged.switches[0].polledAtMs, 100_000);
  });

  it('sanitizes bandwidth thresholds and clamps critical >= warn', () => {
    assert.deepEqual(sanitizeSnmpBandwidthThresholds(null), DEFAULT_SNMP_BANDWIDTH_THRESHOLDS);
    assert.deepEqual(
      sanitizeSnmpBandwidthThresholds({ enabled: true, warnMbps: 80, criticalMbps: 40 }),
      { enabled: true, warnMbps: 80, criticalMbps: 80 }
    );
    assert.deepEqual(
      sanitizeSnmpBandwidthThresholds({ enabled: false, warnMbps: -5, criticalMbps: 500_000 }),
      { enabled: false, warnMbps: 0.1, criticalMbps: 100_000 }
    );
    assert.deepEqual(
      sanitizeSnmpBandwidthThresholds({ warnMbps: Number.NaN, criticalMbps: 'bad' }),
      DEFAULT_SNMP_BANDWIDTH_THRESHOLDS
    );
  });

  it('evaluates port throughput levels across normal, warn, critical, counter reset, and disabled states', () => {
    const thresholds = { enabled: true, warnMbps: 50, criticalMbps: 200 };

    const normal = evaluatePortThroughputLevel(
      { rxBps: 10_000_000, txBps: 25_000_000, sampleIntervalSec: 30, updatedAtMs: 1000 },
      thresholds
    );
    assert.equal(normal.level, 'normal');
    assert.equal(normal.dominantDirection, 'tx');
    assert.equal(normal.rxExceeded, false);
    assert.equal(normal.txExceeded, false);
    assert.equal(normal.thresholdRatio, 0.5);
    assert.ok(normal.intensityPct > 0 && normal.intensityPct < 30);

    const warn = evaluatePortThroughputLevel(
      { rxBps: 75_000_000, txBps: 12_000_000, sampleIntervalSec: 30, updatedAtMs: 1000 },
      thresholds
    );
    assert.equal(warn.level, 'warn');
    assert.equal(warn.dominantDirection, 'rx');
    assert.equal(warn.rxExceeded, true);
    assert.equal(warn.txExceeded, false);
    assert.equal(warn.peakMbps, 75);
    assert.equal(warn.thresholdRatio, 1.5);
    assert.ok(warn.intensityPct >= 30 && warn.intensityPct < 80);

    const critical = evaluatePortThroughputLevel(
      { rxBps: 60_000_000, txBps: 240_000_000, sampleIntervalSec: 30, updatedAtMs: 1000 },
      thresholds
    );
    assert.equal(critical.level, 'critical');
    assert.equal(critical.dominantDirection, 'tx');
    assert.equal(critical.rxExceeded, true);
    assert.equal(critical.txExceeded, true);
    assert.equal(critical.thresholdRatio, 4.8);
    assert.equal(critical.intensityPct, 100);

    const reset = evaluatePortThroughputLevel(
      { rxBps: 999_000_000, txBps: 0, sampleIntervalSec: 30, updatedAtMs: 1000, counterReset: true },
      thresholds
    );
    assert.equal(reset.level, 'normal');
    assert.equal(reset.intensityPct, 0);

    const disabled = evaluatePortThroughputLevel(
      { rxBps: 500_000_000, txBps: 0, sampleIntervalSec: 30, updatedAtMs: 1000 },
      { ...thresholds, enabled: false }
    );
    assert.equal(disabled.level, 'normal');
    assert.equal(disabled.intensityPct, 0);
  });
});
