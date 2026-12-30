import { ReportColumnKey } from '../types';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import {
  PreparedReportDataset,
  DEFAULT_SELECTED_COLUMNS,
  getColumnHeader,
  getColumnValue,
  formatTimestampLocal,
  buildReportFilename,
  sanitizeImageDataUrl,
  sanitizeHexColor,
  formatDatasetCidr,
} from './reportBasicService';

import { downloadBinaryBlob, escapeHtml } from './reportSharedUtils';

export interface AuditReportExportResult {
  success: boolean;
  filename: string;
  pageCount?: number;
  pdfBuffer?: ArrayBuffer;
  renderMode?: 'html2canvas' | 'vector-fallback';
  error?: string;
}

function toPdfAsciiSafe(raw: unknown, fallback = '-'): string {
  const s = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s || fallback;
}

function resolveHtml2CanvasFn(): typeof html2canvas {
  const candidate = html2canvas as unknown as { default?: typeof html2canvas };
  return typeof html2canvas === 'function' ? html2canvas : candidate?.default || html2canvas;
}

export function stripUnsupportedStylesheetsForPdfClone(clonedDoc: Document): void {
  try {
    const styleNodes = clonedDoc.querySelectorAll('style, link[rel="stylesheet"]');
    styleNodes.forEach((node) => {
      const keepAttr = (node as HTMLElement).getAttribute?.('data-report-keep');
      if (!keepAttr && node.parentNode) {
        node.parentNode.removeChild(node);
      }
    });
    if (clonedDoc.documentElement) {
      clonedDoc.documentElement.className = '';
      clonedDoc.documentElement.style.cssText = 'background:#ffffff;color:#0f172a;margin:0;padding:0;';
    }
    if (clonedDoc.body) {
      clonedDoc.body.className = '';
      clonedDoc.body.style.cssText = 'background:#ffffff;color:#0f172a;margin:0;padding:0;';
    }
  } catch {
    // ignore stylesheet cleanup issues in clone
  }
}

