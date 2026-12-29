package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed all:dist
var content embed.FS

var defaultPort = "3031"
var activeListenPort = "3031"

//go:embed master_oui.txt
var ouiData string

var reHTMLTitle = regexp.MustCompile(`(?i)<title[^>]*>(.*?)</title>`)
var rePingTTL = regexp.MustCompile(`(?i)\bttl=(\d{1,3})\b`)

type ScanResult struct {
	IP              string            `json:"ip"`
	Alive           bool              `json:"alive"`
	Latency         int               `json:"latency"`
	MAC             string            `json:"mac"`
	Vendor          string            `json:"vendor"`
	OUIBlockType    string            `json:"ouiBlockType,omitempty"`
	OUIPrefix       string            `json:"ouiPrefix,omitempty"`
	IsRandomizedMac bool              `json:"isRandomizedMac,omitempty"`
	ChipsetVendor   string            `json:"chipsetVendor,omitempty"`
	RealVendor      string            `json:"realVendor,omitempty"`
	DeviceModel     string            `json:"deviceModel,omitempty"`
	VendorSource    string            `json:"vendorSource,omitempty"`
	Hostname        string            `json:"hostname"`
	WebTitle        string            `json:"webTitle"`
	OpenPorts       []int             `json:"openPorts"`
	MDNS            string            `json:"mdns"`
	UPnP            string            `json:"upnp"`
	SNMP            string            `json:"snmp"`
	Udp161Open      bool              `json:"udp161Open,omitempty"`
	SnmpAuthStatus  string            `json:"snmpAuthStatus,omitempty"`
	SnmpSysObjectId string            `json:"snmpSysObjectId,omitempty"`
	SnmpSysDescr    string            `json:"snmpSysDescr,omitempty"`
	NameSource       string            `json:"nameSource,omitempty"`
	HostnameSources  map[string]string `json:"hostnameSources,omitempty"`
	HttpHeaders      string            `json:"httpHeaders,omitempty"`
	TlsCertInfo      string            `json:"tlsCertInfo,omitempty"`
	MdnsServices     []string          `json:"mdnsServices,omitempty"`
	WsdInfo          string            `json:"wsdInfo,omitempty"`
	UpnpDeviceType   string            `json:"upnpDeviceType,omitempty"`
	SmbOsInfo        string            `json:"smbOsInfo,omitempty"`
	SshBanner        string            `json:"sshBanner,omitempty"`
	LldpCapabilities []string          `json:"lldpCapabilities,omitempty"`
	TTL              int               `json:"ttl,omitempty"`
}

type InterfaceInfo struct {
	Name      string   `json:"name"`
	IP        string   `json:"ip"`
	IPv6      string   `json:"ipv6,omitempty"`
	Subnet    string   `json:"subnet"`
	CIDR      string   `json:"cidr,omitempty"`
	MAC       string   `json:"mac,omitempty"`
	Status    string   `json:"status"` // "up", "down"
	Type      string   `json:"type"`   // "physical", "virtual", "loopback", "vpn", "other"
	MTU       int      `json:"mtu"`
	Flags     []string `json:"flags,omitempty"`
	IsDefault bool     `json:"isDefault"`
}

type LocalInfo struct {
	IP                  string          `json:"ip"`
	Subnet              string          `json:"subnet"`
	Interfaces          []InterfaceInfo `json:"interfaces"`
	IsAdmin             bool            `json:"isAdmin"`
	OUICount            int             `json:"ouiCount"`
	OUISource           string          `json:"ouiSource"`
	OUICachePath        string          `json:"ouiCachePath"`
	OUIDatabaseLocation string          `json:"ouiDatabaseLocation"`
	ComputerName        string          `json:"computerName"`
	DesktopRuntime      bool            `json:"desktopRuntime"`
}

type OUILookupDetail struct {
	Vendor       string
	BlockType    string // "MA-S", "MA-M", "MA-L", "LAA", "LAA-VM", "PRIVATE", "UNKNOWN"
	Prefix       string
	IsRandomized bool
}

// OUIProvider defines the interface for manufacturer lookup
type OUIProvider interface {
	Lookup(mac string) string
	LookupDetailed(mac string) OUILookupDetail
	EntryCount() int
}

// MapOUIProvider implements OUIProvider using an in-memory map
type MapOUIProvider struct {
	data map[string]string
}

func formatOUIPrefixHex(hexPrefix string) string {
	var parts []string
	for i := 0; i < len(hexPrefix); i += 2 {
		end := i + 2
		if end > len(hexPrefix) {
			end = len(hexPrefix)
		}
		parts = append(parts, hexPrefix[i:end])
	}
	return strings.Join(parts, ":")
}

func detectVirtualLAAMac(cleanMac string) (string, bool) {
	if len(cleanMac) < 6 {
		return "", false
	}
	p6 := cleanMac[:6]
	p4 := cleanMac[:4]
	switch {
	case p6 == "525400":
		return "QEMU / KVM Virtual NIC", true
	case p6 == "0242AC" || p4 == "0242":
		return "Docker Container Bridge", true
	case p6 == "0A0027":
		return "Oracle VirtualBox Host-Only", true
	}
	return "", false
}

func (p *MapOUIProvider) LookupDetailed(mac string) OUILookupDetail {
	if mac == "" || mac == "Unknown" {
		return OUILookupDetail{Vendor: "Unknown", BlockType: "UNKNOWN"}
	}

	cleanMac := strings.ToUpper(strings.ReplaceAll(strings.ReplaceAll(strings.ReplaceAll(mac, ":", ""), "-", ""), ".", ""))
	if len(cleanMac) < 6 {
		return OUILookupDetail{Vendor: "Unknown Vendor", BlockType: "UNKNOWN"}
	}

	// Check IEEE 802 Locally Administered Address (LAA) bit (bit 1 of first octet, non-multicast)
	if firstByte, err := strconv.ParseUint(cleanMac[:2], 16, 8); err == nil {
		isMulticast := (firstByte & 0x01) != 0
		isLAA := (firstByte&0x02) != 0 && !isMulticast
		if isLAA {
			if vmVendor, isVM := detectVirtualLAAMac(cleanMac); isVM {
				return OUILookupDetail{
					Vendor:       vmVendor,
					BlockType:    "LAA-VM",
					Prefix:       formatOUIPrefixHex(cleanMac[:6]),
					IsRandomized: false,
				}
			}
			return OUILookupDetail{
				Vendor:       "Randomized MAC (LAA)",
				BlockType:    "LAA",
				Prefix:       formatOUIPrefixHex(cleanMac[:6]),
				IsRandomized: true,
			}
		}
	}

	// Support IEEE standard assignment lengths in descending specificity:
	// MA-S: 36 bits (9 hex digits), MA-M: 28 bits (7 hex digits), MA-L: 24 bits (6 hex digits)
	lengths := []int{12, 9, 8, 7, 6}
	for _, l := range lengths {
		if len(cleanMac) >= l {
			prefix := cleanMac[:l]
			if vendor, ok := p.data[prefix]; ok && vendor != "" {
				blockType := "MA-L"
				if l >= 9 {
					blockType = "MA-S"
				} else if l >= 7 {
					blockType = "MA-M"
				}
				lowerV := strings.ToLower(vendor)
				if lowerV == "private" || strings.Contains(lowerV, "ieee registration authority") {
					blockType = "PRIVATE"
				}
				return OUILookupDetail{
					Vendor:       vendor,
					BlockType:    blockType,
					Prefix:       formatOUIPrefixHex(prefix),
					IsRandomized: false,
				}
			}
		}
	}

	return OUILookupDetail{
		Vendor:    "Unknown Vendor",
		BlockType: "UNKNOWN",
		Prefix:    formatOUIPrefixHex(cleanMac[:6]),
	}
}

func (p *MapOUIProvider) Lookup(mac string) string {
	return p.LookupDetailed(mac).Vendor
}

func (p *MapOUIProvider) EntryCount() int {
	return len(p.data)
}

var (
	currentOUIProvider   OUIProvider
	currentOUISource     string
	ouiMutex             sync.RWMutex
	ouiFileMutex         sync.Mutex
	aliasesMutex           sync.RWMutex
	categoryOverridesMutex sync.RWMutex
	lastHeartbeat        = time.Now()
	heartbeatMutex       sync.Mutex
	tempDir              string
	emergencyMode        bool
	emergencyModeMutex   sync.Mutex
	closeToTrayEnabled   = true
	closeToTrayMutex     sync.RWMutex
	windowConnected      = true
	windowConnectedMutex sync.Mutex
)

func selectDeepBannerString(b *DeepBannerInfo) string {
	if b == nil {
		return ""
	}
	if b.ServerHeader != "" {
		return b.ServerHeader
	}
	if b.SshBanner != "" {
		return b.SshBanner
	}
	if b.RtspServer != "" {
		return b.RtspServer
	}
	if b.HtmlTitle != "" {
		return b.HtmlTitle
	}
	return ""
}

func getOUICachePath() string {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return "master_oui.txt"
	}
	configDir := filepath.Join(homeDir, ".grid_ip_scanner")
	os.MkdirAll(configDir, 0755)
	return filepath.Join(configDir, "master_oui.txt")
}

func parseOUIData(data string, m map[string]string) {
	// Normalize line endings to handle \r\n (Windows) and \r (Mac)
	data = strings.ReplaceAll(data, "\r\n", "\n")
	data = strings.ReplaceAll(data, "\r", "\n")
	lines := strings.Split(data, "\n")
	lastHex6 := ""

	for _, line := range lines {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "#") || line == "" {
			continue
		}

		// 1a. Try IEEE standard (hex) format: "00-22-72   (hex)		American Micro-Fuel Device Corp."
		if strings.Contains(line, "(hex)") {
			parts := strings.SplitN(line, "(hex)", 2)
			if len(parts) == 2 {
				macPrefix := strings.ToUpper(strings.TrimSpace(parts[0]))
				macPrefix = strings.ReplaceAll(strings.ReplaceAll(macPrefix, "-", ""), ":", "")
				if len(macPrefix) >= 6 {
					lastHex6 = macPrefix[:6]
					vendor := strings.TrimSpace(parts[1])
					lowerV := strings.ToLower(vendor)
					if vendor != "" && lowerV != "ieee registration authority" && lowerV != "ieee registration authority." {
						m[lastHex6] = vendor
					}
				}
			}
			continue
		}

		// 1b. Try IEEE MA-M / MA-S / IAB sub-range line: "100000-1FFFFF   (base 16)		Vendor Name"
		if strings.Contains(line, "(base 16)") && len(lastHex6) == 6 {
			parts := strings.SplitN(line, "(base 16)", 2)
			if len(parts) == 2 {
				rangePart := strings.ToUpper(strings.TrimSpace(parts[0]))
				vendor := strings.TrimSpace(parts[1])
				lowerV := strings.ToLower(vendor)
				if vendor != "" && lowerV != "ieee registration authority" && lowerV != "ieee registration authority." {
					bounds := strings.SplitN(rangePart, "-", 2)
					if len(bounds) == 2 {
						startHex := strings.TrimSpace(bounds[0])
						endHex := strings.TrimSpace(bounds[1])
						if len(startHex) >= 6 && len(endHex) >= 6 {
							// MA-M allocates 28-bit blocks (X00000-XFFFFF -> 1 range nibble);
							// MA-S & IAB allocate 36-bit blocks (XYZ000-XYZFFF -> 3 range nibbles).
							nibbleLen := 3
							if strings.HasSuffix(endHex, "FFFFF") && strings.HasSuffix(startHex, "00000") {
								nibbleLen = 1
							}
							m[lastHex6+startHex[:nibbleLen]] = vendor
						}
					}
				}
			}
			continue
		}

		// 2. Try tab-separated format (Wireshark manuf: MAC\tShortName\tFullName or standard: MAC\tFullName)
		parts := strings.Split(line, "\t")
		if len(parts) >= 2 {
			rawPrefix := strings.ToUpper(strings.TrimSpace(parts[0]))
			rawPrefix = strings.Trim(rawPrefix, "\"")
			vendor := strings.TrimSpace(parts[len(parts)-1])
			if len(parts) >= 3 && vendor == "" {
				vendor = strings.TrimSpace(parts[1])
			}
			vendor = strings.Trim(vendor, "\"")

			maskLen := 0
			if strings.Contains(rawPrefix, "/") {
				subParts := strings.SplitN(rawPrefix, "/", 2)
				rawPrefix = subParts[0]
				if len(subParts) == 2 {
					if bits, err := strconv.Atoi(subParts[1]); err == nil && bits > 0 {
						maskLen = bits / 4 // 28 bits -> 7 hex chars, 36 bits -> 9 hex chars
					}
				}
			}

			cleanPrefix := strings.ReplaceAll(strings.ReplaceAll(rawPrefix, "-", ""), ":", "")

			validHex := true
			for _, c := range cleanPrefix {
				if !((c >= '0' && c <= '9') || (c >= 'A' && c <= 'F')) {
					validHex = false
					break
				}
			}

			if validHex && vendor != "" {
				if maskLen > 0 && len(cleanPrefix) >= maskLen {
					m[cleanPrefix[:maskLen]] = vendor
				} else if len(cleanPrefix) >= 6 {
					m[cleanPrefix[:6]] = vendor
				}
				continue
			}
		}

		// 3. Fallback: try splitting by comma (CSV)
		csvParts := strings.SplitN(line, ",", 2)
		if len(csvParts) == 2 {
			rawPrefix := strings.ToUpper(strings.TrimSpace(csvParts[0]))
			rawPrefix = strings.Trim(rawPrefix, "\"")
			vendor := strings.TrimSpace(csvParts[1])
			vendor = strings.Trim(vendor, "\"")
			cleanPrefix := strings.ReplaceAll(strings.ReplaceAll(rawPrefix, "-", ""), ":", "")
			if len(cleanPrefix) >= 6 && vendor != "" {
				m[cleanPrefix[:6]] = vendor
				continue
			}
		}
	}
}

func initOUIProvider() {
	m := make(map[string]string)

	data := ouiData
	cachePath := getOUICachePath()

	var newSource string
	if cachedData, err := os.ReadFile(cachePath); err == nil && len(cachedData) > 0 {
		data = string(cachedData)
		newSource = "Local Cache (" + cachePath + ")"
		fmt.Println("Loaded OUI data from local cache")
	} else {
		newSource = "Master OUI Database (master_oui.txt)"
		fmt.Println("Loaded OUI data from master OUI database")
	}

	if data != "" {
		parseOUIData(data, m)
	} else {
		fmt.Println("DEBUG: data is empty!")
	}

	// If we loaded from cache but got very few records (e.g., invalid file/HTML error page), fallback to embedded
	if len(m) < 1000 && newSource != "Master OUI Database (master_oui.txt)" {
		fmt.Printf("Warning: Local cache yielded only %d records. Falling back to embedded master data.\n", len(m))
		data = ouiData
		newSource = "Master OUI Database (master_oui.txt)"

		// Clear the invalid map
		m = make(map[string]string)
		if data != "" {
			parseOUIData(data, m)
		}
	}

	ouiMutex.Lock()
	currentOUIProvider = &MapOUIProvider{data: m}
	currentOUISource = newSource
	ouiMutex.Unlock()

	fmt.Printf("Initialized OUI Provider with %d entries\n", len(m))
}

func extractPortFromAppURL(rawURL string) string {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return defaultPort
	}
	if parsed, err := url.Parse(trimmed); err == nil && parsed.Port() != "" {
		return parsed.Port()
	}
	if strings.Contains(trimmed, ":") {
		parts := strings.Split(strings.TrimRight(trimmed, "/"), ":")
		candidate := strings.TrimSpace(parts[len(parts)-1])
		if candidate != "" {
			return candidate
		}
	}
	return defaultPort
}

func resolveBrowserProfileSubdir(baseDir string, subdir string) string {
	base := strings.TrimSpace(baseDir)
	if base == "" {
		return ""
	}
	cleanSubdir := strings.TrimSpace(subdir)
	if cleanSubdir == "" {
		cleanSubdir = "EdgeProfile"
	}
	// Preserve backward compatibility if a caller passes ...\EdgeProfile directly.
	if strings.EqualFold(filepath.Base(base), "EdgeProfile") {
		base = filepath.Dir(base)
	}
	return filepath.Join(base, cleanSubdir)
}

func buildChromiumAppModeArgs(targetURL string, browserProfileDir string) []string {
	args := []string{
		"--app=" + targetURL,
		"--new-window",
		"--no-first-run",
		"--no-default-browser-check",
		"--disable-session-crashed-bubble",
		"--disable-features=Translate",
		"--disable-translate",
		"--lang=ko",
	}
	if strings.TrimSpace(browserProfileDir) != "" {
		args = append(args, "--user-data-dir="+browserProfileDir)
	}
	return args
}

func buildChromiumShellExecuteParams(targetURL string, browserProfileDir string) string {
	params := fmt.Sprintf(
		"--app=\"%s\" --new-window --no-first-run --no-default-browser-check --disable-session-crashed-bubble --disable-features=Translate --disable-translate --lang=ko",
		targetURL,
	)
	if strings.TrimSpace(browserProfileDir) != "" {
		params += fmt.Sprintf(" --user-data-dir=\"%s\"", browserProfileDir)
	}
	return params
}

func scoreAppWindowCandidate(title string, className string, visible bool, width int32, height int32, windowConn bool) int {
	trimmedTitle := strings.TrimSpace(title)
	if trimmedTitle == "" {
		return 0
	}
	classLower := strings.ToLower(strings.TrimSpace(className))
	switch classLower {
	case "gridipscanner2_trayclass", "cabinetwclass", "explorewclass", "consolewindowclass", "cascadia_hosting_window_class", "notepad", "shell_traywnd", "tooltips_class32":
		return 0
	}

	// Detached Topology Window must never be confused with the Main Window during tray restore.
	lowerTitle := strings.ToLower(trimmedTitle)
	if strings.Contains(trimmedTitle, "토폴로지 맵") || strings.Contains(lowerTitle, "topology map") {
		return 0
	}

	isExact := trimmedTitle == "Grid IP Scanner2" ||
		trimmedTitle == "GRID IP 스캐너2" ||
		trimmedTitle == "Grid IP Scanner"
	isContains := strings.Contains(trimmedTitle, "Grid IP Scanner2") ||
		strings.Contains(trimmedTitle, "GRID IP 스캐너2")
	if !isExact && !isContains {
		return 0
	}

	isChromiumWidget := strings.HasPrefix(classLower, "chrome_widgetwin_")
	hasWindowArea := width >= 200 && height >= 150

	if visible && isChromiumWidget && isExact {
		return 100
	}
	if !visible && classLower == "chrome_widgetwin_1" && isExact && hasWindowArea {
		return 85
	}
	if visible && !isChromiumWidget && isExact {
		return 70
	}
	if visible && isChromiumWidget && isContains && windowConn {
		return 50
	}
	if !visible && classLower == "chrome_widgetwin_1" && isContains && hasWindowArea && windowConn {
		return 35
	}
	return 0
}

func scoreTopologyWindowCandidate(title string, className string, visible bool, width int32, height int32) int {
	trimmedTitle := strings.TrimSpace(title)
	if trimmedTitle == "" {
		return 0
	}
	classLower := strings.ToLower(strings.TrimSpace(className))
	if !strings.HasPrefix(classLower, "chrome_widgetwin_") {
		return 0
	}
	if width < 200 || height < 150 {
		return 0
	}

	lowerTitle := strings.ToLower(trimmedTitle)
	hasBrand := strings.Contains(lowerTitle, "grid ip scanner") || strings.Contains(trimmedTitle, "GRID IP 스캐너")
	hasTopology := strings.Contains(trimmedTitle, "토폴로지 맵") || strings.Contains(lowerTitle, "topology map")
	if !hasBrand || !hasTopology {
		return 0
	}

	isExact := trimmedTitle == "Grid IP Scanner2 - 토폴로지 맵" || trimmedTitle == "Grid IP Scanner2 - Topology Map"
	if visible && isExact {
		return 100
	}
	if visible {
		return 80
	}
	if isExact {
		return 60
	}
	return 40
}

func openAppWindow(targetURL string) {
	port := extractPortFromAppURL(targetURL)

	// For Windows, use a persistent base directory in AppData so each Chromium engine keeps an isolated App-Mode profile.
	// For other OS, use temporary directories.
	var profileBaseDir string
	if runtime.GOOS == "windows" {
		localAppData := os.Getenv("LOCALAPPDATA")
		if localAppData != "" {
			profileBaseDir = filepath.Join(localAppData, "GridScanner2App")
			_ = os.MkdirAll(profileBaseDir, 0755)
		}
	}

	if profileBaseDir == "" {
		var err error
		tempDir, err = os.MkdirTemp("", "grid_scanner_*")
		if err != nil {
			fmt.Printf("Failed to create temp dir: %v\n", err)
			tempDir = ""
		}
		profileBaseDir = tempDir
	}

	// 1~4단계: 스마트 적응형 앱 창 파이프라인 (Edge -> Chrome -> Whale -> Brave -> Vivaldi -> System Default)
	if launchBrowserWithFallback(targetURL, profileBaseDir) {
		fmt.Println("UI window successfully launched via adaptive pipeline.")
		return
	}

	// For Android or headless daemon mode, remain running and await client connections
	if runtime.GOOS != "windows" {
		fmt.Printf("Engine running in mobile/headless mode on port %s. Listening for connections...\n", port)
		return
	}

	// 5단계: 브라우저 실행이 모두 차단되었거나 실패한 경우, Windows 네이티브 안내창 및 긴급 스캔 모드 가동
	fmt.Println("All automated browser launches failed. Activating native emergency dialog...")
	emergencyModeMutex.Lock()
	emergencyMode = true
	emergencyModeMutex.Unlock()

	// 로컬 IP 계산
	localIP := "localhost"
	interfaces := getAllInterfaces()
	if len(interfaces) > 0 {
		localIP = interfaces[0].IP
	}

	dialogMsg := fmt.Sprintf(
		"웹 브라우저 자동 실행이 차단되었거나 호환 브라우저가 없는 환경입니다.\n\n"+
			"• 로컬 접속 주소: http://localhost:%s\n"+
			"• 원격/모바일 접속: http://%s:%s\n\n"+
			"[예(Y)]   : 지금 즉시 '네트워크 긴급 스캔'을 실행하고 메모장 보고서를 생성합니다.\n"+
			"[아니오(N)]: 웹 접속 주소를 클립보드에 복사하고 브라우저 접속을 대기합니다.\n"+
			"[취소]    : 프로그램을 종료합니다.",
		port, localIP, port,
	)

	choice := showNativeMessageBox("Grid IP Scanner2 - 실행 안내", dialogMsg, MB_YESNOCANCEL|MB_ICONINFORMATION)

	switch choice {
	case IDYES:
		// 즉시 긴급 스캔 실행
		showNativeMessageBox("Grid IP Scanner2", "네트워크 긴급 스캔을 시작합니다.\n잠시만 기다려주세요 (약 2~3초 소요)...", MB_OK|MB_ICONINFORMATION)
		runEmergencyScanAndReport(port)
	case IDNO:
		// 클립보드에 주소 복사 및 대기
		copyToClipboard(fmt.Sprintf("http://localhost:%s", port))
		showNativeMessageBox("주소 복사 완료", fmt.Sprintf("접속 주소(http://localhost:%s)가 클립보드에 복사되었습니다.\n\n원하시는 웹 브라우저를 열고 주소창에 붙여넣기(Ctrl+V)하여 접속해 주세요.", port), MB_OK|MB_ICONINFORMATION)
	case IDCANCEL:
		cleanupAndExit()
	default:
		cleanupAndExit()
	}
}

