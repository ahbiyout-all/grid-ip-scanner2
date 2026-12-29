package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"
)

type unmanagedHubDiscoveryTarget struct {
	IP         string `json:"ip"`
	MAC        string `json:"mac,omitempty"`
	Hostname   string `json:"hostname,omitempty"`
	Vendor     string `json:"vendor,omitempty"`
	Latency    int    `json:"latency,omitempty"`
	OpenPorts  []int  `json:"openPorts,omitempty"`
	SwitchIP   string `json:"switchIp,omitempty"`
	SwitchPort string `json:"switchPort,omitempty"`
}

type unmanagedHubDiscoveryRequest struct {
	Subnet    string                        `json:"subnet"`
	GatewayIP string                        `json:"gatewayIp,omitempty"`
	LocalIP   string                        `json:"localIp,omitempty"`
	Targets   []unmanagedHubDiscoveryTarget `json:"targets"`
}

type unmanagedHubDuplicateMacGroup struct {
	MAC               string   `json:"mac"`
	IPs               []string `json:"ips"`
	Vendor            string   `json:"vendor,omitempty"`
	LikelyBridgeOrHub bool     `json:"likelyBridgeOrHub"`
	GroupKind         string   `json:"groupKind,omitempty"` // "repeater_bridge" | "infra_proxy_arp" | "vm_or_nat" | "laa_random_mac" | "arp_conflict_suspect"
	IsRandomizedMAC   bool     `json:"isRandomizedMac,omitempty"`
	IsVirtualMAC      bool     `json:"isVirtualMac,omitempty"`
}

type unmanagedHubArpAnomaly struct {
	Kind     string   `json:"kind"` // "proxy_arp_gateway" | "shared_mac_bridge" | "laa_mac_overlap" | "vm_shared_mac" | "invalid_arp_mac"
	Severity string   `json:"severity"` // "info" | "warning"
	MAC      string   `json:"mac,omitempty"`
	IPs      []string `json:"ips"`
	Summary  string   `json:"summary"`
}

type unmanagedHubL2SwitchHint struct {
	SwitchName   string `json:"switchName"`
	ManagementIP string `json:"managementIp,omitempty"`
	PortID       string `json:"portId"`
	Protocol     string `json:"protocol"`
}

type unmanagedHubSwitchCandidate struct {
	IP       string `json:"ip"`
	MAC      string `json:"mac,omitempty"`
	Hostname string `json:"hostname,omitempty"`
	Vendor   string `json:"vendor,omitempty"`
	Reason   string `json:"reason"`
}

type unmanagedHubDiscoveryResponse struct {
	Success                bool                          `json:"success"`
	ProbeLatencyMs         int64                         `json:"probeLatencyMs"`
	LocalLinkSpeedMbps     int                           `json:"localLinkSpeedMbps,omitempty"`
	DuplicateMacGroups     []unmanagedHubDuplicateMacGroup `json:"duplicateMacGroups"`
	ArpAnomalies           []unmanagedHubArpAnomaly      `json:"arpAnomalies,omitempty"`
	L2AnomalyCount         int                           `json:"l2AnomalyCount"`
	L2SwitchHints          []unmanagedHubL2SwitchHint    `json:"l2SwitchHints"`
	SwitchDeviceCandidates []unmanagedHubSwitchCandidate `json:"switchDeviceCandidates"`
	Error                  string                        `json:"error,omitempty"`
}

func classifyArpMacAddress(normMAC string) (isMulticast bool, isRandomizedLAA bool, isVirtual bool) {
	if len(normMAC) != 17 {
		return false, false, false
	}
	var firstByte uint8
	if _, err := fmt.Sscanf(normMAC[0:2], "%02X", &firstByte); err != nil {
		return false, false, false
	}
	if (firstByte & 0x01) != 0 {
		return true, false, false
	}
	// Known hypervisor/container OUI prefixes
	if strings.HasPrefix(normMAC, "52:54:00") || // QEMU/KVM
		strings.HasPrefix(normMAC, "02:42:") || // Docker bridge
		strings.HasPrefix(normMAC, "0A:00:27") || // VirtualBox
		strings.HasPrefix(normMAC, "00:15:5D") || // Hyper-V
		strings.HasPrefix(normMAC, "00:0C:29") || // VMware
		strings.HasPrefix(normMAC, "00:50:56") { // VMware ESXi
		return false, (firstByte & 0x02) != 0, true
	}
	if (firstByte & 0x02) != 0 {
		return false, true, false
	}
	return false, false, false
}

