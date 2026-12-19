import {
  AutoExportFormat,
  DeviceAlias,
  DiffAnalysisResult,
  DiffItem,
  DiffStatus,
  LicenseInfo,
  ReportBrandingConfig,
  ReportColumnKey,
  ReportConfig,
  ReportFormat,
  ReportScope,
  ReportSortKey,
  ScanResult,
  ScanSnapshot,
} from '../types';
import { classifyDeviceHybrid } from './ouiClassifier';
import { normalizeMacKey } from './deviceAliasManager';
import { CURRENT_APP_VERSION } from './updateChecker';
import { copyTextToClipboard } from './clipboard';

const BRANDING_STORAGE_KEY = 'grid_report_branding_v1';
const CONFIG_STORAGE_KEY = 'grid_report_config_v1';

export const HIGH_RISK_PORT_RULES: Record<
  number,
  { name: string; severity: 'CRITICAL' | 'HIGH' | 'MEDIUM'; threatKo: string; threatEn: string; remediationKo: string; remediationEn: string }
> = {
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
  { key: 'deviceType', labelKo: '기기 분류', labelEn: 'Device Type', defaultVisible: false },
  { key: 'os', labelKo: '추정 OS', labelEn: 'OS', defaultVisible: false },
  { key: 'aliasNotes', labelKo: '별칭 / 메모', labelEn: 'Alias / Notes', defaultVisible: true },
  { key: 'switchPort', labelKo: '스위치 포트 (L2)', labelEn: 'Switch Port (L2)', defaultVisible: false },
  { key: 'riskLevel', labelKo: '보안 위험도', labelEn: 'Risk Level', defaultVisible: true },
];

export const DEFAULT_SELECTED_COLUMNS: ReportColumnKey[] = REPORT_COLUMNS_META.filter((c) => c.defaultVisible).map((c) => c.key);

export const sanitizeCsvCell = (value: unknown): string => {
  const raw = String(value ?? '');
  const safe = raw !== '-' && /^[\s\uFEFF\xA0]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
};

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

export interface PreparedDeviceRow {
  ip: string;
  lastOctet: number;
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
  aliasNickname?: string;
  aliasNotes?: string;
  aliasText: string;
  switchPort: string;
  riskLevel: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  highRiskPorts: number[];
  diffStatus?: DiffStatus;
  diffDetails?: string[];
  hasSecurityRisk?: boolean;
  isConflict?: boolean;
}

export interface HighRiskAlertItem {
  ip: string;
  port: number;
  name: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  threat: string;
  remediation: string;
}

export interface PreparedReportDataset {
  generatedAt: number;
  generatedDateStr: string;
  generatedTimeStr: string;
  lang: 'ko' | 'en';
  scope: ReportScope;
  scopeLabel: string;
  subnet: string;
  start: number;
  end: number;
  searchQuery?: string;
  branding: ReportBrandingConfig;
  license: LicenseInfo;
  kpis: {
    totalScannedIpCount: number;
    activeDeviceCount: number;
    totalDeviceCount: number;
    inactiveCount: number;
    activeRatioPct: string;
    scannedCoveragePct: string;
    scanStartTimestamp: number | null;
    scanEndTimestamp: number | null;
    totalScanDurationMs: number;
    isScanning: boolean;
    totalOpenPorts: number;
    highRiskAlertCount: number;
    identifiedVendorsCount: number;
  };
  vendorBreakdown: { vendor: string; count: number; sharePct: string }[];
  highRiskAlerts: HighRiskAlertItem[];
  diffAnalysis: DiffAnalysisResult | null;
  baselineSnapshot: ScanSnapshot | null;
  rows: PreparedDeviceRow[];
  allIps: string[];
  rawResults: Record<string, ScanResult>;
}

export interface BuildDatasetInput {
  scope: ReportScope;
  sortBy: ReportSortKey;
  sortDir: 'asc' | 'desc';
  subnet: string;
  start: number;
  end: number;
  allIps: string[];
  filteredIps?: string[];
  searchQuery?: string;
  results: Record<string, ScanResult>;
  aliases?: Record<string, DeviceAlias>;
  license: LicenseInfo;
  branding: ReportBrandingConfig;
  baselineSnapshot?: ScanSnapshot | null;
  includeDiffSection?: boolean;
  scanStartTimestamp?: number | null;
  scanEndTimestamp?: number | null;
  totalScanDurationMs?: number;
  totalScannedIpCount?: number;
  isScanning?: boolean;
  lang?: 'ko' | 'en';
  s?: any;
  allowBrandingLogo?: boolean;
  allowDiffCompare?: boolean;
  computeDiffFn?: (
    targetResults: Record<string, ScanResult>,
    baselineResults: Record<string, ScanResult>,
    targetLabel?: string,
    baselineLabel?: string
  ) => DiffAnalysisResult;
}

function ipLastOctet(ip: string): number {
  const parts = ip.split('.');
  const last = parseInt(parts[parts.length - 1] || '0', 10);
  return Number.isFinite(last) ? last : 0;
}

