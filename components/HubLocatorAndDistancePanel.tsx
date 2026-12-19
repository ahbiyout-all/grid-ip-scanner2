import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Copy,
  Check,
  Radio,
  Ruler,
  Square,
  Terminal,
} from 'lucide-react';
import {
  estimateHubDistance,
  HubDistanceEstimate,
  isStrictIpv4Address,
  PortBeaconPattern,
  PortBeaconResult,
  stopHubPortBeacon,
  triggerHubPortBeacon,
} from '../services/hubDistanceAndLocatorUtils';
import { copyTextToClipboard } from '../services/clipboard';

export interface HubLocatorAndDistancePanelProps {
  targetIp: string;
  targetLabel?: string;
  portName?: string;
  targetRttMs?: number;
  gatewayRttMs?: number;
  jitterMs?: number;
  hopCount?: number;
  unmanagedHubHops?: number;
  linkSpeedMbps?: number;
  vendorId?: number;
  sysObjectId?: string;
  sysDescr?: string;
  vendorName?: string;
  compact?: boolean;
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
  onStatusToast?: (msg: string) => void;
}

export const HubLocatorAndDistancePanel: React.FC<HubLocatorAndDistancePanelProps> = ({
  targetIp,
  targetLabel,
  portName,
  targetRttMs,
  gatewayRttMs,
  jitterMs,
  hopCount = 1,
  unmanagedHubHops = 0,
  linkSpeedMbps,
  vendorId,
  sysObjectId,
  sysDescr,
  vendorName,
  compact = false,
  theme,
  lang,
  onStatusToast,
}) => {
  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';

  const [pattern, setPattern] = useState<PortBeaconPattern>('double_blink');
  const [durationSec, setDurationSec] = useState<number>(15);
  const [isBeaconing, setIsBeaconing] = useState(false);
  const [remainingSec, setRemainingSec] = useState(0);
  const [lastResult, setLastResult] = useState<PortBeaconResult | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [showHonestyNote, setShowHonestyNote] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const activeSessionRef = useRef<string | undefined>(undefined);
  const isBeaconingRef = useRef<boolean>(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const estimate: HubDistanceEstimate = useMemo(
    () =>
      estimateHubDistance({
        targetRttMs,
        gatewayRttMs,
        jitterMs,
        hopCount,
        unmanagedHubHops,
        linkSpeedMbps,
        portName,
        vendorId,
        sysObjectId,
        sysDescr,
        vendorName,
      }),
    [
      targetRttMs,
      gatewayRttMs,
      jitterMs,
      hopCount,
      unmanagedHubHops,
      linkSpeedMbps,
      portName,
      vendorId,
      sysObjectId,
      sysDescr,
      vendorName,
    ]
  );

  // Stop any running beacon on target change or unmount (no spurious POST when idle)
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (abortRef.current) abortRef.current.abort();
      if (isBeaconingRef.current || activeSessionRef.current) {
        isBeaconingRef.current = false;
        void stopHubPortBeacon({ sessionId: activeSessionRef.current, targetIp });
        activeSessionRef.current = undefined;
      }
    };
  }, [targetIp]);

  const clearCountdown = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRemainingSec(0);
  };

  const handleStopBeacon = async () => {
    clearCountdown();
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    const sid = activeSessionRef.current;
    activeSessionRef.current = undefined;
    isBeaconingRef.current = false;
    setIsBeaconing(false);
    await stopHubPortBeacon({ sessionId: sid, targetIp });
    onStatusToast?.(
      isKo ? `${targetIp} 포트 LED 점멸 신호 중단됨` : `Stopped LED beacon for ${targetIp}`
    );
  };

  const handleStartBeacon = async () => {
    if (isBeaconing || !targetIp || targetIp.startsWith('unmanaged-hub::') || targetIp.startsWith('lldp:')) {
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    isBeaconingRef.current = true;
    setIsBeaconing(true);
    setLastResult(null);
    setRemainingSec(durationSec);

    const endAt = Date.now() + durationSec * 1000;
    timerRef.current = setInterval(() => {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0 && timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }, 250);

    const res = await triggerHubPortBeacon({
      targetIp,
      pattern,
      durationSec,
      portHint: portName,
      signal: controller.signal,
    });

    clearCountdown();
    activeSessionRef.current = undefined;
    isBeaconingRef.current = false;
    abortRef.current = null;
    setIsBeaconing(false);
    setLastResult(res);

    if (res.success) {
      onStatusToast?.(
        isKo
          ? `${targetIp}로 LED 점멸 신호 ${res.packetsSent}패킷 전송 완료`
          : `Sent ${res.packetsSent} LED beacon packets to ${targetIp}`
      );
    } else if (!res.stopped && res.error) {
      onStatusToast?.(
        isKo
          ? `LED 점멸 신호 실패: ${res.error}`
          : `LED beacon failed: ${res.error}`
      );
    }
  };

  const handleCopyTdr = async () => {
    if (!estimate.tdrCliCommand) return;
    await copyTextToClipboard(estimate.tdrCliCommand);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1600);
    onStatusToast?.(isKo ? 'TDR 케이블 진단 명령어 복사됨' : 'TDR command copied');
  };

  const dividerCls = isLight ? 'border-slate-200' : 'border-slate-800';
  const mutedCls =
    theme === 'beige'
      ? 'text-[#7c6244]'
      : theme === 'white'
      ? 'text-slate-600'
      : 'text-slate-400';
  const bandToneCls =
    estimate.band === 'same_rack'
      ? isLight
        ? 'text-emerald-700'
        : 'text-emerald-400'
      : estimate.band === 'same_floor_lan'
      ? isLight
        ? 'text-sky-700'
        : 'text-sky-400'
      : estimate.band === 'cross_floor_uplink' || estimate.band === 'wireless_or_congested'
      ? isLight
        ? 'text-amber-800'
        : 'text-amber-400'
      : mutedCls;

  const canBeacon =
    Boolean(targetIp) &&
    !targetIp.startsWith('unmanaged-hub::') &&
    !targetIp.startsWith('lldp:') &&
    isStrictIpv4Address(targetIp);

  return (
    <div
      data-testid="hub-locator-distance-panel"
      className={`${compact ? 'p-2.5 rounded-lg border' : `pb-3 border-b`} ${dividerCls} space-y-2.5`}
    >
      {/* Distance Estimation Section */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-semibold text-[11.5px] flex items-center gap-1.5">
            <Ruler className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span>{isKo ? '허브 거리 추정 · 케이블 진단' : 'Hub Distance & Cable Diag'}</span>
          </span>
          <button
            type="button"
            onClick={() => setShowHonestyNote((v) => !v)}
            className={`text-[10px] underline cursor-pointer ${mutedCls}`}
          >
            {showHonestyNote
              ? isKo
                ? '설명 닫기'
                : 'Hide note'
              : isKo
              ? '정확도 안내'
              : 'Accuracy'}
          </button>
        </div>

        <div className={`text-[11px] font-mono tabular-nums font-bold ${bandToneCls}`}>
          {isKo ? estimate.headlineKo : estimate.headlineEn}
        </div>
        <div className={`text-[10.5px] leading-snug ${mutedCls}`}>
          {isKo ? estimate.estimatedRangeKo : estimate.estimatedRangeEn}
          {estimate.deltaRttMs !== undefined && (
            <span className="font-mono tabular-nums ml-1.5">
              (ΔGW {estimate.deltaRttMs >= 0 ? `+${estimate.deltaRttMs}` : estimate.deltaRttMs}ms)
            </span>
          )}
        </div>

        {showHonestyNote && (
          <p
            className={`text-[10.5px] leading-relaxed p-2 rounded border ${dividerCls} ${
              isLight ? 'bg-slate-50 text-slate-700' : 'bg-white/[0.03] text-slate-300'
            }`}
          >
            {isKo ? estimate.honestyNoteKo : estimate.honestyNoteEn}
          </p>
        )}

        {/* Vendor TDR Cable Diagnostics Hint */}
        <div
          className={`p-2 rounded border text-[10.5px] space-y-1 ${dividerCls} ${
            isLight ? 'bg-slate-50/80' : 'bg-black/25'
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-semibold flex items-center gap-1">
              <Terminal className="w-3 h-3 text-cyan-500 shrink-0" />
              <span>
                {estimate.tdrVendorEntry
                  ? `${estimate.tdrVendorEntry.vendor} (PEN ${estimate.tdrVendorEntry.pen})`
                  : isKo
                  ? 'TDR 케이블 실측 안내'
                  : 'TDR Cable Test'}
              </span>
            </span>
            <span
              className={`font-mono text-[9.5px] font-bold ${
                estimate.tdrSupport === 'snmp_mib'
                  ? 'text-emerald-500'
                  : estimate.tdrSupport === 'cli_only'
                  ? 'text-cyan-500'
                  : mutedCls
              }`}
            >
              {estimate.tdrSupport === 'snmp_mib'
                ? 'SNMP TDR'
                : estimate.tdrSupport === 'cli_only'
                ? 'CLI TDR'
                : estimate.tdrSupport === 'web_only'
                ? 'WEB UI'
                : 'N/A'}
            </span>
          </div>
          <p className={`text-[10px] leading-snug ${mutedCls}`}>
            {isKo ? estimate.tdrGuidanceKo : estimate.tdrGuidanceEn}
          </p>
          {estimate.tdrCliCommand && (
            <div className="flex items-start justify-between gap-2 pt-0.5">
              <pre
                className={`flex-1 min-w-0 font-mono text-[9.5px] leading-tight p-1.5 rounded overflow-x-auto ${
                  isLight ? 'bg-white border border-slate-200 text-slate-800' : 'bg-black/45 text-cyan-200'
                }`}
              >
                {estimate.tdrCliCommand}
              </pre>
              <button
                type="button"
                onClick={() => void handleCopyTdr()}
                title={isKo ? '명령어 복사' : 'Copy command'}
                className={`p-1.5 rounded border shrink-0 cursor-pointer ${dividerCls} hover:opacity-80`}
              >
                {copiedCmd ? (
                  <Check className="w-3 h-3 text-emerald-500" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Physical Port LED Blink Locator */}
      {canBeacon && (
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-semibold text-[11.5px] flex items-center gap-1.5">
              <Radio className={`w-3.5 h-3.5 shrink-0 ${isBeaconing ? 'text-amber-500 animate-pulse' : 'text-amber-500'}`} />
              <span>{isKo ? '현장 허브 포트 LED 점멸 확인' : 'Port LED Blink Locator'}</span>
            </span>
            <span className={`font-mono tabular-nums text-[10px] ${mutedCls}`}>
              {portName ? portName : targetLabel || targetIp}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <select
              aria-label={isKo ? '점멸 패턴' : 'Blink pattern'}
              value={pattern}
              disabled={isBeaconing}
              onChange={(e) => setPattern(e.target.value as PortBeaconPattern)}
              className={`px-2 py-1 rounded border text-[10.5px] font-medium outline-none cursor-pointer ${
                isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-slate-700 text-slate-100'
              }`}
            >
              <option value="double_blink">{isKo ? '2연타 점멸 (추천)' : 'Double-Blink'}</option>
              <option value="steady_fast">{isKo ? '규칙 빠른 점멸' : 'Steady Fast'}</option>
              <option value="sos_pulse">{isKo ? 'SOS 리듬 (밀집 랙)' : 'SOS Rhythm'}</option>
            </select>

            <select
              aria-label={isKo ? '지속 시간' : 'Duration'}
              value={durationSec}
              disabled={isBeaconing}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              className={`px-1.5 py-1 rounded border text-[10.5px] font-mono outline-none cursor-pointer ${
                isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-slate-700 text-slate-100'
              }`}
            >
              <option value={10}>10s</option>
              <option value={15}>15s</option>
              <option value={25}>25s</option>
            </select>

            {isBeaconing ? (
              <button
                type="button"
                data-testid="hub-beacon-stop-btn"
                onClick={() => void handleStopBeacon()}
                className="flex-1 min-w-[100px] px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3 h-3 shrink-0 fill-current" />
                <span className="font-mono tabular-nums">
                  {isKo ? `중단 (${remainingSec}s)` : `Stop (${remainingSec}s)`}
                </span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="hub-beacon-start-btn"
                onClick={() => void handleStartBeacon()}
                className="flex-1 min-w-[110px] px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 shrink-0" />
                <span>{isKo ? 'LED 신호 보내기' : 'Send LED Pulse'}</span>
              </button>
            )}
          </div>

          <p className={`text-[10px] leading-snug ${mutedCls}`}>
            {isBeaconing
              ? isKo
                ? `${targetIp}로 안전한 UDP 펄스를 전송 중입니다. 허브/스위치 앞면에서 같은 리듬으로 깜빡이는 포트 LED를 확인하세요.`
                : `Pulsing safe LAN packets to ${targetIp}. Spot the matching blinking RJ45 port LED on your switch or hub.`
              : lastResult?.success
              ? isKo
                ? `최근 전송: ${lastResult.packetsSent}패킷 (${Math.round(lastResult.elapsedMs / 1000)}초) 완료`
                : `Last run: ${lastResult.packetsSent} packets (${Math.round(lastResult.elapsedMs / 1000)}s)`
              : lastResult && !lastResult.success && !lastResult.stopped
              ? isKo
                ? `전송 오류: ${lastResult.error}`
                : `Error: ${lastResult.error}`
              : isKo
              ? '비관리형 허브에서도 SNMP 없이 Rx/Tx LED 점멸로 실제 연결 포트를 찾을 수 있습니다.'
              : 'Works on unmanaged hubs too — watch the Rx/Tx LED blink pattern to locate the physical port.'}
          </p>
        </div>
      )}
    </div>
  );
};
