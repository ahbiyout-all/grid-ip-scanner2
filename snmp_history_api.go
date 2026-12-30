package main

import (
	"encoding/json"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	maxSnmpHistoryRecords = 500
	maxSnmpHistoryBody    = 2 * 1024 * 1024
)

var snmpHistoryMutex sync.RWMutex

type SnmpDeviceHistoryRecord struct {
	ID                 string  `json:"id"`
	SwitchIP           string  `json:"switchIp"`
	SwitchName         string  `json:"switchName,omitempty"`
	VendorName         string  `json:"vendorName,omitempty"`
	HardwareModel      string  `json:"hardwareModel,omitempty"`
	MatchedProfileName string  `json:"matchedProfileName,omitempty"`
	SnmpVersion        string  `json:"snmpVersion,omitempty"`
	TimestampMs        int64   `json:"timestampMs"`
	DurationMs         int64   `json:"durationMs,omitempty"`
	UpPortCount        int     `json:"upPortCount"`
	TotalPorts         int     `json:"totalPorts"`
	TotalFdbCount      int     `json:"totalFdbCount"`
	PoeBudgetWatts     float64 `json:"poeBudgetWatts,omitempty"`
	PoeAllocatedWatts  float64 `json:"poeAllocatedWatts,omitempty"`
	TotalRxBps         float64 `json:"totalRxBps"`
	TotalTxBps         float64 `json:"totalTxBps"`
	PeakPortRxBps      float64 `json:"peakPortRxBps,omitempty"`
	PeakPortTxBps      float64 `json:"peakPortTxBps,omitempty"`
	TotalInErrors      uint64  `json:"totalInErrors"`
	TotalOutErrors     uint64  `json:"totalOutErrors"`
	TotalFcsErrors     uint64  `json:"totalFcsErrors"`
	TotalDiscards      uint64  `json:"totalDiscards"`
	ErrorBurstPorts    int     `json:"errorBurstPorts"`
	BwBreachCount      int     `json:"bwBreachCount"`
	Source             string  `json:"source,omitempty"`
	Summary            string  `json:"summary,omitempty"`
}

type SnmpHistoryPostBody struct {
	Record  *SnmpDeviceHistoryRecord  `json:"record,omitempty"`
	Records []SnmpDeviceHistoryRecord `json:"records,omitempty"`
}

func resolveSnmpHistoryPaths() (portablePath string, fallbackPath string) {
	if exe, err := os.Executable(); err == nil {
		exeDir := filepath.Dir(exe)
		if exeDir != "" && !strings.HasPrefix(exeDir, os.TempDir()) {
			portablePath = filepath.Join(exeDir, "snmp_telemetry_history.json")
		}
	}
	fallbackPath = "snmp_telemetry_history.json"
	if homeDir, err := os.UserHomeDir(); err == nil && homeDir != "" {
		fallbackPath = filepath.Join(homeDir, ".grid_ip_scanner", "snmp_telemetry_history.json")
	}
	return portablePath, fallbackPath
}

func sanitizeSnmpHistoryTarget(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", false
	}
	host := trimmed
	port := 161
	if strings.Contains(trimmed, ":") {
		h, p, err := net.SplitHostPort(trimmed)
		if err != nil {
			return "", false
		}
		pNum, pErr := strconv.Atoi(strings.TrimSpace(p))
		if pErr != nil || pNum < 1 || pNum > 65535 {
			return "", false
		}
		host = h
		port = pNum
	}
	parsed := net.ParseIP(strings.TrimSpace(host))
	if parsed == nil || parsed.To4() == nil {
		return "", false
	}
	ip4 := parsed.To4().String()
	if port != 161 {
		return net.JoinHostPort(ip4, strconv.Itoa(port)), true
	}
	return ip4, true
}

