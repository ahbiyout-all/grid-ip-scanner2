import { describe, expect, it } from 'vitest';
import {
  analyzeNetworkConflicts,
  cleanMacKey,
  computeFingerprintSimilarity,
  findNewIntruderDevices,
  isConflictAlert,
  isRandomizedMacAddress,
} from '../../services/conflictDetector';
import type { DeviceInfo, ScanResult } from '../../types';

const makeActive = (ip: string, device: Partial<DeviceInfo>): ScanResult => ({
  ip,
  status: 'active',
  device: {
    ip,
    openPorts: [],
    ...device,
  },
});

describe('conflictDetector — MAC normalization & similarity helpers', () => {
  it('normalizes valid MAC formats and rejects zero/broadcast/malformed values', () => {
    expect(cleanMacKey('aa:bb:cc:dd:ee:ff')).toBe('AABBCCDDEEFF');
    expect(cleanMacKey('00-11-22-33-44-55')).toBe('001122334455');
    expect(cleanMacKey('0000.0000.0000')).toBe('');
    expect(cleanMacKey('FF:FF:FF:FF:FF:FF')).toBe('');
    expect(cleanMacKey('12:34:56')).toBe('');
    expect(cleanMacKey(undefined)).toBe('');
  });

  it('detects IEEE 802 locally administered / randomized MAC addresses', () => {
    expect(isRandomizedMacAddress('02:11:22:33:44:55')).toBe(true);
    expect(isRandomizedMacAddress('06:11:22:33:44:55')).toBe(true);
    expect(isRandomizedMacAddress('DA:A1:19:00:00:01')).toBe(true);
    expect(isRandomizedMacAddress('00:1A:2B:3C:4D:5E')).toBe(false);
    expect(isRandomizedMacAddress('B8:27:EB:11:22:33')).toBe(false);
  });

  it('computes fingerprint similarity scores accurately', () => {
    expect(
      computeFingerprintSimilarity(
        { ip: '192.168.1.10', mac: '00:11:22:33:44:55', openPorts: [] },
        { ip: '192.168.1.10', mac: '00-11-22-33-44-55', openPorts: [] }
      ).score
    ).toBe(1);

    const soft = computeFingerprintSimilarity(
      { ip: '192.168.1.10', mac: '02:AA:BB:CC:DD:EE', hostname: 'my-phone', vendor: 'Apple', openPorts: [] },
      { ip: '192.168.1.10', mac: '06:11:22:33:44:55', hostname: 'MY-PHONE', vendor: 'Apple', openPorts: [] }
    );
    expect(soft.score).toBeLessThanOrEqual(0.95);
    expect(soft.score).toBeGreaterThanOrEqual(0.8);

    const ouiOnly = computeFingerprintSimilarity(
      { ip: '192.168.1.10', mac: '00:1A:2B:00:00:01', openPorts: [] },
      { ip: '192.168.1.10', mac: '00:1A:2B:99:99:99', openPorts: [] }
    );
    expect(ouiOnly.score).toBe(0.3);

    expect(computeFingerprintSimilarity(undefined, undefined).score).toBe(0);
  });
});

