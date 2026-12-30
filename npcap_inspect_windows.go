//go:build windows
// +build windows

package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

const (
	hkeyLocalMachine  = uintptr(0x80000002)
	regKeyRead        = uintptr(0x20019)
	regKeyWow64_64Key = uintptr(0x0100)
	regKeyWow64_32Key = uintptr(0x0200)
	regTypeSz         = uint32(1)
	regTypeExpandSz   = uint32(2)
	regTypeDword      = uint32(4)

	scManagerConnect   = uintptr(0x0001)
	serviceQueryStatus = uintptr(0x0004)
	servicePending     = uint32(0x00000005) // SERVICE_CONTINUE_PENDING
	servicePausePend   = uint32(0x00000006) // SERVICE_PAUSE_PENDING
)

type vsFixedFileInfo struct {
	DwSignature        uint32
	DwStrucVersion     uint32
	DwFileVersionMS    uint32
	DwFileVersionLS    uint32
	DwProductVersionMS uint32
	DwProductVersionLS uint32
	DwFileFlagsMask    uint32
	DwFileFlags        uint32
	DwFileOS           uint32
	DwFileType         uint32
	DwFileSubtype      uint32
	DwFileDateMS       uint32
	DwFileDateLS       uint32
}

var (
	modversion                  = syscall.NewLazyDLL(resolveSystemDllPath("version.dll"))
	procGetFileVersionInfoSizeW = modversion.NewProc("GetFileVersionInfoSizeW")
	procGetFileVersionInfoW     = modversion.NewProc("GetFileVersionInfoW")
	procVerQueryValueW          = modversion.NewProc("VerQueryValueW")

	procOpenSCManagerW     = modadvapi32.NewProc("OpenSCManagerW")
	procOpenServiceW       = modadvapi32.NewProc("OpenServiceW")
	procQueryServiceStatus = modadvapi32.NewProc("QueryServiceStatus")
	procCloseServiceHandle = modadvapi32.NewProc("CloseServiceHandle")

	procGetProcAddress = modkernel32.NewProc("GetProcAddress")
	proclstrlenA       = modkernel32.NewProc("lstrlenA")
	procRtlMoveMemory  = modkernel32.NewProc("RtlMoveMemory")
)

func winFileExists(path string) bool {
	if strings.TrimSpace(path) == "" {
		return false
	}
	st, err := os.Stat(path)
	return err == nil && !st.IsDir()
}

func readHKLMRegistryString(subKey string, valueName string) (string, bool) {
	subKeyPtr, err := syscall.UTF16PtrFromString(subKey)
	if err != nil {
		return "", false
	}
	var valNamePtr *uint16
	if valueName != "" {
		valNamePtr, err = syscall.UTF16PtrFromString(valueName)
		if err != nil {
			return "", false
		}
	}

	accessFlags := []uintptr{
		regKeyRead | regKeyWow64_32Key,
		regKeyRead | regKeyWow64_64Key,
		regKeyRead,
	}
	for _, sam := range accessFlags {
		var hKey uintptr
		ret, _, _ := procRegOpenKeyExW.Call(hkeyLocalMachine, uintptr(unsafe.Pointer(subKeyPtr)), 0, sam, uintptr(unsafe.Pointer(&hKey)))
		if ret != 0 || hKey == 0 {
			continue
		}

		var valType uint32
		var dataSize uint32 = 1024
		buf := make([]uint16, 512)
		qRet, _, _ := procRegQueryValueExW.Call(
			hKey,
			uintptr(unsafe.Pointer(valNamePtr)),
			0,
			uintptr(unsafe.Pointer(&valType)),
			uintptr(unsafe.Pointer(&buf[0])),
			uintptr(unsafe.Pointer(&dataSize)),
		)
		procRegCloseKey.Call(hKey)

		if qRet == 0 {
			if valType == regTypeSz || valType == regTypeExpandSz {
				val := strings.TrimSpace(syscall.UTF16ToString(buf))
				return val, true
			}
			return "", true
		}
	}
	return "", false
}

