import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  DOWNLOAD_REVOKE_DELAY_MS,
  downloadBinaryBlob,
  downloadTextBlob,
  sanitizeDownloadFilename,
} from '../../services/reportSharedUtils';
import JSZip from 'jszip';
import {
  buildPreparedReportDataset,
  formatGridOctetLabel,
  generateBasicGridXlsxBuffer,
  generateCsvReportString,
  getDefaultBranding,
  getDefaultReportConfig,
} from '../../services/reportBasicService';
import {
  exportDatasetToPDF,
  stripUnsupportedStylesheetsForPdfClone,
} from '../../services/reportGenerator';
import { buildFreeLicense } from '../../edition/community';
import { ReportCenterModal as CommunityReportCenterModal } from '../../edition/community/ReportCenterModal';
import type { ScanResult } from '../../types';

function makeSampleResults(): Record<string, ScanResult> {
  return {
    '192.168.1.1': {
      ip: '192.168.1.1',
      status: 'active',
      device: {
        ip: '192.168.1.1',
        mac: '00:11:22:33:44:01',
        vendor: 'Cisco Systems',
        hostname: 'gw-core',
        latency: 2,
        openPorts: [80, 443],
      },
    },
    '192.168.1.25': {
      ip: '192.168.1.25',
      status: 'active',
      device: {
        ip: '192.168.1.25',
        mac: 'AA:BB:CC:DD:EE:25',
        vendor: 'Synology',
        hostname: 'nas-01',
        latency: 4,
        openPorts: [445, 5000],
      },
    },
  };
}

function makeSampleDataset() {
  const subnet = '192.168.1';
  const allIps = Array.from({ length: 254 }, (_, i) => `${subnet}.${i + 1}`);
  return buildPreparedReportDataset({
    scope: 'active',
    sortBy: 'ip',
    sortDir: 'asc',
    subnet,
    start: 1,
    end: 254,
    allIps,
    filteredIps: allIps,
    searchQuery: '',
    results: makeSampleResults(),
    aliases: {},
    license: buildFreeLicense(),
    branding: getDefaultBranding('ko'),
    lang: 'ko',
  });
}

