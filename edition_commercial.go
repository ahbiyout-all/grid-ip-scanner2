//go:build commercial
// +build commercial

package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	commercial "gridscan-portable/commercial/backend"
)

func writeCommercialJSONError(w http.ResponseWriter, statusCode int, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(statusCode)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success": false,
		"error":   message,
	})
}

type commercialEditionProvider struct {
	guard    *commercial.LicenseGuard
	vault    *commercial.SnmpCredentialVault
	profiles *commercial.SnmpProfileVault
	batchMgr *commercial.BatchQueueManager
	deps     commercial.BackendDeps
}

func newEditionProvider() EditionProvider {
	storageDir := resolveDefaultLicenseStorageDir()
	deps := commercial.BackendDeps{
		StorageDir: storageDir,
		HwProvider: func(dir string) commercial.StorageBindingInfo {
			return toCommercialBinding(GetStorageBindingContext(dir))
		},
		SanitizeNetworkBytes: func(raw []byte) string {
			return sanitizeDeviceName(decodeNetworkBytes(raw))
		},
		OnPortMovement: func(ip, mac, hostname, switchIP, switchName, portName string, vlanID int) {
			getTimelineStore().RecordSwitchPortMovement(ip, mac, hostname, switchIP, switchName, portName, vlanID)
		},
		QuickProbeHost: func(ctx context.Context, ip string, timeoutMs int) (bool, int) {
			res := scanIPQuickWithHints(ctx, ip, timeoutMs, nil)
			return res.Alive, res.Latency
		},
		NativePortIOCPBatch: tryNativePortIOCPBatch,
		DeepBannerGrab: func(ip string, port int, timeoutMs int) string {
			if bInfo, ok := tryNativeDeepBannerGrab(ip, port, timeoutMs); ok {
				return selectDeepBannerString(bInfo)
			}
			return ""
		},
	}

	guard := commercial.NewDefaultLicenseGuard(storageDir, deps.HwProvider)
	vault := commercial.NewSnmpCredentialVault()
	profiles := commercial.NewSnmpProfileVault()
	batchMgr := commercial.NewBatchQueueManager(deps.QuickProbeHost)

	return &commercialEditionProvider{
		guard:    guard,
		vault:    vault,
		profiles: profiles,
		batchMgr: batchMgr,
		deps:     deps,
	}
}

func (p *commercialEditionProvider) EditionName() string {
	return "commercial"
}

func (p *commercialEditionProvider) IsCommercial() bool {
	return true
}

func (p *commercialEditionProvider) EvaluateStatus() LicenseStatusResponse {
	return fromCommercialStatus(p.guard.EvaluateStatus())
}

func (p *commercialEditionProvider) ActivateLicense(rawKey string) (LicenseStatusResponse, string, bool) {
	st, msg, ok := p.guard.ActivateLicense(rawKey)
	return fromCommercialStatus(st), msg, ok
}

func (p *commercialEditionProvider) RefreshLease() (LicenseStatusResponse, string, bool) {
	st, msg, ok := p.guard.RefreshLease()
	return fromCommercialStatus(st), msg, ok
}

func (p *commercialEditionProvider) DeactivateLicense() (LicenseStatusResponse, string, bool) {
	st, msg, ok := p.guard.DeactivateLicense()
	return fromCommercialStatus(st), msg, ok
}

func (p *commercialEditionProvider) ResolveTimelineRetention(status LicenseStatusResponse) (int, int) {
	return commercial.ResolveTimelineRetention(toCommercialStatus(status))
}

func (p *commercialEditionProvider) HandleWolAPI(w http.ResponseWriter, r *http.Request) {
	commercial.HandleWolAPIWithGuard(w, r, p.guard)
}

func (p *commercialEditionProvider) HandlePortScanAPI(w http.ResponseWriter, r *http.Request) {
	commercial.HandlePortScanAPIWithGuard(w, r, p.guard, p.deps)
}

