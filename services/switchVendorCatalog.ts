/**
 * Verified Global Managed & Unmanaged Switch Manufacturer Catalog.
 * Enterprise PENs (1.3.6.1.4.1.<PEN>) verified against IANA / oidref.com.
 */

export type SwitchTdrSupport = 'snmp_mib' | 'cli_only' | 'web_only' | 'none';

export interface SwitchVendorCatalogEntry {
  pen: number;
  vendor: string;
  region: 'NA' | 'EU' | 'KR' | 'JP' | 'TW' | 'CN' | 'GLOBAL';
  families: string[];
  aliases: string[];
  tdrSupport: SwitchTdrSupport;
  tdrMibOid?: string;
  tdrCliTemplate?: string;
  tdrNoteKo: string;
  tdrNoteEn: string;
}

export const GLOBAL_SWITCH_VENDOR_CATALOG: SwitchVendorCatalogEntry[] = [
  {
    pen: 9,
    vendor: 'Cisco Systems',
    region: 'NA',
    families: ['Catalyst IOS', 'Catalyst IOS-XE', 'Nexus NX-OS', 'Meraki MS', 'Cisco Business'],
    aliases: ['cisco', 'catalyst', 'nexus', 'meraki', 'cbs2', 'cbs3', 'sg2', 'sg3', 'sg5', 'sf2', 'sf3'],
    tdrSupport: 'snmp_mib',
    tdrMibOid: '1.3.6.1.4.1.9.9.390',
    tdrCliTemplate: 'test cable-diagnostics tdr interface {PORT}\nshow cable-diagnostics tdr interface {PORT}',
    tdrNoteKo: 'CISCO-CABLE-DIAG-MIB (SNMP 쓰기 또는 CLI TDR 실측 지원, 최대 ~115m)',
    tdrNoteEn: 'Supports CISCO-CABLE-DIAG-MIB (SNMP SET or CLI TDR, up to ~115m)',
  },
  {
    pen: 11,
    vendor: 'HPE',
    region: 'NA',
    families: ['ProCurve', 'OfficeConnect', 'HPE Comware', 'ArubaOS-Switch'],
    aliases: ['hpe', 'hewlett', 'procurve', 'officeconnect', 'hp switch'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'test cable-diagnostics {PORT}',
    tdrNoteKo: 'CLI/Web UI 케이블 진단 지원 (ProCurve/Comware 계열별 명령어 상이)',
    tdrNoteEn: 'CLI/Web cable diagnostics supported (model-dependent ProCurve/Comware)',
  },
  {
    pen: 14823,
    vendor: 'HPE Aruba',
    region: 'NA',
    families: ['ArubaOS', 'Aruba Mobility', 'Instant On'],
    aliases: ['aruba', 'instant on'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'diag cable-diagnostic tdr {PORT}',
    tdrNoteKo: 'ArubaOS / Instant On 진단 메뉴 또는 CLI에서 TDR 케이블 길이 확인',
    tdrNoteEn: 'Check TDR cable length via ArubaOS CLI or Instant On diagnostics',
  },
  {
    pen: 47196,
    vendor: 'HPE Aruba',
    region: 'NA',
    families: ['ArubaOS-CX'],
    aliases: ['arubaos-cx', 'aoscx', 'aruba cx', '6000', '6100', '6200', '6300', '6400'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'diag cable-diagnostic tdr {PORT}',
    tdrNoteKo: 'ArubaOS-CX CLI(`diag cable-diagnostic tdr`) 또는 REST API 지원',
    tdrNoteEn: 'ArubaOS-CX CLI (`diag cable-diagnostic tdr`) and REST API supported',
  },
  {
    pen: 43,
    vendor: '3Com / HPE',
    region: 'NA',
    families: ['SuperStack', 'Baseline'],
    aliases: ['3com', 'superstack'],
    tdrSupport: 'web_only',
    tdrNoteKo: '레거시 3Com 장비는 모델에 따라 웹 관리 화면에서만 진단 가능',
    tdrNoteEn: 'Legacy 3Com hardware may expose cable diagnostics via Web UI only',
  },
  {
    pen: 2636,
    vendor: 'Juniper Networks',
    region: 'NA',
    families: ['EX Series Junos', 'QFX Series'],
    aliases: ['juniper', 'junos', 'ex2', 'ex3', 'ex4', 'qfx'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'request diagnostics tdr start interface {PORT}\nshow diagnostics tdr interface {PORT}',
    tdrNoteKo: 'Junos CLI / NETCONF RPC로 TDR 케이블 길이 및 페어 상태 측정 가능',
    tdrNoteEn: 'TDR cable length and pair state via Junos CLI / NETCONF RPC',
  },
  {
    pen: 30065,
    vendor: 'Arista Networks',
    region: 'NA',
    families: ['Arista EOS'],
    aliases: ['arista', 'eos', 'dcs-'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'show interfaces {PORT} phy detail',
    tdrNoteKo: '구리선 포트 모델에서 EOS PHY 진단 및 케이블 길이 조회 지원',
    tdrNoteEn: 'EOS PHY diagnostics and copper length supported on 1000BASE-T/mGig ports',
  },
  {
    pen: 674,
    vendor: 'Dell Technologies',
    region: 'NA',
    families: ['PowerSwitch', 'PowerConnect'],
    aliases: ['dell', 'powerswitch', 'powerconnect'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'test cable-diagnostics tdr interface {PORT}',
    tdrNoteKo: 'Dell PowerSwitch/PowerConnect CLI에서 가상 케이블 테스트 지원',
    tdrNoteEn: 'Virtual cable test supported via Dell PowerSwitch/PowerConnect CLI',
  },
  {
    pen: 6027,
    vendor: 'Dell Networking / Force10',
    region: 'NA',
    families: ['PowerSwitch OS10', 'Force10 FTOS'],
    aliases: ['force10', 'os10', 'ftos'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'test cable-diagnostics tdr interface {PORT}',
    tdrNoteKo: 'Dell OS10 / Force10 CLI 케이블 진단 지원 (동일 1G/10G-T 포트)',
    tdrNoteEn: 'Cable diagnostics via OS10 / Force10 CLI on copper ports',
  },
  {
    pen: 1916,
    vendor: 'Extreme Networks',
    region: 'NA',
    families: ['ExtremeXOS / SwitchEngine', 'Extreme VOSS'],
    aliases: ['extreme', 'exos', 'voss', 'summit', 'switchengine'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'run diagnostics cable-diagnostics port {PORT}',
    tdrNoteKo: 'ExtremeXOS/SwitchEngine CLI에서 포트 케이블 진단 실행 가능',
    tdrNoteEn: 'Run port cable diagnostics via ExtremeXOS/SwitchEngine CLI',
  },
  {
    pen: 1991,
    vendor: 'Brocade / Ruckus / Foundry',
    region: 'NA',
    families: ['ICX FastIron', 'Foundry'],
    aliases: ['brocade', 'foundry', 'fastiron', 'icx'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'phy cable-diagnostics tdr {PORT}\nshow cable-diagnostics tdr {PORT}',
    tdrNoteKo: 'ICX FastIron `phy cable-diagnostics tdr` 명령으로 길이 측정 지원',
    tdrNoteEn: 'ICX FastIron supports `phy cable-diagnostics tdr` for length test',
  },
  {
    pen: 1588,
    vendor: 'Brocade (Broadcom)',
    region: 'NA',
    families: ['Fabric OS', 'VDX NOS'],
    aliases: ['brocade'],
    tdrSupport: 'cli_only',
    tdrNoteKo: '광/SFP 포트는 DDM 광파워(dBm) 진단으로 거리/감쇠 확인 권장',
    tdrNoteEn: 'Use optical DDM power (dBm) diagnostics for fiber links',
  },
  {
    pen: 25053,
    vendor: 'Ruckus / CommScope',
    region: 'NA',
    families: ['ICX', 'ZoneFlex'],
    aliases: ['ruckus', 'commscope', 'zoneflex'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'phy cable-diagnostics tdr {PORT}',
    tdrNoteKo: 'Ruckus ICX 스위치 CLI TDR 케이블 테스트 지원',
    tdrNoteEn: 'Ruckus ICX CLI TDR cable test supported',
  },
  {
    pen: 2272,
    vendor: 'Avaya / Nortel / Bay Networks',
    region: 'NA',
    families: ['ERS / VSP', 'Rapid City'],
    aliases: ['avaya', 'nortel', 'bay networks', 'rapid city', 'accelar', 'ers'],
    tdrSupport: 'cli_only',
    tdrNoteKo: 'ERS/VSP CLI `show interfaces tdr` 지원 (모델별 상이)',
    tdrNoteEn: 'ERS/VSP CLI TDR diagnostics available on supported models',
  },
  {
    pen: 45,
    vendor: 'Avaya / Nortel (BayStack)',
    region: 'NA',
    families: ['BayStack / SynOptics'],
    aliases: ['baystack', 'synoptics'],
    tdrSupport: 'web_only',
    tdrNoteKo: '구형 BayStack 장비는 모델에 따라 웹 UI/CLI 진단 지원',
    tdrNoteEn: 'Legacy BayStack diagnostics vary by hardware revision',
  },
  {
    pen: 12356,
    vendor: 'Fortinet',
    region: 'NA',
    families: ['FortiSwitch', 'FortiGate'],
    aliases: ['fortinet', 'fortiswitch', 'fortigate'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'diagnose switch physical-ports cable-diag {PORT}',
    tdrNoteKo: 'FortiSwitch CLI(`diagnose switch physical-ports cable-diag`) 지원',
    tdrNoteEn: 'FortiSwitch CLI (`diagnose switch physical-ports cable-diag`) supported',
  },
  {
    pen: 41112,
    vendor: 'Ubiquiti Inc.',
    region: 'NA',
    families: ['UniFi Switch', 'EdgeSwitch'],
    aliases: ['ubiquiti', 'unifi', 'edgeswitch', 'usw-', 'es-'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'show cable-diag interface {PORT}',
    tdrNoteKo: 'EdgeSwitch CLI 및 일부 UniFi 스위치 SSH(`swctrl` / `ethtool`) 지원',
    tdrNoteEn: 'EdgeSwitch CLI and select UniFi switches via SSH/Controller UI',
  },
  {
    pen: 10002,
    vendor: 'Ubiquiti Inc. (Legacy)',
    region: 'NA',
    families: ['airOS / Legacy Switch'],
    aliases: ['ubnt'],
    tdrSupport: 'web_only',
    tdrNoteKo: '레거시 Ubiquiti 웹 콘솔 링크 상태 진단 권장',
    tdrNoteEn: 'Use legacy Ubiquiti Web UI for link diagnostics',
  },
  {
    pen: 4526,
    vendor: 'NETGEAR',
    region: 'NA',
    families: ['M4300 / M4250 Managed', 'ProSAFE Smart / Plus'],
    aliases: ['netgear', 'prosafe', 'm4250', 'm4300', 'gs108', 'gs308', 'gs7'],
    tdrSupport: 'web_only',
    tdrCliTemplate: 'show cable-status {PORT}',
    tdrNoteKo: 'NETGEAR 관리형/스마트 스위치 웹 UI 내 Cable Tester 내장',
    tdrNoteEn: 'Built-in Cable Tester in NETGEAR Managed/Smart Switch Web UI',
  },
  {
    pen: 3955,
    vendor: 'Linksys',
    region: 'NA',
    families: ['LGS Business Managed', 'Smart Switch'],
    aliases: ['linksys', 'lgs'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'LGS3xx/5xx 시리즈 웹 관리 화면의 Cable Diagnostics 지원',
    tdrNoteEn: 'Cable Diagnostics available in LGS3xx/5xx Web UI',
  },
  {
    pen: 10876,
    vendor: 'Supermicro',
    region: 'NA',
    families: ['SSE / SBM Data Center Switch'],
    aliases: ['supermicro', 'sse-', 'sbm-'],
    tdrSupport: 'cli_only',
    tdrNoteKo: 'Supermicro CLI 케이블/PHY 진단 지원 (구리선 포트)',
    tdrNoteEn: 'Supermicro CLI PHY/cable diagnostics on copper ports',
  },
  {
    pen: 3375,
    vendor: 'F5 Networks',
    region: 'NA',
    families: ['BIG-IP / VELOS'],
    aliases: ['f5', 'big-ip'],
    tdrSupport: 'none',
    tdrNoteKo: 'L4-L7 ADC 장비로 광학 DOM/인터페이스 에러 카운터로 진단',
    tdrNoteEn: 'ADC appliance; use optical DOM and interface error counters',
  },
  {
    pen: 23695,
    vendor: 'Peplink',
    region: 'GLOBAL',
    families: ['Balance / Pepwave'],
    aliases: ['peplink', 'pepwave'],
    tdrSupport: 'web_only',
    tdrNoteKo: '웹 UI 포트 링크 상태 및 속도/에러 진단 지원',
    tdrNoteEn: 'Link state and error diagnostics in Web UI',
  },
  {
    pen: 14988,
    vendor: 'MikroTik',
    region: 'EU',
    families: ['RouterOS CRS / RB', 'SwOS CSS'],
    aliases: ['mikrotik', 'routeros', 'swos', 'crs', 'css', 'hex'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: '/interface ethernet cable-test {PORT} once',
    tdrNoteKo: 'RouterOS CLI/WinBox(`/interface ethernet cable-test`)에서 미터 단위 측정',
    tdrNoteEn: 'Meter-accurate cable-test via RouterOS CLI/WinBox',
  },
  {
    pen: 6486,
    vendor: 'Alcatel-Lucent Enterprise',
    region: 'EU',
    families: ['OmniSwitch AOS'],
    aliases: ['alcatel', 'omniswitch', 'ale'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'interfaces {PORT} cable-diagnostics start',
    tdrNoteKo: 'OmniSwitch AOS CLI 케이블 진단 지원 (6x50/6x60 시리즈 등)',
    tdrNoteEn: 'Cable diagnostics via OmniSwitch AOS CLI',
  },
  {
    pen: 6527,
    vendor: 'Nokia',
    region: 'EU',
    families: ['SR OS / 7750 / 7210'],
    aliases: ['nokia', '7750', '7210', 'sr os'],
    tdrSupport: 'cli_only',
    tdrNoteKo: '광 인터페이스 DDM 및 구리선 포트 진단 CLI 지원',
    tdrNoteEn: 'Optical DDM and port diagnostics via SR OS CLI',
  },
  {
    pen: 637,
    vendor: 'Nokia / Alcatel-Lucent',
    region: 'EU',
    families: ['Carrier / ISAM'],
    aliases: ['alcatel-lucent', 'isam'],
    tdrSupport: 'cli_only',
    tdrNoteKo: '통신사/엔터프라이즈 모델별 CLI 라인 테스트 지원',
    tdrNoteEn: 'Carrier/enterprise line test varies by platform',
  },
  {
    pen: 248,
    vendor: 'Hirschmann / Belden',
    region: 'EU',
    families: ['HiOS Industrial Switch', 'RS / RSP / OCTOPUS'],
    aliases: ['hirschmann', 'belden', 'hios', 'octopus'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'HiOS 웹 UI / Industrial HiVision 내 Cable Crossing & Length 진단',
    tdrNoteEn: 'Cable diagnostics available in HiOS Web UI / Industrial HiVision',
  },
  {
    pen: 4329,
    vendor: 'Siemens',
    region: 'EU',
    families: ['SCALANCE X / XM / XR Industrial'],
    aliases: ['siemens', 'scalance', 'simatic'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'SCALANCE 웹 관리 화면 또는 SINEC NMS에서 케이블/광 감쇠 진단',
    tdrNoteEn: 'Cable/optical diagnostics in SCALANCE Web UI or SINEC NMS',
  },
  {
    pen: 4346,
    vendor: 'Phoenix Contact',
    region: 'EU',
    families: ['FL SWITCH Managed Industrial'],
    aliases: ['phoenix contact', 'fl switch'],
    tdrSupport: 'web_only',
    tdrNoteKo: '산업용 FL SWITCH 웹 UI 포트 진단 지원',
    tdrNoteEn: 'Port diagnostics in industrial FL SWITCH Web UI',
  },
  {
    pen: 16177,
    vendor: 'Westermo',
    region: 'EU',
    families: ['WeOS Industrial Ethernet'],
    aliases: ['westermo', 'weos', 'lynx', 'wolverine'],
    tdrSupport: 'cli_only',
    tdrNoteKo: 'WeOS CLI 및 웹 인터페이스에서 포트/광 신호 상태 확인',
    tdrNoteEn: 'Port and SFP diagnostics in WeOS CLI and Web UI',
  },
  {
    pen: 35265,
    vendor: 'Eltex',
    region: 'EU',
    families: ['MES Series'],
    aliases: ['eltex', 'mes2', 'mes3'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'test cable-diagnostics tdr interface {PORT}',
    tdrNoteKo: 'Eltex MES CLI TDR 케이블 테스트 지원',
    tdrNoteEn: 'Eltex MES CLI TDR cable diagnostics supported',
  },
  {
    pen: 12874,
    vendor: 'EFM Networks (ipTIME)',
    region: 'KR',
    families: ['ipTIME SG Managed / PoE', 'ipTIME Switching Hub'],
    aliases: ['iptime', 'efm', 'efm networks', 'sg24', 'sg16', 'sg08', 'h600', 'h700'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'ipTIME SG 관리형 스위치는 웹 관리 화면에서 케이블 길이 진단 제공',
    tdrNoteEn: 'ipTIME SG managed switches provide cable test in Web UI',
  },
  {
    pen: 6296,
    vendor: 'Dasan Networks',
    region: 'KR',
    families: ['V-Series L2/L3 Switch', 'GPON / Carrier'],
    aliases: ['dasan', 'v2', 'v5', 'v8'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'test cable-diagnostics {PORT}',
    tdrNoteKo: 'Dasan V-Series CLI에서 포트 TDR/광 DDM 진단 지원',
    tdrNoteEn: 'Port TDR/optical DDM diagnostics via Dasan V-Series CLI',
  },
  {
    pen: 7800,
    vendor: 'Ubiquoss',
    region: 'KR',
    families: ['E-Series L2/L3 Switch'],
    aliases: ['ubiquoss', 'e4', 'e5', 'e7'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'test cable-diagnostics interface {PORT}',
    tdrNoteKo: 'Ubiquoss E-Series CLI 케이블 진단 지원 (모델별 상이)',
    tdrNoteEn: 'Cable diagnostics via Ubiquoss E-Series CLI (model-dependent)',
  },
  {
    pen: 27837,
    vendor: 'HanDreamnet',
    region: 'KR',
    families: ['SG Security Switch', 'VIPM / SubGATE'],
    aliases: ['handreamnet', 'subgate', 'sg2400', 'sg2100', 'sg2000', 'vipm'],
    tdrSupport: 'web_only',
    tdrNoteKo: '한드림넷 SG 보안 스위치 VIPM/CLI에서 포트 보안·링크 상태 확인',
    tdrNoteEn: 'Inspect port security and link status via HanDreamnet VIPM/CLI',
  },
  {
    pen: 207,
    vendor: 'Allied Telesis',
    region: 'JP',
    families: ['AlliedWare Plus', 'CentreCOM'],
    aliases: ['allied telesis', 'alliedware', 'centrecom', 'at-'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'cable-diagnostic test interface {PORT}',
    tdrNoteKo: 'AlliedWare Plus CLI에서 TDR 케이블 테스트 및 거리 측정 가능',
    tdrNoteEn: 'TDR cable test and distance measurement via AlliedWare Plus CLI',
  },
  {
    pen: 1182,
    vendor: 'Yamaha',
    region: 'JP',
    families: ['SWX Managed Switch', 'RTX Router'],
    aliases: ['yamaha', 'swx', 'rtx'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'SWX 웹 GUI / LAN 맵에서 포트 상태 및 케이블 에러 확인 가능',
    tdrNoteEn: 'Port state and cable error inspection in SWX Web GUI / LAN Map',
  },
  {
    pen: 119,
    vendor: 'NEC',
    region: 'JP',
    families: ['UNIVERGE / QX Switch'],
    aliases: ['nec', 'univerge', 'qx-'],
    tdrSupport: 'cli_only',
    tdrNoteKo: 'QX 시리즈 CLI 링크/케이블 진단 지원',
    tdrNoteEn: 'QX series CLI link/cable diagnostics',
  },
  {
    pen: 211,
    vendor: 'Fujitsu',
    region: 'JP',
    families: ['SH / Si-R Series'],
    aliases: ['fujitsu', 'si-r'],
    tdrSupport: 'cli_only',
    tdrNoteKo: '모델별 CLI/웹 포트 진단 지원',
    tdrNoteEn: 'Model-dependent CLI/Web port diagnostics',
  },
  {
    pen: 258,
    vendor: 'Panasonic',
    region: 'JP',
    families: ['Switch-M / GA-ML Industrial'],
    aliases: ['panasonic', 'switch-m', 'ga-ml', 'pn2'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Panasonic Switch-M 웹 콘솔 내 케이블 진단 기능 지원',
    tdrNoteEn: 'Cable diagnostics available in Switch-M Web UI',
  },
  {
    pen: 171,
    vendor: 'D-Link',
    region: 'TW',
    families: ['DGS / DES / DXS Managed', 'Smart Switch'],
    aliases: ['d-link', 'dlink', 'dgs-', 'des-', 'dxs-'],
    tdrSupport: 'web_only',
    tdrCliTemplate: 'cable_diag ports {PORT}',
    tdrNoteKo: 'DGS 관리형 스위치 CLI(`cable_diag ports`) 및 웹 UI 미터 측정 지원',
    tdrNoteEn: 'Meter-level cable test via DGS CLI (`cable_diag ports`) & Web UI',
  },
  {
    pen: 890,
    vendor: 'Zyxel',
    region: 'TW',
    families: ['GS / XGS / XS Managed', 'Nebula Cloud'],
    aliases: ['zyxel', 'xgs', 'nebula', 'gs19', 'gs22'],
    tdrSupport: 'web_only',
    tdrCliTemplate: 'cable-diagnostics {PORT}',
    tdrNoteKo: 'Zyxel 웹 관리 / Nebula 클라우드 내 케이블 길이 진단 제공',
    tdrNoteEn: 'Cable length diagnostics in Zyxel Web UI / Nebula Cloud',
  },
  {
    pen: 259,
    vendor: 'Edgecore / Accton',
    region: 'TW',
    families: ['ECS Campus Switch', 'AS Data Center (SONiC/ONL)'],
    aliases: ['edgecore', 'accton', 'ecs', 'as46', 'as58', 'as77'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'test cable-diagnostics tdr interface {PORT}',
    tdrNoteKo: 'ECS / SONiC CLI에서 포트 TDR 및 SFP 광파워 조회 가능',
    tdrNoteEn: 'TDR and SFP optical diagnostics via ECS / SONiC CLI',
  },
  {
    pen: 10456,
    vendor: 'PLANET Technology',
    region: 'TW',
    families: ['GS / IGS / WGS Managed'],
    aliases: ['planet', 'igs-', 'gs-4', 'gs-5', 'wgs-'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'PLANET 관리형/산업용 스위치 웹 UI 내 Cable Diagnostics 기본 내장',
    tdrNoteEn: 'Built-in Cable Diagnostics in PLANET Managed/Industrial Web UI',
  },
  {
    pen: 8691,
    vendor: 'Moxa',
    region: 'TW',
    families: ['EDS / IKS Industrial Ethernet'],
    aliases: ['moxa', 'eds-', 'iks-', 'tn-'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Moxa EDS/IKS 웹 콘솔 및 MXview에서 포트 상태·에러 진단 지원',
    tdrNoteEn: 'Port and fiber diagnostics in Moxa Web Console / MXview',
  },
  {
    pen: 14125,
    vendor: 'EnGenius / Senao',
    region: 'TW',
    families: ['ECS / EWS Cloud Managed'],
    aliases: ['engenius', 'senao', 'ecs1', 'ecs2', 'ews'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'EnGenius Cloud / 웹 UI 포트 케이블 테스트 지원',
    tdrNoteEn: 'Port cable test in EnGenius Cloud / Web UI',
  },
  {
    pen: 24681,
    vendor: 'QNAP Systems',
    region: 'TW',
    families: ['QSW Managed Switch', 'QTS NAS'],
    aliases: ['qnap', 'qsw-'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'QSW 웹 UI(QSS)에서 포트 링크 속도 및 케이블 상태 확인',
    tdrNoteEn: 'Check link speed and cable status in QSW QSS Web UI',
  },
  {
    pen: 11863,
    vendor: 'TP-Link',
    region: 'CN',
    families: ['JetStream / Omada', 'Festa / Easy Smart', 'Mercusys'],
    aliases: ['tp-link', 'tplink', 'jetstream', 'omada', 'tl-sg', 'tl-sf', 'sx3', 'mercusys'],
    tdrSupport: 'web_only',
    tdrCliTemplate: 'cable-diagnostics {PORT}',
    tdrNoteKo: 'JetStream/Omada 웹 UI 및 CLI에서 미터 단위 케이블 진단 지원',
    tdrNoteEn: 'Meter-level cable diagnostics in JetStream/Omada Web UI & CLI',
  },
  {
    pen: 2011,
    vendor: 'Huawei',
    region: 'CN',
    families: ['CloudEngine / S-Series VRP'],
    aliases: ['huawei', 'cloudengine', 'vrp', 's57', 's67', 's17'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'virtual-cable-test {PORT}',
    tdrNoteKo: 'VRP CLI(`virtual-cable-test`)에서 케이블 상태·거리(m) 정밀 진단',
    tdrNoteEn: 'VRP CLI (`virtual-cable-test`) provides cable fault distance in meters',
  },
  {
    pen: 25506,
    vendor: 'H3C',
    region: 'CN',
    families: ['Comware Switch', 'S5130 / S5560'],
    aliases: ['h3c', 'comware'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'virtual-cable-test {PORT}',
    tdrNoteKo: 'H3C Comware CLI(`virtual-cable-test`) 지원',
    tdrNoteEn: 'H3C Comware CLI (`virtual-cable-test`) supported',
  },
  {
    pen: 4881,
    vendor: 'Ruijie Networks',
    region: 'CN',
    families: ['RGOS Enterprise', 'Reyee Cloud'],
    aliases: ['ruijie', 'reyee', 'rgos', 'rg-s'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'cable-diagnose {PORT}',
    tdrNoteKo: 'RGOS CLI(`cable-diagnose`) 및 Reyee 클라우드 케이블 테스트 지원',
    tdrNoteEn: 'RGOS CLI (`cable-diagnose`) and Reyee Cloud cable test supported',
  },
  {
    pen: 3902,
    vendor: 'ZTE',
    region: 'CN',
    families: ['ZXR10 / ZXHN'],
    aliases: ['zte', 'zxr10'],
    tdrSupport: 'cli_only',
    tdrNoteKo: 'ZXR10 CLI에서 포트 상태 및 광 DDM 진단 지원',
    tdrNoteEn: 'Port and optical DDM diagnostics via ZXR10 CLI',
  },
  {
    pen: 52642,
    vendor: 'FS.com',
    region: 'GLOBAL',
    families: ['FSOS / PicOS', 'S3xxx / S5xxx Series'],
    aliases: ['fs.com', 'fsos', 'picos', 'fiberstore', 's3900', 's5860'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'virtual-cable-test {PORT}',
    tdrNoteKo: 'FSOS CLI에서 구리선 TDR 테스트 및 광 모듈 DDM 지원',
    tdrNoteEn: 'Copper TDR test and optical SFP DDM supported in FSOS CLI',
  },
];

export const UNMANAGED_VENDOR_EXTRA_KEYWORDS = [
  'tp-link', 'tplink', 'netgear', 'd-link', 'dlink', 'iptime', 'efm',
  'zyxel', 'mikrotik', 'swos', 'allied telesis', 'ubiquiti', 'unifi',
  'edgeswitch', 'aruba', 'procurve', 'instant on', 'cisco', 'catalyst',
  'dasan', 'ubiquoss', 'corecess', 'handreamnet', 'subgate', 'planet',
  'tenda', 'mercusys', 'powerconnect', 'powerswitch', 'force10', 'huawei',
  'h3c', 'ruijie', 'reyee', 'edgecore', 'accton', 'hirschmann', 'moxa',
  'scalance', 'siemens', 'phoenix contact', 'westermo', 'fs.com', 'fsos',
  'engenius', 'yamaha', 'panasonic', 'qnap', 'supermicro', 'zte',
  'omniswitch', 'alcatel', 'juniper', 'arista', 'extreme', 'brocade',
  'ruckus', 'fortiswitch', 'linksys', 'eltex', 'buffalo', 'avaya', 'nortel',
];

const PEN_INDEX = new Map<number, SwitchVendorCatalogEntry>(
  GLOBAL_SWITCH_VENDOR_CATALOG.map((entry) => [entry.pen, entry])
);

export function parsePenFromSysObjectId(sysObjectId?: string): number | undefined {
  if (!sysObjectId) return undefined;
  const trimmed = sysObjectId.trim().replace(/^\./, '');
  const prefix = '1.3.6.1.4.1.';
  if (!trimmed.startsWith(prefix)) return undefined;
  const rest = trimmed.slice(prefix.length);
  const firstArc = rest.split('.')[0];
  const pen = Number.parseInt(firstArc, 10);
  return Number.isFinite(pen) && pen > 0 ? pen : undefined;
}

export function resolveSwitchVendorCatalogEntry(params: {
  vendorId?: number;
  sysObjectId?: string;
  sysDescr?: string;
  vendorName?: string;
}): SwitchVendorCatalogEntry | undefined {
  const pen = params.vendorId || parsePenFromSysObjectId(params.sysObjectId);
  if (pen && PEN_INDEX.has(pen)) {
    return PEN_INDEX.get(pen);
  }
  const hay = `${params.vendorName || ''} ${params.sysDescr || ''}`.toLowerCase();
  if (!hay.trim()) return undefined;
  let bestEntry: SwitchVendorCatalogEntry | undefined;
  let bestAliasLen = 0;
  for (const entry of GLOBAL_SWITCH_VENDOR_CATALOG) {
    for (const alias of entry.aliases) {
      if (alias.length > bestAliasLen && hay.includes(alias)) {
        bestEntry = entry;
        bestAliasLen = alias.length;
      }
    }
  }
  return bestEntry;
}

export function formatVendorTdrCommand(
  entry: SwitchVendorCatalogEntry | undefined,
  portName: string
): string | undefined {
  if (!entry?.tdrCliTemplate) return undefined;
  return entry.tdrCliTemplate.replace(/\{PORT\}/g, portName || '<PORT>');
}

export function isKnownSwitchVendorText(text?: string): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return UNMANAGED_VENDOR_EXTRA_KEYWORDS.some((kw) => lower.includes(kw));
}