describe('conflictDetector — analyzeNetworkConflicts', () => {
  it('flags hardware IP takeover against baseline when MAC and vendor differ', () => {
    const baseline = {
      '192.168.1.50': makeActive('192.168.1.50', { mac: '00:11:22:33:44:55', vendor: 'Dell' }),
    };
    const current = {
      '192.168.1.50': makeActive('192.168.1.50', { mac: '00:AA:BB:CC:DD:EE', vendor: 'HP' }),
    };

    const conflicts = analyzeNetworkConflicts(current, baseline);
    const info = conflicts.get('192.168.1.50');
    expect(info).toBeDefined();
    expect(info!.category).toBe('ip_takeover');
    expect(info!.likelyCause).toBe('hardware_conflict');
    expect(isConflictAlert(info)).toBe(true);
  });

  it('distinguishes randomized MAC churn and same-vendor DHCP renewals', () => {
    const baseline = {
      '192.168.1.51': makeActive('192.168.1.51', { mac: '00:11:22:00:00:01', vendor: 'Apple' }),
      '192.168.1.52': makeActive('192.168.1.52', { mac: '00:1A:2B:00:00:01', vendor: 'Cisco' }),
    };
    const current = {
      '192.168.1.51': makeActive('192.168.1.51', { mac: '02:11:22:00:00:02', vendor: 'Apple' }),
      '192.168.1.52': makeActive('192.168.1.52', { mac: '00:1A:2B:00:00:99', vendor: 'Cisco' }),
    };

    const conflicts = analyzeNetworkConflicts(current, baseline);
    expect(conflicts.get('192.168.1.51')?.likelyCause).toBe('random_mac_churn');
    expect(conflicts.get('192.168.1.51')?.isRandomizedTransition).toBe(true);
    expect(conflicts.get('192.168.1.52')?.likelyCause).toBe('dhcp_renew_or_takeover');
  });

  it('classifies Gateway / Infra multi-IP duplicate MAC as benign Proxy-ARP info', () => {
    const current = {
      '192.168.1.1': makeActive('192.168.1.1', { mac: '00:1B:21:11:22:33', vendor: 'Cisco Router' }),
      '192.168.1.25': makeActive('192.168.1.25', { mac: '00:1B:21:11:22:33', vendor: 'Cisco Router' }),
    };

    const conflicts = analyzeNetworkConflicts(current, undefined, '192.168.1.1');
    const gwConflict = conflicts.get('192.168.1.1');
    const memberConflict = conflicts.get('192.168.1.25');

    expect(gwConflict?.severity).toBe('info');
    expect(gwConflict?.isGatewayProxyArp).toBe(true);
    expect(gwConflict?.isAlert).toBe(false);
    expect(isConflictAlert(gwConflict)).toBe(false);
    expect(memberConflict?.category).toBe('proxy_arp_gateway');
  });

  it('flags non-infra multi-IP duplicate MAC (global and randomized) as active conflicts', () => {
    const current = {
      '192.168.1.30': makeActive('192.168.1.30', { mac: 'B8:27:EB:11:11:11', vendor: 'Raspberry Pi' }),
      '192.168.1.31': makeActive('192.168.1.31', { mac: 'B8:27:EB:11:11:11', vendor: 'Raspberry Pi' }),
      '192.168.1.40': makeActive('192.168.1.40', { mac: '02:99:88:77:66:55', vendor: 'Unknown' }),
      '192.168.1.41': makeActive('192.168.1.41', { mac: '02:99:88:77:66:55', vendor: 'Unknown' }),
    };

    const conflicts = analyzeNetworkConflicts(current);
    expect(conflicts.get('192.168.1.30')?.likelyCause).toBe('multi_homed_or_arp_proxy');
    expect(isConflictAlert(conflicts.get('192.168.1.30'))).toBe(true);
    expect(conflicts.get('192.168.1.40')?.likelyCause).toBe('random_mac_churn');
    expect(conflicts.get('192.168.1.40')?.isRandomizedMac).toBe(true);
  });

  it('ignores inactive hosts and broadcast/zero MAC addresses', () => {
    const current: Record<string, ScanResult> = {
      '192.168.1.60': { ip: '192.168.1.60', status: 'inactive', device: { ip: '192.168.1.60', mac: '00:11:22:33:44:55', openPorts: [] } },
      '192.168.1.61': makeActive('192.168.1.61', { mac: 'FF:FF:FF:FF:FF:FF' }),
      '192.168.1.62': makeActive('192.168.1.62', { mac: 'FF:FF:FF:FF:FF:FF' }),
    };

    expect(analyzeNetworkConflicts(current).size).toBe(0);
  });
});

describe('conflictDetector — findNewIntruderDevices', () => {
  it('separates hard-trusted MACs, soft-trusted devices (history/IP/DHCP shift), and hard intruders without mutating input', () => {
    const recentIso = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const current = {
      // Case 1: Hard trusted MAC (delimiter/case insensitive)
      '192.168.1.10': makeActive('192.168.1.10', { mac: 'aa-bb-cc-11-22-33', hostname: 'trusted-pc' }),
      // Case 2A: Same IP in history with recent lastSeen & randomized MAC
      '192.168.1.20': makeActive('192.168.1.20', { mac: '02:00:00:00:00:01', hostname: 'alice-laptop', vendor: 'Apple' }),
      // Case 2B: Known trusted IP slot with changed MAC
      '192.168.1.30': makeActive('192.168.1.30', { mac: '06:AA:BB:CC:DD:EE', hostname: 'kiosk' }),
      // Case 2C: DHCP IP shift matched by hostname in history
      '192.168.1.45': makeActive('192.168.1.45', { mac: '00:55:66:77:88:99', hostname: 'bob-desktop' }),
      // Hard intruder
      '192.168.1.99': makeActive('192.168.1.99', { mac: '00:DE:AD:00:00:01', hostname: 'rogue-box', vendor: 'Mystery' }),
    };

    const trusted = new Set<string>(['AA:BB:CC:11:22:33', '192.168.1.30']);
    const history: Record<string, DeviceInfo> = {
      '192.168.1.20': {
        ip: '192.168.1.20',
        mac: '00:11:22:AA:BB:CC',
        hostname: 'alice-laptop',
        vendor: 'Apple',
        lastSeen: recentIso,
        openPorts: [],
      },
      '192.168.1.40': {
        ip: '192.168.1.40',
        mac: '00:55:66:00:00:01',
        hostname: 'bob-desktop',
        vendor: 'Lenovo',
        openPorts: [],
      },
    };

    const result = findNewIntruderDevices(current, trusted, history, 7);
    expect(result.intruders.map((d) => d.ip)).toEqual(['192.168.1.99']);
    expect(result.softTrusted.map((d) => d.ip).sort()).toEqual([
      '192.168.1.20',
      '192.168.1.30',
      '192.168.1.45',
    ]);
    // Input must remain unmutated
    expect(current['192.168.1.20'].softTrustInfo).toBeUndefined();
    expect(result.softTrusted.find((d) => d.ip === '192.168.1.20')?.softTrustInfo?.isSoftTrusted).toBe(true);
  });
});
