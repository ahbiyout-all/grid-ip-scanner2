package main

import (
	"encoding/json"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	maxDiagnosticsHistoryEntries = 200
	maxDiagnosticsHistoryBody    = 2 * 1024 * 1024
)

var diagnosticsHistoryMutex sync.RWMutex

type DiagnosticsHistoryEntry struct {
	ID            string  `json:"id"`
	Kind          string  `json:"kind"` // "autotest" | "link_quality"
	TimestampMs   int64   `json:"timestampMs"`
	Target        string  `json:"target,omitempty"`
	OverallStatus string  `json:"overallStatus"` // "pass" | "warn" | "fail"
	Score         int     `json:"score"`
	Grade         string  `json:"grade,omitempty"`
	LossPct       float64 `json:"lossPct,omitempty"`
	AvgRttMs      float64 `json:"avgRttMs,omitempty"`
	P95RttMs      float64 `json:"p95RttMs,omitempty"`
	JitterMs      float64 `json:"jitterMs,omitempty"`
	PassCount     int     `json:"passCount,omitempty"`
	WarnCount     int     `json:"warnCount,omitempty"`
	FailCount     int     `json:"failCount,omitempty"`
	Summary       string  `json:"summary,omitempty"`
	Source        string  `json:"source,omitempty"` // "manual" | "scheduled"
}

type DiagnosticsHistoryPostBody struct {
	Entry   *DiagnosticsHistoryEntry  `json:"entry,omitempty"`
	Entries []DiagnosticsHistoryEntry `json:"entries,omitempty"`
}

func resolveDiagnosticsHistoryPaths() (portablePath string, fallbackPath string) {
	if exe, err := os.Executable(); err == nil {
		exeDir := filepath.Dir(exe)
		if exeDir != "" && !strings.HasPrefix(exeDir, os.TempDir()) {
			portablePath = filepath.Join(exeDir, "diagnostics_history.json")
		}
	}
	fallbackPath = "diagnostics_history.json"
	if homeDir, err := os.UserHomeDir(); err == nil && homeDir != "" {
		fallbackPath = filepath.Join(homeDir, ".grid_ip_scanner", "diagnostics_history.json")
	}
	return portablePath, fallbackPath
}

func cleanBoundedText(s string, maxLen int) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return ""
	}
	var b strings.Builder
	b.Grow(len(s))
	count := 0
	for _, r := range s {
		if r < 0x20 || r == 0x7f {
			continue
		}
		if count >= maxLen {
			break
		}
		b.WriteRune(r)
		count++
	}
	return strings.TrimSpace(b.String())
}

func clampFloat(v, minV, maxV float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return minV
	}
	if v < minV {
		return minV
	}
	if v > maxV {
		return maxV
	}
	return v
}

func clampIntRange(v, minV, maxV int) int {
	if v < minV {
		return minV
	}
	if v > maxV {
		return maxV
	}
	return v
}

func sanitizeDiagnosticsHistoryEntry(in DiagnosticsHistoryEntry) (DiagnosticsHistoryEntry, bool) {
	kind := strings.ToLower(strings.TrimSpace(in.Kind))
	if kind != "autotest" && kind != "link_quality" {
		return DiagnosticsHistoryEntry{}, false
	}
	status := strings.ToLower(strings.TrimSpace(in.OverallStatus))
	if status != "pass" && status != "warn" && status != "fail" {
		status = "warn"
	}
	rawID := strings.TrimSpace(in.ID)
	if rawID == "" || len(rawID) > 64 || hasControlRune(rawID) {
		return DiagnosticsHistoryEntry{}, false
	}
	id := cleanBoundedText(rawID, 64)
	if id == "" {
		return DiagnosticsHistoryEntry{}, false
	}
	const maxEpochMs int64 = 4102444800000 // 2100-01-01T00:00:00Z
	ts := in.TimestampMs
	if ts <= 0 || ts > maxEpochMs {
		ts = time.Now().UnixMilli()
	}
	source := strings.ToLower(strings.TrimSpace(in.Source))
	if source != "scheduled" {
		source = "manual"
	}
	grade := strings.ToUpper(cleanBoundedText(in.Grade, 4))
	return DiagnosticsHistoryEntry{
		ID:            id,
		Kind:          kind,
		TimestampMs:   ts,
		Target:        cleanBoundedText(in.Target, 96),
		OverallStatus: status,
		Score:         clampIntRange(in.Score, 0, 100),
		Grade:         grade,
		LossPct:       clampFloat(in.LossPct, 0, 100),
		AvgRttMs:      clampFloat(in.AvgRttMs, 0, 60000),
		P95RttMs:      clampFloat(in.P95RttMs, 0, 60000),
		JitterMs:      clampFloat(in.JitterMs, 0, 60000),
		PassCount:     clampIntRange(in.PassCount, 0, 100),
		WarnCount:     clampIntRange(in.WarnCount, 0, 100),
		FailCount:     clampIntRange(in.FailCount, 0, 100),
		Summary:       cleanBoundedText(in.Summary, 240),
		Source:        source,
	}, true
}

