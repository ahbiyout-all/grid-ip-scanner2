package main

import (
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

type StorageBindingInfo struct {
	MediaType            string `json:"mediaType"` // "removable_usb" | "fixed_disk" | "network_share" | "unknown"
	DeviceLabel          string `json:"deviceLabel"`
	BusType              string `json:"busType"`
	VendorID             string `json:"vendorId,omitempty"`
	ProductID            string `json:"productId,omitempty"`
	Model                string `json:"model,omitempty"`
	SerialNumber         string `json:"-"` // Never expose raw hardware serial in JSON API responses
	HasHardwareSerial    bool   `json:"hasHardwareSerial"`
	FingerprintHash      string `json:"fingerprintHash"`
	FingerprintShort     string `json:"fingerprintShort"`
	StrictOnlineCapHours int    `json:"strictOnlineCapHours,omitempty"`
}

func (hw StorageBindingInfo) MediaTypeLabel() string {
	switch hw.MediaType {
	case "removable_usb":
		return "정품 USB 하드웨어"
	case "fixed_disk":
		return "PC 고정 디스크"
	case "network_share":
		return "네트워크 공유 드라이브"
	default:
		return "실행 매체"
	}
}

type LicenseFeatures struct {
	VisualGrid             bool `json:"visualGrid"`
	FastPing               bool `json:"fastPing"`
	OUILookup              bool `json:"ouiLookup"`
	PortScanDeep           bool `json:"portScanDeep"`
	DiffCompare            bool `json:"diffCompare"`
	AutoMonitor            bool `json:"autoMonitor"`
	ExportReport           bool `json:"exportReport"`
	MultiSubnet            bool `json:"multiSubnet"`
	RemoteBoot             bool `json:"remoteBoot"`
	IntruderDetection      bool `json:"intruderDetection"`
	VariableCidrPro        bool `json:"variableCidrPro"`
	VariableCidrEnterprise bool `json:"variableCidrEnterprise"`
	DeviceTimelinePro      bool `json:"deviceTimelinePro"`
	SnmpL2Mapping          bool `json:"snmpL2Mapping"`
	BatchOpsQueue          bool `json:"batchOpsQueue"`
	MaxCidrPrefix          int  `json:"maxCidrPrefix"`
	TimelineRetentionDays  int  `json:"timelineRetentionDays"`
	SnmpL2MaxSwitches      int  `json:"snmpL2MaxSwitches"`
	BatchQueueMaxTargets   int  `json:"batchQueueMaxTargets"`
}

type DuplicateSeatConflict struct {
	Detected     bool   `json:"detected"`
	ConflictHost string `json:"conflictHost,omitempty"`
	ConflictIP   string `json:"conflictIp,omitempty"`
	DetectedAt   string `json:"detectedAt,omitempty"`
	Message      string `json:"message,omitempty"`
}

type LicenseStatusResponse struct {
	Edition              string                 `json:"edition,omitempty"`
	Tier                 string                 `json:"tier"`
	LicenseType          string                 `json:"licenseType,omitempty"`
	LicensedTo           string                 `json:"licensedTo"`
	LicenseKey           string                 `json:"licenseKey,omitempty"`
	LicenseID            string                 `json:"licenseId,omitempty"`
	IssuedAt             string                 `json:"issuedAt,omitempty"`
	ExpiresAt            string                 `json:"expiresAt,omitempty"`
	MaxSubnets           int                    `json:"maxSubnets"`
	Features             LicenseFeatures        `json:"features"`
	BindingStatus        string                 `json:"bindingStatus"`
	BindingReason        string                 `json:"bindingReason"`
	BoundMediaType       string                 `json:"boundMediaType"`
	BoundDeviceLabel     string                 `json:"boundDeviceLabel"`
	BindingHashShort     string                 `json:"bindingHashShort"`
	HasHardwareSerial    bool                   `json:"hasHardwareSerial"`
	LeaseIssuedAt        string                 `json:"leaseIssuedAt,omitempty"`
	LeaseExpiresAt       string                 `json:"leaseExpiresAt,omitempty"`
	OfflineGraceDaysLeft int                    `json:"offlineGraceDaysLeft,omitempty"`
	HybridMode           string                 `json:"hybridMode"`
	SignatureVerified    bool                   `json:"signatureVerified"`
	DuplicateConflict    *DuplicateSeatConflict `json:"duplicateConflict,omitempty"`
	BackendAuthoritative bool                   `json:"backendAuthoritative"`
	TrialUsed            bool                   `json:"trialUsed"`
	TrialActivatedAt     string                 `json:"trialActivatedAt,omitempty"`
	LastError            string                 `json:"lastError,omitempty"`
	Binding              StorageBindingInfo     `json:"binding"`
}

type SnmpL2CredentialInput struct {
	IP                  string   `json:"ip"`
	Name                string   `json:"name,omitempty"`
	Version             string   `json:"version"`
	Community           string   `json:"community,omitempty"`
	FallbackCommunities []string `json:"fallbackCommunities,omitempty"`
	V3Username          string   `json:"v3Username,omitempty"`
	V3SecLevel          string   `json:"v3SecLevel,omitempty"`
	V3AuthProto         string   `json:"v3AuthProto,omitempty"`
	V3AuthPass          string   `json:"v3AuthPass,omitempty"`
	V3PrivProto         string   `json:"v3PrivProto,omitempty"`
	V3PrivPass          string   `json:"v3PrivPass,omitempty"`
	V3ContextName       string   `json:"v3ContextName,omitempty"`
	ProfileID           string   `json:"profileId,omitempty"`
	FallbackProfileIDs  []string `json:"fallbackProfileIds,omitempty"`
	SaveInMemoryVault   bool     `json:"saveInMemoryVault,omitempty"`
}

type SnmpVaultEntrySummary struct {
	IP            string `json:"ip"`
	Name          string `json:"name,omitempty"`
	Version       string `json:"version"`
	V3SecLevel    string `json:"v3SecLevel,omitempty"`
	V3AuthProto   string `json:"v3AuthProto,omitempty"`
	V3PrivProto   string `json:"v3PrivProto,omitempty"`
	V3ContextName string `json:"v3ContextName,omitempty"`
	FallbackCount int    `json:"fallbackCount,omitempty"`
	ProfileID     string `json:"profileId,omitempty"`
	HasCredential bool   `json:"hasCredential"`
	UpdatedAtMs   int64  `json:"updatedAtMs"`
}

type SnmpAuthProfileInput struct {
	ID                  string   `json:"id,omitempty"`
	Name                string   `json:"name"`
	Version             string   `json:"version"`
	Community           string   `json:"community,omitempty"`
	FallbackCommunities []string `json:"fallbackCommunities,omitempty"`
	V3Username          string   `json:"v3Username,omitempty"`
	V3SecLevel          string   `json:"v3SecLevel,omitempty"`
	V3AuthProto         string   `json:"v3AuthProto,omitempty"`
	V3AuthPass          string   `json:"v3AuthPass,omitempty"`
	V3PrivProto         string   `json:"v3PrivProto,omitempty"`
	V3PrivPass          string   `json:"v3PrivPass,omitempty"`
	V3ContextName       string   `json:"v3ContextName,omitempty"`
}

type SnmpAuthProfileSummary struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	Version       string `json:"version"`
	V3SecLevel    string `json:"v3SecLevel,omitempty"`
	V3AuthProto   string `json:"v3AuthProto,omitempty"`
	V3PrivProto   string `json:"v3PrivProto,omitempty"`
	V3ContextName string `json:"v3ContextName,omitempty"`
	FallbackCount int    `json:"fallbackCount,omitempty"`
	HasCredential bool   `json:"hasCredential"`
	UpdatedAtMs   int64  `json:"updatedAtMs"`
}

