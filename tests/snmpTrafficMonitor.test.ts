import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  DEFAULT_SNMP_BANDWIDTH_ALERT_RULES,
  MAX_PORT_TRAFFIC_SAMPLES,
  accumulatePortTrafficPeaks,
  appendPortTrafficHistory,
  buildBandwidthBreachCsv,
  buildLinkFlapCsv,
  buildMacMoveCsv,
  buildPortHealthCsv,
  buildTrafficBottleneckReportData,
  collectAvailableTopologyVlans,
  collectTopologyVlanCounts,
  computePortErrorRates,
  computeTopologyVlanFilterSubset,
  detectMacMoves,
  detectPortLinkFlaps,
  doesNodeMatchVlanFilter,
  evaluateBandwidthBreachAlerts,
  evaluatePortErrorAlerts,
  evaluateSparklineHistoricalBaseline,
  prependBandwidthBreachLogs,
  resolveTopologyEdgeHealthOverlay,
  resolveTopologyEdgeTraffic,
  sanitizeSnmpBandwidthAlertRules,
  type SnmpPortErrorThresholds,
} from '../services/snmpTrafficMonitor';
import { getPortTrafficRateKey, type SnmpBandwidthThresholds, type SnmpPortTrafficRate } from '../services/snmpPollScheduler';
import {
  buildPreparedReportDataset,
  generateJsonReportString,
  generateMarkdownReportString,
  generateMultiSheetXlsxBuffer,
  generatePrintableAuditHtml,
  getDefaultBranding,
  getDefaultReportConfig,
} from '../commercial/frontend/services/reportCenterService';
import type { LicenseInfo, ScanResult, ScanSnapshot, SnmpL2MappingResult, SnmpL2SwitchSummary } from '../types';

function makeSwitch(overrides: Partial<SnmpL2SwitchSummary> = {}): SnmpL2SwitchSummary {
  return {
    switchIp: '10.0.0.2',
    sysName: 'CORE-SW1',
    snmpVersion: 'v2c',
    totalPorts: 3,
    mappedMacCount: 2,
    uplinkPorts: ['Gi1/0/24'],
    lldpNeighbors: [],
    durationMs: 35,
    ports: [
      {
        ifIndex: 1,
        portName: 'Gi1/0/1',
        alias: 'UPLINK-NAS',
        operStatus: 'up',
        speedMbps: 1000,
        macCount: 2,
        inOctets: 1000,
        outOctets: 2000,
      },
      {
        ifIndex: 2,
        portName: 'Gi1/0/2',
        alias: 'AP-FLOOR2',
        operStatus: 'up',
        speedMbps: 1000,
        macCount: 1,
        inOctets: 1000,
        outOctets: 2000,
      },
      {
        ifIndex: 24,
        portName: 'Gi1/0/24',
        alias: 'TRUNK-CORE',
        operStatus: 'up',
        speedMbps: 10000,
        macCount: 8,
        inOctets: 1000,
        outOctets: 2000,
      },
    ],
    ...overrides,
  };
}

function makeMap(switches: SnmpL2SwitchSummary[], mappedAtMs = 10_000): SnmpL2MappingResult {
  return {
    success: true,
    mappedAtMs,
    switches,
    mappings: [],
    hostMapByIp: {},
  };
}

function makeProLicense(): LicenseInfo {
  return {
    tier: 'pro',
    licenseType: 'pro',
    licensedTo: 'QA Lab',
    maxSubnets: 10,
    features: {
      visualGrid: true,
      fastPing: true,
      ouiLookup: true,
      portScanDeep: true,
      diffCompare: true,
      autoMonitor: true,
      exportReport: true,
      multiSubnet: true,
      remoteBoot: true,
      intruderDetection: true,
    },
    bindingStatus: 'valid',
    hybridMode: 'online_verified',
    signatureVerified: true,
    backendAuthoritative: true,
  };
}

