//go:build commercial
// +build commercial

package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	commercial "gridscan-portable/commercial/backend"
)

func TestHandleSnmpVaultDeleteValidation(t *testing.T) {
	guard := commercial.NewDefaultLicenseGuard(t.TempDir(), nil)
	if _, msg, ok := guard.ActivateLicense("GRID-PRO-TRIAL-2026"); !ok {
		t.Fatalf("failed to activate PRO trial in test guard: %s", msg)
	}
	vault := commercial.NewSnmpCredentialVault()
	if err := vault.Save(commercial.SnmpL2CredentialInput{
		IP:        "192.168.1.254",
		Name:      "Core-SW",
		Version:   "v2c",
		Community: "public",
	}); err != nil {
		t.Fatalf("vault.Save failed: %v", err)
	}

	provider := &commercialEditionProvider{
		guard: guard,
		vault: vault,
	}

	// Explicit empty ?ip= must return 400 Bad Request and preserve stored vault entries
	reqEmptyIP := httptest.NewRequest(http.MethodDelete, "/api/snmp/vault?ip=", nil)
	recEmptyIP := httptest.NewRecorder()
	provider.HandleSnmpVault(recEmptyIP, reqEmptyIP)
	if recEmptyIP.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for explicit empty ?ip=, got %d (%s)", recEmptyIP.Code, recEmptyIP.Body.String())
	}
	if len(vault.ListSummaries()) != 1 {
		t.Fatalf("expected vault entries preserved after rejected ?ip= delete")
	}

	// Explicit invalid ?ip= must return 400 Bad Request
	reqBadIP := httptest.NewRequest(http.MethodDelete, "/api/snmp/vault?ip=not-an-ip", nil)
	recBadIP := httptest.NewRecorder()
	provider.HandleSnmpVault(recBadIP, reqBadIP)
	if recBadIP.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid ?ip=, got %d (%s)", recBadIP.Code, recBadIP.Body.String())
	}
	if len(vault.ListSummaries()) != 1 {
		t.Fatalf("expected vault entries preserved after invalid ?ip= delete")
	}

	// Valid ?ip= deletes matching entry
	reqDelOne := httptest.NewRequest(http.MethodDelete, "/api/snmp/vault?ip=192.168.1.254", nil)
	recDelOne := httptest.NewRecorder()
	provider.HandleSnmpVault(recDelOne, reqDelOne)
	if recDelOne.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting valid switch IP, got %d", recDelOne.Code)
	}
	if len(vault.ListSummaries()) != 0 {
		t.Fatalf("expected empty vault after deleting 192.168.1.254")
	}

	// Parameterless DELETE clears all entries (SnmpSwitchConfigModal Clear All contract)
	_ = vault.Save(commercial.SnmpL2CredentialInput{IP: "10.0.0.1", Version: "v2c", Community: "public"})
	_ = vault.Save(commercial.SnmpL2CredentialInput{IP: "10.0.0.2", Version: "v2c", Community: "public"})
	reqClearAll := httptest.NewRequest(http.MethodDelete, "/api/snmp/vault", nil)
	recClearAll := httptest.NewRecorder()
	provider.HandleSnmpVault(recClearAll, reqClearAll)
	if recClearAll.Code != http.StatusOK {
		t.Fatalf("expected 200 on Clear All DELETE, got %d", recClearAll.Code)
	}
	if len(vault.ListSummaries()) != 0 {
		t.Fatalf("expected empty vault after parameterless Clear All DELETE")
	}
}