function ipNumericValue(ip: string): number {
  return ip.split('.').reduce((acc, octet) => acc * 256 + (parseInt(octet, 10) || 0), 0);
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

function lookupAlias(aliases: Record<string, DeviceAlias> | undefined, mac?: string, ip?: string): DeviceAlias | undefined {
  if (!aliases) return undefined;
  const key = normalizeMacKey(mac, ip);
  if (key && aliases[key]) return aliases[key];
  if (ip) {
    const ipKey = `IP:${ip.trim()}`;
    if (aliases[ipKey]) return aliases[ipKey];
  }
  return undefined;
}

function computeRiskLevel(openPorts: number[]): { riskLevel: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'; highRiskPorts: number[] } {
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

export function isLicensedExportWorkbook(license: LicenseInfo): boolean {
  const isPaid = (license.tier === 'pro' || license.tier === 'enterprise') && Boolean(license.backendAuthoritative);
  return isPaid && Boolean(license.features?.exportReport);
}

export function buildPreparedReportDataset(input: BuildDatasetInput): PreparedReportDataset {
  const {
    scope,
    sortBy,
    sortDir,
    subnet,
    start,
    end,
    allIps,
    filteredIps,
    searchQuery,
    results,
    aliases,
    license,
    branding,
    baselineSnapshot = null,
    includeDiffSection = true,
    scanStartTimestamp = null,
    scanEndTimestamp = null,
    totalScanDurationMs = 0,
    totalScannedIpCount,
    isScanning = false,
    lang = 'ko',
    s,
    allowBrandingLogo,
    allowDiffCompare,
    computeDiffFn,
  } = input;

  const isKo = lang === 'ko';
  const now = new Date();
  const activeResults = allIps.filter((ip) => results[ip]?.status === 'active');
  const totalDeviceCount = Math.max(allIps.length, activeResults.length, Math.max(0, end - start + 1));

  const scannedInGrid = allIps.filter((ip) => {
    const st = results[ip]?.status;
    return st === 'active' || st === 'inactive';
  }).length;
  const resolvedScannedIps = Math.max(
    activeResults.length,
    typeof totalScannedIpCount === 'number' && Number.isFinite(totalScannedIpCount)
      ? Math.max(0, Math.round(totalScannedIpCount))
      : scannedInGrid > 0
      ? scannedInGrid
      : totalDeviceCount
  );

  const canBrand = allowBrandingLogo !== undefined ? allowBrandingLogo : isLicensedExportWorkbook(license);
  const rawEffectiveBranding = canBrand ? branding : getDefaultBranding(lang);
  const safeLogoUrl = sanitizeImageDataUrl(rawEffectiveBranding.logoDataUrl);
  const effectiveBranding: ReportBrandingConfig = {
    ...rawEffectiveBranding,
    accentColor: sanitizeHexColor(rawEffectiveBranding.accentColor, '#0284c7'),
    logoDataUrl: safeLogoUrl || undefined,
  };

  let diffAnalysis: DiffAnalysisResult | null = null;
  const diffItemByIp: Record<string, DiffItem> = {};
  if (allowDiffCompare && computeDiffFn && baselineSnapshot && (includeDiffSection || scope === 'diff')) {
    diffAnalysis = computeDiffFn(
      results,
      baselineSnapshot.results,
      isKo ? '현재 스캔' : 'Current Scan',
      baselineSnapshot.label
    );
    diffAnalysis.items.forEach((item) => {
      diffItemByIp[item.ip] = item;
    });
  }

  const vendorCounts: Record<string, number> = {};
  let totalOpenPorts = 0;
  const highRiskAlerts: HighRiskAlertItem[] = [];

  activeResults.forEach((ip) => {
    const dev = results[ip]?.device;
    const v = dev?.realVendor || dev?.vendor || 'Unknown Vendor';
    vendorCounts[v] = (vendorCounts[v] || 0) + 1;
    const ports = dev?.openPorts || [];
    totalOpenPorts += ports.length;
    ports.forEach((p) => {
      const rule = HIGH_RISK_PORT_RULES[p];
      if (rule) {
        highRiskAlerts.push({
          ip,
          port: p,
          name: rule.name,
          severity: rule.severity,
          threat: isKo ? rule.threatKo : rule.threatEn,
          remediation: isKo ? rule.remediationKo : rule.remediationEn,
        });
      }
    });
  });

  const vendorBreakdown = Object.entries(vendorCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([vendor, count]) => ({
      vendor,
      count,
      sharePct: activeResults.length > 0 ? ((count / activeResults.length) * 100).toFixed(1) : '0.0',
    }));

  let scopeIps: string[] = [];
  if (scope === 'active' || scope === 'audit' || scope === 'summary') {
    scopeIps = activeResults;
  } else if (scope === 'search') {
    scopeIps = filteredIps && filteredIps.length > 0 ? filteredIps : searchQuery ? [] : allIps;
  } else if (scope === 'diff') {
    if (diffAnalysis) {
      const changed = diffAnalysis.items.filter((i) => i.diffStatus !== 'same');
      scopeIps = (changed.length > 0 ? changed : diffAnalysis.items).map((i) => i.ip);
    } else {
      scopeIps = activeResults;
    }
  } else {
    scopeIps = allIps;
  }

  const rows: PreparedDeviceRow[] = scopeIps.map((ip) => {
    const curResult = results[ip];
    const diffEntry = diffItemByIp[ip];
    const effectiveDevice = curResult?.device || (diffEntry?.diffStatus === 'offline' ? diffEntry.previous?.device : undefined);
    const status = curResult?.status || (diffEntry?.diffStatus === 'offline' ? 'offline' : 'idle');
    const ports = effectiveDevice?.openPorts || [];
    const { riskLevel, highRiskPorts } = computeRiskLevel(ports);
    const classification = effectiveDevice
      ? classifyDeviceHybrid(effectiveDevice.vendor || '', ports, s, {
          ip,
          hostname: effectiveDevice.hostname,
          mdns: effectiveDevice.mdns,
          webTitle: effectiveDevice.webTitle,
          upnp: effectiveDevice.upnp,
          snmp: effectiveDevice.snmp,
          mac: effectiveDevice.mac,
          realVendor: effectiveDevice.realVendor,
          chipsetVendor: effectiveDevice.chipsetVendor,
          vendorSource: effectiveDevice.vendorSource,
          ouiBlockType: effectiveDevice.ouiBlockType,
          ouiPrefix: effectiveDevice.ouiPrefix,
          isRandomizedMac: effectiveDevice.isRandomizedMac,
          lang,
        })
      : null;

    const aliasObj = lookupAlias(aliases, effectiveDevice?.mac, ip);
    const aliasNickname = aliasObj?.nickname || effectiveDevice?.customNickname || '';
    const aliasNotes = aliasObj?.notes || effectiveDevice?.notes || '';
    const aliasText = [aliasNickname, aliasNotes].filter(Boolean).join(' · ');

    const primaryVendor = effectiveDevice?.realVendor && effectiveDevice.realVendor !== effectiveDevice.vendor
      ? `${effectiveDevice.realVendor} (${effectiveDevice.vendor})`
      : effectiveDevice?.vendor || (status === 'active' ? 'Unknown' : '-');

    return {
      ip,
      lastOctet: ipLastOctet(ip),
      status,
      mac: effectiveDevice?.mac || '-',
      vendor: primaryVendor,
      chipsetVendor: effectiveDevice?.chipsetVendor || effectiveDevice?.vendor || '-',
      hostname: effectiveDevice?.hostname || '-',
      webTitle: effectiveDevice?.webTitle,
      nameSource: effectiveDevice?.nameSource || 'UNKNOWN',
      latency: status === 'active' ? (effectiveDevice?.latency ?? 0) : null,
      openPorts: ports,
      deviceType: classification?.type || '-',
      os: classification?.os || '-',
      deviceModel: effectiveDevice?.deviceModel || classification?.model,
      aliasNickname,
      aliasNotes,
      aliasText: aliasText || '-',
      switchPort: effectiveDevice?.switchPort
        ? `${effectiveDevice.switchName || effectiveDevice.switchIp || 'Switch'} · ${effectiveDevice.switchPort}${
            effectiveDevice.switchVlanId ? ` (VLAN ${effectiveDevice.switchVlanId})` : ''
          }`
        : '-',
      riskLevel,
      highRiskPorts,
      diffStatus: diffEntry?.diffStatus,
      diffDetails: diffEntry?.changeDetails,
      hasSecurityRisk: diffEntry?.hasSecurityRisk || highRiskPorts.length > 0,
      isConflict: Boolean(curResult?.isConflict || effectiveDevice?.isConflict),
    };
  });

  const riskRank: Record<PreparedDeviceRow['riskLevel'], number> = {
    CRITICAL: 3,
    HIGH: 2,
    MEDIUM: 1,
    LOW: 0,
  };
  const statusRank = (st: string) => (st === 'active' ? 0 : st === 'offline' ? 1 : st === 'inactive' ? 2 : 3);

  rows.sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'ip') {
      cmp = ipNumericValue(a.ip) - ipNumericValue(b.ip);
    } else if (sortBy === 'status') {
      cmp = statusRank(a.status) - statusRank(b.status) || ipNumericValue(a.ip) - ipNumericValue(b.ip);
    } else if (sortBy === 'hostname') {
      cmp = a.hostname.localeCompare(b.hostname) || ipNumericValue(a.ip) - ipNumericValue(b.ip);
    } else if (sortBy === 'latency') {
      const la = a.latency === null ? Number.MAX_SAFE_INTEGER : a.latency;
      const lb = b.latency === null ? Number.MAX_SAFE_INTEGER : b.latency;
      cmp = la - lb || ipNumericValue(a.ip) - ipNumericValue(b.ip);
    } else if (sortBy === 'ports') {
      cmp = b.openPorts.length - a.openPorts.length || ipNumericValue(a.ip) - ipNumericValue(b.ip);
    } else if (sortBy === 'risk') {
      cmp = riskRank[b.riskLevel] - riskRank[a.riskLevel] || b.highRiskPorts.length - a.highRiskPorts.length || ipNumericValue(a.ip) - ipNumericValue(b.ip);
    }
    return sortDir === 'desc' ? -cmp : cmp;
  });

  const scopeLabelsKo: Record<ReportScope, string> = {
    summary: '핵심 스캔 요약',
    active: '온라인 활성 장비',
    search: searchQuery ? `검색/필터 결과 ("${searchQuery}")` : '현재 필터링 목록',
    all: '전체 서브넷 대역',
    audit: '정밀 보안 감사',
    diff: '스냅샷 변화 비교',
  };
  const scopeLabelsEn: Record<ReportScope, string> = {
    summary: 'Executive Summary',
    active: 'Active Devices',
    search: searchQuery ? `Search Results ("${searchQuery}")` : 'Filtered Devices',
    all: 'Full Subnet Range',
    audit: 'Security Audit',
    diff: 'Snapshot Diff Comparison',
  };

  const activeRatioPct = totalDeviceCount > 0 ? ((activeResults.length / totalDeviceCount) * 100).toFixed(1) : '0.0';
  const scannedCoveragePct = totalDeviceCount > 0 ? Math.min(100, (resolvedScannedIps / totalDeviceCount) * 100).toFixed(1) : '0.0';

  return {
    generatedAt: now.getTime(),
    generatedDateStr: formatLocalDateOnly(now),
    generatedTimeStr: formatLocalTimeOnly(now),
    lang,
    scope,
    scopeLabel: isKo ? scopeLabelsKo[scope] : scopeLabelsEn[scope],
    subnet,
    start,
    end,
    searchQuery,
    branding: effectiveBranding,
    license,
    kpis: {
      totalScannedIpCount: resolvedScannedIps,
      activeDeviceCount: activeResults.length,
      totalDeviceCount,
      inactiveCount: Math.max(0, resolvedScannedIps - activeResults.length),
      activeRatioPct,
      scannedCoveragePct,
      scanStartTimestamp,
      scanEndTimestamp,
      totalScanDurationMs: Math.max(0, totalScanDurationMs),
      isScanning,
      totalOpenPorts,
      highRiskAlertCount: highRiskAlerts.length,
      identifiedVendorsCount: vendorBreakdown.length,
    },
    vendorBreakdown,
    highRiskAlerts,
    diffAnalysis,
    baselineSnapshot: diffAnalysis ? baselineSnapshot : null,
    rows,
    allIps,
    rawResults: results,
  };
}

