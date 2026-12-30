import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeviceHistoryCsv,
  buildSnmpHealthAndHistoryReportData,
  buildSwitchHistorySnapshot,
  compareDeviceHistoryPeriods,
  mergeDeviceHistoryRecords,
  shouldRecordAutomaticSnapshot,
  type SnmpDeviceHistoryRecord,
} from '../services/snmpHistoryStore';
import { getPortTrafficRateKey } from '../services/snmpPollScheduler';
import type { SnmpL2SwitchSummary } from '../types';

function makeHub(overrides: Partial<SnmpL2SwitchSummary> = {}): SnmpL2SwitchSummary {
  return {
    switchIp: '10.0.0.2',
    sysName: 'Core-SW',
    snmpVersion: 'v3',
    matchedProfileName: 'Campus-Core',
    totalPorts: 24,
    upPortCount: 18,
    mappedMacCount: 42,
    totalFdbCount: 42,
    poeBudgetWatts: 370,
    poeAllocatedWatts: 96.4,
    uplinkPorts: ['Gi1/0/24'],
    lldpNeighbors: [],
    durationMs: 48,
    polledAtMs: 1_700_000_000_000,
    ports: [
      {
        ifIndex: 1,
        portName: 'Gi1/0/1',
        operStatus: 'up',
        speedMbps: 1000,
        macCount: 4,
        inErrors: 3,
        outErrors: 1,
        fcsErrors: 5,
        inDiscards: 2,
        outDiscards: 0,
      },
      {
        ifIndex: 2,
        portName: 'Gi1/0/2',
        operStatus: 'up',
        speedMbps: 1000,
        macCount: 2,
        inErrors: 1,
        outErrors: 0,
        fcsErrors: 2,
        inDiscards: 1,
        outDiscards: 1,
      },
    ],
    ...overrides,
  };
}

