import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFieldVerificationHtml,
  buildFieldVerificationJson,
  buildFieldVerificationSummaryText,
} from '../services/fieldDiagnosticsService';
import { analyzeSwitchHealthReport } from '../services/switchHealthAnalytics';
import { classifyDeviceHybrid } from '../services/ouiClassifier';
import type { SnmpL2MappingResult } from '../types';

test('classifyDeviceHybrid identifies Fluke Networks / NetAlly test equipment', () => {
  const res = classifyDeviceHybrid(
    'NetAlly',
    [],
    {},
    {
      mac: '00:C0:17:11:22:33',
      hostname: 'linkrunner-10g',
      lang: 'ko',
    }
  );
  assert.ok(
    res.classificationReasons.some((r) => /fluke|netally/i.test(JSON.stringify(r))),
    `expected Fluke/NetAlly reason, got ${JSON.stringify(res.classificationReasons)}`
  );
});

test('analyzeSwitchHealthReport aggregates PoE, errors, half-duplex, optical low Rx, and TDR faults', () => {
  const snmpMap: SnmpL2MappingResult = {
    success: true,
    mappedAtMs: Date.now(),
    mappings: [],
    hostMapByIp: {},
    switches: [
      {
        switchIp: '192.168.0.2',
        sysName: 'SW-3F-ACCESS',
        totalPorts: 4,
        uplinkPorts: ['Gi1/0/4'],
        lldpNeighbors: [],
        durationMs: 120,
        ports: [
          {
            ifIndex: 1,
            portName: 'Gi1/0/1',
            operStatus: 'up',
            speedMbps: 1000,
            macCount: 1,
            poeStatus: 'delivering',
            poePowerMw: 15400,
            inErrors: 12,
            outErrors: 3,
            fcsErrors: 52,
            alignmentErrors: 4,
            lateCollisions: 2,
            duplex: 'full',
          },
          {
            ifIndex: 2,
            portName: 'Gi1/0/2',
            operStatus: 'up',
            speedMbps: 100,
            macCount: 2,
            duplex: 'half',
            tdrStatus: 'open',
            tdrLengthMeters: 37,
          },
          {
            ifIndex: 3,
            portName: 'Gi1/0/3',
            operStatus: 'up',
            speedMbps: 1000,
            macCount: 1,
            poeStatus: 'fault',
          },
          {
            ifIndex: 4,
            portName: 'Te1/0/1',
            operStatus: 'up',
            speedMbps: 10000,
            macCount: 4,
            isUplink: true,
            opticalRxDbm: -22.5,
            opticalTxDbm: -3.1,
          },
          {
            ifIndex: 5,
            portName: 'Gi1/0/5',
            operStatus: 'down',
            speedMbps: 0,
            macCount: 0,
            tdrStatus: 'broken',
            tdrLengthMeters: 12,
          },
        ],
      },
    ],
  };

  const report = analyzeSwitchHealthReport(snmpMap);
  assert.equal(report.totalPoeWatts, 15.4);
  assert.equal(report.totalPoePorts, 1);
  assert.equal(report.totalErrorPorts, 1);
  assert.equal(report.totalHalfDuplexPorts, 1);
  assert.equal(report.totalOpticalLowRx, 1);
  assert.equal(report.totalTdrFaults, 2);
  assert.equal(report.totalFcsErrorPorts, 1);
  assert.equal(report.totalLateCollisionPorts, 1);
  assert.equal(report.switches[0].status, 'critical');
  assert.ok(report.anomalies.some((a) => a.kind === 'poe_fault'));
  assert.ok(report.anomalies.some((a) => a.kind === 'half_duplex'));
  assert.ok(report.anomalies.some((a) => a.kind === 'tdr_fault'));
  assert.ok(report.anomalies.some((a) => a.kind === 'optical_low_rx'));
  assert.ok(report.anomalies.some((a) => a.kind === 'fcs_errors'));
  assert.ok(report.anomalies.some((a) => a.kind === 'alignment_errors'));
  assert.ok(report.anomalies.some((a) => a.kind === 'late_collisions'));

  const ctx = {
    siteName: 'HQ <3F> MDF',
    technician: 'Kim',
    notes: 'Checked cable & <script>alert(1)</script>',
    autoTest: {
      success: true,
      overallStatus: 'pass' as const,
      score: 100,
      durationMs: 420,
      testedAtMs: Date.now(),
      engine: 'go-native',
      dnsTestHost: 'one.one.one.one',
      internetTarget: '1.1.1.1:443',
      steps: [
        {
          id: 'link',
          labelKo: '링크 상태',
          labelEn: 'Link Status',
          status: 'pass' as const,
          detail: 'eth0 (physical)',
          value: 'MTU 1500',
        },
      ],
    },
    linkQuality: null,
    switchHealth: report,
    lang: 'ko' as const,
  };

  const summary = buildFieldVerificationSummaryText(ctx);
  assert.ok(summary.includes('AutoTest: PASS (100/100'));
  assert.ok(summary.includes('PoE 15.4W'));

  const jsonParsed = JSON.parse(buildFieldVerificationJson(ctx));
  assert.equal(jsonParsed.schema, 'grid-ip-scanner2.field-verification.v2');
  assert.equal(jsonParsed.switchHealth.totalTdrFaults, 2);

  const html = buildFieldVerificationHtml(ctx);
  assert.ok(!html.includes('<script>alert(1)</script>'), 'expected HTML report to escape operator notes');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('HQ &lt;3F&gt; MDF'));
});
