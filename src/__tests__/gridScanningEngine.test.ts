import { describe, expect, it } from 'vitest';
import {
  compareIpv4,
  enumerateCidrIps,
  intToIpv4,
  ipv4ToInt,
  isCidrPrefixAllowed,
  isValidIpv4,
  parseCidrOrRange,
} from '../../services/cidrUtils';
import {
  buildL2SwitchFilterOptions,
  compactSwitchPortTag,
  doesIpMatchL2Filter,
  formatExpandedCellLabel,
  getEffectiveL2LinkForIp,
} from '../../services/gridL2FilterUtils';
import {
  MAX_SCAN_DURATION_HISTORY_RECORDS,
  appendScanDurationRecord,
  clearScanDurationHistory,
  computeScanDurationSummary,
  exportScanDurationHistoryCsv,
  formatLiveStopwatch,
  formatScanDurationLabel,
  loadScanDurationHistory,
} from '../../services/scanDurationHistory';
import type { LocalAttachmentInfo, ScanResult, SnmpL2MappingResult } from '../../types';

describe('cidrUtils — grid IP range & block planner', () => {
  it('converts IPv4 addresses to unsigned 32-bit ints and back', () => {
    expect(ipv4ToInt('192.168.1.10')).toBe(3232235786);
    expect(intToIpv4(3232235786)).toBe('192.168.1.10');
    expect(ipv4ToInt('0.0.0.0')).toBe(0);
    expect(intToIpv4(0xffffffff)).toBe('255.255.255.255');
    expect(ipv4ToInt('999.1.1.1')).toBe(0);
    expect(ipv4ToInt('10.0.1')).toBe(0);
  });

  it('sorts IPv4 addresses numerically rather than lexicographically', () => {
    const sorted = ['192.168.1.100', '192.168.1.2', '192.168.1.20', '192.168.1.1'].sort(
      compareIpv4
    );
    expect(sorted).toEqual(['192.168.1.1', '192.168.1.2', '192.168.1.20', '192.168.1.100']);
  });

  it('validates strict dotted-quad IPv4 strings without leading zeros', () => {
    expect(isValidIpv4('10.20.30.40')).toBe(true);
    expect(isValidIpv4('0.0.0.0')).toBe(true);
    expect(isValidIpv4('255.255.255.255')).toBe(true);
    expect(isValidIpv4('192.168.01.1')).toBe(false);
    expect(isValidIpv4('192.168.1.256')).toBe(false);
    expect(isValidIpv4('192.168.1')).toBe(false);
    expect(isValidIpv4('not-an-ip')).toBe(false);
  });

  it('parses /24 CIDR and enumerates usable host IPs', () => {
    const plan = parseCidrOrRange('192.168.10.42/24');
    expect(plan).not.toBeNull();
    expect(plan!.normalizedCidr).toBe('192.168.10.0/24');
    expect(plan!.networkIp).toBe('192.168.10.0');
    expect(plan!.broadcastIp).toBe('192.168.10.255');
    expect(plan!.totalHosts).toBe(254);
    expect(plan!.blocks).toHaveLength(1);

    const ips = enumerateCidrIps(plan!);
    expect(ips).toHaveLength(254);
    expect(ips[0]).toBe('192.168.10.1');
    expect(ips[ips.length - 1]).toBe('192.168.10.254');
  });

  it('splits /22 supernets into multiple /24 grid blocks', () => {
    const plan = parseCidrOrRange('10.1.0.5/22');
    expect(plan).not.toBeNull();
    expect(plan!.normalizedCidr).toBe('10.1.0.0/22');
    expect(plan!.blocks).toHaveLength(4);
    expect(plan!.blocks.map((b) => b.subnet)).toEqual([
      '10.1.0',
      '10.1.1',
      '10.1.2',
      '10.1.3',
    ]);
    expect(plan!.blocks[0].start).toBe(1);
    expect(plan!.blocks[0].end).toBe(255);
    expect(plan!.blocks[3].start).toBe(0);
    expect(plan!.blocks[3].end).toBe(254);
    expect(plan!.totalHosts).toBe(1022);
  });

  it('parses /30 point-to-point subnet cleanly', () => {
    const plan = parseCidrOrRange('172.16.0.9/30');
    expect(plan).not.toBeNull();
    expect(plan!.normalizedCidr).toBe('172.16.0.8/30');
    expect(enumerateCidrIps(plan!)).toEqual(['172.16.0.9', '172.16.0.10']);
  });

  it('rejects unsupported prefix lengths and malformed inputs', () => {
    expect(parseCidrOrRange('')).toBeNull();
    expect(parseCidrOrRange('10.0.0.0/19')).toBeNull();
    expect(parseCidrOrRange('10.0.0.0/31')).toBeNull();
    expect(parseCidrOrRange('10.0.0.0/abc')).toBeNull();
    expect(parseCidrOrRange('192.168')).toBeNull();
    expect(parseCidrOrRange('192.168.300')).toBeNull();
  });

  it('supports legacy 3-octet prefix ranges with swapped/clamped bounds', () => {
    const plan = parseCidrOrRange('192.168.50.', 200, 10);
    expect(plan).not.toBeNull();
    expect(plan!.normalizedCidr).toBe('192.168.50.0/24');
    expect(plan!.blocks[0].start).toBe(10);
    expect(plan!.blocks[0].end).toBe(200);
    expect(plan!.totalHosts).toBe(191);
  });

  it('gates CIDR prefix lengths by tier limit', () => {
    expect(isCidrPrefixAllowed(24, 24)).toEqual({ allowed: true, requiredTier: 'pro' });
    expect(isCidrPrefixAllowed(23, 24)).toEqual({ allowed: false, requiredTier: 'pro' });
    expect(isCidrPrefixAllowed(21, 22)).toEqual({ allowed: false, requiredTier: 'enterprise' });
  });
});

