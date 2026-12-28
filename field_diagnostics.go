package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

var (
	reSafeDnsHostname = regexp.MustCompile(`^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,126}[a-zA-Z0-9])?$`)
	allowedInternetTargets = map[string]bool{
		"1.1.1.1:443": true,
		"1.0.0.1:443": true,
		"8.8.8.8:443": true,
		"8.8.4.4:443": true,
		"9.9.9.9:443": true,
	}
	linkQualitySem = make(chan struct{}, 4)
)

type AutoTestStep struct {
	ID        string  `json:"id"` // "link" | "dhcp_ip" | "gateway" | "dns" | "internet" | "nearest_switch"
	LabelKo   string  `json:"labelKo"`
	LabelEn   string  `json:"labelEn"`
	Status    string  `json:"status"` // "pass" | "warn" | "fail" | "skip"
	LatencyMs float64 `json:"latencyMs,omitempty"`
	Detail    string  `json:"detail"`
	Value     string  `json:"value,omitempty"`
}

type AutoTestNearestSwitch struct {
	Protocol      string  `json:"protocol"`
	SwitchName    string  `json:"switchName"`
	PortID        string  `json:"portId"`
	ManagementIP  string  `json:"managementIp,omitempty"`
	NativeVlanID  int     `json:"nativeVlanId,omitempty"`
	LinkDuplex    string  `json:"linkDuplex,omitempty"`
	PoePowerWatts float64 `json:"poePowerWatts,omitempty"`
	VendorName    string  `json:"vendorName,omitempty"`
}

type AutoTestResponse struct {
	Success        bool                   `json:"success"`
	OverallStatus  string                 `json:"overallStatus"` // "pass" | "warn" | "fail"
	Score          int                    `json:"score"`
	DurationMs     int64                  `json:"durationMs"`
	TestedAtMs     int64                  `json:"testedAtMs"`
	Engine         string                 `json:"engine"`
	InterfaceName  string                 `json:"interfaceName,omitempty"`
	LocalIP        string                 `json:"localIp,omitempty"`
	LocalCIDR      string                 `json:"localCidr,omitempty"`
	InterfaceMTU   int                    `json:"interfaceMtu,omitempty"`
	GatewayIP      string                 `json:"gatewayIp,omitempty"`
	DnsTestHost    string                 `json:"dnsTestHost"`
	InternetTarget string                 `json:"internetTarget"`
	NearestSwitch  *AutoTestNearestSwitch `json:"nearestSwitch,omitempty"`
	Steps          []AutoTestStep         `json:"steps"`
}

type LinkQualitySample struct {
	Seq     int     `json:"seq"`
	Success bool    `json:"success"`
	RttMs   float64 `json:"rttMs,omitempty"`
	Method  string  `json:"method,omitempty"`
}

type LinkQualityResponse struct {
	Success         bool                `json:"success"`
	TargetIP        string              `json:"targetIp"`
	ProbePort       int                 `json:"probePort,omitempty"`
	Method          string              `json:"method"` // "tcp" | "icmp" | "none"
	Sent            int                 `json:"sent"`
	Received        int                 `json:"received"`
	Lost            int                 `json:"lost"`
	LossPercent     float64             `json:"lossPercent"`
	MinMs           float64             `json:"minMs"`
	AvgMs           float64             `json:"avgMs"`
	MaxMs           float64             `json:"maxMs"`
	P95Ms           float64             `json:"p95Ms"`
	JitterMs        float64             `json:"jitterMs"`
	Score           int                 `json:"score"`
	QualityGrade    string              `json:"qualityGrade"` // "A" | "B" | "C" | "D" | "F"
	BottleneckHint  string              `json:"bottleneckHint"`
	InterfaceMTU    int                 `json:"interfaceMtu,omitempty"`
	MtuSource       string              `json:"mtuSource"`
	DurationMs      int64               `json:"durationMs"`
	TestedAtMs      int64               `json:"testedAtMs"`
	Samples         []LinkQualitySample `json:"samples"`
	Error           string              `json:"error,omitempty"`
}

