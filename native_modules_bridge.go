//go:build windows
// +build windows

package main

import (
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"syscall"
	"unsafe"
)

// ============================================================================
// Grid IP Scanner2 - Native Multi-Module DLL Bridge (Windows x64)
// Implements Go FFI bindings for the 2 high-value Windows native modules:
//   1. grid_port_iocp.dll
//   2. grid_pcap_analyzer.dll
// Note: ICMP/ARP probe, multicast discovery, banner grabbing, OUI lookup, device
//       fingerprinting, and topology guard run in pure Go.
// ============================================================================

var dllDirHardenOnce sync.Once

func resolveSystemDllPath(dllName string) string {
	sysRoot := os.Getenv("SystemRoot")
	if sysRoot == "" {
		sysRoot = `C:\Windows`
	}
	return filepath.Join(sysRoot, "System32", dllName)
}

func hardenWindowsDllSearchOrder() {
	dllDirHardenOnce.Do(func() {
		k32 := syscall.NewLazyDLL(resolveSystemDllPath("kernel32.dll"))
		procSetDef := k32.NewProc("SetDefaultDllDirectories")
		// LOAD_LIBRARY_SEARCH_DEFAULT_DIRS = 0x00001000 (excludes CWD)
		if procSetDef.Find() == nil {
			procSetDef.Call(uintptr(0x00001000))
		}
		if exe, err := os.Executable(); err == nil {
			exeDir := filepath.Dir(exe)
			procAddDir := k32.NewProc("AddDllDirectory")
			if procAddDir.Find() == nil {
				if p1, err1 := syscall.UTF16PtrFromString(exeDir); err1 == nil {
					procAddDir.Call(uintptr(unsafe.Pointer(p1)))
				}
				nativeSub := filepath.Join(exeDir, "native_dll")
				if _, statErr := os.Stat(nativeSub); statErr == nil {
					if p2, err2 := syscall.UTF16PtrFromString(nativeSub); err2 == nil {
						procAddDir.Call(uintptr(unsafe.Pointer(p2)))
					}
				}
			}
		}
	})
}

func resolveNativeDllPath(dllName string) string {
	hardenWindowsDllSearchOrder()
	exe, err := os.Executable()
	if err != nil {
		return dllName
	}
	exeDir := filepath.Dir(exe)
	direct := filepath.Join(exeDir, dllName)
	if _, statErr := os.Stat(direct); statErr == nil {
		return direct
	}
	sub := filepath.Join(exeDir, "native_dll", dllName)
	if _, statErr := os.Stat(sub); statErr == nil {
		return sub
	}
	// Keep pinned to exeDir so Load() will not fall back to searching CWD
	return direct
}

var (
	// Module 1: grid_port_iocp.dll
	modGridPortIOCP           = syscall.NewLazyDLL(resolveNativeDllPath("grid_port_iocp.dll"))
	procPortScanGetVersion    = modGridPortIOCP.NewProc("PortScan_GetVersion")
	procPortScanRunBatch      = modGridPortIOCP.NewProc("PortScan_RunBatch")
	procPortScanProbeSingle   = modGridPortIOCP.NewProc("PortScan_ProbeSingle")
	procPortScanIocpMultiHost = modGridPortIOCP.NewProc("PortScan_IocpMultiHostSweep")

	// Module 2: grid_pcap_analyzer.dll
	modGridPcap                 = syscall.NewLazyDLL(resolveNativeDllPath("grid_pcap_analyzer.dll"))
	procPcapGetVersion          = modGridPcap.NewProc("Pcap_GetVersion")
	procPcapIsAvailable         = modGridPcap.NewProc("Pcap_IsNpcapAvailable")
	procPcapDetectOS            = modGridPcap.NewProc("Pcap_DetectOSFromSynAck")
	procPcapDetectArpSpoof      = modGridPcap.NewProc("Pcap_DetectArpSpoofing")
	procPcapInspectProfileJson  = modGridPcap.NewProc("Pcap_InspectPacketProfileJson")
	procPcapCaptureL2FramesJson = modGridPcap.NewProc("Pcap_CaptureL2NeighborFramesJson")
)