func (p *commercialEditionProvider) HandleSnmpVault(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "GET, POST, DELETE, OPTIONS", http.StatusNoContent) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	st := p.guard.EvaluateStatus()
	if !st.Features.SnmpL2Mapping || st.Features.SnmpL2MaxSwitches <= 0 {
		writeCommercialJSONError(w, http.StatusForbidden, "SNMP Credential Vault requires PRO or Enterprise edition.")
		return
	}

	switch r.Method {
	case http.MethodGet:
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"entries": p.vault.ListSummaries(),
		})
	case http.MethodPost:
		var cred commercial.SnmpL2CredentialInput
		if status, errMsg := decodeStrictJSONBody(w, r, 256*1024, &cred); status != 0 {
			writeCommercialJSONError(w, status, errMsg)
			return
		}
		if err := p.vault.Save(cred); err != nil {
			writeCommercialJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"entries": p.vault.ListSummaries(),
		})
	case http.MethodDelete:
		q := r.URL.Query()
		target := ""
		if q.Has("ip") {
			validatedKey, err := commercial.ValidateSwitchTarget(q.Get("ip"))
			if err != nil {
				writeCommercialJSONError(w, http.StatusBadRequest, "Valid switch IP address is required when specifying ?ip=")
				return
			}
			target = validatedKey
		}
		p.vault.Delete(target)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"entries": p.vault.ListSummaries(),
		})
	default:
		writeCommercialJSONError(w, http.StatusMethodNotAllowed, "Method not allowed")
	}
}

func (p *commercialEditionProvider) HandleSnmpProfiles(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "GET, POST, DELETE, OPTIONS", http.StatusNoContent) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	st := p.guard.EvaluateStatus()
	if !st.Features.SnmpL2Mapping || st.Features.SnmpL2MaxSwitches <= 0 {
		writeCommercialJSONError(w, http.StatusForbidden, "SNMP Security Profiles require PRO or Enterprise edition.")
		return
	}

	switch r.Method {
	case http.MethodGet:
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"profiles": p.profiles.ListSummaries(),
		})
	case http.MethodPost:
		var prof commercial.SnmpAuthProfileInput
		if status, errMsg := decodeStrictJSONBody(w, r, 256*1024, &prof); status != 0 {
			writeCommercialJSONError(w, status, errMsg)
			return
		}
		saved, err := p.profiles.Save(prof)
		if err != nil {
			writeCommercialJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"profile":  saved,
			"profiles": p.profiles.ListSummaries(),
		})
	case http.MethodDelete:
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		p.profiles.Delete(id)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"profiles": p.profiles.ListSummaries(),
		})
	default:
		writeCommercialJSONError(w, http.StatusMethodNotAllowed, "Method not allowed")
	}
}

func (p *commercialEditionProvider) HandleSnmpL2Map(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusNoContent) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		writeCommercialJSONError(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var req struct {
		Switches []commercial.SnmpL2CredentialInput `json:"switches"`
		Hosts    []TopologyMapHostInput             `json:"hosts"`
	}
	if status, errMsg := decodeStrictJSONBody(w, r, 4*1024*1024, &req); status != 0 {
		writeCommercialJSONError(w, status, errMsg)
		return
	}

	hosts := make([]commercial.SnmpHostInput, len(req.Hosts))
	for i, h := range req.Hosts {
		hosts[i] = commercial.SnmpHostInput{
			IP:       h.IP,
			MAC:      h.MAC,
			Hostname: h.Hostname,
			Vendor:   h.Vendor,
		}
	}

	st := p.guard.EvaluateStatus()
	res := commercial.RunSnmpL2MappingWithProfiles(r.Context(), req.Switches, hosts, st, p.vault, p.profiles, p.deps)
	if !res.Success && (!st.Features.SnmpL2Mapping || len(req.Switches) > st.Features.SnmpL2MaxSwitches) {
		w.WriteHeader(http.StatusForbidden)
	}
	_ = json.NewEncoder(w).Encode(res)
}

func (p *commercialEditionProvider) ResolveSnmpDiscoveryCommunity(ip string) string {
	if p == nil || p.vault == nil || p.guard == nil {
		return ""
	}
	cred, ok := p.vault.Get(ip)
	if !ok {
		return ""
	}
	comm := strings.TrimSpace(cred.Community)
	if comm == "" {
		return ""
	}
	st := p.guard.EvaluateStatus()
	if !st.Features.SnmpL2Mapping {
		return ""
	}
	return comm
}

func (p *commercialEditionProvider) HandleBatchQueueJobs(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusNoContent) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	switch r.Method {
	case http.MethodGet:
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"jobs":    p.batchMgr.ListJobs(),
		})
	case http.MethodPost:
		var req commercial.BatchQueueCreateRequest
		if status, errMsg := decodeStrictJSONBody(w, r, 2*1024*1024, &req); status != 0 {
			writeCommercialJSONError(w, status, errMsg)
			return
		}
		job, statusCode, err := p.batchMgr.CreateAndStartJob(req, p.guard.EvaluateStatus())
		if err != nil {
			w.WriteHeader(statusCode)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"success": false,
				"error":   err.Error(),
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"job":     job,
		})
	default:
		writeCommercialJSONError(w, http.StatusMethodNotAllowed, "Method not allowed")
	}
}

