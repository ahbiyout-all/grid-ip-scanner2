package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestExtractNpcapVersionFromLibString(t *testing.T) {
	cases := []struct {
		raw  string
		want string
	}{
		{
			raw:  "Npcap version 1.80, based on libpcap version 1.10.4",
			want: "1.80",
		},
		{
			raw:  "Npcap version 1.79.1, based on libpcap version 1.10.4",
			want: "1.79.1",
		},
		{
			raw:  "WinPcap version 4.1.3 (packet.dll version 4.1.0.2980), based on libpcap version 1.0 branch 1_0_rel0b",
			want: "4.1.3",
		},
		{
			raw:  "",
			want: "",
		},
	}

	for _, tc := range cases {
		if got := extractNpcapVersionFromLibString(tc.raw); got != tc.want {
			t.Fatalf("extractNpcapVersionFromLibString(%q) = %q, want %q", tc.raw, got, tc.want)
		}
	}
}

func TestFormatWin32FileVersionAndInstallMode(t *testing.T) {
	ms := (uint32(1) << 16) | uint32(80)
	ls := (uint32(0) << 16) | uint32(0)
	if got := formatWin32FileVersion(ms, ls); got != "1.80" {
		t.Fatalf("formatWin32FileVersion(1.80.0.0) = %q, want 1.80", got)
	}

	ms2 := (uint32(1) << 16) | uint32(79)
	ls2 := (uint32(2) << 16) | uint32(1024)
	if got := formatWin32FileVersion(ms2, ls2); got != "1.79.2.1024" {
		t.Fatalf("formatWin32FileVersion(1.79.2.1024) = %q, want 1.79.2.1024", got)
	}

	if got := formatWin32FileVersion(0, 0); got != "" {
		t.Fatalf("expected empty string for 0.0.0.0 version, got %q", got)
	}

	if got := computeNpcapInstallMode(true, true, true, false, true, true); got != "winpcap_compat" {
		t.Fatalf("expected winpcap_compat, got %q", got)
	}
	if got := computeNpcapInstallMode(true, true, false, false, true, true); got != "npcap_native" {
		t.Fatalf("expected npcap_native, got %q", got)
	}
	if got := computeNpcapInstallMode(false, false, false, true, false, false); got != "winpcap_legacy" {
		t.Fatalf("expected winpcap_legacy, got %q", got)
	}
	if got := computeNpcapInstallMode(false, false, false, false, false, false); got != "not_installed" {
		t.Fatalf("expected not_installed, got %q", got)
	}
}

func TestHandleNativeModulesAPIReturnsNpcapStatusFields(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/api/native-modules", nil)
	rec := httptest.NewRecorder()
	handleNativeModulesAPI(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK from /api/native-modules, got %d", rec.Code)
	}

	var st NativeModulesStatus
	if err := json.Unmarshal(rec.Body.Bytes(), &st); err != nil {
		t.Fatalf("failed to decode /api/native-modules JSON: %v", err)
	}
	if st.Platform == "" {
		t.Fatalf("expected non-empty Platform field in NativeModulesStatus")
	}
	if st.NpcapInstallMode == "" {
		t.Fatalf("expected non-empty NpcapInstallMode field in NativeModulesStatus")
	}
	if st.NpcapServiceState == "" {
		t.Fatalf("expected non-empty NpcapServiceState field in NativeModulesStatus")
	}
	if st.ActiveCaptureBackend == "" {
		t.Fatalf("expected non-empty ActiveCaptureBackend field in NativeModulesStatus")
	}
}
