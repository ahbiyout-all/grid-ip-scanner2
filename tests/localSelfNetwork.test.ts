import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isRoutableIpv4,
  isSyntheticFallbackInterface,
  reconcileInterfacesWithLocalIp,
  resolveSelfNetworkFromEnginePayload,
} from '../services/localSelfNetwork';
import type { InterfaceInfo } from '../types';

test('isRoutableIpv4 rejects loopback, link-local, zero, and malformed addresses', () => {
  assert.equal(isRoutableIpv4('192.168.0.24'), true);
  assert.equal(isRoutableIpv4('10.10.2.15'), true);
  assert.equal(isRoutableIpv4('127.0.0.1'), false);
  assert.equal(isRoutableIpv4('169.254.8.1'), false);
  assert.equal(isRoutableIpv4('0.0.0.0'), false);
  assert.equal(isRoutableIpv4(''), false);
});

test('isSyntheticFallbackInterface detects container fallback wlan0 without MAC', () => {
  const synth: InterfaceInfo = {
    name: 'Wi-Fi 무선 어댑터 (wlan0)',
    ip: '192.168.0.1',
    subnet: '192.168.0',
    status: 'up',
    type: 'physical',
    isDefault: true,
  };
  assert.equal(isSyntheticFallbackInterface(synth, false), true);
  assert.equal(isSyntheticFallbackInterface({ ...synth, mac: 'AA:BB:CC:DD:EE:FF' }, false), false);
  assert.equal(isSyntheticFallbackInterface({ ...synth, ip: '192.168.0.45' }, false), false);
  assert.equal(isSyntheticFallbackInterface({ ...synth, isSynthetic: true }, true), true);
});

test('resolveSelfNetworkFromEnginePayload triggers WebRTC when backend only has synthetic fallback and link-local NICs', async () => {
  let webRtcCalls = 0;
  const payload = {
    ip: '192.168.0.1',
    subnet: '192.168.0',
    computerName: 'cloud-sandbox',
    desktopRuntime: false,
    interfaces: [
      {
        name: 'Wi-Fi 무선 어댑터 (wlan0)',
        ip: '192.168.0.1',
        subnet: '192.168.0',
        status: 'up' as const,
        type: 'physical' as const,
        isDefault: true,
      },
      {
        name: 'eth1',
        ip: '169.254.8.1',
        subnet: '169.254.8',
        status: 'up' as const,
        type: 'physical' as const,
        mac: '02:00:00:00:00:01',
      },
    ],
  };

  const resolved = await resolveSelfNetworkFromEnginePayload(payload, null, async () => {
    webRtcCalls += 1;
    return { ip: '192.168.50.42', subnet: '192.168.50' };
  });

  assert.equal(webRtcCalls, 1);
  assert.equal(resolved.localIpInfo.ip, '192.168.50.42');
  assert.equal(resolved.localIpInfo.subnet, '192.168.50');
  assert.equal(resolved.localIpInfo.isSyntheticFallback, false);

  const fallbackOnly = await resolveSelfNetworkFromEnginePayload(payload, null, async () => null);
  assert.equal(fallbackOnly.localIpInfo.ip, '192.168.0.1');
  assert.equal(fallbackOnly.localIpInfo.isSyntheticFallback, true);
});

test('resolveSelfNetworkFromEnginePayload trusts real physical NIC without WebRTC and honors manual selection', async () => {
  let webRtcCalls = 0;
  const payload = {
    ip: '10.20.30.15',
    subnet: '10.20.30',
    computerName: 'OFFICE-PC',
    desktopRuntime: true,
    interfaces: [
      {
        name: '이더넷',
        ip: '10.20.30.15',
        subnet: '10.20.30',
        mac: '00:1A:2B:3C:4D:5E',
        status: 'up' as const,
        type: 'physical' as const,
        isDefault: true,
      },
      {
        name: 'Wi-Fi',
        ip: '172.16.4.88',
        subnet: '172.16.4',
        mac: 'F4:D4:88:11:22:33',
        status: 'up' as const,
        type: 'physical' as const,
        isDefault: false,
      },
    ],
  };

  const autoRes = await resolveSelfNetworkFromEnginePayload(payload, null, async () => {
    webRtcCalls += 1;
    return { ip: '192.168.1.99', subnet: '192.168.1' };
  });
  assert.equal(webRtcCalls, 0);
  assert.equal(autoRes.localIpInfo.ip, '10.20.30.15');
  assert.equal(autoRes.localIpInfo.isSyntheticFallback, false);

  const manualRes = await resolveSelfNetworkFromEnginePayload(payload, '172.16.4.88', async () => null);
  assert.equal(manualRes.localIpInfo.ip, '172.16.4.88');
  assert.equal(manualRes.localIpInfo.subnet, '172.16.4');
  assert.equal(manualRes.chosenIface?.name, 'Wi-Fi');
});

test('reconcileInterfacesWithLocalIp keeps single isDefault and replaces synthetic placeholder cleanly', () => {
  const initial: InterfaceInfo[] = [
    {
      name: 'Wi-Fi 무선 어댑터 (wlan0)',
      ip: '192.168.0.1',
      subnet: '192.168.0',
      status: 'up',
      type: 'physical',
      isDefault: true,
    },
    {
      name: '이더넷',
      ip: '10.0.0.12',
      subnet: '10.0.0',
      mac: '00:11:22:33:44:55',
      status: 'up',
      type: 'physical',
      isDefault: false,
    },
  ];

  const afterWebRtc = reconcileInterfacesWithLocalIp(initial, {
    ip: '192.168.50.42',
    subnet: '192.168.50',
    isSyntheticFallback: false,
  });

  assert.equal(afterWebRtc[0].ip, '192.168.50.42');
  assert.equal(afterWebRtc[0].isDefault, true);
  assert.equal(afterWebRtc[1].ip, '10.0.0.12');
  assert.equal(afterWebRtc[1].isDefault, false);

  const afterManualSelect = reconcileInterfacesWithLocalIp(afterWebRtc, {
    ip: '10.0.0.12',
    subnet: '10.0.0',
    isSyntheticFallback: false,
  });

  assert.equal(afterManualSelect.filter((i) => i.isDefault).length, 1);
  assert.equal(afterManualSelect[1].isDefault, true);
  assert.equal(afterManualSelect[0].isDefault, false);
});