export function getColumnValue(row: PreparedDeviceRow, col: ReportColumnKey, lang: 'ko' | 'en' = 'ko'): string {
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
        : lang === 'ko'
        ? 'LOW'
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

export function generateJsonReportString(dataset: PreparedReportDataset, config: ReportConfig): string {
  const cols = config.selectedColumns.length > 0 ? config.selectedColumns : DEFAULT_SELECTED_COLUMNS;
  const payload = {
    schemaVersion: '2.0',
    appVersion: CURRENT_APP_VERSION,
    generatedAt: new Date(dataset.generatedAt).toISOString(),
    branding: {
      reportTitle: dataset.branding.reportTitle,
      reportSubtitle: dataset.branding.reportSubtitle,
      organizationName: dataset.branding.organizationName,
      auditorName: dataset.branding.auditorName,
      classification: dataset.branding.classificationLabel,
    },
    scanSummary: {
      subnet: `${dataset.subnet}.0/24`,
      range: `${dataset.subnet}.${dataset.start} - ${dataset.subnet}.${dataset.end}`,
      scope: dataset.scope,
      scopeLabel: dataset.scopeLabel,
      totalScannedIpCount: dataset.kpis.totalScannedIpCount,
      activeDeviceCount: dataset.kpis.activeDeviceCount,
      totalDeviceCount: dataset.kpis.totalDeviceCount,
      activeRatioPct: Number(dataset.kpis.activeRatioPct),
      scanStartTimestamp: dataset.kpis.scanStartTimestamp
        ? new Date(dataset.kpis.scanStartTimestamp).toISOString()
        : null,
      scanEndTimestamp: dataset.kpis.scanEndTimestamp
        ? new Date(dataset.kpis.scanEndTimestamp).toISOString()
        : null,
      totalScanDurationMs: dataset.kpis.totalScanDurationMs,
    },
    analytics: {
      totalOpenPorts: dataset.kpis.totalOpenPorts,
      highRiskAlertCount: dataset.kpis.highRiskAlertCount,
      vendorBreakdown: dataset.vendorBreakdown,
      highRiskAlerts: dataset.highRiskAlerts,
    },
    diff: dataset.diffAnalysis
      ? {
          baselineName: dataset.diffAnalysis.baselineName,
          targetName: dataset.diffAnalysis.targetName,
          summary: dataset.diffAnalysis.summary,
          changes: dataset.diffAnalysis.items
            .filter((i) => i.diffStatus !== 'same')
            .map((i) => ({
              ip: i.ip,
              status: i.diffStatus,
              category: i.category,
              hasSecurityRisk: Boolean(i.hasSecurityRisk),
              details: i.changeDetails,
            })),
        }
      : null,
    columns: cols,
    devices: dataset.rows.map((row) => {
      const obj: Record<string, unknown> = {};
      cols.forEach((col) => {
        if (col === 'openPorts') {
          obj[col] = row.openPorts;
        } else if (col === 'latency') {
          obj[col] = row.latency;
        } else {
          obj[col] = getColumnValue(row, col, dataset.lang);
        }
      });
      if (row.diffStatus) {
        obj.diffStatus = row.diffStatus;
        obj.diffDetails = row.diffDetails || [];
      }
      return obj;
    }),
  };

  return JSON.stringify(payload, null, 2);
}

export function generateMarkdownReportString(dataset: PreparedReportDataset, config: ReportConfig): string {
  const isKo = dataset.lang === 'ko';
  const cols = config.selectedColumns.length > 0 ? config.selectedColumns : DEFAULT_SELECTED_COLUMNS;
  const startLabel = formatTimestampLocal(dataset.kpis.scanStartTimestamp);
  const endLabel = dataset.kpis.isScanning && !dataset.kpis.scanEndTimestamp
    ? isKo ? '진행 중' : 'In Progress'
    : formatTimestampLocal(dataset.kpis.scanEndTimestamp);
  const durationSec = (dataset.kpis.totalScanDurationMs / 1000).toFixed(2);

  const lines: string[] = [];
  lines.push(`# ${dataset.branding.reportTitle}`);
  if (dataset.branding.reportSubtitle) {
    lines.push(`> ${dataset.branding.reportSubtitle}`);
  }
  lines.push('');
  lines.push(`- **${isKo ? '기관/조직' : 'Organization'}**: ${dataset.branding.organizationName}`);
  lines.push(`- **${isKo ? '작성자/감사자' : 'Auditor'}**: ${dataset.branding.auditorName} | **${isKo ? '분류' : 'Classification'}**: \`${dataset.branding.classificationLabel}\``);
  lines.push(`- **${isKo ? '대상 서브넷' : 'Subnet'}**: \`${dataset.subnet}.0/24\` (${dataset.subnet}.${dataset.start} ~ .${dataset.end}) | **${isKo ? '범위' : 'Scope'}**: ${dataset.scopeLabel}`);
  lines.push(`- **${isKo ? '생성 일시' : 'Generated At'}**: ${dataset.generatedDateStr} ${dataset.generatedTimeStr}`);
  lines.push('');
  lines.push(`## 1. ${isKo ? '핵심 스캔 요약 통계' : 'Executive Scan Summary'}`);
  lines.push('');
  lines.push(`| ${isKo ? '지표' : 'Metric'} | ${isKo ? '값' : 'Value'} |`);
  lines.push('| :--- | :--- |');
  lines.push(`| ${isKo ? '총 스캔 IP 수' : 'Total Scanned IP Count'} | ${dataset.kpis.totalScannedIpCount} IPs (${dataset.kpis.scannedCoveragePct}%) |`);
  lines.push(`| ${isKo ? '활성 / 전체 단말' : 'Active vs Total Devices'} | ${dataset.kpis.activeDeviceCount} / ${dataset.kpis.totalDeviceCount} (${dataset.kpis.activeRatioPct}%) |`);
  lines.push(`| ${isKo ? '스캔 시작 시각' : 'Scan Start Timestamp'} | ${startLabel} |`);
  lines.push(`| ${isKo ? '스캔 종료 시각' : 'Scan End Timestamp'} | ${endLabel} |`);
  lines.push(`| ${isKo ? '총 스캔 소요 시간' : 'Total Duration'} | ${durationSec}s (${dataset.kpis.totalScanDurationMs}ms) |`);
  lines.push(`| ${isKo ? '보안 주의 포트 알림' : 'High-Risk Port Alerts'} | ${dataset.kpis.highRiskAlertCount} |`);

  if (dataset.highRiskAlerts.length > 0) {
    lines.push('');
    lines.push(`## 2. ${isKo ? '보안 위험 포트 탐지 내역' : 'High-Risk Port Findings'}`);
    lines.push('');
    lines.push(`| IP | Port | ${isKo ? '서비스' : 'Service'} | ${isKo ? '심각도' : 'Severity'} | ${isKo ? '권고 조치' : 'Remediation'} |`);
    lines.push('| :--- | :--- | :--- | :--- | :--- |');
    dataset.highRiskAlerts.forEach((h) => {
      lines.push(`| ${h.ip} | ${h.port} | ${h.name} | **${h.severity}** | ${h.remediation.replace(/\|/g, '/')} |`);
    });
  }

  if (dataset.diffAnalysis) {
    const sDiff = dataset.diffAnalysis.summary;
    const changedItems = dataset.diffAnalysis.items.filter((i) => i.diffStatus !== 'same');
    lines.push('');
    lines.push(`## ${dataset.highRiskAlerts.length > 0 ? '3' : '2'}. ${isKo ? '스냅샷 변화 비교 (Snapshot Diff)' : 'Snapshot Diff Comparison'}`);
    lines.push('');
    lines.push(
      `> ${isKo ? '기준 스냅샷' : 'Baseline'}: **${dataset.diffAnalysis.baselineName}** · ` +
        `+NEW: **${sDiff.newCount}** | -OFFLINE: **${sDiff.offlineCount}** | !CHANGED: **${sDiff.changedCount}** | =SAME: **${sDiff.sameCount}**`
    );
    if (changedItems.length > 0) {
      lines.push('');
      lines.push(`| IP | Diff | ${isKo ? '변동 상세' : 'Details'} |`);
      lines.push('| :--- | :--- | :--- |');
      changedItems.slice(0, 80).forEach((item) => {
        lines.push(`| ${item.ip} | \`${item.diffStatus.toUpperCase()}\` | ${item.changeDetails.join(' ; ').replace(/\|/g, '/')} |`);
      });
    }
  }

  const invSectionNum = 2 + (dataset.highRiskAlerts.length > 0 ? 1 : 0) + (dataset.diffAnalysis ? 1 : 0);
  lines.push('');
  lines.push(`## ${invSectionNum}. ${isKo ? '노드 인벤토리 목록' : 'Device Inventory'} (${dataset.rows.length})`);
  lines.push('');
  const headers = cols.map((c) => getColumnHeader(c, dataset.lang));
  if (dataset.diffAnalysis) {
    headers.push('Diff');
  }
  lines.push(`| ${headers.join(' | ')} |`);
  lines.push(`| ${headers.map(() => ':---').join(' | ')} |`);
  dataset.rows.forEach((row) => {
    const cells = cols.map((c) => getColumnValue(row, c, dataset.lang).replace(/\|/g, '/').replace(/\n/g, ' '));
    if (dataset.diffAnalysis) {
      cells.push(row.diffStatus ? row.diffStatus.toUpperCase() : '-');
    }
    lines.push(`| ${cells.join(' | ')} |`);
  });

  lines.push('');
  lines.push(`---`);
  lines.push(`*${dataset.branding.footerNote}*`);
  return lines.join('\n');
}

export function generateCsvReportString(dataset: PreparedReportDataset, config: ReportConfig): string {
  const isKo = dataset.lang === 'ko';
  const cols = config.selectedColumns.length > 0 ? config.selectedColumns : DEFAULT_SELECTED_COLUMNS;
  const esc = sanitizeCsvCell;

  const metaLines = [
    esc(dataset.branding.reportTitle),
    esc(`${isKo ? '기관' : 'Organization'}: ${dataset.branding.organizationName} | ${isKo ? '작성자' : 'Auditor'}: ${dataset.branding.auditorName}`),
    esc(`${isKo ? '생성 일시' : 'Generated'}: ${dataset.generatedDateStr} ${dataset.generatedTimeStr}`),
    esc(`${isKo ? '서브넷' : 'Subnet'}: ${dataset.subnet}.0/24 (${dataset.subnet}.${dataset.start}-${dataset.end}) | ${isKo ? '범위' : 'Scope'}: ${dataset.scopeLabel}`),
    esc(
      `${isKo ? '총 스캔 IP' : 'Total Scanned IPs'}: ${dataset.kpis.totalScannedIpCount} | ${isKo ? '활성/전체 단말' : 'Active/Total'}: ${dataset.kpis.activeDeviceCount}/${dataset.kpis.totalDeviceCount} | ${isKo ? '스캔 시작' : 'Start'}: ${formatTimestampLocal(dataset.kpis.scanStartTimestamp)} | ${isKo ? '스캔 종료' : 'End'}: ${formatTimestampLocal(dataset.kpis.scanEndTimestamp)}`
    ),
    '',
  ];

  const headers = cols.map((c) => esc(getColumnHeader(c, dataset.lang)));
  if (dataset.diffAnalysis) {
    headers.push(esc('Diff Status'), esc(isKo ? '변동 상세' : 'Diff Details'));
  }

  const dataRows = dataset.rows.map((row) => {
    const vals = cols.map((c) => esc(getColumnValue(row, c, dataset.lang)));
    if (dataset.diffAnalysis) {
      vals.push(esc(row.diffStatus ? row.diffStatus.toUpperCase() : '-'));
      vals.push(esc((row.diffDetails || []).join(' | ')));
    }
    return vals.join(',');
  });

  return '\ufeff' + [...metaLines, headers.join(','), ...dataRows].join('\r\n');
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

export const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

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

export function formatGridOctetLabel(octet: number): string {
  return `.${octet}`;
}

export function resolveGridCellLabel(
  result: { status?: string; device?: { hostname?: unknown; realVendor?: unknown; vendor?: unknown } } | undefined,
  isActive: boolean,
  maxLength = 18
): string {
  const candidate =
    normalizeExcelText(result?.device?.hostname) ||
    normalizeExcelText(result?.device?.realVendor) ||
    normalizeExcelText(result?.device?.vendor) ||
    (isActive ? 'ONLINE' : '-');
  return candidate.slice(0, maxLength);
}

export function applyXlsxStyle(
  cell: any,
  opts: {
    font?: Record<string, unknown>;
    fillColor?: string;
    alignment?: Record<string, unknown>;
    borderColor?: string;
    numFmt?: string;
  }
) {
  if (opts.font) cell.font = opts.font;
  if (opts.fillColor) {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: opts.fillColor },
    };
  }
  if (opts.alignment) cell.alignment = opts.alignment;
  if (opts.borderColor) {
    const borderSide = { style: 'thin', color: { argb: opts.borderColor } };
    cell.border = { top: borderSide, bottom: borderSide, left: borderSide, right: borderSide };
  }
  if (opts.numFmt !== undefined) {
    cell.numFmt = opts.numFmt;
  }
}

