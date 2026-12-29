import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCombinedTargetAddress,
  detectPreferredSchemeForPort,
  isValidConnectHost,
  normalizeConnectPath,
  parseValidPort,
  pickBestWebPorts,
} from '../services/ipPortConnectUtils';

test('isValidConnectHost accepts valid IPv4/IPv6 and rejects malformed hosts', () => {
  assert.equal(isValidConnectHost('192.168.0.1'), true);
  assert.equal(isValidConnectHost('10.20.30.40'), true);
  assert.equal(isValidConnectHost('fe80::1'), true);
  assert.equal(isValidConnectHost('[::1]'), true);
  assert.equal(isValidConnectHost(''), false);
  assert.equal(isValidConnectHost('192.168.0.256'), false);
  assert.equal(isValidConnectHost('192.168.01.1'), false);
  assert.equal(isValidConnectHost('javascript:alert(1)'), false);
});

test('parseValidPort enforces integer range 1..65535', () => {
  assert.equal(parseValidPort(80), 80);
  assert.equal(parseValidPort('8080'), 8080);
  assert.equal(parseValidPort('65535'), 65535);
  assert.equal(parseValidPort('0'), null);
  assert.equal(parseValidPort(65536), null);
  assert.equal(parseValidPort('80abc'), null);
  assert.equal(parseValidPort('80.5'), null);
  assert.equal(parseValidPort(''), null);
});

test('normalizeConnectPath sanitizes paths and blocks embedded schemes', () => {
  assert.equal(normalizeConnectPath(''), '');
  assert.equal(normalizeConnectPath('admin'), '/admin');
  assert.equal(normalizeConnectPath('///ui/login'), '/ui/login');
  assert.equal(normalizeConnectPath('/api/v1?x=1'), '/api/v1?x=1');
  assert.equal(normalizeConnectPath('javascript:alert(1)'), '');
  assert.equal(normalizeConnectPath('http://evil.example/'), '');
  assert.equal(normalizeConnectPath('  /cam\r\n  '), '/cam');
});

test('detectPreferredSchemeForPort selects practical defaults for common devices', () => {
  assert.equal(detectPreferredSchemeForPort(80), 'http');
  assert.equal(detectPreferredSchemeForPort(8080), 'http');
  assert.equal(detectPreferredSchemeForPort(5000), 'http');
  assert.equal(detectPreferredSchemeForPort(443), 'https');
  assert.equal(detectPreferredSchemeForPort(8443), 'https');
  assert.equal(detectPreferredSchemeForPort(5001), 'https');
  assert.equal(detectPreferredSchemeForPort(8006), 'https');
  assert.equal(detectPreferredSchemeForPort(554), 'rtsp');
  assert.equal(detectPreferredSchemeForPort(22), 'ssh');
  assert.equal(detectPreferredSchemeForPort(2222), 'ssh');
  assert.equal(detectPreferredSchemeForPort(3389), 'rdp');
  assert.equal(detectPreferredSchemeForPort(5900), 'vnc');
  assert.equal(detectPreferredSchemeForPort(3306), 'tcp');
});

test('pickBestWebPorts prefers detected non-standard web ports for NAS/CCTV/switches', () => {
  const synology = pickBestWebPorts([22, 5000, 5001]);
  assert.equal(synology.httpPort, 5000);
  assert.equal(synology.httpsPort, 5001);
  assert.equal(synology.httpIsDetected, true);
  assert.equal(synology.httpsIsDetected, true);
  assert.equal(synology.primaryComboPort, 5000);

  const cctv = pickBestWebPorts([554, 8000, 37777]);
  assert.equal(cctv.httpPort, 8000);
  assert.equal(cctv.httpsIsDetected, false);
  assert.equal(cctv.primaryComboPort, 8000);

  const customWeb = pickBestWebPorts([2222, 18080]);
  assert.equal(customWeb.httpPort, 18080);
  assert.equal(customWeb.sshPort, 2222);
  assert.equal(customWeb.primaryComboPort, 18080);

  const empty = pickBestWebPorts([]);
  assert.equal(empty.httpPort, 80);
  assert.equal(empty.httpsPort, 443);
  assert.equal(empty.httpIsDetected, false);
  assert.equal(empty.httpsIsDetected, false);
});

test('buildCombinedTargetAddress formats IP:Port URLs across schemes safely', () => {
  const httpCustom = buildCombinedTargetAddress({
    ip: '192.168.0.50',
    port: '8080',
    scheme: 'http',
    path: 'admin/login',
  });
  assert.equal(httpCustom.valid, true);
  assert.equal(httpCustom.hostPort, '192.168.0.50:8080');
  assert.equal(httpCustom.fullUrl, 'http://192.168.0.50:8080/admin/login');
  assert.equal(httpCustom.isBrowserOpenable, true);

  const httpDefault = buildCombinedTargetAddress({
    ip: '192.168.0.1',
    port: 80,
    scheme: 'http',
  });
  assert.equal(httpDefault.fullUrl, 'http://192.168.0.1');
  assert.equal(httpDefault.hostPort, '192.168.0.1:80');

  const httpsAlt = buildCombinedTargetAddress({
    ip: '192.168.0.10',
    port: 8443,
    scheme: 'https',
    path: '/ui',
  });
  assert.equal(httpsAlt.fullUrl, 'https://192.168.0.10:8443/ui');

  const ipv6Rtsp = buildCombinedTargetAddress({
    ip: 'fe80::1',
    port: 554,
    scheme: 'rtsp',
    path: 'stream1',
  });
  assert.equal(ipv6Rtsp.hostPort, '[fe80::1]:554');
  assert.equal(ipv6Rtsp.fullUrl, 'rtsp://[fe80::1]:554/stream1');
  assert.equal(ipv6Rtsp.isBrowserOpenable, false);

  const badPort = buildCombinedTargetAddress({
    ip: '192.168.0.10',
    port: '99999',
    scheme: 'http',
  });
  assert.equal(badPort.valid, false);
  assert.equal(badPort.error, 'invalid_port');

  const badHost = buildCombinedTargetAddress({
    ip: '999.0.0.1',
    port: 8080,
    scheme: 'http',
  });
  assert.equal(badHost.valid, false);
  assert.equal(badHost.error, 'invalid_host');
});
