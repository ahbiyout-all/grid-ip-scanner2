package main

import (
	"encoding/binary"
	"net/http"
	"net/http/httptest"
	"testing"
)

func buildTestLLDPFrame(dst, src [6]byte, withVlan bool, vlanTag uint16, chassisMAC [6]byte, portID, portDescr, sysName, sysDescr string, mgmtIP [4]byte, pvid uint16, extraOrgTLVs ...[]byte) []byte {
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
	for _, org := range extraOrgTLVs {
		appendTLV(127, org)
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

func buildTestEDPFrame(src [6]byte, sysName string, slotIdx, portIdx uint16, vlanID uint16) []byte {
	var body []byte
	// EDP 14-byte header: version=1, reserved=0, checksum=0, seq=1, idType=0, mac(6)
	body = append(body, 0x01, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00)
	body = append(body, src[:]...)

	appendEDPTLV := func(tlvType byte, val []byte) {
		var hdr [4]byte
		hdr[0] = 0x99
		hdr[1] = tlvType
		binary.BigEndian.PutUint16(hdr[2:4], uint16(4+len(val)))
		body = append(body, hdr[:]...)
		body = append(body, val...)
	}

	appendEDPTLV(0x01, append([]byte(sysName), 0x00))

	infoVal := make([]byte, 16)
	binary.BigEndian.PutUint16(infoVal[0:2], slotIdx)
	binary.BigEndian.PutUint16(infoVal[2:4], portIdx)
	infoVal[12], infoVal[13], infoVal[14], infoVal[15] = 31, 7, 1, 4
	appendEDPTLV(0x02, infoVal)

	vlanVal := []byte{0x00, 0x00, byte(vlanID >> 8), byte(vlanID)}
	appendEDPTLV(0x05, vlanVal)

	llcSnap := []byte{0xAA, 0xAA, 0x03, 0x00, 0xE0, 0x2B, 0x00, 0xBB}
	totalLen := uint16(len(llcSnap) + len(body))

	dst := [6]byte{0x00, 0xE0, 0x2B, 0x00, 0x00, 0x00}
	var frame []byte
	frame = append(frame, dst[:]...)
	frame = append(frame, src[:]...)
	frame = append(frame, byte(totalLen>>8), byte(totalLen))
	frame = append(frame, llcSnap...)
	frame = append(frame, body...)
	return frame
}

func TestParseL2NeighborFrameLLDPAndMED(t *testing.T) {
	dst := [6]byte{0x01, 0x80, 0xC2, 0x00, 0x00, 0x0E}
	src := [6]byte{0x00, 0x1A, 0x2B, 0x3C, 0x4D, 0x5E}

	medCaps := []byte{0x00, 0x12, 0xBB, 0x01, 0x00, 0x0F, 0x04} // Network Connectivity
	// Voice policy TLV: AppType=1, U=0, T=1, X=0, VLAN=200 (0x0C8), Pri=5, DSCP=46
	word := uint32((0 << 23) | (1 << 22) | (200 << 9) | (5 << 6) | 46)
	medPolicy := []byte{0x00, 0x12, 0xBB, 0x02, 0x01, byte(word >> 16), byte(word >> 8), byte(word)}
	medPoe := []byte{0x00, 0x12, 0xBB, 0x04, 0x11, 0x00, 0x9A} // PSE Primary, 15.4W
	medMfg := append([]byte{0x00, 0x12, 0xBB, 0x09}, []byte("Aruba Networks")...)
	medModel := append([]byte{0x00, 0x12, 0xBB, 0x0A}, []byte("JL661A 6300M")...)
	medSerial := append([]byte{0x00, 0x12, 0xBB, 0x08}, []byte("SG12345678")...)
	ieeePhy := []byte{0x00, 0x12, 0x0F, 0x01, 0x03, 0x6C, 0x01, 0x00, 0x1E} // MAU 30 -> 1000Mbps

	raw := buildTestLLDPFrame(
		dst,
		src,
		true,
		100,
		src,
		"1/1/24",
		"Workstation Bay 4",
		"OFFICE-CORE-SW01",
		"ArubaOS-CX Switch JL661A",
		[4]byte{192, 168, 10, 2},
		20,
		medCaps,
		medPolicy,
		medPoe,
		medMfg,
		medModel,
		medSerial,
		ieeePhy,
	)

	adv, ok := parseL2NeighborFrame(raw, "이더넷", "192.168.10.55", "AA:BB:CC:DD:EE:FF")
	if !ok || adv == nil {
		t.Fatalf("expected LLDP-MED frame to parse")
	}
	if adv.Protocol != "lldp" || adv.ProtocolDetail != "LLDP-MED" || adv.SwitchName != "OFFICE-CORE-SW01" || adv.PortID != "1/1/24" {
		t.Fatalf("unexpected LLDP-MED parsed fields: %+v", adv)
	}
	if adv.ManagementIP != "192.168.10.2" || adv.NativeVlanID != 20 || adv.VoiceVlanID != 200 || adv.TTLSeconds != 120 {
		t.Fatalf("expected mgmt IP 192.168.10.2, PVID 20, Voice VLAN 200, TTL 120, got %+v", adv)
	}
	if adv.VendorName != "Aruba Networks" || adv.HardwareModel != "JL661A 6300M" || adv.SerialNumber != "SG12345678" || adv.PortSpeedMbps != 1000 || adv.PoePowerWatts != 15.4 {
		t.Fatalf("expected LLDP-MED hardware/PoE/speed metadata, got %+v", adv)
	}
}

func TestParseL2NeighborFrameEDPAndFDPAndMNDP(t *testing.T) {
	src := [6]byte{0x00, 0x04, 0x96, 0x11, 0x22, 0x33}
	edp := buildTestEDPFrame(src, "EXTREME-EDGE-SW01", 0, 23, 50)
	edpAdv, ok := parseL2NeighborFrame(edp, "eth0", "10.0.50.10", "AA:AA:AA:BB:BB:CC")
	if !ok || edpAdv == nil {
		t.Fatalf("expected EDP frame to parse")
	}
	if edpAdv.Protocol != "edp" || edpAdv.VendorName != "Extreme Networks" || edpAdv.PortID != "1:24" || edpAdv.NativeVlanID != 50 {
		t.Fatalf("unexpected EDP parsed fields: %+v", edpAdv)
	}

	// Build MikroTik MNDP UDP packet
	var mndp []byte
	mndp = append(mndp, 0x00, 0x00, 0x00, 0x05)
	appendMNDP := func(tCode uint16, v []byte) {
		var hdr [4]byte
		binary.BigEndian.PutUint16(hdr[0:2], tCode)
		binary.BigEndian.PutUint16(hdr[2:4], uint16(len(v)))
		mndp = append(mndp, hdr[:]...)
		mndp = append(mndp, v...)
	}
	appendMNDP(0x0001, []byte{0xD4, 0xCA, 0x6D, 0x11, 0x22, 0x33})
	appendMNDP(0x0005, []byte("MIKROTIK-CRS328"))
	appendMNDP(0x0007, []byte("7.14.3"))
	appendMNDP(0x0008, []byte("MikroTik"))
	appendMNDP(0x000C, []byte("CRS328-24P-4S+"))
	appendMNDP(0x0010, []byte("ether12"))
	appendMNDP(0x0011, []byte{192, 168, 88, 1})

	mndpAdv, mOk := parseMNDPPayload(mndp, "192.168.88.1")
	if !mOk || mndpAdv == nil {
		t.Fatalf("expected MNDP payload to parse")
	}
	if mndpAdv.Protocol != "mndp" || mndpAdv.SwitchName != "MIKROTIK-CRS328" || mndpAdv.HardwareModel != "CRS328-24P-4S+" || mndpAdv.PortID != "ether12" || mndpAdv.ManagementIP != "192.168.88.1" {
		t.Fatalf("unexpected MNDP fields: %+v", mndpAdv)
	}
}

func TestParseL2NeighborFrameCDPAndRejectNoise(t *testing.T) {
	src := [6]byte{0x00, 0x22, 0x33, 0x44, 0x55, 0x66}
	cdp := buildTestCDPFrame(src, "SW-ACCESS-FLOOR2", "GigabitEthernet0/7", "cisco WS-C2960X-24PS-L", [4]byte{10, 0, 1, 254}, 30)

	adv, ok := parseL2NeighborFrame(cdp, "eth0", "10.0.1.44", "11:22:33:44:55:66")
	if !ok || adv == nil {
		t.Fatalf("expected CDP frame to parse")
	}
	if adv.Protocol != "cdp" || adv.SwitchName != "SW-ACCESS-FLOOR2" || adv.PortID != "GigabitEthernet0/7" || adv.VendorName != "Cisco" {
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

func TestCdpLongFirmwareAndMndpUptimeAndCidrResolution(t *testing.T) {
	if got := extractCdpFirmwareVersion("Cisco IOS Software, C2960X Software (C2960X-UNIVERSALK9-M), Version 15.2(7)E8, RELEASE SOFTWARE (fc2)"); got != "15.2(7)E8" {
		t.Fatalf("expected extracted CDP firmware 15.2(7)E8, got %q", got)
	}

	// Build MNDP packet with uptime = 65536 (0x00010000 LE = 00 00 01 00; BE = 256)
	var mndp []byte
	mndp = append(mndp, 0x00, 0x00, 0x00, 0x09)
	appendMNDP := func(tCode uint16, v []byte) {
		var hdr [4]byte
		binary.BigEndian.PutUint16(hdr[0:2], tCode)
		binary.BigEndian.PutUint16(hdr[2:4], uint16(len(v)))
		mndp = append(mndp, hdr[:]...)
		mndp = append(mndp, v...)
	}
	appendMNDP(0x0005, []byte("MIKROTIK-CORE"))
	appendMNDP(0x000A, []byte{0x00, 0x00, 0x01, 0x00})
	adv, ok := parseMNDPPayload(mndp, "172.16.25.1")
	if !ok || adv == nil || adv.UptimeSeconds != 65536 {
		t.Fatalf("expected LE uptime 65536, got %+v", adv)
	}

	ifaces := []InterfaceInfo{
		{Name: "eth0", IP: "10.20.0.15", CIDR: "10.20.0.15/22", MAC: "aa:bb:cc:dd:ee:01", Status: "up", Type: "physical"},
	}
	name, ip, mac := resolveInterfaceForMndpSource("10.20.3.254", ifaces, "")
	if name != "eth0" || ip != "10.20.0.15" || mac != "AA:BB:CC:DD:EE:01" {
		t.Fatalf("expected /22 CIDR match to eth0, got name=%q ip=%q mac=%q", name, ip, mac)
	}
}

func TestInferVendorNameFromL2Expanded(t *testing.T) {
	cases := []struct {
		descr string
		model string
		want  string
	}{
		{"PIOLINK TiFRONT-CS2428G", "", "Piolink"},
		{"Grandstream GWN7803 L2+ Switch", "GWN7803", "Grandstream Networks"},
		{"LANCOM GS-3126X", "", "LANCOM Systems"},
		{"Siemens RUGGEDCOM RS900", "RS900", "Siemens RUGGEDCOM"},
		{"ALAXALA AX2500S", "", "ALAXALA Networks"},
		{"UfiSpace S9600-32X SONiC", "", "UfiSpace"},
		{"DrayTek VigorSwitch P1282", "", "DrayTek"},
	}
	for _, tc := range cases {
		if got := inferVendorNameFromL2("", tc.descr, tc.model, "lldp"); got != tc.want {
			t.Fatalf("inferVendorNameFromL2(%q, %q) = %q, want %q", tc.descr, tc.model, got, tc.want)
		}
	}
}


