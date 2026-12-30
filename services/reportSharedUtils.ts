import type {
  AutoExportFormat,
  DeviceAlias,
  DiffStatus,
  LicenseInfo,
  ReportBrandingConfig,
  ReportColumnKey,
  ReportConfig,
  ReportFormat,
  ReportScope,
} from '../types';
import { normalizeMacKey } from './deviceAliasManager';
import { CURRENT_APP_VERSION } from './updateChecker';
import { copyTextToClipboard } from './clipboard';

export const BRANDING_STORAGE_KEY = 'grid_report_branding_v1';
export const CONFIG_STORAGE_KEY = 'grid_report_config_v1';
export const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface HighRiskPortRule {
  name: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  threatKo: string;
  threatEn: string;
  remediationKo: string;
  remediationEn: string;
}

export const HIGH_RISK_PORT_RULES: Record<number, HighRiskPortRule> = {
  445: {
    name: 'SMB (Port 445)',
    severity: 'CRITICAL',
    threatKo: '랜섬웨어(WannaCry/EternalBlue) 네트워크 전파의 대표적 취약 포트입니다.',
    threatEn: 'Primary lateral movement vector for ransomware (EternalBlue/SMB).',
    remediationKo: 'SMBv1 비활성화, 방화벽 인바운드 차단 및 최신 보안 패치를 적용하십시오.',
    remediationEn: 'Disable SMBv1, restrict inbound firewall access, and apply security updates.',
  },
  3389: {
    name: 'RDP (Port 3389)',
    severity: 'HIGH',
    threatKo: '무차별 대입(Brute-force) 공격 및 원격 세션 탈취 표적이 됩니다.',
    threatEn: 'Frequent target for credential brute-forcing and remote session hijacking.',
    remediationKo: 'VPN 내부망 격리, NLA(네트워크 수준 인증) 활성화 및 MFA를 강제하십시오.',
    remediationEn: 'Isolate behind VPN, enable Network Level Authentication (NLA), and enforce MFA.',
  },
  23: {
    name: 'Telnet (Port 23)',
    severity: 'HIGH',
    threatKo: '로그인 계정과 암호가 암호화되지 않고 평문 패킷으로 노출됩니다.',
    threatEn: 'Transmits credentials and commands in unencrypted plaintext.',
    remediationKo: '즉시 SSH(Port 22)로 전환하고 Telnet 서비스를 영구 비활성화하십시오.',
    remediationEn: 'Migrate immediately to SSH (Port 22) and disable Telnet.',
  },
  6379: {
    name: 'Redis (Port 6379)',
    severity: 'HIGH',
    threatKo: '기본 설정 시 무인증 원격 코드 실행(RCE) 침해 사고가 빈번합니다.',
    threatEn: 'Exposed Redis instances are prone to unauthenticated RCE attacks.',
    remediationKo: '127.0.0.1 바인딩 강제 및 redis.conf의 requirepass 인증을 활성화하십시오.',
    remediationEn: 'Bind to localhost and enforce requirepass authentication.',
  },
  21: {
    name: 'FTP (Port 21)',
    severity: 'MEDIUM',
    threatKo: '비암호화 인증으로 스니핑 및 데이터 변조 위협이 존재합니다.',
    threatEn: 'Unencrypted file transfer credentials can be sniffed on the LAN.',
    remediationKo: 'TLS 기반의 SFTP 또는 FTPS 보안 프로토콜로 업그레이드하십시오.',
    remediationEn: 'Upgrade to SFTP or FTPS over TLS.',
  },
  5900: {
    name: 'VNC (Port 5900)',
    severity: 'MEDIUM',
    threatKo: '약한 비밀번호 설정 시 비인가 화면 감시 및 조작 위협이 발생합니다.',
    threatEn: 'Weak VNC authentication exposes desktop GUI to unauthorized access.',
    remediationKo: 'SSH 터널링 경유 설정 및 강력한 암호화 알고리즘을 적용하십시오.',
    remediationEn: 'Tunnel VNC through SSH and enforce strong authentication.',
  },
};

export interface ReportColumnMeta {
  key: ReportColumnKey;
  labelKo: string;
  labelEn: string;
  defaultVisible: boolean;
}

