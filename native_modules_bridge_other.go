//go:build !windows
// +build !windows

package main

import (
	"runtime"
)

// Cross-platform stubs for Windows-specific native DLLs (grid_port_iocp.dll, grid_pcap_analyzer.dll).
// ICMP/ARP probe, discovery, banner grabbing, OUI lookup, device fingerprinting, and topology guard run in pure Go.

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
	backend := "driverless_limited"
	if admin {
		backend = "linux_raw"
	}
	npcapInfo := inspectLocalNpcapDriver(false)
	return NativeModulesStatus{
		Platform:             runtime.GOOS,
		ProbeEngine:          false,
		PortIOCP:             false,
		Discovery:            false,
		OuiTrie:              true, // Built-in Go OUI map engine
		BannerGrabber:        false,
		PcapAnalyzer:         false,
		FingerprintEngine:    true, // Built-in Go fingerprinting engine
		TopologyGuard:        true, // Built-in Go topology guard engine
		NpcapLoaded:          false,
		NpcapInstalled:       npcapInfo.Installed,
		NpcapDriverVersion:   npcapInfo.DriverVersion,
		NpcapInstallMode:     npcapInfo.InstallMode,
		NpcapDriverPath:      npcapInfo.DriverPath,
		NpcapServiceState:    npcapInfo.ServiceState,
		IsAdmin:              admin,
		PktmonAvailable:      false,
		ActiveCaptureBackend: backend,
		L2CaptureReady:       admin,
	}
}

type NativeProbeBatchHint struct {
	IP         string
	MAC        string
	RttMs      float64
	IsAlive    bool
	IsArpAlive bool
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

func tryNativePortIOCPBatch(targetIp string, portList []int, timeoutMs int, maxConcurrency int) ([]int, bool) {
	return nil, false
}

func tryNativePortIocpMultiHost(ips []string, ports []int, timeoutMs int, maxInFlight int) (map[string][]int, bool) {
	return nil, false
}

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

func tryNativePcapDetectOS(targetIp string, port int, timeoutMs int) (string, int, bool) {
	return "", 0, false
}

func tryNativePcapDetectArpSpoof(targetIp string, expectedMac string) (string, bool) {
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
	return nil, false
}

func tryNativePcapCaptureL2Frames(timeoutMs int, adapterHint string) ([]rawL2CaptureFrame, string, bool, string) {
	return nil, "unsupported", false, ""
}
