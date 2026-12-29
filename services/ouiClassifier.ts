import { matchSwitchVendorPriority } from './switchVendorCatalog';
import { resolveProductFingerprint } from './productFingerprintCatalog';
import { resolveAppleHardwareIdentifier } from './appleModelCatalog';

export type OUIBlockType = 'MA-L' | 'MA-M' | 'MA-S' | 'LAA' | 'LAA-VM' | 'PRIVATE' | 'UNKNOWN';

export type DeviceCategoryId =
  | 'windows'
  | 'macos'
  | 'apple_mobile'
  | 'android'
  | 'linux'
  | 'vm'
  | 'iot'
  | 'cctv'
  | 'media'
  | 'tv'
  | 'switch'
  | 'router'
  | 'nas'
  | 'printer'
  | 'copier'
  | 'fax'
  | 'hvac'
  | 'power'
  | 'plc'
  | 'console'
  | 'generic';

export interface ClassificationEvidence {
  source:
    | 'OUI'
    | 'LAA'
    | 'CHIPSET'
    | 'PORT'
    | 'MDNS'
    | 'UPNP'
    | 'HOSTNAME'
    | 'WEB'
    | 'TLS'
    | 'WSD'
    | 'SMB'
    | 'SSH'
    | 'TTL'
    | 'LLDP'
    | 'GATEWAY'
    | 'SNMP'
    | 'RULE';
  detail: string;
  weight: number;
}

export interface MacStructureAnalysis {
  cleanMac: string;
  ouiPrefix: string;
  ouiBlockType: OUIBlockType;
  isRandomizedMac: boolean;
  isMulticast: boolean;
  knownVirtualNicVendor?: string;
}

export interface HybridClassificationContext {
  ip?: string;
  hostname?: string;
  mdns?: string;
  mdnsServices?: string[];
  webTitle?: string;
  upnp?: string;
  upnpDeviceType?: string;
  wsdInfo?: string;
  smbOsInfo?: string;
  sshBanner?: string;
  lldpCapabilities?: string[];
  ttl?: number;
  snmp?: string;
  udp161Open?: boolean;
  snmpSysDescr?: string;
  snmpSysObjectId?: string;
  mac?: string;
  httpHeaders?: string;
  tlsCertInfo?: string;
  realVendor?: string;
  chipsetVendor?: string;
  vendorSource?: string;
  ouiBlockType?: string;
  ouiPrefix?: string;
  isRandomizedMac?: boolean;
  lang?: 'ko' | 'en';
}

export interface HybridClassificationResult {
  type: string;
  os: string;
  model?: string;
  deviceCategory: DeviceCategoryId;
  realVendor?: string;
  chipsetVendor?: string;
  vendorSource?: string;
  realVendorConfidence: number;
  chipsetConfidence: number;
  confidenceScore: number;
  confidenceTier: 'high' | 'medium' | 'low';
  priorityRank: number;
  ouiBlockType: OUIBlockType;
  ouiPrefix: string;
  isRandomizedMac: boolean;
  isChipsetOem: boolean;
  classificationReasons: ClassificationEvidence[];
}

const KNOWN_VIRTUAL_PREFIXES: Record<string, { vendor: string; label: string }> = {
  '525400': { vendor: 'QEMU / KVM Virtual NIC', label: 'QEMU/KVM' },
  '0242AC': { vendor: 'Docker Container Bridge', label: 'Docker' },
  '0242': { vendor: 'Docker Container Bridge', label: 'Docker' },
  '0A0027': { vendor: 'Oracle VirtualBox Host-Only', label: 'VirtualBox' },
  '00155D': { vendor: 'Microsoft Hyper-V', label: 'Hyper-V' },
  '000569': { vendor: 'VMware, Inc.', label: 'VMware' },
  '000C29': { vendor: 'VMware, Inc.', label: 'VMware' },
  '001C14': { vendor: 'VMware, Inc.', label: 'VMware' },
  '005056': { vendor: 'VMware, Inc.', label: 'VMware' },
  '080027': { vendor: 'Oracle VirtualBox', label: 'VirtualBox' },
  '00163E': { vendor: 'XenSource / Xen Hypervisor', label: 'Xen' },
  '001C42': { vendor: 'Parallels Desktop', label: 'Parallels' },
};

function formatPrefix(hex: string): string {
  if (!hex) return '';
  const pairs: string[] = [];
  for (let i = 0; i < hex.length; i += 2) {
    pairs.push(hex.slice(i, i + 2));
  }
  return pairs.join(':');
}

