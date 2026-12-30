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

func (p *communityEditionProvider) ResolveTimelineRetention(_ LicenseStatusResponse) (int, int) {
	return 1, 50
}

func writeCommunityRouteCORS(w http.ResponseWriter, r *http.Request, methods string, preflightStatus int) bool {
	if !applyLocalCORS(w, r, methods, preflightStatus) {
		return false
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	return true
}

func (p *communityEditionProvider) HandleWolAPI(w http.ResponseWriter, r *http.Request) {
	if !writeCommunityRouteCORS(w, r, "POST, OPTIONS", http.StatusOK) {
		return
	}
	writeCommercialRequiredJSON(w, "remote_boot_wol")
}

func (p *communityEditionProvider) HandlePortScanAPI(w http.ResponseWriter, r *http.Request) {
	if !writeCommunityRouteCORS(w, r, "GET, OPTIONS", http.StatusOK) {
		return
	}
	writeCommercialRequiredJSON(w, "deep_port_audit")
}

func (p *communityEditionProvider) HandleSnmpVault(w http.ResponseWriter, r *http.Request) {
	if !writeCommunityRouteCORS(w, r, "GET, POST, DELETE, OPTIONS", http.StatusNoContent) {
		return
	}
	writeCommercialRequiredJSON(w, "snmp_l2_vault")
}

func (p *communityEditionProvider) HandleSnmpProfiles(w http.ResponseWriter, r *http.Request) {
	if !writeCommunityRouteCORS(w, r, "GET, POST, DELETE, OPTIONS", http.StatusNoContent) {
		return
	}
	writeCommercialRequiredJSON(w, "snmp_security_profiles")
}

func (p *communityEditionProvider) HandleSnmpL2Map(w http.ResponseWriter, r *http.Request) {
	if !writeCommunityRouteCORS(w, r, "POST, OPTIONS", http.StatusNoContent) {
		return
	}
	writeCommercialRequiredJSON(w, "snmp_l2_mapping")
}

func (p *communityEditionProvider) ResolveSnmpDiscoveryCommunity(_ string) string {
	return ""
}

func (p *communityEditionProvider) HandleBatchQueueJobs(w http.ResponseWriter, r *http.Request) {
	if !writeCommunityRouteCORS(w, r, "GET, POST, OPTIONS", http.StatusNoContent) {
		return
	}
	writeCommercialRequiredJSON(w, "batch_ops_queue")
}

func (p *communityEditionProvider) HandleBatchQueueJobAction(w http.ResponseWriter, r *http.Request) {
	if !writeCommunityRouteCORS(w, r, "GET, POST, OPTIONS", http.StatusNoContent) {
		return
	}
	writeCommercialRequiredJSON(w, "batch_ops_queue")
}