// runEmergencyScanAndReport runs a zero-browser fast network scan and generates a text report for Notepad
func runEmergencyScanAndReport(port string) {
	interfaces := getAllInterfaces()
	var targetSubnet string
	var myIP string
	if len(interfaces) > 0 {
		targetSubnet = interfaces[0].Subnet
		myIP = interfaces[0].IP
	} else {
		targetSubnet = "192.168.0"
		myIP = "192.168.0.1"
	}

	fmt.Printf("Starting Emergency Scan on subnet: %s.0/24...\n", targetSubnet)

	type HostItem struct {
		IP       string
		Alive    bool
		MAC      string
		Vendor   string
		Hostname string
		IsGW     bool
		IsSelf   bool
	}

	var results []HostItem
	var mu sync.Mutex
	var wg sync.WaitGroup

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// 1~254 병렬 고속 스캔 (64개 워커 풀)
	jobs := make(chan int, 254)
	for w := 0; w < 64; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range jobs {
				ip := fmt.Sprintf("%s.%d", targetSubnet, i)
				alive := isAlivePing(ctx, ip)
				mac := ""
				vendor := ""
				hostname := ""

				if alive {
					mac = getMacFromArp(ctx, ip)
					if mac != "" && mac != "Unknown" {
						ouiMutex.RLock()
						if currentOUIProvider != nil {
							vendor = currentOUIProvider.Lookup(mac)
						}
						ouiMutex.RUnlock()
					}
					hostname = getHostname(ctx, ip)

					mu.Lock()
					results = append(results, HostItem{
						IP:       ip,
						Alive:    alive,
						MAC:      mac,
						Vendor:   vendor,
						Hostname: hostname,
						IsGW:     i == 1 || i == 254,
						IsSelf:   ip == myIP,
					})
					mu.Unlock()
				}
			}
		}()
	}

	for i := 1; i <= 254; i++ {
		jobs <- i
	}
	close(jobs)
	wg.Wait()

	// IP 번호순 정렬
	sort.Slice(results, func(i, j int) bool {
		var octA, octB int
		partsA := strings.Split(results[i].IP, ".")
		partsB := strings.Split(results[j].IP, ".")
		if len(partsA) == 4 {
			octA, _ = strconv.Atoi(partsA[3])
		}
		if len(partsB) == 4 {
			octB, _ = strconv.Atoi(partsB[3])
		}
		return octA < octB
	})

	// 텍스트 보고서 작성
	var report strings.Builder
	scanTime := time.Now().Format("2006-01-02 15:04:05")
	report.WriteString("================================================================================\n")
	report.WriteString("            Grid IP Scanner2 - 네트워크 긴급 분석 보고서 (Emergency Scan)        \n")
	report.WriteString("================================================================================\n")
	report.WriteString(fmt.Sprintf(" 스캔 일시   : %s\n", scanTime))
	report.WriteString(fmt.Sprintf(" 분석 서브넷 : %s.0/24\n", targetSubnet))
	report.WriteString(fmt.Sprintf(" 로컬 PC IP  : %s\n", myIP))
	report.WriteString(fmt.Sprintf(" 감지된 기기 : 총 %d대 온라인 활성\n", len(results)))
	report.WriteString("================================================================================\n\n")

	report.WriteString(fmt.Sprintf("%-17s %-19s %-25s %-30s\n", "[IP 주소]", "[MAC 주소]", "[호스트명]", "[하드웨어 제조사 / 구분]"))
	report.WriteString(strings.Repeat("-", 95) + "\n")

	var summaryLines []string
	count := 0

	for _, item := range results {
		tag := ""
		if item.IsSelf {
			tag = "[본 컴퓨터] "
		} else if item.IsGW {
			tag = "[게이트웨이/공유기] "
		}

		macStr := item.MAC
		if macStr == "" || macStr == "Unknown" {
			macStr = "-"
		}
		hostStr := item.Hostname
		if hostStr == "" {
			hostStr = "-"
		}
		vendorStr := tag + item.Vendor
		if vendorStr == "" || vendorStr == tag {
			vendorStr = tag + "알 수 없음"
		}

		report.WriteString(fmt.Sprintf("%-17s %-19s %-25s %-30s\n", item.IP, macStr, hostStr, vendorStr))

		if count < 8 {
			summaryLines = append(summaryLines, fmt.Sprintf("• %s : %s (%s)", item.IP, vendorStr, hostStr))
			count++
		}
	}

	report.WriteString("\n" + strings.Repeat("=", 95) + "\n")
	report.WriteString(" * Grid IP Scanner2 Powered by AhBiYout\n")
	report.WriteString("================================================================================\n")

	// 바탕화면 또는 작업 디렉토리에 파일 저장
	desktop := getDesktopPath()
	reportPath := filepath.Join(desktop, "Grid_IP_Scan_Result.txt")
	err := os.WriteFile(reportPath, []byte(report.String()), 0644)
	if err != nil {
		reportPath = "Grid_IP_Scan_Result.txt"
		_ = os.WriteFile(reportPath, []byte(report.String()), 0644)
	}

	showTrayBalloonNotification(
		"긴급 IP 스캔 완료",
		fmt.Sprintf("서브넷 %s.0/24 분석 완료! 총 %d대 감지. 바탕화면에 보고서가 생성되었습니다.", targetSubnet, len(results)),
	)

	summaryText := strings.Join(summaryLines, "\n")
	if len(results) > 8 {
		summaryText += fmt.Sprintf("\n... 외 %d대 추가 감지됨", len(results)-8)
	}

	resultDialogMsg := fmt.Sprintf(
		"네트워크 긴급 스캔이 완료되었습니다!\n\n"+
			"• 대상 서브넷: %s.0/24\n"+
			"• 감지된 온라인 장비: 총 %d대\n\n"+
			"[주요 감지 기기 목록]\n%s\n\n"+
			"상세 전체 분석 보고서가 생성되었습니다:\n📁 %s\n\n"+
			"메모장으로 지금 열어 확인하시겠습니까?",
		targetSubnet, len(results), summaryText, reportPath,
	)

	userChoice := showNativeMessageBox("스캔 완료 - Grid IP Scanner2", resultDialogMsg, MB_YESNO|MB_ICONINFORMATION)
	if userChoice == IDYES {
		openWithNotepad(reportPath)
	}
}

func cleanupTempDir() {
	if tempDir != "" {
		fmt.Printf("Cleaning up temp directory: %s\n", tempDir)
		os.RemoveAll(tempDir)
	}
	fmt.Println("Grid IP Scanner2 Engine Exiting...")
}

func cleanupAndExit() {
	shutdownNativeTray()
	cleanupTempDir()
	os.Exit(0)
}

func truncateUTF8(s string, maxRunes int) string {
	if maxRunes <= 0 {
		return ""
	}
	runes := []rune(s)
	if len(runes) <= maxRunes {
		return s
	}
	if maxRunes <= 3 {
		return string(runes[:maxRunes])
	}
	return string(runes[:maxRunes-3]) + "..."
}

func isAlivePing(ctx context.Context, ip string) bool {
	var cmd *exec.Cmd
	if runtime.GOOS == "windows" {
		cmd = newPlatformSystemCmd(ctx, "ping.exe", "-n", "1", "-w", "2000", ip)
		hideWindow(cmd)
	} else {
		cmd = exec.CommandContext(ctx, "ping", "-c", "1", "-W", "2", ip)
	}
	err := cmd.Run()
	return err == nil
}

func getMacFromArp(ctx context.Context, ip string) string {
	return GlobalEngine.GetMACWithContext(ctx, ip)
}

func getWebTitle(ctx context.Context, ip string) string {
	parsedIP := net.ParseIP(strings.TrimSpace(ip))
	if parsedIP == nil || parsedIP.To4() == nil {
		return ""
	}
	targetIP := parsedIP.To4().String()

	tr := &http.Transport{
		DialContext: (&net.Dialer{
			Timeout: 1000 * time.Millisecond,
		}).DialContext,
	}
	defer tr.CloseIdleConnections()

	client := http.Client{
		Transport: tr,
		Timeout:   1200 * time.Millisecond,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}

	req, err := http.NewRequestWithContext(ctx, "GET", "http://"+targetIP, nil)
	if err != nil {
		return ""
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")

	resp, err := client.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 16384))
	if err != nil {
		return ""
	}

	matches := reHTMLTitle.FindStringSubmatch(string(body))
	if len(matches) > 1 {
		title := strings.TrimSpace(matches[1])
		title = strings.ReplaceAll(title, "\n", " ")
		title = strings.ReplaceAll(title, "\r", "")
		title = strings.Join(strings.Fields(title), " ")
		return truncateUTF8(title, 50)
	}
	return ""
}

func getHostname(ctx context.Context, ip string) string {
	// 1. Try standard DNS lookup (Go native)
	resolver := &net.Resolver{}
	names, err := resolver.LookupAddr(ctx, ip)
	if err == nil && len(names) > 0 {
		return strings.TrimSuffix(names[0], ".")
	}

	// 2. Windows-specific nbtstat (much faster than powershell)
	if runtime.GOOS == "windows" {
		cmd := newPlatformSystemCmd(ctx, "nbtstat.exe", "-A", ip)
		hideWindow(cmd)
		out, err := cmd.Output()
		if err == nil {
			decodedOut := decodeANSI(out)
			lines := strings.Split(decodedOut, "\n")
			for _, line := range lines {
				if strings.Contains(line, "<00>") && (strings.Contains(line, "UNIQUE") || strings.Contains(line, "고유") || strings.Contains(strings.ToLower(line), "unique")) {
					parts := strings.Fields(line)
					if len(parts) > 0 {
						name := parts[0]
						if name != "Name" && name != "이름" && !strings.Contains(name, "---") {
							return name
						}
					}
				}
			}
		}
	}

	return ""
}

func getAllInterfaces() []InterfaceInfo {
	results := make([]InterfaceInfo, 0)
	ifaces, err := net.Interfaces()
	if err != nil {
		return results
	}

	defaultIP, _ := getLocalIP()

	for _, iface := range ifaces {
		var flagList []string
		if iface.Flags&net.FlagUp != 0 {
			flagList = append(flagList, "UP")
		} else {
			flagList = append(flagList, "DOWN")
		}
		if iface.Flags&net.FlagBroadcast != 0 {
			flagList = append(flagList, "BROADCAST")
		}
		if iface.Flags&net.FlagLoopback != 0 {
			flagList = append(flagList, "LOOPBACK")
		}
		if iface.Flags&net.FlagPointToPoint != 0 {
			flagList = append(flagList, "POINTTOPOINT")
		}
		if iface.Flags&net.FlagMulticast != 0 {
			flagList = append(flagList, "MULTICAST")
		}

		status := "down"
		if iface.Flags&net.FlagUp != 0 {
			status = "up"
		}

		// Detect interface type
		lowerName := strings.ToLower(iface.Name)
		ifType := "other"
		if iface.Flags&net.FlagLoopback != 0 || strings.Contains(lowerName, "loopback") || strings.Contains(lowerName, "lo") {
			ifType = "loopback"
		} else if strings.Contains(lowerName, "tun") || strings.Contains(lowerName, "tap") || strings.Contains(lowerName, "vpn") || strings.Contains(lowerName, "wireguard") || strings.Contains(lowerName, "tailscale") || strings.Contains(lowerName, "nord") || strings.Contains(lowerName, "zerotier") {
			ifType = "vpn"
		} else if strings.Contains(lowerName, "veth") || strings.Contains(lowerName, "docker") || strings.Contains(lowerName, "br-") || strings.Contains(lowerName, "vmnet") || strings.Contains(lowerName, "virtual") || strings.Contains(lowerName, "hyper-v") || strings.Contains(lowerName, "wsl") || strings.Contains(lowerName, "vbox") || strings.Contains(lowerName, "bridge") {
			ifType = "virtual"
		} else if strings.Contains(lowerName, "eth") || strings.Contains(lowerName, "en") || strings.Contains(lowerName, "wlan") || strings.Contains(lowerName, "wi-fi") || strings.Contains(lowerName, "wifi") || strings.Contains(lowerName, "wl") || strings.Contains(lowerName, "lan") || strings.Contains(lowerName, "이더넷") || strings.Contains(lowerName, "무선") || strings.Contains(lowerName, "local area") {
			ifType = "physical"
		} else {
			if len(iface.HardwareAddr) > 0 {
				ifType = "physical"
			}
		}

		mac := iface.HardwareAddr.String()

		addrs, _ := iface.Addrs()
		var ipv4List []string
		var cidrList []string
		var ipv6List []string

		for _, addr := range addrs {
			if ipnet, ok := addr.(*net.IPNet); ok {
				if ipnet.IP.To4() != nil {
					ipv4List = append(ipv4List, ipnet.IP.String())
					cidrList = append(cidrList, ipnet.String())
				} else if ipnet.IP.To16() != nil && !ipnet.IP.IsLoopback() {
					ipv6List = append(ipv6List, ipnet.IP.String())
				}
			}
		}

		primaryIPv6 := ""
		if len(ipv6List) > 0 {
			primaryIPv6 = ipv6List[0]
		}

		if len(ipv4List) > 0 {
			for i, ipv4 := range ipv4List {
				parts := strings.Split(ipv4, ".")
				subnet := ""
				if len(parts) == 4 {
					subnet = strings.Join(parts[:3], ".")
				}
				cidr := ""
				if i < len(cidrList) {
					cidr = cidrList[i]
				}
				isDef := (ipv4 == defaultIP)
				results = append(results, InterfaceInfo{
					Name:      iface.Name,
					IP:        ipv4,
					IPv6:      primaryIPv6,
					Subnet:    subnet,
					CIDR:      cidr,
					MAC:       mac,
					Status:    status,
					Type:      ifType,
					MTU:       iface.MTU,
					Flags:     flagList,
					IsDefault: isDef,
				})
			}
		} else {
			// Interface without IPv4 (e.g. disconnected cable, IPv6 only, or disabled)
			results = append(results, InterfaceInfo{
				Name:      iface.Name,
				IP:        "",
				IPv6:      primaryIPv6,
				Subnet:    "",
				CIDR:      "",
				MAC:       mac,
				Status:    status,
				Type:      ifType,
				MTU:       iface.MTU,
				Flags:     flagList,
				IsDefault: false,
			})
		}
	}

	if defaultIP != "" && defaultIP != "127.0.0.1" {
		foundDefault := false
		for i, res := range results {
			if res.IP == defaultIP {
				results[i].IsDefault = true
				foundDefault = true
				break
			}
		}
		if !foundDefault {
			parts := strings.Split(defaultIP, ".")
			subnet := ""
			if len(parts) == 4 {
				subnet = strings.Join(parts[:3], ".")
			}
			results = append([]InterfaceInfo{{
				Name:      "Wi-Fi 무선 어댑터 (wlan0)",
				IP:        defaultIP,
				Subnet:    subnet,
				CIDR:      defaultIP + "/24",
				Status:    "up",
				Type:      "physical",
				MTU:       1500,
				Flags:     []string{"UP", "BROADCAST", "MULTICAST"},
				IsDefault: true,
			}}, results...)
		}
	}

	return results
}

var (
	localIPCacheMu      sync.RWMutex
	localIPCacheIP      string
	localIPCacheSub     string
	localIPCacheExpires time.Time
)

const localIPCacheTTL = 5 * time.Second

func getLocalIP() (string, string) {
	now := time.Now()
	localIPCacheMu.RLock()
	if localIPCacheIP != "" && now.Before(localIPCacheExpires) {
		ip, sub := localIPCacheIP, localIPCacheSub
		localIPCacheMu.RUnlock()
		return ip, sub
	}
	localIPCacheMu.RUnlock()

	fullIP, sub := computeLocalIP()

	localIPCacheMu.Lock()
	localIPCacheIP = fullIP
	localIPCacheSub = sub
	localIPCacheExpires = time.Now().Add(localIPCacheTTL)
	localIPCacheMu.Unlock()

	return fullIP, sub
}

func computeLocalIP() (string, string) {
	// Pass 0: Try UDP route socket resolution (Works reliably on Android / Linux / Windows / macOS)
	conn, err := net.Dial("udp", "8.8.8.8:80")
	if err == nil {
		defer conn.Close()
		if localAddr, ok := conn.LocalAddr().(*net.UDPAddr); ok && localAddr.IP != nil {
			if ip4 := localAddr.IP.To4(); ip4 != nil && !ip4.IsLoopback() && !ip4.IsLinkLocalUnicast() {
				fullIP := ip4.String()
				parts := strings.Split(fullIP, ".")
				if len(parts) == 4 {
					return fullIP, strings.Join(parts[:3], ".")
				}
			}
		}
	}

	// Fallback UDP dial to local broadcast
	conn2, err2 := net.Dial("udp", "255.255.255.255:80")
	if err2 == nil {
		defer conn2.Close()
		if localAddr, ok := conn2.LocalAddr().(*net.UDPAddr); ok && localAddr.IP != nil {
			if ip4 := localAddr.IP.To4(); ip4 != nil && !ip4.IsLoopback() && !ip4.IsLinkLocalUnicast() {
				fullIP := ip4.String()
				parts := strings.Split(fullIP, ".")
				if len(parts) == 4 {
					return fullIP, strings.Join(parts[:3], ".")
				}
			}
		}
	}

	ifaces, err := net.Interfaces()
	if err == nil {
		// Pass 1: Specifically check active Wi-Fi interfaces (wlan, wifi, wl) and Ethernet (eth, en, lan)
		for _, iface := range ifaces {
			if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
				continue
			}
			lowerName := strings.ToLower(iface.Name)
			isWifiOrEth := strings.Contains(lowerName, "wlan") || strings.Contains(lowerName, "wifi") ||
				strings.Contains(lowerName, "wl") || strings.Contains(lowerName, "eth") ||
				strings.Contains(lowerName, "en") || strings.Contains(lowerName, "lan") ||
				strings.Contains(lowerName, "무선") || strings.Contains(lowerName, "이더넷")

			if isWifiOrEth {
				addrs, err := iface.Addrs()
				if err != nil {
					continue
				}
				for _, addr := range addrs {
					if ipnet, ok := addr.(*net.IPNet); ok && !ipnet.IP.IsLoopback() && !ipnet.IP.IsLinkLocalUnicast() {
						if ip4 := ipnet.IP.To4(); ip4 != nil {
							fullIP := ip4.String()
							parts := strings.Split(fullIP, ".")
							if len(parts) == 4 {
								return fullIP, strings.Join(parts[:3], ".")
							}
						}
					}
				}
			}
		}

		// Pass 2: Any physical non-virtual, non-cellular interface
		for _, iface := range ifaces {
			if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
				continue
			}
			lowerName := strings.ToLower(iface.Name)
			isVirtualOrVpn := strings.Contains(lowerName, "tun") || strings.Contains(lowerName, "tap") ||
				strings.Contains(lowerName, "vpn") || strings.Contains(lowerName, "wireguard") ||
				strings.Contains(lowerName, "tailscale") || strings.Contains(lowerName, "docker") ||
				strings.Contains(lowerName, "veth") || strings.Contains(lowerName, "vmnet") ||
				strings.Contains(lowerName, "virtual") || strings.Contains(lowerName, "hyper-v") ||
				strings.Contains(lowerName, "wsl") || strings.Contains(lowerName, "vbox") ||
				strings.Contains(lowerName, "bridge") || strings.Contains(lowerName, "loopback") ||
				strings.Contains(lowerName, "dummy") || strings.Contains(lowerName, "rmnet")
			if isVirtualOrVpn {
				continue
			}
			addrs, err := iface.Addrs()
			if err != nil {
				continue
			}
			for _, addr := range addrs {
				if ipnet, ok := addr.(*net.IPNet); ok && !ipnet.IP.IsLoopback() && !ipnet.IP.IsLinkLocalUnicast() {
					if ip4 := ipnet.IP.To4(); ip4 != nil {
						fullIP := ip4.String()
						parts := strings.Split(fullIP, ".")
						if len(parts) == 4 {
							return fullIP, strings.Join(parts[:3], ".")
						}
					}
				}
			}
		}
	}

	// Pass 3: Fallback interface addrs
	addrs, _ := net.InterfaceAddrs()
	for _, address := range addrs {
		if ipnet, ok := address.(*net.IPNet); ok && !ipnet.IP.IsLoopback() && !ipnet.IP.IsLinkLocalUnicast() {
			if ip4 := ipnet.IP.To4(); ip4 != nil {
				fullIP := ip4.String()
				parts := strings.Split(fullIP, ".")
				if len(parts) == 4 {
					return fullIP, strings.Join(parts[:3], ".")
				}
			}
		}
	}
	return "192.168.0.1", "192.168.0"
}

