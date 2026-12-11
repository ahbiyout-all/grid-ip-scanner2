package main

import (
	"encoding/binary"
	"net/http"
	"net/http/httptest"
	"testing"
)

func buildTestLLDPFrame(dst, src [6]byte, withVlan bool, vlanTag uint16, chassisMAC [6]byte, portID, portDescr, sysName, sysDescr string, mgmtIP [4]byte, pvid uint16) []byte {
	var frame []byte
	frame = append(frame, dst[:]...)
	frame = append(frame, src[:]...)
	if withVlan {
		frame = append(frame, 0x81, 0x00, byte(vlanTag>>8), byte(vlanTag))
	}
	frame = append(frame, 0x88, 0xCC)

	appendTLV := func(tlvType int, val []byte) {
		hdr := uint16((tlvType&0x7F)<<9) | uint16(len(val)&0x01FF)
		frame = append(frame, byte(hdr>>8), byte(hdr))
		frame = append(frame, val...)
	}

	chassisVal := append([]byte{4}, chassisMAC[:]...)
	appendTLV(1, chassisVal)

	portVal := append([]byte{5}, []byte(portID)...)
	appendTLV(2, portVal)

	appendTLV(3, []byte{0x00, 0x78}) // TTL = 120s
	if portDescr != "" {
		appendTLV(4, []byte(portDescr))
	}
	if sysName != "" {
		appendTLV(5, []byte(sysName))
	}
	if sysDescr != "" {
		appendTLV(6, []byte(sysDescr))
	}
	mgmtVal := []byte{5, 1, mgmtIP[0], mgmtIP[1], mgmtIP[2], mgmtIP[3], 2, 0, 0, 0, 1, 0}
	appendTLV(8, mgmtVal)

	if pvid > 0 {
		pvidVal := []byte{0x00, 0x80, 0xC2, 0x01, byte(pvid >> 8), byte(pvid)}
		appendTLV(127, pvidVal)
	}
	appendTLV(0, nil)
	return frame
}

func buildTestCDPFrame(src [6]byte, deviceID, portID, platform string, mgmtIP [4]byte, nativeVlan uint16) []byte {
	var body []byte
	body = append(body, 2, 180, 0, 0) // Version 2, TTL 180, dummy checksum

	appendTLV := func(tlvType uint16, val []byte) {
		var hdr [4]byte
		binary.BigEndian.PutUint16(hdr[0:2], tlvType)
		binary.BigEndian.PutUint16(hdr[2:4], uint16(4+len(val)))
		body = append(body, hdr[:]...)
		body = append(body, val...)
	}

	appendTLV(0x0001, []byte(deviceID))
	addrVal := []byte{
		0x00, 0x00, 0x00, 0x01, // 1 address
		0x01, 0x01, 0xCC,       // NLPID IP
		0x00, 0x04,             // length 4
		mgmtIP[0], mgmtIP[1], mgmtIP[2], mgmtIP[3],
	}
	appendTLV(0x0002, addrVal)
	appendTLV(0x0003, []byte(portID))
	appendTLV(0x0005, []byte("Cisco IOS Software, C2960X"))
	appendTLV(0x0006, []byte(platform))
	appendTLV(0x000A, []byte{byte(nativeVlan >> 8), byte(nativeVlan)})

	llcSnap := []byte{0xAA, 0xAA, 0x03, 0x00, 0x00, 0x0C, 0x20, 0x00}
	totalPayloadLen := uint16(len(llcSnap) + len(body))

	dst := [6]byte{0x01, 0x00, 0x0C, 0xCC, 0xCC, 0xCC}
	var frame []byte
	frame = append(frame, dst[:]...)
	frame = append(frame, src[:]...)
	frame = append(frame, byte(totalPayloadLen>>8), byte(totalPayloadLen))
	frame = append(frame, llcSnap...)
	frame = append(frame, body...)
	return frame
}

func TestParseL2NeighborFrameLLDPAndVLAN(t *testing.T) {
	dst := [6]byte{0x01, 0x80, 0xC2, 0x00, 0x00, 0x0E}
	src := [6]byte{0x00, 0x1A, 0x2B, 0x3C, 0x4D, 0x5E}
	raw := buildTestLLDPFrame(
		dst,
		src,
		true,
		100,
		src,
		"Gi1/0/24",
		"Workstation Bay 4",
		"OFFICE-CORE-SW01",
		"ArubaOS-CX Switch JL661A",
		[4]byte{192, 168, 10, 2},
		20,
	)

	adv, ok := parseL2NeighborFrame(raw, "이더넷", "192.168.10.55", "AA:BB:CC:DD:EE:FF")
	if !ok || adv == nil {
		t.Fatalf("expected LLDP frame to parse")
	}
	if adv.Protocol != "lldp" || adv.SwitchName != "OFFICE-CORE-SW01" || adv.PortID != "Gi1/0/24" {
		t.Fatalf("unexpected LLDP parsed fields: %+v", adv)
	}
	if adv.ManagementIP != "192.168.10.2" || adv.NativeVlanID != 20 || adv.TTLSeconds != 120 {
		t.Fatalf("expected mgmt IP 192.168.10.2, VLAN 20, TTL 120, got %+v", adv)
	}
	if adv.AdapterName != "이더넷" || adv.AdapterMAC != "AA:BB:CC:DD:EE:FF" {
		t.Fatalf("adapter metadata mismatch: %+v", adv)
	}
}

