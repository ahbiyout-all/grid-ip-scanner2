import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildHostQuarantineKey,
  buildPortQuarantineKey,
  isHostQuarantined,
  isPortQuarantined,
  sanitizeQuarantineMap,
  shouldAutoCaptureIncidentSnapshot,
  toggleQuarantineTag,
} from '../services/incidentResponseService';
import {
  buildTopologyReplayFrames,
  compareReplayFrameToLive,
} from '../services/topologyTimelineReplay';
import {
  computeNetworkSecurityScore,
  gradeFromSecurityScore,
} from '../services/securityScoreService';
import type { ScanResult, SnmpL2MappingResult } from '../types';

test('incidentResponseService: toggleQuarantineTag toggles host and port tags non-destructively', () => {
  const hostToggle1 = toggleQuarantineTag(
    {},
    { kind: 'host', ip: '192.168.1.50', reason: 'ARP conflict', nowMs: 1000 }
  );
  assert.equal(hostToggle1.quarantined, true);
  assert.equal(hostToggle1.key, buildHostQuarantineKey('192.168.1.50'));
  assert.equal(isHostQuarantined(hostToggle1.nextMap, '192.168.1.50'), true);

  const portToggle1 = toggleQuarantineTag(hostToggle1.nextMap, {
    kind: 'port',
    ip: '192.168.1.2',
    portName: 'Gi1/0/12',
    reason: 'FLAP 4/10m',
    source: 'alert',
    nowMs: 2000,
  });
  assert.equal(portToggle1.quarantined, true);
  assert.equal(portToggle1.key, buildPortQuarantineKey('192.168.1.2', 'gi1/0/12'));
  assert.equal(isPortQuarantined(portToggle1.nextMap, '192.168.1.2', 'Gi1/0/12'), true);

  const hostToggle2 = toggleQuarantineTag(portToggle1.nextMap, {
    kind: 'host',
    ip: '192.168.1.50',
  });
  assert.equal(hostToggle2.quarantined, false);
  assert.equal(isHostQuarantined(hostToggle2.nextMap, '192.168.1.50'), false);
  assert.equal(isPortQuarantined(hostToggle2.nextMap, '192.168.1.2', 'Gi1/0/12'), true);

  const sanitized = sanitizeQuarantineMap({
    bad: { kind: 'port', ip: '10.0.0.1' }, // missing portName
    good: portToggle1.nextMap[portToggle1.key],
  });
  assert.equal(Object.keys(sanitized).length, 1);
});

test('incidentResponseService: shouldAutoCaptureIncidentSnapshot enforces cooldown per switch', () => {
  const lastBySwitch: Record<string, number> = { '10.0.0.1': 100_000 };
  assert.equal(shouldAutoCaptureIncidentSnapshot(lastBySwitch, '10.0.0.1', 150_000, 120_000), false);
  assert.equal(shouldAutoCaptureIncidentSnapshot(lastBySwitch, '10.0.0.1', 220_000, 120_000), true);
  assert.equal(shouldAutoCaptureIncidentSnapshot(lastBySwitch, '10.0.0.2', 110_000, 120_000), true);
  assert.equal(shouldAutoCaptureIncidentSnapshot(lastBySwitch, '', 999_000, 120_000), false);
});

test('topologyTimelineReplay: builds chronological frames and compares against live SNMP state', () => {
  const baseTs = 1_700_000_000_000;
  const frames = buildTopologyReplayFrames({
    deviceHistory: [
      {
        id: 'h2',
        switchIp: '192.168.1.2',
        switchName: 'SW-CORE',
        timestampMs: baseTs + 120_000,
        upPortCount: 10,
        totalPorts: 24,
        totalFdbCount: 18,
        totalRxBps: 50_000_000,
        totalTxBps: 20_000_000,
        totalInErrors: 2,
        totalOutErrors: 0,
        totalFcsErrors: 1,
        totalDiscards: 0,
        errorBurstPorts: 0,
        bwBreachCount: 0,
      },
      {
        id: 'h1',
        switchIp: '192.168.1.2',
        switchName: 'SW-CORE',
        timestampMs: baseTs,
        upPortCount: 10,
        totalPorts: 24,
        totalFdbCount: 18,
        totalRxBps: 10_000_000,
        totalTxBps: 5_000_000,
        totalInErrors: 0,
        totalOutErrors: 0,
        totalFcsErrors: 0,
        totalDiscards: 0,
        errorBurstPorts: 0,
        bwBreachCount: 0,
      },
    ],
    linkFlapLogs: [
      {
        id: 'f1',
        ts: baseTs + 122_000,
        switchIp: '192.168.1.2',
        switchName: 'SW-CORE',
        ifIndex: 5,
        portName: 'Gi1/0/5',
        fromStatus: 'up',
        toStatus: 'down',
        windowTransitions: 4,
        level: 'critical',
      },
    ],
  });

  assert.equal(frames.length, 2);
  assert.ok(frames[0].ts < frames[1].ts);
  assert.equal(frames[1].severity, 'critical');
  assert.equal(frames[1].totalFlaps, 1);

  const liveMap: SnmpL2MappingResult = {
    success: true,
    mappedAtMs: baseTs + 300_000,
    totalHostsMapped: 1,
    switches: [
      {
        switchIp: '192.168.1.2',
        sysName: 'SW-CORE',
        totalPorts: 24,
        upPortCount: 10,
        totalFdbCount: 18,
        ports: [
          {
            ifIndex: 5,
            portName: 'Gi1/0/5',
            operStatus: 'up',
            speedMbps: 1000,
            isUplink: false,
            macCount: 1,
            inErrors: 10,
            outErrors: 0,
            fcsErrors: 5,
          },
        ],
        fdbEntries: [],
        arpEntries: [],
        routes: [],
        neighbors: [],
        vlans: [],
      },
    ],
    hostMapByIp: {},
    uplinkEdges: [],
  };

  const cmp = compareReplayFrameToLive({
    frame: frames[0],
    snmpL2Map: liveMap,
    portTrafficRates: {
      '192.168.1.2::5': {
        rxBps: 40_000_000,
        txBps: 10_000_000,
        sampleIntervalSec: 15,
        updatedAtMs: baseTs + 300_000,
      },
    },
  });
  assert.equal(cmp.bySwitch['192.168.1.2'].errorDelta, 10);
  assert.equal(cmp.bySwitch['192.168.1.2'].fcsDelta, 5);
  assert.equal(cmp.bySwitch['192.168.1.2'].direction, 'degraded');
  assert.equal(cmp.degradedSwitchCount, 1);
});

