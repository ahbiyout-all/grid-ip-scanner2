export type ConnectScheme =
  | 'http'
  | 'https'
  | 'rtsp'
  | 'ssh'
  | 'sftp'
  | 'ftp'
  | 'telnet'
  | 'rdp'
  | 'vnc'
  | 'smb'
  | 'tcp';

export const CONNECT_SCHEMES: ReadonlyArray<{
  value: ConnectScheme;
  label: string;
  defaultPort: number;
  browserOpenable: boolean;
}> = [
  { value: 'http', label: 'http://', defaultPort: 80, browserOpenable: true },
  { value: 'https', label: 'https://', defaultPort: 443, browserOpenable: true },
  { value: 'rtsp', label: 'rtsp://', defaultPort: 554, browserOpenable: false },
  { value: 'ssh', label: 'ssh://', defaultPort: 22, browserOpenable: false },
  { value: 'sftp', label: 'sftp://', defaultPort: 22, browserOpenable: false },
  { value: 'ftp', label: 'ftp://', defaultPort: 21, browserOpenable: false },
  { value: 'telnet', label: 'telnet://', defaultPort: 23, browserOpenable: false },
  { value: 'rdp', label: 'rdp://', defaultPort: 3389, browserOpenable: false },
  { value: 'vnc', label: 'vnc://', defaultPort: 5900, browserOpenable: false },
  { value: 'smb', label: 'smb://', defaultPort: 445, browserOpenable: false },
  { value: 'tcp', label: 'tcp://', defaultPort: 8080, browserOpenable: false },
];

export const HTTP_ALT_PORT_PRIORITY = [
  80, 8080, 8000, 8081, 8088, 5000, 8123, 3000, 9000, 8899, 8888, 8090, 37777, 10000, 7000, 631,
];

export const HTTPS_ALT_PORT_PRIORITY = [
  443, 8443, 5001, 8006, 9443, 10443, 4443, 8444, 7443,
];

const DEFAULT_PORT_BY_SCHEME: Record<ConnectScheme, number> = {
  http: 80,
  https: 443,
  rtsp: 554,
  ssh: 22,
  sftp: 22,
  ftp: 21,
  telnet: 23,
  rdp: 3389,
  vnc: 5900,
  smb: 445,
  tcp: 0,
};

export function isValidIpv4Host(rawIp: string): boolean {
  const ip = rawIp.trim();
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return false;
    const n = Number(part);
    return n >= 0 && n <= 255;
  });
}

export function isValidIpv6Host(rawIp: string): boolean {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, '');
  if (!cleaned || !cleaned.includes(':')) return false;
  if (!/^[0-9a-fA-F:]+$/.test(cleaned)) return false;
  try {
    const u = new URL(`http://[${cleaned}]/`);
    return Boolean(u.hostname);
  } catch {
    return false;
  }
}

export function isValidConnectHost(rawIp: string): boolean {
  const trimmed = rawIp.trim();
  if (!trimmed) return false;
  return isValidIpv4Host(trimmed) || isValidIpv6Host(trimmed);
}

export function formatHostForUrl(rawIp: string): string {
  const trimmed = rawIp.trim().replace(/^\[|\]$/g, '');
  if (!trimmed) return '';
  if (trimmed.includes(':')) {
    return `[${trimmed}]`;
  }
  return trimmed;
}

export function parseValidPort(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw < 1 || raw > 65535) return null;
    return raw;
  }
  const trimmed = raw.trim();
  if (!/^\d{1,5}$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) return null;
  return parsed;
}

/**
 * Normalizes an optional relative URL path (e.g. "admin" -> "/admin").
 * Strips dangerous control characters and whitespace; rejects embedded schemes.
 */
export function normalizeConnectPath(rawPath?: string | null): string {
  if (!rawPath) return '';
  const cleaned = rawPath.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned)) {
    return '';
  }
  const collapsed = cleaned.replace(/^\/+/, '');
  if (!collapsed) return '';
  return `/${collapsed}`;
}

export function detectPreferredSchemeForPort(port: number): ConnectScheme {
  if (HTTPS_ALT_PORT_PRIORITY.includes(port) || port === 443 || port === 8443 || port === 5001) {
    return 'https';
  }
  if (port === 554 || port === 8554) return 'rtsp';
  if (port === 22 || port === 2222) return 'ssh';
  if (port === 21) return 'ftp';
  if (port === 23) return 'telnet';
  if (port === 3389 || port === 3390) return 'rdp';
  if (port === 5900 || port === 5901) return 'vnc';
  if (port === 445 || port === 139) return 'smb';
  if (
    port === 1433 ||
    port === 1521 ||
    port === 1883 ||
    port === 3306 ||
    port === 5432 ||
    port === 6379 ||
    port === 8883 ||
    port === 9100 ||
    port === 27017
  ) {
    return 'tcp';
  }
  return 'http';
}

export interface PickedWebPorts {
  httpPort: number;
  httpsPort: number;
  httpIsDetected: boolean;
  httpsIsDetected: boolean;
  sshPort: number;
  rdpPort: number;
  primaryComboPort: number;
}