type autoTestRequest struct {
	GatewayIP      string `json:"gatewayIp,omitempty"`
	DnsTestHost    string `json:"dnsTestHost,omitempty"`
	InternetTarget string `json:"internetTarget,omitempty"`
}

type linkQualityRequest struct {
	IP         string `json:"ip,omitempty"`
	TargetIP   string `json:"targetIp,omitempty"`
	Port       int    `json:"port,omitempty"`
	Count      int    `json:"count,omitempty"`
	IntervalMs int    `json:"intervalMs,omitempty"`
	TimeoutMs  int    `json:"timeoutMs,omitempty"`
}

func roundTwo(v float64) float64 {
	return math.Round(v*100) / 100
}

func isValidStrictIPv4Local(ipStr string) bool {
	ip := net.ParseIP(strings.TrimSpace(ipStr))
	if ip == nil {
		return false
	}
	v4 := ip.To4()
	if v4 == nil {
		return false
	}
	return v4.String() == strings.TrimSpace(ipStr)
}

func isValidDnsTestHost(host string) bool {
	if host == "" || len(host) > 128 || strings.Contains(host, "..") {
		return false
	}
	if !reSafeDnsHostname.MatchString(host) {
		return false
	}
	for _, label := range strings.Split(host, ".") {
		if label == "" || len(label) > 63 || strings.HasPrefix(label, "-") || strings.HasSuffix(label, "-") {
			return false
		}
	}
	return true
}

func isAllowedLinkQualityTarget(ipStr string) bool {
	if !isValidStrictIPv4Local(ipStr) {
		return false
	}
	trimmed := strings.TrimSpace(ipStr)
	if trimmed == "169.254.169.254" {
		return false
	}
	ip := net.ParseIP(trimmed).To4()
	if ip == nil {
		return false
	}
	return ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast()
}

func pickPrimaryInterface(ifaces []InterfaceInfo, localIP string) *InterfaceInfo {
	for i := range ifaces {
		if ifaces[i].IP == localIP && ifaces[i].Status == "up" {
			return &ifaces[i]
		}
	}
	for i := range ifaces {
		if ifaces[i].IsDefault && ifaces[i].Status == "up" {
			return &ifaces[i]
		}
	}
	for i := range ifaces {
		if ifaces[i].Type == "physical" && ifaces[i].Status == "up" {
			return &ifaces[i]
		}
	}
	if len(ifaces) > 0 {
		return &ifaces[0]
	}
	return nil
}

func probeTcpFirstOpen(ctx context.Context, ip string, ports []int, timeout time.Duration) (openPort int, rttMs float64, ok bool) {
	dialer := &net.Dialer{Timeout: timeout}
	for _, p := range ports {
		if p < 1 || p > 65535 {
			continue
		}
		start := time.Now()
		conn, err := dialer.DialContext(ctx, "tcp", net.JoinHostPort(ip, strconv.Itoa(p)))
		if err == nil {
			elapsed := float64(time.Since(start).Microseconds()) / 1000.0
			_ = conn.Close()
			return p, roundTwo(elapsed), true
		}
	}
	return 0, 0, false
}

