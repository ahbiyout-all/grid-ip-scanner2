import type { PortBeaconPattern } from './hubDistanceAndLocatorUtils';

export type VirtualHubModelId = 'managed-32p' | 'unmanaged-8p' | 'industrial-8p';

export type VirtualLedPattern =
  | PortBeaconPattern // 'double_blink' | 'steady_fast' | 'sos_pulse'
  | 'normal_activity'
  | 'link_solid'
  | 'poe_fault';

export type VirtualPortKind = 'rj45' | 'sfp_plus' | 'sfp';

export interface VirtualPortOverlayBox {
  /** Center X in % of full 16:9 image width */
  cx: number;
  /** Center Y in % of full 16:9 image height */
  cy: number;
  /** Width in % of full 16:9 image width */
  w: number;
  /** Height in % of full 16:9 image height */
  h: number;
}

export interface VirtualHubPortState {
  index: number;
  name: string;
  shortLabel: string;
  kind: VirtualPortKind;
  overlay: VirtualPortOverlayBox;
  adminUp: boolean;
  operUp: boolean;
  speedMbps: number; // 0, 100, 1000, 10000
  duplex: 'full' | 'half' | 'auto';
  vlanId?: number;
  isUplink?: boolean;
  isTrunk?: boolean;
  poeActive?: boolean;
  poeWatts?: number;
  aliasKo?: string;
  aliasEn?: string;
  macCount: number;
  isDummyHubSuspect?: boolean;
  inErrors: number;
  outErrors: number;
  rxMbps: number;
  txMbps: number;
  cableLengthM?: number;
  connectedIp?: string;
  connectedHost?: string;
  connectedVendor?: string;
  connectedRttMs?: number;
  lldpNeighbor?: string;
}

export interface VirtualHubDeviceSpec {
  id: VirtualHubModelId;
  managed: boolean;
  categoryKo: string;
  categoryEn: string;
  nameKo: string;
  nameEn: string;
  vendorName: string;
  vendorPen?: number;
  modelCode: string;
  firmware: string;
  serialNumber: string;
  mgmtIp?: string;
  baseMac: string;
  uptimeTextKo: string;
  uptimeTextEn: string;
  cpuPercent?: number;
  memPercent?: number;
  tempC: number;
  poeBudgetWatts?: number;
  snmpVersion?: string;
  tdrCapable: boolean;
  vlanCapable: boolean;
  lldpCapable: boolean;
  /** Vertical negative margins (%) to tightly crop the 16:9 studio backdrop around the chassis */
  cropTopPct: number;
  cropBottomPct: number;
  powerLed?: { cx: number; cy: number };
  descriptionKo: string;
  descriptionEn: string;
  ports: VirtualHubPortState[];
}

export interface BlinkPatternMeta {
  id: VirtualLedPattern;
  labelKo: string;
  labelEn: string;
  shortKo: string;
  shortEn: string;
  cycleMs: number;
  /** Sample segments [startMs, endMs] where locator LED is HIGH inside one cycle */
  highSegments: Array<[number, number]>;
  descKo: string;
  descEn: string;
  isLocatorBeacon: boolean;
}

/**
 * Exact timings synchronized with Go backend hub_port_locator.go:
 * - double_blink: 216ms burst + 180ms gap + 216ms burst + 820ms pause = 1432ms
 * - steady_fast: 720ms burst + 800ms pause = 1520ms
 * - sos_pulse: 144ms burst + 220ms gap + 360ms burst + 220ms gap + 144ms burst + 900ms pause = 1988ms
 */
