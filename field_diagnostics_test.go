package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestComputeLinkQualityStatsAndGrading(t *testing.T) {
	samples := []LinkQualitySample{
		{Seq: 1, Success: true, RttMs: 1.0},
		{Seq: 2, Success: true, RttMs: 2.0},
		{Seq: 3, Success: true, RttMs: 1.5},
		{Seq: 4, Success: true, RttMs: 1.5},
		{Seq: 5, Success: false},
	}
	recv, lost, lossPct, minMs, avgMs, maxMs, p95Ms, jitterMs := computeLinkQualityStats(samples)
	if recv != 4 || lost != 1 || lossPct != 20 {
		t.Fatalf("unexpected counts/loss: recv=%d lost=%d loss=%.2f", recv, lost, lossPct)
	}
	if minMs != 1.0 || maxMs != 2.0 || avgMs != 1.5 || p95Ms != 2.0 {
		t.Fatalf("unexpected rtt stats: min=%.2f avg=%.2f max=%.2f p95=%.2f", minMs, avgMs, maxMs, p95Ms)
	}
	if jitterMs != 0.5 {
		t.Fatalf("expected mean jitter 0.50, got %.2f", jitterMs)
	}
	score, grade, hint := gradeLinkQuality(lossPct, avgMs, jitterMs, recv)
	if score >= 90 || grade == "A" || hint != "packet_loss" {
		t.Fatalf("unexpected grade for 20%% loss: score=%d grade=%s hint=%s", score, grade, hint)
	}
	scoreOK, gradeOK, hintOK := gradeLinkQuality(0, 1.2, 0.4, 10)
	if scoreOK < 90 || gradeOK != "A" || hintOK != "healthy" {
		t.Fatalf("expected A/healthy for clean link: score=%d grade=%s hint=%s", scoreOK, gradeOK, hintOK)
	}
}

func TestLinkQualityAPISecurityValidation(t *testing.T) {
	// Reject public IPv4 target (SSRF protection)
	req := httptest.NewRequest(http.MethodPost, "/api/link-quality", strings.NewReader(`{"ip":"8.8.8.8","count":5}`))
	rec := httptest.NewRecorder()
	handleLinkQualityAPI(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for public target IP, got %d (%s)", rec.Code, rec.Body.String())
	}

	// Reject malformed JSON
	req = httptest.NewRequest(http.MethodPost, "/api/link-quality", strings.NewReader(`{"ip":"127.0.0.1"`))
	rec = httptest.NewRecorder()
	handleLinkQualityAPI(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for malformed JSON, got %d", rec.Code)
	}

	// Reject out-of-range port
	req = httptest.NewRequest(http.MethodPost, "/api/link-quality", strings.NewReader(`{"ip":"127.0.0.1","port":70000,"count":5}`))
	rec = httptest.NewRecorder()
	handleLinkQualityAPI(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for out-of-range port, got %d (%s)", rec.Code, rec.Body.String())
	}

	// Reject cloud metadata IP 169.254.169.254 on both endpoints
	req = httptest.NewRequest(http.MethodPost, "/api/link-quality", strings.NewReader(`{"ip":"169.254.169.254","count":5}`))
	rec = httptest.NewRecorder()
	handleLinkQualityAPI(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for metadata target IP, got %d (%s)", rec.Code, rec.Body.String())
	}

	// Reject malformed GET timeoutMs parameter
	req = httptest.NewRequest(http.MethodGet, "/api/link-quality?ip=127.0.0.1&timeoutMs=abc", nil)
	rec = httptest.NewRecorder()
	handleLinkQualityAPI(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid timeoutMs, got %d (%s)", rec.Code, rec.Body.String())
	}

	// Reject explicit invalid/disallowed AutoTest params with 400 (no silent fallback)
	for _, body := range []string{
		`{"gatewayIp":"8.8.8.8"}`,
		`{"gatewayIp":"169.254.169.254"}`,
		`{"dnsTestHost":"bad host;id"}`,
		`{"dnsTestHost":"foo..bar"}`,
		`{"dnsTestHost":"` + strings.Repeat("a", 64) + `.example.com"}`,
		`{"internetTarget":"169.254.169.254:80"}`,
	} {
		req = httptest.NewRequest(http.MethodPost, "/api/autotest", strings.NewReader(body))
		rec = httptest.NewRecorder()
		handleAutoTestAPI(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for AutoTest body %s, got %d (%s)", body, rec.Code, rec.Body.String())
		}
	}

	// Enforce 429 when all 4 link quality concurrency slots are busy
	for i := 0; i < cap(linkQualitySem); i++ {
		linkQualitySem <- struct{}{}
	}
	req = httptest.NewRequest(http.MethodPost, "/api/link-quality", strings.NewReader(`{"ip":"127.0.0.1","count":5}`))
	rec = httptest.NewRecorder()
	handleLinkQualityAPI(rec, req)
	for i := 0; i < cap(linkQualitySem); i++ {
		<-linkQualitySem
	}
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 when concurrency cap reached, got %d (%s)", rec.Code, rec.Body.String())
	}

	// Allow loopback/private targets, reject public & metadata IP
	if !isAllowedLinkQualityTarget("127.0.0.1") || !isAllowedLinkQualityTarget("192.168.10.1") || isAllowedLinkQualityTarget("1.1.1.1") || isAllowedLinkQualityTarget("169.254.169.254") {
		t.Fatalf("unexpected target allowlist behavior")
	}
}

func TestFlukeNetAllyPEN6030Recognition(t *testing.T) {
	if snmpEnterprisePENMap[6030] != "Fluke Networks / NetAlly" {
		t.Fatalf("expected PEN 6030 -> Fluke Networks / NetAlly, got %q", snmpEnterprisePENMap[6030])
	}
	v, _ := inferVendorFromSnmpFingerprint("1.3.6.1.4.1.6030.1.2.3", "LinkIQ Cable+Network Tester")
	if v != "Fluke Networks / NetAlly" {
		t.Fatalf("expected Fluke Networks / NetAlly from OID/descr, got %q", v)
	}
	// Verify snapshotL2RingCache filters cleanly and returns sorted copy
	resetL2NeighborRingCache()
	now := int64(100000)
	mergeL2NeighborsIntoRingCache([]L2NeighborAdvertisement{
		{Protocol: "lldp", SwitchName: "SW-CORE", PortID: "Gi1/0/1", ObservedAtMs: now},
	}, now)
	got := snapshotL2RingCache(now + 1000)
	if len(got) != 1 || got[0].SwitchName != "SW-CORE" {
		t.Fatalf("expected SW-CORE in snapshot, got %+v", got)
	}
	raw, err := json.Marshal(got)
	if err != nil || !strings.Contains(string(raw), "SW-CORE") {
		t.Fatalf("unexpected marshal result: %v %s", err, string(raw))
	}
	resetL2NeighborRingCache()
}
