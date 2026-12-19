import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cable,
  Check,
  Copy,
  Cpu,
  Gauge,
  Play,
  Power,
  Radio,
  RotateCcw,
  Server,
  Shield,
  Square,
  Terminal,
  Thermometer,
  Unplug,
  X,
  Zap,
} from 'lucide-react';
import managedSwitchImg from '../src/assets/images/managed_switch_24p_1797668641047.jpg';
import unmanagedHubImg from '../src/assets/images/unmanaged_hub_8p_1797668642265.jpg';
import industrialSwitchImg from '../src/assets/images/industrial_switch_8p_1797668642139.jpg';
import type { ScanResult, SnmpL2MappingResult, SnmpL2SwitchSummary } from '../types';
import {
  createInitialVirtualHubModels,
  evaluateAmbientPortActivity,
  evaluateBlinkPatternLed,
  getBlinkPatternMeta,
  VIRTUAL_BLINK_PATTERNS,
  VirtualHubDeviceSpec,
  VirtualHubModelId,
  VirtualHubPortState,
  VirtualLedPattern,
} from '../services/virtualHubCatalog';
import {
  isStrictIpv4Address,
  PortBeaconPattern,
  stopHubPortBeacon,
  triggerHubPortBeacon,
} from '../services/hubDistanceAndLocatorUtils';
import {
  formatVendorTdrCommand,
  resolveSwitchVendorCatalogEntry,
} from '../services/switchVendorCatalog';
import { copyTextToClipboard } from '../services/clipboard';

const MODEL_IMAGES: Record<VirtualHubModelId, string> = {
  'managed-32p': managedSwitchImg,
  'unmanaged-8p': unmanagedHubImg,
  'industrial-8p': industrialSwitchImg,
};

export interface VirtualHubSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialModelId?: VirtualHubModelId;
  initialPortName?: string;
  initialPattern?: VirtualLedPattern;
  snmpL2Map?: SnmpL2MappingResult | null;
  results?: Record<string, ScanResult>;
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
  onStatusToast?: (msg: string) => void;
}

function applyLiveSwitchToManagedModel(
  base: VirtualHubDeviceSpec,
  liveSw: SnmpL2SwitchSummary,
  snmpL2Map?: SnmpL2MappingResult | null,
  results?: Record<string, ScanResult>
): VirtualHubDeviceSpec {
  const fdbByPort = new Map<string, { ip?: string; hostname?: string; vendor?: string }>();
  const fdbList =
    liveSw.fdbEntries ||
    (snmpL2Map?.mappings || []).filter((m) => m.switchIp === liveSw.switchIp);
  fdbList.forEach((f) => {
    if (f.portName && !fdbByPort.has(f.portName)) {
      fdbByPort.set(f.portName, {
        ip: f.ip,
        hostname: f.hostname,
        vendor: f.vendor,
      });
    }
  });

  const livePorts = liveSw.ports || [];
  const nextPorts: VirtualHubPortState[] = base.ports.map((slot, idx) => {
    const lp = livePorts[idx];
    if (!lp) {
      return {
        ...slot,
        operUp: false,
        speedMbps: 0,
        macCount: 0,
        rxMbps: 0,
        txMbps: 0,
        inErrors: 0,
        outErrors: 0,
        connectedIp: undefined,
        connectedHost: undefined,
        connectedVendor: undefined,
        aliasKo: '미연결 슬롯',
        aliasEn: 'Unassigned Slot',
      };
    }
    const hostInfo = fdbByPort.get(lp.portName);
    const scanRec = hostInfo?.ip ? results?.[hostInfo.ip] : undefined;
    return {
      ...slot,
      name: lp.portName,
      shortLabel: lp.portName.match(/(\d+)$/)?.[1] || slot.shortLabel,
      adminUp: lp.adminStatus !== 'down',
      operUp: lp.operStatus === 'up',
      speedMbps: lp.speedMbps || (lp.operStatus === 'up' ? 1000 : 0),
      vlanId: lp.nativeVlanId,
      isUplink: Boolean(lp.isUplink),
      isTrunk: Boolean(lp.isTrunk),
      poeActive: lp.poeStatus === 'delivering',
      poeWatts: lp.poePowerMw ? Math.round((lp.poePowerMw / 1000) * 10) / 10 : undefined,
      macCount: lp.macCount || 0,
      isDummyHubSuspect: Boolean(lp.isUnmanagedHubSuspect),
      inErrors: lp.inErrors || 0,
      outErrors: lp.outErrors || 0,
      rxMbps: lp.operStatus === 'up' ? 18.5 : 0,
      txMbps: lp.operStatus === 'up' ? 9.4 : 0,
      aliasKo: lp.alias || lp.ifDescr || undefined,
      aliasEn: lp.alias || lp.ifDescr || undefined,
      connectedIp: hostInfo?.ip,
      connectedHost: scanRec?.device?.hostname || hostInfo?.hostname,
      connectedVendor: scanRec?.device?.realVendor || scanRec?.device?.vendor || hostInfo?.vendor,
      connectedRttMs: scanRec?.device?.latency,
    };
  });

  return {
    ...base,
    nameKo: `${liveSw.sysName || liveSw.switchIp} (실제 SNMP 연동)`,
    nameEn: `${liveSw.sysName || liveSw.switchIp} (Live SNMP)`,
    vendorName: liveSw.vendorName || base.vendorName,
    vendorPen: liveSw.vendorId,
    modelCode: liveSw.hardwareModel || liveSw.productFamily || 'SNMP L2/L3',
    firmware: liveSw.firmwareVersion || liveSw.snmpVersion || 'SNMP',
    serialNumber: liveSw.serialNumber || '—',
    mgmtIp: liveSw.switchIp,
    snmpVersion: (liveSw.snmpVersion || 'v2c').toUpperCase(),
    descriptionKo: liveSw.sysDescr || base.descriptionKo,
    descriptionEn: liveSw.sysDescr || base.descriptionEn,
    ports: nextPorts,
  };
}