export const VIRTUAL_BLINK_PATTERNS: BlinkPatternMeta[] = [
  {
    id: 'double_blink',
    labelKo: '2연타 점멸 (현장 추천)',
    labelEn: 'Double-Blink (Field Best)',
    shortKo: '2연타',
    shortEn: '2× Blink',
    cycleMs: 1432,
    highSegments: [
      [0, 216],
      [396, 612],
    ],
    descKo: '깜빡-깜빡 후 짧은 휴지 — 일반 데이터 트래픽과 즉시 구분되는 리듬',
    descEn: 'Blink-blink then pause — unmistakably distinct from normal LAN traffic',
    isLocatorBeacon: true,
  },
  {
    id: 'steady_fast',
    labelKo: '규칙 빠른 점멸',
    labelEn: 'Steady Fast Pulse',
    shortKo: '빠른 점멸',
    shortEn: 'Fast',
    cycleMs: 1520,
    highSegments: [[0, 720]],
    descKo: '0.72초 고속 점멸 / 0.8초 소등을 일정 간격으로 반복',
    descEn: 'Alternates 0.72s rapid burst ON and 0.8s OFF at steady cadence',
    isLocatorBeacon: true,
  },
  {
    id: 'sos_pulse',
    labelKo: 'SOS 리듬 (밀집 랙)',
    labelEn: 'SOS Rhythm (Dense Rack)',
    shortKo: 'SOS',
    shortEn: 'SOS',
    cycleMs: 1988,
    highSegments: [
      [0, 144],
      [364, 724],
      [944, 1088],
    ],
    descKo: '짧게-길게-짧게 비대칭 리듬 — 48포트 밀집 랙에서도 시인성 우수',
    descEn: 'Short-long-short cadence for crowded 48-port rack identification',
    isLocatorBeacon: true,
  },
  {
    id: 'normal_activity',
    labelKo: '평시 Rx/Tx 트래픽',
    labelEn: 'Normal Rx/Tx Traffic',
    shortKo: '평시 활동',
    shortEn: 'Traffic',
    cycleMs: 1600,
    highSegments: [
      [80, 160],
      [340, 410],
      [760, 860],
      [1180, 1250],
    ],
    descKo: '실제 스위칭 허브의 불규칙한 프레임 송수신 LED 깜빡임 시뮬레이션',
    descEn: 'Simulates irregular packet Rx/Tx LED flicker of active LAN links',
    isLocatorBeacon: false,
  },
  {
    id: 'link_solid',
    labelKo: '링크 고정 점등',
    labelEn: 'Link Solid ON',
    shortKo: '고정 점등',
    shortEn: 'Solid',
    cycleMs: 1000,
    highSegments: [[0, 1000]],
    descKo: '트래픽 유휴 상태에서 Link LED만 녹색으로 안정 점등된 상태',
    descEn: 'Steady link-up indicator representing an idle connected port',
    isLocatorBeacon: false,
  },
  {
    id: 'poe_fault',
    labelKo: '경고/에러 점멸',
    labelEn: 'Fault / Error Blink',
    shortKo: '경고 점멸',
    shortEn: 'Fault',
    cycleMs: 800,
    highSegments: [[0, 400]],
    descKo: 'CRC 오류·루프·PoE 과부하·100M 불량 케이블 시 호박색 경고 점멸',
    descEn: 'Amber alternating warning pulse for CRC errors, loop, or PoE fault',
    isLocatorBeacon: false,
  },
];

export function getBlinkPatternMeta(pattern: VirtualLedPattern): BlinkPatternMeta {
  return VIRTUAL_BLINK_PATTERNS.find((p) => p.id === pattern) || VIRTUAL_BLINK_PATTERNS[0];
}

/**
 * Computes whether a locator/status LED should be illuminated at `elapsedMs`
 * for the selected rhythm and speed multiplier.
 */
export function evaluateBlinkPatternLed(
  pattern: VirtualLedPattern,
  elapsedMs: number,
  speedMultiplier = 1,
  portSeed = 0
): { on: boolean; phaseMs: number; cycleMs: number; progressPct: number } {
  const meta = getBlinkPatternMeta(pattern);
  const safeSpeed = speedMultiplier > 0 ? speedMultiplier : 1;
  const scaled = Math.max(0, elapsedMs) * safeSpeed;
  const phaseMs =
    pattern === 'normal_activity'
      ? (scaled + portSeed * 217) % meta.cycleMs
      : scaled % meta.cycleMs;
  const on = meta.highSegments.some(([s, e]) => phaseMs >= s && phaseMs < e);
  return {
    on,
    phaseMs,
    cycleMs: meta.cycleMs,
    progressPct: (phaseMs / meta.cycleMs) * 100,
  };
}