func runAutoTest(ctx context.Context, req autoTestRequest) AutoTestResponse {
	started := time.Now()
	nowMs := started.UnixMilli()

	dnsHost := strings.TrimSpace(req.DnsTestHost)
	if !isValidDnsTestHost(dnsHost) {
		dnsHost = "one.one.one.one"
	}

	internetTarget := strings.TrimSpace(req.InternetTarget)
	if !allowedInternetTargets[internetTarget] {
		internetTarget = "1.1.1.1:443"
	}

	localIP, subnet := getLocalIP()
	ifaces := getAllInterfaces()
	primary := pickPrimaryInterface(ifaces, localIP)

	gwIP := strings.TrimSpace(req.GatewayIP)
	if !isValidStrictIPv4Local(gwIP) {
		if subnet != "" {
			gwIP = subnet + ".1"
		} else {
			gwIP = ""
		}
	}

	resp := AutoTestResponse{
		Success:        true,
		TestedAtMs:     nowMs,
		Engine:         "go-native",
		LocalIP:        localIP,
		GatewayIP:      gwIP,
		DnsTestHost:    dnsHost,
		InternetTarget: internetTarget,
		Steps:          make([]AutoTestStep, 0, 6),
	}

	if primary != nil {
		resp.InterfaceName = primary.Name
		resp.LocalCIDR = primary.CIDR
		resp.InterfaceMTU = primary.MTU
	}

	// Step 1: Link / Adapter Status
	linkStep := AutoTestStep{
		ID:      "link",
		LabelKo: "링크 / 어댑터 상태",
		LabelEn: "Link / Adapter Status",
	}
	if primary != nil && primary.Status == "up" {
		linkStep.Status = "pass"
		linkStep.Value = fmt.Sprintf("MTU %d", primary.MTU)
		linkStep.Detail = fmt.Sprintf("%s (%s)", primary.Name, primary.Type)
		if primary.MTU > 0 && primary.MTU < 1400 {
			linkStep.Status = "warn"
			linkStep.Detail += " · Low MTU"
		}
	} else {
		linkStep.Status = "fail"
		linkStep.Detail = "No active network adapter detected"
	}
	resp.Steps = append(resp.Steps, linkStep)

	// Step 2: IP / DHCP Assignment Sanity
	ipStep := AutoTestStep{
		ID:      "dhcp_ip",
		LabelKo: "IP / DHCP 할당 점검",
		LabelEn: "IP / DHCP Assignment",
		Value:   localIP,
	}
	if localIP == "" || strings.HasPrefix(localIP, "169.254.") {
		ipStep.Status = "fail"
		ipStep.Detail = "APIPA / missing IPv4 address (DHCP failure suspected)"
	} else if strings.HasPrefix(localIP, "127.") {
		ipStep.Status = "warn"
		ipStep.Detail = "Loopback address only"
	} else if isValidStrictIPv4Local(localIP) {
		ipStep.Status = "pass"
		if resp.LocalCIDR != "" {
			ipStep.Detail = fmt.Sprintf("Valid IPv4 (%s)", resp.LocalCIDR)
		} else {
			ipStep.Detail = "Valid IPv4 address assigned"
		}
	} else {
		ipStep.Status = "warn"
		ipStep.Detail = "Non-standard IPv4 assignment"
	}
	resp.Steps = append(resp.Steps, ipStep)

	// Step 3: Default Gateway Reachability
	gwStep := AutoTestStep{
		ID:      "gateway",
		LabelKo: "기본 게이트웨이 응답",
		LabelEn: "Default Gateway",
		Value:   gwIP,
	}
	if !isValidStrictIPv4Local(gwIP) {
		gwStep.Status = "skip"
		gwStep.Detail = "No gateway IPv4 available"
	} else {
		gwStart := time.Now()
		alive := isAlivePingWithTimeout(ctx, gwIP, 800)
		rttMs := roundTwo(float64(time.Since(gwStart).Microseconds()) / 1000.0)
		method := "ICMP"
		if !alive {
			if p, tcpRtt, ok := probeTcpFirstOpen(ctx, gwIP, []int{80, 443, 53, 22}, 500*time.Millisecond); ok {
				alive = true
				rttMs = tcpRtt
				method = fmt.Sprintf("TCP/%d", p)
			}
		}
		if alive {
			gwStep.LatencyMs = rttMs
			if rttMs >= 20 {
				gwStep.Status = "warn"
				gwStep.Detail = fmt.Sprintf("%s reachable but high RTT (%.2fms)", method, rttMs)
			} else {
				gwStep.Status = "pass"
				gwStep.Detail = fmt.Sprintf("%s reachable (%.2fms)", method, rttMs)
			}
		} else {
			gwStep.Status = "fail"
			gwStep.Detail = "Gateway unreachable (ICMP & TCP/80,443,53,22 failed)"
		}
	}
	resp.Steps = append(resp.Steps, gwStep)

	// Step 4: DNS Resolution Check
	dnsStep := AutoTestStep{
		ID:      "dns",
		LabelKo: "DNS 질의 응답",
		LabelEn: "DNS Resolution",
		Value:   dnsHost,
	}
	dnsCtx, dnsCancel := context.WithTimeout(ctx, 2000*time.Millisecond)
	dnsStart := time.Now()
	addrs, dnsErr := net.DefaultResolver.LookupIPAddr(dnsCtx, dnsHost)
	dnsLatency := roundTwo(float64(time.Since(dnsStart).Microseconds()) / 1000.0)
	dnsCancel()
	if dnsErr == nil && len(addrs) > 0 {
		dnsStep.LatencyMs = dnsLatency
		if dnsLatency >= 350 {
			dnsStep.Status = "warn"
			dnsStep.Detail = fmt.Sprintf("Resolved %d record(s) slowly (%.1fms)", len(addrs), dnsLatency)
		} else {
			dnsStep.Status = "pass"
			dnsStep.Detail = fmt.Sprintf("Resolved %d record(s) → %s", len(addrs), addrs[0].IP.String())
		}
	} else {
		dnsStep.Status = "fail"
		if dnsErr != nil {
			dnsStep.Detail = truncateUTF8(dnsErr.Error(), 160)
		} else {
			dnsStep.Detail = "No DNS records returned"
		}
	}
	resp.Steps = append(resp.Steps, dnsStep)

	// Step 5: External Internet Reachability (allowlisted targets only)
	netStep := AutoTestStep{
		ID:      "internet",
		LabelKo: "외부 인터넷 도달성",
		LabelEn: "Internet Reachability",
		Value:   internetTarget,
	}
	netDialer := &net.Dialer{Timeout: 1800 * time.Millisecond}
	netStart := time.Now()
	netConn, netErr := netDialer.DialContext(ctx, "tcp", internetTarget)
	netLatency := roundTwo(float64(time.Since(netStart).Microseconds()) / 1000.0)
	if netErr == nil {
		_ = netConn.Close()
		netStep.LatencyMs = netLatency
		if netLatency >= 150 {
			netStep.Status = "warn"
			netStep.Detail = fmt.Sprintf("TCP connected with high latency (%.1fms)", netLatency)
		} else {
			netStep.Status = "pass"
			netStep.Detail = fmt.Sprintf("TCP connected (%.1fms)", netLatency)
		}
	} else {
		netStep.Status = "fail"
		netStep.Detail = fmt.Sprintf("Unreachable (%s)", truncateUTF8(netErr.Error(), 140))
	}
	resp.Steps = append(resp.Steps, netStep)

	// Step 6: Nearest Switch (passive L2 ring cache snapshot)
	swStep := AutoTestStep{
		ID:      "nearest_switch",
		LabelKo: "인접 스위치 (LLDP/CDP/EDP)",
		LabelEn: "Nearest Switch (LLDP/CDP/EDP)",
	}
	cached := snapshotL2RingCache(nowMs)
	if len(cached) > 0 {
		top := cached[0]
		resp.NearestSwitch = &AutoTestNearestSwitch{
			Protocol:      top.Protocol,
			SwitchName:    top.SwitchName,
			PortID:        top.PortID,
			ManagementIP:  top.ManagementIP,
			NativeVlanID:  top.NativeVlanID,
			LinkDuplex:    top.LinkDuplex,
			PoePowerWatts: top.PoePowerWatts,
			VendorName:    top.VendorName,
		}
		swStep.Status = "pass"
		swStep.Value = fmt.Sprintf("%s · %s", top.SwitchName, top.PortID)
		detailParts := []string{strings.ToUpper(top.Protocol)}
		if top.NativeVlanID > 0 {
			detailParts = append(detailParts, fmt.Sprintf("VLAN %d", top.NativeVlanID))
		}
		if top.LinkDuplex != "" {
			detailParts = append(detailParts, top.LinkDuplex)
		}
		if top.PoePowerWatts > 0 {
			detailParts = append(detailParts, fmt.Sprintf("PoE %.1fW", top.PoePowerWatts))
		}
		swStep.Detail = strings.Join(detailParts, " · ")
	} else {
		swStep.Status = "warn"
		swStep.Detail = "No cached L2 switch beacon yet (run 30s L2 listen or SNMP poll)"
	}
	resp.Steps = append(resp.Steps, swStep)

	// Compute score & overall verdict
	weights := map[string]int{
		"link":           20,
		"dhcp_ip":        20,
		"gateway":        20,
		"dns":            15,
		"internet":       15,
		"nearest_switch": 10,
	}
	score := 0
	hasFail := false
	hasWarn := false
	for _, s := range resp.Steps {
		w := weights[s.ID]
		switch s.Status {
		case "pass":
			score += w
		case "warn":
			score += w / 2
			hasWarn = true
		case "fail":
			hasFail = true
		case "skip":
			score += w / 2
		}
	}
	resp.Score = score
	switch {
	case hasFail:
		resp.OverallStatus = "fail"
	case hasWarn:
		resp.OverallStatus = "warn"
	default:
		resp.OverallStatus = "pass"
	}
	resp.DurationMs = time.Since(started).Milliseconds()
	return resp
}