export function analyzeMacStructure(
  mac?: string,
  backendBlockType?: string,
  backendPrefix?: string,
  backendIsRandomized?: boolean,
  vendor?: string
): MacStructureAnalysis {
  const cleanMac = (mac || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  if (cleanMac.length < 6) {
    return {
      cleanMac,
      ouiPrefix: backendPrefix || '',
      ouiBlockType: (backendBlockType as OUIBlockType) || 'UNKNOWN',
      isRandomizedMac: Boolean(backendIsRandomized),
      isMulticast: false,
    };
  }

  const firstByte = parseInt(cleanMac.slice(0, 2), 16);
  const isMulticast = (firstByte & 0x01) !== 0;
  const isLAA = (firstByte & 0x02) !== 0 && !isMulticast;

  const prefix6 = cleanMac.slice(0, 6);
  const prefix4 = cleanMac.slice(0, 4);
  const virtualMatch = KNOWN_VIRTUAL_PREFIXES[prefix6] || KNOWN_VIRTUAL_PREFIXES[prefix4];

  if (virtualMatch) {
    return {
      cleanMac,
      ouiPrefix: backendPrefix || formatPrefix(prefix6),
      ouiBlockType: isLAA ? 'LAA-VM' : ((backendBlockType as OUIBlockType) || 'MA-L'),
      isRandomizedMac: false,
      isMulticast,
      knownVirtualNicVendor: virtualMatch.vendor,
    };
  }

  if (backendIsRandomized || isLAA) {
    return {
      cleanMac,
      ouiPrefix: backendPrefix || formatPrefix(prefix6),
      ouiBlockType: 'LAA',
      isRandomizedMac: true,
      isMulticast,
    };
  }

  const lowerV = (vendor || '').toLowerCase();
  if (
    backendBlockType === 'PRIVATE' ||
    lowerV === 'private' ||
    lowerV.includes('ieee registration authority')
  ) {
    return {
      cleanMac,
      ouiPrefix: backendPrefix || formatPrefix(prefix6),
      ouiBlockType: 'PRIVATE',
      isRandomizedMac: false,
      isMulticast,
    };
  }

  let resolvedBlock: OUIBlockType = 'MA-L';
  if (backendBlockType === 'MA-S' || backendBlockType === 'MA-M' || backendBlockType === 'MA-L') {
    resolvedBlock = backendBlockType;
  } else if (lowerV === '' || lowerV.includes('unknown')) {
    resolvedBlock = 'UNKNOWN';
  }

  return {
    cleanMac,
    ouiPrefix: backendPrefix || formatPrefix(prefix6),
    ouiBlockType: resolvedBlock,
    isRandomizedMac: false,
    isMulticast,
  };
}

interface SemanticRule {
  keywords: string[];
  category: DeviceCategoryId;
  weight: number;
  isChipsetOem?: boolean;
  osHint?: string;
  labelKo: string;
  labelEn: string;
}

const OUI_SEMANTIC_RULES: SemanticRule[] = [
  // Virtualization Hypervisors
  {
    keywords: ['vmware', 'virtualbox', 'pcs systemtechnik', 'qemu', 'xen', 'xensource', 'parallels', 'hyper-v', 'proxmox', 'docker'],
    category: 'vm',
    weight: 46,
    osHint: 'Virtual Machine / Hypervisor',
    labelKo: '가상화 하이퍼바이저 OUI',
    labelEn: 'Virtualization Hypervisor OUI',
  },
  // IP Camera / CCTV / NVR
  {
    keywords: [
      'hikvision', 'hangzhou hikvision', 'dahua', 'zhejiang dahua', 'hanwha', 'samsung techwin',
      'axis communications', 'uniview', 'zhejiang uniview', 'reolink', 'foscam', 'amcrest',
      'vivotek', 'pelco', 'idis', 'lorex', 'ezviz', 'imou', 'tiandy', 'annke'
    ],
    category: 'cctv',
    weight: 44,
    osHint: 'Embedded Linux (IP Cam / NVR)',
    labelKo: 'CCTV / IP 카메라 전용 제조사 OUI',
    labelEn: 'Dedicated CCTV / IP Camera Vendor OUI',
  },
  // IoT & Smart Home Silicon / Brands
  {
    keywords: ['espressif', 'tuya', 'nordic semiconductor', 'silicon labs', 'wiznet', 'beken', 'winnermicro', 'hi-flying', 'usr iot'],
    category: 'iot',
    weight: 34,
    isChipsetOem: true,
    osHint: 'Embedded RTOS (IoT)',
    labelKo: 'IoT Wi-Fi/MCU 칩셋 모듈 OUI',
    labelEn: 'IoT Wi-Fi / MCU Silicon OUI',
  },
  {
    keywords: [
      'shelly', 'allterco', 'aqara', 'lumi united', 'sonoff', 'itead', 'signify', 'philips lighting',
      'switchbot', 'meross', 'broadlink', 'yeelight', 'roborock', 'dreame', 'ecobee', 'nabu casa',
      'raspberry pi', 'arduino', 'netatmo', 'ring llc', 'tado', 'govee', 'lifx', 'nanoleaf', 'smartthings', 'ewelink', 'tapo'
    ],
    category: 'iot',
    weight: 42,
    osHint: 'Embedded IoT / Smart Home',
    labelKo: '스마트홈 / IoT 전용 기기 OUI',
    labelEn: 'Smart Home / IoT Vendor OUI',
  },
  // Smart TV / Audio / Media Streaming
  {
    keywords: ['sonos', 'roku', 'bose', 'sound united', 'denon', 'marantz', 'onkyo', 'yamaha', 'lg innotek', 'chromecast', 'nvidia shield'],
    category: 'media',
    weight: 40,
    osHint: 'Smart TV / Media OS',
    labelKo: '스마트 미디어/오디오 OUI',
    labelEn: 'Smart Media / Audio OUI',
  },
  // Game Consoles
  {
    keywords: ['sony interactive', 'playstation', 'nintendo', 'xbox'],
    category: 'console',
    weight: 44,
    osHint: 'Console Firmware',
    labelKo: '게임 콘솔 전용 OUI',
    labelEn: 'Game Console OUI',
  },
  // NAS / Storage
  {
    keywords: ['synology', 'qnap', 'asustor', 'terramaster', 'ixsystems', 'truenas', 'buffalo', 'western digital', 'ugreen', 'netgear readynas'],
    category: 'nas',
    weight: 44,
    osHint: 'Linux (NAS)',
    labelKo: 'NAS / 네트워크 스토리지 OUI',
    labelEn: 'NAS Storage Vendor OUI',
  },
  // Fax Dedicated Vendors
  {
    keywords: ['muratec', 'panafax', 'okifax'],
    category: 'fax',
    weight: 44,
    osHint: 'Embedded Fax Firmware',
    labelKo: '팩스 전용 장비 OUI',
    labelEn: 'Dedicated Fax Device OUI',
  },
  // Copiers / Enterprise MFPs (differentiated from single-function printers via keyword refinement)
  {
    keywords: ['ricoh', 'konica minolta', 'minolta', 'kyocera', 'fuji xerox', 'xerox', 'fujifilm business', 'toshiba tec', 'sindoh'],
    category: 'copier',
    weight: 43,
    osHint: 'Embedded Copier / MFP Controller',
    labelKo: '복사기/복합기(MFP) 전용 제조사 OUI',
    labelEn: 'Copier / MFP Vendor OUI',
  },
  // Network Printers
  {
    keywords: ['canon', 'epson', 'seiko epson', 'brother', 'zebra technologies', 'lexmark', 'pantum', 'oki data', 'sato', 'tsc auto', 'bixolon', 'star micronics', 'godex'],
    category: 'printer',
    weight: 42,
    osHint: 'Embedded Print Engine',
    labelKo: '네트워크 프린터/라벨 출력기 OUI',
    labelEn: 'Printer / Label Printer OUI',
  },
  // HVAC / Air Conditioning / Building Climate Control
  {
    keywords: [
      'daikin', 'carrier', 'trane', 'johnson controls', 'york international', 'mitsubishi electric',
      'midea', 'gree electric', 'toshiba carrier', 'fujitsu general', 'rheem', 'lennox',
      'hitachi air', 'haier', 'tado', 'ecobee', 'nest labs', 'danfoss', 'belimo', 'sensirion',
      'airtek', 'carel'
    ],
    category: 'hvac',
    weight: 44,
    osHint: 'Embedded HVAC / BMS Controller',
    labelKo: '에어컨/공조(HVAC) 제어 장비 OUI',
    labelEn: 'HVAC / Air Conditioner Vendor OUI',
  },
  // Power Control / UPS / PDU / Solar Inverter / Smart Meter / EV Charger
  {
    keywords: [
      'american power conversion', 'apc by schneider', 'schneider electric', 'eaton', 'vertiv',
      'liebert', 'emerson network', 'cyberpower', 'tripp lite', 'raritan', 'servertech', 'geist',
      'socomec', 'riello', 'delta electronics', 'solaredge', 'fronius', 'enphase', 'growatt',
      'sma solar', 'sungrow', 'goodwe', 'mean well', 'abb ', 'ls electric', 'ls industrial',
      'hyosung heavy', 'landis+gyr', 'itron', 'kamstrup', 'janitza', 'eastron', 'shelly energy',
      'wallbox', 'chargepoint', 'signet ev', 'daeyoung chaevi'
    ],
    category: 'power',
    weight: 45,
    osHint: 'Embedded Power / UPS / PDU Firmware',
    labelKo: '전력제어/UPS/PDU/인버터 제조사 OUI',
    labelEn: 'Power Control / UPS / PDU / Inverter Vendor OUI',
  },
  // Industrial Control / PLC / SCADA / Automation (Non-Switch)
  {
    keywords: [
      'rockwell automation', 'allen-bradley', 'beckhoff', 'omron', 'keyence', 'fanuc',
      'yaskawa', 'turck', 'ifm electronic', 'wago', 'b&r industrial', 'modicon', 'pilz',
      'festo', 'autonics', 'mitsubishi heavy', 'honeywell', 'emerson process', 'yokogawa'
    ],
    category: 'plc',
    weight: 43,
    osHint: 'Industrial PLC / RTU / SCADA',
    labelKo: '산업제어/PLC/자동화 장비 OUI',
    labelEn: 'Industrial PLC / Automation Vendor OUI',
  },
  // Smart TV / Digital Signage / Display
  {
    keywords: ['vizio', 'hisense', 'tcl ', 'roku', 'sharp corporation', 'benq', 'viewsonic', 'optoma', 'epson projector', 'lg display', 'tpv technology', 'vestel', 'skyworth', 'changhong', 'innolux', 'boe technology'],
    category: 'tv',
    weight: 42,
    osHint: 'Smart TV / Signage OS',
    labelKo: 'TV/디스플레이/사이니지 전용 OUI',
    labelEn: 'TV / Display / Signage Vendor OUI',
  },
  // Network Test & Measurement Analyzers (Fluke Networks / NetAlly)
  {
    keywords: [
      'fluke networks', 'john fluke', 'fluke corp', 'fluke process', 'fluke biomedical',
      'netally', 'linkiq', 'linksprinter', 'linkrunner', 'etherscope', 'cyberscope',
      'aircheck', 'versiv', 'dsx-8000', 'dsx-5000', 'cableiq', 'microscanner', 'optiview'
    ],
    category: 'generic',
    weight: 48,
    osHint: 'Network Cable / LAN Analyzer',
    labelKo: '네트워크 계측·진단 장비 (Fluke Networks / NetAlly)',
    labelEn: 'Network Test & Measurement Analyzer (Fluke Networks / NetAlly)',
  },
  // Dedicated Switching-Hub Manufacturers (highest priority for L2/L3 switch classification)
  {
    keywords: [
      'cisco', 'meraki', 'aruba', 'procurve', 'juniper', 'arista', 'extreme networks',
      'brocade', 'ruckus', 'allied telesis', 'dasan', 'ubiquoss', 'corecess', 'handreamnet',
      'piolink', 'tifront', 'soltech', 'netis', 'shenzhen netis',
      'edgecore', 'accton', 'planet technology', 'moxa', 'hirschmann', 'westermo', 'eltex',
      'mellanox', 'etherwan', 'n-tron', 'red lion', 'korenix', 'antaira', 'comnet',
      'advantech', 'trendnet', 'trendware', 'tenda', 'micas networks', 'four-faith',
      'fs.com', 'fiberstore', 'ruijie', 'new h3c', 'h3c', 'alcatel-lucent', 'garrettcom',
      'hasivo', 'sodola', 'xikestor', 'horaco', 'keeplink', 'mokerlink', 'nicgiga',
      'oring industrial', 'perle',
      'cnmatrix', 'araknis', 'netonix', 'alta labs', 'lancom', 'ruggedcom', 'weidmuller',
      'weidmüller', 'harting', 'kyland', 'raisecom', 'ctc union', 'alaxala', 'apresia',
      'bdcom', 'ufispace', 'cudy', 'yuanley', 'binardat', 'vimin'
    ],
    category: 'switch',
    weight: 44,
    osHint: 'Switch NOS / Embedded Linux',
    labelKo: '스위칭 허브 전용 제조사 OUI',
    labelEn: 'Dedicated Switching Hub Vendor OUI',
  },
  // Router / Firewall / AP / Multi-function Network Infra
  {
    keywords: [
      'efm networks', 'iptime', 'tp-link', 'omada', 'ubiquiti', 'mikrotik', 'netgear',
      'd-link', 'zyxel', 'linksys', 'draytek', 'fortinet', 'nokia shanghai bell', 'fiberhome',
      'cambium', 'sonicwall', 'watchguard', 'peplink', 'huawei', 'sophos', 'barracuda',
      'palo alto', 'engenius', 'senao', 'mercusys', 'zte', 'teltonika'
    ],
    category: 'router',
    weight: 40,
    osHint: 'Network OS / Embedded Linux',
    labelKo: '네트워크 인프라(공유기/AP/방화벽/스위치) OUI',
    labelEn: 'Router / AP / Firewall / Switch Vendor OUI',
  },
  // Enterprise PC / Workstation OEMs (soft weight so server/Linux/printer port signals override cleanly)
  {
    keywords: ['dell', 'hp inc', 'hewlett packard', 'lenovo', 'asustek', 'gigabyte', 'asrock', 'micro-star', 'microsoft surface', 'fujitsu'],
    category: 'windows',
    weight: 20,
    labelKo: 'PC / 워크스테이션 제조사 OUI (포트 신호로 OS 세부 판별)',
    labelEn: 'PC / Workstation OEM OUI (Refined by Port Signals)',
  },
  // Generic NIC / Wi-Fi Chipset OEMs (must stay lightweight so Product/Port signals win)
  {
    keywords: [
      'realtek', 'intel', 'broadcom', 'qualcomm', 'mediatek', 'atheros', 'marvell',
      'murata', 'azurewave', 'liteon', 'lite-on', 'shenzhen bilian', 'fn-link',
      'chengdu merii', 'cybertan', 'gemtek', 'sparklan', 'foxconn', 'hon hai',
      'compal', 'quanta', 'wistron', 'pegatron', 'luxshare', 'universal scientific', 'texas instruments'
    ],
    category: 'windows',
    weight: 14,
    isChipsetOem: true,
    labelKo: '범용 네트워크 칩셋 OEM (완제품 추가 추론)',
    labelEn: 'Generic NIC Chipset OEM (Deferred to Protocol Signals)',
  },
  // Android Mobile Brands
  {
    keywords: ['xiaomi', 'oneplus', 'oppo', 'vivo', 'realme', 'honor device', 'motorola', 'nothing technology'],
    category: 'android',
    weight: 34,
    osHint: 'Android',
    labelKo: '모바일 단말 제조사 OUI',
    labelEn: 'Mobile Device Vendor OUI',
  },
  // Apple
  {
    keywords: ['apple'],
    category: 'apple_mobile',
    weight: 28,
    osHint: 'Apple iOS / macOS',
    labelKo: 'Apple 하드웨어 OUI',
    labelEn: 'Apple Hardware OUI',
  },
  // Samsung / LG Electronics (Multi-product: Mobile, TV, PC, Appliance)
  {
    keywords: ['samsung'],
    category: 'android',
    weight: 22,
    labelKo: 'Samsung 복합 제품군 OUI (포트/UPnP로 세부 판별)',
    labelEn: 'Samsung Multi-Product OUI',
  },
  {
    keywords: ['lg electronics'],
    category: 'media',
    weight: 20,
    labelKo: 'LG 전자 제품군 OUI (스마트TV/가전/PC)',
    labelEn: 'LG Electronics OUI',
  },
];

function extractSpecificAppleModel(corpus: string): { category: DeviceCategoryId; type: string; os: string; model: string } | null {
  const hwIdMatch = resolveAppleHardwareIdentifier(corpus);
  if (hwIdMatch) {
    return {
      category: hwIdMatch.category,
      type: hwIdMatch.type,
      os: hwIdMatch.os,
      model: hwIdMatch.model,
    };
  }

  const iphoneModelMatch = corpus.match(/iphone(\d+),(\d+)/i);
  if (iphoneModelMatch) {
    const major = parseInt(iphoneModelMatch[1], 10);
    let mappedModel = 'iPhone';
    if (major === 17) mappedModel = 'iPhone 16 Series';
    else if (major === 16) mappedModel = 'iPhone 15 Series';
    else if (major === 15) mappedModel = 'iPhone 14 Series';
    else if (major === 14) mappedModel = 'iPhone 13 Series';
    else if (major === 13) mappedModel = 'iPhone 12 Series';
    else if (major === 12) mappedModel = 'iPhone 11 Series';
    else if (major === 11) mappedModel = 'iPhone XS/XR';
    else if (major === 10) mappedModel = 'iPhone X/8';
    else if (major <= 9) mappedModel = 'iPhone (Legacy)';
    return { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: mappedModel };
  }

  if (corpus.includes('iphone')) {
    let iphoneLabel = 'iPhone';
    if (corpus.includes('16 pro max') || corpus.includes('16promax')) iphoneLabel = 'iPhone 16 Pro Max';
    else if (corpus.includes('16 pro') || corpus.includes('16pro')) iphoneLabel = 'iPhone 16 Pro';
    else if (corpus.includes('16 plus') || corpus.includes('16plus')) iphoneLabel = 'iPhone 16 Plus';
    else if (corpus.includes('iphone 16') || corpus.includes('iphone16')) iphoneLabel = 'iPhone 16';
    else if (corpus.includes('15 pro max') || corpus.includes('15promax')) iphoneLabel = 'iPhone 15 Pro Max';
    else if (corpus.includes('15 pro') || corpus.includes('15pro')) iphoneLabel = 'iPhone 15 Pro';
    else if (corpus.includes('15 plus') || corpus.includes('15plus')) iphoneLabel = 'iPhone 15 Plus';
    else if (corpus.includes('iphone 15') || corpus.includes('iphone15')) iphoneLabel = 'iPhone 15';
    else if (corpus.includes('14 pro max') || corpus.includes('14promax')) iphoneLabel = 'iPhone 14 Pro Max';
    else if (corpus.includes('14 pro') || corpus.includes('14pro')) iphoneLabel = 'iPhone 14 Pro';
    else if (corpus.includes('iphone 14') || corpus.includes('iphone14')) iphoneLabel = 'iPhone 14';
    else if (corpus.includes('13 pro max') || corpus.includes('13promax')) iphoneLabel = 'iPhone 13 Pro Max';
    else if (corpus.includes('13 pro') || corpus.includes('13pro')) iphoneLabel = 'iPhone 13 Pro';
    else if (corpus.includes('13 mini') || corpus.includes('13mini')) iphoneLabel = 'iPhone 13 mini';
    else if (corpus.includes('iphone 13') || corpus.includes('iphone13')) iphoneLabel = 'iPhone 13';
    else if (corpus.includes('iphone 12') || corpus.includes('iphone12')) iphoneLabel = 'iPhone 12';
    else if (corpus.includes('iphone 11') || corpus.includes('iphone11')) iphoneLabel = 'iPhone 11';
    else if (corpus.includes('iphone se') || corpus.includes('iphonese')) iphoneLabel = 'iPhone SE';
    return { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: iphoneLabel };
  }

  if (/ipad(\d+),(\d+)/i.test(corpus) || corpus.includes('ipad')) {
    let ipadLabel = 'iPad';
    if (corpus.includes('ipad pro') || corpus.includes('ipadpro')) ipadLabel = 'iPad Pro';
    else if (corpus.includes('ipad air') || corpus.includes('ipadair')) ipadLabel = 'iPad Air';
    else if (corpus.includes('ipad mini') || corpus.includes('ipadmini')) ipadLabel = 'iPad mini';
    return { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: ipadLabel };
  }

  if (corpus.includes('applewatch') || corpus.includes('apple watch')) {
    return { category: 'apple_mobile', type: 'Apple Watch', os: 'watchOS', model: 'Apple Watch' };
  }
  if (corpus.includes('appletv') || corpus.includes('apple tv')) {
    return { category: 'media', type: 'Apple TV', os: 'tvOS', model: 'Apple TV' };
  }
  if (corpus.includes('homepod')) {
    return { category: 'media', type: 'HomePod', os: 'audioOS', model: 'Apple HomePod' };
  }
  if (corpus.includes('macbook')) {
    const macType = corpus.includes('pro') ? 'MacBook Pro' : corpus.includes('air') ? 'MacBook Air' : 'MacBook';
    return { category: 'macos', type: macType, os: 'macOS', model: macType };
  }
  if (corpus.includes('imac')) return { category: 'macos', type: 'iMac', os: 'macOS', model: 'iMac' };
  if (corpus.includes('mac mini') || corpus.includes('macmini')) return { category: 'macos', type: 'Mac mini', os: 'macOS', model: 'Mac mini' };
  if (corpus.includes('mac studio') || corpus.includes('macstudio')) return { category: 'macos', type: 'Mac Studio', os: 'macOS', model: 'Mac Studio' };
  return null;
}

function extractAndroidModel(corpus: string): { type: string; os: string; model: string } | null {
  if (/sm-s93[0-9]/i.test(corpus) || corpus.includes('galaxy s25') || corpus.includes('galaxys25')) {
    const model = corpus.includes('ultra') ? 'Galaxy S25 Ultra' : (corpus.includes('+') || corpus.includes('plus')) ? 'Galaxy S25+' : 'Galaxy S25';
    return { type: 'Galaxy S-Series', os: 'Android (One UI)', model };
  }
  if (/sm-s928/i.test(corpus) || corpus.includes('galaxy s24 ultra') || corpus.includes('s24 ultra')) {
    return { type: 'Galaxy S-Series', os: 'Android (One UI)', model: 'Galaxy S24 Ultra' };
  }
  if (/sm-s926/i.test(corpus) || corpus.includes('galaxy s24+') || corpus.includes('s24 plus') || corpus.includes('s24+')) {
    return { type: 'Galaxy S-Series', os: 'Android (One UI)', model: 'Galaxy S24+' };
  }
  if (/sm-s92[0-9]/i.test(corpus) || corpus.includes('galaxy s24') || corpus.includes('galaxys24')) {
    return { type: 'Galaxy S-Series', os: 'Android (One UI)', model: 'Galaxy S24' };
  }
  if (/sm-s918/i.test(corpus) || corpus.includes('galaxy s23 ultra') || corpus.includes('s23 ultra')) {
    return { type: 'Galaxy S-Series', os: 'Android (One UI)', model: 'Galaxy S23 Ultra' };
  }
  if (/sm-s916/i.test(corpus) || corpus.includes('galaxy s23+') || corpus.includes('s23+')) {
    return { type: 'Galaxy S-Series', os: 'Android (One UI)', model: 'Galaxy S23+' };
  }
  if (/sm-s91[0-9]/i.test(corpus) || corpus.includes('galaxy s23') || corpus.includes('galaxys23')) {
    return { type: 'Galaxy S-Series', os: 'Android (One UI)', model: 'Galaxy S23' };
  }
  if (/sm-s90[0-9]/i.test(corpus) || corpus.includes('galaxy s22') || corpus.includes('galaxys22')) {
    const model = corpus.includes('ultra') ? 'Galaxy S22 Ultra' : 'Galaxy S22';
    return { type: 'Galaxy S-Series', os: 'Android (One UI)', model };
  }
  if (/sm-f9[0-9]{2}/i.test(corpus) || corpus.includes('z fold') || corpus.includes('zfold')) {
    return { type: 'Galaxy Z-Series', os: 'Android (One UI)', model: 'Galaxy Z Fold' };
  }
  if (/sm-f7[0-9]{2}/i.test(corpus) || corpus.includes('z flip') || corpus.includes('zflip')) {
    return { type: 'Galaxy Z-Series', os: 'Android (One UI)', model: 'Galaxy Z Flip' };
  }
  if (/sm-x[0-9]{3}/i.test(corpus) || /sm-t[0-9]{3}/i.test(corpus) || corpus.includes('galaxy tab')) {
    return { type: 'Galaxy Tab', os: 'Android (One UI)', model: 'Galaxy Tab' };
  }
  if (/sm-a[0-9]{3}/i.test(corpus) || corpus.includes('galaxy a')) {
    const aMatch = corpus.match(/sm-a(\d{2,3})/i);
    const model = aMatch ? `Galaxy A${aMatch[1].slice(0, 2)}` : 'Galaxy A-Series';
    return { type: 'Galaxy A-Series', os: 'Android (One UI)', model };
  }
  if (corpus.includes('galaxy')) {
    return { type: 'Galaxy', os: 'Android (One UI)', model: 'Samsung Galaxy' };
  }
  if (corpus.includes('pixel')) {
    let pixelModel = 'Pixel';
    if (corpus.includes('pixel 9 pro')) pixelModel = 'Pixel 9 Pro';
    else if (corpus.includes('pixel 9')) pixelModel = 'Pixel 9';
    else if (corpus.includes('pixel 8 pro')) pixelModel = 'Pixel 8 Pro';
    else if (corpus.includes('pixel 8')) pixelModel = 'Pixel 8';
    else if (corpus.includes('pixel 7')) pixelModel = 'Pixel 7';
    return { type: 'Pixel', os: 'Android', model: pixelModel };
  }
  if (corpus.includes('redmi') || corpus.includes('poco') || corpus.includes('xiaomi') || corpus.includes('hyperos')) {
    const brand = corpus.includes('poco') ? 'POCO (Xiaomi)' : corpus.includes('redmi') ? 'Redmi (Xiaomi)' : 'Xiaomi Phone';
    return { type: 'Xiaomi / Redmi', os: 'Android (HyperOS)', model: brand };
  }
  return null;
}

export function classifyDeviceHybrid(
  vendor: string,
  openPorts: number[] = [],
  s: any,
  context?: HybridClassificationContext
): HybridClassificationResult {
  const isKo = (context?.lang || s?.lang || 'ko') === 'ko';
  const macAnalysis = analyzeMacStructure(
    context?.mac,
    context?.ouiBlockType,
    context?.ouiPrefix,
    context?.isRandomizedMac,
    vendor
  );

  const effectiveVendor = macAnalysis.knownVirtualNicVendor || vendor || '';
  const v = effectiveVendor.toLowerCase();
  const hostname = (context?.hostname || '').toLowerCase();
  const mdns = (context?.mdns || '').toLowerCase();
  const mdnsServiceStr = (context?.mdnsServices || []).join(' ').toLowerCase();
  const mdnsCombined = `${mdns} ${mdnsServiceStr}`.trim();
  const webTitle = (context?.webTitle || '').toLowerCase();
  const upnp = (context?.upnp || '').toLowerCase();
  const upnpDeviceType = (context?.upnpDeviceType || '').toLowerCase();
  const wsdInfo = (context?.wsdInfo || '').toLowerCase();
  const smbOsInfo = (context?.smbOsInfo || '').toLowerCase();
  const sshBanner = (context?.sshBanner || '').toLowerCase();
  const lldpCaps = (context?.lldpCapabilities || []).map((c) => c.toLowerCase());
  const ttl = typeof context?.ttl === 'number' && context.ttl > 0 ? context.ttl : 0;
  const snmp = (context?.snmp || '').toLowerCase();
  const snmpSysDescr = (context?.snmpSysDescr || '').toLowerCase();
  const snmpSysObjectId = (context?.snmpSysObjectId || '').toLowerCase();
  const httpHeaders = (context?.httpHeaders || '').toLowerCase();
  const tlsCertInfoRaw = (context?.tlsCertInfo || '').toLowerCase();
  // Exclude Issuer= CA segment from classification matching so corporate SSL inspection proxies
  // (e.g. Fortinet/Sophos CA) do not falsely classify every HTTPS host as a firewall/router.
  const tlsSubjectInfo = tlsCertInfoRaw
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith('issuer='))
    .join(' | ');
  const webCorpus = `${webTitle} ${httpHeaders} ${tlsSubjectInfo}`.trim();
  const contextRealVendor = context?.realVendor || '';
  const contextChipsetVendor = macAnalysis.knownVirtualNicVendor || context?.chipsetVendor || effectiveVendor;
  const contextVendorSource = context?.vendorSource || '';
  const ip = context?.ip || '';

  const corpus = `${hostname} ${mdnsCombined} ${webCorpus} ${upnp} ${upnpDeviceType} ${wsdInfo} ${smbOsInfo} ${sshBanner} ${snmp} ${snmpSysDescr} ${snmpSysObjectId} ${v} ${contextRealVendor}`.toLowerCase();

  // ===========================================================================
  // 1. Vendor / Protocol Priority Hierarchy
  // ===========================================================================
  let determinedRealVendor: string | undefined = contextRealVendor || undefined;
  let determinedVendorSource: string | undefined = contextVendorSource || undefined;
  let realVendorConfidence = 75;
  let chipsetConfidence = macAnalysis.isRandomizedMac ? 45 : (macAnalysis.ouiBlockType === 'MA-S' ? 94 : macAnalysis.ouiBlockType === 'MA-M' ? 90 : macAnalysis.ouiBlockType === 'MA-L' ? 85 : 55);
  let priorityRank = 5;

  const hasUpnpXml = Boolean(
    upnp ||
      contextVendorSource === 'UPNP' ||
      contextVendorSource === 'UPNP_XML' ||
      upnp.includes('<manufacturer>') ||
      upnp.includes('<friendlyname>') ||
      upnp.includes('devicetype')
  );
  const hasMdns = Boolean(
    mdnsCombined ||
      contextVendorSource === 'MDNS' ||
      mdnsCombined.includes('_airplay._tcp') ||
      mdnsCombined.includes('_googlecast._tcp') ||
      mdnsCombined.includes('_companion-link._tcp') ||
      mdnsCombined.includes('_hap._tcp') ||
      mdnsCombined.includes('_ipp._tcp')
  );
  const hasSnmpSignal = Boolean(
    snmpSysObjectId ||
      snmpSysDescr ||
      contextVendorSource === 'SNMP'
  );
  const hasSmb = Boolean(
    smbOsInfo ||
      hostname.includes('workgroup') ||
      hostname.includes('smb') ||
      contextVendorSource === 'SMB' ||
      contextVendorSource === 'NETBIOS'
  );
  const hasWeb = Boolean(
    webCorpus ||
      contextVendorSource === 'WEB' ||
      contextVendorSource === 'HTTP'
  );

  const productFingerprint = resolveProductFingerprint({
    snmpSysObjectId: context?.snmpSysObjectId,
    snmpSysDescr: context?.snmpSysDescr,
    snmp: context?.snmp,
    webTitle: context?.webTitle,
    httpHeaders: `${context?.httpHeaders || ''} ${tlsSubjectInfo} ${context?.sshBanner || ''}`.trim() || undefined,
    upnp: `${context?.upnp || ''} ${context?.upnpDeviceType || ''}`.trim() || undefined,
    mdns: mdnsCombined || undefined,
    wsdInfo: context?.wsdInfo,
    smbOsInfo: context?.smbOsInfo,
    hostname: context?.hostname,
    vendor: effectiveVendor,
  });

  if (hasUpnpXml) {
    priorityRank = 1;
    realVendorConfidence = 99;
    determinedVendorSource = 'UPnP XML';
    if (!determinedRealVendor && upnp) {
      const xmlMfrMatch = upnp.match(/<manufacturer>(.*?)<\/manufacturer>/i);
      if (xmlMfrMatch && xmlMfrMatch[1]) {
        determinedRealVendor = xmlMfrMatch[1].trim();
      }
    }
  } else if (hasSnmpSignal) {
    priorityRank = 2;
    realVendorConfidence = 96;
    determinedVendorSource = productFingerprint.pen ? `SNMP (${productFingerprint.sourceLabel})` : 'SNMP';
  } else if (hasMdns) {
    priorityRank = 2;
    realVendorConfidence = 95;
    determinedVendorSource = 'mDNS TXT';
  } else if (hasSmb) {
    priorityRank = 3;
    realVendorConfidence = 90;
    determinedVendorSource = 'SMB/NetBIOS';
  } else if (hasWeb) {
    priorityRank = 4;
    realVendorConfidence = productFingerprint.matched ? 90 : 85;
    determinedVendorSource = productFingerprint.matched ? (productFingerprint.sourceLabel || 'HTTP Web') : 'HTTP Web';
  } else if (macAnalysis.isRandomizedMac) {
    priorityRank = 5;
    realVendorConfidence = productFingerprint.matched ? 88 : 60;
    determinedVendorSource = productFingerprint.matched ? (productFingerprint.sourceLabel || 'LAA Backtrack') : 'LAA Backtrack';
  } else {
    priorityRank = 5;
    realVendorConfidence = chipsetConfidence;
    determinedVendorSource = macAnalysis.ouiBlockType !== 'UNKNOWN' ? `IEEE ${macAnalysis.ouiBlockType}` : 'IEEE OUI';
  }

  if (!determinedRealVendor && productFingerprint.matched && productFingerprint.vendor) {
    determinedRealVendor = productFingerprint.vendor;
    realVendorConfidence = productFingerprint.pen ? Math.max(realVendorConfidence, 96) : Math.max(realVendorConfidence, 90);
    if (priorityRank >= 5 && productFingerprint.sourceLabel) {
      priorityRank = productFingerprint.pen ? 2 : 4;
      determinedVendorSource = productFingerprint.sourceLabel;
    }
  }

  // ===========================================================================
  // 2. Hybrid Multi-Signal Category Scoring Matrix
  // ===========================================================================
  const scores: Record<DeviceCategoryId, number> = {
    windows: 0,
    macos: 0,
    apple_mobile: 0,
    android: 0,
    linux: 0,
    vm: 0,
    iot: 0,
    cctv: 0,
    media: 0,
    tv: 0,
    switch: 0,
    router: 0,
    nas: 0,
    printer: 0,
    copier: 0,
    fax: 0,
    hvac: 0,
    power: 0,
    plc: 0,
    console: 0,
    generic: 5,
  };

  const reasonsByCategory: Record<DeviceCategoryId, ClassificationEvidence[]> = {
    windows: [],
    macos: [],
    apple_mobile: [],
    android: [],
    linux: [],
    vm: [],
    iot: [],
    cctv: [],
    media: [],
    tv: [],
    switch: [],
    router: [],
    nas: [],
    printer: [],
    copier: [],
    fax: [],
    hvac: [],
    power: [],
    plc: [],
    console: [],
    generic: [],
  };

  const sourceWeightCaps: Record<DeviceCategoryId, Partial<Record<ClassificationEvidence['source'], number>>> = {
    windows: {}, macos: {}, apple_mobile: {}, android: {}, linux: {}, vm: {},
    iot: {}, cctv: {}, media: {}, tv: {}, switch: {}, router: {}, nas: {},
    printer: {}, copier: {}, fax: {}, hvac: {}, power: {}, plc: {}, console: {}, generic: {},
  };

  const MAX_PER_SOURCE_WEIGHT = 58;

  const addSignal = (
    cat: DeviceCategoryId,
    source: ClassificationEvidence['source'],
    detail: string,
    weight: number
  ) => {
    const prev = sourceWeightCaps[cat][source] || 0;
    const effectiveAdd = weight > 0 ? Math.max(0, Math.min(weight, MAX_PER_SOURCE_WEIGHT - prev)) : weight;
    if (weight > 0) {
      if (effectiveAdd === 0) return;
      sourceWeightCaps[cat][source] = prev + effectiveAdd;
    }
    scores[cat] += effectiveAdd;
    reasonsByCategory[cat].push({ source, detail, weight: effectiveAdd });
  };

  // --- Signal A: IEEE OUI Semantic Matching & Block Precision ---
  let isChipsetOem = false;
  let matchedOemRule = false;

  if (macAnalysis.knownVirtualNicVendor) {
    addSignal(
      'vm',
      'OUI',
      isKo
        ? `가상화 NIC 접두사 (${macAnalysis.ouiPrefix} · ${macAnalysis.knownVirtualNicVendor})`
        : `Virtual NIC Prefix (${macAnalysis.ouiPrefix} · ${macAnalysis.knownVirtualNicVendor})`,
      48
    );
    matchedOemRule = true;
  } else if (macAnalysis.isRandomizedMac) {
    // LAA Randomized MAC can belong to iOS, Android, Windows 11, macOS, or Linux laptops.
    // Do NOT blindly award +18 to android/apple_mobile (causes tie bias toward android).
    // Defer classification to actual protocol/service/hostname/port evidence.
    addSignal(
      'generic',
      'LAA',
      isKo
        ? 'LAA 랜덤 MAC 비트 감지 (모바일/노트북 프라이버시 주소 — 프로토콜 근거 대기)'
        : 'LAA Randomized MAC Detected (Mobile/Laptop Privacy — awaiting protocol evidence)',
      8
    );
  } else if (v && !v.includes('unknown') && macAnalysis.ouiBlockType !== 'PRIVATE') {
    for (const rule of OUI_SEMANTIC_RULES) {
      if (rule.keywords.some((kw) => v.includes(kw))) {
        matchedOemRule = true;
        if (rule.isChipsetOem) isChipsetOem = true;
        const blockBonus = macAnalysis.ouiBlockType === 'MA-S' ? 8 : macAnalysis.ouiBlockType === 'MA-M' ? 5 : 0;
        addSignal(
          rule.category,
          rule.isChipsetOem ? 'CHIPSET' : 'OUI',
          isKo
            ? `${macAnalysis.ouiBlockType} ${rule.labelKo} (${effectiveVendor})`
            : `${macAnalysis.ouiBlockType} ${rule.labelEn} (${effectiveVendor})`,
          rule.weight + blockBonus
        );
        break;
      }
    }

    if (!matchedOemRule && macAnalysis.ouiBlockType !== 'UNKNOWN') {
      const blockBonus = macAnalysis.ouiBlockType === 'MA-S' ? 6 : macAnalysis.ouiBlockType === 'MA-M' ? 4 : 0;
      addSignal(
        'generic',
        'OUI',
        isKo ? `${macAnalysis.ouiBlockType} 제조사 매칭 (${effectiveVendor})` : `${macAnalysis.ouiBlockType} Vendor Match (${effectiveVendor})`,
        16 + blockBonus
      );
    }
  } else if (macAnalysis.ouiBlockType === 'PRIVATE') {
    addSignal(
      'generic',
      'OUI',
      isKo ? 'IEEE Private 할당 블록 (다목적/익명 제조사)' : 'IEEE Private Block Allocation',
      10
    );
  }

  // --- Signal B: Port Signatures ---
  const hasPort = (p: number) => openPorts.includes(p);

  if (hasPort(554) || hasPort(37777) || hasPort(8899)) {
    const portLabels = [554, 37777, 8899].filter((p) => hasPort(p)).join(', ');
    addSignal(
      'cctv',
      'PORT',
      isKo ? `영상 스트리밍/ONVIF 포트 개방 (${portLabels})` : `RTSP / CCTV Port Signature (${portLabels})`,
      38
    );
  }
  if (hasPort(8000) && (v.includes('hikvision') || corpus.includes('hikvision') || corpus.includes('camera') || corpus.includes('nvr'))) {
    addSignal('cctv', 'PORT', isKo ? 'Hikvision SDK 포트 8000 활성' : 'Hikvision Port 8000 Active', 24);
  }

  if (hasPort(9100) || hasPort(631) || hasPort(515)) {
    const pList = [9100, 631, 515].filter((p) => hasPort(p)).join(', ');
    const isCopierHint = /\b(copier|mfp|multifunction|bizhub|imagerunner|taskalfa|ecosys|aficio|workcentre|versalink|altalink|apeosport|docucentre|im c|mp c)\b|복합기|복사기/i.test(corpus);
    const isFaxHint = /\b(fax|telefax|facsimile|panafax|okifax|muratec)\b|팩스/i.test(corpus);
    if (isFaxHint) {
      addSignal('fax', 'PORT', isKo ? `팩스/복합기 인쇄 포트 (${pList})` : `Fax/MFP Port (${pList})`, 40);
    } else if (isCopierHint || scores.copier > 0) {
      addSignal('copier', 'PORT', isKo ? `복사기/복합기 인쇄 포트 개방 (${pList})` : `Copier/MFP Port (${pList})`, 44);
    } else {
      addSignal(
        'printer',
        'PORT',
        isKo ? `프린터 인쇄 스풀러/IPP 포트 개방 (${pList})` : `Printer JetDirect/IPP Port (${pList})`,
        42
      );
    }
  }
  if (hasPort(4559)) {
    addSignal('fax', 'PORT', isKo ? 'HylaFAX 네트워크 팩스 포트 4559 개방' : 'HylaFAX Network Fax Port 4559', 46);
  }
  if (hasPort(47808)) {
    const isHvacPortHint = /\b(hvac|aircon|air cond|daikin|carrier|trane|chiller|ahu|vrf|vrv|fcu|thermostat|whisen|windfree)\b|에어컨|공조|냉난방/i.test(corpus);
    addSignal(
      isHvacPortHint ? 'hvac' : 'plc',
      'PORT',
      isKo
        ? `BACnet/IP 빌딩·공조 제어 포트 (UDP 47808)`
        : `BACnet/IP Building/HVAC Control Port (UDP 47808)`,
      44
    );
  }
  if (hasPort(502) || hasPort(44818) || hasPort(102)) {
    const indPorts = [502, 44818, 102].filter((p) => hasPort(p)).join(', ');
    const isPowerHint = /\b(ups|pdu|inverter|solar|meter|energy|power|bess|ess|breaker|switchgear|eaton|apc|schneider|vertiv)\b|전력|인버터|태양광|분전반|배전반/i.test(corpus);
    const isHvacHint = /\b(hvac|aircon|daikin|carrier|trane|chiller|ahu|vrf|vrv)\b|에어컨|공조/i.test(corpus);
    addSignal(
      isPowerHint ? 'power' : isHvacHint ? 'hvac' : 'plc',
      'PORT',
      isKo
        ? `${isPowerHint ? '전력/UPS/인버터 Modbus' : isHvacHint ? '공조 제어 Modbus' : '산업용 PLC/Modbus/S7'} 포트 활성 (${indPorts})`
        : `${isPowerHint ? 'Power/UPS Modbus' : isHvacHint ? 'HVAC Modbus' : 'Industrial PLC/Modbus/S7'} Port (${indPorts})`,
      44
    );
  }

  if (hasPort(1883) || hasPort(8883)) {
    addSignal(
      'iot',
      'PORT',
      isKo ? 'IoT MQTT 브로커/클라이언트 포트 (1883/8883)' : 'IoT MQTT Protocol Port (1883/8883)',
      38
    );
  }

  if (hasPort(62078)) {
    addSignal(
      'apple_mobile',
      'PORT',
      isKo ? 'Apple iOS 모바일 동기화 포트 62078 개방' : 'Apple iOS MobDev Sync Port 62078',
      45
    );
  }

  if (hasPort(445) || hasPort(135) || hasPort(3389)) {
    const winPorts = [445, 135, 3389].filter((p) => hasPort(p)).join(', ');
    addSignal(
      'windows',
      'PORT',
      isKo ? `Windows SMB/RPC/RDP 포트 활성 (${winPorts})` : `Windows SMB/RPC/RDP Port (${winPorts})`,
      hasPort(3389) ? 38 : 34
    );
  }
  if (hasPort(5985) || hasPort(5986) || hasPort(1433) || (hasPort(389) && hasPort(88))) {
    const srvPorts = [5985, 5986, 1433, 389, 88].filter((p) => hasPort(p)).join(', ');
    addSignal(
      'windows',
      'PORT',
      isKo ? `Windows Server / AD / MSSQL 관리 포트 활성 (${srvPorts})` : `Windows Server / AD / MSSQL Port (${srvPorts})`,
      42
    );
  }
  if ((hasPort(5060) || hasPort(5061)) && (v.includes('yealink') || v.includes('polycom') || v.includes('grandstream') || v.includes('avaya') || corpus.includes('sip') || corpus.includes('phone'))) {
    addSignal(
      'iot',
      'PORT',
      isKo ? 'VoIP SIP 단말 포트 활성 (5060/5061)' : 'VoIP SIP Phone Port (5060/5061)',
      40
    );
  }

  if (hasPort(5000) || hasPort(5001)) {
    if (corpus.includes('synology') || corpus.includes('diskstation') || v.includes('synology')) {
      addSignal('nas', 'PORT', isKo ? 'Synology DSM 관리 포트 (5000/5001)' : 'Synology DSM Port (5000/5001)', 32);
    }
  }

  if (hasPort(22)) {
    addSignal('linux', 'PORT', isKo ? 'SSH 원격 쉘 포트 22 개방' : 'SSH Port 22 Active', 26);
    if (scores.nas > 0) addSignal('nas', 'PORT', isKo ? 'NAS SSH 관리 포트 22' : 'NAS SSH Port 22', 12);
    if (scores.vm > 0) addSignal('vm', 'PORT', isKo ? '가상머신 SSH 포트 22' : 'VM SSH Port 22', 12);
  }

  if (hasPort(53) && (hasPort(80) || hasPort(443) || ip.endsWith('.1') || ip.endsWith('.254'))) {
    addSignal(
      'router',
      'PORT',
      isKo ? 'DNS(53) + 웹 관리 콘솔 조합 (게이트웨이/공유기)' : 'DNS(53) + Web Admin Gateway Signature',
      34
    );
  }

  // --- Signal C: mDNS / UPnP / Hostname / Web Backtracking ---
  const appleModel = extractSpecificAppleModel(corpus);
  const appleModelInHostname = appleModel && Boolean(extractSpecificAppleModel(hostname));
  if (appleModel) {
    addSignal(
      appleModel.category,
      appleModelInHostname ? 'HOSTNAME' : hasMdns ? 'MDNS' : 'HOSTNAME',
      isKo ? `Apple 기기 모델 단서 (${appleModel.model})` : `Apple Model Signature (${appleModel.model})`,
      42
    );
  }
  if (
    (mdnsCombined.includes('_apple-mobdev2._tcp') || mdnsCombined.includes('_companion-link._tcp')) &&
    appleModel?.category !== 'media'
  ) {
    const isMacHint =
      appleModel?.category === 'macos' ||
      /\b(macbook|imac|mac mini|mac studio|mac pro|macos)\b/i.test(corpus);
    addSignal(
      isMacHint ? 'macos' : 'apple_mobile',
      'MDNS',
      isKo
        ? `Apple mDNS 서비스 레코드 (${isMacHint ? 'macOS' : '_companion-link / mobdev2'})`
        : 'Apple mDNS Service Record',
      38
    );
  }

  const androidModel = extractAndroidModel(corpus);
  if (androidModel) {
    addSignal(
      'android',
      hasMdns ? 'MDNS' : 'HOSTNAME',
      isKo ? `Android 단말 모델 단서 (${androidModel.model})` : `Android Model Signature (${androidModel.model})`,
      42
    );
  } else if (/\bandroid\b/i.test(corpus) || mdnsCombined.includes('_android._tcp') || /^android-[a-f0-9]+/i.test(hostname)) {
    addSignal('android', 'HOSTNAME', isKo ? 'Android 호스트명/mDNS 패턴 (android-*)' : 'Android Hostname / mDNS Pattern', 36);
  }

  const hasIotMdns =
    mdnsCombined.includes('_hap._tcp') ||
    mdnsCombined.includes('_matter._tcp') ||
    mdnsCombined.includes('_mqtt._tcp') ||
    mdnsCombined.includes('_esphomelib._tcp') ||
    mdnsCombined.includes('_homekit._tcp');
  const hasIotKeyword =
    /\b(homeassistant|home-assistant|esphome|tasmota|shelly|smartthings|philips hue|hue bridge|smart plug|plug|sensor|thermostat|vacuum|roborock|sonoff|aqara|zigbee|z-wave)\b/i.test(corpus);
  if (hasIotMdns || hasIotKeyword) {
    addSignal(
      'iot',
      hasIotMdns ? 'MDNS' : 'HOSTNAME',
      isKo ? '스마트홈 / IoT 프로토콜 또는 기기명 (_hap/_matter/IoT)' : 'Smart Home / IoT Service Signature',
      hasIotMdns ? 44 : 36
    );
  }

  if (
    corpus.includes('camera') ||
    corpus.includes('ipcam') ||
    corpus.includes('cctv') ||
    corpus.includes('onvif') ||
    corpus.includes('nvr') ||
    corpus.includes('dvr') ||
    corpus.includes('rtsp') ||
    corpus.includes('tapo c') ||
    corpus.includes('webcam')
  ) {
    addSignal(
      'cctv',
      hasUpnpXml ? 'UPNP' : webTitle ? 'WEB' : 'HOSTNAME',
      isKo ? 'CCTV / 영상 보안 장비 키워드 및 배너 감지' : 'CCTV / NVR / ONVIF Banner Match',
      36
    );
  }

  const isExplicitTvSignature =
    /\b(smarttv|smart tv|webos|tizen|bravia|oled|qled|signage|videowall|projector|android tv|google tv|fire tv|iptv|set-top|magicinfo|supersign|tv)\b/i.test(corpus) ||
    /(사이니지|스마트tv|스마트티비|텔레비전|프로젝터|셋톱)/i.test(corpus);

  if (
    !isExplicitTvSignature &&
    (mdnsCombined.includes('_googlecast._tcp') ||
      mdnsCombined.includes('_airplay._tcp') ||
      mdnsCombined.includes('_raop._tcp') ||
      mdnsCombined.includes('_spotify-connect._tcp') ||
      upnp.includes('mediarenderer') ||
      upnp.includes('mediaserver') ||
      upnpDeviceType.includes('mediarenderer') ||
      upnpDeviceType.includes('mediaserver'))
  ) {
    addSignal(
      'media',
      hasMdns ? 'MDNS' : 'UPNP',
      isKo ? '미디어 스트리밍/오디오 서비스 (Cast/AirPlay/DLNA)' : 'Media Streaming Signature (Cast/AirPlay/DLNA)',
      38
    );
  }

  // Dedicated TV / Digital Signage / Display / Projector classification (separate from audio/speakers)
  if (isExplicitTvSignature) {
    addSignal(
      'tv',
      hasMdns ? 'MDNS' : hasUpnpXml ? 'UPNP' : webTitle ? 'WEB' : 'HOSTNAME',
      isKo ? 'TV / 디지털 사이니지 / 디스플레이 장비 단서' : 'TV / Digital Signage / Display Signature',
      54
    );
  }

  if (
    corpus.includes('diskstation') ||
    corpus.includes('rackstation') ||
    corpus.includes('synology') ||
    corpus.includes('qnap') ||
    /\bnas\b/i.test(corpus) ||
    corpus.includes('truenas')
  ) {
    addSignal(
      'nas',
      hasUpnpXml ? 'UPNP' : webTitle ? 'WEB' : 'HOSTNAME',
      isKo ? 'NAS / 스토리지 웹 타이틀 및 호스트명 매칭' : 'NAS Web Title / Hostname Match',
      36
    );
  }

  // Granular Printer vs Copier/MFP vs Fax classification
  if (
    /\b(fax|telefax|facsimile|panafax|okifax|muratec|hylafax)\b/i.test(corpus) ||
    /팩스/i.test(corpus)
  ) {
    addSignal(
      'fax',
      webTitle ? 'WEB' : 'HOSTNAME',
      isKo ? '팩스 / 팩시밀리 장비 키워드 감지' : 'Fax / Facsimile Equipment Match',
      44
    );
  }
  if (
    /\b(copier|multifunction|mfp|bizhub|imagerunner|taskalfa|ecosys|aficio|imagepress|workcentre|versalink|altalink|apeosport|docucentre|im c|mp c)\b/i.test(corpus) ||
    /(복합기|복사기)/i.test(corpus)
  ) {
    addSignal(
      'copier',
      hasMdns ? 'MDNS' : webTitle ? 'WEB' : 'HOSTNAME',
      isKo ? '복사기 / 디지털 복합기(MFP) 단서 감지' : 'Copier / Multifunction Printer (MFP) Match',
      45
    );
  } else if (
    mdnsCombined.includes('_ipp._tcp') ||
    mdnsCombined.includes('_ipps._tcp') ||
    mdnsCombined.includes('_printer._tcp') ||
    mdnsCombined.includes('_pdl-datastream._tcp') ||
    /\b(printer|laserjet|officejet|deskjet|designjet|ecotank|workforce|pixma)\b/i.test(corpus) ||
    /프린터/i.test(corpus)
  ) {
    addSignal(
      'printer',
      hasMdns ? 'MDNS' : 'HOSTNAME',
      isKo ? '네트워크 프린터 mDNS / 모델명 단서 (_ipp._tcp)' : 'Network Printer mDNS / Model Match',
      mdnsCombined.includes('_ipp._tcp') || mdnsCombined.includes('_ipps._tcp') || mdnsCombined.includes('_printer._tcp') ? 46 : 38
    );
  }

  // HVAC / Air Conditioner / Climate Control
  if (
    /\b(aircon|air cond|hvac|daikin|carrier|trane|chiller|ahu|vrf|vrv|fcu|thermostat|whisen|windfree|system air|midea|gree|ecobee|carel|danfoss)\b/i.test(corpus) ||
    /(에어컨|휘센|무풍|공조|냉난방|항온항습|칠러|시스템에어컨)/i.test(corpus)
  ) {
    addSignal(
      'hvac',
      hasUpnpXml ? 'UPNP' : webTitle ? 'WEB' : 'HOSTNAME',
      isKo ? '에어컨 / 공조(HVAC) 제어 장비 단서 감지' : 'HVAC / Air Conditioner Signature Match',
      46
    );
  }

  // Power Control / UPS / PDU / Inverter / Smart Meter / Solar / EV Charger
  if (
    /\b(ups|smart-ups|symmetra|pdu|rack pdu|ats|eaton|apc|schneider|vertiv|liebert|cyberpower|tripp lite|raritan|servertech|geist|socomec|solaredge|fronius|enphase|growatt|sma solar|sungrow|inverter|smart meter|power meter|energymeter|switchgear|breaker|bess|ess|ocpp|evse)\b/i.test(corpus) ||
    /(전력|인버터|태양광|분전반|배전반|수배전|정류기|무정전|충전기|스마트미터)/i.test(corpus)
  ) {
    addSignal(
      'power',
      hasSnmpSignal ? 'SNMP' : webTitle ? 'WEB' : 'HOSTNAME',
      isKo ? '전력제어 / UPS / PDU / 인버터 단서 감지' : 'Power Control / UPS / PDU / Inverter Signature',
      46
    );
  }

  // Industrial PLC / SCADA / BMS (non-switch automation)
  if (
    /\b(plc|scada|bms|bas|dcs|rtu|hmi|simatic s7|s7-1200|s7-1500|s7-300|controllogix|compactlogix|melsec|xgt|modicon|modbus|bacnet|profinet|ethercat)\b/i.test(corpus) ||
    /(제어반|자동제어|전력감시|빌딩관리)/i.test(corpus)
  ) {
    addSignal(
      'plc',
      webTitle ? 'WEB' : 'HOSTNAME',
      isKo ? '산업제어 / PLC / BMS / SCADA 단서 감지' : 'Industrial PLC / BMS / SCADA Signature',
      42
    );
  }

  // --- Signal D: Verified Global Switching-Hub Vendor Priority vs Router/Firewall ---
  const switchPriority = matchSwitchVendorPriority({
    sysObjectId: context?.snmpSysObjectId,
    sysDescr: context?.snmpSysDescr || context?.snmp,
    vendor: effectiveVendor,
    hostname: context?.hostname,
    webTitle: context?.webTitle,
    openPorts,
  });

  const explicitSwitchModel = /\b(switch|switching hub|catalyst|nexus|procurve|arubaos-cx|aruba cx|instant on 1[89]\d+|jl68\d+|jl80\d+|fortiswitch|edgeswitch|omniswitch|scalance|fl switch|swos|crs\d+|css\d+|usw-|tl-sg|tl-sf|tl-sx|dgs-|des-|dxs-|gs\d{3,4}|xgs\d{4}|mg-10[58]|teg-s\d+|sg\d{2,4}|sg24000?m|sg2500m|sg1600m|h600\d|h700\d|st31\d+s?|pe61\d+|tifront|plos|qsw-|igs-|eds-|jetnet|nt24k|ek[i]-|lmx-|lmp-|mach1\d+|rsp\d+|powerswitch|powerconnect|subgate|cloudengine|s57\d+|s67\d+|mes[23]\d+|cbs[23]\d+|asw20\d+t|bs-gs\d+|kp9000|s600wp|f1100w|v58\d+|e40\d+|cnmatrix|tsw\d{3}|gwn78\d+|vigorswitch|ruggedcom|rs9\d+|rst\d+|rx15\d+|ie-sw-|ha-vis|852-\d+|sicom|aquam|iscom|ax25\d+|ax36\d+|apresia|ehb-|an-[123569]\d{2}|ws-\d+-\d+|cs1[01]\d|cs21\d|sws1[24]|s8-poe|s16-poe|s24-poe|s9[567]\d{2}|gs-23\d+|gs-31\d+|gs-36\d+|xs-51\d+)\b/i.test(corpus);
  const isRouterSpecificModel = /\biptime[\s_-]*(?:ax|a\d|n\d|extender)|ccr\d+|rb\d+|hap|fortigate|udm|usg|rut[29x]\d*|vigor\d{3,4}\b/i.test(corpus);
  const isFirewallOrRouterHint =
    (!explicitSwitchModel || isRouterSpecificModel) &&
    (/\b(router|gateway|firewall|iptime|openwrt|asuswrt|fortigate|xg-firewall|sophos|palo alto|sonicwall|watchguard|barracuda|draytek|teltonika|rut[29x]\d*|routeros|pfsense|opnsense)\b/i.test(corpus) ||
      upnp.includes('internetgatewaydevice'));
  const isGw = ip.endsWith('.1') || ip.endsWith('.254');

  const oidDisambiguatesAsNonSwitch = Boolean(
    productFingerprint.oidSubtreeMatched &&
      productFingerprint.category &&
      productFingerprint.category !== 'switch'
  );

  if (switchPriority.matched && !switchPriority.excludedAsNonSwitch && !oidDisambiguatesAsNonSwitch) {
    const isDedicatedSwitchHardware =
      switchPriority.confidence === 'verified_pen' ||
      explicitSwitchModel ||
      (!isFirewallOrRouterHint && !isGw && switchPriority.confidence === 'dedicated_vendor');
    if (isDedicatedSwitchHardware && !isFirewallOrRouterHint) {
      addSignal(
        'switch',
        hasSnmpSignal ? 'SNMP' : 'OUI',
        isKo
          ? `검증된 스위칭 허브 제조사 우선 매칭 (${switchPriority.entry?.vendor || effectiveVendor}${switchPriority.confidence === 'verified_pen' ? ' · IANA PEN' : ''})`
          : `Verified Switching Hub Vendor Priority (${switchPriority.entry?.vendor || effectiveVendor}${switchPriority.confidence === 'verified_pen' ? ' · IANA PEN' : ''})`,
        switchPriority.confidence === 'verified_pen' ? 56 : explicitSwitchModel ? 52 : 46
      );
    } else if (explicitSwitchModel) {
      addSignal(
        'switch',
        hasSnmpSignal ? 'SNMP' : 'WEB',
        isKo ? `스위칭 허브 모델 패턴 감지 (${switchPriority.entry?.vendor || effectiveVendor})` : `Switching Hub Model Pattern (${switchPriority.entry?.vendor || effectiveVendor})`,
        46
      );
    }
  } else if (explicitSwitchModel && !switchPriority.excludedAsNonSwitch && !oidDisambiguatesAsNonSwitch) {
    addSignal(
      'switch',
      hasSnmpSignal ? 'SNMP' : 'WEB',
      isKo ? '스위칭 허브/L2·L3 관리 인터페이스 감지' : 'Switching Hub / L2-L3 Switch Interface Detected',
      44
    );
  }

  // Router / Firewall / Gateway (avoid false-positives when SNMP UDP 161 belongs to a printer/copier/UPS/HVAC/TV!)
  const oidDisambiguatesAsNonRouter = Boolean(
    productFingerprint.oidSubtreeMatched &&
      productFingerprint.category &&
      productFingerprint.category !== 'router'
  );
  if (
    !switchPriority.excludedAsNonSwitch &&
    !oidDisambiguatesAsNonRouter &&
    (isFirewallOrRouterHint ||
      corpus.includes('unifi') ||
      (isGw && scores.switch === 0) ||
      ((context?.udp161Open || Boolean(snmpSysObjectId)) && scores.switch === 0 && !productFingerprint.matched))
  ) {
    const isSnmpOnly = !isFirewallOrRouterHint && !isGw && Boolean(context?.udp161Open || snmpSysObjectId);
    addSignal(
      'router',
      isSnmpOnly ? 'SNMP' : hasUpnpXml ? 'UPNP' : isGw ? 'GATEWAY' : 'WEB',
      isSnmpOnly
        ? isKo
          ? `SNMP UDP 161 관리 장비 (${context?.snmpSysObjectId || 'MIB-II'})`
          : `SNMP UDP 161 Managed Network Device`
        : isGw
        ? isKo ? `서브넷 게이트웨이 후보 IP (${ip}) / 라우터 단서` : `Subnet Gateway Heuristic (${ip}) / Router Signature`
        : isKo ? '공유기/방화벽/AP 관리 인터페이스 또는 IGD UPnP 감지' : 'Router/Firewall/AP Admin or UPnP IGD Detected',
      isSnmpOnly ? 32 : isGw && !isFirewallOrRouterHint ? 22 : 36
    );
  }

  if (/^desktop-[a-z0-9]{5,}/i.test(hostname) || /^laptop-[a-z0-9]{5,}/i.test(hostname) || /^win-/i.test(hostname) || corpus.includes('windows')) {
    addSignal(
      'windows',
      'HOSTNAME',
      isKo ? `Windows 호스트명 명명 규칙 (${context?.hostname || 'DESKTOP-*'})` : `Windows Hostname Pattern (${context?.hostname || 'DESKTOP-*'})`,
      32
    );
  }

  if (corpus.includes('ubuntu') || corpus.includes('debian') || corpus.includes('centos') || corpus.includes('proxmox') || corpus.includes('raspberrypi') || corpus.includes('linux')) {
    addSignal(
      corpus.includes('proxmox') ? 'vm' : 'linux',
      'HOSTNAME',
      isKo ? 'Linux / 서버 호스트명 패턴 일치' : 'Linux / Server Hostname Match',
      28
    );
  }

  // --- Signal E: Commercial-Safe IANA Enterprise PEN & Recog-Style Banner Product Matching ---
  if (productFingerprint.matched && productFingerprint.category) {
    const fpSource: ClassificationEvidence['source'] = productFingerprint.pen
      ? 'SNMP'
      : hasUpnpXml
      ? 'UPNP'
      : hasWeb
      ? 'WEB'
      : hasMdns
      ? 'MDNS'
      : 'HOSTNAME';
    const fpLabel = [productFingerprint.vendor, productFingerprint.model].filter(Boolean).join(' · ');
    addSignal(
      productFingerprint.category,
      fpSource,
      isKo
        ? `제품·모델 핑거프린트 일치 (${fpLabel} · ${productFingerprint.sourceLabel || 'Fingerprint'})`
        : `Product Fingerprint Match (${fpLabel} · ${productFingerprint.sourceLabel || 'Fingerprint'})`,
      productFingerprint.evidenceWeight
    );
  }

  // --- Signal F: Enriched Protocol Telemetry (LLDP/CDP, WSD/ONVIF, UPnP deviceType, SMB NTLM, SSH, TLS/Headers, TTL) ---
  if (lldpCaps.length > 0) {
    const capSet = new Set(lldpCaps);
    const hasBridge = capSet.has('bridge') || capSet.has('b');
    const hasRouter = capSet.has('router') || capSet.has('r');
    const hasWlan = capSet.has('wlan access point') || capSet.has('wlan') || capSet.has('w');
    const hasPhone = capSet.has('telephone') || capSet.has('t') || lldpCaps.some((c) => c.includes('endpoint class iii'));
    if (hasPhone) {
      addSignal('iot', 'LLDP', isKo ? 'LLDP/CDP Capability: Telephone (VoIP IP 전화기)' : 'LLDP/CDP Capability: Telephone', 50);
    } else if (hasWlan) {
      addSignal('router', 'LLDP', isKo ? 'LLDP/CDP Capability: WLAN Access Point' : 'LLDP/CDP Capability: WLAN AP', 48);
    } else if (hasBridge && !isRouterSpecificModel) {
      addSignal('switch', 'LLDP', isKo ? 'LLDP/CDP Capability: Bridge (L2/L3 스위치)' : 'LLDP/CDP Capability: Bridge (Switch)', 54);
    } else if (hasRouter) {
      addSignal('router', 'LLDP', isKo ? 'LLDP/CDP Capability: Router (L3 라우터/게이트웨이)' : 'LLDP/CDP Capability: Router', 48);
    }
  }

  if (upnpDeviceType) {
    if (upnpDeviceType.includes('internetgatewaydevice') || upnpDeviceType.includes('wanconnectiondevice') || upnpDeviceType.includes('wandevice')) {
      addSignal('router', 'UPNP', isKo ? 'UPnP DeviceType: InternetGatewayDevice' : 'UPnP DeviceType: InternetGatewayDevice', 48);
    } else if (upnpDeviceType.includes('mediarenderer') || upnpDeviceType.includes('mediaserver')) {
      const targetCat: DeviceCategoryId = isExplicitTvSignature ? 'tv' : 'media';
      addSignal(targetCat, 'UPNP', isKo ? `UPnP DeviceType: ${targetCat === 'tv' ? 'TV/Display' : 'Media Renderer/Server'}` : 'UPnP DeviceType: Media', 38);
    }
  }

  if (wsdInfo) {
    if (wsdInfo.includes('networkvideotransmitter') || wsdInfo.includes('onvif-hw:')) {
      addSignal('cctv', 'WSD', isKo ? 'WS-Discovery / ONVIF 영상 장비 응답 감지' : 'WS-Discovery / ONVIF Camera Signature', 50);
    } else if (wsdInfo.includes('printdevicetype') || wsdInfo.includes('scannerdevicetype')) {
      addSignal(
        /\b(copier|mfp|multifunction|bizhub|imagerunner|taskalfa|ecosys|workcentre|versalink|altalink)\b/i.test(corpus) ? 'copier' : 'printer',
        'WSD',
        isKo ? 'WS-Discovery 프린터/스캐너 타입 감지' : 'WS-Discovery Print/Scan DeviceType',
        46
      );
    } else if (wsdInfo.includes('computer:')) {
      addSignal('windows', 'WSD', isKo ? 'WS-Discovery Windows 컴퓨터 탐색 응답' : 'WS-Discovery Computer Host Response', 24);
    }
  }

  if (smbOsInfo) {
    if (smbOsInfo.includes('windows')) {
      const isServerHint = smbOsInfo.includes('server') || (hasPort(389) && hasPort(88)) || hasPort(1433);
      addSignal(
        'windows',
        'SMB',
        isKo
          ? `SMB NTLM OS 식별 (${context?.smbOsInfo})`
          : `SMB NTLM OS (${context?.smbOsInfo})`,
        isServerHint ? 50 : 44
      );
    } else if (smbOsInfo.includes('samba')) {
      const isNasSamba = scores.nas > 0 || /\b(synology|diskstation|rackstation|qnap|truenas|asustor|terramaster|omv|openmediavault|nas)\b/i.test(corpus);
      addSignal(
        isNasSamba ? 'nas' : 'linux',
        'SMB',
        isKo
          ? `SMB Samba/POSIX 응답 감지 (${isNasSamba ? 'NAS 스토리지' : 'Linux 파일서버'})`
          : 'SMB Samba/POSIX Signature',
        isNasSamba ? 40 : 34
      );
    }
  }

  if (sshBanner) {
    if (/\b(ubuntu|debian|raspbian|centos|rhel|rocky|almalinux|fedora|alpine)\b/i.test(sshBanner)) {
      addSignal('linux', 'SSH', isKo ? `SSH 배너 OS 식별 (${context?.sshBanner})` : `SSH Banner (${context?.sshBanner})`, 34);
    } else if (/\bcisco\b/i.test(sshBanner)) {
      addSignal('switch', 'SSH', isKo ? `SSH 배너 Cisco 장비 (${context?.sshBanner})` : 'SSH Banner Cisco', 38);
    } else if (/\bmikrotik|rosssh\b/i.test(sshBanner)) {
      addSignal('router', 'SSH', isKo ? 'SSH 배너 MikroTik RouterOS' : 'SSH Banner MikroTik', 38);
    } else if (/\bdropbear\b/i.test(sshBanner)) {
      addSignal(scores.switch > 0 ? 'switch' : scores.cctv > 0 ? 'cctv' : scores.nas > 0 ? 'nas' : 'router', 'SSH', isKo ? 'SSH 배너 Dropbear (임베디드/네트워크)' : 'SSH Banner Dropbear', 22);
    }
  }

  if (tlsSubjectInfo) {
    if (/\b(synology|diskstation|rackstation)\b/i.test(tlsSubjectInfo)) {
      addSignal('nas', 'TLS', isKo ? 'TLS 인증서 Synology NAS 일치' : 'TLS Certificate Synology NAS', 40);
    } else if (/\b(qnap)\b/i.test(tlsSubjectInfo)) {
      addSignal('nas', 'TLS', isKo ? 'TLS 인증서 QNAP NAS 일치' : 'TLS Certificate QNAP NAS', 40);
    } else if (/\b(hikvision|dahua|axis|reolink|uniview|hanwha)\b/i.test(tlsSubjectInfo)) {
      addSignal('cctv', 'TLS', isKo ? 'TLS 인증서 CCTV/IP 카메라 제조사 일치' : 'TLS Certificate CCTV Vendor', 40);
    } else if (/\b(proxmox|vmware|esxi)\b/i.test(tlsSubjectInfo)) {
      addSignal('vm', 'TLS', isKo ? 'TLS 인증서 가상화 하이퍼바이저 일치' : 'TLS Certificate Hypervisor', 42);
    } else if (/\b(fortinet|fortigate|palo alto|sonicwall|sophos|pfsense|opnsense|ubiquiti|unifi)\b/i.test(tlsSubjectInfo)) {
      addSignal('router', 'TLS', isKo ? 'TLS 인증서 방화벽/공유기/AP 일치' : 'TLS Certificate Router/Firewall', 40);
    } else if (/\b(apc|schneider|eaton|vertiv|cyberpower|raritan)\b/i.test(tlsSubjectInfo)) {
      addSignal('power', 'TLS', isKo ? 'TLS 인증서 전력제어/UPS/PDU 일치' : 'TLS Certificate Power/UPS', 40);
    }
  }

  if (httpHeaders) {
    if (/\b(iptime|openwrt|mikrotik|routeros|asuswrt|draytek|fortigate|pfsense|opnsense)\b/i.test(httpHeaders)) {
      addSignal('router', 'WEB', isKo ? 'HTTP 헤더 공유기/방화벽 펌웨어 일치' : 'HTTP Header Router/Firewall', 36);
    } else if (/\b(synology|dsm|qnap|truenas)\b/i.test(httpHeaders)) {
      addSignal('nas', 'WEB', isKo ? 'HTTP 헤더 NAS 관리 웹서버 일치' : 'HTTP Header NAS Server', 36);
    } else if (/\b(app-webs|hikvision|dnvrs-webs|dahua|goahead.*cam|axis)\b/i.test(httpHeaders)) {
      addSignal('cctv', 'WEB', isKo ? 'HTTP 헤더 IP 카메라/NVR 웹서버 일치' : 'HTTP Header CCTV Web Server', 38);
    } else if (/\b(jetdirect|hp-chaisoe|cups|brother|epson|canon|kyocera|ricoh|xerox|konica)\b/i.test(httpHeaders)) {
      addSignal(scores.copier > 0 ? 'copier' : 'printer', 'WEB', isKo ? 'HTTP 헤더 프린터/복합기 웹서버 일치' : 'HTTP Header Printer/MFP Server', 34);
    } else if (/\b(allegro-software-rompager|switch|catalyst|procurve)\b/i.test(httpHeaders) && scores.switch > 0) {
      addSignal('switch', 'WEB', isKo ? 'HTTP 헤더 스위치 관리 콘솔 일치' : 'HTTP Header Switch Console', 24);
    }
  }

  // Passive IP TTL hint (soft tie-breaker only)
  if (ttl > 0) {
    if (ttl >= 115 && ttl <= 128) {
      addSignal('windows', 'TTL', isKo ? `IP TTL=${ttl} (Windows 계열 초기값 128 추정)` : `IP TTL=${ttl} (Windows 128 signature)`, 12);
    } else if (ttl >= 50 && ttl <= 64 && scores.android === 0 && scores.apple_mobile === 0 && scores.macos === 0) {
      addSignal(scores.nas > 0 ? 'nas' : scores.router > 0 ? 'router' : scores.iot > 0 ? 'iot' : 'linux', 'TTL', isKo ? `IP TTL=${ttl} (Linux/Unix/Embedded 계열 초기값 64)` : `IP TTL=${ttl} (Linux/Unix 64 signature)`, 8);
    } else if (ttl >= 240 && ttl <= 255) {
      addSignal(scores.switch > 0 ? 'switch' : 'router', 'TTL', isKo ? `IP TTL=${ttl} (네트워크 장비 초기값 255)` : `IP TTL=${ttl} (Network Gear 255 signature)`, 10);
    }
  }

  // --- Signal G: Conflict & Mutual-Exclusion Penalties (suppresses cross-category false positives) ---
  const hasStrongWindows = hasPort(3389) || (hasPort(445) && hasPort(135)) || smbOsInfo.includes('windows');
  const hasStrongPrint = hasPort(9100) || hasPort(631) || hasPort(515) || mdnsCombined.includes('_ipp._tcp') || mdnsCombined.includes('_ipps._tcp') || wsdInfo.includes('printdevicetype');
  const hasStrongCctv = hasPort(554) || hasPort(37777) || hasPort(8899) || wsdInfo.includes('networkvideotransmitter');
  const hasStrongNas = /\b(synology|diskstation|rackstation|qnap|truenas|asustor|terramaster)\b/i.test(corpus);

  if (hasStrongWindows && !hasStrongPrint && !hasStrongNas) {
    scores.iot -= 25;
    scores.printer -= 20;
    scores.android -= 25;
    scores.apple_mobile -= 25;
  }
  if (hasStrongPrint) {
    scores.router -= 28;
    scores.windows -= 14;
    if (scores.copier >= 40) scores.printer -= 18;
    if (scores.fax >= 40) scores.printer -= 16;
  }
  if (hasStrongCctv) {
    scores.router -= 24;
    scores.iot -= 15;
  }
  if (scores.power >= 40 || scores.hvac >= 40 || scores.plc >= 40) {
    scores.router -= 24;
  }
  if (hasStrongNas) {
    scores.linux -= 16;
    scores.windows -= 24;
  }
  if (isExplicitTvSignature) {
    scores.media -= 16;
  }
  if (isFirewallOrRouterHint && !switchPriority.excludedAsNonSwitch) {
    scores.switch -= 26;
  }

  // ===========================================================================
  // 3. Determine Winning Category & Compute Calibrated Confidence
  // ===========================================================================
  let bestCategory: DeviceCategoryId = 'generic';
  let bestScore = scores.generic;

  for (const cat of Object.keys(scores) as DeviceCategoryId[]) {
    if (cat === 'generic') continue;
    if (scores[cat] > bestScore) {
      bestScore = scores[cat];
      bestCategory = cat;
    }
  }

  // Sort & deduplicate evidence for the winning category (plus LAA / Chipset context if relevant)
  const winningReasons = [...reasonsByCategory[bestCategory]];
  if (macAnalysis.isRandomizedMac && !winningReasons.some((r) => r.source === 'LAA')) {
    winningReasons.push({
      source: 'LAA',
      detail: isKo
        ? `LAA 랜덤 MAC 감지 → 프로토콜 역추적으로 유형 복원`
        : `LAA Random MAC → Restored via protocol backtracking`,
      weight: 12,
    });
  }
  if (isChipsetOem && !winningReasons.some((r) => r.source === 'CHIPSET')) {
    winningReasons.push({
      source: 'CHIPSET',
      detail: isKo
        ? `칩셋 OEM(${effectiveVendor}) 확인 → 상위 신호 우선 적용`
        : `Chipset OEM(${effectiveVendor}) → Deferred to product signals`,
      weight: 10,
    });
  }

  winningReasons.sort((a, b) => b.weight - a.weight);
  const topReasons = winningReasons.slice(0, 6);

  // Calibrated Confidence Score (35% - 99%) weighted by independent source diversity
  const distinctSources = new Set(topReasons.filter((r) => r.weight >= 10 && r.source !== 'LAA' && r.source !== 'CHIPSET').map((r) => r.source));
  let confidenceScore = 50;
  if (bestCategory === 'generic') {
    confidenceScore = macAnalysis.isRandomizedMac ? 42 : macAnalysis.ouiBlockType === 'UNKNOWN' ? 38 : 60;
  } else {
    const rawConfidence = Math.min(99, Math.max(52, 42 + Math.round(bestScore * 0.72)));
    const hasAuthoritativeSource = distinctSources.has('LLDP') || distinctSources.has('SNMP') || distinctSources.has('UPNP') || distinctSources.has('SMB');
    const sourceCap = distinctSources.size >= 2 ? 99 : hasAuthoritativeSource ? 92 : 84;
    confidenceScore = Math.min(sourceCap, rawConfidence);
    if (macAnalysis.isRandomizedMac && bestScore < 35) {
      confidenceScore = Math.min(62, confidenceScore);
    }
  }

  // ===========================================================================
  // 4. Resolve Localized Type Label, OS, and Model
  // ===========================================================================
  const dt = s?.deviceTypes || {};
  let typeLabel = dt.generic || (isKo ? '네트워크 노드' : 'Network Node');
  let osLabel = productFingerprint.matched && productFingerprint.osHint ? productFingerprint.osHint : 'Generic';
  let modelLabel: string | undefined = productFingerprint.model || undefined;

  switch (bestCategory) {
    case 'windows': {
      const isWinServer = hasPort(5985) || hasPort(5986) || hasPort(1433) || (hasPort(389) && hasPort(88));
      if (isWinServer) {
        typeLabel = isKo ? 'Windows Server / AD' : 'Windows Server / AD';
        osLabel = 'Windows Server';
      } else {
        typeLabel = hasPort(3389) ? (dt.rdp || (isKo ? '원격 데스크톱' : 'Remote Desktop')) : (dt.windows || 'Windows PC');
        osLabel = 'Windows';
      }
      break;
    }
    case 'macos':
      typeLabel = appleModel?.type || (dt.macos || 'Mac (macOS)');
      osLabel = appleModel?.os || 'macOS';
      modelLabel = appleModel?.model;
      break;
    case 'apple_mobile':
      typeLabel = appleModel?.type || (dt.appleMobile || dt.apple || (isKo ? 'Apple 모바일' : 'Apple Mobile'));
      osLabel = appleModel?.os || 'Apple iOS / iPadOS';
      modelLabel = appleModel?.model;
      break;
    case 'android':
      typeLabel = androidModel?.type || (dt.mobile || (isKo ? '모바일 장치' : 'Mobile Device'));
      osLabel = androidModel?.os || 'Android';
      modelLabel = androidModel?.model;
      break;
    case 'linux':
      typeLabel = dt.linux || (isKo ? '리눅스/서버' : 'Linux/Server');
      osLabel = 'Linux';
      break;
    case 'vm':
      typeLabel = dt.vm || (isKo ? '가상머신 / 컨테이너' : 'Virtual Machine / Container');
      osLabel = macAnalysis.knownVirtualNicVendor || 'Hypervisor / VM';
      break;
    case 'iot':
      typeLabel = dt.iot || (isKo ? 'IoT / 스마트홈' : 'IoT / Smart Home');
      osLabel = 'Embedded IoT / RTOS';
      break;
    case 'cctv':
      typeLabel = dt.cctv || (isKo ? 'IP 카메라 / CCTV' : 'IP Camera / CCTV');
      osLabel = 'Embedded Linux (NVR/Cam)';
      break;
    case 'media':
      typeLabel = appleModel?.type || dt.media || (isKo ? '미디어 / 오디오' : 'Media / Audio');
      osLabel = appleModel?.os || 'Smart Media OS';
      modelLabel = appleModel?.model;
      break;
    case 'tv':
      typeLabel = dt.tv || (isKo ? 'TV / 사이니지' : 'TV / Digital Signage');
      osLabel = corpus.includes('webos') ? 'webOS' : corpus.includes('tizen') ? 'Tizen' : corpus.includes('android tv') || corpus.includes('google tv') ? 'Android TV' : 'Smart TV / Display OS';
      break;
    case 'switch':
      typeLabel = dt.switch || (isKo ? '스위칭 허브' : 'Switching Hub');
      osLabel = switchPriority.entry?.vendor ? `Switch NOS (${switchPriority.entry.vendor})` : 'Switch NOS / Managed L2-L3';
      break;
    case 'router':
      typeLabel = dt.router || dt.network || (isKo ? '공유기 / 방화벽 / AP' : 'Router / Firewall / AP');
      osLabel = 'Network OS / Embedded';
      break;
    case 'nas':
      typeLabel = dt.nas || (isKo ? 'NAS 서버' : 'NAS Server');
      osLabel = 'Linux (NAS)';
      break;
    case 'printer':
      typeLabel = dt.printer || (isKo ? '네트워크 프린터' : 'Network Printer');
      osLabel = 'Embedded Print Engine';
      break;
    case 'copier':
      typeLabel = dt.copier || (isKo ? '복사기 / 복합기 (MFP)' : 'Copier / MFP');
      osLabel = 'Embedded Copier / MFP';
      break;
    case 'fax':
      typeLabel = dt.fax || (isKo ? '팩스 장비' : 'Fax Device');
      osLabel = 'Embedded Fax Firmware';
      break;
    case 'hvac':
      typeLabel = dt.hvac || (isKo ? '에어컨 / 공조 (HVAC)' : 'HVAC / Air Conditioner');
      osLabel = 'Embedded HVAC / BMS';
      break;
    case 'power':
      typeLabel = dt.power || (isKo ? '전력제어 / UPS / PDU' : 'Power Control / UPS / PDU');
      osLabel = 'Embedded Power Firmware';
      break;
    case 'plc':
      typeLabel = dt.plc || (isKo ? '산업제어 / PLC / BMS' : 'Industrial PLC / BMS');
      osLabel = 'Industrial RTOS / PLC';
      break;
    case 'console':
      typeLabel = dt.console || (isKo ? '게임 콘솔' : 'Game Console');
      osLabel = 'Console OS';
      break;
    default:
      typeLabel = dt.generic || (isKo ? '네트워크 노드' : 'Network Node');
      osLabel = productFingerprint.osHint || 'Generic';
      break;
  }

  if (productFingerprint.matched && productFingerprint.osHint && bestCategory === productFingerprint.category) {
    osLabel = productFingerprint.osHint;
  }

  const confidenceTier: 'high' | 'medium' | 'low' =
    confidenceScore >= 80 ? 'high' : confidenceScore >= 58 ? 'medium' : 'low';

  return {
    type: typeLabel,
    os: osLabel,
    model: modelLabel,
    deviceCategory: bestCategory,
    realVendor: determinedRealVendor,
    chipsetVendor: contextChipsetVendor || (macAnalysis.isRandomizedMac ? 'Randomized MAC (LAA)' : effectiveVendor),
    vendorSource: determinedVendorSource,
    realVendorConfidence,
    chipsetConfidence,
    confidenceScore,
    confidenceTier,
    priorityRank,
    ouiBlockType: macAnalysis.ouiBlockType,
    ouiPrefix: macAnalysis.ouiPrefix,
    isRandomizedMac: macAnalysis.isRandomizedMac,
    isChipsetOem,
    classificationReasons: topReasons,
  };
}
