//go:build !commercial
// +build !commercial

package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCommunityEditionProviderStatusAndRetention(t *testing.T) {
	p := newEditionProvider()
	if p.IsCommercial() || p.EditionName() != "community" {
		t.Fatalf("expected community edition provider, got commercial=%v name=%q", p.IsCommercial(), p.EditionName())
	}

	st := p.EvaluateStatus()
	if st.Edition != "community" || st.Tier != "free" || st.MaxSubnets != 2 || st.Features.MaxCidrPrefix != 23 {
		t.Fatalf("unexpected community status: %+v", st)
	}
	if st.Features.RemoteBoot || st.Features.PortScanDeep || st.Features.SnmpL2Mapping || st.Features.BatchOpsQueue {
		t.Fatalf("expected commercial feature flags false in community build: %+v", st.Features)
	}

	days, maxEv := p.ResolveTimelineRetention(LicenseStatusResponse{Tier: "pro"})
	if days != 1 || maxEv != 50 {
		t.Fatalf("expected community retention 1 day / 50 events, got %d / %d", days, maxEv)
	}
}

func TestCommunityCommercialEndpointsReturn403(t *testing.T) {
	p := newEditionProvider()
	routes := []struct {
		method  string
		path    string
		handler func(http.ResponseWriter, *http.Request)
	}{
		{http.MethodPost, "/api/wol", p.HandleWolAPI},
		{http.MethodGet, "/api/portscan?ip=127.0.0.1", p.HandlePortScanAPI},
		{http.MethodGet, "/api/snmp/vault", p.HandleSnmpVault},
		{http.MethodGet, "/api/snmp/profiles", p.HandleSnmpProfiles},
		{http.MethodPost, "/api/snmp/l2-map", p.HandleSnmpL2Map},
		{http.MethodGet, "/api/batch-queue/jobs", p.HandleBatchQueueJobs},
		{http.MethodPost, "/api/batch-queue/jobs/job1/cancel", p.HandleBatchQueueJobAction},
	}

	for _, rt := range routes {
		req := httptest.NewRequest(rt.method, rt.path, nil)
		rec := httptest.NewRecorder()
		rt.handler(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected 403 on %s %s, got %d (%s)", rt.method, rt.path, rec.Code, rec.Body.String())
		}
		var payload map[string]interface{}
		if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
			t.Fatalf("expected JSON response on %s %s: %v", rt.method, rt.path, err)
		}
		if payload["code"] != "COMMERCIAL_EDITION_REQUIRED" || payload["success"] != false {
			t.Fatalf("unexpected payload on %s %s: %+v", rt.method, rt.path, payload)
		}
	}
}
