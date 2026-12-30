import type { SnmpL2MappingResult, SnmpL2SwitchSummary } from '../types';

export type SwitchHealthSeverity = 'critical' | 'warn';
export type SwitchHealthKind =
  | 'port_errors'
  | 'port_discards'
  | 'fcs_errors'
  | 'alignment_errors'
  | 'late_collisions'
  | 'half_duplex'
  | 'legacy_100m'
  | 'poe_fault'
  | 'optical_low_rx'
  | 'tdr_fault';

export interface SwitchHealthAnomaly {
  switchIp: string;
  switchName: string;
  portName: string;
  kind: SwitchHealthKind;
  severity: SwitchHealthSeverity;
  metricValue: string;
  messageKo: string;
  messageEn: string;
}

export interface SingleSwitchHealthSummary {
  switchIp: string;
  switchName: string;
  totalPoeWatts: number;
  poeDeliveringPorts: number;
  poeFaultPorts: number;
  errorPorts: number;
  halfDuplexPorts: number;
  legacySpeedPorts: number;
  opticalPorts: number;
  tdrPorts: number;
  fcsErrorPorts: number;
  lateCollisionPorts: number;
  status: 'healthy' | 'warn' | 'critical';
  anomalies: SwitchHealthAnomaly[];
}

export interface SwitchHealthReport {
  switches: SingleSwitchHealthSummary[];
  totalPoeWatts: number;
  totalPoePorts: number;
  totalErrorPorts: number;
  totalHalfDuplexPorts: number;
  totalOpticalLowRx: number;
  totalTdrFaults: number;
  totalFcsErrorPorts: number;
  totalLateCollisionPorts: number;
  anomalies: SwitchHealthAnomaly[];
}

