import type { ScanResult, SnmpL2MappingResult } from '../types';
import type { SnmpLinkFlapEvent, SnmpMacMoveEvent, SnmpPortErrorRate } from './snmpTrafficMonitor';
import { getPortTrafficRateKey } from './snmpPollScheduler';
import { isHostQuarantined, type QuarantineMap } from './incidentResponseService';

export type SecurityGrade = 'A' | 'B' | 'C' | 'D' | 'F';

export const HIGH_RISK_PORTS = new Set<number>([21, 23, 445, 3389, 5900, 6379]);

export interface SecurityScoreBreakdownItem {
  id: 'ports' | 'conflicts' | 'anomalies' | 'crc_poe' | 'quarantine';
  labelKo: string;
  labelEn: string;
  deduction: number;
  count: number;
  severity: 'ok' | 'warn' | 'critical';
}

export interface SecurityHighRiskHost {
  ip: string;
  name: string;
  riskPorts: number[];
  isConflict: boolean;
  quarantined: boolean;
  nodeScore: number;
}

export interface NetworkSecurityScoreResult {
  score: number;
  grade: SecurityGrade;
  breakdown: SecurityScoreBreakdownItem[];
  highRiskHosts: SecurityHighRiskHost[];
  scoreByIp: Record<string, { score: number; grade: SecurityGrade; riskPorts: number[]; quarantined: boolean }>;
  quarantinedCount: number;
  remediationTipsKo: string[];
  remediationTipsEn: string[];
}

export function gradeFromSecurityScore(score: number): SecurityGrade {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 65) return 'C';
  if (score >= 50) return 'D';
  return 'F';
}

