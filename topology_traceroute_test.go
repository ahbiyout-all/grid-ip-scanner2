package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestParseTracerouteOutputCrossPlatform(t *testing.T) {
	winOut := `
최대 30홉 위의 10.20.30.50(으)로 가는 경로 추적:

  1    <1 ms     1 ms     1 ms  192.168.0.1
  2     *        *        *     요청 시간이 만료되었습니다.
  3     8 ms    10 ms     9 ms  10.10.0.1
  4    12 ms    11 ms    13 ms  10.20.30.50

추적을 완료했습니다.
`
	hops := parseTracerouteOutput(winOut, "10.20.30.50")
	if len(hops) != 4 {
		t.Fatalf("expected 4 parsed hops from Windows tracert output, got %d (%+v)", len(hops), hops)
	}
	if hops[0].HopNumber != 1 || hops[0].IP != "192.168.0.1" || hops[0].TimedOut || hops[0].Status != "reachable" {
		t.Fatalf("unexpected hop 1: %+v", hops[0])
	}
	if !hops[0].IsPrivate {
		t.Fatalf("expected 192.168.0.1 to be private")
	}
	if hops[1].HopNumber != 2 || !hops[1].TimedOut || hops[1].Status != "timeout" || hops[1].IP != "" {
		t.Fatalf("expected timeout hop 2, got %+v", hops[1])
	}
	if hops[2].HopNumber != 3 || hops[2].IP != "10.10.0.1" || hops[2].RttMs != 9 {
		t.Fatalf("unexpected hop 3 RTT/IP: %+v", hops[2])
	}
	if hops[3].HopNumber != 4 || hops[3].IP != "10.20.30.50" || !hops[3].IsTarget || hops[3].Status != "target" {
		t.Fatalf("expected target hop 4, got %+v", hops[3])
	}

	linuxOut := `traceroute to 8.8.8.8 (8.8.8.8), 14 hops max, 60 byte packets
 1  192.168.1.1  0.75 ms
 2  *
 3  203.0.113.1  4.25 ms
 4  8.8.8.8  11.50 ms
`
	linuxHops := parseTracerouteOutput(linuxOut, "8.8.8.8")
	if len(linuxHops) != 4 {
		t.Fatalf("expected 4 parsed hops from Linux traceroute, got %d", len(linuxHops))
	}
	if linuxHops[2].IsPrivate {
		t.Fatalf("expected 203.0.113.1 not to be RFC1918 private")
	}
	if !linuxHops[3].IsTarget || linuxHops[3].Status != "target" {
		t.Fatalf("expected hop 4 to be target 8.8.8.8, got %+v", linuxHops[3])
	}
}

func TestTopologyTracerouteAndHopProbeAPIGuards(t *testing.T) {
	// 1. Method guards
	recGetTrace := httptest.NewRecorder()
	handleTopologyTracerouteAPI(recGetTrace, httptest.NewRequest(http.MethodGet, "/api/topology-traceroute", nil))
	if recGetTrace.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for GET /api/topology-traceroute, got %d", recGetTrace.Code)
	}

	recGetProbe := httptest.NewRecorder()
	handleTopologyHopProbeAPI(recGetProbe, httptest.NewRequest(http.MethodGet, "/api/topology-hop-probe", nil))
	if recGetProbe.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for GET /api/topology-hop-probe, got %d", recGetProbe.Code)
	}

	// 2. Invalid target IP / JSON guards
	recBadJSON := httptest.NewRecorder()
	handleTopologyTracerouteAPI(recBadJSON, httptest.NewRequest(http.MethodPost, "/api/topology-traceroute", strings.NewReader(`{invalid`)))
	if recBadJSON.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for malformed JSON, got %d", recBadJSON.Code)
	}

	recBadIP := httptest.NewRecorder()
	handleTopologyTracerouteAPI(recBadIP, httptest.NewRequest(http.MethodPost, "/api/topology-traceroute", strings.NewReader(`{"targetIp":"not-an-ip"}`)))
	if recBadIP.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid targetIp, got %d", recBadIP.Code)
	}

	// 3. Hop probe validation guards (empty & invalid IP)
	recEmptyIps := httptest.NewRecorder()
	handleTopologyHopProbeAPI(recEmptyIps, httptest.NewRequest(http.MethodPost, "/api/topology-hop-probe", strings.NewReader(`{"ips":[]}`)))
	if recEmptyIps.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for empty ips list, got %d", recEmptyIps.Code)
	}

	recInvalidHopIP := httptest.NewRecorder()
	handleTopologyHopProbeAPI(recInvalidHopIP, httptest.NewRequest(http.MethodPost, "/api/topology-hop-probe", strings.NewReader(`{"ips":["127.0.0.1","bad-ip"]}`)))
	if recInvalidHopIP.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for bad hop IP, got %d", recInvalidHopIP.Code)
	}

	// 4. Valid loopback hop probe check
	recLoopback := httptest.NewRecorder()
	handleTopologyHopProbeAPI(recLoopback, httptest.NewRequest(http.MethodPost, "/api/topology-hop-probe", strings.NewReader(`{"ips":["127.0.0.1"],"timeoutMs":300}`)))
	if recLoopback.Code != http.StatusOK {
		t.Fatalf("expected 200 for loopback hop probe, got %d (%s)", recLoopback.Code, recLoopback.Body.String())
	}
	var probeResp TopologyHopProbeResponse
	if err := json.Unmarshal(recLoopback.Body.Bytes(), &probeResp); err != nil {
		t.Fatalf("failed to decode hop probe response: %v", err)
	}
	if !probeResp.Success || len(probeResp.Results) != 1 || probeResp.Results[0].IP != "127.0.0.1" {
		t.Fatalf("unexpected loopback hop probe response: %+v", probeResp)
	}
}

func TestTrimTrailingTimeoutHops(t *testing.T) {
	hops := []TopologyTraceHopDTO{
		{HopNumber: 1, IP: "192.168.0.1", TimedOut: false, Status: "reachable"},
		{HopNumber: 2, TimedOut: true, Status: "timeout"},
		{HopNumber: 3, IP: "10.0.0.1", TimedOut: false, Status: "reachable"},
		{HopNumber: 4, TimedOut: true, Status: "timeout"},
		{HopNumber: 5, TimedOut: true, Status: "timeout"},
	}

	trimmed := trimTrailingTimeoutHops(hops, false)
	if len(trimmed) != 3 || trimmed[2].HopNumber != 3 {
		t.Fatalf("expected trailing timeouts after hop 3 to be trimmed, got %+v", trimmed)
	}

	allTimedOut := []TopologyTraceHopDTO{
		{HopNumber: 1, TimedOut: true, Status: "timeout"},
		{HopNumber: 2, TimedOut: true, Status: "timeout"},
	}
	keptAllTimeout := trimTrailingTimeoutHops(allTimedOut, false)
	if len(keptAllTimeout) != 2 {
		t.Fatalf("expected all-timeout list to remain intact, got %d", len(keptAllTimeout))
	}

	keptWhenReached := trimTrailingTimeoutHops(hops, true)
	if len(keptWhenReached) != len(hops) {
		t.Fatalf("expected hops unchanged when reached=true, got %d", len(keptWhenReached))
	}
}

