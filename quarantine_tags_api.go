package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	maxQuarantineTagEntries = 1024
	maxQuarantineTagsBody   = 1 * 1024 * 1024
	maxQuarantineTsMs       = int64(4102444800000) // 2100-01-01T00:00:00Z
)

var quarantineTagsMutex sync.RWMutex

// QuarantineTagRecord represents a non-destructive software monitoring watch tag.
// It never triggers SNMP SET or mutates physical network device configurations.
type QuarantineTagRecord struct {
	Key         string `json:"key"`
	Kind        string `json:"kind"`
	IP          string `json:"ip"`
	PortName    string `json:"portName,omitempty"`
	Reason      string `json:"reason,omitempty"`
	CreatedAtMs int64  `json:"createdAtMs"`
	UpdatedAtMs int64  `json:"updatedAtMs,omitempty"`
	ExpiresAtMs int64  `json:"expiresAtMs,omitempty"`
	Source      string `json:"source,omitempty"`
}

func resolveQuarantineTagsPaths() (portablePath string, fallbackPath string) {
	if exe, err := os.Executable(); err == nil {
		exeDir := filepath.Dir(exe)
		if exeDir != "" && !strings.HasPrefix(exeDir, os.TempDir()) {
			portablePath = filepath.Join(exeDir, "quarantine_tags.json")
		}
	}
	fallbackPath = "quarantine_tags.json"
	if homeDir, err := os.UserHomeDir(); err == nil && homeDir != "" {
		fallbackPath = filepath.Join(homeDir, ".grid_ip_scanner", "quarantine_tags.json")
	}
	return portablePath, fallbackPath
}

func sanitizeQuarantineTagMap(raw map[string]QuarantineTagRecord, nowMs int64) map[string]QuarantineTagRecord {
	clean := make(map[string]QuarantineTagRecord, len(raw))
	if nowMs <= 0 {
		nowMs = time.Now().UnixMilli()
	}
	for k, v := range raw {
		if len(clean) >= maxQuarantineTagEntries {
			break
		}
		key := strings.TrimSpace(k)
		if key == "" || len(key) > 128 || hasControlRune(key) {
			continue
		}
		ip := cleanBoundedText(v.IP, 64)
		if ip == "" || hasControlRune(ip) {
			continue
		}
		kind := strings.TrimSpace(strings.ToLower(v.Kind))
		if kind != "host" && kind != "port" {
			continue
		}
		portName := cleanBoundedText(v.PortName, 48)
		if kind == "port" && portName == "" {
			continue
		}
		canonicalKey := "host::" + ip
		if kind == "port" {
			canonicalKey = "port::" + ip + "::" + strings.ToLower(portName)
		}
		expiresAtMs := v.ExpiresAtMs
		if expiresAtMs < 0 {
			expiresAtMs = 0
		}
		if expiresAtMs > maxQuarantineTsMs {
			expiresAtMs = maxQuarantineTsMs
		}
		// Automatically prune expired tags
		if expiresAtMs > 0 && expiresAtMs <= nowMs {
			continue
		}
		createdAtMs := v.CreatedAtMs
		if createdAtMs <= 0 || createdAtMs > maxQuarantineTsMs {
			createdAtMs = nowMs
		}
		updatedAtMs := v.UpdatedAtMs
		if updatedAtMs <= 0 || updatedAtMs > maxQuarantineTsMs {
			updatedAtMs = createdAtMs
		}
		source := strings.TrimSpace(strings.ToLower(v.Source))
		if source != "alert" {
			source = "manual"
		}
		clean[canonicalKey] = QuarantineTagRecord{
			Key:         canonicalKey,
			Kind:        kind,
			IP:          ip,
			PortName:    portName,
			Reason:      cleanBoundedText(v.Reason, 180),
			CreatedAtMs: createdAtMs,
			UpdatedAtMs: updatedAtMs,
			ExpiresAtMs: expiresAtMs,
			Source:      source,
		}
	}
	return clean
}

func handleQuarantineTagsAPIWithPaths(w http.ResponseWriter, r *http.Request, portablePath, fallbackPath string, nowMs int64) {
	if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	if r.Method == http.MethodGet {
		quarantineTagsMutex.RLock()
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
		quarantineTagsMutex.RUnlock()
		if len(data) == 0 {
			_, _ = w.Write([]byte("{}"))
			return
		}
		var parsed map[string]QuarantineTagRecord
		if err := json.Unmarshal(data, &parsed); err != nil || parsed == nil {
			_, _ = w.Write([]byte("{}"))
			return
		}
		canonical, err := json.Marshal(sanitizeQuarantineTagMap(parsed, nowMs))
		if err != nil {
			_, _ = w.Write([]byte("{}"))
			return
		}
		_, _ = w.Write(canonical)
		return
	}

	if r.Method == http.MethodPost {
		var incoming map[string]QuarantineTagRecord
		if status, errMsg := decodeStrictJSONBody(w, r, maxQuarantineTagsBody, &incoming); status != 0 {
			writeMainJSONError(w, status, false, errMsg)
			return
		}
		if incoming == nil {
			writeMainJSONError(w, http.StatusBadRequest, false, "JSON object payload is required")
			return
		}
		clean := sanitizeQuarantineTagMap(incoming, nowMs)
		body, err := json.Marshal(clean)
		if err != nil {
			writeMainJSONError(w, http.StatusBadRequest, false, "Invalid JSON")
			return
		}
		quarantineTagsMutex.Lock()
		saved := false
		if portablePath != "" {
			if err := writeAtomicJSONFile(portablePath, ".quarantine-tags-*.tmp", body); err == nil {
				saved = true
			}
		}
		if fallbackPath != "" {
			if err := writeAtomicJSONFile(fallbackPath, ".quarantine-tags-*.tmp", body); err == nil {
				saved = true
			}
		}
		quarantineTagsMutex.Unlock()
		if !saved {
			writeMainJSONError(w, http.StatusInternalServerError, false, "Failed to persist quarantine tags")
			return
		}
		_, _ = w.Write([]byte(`{"success":true}`))
		return
	}

	writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
}

func handleQuarantineTagsAPI(w http.ResponseWriter, r *http.Request) {
	portablePath, fallbackPath := resolveQuarantineTagsPaths()
	handleQuarantineTagsAPIWithPaths(w, r, portablePath, fallbackPath, time.Now().UnixMilli())
}
