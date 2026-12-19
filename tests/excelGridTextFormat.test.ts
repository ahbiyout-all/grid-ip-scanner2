import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  buildPreparedReportDataset,
  generateBasicGridExcelXml,
  generateBasicGridXlsxBuffer,
  getDefaultBranding,
  getDefaultReportConfig,
  injectIgnoredErrorIntoWorksheetXml,
  neutralizeExcelFormula,
  normalizeExcelText,
  resolveGridCellLabel,
} from '../services/reportBasicService';
import {
  generateMultiSheetExcelXml,
  generateMultiSheetXlsxBuffer,
} from '../commercial/frontend/services/reportCenterService';
import { LicenseInfo, ScanResult } from '../types';

function makeProLicense(): LicenseInfo {
  return {
    tier: 'pro',
    licenseType: 'pro',
    licensedTo: 'Test Org',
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

function makeFreeLicense(): LicenseInfo {
  return {
    tier: 'free',
    licenseType: 'free',
    licensedTo: 'Community',
    maxSubnets: 2,
    features: {
      visualGrid: true,
      fastPing: true,
      ouiLookup: true,
      portScanDeep: false,
      diffCompare: false,
      autoMonitor: false,
      exportReport: false,
      multiSubnet: false,
      remoteBoot: false,
      intruderDetection: false,
    },
    bindingStatus: 'unlicensed',
    hybridMode: 'unverified',
    signatureVerified: false,
    backendAuthoritative: true,
  };
}

function makeTestResults(): Record<string, ScanResult> {
  return {
    '192.168.10.1': {
      ip: '192.168.10.1',
      status: 'active',
      device: {
        ip: '192.168.10.1',
        mac: '00:11:22:33:44:01',
        vendor: 'Cisco',
        hostname: '00123',
        latency: 3,
        openPorts: [80],
      },
    },
    '192.168.10.2': {
      ip: '192.168.10.2',
      status: 'active',
      device: {
        ip: '192.168.10.2',
        mac: '00:11:22:33:44:02',
        vendor: 'Dell Inc.',
        hostname: '1-2',
        latency: 5,
        openPorts: [445],
      },
    },
    '192.168.10.3': {
      ip: '192.168.10.3',
      status: 'active',
      device: {
        ip: '192.168.10.3',
        mac: '00:11:22:33:44:03',
        vendor: 'HP Inc.',
        hostname: '1E5',
        latency: 7,
        openPorts: [],
      },
    },
    '192.168.10.4': {
      ip: '192.168.10.4',
      status: 'active',
      device: {
        ip: '192.168.10.4',
        mac: '00:11:22:33:44:04',
        vendor: 'LG Electronics',
        hostname: '사무실-PC',
        latency: 4,
        openPorts: [],
      },
    },
    '192.168.10.5': {
      ip: '192.168.10.5',
      status: 'active',
      device: {
        ip: '192.168.10.5',
        mac: '00:11:22:33:44:05',
        vendor: 'Synology',
        hostname: '   ',
        latency: 6,
        openPorts: [],
      },
    },
    '192.168.10.6': {
      ip: '192.168.10.6',
      status: 'active',
      device: {
        ip: '192.168.10.6',
        mac: '00:11:22:33:44:06',
        vendor: 'Unknown',
        hostname: '=SUM(A1)',
        latency: 8,
        openPorts: [],
      },
    },
    '192.168.10.7': {
      ip: '192.168.10.7',
      status: 'inactive',
    },
  };
}

function makeDataset(license: LicenseInfo) {
  const subnet = '192.168.10';
  const start = 1;
  const end = 254;
  const allIps = Array.from({ length: end - start + 1 }, (_, i) => `${subnet}.${start + i}`);
  return buildPreparedReportDataset({
    results: makeTestResults(),
    subnet,
    start,
    end,
    allIps,
    filteredIps: allIps,
    searchQuery: '',
    aliases: {},
    scope: 'active',
    sortBy: 'ip',
    sortDir: 'asc',
    license,
    branding: getDefaultBranding('ko'),
    lang: 'ko',
  });
}

test('Excel text helpers normalize whitespace, preserve normal strings, and neutralize formulas', () => {
  assert.equal(normalizeExcelText('  PC-01\x00\x07  '), 'PC-01');
  assert.equal(normalizeExcelText('   ', 'FALLBACK'), 'FALLBACK');
  assert.equal(neutralizeExcelFormula('.1'), '.1');
  assert.equal(neutralizeExcelFormula('00123'), '00123');
  assert.equal(neutralizeExcelFormula('1-2'), '1-2');
  assert.equal(neutralizeExcelFormula('-'), '-');
  assert.equal(neutralizeExcelFormula('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(neutralizeExcelFormula('  =SUM(A1)'), "'  =SUM(A1)");
  assert.equal(neutralizeExcelFormula('\uFEFF=CMD'), "'\uFEFF=CMD");
  assert.equal(neutralizeExcelFormula('+HOST'), "'+HOST");
  assert.equal(neutralizeExcelFormula('-HOST'), "'-HOST");
  assert.equal(neutralizeExcelFormula('@ADMIN'), "'@ADMIN");

  assert.equal(
    resolveGridCellLabel(
      { status: 'active', device: { hostname: '   ', realVendor: 'Synology', vendor: 'Generic' } },
      true
    ),
    'Synology'
  );
  assert.equal(resolveGridCellLabel({ status: 'inactive' }, false), '-');
});

test('Community and Commercial .xls SpreadsheetML enforce Text (@) format and valid child order on Grid cells', () => {
  const outputs = [
    generateBasicGridExcelXml(makeDataset(makeFreeLicense())),
    generateMultiSheetExcelXml(makeDataset(makeFreeLicense()), getDefaultReportConfig()),
    generateMultiSheetExcelXml(makeDataset(makeProLicense()), getDefaultReportConfig()),
  ];

  const textStyleIds = ['Default', 'Title', 'SubTitle', 'Header', 'Label', 'Mono', 'Accent', 'Safe', 'Risk', 'RiskRow', 'Muted', 'GridActive', 'GridRisk', 'GridIdle', 'GridEmpty'];
  const numericStyleIds = ['Number', 'SafeNumber', 'RiskNumber'];

  for (const xml of outputs) {
    for (const id of textStyleIds) {
      const m = xml.match(new RegExp(`<Style ss:ID="${id}">([\\s\\S]*?)</Style>`));
      assert.ok(m, `Missing style ${id}`);
      const body = m[1];
      assert.ok(body.includes('<NumberFormat ss:Format="@"/>'), `Style ${id} must include Text (@) NumberFormat`);
      const nfIdx = body.indexOf('<NumberFormat');
      for (const prevTag of ['<Alignment', '<Borders', '<Font', '<Interior']) {
        const idx = body.indexOf(prevTag);
        if (idx !== -1) {
          assert.ok(idx < nfIdx, `Style ${id}: ${prevTag} must appear before <NumberFormat>`);
        }
      }
    }
    for (const id of numericStyleIds) {
      const m = xml.match(new RegExp(`<Style ss:ID="${id}">([\\s\\S]*?)</Style>`));
      assert.ok(m, `Missing numeric style ${id}`);
      assert.ok(!m[1].includes('ss:Format="@"'), `Numeric style ${id} must not be forced to Text (@)`);
    }

    assert.ok(xml.includes('<Column ss:Width="96"/>'), 'Grid XML columns should be widened to 96pt');
    for (const gridStyle of ['GridActive', 'GridRisk', 'GridIdle']) {
      const m = xml.match(new RegExp(`<Style ss:ID="${gridStyle}">([\\s\\S]*?)</Style>`));
      assert.ok(m && m[1].includes('ss:WrapText="1"'), `${gridStyle} must enable ss:WrapText="1"`);
    }

    assert.ok(xml.includes('<Data ss:Type="String">.1</Data>'));
    assert.ok(xml.includes('<Data ss:Type="String">.10</Data>'));
    assert.ok(xml.includes('<Data ss:Type="String">00123</Data>'));
    assert.ok(xml.includes('<Data ss:Type="String">1-2</Data>'));
    assert.ok(xml.includes('<Data ss:Type="String">1E5</Data>'));
    assert.ok(xml.includes('<Data ss:Type="String">사무실-PC</Data>'));
    assert.ok(xml.includes('<Data ss:Type="String">Synology</Data>'));
    assert.ok(xml.includes('<Data ss:Type="String">&apos;=SUM(A1)</Data>'));
    assert.ok(xml.includes('<Data ss:Type="String">-</Data>'));
  }

  // Commercial Pro workbook must keep highRiskAlertCount numeric using RiskNumber
  const proXml = outputs[2];
  assert.ok(proXml.includes('ss:StyleID="RiskNumber"><Data ss:Type="Number">1</Data>'));
});

function parseCellXfNumFmtIds(stylesXml: string): number[] {
  const cellXfsMatch = stylesXml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/);
  assert.ok(cellXfsMatch, 'styles.xml must contain <cellXfs>');
  const ids: number[] = [];
  const xfRegex = /<xf\b[^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = xfRegex.exec(cellXfsMatch[1])) !== null) {
    const numFmt = m[0].match(/numFmtId="(\d+)"/);
    ids.push(numFmt ? Number(numFmt[1]) : -1);
  }
  return ids;
}

function parseSharedStrings(sharedStringsXml: string): string[] {
  const list: string[] = [];
  const siRegex = /<si>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = siRegex.exec(sharedStringsXml)) !== null) {
    const tMatch = m[1].match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/);
    const val = tMatch
      ? tMatch[1]
          .replace(/&apos;/g, "'")
          .replace(/&quot;/g, '"')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
      : '';
    list.push(val);
  }
  return list;
}