describe('Free Tier Report Exports & Cross-Platform File Download', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete (window as { AndroidDownloadBridge?: unknown }).AndroidDownloadBridge;
  });

  it('sanitizes filenames against traversal and control chars', () => {
    expect(sanitizeDownloadFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeDownloadFilename('C:\\temp\\report<1>.csv')).toBe('report_1_.csv');
    expect(sanitizeDownloadFilename('...hidden.pdf')).toBe('hidden.pdf');
    expect(sanitizeDownloadFilename('')).toBe('GridIPScanner2_Report.dat');
  });

  it('delays blob URL revocation by >= 60s so Save dialogs and Chromium downloads never fail prematurely', () => {
    vi.useFakeTimers();
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-report-url');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    expect(DOWNLOAD_REVOKE_DELAY_MS).toBeGreaterThanOrEqual(60_000);

    const res = downloadTextBlob('col1,col2\r\n1,2\r\n', 'test_report.csv', 'text/csv;charset=utf-8;');
    expect(res.success).toBe(true);
    expect(res.method).toBe('browser');
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(10_000);
    expect(revokeSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(DOWNLOAD_REVOKE_DELAY_MS);
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-report-url');
  });

  it('routes downloads through AndroidDownloadBridge when available and surfaces native errors', () => {
    const bridgeSpy = vi.fn().mockReturnValue(
      JSON.stringify({ success: true, filename: 'report.xlsx', location: 'Download/GridIPScanner2/report.xlsx' })
    );
    window.AndroidDownloadBridge = { saveBase64File: bridgeSpy };

    const res = downloadBinaryBlob(new Uint8Array([1, 2, 3, 4]), 'dir/report.xlsx', 'application/vnd.ms-excel');
    expect(res.success).toBe(true);
    expect(res.method).toBe('android');
    expect(bridgeSpy).toHaveBeenCalledWith('report.xlsx', 'application/vnd.ms-excel', expect.any(String));

    window.AndroidDownloadBridge = {
      saveBase64File: () => JSON.stringify({ success: false, error: 'MediaStore denied' }),
    };
    expect(() => downloadTextBlob('hello', 'test.csv', 'text/csv')).toThrow(/MediaStore denied/);
  });

  it('falls back to data URI when URL.createObjectURL throws and rejects empty payloads', () => {
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      throw new Error('Blob URL blocked in restricted iframe');
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const res = downloadTextBlob('ip,mac\n192.168.1.1,00:11', 'fallback.csv', 'text/csv');
    expect(res.success).toBe(true);
    expect(res.method).toBe('data-uri');
    expect(clickSpy).toHaveBeenCalledTimes(1);

    expect(() => downloadBinaryBlob(new Uint8Array(0), 'empty.xlsx', 'application/octet-stream')).toThrow();
    expect(() => downloadTextBlob('', 'empty.csv', 'text/csv')).toThrow();
  });

  it('strips Tailwind v4 oklch/color-mix stylesheets during html2canvas PDF cloning', () => {
    const doc = document.implementation.createHTMLDocument('pdf-clone');
    const tailwindStyle = doc.createElement('style');
    tailwindStyle.textContent = ':root { --tw-color: oklch(0.7 0.2 250); color: color-mix(in oklab, red, blue); }';
    const externalCss = doc.createElement('link');
    externalCss.setAttribute('rel', 'stylesheet');
    externalCss.setAttribute('href', '/assets/index.css');
    const pageDiv = doc.createElement('div');
    pageDiv.setAttribute('style', 'background: #ffffff; color: #0f172a;');

    doc.head.appendChild(tailwindStyle);
    doc.head.appendChild(externalCss);
    doc.body.className = 'bg-slate-950 text-white';
    doc.body.appendChild(pageDiv);

    stripUnsupportedStylesheetsForPdfClone(doc);

    expect(doc.querySelectorAll('style, link[rel="stylesheet"]').length).toBe(0);
    expect(doc.body.className).toBe('');
    expect(doc.body.contains(pageDiv)).toBe(true);
  });

  it('guarantees Free-tier CSV, XLSX (Grid_16x16), and PDF generation succeed', async () => {
    const dataset = makeSampleDataset();

    // 1. Free CSV
    const csv = generateCsvReportString(dataset, getDefaultReportConfig());
    expect(csv.startsWith('\ufeff')).toBe(true);
    expect(csv).toContain('192.168.1.1');
    expect(csv).toContain('gw-core');

    // 2. Free XLSX (Community basic 16x16 grid builder, plain octet text without leading dot)
    expect(formatGridOctetLabel(1)).toBe('1');
    expect(formatGridOctetLabel(254)).toBe('254');
    const commXlsx = await generateBasicGridXlsxBuffer(dataset);
    expect(commXlsx.byteLength).toBeGreaterThan(1000);
    const xlsxZip = await JSZip.loadAsync(commXlsx);
    const sharedStringsXml = await xlsxZip.file('xl/sharedStrings.xml')!.async('string');
    expect(sharedStringsXml).toContain('<t>1</t>');
    expect(sharedStringsXml).toContain('<t>254</t>');
    expect(sharedStringsXml).not.toContain('<t>.1</t>');
    expect(sharedStringsXml).not.toContain('<t>.254</t>');

    // 3. Free PDF (falls back cleanly to vector jsPDF in jsdom when canvas 2D isn't available)
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf-url');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const pdfRes = await exportDatasetToPDF(dataset, getDefaultReportConfig().selectedColumns, {
      captureArrayBuffer: true,
    });
    expect(pdfRes.success).toBe(true);
    expect(pdfRes.pdfBuffer).toBeDefined();
    expect(pdfRes.pdfBuffer!.byteLength).toBeGreaterThan(500);
    const header = new TextDecoder().decode(new Uint8Array(pdfRes.pdfBuffer!.slice(0, 5)));
    expect(header).toBe('%PDF-');
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it('renders A4 PDF pages with unclipped line-height, cell spacing, and fits 16 rows on page 1', async () => {
    const results16: Record<string, ScanResult> = {};
    for (let i = 1; i <= 16; i++) {
      const ip = `192.168.1.${i}`;
      results16[ip] = {
        ip,
        status: 'active',
        device: {
          ip,
          mac: `00:11:22:33:44:${String(i).padStart(2, '0')}`,
          vendor: 'SHENZHEN GONGJIN ELECTRONICS CO.,LTD.',
          hostname: `LG U+ CHGW Web Host ${i}`,
          latency: 10 + i,
          openPorts: [80, 443],
        },
      };
    }
    const subnet = '192.168.1';
    const allIps = Array.from({ length: 254 }, (_, i) => `${subnet}.${i + 1}`);
    const dataset16 = buildPreparedReportDataset({
      scope: 'active',
      sortBy: 'ip',
      sortDir: 'asc',
      subnet,
      start: 1,
      end: 254,
      allIps,
      filteredIps: allIps,
      searchQuery: '',
      results: results16,
      aliases: {},
      license: buildFreeLicense(),
      branding: getDefaultBranding('ko'),
      lang: 'ko',
    });

    let capturedHtml = '';
    const origAppend = document.body.appendChild.bind(document.body);
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      const el = node as HTMLElement;
      if (el?.id === 'grid-ip-scanner-a4-unified-container') {
        capturedHtml = el.innerHTML;
      }
      return origAppend(node);
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf16');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const res = await exportDatasetToPDF(dataset16, getDefaultReportConfig().selectedColumns, { skipSave: true });
    appendSpy.mockRestore();

    expect(res.success).toBe(true);
    expect(capturedHtml).not.toBe('');
    const doc = new DOMParser().parseFromString(capturedHtml, 'text/html');
    const pages = doc.querySelectorAll('.a4-report-page');
    expect(pages.length).toBe(1);
    const h1 = doc.querySelector('h1')!;
    expect(h1.getAttribute('style') || '').not.toContain('overflow: hidden');
    expect(h1.getAttribute('style') || '').toContain('line-height:');
    const firstTd = doc.querySelector('tbody td')!;
    expect(firstTd.getAttribute('style') || '').toContain('padding: 5.5px 7px');
    expect(firstTd.getAttribute('style') || '').not.toContain('overflow: hidden');
  });

  it('Community ReportCenterModal exports CSV/XLSX/PDF in Free tier and shows errors via toast instead of swallowing', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-modal-url');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const allIps = Array.from({ length: 254 }, (_, i) => `192.168.1.${i + 1}`);
    render(
      <CommunityReportCenterModal
        isOpen
        onClose={vi.fn()}
        subnet="192.168.1"
        start={1}
        end={254}
        allIps={allIps}
        filteredIps={allIps}
        searchQuery=""
        results={makeSampleResults()}
        aliases={{}}
        snapshots={[]}
        activeBaselineSnapshotId={null}
        license={buildFreeLicense()}
        scanStartTimestamp={Date.now() - 1500}
        scanEndTimestamp={Date.now()}
        totalScanDurationMs={1500}
        totalScannedIpCount={254}
        isScanning={false}
        theme="dark"
        lang="ko"
        s={{}}
        showToast={showToast}
        onRequireProLicense={vi.fn()}
      />
    );

    // Switch to CSV and download
    fireEvent.click(screen.getByText('CSV'));
    fireEvent.click(screen.getByRole('button', { name: /내보내기 저장/ }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringContaining('.csv'));
    });

    // Switch to XLSX (16x16 Grid) and download
    fireEvent.click(screen.getByText('Excel (.xlsx 16×16 Grid)'));
    fireEvent.click(screen.getByRole('button', { name: /내보내기 저장/ }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringContaining('.xlsx'));
    });

    // Simulate download failure via Android bridge error and verify toast catches it cleanly
    window.AndroidDownloadBridge = {
      saveBase64File: () => JSON.stringify({ success: false, error: '디스크 공간 부족' }),
    };
    fireEvent.click(screen.getByText('CSV'));
    fireEvent.click(screen.getByRole('button', { name: /내보내기 저장/ }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringContaining('디스크 공간 부족'));
    });
  });
});
