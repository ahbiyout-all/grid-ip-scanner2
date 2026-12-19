const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, session, shell, powerMonitor } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

function getWindowsSystemExe(exeName) {
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  return path.join(sysRoot, 'System32', exeName);
}

function getSafeSystemCwd() {
  if (process.platform === 'win32') {
    return process.env.SystemRoot || 'C:\\Windows';
  }
  try {
    return app.getPath('temp');
  } catch (_) {
    return undefined;
  }
}

function isAllowedDistFileUrl(parsed, distDirResolved, indexPath) {
  if (!parsed || parsed.protocol !== 'file:') return false;
  let targetFile = path.resolve(decodeURIComponent(parsed.pathname.replace(/^\/([A-Za-z]:)/, '$1')));
  let distBase = distDirResolved;
  let indexResolved = path.resolve(indexPath);
  if (process.platform === 'win32') {
    targetFile = targetFile.toLowerCase();
    distBase = distBase.toLowerCase();
    indexResolved = indexResolved.toLowerCase();
  }
  return targetFile.startsWith(distBase + path.sep) || targetFile === indexResolved;
}

function isStrictValidatedSshUrl(parsed) {
  if (!parsed || parsed.protocol !== 'ssh:') return false;
  if (parsed.username !== 'root' || parsed.password !== '') return false;
  if (parsed.search || parsed.hash) return false;
  if (parsed.pathname && parsed.pathname !== '/') return false;
  const host = parsed.hostname || '';
  const octets = host.split('.');
  if (octets.length !== 4) return false;
  for (const part of octets) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
  }
  if (parsed.port) {
    const portNum = Number(parsed.port);
    if (!/^\d{1,5}$/.test(parsed.port) || portNum < 1 || portNum > 65535) return false;
  }
  return true;
}

function openValidatedExternalUrl(rawUrl, contextLabel) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || isStrictValidatedSshUrl(parsed)) {
      shell.openExternal(parsed.toString()).catch((err) => {
        console.warn(`Failed to open external URL${contextLabel ? ` (${contextLabel})` : ''}:`, err);
      });
      return true;
    }
  } catch (_) {}
  return false;
}

let mainWindow = null;
let topologyWindow = null;
let tray = null;
let currentContextMenu = null;
let isQuitting = false;
let isExplicitExit = false;
let closeToTrayEnabled = true;
let lastTrayRestoreAt = 0;

function restoreMainWindow(onReadyCallback) {
  const now = Date.now();
  if (!onReadyCallback && now - lastTrayRestoreAt < 300) {
    return;
  }
  lastTrayRestoreAt = now;

  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
    if (typeof onReadyCallback === 'function') {
      if (mainWindow.webContents && !mainWindow.webContents.isLoading()) {
        onReadyCallback();
      } else {
        mainWindow.once('ready-to-show', onReadyCallback);
      }
    }
  } else {
    createWindow();
    if (typeof onReadyCallback === 'function' && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.once('ready-to-show', onReadyCallback);
    }
  }
}

function showTrayBalloon(title, content) {
  try {
    if (tray && tray.displayBalloon) {
      tray.displayBalloon({
        title: title || 'Grid IP Scanner2',
        content: content || '24/7 백그라운드 침입 감시 가동 중'
      });
    }
  } catch (e) {
    console.warn('Failed to display tray balloon:', e);
  }
}

// Use a deterministic temp userData path so Chromium's single-instance lock works reliably across launches
const tempUserData = path.join(app.getPath('temp'), 'grid_ip_scanner_electron');
app.setPath('userData', tempUserData);

// Disable Chromium translation prompts and force Korean locale
app.commandLine.appendSwitch('disable-features', 'Translate');
app.commandLine.appendSwitch('disable-translate');
app.commandLine.appendSwitch('lang', 'ko');

function getIconPath() {
  const candidates = [
    path.join(__dirname, 'icon.png'),
    path.join(__dirname, 'icon_256.png'),
    path.join(__dirname, 'Grid IP Scanner2.png'),
    path.join(__dirname, 'icon.ico')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return path.join(__dirname, 'icon.ico');
}

function sendToMainWindow(channel, ...args) {
  try {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
      mainWindow.webContents.send(channel, ...args);
    }
  } catch (err) {
    console.warn(`Failed to send IPC message [${channel}] to mainWindow:`, err);
  }
}

function sendToTopologyWindow(channel, ...args) {
  try {
    if (topologyWindow && !topologyWindow.isDestroyed() && topologyWindow.webContents) {
      topologyWindow.webContents.send(channel, ...args);
    }
  } catch (err) {
    console.warn(`Failed to send IPC message [${channel}] to topologyWindow:`, err);
  }
}