/**
 * Background Rx/Tx micro-flicker for non-targeted UP ports so the virtual chassis feels alive.
 */
export function evaluateAmbientPortActivity(
  elapsedMs: number,
  portIndex: number,
  speedMbps: number,
  trafficMbps: number
): boolean {
  if (trafficMbps <= 0.1 || speedMbps <= 0) return false;
  const period = Math.max(180, 920 - Math.min(700, Math.round(trafficMbps * 12)));
  const offset = (portIndex * 173 + 47) % period;
  const pos = (Math.floor(elapsedMs) + offset) % period;
  return pos < Math.min(110, Math.round(period * 0.24));
}

function buildManaged32Ports(): VirtualHubPortState[] {
  // Exact pixel-verified X centers (in % of 1376x768) across 4 blocks x 4 cols
  const xCenters = [
    // Block 1
    25.95, 28.89, 31.84, 34.82,
    // Block 2
    39.54, 42.45, 45.43, 48.37,
    // Block 3
    53.06, 56.04, 59.02, 61.96,
    // Block 4
    66.65, 69.63, 72.57, 75.51,
  ];
  const topY = 47.59;
  const botY = 52.93;
  const ports: VirtualHubPortState[] = [];

  const connectedSeeds: Record<number, Partial<VirtualHubPortState>> = {
    1: { operUp: true, speedMbps: 1000, vlanId: 10, poeActive: true, poeWatts: 8.4, aliasKo: '회의실 IP폰 / PC', aliasEn: 'Meeting Room Phone/PC', macCount: 1, rxMbps: 14.2, txMbps: 6.1, cableLengthM: 22, connectedIp: '192.168.10.21', connectedHost: 'conf-a-pc', connectedVendor: 'Dell Inc.', connectedRttMs: 0.7 },
    2: { operUp: true, speedMbps: 1000, vlanId: 10, aliasKo: '회계팀 워크스테이션', aliasEn: 'Finance Workstation', macCount: 1, rxMbps: 32.8, txMbps: 18.4, cableLengthM: 31, connectedIp: '192.168.10.24', connectedHost: 'fin-ws-04', connectedVendor: 'Lenovo', connectedRttMs: 0.9 },
    4: { operUp: true, speedMbps: 1000, vlanId: 20, poeActive: true, poeWatts: 13.6, aliasKo: '무선 AP #1 (3층)', aliasEn: 'Wi-Fi AP #1 (3F)', macCount: 7, isTrunk: true, rxMbps: 84.5, txMbps: 61.2, cableLengthM: 44, connectedIp: '192.168.20.11', connectedHost: 'ap-3f-east', connectedVendor: 'Ubiquiti', connectedRttMs: 1.1, lldpNeighbor: 'U6-Pro-3F' },
    5: { operUp: true, speedMbps: 100, duplex: 'full', vlanId: 10, aliasKo: '더미허브 의심 (구형 100M)', aliasEn: 'Dummy Hub Suspect (100M)', macCount: 4, isDummyHubSuspect: true, inErrors: 14, outErrors: 2, rxMbps: 41.3, txMbps: 27.6, cableLengthM: 58, connectedIp: '192.168.10.42', connectedHost: 'lab-sub-pc', connectedVendor: 'Realtek / ipTIME Hub', connectedRttMs: 2.8 },
    7: { operUp: true, speedMbps: 1000, vlanId: 10, aliasKo: '네트워크 복합기', aliasEn: 'Office MFP Printer', macCount: 1, rxMbps: 1.8, txMbps: 0.6, cableLengthM: 18, connectedIp: '192.168.10.50', connectedHost: 'mfp-3f', connectedVendor: 'HP Inc.', connectedRttMs: 1.0 },
    10: { operUp: true, speedMbps: 1000, vlanId: 30, poeActive: true, poeWatts: 9.2, aliasKo: '복도 CCTV 카메라', aliasEn: 'Hallway IP Camera', macCount: 1, rxMbps: 11.4, txMbps: 0.3, cableLengthM: 63, connectedIp: '192.168.30.14', connectedHost: 'cam-3f-02', connectedVendor: 'Hanwha Vision', connectedRttMs: 1.2 },
    13: { operUp: true, speedMbps: 1000, vlanId: 10, aliasKo: '개발팀 MAC Studio', aliasEn: 'Dev Mac Studio', macCount: 1, rxMbps: 56.1, txMbps: 42.7, cableLengthM: 14, connectedIp: '192.168.10.88', connectedHost: 'dev-mac-01', connectedVendor: 'Apple Inc.', connectedRttMs: 0.6 },
    14: { operUp: true, speedMbps: 1000, vlanId: 10, aliasKo: '내 관리 PC', aliasEn: 'Local Admin PC', macCount: 1, rxMbps: 19.5, txMbps: 9.8, cableLengthM: 11, connectedIp: '192.168.10.100', connectedHost: 'admin-console', connectedVendor: 'Intel NIC', connectedRttMs: 0.5 },
    18: { operUp: true, speedMbps: 1000, vlanId: 40, aliasKo: '파일 서버 NAS #1', aliasEn: 'Storage NAS #1', macCount: 1, rxMbps: 215.4, txMbps: 188.2, cableLengthM: 7, connectedIp: '192.168.40.10', connectedHost: 'nas-vault-01', connectedVendor: 'Synology', connectedRttMs: 0.5 },
    21: { operUp: true, speedMbps: 100, duplex: 'half', vlanId: 10, aliasKo: '케이블 불량/에러 포트', aliasEn: 'Degraded Cable Port', macCount: 1, inErrors: 42, outErrors: 9, rxMbps: 4.5, txMbps: 1.9, cableLengthM: 94, connectedIp: '192.168.10.77', connectedHost: 'lobby-kiosk', connectedVendor: 'ASUS', connectedRttMs: 4.6 },
    25: { operUp: true, speedMbps: 1000, vlanId: 20, poeActive: true, poeWatts: 15.1, aliasKo: '무선 AP #2 (서편)', aliasEn: 'Wi-Fi AP #2 (West)', macCount: 5, isTrunk: true, rxMbps: 67.3, txMbps: 49.0, cableLengthM: 49, connectedIp: '192.168.20.12', connectedHost: 'ap-3f-west', connectedVendor: 'Ubiquiti', connectedRttMs: 1.3, lldpNeighbor: 'U6-Pro-3W' },
    30: { operUp: true, speedMbps: 1000, vlanId: 10, aliasKo: '출입통제 컨트롤러', aliasEn: 'Access Controller', macCount: 1, rxMbps: 0.8, txMbps: 0.4, cableLengthM: 28, connectedIp: '192.168.10.91', connectedHost: 'acs-door-01', connectedVendor: 'Suprema', connectedRttMs: 0.9 },
  };

  for (let col = 0; col < 16; col++) {
    // Top row: odd ports 1,3,5..31
    const oddIdx = col * 2 + 1;
    const oddSeed = connectedSeeds[oddIdx] || {};
    ports.push({
      index: oddIdx,
      name: `Gi1/0/${oddIdx}`,
      shortLabel: String(oddIdx),
      kind: 'rj45',
      overlay: { cx: xCenters[col], cy: topY, w: 2.5, h: 3.55 },
      adminUp: true,
      operUp: false,
      speedMbps: 0,
      duplex: 'auto',
      vlanId: 10,
      macCount: 0,
      inErrors: 0,
      outErrors: 0,
      rxMbps: 0,
      txMbps: 0,
      ...oddSeed,
    });

    // Bottom row: even ports 2,4,6..32
    const evenIdx = col * 2 + 2;
    const evenSeed = connectedSeeds[evenIdx] || {};
    ports.push({
      index: evenIdx,
      name: `Gi1/0/${evenIdx}`,
      shortLabel: String(evenIdx),
      kind: 'rj45',
      overlay: { cx: xCenters[col], cy: botY, w: 2.5, h: 3.55 },
      adminUp: true,
      operUp: false,
      speedMbps: 0,
      duplex: 'auto',
      vlanId: 10,
      macCount: 0,
      inErrors: 0,
      outErrors: 0,
      rxMbps: 0,
      txMbps: 0,
      ...evenSeed,
    });
  }

  // 4 SFP+ 10G fiber uplink ports (2x2)
  const sfpSpecs: Array<{ idx: number; cx: number; cy: number; seed: Partial<VirtualHubPortState> }> = [
    {
      idx: 33,
      cx: 81.69,
      cy: 47.14,
      seed: {
        operUp: true,
        speedMbps: 10000,
        duplex: 'full',
        vlanId: 1,
        isUplink: true,
        isTrunk: true,
        aliasKo: '코어 스위치 업링크 (Active)',
        aliasEn: 'Core Switch Uplink (Active)',
        macCount: 48,
        rxMbps: 1420.5,
        txMbps: 1185.2,
        cableLengthM: 120,
        connectedIp: '192.168.10.1',
        connectedHost: 'core-l3-01',
        connectedVendor: 'Cisco Catalyst',
        connectedRttMs: 0.4,
        lldpNeighbor: 'CORE-L3-01 · Te1/1/1',
      },
    },
    {
      idx: 34,
      cx: 81.69,
      cy: 53.19,
      seed: {
        operUp: true,
        speedMbps: 10000,
        duplex: 'full',
        vlanId: 1,
        isUplink: true,
        isTrunk: true,
        aliasKo: 'LACP 백업 업링크',
        aliasEn: 'LACP Standby Uplink',
        macCount: 4,
        rxMbps: 120.4,
        txMbps: 95.1,
        cableLengthM: 122,
        connectedIp: '192.168.10.2',
        connectedHost: 'core-l3-02',
        connectedVendor: 'Cisco Catalyst',
        connectedRttMs: 0.4,
        lldpNeighbor: 'CORE-L3-02 · Te1/1/2',
      },
    },
    {
      idx: 35,
      cx: 86.56,
      cy: 47.14,
      seed: {
        operUp: false,
        speedMbps: 0,
        isUplink: true,
        aliasKo: '여유 광 슬롯 (10G SFP+)',
        aliasEn: 'Spare 10G SFP+ Slot',
      },
    },
    {
      idx: 36,
      cx: 86.56,
      cy: 53.19,
      seed: {
        operUp: false,
        speedMbps: 0,
        isUplink: true,
        aliasKo: '여유 광 슬롯 (10G SFP+)',
        aliasEn: 'Spare 10G SFP+ Slot',
      },
    },
  ];

  sfpSpecs.forEach((s, i) => {
    ports.push({
      index: s.idx,
      name: `Te1/1/${i + 1}`,
      shortLabel: `S${i + 1}`,
      kind: 'sfp_plus',
      overlay: { cx: s.cx, cy: s.cy, w: 2.35, h: 2.95 },
      adminUp: true,
      operUp: false,
      speedMbps: 0,
      duplex: 'full',
      vlanId: 1,
      macCount: 0,
      inErrors: 0,
      outErrors: 0,
      rxMbps: 0,
      txMbps: 0,
      ...s.seed,
    });
  });

  return ports.sort((a, b) => a.index - b.index);
}

