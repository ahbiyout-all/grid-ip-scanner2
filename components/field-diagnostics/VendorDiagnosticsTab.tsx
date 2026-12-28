import React, { useMemo, useState } from 'react';
import { Cable, ClipboardCopy, Search, ShieldCheck } from 'lucide-react';
import type { SnmpL2MappingResult } from '../../types';
import { GLOBAL_SWITCH_VENDOR_CATALOG } from '../../services/switchVendorCatalog';
import { copyTextToClipboard } from '../../services/clipboard';

interface VendorDiagnosticsTabProps {
  snmpL2Map?: SnmpL2MappingResult | null;
  onStatusToast?: (msg: string) => void;
  isLight: boolean;
  cardCls: string;
  surfaceCls: string;
  inputCls: string;
  mutedCls: string;
  lang: 'ko' | 'en';
}

export const VendorDiagnosticsTab: React.FC<VendorDiagnosticsTabProps> = ({
  snmpL2Map,
  onStatusToast,
  isLight,
  cardCls,
  surfaceCls,
  inputCls,
  mutedCls,
  lang,
}) => {
  const isKo = lang === 'ko';
  const [search, setSearch] = useState('');
  const [samplePort, setSamplePort] = useState('Gi1/0/1');
  const [supportFilter, setSupportFilter] = useState<'all' | 'snmp_mib' | 'cli_only' | 'web_only' | 'none'>('all');

  const livePortStats = useMemo(() => {
    const out: Array<{
      switchName: string;
      switchIp: string;
      portName: string;
      fcs: number;
      align: number;
      lateColl: number;
      optical: string;
      opticalSrc: string;
      tdr: string;
    }> = [];
    for (const sw of snmpL2Map?.switches || []) {
      for (const p of sw.ports || []) {
        const hasSignal =
          (p.fcsErrors || 0) > 0 ||
          (p.alignmentErrors || 0) > 0 ||
          (p.lateCollisions || 0) > 0 ||
          typeof p.opticalRxDbm === 'number' ||
          typeof p.opticalTxDbm === 'number' ||
          Boolean(p.tdrStatus);
        if (!hasSignal) continue;
        const opt = [
          typeof p.opticalRxDbm === 'number' ? `Rx ${p.opticalRxDbm.toFixed(2)}` : '',
          typeof p.opticalTxDbm === 'number' ? `Tx ${p.opticalTxDbm.toFixed(2)}` : '',
        ]
          .filter(Boolean)
          .join(' / ');
        out.push({
          switchName: sw.sysName || sw.switchIp,
          switchIp: sw.switchIp,
          portName: p.normalizedPort || p.portName,
          fcs: p.fcsErrors || 0,
          align: p.alignmentErrors || 0,
          lateColl: p.lateCollisions || 0,
          optical: opt ? `${opt} dBm` : '—',
          opticalSrc: p.opticalSource || '',
          tdr: p.tdrStatus ? `${p.tdrStatus}${p.tdrLengthMeters ? ` (${p.tdrLengthMeters}m)` : ''}` : '—',
        });
      }
    }
    return out;
  }, [snmpL2Map]);

  const filteredVendors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GLOBAL_SWITCH_VENDOR_CATALOG.filter((v) => {
      if (supportFilter !== 'all' && v.tdrSupport !== supportFilter) return false;
      if (!q) return true;
      const hay = `${v.vendor} ${v.region} ${v.pen} ${v.families.join(' ')} ${v.aliases.join(' ')} ${v.tdrMibOid || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [search, supportFilter]);

  const handleCopyCli = async (vendor: string, template: string) => {
    const port = samplePort.trim() || 'Gi1/0/1';
    const cmd = template.replace(/\{PORT\}/g, port);
    const ok = await copyTextToClipboard(cmd);
    onStatusToast?.(
      ok
        ? isKo
          ? `${vendor} TDR 진단 명령을 복사했습니다.`
          : `Copied ${vendor} TDR diagnostic command.`
        : isKo
        ? '클립보드 복사에 실패했습니다.'
        : 'Failed to copy to clipboard.'
    );
  };

  return (
    <div className="space-y-3">
      {/* Live Polled Physical-Layer & DOM Snapshot */}
      <section className={`border rounded-md p-3 space-y-2 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>
              {isKo
                ? '수집된 스위치 물리 계층 진단 (EtherLike FCS·Align·LateColl / 광 DOM / 캐시 TDR)'
                : 'Polled Switch Physical-Layer Telemetry (EtherLike / Optical DOM / Cached TDR)'}
            </span>
          </h4>
          <span className={`text-[11px] tabular-nums ${mutedCls}`}>{livePortStats.length} {isKo ? '포트' : 'ports'}</span>
        </div>

        {livePortStats.length === 0 ? (
          <p className={`text-[11px] ${mutedCls}`}>
            {isKo
              ? '현재 광 DDM(ENTITY-SENSOR / Juniper DOM / Huawei DOM), 캐시 TDR 또는 EtherLike 오류가 감지된 포트가 없습니다.'
              : 'No ports currently report optical DDM (ENTITY-SENSOR / Juniper DOM / Huawei DOM), cached TDR, or EtherLike errors.'}
          </p>
        ) : (
          <div className="max-h-40 overflow-y-auto divide-y divide-slate-700/30 border-t border-slate-700/30">
            {livePortStats.slice(0, 40).map((row) => (
              <div key={`${row.switchIp}-${row.portName}`} className="py-1.5 flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                <span className="font-semibold truncate max-w-[130px]">{row.switchName}</span>
                <span className="font-mono shrink-0">{row.portName}</span>
                <span className={`font-mono ${row.fcs > 0 ? 'text-amber-500 font-bold' : mutedCls}`}>FCS:{row.fcs}</span>
                <span className={`font-mono ${row.align > 0 ? 'text-amber-500 font-bold' : mutedCls}`}>ALN:{row.align}</span>
                <span className={`font-mono ${row.lateColl > 0 ? 'text-rose-500 font-bold' : mutedCls}`}>LATE:{row.lateColl}</span>
                <span className="font-mono text-sky-500">{row.optical}</span>
                {row.opticalSrc && (
                  <span className={`px-1.5 py-0.5 rounded-md border text-[10px] ${isLight ? 'border-slate-300 bg-white' : 'border-slate-700 bg-slate-900'}`}>
                    {row.opticalSrc}
                  </span>
                )}
                <span className={`font-mono ml-auto ${row.tdr !== '—' && !row.tdr.startsWith('ok') ? 'text-rose-500 font-bold' : mutedCls}`}>
                  TDR:{row.tdr}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Multi-Vendor TDR & CLI Reference Matrix */}
      <section className={`border rounded-md p-3 space-y-2.5 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold flex items-center gap-1.5">
            <Cable className="w-3.5 h-3.5 text-sky-500" />
            <span>
              {isKo ? `다중 제조사 스위치·케이블 진단 매트릭스 (${filteredVendors.length}종)` : `Multi-Vendor Switch & Cable Diagnostics Matrix (${filteredVendors.length})`}
            </span>
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className={`w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 ${mutedCls}`} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isKo ? '제조사/PEN/계열 검색' : 'Vendor/PEN/family'}
                className={`pl-7 pr-2 py-1 text-[11px] border rounded-md w-40 outline-none ${inputCls}`}
              />
            </div>
            <select
              value={supportFilter}
              onChange={(e) => setSupportFilter(e.target.value as 'all' | 'snmp_mib' | 'cli_only' | 'web_only' | 'none')}
              className={`px-2 py-1 text-[11px] border rounded-md outline-none ${inputCls}`}
            >
              <option value="all">{isKo ? '전체 방식' : 'All modes'}</option>
              <option value="snmp_mib">SNMP MIB</option>
              <option value="cli_only">CLI</option>
              <option value="web_only">Web UI</option>
              <option value="none">N/A</option>
            </select>
            <input
              type="text"
              value={samplePort}
              onChange={(e) => setSamplePort(e.target.value)}
              placeholder="Gi1/0/1"
              aria-label={isKo ? '명령어 치환 포트명' : 'Port name for CLI template'}
              className={`px-2 py-1 text-[11px] font-mono border rounded-md w-24 outline-none ${inputCls}`}
            />
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto space-y-2 pr-0.5">
          {filteredVendors.map((v) => (
            <div key={`${v.pen}-${v.vendor}`} className={`border rounded-md p-2.5 space-y-1.5 text-[11px] ${surfaceCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-xs">{v.vendor}</span>
                  <span className={`font-mono text-[10px] ${mutedCls}`}>PEN {v.pen} · {v.region}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md border text-[10px] font-semibold ${
                      v.tdrSupport === 'snmp_mib'
                        ? 'border-emerald-500/40 text-emerald-500 bg-emerald-500/10'
                        : v.tdrSupport === 'cli_only'
                        ? 'border-sky-500/40 text-sky-500 bg-sky-500/10'
                        : 'border-slate-500/40 text-slate-400 bg-slate-500/10'
                    }`}
                  >
                    {v.tdrSupport === 'snmp_mib' ? 'SNMP MIB' : v.tdrSupport === 'cli_only' ? 'CLI TDR' : v.tdrSupport === 'web_only' ? 'Web UI' : 'N/A'}
                  </span>
                </div>
                {v.tdrCliTemplate && (
                  <button
                    type="button"
                    onClick={() => void handleCopyCli(v.vendor, v.tdrCliTemplate!)}
                    className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                      isLight ? 'bg-white border-slate-300 hover:bg-slate-100' : 'bg-slate-900 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    <ClipboardCopy className="w-3 h-3" />
                    <span>{isKo ? 'CLI 복사' : 'Copy CLI'}</span>
                  </button>
                )}
              </div>
              <div className={mutedCls}>{v.families.join(' · ')}</div>
              <div>{isKo ? v.tdrNoteKo : v.tdrNoteEn}</div>
              {v.tdrMibOid && <div className={`font-mono text-[10.5px] ${mutedCls}`}>MIB: {v.tdrMibOid}</div>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