func readHKLMRegistryDword(subKey string, valueName string) (uint32, bool) {
	subKeyPtr, err := syscall.UTF16PtrFromString(subKey)
	if err != nil {
		return 0, false
	}
	valNamePtr, err := syscall.UTF16PtrFromString(valueName)
	if err != nil {
		return 0, false
	}

	accessFlags := []uintptr{
		regKeyRead | regKeyWow64_32Key,
		regKeyRead | regKeyWow64_64Key,
		regKeyRead,
	}
	for _, sam := range accessFlags {
		var hKey uintptr
		ret, _, _ := procRegOpenKeyExW.Call(hkeyLocalMachine, uintptr(unsafe.Pointer(subKeyPtr)), 0, sam, uintptr(unsafe.Pointer(&hKey)))
		if ret != 0 || hKey == 0 {
			continue
		}

		var valType uint32
		var outVal uint32
		var dataSize uint32 = 4
		qRet, _, _ := procRegQueryValueExW.Call(
			hKey,
			uintptr(unsafe.Pointer(valNamePtr)),
			0,
			uintptr(unsafe.Pointer(&valType)),
			uintptr(unsafe.Pointer(&outVal)),
			uintptr(unsafe.Pointer(&dataSize)),
		)
		procRegCloseKey.Call(hKey)

		if qRet == 0 && valType == regTypeDword {
			return outVal, true
		}
	}
	return 0, false
}

