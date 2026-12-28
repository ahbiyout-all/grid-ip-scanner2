package main

import (
	"bytes"
	"encoding/json"
	"math"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func TestDiagnosticsHistoryAPI(t *testing.T) {
	dir := t.TempDir()
	portable := filepath.Join(dir, "diag_history.json")
	fallback := filepath.Join(dir, "diag_history_fb.json")

	// Empty GET
	req := httptest.NewRequest(http.MethodGet, "/api/diagnostics-history", nil)
	rec := httptest.NewRecorder()
	handleDiagnosticsHistoryAPIWithPaths(rec, req, portable, fallback)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET empty status=%d body=%s", rec.Code, rec.Body.String())
	}

	// Reject control character in ID
	badBody := `{"entry":{"id":"bad\nid","kind":"autotest","overallStatus":"pass","score":90}}`
	req = httptest.NewRequest(http.MethodPost, "/api/diagnostics-history", strings.NewReader(badBody))
	rec = httptest.NewRecorder()
	handleDiagnosticsHistoryAPIWithPaths(rec, req, portable, fallback)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for control char id, got %d", rec.Code)
	}

	// Save valid entry
	goodBody := `{"entry":{"id":"at-1","kind":"autotest","timestampMs":1700000001000,"target":"192.168.0.1","overallStatus":"pass","score":95,"source":"scheduled"}}`
	req = httptest.NewRequest(http.MethodPost, "/api/diagnostics-history", strings.NewReader(goodBody))
	rec = httptest.NewRecorder()
	handleDiagnosticsHistoryAPIWithPaths(rec, req, portable, fallback)
	if rec.Code != http.StatusOK {
		t.Fatalf("POST valid status=%d body=%s", rec.Code, rec.Body.String())
	}

	// Verify GET returns entry
	req = httptest.NewRequest(http.MethodGet, "/api/diagnostics-history", nil)
	rec = httptest.NewRecorder()
	handleDiagnosticsHistoryAPIWithPaths(rec, req, portable, fallback)
	var resp struct {
		Success bool                      `json:"success"`
		Entries []DiagnosticsHistoryEntry `json:"entries"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode GET: %v", err)
	}
	if len(resp.Entries) != 1 || resp.Entries[0].ID != "at-1" || resp.Entries[0].Source != "scheduled" {
		t.Fatalf("unexpected entries: %+v", resp.Entries)
	}

	// Reject oversized ID (>64 chars)
	longID := strings.Repeat("a", 65)
	longBody := `{"entry":{"id":"` + longID + `","kind":"autotest","overallStatus":"pass","score":90}}`
	req = httptest.NewRequest(http.MethodPost, "/api/diagnostics-history", strings.NewReader(longBody))
	rec = httptest.NewRecorder()
	handleDiagnosticsHistoryAPIWithPaths(rec, req, portable, fallback)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for >64 char id, got %d", rec.Code)
	}

	// Clamp NaN/Inf and unreasonable future timestamp
	if got := clampFloat(math.NaN(), 0, 100); got != 0 {
		t.Fatalf("expected NaN clamped to min 0, got %v", got)
	}
	if got := clampFloat(math.Inf(1), 0, 100); got != 0 {
		t.Fatalf("expected +Inf clamped to min 0, got %v", got)
	}
	sanitized, ok := sanitizeDiagnosticsHistoryEntry(DiagnosticsHistoryEntry{
		ID:            "at-future",
		Kind:          "autotest",
		OverallStatus: "pass",
		TimestampMs:   9999999999999,
		Score:         80,
	})
	if !ok || sanitized.TimestampMs > 4102444800000 {
		t.Fatalf("expected future timestamp reset to valid range, got %+v", sanitized)
	}

	// Delete by ID
	req = httptest.NewRequest(http.MethodDelete, "/api/diagnostics-history?id=at-1", nil)
	rec = httptest.NewRecorder()
	handleDiagnosticsHistoryAPIWithPaths(rec, req, portable, fallback)
	if rec.Code != http.StatusOK {
		t.Fatalf("DELETE status=%d body=%s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), `"entries":[]`) {
		t.Fatalf("expected empty entries after delete, got %s", rec.Body.String())
	}
}

func TestPortLabelsAPI(t *testing.T) {
	dir := t.TempDir()
	portable := filepath.Join(dir, "port_labels.json")
	fallback := filepath.Join(dir, "port_labels_fb.json")

	payload := map[string]PortLabelRecord{
		"192.168.0.2::Gi1/0/12": {
			SwitchIP:   "192.168.0.2",
			PortName:   "Gi1/0/12",
			PatchPanel: "PP-3F-A",
			JackID:     "J-12",
			CableID:    "C-3012",
			Room:       "MDF\n3F",
			Notes:      "AP uplink",
		},
		"bad\nkey": {
			PatchPanel: "SHOULD-SKIP",
		},
		"192.168.0.2::Gi1/0/13": {
			SwitchIP: "192.168.0.2",
			PortName: "Gi1/0/13",
		},
	}
	raw, _ := json.Marshal(payload)

	req := httptest.NewRequest(http.MethodPost, "/api/port-labels", bytes.NewReader(raw))
	rec := httptest.NewRecorder()
	handlePortLabelsAPIWithPaths(rec, req, portable, fallback)
	if rec.Code != http.StatusOK {
		t.Fatalf("POST port-labels status=%d body=%s", rec.Code, rec.Body.String())
	}

	req = httptest.NewRequest(http.MethodGet, "/api/port-labels", nil)
	rec = httptest.NewRecorder()
	handlePortLabelsAPIWithPaths(rec, req, portable, fallback)
	var got map[string]PortLabelRecord
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode GET port-labels: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 sanitized label record, got %d: %+v", len(got), got)
	}
	rec12, ok := got["192.168.0.2::Gi1/0/12"]
	if !ok {
		t.Fatalf("missing Gi1/0/12 record")
	}
	if strings.Contains(rec12.Room, "\n") {
		t.Fatalf("expected control char stripped from room, got %q", rec12.Room)
	}
}
