import type { DeviceCategoryId } from './ouiClassifier';
import { parsePenFromSysObjectId } from './switchVendorCatalog';

export interface IanaEnterpriseProfile {
  pen: number;
  vendor: string;
  category: DeviceCategoryId;
  familyHint?: string;
  osHint?: string;
}

/**
 * Extended IANA Private Enterprise Numbers (1.3.6.1.4.1.<PEN>) Catalog.
 * Data origin: IANA Private Enterprise Numbers Registry (CC0 1.0 Public Domain).
 * Focuses on commercial network devices beyond switching hubs: printers/MFPs,
 * UPS/PDU power hardware, CCTV/NVR, NAS, servers/BMC, firewalls, and PLC/BMS.
 */
export const EXTENDED_IANA_PEN_CATALOG: Record<number, IanaEnterpriseProfile> = {
  // Power Control / UPS / PDU / Inverter
  318: {
    pen: 318,
    vendor: 'APC / Schneider Electric',
    category: 'power',
    familyHint: 'Smart-UPS / Rack PDU',
    osHint: 'APC Network Management AOS',
  },
  476: {
    pen: 476,
    vendor: 'Vertiv / Liebert',
    category: 'power',
    familyHint: 'Liebert UPS / PDU / Thermal',
    osHint: 'Embedded Vertiv Power OS',
  },
  534: {
    pen: 534,
    vendor: 'Eaton',
    category: 'power',
    familyHint: 'Eaton 5PX / 9PX / ePDU',
    osHint: 'Embedded Eaton Power OS',
  },
  2254: {
    pen: 2254,
    vendor: 'Delta Electronics',
    category: 'power',
    familyHint: 'Delta UPS / Power',
    osHint: 'Embedded Delta Power OS',
  },
  3808: {
    pen: 3808,
    vendor: 'CyberPower',
    category: 'power',
    familyHint: 'CyberPower RMCARD UPS / PDU',
    osHint: 'Embedded Power Firmware',
  },
  13742: {
    pen: 13742,
    vendor: 'Raritan',
    category: 'power',
    familyHint: 'PX Rack PDU / KVM',
    osHint: 'Xerus Firmware',
  },

  // Printers / MFPs / Digital Copiers
  253: {
    pen: 253,
    vendor: 'Xerox',
    category: 'copier',
    familyHint: 'VersaLink / AltaLink / WorkCentre',
    osHint: 'Xerox MFP Controller',
  },
  367: {
    pen: 367,
    vendor: 'Ricoh',
    category: 'copier',
    familyHint: 'IM C / MP C / Aficio',
    osHint: 'Ricoh MFP Controller',
  },
  641: {
    pen: 641,
    vendor: 'Lexmark',
    category: 'printer',
    familyHint: 'Lexmark Laser Printer / MFP',
    osHint: 'Embedded Print Engine',
  },
  1248: {
    pen: 1248,
    vendor: 'Seiko Epson',
    category: 'printer',
    familyHint: 'WorkForce / EcoTank / SureColor',
    osHint: 'Epson Print OS',
  },
  1347: {
    pen: 1347,
    vendor: 'Kyocera',
    category: 'copier',
    familyHint: 'TASKalfa / ECOSYS',
    osHint: 'Kyocera MFP Controller',
  },
  1602: {
    pen: 1602,
    vendor: 'Canon Inc.',
    category: 'copier',
    familyHint: 'imageRUNNER ADVANCE / imageCLASS',
    osHint: 'Canon MEAP Controller',
  },
  2435: {
    pen: 2435,
    vendor: 'Brother Industries',
    category: 'printer',
    familyHint: 'HL / MFC / DCP',
    osHint: 'Brother Embedded Print Engine',
  },
  10642: {
    pen: 10642,
    vendor: 'Zebra Technologies',
    category: 'printer',
    familyHint: 'ZT / ZD Industrial Label Printer',
    osHint: 'Link-OS',
  },
  18334: {
    pen: 18334,
    vendor: 'Konica Minolta',
    category: 'copier',
    familyHint: 'bizhub Series',
    osHint: 'Konica Minolta MFP Controller',
  },

  // NAS / Network Storage
  5227: {
    pen: 5227,
    vendor: 'Buffalo Inc.',
    category: 'nas',
    familyHint: 'TeraStation / LinkStation',
    osHint: 'Linux (NAS)',
  },
  6574: {
    pen: 6574,
    vendor: 'Synology Inc.',
    category: 'nas',
    familyHint: 'DiskStation / RackStation',
    osHint: 'Synology DSM',
  },
  24681: {
    pen: 24681,
    vendor: 'QNAP Systems',
    category: 'nas',
    familyHint: 'TS / TVS NAS',
    osHint: 'QNAP QTS / QuTS',
  },
  50536: {
    pen: 50536,
    vendor: 'iXsystems / TrueNAS',
    category: 'nas',
    familyHint: 'TrueNAS CORE / SCALE',
    osHint: 'TrueNAS OS',
  },

  // IP Camera / CCTV / NVR
  368: {
    pen: 368,
    vendor: 'Axis Communications',
    category: 'cctv',
    familyHint: 'AXIS Network Camera',
    osHint: 'AXIS OS',
  },
  36849: {
    pen: 36849,
    vendor: 'Hanwha Vision',
    category: 'cctv',
    familyHint: 'Wisenet IP Camera / NVR',
    osHint: 'Wisenet Embedded Linux',
  },
  39165: {
    pen: 39165,
    vendor: 'Hikvision',
    category: 'cctv',
    familyHint: 'DS Network Camera / NVR',
    osHint: 'Embedded Linux (IP Cam / NVR)',
  },
  100484: {
    pen: 100484,
    vendor: 'Dahua Technology',
    category: 'cctv',
    familyHint: 'DH IP Camera / NVR',
    osHint: 'Embedded Linux (NVR/Cam)',
  },

  // Firewalls / Gateways / Wireless Controllers
  3097: {
    pen: 3097,
    vendor: 'WatchGuard',
    category: 'router',
    familyHint: 'Firebox',
    osHint: 'Fireware OS',
  },
  7367: {
    pen: 7367,
    vendor: 'DrayTek',
    category: 'router',
    familyHint: 'Vigor Series',
    osHint: 'DrayOS',
  },
  8741: {
    pen: 8741,
    vendor: 'SonicWall',
    category: 'router',
    familyHint: 'TZ / NSa Firewall',
    osHint: 'SonicOS',
  },
  12356: {
    pen: 12356,
    vendor: 'Fortinet',
    category: 'router',
    familyHint: 'FortiGate Firewall',
    osHint: 'FortiOS',
  },
  12874: {
    pen: 12874,
    vendor: 'EFM Networks (ipTIME)',
    category: 'router',
    familyHint: 'ipTIME Router / Switch',
    osHint: 'ipTIME Firmware',
  },
  25461: {
    pen: 25461,
    vendor: 'Palo Alto Networks',
    category: 'router',
    familyHint: 'PA Next-Gen Firewall',
    osHint: 'PAN-OS',
  },
  41112: {
    pen: 41112,
    vendor: 'Ubiquiti Inc.',
    category: 'router',
    familyHint: 'UniFi AP / UDM / EdgeMAX',
    osHint: 'UniFi OS / EdgeOS',
  },
  14988: {
    pen: 14988,
    vendor: 'MikroTik',
    category: 'router',
    familyHint: 'RouterBOARD / CCR',
    osHint: 'RouterOS',
  },

  // Servers / Out-of-band BMC / OS Agents
  232: {
    pen: 232,
    vendor: 'HPE',
    category: 'linux',
    familyHint: 'ProLiant / iLO BMC',
    osHint: 'HPE iLO / Server OS',
  },
  311: {
    pen: 311,
    vendor: 'Microsoft',
    category: 'windows',
    familyHint: 'Windows SNMP Agent',
    osHint: 'Windows',
  },
  674: {
    pen: 674,
    vendor: 'Dell Technologies',
    category: 'linux',
    familyHint: 'PowerEdge / iDRAC BMC',
    osHint: 'Dell iDRAC / Server OS',
  },
  2021: {
    pen: 2021,
    vendor: 'Linux / Net-SNMP',
    category: 'linux',
    familyHint: 'UCD-SNMP / Linux Host',
    osHint: 'Linux (Net-SNMP)',
  },
  8072: {
    pen: 8072,
    vendor: 'Linux / Net-SNMP',
    category: 'linux',
    familyHint: 'Net-SNMP Host',
    osHint: 'Linux (Net-SNMP)',
  },
  10876: {
    pen: 10876,
    vendor: 'Supermicro',
    category: 'linux',
    familyHint: 'SuperServer / IPMI BMC',
    osHint: 'Supermicro IPMI / Linux',
  },
  19046: {
    pen: 19046,
    vendor: 'Lenovo',
    category: 'linux',
    familyHint: 'ThinkSystem / XClarity',
    osHint: 'Lenovo XClarity / Server OS',
  },

  // Industrial PLC / Automation / Diagnostics
  1919: {
    pen: 1919,
    vendor: 'Rockwell Automation',
    category: 'plc',
    familyHint: 'Allen-Bradley ControlLogix',
    osHint: 'Industrial PLC / EtherNet/IP',
  },
  4329: {
    pen: 4329,
    vendor: 'Siemens',
    category: 'plc',
    familyHint: 'SIMATIC / SCALANCE',
    osHint: 'Siemens Industrial OS',
  },
  6030: {
    pen: 6030,
    vendor: 'Fluke Networks / NetAlly',
    category: 'generic',
    familyHint: 'LinkRunner / EtherScope / LinkIQ',
    osHint: 'Network Test & Analyzer OS',
  },
};