func (p *commercialEditionProvider) HandleBatchQueueJobAction(w http.ResponseWriter, r *http.Request) {
	if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusNoContent) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	path := strings.TrimPrefix(r.URL.Path, "/api/batch-queue/jobs/")
	parts := strings.Split(strings.Trim(path, "/"), "/")
	if len(parts) == 0 || parts[0] == "" {
		writeCommercialJSONError(w, http.StatusBadRequest, "Missing job ID")
		return
	}
	jobID := parts[0]
	if len(parts) == 1 && r.Method == http.MethodGet {
		job, ok := p.batchMgr.GetJob(jobID)
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": false, "error": "Job not found"})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": true, "job": job})
		return
	}
	if len(parts) == 2 && r.Method == http.MethodPost {
		switch parts[1] {
		case "cancel":
			job, err := p.batchMgr.CancelJob(jobID)
			if err != nil {
				w.WriteHeader(http.StatusNotFound)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": true, "job": job})
			return
		case "retry":
			job, statusCode, err := p.batchMgr.RetryFailedJob(jobID, p.guard.EvaluateStatus())
			if err != nil {
				w.WriteHeader(statusCode)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": true, "job": job})
			return
		}
	}
	writeCommercialJSONError(w, http.StatusNotFound, "Unsupported batch job route")
}

func toCommercialBinding(hw StorageBindingInfo) commercial.StorageBindingInfo {
	return commercial.StorageBindingInfo{
		MediaType:            hw.MediaType,
		DeviceLabel:          hw.DeviceLabel,
		BusType:              hw.BusType,
		VendorID:             hw.VendorID,
		ProductID:            hw.ProductID,
		Model:                hw.Model,
		SerialNumber:         hw.SerialNumber,
		HasHardwareSerial:    hw.HasHardwareSerial,
		FingerprintHash:      hw.FingerprintHash,
		FingerprintShort:     hw.FingerprintShort,
		StrictOnlineCapHours: hw.StrictOnlineCapHours,
	}
}

func fromCommercialBinding(hw commercial.StorageBindingInfo) StorageBindingInfo {
	return StorageBindingInfo{
		MediaType:            hw.MediaType,
		DeviceLabel:          hw.DeviceLabel,
		BusType:              hw.BusType,
		VendorID:             hw.VendorID,
		ProductID:            hw.ProductID,
		Model:                hw.Model,
		SerialNumber:         hw.SerialNumber,
		HasHardwareSerial:    hw.HasHardwareSerial,
		FingerprintHash:      hw.FingerprintHash,
		FingerprintShort:     hw.FingerprintShort,
		StrictOnlineCapHours: hw.StrictOnlineCapHours,
	}
}

func toCommercialFeatures(f LicenseFeatures) commercial.LicenseFeatures {
	return commercial.LicenseFeatures{
		VisualGrid:             f.VisualGrid,
		FastPing:               f.FastPing,
		OUILookup:              f.OUILookup,
		PortScanDeep:           f.PortScanDeep,
		DiffCompare:            f.DiffCompare,
		AutoMonitor:            f.AutoMonitor,
		ExportReport:           f.ExportReport,
		MultiSubnet:            f.MultiSubnet,
		RemoteBoot:             f.RemoteBoot,
		IntruderDetection:      f.IntruderDetection,
		VariableCidrPro:        f.VariableCidrPro,
		VariableCidrEnterprise: f.VariableCidrEnterprise,
		DeviceTimelinePro:      f.DeviceTimelinePro,
		SnmpL2Mapping:          f.SnmpL2Mapping,
		BatchOpsQueue:          f.BatchOpsQueue,
		MaxCidrPrefix:          f.MaxCidrPrefix,
		TimelineRetentionDays:  f.TimelineRetentionDays,
		SnmpL2MaxSwitches:      f.SnmpL2MaxSwitches,
		BatchQueueMaxTargets:   f.BatchQueueMaxTargets,
	}
}

func fromCommercialFeatures(f commercial.LicenseFeatures) LicenseFeatures {
	return LicenseFeatures{
		VisualGrid:             f.VisualGrid,
		FastPing:               f.FastPing,
		OUILookup:              f.OUILookup,
		PortScanDeep:           f.PortScanDeep,
		DiffCompare:            f.DiffCompare,
		AutoMonitor:            f.AutoMonitor,
		ExportReport:           f.ExportReport,
		MultiSubnet:            f.MultiSubnet,
		RemoteBoot:             f.RemoteBoot,
		IntruderDetection:      f.IntruderDetection,
		VariableCidrPro:        f.VariableCidrPro,
		VariableCidrEnterprise: f.VariableCidrEnterprise,
		DeviceTimelinePro:      f.DeviceTimelinePro,
		SnmpL2Mapping:          f.SnmpL2Mapping,
		BatchOpsQueue:          f.BatchOpsQueue,
		MaxCidrPrefix:          f.MaxCidrPrefix,
		TimelineRetentionDays:  f.TimelineRetentionDays,
		SnmpL2MaxSwitches:      f.SnmpL2MaxSwitches,
		BatchQueueMaxTargets:   f.BatchQueueMaxTargets,
	}
}

func toCommercialStatus(st LicenseStatusResponse) commercial.LicenseStatusResponse {
	var dc *commercial.DuplicateSeatConflict
	if st.DuplicateConflict != nil {
		dc = &commercial.DuplicateSeatConflict{
			Detected:     st.DuplicateConflict.Detected,
			ConflictHost: st.DuplicateConflict.ConflictHost,
			ConflictIP:   st.DuplicateConflict.ConflictIP,
			DetectedAt:   st.DuplicateConflict.DetectedAt,
			Message:      st.DuplicateConflict.Message,
		}
	}
	return commercial.LicenseStatusResponse{
		Edition:              st.Edition,
		Tier:                 st.Tier,
		LicenseType:          st.LicenseType,
		LicensedTo:           st.LicensedTo,
		LicenseKey:           st.LicenseKey,
		LicenseID:            st.LicenseID,
		IssuedAt:             st.IssuedAt,
		ExpiresAt:            st.ExpiresAt,
		MaxSubnets:           st.MaxSubnets,
		Features:             toCommercialFeatures(st.Features),
		BindingStatus:        st.BindingStatus,
		BindingReason:        st.BindingReason,
		BoundMediaType:       st.BoundMediaType,
		BoundDeviceLabel:     st.BoundDeviceLabel,
		BindingHashShort:     st.BindingHashShort,
		HasHardwareSerial:    st.HasHardwareSerial,
		LeaseIssuedAt:        st.LeaseIssuedAt,
		LeaseExpiresAt:       st.LeaseExpiresAt,
		OfflineGraceDaysLeft: st.OfflineGraceDaysLeft,
		HybridMode:           st.HybridMode,
		SignatureVerified:    st.SignatureVerified,
		DuplicateConflict:    dc,
		BackendAuthoritative: st.BackendAuthoritative,
		TrialUsed:            st.TrialUsed,
		TrialActivatedAt:     st.TrialActivatedAt,
		LastError:            st.LastError,
		Binding:              toCommercialBinding(st.Binding),
	}
}

func fromCommercialStatus(st commercial.LicenseStatusResponse) LicenseStatusResponse {
	var dc *DuplicateSeatConflict
	if st.DuplicateConflict != nil {
		dc = &DuplicateSeatConflict{
			Detected:     st.DuplicateConflict.Detected,
			ConflictHost: st.DuplicateConflict.ConflictHost,
			ConflictIP:   st.DuplicateConflict.ConflictIP,
			DetectedAt:   st.DuplicateConflict.DetectedAt,
			Message:      st.DuplicateConflict.Message,
		}
	}
	return LicenseStatusResponse{
		Edition:              "commercial",
		Tier:                 st.Tier,
		LicenseType:          st.LicenseType,
		LicensedTo:           st.LicensedTo,
		LicenseKey:           st.LicenseKey,
		LicenseID:            st.LicenseID,
		IssuedAt:             st.IssuedAt,
		ExpiresAt:            st.ExpiresAt,
		MaxSubnets:           st.MaxSubnets,
		Features:             fromCommercialFeatures(st.Features),
		BindingStatus:        st.BindingStatus,
		BindingReason:        st.BindingReason,
		BoundMediaType:       st.BoundMediaType,
		BoundDeviceLabel:     st.BoundDeviceLabel,
		BindingHashShort:     st.BindingHashShort,
		HasHardwareSerial:    st.HasHardwareSerial,
		LeaseIssuedAt:        st.LeaseIssuedAt,
		LeaseExpiresAt:       st.LeaseExpiresAt,
		OfflineGraceDaysLeft: st.OfflineGraceDaysLeft,
		HybridMode:           st.HybridMode,
		SignatureVerified:    st.SignatureVerified,
		DuplicateConflict:    dc,
		BackendAuthoritative: st.BackendAuthoritative,
		TrialUsed:            st.TrialUsed,
		TrialActivatedAt:     st.TrialActivatedAt,
		LastError:            st.LastError,
		Binding:              fromCommercialBinding(st.Binding),
	}
}
