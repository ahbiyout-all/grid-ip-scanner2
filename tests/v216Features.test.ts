import test from 'node:test';
import assert from 'node:assert/strict';

import {
  exportQuarantineTagsCsv,
  formatQuarantineRemaining,
  pruneExpiredQuarantineRecords,
  toggleQuarantineTag,
} from '../services/incidentResponseService.ts';
import {
  computeSlaAndRepeatFaults,
  exportSlaReportCsv,
} from '../services/slaAnalyticsService.ts';
import {
  exportReplayTimelineCsv,
  toggleReplayBookmark,
  type TopologyReplayFrame,
} from '../services/topologyTimelineReplay.ts';

test('quarantine TTL expiration pruning and CSV formula neutralization', () => {
  const now = 1_766_400_000_000;
  let map = {};
  const addShort = toggleQuarantineTag(map, {
    kind: 'port',
    ip: '10.0.0.1',
    portName: 'Gi1/0/5',
    reason: '=CMD|calc',
    source: 'alert',
    ttlMs: 60_000,
    nowMs: now,
  });
  map = addShort.nextMap;
  const addPerm = toggleQuarantineTag(map, {
    kind: 'host',
    ip: '10.0.0.50',
    reason: 'Permanent watch',
    ttlMs: 0,
    nowMs: now,
  });
  map = addPerm.nextMap;

  assert.equal(Object.keys(map).length, 2);
  assert.equal(formatQuarantineRemaining(now + 45_000, true, now), '1분');
  assert.equal(formatQuarantineRemaining(undefined, false, now), 'Perm');

  const csv = exportQuarantineTagsCsv(map, now);
  assert.ok(csv.includes("'=CMD|calc"), 'CSV export should neutralize formula triggers');

  const pruned = pruneExpiredQuarantineRecords(map, now + 120_000);
  assert.equal(pruned.prunedCount, 1);
  assert.equal(Object.keys(pruned.nextMap).length, 1);
  assert.ok(pruned.nextMap['host::10.0.0.50']);
});

test('computeSlaAndRepeatFaults ranks repeat fault ports and exports safe CSV', () => {
  const now = 1_766_400_000_000;
  const result = computeSlaAndRepeatFaults({
    nowMs: now,
    windowMs: 24 * 3600_000,
    topN: 3,
    snmpL2Map: {
      switches: [
        { switchIp: '10.0.0.1', sysName: '=CoreSW', ports: [] },
        { switchIp: '10.0.0.2', sysName: 'EdgeSW', ports: [] },
      ],
    } as any,
    linkFlapLogs: [
      { id: 'f1', ts: now - 10_000, switchIp: '10.0.0.1', switchName: '=CoreSW', ifIndex: 1, portName: 'Gi1/0/1', windowTransitions: 5, level: 'critical' },
      { id: 'f2', ts: now - 5_000, switchIp: '10.0.0.1', switchName: '=CoreSW', ifIndex: 1, portName: 'Gi1/0/1', windowTransitions: 6, level: 'critical' },
    ] as any,
    portErrorLogs: [
      { id: 'e1', ts: now - 8_000, switchIp: '10.0.0.2', switchName: 'EdgeSW', ifIndex: 2, portName: 'Gi1/0/2', totalErrorDelta: 20, fcsErrorsDelta: 10, discardsDelta: 0, level: 'warn' },
    ] as any,
  });

  assert.equal(result.totalSwitches, 2);
  assert.equal(result.totalFaultEvents, 3);
  assert.equal(result.topFaultPorts[0].portName, 'Gi1/0/1');
  assert.equal(result.topFaultPorts[0].flapCount, 2);
  assert.ok(result.switchRows[0].availabilityPct < result.switchRows[1].availabilityPct);

  const csv = exportSlaReportCsv(result);
  assert.ok(csv.includes("'=CoreSW"), 'SLA CSV should neutralize formula triggers');
});

test('topology replay bookmarks toggle and export formula-safe CSV', () => {
  const frame: TopologyReplayFrame = {
    id: 'frame:1766400000000',
    ts: 1_766_400_000_000,
    label: '12/22 10:00:00',
    switches: {},
    totalRxMbps: 120.5,
    totalTxMbps: 80.25,
    totalErrors: 12,
    totalFcsErrors: 4,
    totalBreaches: 1,
    totalFlaps: 2,
    totalMacMoves: 1,
    severity: 'critical',
    sourceTags: ['history', 'flap'],
  };

  const added = toggleReplayBookmark([], frame, '@malicious-note', 1_766_400_000_000);
  assert.equal(added.added, true);
  assert.equal(added.nextBookmarks.length, 1);

  const csv = exportReplayTimelineCsv([frame], added.nextBookmarks);
  assert.ok(csv.includes('YES'));
  assert.ok(csv.includes("'@malicious-note"));

  const removed = toggleReplayBookmark(added.nextBookmarks, frame);
  assert.equal(removed.added, false);
  assert.equal(removed.nextBookmarks.length, 0);
});