function buildVectorFallbackPdf(
  dataset: PreparedReportDataset,
  filename: string,
  options?: { captureArrayBuffer?: boolean; skipSave?: boolean }
): AuditReportExportResult {
  const durationSec = (dataset.kpis.totalScanDurationMs / 1000).toFixed(2);
  const startLabel = formatTimestampLocal(dataset.kpis.scanStartTimestamp);
  const endLabelAscii =
    dataset.kpis.isScanning && !dataset.kpis.scanEndTimestamp
      ? 'In Progress'
      : formatTimestampLocal(dataset.kpis.scanEndTimestamp);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const rowsPerFirstPage = 32;
  const rowsPerNextPage = 38;

  const drawHeader = (pageIdx: number, totalPages: number) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 26, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('GRID IP SCANNER2 - NETWORK SCAN REPORT', 14, 11);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(203, 213, 225);
    doc.text(
      `Subnet: ${toPdfAsciiSafe(formatDatasetCidr(dataset))} | Scope: ${toPdfAsciiSafe(dataset.scope.toUpperCase())} | Range: ${toPdfAsciiSafe(dataset.subnet)}.${dataset.start}~.${dataset.end}`,
      14,
      17
    );
    doc.text(
      `Scanned: ${dataset.kpis.totalScannedIpCount} | Active: ${dataset.kpis.activeDeviceCount}/${dataset.kpis.totalDeviceCount} | Risk Alerts: ${dataset.kpis.highRiskAlertCount} | Duration: ${durationSec}s`,
      14,
      22
    );
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    doc.text(`Page ${pageIdx} / ${totalPages}`, 180, 290);
  };

  const rows = dataset.rows;
  const remainingCount = Math.max(0, rows.length - rowsPerFirstPage);
  const extraPages = remainingCount > 0 ? Math.ceil(remainingCount / rowsPerNextPage) : 0;
  const totalPages = 1 + extraPages;

  drawHeader(1, totalPages);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(8.5);
  doc.text(`Start: ${startLabel} | End: ${endLabelAscii} | Generated: ${dataset.generatedDateStr} ${dataset.generatedTimeStr}`, 14, 33);

  doc.setFillColor(241, 245, 249);
  doc.rect(12, 37, 186, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('IP ADDRESS', 14, 42);
  doc.text('STATUS', 48, 42);
  doc.text('MAC', 66, 42);
  doc.text('HOSTNAME / VENDOR', 102, 42);
  doc.text('RTT', 154, 42);
  doc.text('PORTS', 168, 42);

  const renderRowLine = (row: PreparedReportDataset['rows'][number], y: number) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    const label = toPdfAsciiSafe(row.hostname && row.hostname !== '-' ? row.hostname : row.vendor, '-').slice(0, 26);
    const mac = toPdfAsciiSafe(row.mac, '-').slice(0, 18);
    const rtt = row.latency !== null ? `${row.latency}ms` : '-';
    const ports = row.openPorts.length > 0 ? row.openPorts.slice(0, 5).join(',') : '-';
    doc.text(toPdfAsciiSafe(row.ip), 14, y);
    doc.text(toPdfAsciiSafe(row.status.toUpperCase()), 48, y);
    doc.text(mac, 66, y);
    doc.text(label, 102, y);
    doc.text(rtt, 154, y);
    doc.text(ports.slice(0, 18), 168, y);
  };

  let y = 49;
  rows.slice(0, rowsPerFirstPage).forEach((row) => {
    renderRowLine(row, y);
    y += 6.8;
  });

  if (rows.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No device rows matched the selected report scope.', 14, 50);
  }

  for (let p = 0; p < extraPages; p++) {
    doc.addPage('a4', 'portrait');
    drawHeader(p + 2, totalPages);
    doc.setFillColor(241, 245, 249);
    doc.rect(12, 31, 186, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text('IP ADDRESS', 14, 36);
    doc.text('STATUS', 48, 36);
    doc.text('MAC', 66, 36);
    doc.text('HOSTNAME / VENDOR', 102, 36);
    doc.text('RTT', 154, 36);
    doc.text('PORTS', 168, 36);

    let subY = 43;
    const startIdx = rowsPerFirstPage + p * rowsPerNextPage;
    rows.slice(startIdx, startIdx + rowsPerNextPage).forEach((row) => {
      renderRowLine(row, subY);
      subY += 6.2;
    });
  }

  const pdfBuffer = doc.output('arraybuffer');
  if (!options?.skipSave) {
    downloadBinaryBlob(pdfBuffer, filename, 'application/pdf');
  }
  return {
    success: true,
    filename,
    pageCount: totalPages,
    pdfBuffer: options?.captureArrayBuffer ? pdfBuffer : undefined,
    renderMode: 'vector-fallback',
  };
}

async function renderPageToCanvasWithRetry(pageEl: HTMLElement): Promise<HTMLCanvasElement> {
  const h2c = resolveHtml2CanvasFn();
  const baseOpts = {
    useCORS: true,
    logging: false,
    backgroundColor: '#ffffff',
    width: 794,
    height: 1123,
    windowWidth: 794,
    windowHeight: 1123,
    scrollX: 0,
    scrollY: 0,
    x: 0,
    y: 0,
    onclone: stripUnsupportedStylesheetsForPdfClone,
  };

  try {
    return await h2c(pageEl, { ...baseOpts, scale: 2 });
  } catch {
    return await h2c(pageEl, { ...baseOpts, scale: 1 });
  }
}

/**
 * Helper to render multi-page A4 HTML containers into jsPDF with exact 210mm x 297mm pages
 * Zero text slicing, zero row cutting, pixel-perfect margins!
 */
