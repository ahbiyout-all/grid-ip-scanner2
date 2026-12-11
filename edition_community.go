//go:build !commercial
// +build !commercial

package main

import (
	"net/http"
)

type communityEditionProvider struct{}

func newEditionProvider() EditionProvider {
	return &communityEditionProvider{}
}

func (p *communityEditionProvider) EditionName() string {
	return "community"
}

func (p *communityEditionProvider) IsCommercial() bool {
	return false
}

func (p *communityEditionProvider) EvaluateStatus() LicenseStatusResponse {
	hw := GetStorageBindingContext(resolveDefaultLicenseStorageDir())
	return LicenseStatusResponse{
		Edition:              "community",
		Tier:                 "free",
		LicenseType:          "free",
		LicensedTo:           "Community User (GNU GPL v3.0)",
		MaxSubnets:           2,
		Features:             freeFeatures(),
		BindingStatus:        "community_free",
		BindingReason:        "Grid IP Scanner2 Community Edition (GNU GPL v3.0)",
		BoundMediaType:       hw.MediaType,
		BoundDeviceLabel:     hw.DeviceLabel,
		BindingHashShort:     hw.FingerprintShort,
		HasHardwareSerial:    hw.HasHardwareSerial,
		HybridMode:           "unverified",
		SignatureVerified:    false,
		BackendAuthoritative: true,
		Binding:              hw,
	}
}

func (p *communityEditionProvider) ActivateLicense(_ string) (LicenseStatusResponse, string, bool) {
	return p.EvaluateStatus(), "Community Edition (GNU GPL v3.0) does not support commercial license activation.", false
}

func (p *communityEditionProvider) RefreshLease() (LicenseStatusResponse, string, bool) {
	return p.EvaluateStatus(), "Community Edition (GNU GPL v3.0) does not support commercial license lease refresh.", false
}

func (p *communityEditionProvider) DeactivateLicense() (LicenseStatusResponse, string, bool) {
	return p.EvaluateStatus(), "Community Edition (GNU GPL v3.0) has no active commercial license.", false
}

func (p *communityEditionProvider) StartLANSeatGuard() {
	// Not included in Community Edition.
}

func (p *communityEditionProvider) ResolveTimelineRetention(_ LicenseStatusResponse) (int, int) {
	return 1, 50
}

func writeCommunityRouteCORS(w http.ResponseWriter, methods string) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", methods)
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
}

func (p *communityEditionProvider) HandleWolAPI(w http.ResponseWriter, r *http.Request) {
	writeCommunityRouteCORS(w, "POST, OPTIONS")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusOK)
		return
	}
	writeCommercialRequiredJSON(w, "remote_boot_wol")
}

func (p *communityEditionProvider) HandlePortScanAPI(w http.ResponseWriter, r *http.Request) {
	writeCommunityRouteCORS(w, "GET, OPTIONS")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusOK)
		return
	}
	writeCommercialRequiredJSON(w, "deep_port_audit")
}

func (p *communityEditionProvider) HandleSnmpVault(w http.ResponseWriter, r *http.Request) {
	writeCommunityRouteCORS(w, "GET, POST, DELETE, OPTIONS")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeCommercialRequiredJSON(w, "snmp_l2_vault")
}

func (p *communityEditionProvider) HandleSnmpL2Map(w http.ResponseWriter, r *http.Request) {
	writeCommunityRouteCORS(w, "POST, OPTIONS")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeCommercialRequiredJSON(w, "snmp_l2_mapping")
}

func (p *communityEditionProvider) HandleBatchQueueJobs(w http.ResponseWriter, r *http.Request) {
	writeCommunityRouteCORS(w, "GET, POST, OPTIONS")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeCommercialRequiredJSON(w, "batch_ops_queue")
}

func (p *communityEditionProvider) HandleBatchQueueJobAction(w http.ResponseWriter, r *http.Request) {
	writeCommunityRouteCORS(w, "GET, POST, OPTIONS")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	writeCommercialRequiredJSON(w, "batch_ops_queue")
}
