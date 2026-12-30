
import React from 'react';
import { Monitor, Smartphone, Server, Laptop, Camera, Zap, Printer, Tablet, AlertTriangle, Network, Copy, Phone, Wind, Cpu, Tv, Wifi, HardDrive, Layers } from 'lucide-react';
import { IPStatus, DeviceInfo, DiffStatus, LocalAttachmentInfo } from '../types';
import { formatExpandedCellLabel } from '../services/gridL2FilterUtils';
import {
  type ConcreteDeviceCategoryFilterId,
  getCategoryPillThemeClasses,
  getDeviceCategoryMeta,
  resolveEffectiveDeviceCategory,
} from '../services/deviceCategoryFilterUtils';
import type { ClassificationRule } from '../services/classificationRulesStore';

interface IPCellProps {
  ip: string;
  status: IPStatus;
  device?: DeviceInfo;
  onClick: (ip: string, event?: React.MouseEvent) => void;
  onDoubleClick?: (ip: string, device?: DeviceInfo) => void;
  isSelected: boolean;
  isBatchSelected?: boolean;
  isHost?: boolean;
  theme: 'beige' | 'dark' | 'gray' | 'white';
  s: any;
  lang?: 'ko' | 'en';
  index: number;
  diffStatus?: DiffStatus;
  isConflict?: boolean;
  isGatewayProxyArp?: boolean;
  conflictSeverity?: 'conflict' | 'info' | 'none';
  conflictCategory?: 'ip_takeover' | 'multi_ip_mac' | 'proxy_arp_gateway';
  conflictDetails?: string;
  isNewIntruder?: boolean;
  isSoftTrust?: boolean;
  customNickname?: string;
  baselineDevice?: DeviceInfo;
  diffFilter?: 'all' | 'new' | 'offline' | 'changed' | 'same';
  isDiffMode?: boolean;
  baselineColor?: 'sky' | 'indigo' | 'teal' | 'slate';
  isHeatmapMode?: boolean;
  isExpandedCell?: boolean;
  localAttachment?: LocalAttachmentInfo | null;
  snmpHostPort?: string;
  missCount?: number;
  categoryOverride?: ConcreteDeviceCategoryFilterId;
  classificationRules?: ClassificationRule[];
}

