package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

//go:embed payload.zip
var embeddedPayload []byte

//go:embed icon.ico
var embeddedIcon []byte

const (
	AppVersion = "2.20.3"
	AppName    = "Grid IP Scanner2"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
	gdi32    = syscall.NewLazyDLL("gdi32.dll")
	comctl32 = syscall.NewLazyDLL("comctl32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")
	advapi32 = syscall.NewLazyDLL("advapi32.dll")

	procRegisterClassExW     = user32.NewProc("RegisterClassExW")
	procCreateWindowExW      = user32.NewProc("CreateWindowExW")
	procDefWindowProcW       = user32.NewProc("DefWindowProcW")
	procShowWindow           = user32.NewProc("ShowWindow")
	procUpdateWindow         = user32.NewProc("UpdateWindow")
	procGetMessageW          = user32.NewProc("GetMessageW")
	procTranslateMessage     = user32.NewProc("TranslateMessage")
	procDispatchMessageW     = user32.NewProc("DispatchMessageW")
	procSendMessageW         = user32.NewProc("SendMessageW")
	procPostMessageW         = user32.NewProc("PostMessageW")
	procSetWindowTextW       = user32.NewProc("SetWindowTextW")
	procDestroyWindow        = user32.NewProc("DestroyWindow")
	procPostQuitMessage      = user32.NewProc("PostQuitMessage")
	procEnableWindow         = user32.NewProc("EnableWindow")
	procGetSystemMetrics     = user32.NewProc("GetSystemMetrics")
	procCreateFontW          = gdi32.NewProc("CreateFontW")
	procGetModuleHandleW     = kernel32.NewProc("GetModuleHandleW")
	procInitCommonControlsEx = comctl32.NewProc("InitCommonControlsEx")
	procShellExecuteW        = shell32.NewProc("ShellExecuteW")
	procLoadImageW           = user32.NewProc("LoadImageW")
	procMessageBoxW          = user32.NewProc("MessageBoxW")

	procRegCreateKeyExW = advapi32.NewProc("RegCreateKeyExW")
	procRegSetValueExW  = advapi32.NewProc("RegSetValueExW")
	procRegCloseKey     = advapi32.NewProc("RegCloseKey")
)

type WNDCLASSEXW struct {
	CbSize        uint32
	Style         uint32
	LpfnWndProc   uintptr
	CbClsExtra    int32
	CbWndExtra    int32
	HInstance     uintptr
	HIcon         uintptr
	HCursor       uintptr
	HbrBackground uintptr
	LpszMenuName  *uint16
	LpszClassName *uint16
	HIconSm       uintptr
}

type POINT struct {
	X int32
	Y int32
}

type MSG struct {
	Hwnd    uintptr
	Message uint32
	Wparam  uintptr
	Lparam  uintptr
	Time    uint32
	Pt      POINT
}

type INITCOMMONCONTROLSEX struct {
	DwSize uint32
	DwICC  uint32
}

const (
	WS_OVERLAPPED    = 0x00000000
	WS_CAPTION       = 0x00C00000
	WS_SYSMENU       = 0x00080000
	WS_MINIMIZEBOX   = 0x00020000
	WS_VISIBLE       = 0x10000000
	WS_CHILD         = 0x40000000
	WS_BORDER        = 0x00800000
	WS_EX_CLIENTEDGE = 0x00000200
	ES_MULTILINE     = 0x0004
	ES_READONLY      = 0x0800
	ES_AUTOVSCROLL   = 0x0040
	WS_VSCROLL       = 0x00200000
	BS_PUSHBUTTON    = 0x00000000

	PBM_SETRANGE32 = 0x0406
	PBM_SETPOS     = 0x0402
	WM_DESTROY     = 0x0002
	WM_COMMAND     = 0x0111
	WM_SETFONT     = 0x0030

	// Custom Thread-Safe UI Update Messages
	WM_APP_PROGRESS = 0x8001
	WM_APP_STATUS   = 0x8002
	WM_APP_FINISHED = 0x8003

	IDC_INSTALL_BTN = 101
	IDC_CANCEL_BTN  = 102
	IDC_PROGRESS    = 103
	IDC_STATUS_TXT  = 104
	IDC_HEADER_TXT  = 105
	IDC_NOTICE_TXT  = 106

	ICC_PROGRESS_CLASS = 0x00000020
	SM_CXSCREEN        = 0
	SM_CYSCREEN        = 1

	IMAGE_ICON      = 1
	LR_LOADFROMFILE = 0x00000010
	WM_SETICON      = 0x0080
	ICON_SMALL      = 0
	ICON_BIG        = 1
	SS_ICON         = 0x00000003
	STM_SETICON     = 0x0170

	HKEY_LOCAL_MACHINE = 0x80000002
	HKEY_CURRENT_USER  = 0x80000001
	KEY_WRITE          = 0x00020006
	REG_SZ             = 1
	REG_DWORD          = 4
)

var (
	hMainWnd     uintptr
	hInstallBtn  uintptr
	hCancelBtn   uintptr
	hProgressBar uintptr
	hStatusTxt   uintptr
	hNoticeTxt   uintptr
	hFont        uintptr
	hBoldFont    uintptr
	isInstalling bool
	isFinished   bool
	launchPath   string
)

func isSilent() bool {
	for _, arg := range os.Args[1:] {
		upper := strings.ToUpper(strings.TrimSpace(arg))
		if upper == "/SILENT" || upper == "/VERYSILENT" || upper == "/SUPPRESSMSGBOXES" ||
			upper == "/S" || upper == "-S" || upper == "--SILENT" || upper == "/QN" || upper == "-Q" || upper == "/QUIET" {
			return true
		}
	}
	return false
}

func isAutoUpdate() bool {
	for _, arg := range os.Args[1:] {
		upper := strings.ToUpper(strings.TrimSpace(arg))
		if upper == "/AUTOUPDATE" || upper == "--AUTOUPDATE" {
			return true
		}
	}
	return false
}

func isRunningAsAdmin() bool {
	_, err := os.Open("\\\\.\\PHYSICALDRIVE0")
	return err == nil
}

func relaunchElevated() bool {
	exePath, err := os.Executable()
	if err != nil {
		return false
	}
	verbPtr, _ := syscall.UTF16PtrFromString("runas")
	exePtr, _ := syscall.UTF16PtrFromString(exePath)
	argsPtr, _ := syscall.UTF16PtrFromString(strings.Join(os.Args[1:], " "))
	dirPtr, _ := syscall.UTF16PtrFromString(filepath.Dir(exePath))

	showCmd := uintptr(1) // SW_SHOWNORMAL
	if isSilent() {
		showCmd = 0 // SW_HIDE
	}

	ret, _, _ := procShellExecuteW.Call(
		0,
		uintptr(unsafe.Pointer(verbPtr)),
		uintptr(unsafe.Pointer(exePtr)),
		uintptr(unsafe.Pointer(argsPtr)),
		uintptr(unsafe.Pointer(dirPtr)),
		showCmd,
	)
	return ret > 32
}

func fileExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

func resolveSystemExe(name string) string {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" || filepath.IsAbs(trimmed) {
		return trimmed
	}
	sysRoot := strings.TrimSpace(os.Getenv("SystemRoot"))
	if sysRoot == "" {
		sysRoot = strings.TrimSpace(os.Getenv("WINDIR"))
	}
	if sysRoot == "" {
		sysRoot = `C:\Windows`
	}
	candidates := []string{
		filepath.Join(sysRoot, "System32", trimmed),
		filepath.Join(sysRoot, "System32", "WindowsPowerShell", "v1.0", trimmed),
		filepath.Join(sysRoot, trimmed),
	}
	for _, c := range candidates {
		if st, err := os.Stat(c); err == nil && !st.IsDir() {
			return c
		}
	}
	return trimmed
}