async function renderA4PagesToPdf(
  container: HTMLElement,
  dataset: PreparedReportDataset,
  filename: string,
  options?: { captureArrayBuffer?: boolean; skipSave?: boolean }
): Promise<AuditReportExportResult> {
  document.body.appendChild(container);

  try {
    const pageElements = Array.from(container.querySelectorAll<HTMLElement>('.a4-report-page'));
    if (pageElements.length === 0) {
      throw new Error('No printable A4 pages generated.');
    }

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    for (let i = 0; i < pageElements.length; i++) {
      const pageEl = pageElements[i];
      const canvas = await renderPageToCanvasWithRetry(pageEl);
      const imgData = canvas.toDataURL('image/png');
      if (!imgData || !imgData.startsWith('data:image/png')) {
        throw new Error('Canvas rendered empty image payload.');
      }

      if (i > 0) {
        pdf.addPage('a4', 'portrait');
      }

      // Map 1:1 onto exact A4 portrait dimensions: 210mm x 297mm
      pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
    }

    const outBuffer = pdf.output('arraybuffer');
    if (!options?.skipSave) {
      downloadBinaryBlob(outBuffer, filename, 'application/pdf');
    }
    return {
      success: true,
      filename,
      pageCount: pageElements.length,
      pdfBuffer: options?.captureArrayBuffer ? outBuffer : undefined,
      renderMode: 'html2canvas',
    };
  } catch (err: any) {
    console.warn('[PDF Export] html2canvas render unavailable; switching to vector jsPDF fallback:', err);
    try {
      return buildVectorFallbackPdf(dataset, filename, options);
    } catch (fallbackErr: any) {
      console.error('[PDF Export] Both A4 HTML and vector fallback failed:', fallbackErr);
      return { success: false, filename, error: fallbackErr?.message || err?.message || String(err) };
    }
  } finally {
    if (document.body.contains(container)) {
      document.body.removeChild(container);
    }
  }
}

/**
 * Unified Report Center PDF Exporter
 * Honors white-label branding, logo, top executive KPI stats, dynamic columns,
 * security alerts, and snapshot diff breakdown on clean 210mm x 297mm A4 pages.
 */
