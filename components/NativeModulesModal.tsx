/**
 * Grid IP Scanner2 - Native Modules Diagnostics & Acceleration Modal
 * Displays real-time status of the 8 specialized native DLL engine modules (12 total binaries) and allows live testing.
 * Copyright (c) 2025-2026 AhBiYout. All rights reserved.
 */

import React, { useState, useEffect } from 'react';
import { 
  X, Cpu, CheckCircle2, AlertCircle, RefreshCw, Zap, Shield, Search, 
  Terminal, Globe, ChevronDown, ChevronUp, ChevronsUpDown, Layers, Activity, Key, Info 
} from 'lucide-react';
import { NativeModulesStatus } from '../types';
import {
  fetchNativeModulesStatus,
  summarizeNpcapStatus,
  fetchDeepDiscovery,
  detectHostOS,
  checkArpSpoofing,
  fetchDeviceFingerprint,
  analyzeNativeTopologyGuard,
  inspectHostPackets,
} from '../services/nativeModulesService';

interface NativeModulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme?: 'dark' | 'gray' | 'white' | 'beige';
  lang?: 'ko' | 'en';
  currentSelectedIp?: string;
  currentSelectedMac?: string;
  onElevateAdmin?: () => void;
  isElevating?: boolean;
}

export const NativeModulesModal: React.FC<NativeModulesModalProps> = ({
  isOpen,
  onClose,
  theme = 'dark',
  lang = 'ko',
  currentSelectedIp = '192.168.0.1',
  currentSelectedMac = '',
  onElevateAdmin,
  isElevating = false,
}) => {
  const isEn = lang === 'en';
  const [status, setStatus] = useState<NativeModulesStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [testIp, setTestIp] = useState(currentSelectedIp);
  const [testMac, setTestMac] = useState(currentSelectedMac);
  const [testOutput, setTestOutput] = useState<string>('');
  const [isTesting, setIsTesting] = useState(false);
  // Collapsible DLL modules state: by default collapsed, users can click to expand
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});

  const loadStatus = async () => {
    setLoading(true);
    const s = await fetchNativeModulesStatus();
    setStatus(s);
    setLoading(false);
  };

  useEffect(() => {
    if (isOpen) {
      loadStatus();
      if (currentSelectedIp) setTestIp(currentSelectedIp);
      if (currentSelectedMac) setTestMac(currentSelectedMac);
    }
  }, [isOpen, currentSelectedIp, currentSelectedMac]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isBeige = theme === 'beige';
  const isWhite = theme === 'white';
  const isLight = isBeige || isWhite;

  const modules = [
    {
      id: 'probe',
      name: 'grid_probe_engine.dll',
      title: isEn ? 'Ultra-Fast Async ICMP & L2 ARP Engine' : '초고속 비동기 ICMP & L2 ARP 엔진',
      active: status?.probeEngine ?? false,
      desc: isEn 
        ? 'Direct Win32 IcmpSendEcho2 kernel queue & Direct SendARP resolves MAC in 0.1ms and detects firewall-blocked nodes.'
        : 'Win32 IcmpSendEcho2 커널 큐 및 Direct SendARP를 통해 방화벽 차단 기기를 100% 탐지하고 0.1ms 속도로 MAC을 해소합니다.',
      features: isEn ? ['IcmpSendEcho2 Async Queue', 'Direct L2 SendARP', 'Sub-millisecond RTT'] : ['IcmpSendEcho2 비동기 큐', 'Direct L2 SendARP', '서브밀리초 RTT'],
      tag: 'Phase 1 Core',
    },
    {
      id: 'port',
      name: 'grid_port_iocp.dll',
      title: isEn ? 'IOCP High-Concurrency Port Scanner' : 'IOCP 기반 고동시성 포트 스캐너',
      active: status?.portIocp ?? false,
      desc: isEn
        ? 'Windows I/O Completion Port thread pool scans thousands of ports in under 0.3s with instant RST packet detection.'
        : 'Windows I/O Completion Port 스레드 풀을 통해 수천 개 포트를 0.3초 내에 동시 검사하고 RST 패킷을 즉각 감지합니다.',
      features: isEn ? ['Win32 IOCP Worker Pool', 'Non-blocking ConnectEx', 'Zero-overhead RST Sensing'] : ['Win32 IOCP 워커 풀', '논블로킹 ConnectEx', 'Zero-overhead RST 감지'],
      tag: 'Phase 3 Infra',
    },
    {
      id: 'discovery',
      name: 'grid_discovery.dll',
      title: isEn ? 'Local Multicast Service Discovery' : '로컬 멀티캐스트 서비스 디스커버리',
      active: status?.discovery ?? false,
      desc: isEn
        ? 'Parses mDNS (5353), SSDP/UPnP (1900), NetBIOS (137), LLMNR (5355) packets to auto-identify IoT devices, TVs, and printers.'
        : 'mDNS (5353), SSDP/UPnP (1900), NetBIOS (137), LLMNR (5355) 패킷을 분석하여 IoT, TV, 프린터의 모델명을 자동 파싱합니다.',
      features: isEn ? ['Apple Bonjour (mDNS)', 'SSDP/UPnP M-SEARCH', 'NetBIOS Node Status'] : ['Apple Bonjour (mDNS)', 'SSDP/UPnP M-SEARCH', 'NetBIOS Node Status'],
      tag: 'Phase 2 Smart',
    },
    {
      id: 'trie',
      name: 'grid_oui_trie.dll',
      title: isEn ? '100k+ IEEE OUI Radix-Trie Indexer' : '10만+ IEEE OUI Radix-Trie 색인',
      active: status?.ouiTrie ?? false,
      desc: isEn
        ? 'In-memory 16-ary Nibble Radix-Trie binary index identifies MAC vendors in under 1 microsecond (<1µs, O(1)).'
        : '16-ary Nibble Radix-Trie 바이너리 인메모리 색인으로 MAC 주소 제조사를 1마이크로초(<1µs, O(1)) 이내에 초고속 검색합니다.',
      features: isEn ? ['16-ary Nibble Trie', '<1µs Zero-Alloc Lookup', 'MA-L/M/S Prefix Support'] : ['16-ary Nibble Trie', '1µs 미만 Zero-Alloc 검색', 'MA-L/M/S 접두사 지원'],
      tag: 'Phase 2 Memory',
    },
    {
      id: 'banner',
      name: 'grid_banner_grabber.dll',
      title: isEn ? 'Deep Protocol Banner & Metadata Extractor' : '심층 프로토콜 배너 및 메타데이터 추출기',
      active: status?.bannerGrabber ?? false,
      desc: isEn
        ? 'Gathers HTTP Server headers, HTML titles, SSH-2.0 banners, RTSP camera streams, and TLS/SSL ServerHello metadata.'
        : 'HTTP Server 헤더, HTML Title, SSH-2.0 식별자, RTSP 카메라 스트림, TLS/SSL ServerHello 메타데이터를 수집합니다.',
      features: isEn ? ['HTTP Server & Title', 'SSH-2.0 Banner Parser', 'RTSP Stream & TLS SNI'] : ['HTTP Server & Title', 'SSH-2.0 배너 파서', 'RTSP 스트림 & TLS SNI'],
      tag: 'Phase 3 Service',
    },
    {
      id: 'pcap',
      name: 'grid_pcap_analyzer.dll',
      title: isEn ? 'Packet Capture, Npcap / Built-in PktMon L2 & Telemetry' : '패킷 캡처 · Npcap / 내장 PktMon L2 · 텔레메트리',
      active: status?.pcapAnalyzer ?? false,
      desc: isEn
        ? 'Combines Npcap raw capture, built-in Windows PktMon L2 kernel tracing (LLDP/CDP/EDP/FDP), Win32 IcmpSendEcho telemetry, and L2 ARP verification.'
        : 'Npcap 고속 캡처와 Windows 내장 커널 PktMon L2(LLDP·CDP·EDP·FDP) 트레이싱, Win32 IcmpSendEcho 텔레메트리 및 L2 ARP 무결성 검증을 통합 수행합니다.',
      features: [
        status?.npcapLoaded
          ? `Npcap ${status.npcapDriverVersion ? `v${status.npcapDriverVersion}` : 'Active'}`
          : status?.npcapInstalled
          ? `Npcap ${status.npcapDriverVersion ? `v${status.npcapDriverVersion}` : ''} (${isEn ? 'Fallback' : '폴백'})`.trim()
          : isEn
          ? 'PktMon / Driverless Fallback'
          : '내장 PktMon / 무드라이버 폴백',
        isEn ? 'Win32 ICMP RTT & Hops' : 'Win32 ICMP RTT · 홉',
        isEn ? 'L2 ARP Spoof Check' : '실시간 L2 ARP 스푸핑 검증',
      ],
      tag: 'Phase 4 L2/Pcap',
    },
    {
      id: 'fingerprint',
      name: 'grid_fingerprint_engine.dll',
      title: isEn ? 'AI Heuristic Device Fingerprinting Engine' : 'AI 휴리스틱 기기 핑거프린팅 엔진',
      active: status?.fingerprintEngine ?? false,
      desc: isEn
        ? 'Native heuristic rules engine analyzing open ports, TTL, and banner signatures to accurately classify device models and security vulnerabilities.'
        : '열린 포트, TTL, 배너 서명을 통합 분석하여 기기 모델명과 보안 취약점을 정확하게 식별하는 네이티브 휴리스틱 룰 엔진입니다.',
      features: isEn ? ['Heuristic Risk Scoring', 'Multi-Port Vector Classifier', 'Zero-Latency Pattern Engine'] : ['휴리스틱 리스크 스코어링', '다중 포트 벡터 분류기', 'Zero-Latency 패턴 엔진'],
      tag: 'Phase 4 AI/Rule',
    },
    {
      id: 'topology_guard',
      name: 'grid_topology_guard.dll',
      title: isEn ? 'Subnet Topology Diff & LAA Guard Engine' : '서브넷 토폴로지 Diff · 충돌 · LAA 가드 엔진',
      active: status?.topologyGuard ?? false,
      desc: isEn
        ? 'Pure custom O(N) FNV-1a correlation engine detecting IP takeover, Proxy-ARP multi-IP MAC clones, IEEE LAA random MAC rotation, and Soft-Trust identity similarity.'
        : 'FNV-1a 해시 기반 O(N) 상관분석으로 IP 점유 변조, Proxy-ARP 중복 MAC, IEEE LAA 랜덤 MAC 전환 및 Soft-Trust 유사도 추적을 수행하는 순수 창작 엔진입니다.',
      features: isEn ? ['O(N) FNV-1a Conflict Hash', 'IEEE LAA vs Virtual NIC Filter', 'Soft-Trust Similarity Scorer'] : ['O(N) FNV-1a 충돌 해시', 'IEEE LAA · 가상 NIC 분리', 'Soft-Trust 유사도 추적'],
      tag: 'Phase 5 Pure Custom',
    },
  ];

  const handleTestDiscovery = async () => {
    setIsTesting(true);
    setTestOutput(`[*] ${testIp} 대상으로 mDNS/SSDP/NetBIOS 멀티캐스트 탐색 요청 중...`);
    const res = await fetchDeepDiscovery(testIp);
    if (res && res.protocolsDiscovered > 0) {
      setTestOutput(
        `[OK] 디스커버리 성공!\n` +
        `• 호스트명: ${res.hostname || 'None'}\n` +
        `• 모델명: ${res.modelName || 'None'}\n` +
        `• 제조사: ${res.manufacturer || 'None'}\n` +
        `• 작업그룹: ${res.workgroup || 'None'}\n` +
        `• 서비스: ${res.serviceType || 'None'}\n` +
        `• 감지 프로토콜 비트: 0x${res.protocolsDiscovered.toString(16)}`
      );
    } else {
      setTestOutput(`[-] ${testIp}: 멀티캐스트 응답 없음 (호스트가 방화벽 또는 해당 프로토콜 미사용)`);
    }
    setIsTesting(false);
  };

  const handleTestOS = async () => {
    setIsTesting(true);
    setTestOutput(`[*] ${testIp} 대상 TCP SYN-ACK & ICMP TTL OS 핑거프린팅 분석 중...`);
    const res = await detectHostOS(testIp);
    if (res) {
      setTestOutput(
        `[OK] OS 핑거프린팅 결과:\n` +
        `• 추정 OS: ${res.osName}\n` +
        `• 캡처된 TTL: ${res.ttl}\n` +
        `• 분석 상태: ${res.supported ? '정밀 감지 완료' : '일반 표준 노드'}`
      );
    } else {
      setTestOutput(`[-] ${testIp}: OS 핑거프린팅 패킷 응답 시간 초과`);
    }
    setIsTesting(false);
  };

  const handleTestSpoof = async () => {
    if (!testMac) {
      setTestOutput('[!] MAC 주소를 입력해주세요.');
      return;
    }
    setIsTesting(true);
    setTestOutput(`[*] ${testIp} (${testMac}) L2 ARP 패킷 무결성 및 스푸핑 검증 중...`);
    const res = await checkArpSpoofing(testIp, testMac);
    if (res) {
      setTestOutput(
        `[OK] ARP 검증 결과:\n` +
        `• 이상 징후 감지: ${res.spoofingDetected ? '⚠️ 경고 (스푸핑 의심)' : '✅ 정상 (안전)'}\n` +
        `• 진단 내용: ${res.alert}`
      );
    }
    setIsTesting(false);
  };

  const handleTestFingerprint = async () => {
    setIsTesting(true);
    setTestOutput(`[*] ${testIp} 대상 AI 휴리스틱 기기 핑거프린팅 & 취약점 분석 중...`);
    const res = await fetchDeviceFingerprint({
      ip: testIp,
      mac: testMac || undefined,
      openPorts: [80, 443],
    });
    if (res) {
      setTestOutput(
        `[OK] AI 핑거프린팅 진단 완료:\n` +
        `• 기기 분류: ${res.categoryName} (Code: ${res.categoryCode})\n` +
        `• 감지 OS: ${res.detectedOS}\n` +
        `• 모델명: ${res.hardwareModel}\n` +
        `• 신뢰도: ${res.confidencePercent}%\n` +
        `• 리스크 레벨: ${res.riskLevel} (점수: ${res.riskScore}/100)\n` +
        `• 취약점 수: ${res.vulnerabilityCount}개\n` +
        `• 취약점 상세: ${res.vulnerabilities || '없음'}\n` +
        `• 보안 권장조치: ${res.recommendation || '정상 상태 유지'}`
      );
    } else {
      setTestOutput(`[-] ${testIp}: 핑거프린팅 분석 응답 시간 초과`);
    }
    setIsTesting(false);
  };

  const handleTestTopologyGuard = async () => {
    setIsTesting(true);
    setTestOutput(`[*] ${testIp} (${testMac || '02:AB:CD:11:22:33'}) 대상 LAA 비트 · 충돌 해시 · Soft-Trust 토폴로지 분석 중...`);
    const sampleMac = testMac && testMac.trim().length >= 12 ? testMac.trim() : '02:AB:CD:11:22:33';
    const res = await analyzeNativeTopologyGuard({
      current: [
        {
          ip: testIp,
          mac: sampleMac,
          hostname: 'Mobile-Client.local',
          vendor: 'Randomized MAC (LAA)',
          openPorts: [80, 443, 62078],
          isTrusted: false,
        },
      ],
      baseline: [
        {
          ip: '192.168.0.249',
          mac: 'AA:BB:CC:10:20:30',
          hostname: 'Mobile-Client',
          vendor: 'Apple Inc.',
          openPorts: [80, 443, 62078],
          isTrusted: true,
        },
      ],
    });
    if (res) {
      const topAlert = res.alerts && res.alerts.length > 0 ? res.alerts[0] : null;
      setTestOutput(
        `[OK] 토폴로지 가드 분석 완료 (${res.engine}):\n` +
        `• 총 평가 노드: ${res.totalEvaluated}개 (신규: ${res.newCount}, 오프라인: ${res.offlineCount}, 변동: ${res.changedCount})\n` +
        `• LAA 랜덤 MAC: ${res.laaRandomCount}개 | 가상 NIC: ${res.virtualNicCount}개 | Proxy-ARP 정상(Info): ${res.proxyArpInfoCount ?? 0}개\n` +
        `• Soft-Trust 유예 일치: ${res.softTrustedCount}개 | 미등록 침입 의심: ${res.hardIntruderCount}개\n` +
        `• 연산 소요 시간: ${res.elapsedMicroseconds} µs\n` +
        (topAlert
          ? `• 핵심 판정: [${topAlert.ip}] 유사도 ${topAlert.similarityScore}% → ${topAlert.reason}`
          : '• 핵심 판정: 이상 징후 없음')
      );
    } else {
      setTestOutput(`[-] ${testIp}: 토폴로지 가드 분석 응답 실패`);
    }
    setIsTesting(false);
  };

  const handleTestPacketInspect = async () => {
    setIsTesting(true);
    setTestOutput(`[*] ${testIp} 대상 v2.6.2 패킷 정밀 프로파일 (TTL / Hops / TCP SYN-ACK RTT / Jitter / L2 ARP) 계측 중...`);
    const resp = await inspectHostPackets({
      ip: testIp,
      expectedMac: testMac && testMac.trim().length >= 12 ? testMac.trim() : undefined,
    });
    if (resp && resp.result) {
      const r = resp.result;
      setTestOutput(
        `[OK] 패킷 정밀 프로파일 완료 (${r.capturedVia || (resp.native ? 'native_dll' : 'go_fallback')}):\n` +
        `• 추정 OS: ${r.osGuess} (신뢰도 ${r.confidence}%)\n` +
        `• ICMP TTL: ${r.ttl} / 추정 초기 TTL: ${r.estimatedInitialTtl} (경유 홉: ${r.estimatedHops} hops)\n` +
        `• RTT (min/avg/max): ${r.rttMinMs.toFixed(2)} / ${r.rttAvgMs.toFixed(2)} / ${r.rttMaxMs.toFixed(2)} ms | Jitter: ${r.jitterMs.toFixed(2)} ms\n` +
        `• TCP SYN-ACK: ${r.tcpHandshakeMs > 0 ? `${r.tcpHandshakeMs.toFixed(2)} ms (Port ${r.tcpProbePort || '-'})` : '응답 없음'} | Window Hint: ${r.tcpWindowHint || '-'}\n` +
        `• Live MAC: ${r.liveMac || 'Unknown'} | ARP 상태: ${!r.arpConsistent ? '⚠️ 스푸핑 의심' : '✅ 정상'} (${r.spoofAlert || 'OK'})`
      );
    } else {
      setTestOutput(`[-] ${testIp}: 패킷 프로파일 계측 실패 또는 응답 시간 초과`);
    }
    setIsTesting(false);
  };

  const toggleModule = (id: string) => {
    setExpandedModules((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    modules.forEach((m) => {
      next[m.id] = true;
    });
    setExpandedModules(next);
  };

  const collapseAll = () => {
    setExpandedModules({});
  };

  const areAllExpanded = modules.length > 0 && modules.every((m) => expandedModules[m.id]);

  return (
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center p-3 sm:p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] bg-black/80 backdrop-blur-md animate-in fade-in duration-200 mobile-notch-modal"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl shadow-2xl border ${
          isBeige ? 'bg-[#fcf8f2] text-[#5c4a37] border-[#d4be9c]' : isWhite ? 'bg-white text-slate-800 border-slate-200' : 'bg-zinc-900 text-zinc-100 border-zinc-800'
        } overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`flex items-center justify-between p-5 border-b shrink-0 ${
          isBeige ? 'border-[#d4be9c]' : isWhite ? 'border-slate-200' : 'border-white/10'
        }`}>
          <div className="flex items-center space-x-3">
            <div className={`p-2.5 rounded-xl border ${
              isLight ? 'bg-sky-500/15 text-sky-600 border-sky-500/30' : 'bg-sky-500/20 text-sky-400 border-sky-500/30'
            }`}>
              <Cpu className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-lg tracking-tight">
                  {isEn ? 'Grid IP Scanner2 Native Engine Hub' : 'Grid IP Scanner2 네이티브 가속 엔진 허브'}
                </h3>
                <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider border ${
                  isLight ? 'bg-sky-500/15 text-sky-700 border-sky-500/30' : 'bg-sky-500/20 text-sky-400 border-sky-500/30'
                }`}>
                  C / Win32 Native DLLs
                </span>
              </div>
              <p className="text-xs opacity-70 mt-0.5">
                {isEn 
                  ? 'Runtime health status and direct kernel diagnostics for 8 specialized acceleration DLL modules'
                  : '로드맵 및 순수 창작으로 구축된 8대 전용 가속 DLL 모듈의 런타임 상태 및 커널 진단'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadStatus}
              disabled={loading}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                isBeige
                  ? 'bg-[#f5ebd6] hover:bg-[#ebdcc0] text-sky-700 border-[#d4be9c]'
                  : isWhite
                  ? 'bg-slate-100 hover:bg-slate-200 text-sky-600 border-slate-200'
                  : 'bg-white/5 hover:bg-white/10 text-sky-400 border-white/10'
              }`}
              title={isEn ? "Refresh status" : "상태 새로고침"}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className={`p-2 rounded-xl opacity-75 hover:opacity-100 transition-colors cursor-pointer ${
                isLight ? 'hover:bg-black/5' : 'hover:bg-white/10'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Built-in Packet, Local Npcap Driver & L2 Switch Capture Status Panel */}
          {status && (() => {
            const npcapSummary = summarizeNpcapStatus(status);
            const installModeLabel = (() => {
              switch (status.npcapInstallMode) {
                case 'winpcap_compat':
                  return isEn ? 'WinPcap API Compat' : 'WinPcap API 호환 모드';
                case 'npcap_native':
                  return isEn ? 'Npcap Native Mode' : 'Npcap 네이티브 모드';
                case 'winpcap_legacy':
                  return isEn ? 'Legacy WinPcap (npf.sys)' : '레거시 WinPcap (npf.sys)';
                case 'driver_only':
                  return isEn ? 'Driver Registered Only' : '드라이버만 등록됨';
                case 'not_applicable':
                  return isEn ? 'Windows-Only Driver' : 'Windows 전용 드라이버';
                default:
                  return isEn ? 'Not Installed' : '미설치';
              }
            })();

            const serviceStateLabel = (() => {
              switch (status.npcapServiceState) {
                case 'running':
                  return isEn ? 'Service Running' : '서비스 실행 중';
                case 'stopped':
                  return isEn ? 'Service Stopped' : '서비스 중지됨';
                case 'pending':
                  return isEn ? 'Service Transitioning' : '서비스 상태 전환 중';
                case 'registered':
                  return isEn ? 'Service Registered' : '서비스 등록됨';
                case 'unsupported':
                  return isEn ? 'Non-Windows OS' : '비-Windows OS';
                default:
                  return isEn ? 'Not Registered' : '미등록';
              }
            })();

            const activeBackendLabel =
              status.activeCaptureBackend === 'npcap'
                ? isEn
                  ? 'Npcap Raw (wpcap.dll)'
                  : 'Npcap 고속 캡처 (wpcap.dll)'
                : status.activeCaptureBackend === 'builtin_pktmon'
                ? isEn
                  ? 'Windows PktMon Kernel'
                  : 'Windows 내장 PktMon 커널'
                : status.activeCaptureBackend === 'linux_raw'
                ? 'Linux AF_PACKET'
                : isEn
                ? 'Driverless (SNMP·MNDP)'
                : '드라이버리스 (SNMP·MNDP)';

            return (
              <div
                className={`p-3.5 rounded-xl border space-y-3 text-xs ${
                  isBeige
                    ? 'border-[#d4be9c] bg-[#f5ebd6]/55'
                    : isWhite
                    ? 'border-slate-200 bg-slate-50'
                    : 'border-white/10 bg-black/25'
                }`}
              >
                {/* Header Row */}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    <Activity
                      className={`w-4 h-4 shrink-0 ${
                        npcapSummary.driverState === 'active' || status.l2CaptureReady
                          ? 'text-emerald-500'
                          : 'text-amber-500'
                      }`}
                    />
                    <span className="font-bold text-xs sm:text-sm tracking-tight">
                      {isEn
                        ? 'Local Npcap Driver & L2 Capture Engine'
                        : '로컬 Npcap 드라이버 및 L2 패킷 캡처 엔진'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={loadStatus}
                      disabled={loading}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                        isBeige
                          ? 'bg-[#fcf8f2] border-[#d4be9c] text-[#5c4a37] hover:bg-[#ebdcc0]'
                          : isWhite
                          ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          : 'bg-white/5 border-white/15 text-zinc-200 hover:bg-white/10'
                      }`}
                    >
                      <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                      <span>{isEn ? 'Re-check Driver' : '드라이버 재확인'}</span>
                    </button>

                    {!status.isAdmin && !status.npcapLoaded && status.pktmonAvailable && onElevateAdmin && (
                      <button
                        type="button"
                        disabled={isElevating}
                        onClick={onElevateAdmin}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 ${
                          isLight
                            ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                            : 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                        }`}
                      >
                        <Key className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isElevating
                            ? isEn
                              ? 'Elevating...'
                              : '권한 요청 중...'
                            : isEn
                            ? 'Elevate for Built-in L2 Capture'
                            : '관리자 권한으로 내장 L2 캡처 켜기'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Driver & Backend Telemetry Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums text-[11px]">
                  <div
                    className={`p-2 rounded-lg border ${
                      isBeige
                        ? 'border-[#d4be9c]/70 bg-[#fcf8f2]/80'
                        : isWhite
                        ? 'border-slate-200 bg-white'
                        : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <div className="text-[10px] opacity-60 uppercase font-sans">
                      {isEn ? 'Npcap Driver' : 'Npcap 드라이버'}
                    </div>
                    <div
                      className={`font-bold mt-0.5 flex items-center gap-1 ${
                        npcapSummary.driverState === 'active'
                          ? 'text-emerald-500'
                          : npcapSummary.driverState === 'installed_inactive'
                          ? 'text-amber-500'
                          : npcapSummary.driverState === 'non_windows'
                          ? 'opacity-75'
                          : 'text-amber-500'
                      }`}
                    >
                      {npcapSummary.driverState === 'active' ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {npcapSummary.versionLabel
                              ? `${npcapSummary.versionLabel} (${isEn ? 'Active' : '정상'})`
                              : isEn
                              ? 'Installed & Active'
                              : '설치 · 정상 연동'}
                          </span>
                        </>
                      ) : npcapSummary.driverState === 'installed_inactive' ? (
                        <>
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {npcapSummary.versionLabel
                              ? `${npcapSummary.versionLabel} (${isEn ? 'Inactive' : '비활성'})`
                              : isEn
                              ? 'Installed (Inactive)'
                              : '설치됨 (비활성)'}
                          </span>
                        </>
                      ) : npcapSummary.driverState === 'non_windows' ? (
                        <span>{isEn ? 'Windows-Only' : 'Windows 전용'}</span>
                      ) : (
                        <>
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{isEn ? 'Not Installed' : '미설치'}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div
                    className={`p-2 rounded-lg border ${
                      isBeige
                        ? 'border-[#d4be9c]/70 bg-[#fcf8f2]/80'
                        : isWhite
                        ? 'border-slate-200 bg-white'
                        : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <div className="text-[10px] opacity-60 uppercase font-sans">
                      {isEn ? 'Driver Mode & Service' : '설치 모드 · 서비스'}
                    </div>
                    <div className="font-semibold mt-0.5 truncate" title={`${installModeLabel} · ${serviceStateLabel}`}>
                      {status.npcapInstalled || npcapSummary.driverState === 'active'
                        ? `${installModeLabel} · ${serviceStateLabel}`
                        : installModeLabel}
                    </div>
                  </div>

                  <div
                    className={`p-2 rounded-lg border ${
                      isBeige
                        ? 'border-[#d4be9c]/70 bg-[#fcf8f2]/80'
                        : isWhite
                        ? 'border-slate-200 bg-white'
                        : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <div className="text-[10px] opacity-60 uppercase font-sans">
                      {isEn ? 'Active Capture Engine' : '활성 캡처 엔진'}
                    </div>
                    <div className={`font-semibold mt-0.5 truncate ${status.l2CaptureReady ? 'text-emerald-500' : ''}`}>
                      {activeBackendLabel}
                    </div>
                  </div>

                  <div
                    className={`p-2 rounded-lg border ${
                      isBeige
                        ? 'border-[#d4be9c]/70 bg-[#fcf8f2]/80'
                        : isWhite
                        ? 'border-slate-200 bg-white'
                        : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <div className="text-[10px] opacity-60 uppercase font-sans">
                      {isEn ? 'Privilege & PktMon' : '실행 권한 · PktMon'}
                    </div>
                    <div className="font-semibold mt-0.5 truncate">
                      {[
                        status.isAdmin
                          ? isEn
                            ? 'Admin'
                            : '관리자'
                          : isEn
                          ? 'Standard'
                          : '표준',
                        status.pktmonAvailable
                          ? isEn
                            ? 'PktMon Ready'
                            : 'PktMon 지원'
                          : isEn
                          ? 'PktMon N/A'
                          : 'PktMon 미지원',
                      ].join(' · ')}
                    </div>
                  </div>
                </div>

                {status.npcapDriverPath && (
                  <div className="text-[11px] font-mono tabular-nums opacity-70 truncate" title={status.npcapDriverPath}>
                    {isEn ? 'Detected Driver Binary: ' : '감지된 드라이버 경로: '}
                    {status.npcapDriverPath}
                  </div>
                )}

                {/* Driver Version Summary OR Fallback Instructions */}
                {npcapSummary.driverState === 'active' ? (
                  <div
                    className={`p-2.5 rounded-lg border flex items-start gap-2 text-[11px] leading-relaxed ${
                      isLight
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-900'
                        : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">
                        {isEn
                          ? `Npcap ${npcapSummary.versionLabel || 'driver'} is installed and loaded.`
                          : `로컬 Npcap ${npcapSummary.versionLabel || '드라이버'}가 정상 설치 및 로드되었습니다.`}
                      </span>{' '}
                      {isEn
                        ? `High-speed kernel L2 capture (LLDP/CDP/EDP/FDP) and raw packet inspection are active via ${installModeLabel}.`
                        : `${installModeLabel} 기반으로 고속 커널 L2(LLDP·CDP·EDP·FDP) 수집 및 패킷 정밀 분석이 활성화되어 있습니다.`}
                    </div>
                  </div>
                ) : (
                  <div
                    className={`p-3 rounded-lg border space-y-2 text-[11.5px] leading-relaxed ${
                      isBeige
                        ? 'border-amber-600/35 bg-amber-500/10 text-[#4a351d]'
                        : isWhite
                        ? 'border-amber-300 bg-amber-50 text-amber-950'
                        : 'border-amber-500/30 bg-amber-500/10 text-amber-100'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <Info className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>
                        {npcapSummary.driverState === 'installed_inactive'
                          ? isEn
                            ? `Npcap ${npcapSummary.versionLabel || 'driver'} detected, but wpcap.dll binding is inactive — Fallback Instructions`
                            : `로컬 Npcap ${npcapSummary.versionLabel || '드라이버'}가 감지되었으나 wpcap.dll 연동이 비활성 상태입니다 — 폴백 및 복구 안내`
                          : npcapSummary.driverState === 'non_windows'
                          ? isEn
                            ? 'Non-Windows Environment — Native Fallback Active'
                            : '비-Windows 환경 — 네이티브 소켓 폴백 안내'
                          : isEn
                          ? 'Npcap Driver Not Installed — Fallback & Setup Instructions'
                          : 'Npcap 드라이버 미설치 — 폴백 동작 및 설치 안내'}
                      </span>
                    </div>

                    {npcapSummary.driverState === 'non_windows' ? (
                      <ul className="list-disc pl-5 space-y-1 opacity-90">
                        <li>
                          {isEn
                            ? 'Npcap is a Windows-specific NDIS driver. This environment uses Linux AF_PACKET raw sockets for passive LLDP/CDP capture when running with root or CAP_NET_RAW.'
                            : 'Npcap은 Windows 전용 NDIS 드라이버입니다. 현재 환경에서는 root 또는 CAP_NET_RAW 권한 시 Linux AF_PACKET으로 L2 패시브 캡처를 수행합니다.'}
                        </li>
                        <li>
                          {isEn
                            ? 'UDP 161 SNMP switch discovery, MNDP (UDP 5678), and Go socket telemetry operate normally without Npcap.'
                            : 'UDP 161 SNMP 스위치 탐색, MNDP(UDP 5678) 및 소켓 기반 텔레메트리는 드라이버 없이 정상 동작합니다.'}
                        </li>
                      </ul>
                    ) : npcapSummary.driverState === 'installed_inactive' ? (
                      <ul className="list-disc pl-5 space-y-1 opacity-90">
                        <li>
                          {npcapSummary.fallbackMode === 'pktmon_active'
                            ? isEn
                              ? 'Active Fallback: Windows built-in PktMon kernel capture and Win32 IcmpSendEcho telemetry are handling discovery automatically.'
                              : '현재 폴백 가동 중: Windows 내장 PktMon 커널 캡처와 Win32 IcmpSendEcho 텔레메트리가 자동으로 탐색을 처리하고 있습니다.'
                            : status.pktmonAvailable && !status.isAdmin
                            ? isEn
                              ? 'Instant Fallback: Click "Elevate for Built-in L2 Capture" above to use Windows built-in PktMon without repairing Npcap.'
                              : '즉시 폴백: 상단 "관리자 권한으로 내장 L2 캡처 켜기"를 누르면 Npcap 복구 없이 Windows 내장 PktMon L2 캡처를 즉시 사용할 수 있습니다.'
                            : isEn
                            ? 'Active Fallback: Driverless UDP 161 SNMP, MNDP (UDP 5678), and Win32 socket telemetry remain operational.'
                            : '현재 폴백 가동 중: 드라이버리스 UDP 161 SNMP, MNDP(UDP 5678) 및 Win32 소켓 텔레메트리는 정상 작동합니다.'}
                        </li>
                        <li>
                          {status.npcapServiceState === 'stopped'
                            ? isEn
                              ? 'To reactivate Npcap: Run "sc start npcap" in an elevated Administrator terminal (or reboot), then click Re-check Driver.'
                              : 'Npcap 서비스 재가동: 관리자 터미널에서 "sc start npcap" 실행(또는 재부팅) 후 "드라이버 재확인"을 누르세요.'
                            : isEn
                            ? 'To repair Npcap binding: Reinstall from npcap.com with "Install Npcap in WinPcap API-compatible Mode" enabled and verify grid_pcap_analyzer.dll is present.'
                            : 'Npcap 연동 복구: npcap.com 설치 시 "Install Npcap in WinPcap API-compatible Mode" 옵션을 체크해 재설치하고 실행 파일 옆 grid_pcap_analyzer.dll 존재 여부를 확인하세요.'}
                        </li>
                      </ul>
                    ) : (
                      <ul className="list-disc pl-5 space-y-1 opacity-90">
                        <li>
                          {npcapSummary.fallbackMode === 'pktmon_active'
                            ? isEn
                              ? 'Built-in Fallback Active: Microsoft-signed Windows PktMon kernel capture (LLDP/CDP/EDP/FDP) and Win32 IcmpSendEcho telemetry are running without Npcap.'
                              : '내장 커널 폴백 가동 중: Npcap 없이도 Microsoft 서명 Windows 내장 PktMon L2 캡처(LLDP·CDP·EDP·FDP) 및 Win32 IcmpSendEcho 텔레메트리가 정상 작동 중입니다.'
                            : npcapSummary.fallbackMode === 'elevate_pktmon'
                            ? isEn
                              ? 'No-Driver Fallback: Click "Elevate for Built-in L2 Capture" above to activate Windows built-in PktMon kernel capture immediately without installing Npcap.'
                              : '무드라이버 즉시 폴백: 상단 "관리자 권한으로 내장 L2 캡처 켜기" 버튼을 누르면 Npcap을 설치하지 않아도 Windows 내장 PktMon L2 캡처가 즉시 활성화됩니다.'
                            : isEn
                            ? 'Driverless Fallback: UDP 161 SNMP switch polling, MNDP (UDP 5678), and TCP/ICMP socket telemetry continue working without Npcap.'
                            : '드라이버리스 폴백: Npcap 없이도 UDP 161 SNMP 스위치 탐색, MNDP(UDP 5678) 및 TCP/ICMP 소켓 텔레메트리는 계속 동작합니다.'}
                        </li>
                        <li>
                          {isEn ? (
                            <>
                              Optional Raw Capture Driver: Download Npcap from{' '}
                              <a
                                href="https://npcap.com"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline font-bold"
                              >
                                https://npcap.com
                              </a>{' '}
                              and check <span className="font-mono font-semibold">"Install Npcap in WinPcap API-compatible Mode"</span>, then click Re-check Driver.
                            </>
                          ) : (
                            <>
                              선택 사항 (고속 Raw 드라이버 설치):{' '}
                              <a
                                href="https://npcap.com"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline font-bold"
                              >
                                https://npcap.com
                              </a>
                              에서 Npcap 설치 시 <span className="font-mono font-semibold">"Install Npcap in WinPcap API-compatible Mode"</span> 체크 후 &quot;드라이버 재확인&quot;을 누르세요.
                            </>
                          )}
                        </li>
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Modules Section Header & Expand/Collapse Toggle */}
          <div className="flex items-center justify-between pb-1 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${
                isLight ? 'text-sky-700' : 'text-sky-400'
              }`}>
                <Layers className="w-3.5 h-3.5" />
                <span>{isEn ? 'Dedicated Acceleration Modules (8)' : '전용 네이티브 가속 DLL (8대 모듈)'}</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums opacity-75">
                {status ? `· ${modules.filter((m) => m.active).length}/8 ${isEn ? 'Loaded' : '정상 로드'}` : '· Checking...'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={areAllExpanded ? collapseAll : expandAll}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                  theme === 'beige' ? 'bg-[#f5ebd6] hover:bg-[#ebdcc0] text-[#5c4a37] border-[#d4be9c]' :
                  theme === 'white' ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300' :
                  'bg-white/5 hover:bg-white/10 text-sky-300 border-white/10'
                }`}
                title={areAllExpanded ? (isEn ? 'Collapse all modules' : '모든 DLL 내용 접기') : (isEn ? 'Expand all modules' : '모든 DLL 내용 펼치기')}
              >
                <ChevronsUpDown className="w-3.5 h-3.5 text-sky-400" />
                <span>
                  {areAllExpanded
                    ? (isEn ? 'Collapse All' : '모두 접기')
                    : (isEn ? 'Expand All' : '모두 펼치기')}
                </span>
              </button>
            </div>
          </div>

          {/* Collapsible Modules Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {modules.map((m) => {
              const isExpanded = !!expandedModules[m.id];
              return (
                <div
                  key={m.id}
                  className={`rounded-xl border transition-all duration-200 overflow-hidden ${
                    m.active
                      ? theme === 'beige' 
                        ? 'border-emerald-600/40 bg-emerald-500/10 shadow-xs' 
                        : theme === 'white' 
                        ? 'border-emerald-500/40 bg-emerald-50/70 shadow-xs' 
                        : 'border-emerald-500/40 bg-emerald-500/5 shadow-md shadow-emerald-500/5'
                      : theme === 'beige'
                        ? 'border-[#d4be9c] bg-[#fcf8f2]'
                        : theme === 'white'
                        ? 'border-slate-200 bg-white'
                        : 'border-white/10 bg-white/5'
                  }`}
                >
                  {/* Card Header (Click to toggle expansion) */}
                  <div
                    onClick={() => toggleModule(m.id)}
                    className={`p-3.5 flex items-start justify-between gap-2 cursor-pointer select-none transition-colors group ${
                      theme === 'beige' ? 'hover:bg-[#f5ebd6]/60' : theme === 'white' ? 'hover:bg-slate-50' : 'hover:bg-white/5'
                    }`}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleModule(m.id);
                      }
                    }}
                    aria-expanded={isExpanded}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`font-mono text-xs font-black transition-colors ${
                          isLight ? 'text-sky-700 group-hover:text-sky-600' : 'text-sky-400 group-hover:text-sky-300'
                        }`}>
                          {m.name}
                        </span>
                        <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                          theme === 'beige' ? 'bg-[#5c4a37]/10 text-[#5c4a37]' : theme === 'white' ? 'bg-slate-200 text-slate-700' : 'bg-white/10 text-zinc-300'
                        }`}>
                          {m.tag}
                        </span>
                      </div>
                      <h4 className="font-black text-xs sm:text-sm mt-1 tracking-tight">
                        {m.title}
                      </h4>
                    </div>

                    <div className="shrink-0 flex items-center gap-2">
                      {m.active ? (
                        <span className="text-[10.5px] font-bold text-emerald-500 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Loaded' : '로드됨'}</span>
                        </span>
                      ) : (
                        <span className="text-[10.5px] font-bold opacity-70 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Fallback' : '폴백 가동'}</span>
                        </span>
                      )}

                      {/* Expand / Collapse Indicator */}
                      <div 
                        className={`p-1 rounded-md transition-all ${
                          isExpanded 
                            ? isLight ? 'bg-sky-500/15 text-sky-600' : 'bg-sky-500/20 text-sky-400'
                            : isLight ? 'text-slate-500 group-hover:text-slate-800 group-hover:bg-black/5' : 'text-zinc-400 group-hover:text-zinc-200 group-hover:bg-white/5'
                        }`}
                        title={isExpanded ? (isEn ? 'Collapse details' : '접기') : (isEn ? 'Expand details' : '펼치기')}
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 transition-transform" />
                        ) : (
                          <ChevronDown className="w-4 h-4 transition-transform group-hover:translate-y-0.5" />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Collapsible Details Body */}
                  {isExpanded && (
                    <div className={`px-3.5 pb-3.5 pt-1 border-t space-y-2.5 animate-in fade-in duration-150 ${
                      theme === 'beige' ? 'border-[#d4be9c]/40' : theme === 'white' ? 'border-slate-200' : 'border-white/10'
                    }`}>
                      <p className="text-xs opacity-80 leading-relaxed pt-1">{m.desc}</p>

                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {m.features.map((f, i) => (
                          <span
                            key={i}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                              theme === 'beige' ? 'bg-[#ffffff]/80 text-[#5c4a37] border-[#d4be9c]' :
                              theme === 'white' ? 'bg-white text-slate-700 border-slate-200' :
                              'bg-black/30 text-zinc-300 border-white/5'
                            }`}
                          >
                            • {f}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Interactive Native Diagnostics Console */}
          <div className={`p-4 rounded-xl border space-y-3 ${
            isBeige
              ? 'border-[#d4be9c] bg-[#f5ebd6]/60'
              : isWhite
              ? 'border-slate-200 bg-slate-50'
              : 'border-sky-500/30 bg-black/30'
          }`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className={`w-4 h-4 ${isLight ? 'text-sky-600' : 'text-sky-400'}`} />
                <h4 className={`font-black text-xs uppercase tracking-wider ${isLight ? 'text-sky-700' : 'text-sky-400'}`}>
                  {isEn ? 'Live Native Module Diagnostics Console (Live Probe)' : '실시간 네이티브 모듈 진단 콘솔 (Live Probe)'}
                </h4>
              </div>
              <span className="text-[10px] opacity-60 font-mono">Kernel Direct FFI Bridge</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="opacity-70 font-mono">IP:</span>
                <input
                  type="text"
                  value={testIp}
                  onChange={(e) => setTestIp(e.target.value)}
                  className={`flex-1 px-2.5 py-1.5 rounded-lg border font-mono text-xs focus:outline-none focus:border-sky-500 ${
                    isBeige
                      ? 'bg-white border-[#c8ae95] text-[#2c1d0e] placeholder-[#8f7458]'
                      : isWhite
                      ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                      : 'bg-zinc-800 border-zinc-700 text-zinc-100 placeholder-zinc-500'
                  }`}
                  placeholder="192.168.0.1"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="opacity-70 font-mono">MAC:</span>
                <input
                  type="text"
                  value={testMac}
                  onChange={(e) => setTestMac(e.target.value)}
                  className={`flex-1 px-2.5 py-1.5 rounded-lg border font-mono text-xs focus:outline-none focus:border-sky-500 ${
                    isBeige
                      ? 'bg-white border-[#c8ae95] text-[#2c1d0e] placeholder-[#8f7458]'
                      : isWhite
                      ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                      : 'bg-zinc-800 border-zinc-700 text-zinc-100 placeholder-zinc-500'
                  }`}
                  placeholder="00:11:22:33:44:55"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={handleTestDiscovery}
                disabled={isTesting || !testIp}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{isEn ? 'mDNS/SSDP Discovery' : 'mDNS/SSDP 디스커버리'}</span>
              </button>
              <button
                onClick={handleTestOS}
                disabled={isTesting || !testIp}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>{isEn ? 'OS Fingerprinting' : 'OS 핑거프린팅'}</span>
              </button>
              <button
                onClick={handleTestSpoof}
                disabled={isTesting || !testIp || !testMac}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>{isEn ? 'ARP Spoof Verification' : 'ARP 스푸핑 검증'}</span>
              </button>
              <button
                onClick={handleTestFingerprint}
                disabled={isTesting || !testIp}
                className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{isEn ? 'AI Heuristic Fingerprint' : 'AI 휴리스틱 핑거프린트'}</span>
              </button>
              <button
                onClick={handleTestTopologyGuard}
                disabled={isTesting || !testIp}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{isEn ? 'Topology & LAA Guard' : '토폴로지·충돌·LAA 상관분석'}</span>
              </button>
              <button
                onClick={handleTestPacketInspect}
                disabled={isTesting || !testIp}
                className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>{isEn ? 'Packet Telemetry' : '패킷 정밀 텔레메트리'}</span>
              </button>
            </div>

            {testOutput && (
              <pre className={`mt-2 p-3 rounded-lg border font-mono text-xs whitespace-pre-wrap leading-relaxed ${
                isBeige
                  ? 'bg-[#fcf8f2] border-[#d4be9c] text-emerald-900'
                  : isWhite
                  ? 'bg-white border-slate-200 text-emerald-800'
                  : 'bg-black/60 border-white/10 text-emerald-400'
              }`}>
                {testOutput}
              </pre>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className={`p-4 border-t flex items-center justify-between text-xs shrink-0 ${
          isBeige
            ? 'border-[#d4be9c] bg-[#f5ebd6]/40'
            : isWhite
            ? 'border-slate-200 bg-slate-50'
            : 'border-white/10 bg-black/20'
        }`}>
          <div className="opacity-65 text-[11px]">
            {isEn 
              ? '* On Windows, direct C/Win32 kernel DLLs are invoked. Other environments gracefully fallback to high-speed socket stacks.'
              : '* Windows 환경에서는 C/Win32 커널 DLL이 직접 호출되며, 기타 환경은 Go 고속 소켓 스택으로 그레이스풀 폴백됩니다.'}
          </div>
          <button
            onClick={onClose}
            className={`px-4 py-1.5 rounded-xl font-black transition-colors cursor-pointer ${
              isBeige
                ? 'bg-[#e6d5b8] hover:bg-[#d8c19e] text-[#3d2711]'
                : isWhite
                ? 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                : 'bg-white/10 hover:bg-white/20 text-zinc-100'
            }`}
          >
            {isEn ? 'Close' : '닫기'}
          </button>
        </div>
      </div>
    </div>
  );
};