func sanitizeDiagnosticsHistoryList(raw []DiagnosticsHistoryEntry) []DiagnosticsHistoryEntry {
	seen := make(map[string]bool, len(raw))
	out := make([]DiagnosticsHistoryEntry, 0, len(raw))
	for _, item := range raw {
		clean, ok := sanitizeDiagnosticsHistoryEntry(item)
		if !ok || seen[clean.ID] {
			continue
		}
		seen[clean.ID] = true
		out = append(out, clean)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].TimestampMs > out[j].TimestampMs
	})
	if len(out) > maxDiagnosticsHistoryEntries {
		out = out[:maxDiagnosticsHistoryEntries]
	}
	return out
}

func readDiagnosticsHistoryLocked(portablePath, fallbackPath string) []DiagnosticsHistoryEntry {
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
		return []DiagnosticsHistoryEntry{}
	}
	var parsed []DiagnosticsHistoryEntry
	if err := json.Unmarshal(data, &parsed); err != nil {
		return []DiagnosticsHistoryEntry{}
	}
	return sanitizeDiagnosticsHistoryList(parsed)
}

func writeAtomicJSONFile(targetPath, tmpPrefix string, body []byte) error {
	dir := filepath.Dir(targetPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, tmpPrefix)
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	if _, err := tmp.Write(body); err != nil {
		_ = tmp.Close()
		_ = os.Remove(tmpPath)
		return err
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	if err := os.Rename(tmpPath, targetPath); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	return nil
}

func persistDiagnosticsHistoryLocked(portablePath, fallbackPath string, list []DiagnosticsHistoryEntry) bool {
	body, err := json.Marshal(list)
	if err != nil {
		return false
	}
	saved := false
	if portablePath != "" {
		if err := writeAtomicJSONFile(portablePath, ".diag-history-*.tmp", body); err == nil {
			saved = true
		}
	}
	if fallbackPath != "" {
		if err := writeAtomicJSONFile(fallbackPath, ".diag-history-*.tmp", body); err == nil {
			saved = true
		}
	}
	return saved
}

func handleDiagnosticsHistoryAPIWithPaths(w http.ResponseWriter, r *http.Request, portablePath, fallbackPath string) {
	if !applyLocalCORS(w, r, "GET, POST, DELETE, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	switch r.Method {
	case http.MethodGet:
		diagnosticsHistoryMutex.RLock()
		list := readDiagnosticsHistoryLocked(portablePath, fallbackPath)
		diagnosticsHistoryMutex.RUnlock()
		_ = json.NewEncoder(w).Encode(map[string]any{
			"success": true,
			"entries": list,
		})
		return

	case http.MethodPost:
		var req DiagnosticsHistoryPostBody
		if status, errMsg := decodeStrictJSONBody(w, r, maxDiagnosticsHistoryBody, &req); status != 0 {
			writeMainJSONError(w, status, false, errMsg)
			return
		}
		if req.Entry == nil && req.Entries == nil {
			writeMainJSONError(w, http.StatusBadRequest, false, "entry or entries field is required")
			return
		}
		diagnosticsHistoryMutex.Lock()
		var next []DiagnosticsHistoryEntry
		if req.Entry != nil {
			clean, ok := sanitizeDiagnosticsHistoryEntry(*req.Entry)
			if !ok {
				diagnosticsHistoryMutex.Unlock()
				writeMainJSONError(w, http.StatusBadRequest, false, "Invalid diagnostics history entry")
				return
			}
			existing := readDiagnosticsHistoryLocked(portablePath, fallbackPath)
			next = sanitizeDiagnosticsHistoryList(append([]DiagnosticsHistoryEntry{clean}, existing...))
		} else {
			next = sanitizeDiagnosticsHistoryList(req.Entries)
		}
		saved := persistDiagnosticsHistoryLocked(portablePath, fallbackPath, next)
		diagnosticsHistoryMutex.Unlock()
		if !saved {
			writeMainJSONError(w, http.StatusInternalServerError, false, "Failed to persist diagnostics history")
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"success": true,
			"entries": next,
		})
		return

	case http.MethodDelete:
		targetID := strings.TrimSpace(r.URL.Query().Get("id"))
		if targetID != "" && (len(targetID) > 64 || hasControlRune(targetID)) {
			writeMainJSONError(w, http.StatusBadRequest, false, "Invalid id parameter")
			return
		}
		diagnosticsHistoryMutex.Lock()
		var next []DiagnosticsHistoryEntry
		if targetID == "" {
			next = []DiagnosticsHistoryEntry{}
		} else {
			existing := readDiagnosticsHistoryLocked(portablePath, fallbackPath)
			next = make([]DiagnosticsHistoryEntry, 0, len(existing))
			for _, item := range existing {
				if item.ID != targetID {
					next = append(next, item)
				}
			}
		}
		saved := persistDiagnosticsHistoryLocked(portablePath, fallbackPath, next)
		diagnosticsHistoryMutex.Unlock()
		if !saved {
			writeMainJSONError(w, http.StatusInternalServerError, false, "Failed to update diagnostics history")
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"success": true,
			"entries": next,
		})
		return

	default:
		writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
	}
}

func handleDiagnosticsHistoryAPI(w http.ResponseWriter, r *http.Request) {
	portablePath, fallbackPath := resolveDiagnosticsHistoryPaths()
	handleDiagnosticsHistoryAPIWithPaths(w, r, portablePath, fallbackPath)
}
