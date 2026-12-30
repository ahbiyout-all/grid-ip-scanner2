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

  // Summary-only 1-page layout when scope is 'summary'
  const isSummaryScope = dataset.scope === 'summary';
  const hasAlertsBanner = dataset.highRiskAlerts.length > 0 && (dataset.scope === 'audit' || dataset.highRiskAlerts.length > 0);
  const hasDiffBanner = Boolean(dataset.diffAnalysis);

  const page1MaxRows = isSummaryScope
    ? 0
    : hasAlertsBanner && hasDiffBanner
    ? 8
    : hasAlertsBanner || hasDiffBanner
    ? 11
    : 15;
  const subPageMaxRows = 20;

  const page1Rows = dataset.rows.slice(0, page1MaxRows);
  const remainingRows = isSummaryScope ? [] : dataset.rows.slice(page1MaxRows);
  const subPagesCount = remainingRows.length > 0 ? Math.ceil(remainingRows.length / subPageMaxRows) : 0;
  const totalPages = 1 + subPagesCount;

  const container = document.createElement('div');
  container.id = 'grid-ip-scanner-a4-unified-container';
  container.style.position = 'fixed';
  container.style.top = '-99999px';
  container.style.left = '0';
  container.style.width = '794px';
  container.style.zIndex = '-9999';

  const durationSec = (dataset.kpis.totalScanDurationMs / 1000).toFixed(2);
  const startLabel = formatTimestampLocal(dataset.kpis.scanStartTimestamp);
  const endLabel =
    dataset.kpis.isScanning && !dataset.kpis.scanEndTimestamp
      ? isKo
        ? '진행 중'
        : 'In Progress'
      : formatTimestampLocal(dataset.kpis.scanEndTimestamp);

  const renderPageHeader = (continued = false) => `
    <div style="border-bottom: 2px solid ${escapeHtml(accent)}; padding-bottom: 10px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px;">
      <div style="display: flex; align-items: center; gap: 12px; min-width: 0;">
        ${
          sanitizeImageDataUrl(dataset.branding.logoDataUrl)
            ? `<img src="${escapeHtml(sanitizeImageDataUrl(dataset.branding.logoDataUrl))}" alt="Logo" style="max-height: 44px; max-width: 110px; object-fit: contain; border-radius: 4px;" />`
            : ''
        }
        <div style="min-width: 0;">
          <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 2px;">
            <span style="background: ${escapeHtml(accent)}; color: #ffffff; font-size: 8.5px; font-weight: 800; padding: 1.5px 6px; border-radius: 3px; letter-spacing: 0.4px;">${escapeHtml(dataset.branding.classificationLabel || 'CONFIDENTIAL')}</span>
            <span style="font-size: 10px; font-weight: 700; color: #475569;">${escapeHtml(dataset.branding.organizationName)}</span>
          </div>
          <h1 style="margin: 0; font-size: ${continued ? '15px' : '18px'}; font-weight: 900; color: #0f172a; letter-spacing: -0.4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 470px;">
            ${escapeHtml(dataset.branding.reportTitle)}${continued ? (isKo ? ' (이어짐)' : ' (Continued)') : ''}
          </h1>
          ${
            !continued && dataset.branding.reportSubtitle
              ? `<p style="margin: 2px 0 0; font-size: 9.5px; color: #64748b; font-weight: 600;">${escapeHtml(dataset.branding.reportSubtitle)}</p>`
              : ''
          }
        </div>
      </div>
      <div style="text-align: right; flex-shrink: 0;">
        <div style="font-size: 9px; font-weight: 800; color: ${escapeHtml(accent)};">${escapeHtml(dataset.scopeLabel)}</div>
        <div style="font-size: 9px; color: #475569; margin-top: 2px; font-family: monospace;">${escapeHtml(formatDatasetCidr(dataset))} &bull; ${escapeHtml(dataset.generatedDateStr)} ${escapeHtml(dataset.generatedTimeStr)}</div>
        <div style="font-size: 8.5px; color: #64748b; margin-top: 1px;">${isKo ? '담당:' : 'Auditor:'} ${escapeHtml(dataset.branding.auditorName)}</div>
      </div>
    </div>
  `;

  const renderPageFooter = (pageNum: number) => `
    <div style="margin-top: auto; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 8.5px; color: #64748b; display: flex; justify-content: space-between; align-items: center;">
      <div>${escapeHtml(dataset.branding.footerNote)}</div>
      <div style="font-family: monospace; font-weight: 800; color: #0f172a;">${isKo ? '페이지' : 'Page'} ${pageNum} / ${totalPages}</div>
    </div>
  `;

  const renderInventoryTable = (rowsToRender: typeof dataset.rows) => `
    <table style="width: 100%; border-collapse: collapse; font-size: 7.8px; table-layout: auto;">
      <thead>
        <tr style="background: #f1f5f9; color: #334155; border-top: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1;">
          ${cols
            .map(
              (c) =>
                `<th style="padding: 4px 5px; text-align: left; font-weight: 800; white-space: nowrap;">${escapeHtml(getColumnHeader(c, dataset.lang))}</th>`
            )
            .join('')}
          ${dataset.diffAnalysis ? '<th style="padding: 4px 5px; text-align: center; font-weight: 800;">DIFF</th>' : ''}
        </tr>
      </thead>
      <tbody>
        ${rowsToRender
          .map((row, idx) => {
            const isRisk = row.riskLevel === 'CRITICAL' || row.riskLevel === 'HIGH';
            const rowBg = isRisk ? '#fff1f2' : idx % 2 === 1 ? '#f8fafc' : '#ffffff';
            return `<tr style="background: ${rowBg}; border-bottom: 1px solid #f1f5f9;">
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
                  return `<td style="padding: 3px 5px; vertical-align: middle; ${isMono ? 'font-family: monospace;' : ''} color: ${color}; font-weight: ${
                    c === 'ip' || (c === 'riskLevel' && isRisk) ? '800' : '500'
                  }; max-width: 155px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(val)}</td>`;
                })
                .join('')}
              ${
                dataset.diffAnalysis
                  ? `<td style="padding: 3px 5px; text-align: center; font-family: monospace; font-weight: 800; color: ${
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
          })
          .join('')}
      </tbody>
    </table>
  `;

  // Page 1 HTML
  const page1Html = `
    <div class="a4-report-page" style="width: 794px; height: 1123px; min-height: 1123px; max-height: 1123px; padding: 32px 38px 28px 38px; box-sizing: border-box; background: #ffffff; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; font-family: -apple-system, BlinkMacSystemFont, 'Malgun Gothic', '맑은 고딕', 'Segoe UI', Roboto, sans-serif; color: #0f172a;">
      <div style="display: flex; flex-direction: column;">
        ${renderPageHeader(false)}

        <!-- Executive Top Summary Strip -->
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 7px; padding: 10px 12px; margin-bottom: 12px;">
          <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 8px;">
            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 5px; padding: 7px 9px;">
              <div style="font-size: 8.5px; font-weight: 800; color: #64748b;">${isKo ? '총 스캔 IP 수' : 'Total Scanned IPs'}</div>
              <div style="font-size: 16px; font-weight: 900; font-family: monospace; color: #0f172a; margin-top: 2px;">${dataset.kpis.totalScannedIpCount} <span style="font-size: 9px; color: #64748b;">IP</span></div>
            </div>
            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 5px; padding: 7px 9px;">
              <div style="font-size: 8.5px; font-weight: 800; color: #64748b;">${isKo ? '활성 / 전체 단말' : 'Active / Total'}</div>
              <div style="font-size: 16px; font-weight: 900; font-family: monospace; color: #059669; margin-top: 2px;">${dataset.kpis.activeDeviceCount} <span style="font-size: 10px; color: #94a3b8;">/ ${dataset.kpis.totalDeviceCount}</span></div>
            </div>
            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 5px; padding: 7px 9px;">
              <div style="font-size: 8.5px; font-weight: 800; color: #64748b;">${isKo ? '총 스캔 소요 시간' : 'Scan Duration'}</div>
              <div style="font-size: 16px; font-weight: 900; font-family: monospace; color: ${escapeHtml(accent)}; margin-top: 2px;">${durationSec}s</div>
            </div>
            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 5px; padding: 7px 9px;">
              <div style="font-size: 8.5px; font-weight: 800; color: #64748b;">${isKo ? '보안 주의 포트' : 'Risk Alerts'}</div>
              <div style="font-size: 16px; font-weight: 900; font-family: monospace; color: ${dataset.kpis.highRiskAlertCount > 0 ? '#e11d48' : '#059669'}; margin-top: 2px;">${dataset.kpis.highRiskAlertCount}</div>
            </div>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 9px; color: #475569; font-family: monospace; border-top: 1px solid #e2e8f0; padding-top: 6px;">
            <span><b>${isKo ? '시작:' : 'Start:'}</b> ${escapeHtml(startLabel)}</span>
            <span><b>${isKo ? '종료:' : 'End:'}</b> ${escapeHtml(endLabel)}</span>
            <span><b>${isKo ? '대역:' : 'Range:'}</b> ${escapeHtml(dataset.subnet)}.${dataset.start}~.${dataset.end}</span>
          </div>
        </div>

        ${
          dataset.diffAnalysis
            ? `<div style="background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 6px; padding: 8px 12px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center;">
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
            ? `<div style="background: #fff1f2; border: 1px solid #fecdd3; border-radius: 6px; padding: 8px 11px; margin-bottom: 10px;">
                <div style="font-size: 9.5px; font-weight: 900; color: #be123c; margin-bottom: 4px;">
                  ${isKo ? `보안 주의 포트 개방 알림 (${dataset.highRiskAlerts.length}건)` : `High-Risk Port Alerts (${dataset.highRiskAlerts.length})`}
                </div>
                <div style="font-size: 8.5px; color: #881337; line-height: 1.45;">
                  ${dataset.highRiskAlerts
                    .slice(0, 3)
                    .map((h) => `&bull; <b style="font-family:monospace;">${escapeHtml(h.ip)}:${h.port}</b> (${escapeHtml(h.severity)}) — ${escapeHtml(h.remediation)}`)
                    .join('<br/>')}
                  ${dataset.highRiskAlerts.length > 3 ? `<div style="font-weight:700;margin-top:2px;">... +${dataset.highRiskAlerts.length - 3}</div>` : ''}
                </div>
              </div>`
            : ''
        }

        ${
          dataset.categoryBreakdown.length > 0
            ? `<div style="margin-bottom: 10px;">
                <div style="font-size: 9.5px; font-weight: 800; color: #334155; margin-bottom: 5px;">${isKo ? '세분화된 장비 분류 현황' : 'Equipment Category Breakdown'}</div>
                <div style="display: flex; flex-wrap: wrap; gap: 5px;">
                  ${dataset.categoryBreakdown
                    .map(
                      (c) => `<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border:1px solid #cbd5e1;border-radius:4px;background:#f8fafc;font-size:8.5px;font-weight:700;color:#0f172a;">
                        ${escapeHtml(c.label)}
                        <span style="font-family:monospace;color:${escapeHtml(accent)};">${c.count} (${escapeHtml(c.sharePct)}%)</span>
                      </span>`
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }

        ${
          isSummaryScope
            ? `<div style="margin-top: 6px;">
                <div style="font-size: 11px; font-weight: 800; color: #0f172a; margin-bottom: 8px;">${isKo ? '상위 하드웨어 제조사 분포' : 'Top Hardware Vendors'}</div>
                <table style="width: 100%; border-collapse: collapse; font-size: 9px; margin-bottom: 14px;">
                  <thead>
                    <tr style="background: #f1f5f9; border-bottom: 1px solid #cbd5e1;">
                      <th style="padding: 5px 8px; text-align: left;">${isKo ? '제조사' : 'Vendor'}</th>
                      <th style="padding: 5px 8px; text-align: center;">${isKo ? '대수' : 'Units'}</th>
                      <th style="padding: 5px 8px; text-align: right;">${isKo ? '점유율' : 'Share'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${dataset.vendorBreakdown
                      .slice(0, 10)
                      .map(
                        (v, i) => `<tr style="background:${i % 2 === 1 ? '#f8fafc' : '#fff'};border-bottom:1px solid #f1f5f9;">
                          <td style="padding: 4px 8px; font-weight: 700;">${escapeHtml(v.vendor)}</td>
                          <td style="padding: 4px 8px; text-align: center; font-family: monospace;">${v.count}</td>
                          <td style="padding: 4px 8px; text-align: right; font-family: monospace;">${v.sharePct}%</td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : `<div>
                <div style="font-size: 10px; font-weight: 800; color: #0f172a; margin-bottom: 5px; display: flex; justify-content: space-between;">
                  <span>${isKo ? '장비 인벤토리 상세' : 'Device Inventory'} (${dataset.rows.length})</span>
                  <span style="font-size: 8.5px; color: #64748b; font-family: monospace;">${cols.length} Columns</span>
                </div>
                ${renderInventoryTable(page1Rows)}
              </div>`
        }
      </div>

      ${renderPageFooter(1)}
    </div>
  `;

  const pageHtmls: string[] = [page1Html];

  for (let p = 0; p < subPagesCount; p++) {
    const pageNum = p + 2;
    const chunk = remainingRows.slice(p * subPageMaxRows, (p + 1) * subPageMaxRows);
    pageHtmls.push(`
      <div class="a4-report-page" style="width: 794px; height: 1123px; min-height: 1123px; max-height: 1123px; padding: 32px 38px 28px 38px; box-sizing: border-box; background: #ffffff; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; font-family: -apple-system, BlinkMacSystemFont, 'Malgun Gothic', '맑은 고딕', 'Segoe UI', Roboto, sans-serif; color: #0f172a;">
        <div style="display: flex; flex-direction: column;">
          ${renderPageHeader(true)}
          ${renderInventoryTable(chunk)}
        </div>
        ${renderPageFooter(pageNum)}
      </div>
    `);
  }

  container.innerHTML = pageHtmls.join('');

  return renderA4PagesToPdf(container, dataset, filename, {
    captureArrayBuffer: options?.captureArrayBuffer,
    skipSave: options?.skipSave,
  });
}


