import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildL2SwitchFilterOptions,
  compactSwitchPortTag,
  doesIpMatchL2Filter,
  formatExpandedCellLabel,
  getEffectiveL2LinkForIp,
} from '../services/gridL2FilterUtils';
import type { LocalAttachmentInfo, ScanResult, SnmpL2MappingResult } from '../types';

function makeLocalAttachment(): LocalAttachmentInfo {
  return {
    hubIp: '192.168.0.250',
    hubName: 'CORE-SW-01',
    portName: 'GigabitEthernet1/0/4',
    vlanId: 10,
    viaUnmanagedHub: false,
  };
}

function makeSnmpMap(): SnmpL2MappingResult {
  return {
    scannedAt: '2026-12-18T00:00:00.000Z',
    switches: [
      {
        switchIp: '192.168.0.250',
        sysName: 'CORE-SW-01',
        vendorName: 'Cisco',
        mappedHosts: 2,
        totalMacs: 4,
        ports: [
          { portName: 'GigabitEthernet1/0/4', ifIndex: 4, macCount: 1, ips: ['192.168.0.10'] },
          { portName: 'GigabitEthernet1/0/8', ifIndex: 8, macCount: 3, ips: ['192.168.0.20', '192.168.0.21'], isUnmanagedHubSuspect: true },
        ],
      },
    ],
    hostMapByIp: {
      '192.168.0.10': {
        switchIp: '192.168.0.250',
        switchName: 'CORE-SW-01',
        portName: 'GigabitEthernet1/0/4',
        vlanId: 10,
      },
      '192.168.0.20': {
        switchIp: '192.168.0.250',
        switchName: 'CORE-SW-01',
        portName: 'GigabitEthernet1/0/8',
        vlanId: 20,
        isUnmanagedHubSuspect: true,
      },
    },
  };
}

function makeResults(): Record<string, ScanResult> {
  return {
    '192.168.0.250': {
      ip: '192.168.0.250',
      status: 'active',
      device: {
        ip: '192.168.0.250',
        mac: '00:11:22:33:44:FA',
        vendor: 'Cisco Systems, Inc.',
        hostname: 'CORE-SW-01.lan',
        udp161Open: true,
      },
    },
    '192.168.0.10': {
      ip: '192.168.0.10',
      status: 'active',
      device: {
        ip: '192.168.0.10',
        mac: 'AA:BB:CC:DD:EE:10',
        vendor: 'Apple, Inc.',
        hostname: 'macbook-pro.local',
      },
    },
    '192.168.0.20': {
      ip: '192.168.0.20',
      status: 'active',
      device: {
        ip: '192.168.0.20',
        mac: 'AA:BB:CC:DD:EE:20',
        vendor: 'Synology Incorporated',
      },
    },
    '192.168.0.99': {
      ip: '192.168.0.99',
      status: 'active',
      device: {
        ip: '192.168.0.99',
        mac: 'AA:BB:CC:DD:EE:99',
        vendor: 'HP Inc.',
        udp161Open: true,
        snmpAuthStatus: 'auth_required',
      },
    },
    '192.168.0.150': {
      ip: '192.168.0.150',
      status: 'active',
      device: {
        ip: '192.168.0.150',
        mac: 'AA:BB:CC:DD:EE:F0',
        vendor: 'LG Electronics',
      },
    },
  };
}