describe('snmpHistoryStore', () => {
  it('builds a non-secret snapshot aggregating traffic, PoE, errors, FCS, and discards', () => {
    const sw = makeHub();
    const k1 = getPortTrafficRateKey('10.0.0.2', 1);
    const k2 = getPortTrafficRateKey('10.0.0.2', 2);
    const rec = buildSwitchHistorySnapshot({
      sw,
      rates: {
        [k1]: { rxBps: 40_000_000, txBps: 10_000_000, sampleIntervalSec: 30, updatedAtMs: 1_700_000_000_000 },
        [k2]: { rxBps: 20_000_000, txBps: 30_000_000, sampleIntervalSec: 30, updatedAtMs: 1_700_000_000_000 },
      },
      errorRates: {
        [k1]: {
          inErrorsDelta: 2,
          outErrorsDelta: 0,
          fcsErrorsDelta: 3,
          alignmentErrorsDelta: 0,
          lateCollisionsDelta: 0,
          discardsDelta: 1,
          totalErrorDelta: 5,
          totalFaultDelta: 6,
          errorRatePerSec: 0.17,
          discardRatePerSec: 0.03,
          sampleIntervalSec: 30,
          updatedAtMs: 1_700_000_000_000,
          level: 'warn',
        },
      },
      bwBreachCount: 2,
      source: 'manual',
    });

    assert.equal(rec.switchIp, '10.0.0.2');
    assert.equal(rec.matchedProfileName, 'Campus-Core');
    assert.equal(rec.totalRxBps, 60_000_000);
    assert.equal(rec.totalTxBps, 40_000_000);
    assert.equal(rec.peakPortRxBps, 40_000_000);
    assert.equal(rec.peakPortTxBps, 30_000_000);
    assert.equal(rec.totalInErrors, 4);
    assert.equal(rec.totalOutErrors, 1);
    assert.equal(rec.totalFcsErrors, 7);
    assert.equal(rec.totalDiscards, 4);
    assert.equal(rec.errorBurstPorts, 1);
    assert.equal(rec.poeAllocatedWatts, 96.4);
    assert.equal(rec.bwBreachCount, 2);
    assert.equal(rec.source, 'manual');
  });

  it('compares current vs baseline windows across 1h, 24h, 7d, and session_half', () => {
    const now = 1_700_100_000_000;
    const baseRec: SnmpDeviceHistoryRecord = {
      id: 'b1',
      switchIp: '10.0.0.2',
      timestampMs: now - 5_400_000, // 1.5h ago -> prior 1h window [now-2h, now-1h)
      upPortCount: 12,
      totalPorts: 24,
      totalFdbCount: 20,
      poeAllocatedWatts: 50,
      totalRxBps: 100_000_000,
      totalTxBps: 40_000_000,
      totalInErrors: 2,
      totalOutErrors: 0,
      totalFcsErrors: 1,
      totalDiscards: 5,
      errorBurstPorts: 0,
      bwBreachCount: 1,
    };
    const curRec: SnmpDeviceHistoryRecord = {
      id: 'c1',
      switchIp: '10.0.0.2',
      timestampMs: now - 600_000, // 10m ago -> current 1h window
      upPortCount: 14,
      totalPorts: 24,
      totalFdbCount: 28,
      poeAllocatedWatts: 75,
      totalRxBps: 150_000_000,
      totalTxBps: 20_000_000,
      totalInErrors: 6,
      totalOutErrors: 2,
      totalFcsErrors: 4,
      totalDiscards: 11,
      errorBurstPorts: 1,
      bwBreachCount: 3,
    };

    const cmp1h = compareDeviceHistoryPeriods([baseRec, curRec], '10.0.0.2', '1h', now);
    assert.equal(cmp1h.currentCount, 1);
    assert.equal(cmp1h.baselineCount, 1);
    assert.equal(cmp1h.rxDeltaPct, 50);
    assert.equal(cmp1h.txDeltaPct, -50);
    assert.equal(cmp1h.errorDeltaCount, 6);
    assert.equal(cmp1h.fcsDeltaCount, 3);
    assert.equal(cmp1h.discardDeltaCount, 6);
    assert.equal(cmp1h.poeDeltaWatts, 25);
    assert.equal(cmp1h.breachDeltaCount, 2);

    const cmpHalf = compareDeviceHistoryPeriods([baseRec, curRec], '10.0.0.2', 'session_half', now);
    assert.equal(cmpHalf.currentCount, 1);
    assert.equal(cmpHalf.baselineCount, 1);
    assert.equal(cmpHalf.rxDeltaPct, 50);
  });

  it('deduplicates merged records, throttles automatic capture, and neutralizes CSV formulas', () => {
    const r1: SnmpDeviceHistoryRecord = {
      id: 'r1',
      switchIp: '10.0.0.2',
      switchName: '=MALICIOUS()',
      timestampMs: 1000,
      upPortCount: 1,
      totalPorts: 8,
      totalFdbCount: 2,
      totalRxBps: 1_000_000,
      totalTxBps: 500_000,
      totalInErrors: 0,
      totalOutErrors: 0,
      totalFcsErrors: 0,
      totalDiscards: 0,
      errorBurstPorts: 0,
      bwBreachCount: 0,
    };
    const r2 = { ...r1, id: 'r2', timestampMs: 2000 };
    const merged = mergeDeviceHistoryRecords([r1], [r1, r2], 5);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].id, 'r2');

    assert.equal(shouldRecordAutomaticSnapshot({ '10.0.0.2': 10_000 }, makeHub(), 40_000, 60_000), false);
    assert.equal(shouldRecordAutomaticSnapshot({ '10.0.0.2': 10_000 }, makeHub(), 75_000, 60_000), true);
    assert.equal(shouldRecordAutomaticSnapshot({}, makeHub({ error: 'timeout' }), 75_000, 60_000), false);

    const csv = buildDeviceHistoryCsv([r1], 'en');
    assert.ok(csv.includes('"=MALICIOUS()"') === false);
    assert.ok(csv.includes("'=MALICIOUS()"));
  });

  it('builds PoE, CRC, patch label, anomaly, and period comparison report data', () => {
    const now = 1_700_100_000_000;
    const sw = makeHub({
      ports: [
        {
          ifIndex: 1,
          portName: 'Gi1/0/1',
          operStatus: 'up',
          speedMbps: 1000,
          macCount: 2,
          nativeVlanId: 10,
          taggedVlanIds: [20],
          poeStatus: 'delivering',
          poePowerMw: 12500,
          inErrors: 4,
          outErrors: 1,
          fcsErrors: 6,
          inDiscards: 2,
          outDiscards: 0,
        },
        {
          ifIndex: 2,
          portName: 'Gi1/0/2',
          operStatus: 'up',
          speedMbps: 1000,
          macCount: 1,
          poeStatus: 'fault',
          poePowerMw: 0,
        },
      ],
    });

    const report = buildSnmpHealthAndHistoryReportData({
      snmpL2Map: { switches: [sw], macToPort: {}, totalMapped: 3, polledAtMs: now },
      portLabels: {
        '10.0.0.2::Gi1/0/1': { patchPanel: 'PP-A', jackId: 'J12', updatedAtMs: now },
      },
      linkFlapLogs: [
        {
          id: 'f1',
          ts: now - 1000,
          switchIp: '10.0.0.2',
          switchName: 'Core-SW',
          ifIndex: 1,
          portName: 'Gi1/0/1',
          fromStatus: 'up',
          toStatus: 'down',
          windowTransitions: 1,
          level: 'warn',
        },
      ],
      deviceHistory: [
        {
          id: 'h1',
          switchIp: '10.0.0.2',
          switchName: 'Core-SW',
          timestampMs: now - 5_000_000,
          upPortCount: 10,
          totalPorts: 24,
          totalFdbCount: 20,
          poeAllocatedWatts: 40,
          totalRxBps: 10_000_000,
          totalTxBps: 5_000_000,
          totalInErrors: 1,
          totalOutErrors: 0,
          totalFcsErrors: 1,
          totalDiscards: 0,
          errorBurstPorts: 0,
          bwBreachCount: 0,
        },
        {
          id: 'h2',
          switchIp: '10.0.0.2',
          switchName: 'Core-SW',
          timestampMs: now - 300_000,
          upPortCount: 12,
          totalPorts: 24,
          totalFdbCount: 25,
          poeAllocatedWatts: 55,
          totalRxBps: 20_000_000,
          totalTxBps: 10_000_000,
          totalInErrors: 4,
          totalOutErrors: 1,
          totalFcsErrors: 6,
          totalDiscards: 2,
          errorBurstPorts: 1,
          bwBreachCount: 1,
        },
      ],
      nowMs: now,
    });

    assert.equal(report.anomalySummary.poeDeliveringPorts, 1);
    assert.equal(report.anomalySummary.poeFaultPorts, 1);
    assert.equal(report.anomalySummary.totalPoeWatts, 12.5);
    assert.equal(report.anomalySummary.crcErrorPorts, 1);
    assert.equal(report.anomalySummary.linkFlapCount, 1);

    assert.equal(report.portHealthRows.length, 2);
    assert.equal(report.portHealthRows[0].portName, 'Gi1/0/2');
    assert.equal(report.portHealthRows[0].healthLevel, 'critical');
    assert.equal(report.portHealthRows[1].portName, 'Gi1/0/1');
    assert.equal(report.portHealthRows[1].patchLabel, 'PP-A · J12');
    assert.equal(report.portHealthRows[1].flapCount, 1);

    assert.ok(report.periodCompareRows.some((p) => p.period === '1h' && p.rxDeltaPct === 100));
    assert.ok(report.periodCompareRows.some((p) => p.period === '24h'));
    assert.ok(report.periodCompareRows.some((p) => p.period === '7d'));
  });
});