func TestParseL2NeighborFrameCDPAndRejectNoise(t *testing.T) {
	src := [6]byte{0x00, 0x22, 0x33, 0x44, 0x55, 0x66}
	cdp := buildTestCDPFrame(src, "SW-ACCESS-FLOOR2", "GigabitEthernet0/7", "cisco WS-C2960X-24PS-L", [4]byte{10, 0, 1, 254}, 30)

	adv, ok := parseL2NeighborFrame(cdp, "eth0", "10.0.1.44", "11:22:33:44:55:66")
	if !ok || adv == nil {
		t.Fatalf("expected CDP frame to parse")
	}
	if adv.Protocol != "cdp" || adv.SwitchName != "SW-ACCESS-FLOOR2" || adv.PortID != "GigabitEthernet0/7" {
		t.Fatalf("unexpected CDP fields: %+v", adv)
	}
	if adv.ManagementIP != "10.0.1.254" || adv.NativeVlanID != 30 || adv.SwitchModel != "cisco WS-C2960X-24PS-L" {
		t.Fatalf("unexpected CDP extra metadata: %+v", adv)
	}

	if _, badOk := parseL2NeighborFrame([]byte{0xFF, 0xFF, 0xFF}, "eth0", "", ""); badOk {
		t.Fatalf("expected truncated noise frame to be rejected")
	}
	arpNoise := make([]byte, 42)
	arpNoise[12] = 0x08
	arpNoise[13] = 0x06
	if _, arpOk := parseL2NeighborFrame(arpNoise, "eth0", "", ""); arpOk {
		t.Fatalf("expected ARP EtherType 0x0806 to be rejected")
	}
}

func TestHandleL2NeighborsProbeAPIMethods(t *testing.T) {
	reqBad := httptest.NewRequest(http.MethodDelete, "/api/l2-neighbors/probe", nil)
	recBad := httptest.NewRecorder()
	handleL2NeighborsProbeAPI(recBad, reqBad)
	if recBad.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for DELETE, got %d", recBad.Code)
	}
}

func TestUpdateL2LastProbeCacheClearsStaleUnfilteredAndTargeted(t *testing.T) {
	l2ProbeMu.Lock()
	prev := l2LastProbeResp
	l2LastProbeResp = nil
	l2ProbeMu.Unlock()
	defer func() {
		l2ProbeMu.Lock()
		l2LastProbeResp = prev
		l2ProbeMu.Unlock()
	}()

	advA := L2NeighborAdvertisement{Protocol: "lldp", AdapterName: "eth0", AdapterIP: "10.0.0.10", SwitchName: "SW-A", PortID: "Gi0/1"}
	advB := L2NeighborAdvertisement{Protocol: "lldp", AdapterName: "eth1", AdapterIP: "10.0.1.10", SwitchName: "SW-B", PortID: "Gi0/2"}
	updateL2LastProbeCache(L2NeighborProbeResponse{
		Success:         true,
		Status:          "ok",
		Neighbors:       []L2NeighborAdvertisement{advA, advB},
		PrimaryNeighbor: &advA,
		LastProbedAtMs:  9_000_000_000_000,
	}, "")

	// Targeted refresh on eth0 with no frames should preserve fresh sibling eth1
	updateL2LastProbeCache(L2NeighborProbeResponse{
		Success:        true,
		Status:         "no_frames",
		Neighbors:      []L2NeighborAdvertisement{},
		LastProbedAtMs: 9_000_000_000_100,
	}, "eth0")

	l2ProbeMu.RLock()
	afterTargeted := l2LastProbeResp
	l2ProbeMu.RUnlock()
	if afterTargeted == nil || len(afterTargeted.Neighbors) != 1 || afterTargeted.Neighbors[0].AdapterName != "eth1" {
		t.Fatalf("expected targeted no_frames on eth0 to preserve eth1 only, got %+v", afterTargeted)
	}

	// Unfiltered live refresh with no frames must clear stale cached neighbors
	updateL2LastProbeCache(L2NeighborProbeResponse{
		Success:        true,
		Status:         "no_frames",
		Neighbors:      []L2NeighborAdvertisement{},
		LastProbedAtMs: 9_000_000_000_200,
	}, "")

	l2ProbeMu.RLock()
	afterUnfiltered := l2LastProbeResp
	l2ProbeMu.RUnlock()
	if afterUnfiltered == nil || afterUnfiltered.Status != "no_frames" || len(afterUnfiltered.Neighbors) != 0 || afterUnfiltered.PrimaryNeighbor != nil {
		t.Fatalf("expected unfiltered no_frames to clear stale neighbors, got %+v", afterUnfiltered)
	}
}