export const VirtualHubSimulatorModal: React.FC<VirtualHubSimulatorModalProps> = ({
  isOpen,
  onClose,
  initialModelId = 'managed-32p',
  initialPortName,
  initialPattern = 'double_blink',
  snmpL2Map,
  results,
  theme,
  lang,
  onStatusToast,
}) => {
  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';

  const [models, setModels] = useState<VirtualHubDeviceSpec[]>(() =>
    createInitialVirtualHubModels()
  );
  const [selectedModelId, setSelectedModelId] = useState<VirtualHubModelId>(initialModelId);
  const [useLiveSwitchIp, setUseLiveSwitchIp] = useState<string | null>(null);
  const [selectedPortIdx, setSelectedPortIdx] = useState<number>(5);
  const [pattern, setPattern] = useState<VirtualLedPattern>(initialPattern);
  const [speedMult, setSpeedMult] = useState<number>(1);
  const [durationSec, setDurationSec] = useState<number>(15); // 0 = continuous
  const [isSimRunning, setIsSimRunning] = useState<boolean>(true);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [copiedCmd, setCopiedCmd] = useState<boolean>(false);

  // Optional real LAN UDP beacon
  const [isRealBeaconing, setIsRealBeaconing] = useState<boolean>(false);
  const [realTargetIpInput, setRealTargetIpInput] = useState<string>('');
  const realAbortRef = useRef<AbortController | null>(null);
  const realBeaconIpRef = useRef<string | null>(null);
  const simStartRef = useRef<number>(Date.now());
  const autoStopAtRef = useRef<number | null>(null);

  const liveSwitches = snmpL2Map?.switches || [];

  useEffect(() => {
    if (!isOpen) return;
    setSelectedModelId(initialModelId);
    setPattern(initialPattern);
    setIsSimRunning(true);
    simStartRef.current = Date.now();
    autoStopAtRef.current = null;
    setElapsedMs(0);

    const targetModel =
      models.find((m) => m.id === initialModelId) || models[0];
    if (initialPortName) {
      const match = targetModel.ports.find(
        (p) => p.name.toLowerCase() === initialPortName.toLowerCase()
      );
      if (match) {
        setSelectedPortIdx(match.index);
        return;
      }
    }
    setSelectedPortIdx(initialModelId === 'unmanaged-8p' ? 4 : initialModelId === 'industrial-8p' ? 7 : 5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialModelId, initialPortName, initialPattern]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !isSimRunning) return;
    const id = setInterval(() => {
      const now = Date.now();
      if (autoStopAtRef.current && now >= autoStopAtRef.current) {
        setIsSimRunning(false);
        autoStopAtRef.current = null;
        return;
      }
      setElapsedMs(now - simStartRef.current);
    }, 50);
    return () => clearInterval(id);
  }, [isOpen, isSimRunning]);

  useEffect(() => {
    if (!isOpen && realBeaconIpRef.current) {
      const ip = realBeaconIpRef.current;
      realBeaconIpRef.current = null;
      realAbortRef.current?.abort();
      realAbortRef.current = null;
      setIsRealBeaconing(false);
      void stopHubPortBeacon({ targetIp: ip });
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (realAbortRef.current) {
        realAbortRef.current.abort();
        realAbortRef.current = null;
      }
      if (realBeaconIpRef.current) {
        const ip = realBeaconIpRef.current;
        realBeaconIpRef.current = null;
        void stopHubPortBeacon({ targetIp: ip });
      }
    };
  }, []);

  const activeDevice = useMemo<VirtualHubDeviceSpec>(() => {
    if (useLiveSwitchIp) {
      const liveSw = liveSwitches.find((s) => s.switchIp === useLiveSwitchIp);
      const managedBase = models.find((m) => m.id === 'managed-32p') || models[0];
      if (liveSw) {
        return applyLiveSwitchToManagedModel(managedBase, liveSw, snmpL2Map, results);
      }
    }
    return models.find((m) => m.id === selectedModelId) || models[0];
  }, [models, selectedModelId, useLiveSwitchIp, liveSwitches, snmpL2Map, results]);

  const selectedPort = useMemo<VirtualHubPortState>(
    () => activeDevice.ports.find((p) => p.index === selectedPortIdx) || activeDevice.ports[0],
    [activeDevice, selectedPortIdx]
  );

  useEffect(() => {
    if (selectedPort?.connectedIp) {
      setRealTargetIpInput(selectedPort.connectedIp);
    }
  }, [selectedPort?.connectedIp]);

  const patternMeta = useMemo(() => getBlinkPatternMeta(pattern), [pattern]);
  const ledState = useMemo(
    () => evaluateBlinkPatternLed(pattern, elapsedMs, speedMult, selectedPort?.index || 0),
    [pattern, elapsedMs, speedMult, selectedPort?.index]
  );

  const tdrInfo = useMemo(() => {
    if (!activeDevice.managed || !activeDevice.tdrCapable) {
      return { entry: undefined, cmd: undefined };
    }
    const entry = resolveSwitchVendorCatalogEntry({
      vendorId: activeDevice.vendorPen,
      vendorName: activeDevice.vendorName,
    });
    const cmd = formatVendorTdrCommand(entry, selectedPort.name);
    return { entry, cmd };
  }, [activeDevice, selectedPort.name]);

  const stats = useMemo(() => {
    const upCount = activeDevice.ports.filter((p) => p.operUp).length;
    const poeSum = Math.round(
      activeDevice.ports.reduce((acc, p) => acc + (p.poeActive && p.poeWatts ? p.poeWatts : 0), 0) * 10
    ) / 10;
    const errPorts = activeDevice.ports.filter((p) => p.inErrors + p.outErrors > 0).length;
    const suspectPorts = activeDevice.ports.filter((p) => p.isDummyHubSuspect).length;
    return { upCount, poeSum, errPorts, suspectPorts };
  }, [activeDevice.ports]);

  if (!isOpen) return null;

  const isEditingLive = Boolean(useLiveSwitchIp);

  const handleToggleStartStop = () => {
    if (isSimRunning) {
      setIsSimRunning(false);
      autoStopAtRef.current = null;
    } else {
      simStartRef.current = Date.now();
      autoStopAtRef.current = durationSec > 0 ? Date.now() + durationSec * 1000 : null;
      setElapsedMs(0);
      setIsSimRunning(true);
    }
  };

  const handleSelectPattern = (next: VirtualLedPattern) => {
    setPattern(next);
    simStartRef.current = Date.now();
    autoStopAtRef.current = durationSec > 0 && isSimRunning ? Date.now() + durationSec * 1000 : null;
    setElapsedMs(0);
    if (!isSimRunning) setIsSimRunning(true);
  };

  const mutateSelectedPort = (updater: (p: VirtualHubPortState) => VirtualHubPortState) => {
    if (isEditingLive) return;
    setModels((prev) =>
      prev.map((m) =>
        m.id !== selectedModelId
          ? m
          : {
              ...m,
              ports: m.ports.map((p) => (p.index === selectedPort.index ? updater(p) : p)),
            }
      )
    );
  };

  const handleResetDemo = () => {
    setModels(createInitialVirtualHubModels());
    setUseLiveSwitchIp(null);
    setPattern('double_blink');
    setSpeedMult(1);
    simStartRef.current = Date.now();
    setElapsedMs(0);
    setIsSimRunning(true);
    onStatusToast?.(isKo ? '가상 허브 상태 초기화 완료' : 'Virtual hub state reset');
  };

  const handleRealBeaconToggle = async () => {
    if (isRealBeaconing) {
      const ip = realBeaconIpRef.current || realTargetIpInput.trim();
      realBeaconIpRef.current = null;
      realAbortRef.current?.abort();
      realAbortRef.current = null;
      setIsRealBeaconing(false);
      if (ip) await stopHubPortBeacon({ targetIp: ip });
      onStatusToast?.(isKo ? '실제 LAN LED 신호 중단됨' : 'Real LAN LED pulse stopped');
      return;
    }
    const targetIp = realTargetIpInput.trim();
    if (!isStrictIpv4Address(targetIp)) {
      onStatusToast?.(isKo ? '올바른 사설 LAN IPv4(0~255)를 입력하세요.' : 'Enter a valid private LAN IPv4 (0–255).');
      return;
    }
    const realPattern: PortBeaconPattern =
      pattern === 'double_blink' || pattern === 'steady_fast' || pattern === 'sos_pulse'
        ? pattern
        : 'double_blink';
    const controller = new AbortController();
    realAbortRef.current = controller;
    realBeaconIpRef.current = targetIp;
    setIsRealBeaconing(true);
    simStartRef.current = Date.now();
    setElapsedMs(0);
    setIsSimRunning(true);

    const res = await triggerHubPortBeacon({
      targetIp,
      pattern: realPattern,
      durationSec: Math.max(5, Math.min(30, durationSec || 15)),
      portHint: selectedPort.name,
      signal: controller.signal,
    });
    if (realBeaconIpRef.current === targetIp) {
      realBeaconIpRef.current = null;
    }
    setIsRealBeaconing(false);
    realAbortRef.current = null;
    if (res.success) {
      onStatusToast?.(
        isKo
          ? `${targetIp}로 실제 LED 신호 ${res.packetsSent}패킷 전송 완료`
          : `Sent ${res.packetsSent} real LED beacon packets to ${targetIp}`
      );
    } else if (!res.stopped && res.error) {
      onStatusToast?.(isKo ? `전송 실패: ${res.error}` : `Pulse error: ${res.error}`);
    }
  };

  const handleCopyTdr = async () => {
    if (!tdrInfo.cmd) return;
    await copyTextToClipboard(tdrInfo.cmd);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1500);
    onStatusToast?.(isKo ? 'TDR 진단 명령어 복사됨' : 'TDR command copied');
  };

  // Theme tokens
  const modalCls =
    theme === 'beige'
      ? 'bg-[#fcf8f2] border-[#d8c198] text-[#3d2711]'
      : theme === 'white'
      ? 'bg-white border-slate-200 text-slate-900'
      : theme === 'gray'
      ? 'bg-zinc-900 border-zinc-700 text-zinc-100'
      : 'bg-[#0b1120] border-slate-700/80 text-slate-100';

  const cardCls =
    theme === 'beige'
      ? 'bg-[#f4ecde] border-[#dcc7a4]'
      : theme === 'white'
      ? 'bg-slate-50 border-slate-200'
      : theme === 'gray'
      ? 'bg-zinc-800/70 border-zinc-700'
      : 'bg-slate-900/80 border-slate-800';

  const mutedCls =
    theme === 'beige'
      ? 'text-[#6c5132]'
      : theme === 'white'
      ? 'text-slate-600'
      : 'text-slate-400';

  const borderCls =
    theme === 'beige'
      ? 'border-[#dcc7a4]'
      : theme === 'white'
      ? 'border-slate-200'
      : 'border-slate-800';

  const imgSrc = MODEL_IMAGES[activeDevice.id];
  const isPowerOn = true;

  return (
    <div
      data-testid="virtual-hub-simulator-modal"
      data-topology-ui="true"
      className="fixed inset-0 z-[240] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-5"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-6xl max-h-[92vh] rounded-xl border shadow-2xl flex flex-col overflow-hidden ${modalCls}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${borderCls}`}>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Radio className="w-4 h-4 text-amber-500 shrink-0" />
              <h2 className="text-sm font-bold tracking-tight">
                {isKo
                  ? '가상 스위칭 허브 · 포트 LED 점멸 시뮬레이터'
                  : 'Virtual Switching Hub & Port LED Blink Simulator'}
              </h2>
              <span
                className={`text-[10.5px] font-mono font-bold px-2 py-0.5 rounded border ${
                  activeDevice.managed
                    ? isLight
                      ? 'bg-cyan-50 border-cyan-300 text-cyan-800'
                      : 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                    : isLight
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                }`}
              >
                {activeDevice.managed
                  ? isKo
                    ? '관리형 (Managed)'
                    : 'MANAGED'
                  : isKo
                  ? '비관리형 (Dummy Hub)'
                  : 'UNMANAGED'}
              </span>
            </div>
            <p className={`text-[11px] mt-0.5 ${mutedCls}`}>
              {isKo
                ? '실제 생성된 허브 전면 패널에서 포트를 선택하고 2연타·고속·SOS 점멸 리듬과 장치/포트 정보를 실시간으로 확인하세요.'
                : 'Select any port on the photorealistic front panel to inspect device metadata and test synchronized LED blink patterns.'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleResetDemo}
              className={`px-2.5 py-1 rounded border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${borderCls} hover:opacity-80`}
              title={isKo ? '데모 포트 상태 초기화' : 'Reset virtual ports'}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isKo ? '초기화' : 'Reset'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isKo ? '닫기' : 'Close'}
              className={`p-1.5 rounded border cursor-pointer ${borderCls} hover:opacity-80`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Model Selector Bar */}
        <div className={`px-4 py-2 border-b flex flex-wrap items-center gap-1.5 shrink-0 ${borderCls}`}>
          {models.map((m) => {
            const active = !useLiveSwitchIp && selectedModelId === m.id;
            return (
              <button
                key={m.id}
                type="button"
                data-testid={`vhub-model-${m.id}`}
                onClick={() => {
                  setUseLiveSwitchIp(null);
                  setSelectedModelId(m.id);
                  setSelectedPortIdx(
                    m.id === 'unmanaged-8p' ? 4 : m.id === 'industrial-8p' ? 7 : 5
                  );
                }}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-sky-600 border-sky-500 text-white'
                    : isLight
                    ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                    : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                }`}
              >
                <Server className="w-3.5 h-3.5 shrink-0" />
                <span>{isKo ? m.categoryKo : m.categoryEn}</span>
              </button>
            );
          })}

          {liveSwitches.map((sw) => {
            const active = useLiveSwitchIp === sw.switchIp;
            return (
              <button
                key={sw.switchIp}
                type="button"
                onClick={() => {
                  setUseLiveSwitchIp(sw.switchIp);
                  setSelectedPortIdx(1);
                }}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : isLight
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100'
                    : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                }`}
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isKo ? '실제' : 'Live'}: {sw.sysName || sw.switchIp}
                </span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3.5">
          {/* Photorealistic Interactive Hardware Chassis */}
          <div className="rounded-xl border border-slate-700/80 bg-[#0b1220] overflow-hidden shadow-inner">
            <div className="px-3 py-1.5 bg-slate-950/80 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-300">
              <div className="flex items-center gap-2 font-mono">
                <span className={`w-2 h-2 rounded-full ${isPowerOn ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-slate-600'}`} />
                <span className="font-bold text-slate-100">{activeDevice.modelCode}</span>
                <span className="text-slate-400">·</span>
                <span>{activeDevice.vendorName}</span>
                {activeDevice.mgmtIp && (
                  <>
                    <span className="text-slate-400">·</span>
                    <span className="text-cyan-300 tabular-nums">{activeDevice.mgmtIp}</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-3 font-mono text-[10px] text-slate-400">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  {isKo ? '1G/10G 링크' : '1G/10G Link'}
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  {isKo ? '점멸 확인 / 100M·주의' : 'Beacon / 100M·Warn'}
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  {isKo ? '오류' : 'Error'}
                </span>
              </div>
            </div>

            {/* Tightly cropped 16:9 image stage with exact % overlay coordinates */}
            <div className="relative w-full overflow-hidden bg-[#0b1220]">
              <div
                className="relative w-full aspect-[16/9]"
                style={{
                  marginTop: `-${activeDevice.cropTopPct}%`,
                  marginBottom: `-${activeDevice.cropBottomPct}%`,
                }}
              >
                <img
                  src={imgSrc}
                  alt={isKo ? activeDevice.nameKo : activeDevice.nameEn}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-fill select-none pointer-events-none block"
                />

                {/* Chassis Power LED indicator */}
                {activeDevice.powerLed && (
                  <span
                    className="absolute w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399,0_0_18px_#10b981] pointer-events-none"
                    style={{
                      left: `${activeDevice.powerLed.cx}%`,
                      top: `${activeDevice.powerLed.cy}%`,
                    }}
                  />
                )}

                {/* Interactive RJ45 / SFP+ Port Overlays with Synchronized Blinking LEDs */}
                {activeDevice.ports.map((port) => {
                  const isSelected = port.index === selectedPort.index;
                  const isTargetBeaconing = isSelected && isSimRunning;
                  const hasError = port.inErrors + port.outErrors > 0;
                  const isLegacy100M = port.operUp && port.speedMbps > 0 && port.speedMbps <= 100;
                  const ambientOn =
                    port.operUp && !isTargetBeaconing && isSimRunning
                      ? evaluateAmbientPortActivity(
                          elapsedMs,
                          port.index,
                          port.speedMbps,
                          port.rxMbps + port.txMbps
                        )
                      : false;

                  let ledColor = '#334155'; // off
                  let ledGlow = 'none';
                  let ledLit = false;

                  if (isTargetBeaconing) {
                    if (pattern === 'poe_fault') {
                      ledLit = ledState.on;
                      ledColor = ledLit ? '#fb7185' : '#450a0a';
                      ledGlow = ledLit ? '0 0 10px #f43f5e, 0 0 22px #fb7185' : 'none';
                    } else if (patternMeta.isLocatorBeacon) {
                      ledLit = ledState.on;
                      ledColor = ledLit ? '#fbbf24' : '#422006';
                      ledGlow = ledLit ? '0 0 12px #fbbf24, 0 0 26px #f59e0b, 0 0 6px #fef3c7' : 'none';
                    } else {
                      ledLit = ledState.on;
                      ledColor = ledLit ? '#34d399' : '#064e3b';
                      ledGlow = ledLit ? '0 0 10px #34d399, 0 0 18px #10b981' : 'none';
                    }
                  } else if (port.operUp) {
                    if (hasError && port.inErrors + port.outErrors >= 20) {
                      ledLit = true;
                      ledColor = '#f97316';
                      ledGlow = '0 0 6px #fb923c';
                    } else if (isLegacy100M || port.isDummyHubSuspect) {
                      ledLit = ambientOn || true;
                      ledColor = ambientOn ? '#fde047' : '#f59e0b';
                      ledGlow = ambientOn ? '0 0 8px #fde047' : '0 0 5px #f59e0b';
                    } else {
                      ledLit = true;
                      ledColor = ambientOn ? '#a7f3d0' : '#22c55e';
                      ledGlow = ambientOn ? '0 0 9px #6ee7b7' : '0 0 5px #22c55e';
                    }
                  }

                  const isCompactJack = activeDevice.id === 'managed-32p';

                  return (
                    <button
                      key={port.index}
                      type="button"
                      data-testid={`vhub-port-${port.index}`}
                      onClick={() => setSelectedPortIdx(port.index)}
                      title={`${port.name}${port.aliasKo ? ` · ${isKo ? port.aliasKo : port.aliasEn}` : ''} (${port.operUp ? `${port.speedMbps}Mbps` : 'DOWN'})${port.isDummyHubSuspect ? ' · Dummy Hub Suspect' : ''}`}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-[3px] cursor-pointer transition-all focus:outline-none ${
                        isSelected
                          ? isTargetBeaconing && ledLit
                            ? 'ring-2 ring-amber-300 bg-amber-400/20 z-20'
                            : 'ring-2 ring-sky-400 bg-sky-400/15 z-20'
                          : 'hover:ring-1 hover:ring-cyan-300/80 hover:bg-cyan-400/10 z-10'
                      }`}
                      style={{
                        left: `${port.overlay.cx}%`,
                        top: `${port.overlay.cy}%`,
                        width: `${port.overlay.w}%`,
                        height: `${port.overlay.h}%`,
                      }}
                    >
                      {/* Link/Activity LED dot positioned cleanly at top bezel */}
                      <span
                        className={`absolute rounded-full pointer-events-none transition-colors duration-75 ${
                          isCompactJack ? 'w-[5px] h-[5px] sm:w-[6px] sm:h-[6px] top-[1px] left-[2px]' : 'w-2 h-2 sm:w-2.5 sm:h-2.5 top-[4%] left-[8%]'
                        }`}
                        style={{
                          backgroundColor: ledColor,
                          boxShadow: ledGlow,
                        }}
                      />
                      {/* Secondary locator / PoE / error flasher dot on right bezel */}
                      {(isTargetBeaconing || port.poeActive || hasError) && (
                        <span
                          className={`absolute rounded-full pointer-events-none transition-colors duration-75 ${
                            isCompactJack ? 'w-[5px] h-[5px] sm:w-[6px] sm:h-[6px] top-[1px] right-[2px]' : 'w-2 h-2 sm:w-2.5 sm:h-2.5 top-[4%] right-[8%]'
                          }`}
                          style={{
                            backgroundColor: isTargetBeaconing
                              ? ledLit
                                ? pattern === 'poe_fault'
                                  ? '#fda4af'
                                  : '#fef08a'
                                : '#1e293b'
                              : hasError
                              ? '#f97316'
                              : '#38bdf8',
                            boxShadow:
                              isTargetBeaconing && ledLit
                                ? pattern === 'poe_fault'
                                  ? '0 0 12px #fb7185'
                                  : '0 0 14px #fde047'
                                : hasError
                                ? '0 0 6px #f97316'
                                : port.poeActive
                                ? '0 0 6px #38bdf8'
                                : 'none',
                          }}
                        />
                      )}
                      {/* Centered pulse halo on the actively located port */}
                      {isTargetBeaconing && ledLit && (
                        <span
                          className={`absolute inset-0 rounded-[3px] pointer-events-none ${
                            pattern === 'poe_fault'
                              ? 'bg-rose-400/25 shadow-[inset_0_0_10px_rgba(251,113,133,0.8)]'
                              : patternMeta.isLocatorBeacon
                              ? 'bg-amber-300/25 shadow-[inset_0_0_10px_rgba(251,191,36,0.9)]'
                              : 'bg-emerald-400/20 shadow-[inset_0_0_8px_rgba(52,211,153,0.7)]'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Blink Pattern Waveform Timeline Strip */}
            <div className="px-3 py-2 bg-slate-950/90 border-t border-slate-800/90 flex flex-wrap items-center gap-3 text-[10.5px]">
              <div className="flex items-center gap-2 shrink-0 text-slate-200 font-mono">
                <span
                  data-testid="vhub-live-led-bulb"
                  className="w-3.5 h-3.5 rounded-full border border-white/20 transition-all duration-75"
                  style={{
                    backgroundColor:
                      isSimRunning && ledState.on
                        ? pattern === 'poe_fault'
                          ? '#fb7185'
                          : patternMeta.isLocatorBeacon
                          ? '#fbbf24'
                          : '#34d399'
                        : '#1e293b',
                    boxShadow:
                      isSimRunning && ledState.on
                        ? pattern === 'poe_fault'
                          ? '0 0 12px #f43f5e'
                          : patternMeta.isLocatorBeacon
                          ? '0 0 14px #fbbf24'
                          : '0 0 12px #34d399'
                        : 'none',
                  }}
                />
                <span className="font-bold text-amber-300">{selectedPort.name}</span>
                <span className="text-slate-400">
                  {isKo ? patternMeta.shortKo : patternMeta.shortEn} · {(patternMeta.cycleMs / 1000).toFixed(2)}s
                </span>
              </div>

              {/* Waveform bar synced with Go hub_port_locator.go timings */}
              <div className="flex-1 min-w-[160px] h-5 rounded bg-slate-900 border border-slate-800 relative overflow-hidden">
                {patternMeta.highSegments.map(([s, e], i) => (
                  <div
                    key={i}
                    className={`absolute top-1 bottom-1 rounded-[2px] ${
                      pattern === 'poe_fault'
                        ? 'bg-rose-500/80'
                        : patternMeta.isLocatorBeacon
                        ? 'bg-amber-400/85'
                        : 'bg-emerald-400/80'
                    }`}
                    style={{
                      left: `${(s / patternMeta.cycleMs) * 100}%`,
                      width: `${Math.max(1.5, ((e - s) / patternMeta.cycleMs) * 100)}%`,
                    }}
                  />
                ))}
                {/* Live playhead cursor */}
                <div
                  className="absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_6px_#fff]"
                  style={{ left: `${ledState.progressPct}%` }}
                />
              </div>

              <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                {isSimRunning
                  ? ledState.on
                    ? 'LED HIGH'
                    : 'LED LOW'
                  : isKo
                  ? '일시정지'
                  : 'PAUSED'}
              </span>
            </div>
          </div>

          {/* Blink Pattern Controls Bar */}
          <div className={`p-3 rounded-xl border ${cardCls} space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {VIRTUAL_BLINK_PATTERNS.map((p) => {
                  const active = pattern === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      data-testid={`vhub-pattern-${p.id}`}
                      onClick={() => handleSelectPattern(p.id)}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-bold cursor-pointer transition-colors ${
                        active
                          ? p.id === 'poe_fault'
                            ? 'bg-rose-600 border-rose-500 text-white'
                            : p.isLocatorBeacon
                            ? 'bg-amber-500 border-amber-400 text-slate-950'
                            : 'bg-emerald-600 border-emerald-500 text-white'
                          : isLight
                          ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                          : 'bg-black/30 border-slate-700 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {isKo ? p.labelKo : p.labelEn}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <select
                  aria-label={isKo ? '점멸 속도' : 'Blink speed'}
                  value={speedMult}
                  onChange={(e) => setSpeedMult(Number(e.target.value))}
                  className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer outline-none ${
                    isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-slate-700 text-slate-100'
                  }`}
                >
                  <option value={0.5}>0.5×</option>
                  <option value={1}>1× ({isKo ? '실제 속도' : 'Real'})</option>
                  <option value={2}>2×</option>
                </select>

                <select
                  aria-label={isKo ? '지속 시간' : 'Duration'}
                  value={durationSec}
                  onChange={(e) => {
                    const nextSec = Number(e.target.value);
                    setDurationSec(nextSec);
                    autoStopAtRef.current = isSimRunning && nextSec > 0 ? Date.now() + nextSec * 1000 : null;
                  }}
                  className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer outline-none ${
                    isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-slate-700 text-slate-100'
                  }`}
                >
                  <option value={0}>{isKo ? '연속 반복' : 'Continuous'}</option>
                  <option value={10}>10s</option>
                  <option value={15}>15s</option>
                  <option value={25}>25s</option>
                </select>

                <button
                  type="button"
                  data-testid="vhub-sim-toggle-btn"
                  onClick={handleToggleStartStop}
                  className={`px-3 py-1 rounded-md text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
                    isSimRunning
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  }`}
                >
                  {isSimRunning ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      <span>{isKo ? '점멸 정지' : 'Stop'}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3 fill-current" />
                      <span>{isKo ? '점멸 시작' : 'Start'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <p className={`text-[11px] ${mutedCls}`}>
              {isKo ? patternMeta.descKo : patternMeta.descEn}
            </p>
          </div>

          {/* Two-Column Device Info & Selected Port Details */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Device Metadata Card */}
            <div className={`p-3.5 rounded-xl border space-y-2.5 ${cardCls}`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-xs font-bold flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                  <span>{isKo ? '장치 하드웨어 정보' : 'Device Hardware Info'}</span>
                </h3>
                <div className="flex items-center gap-1.5 text-[10px] font-mono">
                  <span className={activeDevice.snmpVersion ? 'text-emerald-500 font-bold' : mutedCls}>
                    SNMP {activeDevice.snmpVersion ? '✓' : '—'}
                  </span>
                  <span className={activeDevice.vlanCapable ? 'text-cyan-500 font-bold' : mutedCls}>
                    VLAN {activeDevice.vlanCapable ? '✓' : '—'}
                  </span>
                  <span className={activeDevice.lldpCapable ? 'text-sky-500 font-bold' : mutedCls}>
                    LLDP {activeDevice.lldpCapable ? '✓' : '—'}
                  </span>
                  <span className={activeDevice.tdrCapable ? 'text-amber-500 font-bold' : mutedCls}>
                    TDR {activeDevice.tdrCapable ? '✓' : '—'}
                  </span>
                </div>
              </div>

              <p className={`text-[11px] leading-relaxed ${mutedCls}`}>
                {isKo ? activeDevice.descriptionKo : activeDevice.descriptionEn}
              </p>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className={`block text-[10px] ${mutedCls}`}>{isKo ? '제조사 / PEN' : 'Vendor / PEN'}</span>
                  <span className="font-semibold">
                    {activeDevice.vendorName}
                    {activeDevice.vendorPen ? ` (${activeDevice.vendorPen})` : ''}
                  </span>
                </div>
                <div>
                  <span className={`block text-[10px] ${mutedCls}`}>{isKo ? '모델명 / S/N' : 'Model / Serial'}</span>
                  <span className="font-mono">{activeDevice.modelCode} · {activeDevice.serialNumber}</span>
                </div>
                <div>
                  <span className={`block text-[10px] ${mutedCls}`}>{isKo ? '펌웨어 / OS' : 'Firmware / OS'}</span>
                  <span className="font-mono">{activeDevice.firmware}</span>
                </div>
                <div>
                  <span className={`block text-[10px] ${mutedCls}`}>{isKo ? '관리 IP / 가동시간' : 'Mgmt IP / Uptime'}</span>
                  <span className="font-mono tabular-nums">
                    {activeDevice.mgmtIp || (isKo ? '없음 (L2 전용)' : 'None (L2 only)')} ·{' '}
                    {isKo ? activeDevice.uptimeTextKo : activeDevice.uptimeTextEn}
                  </span>
                </div>
              </div>

              {/* Compact Telemetry Summary */}
              <div className={`pt-2 border-t flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums ${borderCls}`}>
                <span className="flex items-center gap-1">
                  <Cable className="w-3.5 h-3.5 text-emerald-500" />
                  UP {stats.upCount}/{activeDevice.ports.length}
                </span>
                <span className="flex items-center gap-1">
                  <Thermometer className="w-3.5 h-3.5 text-sky-500" />
                  {activeDevice.tempC}°C
                </span>
                {typeof activeDevice.cpuPercent === 'number' && (
                  <span className="flex items-center gap-1">
                    <Cpu className="w-3.5 h-3.5 text-cyan-500" />
                    CPU {activeDevice.cpuPercent}%
                  </span>
                )}
                {activeDevice.poeBudgetWatts && (
                  <span className="flex items-center gap-1">
                    <Power className="w-3.5 h-3.5 text-amber-500" />
                    PoE {stats.poeSum}/{activeDevice.poeBudgetWatts}W
                  </span>
                )}
                {stats.suspectPorts > 0 && (
                  <span className="flex items-center gap-1 text-amber-500 font-bold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {isKo ? `더미허브 의심 ${stats.suspectPorts}` : `${stats.suspectPorts} Hub Suspect`}
                  </span>
                )}
                {stats.errPorts > 0 && (
                  <span className="text-rose-500 font-bold">
                    {isKo ? `에러 포트 ${stats.errPorts}` : `${stats.errPorts} Err`}
                  </span>
                )}
              </div>
            </div>

            {/* Selected Port Inspector & Interactive Fault/LAN Controls */}
            <div className={`p-3.5 rounded-xl border space-y-2.5 ${cardCls}`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Shield className={`w-3.5 h-3.5 shrink-0 ${selectedPort.operUp ? 'text-emerald-500' : mutedCls}`} />
                  <h3 className="text-xs font-bold font-mono">
                    {selectedPort.name}
                  </h3>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded font-mono ${
                      selectedPort.operUp
                        ? selectedPort.speedMbps <= 100
                          ? 'bg-amber-500/20 text-amber-500'
                          : 'bg-emerald-500/20 text-emerald-500'
                        : 'bg-slate-500/20 text-slate-400'
                    }`}
                  >
                    {selectedPort.operUp
                      ? `${selectedPort.speedMbps >= 1000 ? `${selectedPort.speedMbps / 1000}G` : `${selectedPort.speedMbps}M`} ${selectedPort.duplex.toUpperCase()}`
                      : 'LINK DOWN'}
                  </span>
                  {selectedPort.isDummyHubSuspect && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500">
                      {isKo ? '더미허브 의심' : 'Hub Suspect'}
                    </span>
                  )}
                </div>

                {!isEditingLive && (
                  <div className="flex items-center gap-1 flex-wrap">
                    <button
                      type="button"
                      data-testid="vhub-toggle-link-btn"
                      onClick={() =>
                        mutateSelectedPort((p) => ({
                          ...p,
                          operUp: !p.operUp,
                          speedMbps: !p.operUp ? (p.kind === 'sfp_plus' ? 10000 : 1000) : 0,
                          rxMbps: !p.operUp ? 12.4 : 0,
                          txMbps: !p.operUp ? 6.2 : 0,
                        }))
                      }
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${borderCls} hover:opacity-80`}
                    >
                      <Unplug className="w-3 h-3" />
                      {selectedPort.operUp ? (isKo ? '링크 끊기' : 'Unplug') : (isKo ? '연결' : 'Link Up')}
                    </button>
                    {selectedPort.operUp && selectedPort.kind === 'rj45' && (
                      <button
                        type="button"
                        onClick={() =>
                          mutateSelectedPort((p) => ({
                            ...p,
                            speedMbps: p.speedMbps <= 100 ? 1000 : 100,
                          }))
                        }
                        className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${borderCls} hover:opacity-80`}
                      >
                        {selectedPort.speedMbps <= 100 ? '1G' : '100M'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        mutateSelectedPort((p) => ({
                          ...p,
                          inErrors: p.inErrors > 0 ? 0 : 28,
                        }))
                      }
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${borderCls} hover:opacity-80`}
                    >
                      {selectedPort.inErrors > 0
                        ? isKo
                          ? '오류 초기화'
                          : 'Clear Err'
                        : isKo
                        ? '오류 시뮬'
                        : 'Sim Err'}
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                <div>
                  <span className={`block text-[10px] ${mutedCls}`}>{isKo ? '설명 / 별칭' : 'Alias'}</span>
                  <span className="font-semibold">
                    {(isKo ? selectedPort.aliasKo : selectedPort.aliasEn) || '—'}
                  </span>
                </div>
                <div>
                  <span className={`block text-[10px] ${mutedCls}`}>{isKo ? '연결 단말' : 'Connected Host'}</span>
                  <span className="font-mono">
                    {selectedPort.connectedHost || selectedPort.connectedIp || '—'}
                  </span>
                </div>
                <div>
                  <span className={`block text-[10px] ${mutedCls}`}>IP / RTT</span>
                  <span className="font-mono tabular-nums">
                    {selectedPort.connectedIp || '—'}
                    {selectedPort.connectedRttMs ? ` (${selectedPort.connectedRttMs}ms)` : ''}
                  </span>
                </div>
                <div>
                  <span className={`block text-[10px] ${mutedCls}`}>VLAN / MACs</span>
                  <span className="font-mono tabular-nums">
                    {activeDevice.vlanCapable ? `V${selectedPort.vlanId ?? 1}` : 'N/A'} · {selectedPort.macCount} MAC
                  </span>
                </div>
                <div>
                  <span className={`block text-[10px] ${mutedCls}`}>Rx / Tx / Err</span>
                  <span className="font-mono tabular-nums">
                    {selectedPort.rxMbps}/{selectedPort.txMbps}M ·{' '}
                    <span className={selectedPort.inErrors + selectedPort.outErrors > 0 ? 'text-rose-500 font-bold' : ''}>
                      {selectedPort.inErrors + selectedPort.outErrors} err
                    </span>
                  </span>
                </div>
                <div>
                  <span className={`block text-[10px] ${mutedCls}`}>
                    <Gauge className="w-3 h-3 inline mr-0.5" />
                    {isKo ? '케이블 길이 (TDR)' : 'Cable Length'}
                  </span>
                  <span className="font-mono tabular-nums">
                    {activeDevice.tdrCapable
                      ? selectedPort.cableLengthM
                        ? `~${selectedPort.cableLengthM} m`
                        : '—'
                      : isKo
                      ? '측정 불가 (비관리형)'
                      : 'N/A (Unmanaged)'}
                  </span>
                </div>
              </div>

              {/* TDR CLI or Real LAN Beacon Action */}
              {tdrInfo.cmd && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-start gap-1.5 flex-1 min-w-0">
                    <Terminal className="w-3.5 h-3.5 text-cyan-500 shrink-0 mt-1" />
                    <pre
                      className={`flex-1 min-w-0 text-[9.5px] font-mono p-1.5 rounded overflow-x-auto ${
                        isLight ? 'bg-white border border-slate-200 text-slate-800' : 'bg-black/45 text-cyan-200'
                      }`}
                    >
                      {tdrInfo.cmd}
                    </pre>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyTdr()}
                    className={`p-1.5 rounded border shrink-0 cursor-pointer ${borderCls}`}
                    title={isKo ? 'TDR 명령어 복사' : 'Copy TDR command'}
                  >
                    {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              {/* Optional Real LAN UDP Pulse Trigger synced with chosen pattern */}
              <div className={`pt-2 border-t flex flex-wrap items-center gap-2 ${borderCls}`}>
                <input
                  type="text"
                  value={realTargetIpInput}
                  onChange={(e) => setRealTargetIpInput(e.target.value)}
                  placeholder="192.168.0.x"
                  className={`flex-1 min-w-[130px] px-2 py-1 rounded border text-[11px] font-mono outline-none ${
                    isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-slate-700 text-slate-100'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => void handleRealBeaconToggle()}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0 ${
                    isRealBeaconing
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : isLight
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isRealBeaconing
                      ? isKo
                        ? '실제 전송 중단'
                        : 'Stop Real Pulse'
                      : isKo
                      ? '실제 LAN으로 같은 패턴 전송'
                      : 'Send Pattern to Real LAN'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Quick Jump Port Strip (accessible for narrow/130% text-scale screens) */}
          <div className="space-y-1.5">
            <div className={`text-[10.5px] font-bold uppercase tracking-wider ${mutedCls}`}>
              {isKo ? '전체 포트 빠른 선택' : 'Quick Port Selector'}
            </div>
            <div className="flex flex-wrap gap-1">
              {activeDevice.ports.map((port) => {
                const isSelected = port.index === selectedPort.index;
                const hasErr = port.inErrors + port.outErrors > 0;
                const cls = isSelected
                  ? 'bg-amber-500 border-amber-400 text-slate-950 font-extrabold'
                  : port.isDummyHubSuspect
                  ? isLight
                    ? 'bg-amber-50 border-dashed border-amber-500 text-amber-900'
                    : 'bg-amber-500/15 border-dashed border-amber-400/70 text-amber-200'
                  : hasErr
                  ? isLight
                    ? 'bg-rose-50 border-rose-400 text-rose-800'
                    : 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                  : port.operUp
                  ? isLight
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : isLight
                  ? 'bg-slate-100 border-slate-300 text-slate-500'
                  : 'bg-white/5 border-white/10 text-slate-500';
                return (
                  <button
                    key={port.index}
                    type="button"
                    onClick={() => setSelectedPortIdx(port.index)}
                    className={`min-w-[34px] px-1.5 py-1 rounded border text-[10px] font-mono tabular-nums cursor-pointer transition-colors ${cls}`}
                  >
                    {port.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
