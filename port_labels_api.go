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
	maxPortLabelEntries = 2048
	maxPortLabelsBody   = 2 * 1024 * 1024
)

var portLabelsMutex sync.RWMutex

type PortLabelRecord struct {
	SwitchIP    string `json:"switchIp,omitempty"`
	PortName    string `json:"portName,omitempty"`
	PatchPanel  string `json:"patchPanel,omitempty"`
	JackID      string `json:"jackId,omitempty"`
	CableID     string `json:"cableId,omitempty"`
	Room        string `json:"room,omitempty"`
	Notes       string `json:"notes,omitempty"`
	UpdatedAtMs int64  `json:"updatedAtMs"`
}

func resolvePortLabelsPaths() (portablePath string, fallbackPath string) {
	if exe, err := os.Executable(); err == nil {
		exeDir := filepath.Dir(exe)
		if exeDir != "" && !strings.HasPrefix(exeDir, os.TempDir()) {
			portablePath = filepath.Join(exeDir, "port_labels.json")
		}
	}
	fallbackPath = "port_labels.json"
	if homeDir, err := os.UserHomeDir(); err == nil && homeDir != "" {
		fallbackPath = filepath.Join(homeDir, ".grid_ip_scanner", "port_labels.json")
	}
	return portablePath, fallbackPath
}

func sanitizePortLabelMap(raw map[string]PortLabelRecord) map[string]PortLabelRecord {
	clean := make(map[string]PortLabelRecord, len(raw))
	nowMs := time.Now().UnixMilli()
	for k, v := range raw {
		if len(clean) >= maxPortLabelEntries {
			break
		}
		key := strings.TrimSpace(k)
		if key == "" || len(key) > 96 || hasControlRune(key) {
			continue
		}
		rec := PortLabelRecord{
			SwitchIP:    cleanBoundedText(v.SwitchIP, 64),
			PortName:    cleanBoundedText(v.PortName, 48),
			PatchPanel:  cleanBoundedText(v.PatchPanel, 64),
			JackID:      cleanBoundedText(v.JackID, 64),
			CableID:     cleanBoundedText(v.CableID, 64),
			Room:        cleanBoundedText(v.Room, 64),
			Notes:       cleanBoundedText(v.Notes, 200),
			UpdatedAtMs: v.UpdatedAtMs,
		}
		if rec.PatchPanel == "" && rec.JackID == "" && rec.CableID == "" && rec.Room == "" && rec.Notes == "" {
			continue
		}
		if rec.UpdatedAtMs <= 0 {
			rec.UpdatedAtMs = nowMs
		}
		clean[key] = rec
	}
	return clean
}

func handlePortLabelsAPIWithPaths(w http.ResponseWriter, r *http.Request, portablePath, fallbackPath string) {
	if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	if r.Method == http.MethodGet {
		portLabelsMutex.RLock()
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
		portLabelsMutex.RUnlock()
		if len(data) == 0 {
			_, _ = w.Write([]byte("{}"))
			return
		}
		var parsed map[string]PortLabelRecord
		if err := json.Unmarshal(data, &parsed); err != nil || parsed == nil {
			_, _ = w.Write([]byte("{}"))
			return
		}
		canonical, err := json.Marshal(sanitizePortLabelMap(parsed))
		if err != nil {
			_, _ = w.Write([]byte("{}"))
			return
		}
		_, _ = w.Write(canonical)
		return
	}

	if r.Method == http.MethodPost {
		var incoming map[string]PortLabelRecord
		if status, errMsg := decodeStrictJSONBody(w, r, maxPortLabelsBody, &incoming); status != 0 {
			writeMainJSONError(w, status, false, errMsg)
			return
		}
		if incoming == nil {
			writeMainJSONError(w, http.StatusBadRequest, false, "JSON object payload is required")
			return
		}
		clean := sanitizePortLabelMap(incoming)
		body, err := json.Marshal(clean)
		if err != nil {
			writeMainJSONError(w, http.StatusBadRequest, false, "Invalid JSON")
			return
		}
		portLabelsMutex.Lock()
		saved := false
		if portablePath != "" {
			if err := writeAtomicJSONFile(portablePath, ".port-labels-*.tmp", body); err == nil {
				saved = true
			}
		}
		if fallbackPath != "" {
			if err := writeAtomicJSONFile(fallbackPath, ".port-labels-*.tmp", body); err == nil {
				saved = true
			}
		}
		portLabelsMutex.Unlock()
		if !saved {
			writeMainJSONError(w, http.StatusInternalServerError, false, "Failed to persist port labels")
			return
		}
		_, _ = w.Write([]byte(`{"success":true}`))
		return
	}

	writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
}

func handlePortLabelsAPI(w http.ResponseWriter, r *http.Request) {
	portablePath, fallbackPath := resolvePortLabelsPaths()
	handlePortLabelsAPIWithPaths(w, r, portablePath, fallbackPath)
}