export function analyzeSingleSwitchHealth(sw: SnmpL2SwitchSummary): SingleSwitchHealthSummary {
  const switchName = sw.sysName || sw.switchIp;
  const anomalies: SwitchHealthAnomaly[] = [];
  let totalPoeMw = 0;
  let poeDeliveringPorts = 0;
  let poeFaultPorts = 0;
  let errorPorts = 0;
  let halfDuplexPorts = 0;
  let legacySpeedPorts = 0;
  let opticalPorts = 0;
  let tdrPorts = 0;
  let fcsErrorPorts = 0;
  let lateCollisionPorts = 0;

  for (const port of sw.ports || []) {
    const portLabel = port.normalizedPort || port.portName || `if${port.ifIndex}`;
    const isUp = port.operStatus === 'up';

    // PoE summary
    if (port.poeStatus === 'delivering') {
      poeDeliveringPorts++;
    }
    if (typeof port.poePowerMw === 'number' && port.poePowerMw > 0) {
      totalPoeMw += port.poePowerMw;
    }
    if (port.poeStatus === 'fault') {
      poeFaultPorts++;
      anomalies.push({
        switchIp: sw.switchIp,
        switchName,
        portName: portLabel,
        kind: 'poe_fault',
        severity: 'critical',
        metricValue: 'PoE Fault',
        messageKo: 'PoE 전력 공급 오류 감지 (케이블 단락·과부하 확인 필요)',
        messageEn: 'PoE fault detected (inspect cable short or overload)',
      });
    }

    // Packet errors & discards
    const totalErr = (port.inErrors || 0) + (port.outErrors || 0);
    const totalDisc = (port.inDiscards || 0) + (port.outDiscards || 0);
    if (totalErr > 0) {
      errorPorts++;
      anomalies.push({
        switchIp: sw.switchIp,
        switchName,
        portName: portLabel,
        kind: 'port_errors',
        severity: totalErr >= 100 ? 'critical' : 'warn',
        metricValue: `ERR ${totalErr}`,
        messageKo: `포트 송수신 오류 누적 (${port.inErrors || 0} in / ${port.outErrors || 0} out)`,
        messageEn: `Port I/O errors (${port.inErrors || 0} in / ${port.outErrors || 0} out)`,
      });
    } else if (totalDisc >= 50) {
      errorPorts++;
      anomalies.push({
        switchIp: sw.switchIp,
        switchName,
        portName: portLabel,
        kind: 'port_discards',
        severity: totalDisc >= 500 ? 'critical' : 'warn',
        metricValue: `DROP ${totalDisc}`,
        messageKo: `패킷 폐기(Discard) 누적 (${port.inDiscards || 0} in / ${port.outDiscards || 0} out)`,
        messageEn: `Packet discards (${port.inDiscards || 0} in / ${port.outDiscards || 0} out)`,
      });
    }

    // EtherLike-MIB CRC/FCS, alignment errors & late collisions
    const fcsErr = port.fcsErrors || 0;
    const alignErr = port.alignmentErrors || 0;
    const lateColl = port.lateCollisions || 0;
    if (fcsErr > 0) {
      fcsErrorPorts++;
      anomalies.push({
        switchIp: sw.switchIp,
        switchName,
        portName: portLabel,
        kind: 'fcs_errors',
        severity: fcsErr >= 50 ? 'critical' : 'warn',
        metricValue: `FCS ${fcsErr}`,
        messageKo: `FCS/CRC 프레임 손상 감지 (${fcsErr}건 — 케이블 차폐·커넥터·간섭 점검)`,
        messageEn: `FCS/CRC frame errors detected (${fcsErr} — inspect cable shielding or connectors)`,
      });
    }
    if (alignErr > 0) {
      anomalies.push({
        switchIp: sw.switchIp,
        switchName,
        portName: portLabel,
        kind: 'alignment_errors',
        severity: alignErr >= 50 ? 'critical' : 'warn',
        metricValue: `ALIGN ${alignErr}`,
        messageKo: `정렬(Alignment) 오류 감지 (${alignErr}건 — 듀플렉스 불일치·배선 점검)`,
        messageEn: `Alignment errors detected (${alignErr} — check duplex mismatch or cabling)`,
      });
    }
    if (lateColl > 0) {
      lateCollisionPorts++;
      anomalies.push({
        switchIp: sw.switchIp,
        switchName,
        portName: portLabel,
        kind: 'late_collisions',
        severity: 'critical',
        metricValue: `LATE ${lateColl}`,
        messageKo: `지연 충돌(Late Collision) 감지 (${lateColl}건 — 케이블 길이 초과·Half-Duplex 충돌 의심)`,
        messageEn: `Late collisions detected (${lateColl} — suspect cable length limit or half-duplex conflict)`,
      });
    }

    // Half-Duplex mismatch & legacy 10/100Mbps
    if (isUp && port.duplex === 'half') {
      halfDuplexPorts++;
      anomalies.push({
        switchIp: sw.switchIp,
        switchName,
        portName: portLabel,
        kind: 'half_duplex',
        severity: 'critical',
        metricValue: 'Half-Duplex',
        messageKo: 'Half-Duplex 링크 감지 (협상 불일치·케이블/더미 허브 의심)',
        messageEn: 'Half-duplex link (negotiation mismatch or legacy hub suspected)',
      });
    } else if (isUp && port.speedMbps > 0 && port.speedMbps <= 100 && !port.isLagMember) {
      legacySpeedPorts++;
      if (port.isUplink || port.speedMbps <= 10) {
        anomalies.push({
          switchIp: sw.switchIp,
          switchName,
          portName: portLabel,
          kind: 'legacy_100m',
          severity: 'warn',
          metricValue: `${port.speedMbps} Mbps`,
          messageKo: `저속 링크(${port.speedMbps}Mbps) 동작 중 (케이블 핀 불량·구형 장비 확인)`,
          messageEn: `Low-speed link (${port.speedMbps}Mbps — check cable pairs or legacy hardware)`,
        });
      }
    }

    // Optical DDM (ENTITY-SENSOR-MIB)
    if (typeof port.opticalRxDbm === 'number' || typeof port.opticalTxDbm === 'number') {
      opticalPorts++;
      if (typeof port.opticalRxDbm === 'number' && port.opticalRxDbm < -18) {
        anomalies.push({
          switchIp: sw.switchIp,
          switchName,
          portName: portLabel,
          kind: 'optical_low_rx',
          severity: port.opticalRxDbm < -24 ? 'critical' : 'warn',
          metricValue: `Rx ${port.opticalRxDbm.toFixed(1)} dBm`,
          messageKo: `광 수신 파워 저하 (${port.opticalRxDbm.toFixed(1)} dBm — 단면 오염·벤딩 점검)`,
          messageEn: `Low optical Rx power (${port.opticalRxDbm.toFixed(1)} dBm — clean/inspect fiber)`,
        });
      }
    }

    // Cached read-only Cisco TDR
    if (port.tdrStatus) {
      tdrPorts++;
      if (
        port.tdrStatus === 'open' ||
        port.tdrStatus === 'short' ||
        port.tdrStatus === 'broken' ||
        port.tdrStatus === 'impedance_mismatch'
      ) {
        const lenStr = port.tdrLengthMeters ? ` @ ${port.tdrLengthMeters}m` : '';
        anomalies.push({
          switchIp: sw.switchIp,
          switchName,
          portName: portLabel,
          kind: 'tdr_fault',
          severity: 'critical',
          metricValue: `TDR ${port.tdrStatus}${lenStr}`,
          messageKo: `스위치 캐시 TDR 결함 (${port.tdrStatus}${lenStr})`,
          messageEn: `Cached switch TDR fault (${port.tdrStatus}${lenStr})`,
        });
      }
    }
  }

  anomalies.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'critical' ? -1 : 1));
  const status: 'healthy' | 'warn' | 'critical' = anomalies.some((a) => a.severity === 'critical')
    ? 'critical'
    : anomalies.length > 0
    ? 'warn'
    : 'healthy';

  return {
    switchIp: sw.switchIp,
    switchName,
    totalPoeWatts: Math.round((totalPoeMw / 1000) * 10) / 10,
    poeDeliveringPorts,
    poeFaultPorts,
    errorPorts,
    halfDuplexPorts,
    legacySpeedPorts,
    opticalPorts,
    tdrPorts,
    fcsErrorPorts,
    lateCollisionPorts,
    status,
    anomalies,
  };
}

export function analyzeSwitchHealthReport(snmpL2Map?: SnmpL2MappingResult | null): SwitchHealthReport {
  const switches = (snmpL2Map?.switches || []).map((sw) => analyzeSingleSwitchHealth(sw));
  const anomalies = switches.flatMap((s) => s.anomalies);
  anomalies.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'critical' ? -1 : 1));
  return {
    switches,
    totalPoeWatts: Math.round(switches.reduce((acc, s) => acc + s.totalPoeWatts, 0) * 10) / 10,
    totalPoePorts: switches.reduce((acc, s) => acc + s.poeDeliveringPorts, 0),
    totalErrorPorts: switches.reduce((acc, s) => acc + s.errorPorts, 0),
    totalHalfDuplexPorts: switches.reduce((acc, s) => acc + s.halfDuplexPorts, 0),
    totalOpticalLowRx: anomalies.filter((a) => a.kind === 'optical_low_rx').length,
    totalTdrFaults: anomalies.filter((a) => a.kind === 'tdr_fault').length,
    totalFcsErrorPorts: switches.reduce((acc, s) => acc + s.fcsErrorPorts, 0),
    totalLateCollisionPorts: switches.reduce((acc, s) => acc + s.lateCollisionPorts, 0),
    anomalies,
  };
}