test('Community and Commercial .xlsx enforce Shared String (t="s") and Excel Text numFmtId="49" (@) on Grid IP and host cells', async () => {
  const cases = [
    { name: 'community', buf: await generateBasicGridXlsxBuffer(makeDataset(makeFreeLicense())), sheet: 'xl/worksheets/sheet1.xml' },
    { name: 'commercial-pro', buf: await generateMultiSheetXlsxBuffer(makeDataset(makeProLicense()), getDefaultReportConfig()), sheet: 'xl/worksheets/sheet2.xml' },
  ];

  for (const tc of cases) {
    const zip = await JSZip.loadAsync(tc.buf);
    const stylesXml = await zip.file('xl/styles.xml')!.async('string');
    const sheetXml = await zip.file(tc.sheet)!.async('string');
    const sharedXml = await zip.file('xl/sharedStrings.xml')!.async('string');

    const xfNumFmtIds = parseCellXfNumFmtIds(stylesXml);
    const sharedStrings = parseSharedStrings(sharedXml);

    // Verify ECMA-376 ignoredErrors suppresses green triangle warning for numeric text (e.g., 00123)
    assert.ok(
      sheetXml.includes('<ignoredErrors><ignoredError sqref="A3:P34" numberStoredAsText="1"/></ignoredErrors>'),
      `${tc.name}: grid worksheet must suppress numberStoredAsText warning`
    );
    assert.ok(
      sheetXml.indexOf('<ignoredErrors') < sheetXml.indexOf('</worksheet>'),
      `${tc.name}: <ignoredErrors> must appear before </worksheet>`
    );

    // Column defs for 16x16 grid must reference Text numFmtId=49
    const colStyleMatch = sheetXml.match(/<col\b[^>]*min="1"[^>]*max="16"[^>]*style="(\d+)"/);
    assert.ok(colStyleMatch, `${tc.name}: grid columns must carry Text style`);
    assert.equal(xfNumFmtIds[Number(colStyleMatch[1])], 49, `${tc.name}: grid column numFmtId must be 49 (@)`);

    // Every populated octet/host cell in row 3..34 must be t="s" with numFmtId=49
    const expectedLabels = new Map<string, boolean>([
      ['.1', false],
      ['.10', false],
      ['.254', false],
      ['00123', false],
      ['1-2', false],
      ['1E5', false],
      ['사무실-PC', false],
      ['Synology', false],
      ["'=SUM(A1)", false],
      ['-', false],
    ]);

    const cellRegex = /<c r="([A-P](?:[3-9]|[12]\d|3[0-4]))"([^>]*)><v>(\d+)<\/v><\/c>/g;
    let m: RegExpExecArray | null;
    let checked = 0;
    while ((m = cellRegex.exec(sheetXml)) !== null) {
      const attrs = m[2];
      const strIdx = Number(m[3]);
      assert.ok(attrs.includes('t="s"'), `${tc.name} cell ${m[1]} must be shared string t="s"`);
      const sMatch = attrs.match(/s="(\d+)"/);
      assert.ok(sMatch, `${tc.name} cell ${m[1]} must have explicit style`);
      assert.equal(xfNumFmtIds[Number(sMatch[1])], 49, `${tc.name} cell ${m[1]} must have numFmtId=49 (@)`);
      const val = sharedStrings[strIdx];
      if (expectedLabels.has(val)) {
        expectedLabels.set(val, true);
      }
      checked++;
    }
    assert.ok(checked >= 500, `${tc.name}: expected grid cells to be inspected (got ${checked})`);
    for (const [label, found] of expectedLabels.entries()) {
      assert.ok(found, `${tc.name}: expected text cell "${label}" in sharedStrings with Text format`);
    }

    // In Pro workbook, verify 3_Device_Inventory keeps IP/MAC/Hostname as Text (@) and latency numeric
    if (tc.name === 'commercial-pro') {
      const invXml = await zip.file('xl/worksheets/sheet3.xml')!.async('string');
      // Row 2 cell A2 is IP ('192.168.10.1') -> t="s" and numFmtId=49
      const ipMatch = invXml.match(/<c r="A2"([^>]*)><v>(\d+)<\/v><\/c>/);
      assert.ok(ipMatch && ipMatch[1].includes('t="s"'), 'Inventory IP cell must be t="s"');
      const ipStyle = ipMatch[1].match(/s="(\d+)"/);
      assert.ok(ipStyle && xfNumFmtIds[Number(ipStyle[1])] === 49, 'Inventory IP cell must have numFmtId=49 (@)');
      assert.equal(sharedStrings[Number(ipMatch[2])], '192.168.10.1');

      // Row 2 cell F2 is latency (3) -> numeric (no t="s")
      const latMatch = invXml.match(/<c r="F2"([^>]*)><v>3<\/v><\/c>/);
      assert.ok(latMatch && !latMatch[1].includes('t="s"'), 'Inventory latency cell must stay numeric');

      // 1_Summary vendorBreakdown row (row 13) keeps vendor/share/scope as Text (@) and Units numeric
      const sumXml = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
      const vNameMatch = sumXml.match(/<c r="A13"([^>]*)><v>(\d+)<\/v><\/c>/);
      assert.ok(vNameMatch && vNameMatch[1].includes('t="s"'), 'Summary vendor name must be t="s"');
      const vNameStyle = vNameMatch[1].match(/s="(\d+)"/);
      assert.ok(vNameStyle && xfNumFmtIds[Number(vNameStyle[1])] === 49, 'Summary vendor name must have numFmtId=49 (@)');

      const vShareMatch = sumXml.match(/<c r="C13"([^>]*)><v>(\d+)<\/v><\/c>/);
      assert.ok(vShareMatch && vShareMatch[1].includes('t="s"'), 'Summary vendor share must be t="s"');
      const vShareStyle = vShareMatch[1].match(/s="(\d+)"/);
      assert.ok(vShareStyle && xfNumFmtIds[Number(vShareStyle[1])] === 49, 'Summary vendor share must have numFmtId=49 (@)');

      // 4_Security_Audit columns keep IP/service/severity/threat/remediation as Text (@) and Port numeric
      const auditXml = await zip.file('xl/worksheets/sheet4.xml')!.async('string');
      const auditIpMatch = auditXml.match(/<c r="A2"([^>]*)><v>(\d+)<\/v><\/c>/);
      assert.ok(auditIpMatch && auditIpMatch[1].includes('t="s"'), 'Audit IP must be t="s"');
      const auditIpStyle = auditIpMatch[1].match(/s="(\d+)"/);
      assert.ok(auditIpStyle && xfNumFmtIds[Number(auditIpStyle[1])] === 49, 'Audit IP must have numFmtId=49 (@)');
      const auditPortMatch = auditXml.match(/<c r="B2"([^>]*)><v>445<\/v><\/c>/);
      assert.ok(auditPortMatch && !auditPortMatch[1].includes('t="s"'), 'Audit Port must stay numeric');

      // Grid host cells enable wrapText="1" in styles.xml
      assert.ok(stylesXml.includes('wrapText="1"'), 'Grid host cell styles must enable wrapText="1"');

      // Summary and Audit worksheets also suppress numberStoredAsText warning
      assert.ok(sumXml.includes('numberStoredAsText="1"'));
      assert.ok(auditXml.includes('numberStoredAsText="1"'));
    }
  }

  // Direct schema-order check when <drawing> is present
  const withDrawing = injectIgnoredErrorIntoWorksheetXml(
    '<worksheet><sheetData/><drawing r:id="rId1"/><extLst/></worksheet>',
    'A1:B2'
  );
  assert.ok(
    withDrawing.indexOf('<ignoredErrors') < withDrawing.indexOf('<drawing'),
    '<ignoredErrors> must be inserted before <drawing>'
  );
});
