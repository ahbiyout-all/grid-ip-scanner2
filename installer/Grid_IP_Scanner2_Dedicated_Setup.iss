; =====================================================================
; Grid IP Scanner2 - Dedicated Isolated Inno Setup 6 Script
; Detailed Step-by-Step Installation Wizard & Guaranteed Isolated Environment
; Copyright (c) 2025-2026 AhBiYout  All rights reserved.
; =====================================================================

#define MyAppName "Grid IP Scanner2"
#define MyAppVersion "2.11.0"
#define MyAppPublisher "AhBiYout"
#define MyAppURL "https://github.com/AhBiYout-all/grid-ip-scanner2"
#define MyAppBlogURL "https://ahbiyoutvibe.blogspot.com/"
#define MyAppExeName "Grid_IP_Scanner2.exe"
#define MyAppSourceExe "Grid IP Scanner2 v" + MyAppVersion + ".exe"
#define MyAppAssocName MyAppName + " Session File"
#define MyAppAssocExt ".gscan"
#define MyAppAssocKey StringChange(MyAppAssocName, " ", "") + MyAppAssocExt

[Setup]
; =====================================================================
; [1] Unique Application ID & Isolated Registration Entry
; =====================================================================
AppId={{9C2116BA-10DD-4E5F-8DC5-4279D64B8DF3}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} v{#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppBlogURL}
AppUpdatesURL={#MyAppBlogURL}
UninstallDisplayName={#MyAppName} v{#MyAppVersion}
UninstallDisplayIcon={app}\{#MyAppExeName}
CreateUninstallRegKey=yes
; Note: 'UpdateUninstallRegKey' was removed because it is an unrecognized directive in Inno Setup 6

; =====================================================================
; [2] Detailed Step-by-Step Installation Wizard Configuration (자세한 설치 단계 설정)
; - 단계 1: 환영 인사 (Welcome Page)
; - 단계 2: 이용 고지 및 백신/방화벽 안내 (Notice Page)
; - 단계 3: 소프트웨어 라이선스 동의 (License Agreement)
; - 단계 4: 설치 폴더 선택 (Select Destination Location)
; - 단계 5: 시작 메뉴 폴더 지정 (Select Program Group)
; - 단계 6: 바로가기 및 부팅 자동 실행 선택 (Select Additional Tasks)
; - 단계 7: 설치 준비 완료 요약 (Ready to Install Summary)
; - 단계 8: 파일 복사 및 설치 진행률 (Installing Progress Bar)
; - 단계 9: 설치 완료 및 앱 즉시 실행 (Finished Page)
; =====================================================================
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableWelcomePage=no
DisableDirPage=auto
DisableProgramGroupPage=auto
DisableReadyPage=no
DisableReadyMemo=no
DisableFinishedPage=no
ShowLanguageDialog=auto
LicenseFile=..\docs\LICENSE.md
InfoBeforeFile=NOTICE_BEFORE_INSTALL.txt
OutputDir=..\dist_installer
OutputBaseFilename=Grid_IP_Scanner2_v{#MyAppVersion}_Setup
SetupIconFile=..\icon.ico
WizardImageFile=wizard_large.bmp
WizardSmallImageFile=wizard_small.bmp
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
WizardSizePercent=110
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
; PrivilegesRequiredOverridesAllowed omitted (defaults to none in Inno Setup, strictly enforcing admin privileges)

; Force-close locked app files silently without Restart Manager prompts
CloseApplications=force
CloseApplicationsFilter=*.exe,*.dll
RestartApplications=no

; Version Metadata
VersionInfoVersion={#MyAppVersion}.0
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription={#MyAppName} Detailed Step-by-Step Multi-File Installer (v{#MyAppVersion})
VersionInfoCopyright=Copyright (C) 2025-2026 {#MyAppPublisher}
VersionInfoProductName={#MyAppName}
VersionInfoProductVersion={#MyAppVersion}.0
VersionInfoProductTextVersion={#MyAppVersion}

[Languages]
Name: "korean"; MessagesFile: "Korean.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
korean.WelcomeLabel1=Grid IP Scanner2 v{#MyAppVersion} 설치 마법사에 오신 것을 환영합니다.
korean.WelcomeLabel2=본 설치 마법사는 사용자 시스템에 Grid IP Scanner2를 안전하고 신속하게 설치하도록 상세 과정별로 안내합니다.%n%n• 초고속 IP/포트 스캔 네트워크 진단 유틸리티%n• IEEE 및 Wireshark 공식 9만 건 OUI 제조사 DB 내장%n• Windows 방화벽 및 Windows Defender 검사 예외 연동 지원%n%n[다음] 버튼을 누르시면 단계별 상세 설치가 진행됩니다.
english.WelcomeLabel1=Welcome to the Grid IP Scanner2 v{#MyAppVersion} Setup Wizard
english.WelcomeLabel2=This will install Grid IP Scanner2 on your computer.%n%n• High-speed C-Class IP/Port diagnostic scanner%n• 90k+ IEEE & Wireshark official OUI database%n• Windows Firewall & Defender auto-configuration%n%nClick Next to continue.
korean.WizardInfoBefore=📌 설치 전 주요 안내 및 백신/방화벽 연동 고지
english.WizardInfoBefore=📌 Pre-installation Notice & Security Exemption Guide
korean.WizardInfoBeforeSub=프로그램 실행 및 네트워크 스캔을 위한 권장 설정 안내입니다.
english.WizardInfoBeforeSub=Recommended configurations for network scanning and diagnostics.
korean.WizardSelectDir=설치 위치 선택
english.WizardSelectDir=Select Destination Location
korean.WizardSelectDirSub=Grid IP Scanner2를 설치할 폴더를 선택하십시오.
english.WizardSelectDirSub=Select the folder where Grid IP Scanner2 will be installed.
korean.WizardSelectTasks=추가 작업 선택
english.WizardSelectTasks=Select Additional Tasks
korean.WizardSelectTasksSub=Grid IP Scanner2 설치 시 수행할 추가 작업을 선택하십시오.
english.WizardSelectTasksSub=Select additional actions to perform during installation.
korean.TaskDefenderExclusion=Windows Defender 검사 예외 목록에 설치 폴더 자동 등록 (오탐지 및 실행 차단 방지 권장)
english.TaskDefenderExclusion=Automatically add installation folder to Windows Defender exclusions (recommended to prevent false positives)
korean.TaskGroupSecurity=보안 및 백신 연동 (권장):
english.TaskGroupSecurity=Security & Antivirus Integration (Recommended):
korean.ExistingAppTerminatedMsg=【기존 앱 종료 알림】%n%n현재 실행 중인 기존 Grid IP Scanner2 애플리케이션을 감지하여 안전하게 종료하였습니다.%n(원활한 설치 및 파일 잠금 해제를 위해 프로세스를 종료했습니다.)
english.ExistingAppTerminatedMsg=[Existing App Terminated]%n%nAn existing running instance of Grid IP Scanner2 was detected and safely closed to unlock files and ensure a smooth installation.
korean.ExistingAppRemovalMsg=【기존 앱 삭제(제거) 알림】%n%n시스템에 설치된 기존 Grid IP Scanner2%1 버전이 감지되었습니다.%n%n새로운 버전(v{#MyAppVersion})의 안정적이고 깨끗한 설치를 위해 기존 설치 파일을 안전하게 삭제(제거)한 후 최신 버전 설치를 진행합니다.
english.ExistingAppRemovalMsg=[Existing App Removal Notice]%n%nAn existing installation of Grid IP Scanner2%1 was detected on your system.%n%nTo ensure a clean and reliable upgrade to v{#MyAppVersion}, the existing installation will be automatically removed before installing the new version.

[Tasks]
Name: "desktopicon"; Description: "바탕 화면에 바로가기 아이콘 생성"; GroupDescription: "바로가기 생성:"; Flags: checkedonce
Name: "startmenuicon"; Description: "시작 메뉴에 프로그램 바로가기 등록"; GroupDescription: "바로가기 생성:"; Flags: checkedonce
Name: "defenderexclusion"; Description: "{cm:TaskDefenderExclusion}"; GroupDescription: "{cm:TaskGroupSecurity}"; Flags: checkedonce
Name: "autostart"; Description: "Windows 부팅 시 백그라운드 자동 실행 (상시 모니터링 모드)"; GroupDescription: "시스템 연동:"; Flags: unchecked

[InstallDelete]
; Clean up any legacy binaries, stale DLLs, or Go fallback scripts in installation folder before fresh install
Type: files; Name: "{app}\Grid IP Scanner2*.exe"
Type: files; Name: "{app}\uninstall.bat"
Type: files; Name: "{app}\*.dll"
; Clean up stale versioned or duplicate shortcuts from both All-Users and current User scopes
Type: files; Name: "{commondesktop}\Grid IP Scanner*.lnk"
Type: files; Name: "{commondesktop}\Grid_IP_Scanner*.lnk"
Type: files; Name: "{commondesktop}\GridIPScanner*.lnk"
Type: files; Name: "{userdesktop}\Grid IP Scanner*.lnk"
Type: files; Name: "{userdesktop}\Grid_IP_Scanner*.lnk"
Type: files; Name: "{userdesktop}\GridIPScanner*.lnk"
Type: files; Name: "{commonprograms}\Grid IP Scanner*.lnk"
Type: files; Name: "{userprograms}\Grid IP Scanner*.lnk"

[UninstallDelete]
; 언인스톨 시 동적으로 생성된 설정/캐시/임시 파일 및 잔여 폴더 완벽 삭제
Type: filesandordirs; Name: "{app}\dist"
Type: filesandordirs; Name: "{app}\public"
Type: filesandordirs; Name: "{app}\native_dll"
Type: files; Name: "{app}\*.log"
Type: files; Name: "{app}\*.json"
Type: files; Name: "{app}\*.txt"
Type: files; Name: "{app}\*.dat"
Type: files; Name: "{app}\*.bak"
Type: files; Name: "{app}\*.tmp"
Type: files; Name: "{app}\*.ico"
Type: files; Name: "{app}\*.png"
Type: files; Name: "{app}\*.exe"
Type: filesandordirs; Name: "{app}"

[Files]
; =====================================================================
; [3] Unpacked Multi-File Folder Structure (개별 파일 구조 설치)
; =====================================================================
; 1. Primary Core Executable
Source: "..\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\{#MyAppSourceExe}"; DestDir: "{app}"; DestName: "{#MyAppExeName}"; Flags: ignoreversion skipifsourcedoesntexist

; 2. OUI Database & Runtime Metadata
Source: "..\master_oui.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\package.json"; DestDir: "{app}"; Flags: ignoreversion

; 3. Native Acceleration DLL Modules (Multi-location source detection: root, native_dll, and unpacked)
Source: "..\grid_probe_engine.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\grid_probe_engine.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\grid_port_iocp.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\grid_port_iocp.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\grid_discovery.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\grid_discovery.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\grid_oui_trie.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\grid_oui_trie.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\grid_banner_grabber.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\grid_banner_grabber.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\grid_pcap_analyzer.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\grid_pcap_analyzer.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\grid_fingerprint_engine.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\grid_fingerprint_engine.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\grid_topology_guard.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\grid_topology_guard.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\grid_net_driver.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\grid_net_driver.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\grid_vault_driver.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\grid_vault_driver.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\oui_validator.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\oui_validator.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\secure_vault.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\native_dll\secure_vault.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\dist_releases\v{#MyAppVersion}\unpacked\*.dll"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist

; 4. Icons & Brand Assets
Source: "..\icon.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\icon.png"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\public\logo.png"; DestDir: "{app}"; Flags: ignoreversion

; 5. Web UI Production Assets (Unpacked Bundle)
Source: "..\dist\*"; DestDir: "{app}\dist"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\public\*"; DestDir: "{app}\public"; Flags: ignoreversion recursesubdirs createallsubdirs

; 6. Legal License
Source: "..\docs\LICENSE.md"; DestDir: "{app}"; DestName: "LICENSE.md"; Flags: ignoreversion

; 7. Optional Npcap OEM Silent Installer Slot (Activated only if npcap-oem-setup.exe is licensed & staged)
Source: "..\npcap-oem-setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall ignoreversion skipifsourcedoesntexist

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\icon.ico"
Name: "{group}\공식 홈페이지 ({#MyAppPublisher})"; Filename: "{#MyAppURL}"; IconFilename: "{app}\icon.ico"
Name: "{group}\언인스톨 {#MyAppName}"; Filename: "{uninstallexe}"; IconFilename: "{app}\icon.ico"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\icon.ico"; Tasks: desktopicon
Name: "{userprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\icon.ico"; Tasks: startmenuicon

[Registry]
; Enterprise Software Asset Management Compliance
Root: HKLM; Subkey: "Software\{#MyAppName}"; ValueType: string; ValueName: "InstallPath"; ValueData: "{app}"; Flags: uninsdeletekey
Root: HKLM; Subkey: "Software\{#MyAppName}"; ValueType: string; ValueName: "Version"; ValueData: "{#MyAppVersion}"; Flags: uninsdeletekey
Root: HKLM; Subkey: "Software\{#MyAppName}"; ValueType: string; ValueName: "Publisher"; ValueData: "{#MyAppPublisher}"; Flags: uninsdeletekey
Root: HKLM; Subkey: "Software\{#MyAppName}"; ValueType: string; ValueName: "Executable"; ValueData: "{app}\{#MyAppExeName}"; Flags: uninsdeletekey

; Auto-start on Windows Boot (version-independent key name prevents stale Run entries on upgrade)
Root: HKLM; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "{#MyAppName}"; ValueData: """{app}\{#MyAppExeName}"" --tray"; Flags: uninsdeletevalue; Tasks: autostart
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "{#MyAppName}"; ValueData: """{app}\{#MyAppExeName}"" --tray"; Flags: uninsdeletevalue

[Run]
; =====================================================================
; [4] Firewall Rule Pre-Registration (Silently Without Flashing CMD)
; =====================================================================
Filename: "netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#MyAppName}"" dir=in action=allow program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden waituntilterminated
Filename: "netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#MyAppName} (Inbound)"" dir=in action=allow program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden waituntilterminated
Filename: "netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#MyAppName} (Outbound)"" dir=out action=allow program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden waituntilterminated

Filename: "netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#MyAppName} v{#MyAppVersion}"" dir=in action=allow program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden waituntilterminated
Filename: "netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#MyAppName} v{#MyAppVersion} (Inbound)"" dir=in action=allow program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden waituntilterminated
Filename: "netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#MyAppName} v{#MyAppVersion} (Outbound)"" dir=out action=allow program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden waituntilterminated

Filename: "netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#MyAppExeName}"" dir=in action=allow program=""{app}\{#MyAppExeName}"" enable=yes profile=any"; Flags: runhidden waituntilterminated

; =====================================================================
; [4.1] Windows Defender Exclusion Pre-Registration (PowerShell MpPreference)
; Automatically registers installation folder and process in Windows Defender exclusion list
; =====================================================================
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -Command ""Add-MpPreference -ExclusionPath '{app}' -ErrorAction SilentlyContinue"""; Flags: runhidden waituntilterminated; Tasks: defenderexclusion; StatusMsg: "Windows Defender 검사 예외 목록에 설치 폴더 등록 중..."
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -Command ""Add-MpPreference -ExclusionProcess '{#MyAppExeName}' -ErrorAction SilentlyContinue"""; Flags: runhidden waituntilterminated; Tasks: defenderexclusion

; Optional Npcap OEM Driver Hook (Executes silently only when licensed OEM installer is present)
Filename: "{tmp}\npcap-oem-setup.exe"; Parameters: "/S /winpcap_mode=yes"; Flags: runhidden waituntilterminated skipifdoesntexist; StatusMsg: "Npcap OEM 고속 패킷 드라이버 구성 중..."

; Launch Application post-install (checkbox on manual Finish page, or automatic --tray on /AUTOUPDATE)
Filename: "{app}\{#MyAppExeName}"; Parameters: "--tray"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent runascurrentuser
Filename: "{app}\{#MyAppExeName}"; Parameters: "--tray"; Flags: nowait runascurrentuser; Check: IsAutoUpdateMode

[UninstallRun]
; Stop and remove Windows SCM Service before cleaning up files/rules
Filename: "sc.exe"; Parameters: "stop GridIPScannerService"; Flags: runhidden waituntilterminated
Filename: "sc.exe"; Parameters: "delete GridIPScannerService"; Flags: runhidden waituntilterminated

; Clean up firewall rules silently on uninstall
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#MyAppName}"""; Flags: runhidden waituntilterminated
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#MyAppName} (Inbound)"""; Flags: runhidden waituntilterminated
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#MyAppName} (Outbound)"""; Flags: runhidden waituntilterminated
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#MyAppName} v{#MyAppVersion}"""; Flags: runhidden waituntilterminated
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#MyAppName} v{#MyAppVersion} (Inbound)"""; Flags: runhidden waituntilterminated
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#MyAppName} v{#MyAppVersion} (Outbound)"""; Flags: runhidden waituntilterminated
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#MyAppExeName}"""; Flags: runhidden waituntilterminated

; Clean up Windows Defender exclusions silently on uninstall
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -Command ""Remove-MpPreference -ExclusionPath '{app}' -ErrorAction SilentlyContinue"""; Flags: runhidden waituntilterminated
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -Command ""Remove-MpPreference -ExclusionProcess '{#MyAppExeName}' -ErrorAction SilentlyContinue"""; Flags: runhidden waituntilterminated

[Code]
function StripTrailingBackslash(const Path: String): String;
begin
  Result := Trim(Path);
  while (Length(Result) > 3) and (Result[Length(Result)] = '\') do
    Result := Copy(Result, 1, Length(Result) - 1);
end;

function ExtractExecutablePath(const RawCmd: String): String;
var
  S, LowerS: String;
  P: Integer;
begin
  Result := '';
  S := Trim(RawCmd);
  if S = '' then Exit;

  if S[1] = '"' then
  begin
    Delete(S, 1, 1);
    P := Pos('"', S);
    if P > 0 then
      Result := Trim(Copy(S, 1, P - 1))
    else
      Result := Trim(S);
    Exit;
  end;

  LowerS := Lowercase(S);
  P := Pos('.exe', LowerS);
  if P > 0 then
  begin
    Result := Trim(Copy(S, 1, P + 3));
    Exit;
  end;

  P := Pos('.bat', LowerS);
  if P > 0 then
  begin
    Result := Trim(Copy(S, 1, P + 3));
    Exit;
  end;

  Result := RemoveQuotes(S);
end;

function GetNativePowerShellPath(): String;
var
  SysNativePs: String;
begin
  SysNativePs := ExpandConstant('{win}\Sysnative\WindowsPowerShell\v1.0\powershell.exe');
  if FileExists(SysNativePs) then
    Result := SysNativePs
  else
    Result := 'powershell.exe';
end;

procedure StopExistingAppAndService(const TargetDir: String);
var
  ResultCode: Integer;
  SafeDir, SafeAutoPf, SafeLocalPrograms, SelfExe, SelfTmp, PsPath, PsExe: String;
  Lines: TArrayOfString;
  ScriptText: String;
begin
  // 1. Stop Windows SCM Service first so Service Control Manager does not respawn or lock binaries
  Exec('sc.exe', 'stop GridIPScannerService', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);

  // 2. Kill exact known Grid IP Scanner2 executables immediately
  Exec('taskkill.exe', '/F /T /IM Grid_IP_Scanner2.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('taskkill.exe', '/F /T /IM "Grid IP Scanner2.exe"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('taskkill.exe', '/F /T /IM GridIPScanner2.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('taskkill.exe', '/F /T /IM GridIPScanner.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);

  // 3. Run multi-pass native PowerShell Win32_Process sweep (terminates main Chromium/Electron app + tray + portable variants)
  SafeDir := StripTrailingBackslash(TargetDir);
  StringChangeEx(SafeDir, '''', '''''', True);

  SafeAutoPf := StripTrailingBackslash(ExpandConstant('{autopf}\{#MyAppName}'));
  StringChangeEx(SafeAutoPf, '''', '''''', True);

  SafeLocalPrograms := StripTrailingBackslash(ExpandConstant('{localappdata}\Programs\{#MyAppName}'));
  StringChangeEx(SafeLocalPrograms, '''', '''''', True);

  SelfExe := ExpandConstant('{srcexe}');
  StringChangeEx(SelfExe, '''', '''''', True);

  SelfTmp := StripTrailingBackslash(ExpandConstant('{tmp}'));
  StringChangeEx(SelfTmp, '''', '''''', True);

  ScriptText :=
    '$ErrorActionPreference = ''SilentlyContinue''' + #13#10 +
    '$targetDirs = @(''' + SafeDir + ''', ''' + SafeAutoPf + ''', ''' + SafeLocalPrograms + ''') | Where-Object { $_ -ne '''' } | Select-Object -Unique' + #13#10 +
    '$selfExe = ''' + SelfExe + '''' + #13#10 +
    '$selfTmp = ''' + SelfTmp + '''' + #13#10 +
    '$me = $PID' + #13#10 +
    'foreach ($port in @(3031, 3030, 3032, 3033, 8080)) {' + #13#10 +
    '  try {' + #13#10 +
    '    $req = [System.Net.WebRequest]::Create("http://127.0.0.1:$port/api/exit")' + #13#10 +
    '    $req.Method = ''POST''' + #13#10 +
    '    $req.Timeout = 350' + #13#10 +
    '    $req.ContentLength = 0' + #13#10 +
    '    $resp = $req.GetResponse()' + #13#10 +
    '    if ($resp) { $resp.Close() }' + #13#10 +
    '  } catch {}' + #13#10 +
    '}' + #13#10 +
    'Start-Sleep -Milliseconds 400' + #13#10 +
    'try {' + #13#10 +
    '  $svc = Get-Service -Name ''GridIPScannerService'' -ErrorAction SilentlyContinue' + #13#10 +
    '  if ($svc -and $svc.Status -ne ''Stopped'') {' + #13#10 +
    '    & sc.exe stop GridIPScannerService | Out-Null' + #13#10 +
    '    $svc.WaitForStatus(''Stopped'', [TimeSpan]::FromSeconds(4))' + #13#10 +
    '  }' + #13#10 +
    '} catch {}' + #13#10 +
    '$ancestorPids = @($me)' + #13#10 +
    'try {' + #13#10 +
    '  $allForAnc = Get-CimInstance Win32_Process' + #13#10 +
    '  if (-not $allForAnc) { $allForAnc = Get-WmiObject Win32_Process }' + #13#10 +
    '  $cur = $me' + #13#10 +
    '  for ($d = 0; $d -lt 8; $d++) {' + #13#10 +
    '    $node = $allForAnc | Where-Object { [int]$_.ProcessId -eq $cur } | Select-Object -First 1' + #13#10 +
    '    if (-not $node -or [int]$node.ParentProcessId -le 4) { break }' + #13#10 +
    '    $cur = [int]$node.ParentProcessId' + #13#10 +
    '    $ancestorPids += $cur' + #13#10 +
    '  }' + #13#10 +
    '} catch {}' + #13#10 +
    'for ($pass = 0; $pass -lt 4; $pass++) {' + #13#10 +
    '  $procs = $null' + #13#10 +
    '  try { $procs = Get-CimInstance Win32_Process } catch {}' + #13#10 +
    '  if (-not $procs) { try { $procs = Get-WmiObject Win32_Process } catch {} }' + #13#10 +
    '  if (-not $procs) { break }' + #13#10 +
    '  $killedAny = $false' + #13#10 +
    '  foreach ($p in $procs) {' + #13#10 +
    '    $procId = [int]$p.ProcessId' + #13#10 +
    '    if ($procId -le 4 -or ($ancestorPids -contains $procId)) { continue }' + #13#10 +
    '    $name = if ($p.Name) { [string]$p.Name } else { '''' }' + #13#10 +
    '    $exePath = if ($p.ExecutablePath) { [string]$p.ExecutablePath } else { '''' }' + #13#10 +
    '    $cmdLine = if ($p.CommandLine) { [string]$p.CommandLine } else { '''' }' + #13#10 +
    '    if ($name -match ''(?i)(setup|unins\d*|^_iu)'') { continue }' + #13#10 +
    '    if ($selfExe -ne '''' -and $exePath -ne '''' -and $exePath.Equals($selfExe, [System.StringComparison]::OrdinalIgnoreCase)) { continue }' + #13#10 +
    '    if ($selfTmp -ne '''' -and $exePath -ne '''' -and $exePath.StartsWith($selfTmp + ''\'', [System.StringComparison]::OrdinalIgnoreCase)) { continue }' + #13#10 +
    '    $isAppProc = $false' + #13#10 +
    '    if ($name -match ''(?i)^Grid[_ ]?IP[_ ]?Scanner2?'') { $isAppProc = $true }' + #13#10 +
    '    elseif ($name -match ''(?i)^GridIPScanner'') { $isAppProc = $true }' + #13#10 +
    '    elseif ($name -match ''(?i)^(msedge|chrome|whale|brave|vivaldi)\.exe$'' -and ($cmdLine -match ''(?i)GridScanner2App|--app="?https?://(127\.0\.0\.1|localhost):(303\d|8080)\b'')) { $isAppProc = $true }' + #13#10 +
    '    elseif ($name -match ''(?i)^electron\.exe$'' -and $cmdLine -match ''(?i)grid_ip_scanner'') { $isAppProc = $true }' + #13#10 +
    '    elseif ($exePath -ne '''') {' + #13#10 +
    '      foreach ($dir in $targetDirs) {' + #13#10 +
    '        if ($dir -ne '''' -and $exePath.StartsWith($dir + ''\'', [System.StringComparison]::OrdinalIgnoreCase)) { $isAppProc = $true; break }' + #13#10 +
    '      }' + #13#10 +
    '    }' + #13#10 +
    '    if ($isAppProc) {' + #13#10 +
    '      $killedAny = $true' + #13#10 +
    '      & taskkill.exe /F /T /PID $procId 2>$null | Out-Null' + #13#10 +
    '      Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue' + #13#10 +
    '    }' + #13#10 +
    '  }' + #13#10 +
    '  if (-not $killedAny) { break }' + #13#10 +
    '  Start-Sleep -Milliseconds 300' + #13#10 +
    '}';

  PsPath := ExpandConstant('{tmp}\grid_stop_existing.ps1');
  SetArrayLength(Lines, 1);
  Lines[0] := ScriptText;
  PsExe := GetNativePowerShellPath();
  if SaveStringsToUTF8File(PsPath, Lines, False) then
  begin
    Exec(PsExe, '-NoProfile -ExecutionPolicy Bypass -File "' + PsPath + '"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    DeleteFile(PsPath);
  end;
  Sleep(400);
end;

function FindUninstallerInDir(const DirPath: String): String;
var
  CleanDir: String;
begin
  Result := '';
  CleanDir := StripTrailingBackslash(DirPath);
  if CleanDir = '' then Exit;

  if FileExists(CleanDir + '\unins000.exe') then
    Result := CleanDir + '\unins000.exe'
  else if FileExists(CleanDir + '\unins001.exe') then
    Result := CleanDir + '\unins001.exe'
  else if FileExists(CleanDir + '\uninstall.bat') then
    Result := CleanDir + '\uninstall.bat';
end;

function QueryUninstallKey(const RootKey: Integer; const SubKey: String; var UninstallExe, InstallDir: String): Boolean;
var
  S: String;
begin
  Result := False;
  if RegQueryStringValue(RootKey, SubKey, 'InstallLocation', S) then
    InstallDir := StripTrailingBackslash(RemoveQuotes(S));

  if RegQueryStringValue(RootKey, SubKey, 'QuietUninstallString', S) then
  begin
    UninstallExe := ExtractExecutablePath(S);
    if (UninstallExe <> '') and FileExists(UninstallExe) then
    begin
      Result := True;
      Exit;
    end;
  end;

  if RegQueryStringValue(RootKey, SubKey, 'UninstallString', S) then
  begin
    UninstallExe := ExtractExecutablePath(S);
    if (UninstallExe <> '') and FileExists(UninstallExe) then
    begin
      Result := True;
      Exit;
    end;
  end;
end;

procedure FindExistingInstallation(var UninstallExe, ExistingDir: String);
var
  CleanGuid, GoUninstallKey, S: String;
begin
  UninstallExe := '';
  ExistingDir := '';
  CleanGuid := '{9C2116BA-10DD-4E5F-8DC5-4279D64B8DF3}_is1';
  GoUninstallKey := 'Grid_IP_Scanner2';

  // 1. Check Inno Setup & Go fallback Uninstall registry keys (64/32 HKLM/HKCU)
  if QueryUninstallKey(HKLM64, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\' + CleanGuid, UninstallExe, ExistingDir) then Exit;
  if QueryUninstallKey(HKLM32, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\' + CleanGuid, UninstallExe, ExistingDir) then Exit;
  if QueryUninstallKey(HKCU64, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\' + CleanGuid, UninstallExe, ExistingDir) then Exit;
  if QueryUninstallKey(HKCU32, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\' + CleanGuid, UninstallExe, ExistingDir) then Exit;

  if QueryUninstallKey(HKLM64, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\' + GoUninstallKey, UninstallExe, ExistingDir) then Exit;
  if QueryUninstallKey(HKLM32, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\' + GoUninstallKey, UninstallExe, ExistingDir) then Exit;
  if QueryUninstallKey(HKCU64, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\' + GoUninstallKey, UninstallExe, ExistingDir) then Exit;
  if QueryUninstallKey(HKCU32, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\' + GoUninstallKey, UninstallExe, ExistingDir) then Exit;

  // 2. Check Software\Grid IP Scanner2 InstallPath across HKLM/HKCU
  if (ExistingDir = '') then
  begin
    if RegQueryStringValue(HKLM64, 'Software\{#MyAppName}', 'InstallPath', S) or
       RegQueryStringValue(HKLM32, 'Software\{#MyAppName}', 'InstallPath', S) or
       RegQueryStringValue(HKLM, 'Software\{#MyAppName}', 'InstallPath', S) or
       RegQueryStringValue(HKCU, 'Software\{#MyAppName}', 'InstallPath', S) then
    begin
      ExistingDir := StripTrailingBackslash(RemoveQuotes(S));
    end;
  end;

  if ExistingDir <> '' then
  begin
    UninstallExe := FindUninstallerInDir(ExistingDir);
    if UninstallExe <> '' then Exit;
  end;

  // 3. Fallback to standard Program Files and LocalAppData install paths
  S := StripTrailingBackslash(ExpandConstant('{autopf}\{#MyAppName}'));
  if DirExists(S) then
  begin
    if ExistingDir = '' then ExistingDir := S;
    UninstallExe := FindUninstallerInDir(S);
    if UninstallExe <> '' then Exit;
  end;

  S := StripTrailingBackslash(ExpandConstant('{localappdata}\Programs\{#MyAppName}'));
  if DirExists(S) then
  begin
    if ExistingDir = '' then ExistingDir := S;
    UninstallExe := FindUninstallerInDir(S);
    if UninstallExe <> '' then Exit;
  end;
end;

procedure CleanupLegacyShortcutsAndRunKeys();
var
  ResultCode: Integer;
  PsPath, PsExe: String;
  Lines: TArrayOfString;
  ScriptText: String;
begin
  ScriptText :=
    '$ErrorActionPreference = ''SilentlyContinue''' + #13#10 +
    '$patterns = @(''Grid IP Scanner*.lnk'', ''Grid_IP_Scanner*.lnk'', ''GridIPScanner*.lnk'')' + #13#10 +
    '$desktopDirs = [System.Collections.Generic.List[string]]::new()' + #13#10 +
    'function Add-Dir($d) { if ($d -and ($d.Trim() -ne '''') -and (Test-Path -LiteralPath $d)) { $desktopDirs.Add($d) } }' + #13#10 +
    'Add-Dir ([Environment]::GetFolderPath(''CommonDesktopDirectory''))' + #13#10 +
    'Add-Dir ([Environment]::GetFolderPath(''Desktop''))' + #13#10 +
    'if ($env:PUBLIC) { Add-Dir (Join-Path $env:PUBLIC ''Desktop'') }' + #13#10 +
    'if ($env:USERPROFILE) {' + #13#10 +
    '  Add-Dir (Join-Path $env:USERPROFILE ''Desktop'')' + #13#10 +
    '  Get-ChildItem -LiteralPath $env:USERPROFILE -Directory -Filter ''OneDrive*'' | ForEach-Object { Add-Dir (Join-Path $_.FullName ''Desktop'') }' + #13#10 +
    '}' + #13#10 +
    'try {' + #13#10 +
    '  $usf = (Get-ItemProperty -Path ''HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders'' -Name ''Desktop'').Desktop' + #13#10 +
    '  if ($usf) { Add-Dir ([Environment]::ExpandEnvironmentVariables([string]$usf)) }' + #13#10 +
    '} catch {}' + #13#10 +
    'try {' + #13#10 +
    '  if (Test-Path -LiteralPath ''C:\Users'') {' + #13#10 +
    '    Get-ChildItem -LiteralPath ''C:\Users'' -Directory | ForEach-Object {' + #13#10 +
    '      Add-Dir (Join-Path $_.FullName ''Desktop'')' + #13#10 +
    '      Get-ChildItem -LiteralPath $_.FullName -Directory -Filter ''OneDrive*'' | ForEach-Object { Add-Dir (Join-Path $_.FullName ''Desktop'') }' + #13#10 +
    '    }' + #13#10 +
    '  }' + #13#10 +
    '} catch {}' + #13#10 +
    '$menuDirs = [System.Collections.Generic.List[string]]::new()' + #13#10 +
    'foreach ($md in @([Environment]::GetFolderPath(''CommonPrograms''), [Environment]::GetFolderPath(''Programs''))) { if ($md -and (Test-Path -LiteralPath $md)) { $menuDirs.Add($md) } }' + #13#10 +
    'foreach ($dir in ($desktopDirs | Select-Object -Unique)) {' + #13#10 +
    '  foreach ($pat in $patterns) {' + #13#10 +
    '    Get-ChildItem -LiteralPath $dir -File -Filter $pat -Force | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }' + #13#10 +
    '  }' + #13#10 +
    '}' + #13#10 +
    'foreach ($dir in ($menuDirs | Select-Object -Unique)) {' + #13#10 +
    '  foreach ($pat in $patterns) {' + #13#10 +
    '    Get-ChildItem -LiteralPath $dir -File -Filter $pat -Force | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }' + #13#10 +
    '  }' + #13#10 +
    '  Get-ChildItem -LiteralPath $dir -Directory -Filter ''Grid IP Scanner*'' -Force | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }' + #13#10 +
    '}' + #13#10 +
    'foreach ($rk in @(''HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'', ''HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'')) {' + #13#10 +
    '  try {' + #13#10 +
    '    $props = (Get-ItemProperty -Path $rk).PSObject.Properties' + #13#10 +
    '    foreach ($prop in $props) {' + #13#10 +
    '      if ($prop.Name -match ''(?i)^Grid[_ ]?IP[_ ]?Scanner2?\s+v\d'') { Remove-ItemProperty -Path $rk -Name $prop.Name -Force }' + #13#10 +
    '    }' + #13#10 +
    '  } catch {}' + #13#10 +
    '}';

  PsPath := ExpandConstant('{tmp}\grid_cleanup_shortcuts.ps1');
  SetArrayLength(Lines, 1);
  Lines[0] := ScriptText;
  PsExe := GetNativePowerShellPath();
  if SaveStringsToUTF8File(PsPath, Lines, False) then
  begin
    Exec(PsExe, '-NoProfile -ExecutionPolicy Bypass -File "' + PsPath + '"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    DeleteFile(PsPath);
  end;
end;

procedure RefreshDesktopIconCache();
var
  ResultCode: Integer;
  PsExe: String;
begin
  Exec('ie4uinit.exe', '-show', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  PsExe := GetNativePowerShellPath();
  Exec(PsExe, '-NoProfile -ExecutionPolicy Bypass -Command "Add-Type -Namespace Win32 -Name NativeMethods -MemberDefinition ''[DllImport(\"shell32.dll\")] public static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2);''; [Win32.NativeMethods]::SHChangeNotify(0x08000000, 0x0000, [IntPtr]::Zero, [IntPtr]::Zero)"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

procedure RunUninstallAndCleanup(const UninstallExe, ExistingDir: String);
var
  ResultCode: Integer;
  LowerExe: String;
begin
  // Always terminate running files/service before invoking uninstaller
  StopExistingAppAndService(ExistingDir);

  if (UninstallExe <> '') and FileExists(UninstallExe) then
  begin
    Log('Existing Grid IP Scanner2 uninstaller detected: ' + UninstallExe);
    LowerExe := Lowercase(UninstallExe);
    if Pos('.bat', LowerExe) > 0 then
    begin
      Log('Executing silent batch uninstallation before install...');
      Exec('cmd.exe', '/c "' + UninstallExe + '" /SILENT /NO_DEFERRED_RD', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
      // Wait past any legacy 1-second deferred rd timer so it never wipes out the upcoming fresh install
      Sleep(2000);
    end
    else
    begin
      Log('Executing silent background uninstallation before install...');
      Exec(UninstallExe, '/VERYSILENT /NORESTART /SUPPRESSMSGBOXES', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
      Sleep(800);
    end;
  end;

  // Delete any residual SCM service, stale registry entries, and leftover install directory contents
  Exec('sc.exe', 'delete GridIPScannerService', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  RegDeleteKeyIncludingSubkeys(HKLM64, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\Grid_IP_Scanner2');
  RegDeleteKeyIncludingSubkeys(HKLM32, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\Grid_IP_Scanner2');
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\Grid_IP_Scanner2');
  RegDeleteKeyIncludingSubkeys(HKLM, 'Software\{#MyAppName}');
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\{#MyAppName}');

  // Always sweep stale desktop/Start Menu icons (including OneDrive Desktop and versioned v* shortcuts)
  CleanupLegacyShortcutsAndRunKeys();

  if (Length(ExistingDir) > 3) and
     (CompareText(ExistingDir, StripTrailingBackslash(ExpandConstant('{autopf}'))) <> 0) and
     (CompareText(ExistingDir, StripTrailingBackslash(ExpandConstant('{localappdata}\Programs'))) <> 0) and
     DirExists(ExistingDir) then
  begin
    StopExistingAppAndService(ExistingDir);
    DelTree(ExistingDir, True, True, True);
    Sleep(300);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  AppDir, LocalUninstaller: String;
begin
  Result := '';
  AppDir := StripTrailingBackslash(ExpandConstant('{app}'));
  StopExistingAppAndService(AppDir);
  LocalUninstaller := FindUninstallerInDir(AppDir);
  if (LocalUninstaller <> '') and FileExists(LocalUninstaller) then
  begin
    RunUninstallAndCleanup(LocalUninstaller, AppDir);
  end;
  CleanupLegacyShortcutsAndRunKeys();
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
  AppDir, LocalUninstaller: String;
begin
  if CurStep = ssInstall then
  begin
    // Re-terminate any instance launched while the wizard was open, and uninstall if user selected a custom dir with an existing install
    AppDir := StripTrailingBackslash(ExpandConstant('{app}'));
    StopExistingAppAndService(AppDir);
    LocalUninstaller := FindUninstallerInDir(AppDir);
    if (LocalUninstaller <> '') and FileExists(LocalUninstaller) then
    begin
      RunUninstallAndCleanup(LocalUninstaller, AppDir);
    end;
    CleanupLegacyShortcutsAndRunKeys();
  end
  else if CurStep = ssPostInstall then
  begin
    // Double-ensure Windows Defender exclusion is applied if task is selected
    if WizardIsTaskSelected('defenderexclusion') then
    begin
      Exec('powershell.exe',
        '-NoProfile -ExecutionPolicy Bypass -Command "Add-MpPreference -ExclusionPath ''' + ExpandConstant('{app}') + ''' -ErrorAction SilentlyContinue"',
        '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
      Exec('powershell.exe',
        '-NoProfile -ExecutionPolicy Bypass -Command "Add-MpPreference -ExclusionProcess ''{#MyAppExeName}'' -ErrorAction SilentlyContinue"',
        '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    end;
    RefreshDesktopIconCache();
  end;
end;

function InitializeUninstall(): Boolean;
begin
  Result := True;
  // 기존앱 및 서비스 종료: 언인스톨 시작 즉시 실행 중인 파일/프로세스 안전 종료
  StopExistingAppAndService(ExpandConstant('{app}'));
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  ResultCode: Integer;
begin
  if CurUninstallStep = usUninstall then
  begin
    StopExistingAppAndService(ExpandConstant('{app}'));
  end
  else if CurUninstallStep = usPostUninstall then
  begin
    // 언인스톨 완료 후 잔여 디렉토리, 서비스, 바로가기, 레지스트리 완벽 삭제
    Exec('sc.exe', 'delete GridIPScannerService', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    CleanupLegacyShortcutsAndRunKeys();
    DelTree(ExpandConstant('{app}'), True, True, True);
    RegDeleteKeyIncludingSubkeys(HKLM, 'Software\{#MyAppName}');
    RegDeleteKeyIncludingSubkeys(HKCU, 'Software\{#MyAppName}');
    RegDeleteValue(HKLM, 'Software\Microsoft\Windows\CurrentVersion\Run', '{#MyAppName}');
    RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', '{#MyAppName}');

    // Windows Defender 예외 목록 정리
    Exec('powershell.exe',
      '-NoProfile -ExecutionPolicy Bypass -Command "Remove-MpPreference -ExclusionPath ''' + ExpandConstant('{app}') + ''' -ErrorAction SilentlyContinue"',
      '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Exec('powershell.exe',
      '-NoProfile -ExecutionPolicy Bypass -Command "Remove-MpPreference -ExclusionProcess ''{#MyAppExeName}'' -ErrorAction SilentlyContinue"',
      '', SW_HIDE, ewWaitUntilTerminated, ResultCode);

    RefreshDesktopIconCache();
  end;
end;

function IsAutoUpdateMode(): Boolean;
var
  I: Integer;
begin
  Result := False;
  for I := 1 to ParamCount do
  begin
    if (CompareText(ParamStr(I), '/AUTOUPDATE') = 0) or
       (CompareText(ParamStr(I), '--AUTOUPDATE') = 0) then
    begin
      Result := True;
      Exit;
    end;
  end;
end;

function InitializeSetup(): Boolean;
var
  UninstallExe, ExistingDir: String;
begin
  Result := True;

  // 1. 기존 설치 경로 및 언인스톨러 탐색
  FindExistingInstallation(UninstallExe, ExistingDir);

  // 2. 동작 중인 기존 앱·서비스 최우선 종료 후, 기존 설치 조용히 정리 뒤 인스톨 진행
  RunUninstallAndCleanup(UninstallExe, ExistingDir);
end;
