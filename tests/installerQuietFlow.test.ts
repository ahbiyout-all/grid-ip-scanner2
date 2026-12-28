import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const issPath = path.join(rootDir, 'installer', 'Grid_IP_Scanner2_Dedicated_Setup.iss');
const goInstallerPath = path.join(rootDir, 'installer', 'setup_builder.go');
const autoUpdatePath = path.join(rootDir, 'scripts', 'auto-update.bat');
const updateModalPath = path.join(rootDir, 'components', 'UpdateModal.tsx');
const helpModalPath = path.join(rootDir, 'components', 'HelpUpdateModal.tsx');

test('Inno Setup preserves manual interactive wizard while supporting quiet /VERYSILENT /AUTOUPDATE tray relaunch', () => {
  const iss = fs.readFileSync(issPath, 'utf8');

  // Standalone manual runs retain classic interactive pages
  assert.match(iss, /^DisableWelcomePage=no$/m);
  assert.match(iss, /^DisableReadyPage=no$/m);
  assert.match(iss, /^DisableFinishedPage=no$/m);
  assert.match(iss, /^LicenseFile=\.\.\\docs\\LICENSE\.md$/m);
  assert.match(iss, /^InfoBeforeFile=NOTICE_BEFORE_INSTALL\.txt$/m);
  assert.doesNotMatch(iss, /function ShouldSkipPage\(/);

  // Force-close locked applications & hide legacy uninstaller cleanly
  assert.match(iss, /^CloseApplications=force$/m);
  assert.match(iss, /^RestartApplications=no$/m);
  assert.match(
    iss,
    /Exec\(UninstallExe,\s*'\/VERYSILENT \/NORESTART \/SUPPRESSMSGBOXES',\s*'',\s*SW_HIDE/
  );

  // InitializeSetup stops running app & service first
  assert.match(iss, /function InitializeSetup\(\):\s*Boolean;[\s\S]*RunUninstallAndCleanup\(UninstallExe,\s*ExistingDir\)/);
  assert.match(iss, /procedure RunUninstallAndCleanup\([\s\S]*StopExistingAppAndService\(ExistingDir\)/);
  assert.match(iss, /StopExistingAppAndService[\s\S]*\$ancestorPids/);
  assert.match(iss, /3031,\s*3030,\s*3032,\s*3033,\s*8080/);

  // Manual Finish-page checkbox + /AUTOUPDATE silent --tray launch
  assert.match(
    iss,
    /Filename:\s*"\{app\}\\\{#MyAppExeName\}";\s*Parameters:\s*"--tray";[^\r\n]*Flags:\s*nowait\s+postinstall\s+skipifsilent\s+runascurrentuser/
  );
  assert.match(
    iss,
    /Filename:\s*"\{app\}\\\{#MyAppExeName\}";\s*Parameters:\s*"--tray";\s*Flags:\s*nowait\s+runascurrentuser;\s*Check:\s*IsAutoUpdateMode/
  );
});

test('Go fallback installer keeps manual GUI wizard, stops running processes first, and handles silent /AUTOUPDATE', () => {
  const goSrc = fs.readFileSync(goInstallerPath, 'utf8');

  // Running processes terminated before both silent and manual installs
  assert.match(goSrc, /killExistingProcesses\(\)[\s\S]*if isSilent\(\)[\s\S]*performInstallationSilent\(\)[\s\S]*runGUIInstaller\(\)/);

  // Full ancestor chain guard & expanded port shutdown
  assert.match(goSrc, /\$ancestorPids\s*=\s*@\(\$me,\s*%d\)/);
  assert.match(goSrc, /"3031",\s*"3030",\s*"3032",\s*"3033",\s*"8080"/);

  // Legacy uninstallers executed silently with HideWindow: true
  assert.match(goSrc, /exec\.Command\(u,\s*"\/VERYSILENT",\s*"\/NORESTART",\s*"\/SUPPRESSMSGBOXES"\)/);
  assert.match(goSrc, /HideWindow:\s*true/);

  // Manual GUI starts at step 0; silent + /AUTOUPDATE installs quietly and relaunches --tray
  assert.match(goSrc, /var wizardStep int = 0/);
  assert.match(goSrc, /if isAutoUpdate\(\)[\s\S]*launchInstalledAppQuietly\(\)/);
});

test('In-app update modals and auto-update.bat trigger quiet /AUTOUPDATE flow', () => {
  const bat = fs.readFileSync(autoUpdatePath, 'utf8');
  assert.match(bat, /'\/VERYSILENT','\/NORESTART','\/SUPPRESSMSGBOXES','\/AUTOUPDATE'/);

  const updateModal = fs.readFileSync(updateModalPath, 'utf8');
  assert.match(updateModal, /triggerInAppSilentUpdate/);
  assert.match(updateModal, /fallbackInstallerUrl/); // manual download option remains available

  const helpModal = fs.readFileSync(helpModalPath, 'utf8');
  assert.match(helpModal, /triggerInAppSilentUpdate/);
});

// Phase 2 Expanded Installer Parity & Regression Matrix (Scenarios US-9 .. US-10)
test('Scenario US-9: Manual installer pages remain fully interactive in both Inno Setup and Go fallback when run standalone', () => {
  const iss = fs.readFileSync(issPath, 'utf8');
  assert.match(iss, /^DisableDirPage=auto$/m);
  assert.match(iss, /^DisableProgramGroupPage=auto$/m);
  assert.match(iss, /^ShowLanguageDialog=auto$/m);
  assert.doesNotMatch(iss, /^DisableWelcomePage=yes$/m);
  assert.doesNotMatch(iss, /^DisableFinishedPage=yes$/m);

  const goSrc = fs.readFileSync(goInstallerPath, 'utf8');
  assert.match(goSrc, /if wizardStep == 0[\s\S]*wizardStep = 1[\s\S]*else if wizardStep == 1[\s\S]*wizardStep = 2[\s\S]*go performInstallationGUI\(\)/);
  assert.match(goSrc, /case WM_APP_FINISHED:[\s\S]*isFinished = true[\s\S]*wizardStep = 3/);
  assert.doesNotMatch(goSrc, /go func\(exe string\)\s*\{\s*registerFirewallRule/);

  const updateModal = fs.readFileSync(updateModalPath, 'utf8');
  assert.match(updateModal, /handleInstallQuietUpdate/);
  assert.match(updateModal, /updateInstallStatus/);
  const helpModal = fs.readFileSync(helpModalPath, 'utf8');
  assert.match(helpModal, /handleInAppQuietSetup/);
  assert.match(helpModal, /setupStatusText/);
});

test('Scenario US-10: Generated uninstall.bat supports silent uninstallation, stops service/Chromium/Electron, and avoids deferred deletion during upgrades', () => {
  const goSrc = fs.readFileSync(goInstallerPath, 'utf8');
  assert.match(goSrc, /if \/i "%~1"=="\/SILENT" set "SILENT_MODE=1"/);
  assert.match(goSrc, /if \/i "%~1"=="\/VERYSILENT" set "SILENT_MODE=1"/);
  assert.match(goSrc, /if \/i "%~1"=="\/NO_DEFERRED_RD" set "NO_DEFERRED_RD=1"/);
  assert.match(goSrc, /sc stop GridIPScannerService/);
  assert.match(goSrc, /GridScanner2App\|--app=.*\((303\\d\|8080)\)/);
  assert.match(goSrc, /electron\\\.exe.*grid_ip_scanner/);
});

test('Scenario US-11: Upgrades use versionless shortcut names, purge legacy/OneDrive desktop icons and stale Run keys, and refresh Explorer icon cache', () => {
  const iss = fs.readFileSync(issPath, 'utf8');
  const goSrc = fs.readFileSync(goInstallerPath, 'utf8');
  const regBat = fs.readFileSync(path.join(rootDir, 'scripts', 'register-windows-app.bat'), 'utf8');

  // Inno Setup: versionless [Icons] & HKLM Run key, [InstallDelete] shortcut sweeps, OneDrive/Users cleanup, icon cache refresh
  assert.match(iss, /Name:\s*"\{autodesktop\}\\\{#MyAppName\}";/);
  assert.doesNotMatch(iss, /Name:\s*"\{autodesktop\}\\\{#MyAppName\} v\{#MyAppVersion\}"/);
  assert.match(iss, /Name:\s*"\{group\}\\\{#MyAppName\}";/);
  assert.match(iss, /Root:\s*HKLM;\s*Subkey:\s*"Software\\Microsoft\\Windows\\CurrentVersion\\Run";\s*ValueType:\s*string;\s*ValueName:\s*"\{#MyAppName\}";/);
  assert.match(iss, /Type:\s*files;\s*Name:\s*"\{commondesktop\}\\Grid IP Scanner\*\.lnk"/);
  assert.match(iss, /Type:\s*files;\s*Name:\s*"\{userdesktop\}\\Grid IP Scanner\*\.lnk"/);
  assert.match(iss, /procedure CleanupLegacyShortcutsAndRunKeys\(\);/);
  assert.match(iss, /OneDrive\*/);
  assert.match(iss, /SHChangeNotify/);
  assert.match(iss, /ie4uinit\.exe/);
  assert.match(iss, /else if CurStep = ssPostInstall then[\s\S]*RefreshDesktopIconCache\(\);/);

  // Go fallback installer: versionless shortcuts, active cleanup before creating new shortcut, OneDrive/Users sweep in uninstall.bat
  assert.match(goSrc, /createDesktopShortcut\(aliasExe,\s*AppName\)/);
  assert.match(goSrc, /createDesktopShortcut\(launchPath,\s*AppName\)/);
  assert.match(goSrc, /createStartMenuShortcut\(aliasExe,\s*AppName\)/);
  assert.doesNotMatch(goSrc, /createDesktopShortcut\([^)]*AppVersion/);
  assert.match(goSrc, /func cleanupLegacyShortcutsAndRunKeys\(\)/);
  assert.match(goSrc, /func refreshDesktopIconCache\(\)/);
  assert.match(goSrc, /Grid IP Scanner\*\.lnk/);
  assert.match(goSrc, /OneDrive\*/);
  assert.match(goSrc, /ie4uinit\.exe -show/);

  // register-windows-app.bat uninstaller also clears broad Grid IP Scanner patterns and OneDrive Desktop
  assert.match(regBat, /Grid IP Scanner\*\.lnk/);
  assert.match(regBat, /Grid_IP_Scanner\*\.lnk/);
  assert.match(regBat, /OneDrive\*/);
  assert.match(regBat, /ie4uinit\.exe -show/);
});
