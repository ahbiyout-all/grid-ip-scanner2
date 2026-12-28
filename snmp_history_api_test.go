package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSnmpHistoryAPICRUDAndValidation(t *testing.T) {
	t.Setenv("GRIDSCAN_MODE", "")
	t.Setenv("GRIDSCAN_LAN", "")

	tmpDir := t.TempDir()
	portable := filepath.Join(tmpDir, "portable_snmp_history.json")
	fallback := filepath.Join(tmpDir, "fallback_snmp_history.json")

	// 1. Empty GET -> []
	reqEmpty := httptest.NewRequest(http.MethodGet, "/api/snmp/history", nil)
	recEmpty := httptest.NewRecorder()
	handleSnmpHistoryAPIWithPaths(recEmpty, reqEmpty, portable, fallback)
	if recEmpty.Code != http.StatusOK {
		t.Fatalf("expected 200 on empty GET, got %d (%s)", recEmpty.Code, recEmpty.Body.String())
	}

	// 2. Invalid switchIp query -> 400
	reqBadIP := httptest.NewRequest(http.MethodGet, "/api/snmp/history?switchIp=not-an-ip", nil)
	recBadIP := httptest.NewRecorder()
	handleSnmpHistoryAPIWithPaths(recBadIP, reqBadIP, portable, fallback)
	if recBadIP.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid switchIp query, got %d", recBadIP.Code)
	}

	// 3. Trailing JSON garbage -> 400
	reqTrail := httptest.NewRequest(
		http.MethodPost,
		"/api/snmp/history",
		strings.NewReader(`{"record":{"id":"r1","switchIp":"10.0.0.2","timestampMs":1000}} {"extra":1}`),
	)
	recTrail := httptest.NewRecorder()
	handleSnmpHistoryAPIWithPaths(recTrail, reqTrail, portable, fallback)
	if recTrail.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on trailing JSON, got %d", recTrail.Code)
	}

	// 4. Valid POST single record + batch POST for second switch
	reqPost1 := httptest.NewRequest(
		http.MethodPost,
		"/api/snmp/history",
		strings.NewReader(`{"record":{"id":"hist-1","switchIp":"10.0.0.2","switchName":"Core-1","timestampMs":1700000001000,"upPortCount":12,"totalPorts":24,"totalFdbCount":45,"poeBudgetWatts":370,"poeAllocatedWatts":112.5,"totalRxBps":15000000,"totalTxBps":8000000,"totalInErrors":2,"totalOutErrors":1,"totalFcsErrors":4,"totalDiscards":3,"source":"manual"}}`),
	)
	recPost1 := httptest.NewRecorder()
	handleSnmpHistoryAPIWithPaths(recPost1, reqPost1, portable, fallback)
	if recPost1.Code != http.StatusOK {
		t.Fatalf("expected 200 on POST 1, got %d (%s)", recPost1.Code, recPost1.Body.String())
	}

	reqPost2 := httptest.NewRequest(
		http.MethodPost,
		"/api/snmp/history",
		strings.NewReader(`{"records":[{"id":"hist-2","switchIp":"10.0.0.3","switchName":"Edge-1","timestampMs":1700000002000,"upPortCount":8,"totalPorts":24,"totalRxBps":4000000,"totalTxBps":2000000,"source":"auto"}]}`),
	)
	recPost2 := httptest.NewRecorder()
	handleSnmpHistoryAPIWithPaths(recPost2, reqPost2, portable, fallback)
	if recPost2.Code != http.StatusOK {
		t.Fatalf("expected 200 on POST 2, got %d (%s)", recPost2.Code, recPost2.Body.String())
	}

	// 5. Filtered GET ?switchIp=10.0.0.2 returns only 10.0.0.2
	reqFilter := httptest.NewRequest(http.MethodGet, "/api/snmp/history?switchIp=10.0.0.2", nil)
	recFilter := httptest.NewRecorder()
	handleSnmpHistoryAPIWithPaths(recFilter, reqFilter, portable, fallback)
	var filterBody struct {
		Success bool                      `json:"success"`
		Records []SnmpDeviceHistoryRecord `json:"records"`
	}
	if err := json.Unmarshal(recFilter.Body.Bytes(), &filterBody); err != nil {
		t.Fatalf("unmarshal filter response: %v", err)
	}
	if !filterBody.Success || len(filterBody.Records) != 1 || filterBody.Records[0].SwitchIP != "10.0.0.2" {
		t.Fatalf("unexpected filtered records: %+v", filterBody)
	}
	if _, err := os.Stat(portable); err != nil {
		t.Fatalf("expected atomic portable file to exist: %v", err)
	}

	// 6. DELETE ?switchIp=10.0.0.2 preserves 10.0.0.3
	reqDel := httptest.NewRequest(http.MethodDelete, "/api/snmp/history?switchIp=10.0.0.2", nil)
	recDel := httptest.NewRecorder()
	handleSnmpHistoryAPIWithPaths(recDel, reqDel, portable, fallback)
	if recDel.Code != http.StatusOK {
		t.Fatalf("expected 200 on DELETE, got %d", recDel.Code)
	}

	reqAll := httptest.NewRequest(http.MethodGet, "/api/snmp/history", nil)
	recAll := httptest.NewRecorder()
	handleSnmpHistoryAPIWithPaths(recAll, reqAll, portable, fallback)
	var allBody struct {
		Records []SnmpDeviceHistoryRecord `json:"records"`
	}
	_ = json.Unmarshal(recAll.Body.Bytes(), &allBody)
	if len(allBody.Records) != 1 || allBody.Records[0].SwitchIP != "10.0.0.3" {
		t.Fatalf("expected only 10.0.0.3 to remain, got %+v", allBody.Records)
	}
}

func TestSnmpHistoryAPICapsAtMaxRecords(t *testing.T) {
	tmpDir := t.TempDir()
	portable := filepath.Join(tmpDir, "cap.json")
	fallback := filepath.Join(tmpDir, "cap_fb.json")

	list := make([]SnmpDeviceHistoryRecord, 0, maxSnmpHistoryRecords+40)
	for i := 0; i < maxSnmpHistoryRecords+40; i++ {
		list = append(list, SnmpDeviceHistoryRecord{
			ID:          fmt.Sprintf("id-%d", i),
			SwitchIP:    "192.168.10.2",
			TimestampMs: int64(1700000000000 + i),
		})
	}
	raw, _ := json.Marshal(map[string]any{"records": list})
	req := httptest.NewRequest(http.MethodPost, "/api/snmp/history", strings.NewReader(string(raw)))
	rec := httptest.NewRecorder()
	handleSnmpHistoryAPIWithPaths(rec, req, portable, fallback)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 posting >500 records, got %d (%s)", rec.Code, rec.Body.String())
	}
	var resp struct {
		Records []SnmpDeviceHistoryRecord `json:"records"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &resp)
	if len(resp.Records) != maxSnmpHistoryRecords {
		t.Fatalf("expected history capped at %d, got %d", maxSnmpHistoryRecords, len(resp.Records))
	}
}