function buildUnmanaged8Ports(): VirtualHubPortState[] {
  const xCenters = [19.8, 28.53, 37.25, 45.97, 54.76, 63.52, 72.31, 81.18];
  const cy = 52.0;
  const seeds: Record<number, Partial<VirtualHubPortState>> = {
    1: { operUp: true, speedMbps: 1000, isUplink: true, aliasKo: '상위 스위치 연결 (업링크)', aliasEn: 'Upstream Switch Link', macCount: 1, rxMbps: 58.2, txMbps: 44.1, connectedIp: '192.168.10.1', connectedHost: 'main-gw', connectedVendor: 'Cisco / Gateway', connectedRttMs: 0.7 },
    2: { operUp: true, speedMbps: 1000, aliasKo: '개발자 노트북 #1', aliasEn: 'Dev Laptop #1', macCount: 1, rxMbps: 24.5, txMbps: 12.1, connectedIp: '192.168.10.131', connectedHost: 'dev-book-01', connectedVendor: 'Apple Inc.', connectedRttMs: 0.9 },
    3: { operUp: true, speedMbps: 100, duplex: 'full', aliasKo: '구형 100M 라벨 프린터', aliasEn: 'Legacy 100M Printer', macCount: 1, rxMbps: 1.2, txMbps: 0.5, connectedIp: '192.168.10.135', connectedHost: 'label-printer', connectedVendor: 'Zebra', connectedRttMs: 1.6 },
    4: { operUp: true, speedMbps: 1000, aliasKo: '테스트 PC (LED 확인 대상)', aliasEn: 'Test PC (LED Target)', macCount: 1, rxMbps: 16.4, txMbps: 8.7, connectedIp: '192.168.10.138', connectedHost: 'bench-pc-04', connectedVendor: 'Realtek NIC', connectedRttMs: 1.1 },
    6: { operUp: true, speedMbps: 100, duplex: 'half', isDummyHubSuspect: true, inErrors: 7, aliasKo: '하단 5포트 더미허브 직렬 연결', aliasEn: 'Daisy-chained 5P Dummy Hub', macCount: 3, rxMbps: 19.8, txMbps: 11.3, connectedIp: '192.168.10.144', connectedHost: 'corner-hub-host', connectedVendor: 'ipTIME Hub (Dummy)', connectedRttMs: 2.9 },
  };
  return xCenters.map((cx, i) => {
    const idx = i + 1;
    return {
      index: idx,
      name: `Port ${idx}`,
      shortLabel: `P${idx}`,
      kind: 'rj45',
      overlay: { cx, cy, w: 6.75, h: 11.0 },
      adminUp: true,
      operUp: false,
      speedMbps: 0,
      duplex: 'auto',
      macCount: 0,
      inErrors: 0,
      outErrors: 0,
      rxMbps: 0,
      txMbps: 0,
      ...(seeds[idx] || {}),
    };
  });
}

