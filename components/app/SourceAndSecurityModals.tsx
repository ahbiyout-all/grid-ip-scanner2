import React from 'react';
import { AlertCircle, CheckCircle2, Database, ExternalLink, ShieldCheck, X } from 'lucide-react';
import type { AppThemeMode } from './GridCategoryAndDiffBars';

export interface SourceInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: AppThemeMode;
  panelClass: string;
  s: any;
  registryMeta: {
    sourceName: string;
    count: number;
    databaseLocation?: string;
  };
}

export const SourceInfoModal: React.FC<SourceInfoModalProps> = ({
  isOpen,
  onClose,
  theme,
  panelClass,
  s,
  registryMeta,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md mobile-notch-modal"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md ${
          theme === 'beige'
            ? 'bg-[#fcf8f2] text-[#5c4a37]'
            : theme === 'white'
            ? 'bg-white text-slate-900 border-slate-200'
            : 'bg-zinc-900 text-zinc-100'
        } rounded-2xl shadow-2xl border ${panelClass} p-6 space-y-6`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center">
          <div className="flex items-center space-x-2">
            <Database className="w-5 h-5 text-sky-500" />
            <h3 className="font-black text-sm uppercase tracking-tight">{s.ouiMasterDb}</h3>
          </div>
          <button onClick={onClose} className="p-1 hover:opacity-50">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs leading-relaxed opacity-70">
          {s.ouiDescription1}
          <b>{s.ouiDescription2}</b>
          {s.ouiDescription3}
        </p>

        <div className="space-y-3">
          <div
            className={`p-4 rounded-xl border ${
              theme === 'beige'
                ? 'bg-[#f5ebd6]/50 border-[#e6d0a7]'
                : theme === 'white'
                ? 'bg-slate-50 border-slate-200 text-slate-800'
                : 'bg-slate-950 border-slate-800'
            }`}
          >
            <div className="flex justify-between items-center mb-2">
              <span className="text-[10px] font-black uppercase tracking-widest opacity-50">{s.activeSource}</span>
              <span className="text-[10px] font-black text-sky-500">{registryMeta.sourceName}</span>
            </div>
            <div className="flex justify-between items-center mb-2">
              <span className="text-[10px] font-black uppercase tracking-widest opacity-50">{s.ouiCapacity}</span>
              <span className="text-[11px] font-black mono">
                {registryMeta.count.toLocaleString()} {s.vendors}
              </span>
            </div>
            {registryMeta.databaseLocation && (
              <div className="pt-2 border-t border-white/5 flex flex-col space-y-1">
                <span className="text-[9px] font-black uppercase tracking-widest opacity-50">
                  {s.ouiLocationLabel}
                </span>
                <span className="text-[10px] mono break-all opacity-80 select-all">
                  {registryMeta.databaseLocation}
                </span>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-[9px] font-black uppercase tracking-widest opacity-40">{s.referenceData}</label>
            <div className="grid grid-cols-1 gap-2">
              <a
                href="https://standards-oui.ieee.org/oui/oui.txt"
                target="_blank"
                rel="noreferrer"
                className={`flex items-center justify-between p-3 rounded-lg border border-transparent hover:border-sky-500/30 transition-all ${
                  theme === 'beige'
                    ? 'bg-[#f5ebd6]/50'
                    : theme === 'white'
                    ? 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    : 'bg-white/5'
                }`}
              >
                <div>
                  <div className="text-[10px] font-bold">IEEE OUI / MA-L (24-bit Registry)</div>
                  <div className="text-[9px] opacity-50 mono">standards-oui.ieee.org/oui/oui.txt</div>
                </div>
                <ExternalLink className="w-3 h-3 opacity-50" />
              </a>
              <a
                href="https://standards-oui.ieee.org/oui28/mam.txt"
                target="_blank"
                rel="noreferrer"
                className={`flex items-center justify-between p-3 rounded-lg border border-transparent hover:border-sky-500/30 transition-all ${
                  theme === 'beige'
                    ? 'bg-[#f5ebd6]/50'
                    : theme === 'white'
                    ? 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    : 'bg-white/5'
                }`}
              >
                <div>
                  <div className="text-[10px] font-bold">IEEE OUI / MA-M (28-bit Registry)</div>
                  <div className="text-[9px] opacity-50 mono">standards-oui.ieee.org/oui28/mam.txt</div>
                </div>
                <ExternalLink className="w-3 h-3 opacity-50" />
              </a>
              <a
                href="https://standards-oui.ieee.org/oui36/oui36.txt"
                target="_blank"
                rel="noreferrer"
                className={`flex items-center justify-between p-3 rounded-lg border border-transparent hover:border-sky-500/30 transition-all ${
                  theme === 'beige'
                    ? 'bg-[#f5ebd6]/50'
                    : theme === 'white'
                    ? 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    : 'bg-white/5'
                }`}
              >
                <div>
                  <div className="text-[10px] font-bold">IEEE OUI / MA-S (36-bit Registry)</div>
                  <div className="text-[9px] opacity-50 mono">standards-oui.ieee.org/oui36/oui36.txt</div>
                </div>
                <ExternalLink className="w-3 h-3 opacity-50" />
              </a>
              <a
                href="https://www.wireshark.org/download/automated/data/manuf"
                target="_blank"
                rel="noreferrer"
                className={`flex items-center justify-between p-3 rounded-lg border border-transparent hover:border-sky-500/30 transition-all ${
                  theme === 'beige'
                    ? 'bg-[#f5ebd6]/50'
                    : theme === 'white'
                    ? 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    : 'bg-white/5'
                }`}
              >
                <div>
                  <div className="text-[10px] font-bold">Wireshark Manuf Database (Automated)</div>
                  <div className="text-[9px] opacity-50 mono">wireshark.org/.../automated/data/manuf</div>
                </div>
                <ExternalLink className="w-3 h-3 opacity-50" />
              </a>
            </div>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full py-4 bg-sky-600 hover:bg-sky-500 text-white rounded-xl font-black text-xs uppercase transition-all shadow-xl"
        >
          {s.done}
        </button>
      </div>
    </div>
  );
};

export interface SecurityNoticeModalProps {
  isOpen: boolean;
  onDismiss: () => void;
  theme: AppThemeMode;
  panelClass: string;
  s: any;
}

export const SecurityNoticeModal: React.FC<SecurityNoticeModalProps> = ({
  isOpen,
  onDismiss,
  theme,
  panelClass,
  s,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md mobile-notch-modal"
      onClick={onDismiss}
    >
      <div
        className={`w-full max-w-md ${
          theme === 'beige'
            ? 'bg-[#fcf8f2] text-[#5c4a37]'
            : theme === 'white'
            ? 'bg-white text-slate-900 border-slate-200'
            : 'bg-zinc-900 text-zinc-100'
        } rounded-2xl shadow-2xl border ${panelClass} p-6 space-y-6 animate-in zoom-in-95 duration-200`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-5 h-5 text-emerald-500" />
            <h3 className="font-black text-sm uppercase tracking-tight">{s.securityNoticeTitle}</h3>
          </div>
          <button onClick={onDismiss} className="p-1 hover:opacity-50">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div
            className={`p-4 rounded-xl border ${
              theme === 'beige'
                ? 'bg-amber-50/50 border-amber-100 text-amber-900'
                : theme === 'white'
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-amber-500/10 border-amber-500/20'
            }`}
          >
            <div className="flex items-center space-x-2 mb-2">
              <AlertCircle className="w-4 h-4 text-amber-500" />
              <span className="text-[10px] font-black uppercase tracking-widest text-amber-500">
                {s.falsePositiveTitle}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed opacity-90 font-medium">{s.falsePositiveDesc}</p>
          </div>

          <div className="space-y-3 px-1">
            <div className="flex gap-3">
              <div className="mt-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-bold">{s.safeTool}</p>
                <p className="text-[10px] opacity-60 leading-tight">{s.safeToolDesc}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <div className="mt-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-bold">{s.detectionReason}</p>
                <p className="text-[10px] opacity-60 leading-tight">{s.detectionReasonDesc}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <div className="mt-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-bold">{s.solution}</p>
                <p className="text-[10px] opacity-60 leading-tight">{s.solutionDesc}</p>
              </div>
            </div>
          </div>
        </div>

        <button
          onClick={onDismiss}
          className="w-full py-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-black text-xs uppercase transition-all shadow-xl"
        >
          {s.understand}
        </button>
      </div>
    </div>
  );
};