type SnmpL2PortMapping struct {
	MAC                   string `json:"mac"`
	IP                    string `json:"ip,omitempty"`
	Hostname              string `json:"hostname,omitempty"`
	Vendor                string `json:"vendor,omitempty"`
	SwitchIP              string `json:"switchIp"`
	SwitchName            string `json:"switchName"`
	IfIndex               int    `json:"ifIndex"`
	PortName              string `json:"portName"`
	VlanID                int    `json:"vlanId,omitempty"`
	OperStatus            string `json:"operStatus,omitempty"`
	SpeedMbps             int    `json:"speedMbps,omitempty"`
	MacCountOnPort        int    `json:"macCountOnPort"`
	IsUplink              bool   `json:"isUplink"`
	HasLldpNeighbor       bool   `json:"hasLldpNeighbor,omitempty"`
	IsUnmanagedHubSuspect bool   `json:"isUnmanagedHubSuspect,omitempty"`
}

type SnmpHubPortInfo struct {
	IfIndex               int    `json:"ifIndex"`
	PortName              string `json:"portName"`
	NormalizedPort        string `json:"normalizedPort,omitempty"`
	IfDescr               string `json:"ifDescr,omitempty"`
	Alias                 string `json:"alias,omitempty"`
	MacAddress            string `json:"macAddress,omitempty"`
	AdminStatus           string `json:"adminStatus,omitempty"`
	OperStatus            string `json:"operStatus"`
	SpeedMbps             int      `json:"speedMbps"`
	NativeVlanID          int      `json:"nativeVlanId,omitempty"`
	TaggedVlanIDs         []int    `json:"taggedVlanIds,omitempty"`
	IsTrunk               bool     `json:"isTrunk,omitempty"`
	IsUplink              bool   `json:"isUplink,omitempty"`
	IsLagMember           bool   `json:"isLagMember,omitempty"`
	LagParentPort         string `json:"lagParentPort,omitempty"`
	HasLldpNeighbor       bool   `json:"hasLldpNeighbor,omitempty"`
	IsUnmanagedHubSuspect bool   `json:"isUnmanagedHubSuspect,omitempty"`
	MacCount              int    `json:"macCount"`
	InOctets              uint64 `json:"inOctets,omitempty"`
	OutOctets             uint64 `json:"outOctets,omitempty"`
	InErrors              uint64 `json:"inErrors,omitempty"`
	OutErrors             uint64 `json:"outErrors,omitempty"`
	InDiscards            uint64 `json:"inDiscards,omitempty"`
	OutDiscards           uint64 `json:"outDiscards,omitempty"`
	PoeStatus             string   `json:"poeStatus,omitempty"`
	PoePowerMw            int      `json:"poePowerMw,omitempty"`
	Duplex                string   `json:"duplex,omitempty"`
	OpticalRxDbm          *float64 `json:"opticalRxDbm,omitempty"`
	OpticalTxDbm          *float64 `json:"opticalTxDbm,omitempty"`
	OpticalSource         string   `json:"opticalSource,omitempty"`
	TdrStatus             string   `json:"tdrStatus,omitempty"`
	TdrLengthMeters       int      `json:"tdrLengthMeters,omitempty"`
	FcsErrors             uint64   `json:"fcsErrors,omitempty"`
	AlignmentErrors       uint64   `json:"alignmentErrors,omitempty"`
	LateCollisions        uint64   `json:"lateCollisions,omitempty"`
}