// Check native modules status
type NativeModulesStatus struct {
	Platform             string `json:"platform"`
	ProbeEngine          bool   `json:"probeEngine"`
	PortIOCP             bool   `json:"portIocp"`
	Discovery            bool   `json:"discovery"`
	OuiTrie              bool   `json:"ouiTrie"`
	BannerGrabber        bool   `json:"bannerGrabber"`
	PcapAnalyzer         bool   `json:"pcapAnalyzer"`
	FingerprintEngine    bool   `json:"fingerprintEngine"`
	TopologyGuard        bool   `json:"topologyGuard"`
	NpcapLoaded          bool   `json:"npcapLoaded"`
	NpcapInstalled       bool   `json:"npcapInstalled"`
	NpcapDriverVersion   string `json:"npcapDriverVersion,omitempty"`
	NpcapInstallMode     string `json:"npcapInstallMode,omitempty"`
	NpcapDriverPath      string `json:"npcapDriverPath,omitempty"`
	NpcapServiceState    string `json:"npcapServiceState,omitempty"`
	IsAdmin              bool   `json:"isAdmin"`
	PktmonAvailable      bool   `json:"pktmonAvailable"`
	ActiveCaptureBackend string `json:"activeCaptureBackend"`
	L2CaptureReady       bool   `json:"l2CaptureReady"`
}

func getNativeModulesStatus() NativeModulesStatus {
	admin := isRunningAsAdmin()
	pktmonAvail := isPktmonAvailable()
	st := NativeModulesStatus{
		Platform:          runtime.GOOS,
		ProbeEngine:       false, // Consolidated into pure Go runtime
		PortIOCP:          modGridPortIOCP.Load() == nil,
		Discovery:         false, // Consolidated into pure Go runtime
		OuiTrie:           true,  // Built-in Go OUI map engine
		BannerGrabber:     false, // Consolidated into pure Go runtime
		PcapAnalyzer:      modGridPcap.Load() == nil,
		FingerprintEngine: true, // Built-in Go fingerprinting engine
		TopologyGuard:     true, // Built-in Go topology guard engine
		NpcapLoaded:       false,
		IsAdmin:           admin,
		PktmonAvailable:   pktmonAvail,
	}

	if st.PcapAnalyzer && procPcapIsAvailable.Find() == nil {
		ret, _, _ := procPcapIsAvailable.Call()
		st.NpcapLoaded = (ret != 0)
	}

	npcapInfo := inspectLocalNpcapDriver(st.NpcapLoaded)
	st.NpcapInstalled = npcapInfo.Installed
	st.NpcapDriverVersion = npcapInfo.DriverVersion
	st.NpcapInstallMode = npcapInfo.InstallMode
	st.NpcapDriverPath = npcapInfo.DriverPath
	st.NpcapServiceState = npcapInfo.ServiceState

	switch {
	case st.NpcapLoaded:
		st.ActiveCaptureBackend = "npcap"
		st.L2CaptureReady = true
	case st.PktmonAvailable && admin:
		st.ActiveCaptureBackend = "builtin_pktmon"
		st.L2CaptureReady = true
	default:
		st.ActiveCaptureBackend = "driverless_limited"
		st.L2CaptureReady = false
	}

	return st
}

// ----------------------------------------------------------------------------
// 1. Probe Engine API
// ----------------------------------------------------------------------------
type NativeProbeBatchHint struct {
	IP         string
	MAC        string
	RttMs      float64
	IsAlive    bool
	IsArpAlive bool
}

