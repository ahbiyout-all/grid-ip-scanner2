package main

import (
	"bytes"
	"context"
	"net"
	"strconv"
	"strings"
	"testing"
	"time"
)

func buildMockSnmpGetResponse(version int, community string, reqID int32, sysName, sysDescr, sysObjectID string) []byte {
	encodeStrVB := func(oid []int, val string) []byte {
		return wrapBERTLV(0x30, append(wrapBERTLV(0x06, encodeBEROidBytes(oid)), wrapBERTLV(0x04, []byte(val))...))
	}
	encodeOidVB := func(oid []int, target []int) []byte {
		return wrapBERTLV(0x30, append(wrapBERTLV(0x06, encodeBEROidBytes(oid)), wrapBERTLV(0x06, encodeBEROidBytes(target))...))
	}

	parseDotOid := func(s string) []int {
		parts := strings.Split(s, ".")
		out := make([]int, 0, len(parts))
		for _, p := range parts {
			if n, err := strconv.Atoi(p); err == nil {
				out = append(out, n)
			}
		}
		return out
	}

	var vbs [][]byte
	if sysName != "" {
		vbs = append(vbs, encodeStrVB([]int{1, 3, 6, 1, 2, 1, 1, 5, 0}, sysName))
	}
	if sysDescr != "" {
		vbs = append(vbs, encodeStrVB([]int{1, 3, 6, 1, 2, 1, 1, 1, 0}, sysDescr))
	}
	if sysObjectID != "" {
		vbs = append(vbs, encodeOidVB([]int{1, 3, 6, 1, 2, 1, 1, 2, 0}, parseDotOid(sysObjectID)))
	}

	vbList := wrapBERTLV(0x30, bytes.Join(vbs, nil))
	pdu := wrapBERTLV(0xA2, bytes.Join([][]byte{
		wrapBERTLV(0x02, []byte{byte(reqID >> 24), byte(reqID >> 16), byte(reqID >> 8), byte(reqID)}),
		{0x02, 0x01, 0x00},
		{0x02, 0x01, 0x00},
		vbList,
	}, nil))
	msg := bytes.Join([][]byte{
		{0x02, 0x01, byte(version)},
		wrapBERTLV(0x04, []byte(community)),
		pdu,
	}, nil)
	return wrapBERTLV(0x30, msg)
}

func buildMockSnmpV3ReportResponse() []byte {
	globalData := wrapBERTLV(0x30, bytes.Join([][]byte{
		wrapBERTLV(0x02, []byte{0x13, 0x37, 0x00, 0x03}),
		wrapBERTLV(0x02, []byte{0x05, 0xDC}),
		wrapBERTLV(0x04, []byte{0x00}),
		wrapBERTLV(0x02, []byte{0x03}),
	}, nil))
	secParams := wrapBERTLV(0x04, wrapBERTLV(0x30, bytes.Join([][]byte{
		wrapBERTLV(0x04, []byte{0x80, 0x00, 0x00, 0x09, 0x03, 0x00}),
		{0x02, 0x01, 0x01},
		{0x02, 0x01, 0x20},
		wrapBERTLV(0x04, nil),
		wrapBERTLV(0x04, nil),
		wrapBERTLV(0x04, nil),
	}, nil)))
	reportPdu := wrapBERTLV(0xA8, bytes.Join([][]byte{
		wrapBERTLV(0x02, []byte{0x13, 0x37, 0x00, 0x04}),
		{0x02, 0x01, 0x00},
		{0x02, 0x01, 0x00},
		wrapBERTLV(0x30, nil),
	}, nil))
	scopedPdu := wrapBERTLV(0x30, bytes.Join([][]byte{
		wrapBERTLV(0x04, []byte{0x80, 0x00, 0x00, 0x09}),
		wrapBERTLV(0x04, nil),
		reportPdu,
	}, nil))
	return wrapBERTLV(0x30, bytes.Join([][]byte{
		{0x02, 0x01, 0x03},
		globalData,
		secParams,
		scopedPdu,
	}, nil))
}