export function computeNetworkSecurityScore(params: {
  results?: Record<string, ScanResult>;
  conflicts?: Array<{ ip?: string }>;
  snmpL2Map?: SnmpL2MappingResult | null;
  portErrorRates?: Record<string, SnmpPortErrorRate>;
  linkFlapLogs?: SnmpLinkFlapEvent[];
  macMoveLogs?: SnmpMacMoveEvent[];
  quarantineMap?: QuarantineMap;
}): NetworkSecurityScoreResult {
  const {
    results = {},
    conflicts = [],
    snmpL2Map,
    portErrorRates = {},
    linkFlapLogs = [],
    macMoveLogs = [],
    quarantineMap = {},
  } = params;

  const scoreByIp: NetworkSecurityScoreResult['scoreByIp'] = {};
  const highRiskHosts: SecurityHighRiskHost[] = [];

  let activePortDeduction = 0;
  let highRiskHostCount = 0;
  const conflictIps = new Set<string>();
  for (const c of conflicts) {
    if (c?.ip) conflictIps.add(c.ip);
  }

  for (const [ip, item] of Object.entries(results)) {
    if (!item || item.status !== 'active') continue;
    const openPorts = Array.isArray(item.device?.openPorts) ? item.device!.openPorts! : [];
    const riskPorts = openPorts.filter((p) => HIGH_RISK_PORTS.has(p));
    const isConflict = Boolean(item.isConflict || item.device?.isConflict || conflictIps.has(ip));
    if (isConflict) conflictIps.add(ip);

    const quarantined = isHostQuarantined(quarantineMap, ip);
    const nodeDeduction = riskPorts.length * 8 + (isConflict ? 18 : 0);
    const nodeScore = Math.max(0, Math.min(100, 100 - nodeDeduction));
    scoreByIp[ip] = {
      score: nodeScore,
      grade: gradeFromSecurityScore(nodeScore),
      riskPorts,
      quarantined,
    };

    if (riskPorts.length > 0 || isConflict) {
      highRiskHostCount += riskPorts.length > 0 ? 1 : 0;
      const perHostPen = Math.min(14, riskPorts.length * 4);
      activePortDeduction += perHostPen;
      highRiskHosts.push({
        ip,
        name:
          item.device?.customNickname ||
          item.device?.hostname ||
          item.device?.vendor ||
          ip,
        riskPorts,
        isConflict,
        quarantined,
        nodeScore,
      });
    }
  }

  const portPenalty = Math.min(35, activePortDeduction);
  const conflictCount = conflictIps.size;
  const conflictPenalty = Math.min(25, conflictCount * 10);

  // Anomalies (link flap & MAC move)
  let flapPenalty = 0;
  let macMovePenalty = 0;
  let criticalFlapCount = 0;
  let macMoveCount = 0;
  for (const ev of linkFlapLogs.slice(0, 40)) {
    const pts = ev.level === 'critical' ? 5 : 2;
    flapPenalty += pts;
    if (ev.level === 'critical') criticalFlapCount++;
  }
  for (const ev of macMoveLogs.slice(0, 40)) {
    const pts = ev.level === 'critical' ? 6 : 3;
    macMovePenalty += pts;
    macMoveCount++;
  }
  const anomalyPenalty = Math.min(25, flapPenalty + macMovePenalty);

  // CRC/FCS bursts & PoE faults across switches
  let crcPenalty = 0;
  let poeFaultCount = 0;
  let crcBurstCount = 0;
  const switchHealthDeduction = new Map<string, number>();

  for (const sw of snmpL2Map?.switches || []) {
    if (!sw?.switchIp) continue;
    let swDeduct = 0;
    for (const port of sw.ports || []) {
      const rateKey = getPortTrafficRateKey(sw.switchIp, port.ifIndex);
      const errRate = portErrorRates[rateKey];
      if (port.poeStatus === 'fault') {
        poeFaultCount++;
        const pts = 5;
        crcPenalty += pts;
        swDeduct += pts;
      }
      if (errRate && !errRate.counterReset && errRate.level !== 'normal') {
        crcBurstCount++;
        const pts = errRate.level === 'critical' ? 6 : 3;
        crcPenalty += pts;
        swDeduct += pts;
      }
    }
    switchHealthDeduction.set(sw.switchIp, swDeduct);
    const existingHost = scoreByIp[sw.switchIp];
    const nextNodeScore = Math.max(0, Math.min(100, (existingHost?.score ?? 100) - swDeduct));
    scoreByIp[sw.switchIp] = {
      score: nextNodeScore,
      grade: gradeFromSecurityScore(nextNodeScore),
      riskPorts: existingHost?.riskPorts ?? [],
      quarantined: existingHost?.quarantined ?? isHostQuarantined(quarantineMap, sw.switchIp),
    };
  }
  const crcPoePenalty = Math.min(20, crcPenalty);

  const quarantinedCount = Object.keys(quarantineMap).length;
  const rawScore = 100 - portPenalty - conflictPenalty - anomalyPenalty - crcPoePenalty;
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  const grade = gradeFromSecurityScore(score);

  highRiskHosts.sort((a, b) => a.nodeScore - b.nodeScore || b.riskPorts.length - a.riskPorts.length);

  const breakdown: SecurityScoreBreakdownItem[] = [
    {
      id: 'ports',
      labelKo: '고위험 포트',
      labelEn: 'High-Risk Ports',
      deduction: portPenalty,
      count: highRiskHostCount,
      severity: portPenalty >= 18 ? 'critical' : portPenalty > 0 ? 'warn' : 'ok',
    },
    {
      id: 'conflicts',
      labelKo: 'IP/MAC 충돌',
      labelEn: 'IP/MAC Conflicts',
      deduction: conflictPenalty,
      count: conflictCount,
      severity: conflictPenalty >= 10 ? 'critical' : conflictPenalty > 0 ? 'warn' : 'ok',
    },
    {
      id: 'anomalies',
      labelKo: '플랩·MAC 이동',
      labelEn: 'Flap / MAC Move',
      deduction: anomalyPenalty,
      count: linkFlapLogs.length + macMoveLogs.length,
      severity: anomalyPenalty >= 12 ? 'critical' : anomalyPenalty > 0 ? 'warn' : 'ok',
    },
    {
      id: 'crc_poe',
      labelKo: 'CRC·PoE 장애',
      labelEn: 'CRC / PoE Fault',
      deduction: crcPoePenalty,
      count: crcBurstCount + poeFaultCount,
      severity: crcPoePenalty >= 10 ? 'critical' : crcPoePenalty > 0 ? 'warn' : 'ok',
    },
    {
      id: 'quarantine',
      labelKo: '감시 태그',
      labelEn: 'Watch Tags',
      deduction: 0,
      count: quarantinedCount,
      severity: 'ok',
    },
  ];

  const remediationTipsKo: string[] = [];
  const remediationTipsEn: string[] = [];

  if (highRiskHostCount > 0) {
    remediationTipsKo.push(`고위험 포트(445/3389/23/21 등)가 열린 ${highRiskHostCount}대 호스트를 자동 재점검하세요.`);
    remediationTipsEn.push(`Recheck ${highRiskHostCount} host(s) exposing high-risk ports (445/3389/23/21, etc.).`);
  }
  if (conflictCount > 0) {
    remediationTipsKo.push(`IP/MAC 충돌 ${conflictCount}건을 해소하고 중복 장비를 감시 태그로 표시하세요.`);
    remediationTipsEn.push(`Resolve ${conflictCount} IP/MAC conflict(s) and mark suspicious endpoints with watch tags.`);
  }
  if (criticalFlapCount > 0 || macMoveCount > 0) {
    remediationTipsKo.push(`링크 플랩·MAC 이동 이상 징후의 패치 케이블과 루프 여부를 즉시 재진단하세요.`);
    remediationTipsEn.push(`Re-diagnose uplink cabling and loop conditions for detected link flaps/MAC moves.`);
  }
  if (crcBurstCount > 0 || poeFaultCount > 0) {
    remediationTipsKo.push(`CRC 오류 급증(${crcBurstCount}) 및 PoE 장애(${poeFaultCount}) 포트의 광모듈·전원을 점검하세요.`);
    remediationTipsEn.push(`Inspect transceivers/power for ${crcBurstCount} CRC burst and ${poeFaultCount} PoE fault port(s).`);
  }
  if (remediationTipsKo.length === 0) {
    remediationTipsKo.push('현재 개방 포트·이벤트 기반 참고 노출 지표가 양호합니다 (CVE/인증 미검사).');
    remediationTipsEn.push('Reference exposure indicators look healthy (CVE/auth not scanned).');
  }

  return {
    score,
    grade,
    breakdown,
    highRiskHosts,
    scoreByIp,
    quarantinedCount,
    remediationTipsKo,
    remediationTipsEn,
  };
}