type SnmpHubVlanInfo struct {
	VlanID    int    `json:"vlanId"`
	Name      string `json:"name,omitempty"`
	PortCount int    `json:"portCount"`
	MacCount  int    `json:"macCount"`
}

type SnmpHubArpEntry struct {
	IP          string `json:"ip"`
	MAC         string `json:"mac"`
	IfIndex     int    `json:"ifIndex,omitempty"`
	PortName    string `json:"portName,omitempty"`
	EntryType   string `json:"entryType,omitempty"`
	Hostname    string `json:"hostname,omitempty"`
	InLocalScan bool   `json:"inLocalScan,omitempty"`
}

type SnmpHubRouteEntry struct {
	Destination string `json:"destination"`
	Mask        string `json:"mask"`
	CIDR        string `json:"cidr"`
	NextHop     string `json:"nextHop"`
	IfIndex     int    `json:"ifIndex,omitempty"`
	PortName    string `json:"portName,omitempty"`
	Protocol    string `json:"protocol,omitempty"`
	RouteType   string `json:"routeType,omitempty"`
	Metric      int    `json:"metric,omitempty"`
}

type SnmpL2LldpNeighbor struct {
	Protocol           string `json:"protocol,omitempty"`
	LocalIfIndex       int    `json:"localIfIndex,omitempty"`
	LocalPort          string `json:"localPort"`
	RemoteSysName      string `json:"remoteSysName"`
	RemotePort         string `json:"remotePort"`
	RemotePortDesc     string `json:"remotePortDesc,omitempty"`
	RemoteManagementIP string `json:"remoteManagementIp,omitempty"`
	RemotePlatform     string `json:"remotePlatform,omitempty"`
}