test('getEffectiveL2LinkForIp and doesIpMatchL2Filter resolve SNMP switches, ports, UDP 161, and local attachments', () => {
  const snmpMap = makeSnmpMap();
  const localAttachment = makeLocalAttachment();
  const results = makeResults();

  const swInfo = getEffectiveL2LinkForIp('192.168.0.250', results['192.168.0.250'], snmpMap, '192.168.0.10', localAttachment);
  assert.equal(swInfo.isSwitchNode, true);
  assert.equal(swInfo.isL2Mapped, true);

  assert.equal(doesIpMatchL2Filter('192.168.0.250', results['192.168.0.250'], snmpMap, '192.168.0.10', localAttachment), true);
  assert.equal(doesIpMatchL2Filter('192.168.0.10', results['192.168.0.10'], snmpMap, '192.168.0.10', localAttachment), true);
  assert.equal(doesIpMatchL2Filter('192.168.0.99', results['192.168.0.99'], snmpMap, '192.168.0.10', localAttachment), true);
  assert.equal(doesIpMatchL2Filter('192.168.0.150', results['192.168.0.150'], snmpMap, '192.168.0.10', localAttachment), false);

  // Switch-specific filter includes the switch node itself + hosts mapped to it
  assert.equal(doesIpMatchL2Filter('192.168.0.250', results['192.168.0.250'], snmpMap, '192.168.0.10', localAttachment, '192.168.0.250', null), true);
  assert.equal(doesIpMatchL2Filter('192.168.0.20', results['192.168.0.20'], snmpMap, '192.168.0.10', localAttachment, '192.168.0.250', null), true);
  assert.equal(doesIpMatchL2Filter('192.168.0.99', results['192.168.0.99'], snmpMap, '192.168.0.10', localAttachment, '192.168.0.250', null), false);

  // Switch + port filter matches only hosts on that exact port
  assert.equal(doesIpMatchL2Filter('192.168.0.10', results['192.168.0.10'], snmpMap, '192.168.0.10', localAttachment, '192.168.0.250', 'GigabitEthernet1/0/4'), true);
  assert.equal(doesIpMatchL2Filter('192.168.0.20', results['192.168.0.20'], snmpMap, '192.168.0.10', localAttachment, '192.168.0.250', 'GigabitEthernet1/0/4'), false);

  // Local L2 pseudo-filter matches local PC and its attached hub
  assert.equal(doesIpMatchL2Filter('192.168.0.10', results['192.168.0.10'], null, '192.168.0.10', localAttachment, '__local_l2__', null), true);
  assert.equal(doesIpMatchL2Filter('192.168.0.250', results['192.168.0.250'], null, '192.168.0.10', localAttachment, '__local_l2__', null), true);
  assert.equal(doesIpMatchL2Filter('192.168.0.20', results['192.168.0.20'], null, '192.168.0.10', localAttachment, '__local_l2__', null), false);
});

test('buildL2SwitchFilterOptions aggregates mapped switches, ports, unmanaged hub flags, and auth-required SNMP candidates', () => {
  const snmpMap = makeSnmpMap();
  const localAttachment = makeLocalAttachment();
  const results = makeResults();

  const summary = buildL2SwitchFilterOptions(results, snmpMap, '192.168.0.10', localAttachment);
  assert.equal(summary.totalL2MappedCount, 4);
  assert.equal(summary.switches.length, 2);

  const coreSw = summary.switches[0];
  assert.equal(coreSw.switchIp, '192.168.0.250');
  assert.equal(coreSw.label, 'CORE-SW-01');
  assert.equal(coreSw.mappedHostCount, 2);
  assert.equal(coreSw.isLocalAttached, true);
  assert.equal(coreSw.ports.length, 2);
  assert.equal(coreSw.ports.find((p) => p.portName === 'GigabitEthernet1/0/8')?.isUnmanagedHubSuspect, true);

  const authCandidate = summary.switches[1];
  assert.equal(authCandidate.switchIp, '192.168.0.99');
  assert.equal(authCandidate.hasAuthRequiredOnly, true);
});

test('compactSwitchPortTag and formatExpandedCellLabel format port tags and prioritize alias > hostname > local > vendor', () => {
  assert.equal(compactSwitchPortTag('GigabitEthernet1/0/4'), 'Gi1/0/4');
  assert.equal(compactSwitchPortTag('TenGigabitEthernet1/1'), 'Te1/1');
  assert.equal(compactSwitchPortTag('Port 12'), 'P12');

  const results = makeResults();
  const localAttachment = makeLocalAttachment();

  const aliasFirst = formatExpandedCellLabel({
    ip: '192.168.0.10',
    device: results['192.168.0.10'].device,
    customNickname: '개발용 맥북',
    isLocalHost: true,
    localAttachment,
    isKo: true,
  });
  assert.deepEqual(aliasFirst, {
    primaryLabel: '개발용 맥북',
    l2Tag: 'Gi1/0/4',
    isAlias: true,
  });

  const hostnameNext = formatExpandedCellLabel({
    ip: '192.168.0.10',
    device: results['192.168.0.10'].device,
    isLocalHost: false,
    isKo: true,
  });
  assert.deepEqual(hostnameNext, {
    primaryLabel: 'macbook-pro',
    l2Tag: '',
    isAlias: false,
  });

  const localFallback = formatExpandedCellLabel({
    ip: '192.168.0.33',
    device: { ip: '192.168.0.33', mac: 'AA:AA:AA:AA:AA:AA', vendor: 'Intel Corporate' },
    isLocalHost: true,
    localAttachment,
    isKo: true,
  });
  assert.deepEqual(localFallback, {
    primaryLabel: '내 PC',
    l2Tag: 'Gi1/0/4',
    isAlias: false,
  });

  const vendorCleaned = formatExpandedCellLabel({
    ip: '192.168.0.20',
    device: results['192.168.0.20'].device,
    isLocalHost: false,
    isKo: true,
  });
  assert.deepEqual(vendorCleaned, {
    primaryLabel: 'Synology Incorporated',
    l2Tag: '',
    isAlias: false,
  });
});
