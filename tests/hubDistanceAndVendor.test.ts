import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GLOBAL_SWITCH_VENDOR_CATALOG,
  formatVendorTdrCommand,
  isKnownSwitchVendorText,
  parsePenFromSysObjectId,
  resolveSwitchVendorCatalogEntry,
} from '../services/switchVendorCatalog';
import { countPathHops, getVendorTdrGuidance, isStrictIpv4Address } from '../services/hubDistanceAndLocatorUtils';
import { discoverUnmanagedHubCandidates } from '../services/unmanagedHubDiscovery';
import type { NetworkConfig, ScanResult, SnmpL2MappingResult } from '../types';
import type { TopologyPathTrace } from '../services/topologyLayoutEngine';

describe('switchVendorCatalog (verified global IANA PENs)', () => {
  it('parses Enterprise PEN from sysObjectID with or without leading dot', () => {
    assert.equal(parsePenFromSysObjectId('.1.3.6.1.4.1.9.1.1208'), 9);
    assert.equal(parsePenFromSysObjectId('1.3.6.1.4.1.12874.1.2'), 12874);
    assert.equal(parsePenFromSysObjectId('1.3.6.1.2.1.1.2'), undefined);
    assert.equal(parsePenFromSysObjectId(undefined), undefined);
  });

  it('resolves verified PENs accurately including fixed EFM Networks (12874) and global brands', () => {
    // Fixed bug: 9022 was WideOpenWest, EFM Networks (ipTIME) is 12874
    const efm = resolveSwitchVendorCatalogEntry({ vendorId: 12874 });
    assert.ok(efm);
    assert.equal(efm.vendor, 'EFM Networks (ipTIME)');
    assert.equal(efm.region, 'KR');
    assert.equal(resolveSwitchVendorCatalogEntry({ vendorId: 9022 }), undefined);

    const cases: Array<[number, string]> = [
      [9, 'Cisco Systems'],
      [10188, 'Piolink'],
      [11618, 'SOLTECH'],
      [2971, 'Corecess'],
      [38477, 'Antaira Technologies'],
      [27837, 'HanDreamnet'],
      [47196, 'HPE Aruba'],
      [248, 'Hirschmann / Belden'],
      [8691, 'Moxa'],
      [4329, 'Siemens'],
      [259, 'Edgecore / Accton'],
      [10456, 'PLANET Technology'],
      [52642, 'FS.com'],
      [1182, 'Yamaha'],
      [16177, 'Westermo'],
      [17713, 'Cambium Networks'],
      [42397, 'Grandstream Networks'],
      [48690, 'Teltonika Networks'],
      [2356, 'LANCOM Systems'],
      [15004, 'Siemens RUGGEDCOM'],
      [21839, 'ALAXALA Networks'],
      [46242, 'Netonix'],
      [46419, 'Araknis Networks (Snap One)'],
      [51242, 'UfiSpace'],
      [278, 'APRESIA Systems'],
      [7367, 'DrayTek'],
      [3320, 'BDCOM'],
      [8886, 'Raisecom'],
      [26067, 'Kyland Technology'],
    ];

    for (const [pen, expectedVendor] of cases) {
      const entry = resolveSwitchVendorCatalogEntry({ sysObjectId: `1.3.6.1.4.1.${pen}.1.1` });
      assert.ok(entry, `expected entry for PEN ${pen}`);
      assert.equal(entry.vendor, expectedVendor);
    }

    const cisco = resolveSwitchVendorCatalogEntry({ vendorId: 9 });
    assert.equal(cisco?.tdrSupport, 'snmp_mib');
    assert.equal(cisco?.tdrMibOid, '1.3.6.1.4.1.9.9.390');

    const piolink = resolveSwitchVendorCatalogEntry({ vendorId: 10188 });
    assert.equal(piolink?.tdrSupport, 'cli_only');
    assert.equal(formatVendorTdrCommand(piolink, 'eth0/1'), 'show cablediagnostic eth0/1');

    const bdcom = resolveSwitchVendorCatalogEntry({ vendorId: 3320 });
    assert.equal(bdcom?.tdrSupport, 'cli_only');
    assert.equal(formatVendorTdrCommand(bdcom, 'gigaEthernet 0/1'), 'virtual-cable-test interface gigaEthernet 0/1');

    const grandstream = resolveSwitchVendorCatalogEntry({ vendorId: 42397 });
    assert.equal(grandstream?.tdrSupport, 'cli_only');
    assert.equal(formatVendorTdrCommand(grandstream, 'gi1/0/3'), 'cable-diagnostics gi1/0/3');

    const alaxala = resolveSwitchVendorCatalogEntry({ vendorId: 21839 });
    assert.equal(alaxala?.tdrSupport, 'cli_only');
    assert.equal(formatVendorTdrCommand(alaxala, 'gigabitethernet 1/0/4'), 'test cable-diagnostics tdr interface gigabitethernet 1/0/4');
  });

  it('has unique PENs across GLOBAL_SWITCH_VENDOR_CATALOG', () => {
    const seen = new Set<number>();
    for (const entry of GLOBAL_SWITCH_VENDOR_CATALOG) {
      assert.ok(!seen.has(entry.pen), `duplicate PEN ${entry.pen} (${entry.vendor})`);
      seen.add(entry.pen);
    }
  });

  it('resolves aliases with longest-alias-wins (no shadowing of EnGenius ECS1 or ArubaOS-CX)', () => {
    const engenius = resolveSwitchVendorCatalogEntry({ sysDescr: 'EnGenius ECS1528FP Cloud Managed Switch' });
    assert.ok(engenius);
    assert.equal(engenius.pen, 14125);

    const aoscx = resolveSwitchVendorCatalogEntry({ sysDescr: 'ArubaOS-CX 6300M Switch' });
    assert.ok(aoscx);
    assert.equal(aoscx.pen, 47196);

    const mikrotik = resolveSwitchVendorCatalogEntry({ sysDescr: 'RouterOS CRS326-24G-2S+' });
    assert.ok(mikrotik);
    assert.equal(mikrotik.vendor, 'MikroTik');
    assert.equal(
      formatVendorTdrCommand(mikrotik, 'ether5'),
      '/interface ethernet cable-test ether5 once'
    );

    const cisco = resolveSwitchVendorCatalogEntry({ vendorName: 'Cisco Catalyst' });
    assert.equal(
      formatVendorTdrCommand(cisco, 'Gi1/0/12'),
      'test cable-diagnostics tdr interface Gi1/0/12\nshow cable-diagnostics tdr interface Gi1/0/12'
    );
    assert.equal(formatVendorTdrCommand(undefined, 'Gi1/0/12'), undefined);
  });

  it('validates IPv4 octets strictly', () => {
    assert.equal(isStrictIpv4Address('192.168.1.10'), true);
    assert.equal(isStrictIpv4Address('10.0.0.255'), true);
    assert.equal(isStrictIpv4Address('999.1.1.1'), false);
    assert.equal(isStrictIpv4Address('192.168.01.1'), false);
    assert.equal(isStrictIpv4Address('192.168.1'), false);
    assert.equal(isStrictIpv4Address(''), false);
  });

  it('recognizes newly added global switch vendor names in text', () => {
    assert.equal(isKnownSwitchVendorText('Hirschmann HiOS RSP25'), true);
    assert.equal(isKnownSwitchVendorText('HanDreamnet SG2428'), true);
    assert.equal(isKnownSwitchVendorText('Piolink TiFRONT Cloud Switch'), true);
    assert.equal(isKnownSwitchVendorText('SOLTECH SFC4000 PoE Switch'), true);
    assert.equal(isKnownSwitchVendorText('netis ST3108S'), true);
    assert.equal(isKnownSwitchVendorText('Hasivo S600WP-5GT-1XGT'), true);
    assert.equal(isKnownSwitchVendorText('Moxa EDS-510E'), true);
    assert.equal(isKnownSwitchVendorText('FS.com S3900-24T4S'), true);
    assert.equal(isKnownSwitchVendorText('Cambium cnMatrix EX2028-P'), true);
    assert.equal(isKnownSwitchVendorText('Teltonika TSW202'), true);
    assert.equal(isKnownSwitchVendorText('LANCOM GS-3126X'), true);
    assert.equal(isKnownSwitchVendorText('Araknis AN-520-SW-F-24'), true);
    assert.equal(isKnownSwitchVendorText('Netonix WS-12-250-DC'), true);
    assert.equal(isKnownSwitchVendorText('Alta Labs S24-POE'), true);
    assert.equal(isKnownSwitchVendorText('ALAXALA AX2500S'), true);
    assert.equal(isKnownSwitchVendorText('UfiSpace S9600-32X'), true);
    assert.equal(isKnownSwitchVendorText('Samsung Galaxy S24'), false);
  });
});