describe('gridL2FilterUtils — L2 switch/port filtering and cell labeling', () => {
  const localAttachment: LocalAttachmentInfo = {
    hubIp: '192.168.1.2',
    hubName: 'Core-SW1',
    portName: 'GigabitEthernet1/0/12',
    vlanId: 10,
    viaUnmanagedHub: false,
    source: 'lldp_passive',
    observedAtMs: Date.now(),
  };

  const snmpL2Map: SnmpL2MappingResult = {
    success: true,
    mappedAtMs: Date.now(),
    mappings: [],
    switches: [
      {
        switchIp: '192.168.1.2',
        sysName: 'Core-SW1',
        vendorName: 'Cisco',
        ports: [
          { portName: 'GigabitEthernet1/0/12', macCount: 1 },
          { portName: 'GigabitEthernet1/0/24', macCount: 3, isUnmanagedHubSuspect: true },
        ],
      },
    ],
    hostMapByIp: {
      '192.168.1.50': {
        ip: '192.168.1.50',
        switchIp: '192.168.1.2',
        switchName: 'Core-SW1',
        portName: 'GigabitEthernet1/0/24',
        vlanId: 20,
        isUnmanagedHubSuspect: true,
      },
    },
  } as unknown as SnmpL2MappingResult;

  const results: Record<string, ScanResult> = {
    '192.168.1.2': {
      ip: '192.168.1.2',
      status: 'active',
      device: { ip: '192.168.1.2', hostname: 'Core-SW1', vendor: 'Cisco', openPorts: [161], udp161Open: true },
    },
    '192.168.1.10': {
      ip: '192.168.1.10',
      status: 'active',
      device: { ip: '192.168.1.10', hostname: 'admin-pc.local', vendor: 'Dell Inc.', openPorts: [445] },
    },
    '192.168.1.50': {
      ip: '192.168.1.50',
      status: 'active',
      device: { ip: '192.168.1.50', hostname: 'lab-node', vendor: 'HP', openPorts: [80] },
    },
    '192.168.1.88': {
      ip: '192.168.1.88',
      status: 'active',
      device: { ip: '192.168.1.88', hostname: 'unmapped', vendor: 'Unknown', openPorts: [] },
    },
    '192.168.1.250': {
      ip: '192.168.1.250',
      status: 'active',
      device: {
        ip: '192.168.1.250',
        hostname: 'edge-sw',
        vendor: 'Aruba',
        openPorts: [],
        udp161Open: true,
        snmpAuthStatus: 'auth_required',
      },
    },
  };

  it('resolves effective L2 links from SNMP map and local LLDP attachment', () => {
    const localInfo = getEffectiveL2LinkForIp(
      '192.168.1.10',
      results['192.168.1.10'],
      snmpL2Map,
      '192.168.1.10',
      localAttachment
    );
    expect(localInfo.isL2Mapped).toBe(true);
    expect(localInfo.switchIp).toBe('192.168.1.2');
    expect(localInfo.portName).toBe('GigabitEthernet1/0/12');
    expect(localInfo.vlanId).toBe(10);

    const unmapped = getEffectiveL2LinkForIp(
      '192.168.1.88',
      results['192.168.1.88'],
      snmpL2Map,
      '192.168.1.10',
      localAttachment
    );
    expect(unmapped.isL2Mapped).toBe(false);
  });

  it('matches L2 filters including __local_l2__, switch+port, and rejects unmapped IPs', () => {
    expect(
      doesIpMatchL2Filter('192.168.1.10', results['192.168.1.10'], snmpL2Map, '192.168.1.10', localAttachment, '__local_l2__')
    ).toBe(true);
    expect(
      doesIpMatchL2Filter('192.168.1.50', results['192.168.1.50'], snmpL2Map, '192.168.1.10', localAttachment, '192.168.1.2', 'GigabitEthernet1/0/24')
    ).toBe(true);
    expect(
      doesIpMatchL2Filter('192.168.1.50', results['192.168.1.50'], snmpL2Map, '192.168.1.10', localAttachment, '192.168.1.2', 'GigabitEthernet1/0/12')
    ).toBe(false);
    expect(
      doesIpMatchL2Filter('192.168.1.88', results['192.168.1.88'], snmpL2Map, '192.168.1.10', localAttachment)
    ).toBe(false);
  });

  it('builds sorted switch filter options including auth-required SNMP switches', () => {
    const built = buildL2SwitchFilterOptions(results, snmpL2Map, '192.168.1.10', localAttachment);
    expect(built.totalL2MappedCount).toBe(4);
    expect(built.switches[0].switchIp).toBe('192.168.1.2');
    expect(built.switches[0].mappedHostCount).toBe(2);
    expect(built.switches[0].isLocalAttached).toBe(true);
    const authSw = built.switches.find((s) => s.switchIp === '192.168.1.250');
    expect(authSw?.hasAuthRequiredOnly).toBe(true);
  });

  it('compacts standard switch port names and formats expanded cell labels', () => {
    expect(compactSwitchPortTag('GigabitEthernet1/0/12')).toBe('Gi1/0/12');
    expect(compactSwitchPortTag('TenGigabitEthernet1/1/1')).toBe('Te1/1/1');
    expect(compactSwitchPortTag('Port-channel3')).toBe('Po3');
    expect(compactSwitchPortTag('Port 5')).toBe('P5');

    expect(
      formatExpandedCellLabel({
        ip: '192.168.1.10',
        device: results['192.168.1.10'].device,
        customNickname: '관제 PC',
        isLocalHost: true,
        localAttachment,
      })
    ).toEqual({ primaryLabel: '관제 PC', l2Tag: 'Gi1/0/12', isAlias: true });

    expect(
      formatExpandedCellLabel({
        ip: '192.168.1.10',
        device: results['192.168.1.10'].device,
      })
    ).toEqual({ primaryLabel: 'admin-pc', l2Tag: '', isAlias: false });
  });
});

