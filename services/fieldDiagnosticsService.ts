import { getApiUrl, safeTimeout } from './apiConfig';
import { escapeHtml } from './reportSharedUtils';
import type { PortLabelMap } from './portLabelStore';
import type { SwitchHealthReport } from './switchHealthAnalytics';

export type AutoTestStepStatus = 'pass' | 'warn' | 'fail' | 'skip';

export interface AutoTestStep {
  id: 'link' | 'dhcp_ip' | 'gateway' | 'dns' | 'internet' | 'nearest_switch' | string;
  labelKo: string;
  labelEn: string;
  status: AutoTestStepStatus;
  latencyMs?: number;
  detail: string;
  value?: string;
}

export interface AutoTestNearestSwitch {
  protocol: string;
  switchName: string;
  portId: string;
  managementIp?: string;
  nativeVlanId?: number;
  linkDuplex?: string;
  poePowerWatts?: number;
  vendorName?: string;
}

export interface AutoTestResponse {
  success: boolean;
  overallStatus: 'pass' | 'warn' | 'fail';
  score: number;
  durationMs: number;
  testedAtMs: number;
  engine: string;
  interfaceName?: string;
  localIp?: string;
  localCidr?: string;
  interfaceMtu?: number;
  gatewayIp?: string;
  dnsTestHost: string;
  internetTarget: string;
  nearestSwitch?: AutoTestNearestSwitch;
  steps: AutoTestStep[];
  error?: string;
}

export interface LinkQualitySample {
  seq: number;
  success: boolean;
  rttMs?: number;
  method?: string;
}

export interface LinkQualityResponse {
  success: boolean;
  targetIp: string;
  probePort?: number;
  method: 'tcp' | 'icmp' | 'none';
  sent: number;
  received: number;
  lost: number;
  lossPercent: number;
  minMs: number;
  avgMs: number;
  maxMs: number;
  p95Ms: number;
  jitterMs: number;
  score: number;
  qualityGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  bottleneckHint: 'healthy' | 'minor_jitter' | 'high_jitter_or_wifi' | 'packet_loss' | 'unreachable' | string;
  interfaceMtu?: number;
  mtuSource: string;
  durationMs: number;
  testedAtMs: number;
  samples: LinkQualitySample[];
  error?: string;
}

export interface FieldVerificationContext {
  siteName: string;
  technician: string;
  notes: string;
  autoTest: AutoTestResponse | null;
  linkQuality: LinkQualityResponse | null;
  switchHealth: SwitchHealthReport | null;
  portLabels?: PortLabelMap | null;
  lang: 'ko' | 'en';
}

export async function runFieldAutoTest(params?: {
  gatewayIp?: string;
  dnsTestHost?: string;
  internetTarget?: string;
  signal?: AbortSignal;
}): Promise<AutoTestResponse> {
  const controller = new AbortController();
  const timerSignal = safeTimeout(12000);
  const onAbort = () => controller.abort();
  if (params?.signal) {
    if (params.signal.aborted) controller.abort();
    else params.signal.addEventListener('abort', onAbort, { once: true });
  }
  if (timerSignal) {
    timerSignal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const res = await fetch(getApiUrl('/api/autotest'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gatewayIp: params?.gatewayIp || '',
        dnsTestHost: params?.dnsTestHost || '',
        internetTarget: params?.internetTarget || '',
      }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as AutoTestResponse | null;
    if (!res.ok || !data || !data.success) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }
    return data;
  } finally {
    if (params?.signal) params.signal.removeEventListener('abort', onAbort);
    if (timerSignal) timerSignal.removeEventListener('abort', onAbort);
  }
}