test('securityScoreService: grades clean network A and deducts for risk ports, conflicts, anomalies, CRC, and PoE faults', () => {
  const clean = computeNetworkSecurityScore({
    results: {
      '192.168.1.10': {
        ip: '192.168.1.10',
        status: 'active',
        device: { ip: '192.168.1.10', openPorts: [80, 443] },
      },
    },
  });
  assert.equal(clean.score, 100);
  assert.equal(clean.grade, 'A');

  assert.equal(gradeFromSecurityScore(85), 'B');
  assert.equal(gradeFromSecurityScore(70), 'C');
  assert.equal(gradeFromSecurityScore(55), 'D');
  assert.equal(gradeFromSecurityScore(40), 'F');

  const riskyResults: Record<string, ScanResult> = {
    '192.168.1.20': {
      ip: '192.168.1.20',
      status: 'active',
      isConflict: true,
      device: { ip: '192.168.1.20', openPorts: [23, 445, 3389] },
    },
  };
  const riskyMap: SnmpL2MappingResult = {
    success: true,
    mappedAtMs: 1_000,
    totalHostsMapped: 1,
    switches: [
      {
        switchIp: '192.168.1.2',
        sysName: 'SW1',
        totalPorts: 1,
        upPortCount: 1,
        totalFdbCount: 1,
        ports: [
          {
            ifIndex: 1,
            portName: 'Gi1/0/1',
            operStatus: 'up',
            speedMbps: 1000,
            isUplink: false,
            macCount: 1,
            poeStatus: 'fault',
          },
        ],
        fdbEntries: [],
        arpEntries: [],
        routes: [],
        neighbors: [],
        vlans: [],
      },
    ],
    hostMapByIp: {},
    uplinkEdges: [],
  };

  const baseInput = {
    results: riskyResults,
    snmpL2Map: riskyMap,
    portErrorRates: {
      '192.168.1.2::1': {
        inErrorsDelta: 0,
        outErrorsDelta: 0,
        fcsErrorsDelta: 30,
        alignmentErrorsDelta: 0,
        lateCollisionsDelta: 0,
        discardsDelta: 0,
        totalErrorDelta: 30,
        totalFaultDelta: 30,
        errorRatePerSec: 2,
        discardRatePerSec: 0,
        sampleIntervalSec: 15,
        updatedAtMs: 1000,
        level: 'critical' as const,
      },
    },
    linkFlapLogs: [
      {
        id: 'fl1',
        ts: 1000,
        switchIp: '192.168.1.2',
        switchName: 'SW1',
        ifIndex: 1,
        portName: 'Gi1/0/1',
        fromStatus: 'up' as const,
        toStatus: 'down' as const,
        windowTransitions: 4,
        level: 'critical' as const,
      },
    ],
  };

  const unquarantined = computeNetworkSecurityScore(baseInput);

  assert.ok(unquarantined.score < 70);
  assert.equal(unquarantined.highRiskHosts.length, 1);

  const quarantinedRes = toggleQuarantineTag({}, { kind: 'host', ip: '192.168.1.20' });
  const withQuarantine = computeNetworkSecurityScore({
    ...baseInput,
    quarantineMap: quarantinedRes.nextMap,
  });
  assert.equal(withQuarantine.score, unquarantined.score);
  assert.equal(withQuarantine.quarantinedCount, 1);
});