describe('scanDurationHistory — scan timing & persistence', () => {
  it('formats live stopwatches and localized duration labels', () => {
    expect(formatLiveStopwatch(0)).toBe('00:00.0');
    expect(formatLiveStopwatch(65300)).toBe('01:05.3');
    expect(formatScanDurationLabel(1250, 'ko')).toBe('1.25초');
    expect(formatScanDurationLabel(65000, 'en')).toBe('1m 5.0s');
  });

  it('appends, caps at MAX_SCAN_DURATION_HISTORY_RECORDS, summarizes, exports CSV, and clears', () => {
    clearScanDurationHistory();
    let list = loadScanDurationHistory();
    expect(list).toHaveLength(0);

    const baseTs = 1700000000000;
    for (let i = 0; i < MAX_SCAN_DURATION_HISTORY_RECORDS + 5; i++) {
      const durationMs = 1000 + i * 100;
      const startedAt = baseTs + i * 10000;
      list = appendScanDurationRecord({
        startedAt,
        endedAt: startedAt + durationMs,
        durationMs,
        targetLabel: '192.168.1.0/24',
        activeCount: 10 + (i % 5),
        scannedCount: 254,
        totalCount: 254,
        scanMode: i % 2 === 0 ? 'fast' : 'standard',
        deepScan: false,
        status: 'completed',
      });
    }

    expect(list).toHaveLength(MAX_SCAN_DURATION_HISTORY_RECORDS);
    const summary = computeScanDurationSummary(list);
    expect(summary.count).toBe(MAX_SCAN_DURATION_HISTORY_RECORDS);
    expect(summary.fastestDurationMs).toBeGreaterThan(0);
    expect(summary.slowestDurationMs).toBeGreaterThanOrEqual(summary.fastestDurationMs!);

    const csv = exportScanDurationHistoryCsv(list, 'en');
    expect(csv).toContain('192.168.1.0/24');
    expect(csv.split(/\r?\n/).length).toBeGreaterThan(5);

    clearScanDurationHistory();
    expect(loadScanDurationHistory()).toHaveLength(0);
  });
});