func isAlivePingWithTimeout(ctx context.Context, ip string, timeoutMs int) bool {
	alive, _ := isAlivePingWithTTL(ctx, ip, timeoutMs)
	return alive
}

func isAlivePingWithTTL(ctx context.Context, ip string, timeoutMs int) (bool, int) {
	if ctx.Err() != nil {
		return false, 0
	}

	// Native/Win32 ICMP calls are synchronous; race against ctx.Done() so TCP/NetBIOS/SNMP
	// winners unblock immediately instead of waiting out the remaining ICMP timeout.
	if runtime.GOOS == "windows" || hasNativeProbeEngine() {
		type nativePingResult struct {
			handled bool
			alive   bool
			ttl     int
		}
		done := make(chan nativePingResult, 1)
		go func() {
			// 0. Try Native Probe Engine Fast Ping (0.1ms kernel IcmpSendEcho)
			if hasNativeProbeEngine() {
				_, ok := tryNativeProbeFastPing(ip, timeoutMs)
				ttl := 0
				if ok {
					if _, winTtl, didHandle := tryWin32IcmpPingWithTTL(ip, timeoutMs); didHandle && winTtl > 0 {
						ttl = winTtl
					}
				}
				done <- nativePingResult{handled: true, alive: ok, ttl: ttl}
				return
			}
			// 1. Direct Win32 iphlpapi.dll IcmpSendEcho (zero external DLL, zero ping.exe spawn)
			if alive, ttl, handled := tryWin32IcmpPingWithTTL(ip, timeoutMs); handled {
				done <- nativePingResult{handled: true, alive: alive, ttl: ttl}
				return
			}
			done <- nativePingResult{handled: false}
		}()
		select {
		case <-ctx.Done():
			return false, 0
		case res := <-done:
			if res.handled {
				return res.alive, res.ttl
			}
		}
	}

	var cmd *exec.Cmd
	timeoutStr := fmt.Sprintf("%d", timeoutMs)

	// Create a context with timeout to ensure ping doesn't hang indefinitely
	graceMs := 500
	if timeoutMs < 1000 {
		graceMs = 150
	}
	pingCtx, cancel := context.WithTimeout(ctx, time.Duration(timeoutMs+graceMs)*time.Millisecond)
	defer cancel()

	if runtime.GOOS == "windows" {
		cmd = newPlatformSystemCmd(pingCtx, "ping.exe", "-n", "1", "-w", timeoutStr, ip)
		hideWindow(cmd)
	} else if runtime.GOOS == "darwin" {
		// macOS ping: -W takes milliseconds
		cmd = exec.CommandContext(pingCtx, "ping", "-c", "1", "-W", timeoutStr, ip)
	} else {
		// Linux ping: -W takes seconds
		timeoutSec := fmt.Sprintf("%d", (timeoutMs+999)/1000)
		cmd = exec.CommandContext(pingCtx, "ping", "-c", "1", "-W", timeoutSec, ip)
	}

	out, _ := cmd.Output()

	// Fast check for TTL in output which confirms a real Echo Reply (bypasses "Destination net unreachable" bug in Ping exit codes)
	outStr := strings.ToLower(string(out))
	if strings.Contains(outStr, "ttl=") {
		parsedTTL := 0
		if m := rePingTTL.FindStringSubmatch(outStr); len(m) > 1 {
			if v, err := strconv.Atoi(m[1]); err == nil && v > 0 && v <= 255 {
				parsedTTL = v
			}
		}
		return true, parsedTTL
	}

	// Strictly no fallback to exit code 0 if TTL is missing,
	// as Windows Ping often returns 0 even for unreachable or timed-out hosts in some environments.
	return false, 0
}

func scanIPQuickWithTimeout(ctx context.Context, ip string, timeoutMs int) ScanResult {
	return scanIPQuickWithHints(ctx, ip, timeoutMs, nil)
}

func scanIPQuickWithHints(ctx context.Context, ip string, timeoutMs int, hint *NativeProbeBatchHint) ScanResult {
	start := time.Now()
	alive := false
	quickPingTTL := 0

	var preSnmpFP *SnmpSwitchFingerprint
	var extraSnmpComm []string
	if c := strings.TrimSpace(getEditionProvider().ResolveSnmpDiscoveryCommunity(ip)); c != "" {
		extraSnmpComm = []string{c}
	}

	if hint != nil && hint.IsAlive {
		alive = true
	} else {
		probeCtx, cancelProbe := context.WithCancel(ctx)
		var probeWg sync.WaitGroup
		var probeMu sync.Mutex

		markAlive := func(fp *SnmpSwitchFingerprint) {
			probeMu.Lock()
			if !alive {
				alive = true
			}
			if fp != nil && fp.Udp161Open && preSnmpFP == nil {
				copied := *fp
				preSnmpFP = &copied
			}
			probeMu.Unlock()
			cancelProbe()
		}

		// 1. ICMP Ping (skip only if batch hint already confirmed host unresponsive)
		if hint == nil {
			probeWg.Add(1)
			go func() {
				defer probeWg.Done()
				if okPing, pTTL := isAlivePingWithTTL(probeCtx, ip, timeoutMs); okPing {
					if pTTL > 0 {
						probeMu.Lock()
						quickPingTTL = pTTL
						probeMu.Unlock()
					}
					markAlive(nil)
				}
			}()
		}

		// 2. NetBIOS UDP 137 Check (parallel, capped for fast scan responsiveness)
		netbiosTimeout := timeoutMs
		if netbiosTimeout > 400 {
			netbiosTimeout = 400
		}
		probeWg.Add(1)
		go func() {
			defer probeWg.Done()
			if checkNetBIOSWithTimeout(probeCtx, ip, netbiosTimeout) {
				markAlive(nil)
			}
		}()

		// 3. Quick TCP Check - FastTCPVerify engine in parallel
		tcpTimeout := timeoutMs / 2
		if tcpTimeout < 120 {
			tcpTimeout = 120
		} else if tcpTimeout > 250 {
			tcpTimeout = 250
		}
		probeWg.Add(1)
		go func() {
			defer probeWg.Done()
			aliveFromTCP, _ := GlobalEngine.FastTCPVerify(probeCtx, ip, tcpTimeout, []int{445, 135, 80})
			if aliveFromTCP {
				markAlive(nil)
			}
		}()

		// 4. Active UDP 161 SNMP Switch Probe in parallel (catches ICMP/HTTP-blocked switches)
		snmpTimeout := timeoutMs / 3
		if snmpTimeout < 120 {
			snmpTimeout = 120
		} else if snmpTimeout > 180 {
			snmpTimeout = 180
		}
		probeWg.Add(1)
		go func() {
			defer probeWg.Done()
			fp := probeSNMPHostFingerprint(probeCtx, ip, snmpTimeout, extraSnmpComm)
			if fp.Udp161Open {
				markAlive(&fp)
			}
		}()

		probeWg.Wait()
		cancelProbe()
	}

	if alive {
		mac := ""
		if hint != nil && hint.MAC != "" {
			mac = hint.MAC
		} else {
			mac = getMacFromArp(ctx, ip)
		}
		localIP, _ := getLocalIP()

		// Run Multi-protocol parallel device name resolution
		nameRes := ResolveDeviceNamesParallelWithHints(ctx, ip, []int{445, 137, 80}, timeoutMs, extraSnmpComm, preSnmpFP)
		hostname := nameRes.BestName
		nameSource := nameRes.PrimarySource
		hostnameSources := nameRes.HostnameSources
		snmpFP := nameRes.SnmpFingerprint

		// SUSPICIOUS NODE FILTER:
		// If it has NO MAC AND NO Hostname (and is not UDP 161 SNMP-responsive), and it's not the scanning machine,
		// it's almost certainly a ghost response or a non-LAN node responding via gateway proxy.
		if mac == "" && hostname == "" && ip != localIP && (snmpFP == nil || !snmpFP.Udp161Open) {
			return ScanResult{IP: ip, Alive: false}
		}

		ouiMutex.RLock()
		ouiDetail := currentOUIProvider.LookupDetailed(mac)
		ouiMutex.RUnlock()
		vendor := ouiDetail.Vendor

		mdnsName := hostnameSources[NameSourceMDNS]
		upnpName := hostnameSources[NameSourceUPnP]
		snmpName := hostnameSources[NameSourceSNMP]
		webTitle := hostnameSources[NameSourceWeb]

		chipsetVendor := vendor
		realVendor := nameRes.RealVendor
		deviceModel := nameRes.DeviceModel
		vendorSource := nameRes.VendorSource

		if realVendor == "" {
			combined := strings.ToLower(hostname + " " + mdnsName + " " + webTitle + " " + upnpName)
			if strings.Contains(combined, "iphone") || strings.Contains(combined, "ipad") || strings.Contains(combined, "macbook") || strings.Contains(combined, "imac") || strings.Contains(combined, "apple") {
				realVendor = "Apple Inc."
				vendorSource = NameSourceMDNS
			} else if strings.Contains(combined, "synology") || strings.Contains(combined, "diskstation") {
				realVendor = "Synology Inc."
				vendorSource = NameSourceWeb
			} else if strings.Contains(combined, "samsung") {
				realVendor = "Samsung Electronics"
				vendorSource = NameSourceUPnP
			} else if strings.Contains(combined, "lg") && (strings.Contains(combined, "tv") || strings.Contains(combined, "webos") || strings.Contains(combined, "electronics")) {
				realVendor = "LG Electronics"
				vendorSource = NameSourceUPnP
			} else if strings.Contains(combined, "canon") {
				realVendor = "Canon Inc."
				vendorSource = NameSourceMDNS
			} else if strings.Contains(combined, "epson") {
				realVendor = "Seiko Epson Corp."
				vendorSource = NameSourceMDNS
			} else if strings.Contains(combined, "iptime") {
				realVendor = "EFM Networks (ipTIME)"
				vendorSource = NameSourceWeb
			} else if strings.Contains(combined, "asus") {
				realVendor = "ASUSTeK Computer Inc."
				vendorSource = NameSourceWeb
			}
		}

		quickPorts := []int{}
		var udp161Open bool
		var snmpAuthStatus, snmpSysObjID, snmpSysDescr string
		if snmpFP != nil && snmpFP.Udp161Open {
			udp161Open = true
			snmpAuthStatus = snmpFP.AuthStatus
			snmpSysObjID = snmpFP.SysObjectID
			snmpSysDescr = snmpFP.SysDescr
			quickPorts = append(quickPorts, 161)
		}

		lldpCaps := nameRes.LldpCapabilities
		if len(lldpCaps) == 0 && mac != "" {
			lldpCaps = lookupLldpCapabilitiesForDevice(ip, mac)
		}

		return ScanResult{
			IP:              ip,
			Alive:           true,
			Latency:         int(time.Since(start).Milliseconds()),
			MAC:             mac,
			Vendor:          vendor,
			OUIBlockType:    ouiDetail.BlockType,
			OUIPrefix:       ouiDetail.Prefix,
			IsRandomizedMac: ouiDetail.IsRandomized,
			ChipsetVendor:   chipsetVendor,
			RealVendor:      realVendor,
			DeviceModel:     deviceModel,
			VendorSource:    vendorSource,
			Hostname:        hostname,
			WebTitle:        webTitle,
			OpenPorts:       quickPorts,
			MDNS:            mdnsName,
			UPnP:            upnpName,
			SNMP:            snmpName,
			Udp161Open:      udp161Open,
			SnmpAuthStatus:  snmpAuthStatus,
			SnmpSysObjectId: snmpSysObjID,
			SnmpSysDescr:    snmpSysDescr,
			NameSource:       nameSource,
			HostnameSources:  hostnameSources,
			HttpHeaders:      nameRes.HttpHeaders,
			TlsCertInfo:      nameRes.TlsCertInfo,
			MdnsServices:     nameRes.MdnsServices,
			WsdInfo:          nameRes.WsdInfo,
			UpnpDeviceType:   nameRes.UpnpDeviceType,
			SmbOsInfo:        nameRes.SmbOsInfo,
			SshBanner:        nameRes.SshBanner,
			LldpCapabilities: lldpCaps,
			TTL:              quickPingTTL,
		}
	}
	return ScanResult{IP: ip, Alive: false}
}

func scanIPWithTimeout(ctx context.Context, ip string, timeoutMs int) ScanResult {
	return scanIPWithHints(ctx, ip, timeoutMs, nil, nil, false)
}

func scanIPWithHints(ctx context.Context, ip string, timeoutMs int, hint *NativeProbeBatchHint, preOpenPorts []int, hasPrePorts bool) ScanResult {
	start := time.Now()

	var openPorts []int

	aliveViaPing := false
	aliveViaNetBIOS := false
	aliveViaPort := false
	livePingTTL := 0

	var preSnmpFP *SnmpSwitchFingerprint
	var extraSnmpComm []string
	if c := strings.TrimSpace(getEditionProvider().ResolveSnmpDiscoveryCommunity(ip)); c != "" {
		extraSnmpComm = []string{c}
	}

	targetPorts := []int{80, 443, 445, 135, 139, 9100, 631, 22, 3389, 53, 554, 1883, 5000, 8080, 1900, 5353, 5355, 8000, 8443, 8899, 37777}
	livenessCtx, cancelLiveness := context.WithCancel(ctx)
	var livenessWg sync.WaitGroup
	var livenessMu sync.Mutex

	// 1. ICMP Ping (or Batch Native Probe Hint)
	if hint != nil && hint.IsAlive {
		aliveViaPing = true
	} else {
		if hint == nil {
			livenessWg.Add(1)
			go func() {
				defer livenessWg.Done()
				if okPing, pTTL := isAlivePingWithTTL(livenessCtx, ip, timeoutMs); okPing {
					livenessMu.Lock()
					aliveViaPing = true
					if pTTL > 0 {
						livePingTTL = pTTL
					}
					livenessMu.Unlock()
					cancelLiveness()
				}
			}()
		}

		// 2. UDP NetBIOS Check (Port 137)
		livenessWg.Add(1)
		go func() {
			defer livenessWg.Done()
			if checkNetBIOSWithTimeout(livenessCtx, ip, timeoutMs) {
				livenessMu.Lock()
				aliveViaNetBIOS = true
				livenessMu.Unlock()
				cancelLiveness()
			}
		}()

		// 4. Active UDP 161 SNMP Switch Probe in parallel
		snmpTimeout := timeoutMs / 2
		if snmpTimeout < 140 {
			snmpTimeout = 140
		} else if snmpTimeout > 240 {
			snmpTimeout = 240
		}
		livenessWg.Add(1)
		go func() {
			defer livenessWg.Done()
			fp := probeSNMPHostFingerprint(livenessCtx, ip, snmpTimeout, extraSnmpComm)
			if fp.Udp161Open {
				livenessMu.Lock()
				preSnmpFP = &fp
				livenessMu.Unlock()
				cancelLiveness()
			}
		}()
	}

	// 3. TCP Port Scan - Use batch IOCP sweep hint if available, else per-host IOCP / FastTCPVerify
	if hasPrePorts {
		openPorts = preOpenPorts
		aliveViaPort = len(openPorts) > 0
	} else if iocpPorts, ok := tryNativePortIOCPBatch(ip, targetPorts, timeoutMs, 16); ok {
		openPorts = iocpPorts
		aliveViaPort = len(openPorts) > 0
	} else {
		aliveViaPort, openPorts = GlobalEngine.FastTCPVerify(ctx, ip, timeoutMs, targetPorts)
	}
	if openPorts == nil {
		openPorts = []int{}
	}
	if aliveViaPort {
		cancelLiveness()
	}
	livenessWg.Wait()
	cancelLiveness()

	// Check if context was cancelled
	select {
	case <-ctx.Done():
		return ScanResult{IP: ip, Alive: false}
	default:
	}

	alive := aliveViaPing || aliveViaNetBIOS || aliveViaPort || (preSnmpFP != nil && preSnmpFP.Udp161Open)

	if alive {
		mac := ""
		if hint != nil && hint.MAC != "" {
			mac = hint.MAC
		} else {
			mac = getMacFromArp(ctx, ip)
		}
		localIP, _ := getLocalIP()

		ouiMutex.RLock()
		ouiDetail := currentOUIProvider.LookupDetailed(mac)
		ouiMutex.RUnlock()
		vendor := ouiDetail.Vendor

		// Run Multi-protocol parallel device name resolution (SMB, NetBIOS, mDNS, WSD, UPnP, SNMP, DNS, Web)
		nameRes := ResolveDeviceNamesParallelWithHints(ctx, ip, openPorts, timeoutMs, extraSnmpComm, preSnmpFP)
		hostname := nameRes.BestName
		nameSource := nameRes.PrimarySource
		hostnameSources := nameRes.HostnameSources
		snmpFP := nameRes.SnmpFingerprint

		// Native Discovery (mDNS, SSDP, LLMNR, NetBIOS) from proprietary DLL if loaded
		if disc, ok := tryNativeDiscoveryProbe(ip, timeoutMs); ok && disc != nil {
			if disc.Hostname != "" {
				if hostname == "" {
					hostname = disc.Hostname
					nameSource = NameSourceNetBIOS
				}
				if _, ok := hostnameSources[NameSourceNetBIOS]; !ok {
					hostnameSources[NameSourceNetBIOS] = disc.Hostname
				}
			}
			if disc.ModelName != "" {
				if _, ok := hostnameSources[NameSourceMDNS]; !ok {
					hostnameSources[NameSourceMDNS] = disc.ModelName
				}
			}
			if disc.ServiceType != "" {
				if _, ok := hostnameSources[NameSourceUPnP]; !ok {
					hostnameSources[NameSourceUPnP] = disc.ServiceType
				}
			}
		}

		// Try deep banner grabber only when port 80 or 8080 is actually open
		webTitle := hostnameSources[NameSourceWeb]
		hasPort80, hasPort8080 := false, false
		for _, p := range openPorts {
			if p == 80 {
				hasPort80 = true
			} else if p == 8080 {
				hasPort8080 = true
			}
		}
		if hasPort80 || hasPort8080 {
			bannerPort := 80
			if !hasPort80 {
				bannerPort = 8080
			}
			if banner, ok := tryNativeDeepBannerGrab(ip, bannerPort, timeoutMs); ok && banner != nil && banner.HtmlTitle != "" {
				webTitle = banner.HtmlTitle
				hostnameSources[NameSourceWeb] = banner.HtmlTitle
				if hostname == "" {
					hostname = webTitle
					nameSource = NameSourceWeb
				}
			}
		}

		mdnsName := hostnameSources[NameSourceMDNS]
		upnpName := hostnameSources[NameSourceUPnP]
		snmpName := hostnameSources[NameSourceSNMP]

		// SUSPICIOUS NODE FILTER:
		// If it's not the local machine, and we have NO MAC address, NO Hostname, NO Web Title,
		// NO mDNS, NO UPnP, and NO SNMP/UDP161... it's a "Zero Data Node".
		if ip != localIP && mac == "" && hostname == "" && webTitle == "" && mdnsName == "" && upnpName == "" && snmpName == "" && (snmpFP == nil || !snmpFP.Udp161Open) {
			if len(openPorts) > 5 || len(openPorts) == 0 {
				return ScanResult{IP: ip, Alive: false}
			}
		}

		chipsetVendor := vendor
		realVendor := nameRes.RealVendor
		deviceModel := nameRes.DeviceModel
		vendorSource := nameRes.VendorSource

		if realVendor == "" {
			combined := strings.ToLower(hostname + " " + mdnsName + " " + webTitle + " " + upnpName)
			if strings.Contains(combined, "iphone") || strings.Contains(combined, "ipad") || strings.Contains(combined, "macbook") || strings.Contains(combined, "imac") || strings.Contains(combined, "apple") {
				realVendor = "Apple Inc."
				vendorSource = NameSourceMDNS
			} else if strings.Contains(combined, "synology") || strings.Contains(combined, "diskstation") {
				realVendor = "Synology Inc."
				vendorSource = NameSourceWeb
			} else if strings.Contains(combined, "samsung") {
				realVendor = "Samsung Electronics"
				vendorSource = NameSourceUPnP
			} else if strings.Contains(combined, "lg") && (strings.Contains(combined, "tv") || strings.Contains(combined, "webos") || strings.Contains(combined, "electronics")) {
				realVendor = "LG Electronics"
				vendorSource = NameSourceUPnP
			} else if strings.Contains(combined, "canon") {
				realVendor = "Canon Inc."
				vendorSource = NameSourceMDNS
			} else if strings.Contains(combined, "epson") {
				realVendor = "Seiko Epson Corp."
				vendorSource = NameSourceMDNS
			} else if strings.Contains(combined, "iptime") {
				realVendor = "EFM Networks (ipTIME)"
				vendorSource = NameSourceWeb
			} else if strings.Contains(combined, "asus") {
				realVendor = "ASUSTeK Computer Inc."
				vendorSource = NameSourceWeb
			}
		}

		var udp161Open bool
		var snmpAuthStatus, snmpSysObjID, snmpSysDescr string
		if snmpFP != nil && snmpFP.Udp161Open {
			udp161Open = true
			snmpAuthStatus = snmpFP.AuthStatus
			snmpSysObjID = snmpFP.SysObjectID
			snmpSysDescr = snmpFP.SysDescr
			has161 := false
			for _, p := range openPorts {
				if p == 161 {
					has161 = true
					break
				}
			}
			if !has161 {
				openPorts = append(openPorts, 161)
				sort.Ints(openPorts)
			}
		}

		lldpCaps := nameRes.LldpCapabilities
		if len(lldpCaps) == 0 && mac != "" {
			lldpCaps = lookupLldpCapabilitiesForDevice(ip, mac)
		}

		return ScanResult{
			IP:              ip,
			Alive:           true,
			Latency:         int(time.Since(start).Milliseconds()),
			MAC:             mac,
			Vendor:          vendor,
			OUIBlockType:    ouiDetail.BlockType,
			OUIPrefix:       ouiDetail.Prefix,
			IsRandomizedMac: ouiDetail.IsRandomized,
			ChipsetVendor:   chipsetVendor,
			RealVendor:      realVendor,
			DeviceModel:     deviceModel,
			VendorSource:    vendorSource,
			Hostname:        hostname,
			WebTitle:        webTitle,
			OpenPorts:       openPorts,
			MDNS:            mdnsName,
			UPnP:            upnpName,
			SNMP:            snmpName,
			Udp161Open:      udp161Open,
			SnmpAuthStatus:  snmpAuthStatus,
			SnmpSysObjectId: snmpSysObjID,
			SnmpSysDescr:    snmpSysDescr,
			NameSource:       nameSource,
			HostnameSources:  hostnameSources,
			HttpHeaders:      nameRes.HttpHeaders,
			TlsCertInfo:      nameRes.TlsCertInfo,
			MdnsServices:     nameRes.MdnsServices,
			WsdInfo:          nameRes.WsdInfo,
			UpnpDeviceType:   nameRes.UpnpDeviceType,
			SmbOsInfo:        nameRes.SmbOsInfo,
			SshBanner:        nameRes.SshBanner,
			LldpCapabilities: lldpCaps,
			TTL:              livePingTTL,
		}
	}
	return ScanResult{IP: ip, Alive: false}
}