function createTray() {
  if (tray) return;

  const iconPath = getIconPath();
  let icon;
  try {
    icon = nativeImage.createFromPath(iconPath);
  } catch (e) {
    icon = nativeImage.createEmpty();
  }

  tray = new Tray(icon.isEmpty() ? iconPath : icon);
  tray.setToolTip('Grid IP Scanner2 - 24/7 백그라운드 침입 감시 & 스케줄러 가동 중');

  currentContextMenu = Menu.buildFromTemplate([
    {
      label: '🌐 Grid IP Scanner2 메인 화면 열기',
      click: () => {
        restoreMainWindow();
      }
    },
    {
      id: 'tray-status-tooltip-item',
      label: '💬 상태: 📌 대기 중 (Ready)',
      enabled: false
    },
    {
      id: 'tray-scheduler-status-item',
      label: '⏱️ 스케줄러: 대기 중',
      enabled: false
    },
    { type: 'separator' },
    {
      id: 'intruder-watch-item',
      label: '🚨 24/7 백그라운드 침입 감시 (Enable Intruder Watch)',
      type: 'checkbox',
      checked: false,
      click: (item) => {
        sendToMainWindow('tray-toggle-intruder', item.checked);
      }
    },
    {
      id: 'toggle-scan-item',
      label: '⚡ 그리드 네트워크 스캔 시작 (Toggle Scan Mode)',
      click: () => {
        sendToMainWindow('tray-toggle-scan');
      }
    },
    {
      id: 'toggle-scheduler-pause-item',
      label: '⏸️ 활성 스케줄러 일시정지 / 재개',
      type: 'checkbox',
      checked: false,
      click: (item) => {
        sendToMainWindow('tray-toggle-scheduler-pause', item.checked);
      }
    },
    {
      id: 'run-schedule-now-item',
      label: '⏭️ 예약 스케줄 즉시 실행',
      click: () => {
        sendToMainWindow('tray-run-schedule-now');
      }
    },
    {
      id: 'toggle-dnd-item',
      label: '🔕 방해금지 모드 (DND)',
      type: 'checkbox',
      checked: false,
      click: (item) => {
        sendToMainWindow('tray-toggle-dnd', item.checked);
      }
    },
    {
      id: 'show-intruder-log-item',
      label: '📜 낯선 기기 감시 로그 열기 (Show Intruder Log)',
      click: () => {
        restoreMainWindow(() => {
          sendToMainWindow('tray-open-intruder-log');
        });
      }
    },
    {
      label: '🧹 DNS 캐시 플러시 (ipconfig /flushdns)',
      click: () => {
        if (process.platform !== 'win32') return;
        execFile(getWindowsSystemExe('ipconfig.exe'), ['/flushdns'], { cwd: getSafeSystemCwd(), windowsHide: true }, (err) => {
          if (err) {
            console.warn('DNS flush failed:', err);
            return;
          }
          if (tray && tray.displayBalloon) {
            tray.displayBalloon({
              title: 'Grid IP Scanner2',
              content: 'DNS 캐시가 성공적으로 초기화되었습니다.'
            });
          }
        });
      }
    },
    {
      label: '⚙️ Windows 네트워크 어댑터 제어판 (ncpa.cpl)',
      click: () => {
        if (process.platform !== 'win32') return;
        execFile(getWindowsSystemExe('control.exe'), ['ncpa.cpl'], { cwd: getSafeSystemCwd(), windowsHide: true }, (err) => {
          if (err) console.warn('Failed to open ncpa.cpl:', err);
        });
      }
    },
    { type: 'separator' },
    {
      id: 'exit-application-item',
      label: '🛑 애플리케이션 완전 종료 (Exit Application)',
      click: () => {
        terminateApplicationCleanly();
      }
    }
  ]);

  tray.setContextMenu(currentContextMenu);

  const restoreWindow = () => {
    restoreMainWindow();
  };

  tray.on('double-click', restoreWindow);
  tray.on('click', restoreWindow);

  // Initial tray balloon notification
  if (tray.displayBalloon) {
    tray.displayBalloon({
      title: 'Grid IP Scanner2 백그라운드 트레이 가동',
      content: '24/7 낯선 기기 침입 감지 및 정기 스캔 스케줄러가 트레이에서 지속 가동됩니다.'
    });
  }
}