export async function exportDatasetToPDF(
  dataset: PreparedReportDataset,
  selectedColumns: ReportColumnKey[] = DEFAULT_SELECTED_COLUMNS,
  options?: { filename?: string; captureArrayBuffer?: boolean; skipSave?: boolean }
): Promise<AuditReportExportResult> {
  const isKo = dataset.lang === 'ko';
  const cols = selectedColumns.length > 0 ? selectedColumns : DEFAULT_SELECTED_COLUMNS;
  const filename = options?.filename || buildReportFilename(dataset, 'pdf');
  const accent = sanitizeHexColor(dataset.branding.accentColor, '#0284c7');
  // Pure ASCII jsPDF fallback when browser DOM is unavailable
  if (typeof document === 'undefined') {
    return buildVectorFallbackPdf(dataset, filename, options);
  }

  const isSummaryScope = dataset.scope === 'summary';
  const hasAlertsBanner = dataset.highRiskAlerts.length > 0 && (dataset.scope === 'audit' || dataset.highRiskAlerts.length > 0);
  const hasDiffBanner = Boolean(dataset.diffAnalysis);

  const fallbackPage1MaxRows = isSummaryScope
    ? 0
    : hasAlertsBanner && hasDiffBanner
    ? 11
    : hasAlertsBanner || hasDiffBanner
    ? 15
    : 22;
  const fallbackSubPageMaxRows = 28;

  const durationSec = (dataset.kpis.totalScanDurationMs / 1000).toFixed(2);
  const startLabel = formatTimestampLocal(dataset.kpis.scanStartTimestamp);
  const endLabel =
    dataset.kpis.isScanning && !dataset.kpis.scanEndTimestamp
      ? isKo
        ? '진행 중'
        : 'In Progress'
      : formatTimestampLocal(dataset.kpis.scanEndTimestamp);

  const pageFontFamily =
    "-apple-system, BlinkMacSystemFont, 'Malgun Gothic', '맑은 고딕', 'Segoe UI', Roboto, sans-serif";
  const pageContainerStyle = `width: 794px; height: 1123px; min-height: 1123px; max-height: 1123px; padding: 34px 36px 28px 36px; box-sizing: border-box; background: #ffffff; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; font-family: ${pageFontFamily}; color: #0f172a; line-height: 1.45;`;

  const renderPageHeader = (continued = false) => `
    <div style="box-sizing: border-box; border-bottom: 2px solid ${escapeHtml(accent)}; padding-bottom: 12px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; gap: 14px;">
      <div style="box-sizing: border-box; display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1;">
        ${
          sanitizeImageDataUrl(dataset.branding.logoDataUrl)
            ? `<img src="${escapeHtml(sanitizeImageDataUrl(dataset.branding.logoDataUrl))}" alt="Logo" style="max-height: 44px; max-width: 110px; object-fit: contain; border-radius: 4px; flex-shrink: 0;" />`
            : ''
        }
        <div style="box-sizing: border-box; min-width: 0; flex: 1;">
          <div style="box-sizing: border-box; margin-bottom: 4px; line-height: 1.4;">
            <span style="display: inline-block; box-sizing: border-box; background: ${escapeHtml(accent)}; color: #ffffff; font-size: 8.5px; line-height: 1.35; font-weight: 800; padding: 3px 7px; border-radius: 3px; letter-spacing: 0.4px; vertical-align: middle; margin-right: 6px;">${escapeHtml(dataset.branding.classificationLabel || 'CONFIDENTIAL')}</span>
            <span style="display: inline-block; font-size: 10px; line-height: 1.35; font-weight: 700; color: #475569; vertical-align: middle;">${escapeHtml(dataset.branding.organizationName)}</span>
          </div>
          <h1 style="box-sizing: border-box; margin: 0; padding: 2px 0 3px 0; font-size: ${continued ? '15px' : '18px'}; line-height: 1.38; font-weight: 900; color: #0f172a; letter-spacing: -0.3px; max-width: 480px; word-break: keep-all;">
            ${escapeHtml(dataset.branding.reportTitle)}${continued ? (isKo ? ' (이어짐)' : ' (Continued)') : ''}
          </h1>
          ${
            !continued && dataset.branding.reportSubtitle
              ? `<p style="box-sizing: border-box; margin: 3px 0 0; font-size: 9.5px; line-height: 1.4; color: #64748b; font-weight: 600;">${escapeHtml(dataset.branding.reportSubtitle)}</p>`
              : ''
          }
        </div>
      </div>
      <div style="box-sizing: border-box; text-align: right; flex-shrink: 0; line-height: 1.45;">
        <div style="font-size: 9.5px; font-weight: 800; color: ${escapeHtml(accent)}; line-height: 1.4;">${escapeHtml(dataset.scopeLabel)}</div>
        <div style="font-size: 9px; color: #475569; margin-top: 2px; font-family: monospace; line-height: 1.4;">${escapeHtml(formatDatasetCidr(dataset))} &bull; ${escapeHtml(dataset.generatedDateStr)} ${escapeHtml(dataset.generatedTimeStr)}</div>
        <div style="font-size: 8.5px; color: #64748b; margin-top: 2px; line-height: 1.4;">${isKo ? '담당:' : 'Auditor:'} ${escapeHtml(dataset.branding.auditorName)}</div>
      </div>
    </div>
  `;

  const renderPageFooter = (pageNum: number, pageCount: number) => `
    <div style="box-sizing: border-box; margin-top: auto; padding-top: 10px; border-top: 1px solid #cbd5e1; font-size: 8.5px; line-height: 1.4; color: #64748b; display: flex; justify-content: space-between; align-items: center;">
      <div>${escapeHtml(dataset.branding.footerNote)}</div>
      <div style="font-family: monospace; font-weight: 800; color: #0f172a;">${isKo ? '페이지' : 'Page'} ${pageNum} / ${pageCount}</div>
    </div>
  `;

  const getColumnCellStyle = (c: ReportColumnKey): string => {
    switch (c) {
      case 'ip':
        return 'white-space: nowrap; width: 1%;';
      case 'status':
      case 'latency':
      case 'riskLevel':
      case 'nameSource':
        return 'white-space: nowrap; width: 1%;';
      case 'mac':
        return 'white-space: nowrap; width: 1%; letter-spacing: -0.2px;';
      case 'vendor':
      case 'hostname':
        return 'white-space: normal; word-break: break-word; overflow-wrap: anywhere; max-width: 145px;';
      case 'openPorts':
      case 'aliasNotes':
      case 'deviceType':
      case 'os':
      case 'switchPort':
        return 'white-space: normal; word-break: break-word; overflow-wrap: anywhere; max-width: 96px;';
      default:
        return 'white-space: normal; word-break: break-word;';
    }
  };

  const renderTableHeadHtml = () => `
    <thead>
      <tr style="background: #f1f5f9; color: #334155; border-top: 1px solid #cbd5e1; border-bottom: 1.5px solid #cbd5e1;">
        ${cols
          .map(
            (c) =>
              `<th style="box-sizing: border-box; padding: 6px 7px; line-height: 1.4; text-align: left; font-weight: 800; white-space: nowrap; vertical-align: middle;">${escapeHtml(getColumnHeader(c, dataset.lang))}</th>`
          )
          .join('')}
        ${dataset.diffAnalysis ? '<th style="box-sizing: border-box; padding: 6px 7px; line-height: 1.4; text-align: center; font-weight: 800; white-space: nowrap; vertical-align: middle;">DIFF</th>' : ''}
      </tr>
    </thead>
  `;

  const renderTableRowHtml = (row: PreparedReportDataset['rows'][number], idx: number) => {
    const isRisk = row.riskLevel === 'CRITICAL' || row.riskLevel === 'HIGH';
    const rowBg = isRisk ? '#fff1f2' : idx % 2 === 1 ? '#f8fafc' : '#ffffff';
    return `<tr style="background: ${rowBg}; border-bottom: 1px solid #e2e8f0;">
      ${cols
        .map((c) => {
          const val = getColumnValue(row, c, dataset.lang);
          const isMono = c === 'ip' || c === 'mac' || c === 'latency' || c === 'openPorts';
          const color =
            c === 'ip'
              ? '#0284c7'
              : c === 'mac'
              ? '#059669'
              : c === 'riskLevel' && isRisk
              ? '#be123c'
              : '#1e293b';
          return `<td style="box-sizing: border-box; padding: 5.5px 7px; line-height: 1.45; vertical-align: middle; ${isMono ? 'font-family: monospace;' : ''} color: ${color}; font-weight: ${
            c === 'ip' || (c === 'riskLevel' && isRisk) ? '800' : '500'
          }; ${getColumnCellStyle(c)}">${escapeHtml(val)}</td>`;
        })
        .join('')}
      ${
        dataset.diffAnalysis
          ? `<td style="box-sizing: border-box; padding: 5.5px 7px; line-height: 1.45; vertical-align: middle; text-align: center; font-family: monospace; font-weight: 800; white-space: nowrap; color: ${
              row.diffStatus === 'new'
                ? '#059669'
                : row.diffStatus === 'offline'
                ? '#e11d48'
                : row.diffStatus === 'changed'
                ? '#d97706'
                : '#64748b'
            };">${escapeHtml(row.diffStatus ? row.diffStatus.toUpperCase() : '-')}</td>`
          : ''
      }
    </tr>`;
  };

  const renderInventoryTable = (rowsToRender: typeof dataset.rows) => `
    <table style="box-sizing: border-box; width: 100%; border-collapse: collapse; font-size: 8px; line-height: 1.45; table-layout: auto;">
      ${renderTableHeadHtml()}
      <tbody>
        ${rowsToRender.map((row, idx) => renderTableRowHtml(row, idx)).join('')}
      </tbody>
    </table>
  `;

  const renderPage1TopSections = () => `
    ${renderPageHeader(false)}

    <!-- Executive Top Summary Strip -->
    <div style="box-sizing: border-box; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 7px; padding: 11px 12px; margin-bottom: 13px;">
      <div style="box-sizing: border-box; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 9px; margin-bottom: 9px;">
        <div style="box-sizing: border-box; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 5px; padding: 8px 10px;">
          <div style="font-size: 8.5px; line-height: 1.35; font-weight: 800; color: #64748b;">${isKo ? '총 스캔 IP 수' : 'Total Scanned IPs'}</div>
          <div style="font-size: 16px; line-height: 1.32; font-weight: 900; font-family: monospace; color: #0f172a; margin-top: 3px; padding-bottom: 1px;">${dataset.kpis.totalScannedIpCount} <span style="font-size: 9px; color: #64748b;">IP</span></div>
        </div>
        <div style="box-sizing: border-box; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 5px; padding: 8px 10px;">
          <div style="font-size: 8.5px; line-height: 1.35; font-weight: 800; color: #64748b;">${isKo ? '활성 / 전체 단말' : 'Active / Total'}</div>
          <div style="font-size: 16px; line-height: 1.32; font-weight: 900; font-family: monospace; color: #059669; margin-top: 3px; padding-bottom: 1px;">${dataset.kpis.activeDeviceCount} <span style="font-size: 10px; color: #94a3b8;">/ ${dataset.kpis.totalDeviceCount}</span></div>
        </div>
        <div style="box-sizing: border-box; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 5px; padding: 8px 10px;">
          <div style="font-size: 8.5px; line-height: 1.35; font-weight: 800; color: #64748b;">${isKo ? '총 스캔 소요 시간' : 'Scan Duration'}</div>
          <div style="font-size: 16px; line-height: 1.32; font-weight: 900; font-family: monospace; color: ${escapeHtml(accent)}; margin-top: 3px; padding-bottom: 1px;">${durationSec}s</div>
        </div>
        <div style="box-sizing: border-box; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 5px; padding: 8px 10px;">
          <div style="font-size: 8.5px; line-height: 1.35; font-weight: 800; color: #64748b;">${isKo ? '보안 주의 포트' : 'Risk Alerts'}</div>
          <div style="font-size: 16px; line-height: 1.32; font-weight: 900; font-family: monospace; color: ${dataset.kpis.highRiskAlertCount > 0 ? '#e11d48' : '#059669'}; margin-top: 3px; padding-bottom: 1px;">${dataset.kpis.highRiskAlertCount}</div>
        </div>
      </div>
      <div style="box-sizing: border-box; display: flex; justify-content: space-between; font-size: 9px; line-height: 1.4; color: #475569; font-family: monospace; border-top: 1px solid #e2e8f0; padding-top: 7px;">
        <span><b>${isKo ? '시작:' : 'Start:'}</b> ${escapeHtml(startLabel)}</span>
        <span><b>${isKo ? '종료:' : 'End:'}</b> ${escapeHtml(endLabel)}</span>
        <span><b>${isKo ? '대역:' : 'Range:'}</b> ${escapeHtml(dataset.subnet)}.${dataset.start}~.${dataset.end}</span>
      </div>
    </div>

    ${
      dataset.diffAnalysis
        ? `<div style="box-sizing: border-box; background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 6px; padding: 9px 12px; margin-bottom: 11px; display: flex; justify-content: space-between; align-items: center; line-height: 1.4;">
            <div style="font-size: 9.5px; font-weight: 800; color: #3730a3;">
              ${isKo ? '스냅샷 변화 비교' : 'Snapshot Diff'}: ${escapeHtml(dataset.diffAnalysis.baselineName)}
            </div>
            <div style="font-family: monospace; font-size: 9.5px; font-weight: 800; color: #1e1b4b;">
              +NEW ${dataset.diffAnalysis.summary.newCount} &bull; -OFF ${dataset.diffAnalysis.summary.offlineCount} &bull; !CHG ${dataset.diffAnalysis.summary.changedCount} &bull; =SAME ${dataset.diffAnalysis.summary.sameCount}
            </div>
          </div>`
        : ''
    }

    ${
      hasAlertsBanner
        ? `<div style="box-sizing: border-box; background: #fff1f2; border: 1px solid #fecdd3; border-radius: 6px; padding: 9px 11px; margin-bottom: 11px;">
            <div style="font-size: 9.5px; line-height: 1.4; font-weight: 900; color: #be123c; margin-bottom: 4px;">
              ${isKo ? `보안 주의 포트 개방 알림 (${dataset.highRiskAlerts.length}건)` : `High-Risk Port Alerts (${dataset.highRiskAlerts.length})`}
            </div>
            <div style="font-size: 8.5px; color: #881337; line-height: 1.5;">
              ${dataset.highRiskAlerts
                .slice(0, 3)
                .map((h) => `&bull; <b style="font-family:monospace;">${escapeHtml(h.ip)}:${h.port}</b> (${escapeHtml(h.severity)}) — ${escapeHtml(h.remediation)}`)
                .join('<br/>')}
              ${dataset.highRiskAlerts.length > 3 ? `<div style="font-weight:700;margin-top:3px;">... +${dataset.highRiskAlerts.length - 3}</div>` : ''}
            </div>
          </div>`
        : ''
    }

    ${
      dataset.categoryBreakdown.length > 0
        ? `<div style="box-sizing: border-box; margin-bottom: 13px;">
            <div style="font-size: 9.5px; line-height: 1.4; font-weight: 800; color: #334155; margin-bottom: 6px;">${isKo ? '세분화된 장비 분류 현황' : 'Equipment Category Breakdown'}</div>
            <div style="box-sizing: border-box; display: flex; flex-wrap: wrap; gap: 6px;">
              ${dataset.categoryBreakdown
                .map(
                  (c) => `<span style="display: inline-block; box-sizing: border-box; padding: 4px 8px; line-height: 1.4; border: 1px solid #cbd5e1; border-radius: 4px; background: #f8fafc; font-size: 8.5px; font-weight: 700; color: #0f172a; vertical-align: middle;">
                    <span style="vertical-align: middle;">${escapeHtml(c.label)}</span>
                    <span style="font-family: monospace; color: ${escapeHtml(accent)}; margin-left: 4px; vertical-align: middle;">${c.count} (${escapeHtml(c.sharePct)}%)</span>
                  </span>`
                )
                .join('')}
            </div>
          </div>`
        : ''
    }
  `;

  const renderInventoryHeading = () => `
    <div style="box-sizing: border-box; font-size: 10px; line-height: 1.4; font-weight: 800; color: #0f172a; margin-bottom: 7px; display: flex; justify-content: space-between; align-items: center;">
      <span>${isKo ? '장비 인벤토리 상세' : 'Device Inventory'} (${dataset.rows.length})</span>
      <span style="font-size: 8.5px; color: #64748b; font-family: monospace;">${cols.length} Columns</span>
    </div>
  `;

  // Dynamically pack rows based on actual rendered DOM height when running in a browser layout engine
  let paginatedChunks: Array<typeof dataset.rows> = [];
  if (isSummaryScope || dataset.rows.length === 0) {
    paginatedChunks = [[]];
  } else {
    const measureHost = document.createElement('div');
    measureHost.style.position = 'fixed';
    measureHost.style.top = '-99999px';
    measureHost.style.left = '0';
    measureHost.style.width = '794px';
    measureHost.style.visibility = 'hidden';
    measureHost.style.pointerEvents = 'none';
    measureHost.innerHTML = `
      <div style="${pageContainerStyle}">
        <div id="__pdf_m_p1_top">${renderPage1TopSections()}${renderInventoryHeading()}</div>
        <div id="__pdf_m_sub_hdr">${renderPageHeader(true)}</div>
        <table style="box-sizing: border-box; width: 100%; border-collapse: collapse; font-size: 8px; line-height: 1.45; table-layout: auto;">
          ${renderTableHeadHtml()}
          <tbody id="__pdf_m_tbody">
            ${dataset.rows.map((row, idx) => renderTableRowHtml(row, idx)).join('')}
          </tbody>
        </table>
        <div id="__pdf_m_ftr">${renderPageFooter(1, 1)}</div>
      </div>
    `;
    try {
      document.body.appendChild(measureHost);
      const p1TopEl = measureHost.querySelector('#__pdf_m_p1_top') as HTMLElement | null;
      const subHdrEl = measureHost.querySelector('#__pdf_m_sub_hdr') as HTMLElement | null;
      const theadEl = measureHost.querySelector('thead') as HTMLElement | null;
      const ftrEl = measureHost.querySelector('#__pdf_m_ftr') as HTMLElement | null;
      const trEls = Array.from(measureHost.querySelectorAll('#__pdf_m_tbody tr')) as HTMLElement[];

      const p1TopH = p1TopEl?.getBoundingClientRect().height || 0;
      const subHdrH = subHdrEl?.getBoundingClientRect().height || 0;
      const theadH = theadEl?.getBoundingClientRect().height || 0;
      const ftrH = ftrEl?.getBoundingClientRect().height || 0;
      const rowHeights = trEls.map((tr) => tr.getBoundingClientRect().height || 0);
      const hasValidLayoutMetrics =
        p1TopH > 0 && theadH > 0 && rowHeights.length === dataset.rows.length && rowHeights[0] > 0;

      if (hasValidLayoutMetrics) {
        // 1123px A4 height minus 62px top/bottom page padding minus 20px breathing safety margin
        const usablePageH = 1123 - 62 - 20;
        const p1BodyLimit = Math.max(80, usablePageH - p1TopH - theadH - ftrH);
        const subBodyLimit = Math.max(160, usablePageH - subHdrH - theadH - ftrH);

        let cursor = 0;
        let pageIdx = 0;
        while (cursor < dataset.rows.length) {
          const limit = pageIdx === 0 ? p1BodyLimit : subBodyLimit;
          const chunk: typeof dataset.rows = [];
          let usedH = 0;
          while (cursor < dataset.rows.length) {
            const rh = Math.max(18, rowHeights[cursor] || 24);
            if (chunk.length > 0 && usedH + rh > limit) {
              break;
            }
            chunk.push(dataset.rows[cursor]);
            usedH += rh;
            cursor++;
          }
          paginatedChunks.push(chunk);
          pageIdx++;
        }
      }
    } catch {
      paginatedChunks = [];
    } finally {
      if (document.body.contains(measureHost)) {
        document.body.removeChild(measureHost);
      }
    }

    if (paginatedChunks.length === 0) {
      const p1Chunk = dataset.rows.slice(0, fallbackPage1MaxRows);
      paginatedChunks.push(p1Chunk);
      const rest = dataset.rows.slice(fallbackPage1MaxRows);
      for (let i = 0; i < rest.length; i += fallbackSubPageMaxRows) {
        paginatedChunks.push(rest.slice(i, i + fallbackSubPageMaxRows));
      }
    }
  }

  const totalPages = paginatedChunks.length;
  const page1Rows = paginatedChunks[0] || [];

  const container = document.createElement('div');
  container.id = 'grid-ip-scanner-a4-unified-container';
  container.style.position = 'fixed';
  container.style.top = '-99999px';
  container.style.left = '0';
  container.style.width = '794px';
  container.style.zIndex = '-9999';

  // Page 1 HTML
  const page1Html = `
    <div class="a4-report-page" style="${pageContainerStyle}">
      <div style="box-sizing: border-box; display: flex; flex-direction: column;">
        ${renderPage1TopSections()}
        ${
          isSummaryScope
            ? `<div style="box-sizing: border-box; margin-top: 6px;">
                <div style="font-size: 11px; line-height: 1.4; font-weight: 800; color: #0f172a; margin-bottom: 8px;">${isKo ? '상위 하드웨어 제조사 분포' : 'Top Hardware Vendors'}</div>
                <table style="box-sizing: border-box; width: 100%; border-collapse: collapse; font-size: 9px; line-height: 1.45; margin-bottom: 14px;">
                  <thead>
                    <tr style="background: #f1f5f9; border-bottom: 1.5px solid #cbd5e1;">
                      <th style="padding: 6px 8px; text-align: left;">${isKo ? '제조사' : 'Vendor'}</th>
                      <th style="padding: 6px 8px; text-align: center;">${isKo ? '대수' : 'Units'}</th>
                      <th style="padding: 6px 8px; text-align: right;">${isKo ? '점유율' : 'Share'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${dataset.vendorBreakdown
                      .slice(0, 10)
                      .map(
                        (v, i) => `<tr style="background:${i % 2 === 1 ? '#f8fafc' : '#fff'};border-bottom:1px solid #e2e8f0;">
                          <td style="padding: 5.5px 8px; font-weight: 700;">${escapeHtml(v.vendor)}</td>
                          <td style="padding: 5.5px 8px; text-align: center; font-family: monospace;">${v.count}</td>
                          <td style="padding: 5.5px 8px; text-align: right; font-family: monospace;">${v.sharePct}%</td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : `<div>
                ${renderInventoryHeading()}
                ${renderInventoryTable(page1Rows)}
              </div>`
        }
      </div>

      ${renderPageFooter(1, totalPages)}
    </div>
  `;

  const pageHtmls: string[] = [page1Html];

  for (let p = 1; p < paginatedChunks.length; p++) {
    const pageNum = p + 1;
    const chunk = paginatedChunks[p];
    pageHtmls.push(`
      <div class="a4-report-page" style="${pageContainerStyle}">
        <div style="box-sizing: border-box; display: flex; flex-direction: column;">
          ${renderPageHeader(true)}
          ${renderInventoryTable(chunk)}
        </div>
        ${renderPageFooter(pageNum, totalPages)}
      </div>
    `);
  }

  container.innerHTML = pageHtmls.join('');

  return renderA4PagesToPdf(container, dataset, filename, {
    captureArrayBuffer: options?.captureArrayBuffer,
    skipSave: options?.skipSave,
  });
}


