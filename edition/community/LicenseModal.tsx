import React, { useEffect } from 'react';
import { X, Sparkles, Check, ExternalLink, Lock, ShieldCheck } from 'lucide-react';
import { LicenseInfo, ResolvedFeatureGates } from '../../types';
import { FEATURE_ENTITLEMENT_CATALOG } from './index';
import { GITHUB_REPO_OWNER, GITHUB_REPO_NAME } from '../../services/updateChecker';

interface LicenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  license: LicenseInfo;
  featureGates: ResolvedFeatureGates;
  licenseKeyInput: string;
  setLicenseKeyInput: (val: string) => void;
  isLicenseBusy: boolean;
  onActivateLicense: () => void;
  onRefreshLease: () => void;
  onResetLicense: () => void;
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
  s: any;
  panelClass: string;
}

export const LicenseModal: React.FC<LicenseModalProps> = ({
  isOpen,
  onClose,
  featureGates,
  theme,
  lang,
  s,
  panelClass,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isBeige = theme === 'beige';
  const isWhite = theme === 'white';
  const isKo = lang === 'ko';
  const releaseUrl = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`;

  return (
    <div
      data-modal-layer="license"
      className="fixed inset-0 z-[270] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200 mobile-notch-modal"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-lg ${
          isBeige
            ? 'bg-[#fcf8f2] text-[#5c4a37]'
            : isWhite
            ? 'bg-white text-slate-900 border-slate-200'
            : 'bg-zinc-900 text-zinc-100'
        } rounded-2xl shadow-2xl border ${panelClass} p-6 space-y-5 animate-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex justify-between items-center pb-3 border-b ${
            isWhite ? 'border-slate-200' : isBeige ? 'border-[#e6d0a7]' : 'border-white/10'
          }`}
        >
          <div className="flex items-center space-x-3">
            <img
              src="./logo.png"
              alt="Grid IP"
              className="w-10 h-10 object-cover rounded-xl border border-sky-500/40 shadow-sm shrink-0"
            />
            <div>
              <h3 className="font-black text-sm tracking-tight">{s.licenseTitle}</h3>
              <div className="text-[11px] opacity-60 font-mono">Grid IP Scanner2 · Community (GPL v3.0)</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 hover:opacity-50 transition-opacity cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto pr-1 flex-1 text-xs no-scrollbar">
          {/* Current Status Card */}
          <div
            className={`p-4 rounded-xl border flex items-center justify-between ${
              isWhite
                ? 'bg-slate-100 border-slate-200 text-slate-800'
                : isBeige
                ? 'bg-[#f5ebd6] border-[#dcc7a1] text-[#4a3723]'
                : 'bg-white/5 border-white/10 text-zinc-200'
            }`}
          >
            <div>
              <div className="text-[10px] font-bold opacity-60">{s.currentTier}</div>
              <div className="text-base font-black tracking-tight mt-0.5 flex flex-wrap items-center gap-2">
                <span>COMMUNITY EDITION</span>
                <span className="text-[11px] font-medium opacity-75">
                  · GNU GPL v3.0 {isKo ? '오픈소스 무료 버전' : 'Open-Source Free'}
                </span>
              </div>
              <div className="text-[11px] opacity-75 mt-1 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>
                  {isKo
                    ? '16×16 시각화 그리드 · 9만 OUI · /23 CIDR · 24h 타임라인 · 기본 리포트 지원'
                    : 'Includes 16×16 Grid · 90k OUI · /23 CIDR · 24h Timeline · Basic Exports'}
                </span>
              </div>
            </div>
            <div className="p-2.5 rounded-full bg-current/10 shrink-0">
              <Sparkles className="w-6 h-6" />
            </div>
          </div>

          {/* Feature Entitlement Matrix */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold tracking-tight opacity-85">
                {isKo ? 'Community / Commercial 기능 비교' : 'Community vs Commercial Feature Matrix'}
              </span>
              <span className="font-mono tabular-nums text-[10.5px] opacity-70">
                {isKo ? '서브넷 허용 한도:' : 'Max Subnets:'}{' '}
                <b className="text-sky-500">
                  {featureGates.maxSubnets}{isKo ? '개 대역' : ' subnets'}
                </b>
              </span>
            </div>

            <div
              className={`rounded-xl border overflow-hidden divide-y ${
                isWhite
                  ? 'bg-slate-50 border-slate-200 divide-slate-200 text-slate-800'
                  : isBeige
                  ? 'bg-[#f5ebd6]/40 border-[#e6d0a7] divide-[#e6d0a7] text-[#3d2711]'
                  : 'bg-white/[0.03] border-white/10 divide-white/10'
              }`}
            >
              {FEATURE_ENTITLEMENT_CATALOG.map((entry) => {
                const isFree = entry.tier === 'free';
                return (
                  <div
                    key={entry.key}
                    className="px-3 py-2 flex items-center justify-between gap-3 text-[11.5px]"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-medium truncate">
                        {isKo ? entry.labelKo : entry.labelEn}
                      </span>
                      <span className="text-[10.5px] opacity-55 shrink-0 font-mono">
                        · {isKo ? entry.scopeKo : entry.scopeEn}
                      </span>
                    </div>
                    <span
                      className={`font-mono tabular-nums text-[10.5px] font-bold shrink-0 flex items-center gap-1 ${
                        isFree
                          ? isWhite || isBeige
                            ? 'text-emerald-700'
                            : 'text-emerald-400'
                          : isWhite || isBeige
                          ? 'text-amber-700'
                          : 'text-amber-400'
                      }`}
                    >
                      {isFree ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>{isKo ? '활성' : 'Enabled'}</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3 h-3" />
                          <span>{isKo ? '상용 에디션' : 'Commercial'}</span>
                        </>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Commercial Upgrade Callout (Clean Open-Core Edition boundary) */}
          <div
            className={`p-4 rounded-xl border ${
              isBeige
                ? 'bg-[#f5ebd6]/60 border-[#d6be96] text-[#4a3723]'
                : isWhite
                ? 'bg-amber-50/70 border-amber-200 text-slate-800'
                : 'bg-amber-500/10 border-amber-500/25 text-amber-100'
            } space-y-2.5`}
          >
            <div className="font-bold text-xs flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <span>
                {isKo
                  ? 'Commercial (PRO / Enterprise) 에디션 업그레이드 안내'
                  : 'Upgrade to Commercial Edition (PRO / Enterprise)'}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed opacity-85">
              {isKo
                ? '가변 슈퍼넷(/22·/20), SNMP L2 스위치 포트 매핑, 스냅샷 비교, 자동 스케줄러, 5시트 엑셀/보안 감사 리포트, WoL 일괄 제어 큐 기능은 공식 Commercial 설치 버전에서 제공됩니다.'
                : 'Supernet /22–/20 scans, SNMP L2 switch mapping, Snapshot Diff, Automated Scheduler, Full 5-sheet Excel/Audit reports, and Batch WoL Queue are available in the official Commercial Edition release.'}
            </p>
            <div className="pt-1 flex justify-end">
              <a
                href={releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-[11px] transition-colors shadow-sm"
              >
                <span>{isKo ? '공식 Releases / 업그레이드 확인' : 'View Official Releases & Editions'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full py-3 bg-zinc-800 hover:bg-zinc-700 text-white rounded-xl font-bold text-xs transition-all flex-shrink-0 cursor-pointer"
        >
          {s.done || 'Done'}
        </button>
      </div>
    </div>
  );
};