function createWindow(showOnStart = true) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (showOnStart) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
    return mainWindow;
  }

  const iconPath = getIconPath();

  mainWindow = new BrowserWindow({
    width: 950,
    height: 700,
    minWidth: 800,
    minHeight: 600,
    show: showOnStart,
    title: "Grid IP Scanner2",
    icon: iconPath,
    backgroundColor: '#020617',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  const indexPath = path.join(__dirname, 'dist', 'index.html');
  const distDirResolved = path.resolve(path.join(__dirname, 'dist'));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openValidatedExternalUrl(url, 'mainWindow');
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const parsed = new URL(url);
      if (isAllowedDistFileUrl(parsed, distDirResolved, indexPath)) {
        return;
      }
      event.preventDefault();
      openValidatedExternalUrl(url, 'mainWindow navigation');
    } catch (_) {
      event.preventDefault();
    }
  });

  mainWindow.loadFile(indexPath).catch(err => {
    console.error("Failed to load index.html:", err);
  });

  // Close to Tray behavior
  mainWindow.on('close', (event) => {
    if (!isExplicitExit) {
      if (closeToTrayEnabled) {
        event.preventDefault();
        sendToMainWindow('window-hidden-to-tray');
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.hide();
        }
        showTrayBalloon(
          'Grid IP Scanner2',
          '앱이 시스템 트레이로 최소화되었습니다. 24/7 침입 감시 및 무인 스케줄러가 계속 가동됩니다.'
        );
        return false;
      } else {
        event.preventDefault();
        terminateApplicationCleanly();
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createOrFocusTopologyWindow() {
  if (topologyWindow && !topologyWindow.isDestroyed()) {
    if (topologyWindow.isMinimized()) topologyWindow.restore();
    if (!topologyWindow.isVisible()) topologyWindow.show();
    topologyWindow.focus();
    return topologyWindow;
  }

  const iconPath = getIconPath();
  topologyWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 880,
    minHeight: 600,
    show: true,
    title: 'Grid IP Scanner2 - 토폴로지 맵',
    icon: iconPath,
    backgroundColor: '#020617',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  const indexPath = path.join(__dirname, 'dist', 'index.html');
  const distDirResolved = path.resolve(path.join(__dirname, 'dist'));

  topologyWindow.webContents.setWindowOpenHandler(({ url }) => {
    openValidatedExternalUrl(url, 'topologyWindow');
    return { action: 'deny' };
  });

  topologyWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const parsed = new URL(url);
      if (isAllowedDistFileUrl(parsed, distDirResolved, indexPath)) {
        return;
      }
      event.preventDefault();
      openValidatedExternalUrl(url, 'topologyWindow navigation');
    } catch (_) {
      event.preventDefault();
    }
  });

  topologyWindow.loadFile(indexPath, { query: { window: 'topology' } }).catch(err => {
    console.error('Failed to load detached topology index.html:', err);
  });

  // Closing the detached topology window must never quit the app or trigger tray minimization.
  topologyWindow.on('closed', () => {
    topologyWindow = null;
  });

  return topologyWindow;
}

function isTrustedIpcSender(event) {
  try {
    const frameUrl = event && event.senderFrame && event.senderFrame.url;
    if (!frameUrl || typeof frameUrl !== 'string') return false;
    const parsed = new URL(frameUrl);
    if (parsed.protocol === 'file:') {
      const distDirResolved = path.resolve(path.join(__dirname, 'dist'));
      const indexPath = path.join(distDirResolved, 'index.html');
      return isAllowedDistFileUrl(parsed, distDirResolved, indexPath);
    }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      const host = (parsed.hostname || '').toLowerCase();
      return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    }
  } catch (_) {}
  return false;
}

function clampFiniteInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

// IPC Handlers
ipcMain.on('set-close-to-tray', (event, val) => {
  if (!isTrustedIpcSender(event)) return;
  closeToTrayEnabled = Boolean(val);
});

ipcMain.handle('get-close-to-tray', (event) => {
  if (!isTrustedIpcSender(event)) return closeToTrayEnabled;
  return closeToTrayEnabled;
});

ipcMain.handle('open-topology-window', (event) => {
  if (!isTrustedIpcSender(event)) {
    return { success: false, error: 'Untrusted IPC sender' };
  }
  try {
    createOrFocusTopologyWindow();
    return { success: true, mode: 'electron' };
  } catch (err) {
    console.error('Failed to open detached topology window:', err);
    return { success: false, error: err && err.message ? err.message : 'Failed to open window' };
  }
});

