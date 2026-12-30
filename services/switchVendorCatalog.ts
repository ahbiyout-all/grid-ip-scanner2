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
    families: ['Catalyst IOS / IOS-XE', 'Catalyst 1200 / 1300', 'Nexus NX-OS', 'Meraki MS', 'Cisco Business CBS220/250/350'],
    aliases: ['cisco', 'catalyst', 'nexus', 'meraki', 'cbs2', 'cbs3', 'sg2', 'sg3', 'sg5', 'sf2', 'sf3'],
    tdrSupport: 'snmp_mib',
    tdrMibOid: '1.3.6.1.4.1.9.9.390',
    tdrCliTemplate: 'test cable-diagnostics tdr interface {PORT}\nshow cable-diagnostics tdr interface {PORT}',
    tdrNoteKo: 'CISCO-CABLE-DIAG-MIB 및 CBS250/350 CLI(`test cable-diagnostics tdr` / `show cable-diagnostics cable-length`, 실행 시 포트 링크 일시 중단)',
    tdrNoteEn: 'CISCO-CABLE-DIAG-MIB & CBS250/350 CLI (`test cable-diagnostics tdr` / `show cable-diagnostics cable-length`; briefly bounces port link)',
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
    families: ['ArubaOS', 'Aruba Mobility', 'Instant On 1830 / 1930 / 1960'],
    aliases: ['aruba', 'instant on', 'jl680', 'jl682', 'jl683', 'jl684', 'jl685', 'jl686', 'jl806', 'jl807', 'jl808', 'jl809'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'diag cable-diagnostic tdr {PORT}',
    tdrNoteKo: 'ArubaOS는 CLI 지원 / Instant On 1830·1930은 CLI 미제공으로 로컬 Web UI(Maintenance > Diagnostics > Cable Test) 또는 포털 사용',
    tdrNoteEn: 'ArubaOS supports CLI TDR; Instant On 1830/1930 has no CLI and uses Web UI (Maintenance > Diagnostics > Cable Test) or Cloud Portal',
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
    pen: 17713,
    vendor: 'Cambium Networks',
    region: 'NA',
    families: ['cnMatrix EX1000 / EX2000 / TX2000 Cloud Managed'],
    aliases: ['cambium', 'cnmatrix', 'cnmaestro'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'cnMatrix Web UI 및 cnMaestro 클라우드에서 포트 링크·PoE·케이블 상태 진단 지원',
    tdrNoteEn: 'Port link, PoE, and cable diagnostics in cnMatrix Web UI & cnMaestro',
  },
  {
    pen: 42397,
    vendor: 'Grandstream Networks',
    region: 'NA',
    families: ['GWN7800 / GWN7810 / GWN7820 L2+/L3 Switch'],
    aliases: ['grandstream', 'gwn78', 'gdms'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'cable-diagnostics {PORT}',
    tdrNoteKo: 'GWN78xx 시리즈 Web UI/GDMS 클라우드 및 CLI에서 내장 TDR 케이블 길이·단선 진단 지원',
    tdrNoteEn: 'Built-in TDR cable length and fault diagnostics in GWN78xx Web UI, GDMS & CLI',
  },
  {
    pen: 46419,
    vendor: 'Araknis Networks (Snap One)',
    region: 'NA',
    families: ['AN-210 / AN-310 / AN-520 / AN-620 / AN-920 AV Switch'],
    aliases: ['araknis', 'snap one', 'ovrc', 'an-210', 'an-310', 'an-520', 'an-620', 'an-920'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Araknis OvrC 클라우드 및 로컬 웹 UI에서 케이블 진단 및 PoE 원격 재부팅 지원',
    tdrNoteEn: 'Cable diagnostics and remote PoE cycling via OvrC Cloud & Web UI',
  },
  {
    pen: 46242,
    vendor: 'Netonix',
    region: 'NA',
    families: ['WISP Switch WS-6 / WS-8 / WS-12 / WS-24'],
    aliases: ['netonix', 'wisp switch', 'ws-6-', 'ws-8-', 'ws-12-', 'ws-24-'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Netonix 웹 콘솔에서 포트별 케이블 테스트(TDR) 및 실시간 전류(W)·전압 모니터링 지원',
    tdrNoteEn: 'Per-port cable test (TDR) and real-time wattage/voltage telemetry in Netonix Web UI',
  },
  {
    pen: 1966,
    vendor: 'Perle Systems',
    region: 'NA',
    families: ['IDS Industrial Managed Ethernet Switch'],
    aliases: ['perle', 'ids-'],
    tdrSupport: 'cli_only',
    tdrNoteKo: 'Perle IDS CLI 및 Web Manager에서 구리선 페어 상태·광 트랜시버 DDM 진단 지원',
    tdrNoteEn: 'Copper cable diagnostics and SFP DDM telemetry via Perle IDS CLI & Web Manager',
  },
  {
    pen: 553,
    vendor: 'GarrettCom (Belden)',
    region: 'NA',
    families: ['Magnum Substation / Industrial Managed Switch'],
    aliases: ['garrettcom', 'magnum'],
    tdrSupport: 'cli_only',
    tdrNoteKo: 'GarrettCom Magnum MNS OS CLI/웹에서 변전소용 포트·링(SFP) 진단 지원',
    tdrNoteEn: 'Port and fiber ring diagnostics in GarrettCom Magnum MNS OS CLI/Web UI',
  },
  {
    pen: 12244,
    vendor: 'Celestica',
    region: 'NA',
    families: ['Seastone / Silverstone Open-Networking (SONiC)'],
    aliases: ['celestica', 'seastone', 'silverstone'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'show interfaces status',
    tdrNoteKo: 'SONiC/ONIE 데이터센터 스위치로 광 트랜시버 DOM 및 포트 카운터 기반 진단',
    tdrNoteEn: 'SONiC/ONIE data center switch; inspect optical DOM & port error counters',
  },
  {
    pen: 14988,
    vendor: 'MikroTik',
    region: 'EU',
    families: ['RouterOS CRS3xx / CRS5xx', 'SwOS CSS326 / CSS610'],
    aliases: ['mikrotik', 'routeros', 'swos', 'crs', 'css', 'hex'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: '/interface ethernet cable-test {PORT} once',
    tdrNoteKo: 'RouterOS CLI/WinBox(`/interface ethernet cable-test`) 및 SwOS CSS326/610 웹 Cable Test에서 미터 단위 측정',
    tdrNoteEn: 'Meter-accurate cable-test via RouterOS CLI/WinBox and SwOS CSS326/610 Web UI',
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
    families: ['HiOS Industrial Switch', 'MACH100 / RS / RSP / SPIDER / OCTOPUS'],
    aliases: ['hirschmann', 'belden', 'hios', 'octopus', 'mach1', 'rsp2', 'rsp3'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'cablestatus {PORT}',
    tdrNoteKo: 'HiOS CLI(`cable-test` / `cablestatus`) 및 Web UI / Industrial HiVision 내 TDR 진단 지원 (실행 시 포트 링크 일시 중단)',
    tdrNoteEn: 'HiOS CLI (`cable-test` / `cablestatus`) & Web UI / HiVision TDR diagnostics (briefly interrupts link during test)',
  },
  {
    pen: 4329,
    vendor: 'Siemens',
    region: 'EU',
    families: ['SCALANCE X / XB / XC200 / XM / XR Industrial'],
    aliases: ['siemens', 'scalance', 'simatic', 'xc2', 'xb2'],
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
    pen: 48690,
    vendor: 'Teltonika Networks',
    region: 'EU',
    families: ['TSW100 / TSW200 / TSW202 / TSW212 (TSWOS)'],
    aliases: ['teltonika', 'tswos', 'tsw1', 'tsw2'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'cable_diag {PORT}',
    tdrNoteKo: 'Teltonika TSWOS Web UI/CLI 내장 Cable Diagnostic으로 정상·단선·단락·크로스토크 및 ~10m 오차 거리 측정 지원',
    tdrNoteEn: 'Teltonika TSWOS Web UI/CLI Cable Diagnostic checks open/short/crosstalk & distance (~10m accuracy)',
  },
  {
    pen: 2356,
    vendor: 'LANCOM Systems',
    region: 'EU',
    families: ['GS-2300 / GS-3126X / GS-3652X / XS-5110F'],
    aliases: ['lancom', 'gs-23', 'gs-31', 'gs-36', 'xs-51'],
    tdrSupport: 'cli_only',
    tdrNoteKo: 'LANCOM Management Cloud(LMC)·웹 GUI 및 트리형 CLI에서 물리 계층 케이블 진단 지원',
    tdrNoteEn: 'Physical-layer cable diagnostics via LANCOM Web GUI, LMC Cloud & CLI',
  },
  {
    pen: 15004,
    vendor: 'Siemens RUGGEDCOM',
    region: 'EU',
    families: ['RS900 / RST / RX1500 IEC 61850 Substation'],
    aliases: ['ruggedcom', 'rs900', 'rst2', 'rx15'],
    tdrSupport: 'cli_only',
    tdrNoteKo: 'RUGGEDCOM ROS/ROX CLI·웹에서 변전소/철도용 포트 링크 및 광 DDM 진단 지원',
    tdrNoteEn: 'Port and optical DDM diagnostics via RUGGEDCOM ROS/ROX CLI & Web UI',
  },
  {
    pen: 38189,
    vendor: 'Weidmüller',
    region: 'EU',
    families: ['IE-SW Industrial Managed / Unmanaged Switch'],
    aliases: ['weidmuller', 'weidmüller', 'ie-sw-'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Weidmüller IE-SW 관리형 웹 UI에서 포트 링크/케이블 상태 및 링 이중화 진단 지원',
    tdrNoteEn: 'Port cable status & ring redundancy diagnostics in Weidmüller IE-SW Web UI',
  },
  {
    pen: 21109,
    vendor: 'HARTING',
    region: 'EU',
    families: ['Ha-VIS eCon / mCon Industrial DIN-Rail Switch'],
    aliases: ['harting', 'ha-vis', 'mcon', 'econ'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'HARTING Ha-VIS mCon 웹 관리 콘솔 포트 상태 및 에러 진단 지원',
    tdrNoteEn: 'Port status & diagnostics in HARTING Ha-VIS mCon Web UI',
  },
  {
    pen: 13576,
    vendor: 'WAGO',
    region: 'EU',
    families: ['852 Series Industrial Ethernet Switch'],
    aliases: ['wago', '852-'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'WAGO 852 관리형 스위치 웹 콘솔에서 포트/케이블 상태 및 RSTP 진단 지원',
    tdrNoteEn: 'Port/cable and RSTP diagnostics in WAGO 852 switch Web UI',
  },
  {
    pen: 2604,
    vendor: 'Sophos',
    region: 'EU',
    families: ['Sophos Switch CS101 / CS110 / CS210'],
    aliases: ['sophos switch', 'cs101', 'cs110', 'cs210'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Sophos Central 및 로컬 웹 콘솔에서 케이블 테스트(TDR) 및 PoE 진단 지원',
    tdrNoteEn: 'Cable test (TDR) and PoE diagnostics via Sophos Central & local Web UI',
  },
  {
    pen: 12874,
    vendor: 'EFM Networks (ipTIME)',
    region: 'KR',
    families: ['ipTIME SG Managed / PoE (SG1600M/2400M/2500M)', 'ipTIME Desktop H600/H700/SG108'],
    aliases: ['iptime', 'efm', 'efm networks', 'sg24', 'sg25', 'sg16', 'sg08', 'sg108', 'h600', 'h700'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'ipTIME SG 관리형 스위치는 웹 UI 케이블 길이 진단 제공 (SG24000M/2500M/H6008 등 비관리형은 Marvell·Realtek ASIC 기반 Plug & Play)',
    tdrNoteEn: 'ipTIME SG managed switches provide cable test in Web UI; unmanaged SG24000M/2500M/H6008 use Plug & Play ASICs',
  },
  {
    pen: 10188,
    vendor: 'Piolink',
    region: 'KR',
    families: ['TiFRONT Security / Cloud L2 Switch', 'TiMatrix (PLOS)'],
    aliases: ['piolink', 'tifront', 'timatrix', 'plos'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'show cablediagnostic {PORT}',
    tdrNoteKo: 'TiFRONT PLOS 특권 모드 CLI(`show cablediagnostic [<IFNAME>]`) 및 웹 관리 콘솔에서 UTP 페어 상태·단선/단락 진단 지원',
    tdrNoteEn: 'TiFRONT PLOS CLI (`show cablediagnostic [<IFNAME>]`) and Web UI inspect UTP pair health, open, and short faults',
  },
  {
    pen: 6296,
    vendor: 'Dasan Networks',
    region: 'KR',
    families: ['V-Series L2/L3 Switch (V2/V5/V8)', 'GPON / Carrier OLT'],
    aliases: ['dasan', 'v2', 'v5', 'v8', 'v5824', 'v2224'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'test cable-diagnostics {PORT}',
    tdrNoteKo: 'Dasan V-Series CLI(DASAN-SWITCH-MIB)에서 포트 TDR/광 DDM 진단 지원',
    tdrNoteEn: 'Port TDR/optical DDM diagnostics via Dasan V-Series CLI',
  },
  {
    pen: 7800,
    vendor: 'Ubiquoss',
    region: 'KR',
    families: ['E-Series L2/L3 Switch (E4020/E4050/E5/E7)'],
    aliases: ['ubiquoss', 'e4', 'e5', 'e7', 'e4020', 'e4050'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'test cable-diagnostics interface {PORT}',
    tdrNoteKo: 'Ubiquoss E-Series CLI(`show sysinfo` / 케이블 진단) 지원 (모델별 상이)',
    tdrNoteEn: 'Cable diagnostics via Ubiquoss E-Series CLI (model-dependent)',
  },
  {
    pen: 27837,
    vendor: 'HanDreamnet',
    region: 'KR',
    families: ['SG2xxx Security Switch', 'VIPM / VNM / SubGATE'],
    aliases: ['handreamnet', 'subgate', 'sg2400', 'sg2100', 'sg2000', 'vipm'],
    tdrSupport: 'web_only',
    tdrNoteKo: '한드림넷 SG 보안 스위치(MDS/NFA 엔진) VNM·VIPM·CLI에서 루프/ARP 차단 및 포트 링크 상태 확인',
    tdrNoteEn: 'Inspect loop/ARP mitigation and port link status via HanDreamnet VNM/VIPM/CLI',
  },
  {
    pen: 2971,
    vendor: 'Corecess',
    region: 'KR',
    families: ['S-Series Carrier / Enterprise L2 Switch'],
    aliases: ['corecess'],
    tdrSupport: 'cli_only',
    tdrNoteKo: 'Corecess L2/캐리어 스위치 CLI에서 포트 링크·광 트랜시버 상태 진단 지원',
    tdrNoteEn: 'Port link and optical transceiver diagnostics via Corecess CLI',
  },
  {
    pen: 11618,
    vendor: 'SOLTECH',
    region: 'KR',
    families: ['SFC Industrial / PoE / Optical Switch'],
    aliases: ['soltech', 'sfc'],
    tdrSupport: 'web_only',
    tdrNoteKo: '솔텍(SOLTECH) 산업용/CCTV 광 스위치 웹 UI 및 SNMP에서 포트 링크·광 상태 확인',
    tdrNoteEn: 'Port link and fiber status checks via SOLTECH Web UI & SNMP',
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
    pen: 21839,
    vendor: 'ALAXALA Networks',
    region: 'JP',
    families: ['AX2500S / AX3660S Enterprise & Carrier Switch'],
    aliases: ['alaxala', 'ax25', 'ax36'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'test cable-diagnostics tdr interface {PORT}',
    tdrNoteKo: 'ALAXALA Cisco형 CLI에서 캐리어/엔터프라이즈 포트 TDR 단선·단락 진단 지원',
    tdrNoteEn: 'Cisco-style CLI supports TDR open/short fault isolation on AX switches',
  },
  {
    pen: 278,
    vendor: 'APRESIA Systems',
    region: 'JP',
    families: ['ApresiaNP / ApresiaLightGM Managed Switch'],
    aliases: ['apresia', 'hitachi cable'],
    tdrSupport: 'cli_only',
    tdrNoteKo: 'APRESIA CLI/웹 콘솔에서 일본 엔터프라이즈·캠퍼스 포트 케이블 진단 지원',
    tdrNoteEn: 'Port cable diagnostics via APRESIA CLI & Web UI',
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
    families: ['GS1900 / GS1920 / GS2220', 'XGS1250 / MG-105 / MG-108 Multi-Gig', 'Nebula Cloud'],
    aliases: ['zyxel', 'xgs', 'nebula', 'gs19', 'gs22', 'mg-105', 'mg-108'],
    tdrSupport: 'web_only',
    tdrCliTemplate: 'cable-diagnostics {PORT}',
    tdrNoteKo: 'Zyxel GS/XGS 웹 관리 및 Nebula 클라우드 내 케이블 길이 진단 제공',
    tdrNoteEn: 'Cable length diagnostics in Zyxel GS/XGS Web UI & Nebula Cloud',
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
    families: ['EDS-208 / EDS-308 / EDS-4000 / G4000 (MX-NOS)', 'IKS / TN Industrial'],
    aliases: ['moxa', 'eds-', 'iks-', 'tn-', 'mx-nos'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Moxa EDS-4000/G4000(MX-NOS v4.x) 웹 콘솔·CLI 및 MXview에서 구리선 페어·광 감쇠 진단 지원',
    tdrNoteEn: 'Copper pair & fiber diagnostics via Moxa EDS Web Console/CLI (MX-NOS v4.x) and MXview',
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
    families: ['QSW-M2106 / M408 / M1208 Managed', 'QSW-2104 / QSW-1105 Unmanaged 2.5G'],
    aliases: ['qnap', 'qsw-'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'QSW 관리형(QSW-M 시리즈) 웹 UI(QSS)에서 포트 링크 속도 및 케이블 상태 확인 (QSW-2104 등 비관리형 제외)',
    tdrNoteEn: 'Check link speed and cable status in QSW-M QSS Web UI (unmanaged QSW-2104/1105 have no UI)',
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
    pen: 3320,
    vendor: 'BDCOM',
    region: 'CN',
    families: ['S2500 / S2900 / S5600 L2/L3 Managed Switch'],
    aliases: ['bdcom', 'baud data', 's25', 's29', 's56'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'virtual-cable-test interface {PORT}',
    tdrNoteKo: 'BDCOM CLI(`virtual-cable-test`)에서 구리선 페어 상태 및 거리 진단 지원',
    tdrNoteEn: 'Copper pair & length test via BDCOM CLI (`virtual-cable-test`)',
  },
  {
    pen: 8886,
    vendor: 'Raisecom',
    region: 'CN',
    families: ['ISCOM / RC Carrier & Enterprise Switch'],
    aliases: ['raisecom', 'iscom'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'test cable-diagnostics {PORT}',
    tdrNoteKo: 'Raisecom ISCOM CLI에서 포트 TDR 및 통신사 이더넷 OAM 진단 지원',
    tdrNoteEn: 'Port TDR and carrier Ethernet OAM diagnostics via Raisecom ISCOM CLI',
  },
  {
    pen: 26067,
    vendor: 'Kyland Technology',
    region: 'CN',
    families: ['SICOM / Aquam / Opal IEC 61850 Industrial'],
    aliases: ['kyland', 'sicom', 'aquam'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Kyland SICOM/Aquam 웹 콘솔 및 KyVision에서 산업용 포트·링 진단 지원',
    tdrNoteEn: 'Industrial port and ring diagnostics in Kyland Web UI & KyVision',
  },
  {
    pen: 4756,
    vendor: 'CTC Union',
    region: 'TW',
    families: ['IGS / IES / FRM220 Industrial & Carrier'],
    aliases: ['ctc union', 'frm220', 'igs-', 'ies-'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'CTC Union 산업용/캐리어 스위치 웹 UI 및 SNMP 포트·광 DDM 진단 지원',
    tdrNoteEn: 'Port & optical DDM diagnostics in CTC Union Web UI & SNMP',
  },
  {
    pen: 7367,
    vendor: 'DrayTek',
    region: 'TW',
    families: ['VigorSwitch P1282 / G2280x / Q2200x Managed'],
    aliases: ['draytek', 'vigorswitch'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'DrayTek VigorSwitch VeriPHY 기반 4페어 정밀 TDR(7~140m 길이 및 크로스토크/단선) 진단 지원',
    tdrNoteEn: 'DrayTek VigorSwitch VeriPHY 4-pair TDR diagnostics (7-140m length, open/short/crosstalk)',
  },
  {
    pen: 51242,
    vendor: 'UfiSpace',
    region: 'TW',
    families: ['S9500 / S9600 / S9700 Open-Networking (SONiC)'],
    aliases: ['ufispace', 's95', 's96', 's97'],
    tdrSupport: 'cli_only',
    tdrNoteKo: '통신사·5G·AI 데이터센터용 개방형 화이트박스 스위치 (광 DOM & PTP 정밀 진단)',
    tdrNoteEn: 'Disaggregated carrier/5G/AI white-box switch (optical DOM & IEEE 1588 PTP telemetry)',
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
  {
    pen: 10298,
    vendor: 'Advantech',
    region: 'TW',
    families: ['EKI Industrial Ethernet Switch', 'EKI Managed / Unmanaged'],
    aliases: ['advantech', 'eki-'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Advantech EKI 관리형 산업용 스위치 웹 UI 포트 진단 지원',
    tdrNoteEn: 'Port diagnostics available in Advantech EKI managed switch Web UI',
  },
  {
    pen: 59646,
    vendor: 'Tenda',
    region: 'CN',
    families: ['TEG / TEM / TEF Switching Hub', 'SG Managed'],
    aliases: ['tenda', 'shenzhen tenda', 'teg1', 'teg2', 'tem2', 'tef1'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Tenda 스마트/관리형 스위칭 허브 웹 콘솔 포트 상태 확인 지원',
    tdrNoteEn: 'Port status checks available in Tenda smart/managed switch Web UI',
  },
  {
    pen: 28866,
    vendor: 'TRENDnet',
    region: 'NA',
    families: ['TEG Managed / 2.5G-10G (S350/S380/S750)', 'TI Industrial Switch'],
    aliases: ['trendnet', 'trendware', 'teg-', 'tpe-'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'TRENDnet 웹 관리형 스위치 내 Cable Diagnostics 기능 지원 (TEG-S350/S750 등은 비관리형 2.5G/10G)',
    tdrNoteEn: 'Built-in Cable Diagnostics in TRENDnet Web Smart switches (TEG-S350/S750 are unmanaged)',
  },
  {
    pen: 33049,
    vendor: 'NVIDIA / Mellanox',
    region: 'NA',
    families: ['Spectrum Ethernet (Cumulus / Onyx)', 'Quantum InfiniBand'],
    aliases: ['mellanox', 'nvidia spectrum', 'cumulus', 'msn2', 'msn3', 'msn4', 'sn2', 'sn3', 'sn4'],
    tdrSupport: 'cli_only',
    tdrCliTemplate: 'show interfaces ethernet {PORT} transceiver',
    tdrNoteKo: 'Spectrum/Cumulus CLI에서 포트 링크·광 DOM(dBm) 진단 지원',
    tdrNoteEn: 'Link and optical DOM diagnostics via Spectrum/Cumulus CLI',
  },
  {
    pen: 2737,
    vendor: 'EtherWAN Systems',
    region: 'TW',
    families: ['EX Industrial Managed / Hardened Switch'],
    aliases: ['etherwan'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'EtherWAN 산업용 스위치 웹 UI/CLI 링크 및 포트 진단 지원',
    tdrNoteEn: 'Link and port diagnostics in EtherWAN industrial switch Web UI/CLI',
  },
  {
    pen: 28381,
    vendor: 'Red Lion (N-Tron)',
    region: 'NA',
    families: ['N-Tron / NT24k / Sixnet Industrial Switch'],
    aliases: ['n-tron', 'ntron', 'red lion', 'sixnet', 'nt24k'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Red Lion N-Tron/NT24k 웹 콘솔 내 포트·케이블 상태 진단 지원',
    tdrNoteEn: 'Port and cable diagnostics in Red Lion N-Tron/NT24k Web UI',
  },
  {
    pen: 24063,
    vendor: 'Korenix Technology',
    region: 'TW',
    families: ['JetNet Industrial Managed Switch'],
    aliases: ['korenix', 'jetnet'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Korenix JetNet 웹 관리 콘솔 포트 상태/광 DDM 진단 지원',
    tdrNoteEn: 'Port status and optical DDM diagnostics in Korenix JetNet Web UI',
  },
  {
    pen: 38477,
    vendor: 'Antaira Technologies',
    region: 'NA',
    families: ['LMX / LMP Industrial Managed Switch'],
    aliases: ['antaira', 'lmx-', 'lmp-'],
    tdrSupport: 'web_only',
    tdrNoteKo: 'Antaira LMX/LMP 산업용 스위치 웹 UI 및 CLI에서 포트/광 상태 확인 지원',
    tdrNoteEn: 'Port and fiber diagnostics in Antaira LMX/LMP Web UI & CLI',
  },
];

/**
 * Multi-product vendors that manufacture switches alongside printers/PCs/TVs/HVAC/power gear.
 * For these vendors, OUI vendor match alone must NOT force a switching-hub classification
 * without switch-model/SNMP/hostname/port evidence.
 */
export const AMBIGUOUS_MULTI_PRODUCT_SWITCH_VENDORS = [
  'hp ',
  'hewlett',
  'hpe',
  'dell',
  'siemens',
  'panasonic',
  'fujitsu',
  'nec',
  'yamaha',
  'qnap',
  'supermicro',
  'huawei',
  'nokia',
  'phoenix contact',
  'buffalo',
  'asustor',
  'grandstream',
  'wago',
  'teltonika',
  'draytek',
  'sophos',
  'cambium',
  'celestica',
  'elecom',
];

/**
 * Dedicated switching-hub manufacturers verified via IANA / IDC / Dell'Oro / global market catalogs.
 */
export const DEDICATED_SWITCH_VENDOR_KEYWORDS = [
  'cisco', 'catalyst', 'nexus', 'meraki', 'aruba', 'procurve', 'instant on', 'arubaos',
  'juniper', 'junos', 'arista', 'extreme networks', 'extremexos', 'brocade', 'foundry',
  'ruckus', 'fortiswitch', 'ubiquiti', 'unifi', 'edgeswitch', 'netgear', 'prosafe',
  'linksys', 'peplink', 'mikrotik', 'routeros', 'swos', 'alcatel-lucent', 'omniswitch',
  'hirschmann', 'belden', 'westermo', 'eltex', 'efm networks', 'iptime', 'dasan',
  'ubiquoss', 'corecess', 'handreamnet', 'subgate', 'piolink', 'tifront', 'soltech',
  'allied telesis', 'centrecom', 'd-link', 'dlink', 'zyxel', 'edgecore', 'accton',
  'planet technology', 'moxa', 'engenius', 'senao', 'tp-link', 'tplink', 'jetstream',
  'omada', 'mercusys', 'h3c', 'new h3c', 'ruijie', 'reyee', 'fs.com', 'fsos', 'picos',
  'fiberstore', 'advantech', 'tenda', 'trendnet', 'trendware', 'mellanox', 'etherwan',
  'n-tron', 'red lion', 'korenix', 'jetnet', 'antaira', 'comnet', 'garrettcom', 'avaya',
  'nortel', '3com', 'superstack', 'baystack', 'micas networks', 'four-faith',
  'netis', 'shenzhen netis', 'hasivo', 'sodola', 'xikestor', 'horaco', 'keeplink',
  'mokerlink', 'nicgiga', 'nextu', 'eznet', 'oring industrial', 'perle',
  // Additional global enterprise / industrial / AV-over-IP / open-networking switch brands
  'cnmatrix', 'gwn78', 'araknis', 'ovrc', 'netonix', 'alta labs', 'lancom', 'ruggedcom',
  'weidmuller', 'weidmüller', 'harting', 'ha-vis', 'kyland', 'raisecom', 'ctc union',
  'alaxala', 'apresia', 'bdcom', 'ufispace', 'vigorswitch', 'sophos switch', 'cudy',
  'yuanley', 'binardat', 'vimin',
];

export const UNMANAGED_VENDOR_EXTRA_KEYWORDS = [
  ...DEDICATED_SWITCH_VENDOR_KEYWORDS,
  'hp ', 'hewlett', 'hpe', 'powerconnect', 'powerswitch', 'force10', 'huawei',
  'scalance', 'siemens', 'phoenix contact', 'yamaha', 'panasonic', 'qnap',
  'supermicro', 'zte', 'alcatel', 'extreme', 'buffalo', 'fujitsu', 'nec', 'asustor',
  'grandstream', 'wago', 'teltonika', 'draytek', 'sophos', 'cambium', 'celestica', 'elecom',
];

/**
 * Equipment keywords that clearly indicate non-switching-hub devices
 * (printers, copiers, fax, HVAC/AC, power/UPS/PDU/inverter, TV/signage, CCTV, NAS, PLC).
 * Used to suppress false-positive switching-hub detection even if UDP 161 (SNMP) is open.
 */
export const NON_SWITCH_EQUIPMENT_KEYWORDS = [
  // Printers / Copiers / Fax / MFPs
  'printer', 'laserjet', 'officejet', 'deskjet', 'pagewide', 'designjet', 'pixma',
  'imagerunner', 'imageclass', 'workforce', 'ecotank', 'mfc-', 'dcp-', 'hl-',
  'bizhub', 'ecosys', 'taskalfa', 'im c', 'mp c', 'aficio', 'imagepress',
  'copier', 'multifunction', 'mfp', 'scanner', 'plotter', 'fax', 'telefax', 'facsimile',
  'zebra', 'pantum', 'lexmark', 'oki data', 'kyocera', 'ricoh', 'konica minolta',
  'epson', 'canon', 'brother', 'fuji xerox', 'xerox', 'sato', 'fujifilm business',
  // HVAC / Air Conditioner
  'aircon', 'air cond', 'hvac', 'daikin', 'carrier', 'trane', 'chiller', 'ahu', 'vrf',
  'vrv', 'fcu', 'thermostat', 'whisen', 'windfree', 'system air', 'midea', 'gree',
  'mitsubishi electric', 'johnson controls', 'york', 'haier', 'toshiba carrier', 'ecobee',
  // Power Control / UPS / PDU / Inverter / Meter / ESS / Solar
  'ups', 'smart-ups', 'pdu', 'eaton', 'apc by schneider', 'schneider electric', 'vertiv',
  'liebert', 'cyberpower', 'tripp lite', 'raritan', 'servertech', 'geist', 'delta electronics',
  'socomec', 'emerson network', 'solaredge', 'fronius', 'enphase', 'growatt', 'sma solar',
  'inverter', 'smart meter', 'power meter', 'switchgear', 'breaker', 'energymeter', 'bess',
  // TV / Digital Signage / Display / Projector / Media
  'smarttv', 'smart tv', 'webos', 'tizen', 'bravia', 'oled', 'qled', 'signage', 'videowall',
  'projector', 'apple tv', 'chromecast', 'roku', 'fire tv', 'android tv', 'google tv',
  'vizio', 'hisense', 'tcl', 'sharp', 'benq', 'viewsonic', 'optoma', 'iptv', 'set-top',
  // CCTV / NVR / Access Control
  'hikvision', 'dahua', 'hanwha', 'uniview', 'axis communications', 'reolink', 'vivotek',
  'ipcam', 'ip cam', 'cctv', 'nvr', 'dvr', 'onvif', 'rtsp', 'pelco', 'idis',
  // NAS / Storage
  'synology', 'diskstation', 'rackstation', 'truenas', 'asustor', 'terramaster', 'western digital',
  // VoIP / Phone
  'yealink', 'polycom', 'grandstream gxp', 'grandstream grp', 'grandstream ht', 'grandstream wp', 'grandstream gxv', 'grandstream dp', 'sangoma', 'fanvil', 'snom', 'ip phone', 'voip',
  // PLC / SCADA / BMS (non-switch automation controllers)
  'simatic s7', 's7-1200', 's7-1500', 's7-300', 'controllogix', 'compactlogix', 'melsec',
  'ls electric', 'xgt', 'omron', 'modbus', 'bacnet', 'scada',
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

export function isDedicatedSwitchVendorText(text?: string): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return DEDICATED_SWITCH_VENDOR_KEYWORDS.some((kw) => lower.includes(kw));
}

export function isAmbiguousSwitchVendorText(text?: string): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return AMBIGUOUS_MULTI_PRODUCT_SWITCH_VENDORS.some((kw) => lower.includes(kw));
}

export function hasNonSwitchEquipmentSignature(text?: string, openPorts?: number[]): boolean {
  const ports = openPorts || [];
  if (ports.some((p) => p === 9100 || p === 515 || p === 631)) return true; // Printer/Copier/MFP
  if (ports.some((p) => p === 554 || p === 37777 || p === 8899)) return true; // CCTV/NVR
  if (ports.some((p) => p === 47808)) return true; // BACnet HVAC/BMS
  if (ports.some((p) => p === 502 && !ports.includes(161))) return true; // Modbus power/PLC
  if (ports.some((p) => p === 5060 || p === 5061)) return true; // VoIP SIP Phone / ATA
  if (!text) return false;
  const lower = text.toLowerCase();
  return NON_SWITCH_EQUIPMENT_KEYWORDS.some((kw) => lower.includes(kw));
}

export interface SwitchVendorPriorityMatch {
  matched: boolean;
  confidence: 'verified_pen' | 'dedicated_vendor' | 'ambiguous_vendor_with_model' | 'none';
  entry?: SwitchVendorCatalogEntry;
  excludedAsNonSwitch: boolean;
  reason?: string;
}

/**
 * Evaluates whether a scanned device belongs to a verified global switching-hub manufacturer,
 * giving highest priority to IANA PEN / dedicated switch vendors while rejecting
 * printers, copiers, fax, HVAC, power/UPS/PDU, TV/signage, CCTV, NAS, and PLC false positives.
 */
export function matchSwitchVendorPriority(params: {
  sysObjectId?: string;
  sysDescr?: string;
  vendor?: string;
  hostname?: string;
  webTitle?: string;
  deviceType?: string;
  openPorts?: number[];
}): SwitchVendorPriorityMatch {
  const combined = `${params.vendor || ''} ${params.hostname || ''} ${params.webTitle || ''} ${params.sysDescr || ''} ${params.deviceType || ''}`.toLowerCase();
  const explicitSwitchModel = /\b(switch|switching hub|catalyst|nexus|procurve|arubaos-cx|aruba cx|instant on 1[89]\d+|jl68\d+|jl80\d+|fortiswitch|edgeswitch|omniswitch|scalance|fl switch|swos|crs\d+|css\d+|usw-|tl-sg|tl-sf|tl-sx|dgs-|des-|dxs-|gs\d{3,4}|xgs\d{4}|mg-10[58]|teg-s\d+|sg\d{2,4}|sg24000?m|sg2500m|sg1600m|h600\d|h700\d|st31\d+s?|pe61\d+|tifront|plos|qsw-|igs-|eds-|jetnet|nt24k|ek[i]-|lmx-|lmp-|mach1\d+|rsp\d+|powerswitch|powerconnect|subgate|cloudengine|s57\d+|s67\d+|mes[23]\d+|cbs[23]\d+|asw20\d+t|bs-gs\d+|kp9000|s600wp|f1100w|v58\d+|e40\d+|cnmatrix|tsw\d{3}|gwn78\d+|vigorswitch|ruggedcom|rs9\d+|rst\d+|rx15\d+|ie-sw-|ha-vis|852-\d+|sicom|aquam|iscom|ax25\d+|ax36\d+|apresia|ehb-|an-[123569]\d{2}|ws-\d+-\d+|cs1[01]\d|cs21\d|sws1[24]|s8-poe|s16-poe|s24-poe|s9[567]\d{2}|gs-23\d+|gs-31\d+|gs-36\d+|xs-51\d+)\b/i.test(combined);
  const explicitRouterModel = /\b(rut[29x]\d*|vigor\d{3,4}|fortigate|fortiwifi|ccr\d+|rb\d+)\b/i.test(combined);
  const explicitVoipOrPlcModel = /\b(gxp\d+|grp\d+|ht\d+|wp8\d+|pfc\d+|750-\d+)\b/i.test(combined);
  const nonSwitchSig = hasNonSwitchEquipmentSignature(combined, params.openPorts) || explicitVoipOrPlcModel;

  // 1. Highest priority: exact IANA PEN match in GLOBAL_SWITCH_VENDOR_CATALOG
  const pen = parsePenFromSysObjectId(params.sysObjectId);
  if (pen && PEN_INDEX.has(pen)) {
    const entry = PEN_INDEX.get(pen)!;
    // Even for multi-product PEN holders (HP=11, Siemens=4329, Grandstream=42397, Teltonika=48690, DrayTek=7367, WAGO=13576),
    // exclude clear printers/PLC/TV/VoIP or dedicated router hardware when no switch model is signaled.
    if ((nonSwitchSig || explicitRouterModel) && !explicitSwitchModel) {
      return {
        matched: false,
        confidence: 'none',
        entry,
        excludedAsNonSwitch: nonSwitchSig,
        reason: `Excluded non-switch ${explicitRouterModel ? 'router ' : ''}equipment signature despite PEN ${pen} (${entry.vendor})`,
      };
    }
    return {
      matched: true,
      confidence: 'verified_pen',
      entry,
      excludedAsNonSwitch: false,
      reason: `IANA PEN ${pen} (${entry.vendor})`,
    };
  }

  // Reject clear non-switch equipment unless explicit switching model is present
  if ((nonSwitchSig || explicitRouterModel) && !explicitSwitchModel) {
    return {
      matched: false,
      confidence: 'none',
      excludedAsNonSwitch: nonSwitchSig,
      reason: 'Matched non-switch equipment signature (printer/copier/fax/HVAC/power/TV/CCTV/NAS/PLC/router/VoIP)',
    };
  }

  // 2. Dedicated internet-researched switching-hub manufacturer match
  const entry = resolveSwitchVendorCatalogEntry({
    sysDescr: `${params.hostname || ''} ${params.webTitle || ''} ${params.sysDescr || ''} ${params.deviceType || ''}`,
    vendorName: params.vendor,
  });

  if (isDedicatedSwitchVendorText(params.vendor || '') || isDedicatedSwitchVendorText(combined)) {
    return {
      matched: true,
      confidence: 'dedicated_vendor',
      entry,
      excludedAsNonSwitch: false,
      reason: entry ? `Verified switch vendor: ${entry.vendor}` : 'Verified dedicated switch vendor',
    };
  }

  // 3. Multi-product vendors (HP/Dell/Siemens/Panasonic/Fujitsu/NEC/Yamaha/QNAP/Huawei) require explicit switch model signal
  if (isAmbiguousSwitchVendorText(combined) && explicitSwitchModel) {
    return {
      matched: true,
      confidence: 'ambiguous_vendor_with_model',
      entry,
      excludedAsNonSwitch: false,
      reason: entry ? `Multi-product vendor with switch model: ${entry.vendor}` : 'Multi-product vendor with switch model',
    };
  }

  return {
    matched: false,
    confidence: 'none',
    entry,
    excludedAsNonSwitch: nonSwitchSig,
  };
}
