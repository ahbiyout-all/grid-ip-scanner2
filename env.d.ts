declare const __APP_EDITION__: 'community' | 'commercial';

declare module "*.png" {
  const value: string;
  export default value;
}

declare module "*.ico" {
  const value: string;
  export default value;
}

interface ElectronAPI {
  isElectron?: boolean;
  minimizeToTray?: () => void;
  showTrayNotification?: (msg: string) => void;
  updateTrayStatus?: (status: {
    intruderWatch?: boolean;
    isScanning?: boolean;
    intruderCount?: number;
    statusMessage?: string;
  }) => void;
  onToggleIntruder?: (callback: (val: boolean) => void) => (() => void) | void;
  onOpenIntruderLog?: (callback: () => void) => (() => void) | void;
  onToggleScan?: (callback: () => void) => (() => void) | void;
  onWindowHiddenToTray?: (callback: () => void) => (() => void) | void;
  setCloseToTray?: (enabled: boolean) => void;
  getCloseToTray?: () => Promise<boolean>;
  exitApplication?: () => void;
  focusMainWindow?: () => Promise<{ success: boolean; error?: string }>;
  saveReportFile?: (payload: {
    filename: string;
    mimeType: string;
    base64: string;
  }) => Promise<{ success: boolean; canceled?: boolean; filePath?: string; error?: string }>;
  onDownloadFailed?: (
    callback: (info: { filename?: string; state?: string; error?: string }) => void
  ) => (() => void) | void;
}

interface AndroidDownloadBridge {
  saveBase64File?: (filename: string, mimeType: string, base64Data: string) => string;
}

interface AndroidScanBridge {
  getApiBaseUrl?: () => string;
}

interface Window {
  electronAPI?: ElectronAPI;
  AndroidDownloadBridge?: AndroidDownloadBridge;
  AndroidScanBridge?: AndroidScanBridge;
}