func sanitizeSnmpHistoryRecord(in SnmpDeviceHistoryRecord) (SnmpDeviceHistoryRecord, bool) {
	rawID := strings.TrimSpace(in.ID)
	if rawID == "" || len(rawID) > 80 || hasControlRune(rawID) {
		return SnmpDeviceHistoryRecord{}, false
	}
	id := cleanBoundedText(rawID, 80)
	if id == "" {
		return SnmpDeviceHistoryRecord{}, false
	}
	switchIP, ok := sanitizeSnmpHistoryTarget(in.SwitchIP)
	if !ok {
		return SnmpDeviceHistoryRecord{}, false
	}
	const maxEpochMs int64 = 4102444800000 // 2100-01-01T00:00:00Z
	ts := in.TimestampMs
	if ts <= 0 || ts > maxEpochMs {
		ts = time.Now().UnixMilli()
	}
	dur := in.DurationMs
	if dur < 0 {
		dur = 0
	} else if dur > 300000 {
		dur = 300000
	}
	ver := strings.ToLower(cleanBoundedText(in.SnmpVersion, 8))
	if ver != "v1" && ver != "v2c" && ver != "v3" {
		ver = ""
	}
	source := strings.ToLower(strings.TrimSpace(in.Source))
	if source != "manual" {
		source = "auto"
	}
	const maxBps = 1e13 // 10 Tbps safety ceiling
	return SnmpDeviceHistoryRecord{
		ID:                 id,
		SwitchIP:           switchIP,
		SwitchName:         cleanBoundedText(in.SwitchName, 96),
		VendorName:         cleanBoundedText(in.VendorName, 64),
		HardwareModel:      cleanBoundedText(in.HardwareModel, 96),
		MatchedProfileName: cleanBoundedText(in.MatchedProfileName, 80),
		SnmpVersion:        ver,
		TimestampMs:        ts,
		DurationMs:         dur,
		UpPortCount:        clampIntRange(in.UpPortCount, 0, 4096),
		TotalPorts:         clampIntRange(in.TotalPorts, 0, 4096),
		TotalFdbCount:      clampIntRange(in.TotalFdbCount, 0, 500000),
		PoeBudgetWatts:     clampFloat(in.PoeBudgetWatts, 0, 100000),
		PoeAllocatedWatts:  clampFloat(in.PoeAllocatedWatts, 0, 100000),
		TotalRxBps:         clampFloat(in.TotalRxBps, 0, maxBps),
		TotalTxBps:         clampFloat(in.TotalTxBps, 0, maxBps),
		PeakPortRxBps:      clampFloat(in.PeakPortRxBps, 0, maxBps),
		PeakPortTxBps:      clampFloat(in.PeakPortTxBps, 0, maxBps),
		TotalInErrors:      in.TotalInErrors,
		TotalOutErrors:     in.TotalOutErrors,
		TotalFcsErrors:     in.TotalFcsErrors,
		TotalDiscards:      in.TotalDiscards,
		ErrorBurstPorts:    clampIntRange(in.ErrorBurstPorts, 0, 4096),
		BwBreachCount:      clampIntRange(in.BwBreachCount, 0, 4096),
		Source:             source,
		Summary:            cleanBoundedText(in.Summary, 240),
	}, true
}

func sanitizeSnmpHistoryList(raw []SnmpDeviceHistoryRecord) []SnmpDeviceHistoryRecord {
	seen := make(map[string]bool, len(raw))
	out := make([]SnmpDeviceHistoryRecord, 0, len(raw))
	for _, item := range raw {
		clean, ok := sanitizeSnmpHistoryRecord(item)
		if !ok || seen[clean.ID] {
			continue
		}
		seen[clean.ID] = true
		out = append(out, clean)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].TimestampMs > out[j].TimestampMs
	})
	if len(out) > maxSnmpHistoryRecords {
		out = out[:maxSnmpHistoryRecords]
	}
	return out
}

func readSnmpHistoryLocked(portablePath, fallbackPath string) []SnmpDeviceHistoryRecord {
	var data []byte
	if portablePath != "" {
		if b, err := os.ReadFile(portablePath); err == nil && len(b) > 0 {
			data = b
		}
	}
	if len(data) == 0 && fallbackPath != "" {
		if b, err := os.ReadFile(fallbackPath); err == nil && len(b) > 0 {
			data = b
		}
	}
	if len(data) == 0 {
		return []SnmpDeviceHistoryRecord{}
	}
	var parsed []SnmpDeviceHistoryRecord
	if err := json.Unmarshal(data, &parsed); err != nil {
		return []SnmpDeviceHistoryRecord{}
	}
	return sanitizeSnmpHistoryList(parsed)
}

func persistSnmpHistoryLocked(portablePath, fallbackPath string, list []SnmpDeviceHistoryRecord) bool {
	body, err := json.Marshal(list)
	if err != nil {
		return false
	}
	saved := false
	if portablePath != "" {
		if err := writeAtomicJSONFile(portablePath, ".snmp-history-*.tmp", body); err == nil {
			saved = true
		}
	}
	if fallbackPath != "" {
		if err := writeAtomicJSONFile(fallbackPath, ".snmp-history-*.tmp", body); err == nil {
			saved = true
		}
	}
	return saved
}

