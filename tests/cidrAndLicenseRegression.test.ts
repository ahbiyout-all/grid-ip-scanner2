import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCidrOrRange } from '../services/cidrUtils';
import { normalizeAuthoritativeLicense } from '../commercial/frontend/services/licenseManager';

test('parseCidrOrRange rejects malformed 4th octet in dotted IPv4 input and normalizes valid 4-octet input', () => {
  assert.equal(parseCidrOrRange('192.168.1.999'), null);
  assert.equal(parseCidrOrRange('192.168.1.abc'), null);
  assert.deepEqual(parseCidrOrRange('192.168.1'), {
    normalizedCidr: '192.168.1.0/24',
    prefixLen: 24,
    networkIp: '192.168.1.0',
    broadcastIp: '192.168.1.255',
    totalHosts: 254,
    blocks: [
      {
        index: 0,
        label: '192.168.1.1-254',
        subnet: '192.168.1',
        start: 1,
        end: 254,
        hostCount: 254,
        networkIp: '192.168.1.0',
        broadcastIp: '192.168.1.255',
      },
    ],
  });

  const valid4 = parseCidrOrRange('192.168.50.42', 1, 100);
  assert.ok(valid4);
  assert.equal(valid4.normalizedCidr, '192.168.50.0/24');
  assert.equal(valid4.blocks[0]?.label, '192.168.50.1-100');
});

test('normalizeAuthoritativeLicense preserves valid server feature overrides for paid active tier while locking free tier', () => {
  const freeWithSpoofedFlags = normalizeAuthoritativeLicense({
    tier: 'free',
    backendAuthoritative: true,
    maxSubnets: 99,
    features: {
      portScanDeep: true,
      snmpL2Mapping: true,
      maxCidrPrefix: 20,
    },
  });
  assert.equal(freeWithSpoofedFlags.tier, 'free');
  assert.equal(freeWithSpoofedFlags.maxSubnets, 2);
  assert.equal(freeWithSpoofedFlags.features.portScanDeep, false);
  assert.equal(freeWithSpoofedFlags.features.maxCidrPrefix, 23);

  const proWithBackendCaps = normalizeAuthoritativeLicense({
    tier: 'pro',
    backendAuthoritative: true,
    bindingStatus: 'verified_usb',
    maxSubnets: 8,
    features: {
      portScanDeep: true,
      snmpL2Mapping: true,
      snmpL2MaxSwitches: 4,
      maxCidrPrefix: 16, // cannot widen past PRO tier floor (22)
    },
  });
  assert.equal(proWithBackendCaps.tier, 'pro');
  assert.equal(proWithBackendCaps.maxSubnets, 8);
  assert.equal(proWithBackendCaps.features.snmpL2MaxSwitches, 4);
  assert.equal(proWithBackendCaps.features.maxCidrPrefix, 22);
});

test('Uint8Array view slice copying excludes shared backing ArrayBuffer bytes outside subarray range', () => {
  const backing = new Uint8Array([0xaa, 0xbb, 0x01, 0x02, 0x03, 0xcc, 0xdd]);
  const view = backing.subarray(2, 5);
  const slicedCopy = new Uint8Array(view);
  assert.deepEqual(Array.from(slicedCopy), [0x01, 0x02, 0x03]);
  assert.equal(slicedCopy.byteLength, 3);
});