export function pickBestWebPorts(openPorts?: ReadonlyArray<number> | null): PickedWebPorts {
  const validSet = new Set<number>();
  for (const p of openPorts || []) {
    const valid = parseValidPort(p);
    if (valid !== null) validSet.add(valid);
  }

  let httpPort: number | null = null;
  for (const candidate of HTTP_ALT_PORT_PRIORITY) {
    if (validSet.has(candidate)) {
      httpPort = candidate;
      break;
    }
  }

  let httpsPort: number | null = null;
  for (const candidate of HTTPS_ALT_PORT_PRIORITY) {
    if (validSet.has(candidate)) {
      httpsPort = candidate;
      break;
    }
  }

  // Fallback to first unknown/custom high port (e.g. 9080, 18080, 3001) when no known web port matched
  const knownNonWeb = new Set([21, 22, 23, 25, 53, 110, 135, 137, 138, 139, 143, 161, 445, 554, 587, 993, 995, 1433, 1521, 1883, 2222, 3306, 3389, 5432, 5900, 6379, 8883, 9100, 27017]);
  if (httpPort === null) {
    const sorted = Array.from(validSet).sort((a, b) => a - b);
    const customCandidate = sorted.find((p) => !knownNonWeb.has(p) && !HTTPS_ALT_PORT_PRIORITY.includes(p));
    if (customCandidate !== undefined) {
      httpPort = customCandidate;
    }
  }

  const sshPort = validSet.has(22) ? 22 : validSet.has(2222) ? 2222 : 22;
  const rdpPort = validSet.has(3389) ? 3389 : validSet.has(3390) ? 3390 : 3389;

  const resolvedHttp = httpPort ?? 80;
  const resolvedHttps = httpsPort ?? 443;

  const primaryComboPort =
    httpPort !== null && httpPort !== 80
      ? httpPort
      : httpsPort !== null && httpsPort !== 443
      ? httpsPort
      : httpPort !== null
      ? httpPort
      : httpsPort !== null
      ? httpsPort
      : Array.from(validSet).sort((a, b) => a - b)[0] ?? 80;

  return {
    httpPort: resolvedHttp,
    httpsPort: resolvedHttps,
    httpIsDetected: httpPort !== null,
    httpsIsDetected: httpsPort !== null,
    sshPort,
    rdpPort,
    primaryComboPort,
  };
}

export interface CombinedTargetAddress {
  valid: boolean;
  host: string;
  port: number | null;
  scheme: ConnectScheme;
  path: string;
  hostPort: string;
  fullUrl: string;
  isBrowserOpenable: boolean;
  error?: 'invalid_host' | 'invalid_port';
}

export function buildCombinedTargetAddress(params: {
  ip: string;
  port: string | number;
  scheme: ConnectScheme;
  path?: string;
}): CombinedTargetAddress {
  const rawIp = (params.ip || '').trim();
  const scheme = params.scheme;
  const path = normalizeConnectPath(params.path);

  if (!isValidConnectHost(rawIp)) {
    return {
      valid: false,
      host: rawIp,
      port: null,
      scheme,
      path,
      hostPort: rawIp,
      fullUrl: '',
      isBrowserOpenable: false,
      error: 'invalid_host',
    };
  }

  const parsedPort = parseValidPort(params.port);
  if (parsedPort === null) {
    return {
      valid: false,
      host: rawIp,
      port: null,
      scheme,
      path,
      hostPort: rawIp,
      fullUrl: '',
      isBrowserOpenable: false,
      error: 'invalid_port',
    };
  }

  const urlHost = formatHostForUrl(rawIp);
  const hostPort = `${urlHost}:${parsedPort}`;

  let fullUrl = '';
  const defaultPort = DEFAULT_PORT_BY_SCHEME[scheme];
  const needsExplicitPort =
    scheme === 'http' || scheme === 'https' ? parsedPort !== defaultPort : true;

  if (scheme === 'rdp') {
    const rdpTarget = parsedPort !== 3389 ? `${urlHost}:${parsedPort}` : urlHost;
    fullUrl = `rdp://full%20address=s:${rdpTarget}`;
  } else if (scheme === 'smb') {
    fullUrl = parsedPort !== 445 ? `smb://${urlHost}:${parsedPort}${path}` : `smb://${urlHost}${path}`;
  } else {
    const portSuffix = needsExplicitPort ? `:${parsedPort}` : '';
    const pathSuffix =
      scheme === 'http' || scheme === 'https' || scheme === 'rtsp' || scheme === 'ftp' || scheme === 'sftp'
        ? path
        : '';
    fullUrl = `${scheme}://${urlHost}${portSuffix}${pathSuffix}`;
  }

  const isBrowserOpenable = scheme === 'http' || scheme === 'https';

  return {
    valid: true,
    host: rawIp,
    port: parsedPort,
    scheme,
    path,
    hostPort,
    fullUrl,
    isBrowserOpenable,
  };
}
