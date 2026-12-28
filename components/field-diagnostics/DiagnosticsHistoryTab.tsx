import React, { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRightLeft, ArrowUpRight, History, Trash2 } from 'lucide-react';
import {
  DiagnosticsHistoryEntry,
  compareDiagnosticsSnapshots,
} from '../../services/fieldDiagnosticsHistoryStore';

interface DiagnosticsHistoryTabProps {
  entries: DiagnosticsHistoryEntry[];
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
  isLight: boolean;
  cardCls: string;
  surfaceCls: string;
  inputCls: string;
  mutedCls: string;
  lang: 'ko' | 'en';
}

function formatDelta(val: number | null, unit: string, lowerIsBetter: boolean): { text: string; cls: string } {
  if (val === null) return { text: '—', cls: 'opacity-60' };
  if (val === 0) return { text: `0${unit}`, cls: 'opacity-70' };
  const sign = val > 0 ? '+' : '';
  const good = lowerIsBetter ? val < 0 : val > 0;
  return {
    text: `${sign}${val}${unit}`,
    cls: good ? 'text-emerald-500 font-semibold' : 'text-rose-500 font-semibold',
  };
}

export const DiagnosticsHistoryTab: React.FC<DiagnosticsHistoryTabProps> = ({
  entries,
  onDeleteEntry,
  onClearAll,
  isLight,
  cardCls,
  surfaceCls,
  inputCls,
  mutedCls,
  lang,
}) => {
  const isKo = lang === 'ko';
  const [kindFilter, setKindFilter] = useState<'all' | 'autotest' | 'link_quality'>('all');
  const [beforeId, setBeforeId] = useState<string>('');
  const [afterId, setAfterId] = useState<string>('');

  const filtered = useMemo(() => {
    if (kindFilter === 'all') return entries;
    return entries.filter((e) => e.kind === kindFilter);
  }, [entries, kindFilter]);

  const effectiveAfter = useMemo(() => {
    if (afterId) return filtered.find((e) => e.id === afterId) || null;
    return filtered[0] || null;
  }, [filtered, afterId]);

  const effectiveBefore = useMemo(() => {
    if (beforeId) return filtered.find((e) => e.id === beforeId) || null;
    if (!effectiveAfter) return null;
    return filtered.find((e) => e.id !== effectiveAfter.id && e.kind === effectiveAfter.kind) || null;
  }, [filtered, beforeId, effectiveAfter]);

  const diff = useMemo(() => {
    if (!effectiveBefore || !effectiveAfter || effectiveBefore.id === effectiveAfter.id) return null;
    return compareDiagnosticsSnapshots(effectiveBefore, effectiveAfter);
  }, [effectiveBefore, effectiveAfter]);

  const statusTextCls = (s: string) =>
    s === 'pass' ? 'text-emerald-500' : s === 'warn' ? 'text-amber-500' : 'text-rose-500';

  return (
    <div className="space-y-3">
      {/* Filter & Actions */}
      <div className={`border rounded-md p-3 flex flex-wrap items-center justify-between gap-2 ${cardCls}`}>
        <div className="flex flex-wrap items-center gap-2">
          <History className="w-3.5 h-3.5 text-sky-500 shrink-0" />
          <span className="text-xs font-bold">
            {isKo ? `저장된 진단 이력 (${filtered.length}건)` : `Saved Diagnostics History (${filtered.length})`}
          </span>
          <select
            value={kindFilter}
            onChange={(e) => {
              setKindFilter(e.target.value as 'all' | 'autotest' | 'link_quality');
              setBeforeId('');
              setAfterId('');
            }}
            className={`px-2 py-1 text-[11px] border rounded-md outline-none ${inputCls}`}
          >
            <option value="all">{isKo ? '전체' : 'All'}</option>
            <option value="autotest">AutoTest</option>
            <option value="link_quality">{isKo ? '링크 품질' : 'Link Quality'}</option>
          </select>
        </div>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
              isLight ? 'bg-white border-slate-300 hover:bg-rose-50 text-rose-600' : 'bg-slate-900 border-slate-700 hover:bg-rose-950/50 text-rose-400'
            }`}
          >
            <Trash2 className="w-3 h-3" />
            <span>{isKo ? '전체 삭제' : 'Clear All'}</span>
          </button>
        )}
      </div>

      {/* A vs B Comparison Panel */}
      {filtered.length >= 2 && (
        <section className={`border rounded-md p-3 space-y-2.5 ${cardCls}`} data-testid="diagnostics-diff-panel">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold flex items-center gap-1.5">
              <ArrowRightLeft className="w-3.5 h-3.5 text-sky-500" />
              <span>{isKo ? '이전 대비 변화 비교 (A 기준 → B 비교)' : 'Snapshot Diff (Baseline A → Target B)'}</span>
            </h4>
            {diff && (
              <span
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border inline-flex items-center gap-1 ${
                  diff.verdict === 'improved'
                    ? 'border-emerald-500/40 text-emerald-500 bg-emerald-500/10'
                    : diff.verdict === 'degraded'
                    ? 'border-rose-500/40 text-rose-500 bg-rose-500/10'
                    : 'border-slate-500/40 text-slate-400 bg-slate-500/10'
                }`}
              >
                {diff.verdict === 'improved' && <ArrowUpRight className="w-3 h-3" />}
                {diff.verdict === 'degraded' && <ArrowDownRight className="w-3 h-3" />}
                {diff.verdict === 'improved'
                  ? isKo ? '개선' : 'Improved'
                  : diff.verdict === 'degraded'
                  ? isKo ? '저하' : 'Degraded'
                  : isKo ? '유사' : 'Unchanged'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            <label className="space-y-1 block">
              <span className={mutedCls}>{isKo ? '기준 이력 (A)' : 'Baseline (A)'}</span>
              <select
                value={effectiveBefore?.id || ''}
                onChange={(e) => setBeforeId(e.target.value)}
                className={`w-full px-2 py-1 border rounded-md outline-none ${inputCls}`}
              >
                {filtered.map((item) => (
                  <option key={item.id} value={item.id}>
                    {new Date(item.timestampMs).toLocaleString(isKo ? 'ko-KR' : 'en-US')} · {item.kind} · {item.score}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className={mutedCls}>{isKo ? '비교 이력 (B)' : 'Compare (B)'}</span>
              <select
                value={effectiveAfter?.id || ''}
                onChange={(e) => setAfterId(e.target.value)}
                className={`w-full px-2 py-1 border rounded-md outline-none ${inputCls}`}
              >
                {filtered.map((item) => (
                  <option key={item.id} value={item.id}>
                    {new Date(item.timestampMs).toLocaleString(isKo ? 'ko-KR' : 'en-US')} · {item.kind} · {item.score}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {!diff ? (
            <div className={`text-[11px] ${mutedCls}`}>
              {isKo
                ? '서로 다른 두 이력을 선택하면 변화량을 비교할 수 있습니다.'
                : 'Select two different records to compare deltas.'}
            </div>
          ) : (
            <>
              {diff.before.kind !== diff.after.kind && (
                <div className="text-[11px] text-amber-500">
                  {isKo
                    ? '서로 다른 진단 유형(AutoTest ↔ 링크 품질)을 비교 중입니다. 같은 유형끼리 선택하면 더 정확합니다.'
                    : 'Comparing different diagnostic types (AutoTest vs Link Quality). Select matching types for accurate deltas.'}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] tabular-nums">
                <div className={`border rounded-md p-2 ${surfaceCls}`}>
                  <div className={mutedCls}>{isKo ? '점수 변화' : 'Score Delta'}</div>
                  <div className={`text-sm font-bold ${formatDelta(diff.scoreDelta, '', false).cls}`}>
                    {diff.before.score} → {diff.after.score} ({formatDelta(diff.scoreDelta, '', false).text})
                  </div>
                </div>
                <div className={`border rounded-md p-2 ${surfaceCls}`}>
                  <div className={mutedCls}>{isKo ? '손실률 변화' : 'Loss Delta'}</div>
                  <div className={`text-sm font-bold ${formatDelta(diff.lossPctDelta, '%', true).cls}`}>
                    {formatDelta(diff.lossPctDelta, '%', true).text}
                  </div>
                </div>
                <div className={`border rounded-md p-2 ${surfaceCls}`}>
                  <div className={mutedCls}>{isKo ? '평균 RTT 변화' : 'Avg RTT'}</div>
                  <div className={`text-sm font-bold ${formatDelta(diff.avgRttMsDelta, 'ms', true).cls}`}>
                    {formatDelta(diff.avgRttMsDelta, 'ms', true).text}
                  </div>
                </div>
                <div className={`border rounded-md p-2 ${surfaceCls}`}>
                  <div className={mutedCls}>{isKo ? 'P95 변화' : 'P95 RTT'}</div>
                  <div className={`text-sm font-bold ${formatDelta(diff.p95RttMsDelta, 'ms', true).cls}`}>
                    {formatDelta(diff.p95RttMsDelta, 'ms', true).text}
                  </div>
                </div>
                <div className={`border rounded-md p-2 ${surfaceCls}`}>
                  <div className={mutedCls}>{isKo ? '지터 변화' : 'Jitter'}</div>
                  <div className={`text-sm font-bold ${formatDelta(diff.jitterMsDelta, 'ms', true).cls}`}>
                    {formatDelta(diff.jitterMsDelta, 'ms', true).text}
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* History List */}
      <section className={`border rounded-md overflow-hidden ${cardCls}`}>
        {filtered.length === 0 ? (
          <div className={`p-6 text-center text-[11.5px] ${mutedCls}`}>
            {isKo
              ? '아직 저장된 진단 이력이 없습니다. 점검 실행 탭에서 AutoTest 또는 링크 품질 테스트를 실행하면 자동으로 기록됩니다.'
              : 'No saved diagnostics runs yet. Run AutoTest or Link Quality from the Run tab to record history automatically.'}
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-700/30">
            {filtered.map((item) => (
              <div key={item.id} className="px-3 py-2 flex flex-wrap items-center gap-2 text-[11px]">
                <span className={`font-bold uppercase w-11 shrink-0 ${statusTextCls(item.overallStatus)}`}>
                  {item.overallStatus}
                </span>
                <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 ${isLight ? 'border-slate-300 bg-white' : 'border-slate-700 bg-slate-900'}`}>
                  {item.kind === 'autotest' ? 'AutoTest' : 'LinkQ'}
                </span>
                {item.source === 'scheduled' && (
                  <span className="px-1.5 py-0.5 rounded-md border border-sky-500/40 text-sky-500 text-[10px] font-semibold shrink-0">
                    {isKo ? '정기' : 'Auto'}
                  </span>
                )}
                <span className="font-mono font-bold tabular-nums w-14 shrink-0">{item.score}/100</span>
                <span className="font-mono truncate max-w-[140px] shrink-0">{item.target || '—'}</span>
                <span className={`flex-1 truncate min-w-[120px] ${mutedCls}`}>{item.summary || '—'}</span>
                <span className={`font-mono text-[10.5px] tabular-nums shrink-0 ${mutedCls}`}>
                  {new Date(item.timestampMs).toLocaleString(isKo ? 'ko-KR' : 'en-US')}
                </span>
                <button
                  type="button"
                  onClick={() => onDeleteEntry(item.id)}
                  className={`p-1 rounded-md cursor-pointer ${isLight ? 'hover:bg-rose-100 text-rose-600' : 'hover:bg-rose-950/60 text-rose-400'}`}
                  aria-label={isKo ? '삭제' : 'Delete'}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