export function buildGrid16x16XmlRows(dataset: PreparedReportDataset): string[] {
  const cell = (val: unknown, styleId = 'Default', type: 'String' | 'Number' = 'String', mergeAcross = 0) => {
    const mergeAttr = mergeAcross > 0 ? ` ss:MergeAcross="${mergeAcross}"` : '';
    const raw = type === 'String' ? neutralizeExcelFormula(String(val ?? '')) : val;
    return `<Cell ss:StyleID="${styleId}"${mergeAttr}><Data ss:Type="${type}">${escapeXml(raw)}</Data></Cell>`;
  };
  const gridRows: string[] = [
    `<Row ss:Height="24">${cell(`GRID 16x16 MAP — ${dataset.subnet}.0/24 (${dataset.kpis.activeDeviceCount} active)`, 'Title', 'String', 15)}</Row>`,
    `<Row ss:Height="10"></Row>`,
  ];
  for (let i = 0; i < 16; i++) {
    let octetRow = '<Row ss:Height="20">';
    let hostRow = '<Row ss:Height="18">';
    for (let j = 0; j < 16; j++) {
      const octet = dataset.start + i * 16 + j;
      if (octet > dataset.end) {
        octetRow += cell('', 'GridEmpty');
        hostRow += cell('', 'GridEmpty');
      } else {
        const ip = `${dataset.subnet}.${octet}`;
        const r = dataset.rawResults[ip];
        const isActive = r?.status === 'active';
        const hasRisk = (r?.device?.openPorts || []).some((p) => Boolean(HIGH_RISK_PORT_RULES[p]));
        const style = !isActive ? 'GridIdle' : hasRisk ? 'GridRisk' : 'GridActive';
        octetRow += cell(formatGridOctetLabel(octet), style, 'String');
        hostRow += cell(resolveGridCellLabel(r, isActive), style, 'String');
      }
    }
    octetRow += '</Row>';
    hostRow += '</Row>';
    gridRows.push(octetRow, hostRow);
  }
  return gridRows;
}

