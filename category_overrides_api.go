package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

var validDeviceCategoryOverrideIDs = map[string]bool{
	"switch":  true,
	"router":  true,
	"printer": true,
	"copier":  true,
	"fax":     true,
	"hvac":    true,
	"power":   true,
	"plc":     true,
	"tv":      true,
	"cctv":    true,
	"nas":     true,
	"iot":     true,
	"windows": true,
	"macos":   true,
	"linux":   true,
	"mobile":  true,
	"vm":      true,
	"media":   true,
	"console": true,
	"generic": true,
}

func isValidDeviceCategoryOverrideID(id string) bool {
	return validDeviceCategoryOverrideIDs[strings.TrimSpace(id)]
}

func resolveCategoryOverridePaths() (portablePath string, fallbackPath string) {
	if exe, err := os.Executable(); err == nil {
		exeDir := filepath.Dir(exe)
		if exeDir != "" && !strings.HasPrefix(exeDir, os.TempDir()) {
			portablePath = filepath.Join(exeDir, "category_overrides.json")
		}
	}
	fallbackPath = "category_overrides.json"
	if homeDir, err := os.UserHomeDir(); err == nil && homeDir != "" {
		fallbackPath = filepath.Join(homeDir, ".grid_ip_scanner", "category_overrides.json")
	}
	return portablePath, fallbackPath
}

func hasControlRune(s string) bool {
	for _, r := range s {
		if r < 0x20 || r == 0x7f {
			return true
		}
	}
	return false
}

func sanitizeCategoryOverrideMap(raw map[string]string) map[string]string {
	clean := make(map[string]string, len(raw))
	const maxEntries = 4096
	for k, v := range raw {
		if len(clean) >= maxEntries {
			break
		}
		key := strings.TrimSpace(k)
		val := strings.TrimSpace(v)
		if key == "" || len(key) > 64 || hasControlRune(key) || !isValidDeviceCategoryOverrideID(val) {
			continue
		}
		clean[key] = val
	}
	return clean
}

func writeCategoryOverrideFileAtomic(targetPath string, body []byte) error {
	dir := filepath.Dir(targetPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".cat-overrides-*.tmp")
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

func handleCategoryOverridesAPIWithPaths(w http.ResponseWriter, r *http.Request, portablePath, fallbackPath string) {
	if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusOK) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	if r.Method == http.MethodGet {
		categoryOverridesMutex.RLock()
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
		categoryOverridesMutex.RUnlock()
		if len(data) == 0 {
			_, _ = w.Write([]byte("{}"))
			return
		}
		var parsed map[string]string
		if err := json.Unmarshal(data, &parsed); err != nil || parsed == nil {
			_, _ = w.Write([]byte("{}"))
			return
		}
		canonical, err := json.Marshal(sanitizeCategoryOverrideMap(parsed))
		if err != nil {
			_, _ = w.Write([]byte("{}"))
			return
		}
		_, _ = w.Write(canonical)
		return
	}

	if r.Method == http.MethodPost {
		var incoming map[string]string
		if status, errMsg := decodeStrictJSONBody(w, r, 2*1024*1024, &incoming); status != 0 {
			writeMainJSONError(w, status, false, errMsg)
			return
		}
		if incoming == nil {
			writeMainJSONError(w, http.StatusBadRequest, false, "JSON object payload is required")
			return
		}
		clean := sanitizeCategoryOverrideMap(incoming)
		body, err := json.Marshal(clean)
		if err != nil {
			writeMainJSONError(w, http.StatusBadRequest, false, "Invalid JSON")
			return
		}
		categoryOverridesMutex.Lock()
		saved := false
		if portablePath != "" {
			if err := writeCategoryOverrideFileAtomic(portablePath, body); err == nil {
				saved = true
			}
		}
		if fallbackPath != "" {
			if err := writeCategoryOverrideFileAtomic(fallbackPath, body); err == nil {
				saved = true
			}
		}
		categoryOverridesMutex.Unlock()
		if !saved {
			writeMainJSONError(w, http.StatusInternalServerError, false, "Failed to persist category overrides")
			return
		}
		_, _ = w.Write([]byte(`{"success":true}`))
		return
	}

	writeMainJSONError(w, http.StatusMethodNotAllowed, false, "Method not allowed")
}

func handleCategoryOverridesAPI(w http.ResponseWriter, r *http.Request) {
	portablePath, fallbackPath := resolveCategoryOverridePaths()
	handleCategoryOverridesAPIWithPaths(w, r, portablePath, fallbackPath)
}