describe('hubDistanceAndLocatorUtils', () => {
  it('resolves vendor TDR CLI commands cleanly without fake RTT distance estimates', () => {
    const cisco = getVendorTdrGuidance({
      vendorId: 9,
      portName: 'Gi1/0/3',
    });
    assert.equal(cisco.tdrSupport, 'snmp_mib');
    assert.equal(cisco.tdrVendorEntry?.vendor, 'Cisco Systems');
    assert.ok(cisco.tdrCliCommand?.includes('Gi1/0/3'));

    const mikrotik = getVendorTdrGuidance({
      sysDescr: 'RouterOS CRS317',
      portName: 'ether2',
    });
    assert.equal(mikrotik.tdrCliCommand, '/interface ethernet cable-test ether2 once');

    const unknown = getVendorTdrGuidance({});
    assert.equal(unknown.tdrSupport, 'none');
    assert.equal(unknown.tdrCliCommand, undefined);
  });

  it('counts hopCount and unmanagedHubHops from TopologyPathTrace', () => {
    const empty = countPathHops(null);
    assert.deepEqual(empty, { hopCount: 1, unmanagedHubHops: 0 });

    const trace = {
      targetIp: '192.168.1.50',
      hops: [
        { node: { ip: '192.168.1.1', isUnmanagedHub: false } },
        { node: { ip: '192.168.1.2', isUnmanagedHub: false } },
        { node: { ip: 'unmanaged-1', isUnmanagedHub: true } },
        { node: { ip: '192.168.1.50', isUnmanagedHub: false } },
      ],
    } as unknown as TopologyPathTrace;

    assert.deepEqual(countPathHops(trace), { hopCount: 3, unmanagedHubHops: 1 });
  });
});