func filterSnmpHistoryBySwitch(list []SnmpDeviceHistoryRecord, switchIP string) []SnmpDeviceHistoryRecord {
	if switchIP == "" {
		return list
	}
	out := make([]SnmpDeviceHistoryRecord, 0, len(list))
	for _, rec := range list {
		if rec.SwitchIP == switchIP {
			out = append(out, rec)
		}
	}
	return out
}

func handleSnmpHistoryAPIWithPaths(w http.ResponseWriter, r *http.Request, portablePath, fallbackPath string) {
	if !applyLocalCORS(w, r, "GET, POST, DELETE, OPTIONS", http.StatusNoContent) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	qSwitchRaw := strings.TrimSpace(r.URL.Query().Get("switchIp"))
	qSwitchIP := ""
	if qSwitchRaw != "" {
		norm, ok := sanitizeSnmpHistoryTarget(qSwitchRaw)
		if !ok {
			writeMainJSONError(w, http.StatusBadRequest, true, "Invalid switchIp query parameter")
			return
		}
		qSwitchIP = norm
	}

	switch r.Method {
	case http.MethodGet:
		snmpHistoryMutex.RLock()
		list := readSnmpHistoryLocked(portablePath, fallbackPath)
		snmpHistoryMutex.RUnlock()
		_ = json.NewEncoder(w).Encode(map[string]any{
			"success": true,
			"records": filterSnmpHistoryBySwitch(list, qSwitchIP),
		})
		return

	case http.MethodPost:
		var req SnmpHistoryPostBody
		if status, errMsg := decodeStrictJSONBody(w, r, maxSnmpHistoryBody, &req); status != 0 {
			writeMainJSONError(w, status, true, errMsg)
			return
		}
		if req.Record == nil && req.Records == nil {
			writeMainJSONError(w, http.StatusBadRequest, true, "record or records field is required")
			return
		}
		snmpHistoryMutex.Lock()
		existing := readSnmpHistoryLocked(portablePath, fallbackPath)
		var incoming []SnmpDeviceHistoryRecord
		if req.Record != nil {
			clean, ok := sanitizeSnmpHistoryRecord(*req.Record)
			if !ok {
				snmpHistoryMutex.Unlock()
				writeMainJSONError(w, http.StatusBadRequest, true, "Invalid SNMP telemetry history record")
				return
			}
			incoming = append([]SnmpDeviceHistoryRecord{clean}, existing...)
		} else {
			incoming = append(append([]SnmpDeviceHistoryRecord{}, req.Records...), existing...)
		}
		next := sanitizeSnmpHistoryList(incoming)
		saved := persistSnmpHistoryLocked(portablePath, fallbackPath, next)
		snmpHistoryMutex.Unlock()
		if !saved {
			writeMainJSONError(w, http.StatusInternalServerError, true, "Failed to persist SNMP telemetry history")
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"success": true,
			"records": filterSnmpHistoryBySwitch(next, qSwitchIP),
		})
		return

	case http.MethodDelete:
		snmpHistoryMutex.Lock()
		var next []SnmpDeviceHistoryRecord
		if qSwitchIP == "" {
			next = []SnmpDeviceHistoryRecord{}
		} else {
			existing := readSnmpHistoryLocked(portablePath, fallbackPath)
			next = make([]SnmpDeviceHistoryRecord, 0, len(existing))
			for _, rec := range existing {
				if rec.SwitchIP != qSwitchIP {
					next = append(next, rec)
				}
			}
		}
		saved := persistSnmpHistoryLocked(portablePath, fallbackPath, next)
		snmpHistoryMutex.Unlock()
		if !saved {
			writeMainJSONError(w, http.StatusInternalServerError, true, "Failed to update SNMP telemetry history")
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"success": true,
			"records": filterSnmpHistoryBySwitch(next, qSwitchIP),
		})
		return

	default:
		writeMainJSONError(w, http.StatusMethodNotAllowed, true, "Method not allowed")
	}
}

func handleSnmpHistoryAPI(w http.ResponseWriter, r *http.Request) {
	portablePath, fallbackPath := resolveSnmpHistoryPaths()
	handleSnmpHistoryAPIWithPaths(w, r, portablePath, fallbackPath)
}
