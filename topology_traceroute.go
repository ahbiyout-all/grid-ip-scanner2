package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os/exec"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

type TopologyTraceHopDTO struct {
	HopNumber     int     `json:"hopNumber"`
	IP            string  `json:"ip,omitempty"`
	Hostname      string  `json:"hostname,omitempty"`
	RttMs         float64 `json:"rttMs,omitempty"`
	TimedOut      bool    `json:"timedOut"`
	Status        string  `json:"status"` // reachable | timeout | target
	IsPrivate     bool    `json:"isPrivate"`
	IsTarget      bool    `json:"isTarget"`
	LastCheckedMs int64   `json:"lastCheckedMs"`
}

type TopologyTraceRequest struct {
	TargetIP  string `json:"targetIp"`
	GatewayIP string `json:"gatewayIp,omitempty"`
	MaxHops   int    `json:"maxHops,omitempty"`
	TimeoutMs int    `json:"timeoutMs,omitempty"`
}

type TopologyTraceResponse struct {
	Success         bool                  `json:"success"`
	TargetIP        string                `json:"targetIp"`
	GatewayIP       string                `json:"gatewayIp,omitempty"`
	ProbeMethod     string                `json:"probeMethod"`
	MaxHops         int                   `json:"maxHops"`
	TotalDurationMs int64                 `json:"totalDurationMs"`
	Reached         bool                  `json:"reached"`
	ExecutedAt      int64                 `json:"executedAt"`
	Hops            []TopologyTraceHopDTO `json:"hops"`
	Error           string                `json:"error,omitempty"`
}

type TopologyHopProbeRequest struct {
	IPs       []string `json:"ips"`
	TimeoutMs int      `json:"timeoutMs,omitempty"`
}

type TopologyHopProbeEntry struct {
	IP          string  `json:"ip"`
	Reachable   bool    `json:"reachable"`
	RttMs       float64 `json:"rttMs,omitempty"`
	Hostname    string  `json:"hostname,omitempty"`
	Method      string  `json:"method"`
	CheckedAtMs int64   `json:"checkedAtMs"`
}

type TopologyHopProbeResponse struct {
	Success     bool                    `json:"success"`
	CheckedAtMs int64                   `json:"checkedAtMs"`
	Results     []TopologyHopProbeEntry `json:"results"`
	Error       string                  `json:"error,omitempty"`
}

var (
	reTraceLineStart = regexp.MustCompile(`^\s*(\d{1,2})(?:\s*:|\s+)(.*)$`)
	reTraceIPv4      = regexp.MustCompile(`\b(\d{1,3}(?:\.\d{1,3}){3})\b`)
	reTraceRtt       = regexp.MustCompile(`(<\s*1|\d+(?:\.\d+)?)\s*ms\b`)
)

func isPrivateOrLocalIPv4(ipStr string) bool {
	ip := net.ParseIP(strings.TrimSpace(ipStr))
	if ip == nil {
		return false
	}
	v4 := ip.To4()
	if v4 == nil {
		return false
	}
	return v4.IsPrivate() || v4.IsLoopback() || v4.IsLinkLocalUnicast()
}

func roundRttMs(v float64) float64 {
	if v <= 0 {
		return 0
	}
	if v < 0.1 {
		return 0.5
	}
	return float64(int(v*100+0.5)) / 100.0
}

