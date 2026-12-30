package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestHandleCategoryOverridesAPIWithPaths(t *testing.T) {
	dir := t.TempDir()
	portablePath := filepath.Join(dir, "portable_category_overrides.json")
	fallbackPath := filepath.Join(dir, "fallback_category_overrides.json")

	// 1. Empty store returns {}
	req := httptest.NewRequest(http.MethodGet, "/api/category-overrides", nil)
	rec := httptest.NewRecorder()
	handleCategoryOverridesAPIWithPaths(rec, req, portablePath, fallbackPath)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on empty GET, got %d (%s)", rec.Code, rec.Body.String())
	}
	if strings.TrimSpace(rec.Body.String()) != "{}" {
		t.Fatalf("expected empty JSON object, got %q", rec.Body.String())
	}

	// 2. Method not allowed on DELETE
	req = httptest.NewRequest(http.MethodDelete, "/api/category-overrides", nil)
	rec = httptest.NewRecorder()
	handleCategoryOverridesAPIWithPaths(rec, req, portablePath, fallbackPath)
	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 on DELETE, got %d", rec.Code)
	}

	// 3. Invalid JSON or trailing tokens rejected with 400
	for _, bad := range []string{`{invalid`, `[]`, `null`, `{"AA:BB:CC:DD:EE:FF":"plc"} {}`} {
		req = httptest.NewRequest(http.MethodPost, "/api/category-overrides", strings.NewReader(bad))
		rec = httptest.NewRecorder()
		handleCategoryOverridesAPIWithPaths(rec, req, portablePath, fallbackPath)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for body %q, got %d (%s)", bad, rec.Code, rec.Body.String())
		}
	}

	// 4. Valid POST persists atomically and filters invalid categories/keys
	longKey := strings.Repeat("K", 65)
	payload := map[string]string{
		"AA:BB:CC:DD:EE:FF": "plc",
		"IP:192.168.0.50":   "hvac",
		"11:22:33:44:55:66": "invalid_category",
		"AA:BB\nCC:DD":      "switch",
		"AA:BB\x00CC:DD":    "router",
		"   ":               "printer",
		longKey:             "router",
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		t.Fatalf("marshal payload: %v", err)
	}
	req = httptest.NewRequest(http.MethodPost, "/api/category-overrides", bytes.NewReader(raw))
	rec = httptest.NewRecorder()
	handleCategoryOverridesAPIWithPaths(rec, req, portablePath, fallbackPath)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on valid POST, got %d (%s)", rec.Code, rec.Body.String())
	}

	// Confirm both portable and fallback files contain sanitized JSON
	for _, p := range []string{portablePath, fallbackPath} {
		data, err := os.ReadFile(p)
		if err != nil {
			t.Fatalf("expected file %s to exist: %v", p, err)
		}
		var saved map[string]string
		if err := json.Unmarshal(data, &saved); err != nil {
			t.Fatalf("unmarshal %s: %v", p, err)
		}
		if len(saved) != 2 || saved["AA:BB:CC:DD:EE:FF"] != "plc" || saved["IP:192.168.0.50"] != "hvac" {
			t.Fatalf("unexpected sanitized overrides in %s: %#v", p, saved)
		}
	}

	// 5. Subsequent GET returns sanitized overrides even if portable file is deleted (fallback)
	if err := os.Remove(portablePath); err != nil {
		t.Fatalf("remove portable file: %v", err)
	}
	req = httptest.NewRequest(http.MethodGet, "/api/category-overrides", nil)
	rec = httptest.NewRecorder()
	handleCategoryOverridesAPIWithPaths(rec, req, portablePath, fallbackPath)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on fallback GET, got %d", rec.Code)
	}
	var got map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("unmarshal GET response: %v", err)
	}
	if len(got) != 2 || got["AA:BB:CC:DD:EE:FF"] != "plc" || got["IP:192.168.0.50"] != "hvac" {
		t.Fatalf("unexpected GET result: %#v", got)
	}
}
