import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeNetworkConflicts,
  isConflictAlert,
} from '../services/conflictDetector';
import { classifyDeviceHybrid } from '../services/ouiClassifier';
import { ScanResult } from '../types';

function makeActiveResult(
  ip: string,
  mac: string,
  vendor: string,
  extra?: Partial<NonNullable<ScanResult['device']>>
): ScanResult {
  return {
    ip,
    status: 'active',
    device: {
      ip,
      mac,
      vendor,
      hostname: extra?.hostname || '',
      latency: 4,
      openPorts: extra?.openPorts || [],
      ...extra,
    },
  };
}

test('analyzeNetworkConflicts distinguishes hardware takeover, randomized MAC churn, and same-vendor DHCP change', () => {
  const baseline: Record<string, ScanResult> = {
    '192.168.10.10': makeActiveResult('192.168.10.10', '00:11:22:33:44:55', 'Cisco Systems'),
    '192.168.10.20': makeActiveResult('192.168.10.20', 'A4:83:E7:11:22:33', 'Apple'),
    '192.168.10.30': makeActiveResult('192.168.10.30', '00:1B:44:11:22:33', 'Dell Inc.'),
  };
  const current: Record<string, ScanResult> = {
    // Different hardware MAC & different vendor -> hardware_conflict
    '192.168.10.10': makeActiveResult('192.168.10.10', '00:15:5D:AA:BB:CC', 'Microsoft'),
    // Randomized MAC transition (bit 1 of first octet set: 0xDA) -> random_mac_churn
    '192.168.10.20': makeActiveResult('192.168.10.20', 'DA:11:22:33:44:55', 'Private'),
    // Same OUI prefix / same vendor -> dhcp_renew_or_takeover
    '192.168.10.30': makeActiveResult('192.168.10.30', '00:1B:44:99:88:77', 'Dell Inc.'),
  };

  const conflicts = analyzeNetworkConflicts(current, baseline, '192.168.10.1');

  const hw = conflicts.get('192.168.10.10');
  assert.ok(hw && isConflictAlert(hw));
  assert.equal(hw.category, 'ip_takeover');
  assert.equal(hw.likelyCause, 'hardware_conflict');
  assert.equal(hw.previousMac, '00:11:22:33:44:55');
  assert.equal(hw.previousVendor, 'Cisco Systems');
  assert.equal(hw.isRandomizedTransition, false);

  const rand = conflicts.get('192.168.10.20');
  assert.ok(rand && isConflictAlert(rand));
  assert.equal(rand.likelyCause, 'random_mac_churn');
  assert.equal(rand.isRandomizedMac, true);
  assert.equal(rand.isRandomizedTransition, true);
  assert.match(rand.reason, /랜덤\/Private MAC/);

  const same = conflicts.get('192.168.10.30');
  assert.ok(same && isConflictAlert(same));
  assert.equal(same.likelyCause, 'dhcp_renew_or_takeover');
  assert.equal(same.isRandomizedTransition, false);
});

test('analyzeNetworkConflicts suppresses alerts for L3 gateway Proxy-ARP while flagging randomized multi-IP MACs', () => {
  const current: Record<string, ScanResult> = {
    '10.0.0.254': makeActiveResult('10.0.0.254', '00:09:0F:AA:BB:CC', 'Fortinet'),
    '10.0.0.200': makeActiveResult('10.0.0.200', '00:09:0F:AA:BB:CC', 'Fortinet'),
    '10.0.0.41': makeActiveResult('10.0.0.41', 'F2:AA:BB:CC:DD:EE', 'Unknown'),
    '10.0.0.42': makeActiveResult('10.0.0.42', 'F2:AA:BB:CC:DD:EE', 'Unknown'),
  };

  const conflicts = analyzeNetworkConflicts(current, undefined, '10.0.0.254');

  const proxy = conflicts.get('10.0.0.200');
  assert.ok(proxy);
  assert.equal(proxy.isGatewayProxyArp, true);
  assert.equal(proxy.severity, 'info');
  assert.equal(proxy.likelyCause, 'proxy_arp_infra');
  assert.equal(proxy.duplicateCount, 2);
  assert.equal(isConflictAlert(proxy), false);

  const dupRand = conflicts.get('10.0.0.41');
  assert.ok(dupRand && isConflictAlert(dupRand));
  assert.equal(dupRand.category, 'multi_ip_mac');
  assert.equal(dupRand.likelyCause, 'random_mac_churn');
  assert.equal(dupRand.isRandomizedMac, true);
  assert.equal(dupRand.duplicateCount, 2);
});

