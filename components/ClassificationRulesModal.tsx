import React, { useMemo, useRef, useState } from 'react';
import { X, Plus, Trash2, Download, Upload, Tag, Check } from 'lucide-react';
import {
  type ClassificationRule,
  type ClassificationRuleField,
  type ClassificationRuleMatchType,
  PRESET_CLASSIFICATION_RULE_PACKS,
  addClassificationRule,
  applyPresetClassificationRulePack,
  exportClassificationRulesJson,
  importClassificationRulesJson,
  removeClassificationRule,
  toggleClassificationRule,
} from '../services/classificationRulesStore';
import {
  type ConcreteDeviceCategoryFilterId,
  DEVICE_CATEGORY_METADATA,
  getDeviceCategoryMeta,
} from '../services/deviceCategoryFilterUtils';
import { downloadTextBlob } from '../services/reportBasicService';

interface ClassificationRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  rules: ClassificationRule[];
  onRulesChange: (next: ClassificationRule[]) => void;
  theme: 'dark' | 'gray' | 'white' | 'beige';
  lang: 'ko' | 'en';
  showToast: (msg: string) => void;
}

const RULE_FIELD_OPTIONS: Array<{
  value: ClassificationRuleField;
  ko: string;
  en: string;
  placeholder: string;
}> = [
  { value: 'ouiPrefix', ko: 'MAC OUI 접두사', en: 'MAC OUI Prefix', placeholder: 'AA:BB:CC' },
  { value: 'vendor', ko: '제조사 (Vendor)', en: 'Vendor', placeholder: 'Synology' },
  { value: 'hostname', ko: '호스트명', en: 'Hostname', placeholder: 'Core-SW' },
  { value: 'webTitle', ko: '웹 타이틀', en: 'Web Title', placeholder: 'ipTIME AX' },
  { value: 'httpHeaders', ko: 'HTTP 응답 헤더', en: 'HTTP Headers', placeholder: 'Server: nginx' },
  { value: 'tlsCertInfo', ko: 'TLS 인증서 정보', en: 'TLS Cert Info', placeholder: 'O=Fortinet' },
  { value: 'snmpSysObjectId', ko: 'SNMP sysObjectID', en: 'SNMP sysObjectID', placeholder: '1.3.6.1.4.1.9.' },
  { value: 'snmpSysDescr', ko: 'SNMP sysDescr', en: 'SNMP sysDescr', placeholder: 'Catalyst C9300' },
  { value: 'mdnsServices', ko: 'mDNS 서비스', en: 'mDNS Services', placeholder: '_ipp._tcp' },
  { value: 'upnpDeviceType', ko: 'UPnP DeviceType', en: 'UPnP DeviceType', placeholder: 'InternetGatewayDevice' },
  { value: 'port', ko: '열린 TCP 포트', en: 'Open TCP Port', placeholder: '9100' },
];