func getWebTitleWithTimeout(ctx context.Context, ip string, timeoutMs int) string {
	client := http.Client{
		Timeout: time.Duration(timeoutMs+400) * time.Millisecond,
	}

	req, err := http.NewRequestWithContext(ctx, "GET", "http://"+ip, nil)
	if err != nil {
		return ""
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")

	resp, err := client.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 16384))
	if err != nil {
		return ""
	}

	matches := reHTMLTitle.FindStringSubmatch(string(body))
	if len(matches) > 1 {
		title := strings.TrimSpace(matches[1])
		title = strings.ReplaceAll(title, "\n", " ")
		title = strings.ReplaceAll(title, "\r", "")
		title = strings.Join(strings.Fields(title), " ")
		return truncateUTF8(title, 50)
	}
	return ""
}

// checkNetBIOSWithTimeout sends a NetBIOS node status request to see if a host is alive
func checkNetBIOSWithTimeout(ctx context.Context, ip string, timeoutMs int) bool {
	dialer := &net.Dialer{Timeout: time.Duration(timeoutMs/2) * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "udp", fmt.Sprintf("%s:137", ip))
	if err != nil {
		return false
	}
	defer conn.Close()

	// NetBIOS Node Status Request Packet
	packet := []byte{
		0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00,
		0x00, 0x00, 0x00, 0x00, 0x20, 0x43, 0x4b, 0x41,
		0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
		0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
		0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
		0x41, 0x41, 0x41, 0x41, 0x41, 0x00, 0x00, 0x21,
		0x00, 0x01,
	}

	_, err = conn.Write(packet)
	if err != nil {
		return false
	}

	// Wait for response (immediately unblock on ctx cancellation)
	stopWatch := context.AfterFunc(ctx, func() {
		_ = conn.SetReadDeadline(time.Now())
	})
	defer stopWatch()

	buffer := make([]byte, 512)
	conn.SetReadDeadline(time.Now().Add(time.Duration(timeoutMs/2) * time.Millisecond))
	n, err := conn.Read(buffer)

	return err == nil && n > 0
}

func extractPrintableString(data []byte) string {
	var best string
	var current string
	for _, b := range data {
		if b >= 32 && b <= 126 {
			current += string(b)
		} else {
			if len(current) > len(best) {
				best = current
			}
			current = ""
		}
	}
	if len(current) > len(best) {
		best = current
	}
	if len(best) > 5 {
		return strings.TrimSpace(best)
	}
	return ""
}

func checkMDNSWithTimeout(ctx context.Context, ip string, timeoutMs int) string {
	dialer := &net.Dialer{Timeout: time.Duration(timeoutMs) * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "udp", fmt.Sprintf("%s:5353", ip))
	if err != nil {
		return ""
	}
	defer conn.Close()

	packet := []byte{
		0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00,
		0x00, 0x00, 0x00, 0x00, 0x09, 0x5f, 0x73, 0x65,
		0x72, 0x76, 0x69, 0x63, 0x65, 0x73, 0x07, 0x5f,
		0x64, 0x6e, 0x73, 0x2d, 0x73, 0x64, 0x04, 0x5f,
		0x75, 0x64, 0x70, 0x05, 0x6c, 0x6f, 0x63, 0x61,
		0x6c, 0x00, 0x00, 0x0c, 0x00, 0x01,
	}

	_, err = conn.Write(packet)
	if err != nil {
		return ""
	}

	buffer := make([]byte, 1024)
	conn.SetReadDeadline(time.Now().Add(time.Duration(timeoutMs) * time.Millisecond))
	n, err := conn.Read(buffer)
	if err == nil && n > 0 {
		return extractPrintableString(buffer[:n])
	}
	return ""
}

func checkUPnPWithTimeout(ctx context.Context, ip string, timeoutMs int) string {
	dialer := &net.Dialer{Timeout: time.Duration(timeoutMs) * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "udp", fmt.Sprintf("%s:1900", ip))
	if err != nil {
		return ""
	}
	defer conn.Close()

	msg := "M-SEARCH * HTTP/1.1\r\n" +
		"Host: 239.255.255.250:1900\r\n" +
		"Man: \"ssdp:discover\"\r\n" +
		"ST: ssdp:all\r\n" +
		"MX: 1\r\n\r\n"

	_, err = conn.Write([]byte(msg))
	if err != nil {
		return ""
	}

	buffer := make([]byte, 1024)
	conn.SetReadDeadline(time.Now().Add(time.Duration(timeoutMs) * time.Millisecond))
	n, err := conn.Read(buffer)
	if err == nil && n > 0 {
		response := string(buffer[:n])
		lines := strings.Split(response, "\n")
		for _, line := range lines {
			line = strings.TrimSpace(line)
			if strings.HasPrefix(strings.ToUpper(line), "SERVER:") {
				return strings.TrimSpace(line[7:])
			}
		}
		return "UPnP Device"
	}
	return ""
}

func scanIPQuick(ctx context.Context, ip string, wg *sync.WaitGroup, results chan<- ScanResult) {
	defer wg.Done()
	start := time.Now()
	alive := false

	// 1. ICMP Ping
	if isAlivePing(ctx, ip) {
		alive = true
	}

	// 2. NetBIOS Check (Fallback)
	if !alive {
		if checkNetBIOS(ctx, ip) {
			alive = true
		}
	}

	if alive {
		mac := getMacFromArp(ctx, ip)

		ouiMutex.RLock()
		ouiDetail := currentOUIProvider.LookupDetailed(mac)
		ouiMutex.RUnlock()
		vendor := ouiDetail.Vendor

		hostname := getHostname(ctx, ip)

		results <- ScanResult{
			IP:              ip,
			Alive:           true,
			Latency:         int(time.Since(start).Milliseconds()),
			MAC:             mac,
			Vendor:          vendor,
			OUIBlockType:    ouiDetail.BlockType,
			OUIPrefix:       ouiDetail.Prefix,
			IsRandomizedMac: ouiDetail.IsRandomized,
			Hostname:        hostname,
			OpenPorts:       []int{},
		}
	} else {
		results <- ScanResult{IP: ip, Alive: false}
	}
}

func scanIP(ctx context.Context, ip string, wg *sync.WaitGroup, results chan<- ScanResult) {
	defer wg.Done()
	start := time.Now()

	targetPorts := []int{80, 443, 445, 135, 139, 9100, 631, 22, 3389, 53, 554, 1883, 5000, 8080, 1900, 5353, 5355, 8000, 8443, 8899, 37777}
	openPorts := make([]int, 0)
	var portMu sync.Mutex
	var portWg sync.WaitGroup
	alive := false

	dialer := &net.Dialer{Timeout: 1500 * time.Millisecond}

	// 1. TCP Port Scan
	for _, port := range targetPorts {
		portWg.Add(1)
		go func(p int) {
			defer portWg.Done()
			address := fmt.Sprintf("%s:%d", ip, p)
			conn, err := dialer.DialContext(ctx, "tcp", address)
			if err == nil {
				conn.Close()
				portMu.Lock()
				openPorts = append(openPorts, p)
				alive = true
				portMu.Unlock()
			}
		}(port)
	}
	portWg.Wait()

	// Check if context was cancelled during port scan
	select {
	case <-ctx.Done():
		return
	default:
	}

	// 2. UDP NetBIOS Check (Port 137) - Very effective for Windows
	if !alive {
		if checkNetBIOS(ctx, ip) {
			alive = true
		}
	}

	// 3. ICMP Ping (Final Fallback)
	if !alive {
		if isAlivePing(ctx, ip) {
			alive = true
		}
	}

	if alive {
		mac := getMacFromArp(ctx, ip)

		ouiMutex.RLock()
		ouiDetail := currentOUIProvider.LookupDetailed(mac)
		ouiMutex.RUnlock()
		vendor := ouiDetail.Vendor

		hostname := getHostname(ctx, ip)
		webTitle := ""

		hasWebPort := false
		portMu.Lock()
		for _, p := range openPorts {
			if p == 80 || p == 443 || p == 8080 || p == 5000 {
				hasWebPort = true
				break
			}
		}
		portMu.Unlock()

		if hasWebPort {
			webTitle = getWebTitle(ctx, ip)
		}

		results <- ScanResult{
			IP:              ip,
			Alive:           true,
			Latency:         int(time.Since(start).Milliseconds()),
			MAC:             mac,
			Vendor:          vendor,
			OUIBlockType:    ouiDetail.BlockType,
			OUIPrefix:       ouiDetail.Prefix,
			IsRandomizedMac: ouiDetail.IsRandomized,
			Hostname:        hostname,
			WebTitle:        webTitle,
			OpenPorts:       openPorts,
		}
	} else {
		results <- ScanResult{IP: ip, Alive: false}
	}
}

// checkNetBIOS sends a NetBIOS node status request to see if a host is alive
func checkNetBIOS(ctx context.Context, ip string) bool {
	dialer := &net.Dialer{Timeout: 500 * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "udp", fmt.Sprintf("%s:137", ip))
	if err != nil {
		return false
	}
	defer conn.Close()

	// NetBIOS Node Status Request Packet
	packet := []byte{
		0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00,
		0x00, 0x00, 0x00, 0x00, 0x20, 0x43, 0x4b, 0x41,
		0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
		0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
		0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
		0x41, 0x41, 0x41, 0x41, 0x41, 0x00, 0x00, 0x21,
		0x00, 0x01,
	}

	_, err = conn.Write(packet)
	if err != nil {
		return false
	}

	// Wait for response
	buffer := make([]byte, 512)
	conn.SetReadDeadline(time.Now().Add(500 * time.Millisecond))
	n, err := conn.Read(buffer)

	return err == nil && n > 0
}

// ensureFirewallRulesSilently quietly pre-registers Windows Firewall rules for both the base name (Grid IP Scanner2)
// and versioned name to prevent network scanning blocks or OS alert dialogs.
func ensureFirewallRulesSilently() {
	if runtime.GOOS != "windows" || !isRunningAsAdmin() {
		return
	}
	exePath, err := os.Executable()
	if err != nil {
		return
	}
	go func() {
		rules := []struct {
			name string
			dir  string
		}{
			{"Grid IP Scanner2", "in"},
			{"Grid IP Scanner2 (Inbound)", "in"},
			{"Grid IP Scanner2 (Outbound)", "out"},
		}

		baseName := filepath.Base(exePath)
		ext := filepath.Ext(baseName)
		nameWithoutExt := strings.TrimSuffix(baseName, ext)
		if nameWithoutExt != "" && nameWithoutExt != "Grid IP Scanner2" {
			rules = append(rules,
				struct{ name, dir string }{nameWithoutExt, "in"},
				struct{ name, dir string }{nameWithoutExt + " (Inbound)", "in"},
				struct{ name, dir string }{nameWithoutExt + " (Outbound)", "out"},
			)
		}

		for _, r := range rules {
			checkCmd := newPlatformSystemCmd(nil, "netsh.exe", "advfirewall", "firewall", "show", "rule", fmt.Sprintf("name=%s", r.name))
			hideWindow(checkCmd)
			if err := checkCmd.Run(); err != nil {
				addCmd := newPlatformSystemCmd(nil, "netsh.exe", "advfirewall", "firewall", "add", "rule",
					fmt.Sprintf("name=%s", r.name),
					fmt.Sprintf("dir=%s", r.dir),
					"action=allow",
					fmt.Sprintf("program=%s", exePath),
					"enable=yes",
					"profile=any",
				)
				hideWindow(addCmd)
				_ = addCmd.Run()
			}
		}
	}()
}

