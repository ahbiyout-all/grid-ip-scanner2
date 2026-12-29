import { isCapacitorNative } from './apiConfig';
import type { NativeModulesStatus } from '../types';

export type AppRuntimeKind = 'android' | 'desktop' | 'web';

export interface PlatformCapabilities {
  runtime: AppRuntimeKind;
  isAndroidNative: boolean;
  isElectron: boolean;
  /** True when running inside Electron or connected to a non-Android local Go desktop engine. */
  isDesktopNative: boolean;
  /** Windows-only native capture module diagnostics modal (Npcap / PktMon / DLLs). */
  supportsNativeModulesModal: boolean;
  /** Desktop system tray & close-to-tray preference controls. */
  supportsSystemTray: boolean;
  /** Windows Session 0 background service install/start/stop controls. */
  supportsWindowsService: boolean;
  /** Passive L2 LLDP/CDP/EDP/FDP socket/kernel capture & 30s listen. */
  supportsL2PassiveCapture: boolean;
  /** Windows UAC Administrator elevation action. */
  supportsAdminElevation: boolean;
  /** Raw Npcap / PktMon packet inspection. */
  supportsRawPacketCapture: boolean;
}

export interface ResolvePlatformCapabilitiesInput {
  isAndroidNative?: boolean;
  isElectron?: boolean;
  goEngineAlive?: boolean;
  nativeModules?: (Partial<
    Pick<
      NativeModulesStatus,
      'platform' | 'l2CaptureReady' | 'npcapInstalled' | 'pktmonAvailable'
    >
  > & {
    androidNative?: boolean;
  }) | null;
}

export function detectElectronRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as any;
  const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '').toLowerCase() : '';
  return Boolean(win.electron || win.electronAPI?.isElectron || ua.includes('electron'));
}

/**
 * Single source of truth for runtime platform capabilities across Android, Desktop (Go/Electron), and Web.
 * Avoids scattering raw `isCapacitorNative()` / OS checks across UI components.
 */
export function resolvePlatformCapabilities(
  input: ResolvePlatformCapabilitiesInput = {}
): PlatformCapabilities {
  const isAndroidNative =
    input.isAndroidNative ??
    Boolean(
      isCapacitorNative() ||
        input.nativeModules?.androidNative ||
        input.nativeModules?.platform === 'android'
    );
  const isElectron = !isAndroidNative && (input.isElectron ?? detectElectronRuntime());
  const isDesktopNative =
    !isAndroidNative && (isElectron || Boolean(input.goEngineAlive));

  const runtime: AppRuntimeKind = isAndroidNative
    ? 'android'
    : isDesktopNative
    ? 'desktop'
    : 'web';

  const supportsDesktopOnly = !isAndroidNative;

  return {
    runtime,
    isAndroidNative,
    isElectron,
    isDesktopNative,
    supportsNativeModulesModal: supportsDesktopOnly,
    supportsSystemTray: supportsDesktopOnly,
    supportsWindowsService: supportsDesktopOnly,
    supportsL2PassiveCapture: supportsDesktopOnly,
    supportsAdminElevation: supportsDesktopOnly,
    supportsRawPacketCapture: supportsDesktopOnly,
  };
}