func isInfraVendorOrHostHint(vendor, hostname string) bool {
	hay := strings.ToLower(vendor + " " + hostname)
	for _, kw := range []string{
		"cisco", "aruba", "hewlett", "hpe", "fortinet", "juniper", "palo alto",
		"iptime", "efm", "mikrotik", "ubiquiti", "unifi", "dasan", "ubiquoss",
		"handreamnet", "extreme", "brocade", "ruckus", "arista", "gateway",
		"router", "firewall", "switch",
	} {
		if strings.Contains(hay, kw) {
			return true
		}
	}
	return false
}

func normalizeDiscoveryMAC(raw string) string {
	cleaned := strings.ToUpper(strings.TrimSpace(strings.ReplaceAll(raw, "-", ":")))
	parts := strings.Split(cleaned, ":")
	if len(parts) != 6 {
		return ""
	}
	for i, p := range parts {
		if len(p) == 0 || len(p) > 2 {
			return ""
		}
		if len(p) == 1 {
			parts[i] = "0" + p
		}
	}
	joined := strings.Join(parts, ":")
	if joined == "00:00:00:00:00:00" || joined == "FF:FF:FF:FF:FF:FF" {
		return ""
	}
	return joined
}

func looksLikeSwitchingHubDevice(t unmanagedHubDiscoveryTarget) (string, bool) {
	combined := strings.ToLower(strings.Join([]string{t.Vendor, t.Hostname}, " "))
	hasWebMgmt := false
	hasConsoleMgmt := false
	hasNonSwitchPort := false
	for _, p := range t.OpenPorts {
		if p == 80 || p == 443 || p == 8080 || p == 8443 {
			hasWebMgmt = true
		}
		if p == 22 || p == 23 {
			hasConsoleMgmt = true
		}
		if p == 9100 || p == 515 || p == 631 || p == 554 || p == 37777 || p == 8899 || p == 4559 || p == 47808 || p == 502 {
			hasNonSwitchPort = true
		}
	}

	explicitSwitchModel := false
	for _, modelKw := range []string{
		"switch", "catalyst", "nexus", "procurve", "arubaos-cx", "fortiswitch",
		"edgeswitch", "omniswitch", "scalance", "fl switch", "swos", "powerswitch",
		"powerconnect", "subgate", "cloudengine", "jetnet", "nt24k", "tl-sg", "dgs-", "qsw-",
	} {
		if strings.Contains(combined, modelKw) {
			explicitSwitchModel = true
			break
		}
	}

	nonSwitchKeywords := []string{
		"printer", "laserjet", "officejet", "copier", "multifunction", "mfp", "bizhub",
		"imagerunner", "taskalfa", "ecosys", "fax", "telefax", "ricoh", "kyocera",
		"konica minolta", "xerox", "canon", "epson", "brother", "zebra", "lexmark",
		"aircon", "hvac", "daikin", "carrier", "trane", "chiller", "whisen", "windfree",
		"ups", "pdu", "eaton", "schneider", "vertiv", "liebert", "cyberpower", "raritan",
		"inverter", "solaredge", "smart meter", "smarttv", "smart tv", "webos", "tizen",
		"bravia", "signage", "projector", "hikvision", "dahua", "hanwha", "uniview",
		"cctv", "ipcam", "nvr", "dvr", "synology", "diskstation", "yealink", "polycom",
		"plc", "scada", "modbus", "bacnet", "melsec", "simatic s7",
	}
	if !explicitSwitchModel {
		if hasNonSwitchPort {
			return "", false
		}
		for _, kw := range nonSwitchKeywords {
			if strings.Contains(combined, kw) {
				return "", false
			}
		}
	}

	switchHints := []string{
		"tp-link", "tplink", "netgear", "d-link", "dlink", "iptime", "efm",
		"zyxel", "mikrotik", "swos", "allied telesis", "ubiquiti", "unifi",
		"edgeswitch", "aruba", "procurve", "instant on", "cisco", "catalyst",
		"dasan", "ubiquoss", "corecess", "handreamnet", "subgate", "planet",
		"tenda", "mercusys", "powerconnect", "powerswitch", "force10",
		"huawei", "h3c", "ruijie", "reyee", "edgecore", "accton",
		"hirschmann", "moxa", "scalance", "siemens", "phoenix contact",
		"westermo", "fs.com", "fsos", "picos", "engenius", "yamaha",
		"panasonic", "qnap", "supermicro", "zte", "omniswitch", "alcatel",
		"juniper", "arista", "extreme", "brocade", "ruckus", "fortiswitch",
		"linksys", "eltex", "buffalo", "avaya", "nortel", "advantech",
		"trendnet", "trendware", "mellanox", "etherwan", "n-tron", "red lion",
		"korenix", "jetnet", "antaira", "comnet", "garrettcom", "four-faith",
		"switch", "hub",
	}
	for _, kw := range switchHints {
		if strings.Contains(combined, kw) {
			if hasWebMgmt || hasConsoleMgmt || explicitSwitchModel || strings.Contains(strings.ToLower(t.Hostname), "sw") || strings.Contains(strings.ToLower(t.Hostname), "hub") {
				return fmt.Sprintf("Switching/Hub signature (%s)", kw), true
			}
		}
	}
	if hasWebMgmt && hasConsoleMgmt && !hasNonSwitchPort && len(t.OpenPorts) <= 4 {
		return "Dedicated network management ports (HTTP/SSH/Telnet)", true
	}
	return "", false
}