export const REPORT_COLUMNS_META: ReportColumnMeta[] = [
  { key: 'ip', labelKo: 'IP 주소', labelEn: 'IP Address', defaultVisible: true },
  { key: 'status', labelKo: '상태', labelEn: 'Status', defaultVisible: true },
  { key: 'mac', labelKo: 'MAC 주소', labelEn: 'MAC Address', defaultVisible: true },
  { key: 'vendor', labelKo: '제조사 (실제/대표)', labelEn: 'Vendor / Brand', defaultVisible: true },
  { key: 'chipsetVendor', labelKo: 'NIC 칩셋 OUI', labelEn: 'Chipset (OUI)', defaultVisible: false },
  { key: 'hostname', labelKo: '호스트명', labelEn: 'Hostname', defaultVisible: true },
  { key: 'nameSource', labelKo: '식별 소스', labelEn: 'Name Source', defaultVisible: false },
  { key: 'latency', labelKo: '응답속도 (RTT)', labelEn: 'Latency (RTT)', defaultVisible: true },
  { key: 'openPorts', labelKo: '개방 포트', labelEn: 'Open Ports', defaultVisible: true },
  { key: 'deviceType', labelKo: '기기 분류', labelEn: 'Device Type', defaultVisible: true },
  { key: 'os', labelKo: '추정 OS', labelEn: 'OS', defaultVisible: false },
  { key: 'aliasNotes', labelKo: '별칭 / 메모', labelEn: 'Alias / Notes', defaultVisible: true },
  { key: 'switchPort', labelKo: '스위치 포트 (L2)', labelEn: 'Switch Port (L2)', defaultVisible: false },
  { key: 'riskLevel', labelKo: '보안 위험도', labelEn: 'Risk Level', defaultVisible: true },
];

export const DEFAULT_SELECTED_COLUMNS: ReportColumnKey[] = REPORT_COLUMNS_META
  .filter((c) => c.defaultVisible)
  .map((c) => c.key);

export interface ReportRowColumnSource {
  ip: string;
  status: string;
  mac: string;
  vendor: string;
  chipsetVendor: string;
  hostname: string;
  webTitle?: string;
  nameSource: string;
  latency: number | null;
  openPorts: number[];
  deviceType: string;
  os: string;
  deviceModel?: string;
  aliasText: string;
  switchPort: string;
  riskLevel: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  highRiskPorts: number[];
  diffStatus?: DiffStatus;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function sanitizeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = raw !== '-' && /^[\s\uFEFF\xA0]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function normalizeExcelText(value: unknown, fallback = ''): string {
  const cleaned = String(value ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .trim();
  return cleaned || fallback;
}

export function neutralizeExcelFormula(text: string): string {
  if (!text || text === '-') return text;
  return /^[\s\uFEFF\xA0]*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

export function sanitizeHexColor(color: unknown, fallback = '#0284c7'): string {
  if (typeof color === 'string') {
    const trimmed = color.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
      return trimmed.toLowerCase();
    }
  }
  return fallback;
}

export function sanitizeImageDataUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed.replace(/\s+/g, '');
  }
  return '';
}

export function getDefaultBranding(lang: 'ko' | 'en' = 'ko'): ReportBrandingConfig {
  return {
    reportTitle: lang === 'ko' ? '네트워크 자산 및 보안 진단 보고서' : 'Network Asset & Security Audit Report',
    reportSubtitle:
      lang === 'ko'
        ? '서브넷 단말 인벤토리, 포트 취약점 및 스냅샷 변화 분석'
        : 'Subnet Device Inventory, Port Risk Audit & Snapshot Delta Analysis',
    organizationName: 'Grid IP Scanner2 Security Operations',
    auditorName: 'Network Administrator',
    classificationLabel: 'CONFIDENTIAL',
    footerNote: `Grid IP Scanner2 v${CURRENT_APP_VERSION} • Automated Infrastructure Assessment`,
    accentColor: '#0284c7',
  };
}