function buildIndustrial8Ports(): VirtualHubPortState[] {
  const xCenters = [33.72, 39.21, 44.7, 50.22, 56.11, 61.59, 67.04, 72.57];
  const rjY = 49.6;
  const seeds: Record<number, Partial<VirtualHubPortState>> = {
    1: { operUp: true, speedMbps: 1000, vlanId: 100, aliasKo: 'PLC 제어기 #1', aliasEn: 'PLC Controller #1', macCount: 1, rxMbps: 8.4, txMbps: 7.9, cableLengthM: 15, connectedIp: '10.10.1.11', connectedHost: 'plc-line-a', connectedVendor: 'Siemens SIMATIC', connectedRttMs: 0.6 },
    2: { operUp: true, speedMbps: 100, duplex: 'full', vlanId: 100, aliasKo: 'HMI 터치패널', aliasEn: 'HMI Touch Panel', macCount: 1, rxMbps: 4.1, txMbps: 3.3, cableLengthM: 12, connectedIp: '10.10.1.12', connectedHost: 'hmi-panel-a', connectedVendor: 'Moxa / Panel', connectedRttMs: 0.8 },
    4: { operUp: true, speedMbps: 1000, vlanId: 200, poeActive: true, poeWatts: 18.0, aliasKo: '비전 검사 카메라', aliasEn: 'Vision Inspection Cam', macCount: 1, rxMbps: 142.3, txMbps: 4.2, cableLengthM: 28, connectedIp: '10.10.2.21', connectedHost: 'vision-cam-01', connectedVendor: 'Basler', connectedRttMs: 0.9 },
    6: { operUp: true, speedMbps: 1000, vlanId: 100, aliasKo: '로봇 암 컨트롤러', aliasEn: 'Robot Arm Controller', macCount: 1, rxMbps: 22.0, txMbps: 19.6, cableLengthM: 34, connectedIp: '10.10.1.33', connectedHost: 'robot-ctrl-01', connectedVendor: 'FANUC', connectedRttMs: 0.7 },
    7: { operUp: true, speedMbps: 100, duplex: 'full', vlanId: 100, inErrors: 19, outErrors: 1, aliasKo: '진동 노이즈 주의 포트', aliasEn: 'EMI Noise Warning Port', macCount: 1, rxMbps: 3.2, txMbps: 1.5, cableLengthM: 76, connectedIp: '10.10.1.45', connectedHost: 'sensor-gw-04', connectedVendor: 'Phoenix Contact', connectedRttMs: 3.4 },
  };

  const ports: VirtualHubPortState[] = xCenters.map((cx, i) => {
    const idx = i + 1;
    return {
      index: idx,
      name: `Eth1/${idx}`,
      shortLabel: String(idx),
      kind: 'rj45',
      overlay: { cx, cy: rjY, w: 4.15, h: 6.5 },
      adminUp: true,
      operUp: false,
      speedMbps: 0,
      duplex: 'auto',
      vlanId: 100,
      macCount: 0,
      inErrors: 0,
      outErrors: 0,
      rxMbps: 0,
      txMbps: 0,
      ...(seeds[idx] || {}),
    };
  });

  ports.push(
    {
      index: 9,
      name: 'SFP1',
      shortLabel: 'SFP1',
      kind: 'sfp',
      overlay: { cx: 81.07, cy: 53.05, w: 3.4, h: 13.4 },
      adminUp: true,
      operUp: true,
      speedMbps: 1000,
      duplex: 'full',
      vlanId: 1,
      isUplink: true,
      isTrunk: true,
      aliasKo: 'MRP 링 업링크 (동측)',
      aliasEn: 'MRP Ring Uplink (East)',
      macCount: 24,
      inErrors: 0,
      outErrors: 0,
      rxMbps: 240.8,
      txMbps: 195.4,
      cableLengthM: 320,
      connectedIp: '10.10.0.1',
      connectedHost: 'plant-core-sw',
      connectedVendor: 'Hirschmann HiOS',
      connectedRttMs: 0.5,
      lldpNeighbor: 'PLANT-CORE · SFP1',
    },
    {
      index: 10,
      name: 'SFP2',
      shortLabel: 'SFP2',
      kind: 'sfp',
      overlay: { cx: 86.81, cy: 53.05, w: 3.4, h: 13.4 },
      adminUp: true,
      operUp: true,
      speedMbps: 1000,
      duplex: 'full',
      vlanId: 1,
      isUplink: true,
      isTrunk: true,
      aliasKo: 'MRP 링 백업 (서측)',
      aliasEn: 'MRP Ring Standby (West)',
      macCount: 2,
      inErrors: 0,
      outErrors: 0,
      rxMbps: 18.2,
      txMbps: 14.0,
      cableLengthM: 345,
      connectedIp: '10.10.0.2',
      connectedHost: 'plant-sw-west',
      connectedVendor: 'Hirschmann HiOS',
      connectedRttMs: 0.6,
      lldpNeighbor: 'PLANT-SW-W · SFP2',
    }
  );
  return ports;
}