func analyzeUnmanagedHubSignals(ctx context.Context, req unmanagedHubDiscoveryRequest, arpSnapshot map[string]string, l2Snapshot []L2NeighborAdvertisement) unmanagedHubDiscoveryResponse {
	started := time.Now()
	gatewayIP := strings.TrimSpace(req.GatewayIP)

	validTargets := make([]unmanagedHubDiscoveryTarget, 0, len(req.Targets))
	seenIP := make(map[string]bool)
	for _, tgt := range req.Targets {
		ip := strings.TrimSpace(tgt.IP)
		parsed := net.ParseIP(ip)
		if parsed == nil || parsed.To4() == nil || seenIP[ip] {
			continue
		}
		seenIP[ip] = true
		tgt.IP = parsed.To4().String()
		if tgt.MAC == "" {
			if cachedMac, ok := arpSnapshot[tgt.IP]; ok {
				tgt.MAC = cachedMac
			}
		}
		validTargets = append(validTargets, tgt)
	}

	sort.Slice(validTargets, func(i, j int) bool {
		return validTargets[i].IP < validTargets[j].IP
	})

	// 1. Concurrent lightweight ARP consistency check on subset if MAC missing (bounded tightly by ctx)
	var arpCheckMu sync.Mutex
	checkedArp := make(map[string]string)
	probeTargets := make([]unmanagedHubDiscoveryTarget, 0)
	for _, tgt := range validTargets {
		if normalizeDiscoveryMAC(tgt.MAC) == "" {
			probeTargets = append(probeTargets, tgt)
		}
	}
	if len(probeTargets) > 0 && len(probeTargets) <= 32 {
		sem := make(chan struct{}, 8)
		var wg sync.WaitGroup
		for _, tgt := range probeTargets {
			if ctx.Err() != nil {
				break
			}
			wg.Add(1)
			go func(ip string) {
				defer wg.Done()
				select {
				case sem <- struct{}{}:
					defer func() { <-sem }()
				case <-ctx.Done():
					return
				}
				mac := GlobalEngine.GetMACWithContext(ctx, ip)
				if norm := normalizeDiscoveryMAC(mac); norm != "" {
					arpCheckMu.Lock()
					checkedArp[ip] = norm
					arpCheckMu.Unlock()
				}
			}(tgt.IP)
		}
		wg.Wait()
	}

	// 2. Group targets by MAC (excluding gateway) to detect shared-MAC hubs/bridges/repeaters
	// and separate benign Proxy-ARP, VM/NAT, and LAA random MAC overlaps.
	macGroups := make(map[string][]string)
	vendorByMAC := make(map[string]string)
	hostnameByMAC := make(map[string]string)
	gatewayMAC := ""
	gatewaySharedIPs := make([]string, 0)
	arpAnomalies := make([]unmanagedHubArpAnomaly, 0)

	for _, tgt := range validTargets {
		mac := normalizeDiscoveryMAC(tgt.MAC)
		if mac == "" {
			mac = checkedArp[tgt.IP]
		}
		if mac == "" {
			mac = normalizeDiscoveryMAC(arpSnapshot[tgt.IP])
		}
		if mac == "" {
			continue
		}
		isMcast, _, _ := classifyArpMacAddress(mac)
		if isMcast {
			arpAnomalies = append(arpAnomalies, unmanagedHubArpAnomaly{
				Kind:     "invalid_arp_mac",
				Severity: "warning",
				MAC:      mac,
				IPs:      []string{tgt.IP},
				Summary:  fmt.Sprintf("Multicast/invalid ARP sender MAC %s observed for %s", mac, tgt.IP),
			})
			if strings.HasPrefix(mac, "01:00:5E:") || strings.HasPrefix(mac, "33:33:") ||
				strings.HasPrefix(mac, "01:80:C2:") || strings.HasPrefix(mac, "01:00:0C:") {
				continue
			}
		}
		if tgt.IP == gatewayIP {
			gatewayMAC = mac
			continue
		}
		macGroups[mac] = append(macGroups[mac], tgt.IP)
		if vendorByMAC[mac] == "" && strings.TrimSpace(tgt.Vendor) != "" && tgt.Vendor != "Unknown" {
			vendorByMAC[mac] = strings.TrimSpace(tgt.Vendor)
		}
		if hostnameByMAC[mac] == "" && strings.TrimSpace(tgt.Hostname) != "" {
			hostnameByMAC[mac] = strings.TrimSpace(tgt.Hostname)
		}
	}

	duplicateGroups := make([]unmanagedHubDuplicateMacGroup, 0)
	for mac, ips := range macGroups {
		sort.Strings(ips)
		if gatewayMAC != "" && mac == gatewayMAC {
			gatewaySharedIPs = append(gatewaySharedIPs, ips...)
			continue
		}
		if len(ips) < 2 {
			continue
		}
		_, isRandLAA, isVirtual := classifyArpMacAddress(mac)
		vendor := vendorByMAC[mac]
		host := hostnameByMAC[mac]
		isInfra := isInfraVendorOrHostHint(vendor, host)

		groupKind := "repeater_bridge"
		likelyBridge := true
		anomalyKind := "shared_mac_bridge"
		severity := "warning"
		summary := fmt.Sprintf("Multiple IPs (%d) share burned-in MAC %s (possible bridge/repeater or unmanaged hub)", len(ips), mac)

		switch {
		case isVirtual:
			groupKind = "vm_or_nat"
			likelyBridge = false
			anomalyKind = "vm_shared_mac"
			severity = "info"
			summary = fmt.Sprintf("Virtual/container MAC %s shared by %d IPs (likely NAT or hypervisor)", mac, len(ips))
		case isInfra && !isRandLAA:
			groupKind = "infra_proxy_arp"
			likelyBridge = false
			anomalyKind = "proxy_arp_gateway"
			severity = "info"
			summary = fmt.Sprintf("Infrastructure MAC %s responds for %d IPs (Proxy-ARP / multi-homed)", mac, len(ips))
		case isRandLAA:
			groupKind = "laa_random_mac"
			likelyBridge = false
			anomalyKind = "laa_mac_overlap"
			severity = "warning"
			summary = fmt.Sprintf("Locally administered (randomized) MAC %s shared by %d IPs", mac, len(ips))
		}

		duplicateGroups = append(duplicateGroups, unmanagedHubDuplicateMacGroup{
			MAC:               mac,
			IPs:               ips,
			Vendor:            vendor,
			LikelyBridgeOrHub: likelyBridge,
			GroupKind:         groupKind,
			IsRandomizedMAC:   isRandLAA,
			IsVirtualMAC:      isVirtual,
		})
		arpAnomalies = append(arpAnomalies, unmanagedHubArpAnomaly{
			Kind:     anomalyKind,
			Severity: severity,
			MAC:      mac,
			IPs:      ips,
			Summary:  summary,
		})
	}
	if len(gatewaySharedIPs) > 0 {
		sort.Strings(gatewaySharedIPs)
		arpAnomalies = append(arpAnomalies, unmanagedHubArpAnomaly{
			Kind:     "proxy_arp_gateway",
			Severity: "info",
			MAC:      gatewayMAC,
			IPs:      gatewaySharedIPs,
			Summary:  fmt.Sprintf("Gateway MAC %s answered for %d additional IP(s) (Proxy-ARP)", gatewayMAC, len(gatewaySharedIPs)),
		})
	}
	sort.Slice(duplicateGroups, func(i, j int) bool {
		if duplicateGroups[i].LikelyBridgeOrHub != duplicateGroups[j].LikelyBridgeOrHub {
			return duplicateGroups[i].LikelyBridgeOrHub
		}
		if len(duplicateGroups[i].IPs) != len(duplicateGroups[j].IPs) {
			return len(duplicateGroups[i].IPs) > len(duplicateGroups[j].IPs)
		}
		return duplicateGroups[i].MAC < duplicateGroups[j].MAC
	})

	// 3. Evaluate Switch/Hub device candidates (non-gateway devices with switch/hub profile & no SNMP L2 child count)
	switchCandidates := make([]unmanagedHubSwitchCandidate, 0)
	for _, tgt := range validTargets {
		if tgt.IP == gatewayIP {
			continue
		}
		if reason, ok := looksLikeSwitchingHubDevice(tgt); ok {
			switchCandidates = append(switchCandidates, unmanagedHubSwitchCandidate{
				IP:       tgt.IP,
				MAC:      normalizeDiscoveryMAC(tgt.MAC),
				Hostname: strings.TrimSpace(tgt.Hostname),
				Vendor:   strings.TrimSpace(tgt.Vendor),
				Reason:   reason,
			})
		}
	}

	// 4. Collect passive L2 switch hints from l2Snapshot
	l2Hints := make([]unmanagedHubL2SwitchHint, 0, len(l2Snapshot))
	distinctPorts := make(map[string]bool)
	for _, nb := range l2Snapshot {
		swName := strings.TrimSpace(nb.SwitchName)
		if swName == "" {
			swName = strings.TrimSpace(nb.ManagementIP)
		}
		if swName == "" {
			continue
		}
		key := fmt.Sprintf("%s|%s", swName, strings.TrimSpace(nb.PortID))
		if !distinctPorts[key] {
			distinctPorts[key] = true
			l2Hints = append(l2Hints, unmanagedHubL2SwitchHint{
				SwitchName:   swName,
				ManagementIP: strings.TrimSpace(nb.ManagementIP),
				PortID:       strings.TrimSpace(nb.PortID),
				Protocol:     strings.ToUpper(strings.TrimSpace(nb.Protocol)),
			})
		}
	}

	return unmanagedHubDiscoveryResponse{
		Success:                true,
		ProbeLatencyMs:         time.Since(started).Milliseconds(),
		DuplicateMacGroups:     duplicateGroups,
		ArpAnomalies:           arpAnomalies,
		L2AnomalyCount:         len(l2Hints),
		L2SwitchHints:          l2Hints,
		SwitchDeviceCandidates: switchCandidates,
	}
}