export function getReportBranding(lang: 'ko' | 'en' = 'ko'): ReportBrandingConfig {
  const fallback = getDefaultBranding(lang);
  try {
    const raw = localStorage.getItem(BRANDING_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    const str = (v: unknown, def: string, maxLen = 180) =>
      typeof v === 'string' ? v.slice(0, maxLen) : def;
    const safeLogo = sanitizeImageDataUrl(parsed.logoDataUrl);
    return {
      reportTitle: str(parsed.reportTitle, fallback.reportTitle),
      reportSubtitle: str(parsed.reportSubtitle, fallback.reportSubtitle),
      organizationName: str(parsed.organizationName, fallback.organizationName),
      auditorName: str(parsed.auditorName, fallback.auditorName, 100),
      classificationLabel: str(parsed.classificationLabel, fallback.classificationLabel, 60),
      footerNote: str(parsed.footerNote, fallback.footerNote, 240),
      accentColor: sanitizeHexColor(parsed.accentColor, fallback.accentColor),
      logoDataUrl: safeLogo || undefined,
    };
  } catch {
    return fallback;
  }
}

export function getDefaultReportConfig(): ReportConfig {
  return {
    scope: 'active',
    format: 'pdf',
    sortBy: 'ip',
    sortDir: 'asc',
    selectedColumns: [...DEFAULT_SELECTED_COLUMNS],
    baselineSnapshotId: null,
    includeInactiveInExcel: false,
    includeDiffSection: true,
  };
}

export function getStoredReportConfig(): ReportConfig {
  const def = getDefaultReportConfig();
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    const validCols = Array.isArray(parsed.selectedColumns) && parsed.selectedColumns.length > 0
      ? parsed.selectedColumns
      : def.selectedColumns;
    return {
      ...def,
      ...parsed,
      selectedColumns: validCols,
    };
  } catch {
    return def;
  }
}

export function saveReportConfig(cfg: ReportConfig): void {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch (e) {
    console.warn('Failed to save report config:', e);
  }
}