ipcMain.handle('focus-main-window', (event) => {
  if (!isTrustedIpcSender(event)) {
    return { success: false, error: 'Untrusted IPC sender' };
  }
  try {
    restoreMainWindow();
    return { success: true };
  } catch (err) {
    return { success: false, error: err && err.message ? err.message : 'Failed to focus main window' };
  }
});

ipcMain.on('topology-sync-broadcast', (event, payload) => {
  if (!isTrustedIpcSender(event)) return;
  if (!payload || typeof payload !== 'object') return;
  const senderId = event.sender ? event.sender.id : -1;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && mainWindow.webContents.id !== senderId) {
    sendToMainWindow('topology-sync-message', payload);
  }
  if (topologyWindow && !topologyWindow.isDestroyed() && topologyWindow.webContents && topologyWindow.webContents.id !== senderId) {
    sendToTopologyWindow('topology-sync-message', payload);
  }
});

ipcMain.on('minimize-to-tray', (event) => {
  if (!isTrustedIpcSender(event)) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    sendToMainWindow('window-hidden-to-tray');
    mainWindow.hide();
    if (tray && tray.displayBalloon) {
      tray.displayBalloon({
        title: 'Grid IP Scanner2',
        content: '시스템 트레이 영역으로 최소화되었습니다.'
      });
    }
  }
});

ipcMain.on('show-tray-notification', (event, msg) => {
  if (!isTrustedIpcSender(event)) return;
  const safeMsg = typeof msg === 'string' && msg.trim()
    ? msg.replace(/[\r\n\x00-\x1f]/g, ' ').trim().slice(0, 256)
    : '24/7 백그라운드 스캔 상태 업데이트';
  if (tray && tray.displayBalloon) {
    tray.displayBalloon({
      title: 'Grid IP Scanner2',
      content: safeMsg
    });
  }
});

ipcMain.on('update-tray-status', (event, status) => {
  if (!isTrustedIpcSender(event)) return;
  if (!tray) return;
  const safeStatus = status && typeof status === 'object' ? status : {};
  const intruderWatch = safeStatus.intruderWatch;
  const isScanning = safeStatus.isScanning;
  const intruderCount = clampFiniteInt(safeStatus.intruderCount, 0, 100000, 0);
  const conflictCount = clampFiniteInt(safeStatus.conflictCount, 0, 100000, 0);
  const statusMessage = typeof safeStatus.statusMessage === 'string'
    ? safeStatus.statusMessage.replace(/[\r\n\x00-\x1f]/g, ' ').trim().slice(0, 160)
    : '';
  const schedulerPaused = safeStatus.schedulerPaused;
  const activeScheduleCount = clampFiniteInt(safeStatus.activeScheduleCount, 0, 1000, 0);
  const dndActive = safeStatus.dndActive;
  let toolTipText = 'Grid IP Scanner2';
  if (statusMessage) {
    toolTipText += ` - ${statusMessage}`;
  } else if (intruderCount > 0 || conflictCount > 0) {
    toolTipText += ` - 🚨 침입 ${intruderCount}대 · 충돌 ${conflictCount}건!`;
  } else if (isScanning) {
    toolTipText += ' - ⚡ 그리드 네트워크 스캔 진행 중...';
  } else if (intruderWatch) {
    toolTipText += ' - 🚨 24/7 백그라운드 침입 감시 가동 중';
  } else {
    toolTipText += ' - 📌 시스템 트레이 대기 중';
  }
  if (dndActive) {
    toolTipText += ' [방해금지]';
  }
  tray.setToolTip(toolTipText.slice(0, 127));

  if (currentContextMenu) {
    const tooltipItem = currentContextMenu.items.find(i => i.id === 'tray-status-tooltip-item');
    if (tooltipItem) {
      tooltipItem.label = statusMessage ? `💬 상태: ${statusMessage}` : '💬 상태: 📌 대기 중 (Ready)';
    }

    const schedStatusItem = currentContextMenu.items.find(i => i.id === 'tray-scheduler-status-item');
    if (schedStatusItem) {
      if (schedulerPaused) {
        schedStatusItem.label = `⏸️ 스케줄러 일시정지 (${activeScheduleCount || 0}개 대기)`;
      } else if (activeScheduleCount && activeScheduleCount > 0) {
        schedStatusItem.label = `⏱️ 스케줄러 가동 중 (${activeScheduleCount}개)`;
      } else {
        schedStatusItem.label = '⏱️ 스케줄러: 등록된 예약 없음';
      }
    }

    if (typeof intruderWatch === 'boolean') {
      const item = currentContextMenu.items.find(i => i.id === 'intruder-watch-item');
      if (item && item.checked !== intruderWatch) {
        item.checked = intruderWatch;
      }
    }

    if (typeof schedulerPaused === 'boolean') {
      const schedPauseItem = currentContextMenu.items.find(i => i.id === 'toggle-scheduler-pause-item');
      if (schedPauseItem && schedPauseItem.checked !== schedulerPaused) {
        schedPauseItem.checked = schedulerPaused;
      }
    }

    if (typeof dndActive === 'boolean') {
      const dndItem = currentContextMenu.items.find(i => i.id === 'toggle-dnd-item');
      if (dndItem && dndItem.checked !== dndActive) {
        dndItem.checked = dndActive;
      }
    }

    if (typeof isScanning === 'boolean') {
      const scanItem = currentContextMenu.items.find(i => i.id === 'toggle-scan-item');
      if (scanItem) {
        scanItem.label = isScanning
          ? '⏹️ 그리드 네트워크 스캔 중지 (Stop Scan)'
          : '⚡ 그리드 네트워크 스캔 시작 (Toggle Scan Mode)';
      }
    }

    try {
      tray.setContextMenu(currentContextMenu);
    } catch (_) {}
  }
});