func parseTracerouteOutput(rawOutput string, targetIP string) []TopologyTraceHopDTO {
	nowMs := time.Now().UnixMilli()
	lines := strings.Split(strings.ReplaceAll(rawOutput, "\r\n", "\n"), "\n")
	hops := make([]TopologyTraceHopDTO, 0, 16)
	seenHopNum := make(map[int]bool)

	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}
		m := reTraceLineStart.FindStringSubmatch(trimmed)
		if len(m) != 3 {
			continue
		}
		hopNum, err := strconv.Atoi(m[1])
		if err != nil || hopNum < 1 || hopNum > 64 || seenHopNum[hopNum] {
			continue
		}
		rest := m[2]
		// Skip header lines containing numbers at start if no hop indicators
		if strings.Contains(strings.ToLower(trimmed), "traceroute to") ||
			strings.Contains(strings.ToLower(trimmed), "tracing route to") ||
			strings.Contains(strings.ToLower(trimmed), "over a maximum of") {
			continue
		}

		// Extract first valid IPv4 in the hop line
		foundIP := ""
		ipMatches := reTraceIPv4.FindAllString(rest, -1)
		for _, cand := range ipMatches {
			parsed := net.ParseIP(cand)
			if parsed != nil && parsed.To4() != nil {
				foundIP = parsed.String()
				break
			}
		}

		// Extract RTT samples (e.g. "<1 ms", "1 ms", "4.82 ms")
		rttMatches := reTraceRtt.FindAllStringSubmatch(rest, -1)
		var rttSum float64
		var rttCount int
		for _, rm := range rttMatches {
			token := strings.ReplaceAll(strings.TrimSpace(rm[1]), " ", "")
			if token == "<1" {
				rttSum += 0.5
				rttCount++
				continue
			}
			if val, convErr := strconv.ParseFloat(token, 64); convErr == nil && val >= 0 {
				rttSum += val
				rttCount++
			}
		}

		var avgRtt float64
		if rttCount > 0 {
			avgRtt = roundRttMs(rttSum / float64(rttCount))
		}

		timedOut := foundIP == ""
		status := "reachable"
		isTarget := foundIP != "" && foundIP == targetIP
		if timedOut {
			status = "timeout"
		} else if isTarget {
			status = "target"
		}

		seenHopNum[hopNum] = true
		hops = append(hops, TopologyTraceHopDTO{
			HopNumber:     hopNum,
			IP:            foundIP,
			RttMs:         avgRtt,
			TimedOut:      timedOut,
			Status:        status,
			IsPrivate:     isPrivateOrLocalIPv4(foundIP),
			IsTarget:      isTarget,
			LastCheckedMs: nowMs,
		})

		if isTarget {
			break
		}
	}

	return hops
}

func resolveShortHostname(ctx context.Context, ip string) string {
	if ip == "" {
		return ""
	}
	dnsCtx, cancel := context.WithTimeout(ctx, 250*time.Millisecond)
	defer cancel()
	resolver := &net.Resolver{}
	if names, err := resolver.LookupAddr(dnsCtx, ip); err == nil && len(names) > 0 {
		return strings.TrimSuffix(strings.TrimSpace(names[0]), ".")
	}
	return ""
}