type SnmpL2SwitchSummary struct {
	SwitchIP         string               `json:"switchIp"`
	SysName          string               `json:"sysName"`
	SysDescr         string               `json:"sysDescr,omitempty"`
	SysObjectID      string               `json:"sysObjectId,omitempty"`
	VendorID         int                  `json:"vendorId,omitempty"`
	VendorName       string               `json:"vendorName,omitempty"`
	ProductFamily    string               `json:"productFamily,omitempty"`
	HardwareModel    string               `json:"hardwareModel,omitempty"`
	FirmwareVersion  string               `json:"firmwareVersion,omitempty"`
	SerialNumber     string               `json:"serialNumber,omitempty"`
	StackMemberCount int                  `json:"stackMemberCount,omitempty"`
	PerVlanWalkUsed  bool                 `json:"perVlanWalkUsed,omitempty"`
	PolledVlanIDs    []int                `json:"polledVlanIds,omitempty"`
	VlanFdbPartial   bool                 `json:"vlanFdbPartial,omitempty"`
	DeviceRole       string               `json:"deviceRole,omitempty"`
	SnmpVersion      string               `json:"snmpVersion,omitempty"`
	UptimeSeconds    uint64               `json:"uptimeSeconds,omitempty"`
	IpForwarding     bool                 `json:"ipForwarding,omitempty"`
	TotalPorts      int                  `json:"totalPorts"`
	UpPortCount     int                  `json:"upPortCount,omitempty"`
	MappedMacCount  int                  `json:"mappedMacCount"`
	TotalFdbCount   int                  `json:"totalFdbCount,omitempty"`
	TotalArpCount   int                  `json:"totalArpCount,omitempty"`
	TotalRouteCount int                  `json:"totalRouteCount,omitempty"`
	UplinkPorts     []string             `json:"uplinkPorts"`
	LldpNeighbors   []SnmpL2LldpNeighbor `json:"lldpNeighbors"`
	Ports           []SnmpHubPortInfo    `json:"ports,omitempty"`
	Vlans           []SnmpHubVlanInfo    `json:"vlans,omitempty"`
	FdbEntries      []SnmpL2PortMapping  `json:"fdbEntries,omitempty"`
	ArpEntries         []SnmpHubArpEntry    `json:"arpEntries,omitempty"`
	Routes             []SnmpHubRouteEntry  `json:"routes,omitempty"`
	PoeBudgetWatts     float64              `json:"poeBudgetWatts,omitempty"`
	PoeAllocatedWatts  float64              `json:"poeAllocatedWatts,omitempty"`
	MatchedProfileName string               `json:"matchedProfileName,omitempty"`
	Error              string               `json:"error,omitempty"`
	DurationMs         int64                `json:"durationMs"`
}

type SnmpL2MappingResult struct {
	Success     bool                         `json:"success"`
	MappedAtMs  int64                        `json:"mappedAtMs"`
	Switches    []SnmpL2SwitchSummary        `json:"switches"`
	Mappings    []SnmpL2PortMapping          `json:"mappings"`
	HostMapByIP map[string]SnmpL2PortMapping `json:"hostMapByIp"`
	Error       string                       `json:"error,omitempty"`
}

type BatchQueueTargetInput struct {
	IP       string `json:"ip"`
	MAC      string `json:"mac,omitempty"`
	Hostname string `json:"hostname,omitempty"`
	Port     int    `json:"port,omitempty"`
	Protocol string `json:"protocol,omitempty"`
}