func ipv4ToNetUint32(ipStr string) (uint32, bool) {
	parsed := net.ParseIP(ipStr)
	if parsed == nil {
		return 0, false
	}
	ip4 := parsed.To4()
	if ip4 == nil {
		return 0, false
	}
	// Little-endian uint32 representing network byte order in memory [b0, b1, b2, b3]
	return uint32(ip4[0]) | uint32(ip4[1])<<8 | uint32(ip4[2])<<16 | uint32(ip4[3])<<24, true
}

func hasNativeProbeEngine() bool {
	return false
}

func tryNativeProbeFastPing(ip string, timeoutMs int) (float64, bool) {
	return -1.0, false
}

func tryNativeProbeResolveMac(ip string) (string, bool) {
	return "", false
}

func tryNativeProbeAsyncBatch(ips []string, timeoutMs int) (map[string]NativeProbeBatchHint, bool) {
	return nil, false
}

// ----------------------------------------------------------------------------
// 2. Port IOCP API
// ----------------------------------------------------------------------------
func tryNativePortIOCPBatch(targetIp string, portList []int, timeoutMs int, maxConcurrency int) ([]int, bool) {
	if len(portList) == 0 || procPortScanRunBatch.Find() != nil {
		return nil, false
	}

	ipPtr, err := syscall.BytePtrFromString(targetIp)
	if err != nil {
		return nil, false
	}

	cPorts := make([]int32, len(portList))
	for i, p := range portList {
		cPorts[i] = int32(p)
	}

	outPorts := make([]int32, len(portList))
	var outCount int32 = 0

	ret, _, _ := procPortScanRunBatch.Call(
		uintptr(unsafe.Pointer(ipPtr)),
		uintptr(unsafe.Pointer(&cPorts[0])),
		uintptr(len(cPorts)),
		uintptr(timeoutMs),
		uintptr(maxConcurrency),
		uintptr(unsafe.Pointer(&outPorts[0])),
		uintptr(unsafe.Pointer(&outCount)),
	)

	if ret != 0 {
		limit := int(outCount)
		if limit < 0 {
			limit = 0
		}
		if limit > len(outPorts) {
			limit = len(outPorts)
		}
		result := make([]int, 0, limit)
		for i := 0; i < limit; i++ {
			result = append(result, int(outPorts[i]))
		}
		return result, true
	}

	return nil, false
}

func tryNativePortIocpMultiHost(ips []string, ports []int, timeoutMs int, maxInFlight int) (map[string][]int, bool) {
	if len(ips) == 0 || len(ports) == 0 || len(ports) > 64 || procPortScanIocpMultiHost.Find() != nil {
		return nil, false
	}

	netIps := make([]uint32, 0, len(ips))
	validIpStrs := make([]string, 0, len(ips))
	for _, s := range ips {
		if u, ok := ipv4ToNetUint32(s); ok {
			netIps = append(netIps, u)
			validIpStrs = append(validIpStrs, s)
		}
	}
	if len(netIps) == 0 {
		return nil, false
	}

	uPorts := make([]uint16, len(ports))
	for i, p := range ports {
		uPorts[i] = uint16(p)
	}

	bitmasks := make([]uint64, len(netIps))
	ret, _, _ := procPortScanIocpMultiHost.Call(
		uintptr(unsafe.Pointer(&netIps[0])),
		uintptr(len(netIps)),
		uintptr(unsafe.Pointer(&uPorts[0])),
		uintptr(len(uPorts)),
		uintptr(timeoutMs),
		uintptr(maxInFlight),
		uintptr(unsafe.Pointer(&bitmasks[0])),
	)
	if ret == 0 {
		return nil, false
	}

	res := make(map[string][]int, len(validIpStrs))
	for hIdx, ip := range validIpStrs {
		mask := bitmasks[hIdx]
		var open []int
		for pIdx, p := range ports {
			if (mask & (uint64(1) << uint(pIdx))) != 0 {
				open = append(open, p)
			}
		}
		res[ip] = open
	}
	return res, true
}