func main() {
	startInTray := false
	runAsService := false
	allowLan := os.Getenv("GRIDSCAN_LAN") == "1" || strings.EqualFold(os.Getenv("GRIDSCAN_LAN"), "true")
	cliPort := ""
	for _, arg := range os.Args[1:] {
		lower := strings.ToLower(strings.TrimSpace(arg))
		switch {
		case lower == "--tray" || lower == "/tray":
			startInTray = true
		case lower == "--service" || lower == "/service":
			runAsService = true
		case lower == "--lan" || lower == "/lan":
			allowLan = true
		case strings.HasPrefix(lower, "--port="):
			cliPort = strings.TrimSpace(strings.TrimSpace(arg)[len("--port="):])
		}
	}

	localCorsAllowLan = allowLan
	localCorsPreview = os.Getenv("GRIDSCAN_MODE") == "preview"

	globalTrayMgr.mu.Lock()
	globalTrayMgr.runningInTrayMode = startInTray
	globalTrayMgr.runningAsService = runAsService
	globalTrayMgr.mu.Unlock()

	if startInTray || runAsService {
		heartbeatMutex.Lock()
		lastHeartbeat = time.Time{}
		heartbeatMutex.Unlock()
		windowConnectedMutex.Lock()
		windowConnected = false
		windowConnectedMutex.Unlock()
	}

	initOUIProvider()
	ensureFirewallRulesSilently()
	registerTrayHTTPHandlers()

	// Heartbeat endpoint
	http.HandleFunc("/api/heartbeat", handleHeartbeatAPI)

	// Close to Tray configuration endpoint
	http.HandleFunc("/api/close-to-tray", handleCloseToTrayAPI)

	// Window closed notification endpoint (called on pagehide / beforeunload beacon)
	http.HandleFunc("/api/window-closed", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusOK) {
			return
		}
		if r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}

		closeToTrayMutex.RLock()
		ctt := closeToTrayEnabled
		closeToTrayMutex.RUnlock()

		windowConnectedMutex.Lock()
		windowConnected = false
		windowConnectedMutex.Unlock()

		if ctt {
			fmt.Println("[Tray] UI Window closed. Close-to-tray is enabled: keeping 24/7 background engine active in system tray.")
			if runtime.GOOS == "windows" {
				go showTrayBalloonNotification(
					"Grid IP Scanner2 트레이 상주 중",
					"메인 창이 닫혔지만 24/7 백그라운드 침입 감시 및 스케줄러가 시스템 트레이에서 계속 실행 중입니다. 트레이 아이콘을 클릭하여 언제든 다시 열 수 있습니다.",
				)
			}
		} else {
			fmt.Println("[Tray] UI Window closed and close-to-tray is disabled. Auto-exiting...")
			go func() {
				time.Sleep(300 * time.Millisecond)
				cleanupAndExit()
			}()
		}

		w.WriteHeader(http.StatusOK)
	})

	// Direct minimize to tray endpoint
	http.HandleFunc("/api/tray-minimize", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusOK) {
			return
		}
		if r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}

		windowConnectedMutex.Lock()
		windowConnected = false
		windowConnectedMutex.Unlock()

		if runtime.GOOS == "windows" {
			go showTrayBalloonNotification(
				"Grid IP Scanner2 시스템 트레이 최소화",
				"시스템 트레이 영역으로 안전하게 최소화되었습니다. 24/7 침입 감시 및 스케줄러가 백그라운드에서 대기 중입니다.",
			)
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":   true,
			"minimized": true,
		})
	})

	http.HandleFunc("/api/oui/update", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusOK) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   "Method not allowed",
			})
			return
		}
		const maxOUIUploadBytes = 32 * 1024 * 1024
		body, err := io.ReadAll(io.LimitReader(r.Body, maxOUIUploadBytes+1))
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   "Failed to read body",
			})
			return
		}
		if len(body) > maxOUIUploadBytes {
			w.WriteHeader(http.StatusRequestEntityTooLarge)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   "OUI database payload exceeds 32MB limit",
			})
			return
		}
		if len(strings.TrimSpace(string(body))) == 0 {
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   "Empty OUI payload",
			})
			return
		}

		// Validate OUI syntax before overwriting local cache
		testMap := make(map[string]string)
		parseOUIData(string(body), testMap)
		if len(testMap) == 0 {
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   "유효한 OUI 레코드를 찾을 수 없습니다.",
			})
			return
		}

		// Save to cache under file mutex to prevent concurrent OUI reload/write races
		ouiFileMutex.Lock()
		cachePath := getOUICachePath()
		if err := os.WriteFile(cachePath, body, 0644); err != nil {
			ouiFileMutex.Unlock()
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   fmt.Sprintf("Failed to persist OUI cache: %v", err),
			})
			return
		}

		initOUIProvider()
		ouiFileMutex.Unlock()

		ouiMutex.RLock()
		newCount := 0
		if currentOUIProvider != nil {
			newCount = currentOUIProvider.EntryCount()
		}
		ouiMutex.RUnlock()

		w.WriteHeader(http.StatusOK)
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"count":   newCount,
		})
	})

	http.HandleFunc("/api/oui/auto-update", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusOK) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}

		type UpdateSource struct {
			Name string
			URL  string
		}

		client := &http.Client{Timeout: 40 * time.Second}
		browserUA := "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"

		downloadWithUA := func(targetUrl string) ([]byte, error) {
			req, err := http.NewRequest(http.MethodGet, targetUrl, nil)
			if err != nil {
				return nil, err
			}
			req.Header.Set("User-Agent", browserUA)
			req.Header.Set("Accept", "text/plain,text/html,*/*")
			resp, err := client.Do(req)
			if err != nil {
				return nil, err
			}
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
			}
			body, err := io.ReadAll(io.LimitReader(resp.Body, 48*1024*1024))
			if err != nil {
				return nil, err
			}
			return body, nil
		}

		var combinedData strings.Builder
		var sourcesAttempted []string
		var sourcesSucceeded []string
		var lastErr string

		// Commercial-safe official IEEE Registration Authority 5-registry sync
		// Ordered from supplementary (CID) to primary (MA-L / MA-M / MA-S / IAB)
		ieeeSources := []UpdateSource{
			{Name: "IEEE CID (Company ID)", URL: "https://standards-oui.ieee.org/cid/cid.txt"},
			{Name: "IEEE MA-L (24-bit)", URL: "https://standards-oui.ieee.org/oui/oui.txt"},
			{Name: "IEEE MA-M (28-bit)", URL: "https://standards-oui.ieee.org/oui28/mam.txt"},
			{Name: "IEEE MA-S (36-bit)", URL: "https://standards-oui.ieee.org/oui36/oui36.txt"},
			{Name: "IEEE IAB (36-bit Legacy)", URL: "https://standards-oui.ieee.org/iab/iab.txt"},
		}

		for _, src := range ieeeSources {
			sourcesAttempted = append(sourcesAttempted, src.Name)
			body, err := downloadWithUA(src.URL)
			if err == nil && len(body) > 1000 {
				combinedData.Write(body)
				combinedData.WriteString("\n")
				sourcesSucceeded = append(sourcesSucceeded, src.Name)
			} else if err != nil && lastErr == "" {
				lastErr = err.Error()
			}
		}

		if len(sourcesSucceeded) == 0 {
			w.WriteHeader(http.StatusBadGateway)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success":          false,
				"error":            "Failed to download OUI data from IEEE and mirrors: " + lastErr,
				"sourcesAttempted": sourcesAttempted,
			})
			return
		}

		combinedStr := combinedData.String()
		verifyMap := make(map[string]string)
		parseOUIData(combinedStr, verifyMap)
		if len(verifyMap) < 1000 {
			w.WriteHeader(http.StatusBadGateway)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success":          false,
				"error":            fmt.Sprintf("Downloaded OUI data failed validation (%d entries parsed)", len(verifyMap)),
				"sourcesAttempted": sourcesAttempted,
			})
			return
		}

		finalBody := []byte(combinedStr)
		ouiFileMutex.Lock()
		cachePath := getOUICachePath()
		if err := os.WriteFile(cachePath, finalBody, 0644); err != nil {
			ouiFileMutex.Unlock()
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   "Failed to write OUI database cache: " + err.Error(),
			})
			return
		}

		initOUIProvider()
		ouiFileMutex.Unlock()

		ouiMutex.RLock()
		newCount := 0
		if currentOUIProvider != nil {
			newCount = currentOUIProvider.EntryCount()
		}
		newSource := currentOUISource
		ouiMutex.RUnlock()

		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":          true,
			"count":            newCount,
			"source":           newSource,
			"cachePath":        cachePath,
			"sourcesSucceeded": sourcesSucceeded,
			"message":          fmt.Sprintf("OUI 데이터베이스 업데이트 성공 (%d개 제조사)", newCount),
		})
	})

	http.HandleFunc("/api/oui/validate-dll", handleValidateOUIAPI)

	edition := getEditionProvider()

	writeLicenseCORSHeaders := func(w http.ResponseWriter, r *http.Request, methods string) bool {
		if !applyLocalCORS(w, r, methods, http.StatusOK) {
			return false
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		return true
	}

	http.HandleFunc("/api/license/status", func(w http.ResponseWriter, r *http.Request) {
		if !writeLicenseCORSHeaders(w, r, "GET, OPTIONS") {
			return
		}
		if r.Method != http.MethodGet {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}
		status := edition.EvaluateStatus()
		_ = json.NewEncoder(w).Encode(status)
	})

	http.HandleFunc("/api/license/activate", func(w http.ResponseWriter, r *http.Request) {
		if !writeLicenseCORSHeaders(w, r, "POST, OPTIONS") {
			return
		}
		if r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}
		if !edition.IsCommercial() {
			writeCommercialRequiredJSON(w, "license_activation")
			return
		}
		var req struct {
			LicenseKey string `json:"licenseKey"`
		}
		if status, errMsg := decodeStrictJSONBody(w, r, 128*1024, &req); status != 0 {
			w.WriteHeader(status)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"message": errMsg,
			})
			return
		}

		status, msg, ok := edition.ActivateLicense(req.LicenseKey)
		if !ok {
			w.WriteHeader(http.StatusForbidden)
		} else {
			w.WriteHeader(http.StatusOK)
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": ok,
			"message": msg,
			"license": status,
		})
	})

	http.HandleFunc("/api/license/refresh", func(w http.ResponseWriter, r *http.Request) {
		if !writeLicenseCORSHeaders(w, r, "POST, OPTIONS") {
			return
		}
		if r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}
		if !edition.IsCommercial() {
			writeCommercialRequiredJSON(w, "license_refresh")
			return
		}
		status, msg, ok := edition.RefreshLease()
		if !ok {
			w.WriteHeader(http.StatusConflict)
		} else {
			w.WriteHeader(http.StatusOK)
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": ok,
			"message": msg,
			"license": status,
		})
	})

	http.HandleFunc("/api/license/deactivate", func(w http.ResponseWriter, r *http.Request) {
		if !writeLicenseCORSHeaders(w, r, "POST, DELETE, OPTIONS") {
			return
		}
		if r.Method != http.MethodPost && r.Method != http.MethodDelete {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}
		if !edition.IsCommercial() {
			writeCommercialRequiredJSON(w, "license_deactivation")
			return
		}
		status, msg, ok := edition.DeactivateLicense()
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": ok,
			"message": msg,
			"license": status,
		})
	})

	http.HandleFunc("/api/license", func(w http.ResponseWriter, r *http.Request) {
		if !writeLicenseCORSHeaders(w, r, "GET, POST, DELETE, OPTIONS") {
			return
		}

		if r.Method == http.MethodGet {
			status := edition.EvaluateStatus()
			_ = json.NewEncoder(w).Encode(status)
			return
		}

		if r.Method == http.MethodPost {
			if !edition.IsCommercial() {
				writeCommercialRequiredJSON(w, "license_activation")
				return
			}
			var req struct {
				LicenseKey string `json:"licenseKey"`
			}
			if status, errMsg := decodeStrictJSONBody(w, r, 128*1024, &req); status != 0 {
				w.WriteHeader(status)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"success": false,
					"message": errMsg,
				})
				return
			}
			status, msg, ok := edition.ActivateLicense(req.LicenseKey)
			if !ok {
				w.WriteHeader(http.StatusForbidden)
			} else {
				w.WriteHeader(http.StatusOK)
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"success": ok,
				"message": msg,
				"license": status,
			})
			return
		}

		if r.Method == http.MethodDelete {
			if !edition.IsCommercial() {
				writeCommercialRequiredJSON(w, "license_deactivation")
				return
			}
			status, msg, ok := edition.DeactivateLicense()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"success": ok,
				"message": msg,
				"license": status,
			})
			return
		}

		writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
	})

	// Wake-on-LAN Magic Packet Broadcaster
	http.HandleFunc("/api/wol", edition.HandleWolAPI)

	// One-Click Remote Tool Orchestrator
	http.HandleFunc("/api/remote-action", handleRemoteActionAPI)

	// Custom Device Aliases & Memos Storage
	http.HandleFunc("/api/aliases", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusOK) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")

		portableAliasPath := ""
		if exe, err := os.Executable(); err == nil {
			exeDir := filepath.Dir(exe)
			if !strings.HasPrefix(exeDir, os.TempDir()) {
				portableAliasPath = filepath.Join(exeDir, "aliases.json")
			}
		}

		fallbackAliasPath := "aliases.json"
		if homeDir, err := os.UserHomeDir(); err == nil && homeDir != "" {
			fallbackAliasPath = filepath.Join(homeDir, ".grid_ip_scanner", "aliases.json")
		}

		if r.Method == http.MethodGet {
			aliasesMutex.RLock()
			var data []byte
			if portableAliasPath != "" {
				if b, err := os.ReadFile(portableAliasPath); err == nil && len(b) > 0 {
					data = b
				}
			}
			if len(data) == 0 {
				if b, err := os.ReadFile(fallbackAliasPath); err == nil && len(b) > 0 {
					data = b
				}
			}
			aliasesMutex.RUnlock()
			if len(data) == 0 {
				w.Write([]byte("{}"))
				return
			}
			w.Write(data)
			return
		}

		if r.Method == http.MethodPost {
			var aliasMap map[string]interface{}
			if status, errMsg := decodeStrictJSONBody(w, r, 4*1024*1024, &aliasMap); status != 0 {
				writeMainJSONError(w, status, false, errMsg)
				return
			}
			if aliasMap == nil {
				writeMainJSONError(w, http.StatusBadRequest, false, "JSON object payload is required")
				return
			}
			body, err := json.Marshal(aliasMap)
			if err != nil {
				writeMainJSONError(w, http.StatusBadRequest, false, "Invalid JSON")
				return
			}
			aliasesMutex.Lock()
			saved := false
			if portableAliasPath != "" {
				if err := writeAtomicJSONFile(portableAliasPath, "aliases-*.tmp", body); err == nil {
					saved = true
				}
			}
			if fallbackAliasPath != "" {
				if err := writeAtomicJSONFile(fallbackAliasPath, "aliases-*.tmp", body); err == nil {
					saved = true
				}
			}
			aliasesMutex.Unlock()
			if !saved {
				writeMainJSONError(w, http.StatusInternalServerError, false, "Failed to persist aliases")
				return
			}
			w.Write([]byte(`{"success":true}`))
			return
		}

		writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
	})

	// Persistent Manual Device Category Overrides Storage
	http.HandleFunc("/api/category-overrides", handleCategoryOverridesAPI)

	http.HandleFunc("/api/device/deep-probe", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodGet && r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}
		ip := strings.TrimSpace(r.URL.Query().Get("ip"))
		if ip == "" && r.Method == http.MethodPost {
			var body struct {
				IP string `json:"ip"`
			}
			_ = json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&body)
			ip = strings.TrimSpace(body.IP)
		}
		parsedIP := net.ParseIP(ip)
		if parsedIP == nil || parsedIP.To4() == nil {
			writeMainJSONError(w, http.StatusBadRequest, false, "Invalid or missing IPv4 address")
			return
		}
		targetIP := parsedIP.To4().String()
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		res := scanIPWithHints(ctx, targetIP, 1200, nil, nil, false)
		if res.Alive && res.TTL == 0 {
			probePort := 80
			if len(res.OpenPorts) > 0 {
				probePort = res.OpenPorts[0]
				for _, pref := range []int{80, 443, 445, 22, 3389, 8080, 8443} {
					found := false
					for _, op := range res.OpenPorts {
						if op == pref {
							probePort = pref
							found = true
							break
						}
					}
					if found {
						break
					}
				}
			}
			if _, ttl, ok := tryNativePcapDetectOS(targetIP, probePort, 500); ok && ttl > 0 {
				res.TTL = ttl
			}
			if res.TTL == 0 {
				if liveTTL, _, ok := probeHostLiveIcmpProfile(targetIP, 350); ok && liveTTL > 0 {
					res.TTL = liveTTL
				} else if okPing, icmpTTL := isAlivePingWithTTL(ctx, targetIP, 350); okPing && icmpTTL > 0 {
					res.TTL = icmpTTL
				}
			}
		}
		_ = json.NewEncoder(w).Encode(res)
	})

	http.HandleFunc("/api/info", handleInfoAPI)

	http.HandleFunc("/api/scan", func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		if !applyLocalCORS(w, r, "GET, OPTIONS", http.StatusOK) {
			return
		}
		if r.Method != http.MethodGet {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}
		flusher, ok := w.(http.Flusher)
		if !ok {
			writeMainJSONError(w, http.StatusInternalServerError, false, "Streaming unsupported!")
			return
		}

		query := r.URL.Query()
		rawCidrParam := strings.TrimSpace(query.Get("cidr"))
		rawSubnetParam := strings.TrimSpace(query.Get("subnet"))
		rawInput := rawCidrParam
		if rawInput == "" {
			rawInput = rawSubnetParam
		}
		if rawInput == "" {
			_, localSub := getLocalIP()
			rawInput = localSub
		}

		startHint := 1
		endHint := 254
		if s := strings.TrimSpace(query.Get("start")); s != "" {
			parsedStart, err := strconv.Atoi(s)
			if err != nil {
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"error": "Invalid start parameter"})
				return
			}
			startHint = parsedStart
			if startHint < 0 {
				startHint = 0
			} else if startHint > 255 {
				startHint = 255
			}
		}
		if e := strings.TrimSpace(query.Get("end")); e != "" {
			parsedEnd, err := strconv.Atoi(e)
			if err != nil {
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"error": "Invalid end parameter"})
				return
			}
			endHint = parsedEnd
			if endHint < 0 {
				endHint = 0
			} else if endHint > 255 {
				endHint = 255
			}
		}

		cidrPlan, planErr := ParseCIDRPlan(rawInput, startHint, endHint)
		if planErr != nil {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"error": planErr.Error(),
			})
			return
		}

		// Enforce tier limits for variable CIDR supernet ranges
		licStatus := edition.EvaluateStatus()
		if allowed, reqTier, denyMsg := CheckCIDRTierAllowed(cidrPlan, licStatus); !allowed {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"error":        denyMsg,
				"requiredTier": reqTier,
				"prefixLen":    cidrPlan.PrefixLen,
				"totalHosts":   cidrPlan.TotalHosts,
			})
			return
		}

		deepScan := query.Get("deep") == "true"
		delayMs := 0
		timeoutMs := 1000
		if d := strings.TrimSpace(query.Get("delay")); d != "" {
			parsedDelay, err := strconv.Atoi(d)
			if err != nil {
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"error": "Invalid delay parameter"})
				return
			}
			delayMs = parsedDelay
		}
		if delayMs < 0 {
			delayMs = 0
		} else if delayMs > 5000 {
			delayMs = 5000
		}
		if t := strings.TrimSpace(query.Get("timeout")); t != "" {
			parsedTimeout, err := strconv.Atoi(t)
			if err != nil {
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"error": "Invalid timeout parameter"})
				return
			}
			timeoutMs = parsedTimeout
		}
		if timeoutMs < 50 {
			timeoutMs = 50
		} else if timeoutMs > 10000 {
			timeoutMs = 10000
		}

		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")
		w.Header().Set("X-Accel-Buffering", "no") // Disable buffering for Nginx/Proxies

		// Immediate header flush so client never stalls before stream starts
		fmt.Fprintf(w, ": scan-stream-started\n\n")
		if planBytes, err := json.Marshal(map[string]interface{}{
			"type": "plan",
			"plan": cidrPlan,
		}); err == nil {
			fmt.Fprintf(w, "data: %s\n\n", string(planBytes))
		}
		flusher.Flush()

		// Warm up the Search Engine's ARP Cache
		GlobalEngine.Prepare()

		// Build IP list across all /24-aligned CIDR blocks
		targetIPs := make([]string, 0, cidrPlan.TotalHosts)
		for _, blk := range cidrPlan.Blocks {
			for i := blk.Start; i <= blk.End; i++ {
				targetIPs = append(targetIPs, fmt.Sprintf("%s.%d", blk.Subnet, i))
			}
		}

		var probeHints map[string]NativeProbeBatchHint
		var portHints map[string][]int
		if delayMs == 0 && len(targetIPs) > 0 {
			probeTimeout := timeoutMs
			maxProbeTimeout := 400
			if deepScan {
				maxProbeTimeout = 600
			}
			if probeTimeout > maxProbeTimeout {
				probeTimeout = maxProbeTimeout
			}
			// Chunk vectorized pre-sweep per <=256-IP block with adaptive concurrency for multi-subnet CIDRs
			preSweepConcurrency := computeCidrPreSweepConcurrency(len(cidrPlan.Blocks), deepScan)
			probeHints = make(map[string]NativeProbeBatchHint, len(targetIPs))
			if deepScan {
				portHints = make(map[string][]int)
			}
			var hintsMu sync.Mutex
			var preSweepWg sync.WaitGroup
			blockSem := make(chan struct{}, preSweepConcurrency)

			for _, blk := range cidrPlan.Blocks {
				if ctx.Err() != nil {
					break
				}
				blkIPs := make([]string, 0, blk.HostCount)
				for i := blk.Start; i <= blk.End; i++ {
					blkIPs = append(blkIPs, fmt.Sprintf("%s.%d", blk.Subnet, i))
				}

				preSweepWg.Add(1)
				go func(ips []string) {
					defer preSweepWg.Done()
					select {
					case blockSem <- struct{}{}:
					case <-ctx.Done():
						return
					}
					defer func() { <-blockSem }()

					probeChan := make(chan map[string]NativeProbeBatchHint, 1)
					go func(target []string) {
						if hints, ok := tryNativeProbeAsyncBatch(target, probeTimeout); ok {
							probeChan <- hints
						} else {
							probeChan <- nil
						}
					}(ips)

					select {
					case <-ctx.Done():
						return
					case hints := <-probeChan:
						if ctx.Err() != nil || hints == nil {
							return
						}
						hintsMu.Lock()
						for k, v := range hints {
							probeHints[k] = v
						}
						hintsMu.Unlock()

						if deepScan && ctx.Err() == nil {
							var liveIPs []string
							for _, ip := range ips {
								if h, exists := hints[ip]; exists && h.IsAlive {
									liveIPs = append(liveIPs, ip)
								}
							}
							if len(liveIPs) > 0 {
								deepTargetPorts := []int{80, 443, 445, 135, 139, 9100, 631, 22, 3389, 53, 554, 1883, 5000, 8080, 1900, 5353, 5355, 8000, 8443, 8899, 37777}
								iocpCap := 500
								if len(cidrPlan.Blocks) > 2 {
									iocpCap = 350
								}
								iocpTimeout := timeoutMs
								if iocpTimeout > iocpCap {
									iocpTimeout = iocpCap
								}
								if pMap, pOk := tryNativePortIocpMultiHost(liveIPs, deepTargetPorts, iocpTimeout, 256); pOk {
									hintsMu.Lock()
									for k, v := range pMap {
										portHints[k] = v
									}
									hintsMu.Unlock()
								}
							}
						}
					case <-time.After(time.Duration(probeTimeout+150) * time.Millisecond):
						// Non-blocking timeout: proceed immediately with parallel workers
					}
				}(blkIPs)
			}
			preSweepWg.Wait()
			if ctx.Err() != nil {
				return
			}
		}

		// Check if client disconnected during pre-sweep
		if ctx.Err() != nil {
			return
		}
		fmt.Fprintf(w, ": probe-ready\n\n")
		flusher.Flush()

		retryCount := 1
		if delayMs >= 100 || timeoutMs >= 1500 {
			retryCount = 2
		}
		if delayMs >= 300 && timeoutMs >= 2000 {
			retryCount = 3
		}

		sseChan := make(chan string, 1024)
		resultsChan := make(chan ScanResult, 512)
		ipChan := make(chan string, 512)
		var wg sync.WaitGroup

		writerDone := make(chan struct{})
		go func() {
			defer close(writerDone)
			for {
				select {
				case <-ctx.Done():
					return
				case msg, ok := <-sseChan:
					if !ok {
						return
					}
					fmt.Fprintf(w, "data: %s\n\n", msg)
					flusher.Flush()
				}
			}
		}()

		workerCount := computeScanWorkerCount(len(targetIPs), deepScan, delayMs)

		for worker := 0; worker < workerCount; worker++ {
			go func() {
				for ip := range ipChan {
					select {
					case sseChan <- fmt.Sprintf("{\"type\":\"scanning\",\"ip\":\"%s\"}", ip):
					default:
					}

					var pHintPtr *NativeProbeBatchHint
					if probeHints != nil {
						if h, ok := probeHints[ip]; ok {
							hCopy := h
							pHintPtr = &hCopy
						}
					}
					var prePorts []int
					hasPrePorts := false
					if portHints != nil {
						if ps, ok := portHints[ip]; ok {
							prePorts = ps
							hasPrePorts = true
						}
					}

					var res ScanResult
				retryLoop:
					for r := 0; r < retryCount; r++ {
						curHint := pHintPtr
						curPrePorts := prePorts
						curHasPrePorts := hasPrePorts
						if r > 0 {
							curHint = nil
							curHasPrePorts = false
						}
						if deepScan {
							res = scanIPWithHints(ctx, ip, timeoutMs, curHint, curPrePorts, curHasPrePorts)
						} else {
							res = scanIPQuickWithHints(ctx, ip, timeoutMs, curHint)
						}
						if res.Alive {
							break retryLoop
						}
						if r < retryCount-1 {
							select {
							case <-ctx.Done():
								break retryLoop
							case <-time.After(time.Duration(10*(r+1)) * time.Millisecond):
							}
						}
					}

					select {
					case resultsChan <- res:
					case <-ctx.Done():
					}
					wg.Done()
				}
			}()
		}

		wg.Add(1)
		go func() {
			defer wg.Done()
			for _, ip := range targetIPs {
				select {
				case <-ctx.Done():
					goto doneProducing
				default:
					wg.Add(1)
					select {
					case ipChan <- ip:
					case <-ctx.Done():
						wg.Done()
						goto doneProducing
					}
					if delayMs > 0 {
						select {
						case <-time.After(time.Duration(delayMs) * time.Millisecond):
						case <-ctx.Done():
							goto doneProducing
						}
					}
				}
			}
		doneProducing:
			close(ipChan)
		}()

		go func() {
			wg.Wait()
			close(resultsChan)
		}()

		collectedResults := make([]ScanResult, 0, len(targetIPs))
		for {
			res, ok := <-resultsChan
			if !ok {
				if ctx.Err() == nil {
					if len(collectedResults) > 0 {
						getTimelineStore().IngestScanResults(collectedResults)
					}
					select {
					case sseChan <- "{\"type\":\"complete\"}":
					case <-ctx.Done():
					}
				}
				close(sseChan)
				<-writerDone
				return
			}
			collectedResults = append(collectedResults, res)
			data, _ := json.Marshal(res)

			select {
			case sseChan <- fmt.Sprintf("{\"type\":\"result\",\"data\":%s}", string(data)):
			case <-ctx.Done():
			}
		}
	})

	http.HandleFunc("/api/portscan", edition.HandlePortScanAPI)

	// Native Modules Status Endpoint
	http.HandleFunc("/api/native-modules", handleNativeModulesAPI)

	// Native Deep Multicast Discovery Endpoint (mDNS, SSDP, LLMNR, NetBIOS)
	http.HandleFunc("/api/discovery", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodGet {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}
		parsedIP := net.ParseIP(strings.TrimSpace(r.URL.Query().Get("ip")))
		if parsedIP == nil {
			writeMainJSONError(w, http.StatusBadRequest, false, "Invalid or missing IP")
			return
		}
		ip := parsedIP.String()
		timeoutMs := 600
		if t := strings.TrimSpace(r.URL.Query().Get("timeout")); t != "" {
			parsedTimeout, err := strconv.Atoi(t)
			if err != nil {
				writeMainJSONError(w, http.StatusBadRequest, false, "Invalid timeout parameter")
				return
			}
			timeoutMs = parsedTimeout
		}
		if timeoutMs < 50 {
			timeoutMs = 50
		} else if timeoutMs > 10000 {
			timeoutMs = 10000
		}
		if res, ok := tryNativeDiscoveryProbe(ip, timeoutMs); ok && res != nil {
			json.NewEncoder(w).Encode(res)
			return
		}
		// Fallback discovery
		json.NewEncoder(w).Encode(map[string]interface{}{
			"hostname":            getHostname(r.Context(), ip),
			"modelName":           "",
			"manufacturer":        "",
			"workgroup":           "",
			"serviceType":         "",
			"protocolsDiscovered": 0,
		})
	})

	// Native Deep Protocol Banner Grabber Endpoint (HTTP, SSH, RTSP, TLS)
	http.HandleFunc("/api/banner-grab", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodGet {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}
		parsedIP := net.ParseIP(strings.TrimSpace(r.URL.Query().Get("ip")))
		if parsedIP == nil {
			writeMainJSONError(w, http.StatusBadRequest, false, "Invalid or missing IP")
			return
		}
		ip := parsedIP.String()
		port := 80
		if p := strings.TrimSpace(r.URL.Query().Get("port")); p != "" {
			parsedPort, err := strconv.Atoi(p)
			if err != nil || parsedPort < 1 || parsedPort > 65535 {
				writeMainJSONError(w, http.StatusBadRequest, false, "Invalid port number (must be 1-65535)")
				return
			}
			port = parsedPort
		}
		timeoutMs := 800
		if t := strings.TrimSpace(r.URL.Query().Get("timeout")); t != "" {
			parsedTimeout, err := strconv.Atoi(t)
			if err != nil {
				writeMainJSONError(w, http.StatusBadRequest, false, "Invalid timeout parameter")
				return
			}
			timeoutMs = parsedTimeout
		}
		if timeoutMs < 50 {
			timeoutMs = 50
		} else if timeoutMs > 10000 {
			timeoutMs = 10000
		}
		if res, ok := tryNativeDeepBannerGrab(ip, port, timeoutMs); ok && res != nil {
			json.NewEncoder(w).Encode(res)
			return
		}
		json.NewEncoder(w).Encode(map[string]interface{}{
			"serverHeader":     "",
			"htmlTitle":        "",
			"sshBanner":        "",
			"rtspServer":       "",
			"tlsSubject":       "",
			"detectedProtocol": 0,
		})
	})

	// Native OS Detection Endpoint (SYN-ACK / ICMP TTL Fingerprinting)
	http.HandleFunc("/api/os-detect", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodGet {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}
		parsedIP := net.ParseIP(strings.TrimSpace(r.URL.Query().Get("ip")))
		if parsedIP == nil {
			writeMainJSONError(w, http.StatusBadRequest, false, "Invalid or missing IP")
			return
		}
		ip := parsedIP.String()
		timeoutMs := 600
		if t := strings.TrimSpace(r.URL.Query().Get("timeout")); t != "" {
			parsedTimeout, err := strconv.Atoi(t)
			if err != nil {
				writeMainJSONError(w, http.StatusBadRequest, false, "Invalid timeout parameter")
				return
			}
			timeoutMs = parsedTimeout
		}
		if timeoutMs < 50 {
			timeoutMs = 50
		} else if timeoutMs > 10000 {
			timeoutMs = 10000
		}
		if osName, ttl, ok := tryNativePcapDetectOS(ip, 80, timeoutMs); ok && osName != "" {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"ip":        ip,
				"osName":    osName,
				"ttl":       ttl,
				"supported": true,
			})
			return
		}
		json.NewEncoder(w).Encode(map[string]interface{}{
			"ip":        ip,
			"osName":    "Standard Network Node",
			"ttl":       0,
			"supported": false,
		})
	})

	// Native ARP Spoofing Detection Endpoint
	http.HandleFunc("/api/arp-spoof-check", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodGet {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}
		ip := strings.TrimSpace(r.URL.Query().Get("ip"))
		expectedMac := strings.TrimSpace(r.URL.Query().Get("mac"))
		parsedIP := net.ParseIP(ip)
		if parsedIP == nil || expectedMac == "" {
			writeMainJSONError(w, http.StatusBadRequest, false, "Missing or invalid IP or MAC")
			return
		}
		ip = parsedIP.String()
		if alert, ok := tryNativePcapDetectArpSpoof(ip, expectedMac); ok && alert != "" {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"spoofingDetected": true,
				"alert":            alert,
			})
			return
		}
		json.NewEncoder(w).Encode(map[string]interface{}{
			"spoofingDetected": false,
			"alert":            "Normal (No ARP anomaly detected)",
		})
	})

	// Built-in Go Device Fingerprinting & Port Risk Endpoint (pure_go_engines.go)
	http.HandleFunc("/api/fingerprint", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodGet && r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}

		var inJson string
		if r.Method == http.MethodPost {
			rawJSON, status, errMsg := readStrictRawJSONObject(w, r, 4*1024*1024, true)
			if status != 0 {
				writeMainJSONError(w, status, false, errMsg)
				return
			}
			inJson = rawJSON
		}

		if inJson == "" {
			// Construct JSON safely via encoding/json to prevent JSON injection
			ip := r.URL.Query().Get("ip")
			mac := r.URL.Query().Get("mac")
			vendor := r.URL.Query().Get("vendor")
			hostname := r.URL.Query().Get("hostname")
			workgroup := r.URL.Query().Get("workgroup")
			serverHeader := r.URL.Query().Get("server")
			ttl := 0
			if t := r.URL.Query().Get("ttl"); t != "" {
				if parsedTtl, err := strconv.Atoi(strings.TrimSpace(t)); err == nil {
					ttl = parsedTtl
				}
			}
			var openPorts []int
			if portsStr := r.URL.Query().Get("ports"); portsStr != "" {
				for _, tok := range strings.Split(portsStr, ",") {
					if pNum, err := strconv.Atoi(strings.TrimSpace(tok)); err == nil && pNum >= 1 && pNum <= 65535 {
						openPorts = append(openPorts, pNum)
					}
				}
			}
			if openPorts == nil {
				openPorts = []int{}
			}
			payload := struct {
				IP           string `json:"ip"`
				MAC          string `json:"mac"`
				Vendor       string `json:"vendor"`
				Hostname     string `json:"hostname"`
				Workgroup    string `json:"workgroup"`
				ServerHeader string `json:"serverHeader"`
				TTL          int    `json:"ttl"`
				OpenPorts    []int  `json:"openPorts"`
			}{
				IP:           ip,
				MAC:          mac,
				Vendor:       vendor,
				Hostname:     hostname,
				Workgroup:    workgroup,
				ServerHeader: serverHeader,
				TTL:          ttl,
				OpenPorts:    openPorts,
			}
			if marshaled, err := json.Marshal(payload); err == nil {
				inJson = string(marshaled)
			}
		}

		res, ok := tryNativeFingerprintAnalyzeJson(inJson)
		if ok && res != nil {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": true,
				"native":  true,
				"result":  res,
			})
			return
		}

		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Failed to analyze fingerprint",
		})
	})

	// Built-in Go Subnet Topology Diff, Conflict Hash & LAA Random MAC Guard Endpoint (pure_go_engines.go)
	http.HandleFunc("/api/topology-guard", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")

		if r.Method != http.MethodGet && r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
			return
		}

		var inJson string
		if r.Method == http.MethodPost {
			rawJSON, status, errMsg := readStrictRawJSONObject(w, r, 4*1024*1024, true)
			if status != 0 {
				writeMainJSONError(w, status, false, errMsg)
				return
			}
			inJson = rawJSON
		}

		if inJson == "" {
			payload := struct {
				GatewayIP string                   `json:"gatewayIp,omitempty"`
				Current   []map[string]interface{} `json:"current"`
				Baseline  []map[string]interface{} `json:"baseline"`
			}{
				GatewayIP: r.URL.Query().Get("gatewayIp"),
				Current: []map[string]interface{}{
					{
						"ip":        r.URL.Query().Get("ip"),
						"mac":       r.URL.Query().Get("mac"),
						"hostname":  r.URL.Query().Get("hostname"),
						"vendor":    r.URL.Query().Get("vendor"),
						"openPorts": []int{80, 443},
						"isTrusted": false,
					},
				},
				Baseline: []map[string]interface{}{},
			}
			if marshaled, err := json.Marshal(payload); err == nil {
				inJson = string(marshaled)
			}
		}

		res, ok := tryNativeTopologyGuardAnalyzeJson(inJson)
		if ok && res != nil {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": true,
				"native":  true,
				"result":  res,
			})
			return
		}

		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Failed to analyze topology guard payload",
		})
	})

	// Multi-Subnet & VLAN Auto-Discovery Endpoint (v2.6.0)
	http.HandleFunc("/api/subnets/discover", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodGet {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}
		candidates := discoverLocalSubnetCandidates()
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":    true,
			"count":      len(candidates),
			"candidates": candidates,
		})
	})

	// Live Packet Telemetry & Deep Socket Profile Endpoint (Module 6 v2.6.2 + Go Fallback)
	http.HandleFunc("/api/packet-inspect", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")

		if r.Method != http.MethodGet && r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}

		ip := strings.TrimSpace(r.URL.Query().Get("ip"))
		expectedMac := strings.TrimSpace(r.URL.Query().Get("mac"))
		port := 0
		if p := r.URL.Query().Get("port"); p != "" {
			if parsedPort, err := strconv.Atoi(strings.TrimSpace(p)); err != nil || parsedPort < 0 || parsedPort > 65535 {
				writeMainJSONError(w, http.StatusBadRequest, true, "Invalid port number (must be 0-65535)")
				return
			} else {
				port = parsedPort
			}
		}
		timeoutMs := 700
		if t := strings.TrimSpace(r.URL.Query().Get("timeout")); t != "" {
			parsedTimeout, err := strconv.Atoi(t)
			if err != nil {
				writeMainJSONError(w, http.StatusBadRequest, true, "Invalid timeout parameter")
				return
			}
			timeoutMs = parsedTimeout
		}

		if r.Method == http.MethodPost {
			var body struct {
				IP          string `json:"ip"`
				ExpectedMac string `json:"expectedMac"`
				Port        int    `json:"port"`
				TimeoutMs   int    `json:"timeoutMs"`
			}
			if status, errMsg := decodeOptionalJSONBody(w, r, 64*1024, &body); status != 0 {
				writeMainJSONError(w, status, true, errMsg)
				return
			}
			if body.IP != "" {
				ip = strings.TrimSpace(body.IP)
			}
			if body.ExpectedMac != "" {
				expectedMac = strings.TrimSpace(body.ExpectedMac)
			}
			if body.Port < 0 || body.Port > 65535 {
				writeMainJSONError(w, http.StatusBadRequest, true, "Invalid port number (must be 0-65535)")
				return
			}
			if body.Port > 0 {
				port = body.Port
			}
			if body.TimeoutMs > 0 {
				timeoutMs = body.TimeoutMs
			}
		}

		parsedIP := net.ParseIP(ip)
		if parsedIP == nil || parsedIP.To4() == nil {
			writeMainJSONError(w, http.StatusBadRequest, true, "Invalid or missing IPv4 address")
			return
		}
		ip = parsedIP.String()
		if timeoutMs < 100 {
			timeoutMs = 100
		} else if timeoutMs > 5000 {
			timeoutMs = 5000
		}

		if res, ok := tryNativePcapInspectProfile(ip, expectedMac, port, timeoutMs); ok && res != nil {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": true,
				"native":  true,
				"result":  res,
			})
			return
		}

		fallbackRes := runGoPacketInspection(r.Context(), ip, expectedMac, port, timeoutMs)
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"native":  false,
			"result":  fallbackRes,
		})
	})

	// Interactive Topology Map Graph Builder & Guard Endpoint (v2.6.0)
	http.HandleFunc("/api/topology-map", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")

		if r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}

		rawJSON, status, errMsg := readStrictRawJSONObject(w, r, 4*1024*1024, false)
		if status != 0 {
			writeMainJSONError(w, status, true, errMsg)
			return
		}

		graph, ok := buildTopologyGraphResponse(rawJSON)
		if !ok {
			writeMainJSONError(w, http.StatusBadRequest, true, "Failed to construct topology map")
			return
		}
		json.NewEncoder(w).Encode(graph)
	})

	// Interactive Topology L3 Traceroute & Live Hop Diagnostic Probe Endpoints (Free / Community + Pro)
	http.HandleFunc("/api/topology-traceroute", handleTopologyTracerouteAPI)
	http.HandleFunc("/api/topology-hop-probe", handleTopologyHopProbeAPI)
	http.HandleFunc("/api/topology/discover-unmanaged-hubs", handleDiscoverUnmanagedHubsAPI)
	http.HandleFunc("/api/l2-neighbors/probe", handleL2NeighborsProbeAPI)
	http.HandleFunc("/api/autotest", handleAutoTestAPI)
	http.HandleFunc("/api/link-quality", handleLinkQualityAPI)
	http.HandleFunc("/api/diagnostics-history", handleDiagnosticsHistoryAPI)
	http.HandleFunc("/api/port-labels", handlePortLabelsAPI)
	http.HandleFunc("/api/quarantine-tags", handleQuarantineTagsAPI)

	// ============================================================================
	// v2.7.0 Device Mutation Timeline DB Endpoints
	// ============================================================================
	http.HandleFunc("/api/timeline/device", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodGet {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}
		q := r.URL.Query()
		ip := strings.TrimSpace(q.Get("ip"))
		mac := strings.TrimSpace(q.Get("mac"))
		eventType := strings.TrimSpace(q.Get("eventType"))
		limit := 200
		if lStr := strings.TrimSpace(q.Get("limit")); lStr != "" {
			if v, err := strconv.Atoi(lStr); err == nil && v > 0 && v <= 2000 {
				limit = v
			}
		}
		if ip == "" && mac == "" {
			writeMainJSONError(w, http.StatusBadRequest, true, "ip or mac query parameter is required")
			return
		}
		resp := getTimelineStore().QueryDeviceTimeline(ip, mac, eventType, limit, edition.EvaluateStatus())
		_ = json.NewEncoder(w).Encode(resp)
	})

	http.HandleFunc("/api/timeline/recent", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodGet {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}
		q := r.URL.Query()
		eventType := strings.TrimSpace(q.Get("eventType"))
		limit := 150
		if lStr := strings.TrimSpace(q.Get("limit")); lStr != "" {
			if v, err := strconv.Atoi(lStr); err == nil && v > 0 && v <= 1000 {
				limit = v
			}
		}
		st := edition.EvaluateStatus()
		events, totalMatched, truncated := getTimelineStore().QueryRecentEvents(eventType, limit, st)
		retDays, _ := resolveRetentionParams(st)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":         true,
			"tier":            st.Tier,
			"retentionDays":   retDays,
			"truncatedByTier": truncated,
			"totalMatched":    totalMatched,
			"events":          events,
		})
	})

	http.HandleFunc("/api/timeline/ingest", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}
		var payload struct {
			Results []ScanResult `json:"results"`
		}
		if status, errMsg := decodeStrictJSONBody(w, r, 4*1024*1024, &payload); status != 0 {
			writeMainJSONError(w, status, true, errMsg)
			return
		}
		count := getTimelineStore().IngestScanResults(payload.Results)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":       true,
			"emittedEvents": count,
		})
	})

	http.HandleFunc("/api/timeline/prune", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusNoContent) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}
		var req struct {
			OlderThanDays int `json:"olderThanDays"`
		}
		if status, errMsg := decodeOptionalJSONBody(w, r, 16*1024, &req); status != 0 {
			writeMainJSONError(w, status, true, errMsg)
			return
		}
		removed, remaining, err := getTimelineStore().PruneEvents(req.OlderThanDays)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":   true,
			"removed":   removed,
			"remaining": remaining,
		})
	})

	// ============================================================================
	// SNMP Switch Port & L2 Physical Mapping / Batch Control Queue Endpoints
	// ============================================================================
	http.HandleFunc("/api/snmp/vault", edition.HandleSnmpVault)
	http.HandleFunc("/api/snmp/profiles", edition.HandleSnmpProfiles)
	http.HandleFunc("/api/snmp/history", handleSnmpHistoryAPI)
	http.HandleFunc("/api/snmp/l2-map", edition.HandleSnmpL2Map)
	http.HandleFunc("/api/batch-queue/jobs", edition.HandleBatchQueueJobs)
	http.HandleFunc("/api/batch-queue/jobs/", edition.HandleBatchQueueJobAction)

	http.HandleFunc("/api/windows-util", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusOK) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")

		action := r.URL.Query().Get("action")
		enableStr := r.URL.Query().Get("enable")

		isReadOnlyQuery := action == "service-status" || (action == "autostart" && enableStr == "")
		if !isReadOnlyQuery && r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   "POST method required for Windows utility execution",
			})
			return
		}
		if isReadOnlyQuery && r.Method != http.MethodGet && r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}

		if runtime.GOOS != "windows" {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success":   true,
				"action":    action,
				"message":   "Windows legacy utility action simulated on non-Windows environment.",
				"supported": false,
			})
			return
		}

		switch action {
		case "flushdns":
			cmd := newPlatformSystemCmd(nil, "ipconfig.exe", "/flushdns")
			hideWindow(cmd)
			err := cmd.Run()
			if err != nil {
				json.NewEncoder(w).Encode(map[string]interface{}{
					"success": false,
					"error":   "Failed to flush DNS cache: " + err.Error(),
				})
				return
			}
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": true,
				"action":  "flushdns",
				"message": "DNS 캐시가 성공적으로 초기화되었습니다 (ipconfig /flushdns).",
			})

		case "ncpa.cpl":
			cmd := newPlatformSystemCmd(nil, "control.exe", "ncpa.cpl")
			hideWindow(cmd)
			_ = cmd.Start()
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": true,
				"action":  "ncpa.cpl",
				"message": "Windows 네트워크 어댑터 제어판(ncpa.cpl)을 여는 중입니다.",
			})

		case "firewall":
			ensureFirewallRulesSilently()
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": true,
				"action":  "firewall",
				"message": "Windows 방화벽 예외 규칙(netsh advfirewall)이 성공적으로 재등록되었습니다.",
			})

		case "autostart":
			exePath, err := os.Executable()
			if err != nil {
				json.NewEncoder(w).Encode(map[string]interface{}{
					"success": false,
					"error":   "Could not locate executable path",
				})
				return
			}
			appName := "Grid IP Scanner2"
			if enableStr == "true" {
				cmd := newPlatformSystemCmd(nil, "reg.exe", "add", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", appName, "/t", "REG_SZ", "/d", fmt.Sprintf("\"%s\" --tray", exePath), "/f")
				hideWindow(cmd)
				if err := cmd.Run(); err != nil {
					json.NewEncoder(w).Encode(map[string]interface{}{
						"success": false,
						"error":   "Failed to register startup registry key: " + err.Error(),
					})
					return
				}
				globalTrayMgr.refreshWindowsSystemState(true)
				syncNativeTrayVisuals()
				json.NewEncoder(w).Encode(map[string]interface{}{
					"success": true,
					"enabled": true,
					"message": "Windows 부팅 시 창 없이 트레이 조용한 시작(--tray)이 활성화되었습니다.",
				})
			} else if enableStr == "false" {
				cmd := newPlatformSystemCmd(nil, "reg.exe", "delete", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", appName, "/f")
				hideWindow(cmd)
				_ = cmd.Run()
				globalTrayMgr.refreshWindowsSystemState(true)
				syncNativeTrayVisuals()
				json.NewEncoder(w).Encode(map[string]interface{}{
					"success": true,
					"enabled": false,
					"message": "Windows 부팅 시 자동 실행 설정이 해제되었습니다.",
				})
			} else {
				cmd := newPlatformSystemCmd(nil, "reg.exe", "query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", appName)
				hideWindow(cmd)
				err := cmd.Run()
				isEnabled := (err == nil)
				json.NewEncoder(w).Encode(map[string]interface{}{
					"success": true,
					"enabled": isEnabled,
					"message": fmt.Sprintf("부팅 시 트레이 자동 시작 상태: %v", isEnabled),
				})
			}

		case "service-status":
			svcState, isInstalled, isRunning := queryWindowsServiceState()
			globalTrayMgr.mu.Lock()
			globalTrayMgr.serviceState = svcState
			globalTrayMgr.mu.Unlock()
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success":      true,
				"installed":    isInstalled,
				"running":      isRunning,
				"serviceState": svcState,
				"message":      fmt.Sprintf("24/7 윈도우 백그라운드 서비스 상태: %s", svcState),
			})

		case "service-install":
			exePath, err := os.Executable()
			if err != nil {
				json.NewEncoder(w).Encode(map[string]interface{}{
					"success": false,
					"error":   "Could not locate executable path",
				})
				return
			}
			_, alreadyInstalled, _ := queryWindowsServiceState()
			if alreadyInstalled {
				cfgCmd := newPlatformSystemCmd(nil, "sc.exe", "config", "GridIPScannerService", "binPath=", fmt.Sprintf("\"%s\" --service", exePath), "start=", "auto")
				hideWindow(cfgCmd)
				if err := cfgCmd.Run(); err != nil {
					json.NewEncoder(w).Encode(map[string]interface{}{
						"success": false,
						"error":   "윈도우 서비스 설정 업데이트 실패 (관리자 권한 확인 필요): " + err.Error(),
					})
					return
				}
			} else {
				cmd := newPlatformSystemCmd(nil, "sc.exe", "create", "GridIPScannerService", "binPath=", fmt.Sprintf("\"%s\" --service", exePath), "start=", "auto", "DisplayName=", "Grid IP Scanner2 24/7 Background Service")
				hideWindow(cmd)
				if err := cmd.Run(); err != nil {
					json.NewEncoder(w).Encode(map[string]interface{}{
						"success": false,
						"error":   "윈도우 서비스 등록 실패 (관리자 권한 확인 필요): " + err.Error(),
					})
					return
				}
			}
			startCmd := newPlatformSystemCmd(nil, "sc.exe", "start", "GridIPScannerService")
			hideWindow(startCmd)
			startErr := startCmd.Run()
			svcState, isInstalled, isRunning := queryWindowsServiceState()
			globalTrayMgr.refreshWindowsSystemState(true)
			syncNativeTrayVisuals()

			if !isRunning {
				errMsg := "윈도우 백그라운드 서비스 시작 실패 (관리자 권한 확인 필요)"
				if startErr != nil {
					errMsg += ": " + startErr.Error()
				}
				json.NewEncoder(w).Encode(map[string]interface{}{
					"success":      false,
					"installed":    isInstalled,
					"running":      isRunning,
					"serviceState": svcState,
					"error":        errMsg,
				})
				return
			}

			json.NewEncoder(w).Encode(map[string]interface{}{
				"success":      true,
				"installed":    isInstalled,
				"running":      isRunning,
				"serviceState": svcState,
				"message":      "Grid IP Scanner2 24시간 백그라운드 윈도우 서비스가 등록 및 시작되었습니다.",
			})

		case "service-stop":
			stopCmd := newPlatformSystemCmd(nil, "sc.exe", "stop", "GridIPScannerService")
			hideWindow(stopCmd)
			stopErr := stopCmd.Run()
			svcState, isInstalled, isRunning := queryWindowsServiceState()
			globalTrayMgr.refreshWindowsSystemState(true)
			syncNativeTrayVisuals()
			if stopErr != nil && isRunning {
				json.NewEncoder(w).Encode(map[string]interface{}{
					"success":      false,
					"installed":    isInstalled,
					"running":      isRunning,
					"serviceState": svcState,
					"error":        "윈도우 백그라운드 서비스 정지 실패 (관리자 권한 확인 필요): " + stopErr.Error(),
				})
				return
			}
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success":      true,
				"installed":    isInstalled,
				"running":      isRunning,
				"serviceState": svcState,
				"message":      "윈도우 백그라운드 서비스가 정지되었습니다.",
			})

		default:
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   "Unknown action: " + action,
			})
		}
	})

	http.HandleFunc("/api/exit", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusOK) {
			return
		}
		if r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}
		go func() {
			time.Sleep(500 * time.Millisecond)
			cleanupAndExit()
		}()
		w.WriteHeader(http.StatusOK)
	})

	http.HandleFunc("/api/topology-window/open", handleTopologyWindowOpenAPI)
	http.HandleFunc("/api/topology-window/focus-main", handleTopologyWindowFocusMainAPI)

	http.HandleFunc("/api/update/install", handleInAppQuietUpdateInstallAPI)

	http.HandleFunc("/api/relaunch-admin", func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusOK) {
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
			return
		}

		if runtime.GOOS == "windows" {
			exePath, err := os.Executable()
			if err != nil {
				writeMainJSONError(w, http.StatusInternalServerError, true, "Failed to get executable path: "+err.Error())
				return
			}

			exeName := filepath.Base(exePath)
			procName := strings.TrimSuffix(exeName, filepath.Ext(exeName))

			// Send success status first and flush, so client receives the OK response
			// before the backend gets terminated.
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(`{"status":"success"}`))
			if flusher, ok := w.(http.Flusher); ok {
				flusher.Flush()
			}

			// Run powershell command to:
			// 1. Wait 300ms to allow client to fully consume the HTTP response.
			// 2. Kill the previous Chromium App-Mode browser window opened by the non-admin process (using our unique GridScanner2App profile path).
			// 3. Kill all other running instances of this scanner to free up the socket port.
			// 4. Explicitly kill the current process to release the port socket.
			// 5. Relaunch the application with Administrator privileges (RunAs verb).
			safeProcName := strings.ReplaceAll(procName, "'", "''")
			safeExePath := strings.ReplaceAll(exePath, "'", "''")
			cmdStr := fmt.Sprintf("Start-Sleep -Milliseconds 300; Get-WmiObject Win32_Process -Filter \"(name='msedge.exe' or name='chrome.exe' or name='whale.exe' or name='brave.exe' or name='vivaldi.exe') and commandline like '%%GridScanner2App%%'\" -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Stop-Process -Name '%s' -Force -ErrorAction SilentlyContinue; Stop-Process -Id %d -Force -ErrorAction SilentlyContinue; Start-Process -FilePath '%s' -Verb RunAs", safeProcName, os.Getpid(), safeExePath)
			cmd := newPlatformSystemCmd(nil, "powershell.exe", "-Command", cmdStr)
			hideWindow(cmd)

			err = cmd.Start()
			if err != nil {
				fmt.Printf("Failed to elevate and restart process: %v\n", err)
			}

			// Perform immediate cleanup of temp files and exit
			go func() {
				time.Sleep(100 * time.Millisecond)
				cleanupAndExit()
			}()
			return
		} else {
			fmt.Println("Relaunch Admin requested on non-Windows environment. Simulating success.")
		}

		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"status":"success"}`))
	})

	public, err := fs.Sub(content, "dist")
	if err == nil {
		http.Handle("/", http.FileServer(http.FS(public)))
	}

	isPreview := os.Getenv("GRIDSCAN_MODE") == "preview"

	port := cliPort
	if port == "" {
		port = os.Getenv("PORT")
	}
	if port == "" {
		port = defaultPort
		if isPreview {
			port = "8080"
		}
	}
	activeListenPort = port

	listenAddr := "127.0.0.1:" + port
	if isPreview || allowLan {
		listenAddr = "0.0.0.0:" + port
	}

	// Start autonomous background monitor & headless scheduler loop across all desktop/tray/service modes
	if !isPreview {
		startAutonomousTrayLoop()
		bgStopCh := make(chan struct{})
		startBackgroundL2Monitor(bgStopCh)
	}

	var preboundListener net.Listener
	if !isPreview && !runAsService {
		ln, listenErr := net.Listen("tcp", listenAddr)
		if listenErr != nil {
			fmt.Printf("[Tray] Existing instance detected on %s (%v).\n", listenAddr, listenErr)
			if !startInTray && runtime.GOOS == "windows" {
				if !focusExistingAppWindow() {
					openAppWindow("http://127.0.0.1:" + port)
				}
			}
			return
		}
		preboundListener = ln

		// Initialize Windows Taskbar Native System Tray Icon (Shell_NotifyIconW)
		initNativeSystemTray(port)

		if startInTray {
			fmt.Println("[Tray] Started with --tray flag: staying silently in Windows system tray.")
			if runtime.GOOS == "windows" && !globalTrayMgr.getSnapshot(false).Policy.SilentBoot {
				go func() {
					time.Sleep(800 * time.Millisecond)
					showTrayBalloonNotificationWithSeverity(
						"Grid IP Scanner2 트레이 백그라운드 시작",
						"창 없이 시스템 트레이에서 24/7 침입 감시 및 예약 스케줄러를 시작했습니다.",
						"info",
					)
				}()
			}
		} else {
			go func() {
				time.Sleep(500 * time.Millisecond)
				openAppWindow("http://127.0.0.1:" + port)
			}()
		}

		// Heartbeat checker: Keep engine alive in system tray when close-to-tray is enabled
		go func() {
			if runtime.GOOS == "android" || os.Getenv("GRIDSCAN_MODE") == "mobile" {
				return
			}
			for {
				time.Sleep(5 * time.Second)
				emergencyModeMutex.Lock()
				isEmerg := emergencyMode
				emergencyModeMutex.Unlock()

				if isEmerg {
					continue
				}

				heartbeatMutex.Lock()
				elapsed := time.Since(lastHeartbeat)
				heartbeatMutex.Unlock()

				closeToTrayMutex.RLock()
				ctt := closeToTrayEnabled
				closeToTrayMutex.RUnlock()

				if elapsed > 10*time.Second {
					if ctt {
						windowConnectedMutex.Lock()
						wasConnected := windowConnected
						windowConnected = false
						windowConnectedMutex.Unlock()

						if wasConnected {
							fmt.Println("UI window disconnected. Close-to-tray enabled: 24/7 background engine remains active in system tray.")
							if runtime.GOOS == "windows" {
								showTrayBalloonNotification(
									"Grid IP Scanner2 트레이 상주 중",
									"창이 닫혔지만 24/7 백그라운드 침입 감시 및 스케줄러가 시스템 트레이에서 계속 실행 중입니다. 트레이 아이콘을 클릭하여 언제든 다시 열 수 있습니다.",
								)
							}
						}
					} else {
						fmt.Println("Close-to-tray is disabled and no heartbeat for 10s. Auto-exiting...")
						cleanupAndExit()
					}
				} else {
					windowConnectedMutex.Lock()
					windowConnected = true
					windowConnectedMutex.Unlock()
				}
			}
		}()
	}

	if runAsService && runtime.GOOS == "windows" {
		fmt.Printf("Grid IP Scanner2 starting as Windows Service on %s\n", listenAddr)
		srv := &http.Server{
			Addr:              listenAddr,
			Handler:           withLocalOriginGuard(http.DefaultServeMux),
			ReadHeaderTimeout: 10 * time.Second,
		}
		handled := runAsWindowsService("GridIPScannerService", func() {
			if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
				fmt.Printf("Service HTTP server stopped: %v\n", err)
			}
		}, func() {
			shutdownCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			_ = srv.Shutdown(shutdownCtx)
			cancel()
			cleanupTempDir()
		})
		if handled {
			return
		}
		fmt.Println("SCM connect unavailable; falling back to headless foreground service loop.")
	}

	fmt.Printf("Grid IP Scanner2 Engine starting on %s (Preview: %v, Tray: %v, Service: %v)\n", listenAddr, isPreview, startInTray, runAsService)
	srv := &http.Server{
		Addr:              listenAddr,
		Handler:           withLocalOriginGuard(http.DefaultServeMux),
		ReadHeaderTimeout: 10 * time.Second,
	}
	var serveErr error
	if preboundListener != nil {
		serveErr = srv.Serve(preboundListener)
	} else {
		serveErr = srv.ListenAndServe()
	}
	if serveErr != nil && serveErr != http.ErrServerClosed {
		fmt.Printf("Server failed: %v\n", serveErr)
	}
}


type DiscoveredSubnetCandidate struct {
	ID            string `json:"id"`
	Subnet        string `json:"subnet"`
	Start         int    `json:"start"`
	End           int    `json:"end"`
	CIDR          string `json:"cidr"`
	GatewayIP     string `json:"gatewayIp"`
	InterfaceName string `json:"interfaceName"`
	InterfaceIP   string `json:"interfaceIp"`
	VLANHint      string `json:"vlanHint,omitempty"`
	Type          string `json:"type"`
	Status        string `json:"status"`
	IsDefault     bool   `json:"isDefault"`
}

var reVlanHint = regexp.MustCompile(`(?i)(?:vlan[\s_\-:]?(\d{1,4})|\.(\d{1,4})$)`)

func discoverLocalSubnetCandidates() []DiscoveredSubnetCandidate {
	ifaces := getAllInterfaces()
	seen := make(map[string]bool)
	candidates := make([]DiscoveredSubnetCandidate, 0)

	for _, iface := range ifaces {
		if iface.Type == "loopback" || iface.IP == "" || iface.Subnet == "" {
			continue
		}
		ipObj := net.ParseIP(iface.IP).To4()
		if ipObj == nil || ipObj.IsLoopback() || strings.HasPrefix(iface.IP, "169.254.") {
			continue
		}

		cidr := iface.CIDR
		if cidr == "" {
			cidr = iface.Subnet + ".0/24"
		}
		startHost := 1
		endHost := 254
		normalizedCIDR := iface.Subnet + ".0/24"
		if _, ipnet, err := net.ParseCIDR(cidr); err == nil && ipnet != nil {
			ones, bits := ipnet.Mask.Size()
			if bits == 32 && ones >= 20 && ones <= 30 {
				if plan, pErr := ParseCIDRPlan(cidr, 1, 254); pErr == nil && len(plan.Blocks) > 0 {
					normalizedCIDR = plan.NormalizedCIDR
					// Default block slice preview uses the interface's /24 if present, else block[0]
					selectedBlk := plan.Blocks[0]
					for _, blk := range plan.Blocks {
						if blk.Subnet == iface.Subnet {
							selectedBlk = blk
							break
						}
					}
					startHost = selectedBlk.Start
					endHost = selectedBlk.End
				}
			}
		}

		key := fmt.Sprintf("%s:%s:%d-%d", iface.Subnet, normalizedCIDR, startHost, endHost)
		if seen[key] {
			continue
		}
		seen[key] = true

		vlanHint := ""
		if m := reVlanHint.FindStringSubmatch(iface.Name); len(m) > 0 {
			vid := m[1]
			if vid == "" {
				vid = m[2]
			}
			if vid != "" {
				vlanHint = "VLAN " + vid
			}
		} else if iface.Type == "virtual" {
			vlanHint = "Virtual Switch"
		} else if iface.Type == "vpn" {
			vlanHint = "VPN Tunnel"
		}

		gwIP := iface.Subnet + ".1"
		if strings.HasSuffix(iface.IP, ".1") {
			gwIP = iface.IP
		}

		candidates = append(candidates, DiscoveredSubnetCandidate{
			ID:            fmt.Sprintf("sub_%s_%d_%d", strings.ReplaceAll(iface.Subnet, ".", "_"), startHost, endHost),
			Subnet:        iface.Subnet,
			Start:         startHost,
			End:           endHost,
			CIDR:          normalizedCIDR,
			GatewayIP:     gwIP,
			InterfaceName: iface.Name,
			InterfaceIP:   iface.IP,
			VLANHint:      vlanHint,
			Type:          iface.Type,
			Status:        iface.Status,
			IsDefault:     iface.IsDefault,
		})
	}

	sort.SliceStable(candidates, func(i, j int) bool {
		if candidates[i].IsDefault != candidates[j].IsDefault {
			return candidates[i].IsDefault
		}
		if (candidates[i].Status == "up") != (candidates[j].Status == "up") {
			return candidates[i].Status == "up"
		}
		return candidates[i].Subnet < candidates[j].Subnet
	})

	return candidates
}

func runGoPacketInspection(ctx context.Context, targetIP string, expectedMac string, port int, timeoutMs int) *PacketInspectionResult {
	res := &PacketInspectionResult{
		IP:                  targetIP,
		EstimatedInitialTTL: 64,
		ArpConsistent:       true,
		CapturedVia:         "go_socket_probe",
	}

	probePorts := []int{}
	if port > 0 && port <= 65535 {
		probePorts = append(probePorts, port)
	}
	for _, p := range []int{80, 443, 22, 445, 3389, 8080} {
		if p != port {
			probePorts = append(probePorts, p)
		}
	}

	perProbeTimeout := timeoutMs
	if perProbeTimeout > 450 {
		perProbeTimeout = 450
	}
	dialer := &net.Dialer{Timeout: time.Duration(perProbeTimeout) * time.Millisecond}

	selectedPort := 0
	var samples []float64
	for _, p := range probePorts {
		t0 := time.Now()
		conn, err := dialer.DialContext(ctx, "tcp", fmt.Sprintf("%s:%d", targetIP, p))
		dt := float64(time.Since(t0).Microseconds()) / 1000.0
		if err == nil {
			conn.Close()
			selectedPort = p
			samples = append(samples, dt)
			break
		}
	}

	if selectedPort > 0 {
		res.TcpProbePort = selectedPort
		for i := 0; i < 2; i++ {
			t0 := time.Now()
			conn, err := dialer.DialContext(ctx, "tcp", fmt.Sprintf("%s:%d", targetIP, selectedPort))
			dt := float64(time.Since(t0).Microseconds()) / 1000.0
			if err == nil {
				conn.Close()
				samples = append(samples, dt)
			}
		}
	}

	liveTTL, icmpSamples, hasLiveIcmp := probeHostLiveIcmpProfile(targetIP, perProbeTimeout)
	if hasLiveIcmp && len(icmpSamples) > 0 {
		samples = append(samples, icmpSamples...)
		res.CapturedVia = "builtin_win32_icmp_raw"
	}

	if len(samples) > 0 {
		minR := samples[0]
		maxR := samples[0]
		sumR := 0.0
		for _, v := range samples {
			if v < minR {
				minR = v
			}
			if v > maxR {
				maxR = v
			}
			sumR += v
		}
		res.SampleCount = len(samples)
		res.RttMinMs = float64(int(minR*100)) / 100.0
		res.RttMaxMs = float64(int(maxR*100)) / 100.0
		res.RttAvgMs = float64(int((sumR/float64(len(samples)))*100)) / 100.0
		res.JitterMs = float64(int((maxR-minR)*100)) / 100.0
		if selectedPort > 0 {
			res.TcpHandshakeMs = res.RttAvgMs
		}
	}

	if hasLiveIcmp && liveTTL > 0 {
		res.TTL = liveTTL
		switch {
		case liveTTL <= 64:
			res.EstimatedInitialTTL = 64
		case liveTTL <= 128:
			res.EstimatedInitialTTL = 128
		default:
			res.EstimatedInitialTTL = 255
		}
		res.EstimatedHops = res.EstimatedInitialTTL - liveTTL
		if res.EstimatedHops < 0 {
			res.EstimatedHops = 0
		}
		switch res.EstimatedInitialTTL {
		case 128:
			res.TcpWindowHint = 64240
			res.OsGuess = "Windows (Live ICMP TTL)"
			res.Confidence = 88
		case 255:
			res.TcpWindowHint = 4128
			res.OsGuess = "Network Switch / Router (Live ICMP TTL)"
			res.Confidence = 86
		default:
			res.TcpWindowHint = 65160
			res.OsGuess = "Linux / UNIX / Embedded OS (Live ICMP TTL)"
			res.Confidence = 85
		}
	} else {
		// OS / TTL Signature Heuristics based on open service port & handshake profile
		switch res.TcpProbePort {
		case 445, 3389:
			res.TTL = 128
			res.EstimatedInitialTTL = 128
			res.EstimatedHops = 0
			res.TcpWindowHint = 64240
			res.OsGuess = "Windows (SMB/RDP Stack)"
			res.Confidence = 84
		case 22:
			res.TTL = 64
			res.EstimatedInitialTTL = 64
			res.EstimatedHops = 0
			res.TcpWindowHint = 65160
			res.OsGuess = "Linux / macOS / UNIX (OpenSSH)"
			res.Confidence = 82
		case 80, 443, 8080:
			res.TTL = 64
			res.EstimatedInitialTTL = 64
			res.EstimatedHops = 0
			res.TcpWindowHint = 29200
			res.OsGuess = "Embedded Linux / Network Appliance"
			res.Confidence = 72
		default:
			res.TTL = 0
			res.EstimatedInitialTTL = 64
			res.EstimatedHops = 0
			res.OsGuess = "Firewall-Hardened Host (No TCP Probe Port Open)"
			res.Confidence = 45
		}
	}

	liveMac := strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(GlobalEngine.GetMAC(targetIP)), "-", ":"))
	res.LiveMac = liveMac
	cleanLive := strings.ReplaceAll(liveMac, ":", "")
	cleanExp := strings.ToUpper(strings.ReplaceAll(strings.ReplaceAll(strings.TrimSpace(expectedMac), ":", ""), "-", ""))
	if len(cleanExp) == 12 && len(cleanLive) == 12 && cleanExp != cleanLive {
		res.ArpConsistent = false
		res.SpoofAlert = fmt.Sprintf("MAC mismatch detected (expected %s, observed %s)", expectedMac, liveMac)
	}

	return res
}

type TopologyMapHostInput struct {
	IP           string `json:"ip"`
	MAC          string `json:"mac"`
	Hostname     string `json:"hostname"`
	Vendor       string `json:"vendor"`
	DeviceType   string `json:"deviceType"`
	Latency      int    `json:"latency"`
	OpenPorts    []int  `json:"openPorts"`
	IsTrusted    bool   `json:"isTrusted"`
	IsHost       bool   `json:"isHost"`
	IsGateway    bool   `json:"isGateway"`
	IsProxyArp   bool   `json:"isProxyArp"`
	IsConflict   bool   `json:"isConflict"`
	IsSoftTrust  bool   `json:"isSoftTrust"`
	IsIntruder   bool   `json:"isIntruder"`
	VlanTag      string `json:"vlanTag,omitempty"`
}

type TopologyNodeDTO struct {
	ID            string `json:"id"`
	IP            string `json:"ip"`
	Label         string `json:"label"`
	MAC           string `json:"mac,omitempty"`
	Vendor        string `json:"vendor,omitempty"`
	Tier          string `json:"tier"` // gateway | infra | endpoint | vm
	RiskState     string `json:"riskState"` // normal | conflict | proxy_arp | soft_trust | intruder
	LatencyMs     int    `json:"latencyMs,omitempty"`
	OpenPortCount int    `json:"openPortCount"`
	AnomalyMask   uint32 `json:"anomalyMask,omitempty"`
	Reason        string `json:"reason,omitempty"`
	VlanTag       string `json:"vlanTag,omitempty"`
	IsHost        bool   `json:"isHost,omitempty"`
	ParentIP      string `json:"parentIp,omitempty"`
	HopDepth      int    `json:"hopDepth,omitempty"`
	LinkOrigin    string `json:"linkOrigin,omitempty"`
}

type TopologyEdgeDTO struct {
	ID         string `json:"id"`
	FromIP     string `json:"fromIp"`
	ToIP       string `json:"toIp"`
	Relation   string `json:"relation"` // uplink | proxy_arp_alias | conflict_alert | soft_trust_link | intruder_link
	Label      string `json:"label,omitempty"`
	LinkOrigin string `json:"linkOrigin,omitempty"`
}

func isTopologyVmMac(raw string) bool {
	var b strings.Builder
	for _, r := range raw {
		if (r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F') {
			b.WriteRune(r)
		}
	}
	clean := strings.ToUpper(b.String())
	if len(clean) < 6 {
		return false
	}
	return strings.HasPrefix(clean, "525400") ||
		strings.HasPrefix(clean, "0242") ||
		strings.HasPrefix(clean, "0A0027") ||
		strings.HasPrefix(clean, "00155D")
}

func isTopologyInfraSignature(vendor string, hostname string) bool {
	haystack := strings.ToLower(vendor + " " + hostname)
	infraKeywords := []string{
		"cisco", "hewlett", "hpe", "aruba", "fortinet", "juniper",
		"palo alto", "ahnlab", "genians", "iptime", "efm", "mikrotik",
		"ubiquiti", "unifi", "dasan", "ubiquoss", "extreme", "brocade",
		"ruckus", "meraki", "arista", "watchguard", "sonicwall",
		"netgear", "tp-link", "gateway", "router", "firewall", "switch", "core-sw", "l3-",
	}
	for _, kw := range infraKeywords {
		if strings.Contains(haystack, kw) {
			return true
		}
	}
	return false
}

func buildTopologyGraphResponse(inJson string) (map[string]interface{}, bool) {
	var req struct {
		Subnet    string                 `json:"subnet"`
		VlanTag   string                 `json:"vlanTag"`
		GatewayIP string                 `json:"gatewayIp"`
		Current   []TopologyMapHostInput `json:"current"`
		Baseline  []TopologyMapHostInput `json:"baseline"`
	}
	if err := json.Unmarshal([]byte(inJson), &req); err != nil {
		return nil, false
	}

	guardRes, _ := tryNativeTopologyGuardAnalyzeJson(inJson)
	alertByIP := make(map[string]TopologyGuardAlert)
	if guardRes != nil {
		for _, al := range guardRes.Alerts {
			alertByIP[al.IP] = al
		}
	}

	gatewayIP := strings.TrimSpace(req.GatewayIP)
	if gatewayIP == "" {
		for _, c := range req.Current {
			if c.IsGateway || strings.HasSuffix(c.IP, ".1") || strings.HasSuffix(c.IP, ".254") {
				gatewayIP = c.IP
				break
			}
		}
	}
	if gatewayIP == "" && req.Subnet != "" {
		gatewayIP = req.Subnet + ".1"
	}

	nodes := make([]TopologyNodeDTO, 0, len(req.Current)+1)
	edges := make([]TopologyEdgeDTO, 0, len(req.Current)*2)
	hasGatewayNode := false

	for _, c := range req.Current {
		if c.IP == gatewayIP {
			hasGatewayNode = true
			break
		}
	}
	if !hasGatewayNode && gatewayIP != "" {
		nodes = append(nodes, TopologyNodeDTO{
			ID:         gatewayIP,
			IP:         gatewayIP,
			Label:      "Gateway / Core Router",
			Tier:       "gateway",
			RiskState:  "normal",
			VlanTag:    req.VlanTag,
			HopDepth:   0,
			LinkOrigin: "gateway",
		})
	}

	for _, c := range req.Current {
		if c.IP == "" {
			continue
		}
		al, hasAlert := alertByIP[c.IP]
		riskState := "normal"
		if c.IsConflict || (hasAlert && (al.AnomalyMask&1) != 0) {
			riskState = "conflict"
		} else if c.IsProxyArp || (hasAlert && (al.AnomalyMask&32) != 0) {
			riskState = "proxy_arp"
		} else if c.IsSoftTrust || (hasAlert && al.IsSoftTrusted) {
			riskState = "soft_trust"
		} else if c.IsIntruder || (hasAlert && (al.AnomalyMask&16) != 0) {
			riskState = "intruder"
		} else if hasAlert && (al.AnomalyMask&2) != 0 {
			riskState = "conflict"
		}

		isLaaVM := isTopologyVmMac(c.MAC)
		tier := "endpoint"
		if c.IP == gatewayIP || c.IsGateway {
			tier = "gateway"
		} else if riskState == "proxy_arp" || isTopologyInfraSignature(c.Vendor, c.Hostname) {
			tier = "infra"
		} else if isLaaVM || strings.Contains(strings.ToLower(c.Vendor), "vmware") || strings.Contains(strings.ToLower(c.Vendor), "virtual") {
			tier = "vm"
		}

		label := c.Hostname
		if label == "" || label == "Unknown" {
			label = c.Vendor
		}
		if label == "" || label == "Unknown Vendor" {
			label = c.IP
		}

		hopDepth := 1
		parentIP := gatewayIP
		linkOrigin := "gateway"
		if c.IP == gatewayIP {
			hopDepth = 0
			parentIP = ""
		} else if riskState == "proxy_arp" {
			linkOrigin = "proxy_arp"
		}

		nodes = append(nodes, TopologyNodeDTO{
			ID:            c.IP,
			IP:            c.IP,
			Label:         label,
			MAC:           c.MAC,
			Vendor:        c.Vendor,
			Tier:          tier,
			RiskState:     riskState,
			LatencyMs:     c.Latency,
			OpenPortCount: len(c.OpenPorts),
			AnomalyMask:   al.AnomalyMask,
			Reason:        al.Reason,
			VlanTag:       c.VlanTag,
			IsHost:        c.IsHost,
			ParentIP:      parentIP,
			HopDepth:      hopDepth,
			LinkOrigin:    linkOrigin,
		})

		if c.IP != gatewayIP && gatewayIP != "" {
			rel := "uplink"
			edgeLabel := ""
			if riskState == "proxy_arp" {
				rel = "proxy_arp_alias"
				edgeLabel = "Proxy-ARP"
			} else if riskState == "conflict" {
				rel = "conflict_alert"
				edgeLabel = "Conflict"
			} else if riskState == "soft_trust" {
				rel = "soft_trust_link"
				edgeLabel = "Soft Trust"
			} else if riskState == "intruder" {
				rel = "intruder_link"
				edgeLabel = "Intruder"
			}
			edges = append(edges, TopologyEdgeDTO{
				ID:         fmt.Sprintf("%s->%s", gatewayIP, c.IP),
				FromIP:     gatewayIP,
				ToIP:       c.IP,
				Relation:   rel,
				Label:      edgeLabel,
				LinkOrigin: linkOrigin,
			})
		}
	}

	engineName := "go_topology_builder"
	var elapsedUs uint64 = 0
	if guardRes != nil {
		engineName = guardRes.Engine
		elapsedUs = guardRes.ElapsedMicroseconds
	}

	return map[string]interface{}{
		"success":             true,
		"subnet":              req.Subnet,
		"vlanTag":             req.VlanTag,
		"gatewayIp":           gatewayIP,
		"nodes":               nodes,
		"edges":               edges,
		"engine":              engineName,
		"elapsedMicroseconds": elapsedUs,
		"summary":             guardRes,
	}, true
}

func handleHeartbeatAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusOK) {
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodPost {
		writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
		return
	}
	heartbeatMutex.Lock()
	lastHeartbeat = time.Now()
	heartbeatMutex.Unlock()
	windowConnectedMutex.Lock()
	windowConnected = true
	windowConnectedMutex.Unlock()
	w.WriteHeader(http.StatusOK)
}

func handleCloseToTrayAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	if r.Method != http.MethodGet && r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Method not allowed",
		})
		return
	}

	if r.Method == http.MethodPost {
		var nextEnabled *bool
		enableStr := strings.TrimSpace(r.URL.Query().Get("enabled"))
		if enableStr != "" {
			switch strings.ToLower(enableStr) {
			case "true", "1":
				v := true
				nextEnabled = &v
			case "false", "0":
				v := false
				nextEnabled = &v
			default:
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"success": false,
					"error":   "Invalid enabled query parameter",
				})
				return
			}
		} else {
			var body struct {
				Enabled *bool `json:"enabled"`
			}
			if status, errMsg := decodeStrictJSONBody(w, r, 16*1024, &body); status != 0 {
				writeMainJSONError(w, status, true, errMsg)
				return
			}
			if body.Enabled == nil {
				writeMainJSONError(w, http.StatusBadRequest, true, "Invalid JSON payload (boolean 'enabled' required)")
				return
			}
			nextEnabled = body.Enabled
		}

		closeToTrayMutex.Lock()
		closeToTrayEnabled = *nextEnabled
		val := closeToTrayEnabled
		closeToTrayMutex.Unlock()

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"enabled": val,
		})
		return
	}

	closeToTrayMutex.RLock()
	val := closeToTrayEnabled
	closeToTrayMutex.RUnlock()

	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"enabled": val,
	})
}

func handleValidateOUIAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodGet && r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Method not allowed",
		})
		return
	}
	saveRequested := r.URL.Query().Get("save") == "true"
	if saveRequested && r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "POST method required when save=true",
		})
		return
	}

	ouiFileMutex.Lock()
	cachePath := getOUICachePath()
	var rawData []byte
	var err error

	if _, statErr := os.Stat(cachePath); statErr == nil {
		rawData, err = os.ReadFile(cachePath)
	} else if len(ouiData) > 0 {
		rawData = []byte(ouiData)
	}
	ouiFileMutex.Unlock()

	if err != nil || len(rawData) == 0 {
		w.WriteHeader(http.StatusNotFound)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "OUI database file not found for validation",
		})
		return
	}

	// Pure-Go OUI validation and deduplication
	lines := strings.Split(string(rawData), "\n")
	valid := 0
	duplicates := 0
	malformed := 0
	seen := make(map[string]bool)
	var sanitizedLines []string

	for _, l := range lines {
		trimmed := strings.TrimSpace(l)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		parts := strings.SplitN(trimmed, "\t", 2)
		if len(parts) == 2 {
			prefix := strings.ToUpper(strings.TrimSpace(parts[0]))
			vendor := strings.TrimSpace(parts[1])
			if prefix == "" || vendor == "" {
				malformed++
				continue
			}
			if seen[prefix] {
				duplicates++
			} else {
				seen[prefix] = true
				valid++
				sanitizedLines = append(sanitizedLines, prefix+"\t"+vendor)
			}
		} else {
			malformed++
		}
	}

	if saveRequested && len(sanitizedLines) > 0 {
		ouiFileMutex.Lock()
		writeErr := os.WriteFile(cachePath, []byte(strings.Join(sanitizedLines, "\n")+"\n"), 0644)
		if writeErr != nil {
			ouiFileMutex.Unlock()
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   "Failed to save sanitized OUI cache: " + writeErr.Error(),
			})
			return
		}
		initOUIProvider()
		ouiFileMutex.Unlock()
	}

	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success":           true,
		"engine":            "Go Built-in OUI Validator",
		"dllLoaded":         false,
		"totalLines":        len(lines),
		"validEntries":      valid,
		"duplicatesRemoved": duplicates,
		"malformedLines":    malformed,
		"message":           fmt.Sprintf("OUI 무결성 검증 완료 (Go 내장): %d개 정상 항목, %d개 중복 감지, %d개 오류 제외", valid, duplicates, malformed),
	})
}

func handleInfoAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "GET, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Method not allowed",
		})
		return
	}
	ip, subnet := getLocalIP()
	interfaces := getAllInterfaces()

	ouiMutex.RLock()
	ouiCount := 0
	if currentOUIProvider != nil {
		ouiCount = currentOUIProvider.EntryCount()
	}
	source := currentOUISource
	ouiMutex.RUnlock()

	compName, _ := os.Hostname()
	if compName == "" {
		compName = "Unknown PC"
	}

	cachePath := getOUICachePath()
	dbLocation := "내장 OUI 데이터베이스 (master_oui.txt)"
	if strings.Contains(source, "Local Cache") {
		dbLocation = cachePath
	}

	_ = json.NewEncoder(w).Encode(LocalInfo{
		IP:                  ip,
		Subnet:              subnet,
		Interfaces:          interfaces,
		IsAdmin:             isRunningAsAdmin(),
		OUICount:            ouiCount,
		OUISource:           source,
		OUICachePath:        cachePath,
		OUIDatabaseLocation: dbLocation,
		ComputerName:        compName,
		DesktopRuntime:      isDesktopRuntimeHost(),
	})
}

func isDesktopRuntimeHost() bool {
	if runtime.GOOS == "android" {
		return false
	}
	mode := strings.ToLower(strings.TrimSpace(os.Getenv("GRIDSCAN_MODE")))
	if mode == "preview" || mode == "mobile" {
		return false
	}
	return runtime.GOOS == "windows" || runtime.GOOS == "darwin" || runtime.GOOS == "linux"
}

func handleTopologyWindowOpenAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_, _ = w.Write([]byte(`{"success":false,"error":"Method not allowed"}`))
		return
	}
	if !isDesktopRuntimeHost() {
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Desktop runtime only",
		})
		return
	}

	if focusExistingTopologyWindow() {
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"mode":    "focused",
		})
		return
	}

	portToUse := strings.TrimSpace(activeListenPort)
	if portToUse == "" {
		portToUse = defaultPort
	}
	targetURL := fmt.Sprintf("http://127.0.0.1:%s/?window=topology", portToUse)
	go openAppWindow(targetURL)

	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"mode":    "opened",
		"url":     targetURL,
	})
}

func handleTopologyWindowFocusMainAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_, _ = w.Write([]byte(`{"success":false,"error":"Method not allowed"}`))
		return
	}
	if !isDesktopRuntimeHost() {
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Desktop runtime only",
		})
		return
	}

	if !focusExistingAppWindow() {
		portToUse := strings.TrimSpace(activeListenPort)
		if portToUse == "" {
			portToUse = defaultPort
		}
		go openAppWindow("http://127.0.0.1:" + portToUse)
	}

	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
	})
}

func handleNativeModulesAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "GET, OPTIONS", http.StatusNoContent) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Method not allowed",
		})
		return
	}
	_ = json.NewEncoder(w).Encode(getNativeModulesStatus())
}

func sanitizeWindowsConsoleTitle(raw string) string {
	cleaned := strings.NewReplacer(
		"&", " ",
		"|", " ",
		"<", " ",
		">", " ",
		"^", " ",
		"(", "[",
		")", "]",
		`"`, "",
		"%", "",
		"!", "",
		"\r", " ",
		"\n", " ",
	).Replace(strings.TrimSpace(raw))
	cleaned = strings.Join(strings.Fields(cleaned), " ")
	if cleaned == "" {
		return "Grid IP Scanner2"
	}
	return cleaned
}