export async function runFieldLinkQualityTest(params: {
  ip: string;
  port?: number;
  count?: number;
  intervalMs?: number;
  signal?: AbortSignal;
}): Promise<LinkQualityResponse> {
  const controller = new AbortController();
  const timerSignal = safeTimeout(25000);
  const onAbort = () => controller.abort();
  if (params.signal) {
    if (params.signal.aborted) controller.abort();
    else params.signal.addEventListener('abort', onAbort, { once: true });
  }
  if (timerSignal) {
    timerSignal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const res = await fetch(getApiUrl('/api/link-quality'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ip: params.ip.trim(),
        port: params.port || undefined,
        count: params.count || 15,
        intervalMs: params.intervalMs || 60,
      }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as LinkQualityResponse | null;
    if (!res.ok || !data || !data.success) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }
    return data;
  } finally {
    if (params.signal) params.signal.removeEventListener('abort', onAbort);
    if (timerSignal) timerSignal.removeEventListener('abort', onAbort);
  }
}

export function buildFieldVerificationSummaryText(ctx: FieldVerificationContext): string {
  const isKo = ctx.lang === 'ko';
  const lines: string[] = [];
  lines.push(isKo ? '[Grid IP Scanner2 현장 검증 성적서]' : '[Grid IP Scanner2 Field Verification Report]');
  if (ctx.siteName.trim()) lines.push(`${isKo ? '현장/위치' : 'Site'}: ${ctx.siteName.trim()}`);
  if (ctx.technician.trim()) lines.push(`${isKo ? '점검자' : 'Technician'}: ${ctx.technician.trim()}`);
  lines.push(`${isKo ? '생성 시각' : 'Generated'}: ${new Date().toISOString()}`);

  if (ctx.autoTest) {
    lines.push('');
    lines.push(
      `AutoTest: ${ctx.autoTest.overallStatus.toUpperCase()} (${ctx.autoTest.score}/100, ${ctx.autoTest.durationMs}ms)`
    );
    for (const s of ctx.autoTest.steps) {
      const label = isKo ? s.labelKo : s.labelEn;
      const lat = typeof s.latencyMs === 'number' && s.latencyMs > 0 ? ` [${s.latencyMs}ms]` : '';
      lines.push(`- [${s.status.toUpperCase()}] ${label}: ${s.value ? `${s.value} — ` : ''}${s.detail}${lat}`);
    }
  }

  if (ctx.linkQuality) {
    const lq = ctx.linkQuality;
    lines.push('');
    lines.push(
      `Link Quality (${lq.targetIp}${lq.probePort ? `:${lq.probePort}` : ''}): Grade ${lq.qualityGrade} (${lq.score}/100)`
    );
    lines.push(
      `- Sent ${lq.sent} / Recv ${lq.received} / Loss ${lq.lossPercent}% | Min ${lq.minMs}ms / Avg ${lq.avgMs}ms / Max ${lq.maxMs}ms / P95 ${lq.p95Ms}ms / Jitter ${lq.jitterMs}ms`
    );
  }

  if (ctx.switchHealth && ctx.switchHealth.switches.length > 0) {
    lines.push('');
    lines.push(
      isKo
        ? `스위치 건강 점검: ${ctx.switchHealth.switches.length}대 · PoE ${ctx.switchHealth.totalPoeWatts.toFixed(1)}W · 경고 ${ctx.switchHealth.anomalies.length}건`
        : `Switch Health: ${ctx.switchHealth.switches.length} switch(es) · PoE ${ctx.switchHealth.totalPoeWatts.toFixed(1)}W · ${ctx.switchHealth.anomalies.length} alert(s)`
    );
    for (const a of ctx.switchHealth.anomalies.slice(0, 12)) {
      lines.push(`- [${a.severity.toUpperCase()}] ${a.switchName} ${a.portName}: ${isKo ? a.messageKo : a.messageEn}`);
    }
  }

  const labelEntries = Object.entries(ctx.portLabels || {}).sort(([a], [b]) => a.localeCompare(b));
  if (labelEntries.length > 0) {
    lines.push('');
    lines.push(isKo ? `패치 패널·단자함 라벨 (${labelEntries.length}건):` : `Patch Panel / Jack Labels (${labelEntries.length}):`);
    for (const [key, rec] of labelEntries.slice(0, 20)) {
      const [fIp, fPort] = key.split('::');
      const swPort = `${rec.switchIp || fIp} ${rec.portName || fPort}`;
      const tags = [rec.patchPanel, rec.jackId, rec.cableId, rec.room].filter(Boolean).join(' / ');
      lines.push(`- ${swPort}: ${tags || rec.notes || '—'}`);
    }
  }

  if (ctx.notes.trim()) {
    lines.push('');
    lines.push(`${isKo ? '현장 메모' : 'Notes'}: ${ctx.notes.trim()}`);
  }
  return lines.join('\n');
}