test('classifyDeviceHybrid identifies Windows Server/AD, VoIP SIP phones, enterprise infra, and confidenceTier cleanly', () => {
  const adServer = classifyDeviceHybrid(
    'Dell Inc.',
    [88, 389, 445, 5985],
    undefined,
    {
      ip: '10.10.1.5',
      hostname: 'DC-PRIMARY-01',
      lang: 'ko',
    }
  );
  assert.equal(adServer.deviceCategory, 'windows');
  assert.equal(adServer.os, 'Windows Server');
  assert.equal(adServer.type, 'Windows Server / AD');
  assert.equal(adServer.confidenceTier, 'high');

  const sipPhone = classifyDeviceHybrid(
    'Yealink Network Technology',
    [80, 5060],
    undefined,
    {
      ip: '10.10.1.77',
      hostname: 'yealink-t54w',
      lang: 'en',
    }
  );
  assert.equal(sipPhone.deviceCategory, 'iot');
  assert.ok(sipPhone.classificationReasons.some((r) => r.detail.includes('5060')));
  assert.ok(sipPhone.confidenceScore >= 60);

  const dellLinuxServer = classifyDeviceHybrid(
    'Dell Inc.',
    [22],
    undefined,
    {
      ip: '10.10.1.88',
      hostname: 'ubuntu-prod-01',
      lang: 'en',
    }
  );
  // Soft Dell OEM weight (20) must be overridden by Linux hostname (28) + SSH (26)
  assert.equal(dellLinuxServer.deviceCategory, 'linux');
  assert.equal(dellLinuxServer.confidenceTier, 'high');

  const sophos = classifyDeviceHybrid(
    'Sophos Ltd',
    [443, 53],
    undefined,
    {
      ip: '10.10.1.1',
      hostname: 'xg-firewall',
      lang: 'en',
    }
  );
  assert.equal(sophos.deviceCategory, 'router');
  assert.equal(sophos.confidenceTier, 'high');

  const unknownRandom = classifyDeviceHybrid(
    '',
    [],
    undefined,
    {
      ip: '10.10.1.211',
      mac: 'DE:AD:BE:EF:12:34',
      lang: 'en',
    }
  );
  assert.equal(unknownRandom.isRandomizedMac, true);
  assert.equal(unknownRandom.confidenceTier, 'low');
});

test('classifyDeviceHybrid prioritizes global switch vendors and distinguishes printer, copier, fax, HVAC, power, TV, and PLC even with SNMP 161', () => {
  const moxaSwitch = classifyDeviceHybrid(
    'Moxa Technologies Co., Ltd.',
    [80, 443, 161],
    undefined,
    {
      ip: '10.20.0.10',
      hostname: 'EDS-510E',
      udp161Open: true,
      snmpSysObjectId: '1.3.6.1.4.1.8691.7.100',
      lang: 'ko',
    }
  );
  assert.equal(moxaSwitch.deviceCategory, 'switch');
  assert.equal(moxaSwitch.confidenceTier, 'high');

  const advantechSwitch = classifyDeviceHybrid(
    'Advantech Co., Ltd.',
    [80, 161],
    undefined,
    {
      ip: '10.20.0.11',
      hostname: 'EKI-7710G',
      udp161Open: true,
      lang: 'en',
    }
  );
  assert.equal(advantechSwitch.deviceCategory, 'switch');

  const ricohCopier = classifyDeviceHybrid(
    'Ricoh Company, Ltd.',
    [80, 443, 161, 9100, 631],
    undefined,
    {
      ip: '10.20.0.21',
      hostname: 'IM-C3000',
      udp161Open: true,
      lang: 'ko',
    }
  );
  assert.equal(ricohCopier.deviceCategory, 'copier');

  const faxDevice = classifyDeviceHybrid(
    'Muratec',
    [80, 4559, 161],
    undefined,
    {
      ip: '10.20.0.22',
      hostname: 'office-fax-01',
      udp161Open: true,
      lang: 'ko',
    }
  );
  assert.equal(faxDevice.deviceCategory, 'fax');

  const daikinHvac = classifyDeviceHybrid(
    'Daikin Industries, Ltd.',
    [80, 161, 47808],
    undefined,
    {
      ip: '10.20.0.31',
      hostname: 'vrv-hvac-floor3',
      udp161Open: true,
      lang: 'ko',
    }
  );
  assert.equal(daikinHvac.deviceCategory, 'hvac');

  const apcUps = classifyDeviceHybrid(
    'American Power Conversion',
    [80, 443, 161],
    undefined,
    {
      ip: '10.20.0.41',
      hostname: 'Smart-UPS-3000',
      udp161Open: true,
      lang: 'ko',
    }
  );
  assert.equal(apcUps.deviceCategory, 'power');

  const lgSignageTv = classifyDeviceHybrid(
    'LG Electronics',
    [80, 3000, 161],
    undefined,
    {
      ip: '10.20.0.51',
      hostname: 'LG-webOS-Signage-Lobby',
      udp161Open: true,
      lang: 'ko',
    }
  );
  assert.equal(lgSignageTv.deviceCategory, 'tv');

  const rockwellPlc = classifyDeviceHybrid(
    'Rockwell Automation',
    [80, 502, 44818],
    undefined,
    {
      ip: '10.20.0.61',
      hostname: 'plc-line-a',
      lang: 'en',
    }
  );
  assert.equal(rockwellPlc.deviceCategory, 'plc');

  const hpPrinter = classifyDeviceHybrid(
    'HP Inc.',
    [80, 443, 161, 9100],
    undefined,
    {
      ip: '10.20.0.71',
      hostname: 'LaserJet-M404dn',
      udp161Open: true,
      snmpSysObjectId: '1.3.6.1.4.1.11.2.3.9.1',
      lang: 'ko',
    }
  );
  assert.equal(hpPrinter.deviceCategory, 'printer');
});