func computeLinkQualityStats(samples []LinkQualitySample) (received, lost int, lossPct, minMs, avgMs, maxMs, p95Ms, jitterMs float64) {
	rtts := make([]float64, 0, len(samples))
	var prevRtt float64
	hasPrev := false
	jitterSum := 0.0
	jitterCount := 0

	for _, s := range samples {
		if !s.Success {
			lost++
			hasPrev = false
			continue
		}
		received++
		rtts = append(rtts, s.RttMs)
		if hasPrev {
			jitterSum += math.Abs(s.RttMs - prevRtt)
			jitterCount++
		}
		prevRtt = s.RttMs
		hasPrev = true
	}

	total := len(samples)
	if total > 0 {
		lossPct = roundTwo((float64(lost) / float64(total)) * 100.0)
	}
	if len(rtts) == 0 {
		return received, lost, lossPct, 0, 0, 0, 0, 0
	}
	sorted := make([]float64, len(rtts))
	copy(sorted, rtts)
	sort.Float64s(sorted)

	sum := 0.0
	for _, v := range sorted {
		sum += v
	}
	minMs = roundTwo(sorted[0])
	maxMs = roundTwo(sorted[len(sorted)-1])
	avgMs = roundTwo(sum / float64(len(sorted)))
	p95Idx := int(math.Ceil(0.95*float64(len(sorted)))) - 1
	if p95Idx < 0 {
		p95Idx = 0
	}
	if p95Idx >= len(sorted) {
		p95Idx = len(sorted) - 1
	}
	p95Ms = roundTwo(sorted[p95Idx])
	if jitterCount > 0 {
		jitterMs = roundTwo(jitterSum / float64(jitterCount))
	}
	return received, lost, lossPct, minMs, avgMs, maxMs, p95Ms, jitterMs
}