func probeSingleHopLive(ctx context.Context, ip string, timeoutMs int) TopologyHopProbeEntry {
	nowMs := time.Now().UnixMilli()
	entry := TopologyHopProbeEntry{
		IP:          ip,
		Reachable:   false,
		Method:      "icmp",
		CheckedAtMs: nowMs,
	}

	if timeoutMs < 200 {
		timeoutMs = 200
	} else if timeoutMs > 2500 {
		timeoutMs = 2500
	}

	t0 := time.Now()
	if isAlivePingWithTimeout(ctx, ip, timeoutMs) {
		entry.Reachable = true
		entry.RttMs = roundRttMs(float64(time.Since(t0).Microseconds()) / 1000.0)
		entry.Method = "icmp"
	} else {
		// Fallback TCP reachability probe on common gateway/device ports when ICMP is blocked
		dialTimeout := time.Duration(minInt(timeoutMs, 450)) * time.Millisecond
		dialer := &net.Dialer{Timeout: dialTimeout}
		for _, port := range []int{80, 443, 22, 445, 53} {
			if ctx.Err() != nil {
				break
			}
			pt0 := time.Now()
			conn, err := dialer.DialContext(ctx, "tcp", net.JoinHostPort(ip, strconv.Itoa(port)))
			if err == nil {
				_ = conn.Close()
				entry.Reachable = true
				entry.RttMs = roundRttMs(float64(time.Since(pt0).Microseconds()) / 1000.0)
				entry.Method = fmt.Sprintf("tcp:%d", port)
				break
			}
		}
	}

	if host := resolveShortHostname(ctx, ip); host != "" {
		entry.Hostname = host
	}
	entry.CheckedAtMs = time.Now().UnixMilli()
	return entry
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func runTopologyTraceroute(ctx context.Context, targetIP string, gatewayIP string, maxHops int, timeoutMs int) TopologyTraceResponse {
	startTime := time.Now()
	resp := TopologyTraceResponse{
		Success:    true,
		TargetIP:   targetIP,
		GatewayIP:  gatewayIP,
		MaxHops:    maxHops,
		ExecutedAt: startTime.UnixMilli(),
		Hops:       []TopologyTraceHopDTO{},
	}

	var rawOut string
	var probeMethod string
	var execErr error

	// Total bounded command budget so slow hops do not stall request forever
	traceBudget := time.Duration(maxHops*timeoutMs+3000) * time.Millisecond
	if traceBudget > 18*time.Second {
		traceBudget = 18 * time.Second
	}
	traceCtx, cancel := context.WithTimeout(ctx, traceBudget)
	defer cancel()

	if runtime.GOOS == "windows" {
		probeMethod = "windows_tracert"
		cmd := newPlatformSystemCmd(
			traceCtx,
			"tracert.exe",
			"-d",
			"-h", strconv.Itoa(maxHops),
			"-w", strconv.Itoa(timeoutMs),
			targetIP,
		)
		hideWindow(cmd)
		outBytes, err := cmd.CombinedOutput()
		rawOut = decodeANSI(outBytes)
		execErr = err
	} else if traceroutePath, lookErr := exec.LookPath("traceroute"); lookErr == nil && traceroutePath != "" {
		probeMethod = "unix_traceroute"
		waitSec := strconv.Itoa(max(1, (timeoutMs+999)/1000))
		cmd := exec.CommandContext(
			traceCtx,
			traceroutePath,
			"-n",
			"-q", "1",
			"-w", waitSec,
			"-m", strconv.Itoa(maxHops),
			targetIP,
		)
		outBytes, err := cmd.CombinedOutput()
		rawOut = string(outBytes)
		execErr = err
	} else if tracepathPath, lookErr := exec.LookPath("tracepath"); lookErr == nil && tracepathPath != "" {
		probeMethod = "linux_tracepath"
		cmd := exec.CommandContext(
			traceCtx,
			tracepathPath,
			"-n",
			"-m", strconv.Itoa(maxHops),
			targetIP,
		)
		outBytes, err := cmd.CombinedOutput()
		rawOut = string(outBytes)
		execErr = err
	} else {
		probeMethod = "go_live_probe_fallback"
		execErr = fmt.Errorf("native traceroute tool unavailable")
	}

	parsedHops := parseTracerouteOutput(rawOut, targetIP)
	if len(parsedHops) > 0 {
		resp.ProbeMethod = probeMethod
		resp.Hops = parsedHops
	} else {
		// Pure-Go structured reachability fallback (probes gateway + target directly)
		resp.ProbeMethod = "go_live_probe_fallback"
		fallbackHops := make([]TopologyTraceHopDTO, 0, 2)
		hopNum := 1
		if gatewayIP != "" && gatewayIP != targetIP {
			gwProbe := probeSingleHopLive(ctx, gatewayIP, minInt(timeoutMs, 700))
			fallbackHops = append(fallbackHops, TopologyTraceHopDTO{
				HopNumber:     hopNum,
				IP:            gatewayIP,
				Hostname:      gwProbe.Hostname,
				RttMs:         gwProbe.RttMs,
				TimedOut:      !gwProbe.Reachable,
				Status:        ternaryStatus(gwProbe.Reachable, "reachable", "timeout"),
				IsPrivate:     isPrivateOrLocalIPv4(gatewayIP),
				IsTarget:      false,
				LastCheckedMs: gwProbe.CheckedAtMs,
			})
			hopNum++
		}
		targetProbe := probeSingleHopLive(ctx, targetIP, minInt(timeoutMs, 900))
		fallbackHops = append(fallbackHops, TopologyTraceHopDTO{
			HopNumber:     hopNum,
			IP:            targetIP,
			Hostname:      targetProbe.Hostname,
			RttMs:         targetProbe.RttMs,
			TimedOut:      !targetProbe.Reachable,
			Status:        ternaryStatus(targetProbe.Reachable, "target", "timeout"),
			IsPrivate:     isPrivateOrLocalIPv4(targetIP),
			IsTarget:      true,
			LastCheckedMs: targetProbe.CheckedAtMs,
		})
		resp.Hops = fallbackHops
		if execErr != nil && !targetProbe.Reachable {
			resp.Error = execErr.Error()
		}
	}

	// Concurrent short reverse-DNS enrichment for unique named hops
	var wg sync.WaitGroup
	var mu sync.Mutex
	seenDNS := make(map[string]bool)
	for i := range resp.Hops {
		hopIP := resp.Hops[i].IP
		if hopIP == "" || resp.Hops[i].Hostname != "" || seenDNS[hopIP] {
			continue
		}
		seenDNS[hopIP] = true
		wg.Add(1)
		go func(idx int, ipAddr string) {
			defer wg.Done()
			hName := resolveShortHostname(ctx, ipAddr)
			if hName != "" {
				mu.Lock()
				for j := range resp.Hops {
					if resp.Hops[j].IP == ipAddr && resp.Hops[j].Hostname == "" {
						resp.Hops[j].Hostname = hName
					}
				}
				mu.Unlock()
			}
		}(i, hopIP)
	}
	wg.Wait()

	// Trim trailing consecutive timeouts if target was never reached unless all timed out
	reached := false
	for _, h := range resp.Hops {
		if h.IsTarget && !h.TimedOut {
			reached = true
			break
		}
	}
	resp.Hops = trimTrailingTimeoutHops(resp.Hops, reached)
	resp.Reached = reached
	resp.TotalDurationMs = time.Since(startTime).Milliseconds()
	return resp
}

func trimTrailingTimeoutHops(hops []TopologyTraceHopDTO, reached bool) []TopologyTraceHopDTO {
	if reached || len(hops) <= 1 {
		return hops
	}
	lastReachableIdx := -1
	for i := len(hops) - 1; i >= 0; i-- {
		if !hops[i].TimedOut {
			lastReachableIdx = i
			break
		}
	}
	if lastReachableIdx >= 0 && lastReachableIdx < len(hops)-1 {
		return hops[:lastReachableIdx+1]
	}
	return hops
}

func ternaryStatus(ok bool, tVal, fVal string) string {
	if ok {
		return tVal
	}
	return fVal
}

func handleTopologyTracerouteAPI(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Method not allowed",
		})
		return
	}

	bodyBytes, err := io.ReadAll(io.LimitReader(r.Body, 64*1024))
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Failed to read request body",
		})
		return
	}
	var req TopologyTraceRequest
	if len(bytes.TrimSpace(bodyBytes)) == 0 || json.Unmarshal(bodyBytes, &req) != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Invalid JSON payload",
		})
		return
	}

	parsedTarget := net.ParseIP(strings.TrimSpace(req.TargetIP))
	if parsedTarget == nil || parsedTarget.To4() == nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Valid IPv4 targetIp is required",
		})
		return
	}
	targetIP := parsedTarget.String()

	gatewayIP := ""
	if strings.TrimSpace(req.GatewayIP) != "" {
		if parsedGw := net.ParseIP(strings.TrimSpace(req.GatewayIP)); parsedGw != nil && parsedGw.To4() != nil {
			gatewayIP = parsedGw.String()
		}
	}

	maxHops := req.MaxHops
	if maxHops <= 0 {
		maxHops = 14
	} else if maxHops > 30 {
		maxHops = 30
	}

	timeoutMs := req.TimeoutMs
	if timeoutMs <= 0 {
		timeoutMs = 700
	} else if timeoutMs < 300 {
		timeoutMs = 300
	} else if timeoutMs > 2500 {
		timeoutMs = 2500
	}

	result := runTopologyTraceroute(r.Context(), targetIP, gatewayIP, maxHops, timeoutMs)
	_ = json.NewEncoder(w).Encode(result)
}