func quoteWindowsCmdToken(arg string) string {
	if arg == "" {
		return `""`
	}
	if !strings.ContainsAny(arg, " \t\n\v\"&|<>^()%!") {
		return arg
	}
	escaped := strings.ReplaceAll(arg, `"`, `\"`)
	return `"` + escaped + `"`
}

func formatWindowsCmdShellExecuteParams(title, toolExe string, toolArgs ...string) string {
	safeTitle := sanitizeWindowsConsoleTitle(title)
	parts := make([]string, 0, len(toolArgs)+1)
	parts = append(parts, `"`+strings.ReplaceAll(toolExe, `"`, "")+`"`)
	for _, a := range toolArgs {
		parts = append(parts, quoteWindowsCmdToken(a))
	}
	inner := fmt.Sprintf("title %s & %s", safeTitle, strings.Join(parts, " "))
	return fmt.Sprintf(`/s /k "%s"`, inner)
}

func formatWindowsConsoleCmdLine(cmdExe, title, toolExe string, toolArgs ...string) string {
	return fmt.Sprintf(`"%s" %s`, strings.ReplaceAll(cmdExe, `"`, ""), formatWindowsCmdShellExecuteParams(title, toolExe, toolArgs...))
}

var errNativeLauncherUnavailable = errors.New("native Windows remote launcher unavailable on this platform")

func handleRemoteActionAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "POST method required",
		})
		return
	}

	action := strings.TrimSpace(r.URL.Query().Get("action"))
	rawIP := strings.TrimSpace(r.URL.Query().Get("ip"))
	rawPort := strings.TrimSpace(r.URL.Query().Get("port"))

	parsedIP := net.ParseIP(rawIP)
	if parsedIP == nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Invalid or missing IP address",
		})
		return
	}
	ip := parsedIP.String()

	port := ""
	if rawPort != "" {
		parsedPort, err := strconv.Atoi(rawPort)
		if err != nil || parsedPort < 1 || parsedPort > 65535 {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   "Invalid port number (must be 1-65535)",
			})
			return
		}
		port = strconv.Itoa(parsedPort)
	}

	var cmdStr string
	var msg string

	switch action {
	case "rdp":
		rdpTarget := ip
		if port != "" && port != "3389" {
			rdpTarget = fmt.Sprintf("%s:%s", ip, port)
		}
		cmdStr = fmt.Sprintf("mstsc.exe /v:%s", rdpTarget)
		msg = fmt.Sprintf("원격 데스크톱(mstsc.exe /v:%s)을 실행합니다.", rdpTarget)
	case "smb":
		cmdStr = fmt.Sprintf("explorer.exe \\\\%s", ip)
		msg = fmt.Sprintf("Windows 탐색기로 SMB 공유 폴더(\\\\%s)를 엽니다.", ip)
	case "ssh":
		if port != "" && port != "22" {
			cmdStr = fmt.Sprintf("ssh -p %s root@%s", port, ip)
		} else {
			cmdStr = fmt.Sprintf("ssh root@%s", ip)
		}
		msg = fmt.Sprintf("터미널 SSH 세션을 호출합니다: %s", cmdStr)
	case "ping":
		cmdStr = fmt.Sprintf("ping -t %s", ip)
		msg = fmt.Sprintf("연속 Ping 콘솔을 엽니다: %s", cmdStr)
	case "traceroute":
		cmdStr = fmt.Sprintf("tracert -d %s", ip)
		msg = fmt.Sprintf("경로 추적(Traceroute) 콘솔을 엽니다: %s", cmdStr)
	default:
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Unsupported action",
		})
		return
	}

	if err := launchRemoteActionPlatform(action, ip, port); err != nil {
		if errors.Is(err, errNativeLauncherUnavailable) {
			w.WriteHeader(http.StatusNotImplemented)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"success":             false,
				"fallbackRecommended": true,
				"action":              action,
				"command":             cmdStr,
				"error":               fmt.Sprintf("브라우저/플랫폼 기본 핸들러 폴백 필요 (%s)", cmdStr),
			})
			return
		}
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"action":  action,
			"command": cmdStr,
			"error":   fmt.Sprintf("시스템 도구 실행 실패 (%s): %v", cmdStr, err),
		})
		return
	}

	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"action":  action,
		"command": cmdStr,
		"message": msg,
	})
}