export const EXCEL_XML_STYLES_BLOCK = `
  <Styles>
    <Style ss:ID="Default"><Alignment ss:Vertical="Center"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="Title"><Alignment ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="14" ss:Color="#0F172A"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="SubTitle"><Alignment ss:Vertical="Center"/><Font ss:Size="10" ss:Color="#64748B"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="Header"><Alignment ss:Vertical="Center"/><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0F172A" ss:Pattern="Solid"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="Label"><Font ss:Bold="1" ss:Color="#334155"/><Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="Mono"><Font ss:FontName="Consolas" ss:Color="#0F172A"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="Number"><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><Font ss:FontName="Consolas" ss:Bold="1" ss:Color="#0284C7"/></Style>
    <Style ss:ID="Accent"><Font ss:Bold="1" ss:Color="#0284C7"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="Safe"><Font ss:Bold="1" ss:Color="#059669"/><Interior ss:Color="#ECFDF5" ss:Pattern="Solid"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="SafeNumber"><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><Font ss:Bold="1" ss:Color="#059669"/><Interior ss:Color="#ECFDF5" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Risk"><Font ss:Bold="1" ss:Color="#E11D48"/><Interior ss:Color="#FFF1F2" ss:Pattern="Solid"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="RiskNumber"><Alignment ss:Horizontal="Right" ss:Vertical="Center"/><Font ss:Bold="1" ss:Color="#E11D48"/><Interior ss:Color="#FFF1F2" ss:Pattern="Solid"/></Style>
    <Style ss:ID="RiskRow"><Font ss:Color="#9F1239"/><Interior ss:Color="#FFF1F2" ss:Pattern="Solid"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="Muted"><Font ss:Color="#94A3B8"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="GridActive"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#A7F3D0"/><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#A7F3D0"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#A7F3D0"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#A7F3D0"/></Borders><Font ss:Bold="1" ss:Size="9" ss:Color="#065F46"/><Interior ss:Color="#D1FAE5" ss:Pattern="Solid"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="GridRisk"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FECDD3"/><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FECDD3"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FECDD3"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FECDD3"/></Borders><Font ss:Bold="1" ss:Size="9" ss:Color="#9F1239"/><Interior ss:Color="#FFE4E6" ss:Pattern="Solid"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="GridIdle"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Borders><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/></Borders><Font ss:Size="9" ss:Color="#64748B"/><Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/><NumberFormat ss:Format="@"/></Style>
    <Style ss:ID="GridEmpty"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Borders><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/></Borders><Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/><NumberFormat ss:Format="@"/></Style>
  </Styles>`;

export function generateBasicGridExcelXml(dataset: PreparedReportDataset, _config?: ReportConfig): string {
  void _config;
  const gridRows = buildGrid16x16XmlRows(dataset);
  const gridWorksheetXml = `
  <Worksheet ss:Name="Grid_16x16">
    <Table>
      ${Array.from({ length: 16 }, () => '<Column ss:Width="96"/>').join('')}
      ${gridRows.join('')}
    </Table>
  </Worksheet>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${EXCEL_XML_STYLES_BLOCK}${gridWorksheetXml}
</Workbook>`;
}