interface RecogStylePatternRule {
  id: string;
  pattern: RegExp;
  vendor: string;
  category: DeviceCategoryId;
  osHint: string;
  modelFormatter?: (match: RegExpMatchArray) => string;
  weight: number;
}

/**
 * Commercial-safe Rapid7 Recog-style (BSD 2-Clause compatible) protocol banner,
 * SNMP sysDescr, UPnP/mDNS, and HTTP web title product fingerprints.
 */
const RECOG_STYLE_PRODUCT_PATTERNS: readonly RecogStylePatternRule[] = [
  // Switching Hubs (Enterprise, Korean SMB/Security, Multi-Gig 2.5G/10G, Industrial DIN-Rail)
  {
    id: 'iptime-switch-model',
    pattern: /\biptime[\s_-]*(sg\d{3,5}[a-z0-9-]*|h[67]\d{3}[a-z0-9-]*|poe\d{3,5}[a-z0-9-]*|sw\d+[a-z0-9-]*)/i,
    vendor: 'EFM Networks (ipTIME)',
    category: 'switch',
    osHint: 'ipTIME Switch Firmware / ASIC',
    modelFormatter: (m) => `ipTIME ${m[1].toUpperCase()}`,
    weight: 52,
  },
  {
    id: 'piolink-tifront-model',
    pattern: /\b(?:piolink\s+)?(tifront[^\s,;]*|ti-?f\d{2,4}[a-z0-9-]*|timatrix[^\s,;]*)\b/i,
    vendor: 'Piolink',
    category: 'switch',
    osHint: 'Piolink PLOS (TiFRONT)',
    modelFormatter: (m) => `Piolink ${m[1].toUpperCase()}`,
    weight: 52,
  },
  {
    id: 'handreamnet-switch-model',
    pattern: /\b(?:handreamnet\s+|subgate\s+)?(sg2[014]\d{2}[a-z0-9-]*|subgate[^\s,;]*)\b/i,
    vendor: 'HanDreamnet',
    category: 'switch',
    osHint: 'HanDreamnet SubGATE NOS',
    modelFormatter: (m) => `HanDreamnet ${m[1].toUpperCase()}`,
    weight: 52,
  },
  {
    id: 'dasan-ubiquoss-switch-model',
    pattern: /\b(?:dasan\s+(v[258]\d{3}[a-z0-9-]*)|ubiquoss\s+(e[457]\d{3}[a-z0-9-]*))\b/i,
    vendor: 'Dasan / Ubiquoss',
    category: 'switch',
    osHint: 'Enterprise L2/L3 Switch NOS',
    modelFormatter: (m) => (m[1] ? `Dasan ${m[1].toUpperCase()}` : `Ubiquoss ${m[2].toUpperCase()}`),
    weight: 52,
  },
  {
    id: 'cisco-switch-model',
    pattern: /\b(catalyst\s+(?:1[23]00|2960|3[68]50|9[23456]00)[a-z0-9-]*|cbs(?:220|250|350)-[a-z0-9-]+|nexus\s+\d{4}[a-z0-9-]*|meraki\s+ms\d+[a-z0-9-]*|(?:sg|sf)[235]\d{2}[xp]?-[a-z0-9-]+)\b/i,
    vendor: 'Cisco Systems',
    category: 'switch',
    osHint: 'Cisco IOS / Business OS',
    modelFormatter: (m) => `Cisco ${m[1].replace(/\s+/g, ' ').trim().toUpperCase()}`,
    weight: 52,
  },
  {
    id: 'aruba-switch-model',
    pattern: /\b((?:aruba\s+)?instant\s+on\s+(?:1830|1930|1960)[a-z0-9-]*|aruba(?:os)?-cx\s+\d{4}[a-z0-9-]*|procurve\s+[a-z0-9-]+|jl(?:68\d|80\d)[a-z])\b/i,
    vendor: 'HPE Aruba',
    category: 'switch',
    osHint: 'ArubaOS-CX / Instant On',
    modelFormatter: (m) => `Aruba ${m[1].replace(/\s+/g, ' ').trim()}`,
    weight: 52,
  },
  {
    id: 'netis-switch-model',
    pattern: /\b(?:netis[\s_-]+)?((?:st31\d{2}|pe6[13]\d{2}|gs31\d{2})[a-z0-9-]*)\b/i,
    vendor: 'netis (Netcore)',
    category: 'switch',
    osHint: 'netis Switch ASIC / Web UI',
    modelFormatter: (m) => `netis ${m[1].toUpperCase()}`,
    weight: 48,
  },
  {
    id: 'unifi-switch-model',
    pattern: /\b(usw-[a-z0-9-]+|es-\d+[a-z0-9-]*)\b/i,
    vendor: 'Ubiquiti Inc.',
    category: 'switch',
    osHint: 'UniFi Switch / EdgeSwitch OS',
    modelFormatter: (m) => `Ubiquiti ${m[1].toUpperCase()}`,
    weight: 52,
  },
  {
    id: 'mikrotik-switch-model',
    pattern: /\b(?:routeros|swos|mikrotik)?[\s_-]*(crs\d+[a-z0-9+-]*|css\d+[a-z0-9+-]*)\b/i,
    vendor: 'MikroTik',
    category: 'switch',
    osHint: 'MikroTik RouterOS / SwOS',
    modelFormatter: (m) => `MikroTik ${m[1].toUpperCase()}`,
    weight: 52,
  },
  {
    id: 'fortiswitch-model',
    pattern: /\b(fortiswitch-[a-z0-9-]+)\b/i,
    vendor: 'Fortinet',
    category: 'switch',
    osHint: 'FortiSwitchOS',
    modelFormatter: (m) => m[1],
    weight: 52,
  },
  {
    id: 'qnap-switch-model',
    pattern: /\b(qsw-(?:m?\d{3,4}[a-z0-9-]*))\b/i,
    vendor: 'QNAP Systems',
    category: 'switch',
    osHint: 'QNAP QSS / Switch ASIC',
    modelFormatter: (m) => `QNAP ${m[1].toUpperCase()}`,
    weight: 52,
  },
  {
    id: 'zyxel-switch-model',
    pattern: /\b((?:xgs|gs|xs)(?:12\d{2}|19\d{2}|22\d{2}|38\d{2})[a-z0-9-]*|mg-10[58][a-z0-9-]*)\b/i,
    vendor: 'Zyxel',
    category: 'switch',
    osHint: 'Zyxel Switch Firmware / Nebula',
    modelFormatter: (m) => `Zyxel ${m[1].toUpperCase()}`,
    weight: 50,
  },
  {
    id: 'tplink-switch-model',
    pattern: /\b((?:tl-sg|tl-sf|tl-sx|sx3\d{3}|sg2\d{3}|sg3\d{3})[a-z0-9-]*)\b/i,
    vendor: 'TP-Link',
    category: 'switch',
    osHint: 'TP-Link JetStream / Easy Smart',
    modelFormatter: (m) => `TP-Link ${m[1].toUpperCase()}`,
    weight: 50,
  },
  {
    id: 'netgear-switch-model',
    pattern: /\b((?:m4250|m4300|gs1\d{2}|gs3\d{2}|gs7\d{2}|ms1\d{2}|ms5\d{2}|xs5\d{2}|xs7\d{2})[a-z0-9-]*)\b/i,
    vendor: 'NETGEAR',
    category: 'switch',
    osHint: 'NETGEAR Switch OS',
    modelFormatter: (m) => `NETGEAR ${m[1].toUpperCase()}`,
    weight: 50,
  },
  {
    id: 'trendnet-asustor-buffalo-switch',
    pattern: /\b(teg-s\d+[a-z0-9-]*|tpe-[a-z0-9-]+|asw20\d[a-z0-9-]*|bs-gs\d{4}[a-z0-9-]*)\b/i,
    vendor: 'Multi-Gig / SMB Switch',
    category: 'switch',
    osHint: 'Switch Firmware / ASIC',
    modelFormatter: (m) => m[1].toUpperCase(),
    weight: 50,
  },
  {
    id: 'multigig-community-switch',
    pattern: /\b(kp9000-[a-z0-9-]+|s600wp?[a-z0-9-]*|f1100w[a-z0-9-]*|(?:hasivo|sodola|xikestor|horaco|keeplink|mokerlink|nicgiga)\s+[a-z0-9-]+)\b/i,
    vendor: 'Multi-Gig 2.5G/10G Switch',
    category: 'switch',
    osHint: 'Realtek RTL8372/8373 Switch',
    modelFormatter: (m) => m[1],
    weight: 48,
  },
  {
    id: 'industrial-switch-model',
    pattern: /\b(eds-(?:g?\d{3,4}[a-z0-9-]*)|mach\d{3,4}[a-z0-9-]*|rsp\d{2}[a-z0-9-]*|scalance\s+x[a-z0-9-]+|fl\s+switch\s+\d+[a-z0-9-]*|jetnet\s+\d+[a-z0-9-]*|eki-[1257]\d{3}[a-z0-9-]*|(?:lmx|lmp)-[a-z0-9-]+|ruggedcom\s+(?:rs|rst|rx)\d+[a-z0-9-]*|ie-sw-[a-z0-9-]+|ha-vis\s+(?:econ|mcon)[a-z0-9-]*|852-\d{3,4}[a-z0-9-]*|tsw\d{3}[a-z0-9-]*|sicom\d+[a-z0-9-]*|aquam\d+[a-z0-9-]*|ids-\d+[a-z0-9-]*)\b/i,
    vendor: 'Industrial Ethernet Switch',
    category: 'switch',
    osHint: 'Industrial Managed NOS (HiOS / MX-NOS / TSWOS)',
    modelFormatter: (m) => m[1].replace(/\s+/g, ' ').trim().toUpperCase(),
    weight: 52,
  },
  {
    id: 'grandstream-switch-model',
    pattern: /\b(gwn78\d{2}[a-z0-9-]*)\b/i,
    vendor: 'Grandstream Networks',
    category: 'switch',
    osHint: 'Grandstream GWN Switch OS',
    modelFormatter: (m) => `Grandstream ${m[1].toUpperCase()}`,
    weight: 52,
  },
  {
    id: 'cambium-cnmatrix-model',
    pattern: /\b(cnmatrix[^\s,;]*|ex(?:10|20)\d{2}[a-z0-9-]*|tx20\d{2}[a-z0-9-]*)\b/i,
    vendor: 'Cambium Networks',
    category: 'switch',
    osHint: 'Cambium cnMatrix NOS',
    modelFormatter: (m) => `Cambium ${m[1].toUpperCase()}`,
    weight: 52,
  },
  {
    id: 'draytek-vigorswitch-model',
    pattern: /\b(vigorswitch\s+[a-z0-9-]+)\b/i,
    vendor: 'DrayTek',
    category: 'switch',
    osHint: 'DrayTek VigorSwitch OS (VeriPHY)',
    modelFormatter: (m) => `DrayTek ${m[1].replace(/\s+/g, ' ').trim()}`,
    weight: 52,
  },
  {
    id: 'lancom-switch-model',
    pattern: /\b(?:lancom[\s_-]+)?((?:gs-(?:23|31|36)|xs-51)\d{2}[a-z0-9-]*)\b/i,
    vendor: 'LANCOM Systems',
    category: 'switch',
    osHint: 'LANCOM Switch OS (LMC)',
    modelFormatter: (m) => `LANCOM ${m[1].toUpperCase()}`,
    weight: 52,
  },
  {
    id: 'alta-araknis-netonix-switch',
    pattern: /\b(?:(?:alta(?:\s+labs)?\s+)?(s(?:8|16|24)-poe)|(?:araknis\s+)?(an-(?:210|310|520|620|920)[a-z0-9-]*)|(?:netonix\s+)?(ws-(?:6|8|12|24)-\d+[a-z0-9-]*))\b/i,
    vendor: 'Prosumer / AV / WISP Switch',
    category: 'switch',
    osHint: 'Managed Cloud / PoE Switch OS',
    modelFormatter: (m) => (m[1] ? `Alta Labs ${m[1].toUpperCase()}` : m[2] ? `Araknis ${m[2].toUpperCase()}` : `Netonix ${m[3].toUpperCase()}`),
    weight: 52,
  },
  {
    id: 'jp-carrier-smb-switch',
    pattern: /\b((?:ax(?:25|36)\d{2}[a-z0-9-]*)|apresia[a-z0-9-]+|ehb-(?:sg|ug|ex)[a-z0-9-]+)\b/i,
    vendor: 'Japanese Enterprise / Office Switch',
    category: 'switch',
    osHint: 'Enterprise / Business Switch NOS',
    modelFormatter: (m) => m[1].toUpperCase(),
    weight: 50,
  },
  {
    id: 'open-networking-carrier-switch',
    pattern: /\b((?:iscom|ufispace|bdcom)[^\s,;]*|s9[567]\d{2}-[a-z0-9-]+|(?:cudy|mercusys)\s+(?:gs|ms)\d{3}[a-z0-9-]*)\b/i,
    vendor: 'Carrier / Open-Networking / SMB Switch',
    category: 'switch',
    osHint: 'SONiC / Carrier NOS / Switch ASIC',
    modelFormatter: (m) => m[1].replace(/\s+/g, ' ').trim().toUpperCase(),
    weight: 50,
  },

  // Routers / Firewalls / Wireless APs
  {
    id: 'iptime-model',
    pattern: /\biptime[\s_-]*(ax\d{3,4}[a-z0-9-]*|a\d{3,4}[a-z0-9-]*|n\d{3,4}[a-z0-9-]*|extender[^\s,;]*)/i,
    vendor: 'EFM Networks (ipTIME)',
    category: 'router',
    osHint: 'ipTIME Firmware',
    modelFormatter: (m) => `ipTIME ${m[1].toUpperCase()}`,
    weight: 48,
  },
  {
    id: 'asus-router-model',
    pattern: /\b(rt-[a-z]{1,2}\d+[a-z0-9-]*|gt-[a-z]{1,2}\d+[a-z0-9-]*|rog rapture[^\s,;]*|zenwifi[^\s,;]*)/i,
    vendor: 'ASUSTeK Computer Inc.',
    category: 'router',
    osHint: 'ASUSWRT / Merlin',
    modelFormatter: (m) => `ASUS ${m[1].toUpperCase()}`,
    weight: 46,
  },
  {
    id: 'unifi-device-model',
    pattern: /\b(udm(?:-pro|-se|-max)?|usg(?:-pro)?|uap-[a-z0-9-]+|u6-[a-z0-9-]+|u7-[a-z0-9-]+)\b/i,
    vendor: 'Ubiquiti Inc.',
    category: 'router',
    osHint: 'UniFi OS',
    modelFormatter: (m) => `UniFi ${m[1].toUpperCase()}`,
    weight: 48,
  },
  {
    id: 'mikrotik-model',
    pattern: /\b(?:routeros|mikrotik)\b.*?\b(ccr\d+[^\s,;]*|rb\d+[^\s,;]*|hap[^\s,;]*|cap[^\s,;]*)/i,
    vendor: 'MikroTik',
    category: 'router',
    osHint: 'MikroTik RouterOS',
    modelFormatter: (m) => `MikroTik ${m[1].toUpperCase()}`,
    weight: 48,
  },
  {
    id: 'fortigate-model',
    pattern: /\b(fortigate-[a-z0-9-]+|fortiwifi-[a-z0-9-]+)\b/i,
    vendor: 'Fortinet',
    category: 'router',
    osHint: 'FortiOS',
    modelFormatter: (m) => m[1],
    weight: 50,
  },
  {
    id: 'pfsense-opnsense',
    pattern: /\b(pfsense|opnsense|openwrt)\b/i,
    vendor: 'Open-Source Firewall / Router',
    category: 'router',
    osHint: 'FreeBSD / Embedded Linux',
    modelFormatter: (m) => m[1],
    weight: 46,
  },

  // NAS & Server BMC Controllers
  {
    id: 'synology-nas-model',
    pattern: /\b(ds\d{3,4}(?:[a-z]*\+?)?|rs\d{3,4}(?:[a-z]*\+?)?|fs\d{4}(?:[a-z]*\+?)?|sa\d{4}(?:[a-z]*\+?)?)(?=\s|$|[,;/])/i,
    vendor: 'Synology Inc.',
    category: 'nas',
    osHint: 'Synology DSM',
    modelFormatter: (m) => `Synology ${m[1].toUpperCase()}`,
    weight: 48,
  },
  {
    id: 'synology-dsm-generic',
    pattern: /\b(diskstation|rackstation|synology dsm)\b/i,
    vendor: 'Synology Inc.',
    category: 'nas',
    osHint: 'Synology DSM',
    modelFormatter: (m) => `Synology ${m[1]}`,
    weight: 44,
  },
  {
    id: 'qnap-nas-model',
    pattern: /\b((?:ts|tvs|tds|tes|tl)-\d{3,4}[a-z0-9-]*)\b/i,
    vendor: 'QNAP Systems',
    category: 'nas',
    osHint: 'QNAP QTS / QuTS',
    modelFormatter: (m) => `QNAP ${m[1].toUpperCase()}`,
    weight: 48,
  },
  {
    id: 'truenas-banner',
    pattern: /\b(truenas(?:\s+(?:scale|core))?)\b/i,
    vendor: 'iXsystems / TrueNAS',
    category: 'nas',
    osHint: 'TrueNAS OS',
    modelFormatter: (m) => m[1],
    weight: 48,
  },
  {
    id: 'dell-idrac',
    pattern: /\b(idrac\s*[6789]|poweredge\s+[rtm]\d{3,4}[a-z]*)\b/i,
    vendor: 'Dell Technologies',
    category: 'linux',
    osHint: 'Dell iDRAC / Server',
    modelFormatter: (m) => `Dell ${m[1].replace(/\s+/g, ' ').trim()}`,
    weight: 46,
  },
  {
    id: 'hpe-ilo',
    pattern: /\b(integrated lights-out|ilo\s*[456]|proliant\s+[a-z]{2}\d{3,4}[a-z0-9 ]*)\b/i,
    vendor: 'HPE',
    category: 'linux',
    osHint: 'HPE iLO / ProLiant',
    modelFormatter: (m) => `HPE ${m[1].trim()}`,
    weight: 46,
  },

  // Printers & Copiers / MFPs
  {
    id: 'hp-laserjet-model',
    pattern: /\b((?:color\s+)?(?:laserjet|officejet|designjet|pagewide)(?:\s+pro|\s+enterprise|\s+mfp)?\s+[a-z0-9-]+)\b/i,
    vendor: 'HP Inc.',
    category: 'printer',
    osHint: 'HP JetDirect / Embedded Print OS',
    modelFormatter: (m) => `HP ${m[1].replace(/\s+/g, ' ').trim()}`,
    weight: 48,
  },
  {
    id: 'canon-mfp-model',
    pattern: /\b((?:ir-adv|imagerunner(?:\s+advance)?|imageclass|pixma)\s+[a-z0-9-]+)\b/i,
    vendor: 'Canon Inc.',
    category: 'copier',
    osHint: 'Canon MEAP / Print Engine',
    modelFormatter: (m) => `Canon ${m[1].replace(/\s+/g, ' ').trim()}`,
    weight: 48,
  },
  {
    id: 'epson-printer-model',
    pattern: /\b((?:workforce|ecotank|surecolor)\s+[a-z0-9-]+|epson\s+[a-z]{1,3}-\d{3,4}[a-z0-9]*)\b/i,
    vendor: 'Seiko Epson',
    category: 'printer',
    osHint: 'Epson Print OS',
    modelFormatter: (m) => m[1].replace(/\s+/g, ' ').trim(),
    weight: 48,
  },
  {
    id: 'brother-printer-model',
    pattern: /\b((?:mfc|dcp|hl)-[a-z0-9]{4,10})\b/i,
    vendor: 'Brother Industries',
    category: 'printer',
    osHint: 'Brother Embedded Print Engine',
    modelFormatter: (m) => `Brother ${m[1].toUpperCase()}`,
    weight: 48,
  },
  {
    id: 'ricoh-copier-model',
    pattern: /\b((?:im\s+c|mp\s+c|sp\s+c|aficio\s+mp)\s*\d{3,4}[a-z]*)\b/i,
    vendor: 'Ricoh',
    category: 'copier',
    osHint: 'Ricoh MFP Controller',
    modelFormatter: (m) => `Ricoh ${m[1].toUpperCase().replace(/\s+/g, ' ')}`,
    weight: 48,
  },
  {
    id: 'konica-bizhub-model',
    pattern: /\b(bizhub\s+[a-z]?\d{3,4}[a-z]*)\b/i,
    vendor: 'Konica Minolta',
    category: 'copier',
    osHint: 'Konica Minolta MFP',
    modelFormatter: (m) => m[1].replace(/\s+/g, ' ').trim(),
    weight: 48,
  },
  {
    id: 'kyocera-model',
    pattern: /\b((?:taskalfa|ecosys)\s+[a-z0-9-]+)\b/i,
    vendor: 'Kyocera',
    category: 'copier',
    osHint: 'Kyocera MFP',
    modelFormatter: (m) => `Kyocera ${m[1].replace(/\s+/g, ' ').trim()}`,
    weight: 48,
  },

  // IP Camera / CCTV / NVR
  {
    id: 'hikvision-model',
    pattern: /\b(ds-(?:2cd|2de|76\d{2}|77\d{2}|96\d{2})[a-z0-9-]*)\b/i,
    vendor: 'Hikvision',
    category: 'cctv',
    osHint: 'Hikvision Embedded Linux',
    modelFormatter: (m) => `Hikvision ${m[1].toUpperCase()}`,
    weight: 50,
  },
  {
    id: 'dahua-model',
    pattern: /\b((?:dh-)?(?:ipc-h[dfw]|nvr[45]\d{3}|xvr[45]\d{3})[a-z0-9-]*)\b/i,
    vendor: 'Dahua Technology',
    category: 'cctv',
    osHint: 'Dahua Embedded Linux',
    modelFormatter: (m) => m[1].toUpperCase(),
    weight: 50,
  },
  {
    id: 'hanwha-wisenet-model',
    pattern: /\b((?:xnv|xno|qno|qnv|pno|pnv|lnd|arn)-\d{4}[a-z0-9-]*)\b/i,
    vendor: 'Hanwha Vision (Wisenet)',
    category: 'cctv',
    osHint: 'Wisenet Embedded Linux',
    modelFormatter: (m) => `Wisenet ${m[1].toUpperCase()}`,
    weight: 48,
  },
  {
    id: 'axis-cam-model',
    pattern: /\b(axis\s+[mpqf]\d{4}(?:-[a-z]+)?)\b/i,
    vendor: 'Axis Communications',
    category: 'cctv',
    osHint: 'AXIS OS',
    modelFormatter: (m) => m[1].toUpperCase(),
    weight: 50,
  },
  {
    id: 'reolink-model',
    pattern: /\b(rlc-\d{3,4}[a-z]*|rln\d+-\d+[a-z]*)\b/i,
    vendor: 'Reolink',
    category: 'cctv',
    osHint: 'Reolink Embedded Linux',
    modelFormatter: (m) => `Reolink ${m[1].toUpperCase()}`,
    weight: 48,
  },

  // Power / UPS / PDU / Smart IoT
  {
    id: 'apc-ups-model',
    pattern: /\b(smart-ups(?:\s+(?:x|srt|smt|smx|sc))?\s*\d{3,4}[a-z]*|ap[789]\d{3}[a-z]*)\b/i,
    vendor: 'APC / Schneider Electric',
    category: 'power',
    osHint: 'APC Network Management AOS',
    modelFormatter: (m) => `APC ${m[1].replace(/\s+/g, ' ').trim()}`,
    weight: 48,
  },
  {
    id: 'shelly-iot-model',
    pattern: /\b(shelly(?:plus|pro|mini|em|plug|[12]|2\.5|dimmer)[a-z0-9-]*)\b/i,
    vendor: 'Shelly (Allterco)',
    category: 'iot',
    osHint: 'Shelly Embedded IoT OS',
    modelFormatter: (m) => m[1],
    weight: 46,
  },
  {
    id: 'esphome-tasmota',
    pattern: /\b(esphome|tasmota)\b/i,
    vendor: 'Open IoT Firmware (ESP8266/ESP32)',
    category: 'iot',
    osHint: 'Embedded RTOS (IoT)',
    modelFormatter: (m) => m[1],
    weight: 44,
  },
  {
    id: 'raspberry-pi',
    pattern: /\b(raspberry\s*pi(?:\s+[3450]|(?:\s+zero))?)\b/i,
    vendor: 'Raspberry Pi Foundation',
    category: 'linux',
    osHint: 'Raspberry Pi OS / Linux',
    modelFormatter: (m) => m[1].replace(/\s+/g, ' ').trim(),
    weight: 42,
  },
];