type BatchQueueCreateRequest struct {
	Action         string                  `json:"action"`
	Label          string                  `json:"label,omitempty"`
	Concurrency    int                     `json:"concurrency,omitempty"`
	DelayMs        int                     `json:"delayMs,omitempty"`
	VerifyWake     bool                    `json:"verifyWake,omitempty"`
	VerifyDelaySec int                     `json:"verifyDelaySec,omitempty"`
	Targets        []BatchQueueTargetInput `json:"targets"`
}

type BatchQueueTarget struct {
	ID          string `json:"id"`
	IP          string `json:"ip"`
	MAC         string `json:"mac,omitempty"`
	Hostname    string `json:"hostname,omitempty"`
	Port        int    `json:"port,omitempty"`
	Protocol    string `json:"protocol,omitempty"`
	Status      string `json:"status"`
	LatencyMs   int    `json:"latencyMs,omitempty"`
	Message     string `json:"message,omitempty"`
	Attempts    int    `json:"attempts"`
	UpdatedAtMs int64  `json:"updatedAtMs"`
}

type BatchQueueJob struct {
	ID             string              `json:"id"`
	Action         string              `json:"action"`
	Label          string              `json:"label"`
	Status         string              `json:"status"`
	Concurrency    int                 `json:"concurrency"`
	DelayMs        int                 `json:"delayMs"`
	VerifyWake     bool                `json:"verifyWake,omitempty"`
	VerifyDelaySec int                 `json:"verifyDelaySec,omitempty"`
	CreatedAtMs    int64               `json:"createdAtMs"`
	StartedAtMs    int64               `json:"startedAtMs,omitempty"`
	FinishedAtMs   int64               `json:"finishedAtMs,omitempty"`
	TotalTargets   int                 `json:"totalTargets"`
	CompletedCount int                 `json:"completedCount"`
	SuccessCount   int                 `json:"successCount"`
	FailedCount    int                 `json:"failedCount"`
	Targets        []*BatchQueueTarget `json:"targets"`
}

type EditionProvider interface {
	EditionName() string
	IsCommercial() bool
	EvaluateStatus() LicenseStatusResponse
	ActivateLicense(rawKey string) (LicenseStatusResponse, string, bool)
	RefreshLease() (LicenseStatusResponse, string, bool)
	DeactivateLicense() (LicenseStatusResponse, string, bool)
	ResolveTimelineRetention(status LicenseStatusResponse) (retentionDays int, maxFreeEvents int)
	HandleWolAPI(w http.ResponseWriter, r *http.Request)
	HandlePortScanAPI(w http.ResponseWriter, r *http.Request)
	HandleSnmpVault(w http.ResponseWriter, r *http.Request)
	HandleSnmpProfiles(w http.ResponseWriter, r *http.Request)
	HandleSnmpL2Map(w http.ResponseWriter, r *http.Request)
	ResolveSnmpDiscoveryCommunity(ip string) string
	HandleBatchQueueJobs(w http.ResponseWriter, r *http.Request)
	HandleBatchQueueJobAction(w http.ResponseWriter, r *http.Request)
}

var (
	editionProviderOnce sync.Once
	editionProviderInst EditionProvider
)

func getEditionProvider() EditionProvider {
	editionProviderOnce.Do(func() {
		editionProviderInst = newEditionProvider()
	})
	return editionProviderInst
}

func freeFeatures() LicenseFeatures {
	return LicenseFeatures{
		VisualGrid:            true,
		FastPing:              true,
		OUILookup:             true,
		MaxCidrPrefix:         23,
		TimelineRetentionDays: 1,
		SnmpL2MaxSwitches:     0,
		BatchQueueMaxTargets:  0,
	}
}

func resolveDefaultLicenseStorageDir() string {
	exePath, err := os.Executable()
	if err == nil {
		exeDir := filepath.Dir(exePath)
		tempDir := filepath.Clean(os.TempDir())
		cleanExe := filepath.Clean(exeDir)
		// If running via `go run` inside TempDir, store in user home so builds persist cleanly
		if !strings.HasPrefix(strings.ToLower(cleanExe), strings.ToLower(tempDir)) {
			return exeDir
		}
	}
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		return filepath.Join(home, ".grid_ip_scanner")
	}
	return "."
}

