package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

func TestQuarantineTagsAPIPersistAndExpire(t *testing.T) {
	dir := t.TempDir()
	portable := filepath.Join(dir, "quarantine_tags.json")
	fallback := filepath.Join(dir, "fallback.json")
	nowMs := int64(1766390000000)

	payload := map[string]QuarantineTagRecord{
		"host::192.168.1.10": {
			Key:         "host::192.168.1.10",
			Kind:        "host",
			IP:          "192.168.1.10",
			Reason:      "Active watch",
			CreatedAtMs: nowMs - 1000,
			ExpiresAtMs: nowMs + 60_000,
			Source:      "manual",
		},
		"port::192.168.1.1::Gi1/0/5": {
			Key:         "port::192.168.1.1::gi1/0/5",
			Kind:        "port",
			IP:          "192.168.1.1",
			PortName:    "Gi1/0/5",
			Reason:      "Expired flap",
			CreatedAtMs: nowMs - 120_000,
			ExpiresAtMs: nowMs - 1000, // already expired
			Source:      "alert",
		},
		"bad\nkey": {
			Key:  "bad\nkey",
			Kind: "host",
			IP:   "192.168.1.99",
		},
	}

	body, err := json.Marshal(payload)
	if err != nil {
		t.Fatalf("marshal failed: %v", err)
	}

	postReq := httptest.NewRequest(http.MethodPost, "/api/quarantine-tags", bytes.NewReader(body))
	postReq.Header.Set("Content-Type", "application/json")
	postRec := httptest.NewRecorder()
	handleQuarantineTagsAPIWithPaths(postRec, postReq, portable, fallback, nowMs)
	if postRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on POST, got %d: %s", postRec.Code, postRec.Body.String())
	}

	getReq := httptest.NewRequest(http.MethodGet, "/api/quarantine-tags", nil)
	getRec := httptest.NewRecorder()
	handleQuarantineTagsAPIWithPaths(getRec, getReq, portable, fallback, nowMs)
	if getRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on GET, got %d", getRec.Code)
	}
	var got map[string]QuarantineTagRecord
	if err := json.Unmarshal(getRec.Body.Bytes(), &got); err != nil {
		t.Fatalf("unmarshal GET failed: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 active record after pruning expired/bad key, got %d: %+v", len(got), got)
	}
	if _, ok := got["host::192.168.1.10"]; !ok {
		t.Fatalf("expected host::192.168.1.10 to persist")
	}

	// Advance time past expiration -> GET should prune automatically
	getExpired := httptest.NewRecorder()
	handleQuarantineTagsAPIWithPaths(getExpired, httptest.NewRequest(http.MethodGet, "/api/quarantine-tags", nil), portable, fallback, nowMs+120_000)
	var afterExpire map[string]QuarantineTagRecord
	if err := json.Unmarshal(getExpired.Body.Bytes(), &afterExpire); err != nil {
		t.Fatalf("unmarshal expired GET failed: %v", err)
	}
	if len(afterExpire) != 0 {
		t.Fatalf("expected 0 records after TTL expiry, got %d", len(afterExpire))
	}
}

func TestQuarantineTagsAPIStrictValidation(t *testing.T) {
	dir := t.TempDir()
	portable := filepath.Join(dir, "q.json")
	nowMs := int64(1766390000000)

	// Trailing garbage rejected
	badReq := httptest.NewRequest(http.MethodPost, "/api/quarantine-tags", bytes.NewBufferString(`{} trailing`))
	badReq.Header.Set("Content-Type", "application/json")
	badRec := httptest.NewRecorder()
	handleQuarantineTagsAPIWithPaths(badRec, badReq, portable, "", nowMs)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for trailing tokens, got %d", badRec.Code)
	}

	// Method not allowed
	delRec := httptest.NewRecorder()
	handleQuarantineTagsAPIWithPaths(delRec, httptest.NewRequest(http.MethodDelete, "/api/quarantine-tags", nil), portable, "", nowMs)
	if delRec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for DELETE, got %d", delRec.Code)
	}
}