var reSemVerSafe = regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+(?:[-.][0-9A-Za-z.-]+)?$`)

func isAllowedGitHubReleaseHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	switch h {
	case "github.com",
		"objects.githubusercontent.com",
		"release-assets.githubusercontent.com",
		"github-releases.githubusercontent.com",
		"codeload.github.com":
		return true
	default:
		return false
	}
}

func validateGitHubInstallerURL(rawUrl, fallbackVersion string) (string, error) {
	candidate := strings.TrimSpace(rawUrl)
	if candidate == "" {
		ver := strings.TrimPrefix(strings.TrimSpace(fallbackVersion), "v")
		ver = strings.TrimPrefix(ver, "V")
		if !reSemVerSafe.MatchString(ver) {
			return "", fmt.Errorf("invalid release version")
		}
		candidate = fmt.Sprintf(
			"https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v%s/Grid_IP_Scanner2_v%s_Setup.exe",
			ver, ver,
		)
	}
	parsed, err := url.Parse(candidate)
	if err != nil {
		return "", fmt.Errorf("invalid installer URL")
	}
	if !strings.EqualFold(parsed.Scheme, "https") {
		return "", fmt.Errorf("only HTTPS GitHub release URLs are allowed")
	}
	if parsed.User != nil {
		return "", fmt.Errorf("URL userinfo is not allowed")
	}
	if port := parsed.Port(); port != "" && port != "443" {
		return "", fmt.Errorf("non-standard HTTPS port is not allowed: %s", port)
	}
	host := strings.ToLower(parsed.Hostname())
	if !isAllowedGitHubReleaseHost(host) {
		return "", fmt.Errorf("untrusted host: %s", host)
	}
	if host == "github.com" && !strings.HasPrefix(parsed.Path, "/AhBiYout-all/grid-ip-scanner2/") {
		return "", fmt.Errorf("repository mismatch")
	}
	baseLower := strings.ToLower(parsed.Path)
	if slash := strings.LastIndex(baseLower, "/"); slash >= 0 {
		baseLower = baseLower[slash+1:]
	}
	if !strings.HasSuffix(baseLower, ".exe") || !strings.Contains(baseLower, "setup") {
		return "", fmt.Errorf("URL must point to a Windows Setup .exe installer")
	}
	return parsed.String(), nil
}

func buildQuietAutoUpdateLaunchCommand(setupExePath string) string {
	safePath := strings.ReplaceAll(setupExePath, `'`, `''`)
	return fmt.Sprintf(
		"Start-Sleep -Milliseconds 350; try { Start-Process -FilePath '%s' -ArgumentList '/VERYSILENT','/NORESTART','/SUPPRESSMSGBOXES','/AUTOUPDATE' -Verb RunAs -Wait } finally { Remove-Item -LiteralPath '%s' -Force -ErrorAction SilentlyContinue }",
		safePath, safePath,
	)
}

var (
	quietUpdateTargetOS    = func() string { return runtime.GOOS }
	quietUpdateValidateURL = validateGitHubInstallerURL
	quietUpdateHTTPClient  = func() *http.Client {
		return &http.Client{
			Timeout: 3 * time.Minute,
			CheckRedirect: func(redirReq *http.Request, via []*http.Request) error {
				if len(via) >= 8 {
					return fmt.Errorf("too many redirects")
				}
				if !strings.EqualFold(redirReq.URL.Scheme, "https") || !isAllowedGitHubReleaseHost(redirReq.URL.Hostname()) {
					return fmt.Errorf("redirected to disallowed host: %s", redirReq.URL.Hostname())
				}
				return nil
			},
		}
	}
	quietUpdateLauncher = func(psScript string) error {
		cmd := newPlatformSystemCmd(nil, "powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", psScript)
		markDetachedProcess(cmd)
		return cmd.Start()
	}
)

func handleInAppQuietUpdateInstallAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
		return
	}

	var req struct {
		DownloadURL string `json:"downloadUrl"`
		Version     string `json:"version"`
	}
	if status, errMsg := decodeStrictJSONBody(w, r, 64*1024, &req); status != 0 {
		writeMainJSONError(w, status, true, errMsg)
		return
	}

	if quietUpdateTargetOS() != "windows" {
		w.WriteHeader(http.StatusNotImplemented)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":     false,
			"unsupported": true,
			"error":       "In-app silent installer execution is supported on Windows desktop only.",
		})
		return
	}

	resolvedURL, err := quietUpdateValidateURL(req.DownloadURL, req.Version)
	if err != nil {
		writeMainJSONError(w, http.StatusBadRequest, true, err.Error())
		return
	}

	client := quietUpdateHTTPClient()
	dlReq, err := http.NewRequestWithContext(r.Context(), http.MethodGet, resolvedURL, nil)
	if err != nil {
		writeMainJSONError(w, http.StatusBadRequest, true, "Failed to build installer request")
		return
	}
	dlReq.Header.Set("User-Agent", "Grid-IP-Scanner2-InAppUpdater")

	resp, err := client.Do(dlReq)
	if err != nil {
		writeMainJSONError(w, http.StatusBadGateway, true, "Failed to download installer: "+err.Error())
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		writeMainJSONError(w, http.StatusBadGateway, true, fmt.Sprintf("GitHub download returned status %d", resp.StatusCode))
		return
	}

	const maxInstallerBytes = 300 * 1024 * 1024
	if resp.ContentLength > maxInstallerBytes {
		writeMainJSONError(w, http.StatusBadGateway, true, "Installer payload exceeds maximum allowed size")
		return
	}

	tmpFile, err := os.CreateTemp("", "Grid_IP_Scanner2_AutoUpdate_*_Setup.exe")
	if err != nil {
		writeMainJSONError(w, http.StatusInternalServerError, true, "Failed to allocate temporary installer path: "+err.Error())
		return
	}
	tmpPath := tmpFile.Name()

	n, copyErr := io.Copy(tmpFile, io.LimitReader(resp.Body, maxInstallerBytes+1))
	closeErr := tmpFile.Close()
	if copyErr != nil || closeErr != nil || n <= 65536 || n > maxInstallerBytes {
		_ = os.Remove(tmpPath)
		writeMainJSONError(w, http.StatusBadGateway, true, "Downloaded installer payload is incomplete or exceeds limit")
		return
	}

	// Verify PE executable magic bytes ('MZ') before spawning
	var peMagic [2]byte
	if f, openErr := os.Open(tmpPath); openErr == nil {
		_, _ = io.ReadFull(f, peMagic[:])
		_ = f.Close()
	}
	if peMagic[0] != 'M' || peMagic[1] != 'Z' {
		_ = os.Remove(tmpPath)
		writeMainJSONError(w, http.StatusBadGateway, true, "Downloaded asset is not a valid Windows executable")
		return
	}

	psScript := buildQuietAutoUpdateLaunchCommand(tmpPath)
	if startErr := quietUpdateLauncher(psScript); startErr != nil {
		_ = os.Remove(tmpPath)
		writeMainJSONError(w, http.StatusInternalServerError, true, "Failed to start quiet installer: "+startErr.Error())
		return
	}

	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"status":  "launching_quiet_update",
		"message": "기존 앱을 종료하고 조용한 업데이트 설치를 시작합니다.",
	})
	if flusher, ok := w.(http.Flusher); ok {
		flusher.Flush()
	}
}



