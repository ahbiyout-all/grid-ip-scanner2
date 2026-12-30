import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Play } from 'lucide-react';
import {
  CONNECT_SCHEMES,
  ConnectScheme,
  buildCombinedTargetAddress,
  detectPreferredSchemeForPort,
  pickBestWebPorts,
} from '../services/ipPortConnectUtils';
import { copyTextToClipboard } from '../services/clipboard';
import { executeRemoteAction } from '../services/remoteActionService';

interface IpPortComboBarProps {
  ip: string;
  openPorts?: number[];
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
  showToast: (msg: string) => void;
  onOpenQuickConnectModal?: (ip: string, port: number) => void;
  compact?: boolean;
}

export const IpPortComboBar: React.FC<IpPortComboBarProps> = ({
  ip,
  openPorts,
  theme,
  lang,
  showToast,
  onOpenQuickConnectModal,
  compact = false,
}) => {
  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';

  const best = pickBestWebPorts(openPorts);
  const [portInput, setPortInput] = useState<string>(String(best.primaryComboPort));
  const [scheme, setScheme] = useState<ConnectScheme>(() =>
    detectPreferredSchemeForPort(best.primaryComboPort)
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const nextBest = pickBestWebPorts(openPorts);
    setPortInput(String(nextBest.primaryComboPort));
    setScheme(detectPreferredSchemeForPort(nextBest.primaryComboPort));
    setCopied(false);
  }, [ip, (openPorts || []).join(',')]);

  const target = buildCombinedTargetAddress({
    ip,
    port: portInput,
    scheme,
  });

  const handleCopyHostPort = async () => {
    if (!target.valid) return;
    const text = target.isBrowserOpenable ? target.fullUrl : target.hostPort;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
      showToast(
        isKo
          ? `📋 조합 주소 복사됨: ${text}`
          : `📋 Copied combined address: ${text}`
      );
    } else {
      showToast(
        isKo
          ? '⚠️ 클립보드 복사에 실패했습니다. 브라우저 권한을 확인하세요.'
          : '⚠️ Failed to copy address. Please check clipboard permissions.'
      );
    }
  };

  const handleConnect = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!target.valid || target.port === null) {
      showToast(
        isKo
          ? '⚠️ 유효한 포트 번호(1~65535)를 입력하세요.'
          : '⚠️ Enter a valid port number (1–65535).'
      );
      return;
    }

    if (target.scheme === 'http') {
      const res = await executeRemoteAction(ip, 'web', target.port);
      showToast(res.message);
      return;
    }
    if (target.scheme === 'https') {
      const res = await executeRemoteAction(ip, 'web_ssl', target.port);
      showToast(res.message);
      return;
    }
    if (target.scheme === 'ssh') {
      const res = await executeRemoteAction(ip, 'ssh', target.port);
      showToast(res.message);
      return;
    }
    if (target.scheme === 'rdp') {
      const res = await executeRemoteAction(ip, 'rdp', target.port);
      showToast(res.message);
      return;
    }
    if (target.scheme === 'smb') {
      const res = await executeRemoteAction(ip, 'smb', target.port);
      showToast(res.message);
      return;
    }

    const ok = await copyTextToClipboard(target.fullUrl);
    showToast(
      ok
        ? isKo
          ? `📋 연결 주소 복사됨: ${target.fullUrl}`
          : `📋 Copied connection URI: ${target.fullUrl}`
        : isKo
        ? '⚠️ 클립보드 복사에 실패했습니다. 브라우저 권한을 확인하세요.'
        : '⚠️ Failed to copy URI. Check browser clipboard permissions.'
    );
  };

  return (
    <div
      className={`rounded-xl border ${compact ? 'p-2 space-y-1.5' : 'p-2.5 space-y-2'} ${
        theme === 'beige'
          ? 'bg-[#f5ebd6]/65 border-[#d9c198]'
          : theme === 'white'
          ? 'bg-slate-50 border-slate-200'
          : theme === 'gray'
          ? 'bg-slate-800/70 border-slate-600/80'
          : 'bg-zinc-950/60 border-zinc-800'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[10px] font-black uppercase tracking-wider ${
            isLight ? 'text-slate-600' : 'text-zinc-400'
          }`}
        >
          {isKo ? 'IP : 포트 조합 접속' : 'IP : Port Combo Connect'}
        </span>
        {onOpenQuickConnectModal && (
          <button
            type="button"
            onClick={() => onOpenQuickConnectModal(ip, target.port ?? best.primaryComboPort)}
            className={`text-[9.5px] font-bold hover:underline cursor-pointer ${
              isLight ? 'text-sky-700' : 'text-sky-400'
            }`}
          >
            {isKo ? '상세 조합' : 'More'}
          </button>
        )}
      </div>

      <form onSubmit={handleConnect} className="flex items-center gap-1">
        <select
          aria-label={isKo ? '프로토콜 선택' : 'Select protocol'}
          value={scheme}
          onChange={(e) => setScheme(e.target.value as ConnectScheme)}
          className={`h-7 px-1 rounded-lg border font-mono text-[10px] font-bold shrink-0 focus:outline-none ${
            isLight
              ? 'bg-white border-slate-300 text-slate-800'
              : 'bg-slate-900 border-slate-700 text-slate-200'
          }`}
        >
          {CONNECT_SCHEMES.map((sch) => (
            <option key={sch.value} value={sch.value}>
              {sch.label}
            </option>
          ))}
        </select>
        <input
          type="text"
          inputMode="numeric"
          aria-label={isKo ? '접속 포트 입력' : 'Target port'}
          placeholder="8080"
          value={portInput}
          onChange={(e) => setPortInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
          className={`h-7 w-[58px] px-1.5 rounded-lg border font-mono text-[10.5px] font-bold tabular-nums shrink-0 focus:outline-none ${
            target.error === 'invalid_port'
              ? 'border-rose-500 bg-rose-500/10 text-rose-400'
              : isLight
              ? 'bg-white border-slate-300 text-slate-900'
              : 'bg-slate-900 border-slate-700 text-sky-300'
          }`}
        />
        <button
          type="button"
          disabled={!target.valid}
          onClick={handleCopyHostPort}
          title={target.valid ? `${target.fullUrl} (${isKo ? '복사' : 'Copy'})` : ''}
          className={`h-7 px-1.5 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 transition-colors ${
            isLight
              ? 'bg-white border-slate-300 hover:bg-slate-100 text-slate-700'
              : 'bg-slate-900 border-slate-700 hover:bg-slate-800 text-slate-300'
          }`}
        >
          {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
        </button>
        <button
          type="submit"
          disabled={!target.valid}
          className="h-7 flex-1 min-w-[54px] px-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-black text-[10px] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
          title={target.valid ? target.fullUrl : ''}
        >
          {target.isBrowserOpenable ? (
            <ExternalLink className="w-3 h-3 shrink-0" />
          ) : (
            <Play className="w-3 h-3 shrink-0" />
          )}
          <span>{isKo ? '접속' : 'Open'}</span>
        </button>
      </form>

      <div
        className={`font-mono text-[10px] truncate ${
          target.valid
            ? isLight
              ? 'text-sky-800'
              : 'text-sky-300/90'
            : 'text-rose-400'
        }`}
        title={target.valid ? target.fullUrl : undefined}
      >
        {target.valid
          ? target.fullUrl
          : isKo
          ? '포트 번호 1~65535 입력'
          : 'Enter port 1–65535'}
      </div>
    </div>
  );
};