export function formatTimestampLocal(ts: number | string | null | undefined): string {
  if (ts === null || ts === undefined || ts === '') return '-';
  const d = typeof ts === 'number' ? new Date(ts) : new Date(String(ts));
  if (Number.isNaN(d.getTime())) return '-';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}:${ss}`;
}

export function formatLocalDateOnly(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatLocalTimeOnly(d: Date = new Date()): string {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function ipNumericValue(ip: string): number {
  return ip.split('.').reduce((acc, octet) => acc * 256 + (parseInt(octet, 10) || 0), 0);
}

export function lookupAlias(
  aliases: Record<string, DeviceAlias> | undefined,
  mac?: string,
  ip?: string
): DeviceAlias | undefined {
  if (!aliases) return undefined;
  const key = normalizeMacKey(mac, ip);
  if (key && aliases[key]) return aliases[key];
  if (ip) {
    const ipKey = `IP:${ip.trim()}`;
    if (aliases[ipKey]) return aliases[ipKey];
  }
  return undefined;
}

export function computeRiskLevel(openPorts: number[]): {
  riskLevel: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  highRiskPorts: number[];
} {
  const highRiskPorts = openPorts.filter((p) => Boolean(HIGH_RISK_PORT_RULES[p]));
  if (highRiskPorts.some((p) => HIGH_RISK_PORT_RULES[p]?.severity === 'CRITICAL')) {
    return { riskLevel: 'CRITICAL', highRiskPorts };
  }
  if (highRiskPorts.some((p) => HIGH_RISK_PORT_RULES[p]?.severity === 'HIGH')) {
    return { riskLevel: 'HIGH', highRiskPorts };
  }
  if (highRiskPorts.length > 0) {
    return { riskLevel: 'MEDIUM', highRiskPorts };
  }
  return { riskLevel: 'LOW', highRiskPorts };
}

export function getColumnValue(
  row: ReportRowColumnSource,
  col: ReportColumnKey,
  _lang: 'ko' | 'en' = 'ko'
): string {
  switch (col) {
    case 'ip':
      return row.ip;
    case 'status':
      return row.status.toUpperCase();
    case 'mac':
      return row.mac;
    case 'vendor':
      return row.vendor;
    case 'chipsetVendor':
      return row.chipsetVendor;
    case 'hostname':
      return row.webTitle ? `${row.hostname} (${row.webTitle})` : row.hostname;
    case 'nameSource':
      return row.nameSource;
    case 'latency':
      return row.latency !== null ? `${row.latency}ms` : '-';
    case 'openPorts':
      return row.openPorts.length > 0 ? row.openPorts.join(', ') : '-';
    case 'deviceType':
      return row.deviceModel ? `${row.deviceType} · ${row.deviceModel}` : row.deviceType;
    case 'os':
      return row.os;
    case 'aliasNotes':
      return row.aliasText;
    case 'switchPort':
      return row.switchPort;
    case 'riskLevel':
      return row.highRiskPorts.length > 0
        ? `${row.riskLevel} (${row.highRiskPorts.join(',')})`
        : 'LOW';
    default:
      return '-';
  }
}

export function getColumnHeader(col: ReportColumnKey, lang: 'ko' | 'en' = 'ko'): string {
  const meta = REPORT_COLUMNS_META.find((m) => m.key === col);
  if (!meta) return col;
  return lang === 'ko' ? meta.labelKo : meta.labelEn;
}

export function sanitizeReportFilenameSegment(raw: string, fallback = 'report'): string {
  const cleaned = String(raw ?? '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export function buildSafeReportFilename(
  dataset: { subnet: string; generatedDateStr: string; scope: ReportScope; license: LicenseInfo },
  format: ReportFormat | AutoExportFormat,
  isFullWorkbook: boolean
): string {
  const safeSubnet = sanitizeReportFilenameSegment(dataset.subnet.replace(/\./g, '_'), 'subnet');
  const datePart = sanitizeReportFilenameSegment(dataset.generatedDateStr, 'date');
  const scopePart = sanitizeReportFilenameSegment(dataset.scope, 'active');
  switch (format) {
    case 'pdf':
      return `GridIPScanner2_${scopePart}_${safeSubnet}_${datePart}.pdf`;
    case 'xlsx':
    case 'excel':
      return isFullWorkbook
        ? `GridIPScanner2_FullReport_${safeSubnet}_${datePart}.xlsx`
        : `GridIPScanner2_Grid_${safeSubnet}_${datePart}.xlsx`;
    case 'csv':
      return `GridIPScanner2_${scopePart}_${safeSubnet}_${datePart}.csv`;
    case 'json':
      return `GridIPScanner2_${scopePart}_${safeSubnet}_${datePart}.json`;
    case 'markdown':
      return `GridIPScanner2_${scopePart}_${safeSubnet}_${datePart}.md`;
    case 'html_grid':
      return `GridIPScanner2_Grid_${safeSubnet}_${datePart}.html`;
    case 'html_audit':
    case 'html':
      return `GridIPScanner2_Audit_${safeSubnet}_${datePart}.html`;
    default:
      return `GridIPScanner2_Report_${safeSubnet}_${datePart}.txt`;
  }
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const DOWNLOAD_REVOKE_DELAY_MS = 60_000;
const MAX_DATA_URI_FALLBACK_BYTES = 20 * 1024 * 1024;

export interface DownloadDispatchResult {
  success: boolean;
  filename: string;
  method: 'android' | 'browser' | 'data-uri';
  location?: string;
}

export function sanitizeDownloadFilename(rawFilename: string, fallback = 'GridIPScanner2_Report.dat'): string {
  const normalized = String(rawFilename ?? '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .split(/[\\/]/)
    .pop() || '';
  const cleaned = normalized
    .replace(/[<>:"|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 140);
  return cleaned || fallback;
}

function triggerAnchorDownload(href: string, filename: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function tryAndroidBridgeSave(bytes: Uint8Array, safeFilename: string, mimeType: string): DownloadDispatchResult | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as { AndroidDownloadBridge?: { saveBase64File?: (f: string, m: string, b: string) => string } }).AndroidDownloadBridge;
  if (!bridge || typeof bridge.saveBase64File !== 'function') return null;

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const base64 = arrayBufferToBase64(copy.buffer);
  const rawResult = bridge.saveBase64File(safeFilename, mimeType, base64);
  if (typeof rawResult === 'string' && rawResult.trim()) {
    try {
      const parsed = JSON.parse(rawResult);
      if (parsed && parsed.success === false) {
        throw new Error(parsed.error || 'Android file save failed');
      }
      return {
        success: true,
        filename: safeFilename,
        method: 'android',
        location: typeof parsed?.location === 'string' ? parsed.location : undefined,
      };
    } catch (err) {
      if (err instanceof SyntaxError) {
        return { success: true, filename: safeFilename, method: 'android' };
      }
      throw err;
    }
  }
  return { success: true, filename: safeFilename, method: 'android' };
}

export function downloadBinaryBlob(
  data: ArrayBuffer | Uint8Array,
  filename: string,
  mimeType: string
): DownloadDispatchResult {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (!bytes || bytes.byteLength === 0) {
    throw new Error('생성할 파일 데이터가 비어 있습니다.');
  }

  const safeFilename = sanitizeDownloadFilename(filename, 'GridIPScanner2_Report.bin');
  const safeMime = (mimeType || 'application/octet-stream').trim();

  const androidRes = tryAndroidBridgeSave(bytes, safeFilename, safeMime);
  if (androidRes) {
    return androidRes;
  }

  if (typeof document === 'undefined') {
    throw new Error('파일 다운로드를 위한 브라우저 환경이 필요합니다.');
  }

  const part: BlobPart = new Uint8Array(bytes);
  const blob = new Blob([part], { type: safeMime });
  const canCreateObjectUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';

  if (canCreateObjectUrl) {
    try {
      const url = URL.createObjectURL(blob);
      triggerAnchorDownload(url, safeFilename);
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore revoke failure
        }
      }, DOWNLOAD_REVOKE_DELAY_MS);
      return { success: true, filename: safeFilename, method: 'browser' };
    } catch (blobErr) {
      if (bytes.byteLength <= MAX_DATA_URI_FALLBACK_BYTES) {
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const dataUri = `data:${safeMime};base64,${arrayBufferToBase64(copy.buffer)}`;
        triggerAnchorDownload(dataUri, safeFilename);
        return { success: true, filename: safeFilename, method: 'data-uri' };
      }
      throw blobErr;
    }
  }

  if (bytes.byteLength <= MAX_DATA_URI_FALLBACK_BYTES) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const dataUri = `data:${safeMime};base64,${arrayBufferToBase64(copy.buffer)}`;
    triggerAnchorDownload(dataUri, safeFilename);
    return { success: true, filename: safeFilename, method: 'data-uri' };
  }

  throw new Error('현재 브라우저 환경에서 파일 다운로드를 시작할 수 없습니다.');
}

export function downloadTextBlob(
  content: string,
  filename: string,
  mimeType: string
): DownloadDispatchResult {
  if (typeof content !== 'string' || content.length === 0) {
    throw new Error('생성할 텍스트 파일 내용이 비어 있습니다.');
  }
  const encoded = new TextEncoder().encode(content);
  return downloadBinaryBlob(encoded, filename, mimeType || 'text/plain;charset=utf-8;');
}

export async function copyReportText(text: string): Promise<boolean> {
  return copyTextToClipboard(text);
}

/**
 * Formats the display subnet/CIDR label for report headers and summaries.
 * Prefers an explicit `cidr`, otherwise inspects `allIps` so multi-/24
 * variable-CIDR scans are not falsely labeled as `.0/24`.
 */
export function formatDatasetCidr(dataset: {
  cidr?: string;
  subnet: string;
  allIps?: string[];
  start?: number;
  end?: number;
}): string {
  const explicit = typeof dataset.cidr === 'string' ? dataset.cidr.trim() : '';
  if (explicit) return explicit;

  const ips = Array.isArray(dataset.allIps) ? dataset.allIps : [];
  if (ips.length > 0) {
    const prefixes = new Set<string>();
    for (const ip of ips) {
      const lastDot = ip.lastIndexOf('.');
      if (lastDot > 0) prefixes.add(ip.slice(0, lastDot));
      if (prefixes.size > 1) break;
    }
    if (prefixes.size > 1) {
      const first = ips[0];
      const last = ips[ips.length - 1];
      return first && last && first !== last ? `${first} ~ ${last}` : `${first || dataset.subnet} (${ips.length} IPs)`;
    }
  }

  return `${dataset.subnet}.0/24`;
}