export function createInitialVirtualHubModels(): VirtualHubDeviceSpec[] {
  return [
    {
      id: 'managed-32p',
      managed: true,
      categoryKo: '관리형 L2+ 랙마운트',
      categoryEn: 'Managed L2+ Rackmount',
      nameKo: '가상 관리형 32P+4SFP+ 스위치',
      nameEn: 'Virtual Managed 32P+4SFP+ Switch',
      vendorName: 'Cisco Systems (Virtual Lab)',
      vendorPen: 9,
      modelCode: 'VSW-32G4X-POE',
      firmware: 'IOS-XE 17.9.4 (Sim)',
      serialNumber: 'VLAB-24G-9042A',
      mgmtIp: '192.168.10.2',
      baseMac: '00:1A:2B:3C:40:02',
      uptimeTextKo: '42일 11시간 08분',
      uptimeTextEn: '42d 11h 08m',
      cpuPercent: 18,
      memPercent: 41,
      tempC: 37,
      poeBudgetWatts: 370,
      snmpVersion: 'SNMP v3 (authPriv)',
      tdrCapable: true,
      vlanCapable: true,
      lldpCapable: true,
      cropTopPct: 16.5,
      cropBottomPct: 16.5,
      powerLed: { cx: 10.2, cy: 53.9 },
      descriptionKo: 'SNMP·VLAN·LLDP·PoE+·TDR 케이블 길이 실측을 지원하는 엔터프라이즈 1U 가상 스위치입니다. 5번 포트의 더미허브 의심(다중 MAC)과 21번 포트의 케이블 오류를 바로 테스트할 수 있습니다.',
      descriptionEn: 'Enterprise 1U virtual switch supporting SNMP, VLAN, LLDP, PoE+, and TDR cable testing. Includes a simulated dummy-hub port (#5) and degraded cable (#21).',
      ports: buildManaged32Ports(),
    },
    {
      id: 'unmanaged-8p',
      managed: false,
      categoryKo: '비관리형 데스크톱 허브',
      categoryEn: 'Unmanaged Desktop Hub',
      nameKo: '가상 비관리형 8P 더미 허브',
      nameEn: 'Virtual Unmanaged 8P Dummy Hub',
      vendorName: 'Generic Unmanaged (EFM / TP-Link급)',
      modelCode: 'DHUB-8G-MINI',
      firmware: 'None (Hardware ASIC)',
      serialNumber: 'N/A (No Mgmt)',
      baseMac: 'N/A (Transparent L2)',
      uptimeTextKo: '알 수 없음 (SNMP 미지원)',
      uptimeTextEn: 'Unknown (No SNMP)',
      tempC: 33,
      tdrCapable: false,
      vlanCapable: false,
      lldpCapable: false,
      cropTopPct: 11.0,
      cropBottomPct: 11.0,
      powerLed: { cx: 12.68, cy: 53.9 },
      descriptionKo: 'IP·SNMP·웹 관리가 전혀 없는 소형 비관리형 스위칭 허브입니다. 원격 TDR이 불가하므로 현장 작업자가 UDP 펄스 점멸 리듬(`2연타`/`SOS`)으로 실제 RJ45 포트를 육안 확인해야 합니다.',
      descriptionEn: 'Zero-config unmanaged switching hub with no IP, SNMP, or TDR. Field techs rely on rhythmic UDP packet LED blink patterns (Double-Blink / SOS) to spot the physical port.',
      ports: buildUnmanaged8Ports(),
    },
    {
      id: 'industrial-8p',
      managed: true,
      categoryKo: '산업용 관리형 스위치',
      categoryEn: 'Industrial Managed Switch',
      nameKo: '가상 산업용 8P+2SFP 스위치',
      nameEn: 'Virtual Industrial 8P+2SFP Switch',
      vendorName: 'Hirschmann / Belden (Virtual Lab)',
      vendorPen: 248,
      modelCode: 'INDU-8G2F-DIN',
      firmware: 'HiOS 9.4 (Sim)',
      serialNumber: 'IND-8P-7710C',
      mgmtIp: '10.10.0.12',
      baseMac: '00:80:63:51:08:12',
      uptimeTextKo: '128일 04시간 22분',
      uptimeTextEn: '128d 04h 22m',
      cpuPercent: 14,
      memPercent: 34,
      tempC: 48,
      poeBudgetWatts: 120,
      snmpVersion: 'SNMP v3 / PROFINET',
      tdrCapable: true,
      vlanCapable: true,
      lldpCapable: true,
      cropTopPct: 5.5,
      cropBottomPct: 5.5,
      powerLed: { cx: 26.5, cy: 49.0 },
      descriptionKo: '이중 전원(PWR1/PWR2), 광대역 온도(-40~75°C), MRP 링(SFP1/SFP2)을 갖춘 공장/설비용 산업용 관리형 스위치입니다.',
      descriptionEn: 'Rugged DIN-rail industrial managed switch featuring dual power inputs, wide-temp telemetry, and MRP fiber ring uplinks (SFP1/SFP2).',
      ports: buildIndustrial8Ports(),
    },
  ];
}