describe('snmpTrafficMonitor', () => {
  it('sanitizes alert rules safely', () => {
    assert.deepEqual(sanitizeSnmpBandwidthAlertRules(null), DEFAULT_SNMP_BANDWIDTH_ALERT_RULES);
    assert.deepEqual(
      sanitizeSnmpBandwidthAlertRules({
        notifyDesktop: false,
        notifyTray: true,
        alertOnWarn: true,
        alertOnCritical: false,
        cooldownMinutes: 999,
      }),
      {
        notifyDesktop: false,
        notifyTray: true,
        alertOnWarn: true,
        alertOnCritical: false,
        cooldownMinutes: 60,
      }
    );
  });

  it('appends rolling port history monotonically, preserves counter-reset flag, and caps at maxSamples', () => {
    const key = getPortTrafficRateKey('10.0.0.2', 1);
    let hist: ReturnType<typeof appendPortTrafficHistory> = {};

    for (let i = 1; i <= MAX_PORT_TRAFFIC_SAMPLES + 5; i++) {
      const rate: SnmpPortTrafficRate = {
        rxBps: i * 1_000_000,
        txBps: i * 500_000,
        sampleIntervalSec: 30,
        updatedAtMs: i * 1000,
        ...(i === 43 ? { counterReset: true } : {}),
      };
      hist = appendPortTrafficHistory(hist, { [key]: rate });
    }

    assert.equal(hist[key].length, MAX_PORT_TRAFFIC_SAMPLES);
    assert.equal(hist[key][0].ts, 6000);
    assert.equal(hist[key][hist[key].length - 1].ts, 45_000);
    const resetSample = hist[key].find((s) => s.ts === 43_000);
    assert.ok(resetSample?.counterReset);

    // Non-monotonic timestamp is ignored and returns exact same reference
    const unchanged = appendPortTrafficHistory(hist, {
      [key]: { rxBps: 99_000_000, txBps: 0, sampleIntervalSec: 30, updatedAtMs: 45_000 },
    });
    assert.equal(unchanged, hist);
  });

  it('accumulates per-port peak stats idempotently and skips counter resets', () => {
    const swMap = makeMap([makeSwitch()]);
    const thresholds: SnmpBandwidthThresholds = { enabled: true, warnMbps: 50, criticalMbps: 200 };
    const k1 = getPortTrafficRateKey('10.0.0.2', 1);
    const k2 = getPortTrafficRateKey('10.0.0.2', 2);

    const rates1: Record<string, SnmpPortTrafficRate> = {
      [k1]: { rxBps: 80_000_000, txBps: 10_000_000, sampleIntervalSec: 30, updatedAtMs: 1000 }, // warn
      [k2]: { rxBps: 500_000_000, txBps: 0, sampleIntervalSec: 30, updatedAtMs: 1000, counterReset: true }, // skip
    };
    const peaks1 = accumulatePortTrafficPeaks({}, swMap, rates1, thresholds);
    assert.equal(peaks1[k1].peakMbps === undefined ? peaks1[k1].peakBps : 0, 80_000_000);
    assert.equal(peaks1[k1].sampleCount, 1);
    assert.equal(peaks1[k1].warnCount, 1);
    assert.equal(peaks1[k1].breachCount, 1);
    assert.equal(peaks1[k2], undefined);

    // Same timestamp should be a no-op
    const peaksDup = accumulatePortTrafficPeaks(peaks1, swMap, rates1, thresholds);
    assert.equal(peaksDup, peaks1);

    // Next sample with lower traffic preserves higher peakRxBps while advancing sampleCount
    const rates2: Record<string, SnmpPortTrafficRate> = {
      [k1]: { rxBps: 20_000_000, txBps: 250_000_000, sampleIntervalSec: 30, updatedAtMs: 2000 }, // critical tx
    };
    const peaks2 = accumulatePortTrafficPeaks(peaks1, swMap, rates2, thresholds);
    assert.equal(peaks2[k1].peakRxBps, 80_000_000);
    assert.equal(peaks2[k1].peakTxBps, 250_000_000);
    assert.equal(peaks2[k1].peakBps, 250_000_000);
    assert.equal(peaks2[k1].latestRxBps, 20_000_000);
    assert.equal(peaks2[k1].criticalCount, 1);
    assert.equal(peaks2[k1].breachCount, 2);
    assert.equal(peaks2[k1].lastLevel, 'critical');
  });

  it('evaluates bandwidth breach alerts with cooldown deduplication and warn->critical escalation', () => {
    const swMap = makeMap([makeSwitch()]);
    const thresholds: SnmpBandwidthThresholds = { enabled: true, warnMbps: 50, criticalMbps: 200 };
    const rules = {
      notifyDesktop: true,
      notifyTray: true,
      alertOnWarn: true,
      alertOnCritical: true,
      cooldownMinutes: 5,
    };
    const k1 = getPortTrafficRateKey('10.0.0.2', 1);

    // Initial warn at t=100_000
    const res1 = evaluateBandwidthBreachAlerts({
      snmpL2Map: swMap,
      rates: { [k1]: { rxBps: 75_000_000, txBps: 5_000_000, sampleIntervalSec: 30, updatedAtMs: 100_000 } },
      thresholds,
      rules,
      cooldownMap: {},
      nowMs: 100_000,
    });
    assert.equal(res1.newEvents.length, 1);
    assert.equal(res1.newEvents[0].level, 'warn');

    // Another warn within 5 minutes -> suppressed
    const res2 = evaluateBandwidthBreachAlerts({
      snmpL2Map: swMap,
      rates: { [k1]: { rxBps: 90_000_000, txBps: 5_000_000, sampleIntervalSec: 30, updatedAtMs: 160_000 } },
      thresholds,
      rules,
      cooldownMap: res1.nextCooldownMap,
      nowMs: 160_000,
    });
    assert.equal(res2.newEvents.length, 0);

    // Escalation to critical within cooldown -> fires immediately!
    const res3 = evaluateBandwidthBreachAlerts({
      snmpL2Map: swMap,
      rates: { [k1]: { rxBps: 240_000_000, txBps: 10_000_000, sampleIntervalSec: 30, updatedAtMs: 190_000 } },
      thresholds,
      rules,
      cooldownMap: res2.nextCooldownMap,
      nowMs: 190_000,
    });
    assert.equal(res3.newEvents.length, 1);
    assert.equal(res3.newEvents[0].level, 'critical');
    assert.equal(res3.newEvents[0].peakMbps, 240);

    // Repeated critical within cooldown -> suppressed
    const res4 = evaluateBandwidthBreachAlerts({
      snmpL2Map: swMap,
      rates: { [k1]: { rxBps: 260_000_000, txBps: 10_000_000, sampleIntervalSec: 30, updatedAtMs: 220_000 } },
      thresholds,
      rules,
      cooldownMap: res3.nextCooldownMap,
      nowMs: 220_000,
    });
    assert.equal(res4.newEvents.length, 0);

    // After cooldown expires -> fires again
    const res5 = evaluateBandwidthBreachAlerts({
      snmpL2Map: swMap,
      rates: { [k1]: { rxBps: 260_000_000, txBps: 10_000_000, sampleIntervalSec: 30, updatedAtMs: 600_000 } },
      thresholds,
      rules,
      cooldownMap: res4.nextCooldownMap,
      nowMs: 600_000,
    });
    assert.equal(res5.newEvents.length, 1);

    // Prepend deduplication + CSV formula neutralization
    const combined = prependBandwidthBreachLogs(
      [{ ...res1.newEvents[0], switchName: '=CMD()' }],
      [...res3.newEvents, res1.newEvents[0]]
    );
    const csv = buildBandwidthBreachCsv(combined, 'en');
    assert.ok(csv.includes('"=CMD()"') === false);
    assert.ok(csv.includes("'=CMD()"));
  });

  it('resolves topology edge traffic for access and switch-to-switch links', () => {
    const swMap = makeMap([makeSwitch()]);
    const thresholds: SnmpBandwidthThresholds = { enabled: true, warnMbps: 50, criticalMbps: 200 };
    const k1 = getPortTrafficRateKey('10.0.0.2', 1);
    const k24 = getPortTrafficRateKey('10.0.0.2', 24);
    const rates: Record<string, SnmpPortTrafficRate> = {
      [k1]: { rxBps: 85_000_000, txBps: 12_000_000, sampleIntervalSec: 30, updatedAtMs: 1000 },
      [k24]: { rxBps: 450_000_000, txBps: 320_000_000, sampleIntervalSec: 30, updatedAtMs: 1000 },
    };

    const accessInfo = resolveTopologyEdgeTraffic(
      {
        fromIp: '10.0.0.2',
        toIp: '10.0.0.50',
        relation: 'switch_access',
        switchIp: '10.0.0.2',
        switchPort: 'Gi1/0/1',
      },
      swMap,
      rates,
      thresholds
    );
    assert.ok(accessInfo);
    assert.equal(accessInfo.level, 'warn');
    assert.equal(accessInfo.labelCompact, '↓85M ↑12M');

    const trunkInfo = resolveTopologyEdgeTraffic(
      {
        fromIp: '10.0.0.2',
        toIp: '10.0.0.3',
        relation: 'switch_to_switch',
        localPort: 'Gi1/0/24',
        remotePort: 'Gi1/0/1',
      },
      swMap,
      rates,
      thresholds
    );
    assert.ok(trunkInfo);
    assert.equal(trunkInfo.level, 'critical');
    assert.equal(trunkInfo.utilizationPct, 4.5);
  });

  it('builds bottleneck report sorted by severity -> breachCount -> peakMbps and exports 5/6_Traffic_Peaks sheets', async () => {
    const swMap = makeMap([makeSwitch({ sysName: '=SW-CORE' })]);
    const thresholds: SnmpBandwidthThresholds = { enabled: true, warnMbps: 50, criticalMbps: 200 };
    const k1 = getPortTrafficRateKey('10.0.0.2', 1);
    const k2 = getPortTrafficRateKey('10.0.0.2', 2);
    const k24 = getPortTrafficRateKey('10.0.0.2', 24);

    const rates: Record<string, SnmpPortTrafficRate> = {
      [k1]: { rxBps: 90_000_000, txBps: 10_000_000, sampleIntervalSec: 30, updatedAtMs: 2000 }, // warn 90M
      [k2]: { rxBps: 15_000_000, txBps: 5_000_000, sampleIntervalSec: 30, updatedAtMs: 2000 }, // normal 15M
      [k24]: { rxBps: 310_000_000, txBps: 140_000_000, sampleIntervalSec: 30, updatedAtMs: 2000 }, // critical 310M
    };

    const peaks = accumulatePortTrafficPeaks({}, swMap, rates, thresholds);
    const { NewEvents } = (() => {
      const ev = evaluateBandwidthBreachAlerts({
        snmpL2Map: swMap,
        rates,
        thresholds,
        rules: { ...DEFAULT_SNMP_BANDWIDTH_ALERT_RULES, alertOnWarn: true },
        cooldownMap: {},
        nowMs: 2000,
      });
      return { NewEvents: ev.newEvents };
    })();

    const bottleneck = buildTrafficBottleneckReportData({
      snmpL2Map: swMap,
      portTrafficRates: rates,
      portTrafficPeaks: peaks,
      bwThresholds: thresholds,
    });
    assert.equal(bottleneck.rows.length, 3);
    assert.equal(bottleneck.rows[0].portName, 'Gi1/0/24');
    assert.equal(bottleneck.rows[0].level, 'critical');
    assert.equal(bottleneck.rows[1].portName, 'Gi1/0/1');
    assert.equal(bottleneck.rows[1].level, 'warn');
    assert.equal(bottleneck.rows[2].portName, 'Gi1/0/2');
    assert.equal(bottleneck.summary.overThresholdPorts, 2);
    assert.equal(bottleneck.summary.highestPeakMbps, 310);

    const results: Record<string, ScanResult> = {
      '10.0.0.2': {
        ip: '10.0.0.2',
        status: 'active',
        device: { ip: '10.0.0.2', mac: '00:11:22:33:44:02', vendor: 'Cisco', hostname: 'CORE-SW1', latency: 2, openPorts: [] },
      },
    };
    const allIps = ['10.0.0.1', '10.0.0.2'];
    const baselineSnapshot: ScanSnapshot = {
      id: 'snap_1',
      timestamp: 1000,
      label: 'Baseline',
      subnet: '10.0.0',
      start: 1,
      end: 2,
      activeCount: 0,
      results: {},
    };

    // Without baseline diff -> 5_Traffic_Peaks
    const datasetNoDiff = buildPreparedReportDataset({
      scope: 'active',
      sortBy: 'ip',
      sortDir: 'asc',
      subnet: '10.0.0',
      start: 1,
      end: 2,
      allIps,
      results,
      license: makeProLicense(),
      branding: getDefaultBranding('en'),
      lang: 'en',
      snmpL2Map: swMap,
      portTrafficRates: rates,
      portTrafficPeaks: peaks,
      bwThresholds: thresholds,
      bwBreachLogs: NewEvents,
    });
    const xlsxNoDiff = await generateMultiSheetXlsxBuffer(datasetNoDiff, getDefaultReportConfig());
    const zipNoDiff = await JSZip.loadAsync(xlsxNoDiff);
    const workbookXmlNoDiff = await zipNoDiff.file('xl/workbook.xml')!.async('string');
    assert.ok(workbookXmlNoDiff.includes('name="5_Traffic_Peaks"'));
    const sheet5Xml = await zipNoDiff.file('xl/worksheets/sheet5.xml')!.async('string');
    assert.ok(sheet5Xml.includes('<ignoredErrors><ignoredError sqref="A1:N'));

    // With baseline diff -> 6_Traffic_Peaks
    const datasetWithDiff = buildPreparedReportDataset({
      scope: 'active',
      sortBy: 'ip',
      sortDir: 'asc',
      subnet: '10.0.0',
      start: 1,
      end: 2,
      allIps,
      results,
      baselineSnapshot,
      includeDiffSection: true,
      license: makeProLicense(),
      branding: getDefaultBranding('en'),
      lang: 'en',
      snmpL2Map: swMap,
      portTrafficRates: rates,
      portTrafficPeaks: peaks,
      bwThresholds: thresholds,
      bwBreachLogs: NewEvents,
    });
    const xlsxWithDiff = await generateMultiSheetXlsxBuffer(datasetWithDiff, getDefaultReportConfig());
    const zipWithDiff = await JSZip.loadAsync(xlsxWithDiff);
    const workbookXmlWithDiff = await zipWithDiff.file('xl/workbook.xml')!.async('string');
    assert.ok(workbookXmlWithDiff.includes('name="5_Snapshot_Diff"'));
    assert.ok(workbookXmlWithDiff.includes('name="6_Traffic_Peaks"'));

    // JSON, Markdown, Printable HTML also include Traffic Peaks

    const jsonParsed = JSON.parse(generateJsonReportString(datasetWithDiff, getDefaultReportConfig()));
    assert.equal(jsonParsed.analytics.trafficBottleneck.summary.criticalPorts, 1);
    assert.equal(jsonParsed.analytics.bandwidthBreachLogs.length, 2);

    const mdStr = generateMarkdownReportString(datasetWithDiff, getDefaultReportConfig());
    assert.ok(mdStr.includes('Traffic Peak & Overloaded Ports'));
    assert.ok(mdStr.includes('Gi1/0/24'));

    const htmlStr = generatePrintableAuditHtml(datasetWithDiff, getDefaultReportConfig());
    assert.ok(htmlStr.includes('Traffic Peak &amp; Overloaded Ports') || htmlStr.includes('Traffic Peak & Overloaded Ports'));
    assert.ok(htmlStr.includes('Gi1/0/24'));
  });

  it('evaluates sparkline historical baseline averages and surge severities accurately', () => {
    // 1. Empty and single-sample inputs do not trigger exceedance
    const emptyRes = evaluateSparklineHistoricalBaseline([]);
    assert.equal(emptyRes.exceedsAverage, false);
    assert.equal(emptyRes.baselineCount, 0);
    assert.equal(emptyRes.surgeSeverity, 'normal');

    const singleRes = evaluateSparklineHistoricalBaseline([
      { ts: 1000, rxBps: 5_000_000, txBps: 2_000_000, peakBps: 5_000_000 },
    ]);
    assert.equal(singleRes.exceedsAverage, false);
    assert.equal(singleRes.baselineCount, 0);
    assert.equal(singleRes.surgeSeverity, 'normal');

    // 2. Counter reset on latest sample suppresses pulse trigger
    const resetRes = evaluateSparklineHistoricalBaseline([
      { ts: 1000, rxBps: 5_000_000, txBps: 2_000_000, peakBps: 5_000_000 },
      { ts: 2000, rxBps: 50_000_000, txBps: 10_000_000, peakBps: 50_000_000, counterReset: true },
    ]);
    assert.equal(resetRes.exceedsAverage, false);
    assert.equal(resetRes.surgeSeverity, 'normal');

    // 3. Steady flat throughput does not exceed average
    const steadyRes = evaluateSparklineHistoricalBaseline([
      { ts: 1000, rxBps: 10_000_000, txBps: 4_000_000, peakBps: 10_000_000 },
      { ts: 2000, rxBps: 10_000_000, txBps: 4_000_000, peakBps: 10_000_000 },
      { ts: 3000, rxBps: 10_000_000, txBps: 4_000_000, peakBps: 10_000_000 },
    ]);
    assert.equal(steadyRes.exceedsAverage, false);
    assert.equal(steadyRes.ratioToAverage, 1);
    assert.equal(steadyRes.excessDirection, 'none');

    // 4. Tiny idle jitter below 10 Kbps floor is ignored
    const jitterRes = evaluateSparklineHistoricalBaseline([
      { ts: 1000, rxBps: 2_000, txBps: 1_000, peakBps: 2_000 },
      { ts: 2000, rxBps: 8_000, txBps: 3_000, peakBps: 8_000 },
    ]);
    assert.equal(jitterRes.exceedsAverage, false);
    assert.equal(jitterRes.excessDirection, 'none');

    // 5. Elevated Rx only (1.2x prior avg) -> elevated / rx
    const elevatedRx = evaluateSparklineHistoricalBaseline([
      { ts: 1000, rxBps: 10_000_000, txBps: 5_000_000, peakBps: 10_000_000 },
      { ts: 2000, rxBps: 10_000_000, txBps: 5_000_000, peakBps: 10_000_000 },
      { ts: 3000, rxBps: 12_000_000, txBps: 5_000_000, peakBps: 12_000_000 },
    ]);
    assert.equal(elevatedRx.exceedsAverage, true);
    assert.equal(elevatedRx.excessDirection, 'rx');
    assert.equal(elevatedRx.surgeSeverity, 'elevated');
    assert.equal(elevatedRx.ratioToAverage, 1.2);

    // 6. Elevated Tx only -> elevated / tx (even if Tx avg < Rx avg)
    const elevatedTx = evaluateSparklineHistoricalBaseline([
      { ts: 1000, rxBps: 10_000_000, txBps: 2_000_000, peakBps: 10_000_000 },
      { ts: 2000, rxBps: 10_000_000, txBps: 2_000_000, peakBps: 10_000_000 },
      { ts: 3000, rxBps: 9_000_000, txBps: 4_000_000, peakBps: 9_000_000 },
    ]);
    assert.equal(elevatedTx.exceedsAverage, true);
    assert.equal(elevatedTx.excessDirection, 'tx');
    assert.equal(elevatedTx.surgeSeverity, 'elevated');

    // 7. Surge (>= 1.5x prior avg) on both Rx and Tx -> surge / both
    const surgeBoth = evaluateSparklineHistoricalBaseline([
      { ts: 1000, rxBps: 10_000_000, txBps: 10_000_000, peakBps: 10_000_000 },
      { ts: 2000, rxBps: 10_000_000, txBps: 10_000_000, peakBps: 10_000_000 },
      { ts: 3000, rxBps: 18_000_000, txBps: 16_000_000, peakBps: 18_000_000 },
    ]);
    assert.equal(surgeBoth.exceedsAverage, true);
    assert.equal(surgeBoth.excessDirection, 'both');
    assert.equal(surgeBoth.surgeSeverity, 'surge');
    assert.equal(surgeBoth.ratioToAverage, 1.8);

    // 8. Burst from 0 bps idle baseline >= 1 Mbps -> surge
    const zeroBurst = evaluateSparklineHistoricalBaseline([
      { ts: 1000, rxBps: 0, txBps: 0, peakBps: 0 },
      { ts: 2000, rxBps: 0, txBps: 0, peakBps: 0 },
      { ts: 3000, rxBps: 2_500_000, txBps: 0, peakBps: 2_500_000 },
    ]);
    assert.equal(zeroBurst.exceedsAverage, true);
    assert.equal(zeroBurst.excessDirection, 'rx');
    assert.equal(zeroBurst.surgeSeverity, 'surge');
  });

  it('computes per-port CRC/error/discard deltas, handles counter resets, escalates alerts, and sanitizes CSV', () => {
    const errThresholds: SnmpPortErrorThresholds = {
      enabled: true,
      warnErrorDelta: 2,
      criticalErrorDelta: 10,
      warnDiscardDelta: 5,
      criticalDiscardDelta: 30,
    };

    const prevMap = makeMap([
      makeSwitch({
        polledAtMs: 10_000,
        ports: [
          { ifIndex: 1, portName: 'Gi1/0/1', alias: '=UPLINK', operStatus: 'up', speedMbps: 1000, macCount: 2, inErrors: 10, outErrors: 2, fcsErrors: 5, alignmentErrors: 1, lateCollisions: 0, inDiscards: 20, outDiscards: 4 },
          { ifIndex: 2, portName: 'Gi1/0/2', operStatus: 'up', speedMbps: 1000, macCount: 1, inErrors: 50, outErrors: 10, fcsErrors: 30, inDiscards: 10, outDiscards: 0 },
        ],
      }),
    ]);

    const warnNextMap = makeMap([
      makeSwitch({
        polledAtMs: 20_000, // 10s interval
        ports: [
          // +1 inErr, +2 fcs = 3 totalErrorDelta (>= warn 2), +4 discards (< warn 5) -> warn
          { ifIndex: 1, portName: 'Gi1/0/1', alias: '=UPLINK', operStatus: 'up', speedMbps: 1000, macCount: 2, inErrors: 11, outErrors: 2, fcsErrors: 7, alignmentErrors: 1, lateCollisions: 0, inDiscards: 24, outDiscards: 4 },
          // Counter decreased -> reset suppressed
          { ifIndex: 2, portName: 'Gi1/0/2', operStatus: 'up', speedMbps: 1000, macCount: 1, inErrors: 1, outErrors: 0, fcsErrors: 0, inDiscards: 0, outDiscards: 0 },
        ],
      }),
    ]);

    const rates1 = computePortErrorRates(prevMap, warnNextMap, errThresholds);
    const k1 = getPortTrafficRateKey('10.0.0.2', 1);
    const k2 = getPortTrafficRateKey('10.0.0.2', 2);
    assert.equal(rates1[k1].fcsErrorsDelta, 2);
    assert.equal(rates1[k1].totalErrorDelta, 3);
    assert.equal(rates1[k1].discardsDelta, 4);
    assert.equal(rates1[k1].level, 'warn');
    assert.equal(rates1[k2].counterReset, true);
    assert.equal(rates1[k2].level, 'normal');

    const alert1 = evaluatePortErrorAlerts({
      snmpL2Map: warnNextMap,
      errorRates: rates1,
      thresholds: errThresholds,
      cooldownMap: {},
      nowMs: 20_000,
    });
    assert.equal(alert1.newEvents.length, 1);
    assert.equal(alert1.newEvents[0].level, 'warn');
    assert.equal(alert1.newEvents[0].fcsErrorsDelta, 2);

    // Same level inside cooldown -> suppressed
    const alertSuppressed = evaluatePortErrorAlerts({
      snmpL2Map: warnNextMap,
      errorRates: rates1,
      thresholds: errThresholds,
      cooldownMap: alert1.nextCooldownMap,
      nowMs: 25_000,
    });
    assert.equal(alertSuppressed.newEvents.length, 0);

    // Escalate warn -> critical within cooldown -> fires immediately
    const critNextMap = makeMap([
      makeSwitch({
        polledAtMs: 30_000,
        ports: [
          { ifIndex: 1, portName: 'Gi1/0/1', alias: '=UPLINK', operStatus: 'up', speedMbps: 1000, macCount: 2, inErrors: 20, outErrors: 5, fcsErrors: 14, alignmentErrors: 1, lateCollisions: 0, inDiscards: 25, outDiscards: 4 },
          { ifIndex: 2, portName: 'Gi1/0/2', operStatus: 'up', speedMbps: 1000, macCount: 1, inErrors: 1, outErrors: 0, fcsErrors: 0, inDiscards: 0, outDiscards: 0 },
        ],
      }),
    ]);
    const rates2 = computePortErrorRates(warnNextMap, critNextMap, errThresholds);
    assert.equal(rates2[k1].level, 'critical');
    const alert2 = evaluatePortErrorAlerts({
      snmpL2Map: critNextMap,
      errorRates: rates2,
      thresholds: errThresholds,
      cooldownMap: alert1.nextCooldownMap,
      nowMs: 30_000,
    });
    assert.equal(alert2.newEvents.length, 1);
    assert.equal(alert2.newEvents[0].level, 'critical');

    const csv = buildPortHealthCsv(alert2.newEvents, 'en');
    assert.ok(csv.includes('"=UPLINK"') === false);
    assert.ok(csv.includes("'=UPLINK"));
    assert.ok(csv.includes('FcsCrcDelta'));
  });

  it('detects port link flaps inside rolling 10m window and escalates warn to critical at 4 transitions', () => {
    const mk = (operStatus: 'up' | 'down', ts: number) =>
      makeMap([
        makeSwitch({
          sysName: '=FLAP-SW',
          polledAtMs: ts,
          ports: [{ ifIndex: 1, portName: 'Gi1/0/1', operStatus, speedMbps: 1000, macCount: 1 }],
        }),
      ]);

    const t0 = 1_000_000;
    const init = detectPortLinkFlaps({ prevMap: null, nextMap: mk('up', t0), tracker: {}, nowMs: t0 });
    assert.equal(init.newEvents.length, 0);

    const step1 = detectPortLinkFlaps({ prevMap: mk('up', t0), nextMap: mk('down', t0 + 10_000), tracker: init.nextTracker, nowMs: t0 + 10_000 });
    assert.equal(step1.newEvents.length, 1);
    assert.equal(step1.newEvents[0].level, 'warn');
    assert.equal(step1.newEvents[0].windowTransitions, 1);

    const step2 = detectPortLinkFlaps({ prevMap: mk('down', t0 + 10_000), nextMap: mk('up', t0 + 20_000), tracker: step1.nextTracker, nowMs: t0 + 20_000 });
    const step3 = detectPortLinkFlaps({ prevMap: mk('up', t0 + 20_000), nextMap: mk('down', t0 + 30_000), tracker: step2.nextTracker, nowMs: t0 + 30_000 });
    const step4 = detectPortLinkFlaps({ prevMap: mk('down', t0 + 30_000), nextMap: mk('up', t0 + 40_000), tracker: step3.nextTracker, nowMs: t0 + 40_000 });
    assert.equal(step4.newEvents.length, 1);
    assert.equal(step4.newEvents[0].level, 'critical');
    assert.equal(step4.newEvents[0].windowTransitions, 4);

    const csv = buildLinkFlapCsv(step4.newEvents, 'en');
    assert.ok(!csv.includes('"=FLAP-SW"'));
    assert.ok(csv.includes("'=FLAP-SW"));
  });

  it('detects MAC moves with access-to-access critical vs uplink-involved warn and sanitizes CSV', () => {
    const prevMap = makeMap([
      makeSwitch({
        sysName: '@CORE-SW',
        ports: [
          { ifIndex: 1, portName: 'Gi1/0/1', operStatus: 'up', speedMbps: 1000, macCount: 1 },
          { ifIndex: 2, portName: 'Gi1/0/2', operStatus: 'up', speedMbps: 1000, macCount: 1 },
          { ifIndex: 24, portName: 'Gi1/0/24', operStatus: 'up', speedMbps: 10000, isUplink: true, macCount: 1 },
        ],
        fdbEntries: [
          { mac: 'AA:BB:CC:DD:EE:01', portName: 'Gi1/0/1', ifIndex: 1, vlanId: 10 },
          { mac: 'AA:BB:CC:DD:EE:02', portName: 'Gi1/0/24', ifIndex: 24, vlanId: 20 },
          { mac: 'AA:BB:CC:DD:EE:03', portName: 'gi1/0/1', ifIndex: 1, vlanId: 10 },
        ],
      }),
    ]);

    const nextMap = makeMap([
      makeSwitch({
        sysName: '@CORE-SW',
        ports: [
          { ifIndex: 1, portName: 'Gi1/0/1', operStatus: 'up', speedMbps: 1000, macCount: 1 },
          { ifIndex: 2, portName: 'Gi1/0/2', operStatus: 'up', speedMbps: 1000, macCount: 2 },
          { ifIndex: 24, portName: 'Gi1/0/24', operStatus: 'up', speedMbps: 10000, isUplink: true, macCount: 0 },
        ],
        fdbEntries: [
          { mac: 'AA:BB:CC:DD:EE:01', portName: 'Gi1/0/2', ifIndex: 2, vlanId: 10 }, // access -> access = critical
          { mac: 'AA:BB:CC:DD:EE:02', portName: 'Gi1/0/2', ifIndex: 2, vlanId: 20 }, // uplink -> access = warn
          { mac: 'AA:BB:CC:DD:EE:03', portName: 'Gi1/0/1', ifIndex: 1, vlanId: 10 }, // case-only diff ignored
        ],
      }),
    ]);

    const moves = detectMacMoves({ prevMap, nextMap, nowMs: 5000 });
    assert.equal(moves.length, 2);
    const crit = moves.find((m) => m.mac === 'AA:BB:CC:DD:EE:01');
    const warn = moves.find((m) => m.mac === 'AA:BB:CC:DD:EE:02');
    assert.equal(crit?.level, 'critical');
    assert.equal(warn?.level, 'warn');
    assert.equal(warn?.involvesUplink, true);

    const csv = buildMacMoveCsv(moves, 'en');
    assert.ok(!csv.includes('"@CORE-SW"'));
    assert.ok(csv.includes("'@CORE-SW"));
  });

  it('collects topology VLANs, filters nodes, and resolves PoE/CRC/flap/MAC-move edge overlays', () => {
    const swMap = makeMap([
      makeSwitch({
        ports: [
          {
            ifIndex: 1,
            portName: 'Gi1/0/1',
            operStatus: 'up',
            speedMbps: 1000,
            macCount: 1,
            nativeVlanId: 10,
            taggedVlanIds: [20, 30],
            poeStatus: 'delivering',
            poePowerMw: 15400,
            fcsErrors: 3,
            inErrors: 4,
            outErrors: 1,
          },
        ],
      }),
    ]);

    const vlans = collectAvailableTopologyVlans([{ vlanId: 40 }], swMap);
    assert.deepEqual(vlans, [10, 20, 30, 40]);

    assert.equal(doesNodeMatchVlanFilter({ ip: '10.0.0.1', isGateway: true }, 20, swMap), true);
    assert.equal(doesNodeMatchVlanFilter({ ip: '10.0.0.2', isSwitch: true }, 20, swMap), true);
    assert.equal(doesNodeMatchVlanFilter({ ip: '10.0.0.50', vlanId: 10 }, 20, swMap), false);
    assert.equal(doesNodeMatchVlanFilter({ ip: '10.0.0.50', vlanId: 20 }, 20, swMap), true);

    const k1 = getPortTrafficRateKey('10.0.0.2', 1);
    const overlay = resolveTopologyEdgeHealthOverlay(
      {
        fromIp: '10.0.0.2',
        toIp: '10.0.0.50',
        relation: 'switch_access',
        switchIp: '10.0.0.2',
        switchPort: 'Gi1/0/1',
      },
      swMap,
      {
        [k1]: {
          inErrorsDelta: 2,
          outErrorsDelta: 0,
          fcsErrorsDelta: 1,
          alignmentErrorsDelta: 0,
          lateCollisionsDelta: 0,
          discardsDelta: 0,
          totalErrorDelta: 2,
          totalFaultDelta: 2,
          errorRatePerSec: 0.1,
          discardRatePerSec: 0,
          sampleIntervalSec: 20,
          updatedAtMs: 5000,
          level: 'warn',
        },
      },
      [
        {
          id: 'f1',
          ts: 5000,
          switchIp: '10.0.0.2',
          switchName: 'CORE-SW1',
          ifIndex: 1,
          portName: 'Gi1/0/1',
          fromStatus: 'up',
          toStatus: 'down',
          windowTransitions: 1,
          level: 'warn',
        },
      ],
      [
        {
          id: 'm1',
          ts: 5000,
          mac: 'AA:BB:CC:DD:EE:01',
          switchIp: '10.0.0.2',
          switchName: 'CORE-SW1',
          fromPort: 'Gi1/0/1',
          toPort: 'Gi1/0/2',
          level: 'critical',
        },
      ]
    );

    assert.ok(overlay);
    assert.equal(overlay.severity, 'warn');
    assert.deepEqual(overlay.vlanIds, [10, 20, 30]);
    assert.equal(overlay.poePowerMw, 15400);
    assert.equal(overlay.flapCount, 1);
    assert.equal(overlay.macMoveCount, 1);
    assert.ok(overlay.badgeText.includes('15.4W'));
    assert.ok(overlay.badgeText.includes('ERR+2'));
    assert.ok(overlay.badgeText.includes('FLAP:1'));
    assert.ok(overlay.badgeText.includes('MOV:1'));
  });

  it('collects voice VLANs, counts active devices per VLAN, and preserves ancestor uplinks during VLAN filtering', () => {
    const swMap = makeMap([
      makeSwitch({
        switchIp: '10.0.0.2',
        ports: [
          {
            ifIndex: 1,
            portName: 'Gi1/0/1',
            nativeVlanId: 10,
            taggedVlanIds: [20, 50],
          },
        ],
      }),
    ]);

    const nodes = [
      { ip: '10.0.0.1', tier: 'gateway', isGateway: true, isActive: true },
      { ip: '10.0.0.2', tier: 'switch', isSwitch: true, parentIp: '10.0.0.1', isActive: true },
      { ip: 'unmanaged-hub::h1', tier: 'switch', parentIp: '10.0.0.2', isActive: true },
      { ip: '10.0.0.21', tier: 'host', parentIp: 'unmanaged-hub::h1', vlanId: 10, voiceVlanId: 50, isActive: true },
      { ip: '10.0.0.22', tier: 'host', parentIp: '10.0.0.2', vlanId: 10, isActive: true },
      { ip: '10.0.0.23', tier: 'host', parentIp: '10.0.0.2', vlanId: 50, isActive: false },
    ];

    assert.deepEqual(collectAvailableTopologyVlans(nodes, swMap), [10, 20, 50]);
    assert.deepEqual(collectTopologyVlanCounts(nodes), { 10: 2, 50: 1 });
    assert.equal(doesNodeMatchVlanFilter({ ip: '10.0.0.21', vlanId: 10, voiceVlanId: 50 }, 50, swMap), true);

    const subset50 = computeTopologyVlanFilterSubset(nodes, '10.0.0.1', 50, swMap);
    assert.deepEqual(
      subset50.filteredNodes.map((n) => n.ip),
      ['10.0.0.1', '10.0.0.2', 'unmanaged-hub::h1', '10.0.0.21']
    );
    assert.equal(subset50.vlanMatchedIpSet.has('10.0.0.21'), true);
    assert.equal(subset50.vlanMatchedIpSet.has('10.0.0.23'), false);

    const subset20 = computeTopologyVlanFilterSubset(nodes, '10.0.0.1', 20, swMap);
    assert.equal(subset20.vlanMatchedIpSet.has('10.0.0.2'), true);
    assert.equal(subset20.filteredNodes.some((n) => n.ip === '10.0.0.22'), false);
  });
});