func execHidden(name string, args ...string) error {
	resolved := resolveSystemExe(name)
	cmd := exec.Command(resolved, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Run()
}

func showMsgBox(title, text string) {
	titlePtr, _ := syscall.UTF16PtrFromString(title)
	textPtr, _ := syscall.UTF16PtrFromString(text)
	procMessageBoxW.Call(hMainWnd, uintptr(unsafe.Pointer(textPtr)), uintptr(unsafe.Pointer(titlePtr)), 0x00000040) // MB_ICONINFORMATION
}

func psEscapeSingleQuote(s string) string {
	return strings.ReplaceAll(s, `'`, `''`)
}

func escapeVBScriptString(s string) string {
	clean := strings.ReplaceAll(s, "\r", "")
	clean = strings.ReplaceAll(clean, "\n", "")
	clean = strings.ReplaceAll(clean, "\x00", "")
	return strings.ReplaceAll(clean, `"`, `""`)
}

func resolveSafeExtractPath(targetDir, entryName string) (string, error) {
	base := filepath.Clean(targetDir)
	normalizedEntry := strings.ReplaceAll(strings.TrimSpace(entryName), `\`, "/")
	if normalizedEntry == "" {
		return "", fmt.Errorf("empty archive path")
	}
	if strings.HasPrefix(normalizedEntry, "/") || (len(normalizedEntry) >= 2 && normalizedEntry[1] == ':') {
		return "", fmt.Errorf("absolute archive path not allowed: %s", entryName)
	}
	for _, seg := range strings.Split(normalizedEntry, "/") {
		if seg == ".." {
			return "", fmt.Errorf("parent traversal segment not allowed: %s", entryName)
		}
	}
	dest := filepath.Clean(filepath.Join(base, filepath.FromSlash(normalizedEntry)))
	if dest == base {
		return dest, nil
	}
	prefix := base + string(os.PathSeparator)
	if !strings.HasPrefix(strings.ToLower(dest), strings.ToLower(prefix)) {
		return "", fmt.Errorf("archive path escapes target directory: %s", entryName)
	}
	return dest, nil
}

func isAllowedUninstallerPath(p string) bool {
	cleaned := filepath.Clean(strings.TrimSpace(p))
	if cleaned == "" || !filepath.IsAbs(cleaned) || strings.HasPrefix(cleaned, `\\`) {
		return false
	}
	lower := strings.ToLower(cleaned)
	if !strings.HasSuffix(lower, ".exe") && !strings.HasSuffix(lower, ".bat") {
		return false
	}
	base := strings.ToLower(filepath.Base(lower))
	if !strings.Contains(base, "unins") && !strings.Contains(base, "uninstall") {
		return false
	}
	if !strings.Contains(lower, "grid") {
		return false
	}
	st, err := os.Stat(cleaned)
	return err == nil && !st.IsDir()
}

func killExistingProcesses(targetDirs ...string) bool {
	currentExe, _ := os.Executable()
	currentName := filepath.Base(currentExe)
	killed := false

	// 0. Request graceful HTTP shutdown so native tray deletes its taskbar icon cleanly (Shell_NotifyIconW NIM_DELETE)
	httpClient := &http.Client{Timeout: 350 * time.Millisecond}
	for _, port := range []string{"3031", "3030", "3032", "3033", "8080"} {
		resp, err := httpClient.Post("http://127.0.0.1:"+port+"/api/exit", "application/json", nil)
		if err == nil {
			_ = resp.Body.Close()
			killed = true
		}
	}
	time.Sleep(400 * time.Millisecond)

	// 1. Stop Windows SCM service first and wait up to 4s for STOPPED state
	scExe := resolveSystemExe("sc.exe")
	_ = execHidden(scExe, "stop", "GridIPScannerService")
	for i := 0; i < 13; i++ {
		qCmd := exec.Command(scExe, "query", "GridIPScannerService")
		qCmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
		out, err := qCmd.Output()
		if err != nil || strings.Contains(strings.ToUpper(string(out)), "STOPPED") {
			break
		}
		time.Sleep(300 * time.Millisecond)
	}

	// 2. Multi-pass Win32_Process sweep via temp UTF-8 BOM .ps1 file (terminates main Chromium/Electron app + tray + portable variants)
	// Avoid running blind `taskkill /F /T /IM Grid_IP_Scanner2.exe` before the sweep, because during /AUTOUPDATE
	// the running updater PowerShell / Setup.exe may be a descendant of Grid_IP_Scanner2.exe and /T would kill it mid-upgrade.
	var validDirs []string
	seen := map[string]bool{}
	addTarget := func(d string) {
		clean := strings.TrimRight(strings.TrimSpace(d), `\/`)
		if clean == "" {
			return
		}
		k := strings.ToLower(clean)
		if !seen[k] {
			seen[k] = true
			validDirs = append(validDirs, fmt.Sprintf("'%s'", psEscapeSingleQuote(clean)))
		}
	}
	for _, d := range targetDirs {
		addTarget(d)
	}
	if pf := os.Getenv("ProgramFiles"); pf != "" {
		addTarget(filepath.Join(pf, "Grid IP Scanner2"))
	}
	if lad := os.Getenv("LOCALAPPDATA"); lad != "" {
		addTarget(filepath.Join(lad, "Programs", "Grid IP Scanner2"))
	}
	dirsExpr := "@()"
	if len(validDirs) > 0 {
		dirsExpr = "@(" + strings.Join(validDirs, ",") + ")"
	}

	psScript := fmt.Sprintf(`$ErrorActionPreference = 'SilentlyContinue'
$targetDirs = %s
$selfExe = '%s'
$me = $PID
$ancestorPids = @($me, %d)
$protectedPids = @($me, %d)
try {
  $allForAnc = Get-CimInstance Win32_Process
  if (-not $allForAnc) { $allForAnc = Get-WmiObject Win32_Process }
  $cur = $me
  for ($d = 0; $d -lt 8; $d++) {
    $node = $allForAnc | Where-Object { [int]$_.ProcessId -eq $cur } | Select-Object -First 1
    if (-not $node -or [int]$node.ParentProcessId -le 4) { break }
    $cur = [int]$node.ParentProcessId
    if ($ancestorPids -notcontains $cur) { $ancestorPids += $cur }
    $parentNode = $allForAnc | Where-Object { [int]$_.ProcessId -eq $cur } | Select-Object -First 1
    $parentName = if ($parentNode -and $parentNode.Name) { [string]$parentNode.Name } else { '' }
    if ($parentName -notmatch '(?i)^Grid[_ ]?IP[_ ]?Scanner2?' -and $parentName -notmatch '(?i)^GridIPScanner') {
      if ($protectedPids -notcontains $cur) { $protectedPids += $cur }
    }
  }
} catch {}
for ($pass = 0; $pass -lt 4; $pass++) {
  $procs = $null
  try { $procs = Get-CimInstance Win32_Process } catch {}
  if (-not $procs) { try { $procs = Get-WmiObject Win32_Process } catch {} }
  if (-not $procs) { break }
  $killedAny = $false
  foreach ($p in $procs) {
    $procId = [int]$p.ProcessId
    if ($procId -le 4 -or ($protectedPids -contains $procId)) { continue }
    $name = if ($p.Name) { [string]$p.Name } else { '' }
    $exePath = if ($p.ExecutablePath) { [string]$p.ExecutablePath } else { '' }
    $cmdLine = if ($p.CommandLine) { [string]$p.CommandLine } else { '' }
    if ($name -match '(?i)(setup|unins\d*|^_iu)') { continue }
    if ($selfExe -ne '' -and $exePath -ne '' -and $exePath.Equals($selfExe, [System.StringComparison]::OrdinalIgnoreCase)) { continue }
    $isAppProc = $false
    if ($name -match '(?i)^Grid[_ ]?IP[_ ]?Scanner2?') { $isAppProc = $true }
    elseif ($name -match '(?i)^GridIPScanner') { $isAppProc = $true }
    elseif ($name -match '(?i)^(msedge|chrome|whale|brave|vivaldi)\.exe$' -and ($cmdLine -match '(?i)GridScanner2App|--app="?https?://(127\.0\.0\.1|localhost):(303\d|8080)\b')) { $isAppProc = $true }
    elseif ($name -match '(?i)^electron\.exe$' -and $cmdLine -match '(?i)grid_ip_scanner') { $isAppProc = $true }
    elseif ($exePath -ne '') {
      foreach ($dir in $targetDirs) {
        if ($dir -ne '' -and $exePath.StartsWith($dir + '\', [System.StringComparison]::OrdinalIgnoreCase)) { $isAppProc = $true; break }
      }
    }
    if ($isAppProc) {
      $killedAny = $true
      if ($ancestorPids -contains $procId) {
        # Never use /T on an ancestor of the running installer/updater; terminate only the app PID itself.
        & taskkill.exe /F /PID $procId 2>$null | Out-Null
      } else {
        & taskkill.exe /F /T /PID $procId 2>$null | Out-Null
      }
      Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
    }
  }
  if (-not $killedAny) { break }
  Start-Sleep -Milliseconds 300
}
`, dirsExpr, psEscapeSingleQuote(currentExe), os.Getpid(), os.Getpid())

	psSucceeded := false
	if tmpFile, err := os.CreateTemp("", "grid_kill_*.ps1"); err == nil {
		tmpPath := tmpFile.Name()
		_, _ = tmpFile.Write([]byte{0xEF, 0xBB, 0xBF})
		_, _ = tmpFile.WriteString(psScript)
		_ = tmpFile.Close()
		if err := execHidden("powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", tmpPath); err == nil {
			killed = true
			psSucceeded = true
		}
		_ = os.Remove(tmpPath)
	}

	// 3. Fallback without /T if PowerShell could not run (avoids killing descendant updater/installer trees)
	if !psSucceeded {
		for _, exeName := range []string{"Grid_IP_Scanner2.exe", "Grid IP Scanner2.exe", "GridIPScanner2.exe", "GridIPScanner.exe"} {
			if !strings.EqualFold(currentName, exeName) {
				if err := execHidden("taskkill.exe", "/F", "/IM", exeName); err == nil {
					killed = true
				}
			}
		}
	}

	time.Sleep(400 * time.Millisecond)
	return killed
}

func readRegValueHidden(keyPath, valueName string) string {
	cmd := exec.Command(resolveSystemExe("reg.exe"), "query", keyPath, "/v", valueName)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, err := cmd.Output()
	if err != nil {
		return ""
	}
	for _, line := range strings.Split(string(out), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		if idx := strings.Index(line, "REG_SZ"); idx >= 0 {
			val := strings.TrimSpace(line[idx+len("REG_SZ"):])
			return strings.Trim(val, `" `)
		}
		if idx := strings.Index(line, "REG_EXPAND_SZ"); idx >= 0 {
			val := strings.TrimSpace(line[idx+len("REG_EXPAND_SZ"):])
			return strings.Trim(val, `" `)
		}
	}
	return ""
}

func extractExeFromCommand(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return ""
	}
	if strings.HasPrefix(s, `"`) {
		rest := s[1:]
		if end := strings.Index(rest, `"`); end >= 0 {
			return strings.TrimSpace(rest[:end])
		}
		return strings.TrimSpace(rest)
	}
	lower := strings.ToLower(s)
	if idx := strings.Index(lower, ".exe"); idx >= 0 {
		return strings.TrimSpace(s[:idx+4])
	}
	if idx := strings.Index(lower, ".bat"); idx >= 0 {
		return strings.TrimSpace(s[:idx+4])
	}
	return strings.Trim(s, `"`)
}

func terminateAndUninstallExisting(defaultDir string, statusFn func(string)) {
	if statusFn != nil {
		statusFn("기존 실행 파일 및 서비스 확인·종료 중...")
	}

	regKeys := []string{
		`HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall\{9C2116BA-10DD-4E5F-8DC5-4279D64B8DF3}_is1`,
		`HKLM\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\{9C2116BA-10DD-4E5F-8DC5-4279D64B8DF3}_is1`,
		`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\{9C2116BA-10DD-4E5F-8DC5-4279D64B8DF3}_is1`,
		`HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall\Grid_IP_Scanner2`,
		`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Grid_IP_Scanner2`,
		`HKLM\Software\Grid IP Scanner2`,
		`HKCU\Software\Grid IP Scanner2`,
	}

	dirSeen := map[string]bool{}
	var candidateDirs []string
	var uninstallers []string
	uninstSeen := map[string]bool{}

	addDir := func(d string) {
		clean := strings.TrimRight(strings.Trim(strings.TrimSpace(d), `"`), `\/`)
		if clean == "" {
			return
		}
		key := strings.ToLower(clean)
		if !dirSeen[key] {
			dirSeen[key] = true
			candidateDirs = append(candidateDirs, clean)
		}
	}
	addUninstaller := func(p string) {
		clean := strings.TrimSpace(p)
		if !isAllowedUninstallerPath(clean) {
			return
		}
		key := strings.ToLower(clean)
		if !uninstSeen[key] {
			uninstSeen[key] = true
			uninstallers = append(uninstallers, clean)
		}
	}

	addDir(defaultDir)
	if localAppData := os.Getenv("LOCALAPPDATA"); localAppData != "" {
		addDir(filepath.Join(localAppData, "Programs", "Grid IP Scanner2"))
	}

	for _, rk := range regKeys {
		addDir(readRegValueHidden(rk, "InstallLocation"))
		addDir(readRegValueHidden(rk, "InstallPath"))
		addUninstaller(extractExeFromCommand(readRegValueHidden(rk, "QuietUninstallString")))
		addUninstaller(extractExeFromCommand(readRegValueHidden(rk, "UninstallString")))
	}

	// Step 1: Terminate existing running files & SCM service BEFORE uninstalling
	killExistingProcesses(candidateDirs...)

	for _, dir := range candidateDirs {
		addUninstaller(filepath.Join(dir, "unins000.exe"))
		addUninstaller(filepath.Join(dir, "unins001.exe"))
		addUninstaller(filepath.Join(dir, "uninstall.bat"))
	}

	// Step 2: Run existing uninstaller(s) cleanly before fresh installation
	if len(uninstallers) > 0 {
		if statusFn != nil {
			statusFn("기존 버전 감지: 기존 앱 언인스톨 진행 중...")
		}
		cmdExe := resolveSystemExe("cmd.exe")
		for _, u := range uninstallers {
			if strings.HasSuffix(strings.ToLower(u), ".bat") {
				cmd := exec.Command(cmdExe, "/c", u, "/SILENT", "/NO_DEFERRED_RD")
				cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
				_ = cmd.Run()
				// Wait past any legacy 1-second deferred rd /s /q in older uninstall.bat
				time.Sleep(2000 * time.Millisecond)
			} else {
				cmd := exec.Command(u, "/VERYSILENT", "/NORESTART", "/SUPPRESSMSGBOXES")
				cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
				_ = cmd.Run()
				time.Sleep(800 * time.Millisecond)
			}
		}
	}

	// Step 3: Clean up residual SCM service, stale registry keys, legacy shortcuts, and leftover files before installing
	_ = execHidden("sc.exe", "delete", "GridIPScannerService")
	for _, rk := range []string{
		`HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall\Grid_IP_Scanner2`,
		`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Grid_IP_Scanner2`,
		`HKLM\Software\Grid IP Scanner2`,
		`HKCU\Software\Grid IP Scanner2`,
	} {
		_ = execHidden("reg.exe", "delete", rk, "/f")
	}
	cleanupLegacyShortcutsAndRunKeys()

	progFilesRoot := strings.TrimRight(os.Getenv("ProgramFiles"), `\/`)
	localProgramsRoot := ""
	if lad := os.Getenv("LOCALAPPDATA"); lad != "" {
		localProgramsRoot = strings.TrimRight(filepath.Join(lad, "Programs"), `\/`)
	}
	for _, dir := range candidateDirs {
		if len(dir) <= 3 || strings.EqualFold(dir, progFilesRoot) || (localProgramsRoot != "" && strings.EqualFold(dir, localProgramsRoot)) {
			continue
		}
		if fileExists(dir) {
			killExistingProcesses(dir)
			_ = os.RemoveAll(dir)
		}
	}
	time.Sleep(300 * time.Millisecond)
}

func cleanupLegacyShortcutsAndRunKeys() {
	psScript := `$ErrorActionPreference = 'SilentlyContinue'
$patterns = @('Grid IP Scanner*.lnk', 'Grid_IP_Scanner*.lnk', 'GridIPScanner*.lnk')
$desktopDirs = [System.Collections.Generic.List[string]]::new()
function Add-Dir($d) { if ($d -and ($d.Trim() -ne '') -and (Test-Path -LiteralPath $d)) { $desktopDirs.Add($d) } }
Add-Dir ([Environment]::GetFolderPath('CommonDesktopDirectory'))
Add-Dir ([Environment]::GetFolderPath('Desktop'))
if ($env:PUBLIC) { Add-Dir (Join-Path $env:PUBLIC 'Desktop') }
if ($env:USERPROFILE) {
  Add-Dir (Join-Path $env:USERPROFILE 'Desktop')
  Get-ChildItem -LiteralPath $env:USERPROFILE -Directory -Filter 'OneDrive*' | ForEach-Object { Add-Dir (Join-Path $_.FullName 'Desktop') }
}
try {
  $usf = (Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders' -Name 'Desktop').Desktop
  if ($usf) { Add-Dir ([Environment]::ExpandEnvironmentVariables([string]$usf)) }
} catch {}
try {
  if (Test-Path -LiteralPath 'C:\Users') {
    Get-ChildItem -LiteralPath 'C:\Users' -Directory | ForEach-Object {
      Add-Dir (Join-Path $_.FullName 'Desktop')
      Get-ChildItem -LiteralPath $_.FullName -Directory -Filter 'OneDrive*' | ForEach-Object { Add-Dir (Join-Path $_.FullName 'Desktop') }
    }
  }
} catch {}
$menuDirs = [System.Collections.Generic.List[string]]::new()
foreach ($md in @([Environment]::GetFolderPath('CommonPrograms'), [Environment]::GetFolderPath('Programs'))) {
  if ($md -and (Test-Path -LiteralPath $md)) { $menuDirs.Add($md) }
}
foreach ($dir in ($desktopDirs | Select-Object -Unique)) {
  foreach ($pat in $patterns) {
    Get-ChildItem -LiteralPath $dir -File -Filter $pat -Force | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }
  }
}
foreach ($dir in ($menuDirs | Select-Object -Unique)) {
  foreach ($pat in $patterns) {
    Get-ChildItem -LiteralPath $dir -File -Filter $pat -Force | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }
  }
  Get-ChildItem -LiteralPath $dir -Directory -Filter 'Grid IP Scanner*' -Force | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }
}
foreach ($rk in @('HKLM:\Software\Microsoft\Windows\CurrentVersion\Run', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run')) {
  try {
    $props = (Get-ItemProperty -Path $rk).PSObject.Properties
    foreach ($prop in $props) {
      if ($prop.Name -match '(?i)^Grid[_ ]?IP[_ ]?Scanner2?\s+v\d') { Remove-ItemProperty -Path $rk -Name $prop.Name -Force }
    }
  } catch {}
}
`
	if tmpFile, err := os.CreateTemp("", "grid_cleanup_shortcuts_*.ps1"); err == nil {
		tmpPath := tmpFile.Name()
		_, _ = tmpFile.Write([]byte{0xEF, 0xBB, 0xBF})
		_, _ = tmpFile.WriteString(psScript)
		_ = tmpFile.Close()
		_ = execHidden("powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", tmpPath)
		_ = os.Remove(tmpPath)
	}
}

func refreshDesktopIconCache() {
	_ = execHidden("ie4uinit.exe", "-show")
	_ = execHidden("powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
		`Add-Type -Namespace Win32 -Name NativeMethods -MemberDefinition '[DllImport("shell32.dll")] public static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2);'; [Win32.NativeMethods]::SHChangeNotify(0x08000000, 0x0000, [IntPtr]::Zero, [IntPtr]::Zero)`)
}

func registerFirewallRule(ruleName, exePath string) {
	_ = execHidden("netsh.exe", "advfirewall", "firewall", "add", "rule",
		fmt.Sprintf("name=%s", ruleName), "dir=in", "action=allow", fmt.Sprintf("program=%s", exePath), "enable=yes", "profile=any")

	_ = execHidden("netsh.exe", "advfirewall", "firewall", "add", "rule",
		fmt.Sprintf("name=%s (Outbound)", ruleName), "dir=out", "action=allow", fmt.Sprintf("program=%s", exePath), "enable=yes", "profile=any")
}

func createShortcutFast(targetPath, shortcutPath, workingDir string) {
	vbs := fmt.Sprintf("Set ws = CreateObject(\"WScript.Shell\")\r\nSet s = ws.CreateShortcut(\"%s\")\r\ns.TargetPath = \"%s\"\r\ns.WorkingDirectory = \"%s\"\r\ns.Save\r\n",
		escapeVBScriptString(shortcutPath),
		escapeVBScriptString(targetPath),
		escapeVBScriptString(workingDir),
	)
	if tmpFile, err := os.CreateTemp("", "mklink_*.vbs"); err == nil {
		tmpVbs := tmpFile.Name()
		_, writeErr := tmpFile.WriteString(vbs)
		_ = tmpFile.Close()
		if writeErr == nil {
			_ = execHidden("wscript.exe", "//nologo", tmpVbs)
		}
		_ = os.Remove(tmpVbs)
	}
}

func createDesktopShortcut(exePath, targetName string) {
	desktop := os.Getenv("PUBLIC")
	if desktop != "" {
		desktop = filepath.Join(desktop, "Desktop")
	}
	if !fileExists(desktop) {
		userProfile := os.Getenv("USERPROFILE")
		if userProfile != "" {
			desktop = filepath.Join(userProfile, "Desktop")
		}
	}
	if desktop != "" {
		shortcutPath := filepath.Join(desktop, fmt.Sprintf("%s.lnk", targetName))
		createShortcutFast(exePath, shortcutPath, filepath.Dir(exePath))
	}
}

func createStartMenuShortcut(exePath, targetName string) {
	progData := os.Getenv("ALLUSERSPROFILE")
	var startMenu string
	if progData != "" {
		startMenu = filepath.Join(progData, "Microsoft", "Windows", "Start Menu", "Programs", targetName)
	} else {
		appData := os.Getenv("APPDATA")
		if appData != "" {
			startMenu = filepath.Join(appData, "Microsoft", "Windows", "Start Menu", "Programs", targetName)
		}
	}
	if startMenu != "" {
		_ = os.MkdirAll(startMenu, 0755)
		shortcutPath := filepath.Join(startMenu, fmt.Sprintf("%s.lnk", targetName))
		createShortcutFast(exePath, shortcutPath, filepath.Dir(exePath))
	}
}

func createUninstaller(targetDir string) {
	uninstallerScript := `@echo off
setlocal
chcp 65001 >nul
title Grid IP Scanner2 - 프로그램 제거 (Uninstall)

net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -WindowStyle Hidden -Command "Start-Process cmd.exe -ArgumentList '/c \"\"%~f0\" %*\"' -WindowStyle Hidden -Verb RunAs"
    exit /b
)

set "SILENT_MODE=0"
set "NO_DEFERRED_RD=0"
:parse_args
if "%~1"=="" goto args_done
if /i "%~1"=="/SILENT" set "SILENT_MODE=1"
if /i "%~1"=="/VERYSILENT" set "SILENT_MODE=1"
if /i "%~1"=="/quiet" set "SILENT_MODE=1"
if /i "%~1"=="/s" set "SILENT_MODE=1"
if /i "%~1"=="/NO_DEFERRED_RD" set "NO_DEFERRED_RD=1"
shift
goto parse_args
:args_done

if "%SILENT_MODE%"=="0" (
    powershell -NoProfile -WindowStyle Hidden -Command "[System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms') | Out-Null; $res = [System.Windows.Forms.MessageBox]::Show('Grid IP Scanner2를 시스템에서 완전히 제거하시겠습니까?', 'Grid IP Scanner2 제거 확인', [System.Windows.Forms.MessageBoxButtons]::YesNo, [System.Windows.Forms.MessageBoxIcon]::Question); if ($res -ne [System.Windows.Forms.DialogResult]::Yes) { exit 1 }"
    if errorlevel 1 exit /b 0
)

sc stop GridIPScannerService >nul 2>&1
sc delete GridIPScannerService >nul 2>&1
taskkill /F /T /IM "Grid_IP_Scanner2.exe" >nul 2>&1
taskkill /F /T /IM "Grid IP Scanner2.exe" >nul 2>&1
taskkill /F /T /IM "GridIPScanner2.exe" >nul 2>&1
taskkill /F /T /IM "GridIPScanner.exe" >nul 2>&1
powershell -NoProfile -WindowStyle Hidden -Command "Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch '(?i)(setup|unins)' -and ($_.Name -match '(?i)^Grid[_ ]?IP[_ ]?Scanner2?|^GridIPScanner' -or ($_.Name -match '(?i)^(msedge|chrome|whale|brave|vivaldi)\.exe$' -and $_.CommandLine -match '(?i)GridScanner2App|--app=\"?https?://(127\.0\.0\.1|localhost):(303\d|8080)\b') -or ($_.Name -match '(?i)^electron\.exe$' -and $_.CommandLine -match '(?i)grid_ip_scanner')) } | ForEach-Object { taskkill.exe /F /T /PID $_.ProcessId 2>$null | Out-Null }" >nul 2>&1

netsh advfirewall firewall delete rule name="Grid IP Scanner2" >nul 2>&1
netsh advfirewall firewall delete rule name="Grid IP Scanner2 (Inbound)" >nul 2>&1
netsh advfirewall firewall delete rule name="Grid IP Scanner2 (Outbound)" >nul 2>&1
netsh advfirewall firewall delete rule name="Grid_IP_Scanner2.exe" >nul 2>&1
netsh advfirewall firewall delete rule name="Grid_IP_Scanner2.exe (Inbound)" >nul 2>&1
netsh advfirewall firewall delete rule name="Grid_IP_Scanner2.exe (Outbound)" >nul 2>&1

del /f /q "%PUBLIC%\Desktop\Grid IP Scanner*.lnk" >nul 2>&1
del /f /q "%PUBLIC%\Desktop\Grid_IP_Scanner*.lnk" >nul 2>&1
del /f /q "%PUBLIC%\Desktop\GridIPScanner*.lnk" >nul 2>&1
del /f /q "%USERPROFILE%\Desktop\Grid IP Scanner*.lnk" >nul 2>&1
del /f /q "%USERPROFILE%\Desktop\Grid_IP_Scanner*.lnk" >nul 2>&1
del /f /q "%USERPROFILE%\Desktop\GridIPScanner*.lnk" >nul 2>&1
del /f /q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Grid IP Scanner*.lnk" >nul 2>&1
del /f /q "%ALLUSERSPROFILE%\Microsoft\Windows\Start Menu\Programs\Grid IP Scanner*.lnk" >nul 2>&1
for /d %%D in ("%APPDATA%\Microsoft\Windows\Start Menu\Programs\Grid IP Scanner*") do rd /s /q "%%D" >nul 2>&1
for /d %%D in ("%ALLUSERSPROFILE%\Microsoft\Windows\Start Menu\Programs\Grid IP Scanner*") do rd /s /q "%%D" >nul 2>&1
powershell -NoProfile -WindowStyle Hidden -Command "$ErrorActionPreference='SilentlyContinue'; $pats=@('Grid IP Scanner*.lnk','Grid_IP_Scanner*.lnk','GridIPScanner*.lnk'); $dirs=@([Environment]::GetFolderPath('CommonDesktopDirectory'),[Environment]::GetFolderPath('Desktop')); if($env:USERPROFILE){ Get-ChildItem -LiteralPath $env:USERPROFILE -Directory -Filter 'OneDrive*' | ForEach-Object { $dirs += (Join-Path $_.FullName 'Desktop') } }; if(Test-Path -LiteralPath 'C:\Users'){ Get-ChildItem -LiteralPath 'C:\Users' -Directory | ForEach-Object { $dirs += (Join-Path $_.FullName 'Desktop'); Get-ChildItem -LiteralPath $_.FullName -Directory -Filter 'OneDrive*' | ForEach-Object { $dirs += (Join-Path $_.FullName 'Desktop') } } }; foreach($d in ($dirs | Select-Object -Unique)){ if($d -and (Test-Path -LiteralPath $d)){ foreach($p in $pats){ Get-ChildItem -LiteralPath $d -File -Filter $p -Force | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force } } } }" >nul 2>&1
ie4uinit.exe -show >nul 2>&1

reg delete "HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall\Grid_IP_Scanner2" /f >nul 2>&1
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Grid_IP_Scanner2" /f >nul 2>&1
reg delete "HKLM\Software\Grid IP Scanner2" /f >nul 2>&1
reg delete "HKCU\Software\Grid IP Scanner2" /f >nul 2>&1

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

if "%SILENT_MODE%"=="0" (
    powershell -NoProfile -WindowStyle Hidden -Command "[System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms') | Out-Null; [System.Windows.Forms.MessageBox]::Show('Grid IP Scanner2가 성공적으로 제거되었습니다.', '제거 완료', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information)" >nul 2>&1
)

if "%NO_DEFERRED_RD%"=="0" (
    start /b "" cmd.exe /c "timeout /t 1 /nobreak >nul & rd /s /q \"%APP_DIR%\""
)
exit /b 0
`
	uninstallerPath := filepath.Join(targetDir, "uninstall.bat")
	_ = os.WriteFile(uninstallerPath, []byte(uninstallerScript), 0755)
}

func setRegString(hKey uintptr, subKey, valueName, data string) {
	var key uintptr
	subKeyPtr, _ := syscall.UTF16PtrFromString(subKey)
	ret, _, _ := procRegCreateKeyExW.Call(
		hKey,
		uintptr(unsafe.Pointer(subKeyPtr)),
		0, 0, 0,
		KEY_WRITE,
		0,
		uintptr(unsafe.Pointer(&key)),
		0,
	)
	if ret != 0 {
		return
	}
	defer procRegCloseKey.Call(key)

	namePtr, _ := syscall.UTF16PtrFromString(valueName)
	dataPtr, _ := syscall.UTF16PtrFromString(data)
	byteLen := uintptr((len(syscall.StringToUTF16(data))) * 2)

	procRegSetValueExW.Call(
		key,
		uintptr(unsafe.Pointer(namePtr)),
		0,
		REG_SZ,
		uintptr(unsafe.Pointer(dataPtr)),
		byteLen,
	)
}

func setRegDWORD(hKey uintptr, subKey, valueName string, data uint32) {
	var key uintptr
	subKeyPtr, _ := syscall.UTF16PtrFromString(subKey)
	ret, _, _ := procRegCreateKeyExW.Call(
		hKey,
		uintptr(unsafe.Pointer(subKeyPtr)),
		0, 0, 0,
		KEY_WRITE,
		0,
		uintptr(unsafe.Pointer(&key)),
		0,
	)
	if ret != 0 {
		return
	}
	defer procRegCloseKey.Call(key)

	namePtr, _ := syscall.UTF16PtrFromString(valueName)
	procRegSetValueExW.Call(
		key,
		uintptr(unsafe.Pointer(namePtr)),
		0,
		REG_DWORD,
		uintptr(unsafe.Pointer(&data)),
		4,
	)
}

func registerAddRemovePrograms(targetDir, exePath, version string) {
	uninstallBat := filepath.Join(targetDir, "uninstall.bat")
	iconPath := filepath.Join(targetDir, "icon.ico")
	if !fileExists(iconPath) {
		iconPath = exePath
	}

	today := time.Now().Format("20060102")
	displayName := fmt.Sprintf("%s v%s", AppName, version)

	regRoots := []struct {
		hKey   uintptr
		subKey string
	}{
		{HKEY_LOCAL_MACHINE, `Software\Microsoft\Windows\CurrentVersion\Uninstall\Grid_IP_Scanner2`},
		{HKEY_CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Uninstall\Grid_IP_Scanner2`},
		{HKEY_LOCAL_MACHINE, `Software\Grid IP Scanner2`},
		{HKEY_CURRENT_USER, `Software\Grid IP Scanner2`},
	}

	for _, item := range regRoots {
		setRegString(item.hKey, item.subKey, "DisplayName", displayName)
		setRegString(item.hKey, item.subKey, "DisplayVersion", version)
		setRegString(item.hKey, item.subKey, "Publisher", "AhBiYout")
		setRegString(item.hKey, item.subKey, "DisplayIcon", iconPath)
		setRegString(item.hKey, item.subKey, "InstallLocation", targetDir)
		setRegString(item.hKey, item.subKey, "UninstallString", fmt.Sprintf(`"%s"`, uninstallBat))
		setRegString(item.hKey, item.subKey, "QuietUninstallString", fmt.Sprintf(`"%s" /SILENT`, uninstallBat))
		setRegString(item.hKey, item.subKey, "InstallDate", today)
		setRegString(item.hKey, item.subKey, "URLInfoAbout", "https://github.com/AhBiYout-all/grid-ip-scanner2")
		setRegString(item.hKey, item.subKey, "HelpLink", "https://ahbiyoutvibe.blogspot.com/")
		setRegString(item.hKey, item.subKey, "URLUpdateInfo", "https://github.com/AhBiYout-all/grid-ip-scanner2/releases")
		setRegDWORD(item.hKey, item.subKey, "EstimatedSize", 125000)
		setRegDWORD(item.hKey, item.subKey, "NoModify", 1)
		setRegDWORD(item.hKey, item.subKey, "NoRepair", 1)

		setRegString(item.hKey, item.subKey, "InstallPath", targetDir)
		setRegString(item.hKey, item.subKey, "Version", version)
		setRegString(item.hKey, item.subKey, "Executable", exePath)
	}
}

// Thread-safe post methods for GUI updates
func postStatus(text string) {
	if hMainWnd != 0 {
		ptr, _ := syscall.UTF16PtrFromString(text)
		procPostMessageW.Call(hMainWnd, WM_APP_STATUS, uintptr(unsafe.Pointer(ptr)), 0)
	}
}

func postProgress(pos int) {
	if hMainWnd != 0 {
		procPostMessageW.Call(hMainWnd, WM_APP_PROGRESS, uintptr(pos), 0)
	}
}

func extractEmbeddedPayload(targetDir string, onProgress func(idx, total int, name string)) error {
	zipReader, err := zip.NewReader(bytes.NewReader(embeddedPayload), int64(len(embeddedPayload)))
	if err != nil {
		return err
	}
	const maxExtractedFileBytes = 256 * 1024 * 1024
	totalFiles := len(zipReader.File)
	for i, file := range zipReader.File {
		if onProgress != nil {
			onProgress(i, totalFiles, file.Name)
		}
		outPath, pathErr := resolveSafeExtractPath(targetDir, file.Name)
		if pathErr != nil {
			continue
		}
		if file.Mode()&os.ModeSymlink != 0 {
			continue
		}
		if file.FileInfo().IsDir() {
			_ = os.MkdirAll(outPath, 0755)
			continue
		}
		if err := os.MkdirAll(filepath.Dir(outPath), 0755); err != nil {
			continue
		}
		mode := file.Mode() & 0777
		if mode == 0 {
			mode = 0644
		}
		outFile, openErr := os.OpenFile(outPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, mode)
		if openErr != nil {
			continue
		}
		rc, readErr := file.Open()
		if readErr == nil {
			_, _ = io.Copy(outFile, io.LimitReader(rc, maxExtractedFileBytes))
			_ = rc.Close()
		}
		_ = outFile.Close()
	}
	return nil
}

func performInstallationSilent() {
	progFiles := os.Getenv("ProgramFiles")
	if progFiles == "" {
		progFiles = `C:\Program Files`
	}
	targetDir := filepath.Join(progFiles, "Grid IP Scanner2")

	// 1) Terminate existing running files/service, 2) Uninstall existing install, 3) Install fresh files
	terminateAndUninstallExisting(targetDir, nil)
	if err := os.MkdirAll(targetDir, 0755); err != nil {
		if localAppData := os.Getenv("LOCALAPPDATA"); localAppData != "" {
			targetDir = filepath.Join(localAppData, "Programs", "Grid IP Scanner2")
			_ = os.MkdirAll(targetDir, 0755)
		}
	}

	if err := extractEmbeddedPayload(targetDir, nil); err != nil {
		os.Exit(1)
	}

	aliasExe := filepath.Join(targetDir, "Grid_IP_Scanner2.exe")
	if !fileExists(aliasExe) {
		if entries, err := os.ReadDir(targetDir); err == nil {
			for _, entry := range entries {
				if !entry.IsDir() && strings.HasSuffix(strings.ToLower(entry.Name()), ".exe") {
					aliasExe = filepath.Join(targetDir, entry.Name())
					break
				}
			}
		}
	}
	if fileExists(aliasExe) {
		registerFirewallRule("Grid IP Scanner2", aliasExe)
		registerFirewallRule(fmt.Sprintf("%s v%s", AppName, AppVersion), aliasExe)
		registerFirewallRule(filepath.Base(aliasExe), aliasExe)
		cleanupLegacyShortcutsAndRunKeys()
		createDesktopShortcut(aliasExe, AppName)
		createStartMenuShortcut(aliasExe, AppName)
		refreshDesktopIconCache()
		createUninstaller(targetDir)
		registerAddRemovePrograms(targetDir, aliasExe, AppVersion)
		if isAutoUpdate() {
			launchPath = aliasExe
			launchInstalledAppQuietly()
		}
	}
}

func performInstallationGUI() {
	isInstalling = true

	progFiles := os.Getenv("ProgramFiles")
	if progFiles == "" {
		progFiles = `C:\Program Files`
	}
	targetDir := filepath.Join(progFiles, "Grid IP Scanner2")

	// 1) 기존 실행 파일·서비스 종료 -> 2) 기존 설치 자동 언인스톨 -> 3) 신규 버전 클린 설치
	terminateAndUninstallExisting(targetDir, postStatus)

	err := os.MkdirAll(targetDir, 0755)
	if err != nil {
		localAppData := os.Getenv("LOCALAPPDATA")
		if localAppData != "" {
			targetDir = filepath.Join(localAppData, "Programs", "Grid IP Scanner2")
			_ = os.MkdirAll(targetDir, 0755)
		}
	}

	totalFiles := 0
	if zr, zrErr := zip.NewReader(bytes.NewReader(embeddedPayload), int64(len(embeddedPayload))); zrErr == nil {
		totalFiles = len(zr.File)
		if hProgressBar != 0 {
			procSendMessageW.Call(hProgressBar, PBM_SETRANGE32, 0, uintptr(totalFiles))
		}
	}

	if err := extractEmbeddedPayload(targetDir, func(i, total int, name string) {
		if i%2 == 0 || i == total-1 {
			postStatus(fmt.Sprintf("파일 복사 중 (%d/%d): %s", i+1, total, name))
		}
		postProgress(i + 1)
	}); err != nil {
		postStatus("오류: 설치 파일 패키지 파싱 실패!")
		procPostMessageW.Call(hMainWnd, WM_APP_FINISHED, 0, 0)
		return
	}

	postStatus("방화벽 규칙 및 바로가기 등록 중...")

	aliasExe := filepath.Join(targetDir, "Grid_IP_Scanner2.exe")
	if !fileExists(aliasExe) {
		if entries, err := os.ReadDir(targetDir); err == nil {
			for _, entry := range entries {
				if !entry.IsDir() && strings.HasSuffix(strings.ToLower(entry.Name()), ".exe") {
					aliasExe = filepath.Join(targetDir, entry.Name())
					break
				}
			}
		}
	}

	launchPath = aliasExe
	if fileExists(launchPath) {
		cleanupLegacyShortcutsAndRunKeys()
		createDesktopShortcut(launchPath, AppName)
		createStartMenuShortcut(launchPath, AppName)
		refreshDesktopIconCache()
		createUninstaller(targetDir)
		registerAddRemovePrograms(targetDir, launchPath, AppVersion)

		// Register firewall rules synchronously before auto-closing installer so rules complete cleanly
		registerFirewallRule("Grid IP Scanner2", launchPath)
		registerFirewallRule(fmt.Sprintf("%s v%s", AppName, AppVersion), launchPath)
		registerFirewallRule(filepath.Base(launchPath), launchPath)
	}

	postProgress(totalFiles)
	postStatus("🎉 설치가 성공적으로 완료되었습니다!")
	procPostMessageW.Call(hMainWnd, WM_APP_FINISHED, 1, 0)
}

var wizardStep int = 0 // 0: Notice -> 1: License -> 2: Installing -> 3: Finished

func launchInstalledAppQuietly() {
	if launchPath != "" && fileExists(launchPath) {
		verbPtr, _ := syscall.UTF16PtrFromString("runas")
		exePtr, _ := syscall.UTF16PtrFromString(launchPath)
		argsPtr, _ := syscall.UTF16PtrFromString("--tray")
		dirPtr, _ := syscall.UTF16PtrFromString(filepath.Dir(launchPath))
		procShellExecuteW.Call(
			0,
			uintptr(unsafe.Pointer(verbPtr)),
			uintptr(unsafe.Pointer(exePtr)),
			uintptr(unsafe.Pointer(argsPtr)),
			uintptr(unsafe.Pointer(dirPtr)),
			1, // SW_SHOWNORMAL (--tray stays quietly in system tray)
		)
	}
}

func updateWizardStepUI() {
	if hMainWnd == 0 {
		return
	}
	switch wizardStep {
	case 0:
		// Step 0: Notice & Disclaimer
		noticeText := "📌 Step 1/3 - [" + AppName + " v" + AppVersion + " 설치 및 백신 고지]\r\n\r\n" +
			"1. 백신 오탐 예외 안내: 초고속 서브넷 IP/포트 탐색 특성상 백신(Windows Defender, 안랩 V3)에서 오탐지될 수 있습니다. 실행 차단 시 '검사 예외 목록'에 추가해 주십시오.\r\n" +
			"2. 방화벽 자동 연동: 네트워크 통신을 위한 Windows 방화벽 예외 규칙이 설치 과정에서 자동 등록됩니다.\r\n" +
			"3. 제어판 정식 등록: Windows '프로그램 추가/제거' 및 시작 메뉴에 정식으로 등록됩니다.\r\n\r\n" +
			"아래 [다음 >] 버튼을 눌러 소프트웨어 라이선스 약관을 확인하세요."
		btnTextPtr, _ := syscall.UTF16PtrFromString("다음 (라이선스) >")
		statusTextPtr, _ := syscall.UTF16PtrFromString("단계 1/3: 설치 안내 및 백신 고지 사항을 확인 후 [다음]을 누르세요.")
		noticeTextPtr, _ := syscall.UTF16PtrFromString(noticeText)
		procSetWindowTextW.Call(hNoticeTxt, uintptr(unsafe.Pointer(noticeTextPtr)))
		procSetWindowTextW.Call(hStatusTxt, uintptr(unsafe.Pointer(statusTextPtr)))
		procSetWindowTextW.Call(hInstallBtn, uintptr(unsafe.Pointer(btnTextPtr)))

	case 1:
		// Step 1: License Agreement
		licenseText := "📜 Step 2/3 - [소프트웨어 이용 약관 및 이중 라이선스 고지]\r\n\r\n" +
			"1. 이중 라이선스 정책 (Dual License): 본 소프트웨어는 커뮤니티 에디션 범위(GNU GPL v3.0)와 비독점·비공개 상용 라이선스(Pro / Enterprise / OEM) 정책에 따라 배포됩니다.\r\n" +
			"2. 커뮤니티 및 상용 사용권 구분: 커뮤니티 에디션(GPL v3.0)은 원본·수정본 외부 배포 시 소스 공개 의무가 따르며 수정본에 'Grid IP Scanner2' 상표·로고를 사용할 수 없습니다. 일반 Pro/Enterprise 키는 공식 바이너리의 직접·내부 실행 권한(비독점·양도 불가)만 부여하며, 비공개 배포·리브랜딩·상용 재배포에는 별도 서면 계약이 필요합니다.\r\n" +
			"3. 서드파티 및 OUI 고지 준수: 포함된 오픈소스 라이브러리(React, Lucide, Go 등)는 MIT 등 허용형 라이선스를 준수하며, OUI 데이터는 IEEE·Wireshark·Ringmast4r(MIT) 출처 규정을 따릅니다.\r\n" +
			"4. 보증의 부인 및 책임 제한: 본 프로그램은 명시적·묵시적 보증 없이 '있는 그대로(AS IS)' 제공됩니다.\r\n\r\n" +
			"위 이용 약관에 동의하시면 아래 [동의 및 설치 시작 >] 버튼을 눌러 설치를 진행하세요."
		btnTextPtr, _ := syscall.UTF16PtrFromString("동의 및 설치 시작 >")
		statusTextPtr, _ := syscall.UTF16PtrFromString("단계 2/3: 이용 약관 동의 후 [동의 및 설치 시작]을 누르세요.")
		noticeTextPtr, _ := syscall.UTF16PtrFromString(licenseText)
		procSetWindowTextW.Call(hNoticeTxt, uintptr(unsafe.Pointer(noticeTextPtr)))
		procSetWindowTextW.Call(hStatusTxt, uintptr(unsafe.Pointer(statusTextPtr)))
		procSetWindowTextW.Call(hInstallBtn, uintptr(unsafe.Pointer(btnTextPtr)))

	case 2:
		// Step 2: Installing
		installMsg := "⚙️ Step 3/3 - [파일 복사 및 시스템 연동 진행 중...]\r\n\r\n" +
			"• 설치 위치: C:\\Program Files\\Grid IP Scanner2\\\r\n" +
			"• 실행 중인 기존 앱·서비스 종료 및 기존 버전 언인스톨 진행\r\n" +
			"• 9만 건 IEEE/Wireshark OUI DB 및 C/Win32 네이티브 모듈 복사 중\r\n" +
			"• Windows 방화벽 인바운드/아웃바운드 규칙 등록 중\r\n\r\n" +
			"잠시만 기다려 주십시오..."
		btnTextPtr, _ := syscall.UTF16PtrFromString("설치 진행 중...")
		statusTextPtr, _ := syscall.UTF16PtrFromString("단계 3/3: 파일 복사 및 시스템 연동 진행 중입니다.")
		noticeTextPtr, _ := syscall.UTF16PtrFromString(installMsg)
		procSetWindowTextW.Call(hNoticeTxt, uintptr(unsafe.Pointer(noticeTextPtr)))
		procSetWindowTextW.Call(hStatusTxt, uintptr(unsafe.Pointer(statusTextPtr)))
		procSetWindowTextW.Call(hInstallBtn, uintptr(unsafe.Pointer(btnTextPtr)))
		procEnableWindow.Call(hInstallBtn, 0)
		procEnableWindow.Call(hCancelBtn, 0)

	case 3:
		// Step 3: Finished
		finishText := "🎉 [Grid IP Scanner2 v" + AppVersion + " 설치 완료!]\r\n\r\n" +
			"• 설치 위치: C:\\Program Files\\Grid IP Scanner2\\\r\n" +
			"• 바탕화면 및 시작 메뉴에 프로그램 바로가기 아이콘 등록 완료\r\n" +
			"• 제어판 '프로그램 추가/제거'에 정식 등록 완료\r\n" +
			"• Windows 방화벽 통신 규칙 등록 완료\r\n\r\n" +
			"아래 [완료 (앱 실행)] 버튼을 누르면 Grid IP Scanner2가 즉시 실행됩니다."
		btnTextPtr, _ := syscall.UTF16PtrFromString("완료 (앱 실행)")
		cancelTextPtr, _ := syscall.UTF16PtrFromString("닫기")
		statusTextPtr, _ := syscall.UTF16PtrFromString("🎉 설치가 성공적으로 완료되었습니다!")
		noticeTextPtr, _ := syscall.UTF16PtrFromString(finishText)
		procSetWindowTextW.Call(hNoticeTxt, uintptr(unsafe.Pointer(noticeTextPtr)))
		procSetWindowTextW.Call(hStatusTxt, uintptr(unsafe.Pointer(statusTextPtr)))
		procSetWindowTextW.Call(hInstallBtn, uintptr(unsafe.Pointer(btnTextPtr)))
		procSetWindowTextW.Call(hCancelBtn, uintptr(unsafe.Pointer(cancelTextPtr)))
		procEnableWindow.Call(hInstallBtn, 1)
		procEnableWindow.Call(hCancelBtn, 1)
	}
}

func wndProc(hwnd uintptr, msg uint32, wparam uintptr, lparam uintptr) uintptr {
	switch msg {
	case WM_APP_PROGRESS:
		if hProgressBar != 0 {
			procSendMessageW.Call(hProgressBar, PBM_SETPOS, wparam, 0)
		}
		return 0

	case WM_APP_STATUS:
		if hStatusTxt != 0 && wparam != 0 {
			procSetWindowTextW.Call(hStatusTxt, wparam)
			if hMainWnd != 0 {
				procUpdateWindow.Call(hMainWnd)
			}
		}
		return 0

	case WM_APP_FINISHED:
		isFinished = true
		wizardStep = 3
		updateWizardStepUI()
		return 0

	case WM_COMMAND:
		controlID := uint16(wparam & 0xffff)
		if controlID == IDC_INSTALL_BTN {
			if wizardStep == 0 {
				// Move to Step 1 (License)
				wizardStep = 1
				updateWizardStepUI()
			} else if wizardStep == 1 {
				// Move to Step 2 (Installing) and start background installation
				wizardStep = 2
				isInstalling = true
				updateWizardStepUI()
				go performInstallationGUI()
			} else if isFinished || wizardStep == 3 {
				// Move to Launch & Close (Launch elevated with runas to prevent code 740)
				launchInstalledAppQuietly()
				procDestroyWindow.Call(hwnd)
			}
		} else if controlID == IDC_CANCEL_BTN {
			procDestroyWindow.Call(hwnd)
		}
		return 0

	case WM_DESTROY:
		procPostQuitMessage.Call(0)
		return 0
	}
	ret, _, _ := procDefWindowProcW.Call(hwnd, uintptr(msg), wparam, lparam)
	return ret
}

func runGUIInstaller() {
	// CRITICAL: Lock GUI goroutine to current OS thread to prevent Windows message pump freezing ("응답 없음")
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	var icc INITCOMMONCONTROLSEX
	icc.DwSize = uint32(unsafe.Sizeof(icc))
	icc.DwICC = ICC_PROGRESS_CLASS
	procInitCommonControlsEx.Call(uintptr(unsafe.Pointer(&icc)))

	hFontPtr, _, _ := procCreateFontW.Call(
		uintptr(15), 0, 0, 0, 400, 0, 0, 0, 129, 0, 0, 0, 0,
		uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr("맑은 고딕"))),
	)
	hFont = hFontPtr

	hBoldFontPtr, _, _ := procCreateFontW.Call(
		uintptr(18), 0, 0, 0, 700, 0, 0, 0, 129, 0, 0, 0, 0,
		uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr("맑은 고딕"))),
	)
	hBoldFont = hBoldFontPtr

	var hIconBig, hIconSm uintptr
	if len(embeddedIcon) > 0 {
		if tmpIconFile, err := os.CreateTemp("", "grid_setup_icon_*.ico"); err == nil {
			tmpIconPath := tmpIconFile.Name()
			_, writeErr := tmpIconFile.Write(embeddedIcon)
			_ = tmpIconFile.Close()
			if writeErr == nil {
				tmpIconPtr, _ := syscall.UTF16PtrFromString(tmpIconPath)
				hIconBig, _, _ = procLoadImageW.Call(
					0, uintptr(unsafe.Pointer(tmpIconPtr)),
					IMAGE_ICON, 48, 48, LR_LOADFROMFILE,
				)
				hIconSm, _, _ = procLoadImageW.Call(
					0, uintptr(unsafe.Pointer(tmpIconPtr)),
					IMAGE_ICON, 16, 16, LR_LOADFROMFILE,
				)
			}
			_ = os.Remove(tmpIconPath)
		}
	}

	hInstance, _, _ := procGetModuleHandleW.Call(0)
	classNamePtr, _ := syscall.UTF16PtrFromString("GridIPScannerSetupWndClass")

	var wc WNDCLASSEXW
	wc.CbSize = uint32(unsafe.Sizeof(wc))
	wc.Style = 0
	wc.LpfnWndProc = syscall.NewCallback(wndProc)
	wc.HInstance = hInstance
	wc.HIcon = hIconBig
	wc.HIconSm = hIconSm
	wc.HbrBackground = uintptr(16) // COLOR_BTNFACE + 1
	wc.LpszClassName = classNamePtr

	procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))

	winWidth := int32(540)
	winHeight := int32(380)

	scrW, _, _ := procGetSystemMetrics.Call(SM_CXSCREEN)
	scrH, _, _ := procGetSystemMetrics.Call(SM_CYSCREEN)
	x := (int32(scrW) - winWidth) / 2
	y := (int32(scrH) - winHeight) / 2

	titlePtr, _ := syscall.UTF16PtrFromString(fmt.Sprintf("%s v%s 설치 관리자", AppName, AppVersion))

	hWnd, _, _ := procCreateWindowExW.Call(
		0,
		uintptr(unsafe.Pointer(classNamePtr)),
		uintptr(unsafe.Pointer(titlePtr)),
		WS_OVERLAPPED|WS_CAPTION|WS_SYSMENU|WS_MINIMIZEBOX|WS_VISIBLE,
		uintptr(x), uintptr(y), uintptr(winWidth), uintptr(winHeight),
		0, 0, hInstance, 0,
	)
	hMainWnd = hWnd

	if hIconBig != 0 {
		procSendMessageW.Call(hMainWnd, WM_SETICON, ICON_BIG, hIconBig)
	}
	if hIconSm != 0 {
		procSendMessageW.Call(hMainWnd, WM_SETICON, ICON_SMALL, hIconSm)
	}

	staticClassPtr, _ := syscall.UTF16PtrFromString("STATIC")
	buttonClassPtr, _ := syscall.UTF16PtrFromString("BUTTON")
	progressClassPtr, _ := syscall.UTF16PtrFromString("msctls_progress32")
	editClassPtr, _ := syscall.UTF16PtrFromString("EDIT")

	// Header App Icon Display (48x48)
	if hIconBig != 0 {
		hIconCtl, _, _ := procCreateWindowExW.Call(
			0, uintptr(unsafe.Pointer(staticClassPtr)), 0,
			WS_CHILD|WS_VISIBLE|SS_ICON,
			20, 14, 48, 48,
			hMainWnd, 0, hInstance, 0,
		)
		if hIconCtl != 0 {
			procSendMessageW.Call(hIconCtl, STM_SETICON, hIconBig, 0)
		}
	}

	// Header Text
	headerTextPtr, _ := syscall.UTF16PtrFromString(fmt.Sprintf("%s v%s 공식 프로그램 설치", AppName, AppVersion))
	hHeader, _, _ := procCreateWindowExW.Call(
		0, uintptr(unsafe.Pointer(staticClassPtr)), uintptr(unsafe.Pointer(headerTextPtr)),
		WS_CHILD|WS_VISIBLE,
		78, 15, 440, 25,
		hMainWnd, IDC_HEADER_TXT, hInstance, 0,
	)
	procSendMessageW.Call(hHeader, WM_SETFONT, hBoldFont, 1)

	// Subtitle / Path
	subTextPtr, _ := syscall.UTF16PtrFromString("설치 위치: C:\\Program Files\\Grid IP Scanner2\\")
	hSub, _, _ := procCreateWindowExW.Call(
		0, uintptr(unsafe.Pointer(staticClassPtr)), uintptr(unsafe.Pointer(subTextPtr)),
		WS_CHILD|WS_VISIBLE,
		78, 42, 440, 20,
		hMainWnd, 0, hInstance, 0,
	)
	procSendMessageW.Call(hSub, WM_SETFONT, hFont, 1)

	// Notice / Disclaimer Text Box
	noticeText := "📌 Step 1/3 - [" + AppName + " v" + AppVersion + " 설치 및 백신 고지]\r\n\r\n" +
		"1. 백신 오탐 예외 안내: 초고속 서브넷 IP/포트 탐색 특성상 백신(Windows Defender, 안랩 V3)에서 오탐지될 수 있습니다. 실행 차단 시 '검사 예외 목록'에 추가해 주십시오.\r\n" +
		"2. 방화벽 자동 연동: 네트워크 통신을 위한 Windows 방화벽 예외 규칙이 설치 과정에서 자동 등록됩니다.\r\n" +
		"3. 제어판 정식 등록: Windows '프로그램 추가/제거' 및 시작 메뉴에 정식으로 등록됩니다.\r\n\r\n" +
		"아래 [다음 (라이선스) >] 버튼을 눌러 소프트웨어 라이선스 약관을 확인하세요."
	noticeTextPtr, _ := syscall.UTF16PtrFromString(noticeText)
	hNoticeTxt, _, _ = procCreateWindowExW.Call(
		WS_EX_CLIENTEDGE, uintptr(unsafe.Pointer(editClassPtr)), uintptr(unsafe.Pointer(noticeTextPtr)),
		WS_CHILD|WS_VISIBLE|ES_MULTILINE|ES_READONLY|ES_AUTOVSCROLL|WS_VSCROLL,
		20, 70, 485, 140,
		hMainWnd, IDC_NOTICE_TXT, hInstance, 0,
	)
	procSendMessageW.Call(hNoticeTxt, WM_SETFONT, hFont, 1)

	// Status Text Label
	statusTextPtr, _ := syscall.UTF16PtrFromString("준비 완료: [설치 시작] 버튼을 클릭하여 진행하세요.")
	hStatusTxt, _, _ = procCreateWindowExW.Call(
		0, uintptr(unsafe.Pointer(staticClassPtr)), uintptr(unsafe.Pointer(statusTextPtr)),
		WS_CHILD|WS_VISIBLE,
		20, 222, 485, 20,
		hMainWnd, IDC_STATUS_TXT, hInstance, 0,
	)
	procSendMessageW.Call(hStatusTxt, WM_SETFONT, hFont, 1)

	// Progress Bar
	hProgressBar, _, _ = procCreateWindowExW.Call(
		WS_EX_CLIENTEDGE, uintptr(unsafe.Pointer(progressClassPtr)), 0,
		WS_CHILD|WS_VISIBLE,
		20, 248, 485, 24,
		hMainWnd, IDC_PROGRESS, hInstance, 0,
	)

	// Install Button
	installTextPtr, _ := syscall.UTF16PtrFromString("다음 (라이선스) >")
	hInstallBtn, _, _ = procCreateWindowExW.Call(
		0, uintptr(unsafe.Pointer(buttonClassPtr)), uintptr(unsafe.Pointer(installTextPtr)),
		WS_CHILD|WS_VISIBLE|BS_PUSHBUTTON,
		260, 290, 130, 32,
		hMainWnd, IDC_INSTALL_BTN, hInstance, 0,
	)
	procSendMessageW.Call(hInstallBtn, WM_SETFONT, hFont, 1)

	// Cancel / Exit Button
	cancelTextPtr, _ := syscall.UTF16PtrFromString("취소")
	hCancelBtn, _, _ = procCreateWindowExW.Call(
		0, uintptr(unsafe.Pointer(buttonClassPtr)), uintptr(unsafe.Pointer(cancelTextPtr)),
		WS_CHILD|WS_VISIBLE|BS_PUSHBUTTON,
		400, 290, 105, 32,
		hMainWnd, IDC_CANCEL_BTN, hInstance, 0,
	)
	procSendMessageW.Call(hCancelBtn, WM_SETFONT, hFont, 1)

	// Set Step 0 Initial UI for manual standalone interactive installation
	wizardStep = 0
	updateWizardStepUI()

	procShowWindow.Call(hMainWnd, 1)
	procUpdateWindow.Call(hMainWnd)

	var msg MSG
	for {
		ret, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(ret) <= 0 {
			break
		}
		procTranslateMessage.Call(uintptr(unsafe.Pointer(&msg)))
		procDispatchMessageW.Call(uintptr(unsafe.Pointer(&msg)))
	}
}

func main() {
	if runtime.GOOS == "windows" {
		// Auto-elevate to Administrator privileges first for both quiet GUI and silent modes
		if !isRunningAsAdmin() {
			if relaunchElevated() {
				os.Exit(0)
			}
		}
		killExistingProcesses()
		if isSilent() {
			performInstallationSilent()
			return
		}
		runGUIInstaller()
	} else {
		fmt.Printf("%s v%s Standalone Installer compiled for Windows target.\n", AppName, AppVersion)
	}
}