describe('discoverUnmanagedHubCandidates (multi-signal scoring)', () => {
  const baseConfig: NetworkConfig = {
    subnet: '192.168.1',
    start: 1,
    end: 254,
    timeout: 500,
    cidr: '192.168.1.0/24',
  };

  it('scores 100Mbps legacy multi-MAC ports with errors higher than clean 1G ports', () => {
    const results: Record<string, ScanResult> = {
      '192.168.1.1': { ip: '192.168.1.1', status: 'active', device: { ip: '192.168.1.1', hostname: 'gw', latency: 0.5 } },
      '192.168.1.2': { ip: '192.168.1.2', status: 'active', device: { ip: '192.168.1.2', hostname: 'sw-core', latency: 0.8 } },
      '192.168.1.10': { ip: '192.168.1.10', status: 'active', device: { ip: '192.168.1.10', mac: 'AA:BB:CC:00:00:10', latency: 1.0 } },
      '192.168.1.11': { ip: '192.168.1.11', status: 'active', device: { ip: '192.168.1.11', mac: 'AA:BB:CC:00:00:11', latency: 1.1 } },
      '192.168.1.20': { ip: '192.168.1.20', status: 'active', device: { ip: '192.168.1.20', mac: 'AA:BB:CC:00:00:20', latency: 1.0 } },
      '192.168.1.21': { ip: '192.168.1.21', status: 'active', device: { ip: '192.168.1.21', mac: 'AA:BB:CC:00:00:21', latency: 1.1 } },
    };

    const snmpL2Map: SnmpL2MappingResult = {
      success: true,
      mappedAtMs: Date.now(),
      switches: [
        {
          switchIp: '192.168.1.2',
          sysName: 'SW-CORE',
          totalPorts: 24,
          mappedMacCount: 4,
          uplinkPorts: ['Gi1/0/24'],
          lldpNeighbors: [],
          durationMs: 120,
          ports: [
            {
              ifIndex: 1,
              portName: 'Gi1/0/1',
              operStatus: 'up',
              speedMbps: 100,
              macCount: 2,
              inErrors: 5,
            },
            {
              ifIndex: 2,
              portName: 'Gi1/0/2',
              operStatus: 'up',
              speedMbps: 1000,
              macCount: 2,
              inErrors: 0,
            },
          ],
        },
      ],
      mappings: [],
      hostMapByIp: {
        '192.168.1.10': { mac: 'AA:BB:CC:00:00:10', ip: '192.168.1.10', switchIp: '192.168.1.2', switchName: 'SW-CORE', ifIndex: 1, portName: 'Gi1/0/1', macCountOnPort: 2, isUplink: false },
        '192.168.1.11': { mac: 'AA:BB:CC:00:00:11', ip: '192.168.1.11', switchIp: '192.168.1.2', switchName: 'SW-CORE', ifIndex: 1, portName: 'Gi1/0/1', macCountOnPort: 2, isUplink: false },
        '192.168.1.20': { mac: 'AA:BB:CC:00:00:20', ip: '192.168.1.20', switchIp: '192.168.1.2', switchName: 'SW-CORE', ifIndex: 2, portName: 'Gi1/0/2', macCountOnPort: 2, isUplink: false },
        '192.168.1.21': { mac: 'AA:BB:CC:00:00:21', ip: '192.168.1.21', switchIp: '192.168.1.2', switchName: 'SW-CORE', ifIndex: 2, portName: 'Gi1/0/2', macCountOnPort: 2, isUplink: false },
      },
    };

    const candidates = discoverUnmanagedHubCandidates({
      config: baseConfig,
      results,
      snmpL2Map,
      explicitGatewayIp: '192.168.1.1',
    });

    assert.equal(candidates.length, 2);
    assert.equal(candidates[0].upstreamPort, 'Gi1/0/1');
    assert.equal(candidates[1].upstreamPort, 'Gi1/0/2');
    assert.ok((candidates[0].inferenceScore ?? 0) > (candidates[1].inferenceScore ?? 0));
    assert.ok(candidates[0].signals?.includes('100m-legacy'));
    assert.ok(candidates[0].signals?.includes('err:5'));
    assert.equal(candidates[0].modelHint, '100M Legacy Dummy Hub');
  });

  it('detects global switch vendor hardware as infra_hub_device candidate with switch-vendor signal', () => {
    const results: Record<string, ScanResult> = {
      '192.168.1.1': { ip: '192.168.1.1', status: 'active', device: { ip: '192.168.1.1', hostname: 'gw' } },
      '192.168.1.30': {
        ip: '192.168.1.30',
        status: 'active',
        device: {
          ip: '192.168.1.30',
          realVendor: 'Hirschmann',
          hostname: 'plant-node-a',
          openPorts: [80, 443],
        },
      },
      '192.168.1.31': {
        ip: '192.168.1.31',
        status: 'active',
        device: {
          ip: '192.168.1.31',
          realVendor: 'HanDreamnet',
          hostname: 'office-edge',
          openPorts: [22, 80],
          udp161Open: true,
        },
      },
    };

    const candidates = discoverUnmanagedHubCandidates({
      config: baseConfig,
      results,
      explicitGatewayIp: '192.168.1.1',
    });

    const hd = candidates.find((c) => c.existingDeviceIp === '192.168.1.31');
    const hi = candidates.find((c) => c.existingDeviceIp === '192.168.1.30');
    assert.ok(hd);
    assert.ok(hi);
    assert.ok(hd.signals?.includes('udp-161'));
    assert.ok(hd.signals?.includes('switch-vendor'));
    assert.ok(hi.signals?.includes('switch-vendor'));
    assert.ok((hd.inferenceScore ?? 0) > (hi.inferenceScore ?? 0));
  });
});