// ----------------------------------------------------------------------------
// 3. Discovery API (mDNS, SSDP, LLMNR, NetBIOS)
// ----------------------------------------------------------------------------
type DeviceDiscoveryResult struct {
	Hostname            string `json:"hostname"`
	ModelName           string `json:"modelName"`
	Manufacturer        string `json:"manufacturer"`
	Workgroup           string `json:"workgroup"`
	ServiceType         string `json:"serviceType"`
	ProtocolsDiscovered int    `json:"protocolsDiscovered"`
}

func tryNativeDiscoveryProbe(targetIp string, timeoutMs int) (*DeviceDiscoveryResult, bool) {
	return nil, false
}

// ----------------------------------------------------------------------------
// 5. Deep Banner Grabber API
// ----------------------------------------------------------------------------
type DeepBannerInfo struct {
	ServerHeader     string `json:"serverHeader,omitempty"`
	HtmlTitle        string `json:"htmlTitle,omitempty"`
	SshBanner        string `json:"sshBanner,omitempty"`
	RtspServer       string `json:"rtspServer,omitempty"`
	TlsSubject       string `json:"tlsSubject,omitempty"`
	DetectedProtocol int    `json:"detectedProtocol"`
}

func tryNativeDeepBannerGrab(targetIp string, port int, timeoutMs int) (*DeepBannerInfo, bool) {
	return nil, false
}

// ----------------------------------------------------------------------------
// 6. PCAP Analyzer & OS Detection API
// ----------------------------------------------------------------------------
func tryNativePcapDetectOS(targetIp string, port int, timeoutMs int) (string, int, bool) {
	if procPcapDetectOS.Find() == nil {
		ipPtr, err := syscall.BytePtrFromString(targetIp)
		if err == nil {
			osBuf := make([]byte, 128)
			var ttl int32 = 0
			ret, _, _ := procPcapDetectOS.Call(
				uintptr(unsafe.Pointer(ipPtr)),
				uintptr(port),
				uintptr(timeoutMs),
				uintptr(unsafe.Pointer(&osBuf[0])),
				uintptr(len(osBuf)),
				uintptr(unsafe.Pointer(&ttl)),
			)
			if ret != 0 {
				osName := byteSliceToString(osBuf)
				return osName, int(ttl), true
			}
		}
	}
	return "", 0, false
}

func tryNativePcapDetectArpSpoof(targetIp string, expectedMac string) (string, bool) {
	if procPcapDetectArpSpoof.Find() == nil {
		ipPtr, err1 := syscall.BytePtrFromString(targetIp)
		macPtr, err2 := syscall.BytePtrFromString(expectedMac)
		if err1 == nil && err2 == nil {
			alertBuf := make([]byte, 256)
			ret, _, _ := procPcapDetectArpSpoof.Call(
				uintptr(unsafe.Pointer(ipPtr)),
				uintptr(unsafe.Pointer(macPtr)),
				uintptr(unsafe.Pointer(&alertBuf[0])),
				uintptr(len(alertBuf)),
			)
			if ret != 0 {
				msg := byteSliceToString(alertBuf)
				return msg, true
			}
		}
	}
	return "", false
}

type PacketInspectionResult struct {
	IP                  string  `json:"ip"`
	TTL                 int     `json:"ttl"`
	EstimatedInitialTTL int     `json:"estimatedInitialTtl"`
	EstimatedHops       int     `json:"estimatedHops"`
	TcpHandshakeMs      float64 `json:"tcpHandshakeMs"`
	TcpProbePort        int     `json:"tcpProbePort"`
	TcpWindowHint       int     `json:"tcpWindowHint"`
	OsGuess             string  `json:"osGuess"`
	Confidence          int     `json:"confidence"`
	SampleCount         int     `json:"sampleCount"`
	RttMinMs            float64 `json:"rttMinMs"`
	RttAvgMs            float64 `json:"rttAvgMs"`
	RttMaxMs            float64 `json:"rttMaxMs"`
	JitterMs            float64 `json:"jitterMs"`
	ArpConsistent       bool    `json:"arpConsistent"`
	LiveMac             string  `json:"liveMac"`
	SpoofAlert          string  `json:"spoofAlert,omitempty"`
	NpcapAvailable      bool    `json:"npcapAvailable"`
	CapturedVia         string  `json:"capturedVia"`
}