func readWindowsFileVersion(filePath string) string {
	if !winFileExists(filePath) {
		return ""
	}
	if procGetFileVersionInfoSizeW.Find() != nil || procGetFileVersionInfoW.Find() != nil || procVerQueryValueW.Find() != nil {
		return ""
	}

	pathPtr, err := syscall.UTF16PtrFromString(filePath)
	if err != nil {
		return ""
	}
	var handle uint32
	size, _, _ := procGetFileVersionInfoSizeW.Call(uintptr(unsafe.Pointer(pathPtr)), uintptr(unsafe.Pointer(&handle)))
	if size == 0 || size > 1024*1024 {
		return ""
	}

	buf := make([]byte, size)
	ok, _, _ := procGetFileVersionInfoW.Call(
		uintptr(unsafe.Pointer(pathPtr)),
		0,
		size,
		uintptr(unsafe.Pointer(&buf[0])),
	)
	if ok == 0 {
		return ""
	}

	rootPtr, err := syscall.UTF16PtrFromString(`\`)
	if err != nil {
		return ""
	}
	var ffiPtr uintptr
	var ffiLen uint32
	vOk, _, _ := procVerQueryValueW.Call(
		uintptr(unsafe.Pointer(&buf[0])),
		uintptr(unsafe.Pointer(rootPtr)),
		uintptr(unsafe.Pointer(&ffiPtr)),
		uintptr(unsafe.Pointer(&ffiLen)),
	)
	if vOk == 0 || ffiPtr == 0 || ffiLen < uint32(unsafe.Sizeof(vsFixedFileInfo{})) || procRtlMoveMemory.Find() != nil {
		return ""
	}

	var ffi vsFixedFileInfo
	procRtlMoveMemory.Call(
		uintptr(unsafe.Pointer(&ffi)),
		ffiPtr,
		unsafe.Sizeof(ffi),
	)
	runtime.KeepAlive(buf)
	if ffi.DwSignature != 0xFEEF04BD {
		return ""
	}

	if v := formatWin32FileVersion(ffi.DwProductVersionMS, ffi.DwProductVersionLS); v != "" {
		return v
	}
	return formatWin32FileVersion(ffi.DwFileVersionMS, ffi.DwFileVersionLS)
}

func queryLoadedWpcapLibVersion() string {
	if procGetModuleHandleW.Find() != nil || procGetProcAddress.Find() != nil || proclstrlenA.Find() != nil || procRtlMoveMemory.Find() != nil {
		return ""
	}
	modNamePtr, err := syscall.UTF16PtrFromString("wpcap.dll")
	if err != nil {
		return ""
	}
	hMod, _, _ := procGetModuleHandleW.Call(uintptr(unsafe.Pointer(modNamePtr)))
	if hMod == 0 {
		return ""
	}
	procNamePtr, err := syscall.BytePtrFromString("pcap_lib_version")
	if err != nil {
		return ""
	}
	fnPtr, _, _ := procGetProcAddress.Call(hMod, uintptr(unsafe.Pointer(procNamePtr)))
	if fnPtr == 0 {
		return ""
	}
	cStrPtr, _, _ := syscall.SyscallN(fnPtr)
	if cStrPtr == 0 {
		return ""
	}
	n, _, _ := proclstrlenA.Call(cStrPtr)
	if n == 0 {
		return ""
	}
	if n > 256 {
		n = 256
	}
	raw := make([]byte, n)
	procRtlMoveMemory.Call(uintptr(unsafe.Pointer(&raw[0])), cStrPtr, n)
	return extractNpcapVersionFromLibString(string(raw))
}

func queryWindowsKernelServiceState(serviceName string) (string, bool) {
	if procOpenSCManagerW.Find() != nil || procOpenServiceW.Find() != nil || procQueryServiceStatus.Find() != nil || procCloseServiceHandle.Find() != nil {
		return "", false
	}
	hSCM, _, _ := procOpenSCManagerW.Call(0, 0, scManagerConnect)
	if hSCM == 0 {
		return "", false
	}
	defer procCloseServiceHandle.Call(hSCM)

	svcPtr, err := syscall.UTF16PtrFromString(serviceName)
	if err != nil {
		return "", false
	}
	hSvc, _, _ := procOpenServiceW.Call(hSCM, uintptr(unsafe.Pointer(svcPtr)), serviceQueryStatus)
	if hSvc == 0 {
		return "not_registered", false
	}
	defer procCloseServiceHandle.Call(hSvc)

	var st SERVICE_STATUS
	ok, _, _ := procQueryServiceStatus.Call(hSvc, uintptr(unsafe.Pointer(&st)))
	if ok == 0 {
		return "registered", true
	}
	switch st.DwCurrentState {
	case SERVICE_RUNNING:
		return "running", true
	case SERVICE_STOPPED:
		return "stopped", true
	case SERVICE_START_PENDING, SERVICE_STOP_PENDING, servicePending, servicePausePend:
		return "pending", true
	default:
		return "registered", true
	}
}

func inspectLocalNpcapDriver(wpcapLoaded bool) NpcapDriverInfo {
	sysRoot := resolveWindowsSystemRoot()
	sys32 := filepath.Join(sysRoot, "System32")

	npcapSysPath := filepath.Join(sys32, "drivers", "npcap.sys")
	npcapWpcapPath := filepath.Join(sys32, "Npcap", "wpcap.dll")
	sysWpcapPath := filepath.Join(sys32, "wpcap.dll")
	winpcapNpfPath := filepath.Join(sys32, "drivers", "npf.sys")

	npcapSysExists := winFileExists(npcapSysPath)
	npcapWpcapExists := winFileExists(npcapWpcapPath)
	sysWpcapExists := winFileExists(sysWpcapPath)
	winpcapNpfExists := winFileExists(winpcapNpfPath)

	regVersion, hasUninstKey := readHKLMRegistryString(`SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\NpcapInst`, "DisplayVersion")
	_, hasNpcapKey := readHKLMRegistryString(`SOFTWARE\Npcap`, "")
	winpcapCompatVal, hasWinpcapCompatDword := readHKLMRegistryDword(`SOFTWARE\Npcap`, "WinPcapCompatible")
	svcImagePath, hasSvcReg := readHKLMRegistryString(`SYSTEM\CurrentControlSet\Services\npcap`, "ImagePath")

	regInstalled := hasUninstKey || hasNpcapKey || hasSvcReg

	svcState, svcExistsInSCM := queryWindowsKernelServiceState("npcap")
	if !svcExistsInSCM && winpcapNpfExists {
		if legacyState, ok := queryWindowsKernelServiceState("npf"); ok {
			svcState = legacyState
			svcExistsInSCM = true
		}
	}
	if svcState == "" {
		if hasSvcReg {
			svcState = "registered"
		} else {
			svcState = "not_registered"
		}
	}

	compatByFlag := hasWinpcapCompatDword && winpcapCompatVal != 0
	installMode := computeNpcapInstallMode(
		npcapSysExists,
		npcapWpcapExists,
		sysWpcapExists || compatByFlag,
		winpcapNpfExists,
		regInstalled,
		svcExistsInSCM || hasSvcReg,
	)
	installed := installMode != "not_installed"

	driverPath := ""
	switch {
	case npcapSysExists:
		driverPath = npcapSysPath
	case npcapWpcapExists:
		driverPath = npcapWpcapPath
	case sysWpcapExists:
		driverPath = sysWpcapPath
	case winpcapNpfExists:
		driverPath = winpcapNpfPath
	case strings.TrimSpace(svcImagePath) != "":
		driverPath = svcImagePath
	}

	version := normalizeNpcapVersionString(regVersion)
	if version == "" && wpcapLoaded {
		version = normalizeNpcapVersionString(queryLoadedWpcapLibVersion())
	}
	if version == "" {
		for _, candidate := range []string{npcapSysPath, npcapWpcapPath, sysWpcapPath, winpcapNpfPath} {
			if v := normalizeNpcapVersionString(readWindowsFileVersion(candidate)); v != "" {
				version = v
				break
			}
		}
	}

	return NpcapDriverInfo{
		Installed:     installed,
		DriverVersion: version,
		InstallMode:   installMode,
		DriverPath:    driverPath,
		ServiceState:  svcState,
	}
}