export function populateXlsxGridWorksheet(workbook: any, dataset: PreparedReportDataset, sheetName: string): void {
  const ws = workbook.addWorksheet(sheetName);
  ws.columns = Array.from({ length: 16 }, () => ({ width: 17, style: { numFmt: '@' } }));

  const titleRow = ws.addRow([`GRID 16x16 MAP — ${dataset.subnet}.0/24 (${dataset.kpis.activeDeviceCount} active)`]);
  titleRow.height = 24;
  ws.mergeCells(1, 1, 1, 16);
  applyXlsxStyle(titleRow.getCell(1), {
    font: { bold: true, size: 13, color: { argb: 'FF0F172A' } },
    alignment: { vertical: 'middle' },
    numFmt: '@',
  });

  const spacer = ws.addRow([]);
  spacer.height = 10;

  for (let i = 0; i < 16; i++) {
    const octetValues: string[] = [];
    const hostValues: string[] = [];
    const styles: ('empty' | 'idle' | 'risk' | 'active')[] = [];

    for (let j = 0; j < 16; j++) {
      const octet = dataset.start + i * 16 + j;
      if (octet > dataset.end) {
        octetValues.push('');
        hostValues.push('');
        styles.push('empty');
      } else {
        const ip = `${dataset.subnet}.${octet}`;
        const r = dataset.rawResults[ip];
        const isActive = r?.status === 'active';
        const hasRisk = (r?.device?.openPorts || []).some((p) => Boolean(HIGH_RISK_PORT_RULES[p]));
        styles.push(!isActive ? 'idle' : hasRisk ? 'risk' : 'active');
        octetValues.push(formatGridOctetLabel(octet));
        hostValues.push(neutralizeExcelFormula(resolveGridCellLabel(r, isActive)));
      }
    }

    const octetRow = ws.addRow(octetValues);
    octetRow.height = 20;
    const hostRow = ws.addRow(hostValues);
    hostRow.height = 24;

    for (let j = 0; j < 16; j++) {
      const st = styles[j];
      const styleCfg =
        st === 'active'
          ? {
              font: { bold: true, size: 9, color: { argb: 'FF065F46' } },
              fillColor: 'FFD1FAE5',
              borderColor: 'FFA7F3D0',
            }
          : st === 'risk'
          ? {
              font: { bold: true, size: 9, color: { argb: 'FF9F1239' } },
              fillColor: 'FFFFE4E6',
              borderColor: 'FFFECDD3',
            }
          : st === 'idle'
          ? {
              font: { size: 9, color: { argb: 'FF64748B' } },
              fillColor: 'FFF8FAFC',
              borderColor: 'FFE2E8F0',
            }
          : {
              font: { size: 9, color: { argb: 'FF94A3B8' } },
              fillColor: 'FFF1F5F9',
              borderColor: 'FFE2E8F0',
            };
      const alignment = { horizontal: 'center', vertical: 'middle' };
      applyXlsxStyle(octetRow.getCell(j + 1), { ...styleCfg, alignment, numFmt: '@' });
      applyXlsxStyle(hostRow.getCell(j + 1), { ...styleCfg, alignment: { ...alignment, wrapText: true }, numFmt: '@' });
    }
  }
}

export function injectIgnoredErrorIntoWorksheetXml(xml: string, sqref: string): string {
  if (!sqref || xml.includes('<ignoredErrors')) return xml;
  const safeSqref = escapeXml(sqref);
  const block = `<ignoredErrors><ignoredError sqref="${safeSqref}" numberStoredAsText="1"/></ignoredErrors>`;
  // Insert strictly before CT_Worksheet elements that follow <ignoredErrors> in ECMA-376.
  const markers = ['<smartTags', '<drawing', '<legacyDrawing', '<tableParts', '<extLst', '</worksheet>'];
  let insertIdx = -1;
  for (const marker of markers) {
    const idx = xml.indexOf(marker);
    if (idx !== -1 && (insertIdx === -1 || idx < insertIdx)) {
      insertIdx = idx;
    }
  }
  if (insertIdx === -1) return xml;
  return xml.slice(0, insertIdx) + block + xml.slice(insertIdx);
}

export async function applyXlsxIgnoreNumberAsTextErrors(
  rawBuf: ArrayBuffer | Uint8Array,
  ranges: Array<{ sheetIndex: number; sqref: string }>
): Promise<ArrayBuffer> {
  const fallback =
    rawBuf instanceof ArrayBuffer
      ? rawBuf
      : (rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + rawBuf.byteLength) as ArrayBuffer);
  if (ranges.length === 0) return fallback;
  try {
    const JSZipModule = await import('jszip');
    const JSZip = (JSZipModule as any).default ?? JSZipModule;
    const zip = await JSZip.loadAsync(fallback);
    let modified = false;
    for (const r of ranges) {
      const path = `xl/worksheets/sheet${r.sheetIndex}.xml`;
      const file = zip.file(path);
      if (!file) continue;
      const xml = await file.async('string');
      const nextXml = injectIgnoredErrorIntoWorksheetXml(xml, r.sqref);
      if (nextXml !== xml) {
        zip.file(path, nextXml);
        modified = true;
      }
    }
    if (!modified) return fallback;
    return (await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })) as ArrayBuffer;
  } catch (err) {
    console.warn('Skipped XLSX ignoredErrors post-processing:', err);
    return fallback;
  }
}

