import test from 'node:test';
import assert from 'node:assert/strict';

import {
  arrayBufferToBase64,
  base64ToUint8Array,
  buildSafeReportFilename,
  computeRiskLevel,
  escapeHtml,
  escapeXml,
  getColumnHeader,
  getColumnValue,
  neutralizeExcelFormula,
  sanitizeCsvCell,
  sanitizeHexColor,
  sanitizeImageDataUrl,
  sanitizeReportFilenameSegment,
} from '../services/reportSharedUtils';
import {
  evalTopologyCubicPoint,
  getTopologyNodeVisualRadius,
  resolveEdgePortRingPoints,
} from '../services/topologyCanvasUtils';
import {
  DEFAULT_PREVIEW_INTERFACES,
  formatLocalDateFilename,
  isClientTrayDndActive,
  translations,
} from '../constants/appDefaults';

test('reportSharedUtils: HTML/XML escaping and formula neutralization', () => {
  assert.equal(
    escapeHtml('<script>alert("x")</script>&\''),
    '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;&#39;'
  );
  assert.equal(
    escapeXml('<a>"b"&\'c\'</a>'),
    '&lt;a&gt;&quot;b&quot;&amp;&apos;c&apos;&lt;/a&gt;'
  );
  assert.equal(sanitizeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(sanitizeCsvCell('normal'), '"normal"');
  assert.equal(neutralizeExcelFormula('+1+1'), "'+1+1");
  assert.equal(neutralizeExcelFormula('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(neutralizeExcelFormula('safe text'), 'safe text');
});

test('reportSharedUtils: color, image data URL, and path-traversal-safe filenames', () => {
  assert.equal(sanitizeHexColor('#0ea5e9', '#000000'), '#0ea5e9');
  assert.equal(sanitizeHexColor('javascript:alert(1)', '#0284c7'), '#0284c7');
  assert.equal(sanitizeImageDataUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(sanitizeImageDataUrl('https://evil.example/x.png'), '');

  const safeSeg = sanitizeReportFilenameSegment('../../etc/passwd');
  assert.ok(!safeSeg.includes('..'));
  assert.ok(!safeSeg.includes('/'));
  assert.ok(!safeSeg.includes('\\'));

  const fname = buildSafeReportFilename(
    {
      subnet: '../../192.168.0',
      generatedDateStr: '2026-12-27/../evil',
      scope: 'all' as any,
      license: { tier: 'pro' } as any,
    },
    'xlsx',
    true
  );
  assert.ok(fname.endsWith('.xlsx'));
  assert.ok(!fname.includes('..'));
  assert.ok(!fname.includes('/'));
  assert.ok(!fname.includes('\\'));
});

test('reportSharedUtils: base64 roundtrip, risk computation, and column helpers', () => {
  const bytes = new Uint8Array([0, 1, 127, 128, 255, 42]);
  const b64 = arrayBufferToBase64(bytes.buffer);
  const decoded = base64ToUint8Array(b64);
  assert.deepEqual(Array.from(decoded), Array.from(bytes));

  assert.deepEqual(computeRiskLevel([23]), { riskLevel: 'HIGH', highRiskPorts: [23] });
  assert.deepEqual(computeRiskLevel([3389]), { riskLevel: 'HIGH', highRiskPorts: [3389] });
  assert.deepEqual(computeRiskLevel([443]), { riskLevel: 'LOW', highRiskPorts: [] });

  const row = {
    ip: '192.168.0.10',
    status: 'active',
    mac: 'AA:BB:CC:DD:EE:FF',
    vendor: 'Acme',
    chipsetVendor: 'Intel',
    hostname: 'host-a',
    webTitle: '',
    nameSource: 'mDNS',
    latency: 2,
    openPorts: [22, 443],
    deviceType: 'Server',
    deviceModel: '',
    os: 'Linux',
    aliasText: 'Core',
    switchPort: 'Gi0/1',
    riskLevel: 'MEDIUM' as const,
    highRiskPorts: [22],
  };
  assert.equal(getColumnValue(row, 'ip'), '192.168.0.10');
  assert.equal(getColumnValue(row, 'riskLevel'), 'MEDIUM (22)');
  assert.equal(getColumnValue(row, 'latency'), '2ms');
  assert.ok(getColumnHeader('ip', 'ko').length > 0);
  assert.ok(getColumnHeader('ip', 'en').length > 0);
});

test('topologyCanvasUtils: geometry helpers and safe storage defaults', () => {
  assert.equal(getTopologyNodeVisualRadius(undefined, false), 12);
  assert.equal(getTopologyNodeVisualRadius({ tier: 'gateway' } as any, false), 19);
  assert.equal(getTopologyNodeVisualRadius({ isSwitch: true } as any, false), 16);
  assert.equal(getTopologyNodeVisualRadius({ isSwitch: false } as any, true), 14);
  assert.equal(getTopologyNodeVisualRadius({ isSwitch: false } as any, false), 12);

  const mid = evalTopologyCubicPoint({ x: 0, y: 0 }, { x: 100, y: 0 }, 0.5);
  assert.equal(mid.x, 50);
  assert.equal(mid.y, 0);

  const ring = resolveEdgePortRingPoints({ x: 0, y: 0 }, { x: 200, y: 0 }, 16, 12, false);
  assert.ok(ring !== null);
  assert.ok(ring[0].x > 0 && ring[0].x < ring[1].x && ring[1].x < 200);

  const degenerate = resolveEdgePortRingPoints({ x: 0, y: 0 }, { x: 10, y: 0 }, 16, 12, false);
  assert.equal(degenerate, null);
});

test('appDefaults: DND logic, filename date, preview interfaces, and i18n parity', () => {
  assert.equal(formatLocalDateFilename(new Date(2026, 11, 27)), '2026-12-27');

  assert.equal(
    isClientTrayDndActive({
      dndEnabled: true,
      dndUntilMs: 0,
      quietHoursEnabled: false,
      quietStart: '22:00',
      quietEnd: '07:00',
    } as any),
    true
  );

  assert.equal(
    isClientTrayDndActive({
      dndEnabled: false,
      dndUntilMs: Date.now() + 60_000,
      quietHoursEnabled: false,
      quietStart: '22:00',
      quietEnd: '07:00',
    } as any),
    true
  );

  assert.equal(
    isClientTrayDndActive({
      dndEnabled: false,
      dndUntilMs: Date.now() - 60_000,
      quietHoursEnabled: false,
      quietStart: '22:00',
      quietEnd: '07:00',
    } as any),
    false
  );

  assert.ok(DEFAULT_PREVIEW_INTERFACES.length >= 1);

  const koKeys = Object.keys(translations.ko).sort();
  const enKeys = Object.keys(translations.en).sort();
  assert.deepEqual(koKeys, enKeys);
});