func normalizeHardwareSerial(raw string) string {
	cleaned := strings.TrimSpace(strings.ToUpper(raw))
	cleaned = strings.ReplaceAll(cleaned, " ", "")
	if len(cleaned) < 4 {
		return ""
	}
	invalid := map[string]bool{
		"NONE":               true,
		"N/A":                true,
		"NA":                 true,
		"UNKNOWN":            true,
		"DEFAULTSTRING":      true,
		"TOBEFILLEDBYO.E.M":  true,
		"TOBEFILLEDBYO.E.M.": true,
		"00000000":           true,
		"000000000000":       true,
		"12345678":           true,
		"1234567890":         true,
		"FFFFFFFF":           true,
		"FFFFFFFFFFFF":       true,
	}
	if invalid[cleaned] {
		return ""
	}
	allSame := true
	for i := 1; i < len(cleaned); i++ {
		if cleaned[i] != cleaned[0] {
			allSame = false
			break
		}
	}
	if allSame {
		return ""
	}
	return cleaned
}

func writeCommercialRequiredJSON(w http.ResponseWriter, feature string) {
	w.WriteHeader(http.StatusForbidden)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success": false,
		"code":    "COMMERCIAL_EDITION_REQUIRED",
		"edition": "community",
		"feature": feature,
		"error":   "This feature is not included in the GPL v3.0 Community Edition and requires the Commercial Edition (Pro/Enterprise).",
	})
}

func writeMainJSONError(w http.ResponseWriter, statusCode int, includeSuccess bool, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(statusCode)
	payload := map[string]interface{}{
		"error": message,
	}
	if includeSuccess {
		payload["success"] = false
	}
	_ = json.NewEncoder(w).Encode(payload)
}

var (
	localCorsAllowLan bool
	localCorsPreview  bool
)

func extractHostnameFromHostPort(hostport string) string {
	trimmed := strings.TrimSpace(hostport)
	if trimmed == "" {
		return ""
	}
	if host, _, err := net.SplitHostPort(trimmed); err == nil {
		return strings.Trim(host, "[]")
	}
	return strings.Trim(trimmed, "[]")
}

func isLoopbackHostname(host string) bool {
	if host == "" {
		return false
	}
	lower := strings.ToLower(host)
	if lower == "localhost" || strings.HasSuffix(lower, ".localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func isLanCorsEnabled() bool {
	if localCorsAllowLan || os.Getenv("GRIDSCAN_LAN") == "1" || strings.EqualFold(os.Getenv("GRIDSCAN_LAN"), "true") {
		return true
	}
	for _, arg := range os.Args[1:] {
		lower := strings.ToLower(strings.TrimSpace(arg))
		if lower == "--lan" || lower == "/lan" {
			return true
		}
	}
	return false
}

func isAllowedLocalOrigin(r *http.Request) (string, bool) {
	if r == nil {
		return "", true
	}
	origin := strings.TrimSpace(r.Header.Get("Origin"))
	secFetchSite := strings.TrimSpace(r.Header.Get("Sec-Fetch-Site"))

	if origin == "" {
		if strings.EqualFold(secFetchSite, "cross-site") {
			return "", false
		}
		return "", true
	}

	lowerOrigin := strings.ToLower(origin)
	if lowerOrigin == "null" || strings.HasPrefix(lowerOrigin, "file://") {
		// Electron Desktop loads file://.../dist/index.html, sending Origin: null alongside an Electron User-Agent.
		if strings.Contains(r.Header.Get("User-Agent"), "Electron/") {
			return origin, true
		}
		return "", false
	}

	parsed, err := url.Parse(origin)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return "", false
	}

	scheme := strings.ToLower(parsed.Scheme)
	originHost := extractHostnameFromHostPort(parsed.Host)

	if (scheme == "capacitor" || scheme == "ionic" || scheme == "app") && isLoopbackHostname(originHost) {
		return origin, true
	}

	if scheme != "http" && scheme != "https" {
		return "", false
	}

	if localCorsPreview || strings.EqualFold(strings.TrimSpace(os.Getenv("GRIDSCAN_MODE")), "preview") {
		return origin, true
	}

	if isLoopbackHostname(originHost) {
		return origin, true
	}

	reqHost := extractHostnameFromHostPort(r.Host)
	if reqHost != "" && strings.EqualFold(originHost, reqHost) {
		return origin, true
	}

	if isLanCorsEnabled() {
		if ip := net.ParseIP(originHost); ip != nil && (ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLoopback()) {
			return origin, true
		}
	}

	return "", false
}