export const ClassificationRulesModal: React.FC<ClassificationRulesModalProps> = ({
  isOpen,
  onClose,
  rules,
  onRulesChange,
  theme,
  lang,
  showToast,
}) => {
  const isKo = lang === 'ko';
  const isLight = theme === 'white' || theme === 'beige';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [ruleName, setRuleName] = useState('');
  const [field, setField] = useState<ClassificationRuleField>('ouiPrefix');
  const [matchType, setMatchType] = useState<ClassificationRuleMatchType>('prefix');
  const [value, setValue] = useState('');
  const [category, setCategory] = useState<ConcreteDeviceCategoryFilterId>('switch');
  const [showImportBox, setShowImportBox] = useState(false);
  const [importText, setImportText] = useState('');

  const selectedFieldMeta = useMemo(
    () => RULE_FIELD_OPTIONS.find((f) => f.value === field) || RULE_FIELD_OPTIONS[0],
    [field]
  );

  if (!isOpen) return null;

  const surfaceCls =
    theme === 'beige'
      ? 'bg-[#fcf8f0] border-[#d4be9c] text-[#3d2711]'
      : theme === 'white'
      ? 'bg-white border-slate-200 text-slate-900'
      : theme === 'gray'
      ? 'bg-zinc-900 border-zinc-700 text-zinc-100'
      : 'bg-slate-950 border-white/15 text-slate-100';

  const subCardCls =
    theme === 'beige'
      ? 'bg-[#f4ebda] border-[#dcc7a1]'
      : theme === 'white'
      ? 'bg-slate-50 border-slate-200'
      : 'bg-white/5 border-white/10';

  const inputCls =
    theme === 'beige'
      ? 'bg-white border-[#d4be9c] text-[#3d2711]'
      : theme === 'white'
      ? 'bg-white border-slate-300 text-slate-900'
      : 'bg-zinc-900 border-white/15 text-slate-100';

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanVal = value.trim();
    if (!cleanVal) {
      showToast(isKo ? '일치 조건 값을 입력하세요.' : 'Enter a match value.');
      return;
    }
    const effectiveMatch: ClassificationRuleMatchType =
      field === 'port' ? 'equals' : matchType;
    const next = addClassificationRule({
      name: ruleName.trim() || `${field}: ${cleanVal}`,
      field,
      matchType: effectiveMatch,
      value: cleanVal,
      category,
    });
    onRulesChange(next);
    setRuleName('');
    setValue('');
    const meta = getDeviceCategoryMeta(category);
    showToast(
      isKo
        ? `분류 규칙 추가됨 → ${meta.labelKo}`
        : `Rule added → ${meta.labelEn}`
    );
  };

  const handleExport = () => {
    const json = exportClassificationRulesJson(rules);
    downloadTextBlob(
      json,
      `gridscan-classification-rules-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json;charset=utf-8'
    );
    showToast(
      isKo
        ? `분류 규칙 ${rules.length}개를 JSON으로 내보냈습니다.`
        : `Exported ${rules.length} rules to JSON.`
    );
  };

  const applyImportJson = (rawText: string) => {
    try {
      const next = importClassificationRulesJson(rawText);
      onRulesChange(next);
      setImportText('');
      setShowImportBox(false);
      showToast(
        isKo
          ? `분류 규칙 ${next.length}개를 불러왔습니다.`
          : `Imported ${next.length} rules.`
      );
    } catch {
      showToast(
        isKo
          ? '유효한 JSON 규칙 파일이 아닙니다.'
          : 'Invalid classification rules JSON.'
      );
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        applyImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="classification-rules-modal"
        className={`w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden ${surfaceCls}`}
      >
        <div className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${subCardCls}`}>
          <div className="flex items-center gap-2 min-w-0">
            <Tag className="w-4 h-4 text-emerald-500 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-black truncate">
                {isKo ? '사용자 장비 분류 규칙 관리' : 'Custom Device Classification Rules'}
              </h2>
              <p className="text-[10.5px] opacity-70 truncate">
                {isKo
                  ? '우선순위: 개별 수동 지정 > 사용자 규칙(활성) > 자동 하이브리드 분류'
                  : 'Priority: Manual Override > Enabled Custom Rules > Auto Classifier'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExport}
              className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                isLight ? 'bg-white border-slate-300 hover:bg-slate-100' : 'bg-white/5 border-white/15 hover:bg-white/10'
              }`}
            >
              <Download className="w-3 h-3" />
              <span>{isKo ? '내보내기' : 'Export'}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                isLight ? 'bg-white border-slate-300 hover:bg-slate-100' : 'bg-white/5 border-white/15 hover:bg-white/10'
              }`}
            >
              <Upload className="w-3 h-3" />
              <span>{isKo ? '파일 가져오기' : 'Import File'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowImportBox((v) => !v)}
              className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                isLight ? 'bg-white border-slate-300 hover:bg-slate-100' : 'bg-white/5 border-white/15 hover:bg-white/10'
              }`}
            >
              {isKo ? 'JSON 붙여넣기' : 'Paste JSON'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label={isKo ? '닫기' : 'Close'}
              className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-3 flex-1 min-h-0">
          {showImportBox && (
            <div className={`p-3 rounded-xl border space-y-2 ${subCardCls}`}>
              <div className="text-[11px] font-bold">
                {isKo ? '규칙 JSON 붙여넣기 (기존 목록을 덮어씁니다)' : 'Paste Rules JSON (replaces current list)'}
              </div>
              <textarea
                rows={4}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder='{"version": 1, "rules": [...]}'
                className={`w-full px-2.5 py-1.5 rounded-lg border text-[11px] font-mono outline-none ${inputCls}`}
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowImportBox(false)}
                  className="px-2.5 py-1 rounded-lg border text-[11px] font-bold opacity-80 cursor-pointer"
                >
                  {isKo ? '취소' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => applyImportJson(importText)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer hover:bg-emerald-500"
                >
                  {isKo ? '규칙 적용' : 'Apply JSON'}
                </button>
              </div>
            </div>
          )}

          {/* Quick preset field rule packs */}
          <div className={`p-3 rounded-xl border space-y-2 ${subCardCls}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider opacity-75">
                {isKo ? '추천 현장 규칙 팩 (원클릭 추가 · 중복 제외)' : 'Recommended Field Rule Packs (1-Click Merge)'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_CLASSIFICATION_RULE_PACKS.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => {
                    const res = applyPresetClassificationRulePack(pack.id);
                    onRulesChange(res.rules);
                    showToast(
                      res.addedCount > 0
                        ? isKo
                          ? `${pack.labelKo} 규칙 ${res.addedCount}개 추가됨`
                          : `Added ${res.addedCount} rules from ${pack.labelEn}`
                        : isKo
                        ? '이미 동일한 규칙들이 모두 등록되어 있습니다.'
                        : 'All rules from this pack are already saved.'
                    );
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    isLight
                      ? 'bg-white border-slate-300 hover:bg-emerald-50 hover:border-emerald-400'
                      : 'bg-white/5 border-white/15 hover:bg-emerald-500/15 hover:border-emerald-400/50'
                  }`}
                >
                  <Plus className="w-3 h-3 text-emerald-500" />
                  <span>{isKo ? pack.labelKo : pack.labelEn}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Add new rule form */}
          <form onSubmit={handleAdd} className={`p-3 rounded-xl border space-y-2 ${subCardCls}`}>
            <div className="text-[11px] font-black uppercase tracking-wider opacity-75">
              {isKo ? '새 분류 규칙 추가' : 'Add Classification Rule'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder={isKo ? '규칙 이름 (선택, 예: 사내 L2 스위치)' : 'Rule name (optional)'}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] outline-none ${inputCls}`}
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ConcreteDeviceCategoryFilterId)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold outline-none ${inputCls}`}
              >
                {DEVICE_CATEGORY_METADATA.map((meta) => (
                  <option key={meta.id} value={meta.id}>
                    {isKo ? `${meta.labelKo} (${meta.shortKo})` : `${meta.labelEn}`}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={field}
                onChange={(e) => {
                  const nextField = e.target.value as ClassificationRuleField;
                  setField(nextField);
                  if (nextField === 'ouiPrefix') setMatchType('prefix');
                  else if (nextField === 'port') setMatchType('equals');
                  else setMatchType('contains');
                }}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold outline-none ${inputCls}`}
              >
                {RULE_FIELD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isKo ? opt.ko : opt.en}
                  </option>
                ))}
              </select>
              <select
                value={field === 'port' ? 'equals' : matchType}
                disabled={field === 'port'}
                onChange={(e) => setMatchType(e.target.value as ClassificationRuleMatchType)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold outline-none disabled:opacity-60 ${inputCls}`}
              >
                <option value="contains">{isKo ? '포함 (contains)' : 'Contains'}</option>
                <option value="prefix">{isKo ? '접두사 (prefix)' : 'Starts with'}</option>
                <option value="equals">{isKo ? '정확 일치 (equals)' : 'Equals'}</option>
              </select>
              <input
                type="text"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={selectedFieldMeta.placeholder}
                className={`flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border text-[11px] font-mono outline-none ${inputCls}`}
              />
              <button
                type="submit"
                data-testid="classification-rule-add-btn"
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isKo ? '규칙 추가' : 'Add'}</span>
              </button>
            </div>
          </form>

          {/* Existing rules list */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold opacity-80 px-0.5">
              <span>{isKo ? `등록된 규칙 (${rules.length}개)` : `Saved Rules (${rules.length})`}</span>
            </div>
            {rules.length === 0 ? (
              <div className={`p-6 rounded-xl border text-center text-xs opacity-65 ${subCardCls}`}>
                {isKo
                  ? '아직 등록된 사용자 규칙이 없습니다. 위 입력창에서 추가하거나 장비 상세 패널에서 수동 분류 후 규칙으로 저장할 수 있습니다.'
                  : 'No custom rules yet. Add a rule above or save one from an overridden device in the Inspector.'}
              </div>
            ) : (
              rules.map((rule) => {
                const catMeta = getDeviceCategoryMeta(rule.category);
                const fieldMeta = RULE_FIELD_OPTIONS.find((f) => f.value === rule.field);
                return (
                  <div
                    key={rule.id}
                    className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-[11px] ${subCardCls} ${
                      rule.enabled ? '' : 'opacity-55'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onRulesChange(toggleClassificationRule(rule.id))}
                        aria-label={rule.enabled ? (isKo ? '규칙 비활성화' : 'Disable rule') : (isKo ? '규칙 활성화' : 'Enable rule')}
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                          rule.enabled
                            ? 'bg-emerald-600 border-emerald-500 text-white'
                            : isLight
                            ? 'bg-white border-slate-300 text-transparent'
                            : 'bg-zinc-900 border-white/20 text-transparent'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold truncate">{rule.name}</div>
                        <div className="text-[10px] opacity-75 font-mono truncate">
                          {isKo ? fieldMeta?.ko || rule.field : fieldMeta?.en || rule.field} · {rule.matchType} &quot;{rule.value}&quot;
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                          isLight ? 'bg-white border-slate-300 text-slate-800' : 'bg-white/10 border-white/15 text-slate-200'
                        }`}
                      >
                        {isKo ? catMeta.shortKo : catMeta.shortEn}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onRulesChange(removeClassificationRule(rule.id));
                          showToast(
                            isKo
                              ? `규칙 삭제됨: ${rule.name}`
                              : `Rule deleted: ${rule.name}`
                          );
                        }}
                        aria-label={isKo ? '삭제' : 'Delete'}
                        className="p-1 rounded-md text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