async function terminateApplicationCleanly() {
  if (isExplicitExit) return;
  isExplicitExit = true;
  isQuitting = true;

  const cleanupTasks = [];

  // 1. Terminate Windows Background Service cleanly if running
  try {
    if (process.platform === 'win32') {
      cleanupTasks.push(new Promise((resolve) => {
        execFile(getWindowsSystemExe('sc.exe'), ['stop', 'GridIPScannerService'], { cwd: getSafeSystemCwd(), windowsHide: true, timeout: 1500 }, () => resolve());
      }));
    }
  } catch (e) {
    console.warn('Failed to stop GridIPScannerService:', e);
  }

  // 2. Destroy System Tray cleanly
  if (tray) {
    try {
      tray.destroy();
      tray = null;
    } catch (e) {}
  }

  // 3. Cleanly close and destroy detached topology & main windows
  if (topologyWindow && !topologyWindow.isDestroyed()) {
    try {
      topologyWindow.removeAllListeners('close');
      topologyWindow.destroy();
      topologyWindow = null;
    } catch (e) {}
  } else {
    topologyWindow = null;
  }

  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.removeAllListeners('close');
      mainWindow.destroy();
      mainWindow = null;
    } catch (e) {}
  } else {
    mainWindow = null;
  }

  // 4. Clear ephemeral HTTP cache while preserving persistent userData/localStorage
  if (session.defaultSession) {
    cleanupTasks.push(session.defaultSession.clearCache().catch(() => {}));
  }

  await Promise.race([
    Promise.allSettled(cleanupTasks),
    new Promise((resolve) => setTimeout(resolve, 800))
  ]);

  app.quit();
  process.exit(0);
}

ipcMain.on('exit-application', (event) => {
  if (!isTrustedIpcSender(event)) return;
  terminateApplicationCleanly();
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  isExplicitExit = true;
  isQuitting = true;
  app.exit(0);
} else {
  app.on('second-instance', () => {
    restoreMainWindow();
  });

  app.whenReady().then(() => {
    const startInTray = process.argv.some((arg) => arg.toLowerCase() === '--tray');

    try {
      powerMonitor.on('shutdown', () => {
        isExplicitExit = true;
        isQuitting = true;
      });
    } catch (_) {}

    // CRITICAL: Activate System Tray FROM THE BEGINNING (처음부터 시스템 트레이 활성화)
    createTray();

    // Create Main Window (keep hidden without flash when started silently via --tray)
    createWindow(!startInTray);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      } else {
        restoreMainWindow();
      }
    });
  });
}

app.on('session-end', () => {
  isExplicitExit = true;
  isQuitting = true;
});

app.on('before-quit', (event) => {
  if (!isExplicitExit && closeToTrayEnabled) {
    event.preventDefault();
    sendToMainWindow('window-hidden-to-tray');
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
    }
    showTrayBalloon(
      'Grid IP Scanner2',
      '앱이 시스템 트레이로 최소화되었습니다. 24/7 침입 감시 및 무인 스케줄러가 계속 가동됩니다.'
    );
    return;
  }
  isQuitting = true;
});

app.on('window-all-closed', async () => {
  if (isExplicitExit) {
    return;
  }
  if (isQuitting || process.platform === 'darwin') {
    if (session.defaultSession) {
      await session.defaultSession.clearCache().catch(() => {});
    }
    if (process.platform !== 'darwin') app.quit();
  }
});