func handleTopologyHopProbeAPI(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Method not allowed",
		})
		return
	}

	bodyBytes, err := io.ReadAll(io.LimitReader(r.Body, 64*1024))
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Failed to read request body",
		})
		return
	}
	var req TopologyHopProbeRequest
	if len(bytes.TrimSpace(bodyBytes)) == 0 || json.Unmarshal(bodyBytes, &req) != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "Invalid JSON payload",
		})
		return
	}

	if len(req.IPs) == 0 || len(req.IPs) > 32 {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "ips array must contain between 1 and 32 IPv4 addresses",
		})
		return
	}

	cleanIPs := make([]string, 0, len(req.IPs))
	seen := make(map[string]bool, len(req.IPs))
	for _, raw := range req.IPs {
		parsed := net.ParseIP(strings.TrimSpace(raw))
		if parsed == nil || parsed.To4() == nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   fmt.Sprintf("Invalid IPv4 address: %q", raw),
			})
			return
		}
		norm := parsed.String()
		if !seen[norm] {
			seen[norm] = true
			cleanIPs = append(cleanIPs, norm)
		}
	}

	timeoutMs := req.TimeoutMs
	if timeoutMs <= 0 {
		timeoutMs = 700
	} else if timeoutMs < 200 {
		timeoutMs = 200
	} else if timeoutMs > 2500 {
		timeoutMs = 2500
	}

	probeCtx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()

	results := make([]TopologyHopProbeEntry, len(cleanIPs))
	var wg sync.WaitGroup
	sem := make(chan struct{}, 8)
	for i, ipAddr := range cleanIPs {
		wg.Add(1)
		go func(idx int, ip string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			results[idx] = probeSingleHopLive(probeCtx, ip, timeoutMs)
		}(i, ipAddr)
	}
	wg.Wait()

	_ = json.NewEncoder(w).Encode(TopologyHopProbeResponse{
		Success:     true,
		CheckedAtMs: time.Now().UnixMilli(),
		Results:     results,
	})
}
