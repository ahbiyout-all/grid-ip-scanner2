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

type unmanagedHubRttCluster struct {
	Label string   `json:"label"`
	MinMs int      `json:"minMs"`
	MaxMs int      `json:"maxMs"`
	IPs   []string `json:"ips"`
}

type unmanagedHubDiscoveryResponse struct {
	Success                bool                          `json:"success"`
	ProbeLatencyMs         int64                         `json:"probeLatencyMs"`
	LocalLinkSpeedMbps     int                           `json:"localLinkSpeedMbps,omitempty"`
	DuplicateMacGroups     []unmanagedHubDuplicateMacGroup `json:"duplicateMacGroups"`
	L2AnomalyCount         int                           `json:"l2AnomalyCount"`
	L2SwitchHints          []unmanagedHubL2SwitchHint    `json:"l2SwitchHints"`
	SwitchDeviceCandidates []unmanagedHubSwitchCandidate `json:"switchDeviceCandidates"`
	RttClusters            []unmanagedHubRttCluster      `json:"rttClusters"`
	Error                  string                        `json:"error,omitempty"`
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
	for _, p := range t.OpenPorts {
		if p == 80 || p == 443 || p == 8080 || p == 8443 {
			hasWebMgmt = true
		}
		if p == 22 || p == 23 {
			hasConsoleMgmt = true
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
		"linksys", "eltex", "buffalo", "avaya", "nortel", "switch", "hub",
	}
	for _, kw := range switchHints {
		if strings.Contains(combined, kw) {
			if hasWebMgmt || hasConsoleMgmt || strings.Contains(strings.ToLower(t.Hostname), "sw") || strings.Contains(strings.ToLower(t.Hostname), "hub") {
				return fmt.Sprintf("Switching/Hub signature (%s)", kw), true
			}
		}
	}
	if hasWebMgmt && hasConsoleMgmt && len(t.OpenPorts) <= 4 {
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
	macGroups := make(map[string][]string)
	vendorByMAC := make(map[string]string)
	gatewayMAC := ""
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
		if tgt.IP == gatewayIP {
			gatewayMAC = mac
			continue
		}
		macGroups[mac] = append(macGroups[mac], tgt.IP)
		if vendorByMAC[mac] == "" && strings.TrimSpace(tgt.Vendor) != "" && tgt.Vendor != "Unknown" {
			vendorByMAC[mac] = strings.TrimSpace(tgt.Vendor)
		}
	}

	duplicateGroups := make([]unmanagedHubDuplicateMacGroup, 0)
	for mac, ips := range macGroups {
		if len(ips) < 2 || (gatewayMAC != "" && mac == gatewayMAC) {
			continue
		}
		sort.Strings(ips)
		duplicateGroups = append(duplicateGroups, unmanagedHubDuplicateMacGroup{
			MAC:               mac,
			IPs:               ips,
			Vendor:            vendorByMAC[mac],
			LikelyBridgeOrHub: true,
		})
	}
	sort.Slice(duplicateGroups, func(i, j int) bool {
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

	// 5. Compute honest elevated RTT clusters (endpoints >= 4ms slower than gateway and tightly grouped)
	gwLatency := 0
	for _, tgt := range validTargets {
		if tgt.IP == gatewayIP && tgt.Latency > 0 {
			gwLatency = tgt.Latency
			break
		}
	}
	elevated := make([]unmanagedHubDiscoveryTarget, 0)
	for _, tgt := range validTargets {
		if tgt.IP == gatewayIP || tgt.Latency <= 0 || tgt.SwitchIP != "" {
			continue
		}
		if tgt.Latency >= gwLatency+4 && tgt.Latency <= gwLatency+40 {
			elevated = append(elevated, tgt)
		}
	}
	rttClusters := make([]unmanagedHubRttCluster, 0)
	if len(elevated) >= 3 {
		sort.Slice(elevated, func(i, j int) bool { return elevated[i].Latency < elevated[j].Latency })
		bandStart := 0
		for i := 1; i <= len(elevated); i++ {
			if i == len(elevated) || elevated[i].Latency-elevated[bandStart].Latency > 6 {
				if i-bandStart >= 3 {
					bandIPs := make([]string, 0, i-bandStart)
					for k := bandStart; k < i; k++ {
						bandIPs = append(bandIPs, elevated[k].IP)
					}
					sort.Strings(bandIPs)
					minMs := elevated[bandStart].Latency
					maxMs := elevated[i-1].Latency
					rttClusters = append(rttClusters, unmanagedHubRttCluster{
						Label: fmt.Sprintf("RTT %d–%dms segment", minMs, maxMs),
						MinMs: minMs,
						MaxMs: maxMs,
						IPs:   bandIPs,
					})
				}
				bandStart = i
			}
		}
	}

	return unmanagedHubDiscoveryResponse{
		Success:                true,
		ProbeLatencyMs:         time.Since(started).Milliseconds(),
		DuplicateMacGroups:     duplicateGroups,
		L2AnomalyCount:         len(l2Hints),
		L2SwitchHints:          l2Hints,
		SwitchDeviceCandidates: switchCandidates,
		RttClusters:            rttClusters,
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
