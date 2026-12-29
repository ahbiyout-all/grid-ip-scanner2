//go:build commercial
// +build commercial

package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	commercial "gridscan-portable/commercial/backend"
)

func makeEditionTestGuard(t *testing.T, hwProvider func(string) commercial.StorageBindingInfo) *commercial.LicenseGuard {
	t.Helper()
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	guard := commercial.NewLicenseGuardWithPublicKey(t.TempDir(), pub, hwProvider)
	payload, _ := json.Marshal(commercial.SignedLicensePayload{
		LicenseID: "LIC-ED-TEST", Tier: "pro", LicenseType: "lifetime", LicensedTo: "Test",
	})
	pb64 := base64.RawURLEncoding.EncodeToString(payload)
	sig := ed25519.Sign(priv, []byte(pb64))
	tok := "GSCAN." + pb64 + "." + base64.RawURLEncoding.EncodeToString(sig)
	if _, msg, ok := guard.ActivateLicense(tok); !ok {
		t.Fatalf("failed to activate signed PRO token in test guard: %s", msg)
	}
	return guard
}

func TestHandleSnmpVaultDeleteValidation(t *testing.T) {
	guard := makeEditionTestGuard(t, nil)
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

func TestResolveSnmpDiscoveryCommunityFastPathSkipsHardwareProbe(t *testing.T) {
	var hwCalls int
	guard := makeEditionTestGuard(t, func(dir string) commercial.StorageBindingInfo {
		hwCalls++
		return commercial.StorageBindingInfo{
			MediaType:        "fixed_disk",
			BusType:          "linux",
			DeviceLabel:      "Test Host",
			FingerprintHash:  "abcdef0123456789abcdef0123456789",
			FingerprintShort: "abcdef012345",
		}
	})
	vault := commercial.NewSnmpCredentialVault()
	if err := vault.Save(commercial.SnmpL2CredentialInput{
		IP:        "192.168.1.254",
		Name:      "Core-SW",
		Version:   "v2c",
		Community: "private-comm",
	}); err != nil {
		t.Fatalf("vault.Save failed: %v", err)
	}

	provider := &commercialEditionProvider{
		guard: guard,
		vault: vault,
	}

	hwCalls = 0
	for i := 1; i <= 253; i++ {
		ip := "192.168.1." + string(rune('0'+i%10))
		if i >= 10 {
			ip = "192.168.1.50"
		}
		if comm := provider.ResolveSnmpDiscoveryCommunity(ip); comm != "" {
			t.Fatalf("expected empty community for unvaulted %s, got %q", ip, comm)
		}
	}
	if hwCalls != 0 {
		t.Fatalf("expected 0 hardware binding checks for unvaulted IPs, got %d", hwCalls)
	}

	if got := provider.ResolveSnmpDiscoveryCommunity("192.168.1.254"); got != "private-comm" {
		t.Fatalf("expected vaulted community private-comm, got %q", got)
	}
}

