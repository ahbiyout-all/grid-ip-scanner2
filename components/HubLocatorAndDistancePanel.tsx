import React, { useMemo, useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import { getVendorTdrGuidance } from '../services/hubDistanceAndLocatorUtils';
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
  portName,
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
  const [copiedCmd, setCopiedCmd] = useState(false);

  const tdr = useMemo(
    () =>
      getVendorTdrGuidance({
        portName,
        vendorId,
        sysObjectId,
        sysDescr,
        vendorName,
      }),
    [portName, vendorId, sysObjectId, sysDescr, vendorName]
  );

  const handleCopyTdr = async () => {
    if (!tdr.tdrCliCommand) return;
    const ok = await copyTextToClipboard(tdr.tdrCliCommand);
    if (ok) {
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1600);
      onStatusToast?.(isKo ? 'TDR 케이블 진단 명령어 복사됨' : 'TDR command copied');
    } else {
      onStatusToast?.(isKo ? '클립보드 복사에 실패했습니다.' : 'Failed to copy to clipboard.');
    }
  };

  const dividerCls = isLight ? 'border-slate-200' : 'border-slate-800';
  const mutedCls =
    theme === 'beige'
      ? 'text-[#7c6244]'
      : theme === 'white'
      ? 'text-slate-600'
      : 'text-slate-400';

  return (
    <div
      data-testid="hub-locator-distance-panel"
      className={`${compact ? 'p-2.5 rounded-lg border' : 'pb-3 border-b'} ${dividerCls}`}
    >
      <div
        className={`p-2 rounded border text-[10.5px] space-y-1 ${dividerCls} ${
          isLight ? 'bg-slate-50/80' : 'bg-black/25'
        }`}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-semibold flex items-center gap-1">
            <Terminal className="w-3 h-3 text-cyan-500 shrink-0" />
            <span>
              {tdr.tdrVendorEntry
                ? `${tdr.tdrVendorEntry.vendor} (PEN ${tdr.tdrVendorEntry.pen}) · ${isKo ? 'CLI 가이드' : 'CLI Guide'}`
                : isKo
                ? '참고용 TDR CLI 명령어 가이드 (직접 측정 불가)'
                : 'Reference TDR CLI Guide (No Direct Measure)'}
            </span>
          </span>
          <span
            className={`font-mono text-[9.5px] font-bold ${
              tdr.tdrSupport === 'snmp_mib'
                ? 'text-emerald-500'
                : tdr.tdrSupport === 'cli_only'
                ? 'text-cyan-500'
                : mutedCls
            }`}
          >
            {tdr.tdrSupport === 'snmp_mib'
              ? 'SNMP TDR'
              : tdr.tdrSupport === 'cli_only'
              ? 'CLI TDR'
              : tdr.tdrSupport === 'web_only'
              ? 'WEB UI'
              : 'N/A'}
          </span>
        </div>
        <p className={`text-[10px] leading-snug ${mutedCls}`}>
          {isKo ? tdr.tdrGuidanceKo : tdr.tdrGuidanceEn}
        </p>
        {tdr.tdrCliCommand && (
          <div className="flex items-start justify-between gap-2 pt-0.5">
            <pre
              className={`flex-1 min-w-0 font-mono text-[9.5px] leading-tight p-1.5 rounded overflow-x-auto ${
                isLight ? 'bg-white border border-slate-200 text-slate-800' : 'bg-black/45 text-cyan-200'
              }`}
            >
              {tdr.tdrCliCommand}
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
  );
};