export function buildFieldVerificationJson(ctx: FieldVerificationContext): string {
  return JSON.stringify(
    {
      schema: 'grid-ip-scanner2.field-verification.v2',
      generatedAt: new Date().toISOString(),
      siteName: ctx.siteName.trim(),
      technician: ctx.technician.trim(),
      notes: ctx.notes.trim(),
      autoTest: ctx.autoTest,
      linkQuality: ctx.linkQuality,
      switchHealth: ctx.switchHealth,
      portLabels: ctx.portLabels || {},
    },
    null,
    2
  );
}

export function buildFieldVerificationHtml(ctx: FieldVerificationContext): string {
  const isKo = ctx.lang === 'ko';
  const title = isKo ? '현장 네트워크 검증 성적서' : 'Field Network Verification Report';
  const statusColor = (status: string) =>
    status === 'pass' || status === 'healthy' || status === 'A'
      ? '#059669'
      : status === 'warn' || status === 'B' || status === 'C'
      ? '#d97706'
      : status === 'skip'
      ? '#64748b'
      : '#dc2626';

  const autoTestRows = ctx.autoTest
    ? ctx.autoTest.steps
        .map(
          (s) => `
      <tr>
        <td style="font-weight:600;color:${statusColor(s.status)}">${escapeHtml(s.status.toUpperCase())}</td>
        <td>${escapeHtml(isKo ? s.labelKo : s.labelEn)}</td>
        <td style="font-family:monospace">${escapeHtml(s.value || '—')}</td>
        <td style="font-family:monospace">${typeof s.latencyMs === 'number' && s.latencyMs > 0 ? `${s.latencyMs} ms` : '—'}</td>
        <td>${escapeHtml(s.detail)}</td>
      </tr>`
        )
        .join('')
    : '';

  const anomalyRows =
    ctx.switchHealth && ctx.switchHealth.anomalies.length > 0
      ? ctx.switchHealth.anomalies
          .map(
            (a) => `
      <tr>
        <td style="font-weight:600;color:${statusColor(a.severity === 'critical' ? 'fail' : 'warn')}">${escapeHtml(a.severity.toUpperCase())}</td>
        <td>${escapeHtml(a.switchName)} (${escapeHtml(a.switchIp)})</td>
        <td style="font-family:monospace">${escapeHtml(a.portName)}</td>
        <td>${escapeHtml(isKo ? a.messageKo : a.messageEn)}</td>
      </tr>`
          )
          .join('')
      : '';

  return `<!doctype html>
<html lang="${isKo ? 'ko' : 'en'}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif; color: #0f172a; margin: 28px; line-height: 1.45; }
  h1 { font-size: 20px; margin: 0 0 6px; }
  h2 { font-size: 14px; margin: 20px 0 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
  .meta { color: #475569; font-size: 12px; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; }
  .kpi { display: flex; gap: 16px; margin: 10px 0; font-size: 12px; }
  .kpi div { border: 1px solid #e2e8f0; padding: 8px 12px; min-width: 110px; }
  .kpi strong { display: block; font-size: 16px; font-variant-numeric: tabular-nums; }
  @media print { body { margin: 14px; } }
</style>
</head>
<body>
  <h1>Grid IP Scanner2 — ${escapeHtml(title)}</h1>
  <div class="meta">
    ${ctx.siteName ? `${isKo ? '현장' : 'Site'}: <b>${escapeHtml(ctx.siteName)}</b> · ` : ''}
    ${ctx.technician ? `${isKo ? '점검자' : 'Technician'}: <b>${escapeHtml(ctx.technician)}</b> · ` : ''}
    ${isKo ? '생성 시각' : 'Generated'}: ${escapeHtml(new Date().toLocaleString(isKo ? 'ko-KR' : 'en-US'))}
  </div>
  ${
    ctx.autoTest
      ? `<h2>AutoTest (${escapeHtml(ctx.autoTest.overallStatus.toUpperCase())} · ${ctx.autoTest.score}/100)</h2>
         <table><thead><tr><th>${isKo ? '판정' : 'Status'}</th><th>${isKo ? '점검 항목' : 'Check'}</th><th>${isKo ? '대상/값' : 'Value'}</th><th>RTT</th><th>${isKo ? '상세' : 'Detail'}</th></tr></thead><tbody>${autoTestRows}</tbody></table>`
      : ''
  }
  ${
    ctx.linkQuality
      ? `<h2>${isKo ? '링크 품질 테스트' : 'Link Quality Test'} — ${escapeHtml(ctx.linkQuality.targetIp)}</h2>
         <div class="kpi">
           <div>${isKo ? '등급' : 'Grade'}<strong style="color:${statusColor(ctx.linkQuality.qualityGrade)}">${escapeHtml(ctx.linkQuality.qualityGrade)} (${ctx.linkQuality.score})</strong></div>
           <div>${isKo ? '손실률' : 'Loss'}<strong>${ctx.linkQuality.lossPercent}%</strong></div>
           <div>${isKo ? '평균 RTT' : 'Avg RTT'}<strong>${ctx.linkQuality.avgMs} ms</strong></div>
           <div>P95 / ${isKo ? '지터' : 'Jitter'}<strong>${ctx.linkQuality.p95Ms} / ${ctx.linkQuality.jitterMs} ms</strong></div>
         </div>`
      : ''
  }
  ${
    anomalyRows
      ? `<h2>${isKo ? '스위치 포트 이상 징후' : 'Switch Port Health Alerts'}</h2>
         <table><thead><tr><th>${isKo ? '심각도' : 'Severity'}</th><th>${isKo ? '스위치' : 'Switch'}</th><th>${isKo ? '포트' : 'Port'}</th><th>${isKo ? '내용' : 'Finding'}</th></tr></thead><tbody>${anomalyRows}</tbody></table>`
      : ''
  }
  ${
    (() => {
      const labelEntries = Object.entries(ctx.portLabels || {}).sort(([a], [b]) => a.localeCompare(b));
      if (labelEntries.length === 0) return '';
      const rows = labelEntries
        .slice(0, 64)
        .map(([key, rec]) => {
          const [fIp, fPort] = key.split('::');
          return `<tr>
            <td style="font-family:monospace">${escapeHtml(rec.switchIp || fIp)} ${escapeHtml(rec.portName || fPort)}</td>
            <td>${escapeHtml(rec.patchPanel || '—')}</td>
            <td>${escapeHtml(rec.jackId || '—')}</td>
            <td>${escapeHtml(rec.cableId || '—')}</td>
            <td>${escapeHtml(rec.room || '—')}</td>
            <td>${escapeHtml(rec.notes || '—')}</td>
          </tr>`;
        })
        .join('');
      return `<h2>${isKo ? '패치 패널·단자함 라벨 매핑' : 'Patch Panel & Jack Label Mapping'}</h2>
        <table><thead><tr><th>${isKo ? '스위치 / 포트' : 'Switch / Port'}</th><th>${isKo ? '패치 패널' : 'Patch Panel'}</th><th>${isKo ? '단자함(Jack)' : 'Jack ID'}</th><th>${isKo ? '케이블' : 'Cable ID'}</th><th>${isKo ? '위치' : 'Room'}</th><th>${isKo ? '비고' : 'Notes'}</th></tr></thead><tbody>${rows}</tbody></table>`;
    })()
  }
  ${
    ctx.notes.trim()
      ? `<h2>${isKo ? '현장 메모' : 'Operator Notes'}</h2><p style="font-size:12px;white-space:pre-wrap">${escapeHtml(ctx.notes)}</p>`
      : ''
  }
</body>
</html>`;
}