func applyLocalCORS(w http.ResponseWriter, r *http.Request, methods string, preflightStatus int) bool {
	w.Header().Set("Vary", "Origin")
	allowedOrigin, ok := isAllowedLocalOrigin(r)
	if !ok {
		writeMainJSONError(w, http.StatusForbidden, true, "Origin not allowed by local security policy")
		return false
	}
	if allowedOrigin != "" {
		w.Header().Set("Access-Control-Allow-Origin", allowedOrigin)
		if methods != "" {
			w.Header().Set("Access-Control-Allow-Methods", methods)
		}
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
	}
	if r != nil && r.Method == http.MethodOptions {
		if preflightStatus <= 0 {
			preflightStatus = http.StatusNoContent
		}
		w.WriteHeader(preflightStatus)
		return false
	}
	return true
}

func withLocalOriginGuard(next http.Handler) http.Handler {
	if next == nil {
		next = http.DefaultServeMux
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r != nil && strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Vary", "Origin")
			if _, ok := isAllowedLocalOrigin(r); !ok {
				writeMainJSONError(w, http.StatusForbidden, true, "Origin not allowed by local security policy")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func decodeJSONBodyWithPolicy(w http.ResponseWriter, r *http.Request, maxBytes int64, dst interface{}, allowEmpty bool) (int, string) {
	if r == nil || r.Body == nil {
		if allowEmpty {
			return 0, ""
		}
		return http.StatusBadRequest, "Missing JSON payload"
	}
	if maxBytes <= 0 {
		maxBytes = 64 * 1024
	}
	limited := http.MaxBytesReader(w, r.Body, maxBytes)
	dec := json.NewDecoder(limited)
	if err := dec.Decode(dst); err != nil {
		if errors.Is(err, io.EOF) {
			if allowEmpty {
				return 0, ""
			}
			return http.StatusBadRequest, "Missing or empty JSON payload"
		}
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			return http.StatusRequestEntityTooLarge, "Request body too large"
		}
		return http.StatusBadRequest, "Invalid JSON payload"
	}
	var extra interface{}
	if err := dec.Decode(&extra); err != io.EOF {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			return http.StatusRequestEntityTooLarge, "Request body too large"
		}
		return http.StatusBadRequest, "Invalid JSON payload: trailing data"
	}
	return 0, ""
}

// decodeOptionalJSONBody decodes an optional JSON request body with strict size limits and trailing-token rejection.
// An empty body (or nil r.Body) returns (0, "") leaving dst unchanged; invalid JSON returns 400 and oversized bodies return 413.
func decodeOptionalJSONBody(w http.ResponseWriter, r *http.Request, maxBytes int64, dst interface{}) (int, string) {
	return decodeJSONBodyWithPolicy(w, r, maxBytes, dst, true)
}

// decodeStrictJSONBody decodes a required single JSON value with strict size limits and trailing-token rejection.
func decodeStrictJSONBody(w http.ResponseWriter, r *http.Request, maxBytes int64, dst interface{}) (int, string) {
	return decodeJSONBodyWithPolicy(w, r, maxBytes, dst, false)
}

// readStrictRawJSONObject validates that the request body is a bounded single JSON object (optionally empty when optional is true).
func readStrictRawJSONObject(w http.ResponseWriter, r *http.Request, maxBytes int64, optional bool) (string, int, string) {
	var raw json.RawMessage
	if status, errMsg := decodeJSONBodyWithPolicy(w, r, maxBytes, &raw, optional); status != 0 {
		return "", status, errMsg
	}
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" {
		if optional {
			return "", 0, ""
		}
		return "", http.StatusBadRequest, "Missing or empty JSON payload"
	}
	if !strings.HasPrefix(trimmed, "{") {
		return "", http.StatusBadRequest, "JSON object payload is required"
	}
	return trimmed, 0, ""
}




