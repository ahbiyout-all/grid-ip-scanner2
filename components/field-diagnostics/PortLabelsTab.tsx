import React, { useMemo, useState } from 'react';
import { Download, Plus, Save, Search, Tag, Trash2 } from 'lucide-react';
import type { SnmpL2MappingResult } from '../../types';
import {
  PortLabelMap,
  exportPortLabelsCsv,
  makePortLabelKey,
} from '../../services/portLabelStore';

interface PortLabelsTabProps {
  labels: PortLabelMap;
  snmpL2Map?: SnmpL2MappingResult | null;
  onSaveLabel: (
    switchIp: string,
    portName: string,
    patch: { patchPanel?: string; jackId?: string; cableId?: string; room?: string; notes?: string }
  ) => void;
  onDeleteLabel: (key: string) => void;
  onDownloadCsv: (filename: string, content: string) => void;
  isLight: boolean;
  cardCls: string;
  inputCls: string;
  mutedCls: string;
  lang: 'ko' | 'en';
}

export const PortLabelsTab: React.FC<PortLabelsTabProps> = ({
  labels,
  snmpL2Map,
  onSaveLabel,
  onDeleteLabel,
  onDownloadCsv,
  isLight,
  cardCls,
  inputCls,
  mutedCls,
  lang,
}) => {
  const isKo = lang === 'ko';
  const [search, setSearch] = useState('');
  const [switchIp, setSwitchIp] = useState('');
  const [portName, setPortName] = useState('');
  const [patchPanel, setPatchPanel] = useState('');
  const [jackId, setJackId] = useState('');
  const [cableId, setCableId] = useState('');
  const [room, setRoom] = useState('');
  const [notes, setNotes] = useState('');

  const availablePorts = useMemo(() => {
    const out: Array<{ switchIp: string; switchName: string; portName: string }> = [];
    for (const sw of snmpL2Map?.switches || []) {
      for (const p of sw.ports || []) {
        const pn = p.normalizedPort || p.portName;
        if (pn) out.push({ switchIp: sw.switchIp, switchName: sw.sysName || sw.switchIp, portName: pn });
      }
    }
    return out;
  }, [snmpL2Map]);

  const savedEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return Object.entries(labels)
      .sort(([a], [b]) => a.localeCompare(b))
      .filter(([key, rec]) => {
        if (!q) return true;
        const hay = `${key} ${rec.switchIp || ''} ${rec.portName || ''} ${rec.patchPanel || ''} ${rec.jackId || ''} ${rec.cableId || ''} ${rec.room || ''} ${rec.notes || ''}`.toLowerCase();
        return hay.includes(q);
      });
  }, [labels, search]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ip = switchIp.trim();
    const pn = portName.trim();
    if (!ip || !pn) return;
    onSaveLabel(ip, pn, { patchPanel, jackId, cableId, room, notes });
    setPatchPanel('');
    setJackId('');
    setCableId('');
    setRoom('');
    setNotes('');
  };

  const loadIntoForm = (key: string) => {
    const rec = labels[key];
    if (!rec) return;
    const [fIp, fPort] = key.split('::');
    setSwitchIp(rec.switchIp || fIp || '');
    setPortName(rec.portName || fPort || '');
    setPatchPanel(rec.patchPanel || '');
    setJackId(rec.jackId || '');
    setCableId(rec.cableId || '');
    setRoom(rec.room || '');
    setNotes(rec.notes || '');
  };

  const handleExportCsv = () => {
    const csv = exportPortLabelsCsv(labels);
    onDownloadCsv(`port-labels-${Date.now()}.csv`, csv);
  };

  return (
    <div className="space-y-3">
      {/* Add / Edit Label Form */}
      <form onSubmit={handleSubmit} className={`border rounded-md p-3 space-y-2.5 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-sky-500" />
            <span>{isKo ? '포트별 패치 패널 · 단자함 · 케이블 라벨 등록' : 'Port Patch Panel · Jack · Cable Label Editor'}</span>
          </h4>
          {availablePorts.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                const picked = availablePorts.find((p) => makePortLabelKey(p.switchIp, p.portName) === e.target.value);
                if (picked) {
                  setSwitchIp(picked.switchIp);
                  setPortName(picked.portName);
                  const existing = labels[makePortLabelKey(picked.switchIp, picked.portName)];
                  setPatchPanel(existing?.patchPanel || '');
                  setJackId(existing?.jackId || '');
                  setCableId(existing?.cableId || '');
                  setRoom(existing?.room || '');
                  setNotes(existing?.notes || '');
                }
              }}
              className={`px-2 py-1 text-[11px] border rounded-md outline-none max-w-[240px] ${inputCls}`}
            >
              <option value="">{isKo ? '폴링된 스위치 포트 선택...' : 'Pick polled switch port...'}</option>
              {availablePorts.slice(0, 120).map((p) => {
                const k = makePortLabelKey(p.switchIp, p.portName);
                return (
                  <option key={k} value={k}>
                    {p.switchName} · {p.portName}
                  </option>
                );
              })}
            </select>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={switchIp}
            onChange={(e) => setSwitchIp(e.target.value)}
            placeholder={isKo ? '스위치 IP (필수)' : 'Switch IP (required)'}
            className={`px-2 py-1.5 text-[11.5px] font-mono border rounded-md outline-none ${inputCls}`}
          />
          <input
            type="text"
            value={portName}
            onChange={(e) => setPortName(e.target.value)}
            placeholder={isKo ? '포트명 (예: Gi1/0/12)' : 'Port (e.g., Gi1/0/12)'}
            className={`px-2 py-1.5 text-[11.5px] font-mono border rounded-md outline-none ${inputCls}`}
          />
          <input
            type="text"
            value={patchPanel}
            onChange={(e) => setPatchPanel(e.target.value)}
            placeholder={isKo ? '패치 패널 (예: PP-3F-A)' : 'Patch Panel (e.g., PP-3F-A)'}
            className={`px-2 py-1.5 text-[11.5px] border rounded-md outline-none ${inputCls}`}
          />
          <input
            type="text"
            value={jackId}
            onChange={(e) => setJackId(e.target.value)}
            placeholder={isKo ? '단자함 / Jack ID (예: A-14)' : 'Jack ID (e.g., A-14)'}
            className={`px-2 py-1.5 text-[11.5px] border rounded-md outline-none ${inputCls}`}
          />
          <input
            type="text"
            value={cableId}
            onChange={(e) => setCableId(e.target.value)}
            placeholder={isKo ? '케이블 번호 (예: C-3012)' : 'Cable ID (e.g., C-3012)'}
            className={`px-2 py-1.5 text-[11.5px] border rounded-md outline-none ${inputCls}`}
          />
          <input
            type="text"
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            placeholder={isKo ? '설치 위치 (예: 회의실 B)' : 'Room / Zone (e.g., Room B)'}
            className={`px-2 py-1.5 text-[11.5px] border rounded-md outline-none ${inputCls}`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={isKo ? '비고 (예: PoE AP 전용 / Cat.6A)' : 'Notes (e.g., PoE AP uplink / Cat.6A)'}
            className={`flex-1 min-w-[200px] px-2 py-1.5 text-[11.5px] border rounded-md outline-none ${inputCls}`}
          />
          <button
            type="submit"
            data-testid="save-port-label-btn"
            disabled={!switchIp.trim() || !portName.trim()}
            className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isKo ? '라벨 저장' : 'Save Label'}</span>
          </button>
        </div>
      </form>

      {/* Search & List */}
      <section className={`border rounded-md overflow-hidden ${cardCls}`}>
        <div className={`px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
          <div className="relative flex-1 min-w-[180px] max-w-sm">
            <Search className={`w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 ${mutedCls}`} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isKo ? 'IP, 포트, 패널, 단자함, 위치 검색' : 'Search IP, port, panel, jack, room'}
              className={`w-full pl-7 pr-2 py-1 text-[11px] border rounded-md outline-none ${inputCls}`}
            />
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={Object.keys(labels).length === 0}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
              isLight ? 'bg-white border-slate-300 hover:bg-slate-100' : 'bg-slate-900 border-slate-700 hover:bg-slate-800'
            }`}
          >
            <Download className="w-3 h-3" />
            <span>{isKo ? 'CSV 내보내기' : 'Export CSV'}</span>
          </button>
        </div>

        {savedEntries.length === 0 ? (
          <div className={`p-6 text-center text-[11.5px] ${mutedCls}`}>
            {isKo
              ? '등록된 포트 라벨이 없습니다. 위 입력란에서 스위치 포트와 패치 패널·단자함 번호를 매핑하세요.'
              : 'No port labels saved yet. Map switch ports to patch panels, jacks, and cables above.'}
          </div>
        ) : (
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-700/30">
            {savedEntries.map(([key, rec]) => {
              const [fIp, fPort] = key.split('::');
              return (
                <div key={key} className="px-3 py-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-bold shrink-0">
                    {rec.switchIp || fIp} · {rec.portName || fPort}
                  </span>
                  <span className={`font-mono shrink-0 ${mutedCls}`}>
                    {[rec.patchPanel, rec.jackId, rec.cableId].filter(Boolean).join(' / ') || '—'}
                  </span>
                  {rec.room && <span className="shrink-0">{rec.room}</span>}
                  <span className={`flex-1 truncate min-w-[80px] ${mutedCls}`}>{rec.notes || ''}</span>
                  <button
                    type="button"
                    onClick={() => loadIntoForm(key)}
                    className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                      isLight ? 'bg-white border-slate-300 hover:bg-slate-100' : 'bg-slate-900 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    <Plus className="w-3 h-3" />
                    <span>{isKo ? '수정' : 'Edit'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteLabel(key)}
                    className={`p-1 rounded-md cursor-pointer ${isLight ? 'hover:bg-rose-100 text-rose-600' : 'hover:bg-rose-950/60 text-rose-400'}`}
                    aria-label={isKo ? '삭제' : 'Delete'}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