const IPCell: React.FC<IPCellProps> = ({ 
  ip, 
  status, 
  device, 
  onClick, 
  onDoubleClick,
  isSelected, 
  isBatchSelected,
  isHost, 
  theme, 
  s, 
  lang,
  index, 
  diffStatus,
  isConflict,
  isGatewayProxyArp: isGatewayProxyArpProp,
  conflictSeverity = 'conflict',
  conflictCategory,
  conflictDetails,
  isNewIntruder,
  isSoftTrust,
  customNickname,
  baselineDevice,
  diffFilter,
  isDiffMode,
  baselineColor = 'sky',
  isHeatmapMode = false,
  isExpandedCell = false,
  localAttachment = null,
  snmpHostPort,
  missCount = 0,
  categoryOverride,
  classificationRules
}) => {
  const currentLang = lang || (s?.lang === 'en' ? 'en' : 'ko');
  const isGatewayProxyArp = Boolean(
    isGatewayProxyArpProp ||
    conflictCategory === 'proxy_arp_gateway' ||
    (isConflict && (conflictSeverity === 'info' || conflictSeverity === 'none'))
  );
  const hasActiveConflict = Boolean(isConflict && !isGatewayProxyArp && conflictSeverity === 'conflict');
  const lastOctet = ip.split('.').pop();
  
  // Calculate grid position (0-15 for both col and row) based on visual array index
  const col = index % 16;
  const row = Math.floor(index / 16);
  
  const isTopHalf = row < 8;
  const isLeftEdge = col < 4;
  const isRightEdge = col > 11;
  
  const displayDevice = device || baselineDevice;
  const isFilteredOut = Boolean(diffFilter && diffFilter !== 'all' && diffFilter !== diffStatus);

  const latencyMs = displayDevice?.latency;
  const isUnstable = status === 'active' && missCount > 0;
  const heatmapActive = Boolean(isHeatmapMode && !diffStatus && !isDiffMode);
  const heatTier: 'fast' | 'normal' | 'elevated' | 'critical' | 'unknown' | null =
    heatmapActive && status === 'active'
      ? isUnstable || (typeof latencyMs === 'number' && latencyMs >= 150)
        ? 'critical'
        : typeof latencyMs === 'number' && latencyMs >= 60
        ? 'elevated'
        : typeof latencyMs === 'number' && latencyMs >= 15
        ? 'normal'
        : typeof latencyMs === 'number' && latencyMs >= 0
        ? 'fast'
        : 'unknown'
      : null;

  const getStatusBase = () => {
    const isDark = theme === 'dark' || theme === 'gray';
    
    // In Diff Mode, highlight diff anomalies with unmistakable, high-contrast color differences
    if (diffStatus) {
      if (diffStatus === 'new') {
        return isSelected
          ? (isDark 
              ? 'bg-emerald-500 border-emerald-200 text-white shadow-[0_0_24px_rgba(16,185,129,0.95)] z-20 ring-2 ring-emerald-300'
              : 'bg-emerald-600 border-emerald-800 text-white shadow-[0_0_20px_rgba(16,185,129,0.85)] z-20 ring-2 ring-emerald-500')
          : (isDark
              ? 'bg-emerald-500/35 border-emerald-400 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.55)] ring-1 ring-emerald-400/80 animate-pulse hover:bg-emerald-500/50 hover:shadow-[0_0_18px_rgba(16,185,129,0.85)]'
              : 'bg-emerald-100 border-emerald-600 text-emerald-950 shadow-[0_0_9px_rgba(16,185,129,0.4)] ring-1 ring-emerald-500/70 hover:bg-emerald-200');
      }
      if (diffStatus === 'offline') {
        return isSelected
          ? (isDark 
              ? 'bg-rose-600 border-rose-200 text-white shadow-[0_0_24px_rgba(244,63,94,0.95)] z-20 ring-2 ring-rose-300'
              : 'bg-rose-600 border-rose-800 text-white shadow-[0_0_20px_rgba(244,63,94,0.85)] z-20 ring-2 ring-rose-500')
          : (isDark
              ? 'bg-rose-600/35 border-rose-500 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.55)] ring-1 ring-rose-400/80 hover:bg-rose-600/50 hover:shadow-[0_0_18px_rgba(244,63,94,0.85)]'
              : 'bg-rose-100 border-rose-600 text-rose-950 shadow-[0_0_9px_rgba(244,63,94,0.4)] ring-1 ring-rose-500/70 hover:bg-rose-200');
      }
      if (diffStatus === 'changed') {
        return isSelected
          ? (isDark 
              ? 'bg-amber-500 border-amber-200 text-black shadow-[0_0_24px_rgba(245,158,11,0.95)] z-20 ring-2 ring-amber-300'
              : 'bg-amber-500 border-amber-800 text-black shadow-[0_0_20px_rgba(245,158,11,0.85)] z-20 ring-2 ring-amber-500')
          : (isDark
              ? 'bg-amber-500/35 border-amber-400 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.55)] ring-1 ring-amber-400/80 animate-pulse hover:bg-amber-500/50 hover:shadow-[0_0_18px_rgba(245,158,11,0.85)]'
              : 'bg-amber-100 border-amber-600 text-amber-950 shadow-[0_0_9px_rgba(245,158,11,0.4)] ring-1 ring-amber-500/70 hover:bg-amber-200');
      }
      if (diffStatus === 'same') {
        const bColor = baselineColor || 'sky';
        if (bColor === 'sky') {
          return isSelected
            ? (isDark 
                ? 'bg-sky-500 border-sky-100 text-black shadow-[0_0_24px_rgba(14,165,233,0.95)] z-20 ring-2 ring-sky-300 font-black'
                : 'bg-sky-600 border-sky-800 text-white shadow-[0_0_20px_rgba(14,165,233,0.85)] z-20 ring-2 ring-sky-500')
            : (isDark 
                ? 'bg-sky-500/25 border-sky-400 text-sky-100 shadow-[0_0_12px_rgba(14,165,233,0.4)] ring-1 ring-sky-400/70 hover:bg-sky-500/40 hover:shadow-[0_0_18px_rgba(14,165,233,0.7)]' 
                : 'bg-sky-100 border-sky-500 text-sky-950 shadow-[0_0_8px_rgba(14,165,233,0.3)] ring-1 ring-sky-400/60 hover:bg-sky-200');
        }
        if (bColor === 'indigo') {
          return isSelected
            ? (isDark 
                ? 'bg-indigo-500 border-indigo-100 text-white shadow-[0_0_24px_rgba(99,102,241,0.95)] z-20 ring-2 ring-indigo-300 font-black'
                : 'bg-indigo-600 border-indigo-800 text-white shadow-[0_0_20px_rgba(99,102,241,0.85)] z-20 ring-2 ring-indigo-500')
            : (isDark 
                ? 'bg-indigo-500/30 border-indigo-400 text-indigo-100 shadow-[0_0_12px_rgba(99,102,241,0.4)] ring-1 ring-indigo-400/70 hover:bg-indigo-500/45 hover:shadow-[0_0_18px_rgba(99,102,241,0.7)]' 
                : 'bg-indigo-100 border-indigo-500 text-indigo-950 shadow-[0_0_8px_rgba(99,102,241,0.3)] ring-1 ring-indigo-400/60 hover:bg-indigo-200');
        }
        if (bColor === 'teal') {
          return isSelected
            ? (isDark 
                ? 'bg-teal-500 border-teal-100 text-black shadow-[0_0_24px_rgba(20,184,166,0.95)] z-20 ring-2 ring-teal-300 font-black'
                : 'bg-teal-600 border-teal-800 text-white shadow-[0_0_20px_rgba(20,184,166,0.85)] z-20 ring-2 ring-teal-500')
            : (isDark 
                ? 'bg-teal-500/25 border-teal-400 text-teal-100 shadow-[0_0_12px_rgba(20,184,166,0.4)] ring-1 ring-teal-400/70 hover:bg-teal-500/40 hover:shadow-[0_0_18px_rgba(20,184,166,0.7)]' 
                : 'bg-teal-100 border-teal-500 text-teal-950 shadow-[0_0_8px_rgba(20,184,166,0.3)] ring-1 ring-teal-400/60 hover:bg-teal-200');
        }
        // slate (distinct metallic steel slate, sharp contrast from empty cells)
        return isSelected
          ? (isDark 
              ? 'bg-slate-500 border-slate-200 text-white shadow-[0_0_20px_rgba(148,163,184,0.9)] z-20 ring-2 ring-slate-300 font-black'
              : 'bg-slate-600 border-slate-800 text-white shadow-[0_0_15px_rgba(100,116,139,0.7)] z-20 ring-2 ring-slate-400 font-black')
          : (isDark 
              ? 'bg-slate-700/60 border-slate-400 text-slate-100 shadow-[0_0_10px_rgba(148,163,184,0.35)] ring-1 ring-slate-400/70 hover:bg-slate-700/80' 
              : 'bg-slate-200 border-slate-500 text-slate-900 shadow-[0_0_8px_rgba(100,116,139,0.25)] ring-1 ring-slate-400/60 hover:bg-slate-300');
      }
    }

    if (isDiffMode) {
      // In Diff mode, empty/inactive nodes recede into the background
      return isDark 
        ? 'bg-zinc-950/25 border-zinc-800/20 opacity-20 hover:opacity-60' 
        : theme === 'white'
        ? 'bg-slate-200/40 border-slate-300/40 opacity-30 hover:opacity-70'
        : 'bg-[#f7efe3]/30 border-[#e8dacb]/30 opacity-25 hover:opacity-60';
    }

    switch (status) {
      case 'active': 
        if (isSelected) {
          return 'bg-sky-500 border-sky-300 shadow-[0_0_15px_rgba(14,165,233,0.5)] z-20';
        }
        if (heatmapActive) {
          if (heatTier === 'critical') {
            return isDark
              ? `bg-rose-500/40 border-rose-400/80 hover:bg-rose-500/55 shadow-[inset_0_0_10px_rgba(244,63,94,0.35)] ${isUnstable ? 'ring-1 ring-rose-400/80 animate-pulse' : ''}`
              : `bg-rose-200 border-rose-500 hover:bg-rose-300 shadow-[inset_0_0_8px_rgba(244,63,94,0.25)] ${isUnstable ? 'ring-1 ring-rose-500 animate-pulse' : ''}`;
          }
          if (heatTier === 'elevated') {
            return isDark
              ? 'bg-amber-500/35 border-amber-400/70 hover:bg-amber-500/50 shadow-[inset_0_0_8px_rgba(245,158,11,0.28)]'
              : 'bg-amber-200/90 border-amber-500 hover:bg-amber-300';
          }
          if (heatTier === 'normal') {
            return isDark
              ? 'bg-sky-500/30 border-sky-400/55 hover:bg-sky-500/45'
              : 'bg-sky-100 border-sky-400 hover:bg-sky-200';
          }
          if (heatTier === 'fast') {
            return isDark
              ? 'bg-emerald-500/25 border-emerald-400/45 hover:bg-emerald-500/40'
              : 'bg-emerald-100 border-emerald-300 hover:bg-emerald-200';
          }
          return isDark
            ? 'bg-slate-600/35 border-slate-400/50 hover:bg-slate-600/50'
            : 'bg-slate-200 border-slate-400 hover:bg-slate-300';
        }
        return isDark 
          ? 'bg-emerald-500/20 border-emerald-500/30 hover:bg-emerald-500/30'
          : 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100';
      case 'scanning': 
        return isDark 
          ? 'bg-amber-500/20 border-amber-400/80 shadow-[0_0_14px_rgba(245,158,11,0.38)] z-10'
          : 'bg-amber-100/90 border-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.28)] z-10';
      case 'inactive': 
        return isDark 
          ? `bg-slate-900/40 border-slate-700/30 ${heatmapActive ? 'opacity-40' : 'opacity-70'} hover:opacity-100`
          : theme === 'beige'
          ? `bg-[#efe4d2]/80 border-[#dcc7a1] ${heatmapActive ? 'opacity-45' : 'opacity-85'} hover:opacity-100`
          : `bg-slate-200/60 border-slate-300 ${heatmapActive ? 'opacity-45' : 'opacity-80'} hover:opacity-100`;
      default: 
        return isDark 
          ? `bg-zinc-800/60 border-zinc-700/50 ${heatmapActive ? 'opacity-45 hover:opacity-90' : ''}`
          : theme === 'beige'
          ? `bg-[#f3eadb] border-[#dcc7a1] ${heatmapActive ? 'opacity-50 hover:opacity-90' : ''}`
          : `bg-slate-100 border-slate-200 ${heatmapActive ? 'opacity-50 hover:opacity-90' : ''}`;
    }
  };

  const usesBlackSelectedText = Boolean(
    isSelected &&
    (diffStatus === 'changed' ||
      (diffStatus === 'same' && (theme === 'dark' || theme === 'gray') && ((baselineColor || 'sky') === 'sky' || baselineColor === 'teal')))
  );

  const getTextColor = () => {
    if (isSelected) return usesBlackSelectedText ? 'text-black font-black' : 'text-white font-black';

    // In Diff Mode, give distinct, high-contrast text colors matching the diff status
    if (diffStatus) {
      const isLight = theme === 'beige' || theme === 'white';
      if (diffStatus === 'new') {
        return isLight ? 'text-emerald-950 font-black' : 'text-emerald-200 font-black';
      }
      if (diffStatus === 'offline') {
        return isLight ? 'text-rose-950 font-black' : 'text-rose-200 font-black';
      }
      if (diffStatus === 'changed') {
        return isLight ? 'text-amber-950 font-black' : 'text-amber-200 font-black';
      }
      if (diffStatus === 'same') {
        const bColor = baselineColor || 'sky';
        if (bColor === 'sky') return isLight ? 'text-sky-950 font-black' : 'text-sky-300 font-black';
        if (bColor === 'indigo') return isLight ? 'text-indigo-950 font-black' : 'text-indigo-300 font-black';
        if (bColor === 'teal') return isLight ? 'text-teal-950 font-black' : 'text-teal-300 font-black';
        return theme === 'beige' ? 'text-[#3d2711] font-black' : theme === 'white' ? 'text-slate-900 font-black' : 'text-slate-100 font-black';
      }
    }

    if (status === 'active') {
      const isLight = theme === 'beige' || theme === 'white';
      if (heatmapActive) {
        if (heatTier === 'critical') return isLight ? 'text-rose-950 font-black' : 'text-rose-100 font-black';
        if (heatTier === 'elevated') return isLight ? 'text-amber-950 font-black' : 'text-amber-100 font-black';
        if (heatTier === 'normal') return isLight ? 'text-sky-950 font-black' : 'text-sky-100 font-black';
        if (heatTier === 'fast') return isLight ? 'text-emerald-950 font-black' : 'text-emerald-200 font-black';
        return isLight ? 'text-slate-900 font-black' : 'text-slate-200 font-black';
      }
      return isLight ? 'text-emerald-800 font-black' : 'text-emerald-300 font-black';
    }
    if (status === 'scanning') return (theme === 'beige' || theme === 'white') ? 'text-amber-800 font-black' : 'text-amber-300 font-black';
    if (theme === 'beige') return 'text-[#3b2a1a] font-bold';
    if (theme === 'white') return 'text-slate-800 font-bold';
    if (theme === 'dark') return 'text-zinc-200 font-bold';
    return 'text-slate-100 font-bold';
  };

  const resolvedCategory = displayDevice
    ? resolveEffectiveDeviceCategory(
        ip,
        { ip, status: status === 'active' ? 'active' : 'inactive', device: displayDevice },
        currentLang,
        s,
        categoryOverride ? { [`IP:${ip}`]: categoryOverride } : undefined,
        classificationRules
      )
    : null;
  const resolvedCategoryMeta = resolvedCategory
    ? getDeviceCategoryMeta(resolvedCategory.filterCategory)
    : null;
  const isLightTooltip = theme === 'white' || theme === 'beige';

  const getDeviceIcon = () => {
    if (!displayDevice) return null;
    const hostname = (displayDevice.hostname || '').toLowerCase();
    const vendor = (displayDevice.vendor || '').toLowerCase();
    const os = (displayDevice.os || '').toLowerCase();
    const mdns = (displayDevice.mdns || '').toLowerCase();
    const webTitle = (displayDevice.webTitle || '').toLowerCase();
    const model = ((displayDevice as any).deviceModel || '').toLowerCase();
    const devType = ((displayDevice as any).deviceType || '').toLowerCase();
    const category = (resolvedCategory?.rawCategory || displayDevice.deviceCategory || '').toLowerCase();
    const filterCat = resolvedCategory?.filterCategory || '';
    const combined = `${hostname} ${vendor} ${os} ${mdns} ${webTitle} ${model} ${devType}`;
    const iconClass = "w-3 h-3 md:w-4 md:h-4 opacity-80";

    // 1. Classified granular deviceCategory 우선 매칭
    if (category === 'switch' || filterCat === 'switch') return <Network className={iconClass} />;
    if (category === 'router' || filterCat === 'router') return <Wifi className={iconClass} />;
    if (category === 'printer' || filterCat === 'printer') return <Printer className={iconClass} />;
    if (category === 'copier' || filterCat === 'copier') return <Copy className={iconClass} />;
    if (category === 'fax' || filterCat === 'fax') return <Phone className={iconClass} />;
    if (category === 'hvac' || filterCat === 'hvac') return <Wind className={iconClass} />;
    if (category === 'power' || filterCat === 'power') return <Zap className={iconClass} />;
    if (category === 'plc' || filterCat === 'plc') return <Cpu className={iconClass} />;
    if (category === 'tv' || filterCat === 'tv') return <Tv className={iconClass} />;
    if (category === 'cctv' || filterCat === 'cctv') return <Camera className={iconClass} />;
    if (category === 'nas' || filterCat === 'nas') return <HardDrive className={iconClass} />;
    if (category === 'iot' || filterCat === 'iot') return <Zap className={iconClass} />;
    if (category === 'vm' || filterCat === 'vm') return <Layers className={iconClass} />;
    if (category === 'linux' || filterCat === 'linux') return <Server className={iconClass} />;
    if (category === 'macos' || filterCat === 'macos') return <Laptop className={iconClass} />;
    if (category === 'apple_mobile' || category === 'android' || filterCat === 'mobile') {
      if (combined.includes('ipad') || combined.includes('tablet') || combined.includes('tab')) return <Tablet className={iconClass} />;
      return <Smartphone className={iconClass} />;
    }
    if (category === 'media' || category === 'console' || category === 'windows') return <Monitor className={iconClass} />;

    // 2. Fallback keyword check
    if (combined.includes('switch') || combined.includes('스위치')) return <Network className={iconClass} />;
    if (combined.includes('copier') || combined.includes('복사기') || combined.includes('복합기')) return <Copy className={iconClass} />;
    if (combined.includes('fax') || combined.includes('팩스')) return <Phone className={iconClass} />;
    if (combined.includes('printer') || combined.includes('epson') || combined.includes('canon') || combined.includes('brother')) return <Printer className={iconClass} />;
    if (combined.includes('cctv') || combined.includes('ipcam') || combined.includes('hikvision') || combined.includes('dahua') || displayDevice.openPorts?.includes(554)) return <Camera className={iconClass} />;
    if (combined.includes('smarttv') || combined.includes('smart tv') || combined.includes('webos') || combined.includes('tizen') || combined.includes('bravia')) return <Tv className={iconClass} />;
    if (combined.includes('ipad') || combined.includes('tablet') || combined.includes('galaxy tab')) return <Tablet className={iconClass} />;
    if (combined.includes('macbook') || combined.includes('laptop') || combined.includes('notebook') || combined.includes('thinkpad')) return <Laptop className={iconClass} />;
    if (combined.includes('router') || combined.includes('gateway') || combined.includes('synology') || combined.includes('qnap') || combined.includes('server') || (displayDevice.openPorts?.includes(22) && displayDevice.openPorts?.length > 0)) return <Server className={iconClass} />;

    return <Monitor className={iconClass} />;
  };

  const getTooltipTheme = () => {
    switch(theme) {
      case 'white': return 'bg-white border-slate-300 text-slate-800 shadow-2xl';
      case 'beige': return 'bg-[#f5ebd6] border-[#e6d0a7] text-[#5c4a37] shadow-2xl';
      case 'dark': return 'bg-neutral-900 border-neutral-700 text-neutral-100 shadow-2xl';
      default: return 'bg-zinc-800 border-zinc-700 text-zinc-50 shadow-2xl';
    }
  };

  const showTooltip = Boolean((status === 'active' || (status === 'scanning' && device) || (diffStatus && displayDevice)) && displayDevice);
  const showExpandedContent = Boolean(
    isExpandedCell &&
      (status === 'active' || (status === 'scanning' && device) || (diffStatus && displayDevice) || isHost)
  );
  const expandedMeta = showExpandedContent
    ? formatExpandedCellLabel({
        ip,
        device: displayDevice
          ? { ...displayDevice, switchPort: displayDevice.switchPort || snmpHostPort }
          : undefined,
        customNickname,
        isLocalHost: isHost,
        localAttachment,
        isKo: currentLang === 'ko',
      })
    : null;

  return (
    <div
      data-grid-ip={ip}
      onClick={(e) => onClick(ip, e)}
      onDoubleClick={() => onDoubleClick && onDoubleClick(ip, displayDevice)}
      className={`
        relative ${isExpandedCell ? 'min-h-[42px] sm:min-h-[48px] px-0.5 py-0.5' : 'aspect-square'} cursor-pointer transition-all duration-200 ease-out border-[0.5px]
        flex items-center justify-center group
        ${getStatusBase()}
        ${isSelected ? 'scale-110 rounded-md border-[2px]' : 'rounded-[2px] hover:z-50 hover:scale-125'}
        ${isBatchSelected ? 'ring-2 ring-cyan-400 ring-offset-1 z-20' : ''}
        ${isHost ? 'ring-2 ring-sky-400 ring-offset-1 z-10' : ''}
        ${!diffStatus && !isSelected && !isHost ? (isGatewayProxyArp ? 'ring-1 ring-sky-400/75' : hasActiveConflict ? 'ring-1 ring-rose-500/90' : '') : ''}
        ${isFilteredOut ? 'opacity-20 grayscale scale-95' : ''}
      `}
    >
      {/* Active probing smooth radar pulse transition overlay (clipped internally so hover tooltips stay intact) */}
      {status === 'scanning' && !diffStatus && (
        <div
          aria-hidden="true"
          data-testid="ipcell-radar-pulse"
          className="absolute inset-0 overflow-hidden rounded-[inherit] pointer-events-none"
        >
          <div
            className={`absolute inset-0 ${
              theme === 'beige' || theme === 'white' ? 'ipcell-radar-sweep-light' : 'ipcell-radar-sweep-dark'
            }`}
          />
          <div
            className={`absolute inset-1 rounded-full ipcell-radar-core ${
              theme === 'beige' || theme === 'white' ? 'bg-amber-400/25' : 'bg-amber-400/20'
            }`}
          />
          <span
            className={`absolute inset-0.5 rounded-full border-[1.5px] ipcell-radar-ring ${
              theme === 'beige' || theme === 'white' ? 'border-amber-600/80' : 'border-amber-300/85'
            }`}
          />
          <span
            className={`absolute inset-0.5 rounded-full border ipcell-radar-ring-delay ${
              theme === 'beige' || theme === 'white' ? 'border-amber-500/65' : 'border-amber-400/70'
            }`}
          />
        </div>
      )}

      {isBatchSelected && (
        <span className="absolute -bottom-1 -right-1 w-2.5 h-2.5 rounded-full bg-cyan-400 border border-slate-950 z-30 shadow-sm" />
      )}
      {isHost && (
        <>
          <div className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-sky-500 rounded-full border border-white z-20 animate-pulse shadow-[0_0_8px_rgba(14,165,233,0.8)]" />
          <span className={`absolute bottom-0.5 right-0.5 text-[6px] font-black opacity-85 select-none ${isSelected ? 'text-white' : 'text-sky-500'}`}>YOU</span>
        </>
      )}

      {/* Diff Status Indicator Badges with Striking Distinct Colors */}
      {diffStatus === 'new' && (
        <>
          <span className="absolute -top-1.5 -left-1.5 px-1 py-0.2 bg-emerald-500 text-white rounded text-[7px] font-black tracking-tighter shadow-[0_0_12px_rgba(16,185,129,0.9)] z-20 animate-bounce flex items-center gap-0.5 border border-white/60 ring-2 ring-emerald-300/60">
            <span className="text-[6px]">✚</span>{currentLang === 'ko' ? '신규' : 'NEW'}
          </span>
          <span className="absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping z-20" />
        </>
      )}
      {diffStatus === 'offline' && (
        <>
          <span className="absolute -top-1.5 -left-1.5 px-1 py-0.2 bg-rose-600 text-white rounded text-[7px] font-black tracking-tighter shadow-[0_0_8px_rgba(244,63,94,0.8)] z-20 flex items-center gap-0.5 border border-white/60">
            <span className="text-[6px]">━</span>{currentLang === 'ko' ? '이탈' : 'OFF'}
          </span>
          {/* Diagonal indicator slash for disconnected nodes */}
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center opacity-40">
            <div className="w-full h-[1.5px] bg-rose-500 rotate-45 transform" />
          </div>
        </>
      )}
      {diffStatus === 'changed' && (
        <span className="absolute -top-1.5 -left-1.5 px-1 py-0.2 bg-amber-500 text-black rounded text-[7px] font-black tracking-tighter shadow-[0_0_10px_rgba(245,158,11,0.9)] z-20 animate-pulse flex items-center gap-0.5 border border-black/40">
          <span className="text-[6px]">▲</span>{currentLang === 'ko' ? '변동' : 'CHG'}
        </span>
      )}
      {diffStatus === 'same' && (() => {
        const bColor = baselineColor || 'sky';
        const badgeClasses = {
          sky: 'bg-sky-500 text-black border-sky-200 shadow-[0_0_8px_rgba(14,165,233,0.7)]',
          indigo: 'bg-indigo-600 text-white border-indigo-200 shadow-[0_0_8px_rgba(99,102,241,0.7)]',
          teal: 'bg-teal-500 text-black border-teal-200 shadow-[0_0_8px_rgba(20,184,166,0.7)]',
          slate: 'bg-slate-600 text-white border-slate-300 shadow-[0_0_8px_rgba(148,163,184,0.6)]',
        }[bColor];

        return (
          <>
            <span className={`absolute -top-1.5 -left-1.5 px-1 py-0.2 rounded text-[7px] font-black tracking-tighter z-20 flex items-center gap-0.5 border ${badgeClasses}`}>
              <span className="text-[6px]">=</span>{currentLang === 'ko' ? '기준' : 'BASE'}
            </span>
            <span className={`absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-full z-20 ${
              bColor === 'sky' ? 'bg-sky-400' :
              bColor === 'indigo' ? 'bg-indigo-400' :
              bColor === 'teal' ? 'bg-teal-400' : 'bg-slate-400'
            }`} />
          </>
        );
      })()}

      {/* IP Conflict Warning / Gateway Proxy-ARP Info Badge */}
      {isGatewayProxyArp ? (
        <span
          data-testid="proxy-arp-badge"
          title={conflictDetails || (currentLang === 'ko' ? "게이트웨이 Proxy-ARP 공유 (정상)" : "Gateway Proxy-ARP Sharing (Normal)")}
          className="absolute -top-1.5 -right-1.5 px-1 py-[1px] bg-sky-600 text-white rounded text-[6px] md:text-[7px] font-black tracking-tighter leading-none whitespace-nowrap shadow-[0_0_8px_rgba(14,165,233,0.8)] z-30 border border-sky-200/90"
        >
          Proxy-ARP
        </span>
      ) : hasActiveConflict ? (
        <span
          data-testid="conflict-badge"
          title={conflictDetails || (currentLang === 'ko' ? "IP 충돌 의심" : "IP Conflict Suspected")}
          className="absolute -top-1.5 -right-1.5 px-1 py-0.2 bg-rose-600 text-white rounded-full text-[8px] font-black tracking-tighter shadow-[0_0_10px_rgba(244,63,94,0.9)] z-30 animate-pulse border border-white"
        >
          ⚠️
        </span>
      ) : null}

      {/* New Intruder / Unknown Device Badge (Normal scan mode) */}
      {isNewIntruder && !diffStatus && (
        <span 
          title={currentLang === 'ko' ? "새로 감지된 낯선 기기" : "Newly detected unknown device"}
          className="absolute -top-1 -left-1 px-1 py-0.2 bg-purple-600 text-white rounded text-[7px] font-black tracking-tighter shadow-[0_0_8px_rgba(168,85,247,0.8)] z-20 animate-bounce"
        >
          🚨NEW
        </span>
      )}

      {/* Soft Trust Grace Period Badge */}
      {isSoftTrust && !isNewIntruder && !diffStatus && (
        <span 
          title={currentLang === 'ko' ? "식별자 변동 유예 중인 소프트 신뢰 기기" : "Soft-trusted device with grace period"}
          className="absolute -top-1 -left-1 px-1 py-0.2 bg-amber-500 text-black rounded text-[7px] font-black tracking-tighter shadow-[0_0_8px_rgba(245,158,11,0.8)] z-20"
        >
          🛡️SOFT
        </span>
      )}

      {/* Custom Nickname indicator dot */}
      {customNickname && (
        <div 
          title={currentLang === 'ko' ? `별칭: ${customNickname}` : `Alias: ${customNickname}`}
          className="absolute bottom-0.5 left-0.5 w-1.5 h-1.5 rounded-full bg-amber-400 ring-1 ring-black/40 z-20 shadow-sm"
        />
      )}

      {/* 장비 아이콘 (활성 장비 또는 스냅샷 오프라인 장비일 경우 표시) */}
      {(status === 'active' || (status === 'scanning' && device) || (diffStatus === 'offline' && baselineDevice)) && (
        <>
          <div className={`absolute top-1 left-1 pointer-events-none ${diffStatus === 'offline' ? 'opacity-30 text-rose-400' : 'opacity-40'}`}>
             {getDeviceIcon()}
          </div>
          {status === 'active' && !diffStatus && !heatmapActive && (
            <div className="absolute inset-0 bg-emerald-500/5 animate-[pulse_3s_infinite] pointer-events-none rounded-inherit" />
          )}
        </>
      )}

      {showExpandedContent && expandedMeta ? (
        <div className="flex flex-col items-center justify-center w-full min-w-0 overflow-hidden leading-none z-10 select-none pointer-events-none gap-[2px]">
          <div className="flex items-center justify-center gap-0.5 max-w-full overflow-hidden">
            <span className={`
              text-[10px] sm:text-[11px] font-black mono tracking-tight leading-none shrink-0
              ${getTextColor()}
              ${(theme === 'dark' || theme === 'gray' || (isSelected && !usesBlackSelectedText)) ? 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]' : ''}
            `}>
              {lastOctet}
            </span>
            {heatmapActive && status === 'active' && (typeof latencyMs === 'number' || isUnstable) ? (
              <span className={`text-[6.5px] font-mono tabular-nums font-bold leading-none opacity-90 shrink-0 ${getTextColor()}`}>
                {isUnstable ? `${typeof latencyMs === 'number' ? latencyMs : '?'}!` : `${latencyMs}ms`}
              </span>
            ) : expandedMeta.l2Tag ? (
              <span
                className={`px-1 py-[0.5px] rounded text-[6.5px] font-mono font-bold leading-none truncate max-w-[34px] ${
                  isSelected
                    ? 'bg-black/25 text-white'
                    : theme === 'beige' || theme === 'white'
                    ? 'bg-cyan-100 text-cyan-900 border border-cyan-300/60'
                    : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                }`}
              >
                {expandedMeta.l2Tag}
              </span>
            ) : null}
          </div>
          {expandedMeta.primaryLabel && (
            <span
              className={`w-full truncate text-center text-[8px] sm:text-[9px] leading-[1.15] px-0.5 ${
                expandedMeta.isAlias
                  ? isSelected
                    ? 'font-black underline decoration-white/70'
                    : theme === 'beige' || theme === 'white'
                    ? 'font-black text-amber-800'
                    : 'font-black text-amber-300'
                  : `font-semibold opacity-90 ${getTextColor()}`
              }`}
            >
              {expandedMeta.primaryLabel}
            </span>
          )}
        </div>
      ) : heatmapActive && status === 'active' ? (
        <div className="flex flex-col items-center justify-center leading-none z-10 select-none pointer-events-none">
          <span className={`
            grid-cell-octet font-black mono tracking-tight leading-none
            ${getTextColor()}
            ${(theme === 'dark' || theme === 'gray' || (isSelected && !usesBlackSelectedText)) ? 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]' : ''}
          `}>
            {lastOctet}
          </span>
          {(typeof latencyMs === 'number' || isUnstable) && (
            <span className={`
              text-[6.5px] sm:text-[7.5px] font-mono tabular-nums font-black leading-none mt-[1px] opacity-90
              ${getTextColor()}
            `}>
              {isUnstable
                ? `${typeof latencyMs === 'number' ? latencyMs : '?'}!`
                : `${latencyMs}ms`}
            </span>
          )}
        </div>
      ) : (
        <span className={`
          grid-cell-octet font-black mono tracking-tight leading-none select-none z-10
          ${getTextColor()}
          ${(theme === 'dark' || theme === 'gray' || (isSelected && !usesBlackSelectedText)) ? 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]' : ''}
        `}>
          {lastOctet}
        </span>
      )}

      {/* 툴팁 (Hover) - 활성 장비 및 스냅샷 비교 상태 노드 모두 상세 툴팁 지원 */}
      {showTooltip && displayDevice && (
        <div className={`
          pointer-events-none absolute 
          ${isLeftEdge ? 'left-0' : isRightEdge ? 'right-0' : 'left-1/2 -translate-x-1/2'}
          ${isTopHalf ? 'top-full mt-3' : 'bottom-full mb-3'}
          hidden group-hover:flex flex-col w-56 sm:w-60 p-3 rounded-xl border z-[100]
          transition-all duration-300 opacity-0 group-hover:opacity-100
          ${getTooltipTheme()}
        `}>
          <div className="text-[11px] font-black border-b border-current border-opacity-10 pb-2 mb-2 flex justify-between items-center gap-1.5">
            <span className="truncate">{ip}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {resolvedCategory && resolvedCategoryMeta && (
                <span
                  title={
                    resolvedCategory.isManualOverride
                      ? currentLang === 'ko'
                        ? `${resolvedCategory.label} (사용자 수동 지정)`
                        : `${resolvedCategory.label} (Manual override)`
                      : resolvedCategory.label
                  }
                  className={`px-1.5 py-0.5 rounded border text-[8.5px] font-bold leading-none ${getCategoryPillThemeClasses(resolvedCategoryMeta.tone, false, theme)}`}
                >
                  {resolvedCategory.shortLabel}
                  {resolvedCategory.isManualOverride ? '*' : ''}
                </span>
              )}
              <div className={`w-2.5 h-2.5 rounded-full ${
                diffStatus === 'new' ? 'bg-emerald-500 animate-pulse' :
                diffStatus === 'offline' ? 'bg-rose-500' :
                diffStatus === 'changed' ? 'bg-amber-500 animate-ping' :
                isGatewayProxyArp ? 'bg-sky-500' :
                hasActiveConflict ? 'bg-rose-500 animate-ping' : 'bg-emerald-500 animate-pulse'
              }`} />
            </div>
          </div>
          
          <div className="space-y-2">
            {/* Diff Comparison Color Header Banner */}
            {diffStatus && (
              <div className={`px-2 py-1 rounded-lg text-[9px] font-black flex items-center justify-between border ${
                diffStatus === 'new'
                  ? (isLightTooltip ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40') :
                diffStatus === 'offline'
                  ? (isLightTooltip ? 'bg-rose-100 text-rose-800 border-rose-300' : 'bg-rose-500/20 text-rose-400 border-rose-500/40') :
                diffStatus === 'changed'
                  ? (isLightTooltip ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-amber-500/20 text-amber-400 border-amber-500/40') :
                  (isLightTooltip ? 'bg-slate-200/80 text-slate-800 border-slate-300' : 'bg-slate-500/20 text-slate-300 border-slate-500/40')
              }`}>
                <span>
                  {diffStatus === 'new' && (currentLang === 'ko' ? '🟢 스냅샷 비교: +신규 노드' : '🟢 Snapshot Diff: +New Node')}
                  {diffStatus === 'offline' && (currentLang === 'ko' ? '🔴 스냅샷 비교: -연결 끊김' : '🔴 Snapshot Diff: -Disconnected')}
                  {diffStatus === 'changed' && (currentLang === 'ko' ? '🟠 스냅샷 비교: !식별자 변동' : '🟠 Snapshot Diff: !Modified')}
                  {diffStatus === 'same' && (currentLang === 'ko' ? '⚪ 스냅샷 비교: =상태 일치' : '⚪ Snapshot Diff: =Identical')}
                </span>
                <span className="text-[8px] uppercase opacity-80">
                  {diffStatus === 'offline' ? 'Offline' : diffStatus.toUpperCase()}
                </span>
              </div>
            )}

            {(typeof latencyMs === 'number' || isUnstable) && status === 'active' && (
              <div className={`px-2 py-1 rounded-lg text-[9px] font-black flex items-center justify-between border ${
                isUnstable || (typeof latencyMs === 'number' && latencyMs >= 150)
                  ? (isLightTooltip ? 'bg-rose-100 text-rose-800 border-rose-300' : 'bg-rose-500/20 text-rose-400 border-rose-500/40')
                  : typeof latencyMs === 'number' && latencyMs >= 60
                  ? (isLightTooltip ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-amber-500/20 text-amber-400 border-amber-500/40')
                  : typeof latencyMs === 'number' && latencyMs >= 15
                  ? (isLightTooltip ? 'bg-sky-100 text-sky-800 border-sky-300' : 'bg-sky-500/20 text-sky-400 border-sky-500/40')
                  : (isLightTooltip ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40')
              }`}>
                <span>
                  {currentLang === 'ko' ? '응답 지연 (RTT)' : 'Response Latency'}
                  {isUnstable ? (currentLang === 'ko' ? ` · 불안정 (${missCount}회 누락)` : ` · Unstable (${missCount} miss)`) : ''}
                </span>
                <span className="font-mono tabular-nums">
                  {typeof latencyMs === 'number' ? `${latencyMs}ms` : '—'}
                </span>
              </div>
            )}

            {customNickname && (
              <div className={`flex flex-col p-1 rounded border ${
                isLightTooltip ? 'bg-amber-100/80 border-amber-300' : 'bg-amber-500/15 border-amber-500/30'
              }`}>
                <span className={`text-[8px] uppercase font-black tracking-wider ${
                  isLightTooltip ? 'text-amber-800' : 'text-amber-500'
                }`}>
                  {currentLang === 'ko' ? '🏷️ 사용자 지정 별칭' : '🏷️ Custom Nickname'}
                </span>
                <span className={`text-[10px] font-black truncate mt-0.5 ${
                  isLightTooltip ? 'text-amber-900' : 'text-amber-400'
                }`}>{customNickname}</span>
              </div>
            )}

            {(isGatewayProxyArp || hasActiveConflict) && (
              isGatewayProxyArp ? (
                <div className={`flex flex-col p-1 rounded border ${
                  isLightTooltip ? 'bg-sky-100 border-sky-300' : 'bg-sky-500/20 border-sky-500/40'
                }`}>
                  <span className={`text-[8px] uppercase font-black tracking-wider ${
                    isLightTooltip ? 'text-sky-800' : 'text-sky-400'
                  }`}>
                    {currentLang === 'ko' ? 'ℹ️ Proxy-ARP 게이트웨이 공유' : 'ℹ️ Proxy-ARP Gateway Sharing'}
                  </span>
                  <span className={`text-[9px] font-bold leading-tight mt-0.5 ${
                    isLightTooltip ? 'text-sky-900' : 'text-sky-300'
                  }`}>
                    {conflictDetails || (currentLang === 'ko' ? "게이트웨이 MAC 대리 응답 (정상)" : "Gateway MAC Proxy-ARP (Normal)")}
                  </span>
                </div>
              ) : (
                <div className={`flex flex-col p-1 rounded border ${
                  isLightTooltip ? 'bg-rose-100 border-rose-300' : 'bg-rose-500/20 border-rose-500/40'
                }`}>
                  <span className={`text-[8px] uppercase font-black tracking-wider ${
                    isLightTooltip ? 'text-rose-800' : 'text-rose-400'
                  }`}>
                    {currentLang === 'ko' ? '⚠️ IP 충돌 주의' : '⚠️ IP Conflict Warning'}
                  </span>
                  <span className={`text-[9px] font-bold leading-tight mt-0.5 ${
                    isLightTooltip ? 'text-rose-900' : 'text-rose-300'
                  }`}>
                    {conflictDetails || (currentLang === 'ko' ? "동일 IP 다중 응답 감지" : "Multiple responses on same IP")}
                  </span>
                </div>
              )
            )}

            <div className="flex flex-col">
              <span className="text-[8px] uppercase font-black opacity-55 tracking-wider">
                {diffStatus === 'offline' ? (currentLang === 'ko' ? '이전 기준 식별명' : 'Baseline Device Name') : s.networkIdentity}
              </span>
              <div className="text-[10px] font-black flex items-center gap-1.5 mt-0.5 flex-wrap">
                <span className={`truncate ${
                  diffStatus === 'offline'
                    ? (isLightTooltip ? 'text-rose-700 line-through opacity-85' : 'text-rose-400 line-through opacity-80')
                    : (isLightTooltip ? 'text-sky-700' : 'text-sky-400')
                }`}>
                  {displayDevice.hostname || s.deviceTypes.generic}
                </span>
                {displayDevice.nameSource && displayDevice.nameSource !== 'UNKNOWN' && (
                  <span className={`px-1 py-0.2 rounded font-black text-[7.5px] border shrink-0 ${
                    displayDevice.nameSource === 'SMB'
                      ? (isLightTooltip ? 'bg-blue-100 text-blue-800 border-blue-300' : 'bg-blue-500/20 text-blue-400 border-blue-500/30') :
                    displayDevice.nameSource === 'NETBIOS'
                      ? (isLightTooltip ? 'bg-indigo-100 text-indigo-800 border-indigo-300' : 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30') :
                    displayDevice.nameSource === 'MDNS'
                      ? (isLightTooltip ? 'bg-purple-100 text-purple-800 border-purple-300' : 'bg-purple-500/20 text-purple-400 border-purple-500/30') :
                    displayDevice.nameSource === 'WSD' || displayDevice.nameSource === 'UPNP'
                      ? (isLightTooltip ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-amber-500/20 text-amber-400 border-amber-500/30') :
                    displayDevice.nameSource === 'SNMP'
                      ? (isLightTooltip ? 'bg-orange-100 text-orange-800 border-orange-300' : 'bg-orange-500/20 text-orange-400 border-orange-500/30') :
                    displayDevice.nameSource === 'WEB'
                      ? (isLightTooltip ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30') :
                      (isLightTooltip ? 'bg-cyan-100 text-cyan-800 border-cyan-300' : 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30')
                  }`} title={`식별 출처: ${displayDevice.nameSource}`}>
                    {displayDevice.nameSource}
                  </span>
                )}
                {displayDevice.deviceModel && (
                  <span className={`px-1 py-0.2 rounded border text-[8px] font-bold shrink-0 ${
                    isLightTooltip ? 'bg-sky-100 text-sky-800 border-sky-300' : 'bg-sky-500/20 text-sky-400 border-sky-500/30'
                  }`}>
                    {displayDevice.deviceModel}
                  </span>
                )}
              </div>
            </div>
            
            <div className="flex flex-col space-y-1">
              <span className="text-[8px] uppercase font-black opacity-55 tracking-wider">
                {diffStatus === 'offline' ? (currentLang === 'ko' ? '이전 제조사 정보' : 'Baseline Vendor Info') : (currentLang === 'ko' ? '제조사 및 MAC' : 'Vendor & MAC')}
              </span>
              {displayDevice.realVendor && displayDevice.realVendor !== (displayDevice.chipsetVendor || displayDevice.vendor) ? (
                <div className="space-y-0.5">
                  <div className={`flex items-center justify-between text-[9px] font-black ${
                    isLightTooltip ? 'text-sky-700' : 'text-sky-400'
                  }`}>
                    <span className="truncate">{displayDevice.realVendor}</span>
                    <span className={`text-[7.5px] px-1 py-0.2 rounded border font-mono ml-1 shrink-0 ${
                      isLightTooltip ? 'bg-sky-100 border-sky-300 text-sky-800' : 'bg-sky-500/20 border-sky-500/30 text-sky-300'
                    }`}>
                      {displayDevice.vendorSource || 'UPnP'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[8px] font-bold opacity-75">
                    <span className="truncate">OUI: {displayDevice.chipsetVendor || displayDevice.vendor}</span>
                    <span className="text-[7px] font-mono opacity-60 shrink-0">OUI</span>
                  </div>
                </div>
              ) : (
                <span className="text-[9px] font-bold truncate">{displayDevice.vendor || 'Unknown'}</span>
              )}
              {displayDevice.mac && (
                <span className="text-[8px] font-mono opacity-70 truncate">{displayDevice.mac}</span>
              )}
            </div>

            {displayDevice.openPorts && displayDevice.openPorts.length > 0 && (
              <div className="flex flex-col pt-1 border-t border-current border-opacity-10">
                <span className="text-[8px] uppercase font-black opacity-55 tracking-wider">{s.listeningPorts}</span>
                <div className="flex flex-wrap gap-1 mt-1">
                   {displayDevice.openPorts.map(p => (
                     <span key={p} className={`text-[8px] font-bold px-1 rounded ${isLightTooltip ? 'bg-slate-200/80 text-slate-800' : 'bg-white/10 text-zinc-200'}`}>{p}</span>
                   ))}
                </div>
              </div>
            )}
          </div>

          {/* Tooltip Arrow */}
          <div className={`
            absolute w-0 h-0 
            ${isLeftEdge ? 'left-4' : isRightEdge ? 'right-4' : 'left-1/2 -translate-x-1/2'}
            ${isTopHalf ? 'bottom-full border-b-[6px]' : 'top-full border-t-[6px]'}
            border-l-[6px] border-l-transparent 
            border-r-[6px] border-r-transparent 
            ${isTopHalf 
              ? (theme === 'white' ? 'border-b-white' : theme === 'beige' ? 'border-b-[#f5ebd6]' : theme === 'dark' ? 'border-b-neutral-900' : 'border-b-zinc-800')
              : (theme === 'white' ? 'border-t-white' : theme === 'beige' ? 'border-t-[#f5ebd6]' : theme === 'dark' ? 'border-t-neutral-900' : 'border-t-zinc-800')
            }
          `} />
        </div>
      )}
    </div>
  );
};

export default React.memo(IPCell);