func TestSnmpPacketEncodeDecodeAndVendorPEN(t *testing.T) {
	pkt := buildSnmpGetPacket(1, "public", 42, [][]int{
		{1, 3, 6, 1, 2, 1, 1, 5, 0},
		{1, 3, 6, 1, 2, 1, 1, 1, 0},
		{1, 3, 6, 1, 2, 1, 1, 2, 0},
	})
	if len(pkt) < 20 || pkt[0] != 0x30 {
		t.Fatalf("unexpected SNMP GET packet framing: len=%d", len(pkt))
	}

	resp := buildMockSnmpGetResponse(1, "public", 42, "CORE-SW-01", "Cisco IOS Software, C2960X", "1.3.6.1.4.1.9.1.1208")
	isSnmp, isReport, errStatus, vals := parseSnmpResponsePacket(resp)
	if !isSnmp || isReport || errStatus != 0 {
		t.Fatalf("unexpected response decode: isSnmp=%v isReport=%v err=%d", isSnmp, isReport, errStatus)
	}
	if vals[oidSysName] != "CORE-SW-01" {
		t.Fatalf("expected sysName CORE-SW-01, got %q", vals[oidSysName])
	}
	if vals[oidSysObjectID] != "1.3.6.1.4.1.9.1.1208" {
		t.Fatalf("expected sysObjectID 1.3.6.1.4.1.9.1.1208, got %q", vals[oidSysObjectID])
	}

	vendor, modelHint := inferVendorFromSnmpFingerprint(vals[oidSysObjectID], vals[oidSysDescr])
	if vendor != "Cisco Systems" {
		t.Fatalf("expected Cisco Systems from PEN/descr, got %q", vendor)
	}
	if !strings.Contains(modelHint, "C2960X") {
		t.Fatalf("expected C2960X in modelHint, got %q", modelHint)
	}

	v3Discovery := buildSnmpV3DiscoveryPacket()
	if len(v3Discovery) < 20 || v3Discovery[0] != 0x30 {
		t.Fatalf("expected valid ASN.1 SNMPv3 discovery packet")
	}
	isV3, isV3Rep, _, _ := parseSnmpResponsePacket(buildMockSnmpV3ReportResponse())
	if !isV3 || !isV3Rep {
		t.Fatalf("expected SNMPv3 Report packet to parse as isSnmp=true isReport=true")
	}
}

func TestProbeSNMPHostFingerprintLiveMock(t *testing.T) {
	// 1. Mock SNMPv2c responder requiring custom community "fieldro"
	pc1, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("ListenPacket failed: %v", err)
	}
	defer pc1.Close()

	go func() {
		buf := make([]byte, 2048)
		for {
			n, addr, rErr := pc1.ReadFrom(buf)
			if rErr != nil {
				return
			}
			// Only respond to community "fieldro"
			if bytes.Contains(buf[:n], []byte("fieldro")) {
				resp := buildMockSnmpGetResponse(1, "fieldro", 1, "EDGE-SW-A1", "HPE ProCurve Switch 2530-24G", "1.3.6.1.4.1.11.2.3.7.11.153")
				_, _ = pc1.WriteTo(resp, addr)
			}
		}
	}()

	port1 := pc1.LocalAddr().(*net.UDPAddr).Port
	fp1 := probeSNMPHostFingerprintOnPort(context.Background(), "127.0.0.1", port1, 200, []string{"fieldro"})
	if !fp1.Udp161Open || fp1.AuthStatus != "matched" {
		t.Fatalf("expected Udp161Open=true AuthStatus=matched, got open=%v status=%q", fp1.Udp161Open, fp1.AuthStatus)
	}
	if fp1.SysName != "EDGE-SW-A1" || fp1.Vendor != "HPE" {
		t.Fatalf("expected EDGE-SW-A1 / HPE, got name=%q vendor=%q", fp1.SysName, fp1.Vendor)
	}

	// 2. Mock SNMPv3-only responder emitting Report (auth_required) on discovery probe
	pc2, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("ListenPacket 2 failed: %v", err)
	}
	defer pc2.Close()

	go func() {
		buf := make([]byte, 2048)
		for {
			n, addr, rErr := pc2.ReadFrom(buf)
			if rErr != nil {
				return
			}
			// Verify SNMPv3 version=3 packet
			if n > 6 && buf[2] == 0x02 && buf[3] == 0x01 && buf[4] == 0x03 {
				_, _ = pc2.WriteTo(buildMockSnmpV3ReportResponse(), addr)
			}
		}
	}()

	port2 := pc2.LocalAddr().(*net.UDPAddr).Port
	fp2 := probeSNMPHostFingerprintOnPort(context.Background(), "127.0.0.1", port2, 180, nil)
	if !fp2.Udp161Open || fp2.AuthStatus != "auth_required" {
		t.Fatalf("expected SNMPv3 host Udp161Open=true AuthStatus=auth_required, got open=%v status=%q", fp2.Udp161Open, fp2.AuthStatus)
	}
}

func TestProbeSNMPHostFingerprintSingleTimeoutBudget(t *testing.T) {
	// Blackhole UDP socket that never replies (simulates dead host / dropped UDP 161)
	pc, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("ListenPacket failed: %v", err)
	}
	defer pc.Close()

	port := pc.LocalAddr().(*net.UDPAddr).Port
	start := time.Now()
	fp := probeSNMPHostFingerprintOnPort(context.Background(), "127.0.0.1", port, 120, []string{"custom1"})
	elapsed := time.Since(start)

	if fp.Udp161Open {
		t.Fatalf("expected blackhole socket Udp161Open=false, got true")
	}
	// Must complete in a single ~120ms budget, not 3-5x sequential timeouts (360ms-600ms+)
	if elapsed > 260*time.Millisecond {
		t.Fatalf("expected single-timeout burst <=260ms, took %v", elapsed)
	}
}