func snapshotL2PassiveHints() []L2NeighborAdvertisement {
	l2ProbeMu.RLock()
	defer l2ProbeMu.RUnlock()
	nowMs := time.Now().UnixMilli()
	var out []L2NeighborAdvertisement
	seen := make(map[string]bool)
	if l2LastProbeResp != nil {
		for _, nb := range l2LastProbeResp.Neighbors {
			k := fmt.Sprintf("%s|%s|%s", nb.Protocol, nb.SwitchName, nb.PortID)
			if !seen[k] {
				seen[k] = true
				out = append(out, nb)
			}
		}
	}
	for _, nb := range l2RingCache {
		if nowMs-nb.ObservedAtMs > l2NeighborRingCacheTTLMs {
			continue
		}
		k := fmt.Sprintf("%s|%s|%s", nb.Protocol, nb.SwitchName, nb.PortID)
		if !seen[k] {
			seen[k] = true
			out = append(out, nb)
		}
	}
	return out
}

func handleDiscoverUnmanagedHubsAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusNoContent) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
		return
	}

	rawJSON, status, errMsg := readStrictRawJSONObject(w, r, 2*1024*1024, false)
	if status != 0 {
		writeMainJSONError(w, status, true, errMsg)
		return
	}

	var req unmanagedHubDiscoveryRequest
	if err := json.Unmarshal([]byte(rawJSON), &req); err != nil {
		writeMainJSONError(w, http.StatusBadRequest, true, "Invalid unmanaged hub discovery request payload")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 1500*time.Millisecond)
	defer cancel()

	arpSnapshot := GlobalEngine.GetARPCacheSnapshot()
	l2Hints := snapshotL2PassiveHints()
	resp := analyzeUnmanagedHubSignals(ctx, req, arpSnapshot, l2Hints)
	_ = json.NewEncoder(w).Encode(resp)
}