func gradeLinkQuality(lossPct, avgMs, jitterMs float64, received int) (score int, grade string, hint string) {
	if received == 0 {
		return 0, "F", "unreachable"
	}
	s := 100.0
	s -= lossPct * 1.8
	if avgMs > 5 {
		s -= math.Min(25, (avgMs-5)*0.4)
	}
	if jitterMs > 2 {
		s -= math.Min(25, (jitterMs-2)*2.5)
	}
	score = int(math.Round(s))
	if score < 0 {
		score = 0
	}
	if score > 100 {
		score = 100
	}
	switch {
	case score >= 90 && lossPct == 0:
		grade = "A"
	case score >= 78:
		grade = "B"
	case score >= 62:
		grade = "C"
	case score >= 40:
		grade = "D"
	default:
		grade = "F"
	}
	switch {
	case lossPct >= 10:
		hint = "packet_loss"
	case jitterMs >= 5 || avgMs >= 20:
		hint = "high_jitter_or_wifi"
	case jitterMs >= 2 || lossPct > 0:
		hint = "minor_jitter"
	default:
		hint = "healthy"
	}
	return score, grade, hint
}

func runLinkQualityTest(ctx context.Context, req linkQualityRequest) (LinkQualityResponse, error) {
	targetIP := strings.TrimSpace(req.IP)
	if targetIP == "" {
		targetIP = strings.TrimSpace(req.TargetIP)
	}
	if !isAllowedLinkQualityTarget(targetIP) {
		return LinkQualityResponse{}, fmt.Errorf("only private, loopback, or link-local IPv4 targets are allowed")
	}
	if req.Port < 0 || req.Port > 65535 {
		return LinkQualityResponse{}, fmt.Errorf("port must be between 1 and 65535")
	}

	count := req.Count
	if count <= 0 {
		count = 15
	}
	if count < 5 {
		count = 5
	}
	if count > 60 {
		count = 60
	}
	intervalMs := req.IntervalMs
	if intervalMs <= 0 {
		intervalMs = 60
	}
	if intervalMs < 20 {
		intervalMs = 20
	}
	if intervalMs > 500 {
		intervalMs = 500
	}
	timeoutMs := req.TimeoutMs
	if timeoutMs <= 0 {
		timeoutMs = 500
	}
	if timeoutMs < 150 {
		timeoutMs = 150
	}
	if timeoutMs > 2000 {
		timeoutMs = 2000
	}

	started := time.Now()
	localIP, _ := getLocalIP()
	primary := pickPrimaryInterface(getAllInterfaces(), localIP)
	ifaceMtu := 0
	if primary != nil {
		ifaceMtu = primary.MTU
	}

	candidatePorts := make([]int, 0, 7)
	if req.Port >= 1 && req.Port <= 65535 {
		candidatePorts = append(candidatePorts, req.Port)
	}
	for _, p := range []int{443, 80, 22, 445, 53, 8080} {
		if p != req.Port {
			candidatePorts = append(candidatePorts, p)
		}
	}

	activePort, _, hasTcp := probeTcpFirstOpen(ctx, targetIP, candidatePorts, time.Duration(timeoutMs)*time.Millisecond)
	method := "icmp"
	if hasTcp {
		method = "tcp"
	}

	samples := make([]LinkQualitySample, 0, count)
	dialer := &net.Dialer{Timeout: time.Duration(timeoutMs) * time.Millisecond}
	for seq := 1; seq <= count; seq++ {
		if ctx.Err() != nil {
			break
		}
		sample := LinkQualitySample{Seq: seq, Method: method}
		t0 := time.Now()
		if method == "tcp" {
			conn, err := dialer.DialContext(ctx, "tcp", net.JoinHostPort(targetIP, strconv.Itoa(activePort)))
			if err == nil {
				sample.Success = true
				sample.RttMs = roundTwo(float64(time.Since(t0).Microseconds()) / 1000.0)
				_ = conn.Close()
			}
		} else {
			if isAlivePingWithTimeout(ctx, targetIP, timeoutMs) {
				sample.Success = true
				sample.RttMs = roundTwo(float64(time.Since(t0).Microseconds()) / 1000.0)
			}
		}
		samples = append(samples, sample)

		if seq < count && intervalMs > 0 {
			timer := time.NewTimer(time.Duration(intervalMs) * time.Millisecond)
			select {
			case <-ctx.Done():
				timer.Stop()
			case <-timer.C:
			}
		}
	}

	received, lost, lossPct, minMs, avgMs, maxMs, p95Ms, jitterMs := computeLinkQualityStats(samples)
	if received == 0 {
		method = "none"
	}
	score, grade, hint := gradeLinkQuality(lossPct, avgMs, jitterMs, received)

	return LinkQualityResponse{
		Success:        true,
		TargetIP:       targetIP,
		ProbePort:      activePort,
		Method:         method,
		Sent:           len(samples),
		Received:       received,
		Lost:           lost,
		LossPercent:    lossPct,
		MinMs:          minMs,
		AvgMs:          avgMs,
		MaxMs:          maxMs,
		P95Ms:          p95Ms,
		JitterMs:       jitterMs,
		Score:          score,
		QualityGrade:   grade,
		BottleneckHint: hint,
		InterfaceMTU:   ifaceMtu,
		MtuSource:      "interface_mtu",
		DurationMs:     time.Since(started).Milliseconds(),
		TestedAtMs:     started.UnixMilli(),
		Samples:        samples,
	}, nil
}

func handleAutoTestAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	var req autoTestRequest
	switch r.Method {
	case http.MethodGet:
		q := r.URL.Query()
		req.GatewayIP = q.Get("gatewayIp")
		req.DnsTestHost = q.Get("dnsTestHost")
		req.InternetTarget = q.Get("internetTarget")
	case http.MethodPost:
		if status, errMsg := decodeOptionalJSONBody(w, r, 16*1024, &req); status != 0 {
			writeMainJSONError(w, status, false, errMsg)
			return
		}
	default:
		writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
		return
	}

	if gw := strings.TrimSpace(req.GatewayIP); gw != "" && !isAllowedLinkQualityTarget(gw) {
		writeMainJSONError(w, http.StatusBadRequest, false, "gatewayIp must be a private, loopback, or link-local IPv4 address")
		return
	}
	if dns := strings.TrimSpace(req.DnsTestHost); dns != "" && !isValidDnsTestHost(dns) {
		writeMainJSONError(w, http.StatusBadRequest, false, "Invalid dnsTestHost")
		return
	}
	if target := strings.TrimSpace(req.InternetTarget); target != "" && !allowedInternetTargets[target] {
		writeMainJSONError(w, http.StatusBadRequest, false, "Disallowed internetTarget")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	resp := runAutoTest(ctx, req)
	_ = json.NewEncoder(w).Encode(resp)
}

func handleLinkQualityAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	var req linkQualityRequest
	switch r.Method {
	case http.MethodGet:
		q := r.URL.Query()
		req.IP = q.Get("ip")
		if v := strings.TrimSpace(q.Get("port")); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil {
				writeMainJSONError(w, http.StatusBadRequest, false, "Invalid port parameter")
				return
			}
			req.Port = n
		}
		if v := strings.TrimSpace(q.Get("count")); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil {
				writeMainJSONError(w, http.StatusBadRequest, false, "Invalid count parameter")
				return
			}
			req.Count = n
		}
		if v := strings.TrimSpace(q.Get("intervalMs")); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil {
				writeMainJSONError(w, http.StatusBadRequest, false, "Invalid intervalMs parameter")
				return
			}
			req.IntervalMs = n
		}
		if v := strings.TrimSpace(q.Get("timeoutMs")); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil {
				writeMainJSONError(w, http.StatusBadRequest, false, "Invalid timeoutMs parameter")
				return
			}
			req.TimeoutMs = n
		}
	case http.MethodPost:
		if status, errMsg := decodeStrictJSONBody(w, r, 16*1024, &req); status != 0 {
			writeMainJSONError(w, status, false, errMsg)
			return
		}
	default:
		writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
		return
	}

	if req.Port < 0 || req.Port > 65535 {
		writeMainJSONError(w, http.StatusBadRequest, false, "Invalid port parameter")
		return
	}
	select {
	case linkQualitySem <- struct{}{}:
		defer func() { <-linkQualitySem }()
	default:
		writeMainJSONError(w, http.StatusTooManyRequests, false, "Too many concurrent link quality tests (max 4)")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	resp, err := runLinkQualityTest(ctx, req)
	if err != nil {
		writeMainJSONError(w, http.StatusBadRequest, false, err.Error())
		return
	}
	_ = json.NewEncoder(w).Encode(resp)
}