export async function generateBasicGridXlsxBuffer(dataset: PreparedReportDataset, _config?: ReportConfig): Promise<ArrayBuffer> {
  void _config;
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (ExcelJSModule as any).default ?? ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Grid IP Scanner2 (AhBiYout)';
  workbook.created = new Date();
  populateXlsxGridWorksheet(workbook, dataset, 'Grid_16x16');
  const rawBuf = await workbook.xlsx.writeBuffer();
  return applyXlsxIgnoreNumberAsTextErrors(rawBuf, [{ sheetIndex: 1, sqref: 'A3:P34' }]);
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateInteractiveGridHtml(
  dataset: PreparedReportDataset,
  localIp?: string
): string {
  const isKo = dataset.lang === 'ko';
  const diffMap = dataset.diffAnalysis?.diffMap || {};
  const activeSet = new Set(dataset.rows.map((r) => r.ip));

  return `<!DOCTYPE html>
<html lang="${dataset.lang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(dataset.branding.reportTitle)} - Grid Map</title>
  <style>
    :root { --bg: #0f172a; --card: #1e293b; --text: #f1f5f9; --muted: #94a3b8; --accent: ${sanitizeHexColor(dataset.branding.accentColor, '#0284c7')}; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Malgun Gothic', 'Segoe UI', sans-serif; background: var(--bg); color: var(--text); margin: 0; padding: 32px; display: flex; flex-direction: column; align-items: center; }
    .wrap { width: 100%; max-width: 1040px; }
    header { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; border-bottom: 1px solid #334155; padding-bottom: 16px; margin-bottom: 20px; }
    .brand { display: flex; align-items: center; gap: 14px; }
    .brand img { max-height: 44px; max-width: 120px; border-radius: 6px; background: #fff; padding: 3px; }
    h1 { margin: 0; font-size: 22px; font-weight: 800; }
    .sub { margin: 3px 0 0; font-size: 12px; color: var(--muted); }
    .meta { text-align: right; font-size: 11px; color: var(--muted); font-family: monospace; line-height: 1.6; }
    .kpi { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .kpi-box { background: var(--card); border: 1px solid #334155; border-radius: 8px; padding: 10px 12px; }
    .kpi-lbl { font-size: 10px; color: var(--muted); font-weight: 700; text-transform: uppercase; }
    .kpi-val { font-size: 17px; font-weight: 800; font-family: monospace; margin-top: 3px; }
    .grid { display: grid; grid-template-columns: repeat(16, 1fr); gap: 4px; background: #020617; padding: 10px; border-radius: 10px; border: 1px solid #1e293b; }
    .cell { aspect-ratio: 1; border-radius: 4px; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; font-family: monospace; position: relative; border: 1px solid #1e293b; color: #475569; background: #0f172a; transition: transform 0.15s; }
    .cell.active { background: rgba(16, 185, 129, 0.16); border-color: rgba(16, 185, 129, 0.45); color: #34d399; }
    .cell.risk { background: rgba(244, 63, 94, 0.18); border-color: rgba(244, 63, 94, 0.55); color: #fb7185; }
    .cell.diff-new { box-shadow: inset 0 0 0 2px #10b981; }
    .cell.diff-changed { box-shadow: inset 0 0 0 2px #f59e0b; }
    .cell.diff-offline { background: rgba(244, 63, 94, 0.08); border-color: rgba(244, 63, 94, 0.4); color: #fda4af; }
    .cell.local { box-shadow: inset 0 0 0 2px #38bdf8; }
    .cell.dimmed { opacity: 0.25; }
    .cell:hover { transform: scale(1.18); z-index: 20; border-color: #fff; }
    .tip { position: absolute; bottom: 115%; left: 50%; transform: translateX(-50%); background: #020617; border: 1px solid #475569; padding: 8px 10px; border-radius: 6px; width: 200px; font-size: 10.5px; color: #f8fafc; display: none; pointer-events: none; z-index: 50; box-shadow: 0 10px 25px rgba(0,0,0,0.5); text-align: left; }
    .cell:hover .tip { display: block; }
    .legend { margin-top: 16px; display: flex; flex-wrap: wrap; gap: 16px; font-size: 11px; color: var(--muted); }
    footer { margin-top: 28px; font-size: 11px; color: #64748b; width: 100%; display: flex; justify-content: space-between; border-top: 1px solid #1e293b; padding-top: 12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="brand">
        ${sanitizeImageDataUrl(dataset.branding.logoDataUrl) ? `<img src="${escapeHtml(sanitizeImageDataUrl(dataset.branding.logoDataUrl))}" alt="Logo">` : ''}
        <div>
          <h1>${escapeHtml(dataset.branding.reportTitle)}</h1>
          <p class="sub">${escapeHtml(dataset.branding.organizationName)} &bull; ${escapeHtml(dataset.scopeLabel)}</p>
        </div>
      </div>
      <div class="meta">
        <div>${escapeHtml(dataset.subnet)}.0/24 (${escapeHtml(dataset.subnet)}.${dataset.start}~.${dataset.end})</div>
        <div>${escapeHtml(dataset.generatedDateStr)} ${escapeHtml(dataset.generatedTimeStr)}</div>
      </div>
    </header>

    <div class="kpi">
      <div class="kpi-box"><div class="kpi-lbl">${isKo ? '총 스캔 IP' : 'Scanned IPs'}</div><div class="kpi-val">${dataset.kpis.totalScannedIpCount}</div></div>
      <div class="kpi-box"><div class="kpi-lbl">${isKo ? '활성 / 전체' : 'Active / Total'}</div><div class="kpi-val" style="color:#34d399">${dataset.kpis.activeDeviceCount} / ${dataset.kpis.totalDeviceCount}</div></div>
      <div class="kpi-box"><div class="kpi-lbl">${isKo ? '보안 주의 포트' : 'Risk Alerts'}</div><div class="kpi-val" style="color:${dataset.kpis.highRiskAlertCount > 0 ? '#fb7185' : '#34d399'}">${dataset.kpis.highRiskAlertCount}</div></div>
      <div class="kpi-box"><div class="kpi-lbl">${isKo ? '소요 시간' : 'Duration'}</div><div class="kpi-val">${(dataset.kpis.totalScanDurationMs / 1000).toFixed(2)}s</div></div>
    </div>

    <div class="grid">
      ${dataset.allIps
        .map((ip) => {
          const r = dataset.rawResults[ip];
          const isActive = r?.status === 'active';
          const dev = r?.device;
          const hasRisk = (dev?.openPorts || []).some((p) => Boolean(HIGH_RISK_PORT_RULES[p]));
          const dStatus = diffMap[ip];
          const isDimmed = dataset.scope !== 'all' && dataset.scope !== 'summary' && !activeSet.has(ip) && !dStatus;
          const classes = [
            'cell',
            isActive ? (hasRisk ? 'risk' : 'active') : '',
            dStatus === 'new' ? 'diff-new' : dStatus === 'changed' ? 'diff-changed' : dStatus === 'offline' ? 'diff-offline' : '',
            isDimmed ? 'dimmed' : '',
            ip === localIp ? 'local' : '',
          ]
            .filter(Boolean)
            .join(' ');
          const octet = ip.split('.').pop();
          return `<div class="${classes}">${escapeHtml(octet)}${
            isActive || dStatus
              ? `<div class="tip">
                  <div style="font-weight:800;color:#38bdf8;margin-bottom:4px;">${escapeHtml(ip)} ${dStatus ? `[${escapeHtml(dStatus.toUpperCase())}]` : ''}</div>
                  <div>Vendor: ${escapeHtml(dev?.realVendor || dev?.vendor || '-')}</div>
                  <div>Host: ${escapeHtml(dev?.hostname || '-')}</div>
                  <div>MAC: ${escapeHtml(dev?.mac || '-')}</div>
                  <div>Ports: ${escapeHtml((dev?.openPorts || []).join(', ') || '-')}</div>
                </div>`
              : ''
          }</div>`;
        })
        .join('')}
    </div>

    <div class="legend">
      <span>● Active Online</span>
      <span style="color:#fb7185">● High-Risk Port</span>
      ${localIp ? `<span style="color:#38bdf8">□ ${isKo ? '현재 PC' : 'Local Host'}</span>` : ''}
      ${dataset.diffAnalysis ? '<span style="color:#10b981">□ Diff +NEW</span><span style="color:#f59e0b">□ Diff !CHG</span><span style="color:#fda4af">□ Diff -OFF</span>' : ''}
    </div>

    <footer>
      <span>${escapeHtml(dataset.branding.footerNote)}</span>
      <span>${escapeHtml(dataset.branding.classificationLabel)}</span>
    </footer>
  </div>
</body>
</html>`;
}

export function generatePrintableAuditHtml(dataset: PreparedReportDataset, config: ReportConfig): string {
  const isKo = dataset.lang === 'ko';
  const cols = config.selectedColumns.length > 0 ? config.selectedColumns : DEFAULT_SELECTED_COLUMNS;
  const startLabel = formatTimestampLocal(dataset.kpis.scanStartTimestamp);
  const endLabel =
    dataset.kpis.isScanning && !dataset.kpis.scanEndTimestamp
      ? isKo ? '진행 중' : 'In Progress'
      : formatTimestampLocal(dataset.kpis.scanEndTimestamp);
  const durationSec = (dataset.kpis.totalScanDurationMs / 1000).toFixed(2);
  const accent = sanitizeHexColor(dataset.branding.accentColor, '#0284c7');

  return `<!DOCTYPE html>
<html lang="${dataset.lang}">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(dataset.branding.reportTitle)} (${escapeHtml(dataset.subnet)}.0/24)</title>
  <style>
    @page { size: A4 portrait; margin: 12mm 14mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Malgun Gothic", "Segoe UI", sans-serif; color: #0f172a; background: #fff; line-height: 1.45; padding: 20px; margin: 0 auto; max-width: 195mm; }
    .actions { display: flex; justify-content: flex-end; margin-bottom: 14px; }
    .print-btn { background: ${escapeHtml(accent)}; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 700; font-size: 12px; cursor: pointer; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid ${escapeHtml(accent)}; padding-bottom: 12px; margin-bottom: 16px; gap: 12px; }
    .brand-left { display: flex; align-items: center; gap: 12px; }
    .brand-left img { max-height: 46px; max-width: 130px; object-fit: contain; }
    h1 { margin: 0; font-size: 20px; font-weight: 900; }
    .sub { margin: 3px 0 0; font-size: 11px; color: #64748b; }
    .meta-right { text-align: right; font-size: 10px; color: #475569; font-family: monospace; line-height: 1.5; }
    .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; page-break-inside: avoid; }
    .stat-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; }
    .stat-lbl { font-size: 9.5px; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .stat-val { font-size: 16px; font-weight: 800; font-family: monospace; margin-top: 2px; }
    .time-bar { display: flex; justify-content: space-between; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px; font-size: 10.5px; font-family: monospace; margin-bottom: 16px; }
    h2 { font-size: 12.5px; font-weight: 800; margin: 18px 0 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th { background: #f1f5f9; color: #334155; text-align: left; padding: 6px 7px; border-bottom: 1px solid #cbd5e1; font-weight: 800; }
    td { padding: 5px 7px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
    tr.risk-row { background: #fff1f2; }
    .mono { font-family: monospace; }
    footer { margin-top: 22px; padding-top: 10px; border-top: 1px solid #cbd5e1; font-size: 9px; color: #64748b; display: flex; justify-content: space-between; }
    @media print { body { padding: 0; max-width: 100%; } .actions { display: none; } }
  </style>
</head>
<body>
  <div class="actions"><button class="print-btn" onclick="window.print()">${isKo ? 'A4 보고서 인쇄 / PDF 저장' : 'Print / Save PDF'}</button></div>
  <div class="header">
    <div class="brand-left">
      ${sanitizeImageDataUrl(dataset.branding.logoDataUrl) ? `<img src="${escapeHtml(sanitizeImageDataUrl(dataset.branding.logoDataUrl))}" alt="Logo">` : ''}
      <div>
        <div style="font-size:10px;font-weight:800;color:${escapeHtml(accent)};">${escapeHtml(dataset.branding.organizationName)} &bull; ${escapeHtml(dataset.branding.classificationLabel)}</div>
        <h1>${escapeHtml(dataset.branding.reportTitle)}</h1>
        <p class="sub">${escapeHtml(dataset.branding.reportSubtitle)}</p>
      </div>
    </div>
    <div class="meta-right">
      <div>${escapeHtml(dataset.subnet)}.0/24 (${escapeHtml(dataset.scopeLabel)})</div>
      <div>${escapeHtml(dataset.generatedDateStr)} ${escapeHtml(dataset.generatedTimeStr)}</div>
      <div>${isKo ? '담당' : 'Auditor'}: ${escapeHtml(dataset.branding.auditorName)}</div>
    </div>
  </div>

  <div class="stats-grid">
    <div class="stat-card"><div class="stat-lbl">${isKo ? '총 스캔 IP' : 'Total Scanned'}</div><div class="stat-val">${dataset.kpis.totalScannedIpCount} IPs</div></div>
    <div class="stat-card"><div class="stat-lbl">${isKo ? '활성 / 전체' : 'Active / Total'}</div><div class="stat-val" style="color:#059669">${dataset.kpis.activeDeviceCount} / ${dataset.kpis.totalDeviceCount}</div></div>
    <div class="stat-card"><div class="stat-lbl">${isKo ? '스캔 소요 시간' : 'Duration'}</div><div class="stat-val">${durationSec}s</div></div>
    <div class="stat-card"><div class="stat-lbl">${isKo ? '보안 주의 포트' : 'Risk Alerts'}</div><div class="stat-val" style="color:${dataset.kpis.highRiskAlertCount > 0 ? '#e11d48' : '#059669'}">${dataset.kpis.highRiskAlertCount}</div></div>
  </div>

  <div class="time-bar">
    <span><b>${isKo ? '스캔 시작:' : 'Start:'}</b> ${escapeHtml(startLabel)}</span>
    <span><b>${isKo ? '스캔 종료:' : 'End:'}</b> ${escapeHtml(endLabel)}</span>
    <span><b>${isKo ? '대상 범위:' : 'Range:'}</b> ${escapeHtml(dataset.subnet)}.${dataset.start} ~ .${dataset.end}</span>
  </div>

  ${
    dataset.highRiskAlerts.length > 0
      ? `<h2>${isKo ? '1. 보안 주의 포트 탐지 내역' : '1. High-Risk Open Ports'}</h2>
         <table><thead><tr><th>IP</th><th>Port</th><th>${isKo ? '심각도' : 'Severity'}</th><th>${isKo ? '권고 조치' : 'Remediation'}</th></tr></thead>
         <tbody>${dataset.highRiskAlerts
           .map(
             (h) =>
               `<tr class="risk-row"><td class="mono">${escapeHtml(h.ip)}</td><td class="mono">${h.port}</td><td><b>${escapeHtml(h.severity)}</b></td><td>${escapeHtml(h.remediation)}</td></tr>`
           )
           .join('')}</tbody></table>`
      : ''
  }

  ${
    dataset.diffAnalysis
      ? `<h2>${isKo ? '스냅샷 변화 비교 (Snapshot Diff)' : 'Snapshot Diff Comparison'} — ${escapeHtml(dataset.diffAnalysis.baselineName)}</h2>
         <div style="font-size:10.5px;margin-bottom:8px;font-family:monospace;">+NEW: ${dataset.diffAnalysis.summary.newCount} &bull; -OFFLINE: ${dataset.diffAnalysis.summary.offlineCount} &bull; !CHANGED: ${dataset.diffAnalysis.summary.changedCount} &bull; =SAME: ${dataset.diffAnalysis.summary.sameCount}</div>`
      : ''
  }

  <h2>${isKo ? '노드 인벤토리 상세' : 'Device Inventory'} (${dataset.rows.length})</h2>
  <table>
    <thead>
      <tr>${cols.map((c) => `<th>${escapeHtml(getColumnHeader(c, dataset.lang))}</th>`).join('')}${dataset.diffAnalysis ? '<th>Diff</th>' : ''}</tr>
    </thead>
    <tbody>
      ${dataset.rows
        .map(
          (row) => `<tr class="${row.riskLevel === 'CRITICAL' || row.riskLevel === 'HIGH' ? 'risk-row' : ''}">
            ${cols
              .map(
                (c) =>
                  `<td class="${c === 'ip' || c === 'mac' || c === 'latency' ? 'mono' : ''}">${escapeHtml(getColumnValue(row, c, dataset.lang))}</td>`
              )
              .join('')}
            ${dataset.diffAnalysis ? `<td class="mono">${escapeHtml(row.diffStatus ? row.diffStatus.toUpperCase() : '-')}</td>` : ''}
          </tr>`
        )
        .join('')}
    </tbody>
  </table>

  <footer>
    <span>${escapeHtml(dataset.branding.footerNote)}</span>
    <span>${escapeHtml(dataset.branding.classificationLabel)}</span>
  </footer>
</body>
</html>`;
}

export function buildReportFilename(
  dataset: PreparedReportDataset,
  format: ReportFormat | AutoExportFormat,
  isFullWorkbookOverride?: boolean
): string {
  const safeSubnet = dataset.subnet.replace(/\./g, '_');
  const datePart = dataset.generatedDateStr;
  const scopePart = dataset.scope;
  const fullWorkbook = isFullWorkbookOverride ?? isLicensedExportWorkbook(dataset.license);
  switch (format) {
    case 'pdf':
      return `GridIPScanner2_${scopePart}_${safeSubnet}_${datePart}.pdf`;
    case 'xlsx':
      return fullWorkbook
        ? `GridIPScanner2_FullReport_${safeSubnet}_${datePart}.xlsx`
        : `GridIPScanner2_Grid_${safeSubnet}_${datePart}.xlsx`;
    case 'excel':
      return fullWorkbook
        ? `GridIPScanner2_FullReport_${safeSubnet}_${datePart}.xls`
        : `GridIPScanner2_Grid_${safeSubnet}_${datePart}.xls`;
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

export function downloadBinaryBlob(data: ArrayBuffer | Uint8Array, filename: string, mimeType: string): void {
  const part: BlobPart = data instanceof Uint8Array ? new Uint8Array(data) : data;
  const blob = new Blob([part], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadTextBlob(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyReportText(text: string): Promise<boolean> {
  return copyTextToClipboard(text);
}