export interface ProductFingerprintMatch {
  matched: boolean;
  vendor?: string;
  model?: string;
  category?: DeviceCategoryId;
  osHint?: string;
  pen?: number;
  sourceLabel?: string;
  evidenceWeight: number;
}

export function resolveProductFingerprint(params: {
  snmpSysObjectId?: string;
  snmpSysDescr?: string;
  snmp?: string;
  webTitle?: string;
  httpHeaders?: string;
  upnp?: string;
  mdns?: string;
  hostname?: string;
  vendor?: string;
}): ProductFingerprintMatch {
  const combined = [
    params.snmpSysDescr,
    params.snmp,
    params.webTitle,
    params.httpHeaders,
    params.upnp,
    params.mdns,
    params.hostname,
  ]
    .filter(Boolean)
    .join(' ');

  const pen = parsePenFromSysObjectId(params.snmpSysObjectId);
  const penProfile = pen ? EXTENDED_IANA_PEN_CATALOG[pen] : undefined;

  let bannerMatch: {
    rule: RecogStylePatternRule;
    model?: string;
  } | null = null;

  if (combined.trim()) {
    for (const rule of RECOG_STYLE_PRODUCT_PATTERNS) {
      const m = combined.match(rule.pattern);
      if (m) {
        bannerMatch = {
          rule,
          model: rule.modelFormatter ? rule.modelFormatter(m) : undefined,
        };
        break;
      }
    }
  }

  if (penProfile && bannerMatch) {
    return {
      matched: true,
      vendor: penProfile.vendor || bannerMatch.rule.vendor,
      model: bannerMatch.model || penProfile.familyHint,
      category: bannerMatch.rule.category || penProfile.category,
      osHint: bannerMatch.rule.osHint || penProfile.osHint,
      pen: penProfile.pen,
      sourceLabel: `IANA PEN ${penProfile.pen} + Recog Banner`,
      evidenceWeight: Math.max(52, bannerMatch.rule.weight),
    };
  }

  if (penProfile) {
    return {
      matched: true,
      vendor: penProfile.vendor,
      model: penProfile.familyHint,
      category: penProfile.category,
      osHint: penProfile.osHint,
      pen: penProfile.pen,
      sourceLabel: `IANA PEN ${penProfile.pen}`,
      evidenceWeight: 48,
    };
  }

  if (bannerMatch) {
    return {
      matched: true,
      vendor: bannerMatch.rule.vendor,
      model: bannerMatch.model,
      category: bannerMatch.rule.category,
      osHint: bannerMatch.rule.osHint,
      sourceLabel: 'Recog Banner',
      evidenceWeight: bannerMatch.rule.weight,
    };
  }

  return {
    matched: false,
    evidenceWeight: 0,
  };
}
