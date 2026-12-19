package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// hubBeaconRequest controls a safe, rate-limited, rhythmic packet burst toward
// a LAN target IP so a field technician can visually spot which RJ45 port LED
// on a managed switch or unmanaged dummy hub is flashing in the selected pattern.
type hubBeaconRequest struct {
	TargetIP    string `json:"targetIp"`
	Pattern     string `json:"pattern,omitempty"`     // "steady_fast" | "double_blink" | "sos_pulse"
	DurationSec int    `json:"durationSec,omitempty"` // clamped 5..30s
	PortHint    string `json:"portHint,omitempty"`
}

type hubBeaconResponse struct {
	Success     bool   `json:"success"`
	SessionID   string `json:"sessionId,omitempty"`
	TargetIP    string `json:"targetIp"`
	Pattern     string `json:"pattern"`
	DurationSec int    `json:"durationSec"`
	PacketsSent int    `json:"packetsSent"`
	ElapsedMs   int64  `json:"elapsedMs"`
	PortHint    string `json:"portHint,omitempty"`
	Stopped     bool   `json:"stopped,omitempty"`
	Error       string `json:"error,omitempty"`
}

type hubBeaconStopRequest struct {
	SessionID string `json:"sessionId,omitempty"`
	TargetIP  string `json:"targetIp,omitempty"`
}

const maxActiveBeacons = 4

var (
	beaconMu       sync.Mutex
	activeBeacons  = make(map[string]context.CancelFunc)
	activeBeaconIP = make(map[string]string) // sessionID -> targetIP
)

func normalizeBeaconPattern(raw string) string {
	switch strings.TrimSpace(raw) {
	case "double_blink", "sos_pulse", "steady_fast":
		return strings.TrimSpace(raw)
	default:
		return "steady_fast"
	}
}

func isSafeLocalBeaconIP(raw string) (net.IP, bool) {
	ip := net.ParseIP(strings.TrimSpace(raw))
	if ip == nil {
		return nil, false
	}
	v4 := ip.To4()
	if v4 == nil {
		return nil, false
	}
	// Strictly restrict LED beacon bursts to RFC1918 private, link-local, or loopback LAN addresses.
	if v4.IsLoopback() || v4.IsLinkLocalUnicast() || v4.IsPrivate() {
		return v4, true
	}
	return nil, false
}

func runHubPortBeacon(ctx context.Context, targetIP net.IP, pattern string, durationSec int) (packetsSent int, elapsedMs int64, stopped bool, err error) {
	if durationSec < 5 {
		durationSec = 5
	} else if durationSec > 30 {
		durationSec = 30
	}
	pattern = normalizeBeaconPattern(pattern)

	started := time.Now()
	deadline := started.Add(time.Duration(durationSec) * time.Second)

	// Harmless UDP discard/high port datagrams: drives physical RJ45 Rx/Tx LED blink
	// on ANY switch or unmanaged dummy hub without requiring SNMP write credentials.
	raddr := &net.UDPAddr{IP: targetIP, Port: 33439}
	conn, dialErr := net.DialUDP("udp4", nil, raddr)
	if dialErr != nil {
		return 0, time.Since(started).Milliseconds(), false, dialErr
	}
	defer conn.Close()

	// Pattern payload: small 48-byte frame (safe for LAN, low bandwidth, visible LED pulse)
	payload := make([]byte, 48)
	copy(payload, "GRIDSCAN-PORT-LED-LOCATOR")

	sleepWithCtx := func(d time.Duration) bool {
		t := time.NewTimer(d)
		defer t.Stop()
		select {
		case <-ctx.Done():
			return false
		case <-t.C:
			return true
		}
	}

	sendBurst := func(count int, gap time.Duration) bool {
		for i := 0; i < count; i++ {
			if ctx.Err() != nil || time.Now().After(deadline) {
				return false
			}
			_, _ = conn.Write(payload)
			packetsSent++
			if i+1 < count && gap > 0 {
				if !sleepWithCtx(gap) {
					return false
				}
			}
		}
		return true
	}

	for time.Now().Before(deadline) {
		if ctx.Err() != nil {
			stopped = true
			break
		}
		switch pattern {
		case "double_blink":
			// Blink-Blink · pause (distinct from normal background traffic)
			if !sendBurst(18, 12*time.Millisecond) || !sleepWithCtx(180*time.Millisecond) {
				stopped = ctx.Err() != nil
				goto done
			}
			if !sendBurst(18, 12*time.Millisecond) || !sleepWithCtx(820*time.Millisecond) {
				stopped = ctx.Err() != nil
				goto done
			}
		case "sos_pulse":
			// Short-Long-Short rhythm for crowded 48-port racks
			if !sendBurst(12, 12*time.Millisecond) || !sleepWithCtx(220*time.Millisecond) {
				stopped = ctx.Err() != nil
				goto done
			}
			if !sendBurst(36, 10*time.Millisecond) || !sleepWithCtx(220*time.Millisecond) {
				stopped = ctx.Err() != nil
				goto done
			}
			if !sendBurst(12, 12*time.Millisecond) || !sleepWithCtx(900*time.Millisecond) {
				stopped = ctx.Err() != nil
				goto done
			}
		default: // "steady_fast" — 0.8s burst ON / 0.8s OFF
			if !sendBurst(45, 16*time.Millisecond) || !sleepWithCtx(800*time.Millisecond) {
				stopped = ctx.Err() != nil
				goto done
			}
		}
	}

done:
	return packetsSent, time.Since(started).Milliseconds(), stopped, nil
}

func handleHubPortBeaconAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusNoContent) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
		return
	}

	rawJSON, status, errMsg := readStrictRawJSONObject(w, r, 64*1024, false)
	if status != 0 {
		writeMainJSONError(w, status, true, errMsg)
		return
	}

	var req hubBeaconRequest
	if err := json.Unmarshal([]byte(rawJSON), &req); err != nil {
		writeMainJSONError(w, http.StatusBadRequest, true, "Invalid port beacon request payload")
		return
	}

	targetIP, ok := isSafeLocalBeaconIP(req.TargetIP)
	if !ok {
		writeMainJSONError(w, http.StatusBadRequest, true, "Port LED beacon is restricted to local/private LAN IPv4 addresses")
		return
	}

	pattern := normalizeBeaconPattern(req.Pattern)
	durationSec := req.DurationSec
	if durationSec <= 0 {
		durationSec = 10
	} else if durationSec < 5 {
		durationSec = 5
	} else if durationSec > 30 {
		durationSec = 30
	}

	sessionID := fmt.Sprintf("beacon-%d-%s", time.Now().UnixNano(), targetIP.String())
	ctx, cancel := context.WithCancel(r.Context())

	beaconMu.Lock()
	// Cancel any existing beacon on the same IP to avoid stacking traffic
	for sid, ip := range activeBeaconIP {
		if ip == targetIP.String() {
			if prevCancel, exists := activeBeacons[sid]; exists {
				prevCancel()
			}
			delete(activeBeacons, sid)
			delete(activeBeaconIP, sid)
		}
	}
	if len(activeBeacons) >= maxActiveBeacons {
		beaconMu.Unlock()
		cancel()
		writeMainJSONError(w, http.StatusTooManyRequests, true, fmt.Sprintf("Maximum concurrent port LED beacons (%d) reached", maxActiveBeacons))
		return
	}
	activeBeacons[sessionID] = cancel
	activeBeaconIP[sessionID] = targetIP.String()
	beaconMu.Unlock()

	defer func() {
		cancel()
		beaconMu.Lock()
		delete(activeBeacons, sessionID)
		delete(activeBeaconIP, sessionID)
		beaconMu.Unlock()
	}()

	packetsSent, elapsedMs, stopped, runErr := runHubPortBeacon(ctx, targetIP, pattern, durationSec)
	if runErr != nil {
		writeMainJSONError(w, http.StatusBadGateway, true, fmt.Sprintf("Failed to open UDP beacon socket: %v", runErr))
		return
	}

	_ = json.NewEncoder(w).Encode(hubBeaconResponse{
		Success:     true,
		SessionID:   sessionID,
		TargetIP:    targetIP.String(),
		Pattern:     pattern,
		DurationSec: durationSec,
		PacketsSent: packetsSent,
		ElapsedMs:   elapsedMs,
		PortHint:    strings.TrimSpace(req.PortHint),
		Stopped:     stopped,
	})
}

func handleHubPortBeaconStopAPI(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusNoContent) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
		return
	}

	rawJSON, status, errMsg := readStrictRawJSONObject(w, r, 16*1024, false)
	if status != 0 {
		writeMainJSONError(w, status, true, errMsg)
		return
	}

	var req hubBeaconStopRequest
	if strings.TrimSpace(rawJSON) != "" && strings.TrimSpace(rawJSON) != "{}" {
		if err := json.Unmarshal([]byte(rawJSON), &req); err != nil {
			writeMainJSONError(w, http.StatusBadRequest, true, "Invalid port beacon stop payload")
			return
		}
	}

	stoppedCount := 0
	beaconMu.Lock()
	for sid, cancelFn := range activeBeacons {
		if (req.SessionID != "" && sid == req.SessionID) ||
			(req.TargetIP != "" && activeBeaconIP[sid] == strings.TrimSpace(req.TargetIP)) ||
			(req.SessionID == "" && req.TargetIP == "") {
			cancelFn()
			delete(activeBeacons, sid)
			delete(activeBeaconIP, sid)
			stoppedCount++
		}
	}
	beaconMu.Unlock()

	_ = json.NewEncoder(w).Encode(map[string]any{
		"success":      true,
		"stoppedCount": stoppedCount,
	})
}