func tryNativePcapInspectProfile(targetIp string, expectedMac string, port int, timeoutMs int) (*PacketInspectionResult, bool) {
	if procPcapInspectProfileJson.Find() == nil {
		ipPtr, err1 := syscall.BytePtrFromString(targetIp)
		macPtr, err2 := syscall.BytePtrFromString(expectedMac)
		if err1 == nil && err2 == nil {
			outBuf := make([]byte, 4096)
			ret, _, _ := procPcapInspectProfileJson.Call(
				uintptr(unsafe.Pointer(ipPtr)),
				uintptr(unsafe.Pointer(macPtr)),
				uintptr(port),
				uintptr(timeoutMs),
				uintptr(unsafe.Pointer(&outBuf[0])),
				uintptr(len(outBuf)),
			)
			if ret != 0 {
				jsonStr := byteSliceToString(outBuf)
				if len(jsonStr) > 0 {
					var res PacketInspectionResult
					if json.Unmarshal([]byte(jsonStr), &res) == nil {
						return &res, true
					}
				}
			}
		}
	}
	return nil, false
}

type nativeL2CaptureEnvelope struct {
	Status         string `json:"status"`
	NpcapAvailable bool   `json:"npcapAvailable"`
	Error          string `json:"error,omitempty"`
	Frames         []struct {
		AdapterIP   string `json:"adapterIp"`
		AdapterDesc string `json:"adapterDesc"`
		AdapterName string `json:"adapterName"`
		FrameHex    string `json:"frameHex"`
	} `json:"frames"`
}

func tryNativePcapCaptureL2Frames(timeoutMs int, adapterHint string) ([]rawL2CaptureFrame, string, bool, string) {
	st := getNativeModulesStatus()
	if !st.PcapAnalyzer || procPcapCaptureL2FramesJson.Find() != nil {
		return nil, "npcap_required", st.NpcapLoaded, "grid_pcap_analyzer.dll (L2 capture) is not loaded"
	}
	if !st.NpcapLoaded {
		return nil, "npcap_required", false, "Npcap wpcap.dll is not available"
	}

	hintPtr, err := syscall.BytePtrFromString(adapterHint)
	if err != nil {
		hintPtr, _ = syscall.BytePtrFromString("")
	}
	outBuf := make([]byte, 65536)
	ret, _, _ := procPcapCaptureL2FramesJson.Call(
		uintptr(timeoutMs),
		uintptr(unsafe.Pointer(hintPtr)),
		uintptr(unsafe.Pointer(&outBuf[0])),
		uintptr(len(outBuf)),
	)
	if ret == 0 {
		return nil, "error", st.NpcapLoaded, "Pcap_CaptureL2NeighborFramesJson returned 0"
	}
	jsonStr := byteSliceToString(outBuf)
	if jsonStr == "" {
		return nil, "error", st.NpcapLoaded, "Empty L2 capture payload"
	}
	var env nativeL2CaptureEnvelope
	if err := json.Unmarshal([]byte(jsonStr), &env); err != nil {
		return nil, "error", st.NpcapLoaded, err.Error()
	}
	frames := make([]rawL2CaptureFrame, 0, len(env.Frames))
	for _, f := range env.Frames {
		frames = append(frames, rawL2CaptureFrame{
			AdapterIP:   f.AdapterIP,
			AdapterDesc: f.AdapterDesc,
			AdapterName: f.AdapterName,
			FrameHex:    f.FrameHex,
		})
	}
	return frames, env.Status, env.NpcapAvailable, env.Error
}
