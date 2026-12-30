package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"fmt"
	"net"
	"testing"
)

func TestPktmonFullFrameDedupAndHexFormats(t *testing.T) {
	lldpDst := []byte{0x01, 0x80, 0xC2, 0x00, 0x00, 0x0E}
	src := []byte{0x00, 0x11, 0x22, 0x33, 0x44, 0x55}

	makeLongLLDP := func(portSuffix byte) []byte {
		frame := make([]byte, 0, 220)
		frame = append(frame, lldpDst...)
		frame = append(frame, src...)
		frame = append(frame, 0x88, 0xCC)
		// TLV 1: Chassis ID
		frame = append(frame, 0x02, 0x07, 0x04, 0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0x01)
		// TLV 6: System Description (160 bytes so Port ID sits past byte 160)
		descLen := 160
		hdr := uint16(6<<9) | uint16(descLen)
		frame = append(frame, byte(hdr>>8), byte(hdr))
		frame = append(frame, bytes.Repeat([]byte("A"), descLen)...)
		// TLV 2: Port ID (differs only past byte 160)
		frame = append(frame, 0x04, 0x06, 0x05, 'G', 'i', '1', '/', portSuffix)
		// TLV 3: TTL + End
		frame = append(frame, 0x06, 0x02, 0x00, 0x78, 0x00, 0x00)
		return frame
	}

	f1 := makeLongLLDP('1')
	f2 := makeLongLLDP('2')
	pcapBuf := buildTestClassicPcap([][]byte{f1, f2, f1}, 1, true)
	frames := parsePcapL2Frames(pcapBuf, "builtin_pktmon")
	if len(frames) != 2 {
		t.Fatalf("expected 2 distinct frames differing past byte 160, got %d", len(frames))
	}

	// Space-delimited offset without colon + 0x offset + Packet delimiter without blank line + ASCII column
	var hexText string
	for i := 0; i < len(f1); i += 16 {
		end := i + 16
		if end > len(f1) {
			end = len(f1)
		}
		hexText += fmt.Sprintf("%04x   ", i)
		for _, b := range f1[i:end] {
			hexText += fmt.Sprintf("%02x ", b)
		}
		hexText += "  |................|\n"
	}
	hexText += "Packet 2\n"
	for i := 0; i < len(f2); i += 16 {
		end := i + 16
		if end > len(f2) {
			end = len(f2)
		}
		hexText += fmt.Sprintf("0x%04x: ", i)
		for _, b := range f2[i:end] {
			hexText += fmt.Sprintf("%02x ", b)
		}
		hexText += "  ASCII\n"
	}
	hexFrames := parsePktmonFormatHexFrames(hexText, "builtin_pktmon")
	if len(hexFrames) != 2 {
		t.Fatalf("expected 2 frames from resilient pktmon hex dump, got %d", len(hexFrames))
	}

	if !parsePktmonRunningStatus("로거 매개 변수:\n  로깅 모드: 순환") {
		t.Fatalf("expected Korean logger parameters output to report running=true")
	}
	if !parsePktmonRunningStatus("Packet Monitor is collecting packets") {
		t.Fatalf("expected collecting status to report running=true")
	}
	if parsePktmonRunningStatus("캡처 중지됨") {
		t.Fatalf("expected stopped Korean output to report running=false")
	}
}

func TestParsePcapArpObservations(t *testing.T) {
	makeArpFrame := func(op uint16, senderMAC, senderIP, targetIP []byte, vlan bool) []byte {
		f := make([]byte, 0, 60)
		f = append(f, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF)
		f = append(f, senderMAC...)
		if vlan {
			f = append(f, 0x81, 0x00, 0x00, 0x0A)
		}
		f = append(f, 0x08, 0x06) // ARP
		f = append(f, 0x00, 0x01, 0x08, 0x00, 0x06, 0x04)
		f = append(f, byte(op>>8), byte(op))
		f = append(f, senderMAC...)
		f = append(f, senderIP...)
		f = append(f, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00)
		f = append(f, targetIP...)
		return f
	}

	garp := makeArpFrame(2, []byte{0x00, 0xAA, 0xBB, 0xCC, 0xDD, 0x01}, []byte{192, 168, 0, 1}, []byte{192, 168, 0, 1}, true)
	req := makeArpFrame(1, []byte{0x00, 0xAA, 0xBB, 0xCC, 0xDD, 0x02}, []byte{192, 168, 0, 50}, []byte{192, 168, 0, 1}, false)
	invalid := makeArpFrame(2, []byte{0x00, 0x00, 0x00, 0x00, 0x00, 0x00}, []byte{192, 168, 0, 99}, []byte{192, 168, 0, 99}, false)

	ngBuf := buildTestPcapNg([][]byte{garp, req, invalid, garp})
	obs := parsePcapArpObservations(ngBuf)
	if len(obs) != 2 {
		t.Fatalf("expected 2 valid deduplicated ARP observations, got %d", len(obs))
	}
	if !obs[0].IsGratuitous || obs[0].SenderIP != "192.168.0.1" || obs[0].SenderMAC != "00:AA:BB:CC:DD:01" {
		t.Fatalf("unexpected GARP observation: %+v", obs[0])
	}
	if obs[1].IsGratuitous || obs[1].Operation != 1 || obs[1].TargetIP != "192.168.0.1" {
		t.Fatalf("unexpected ARP request observation: %+v", obs[1])
	}
}

func TestLLDPAndCDPExtendedTLVParsing(t *testing.T) {
	// LLDP payload with System Capabilities (type 7), 802.1 VLAN Name, 802.3 MAU & Link Aggregation
	var lldp []byte
	addTlv := func(tType int, val []byte) {
		hdr := uint16((tType << 9) | (len(val) & 0x1FF))
		lldp = append(lldp, byte(hdr>>8), byte(hdr))
		lldp = append(lldp, val...)
	}
	addTlv(1, []byte{0x04, 0x00, 0x11, 0x22, 0x33, 0x44, 0x55})
	addTlv(2, []byte{0x05, 'G', 'i', '0', '/', '1'})
	addTlv(3, []byte{0x00, 0x78})
	addTlv(5, []byte("HDN-SG2400"))
	addTlv(6, []byte("HanDreamnet SubGate Security Switch"))
	addTlv(7, []byte{0x00, 0x14, 0x00, 0x14}) // bridge + router enabled
	// IEEE 802.1 PVID=100, VLAN Name="OFFICE_LAN"
	addTlv(127, []byte{0x00, 0x80, 0xC2, 0x01, 0x00, 0x64})
	addTlv(127, append([]byte{0x00, 0x80, 0xC2, 0x03, 0x00, 0x64, 10}, []byte("OFFICE_LAN")...))
	// IEEE 802.3 MAU = 30 (1000BASE-T full) + Link Aggregation enabled (0x03)
	addTlv(127, []byte{0x00, 0x12, 0x0F, 0x01, 0x03, 0x00, 0x00, 0x00, 0x1E})
	addTlv(127, []byte{0x00, 0x12, 0x0F, 0x03, 0x03, 0x00, 0x00, 0x00, 0x01})
	addTlv(0, nil)

	adv, ok := parseLLDPPayload(lldp)
	if !ok {
		t.Fatalf("expected LLDP payload to parse cleanly")
	}
	if !adv.IsBridgeCapable || !adv.IsRouterCapable {
		t.Fatalf("expected bridge+router capabilities, got bridge=%v router=%v caps=%v", adv.IsBridgeCapable, adv.IsRouterCapable, adv.SystemCapabilities)
	}
	if adv.NativeVlanID != 100 || adv.NativeVlanName != "OFFICE_LAN" {
		t.Fatalf("expected VLAN 100 OFFICE_LAN, got id=%d name=%q", adv.NativeVlanID, adv.NativeVlanName)
	}
	if adv.PortSpeedMbps != 1000 || adv.LinkDuplex != "full" || !adv.LinkAggregated {
		t.Fatalf("expected 1000/full/aggregated, got speed=%d duplex=%q agg=%v", adv.PortSpeedMbps, adv.LinkDuplex, adv.LinkAggregated)
	}
	if v := inferVendorNameFromL2(adv.VendorName, adv.SwitchDescr, adv.SwitchModel, "lldp"); v != "HanDreamnet" {
		t.Fatalf("expected HanDreamnet vendor inference, got %q", v)
	}

	// CDP payload with Capabilities (0x0004), Duplex (0x000B), and Power Consumption (0x0010 = 15400mW)
	cdp := []byte{0x02, 180, 0x00, 0x00}
	addCdp := func(tType uint16, val []byte) {
		hdr := make([]byte, 4)
		binary.BigEndian.PutUint16(hdr[0:2], tType)
		binary.BigEndian.PutUint16(hdr[2:4], uint16(4+len(val)))
		cdp = append(cdp, hdr...)
		cdp = append(cdp, val...)
	}
	addCdp(0x0001, []byte("CAT-SW-01"))
	addCdp(0x0003, []byte("GigabitEthernet1/0/2"))
	addCdp(0x0004, []byte{0x00, 0x00, 0x00, 0x29}) // Router (0x01) + Switch (0x08)
	addCdp(0x000B, []byte{0x01})                   // Full duplex
	addCdp(0x0010, []byte{0x3C, 0x28})             // 15400 mW = 15.4 W

	cdpAdv, ok := parseCDPPayload(cdp)
	if !ok {
		t.Fatalf("expected CDP payload to parse cleanly")
	}
	if !cdpAdv.IsBridgeCapable || !cdpAdv.IsRouterCapable {
		t.Fatalf("expected CDP bridge+router capabilities, got %+v", cdpAdv)
	}
	if cdpAdv.LinkDuplex != "full" || cdpAdv.PoePowerWatts != 15.4 {
		t.Fatalf("expected CDP full duplex & 15.4W, got duplex=%q watts=%v", cdpAdv.LinkDuplex, cdpAdv.PoePowerWatts)
	}
}

func TestMDNSWireFormatAndCompression(t *testing.T) {
	// Build a realistic DNS/mDNS response packet with length-prefixed labels & compression pointer (0xC0)
	var pkt bytes.Buffer
	pkt.Write([]byte{
		0x00, 0x00, // ID
		0x84, 0x00, // Flags: QR=1, AA=1
		0x00, 0x01, // QDCOUNT=1
		0x00, 0x02, // ANCOUNT=2 (PTR + TXT)
		0x00, 0x00, // NSCOUNT=0
		0x00, 0x01, // ARCOUNT=1 (SRV)
	})
	writeLabels := func(labels ...string) {
		for _, l := range labels {
			pkt.WriteByte(byte(len(l)))
			pkt.WriteString(l)
		}
		pkt.WriteByte(0x00)
	}
	qNameOff := pkt.Len() // offset 12
	writeLabels("10", "0", "168", "192", "in-addr", "arpa")
	pkt.Write([]byte{0x00, 0x0C, 0x00, 0x01}) // QTYPE=PTR, IN

	// Answer 1: PTR -> Office-MacBook.local
	pkt.Write([]byte{0xC0, byte(qNameOff)}) // compression pointer to question name
	pkt.Write([]byte{0x00, 0x0C, 0x00, 0x01, 0x00, 0x00, 0x00, 0x78})
	ptrDataStart := pkt.Len() + 2
	var ptrTarget bytes.Buffer
	ptrTarget.WriteByte(14)
	ptrTarget.WriteString("Office-MacBook")
	localOff := ptrDataStart + ptrTarget.Len()
	ptrTarget.WriteByte(5)
	ptrTarget.WriteString("local")
	ptrTarget.WriteByte(0x00)
	pkt.Write([]byte{byte(ptrTarget.Len() >> 8), byte(ptrTarget.Len())})
	pkt.Write(ptrTarget.Bytes())

	// Answer 2: TXT record with md=MacBookPro18,1
	pkt.Write([]byte{0xC0, byte(ptrDataStart)}) // pointer to Office-MacBook.local
	pkt.Write([]byte{0x00, 0x10, 0x00, 0x01, 0x00, 0x00, 0x00, 0x78})
	txtEntry := "md=MacBookPro18,1"
	rdLen := 1 + len(txtEntry)
	pkt.Write([]byte{byte(rdLen >> 8), byte(rdLen), byte(len(txtEntry))})
	pkt.WriteString(txtEntry)

	// Additional 1: SRV pointing to compressed host.local
	pkt.Write([]byte{0xC0, byte(localOff)})
	pkt.Write([]byte{0x00, 0x21, 0x00, 0x01, 0x00, 0x00, 0x00, 0x78})
	pkt.Write([]byte{0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x1F, 0x90, 0xC0, byte(ptrDataStart)})

	host, txtModel, _ := parseMDNSResponsePacket(pkt.Bytes())
	if host != "Office-MacBook" {
		t.Fatalf("expected hostname Office-MacBook, got %q", host)
	}
	if txtModel != "MacBookPro18,1" {
		t.Fatalf("expected TXT model MacBookPro18,1, got %q", txtModel)
	}

	// Ensure self-referential compression loop terminates safely without hanging
	loopPkt := []byte{0x00, 0x00, 0x84, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xC0, 0x0C}
	if _, _, ok := decodeDNSName(loopPkt, 12); ok {
		t.Fatalf("expected compression loop to fail safely")
	}
}

func TestSnmpV3EngineIDVendorAndNumericOIDs(t *testing.T) {
	pen, vendor := parseSnmpV3EngineID([]byte{0x80, 0x00, 0x00, 0x09, 0x03, 0xAA})
	if pen != 9 || vendor != "Cisco Systems" {
		t.Fatalf("expected Cisco PEN 9, got pen=%d vendor=%q", pen, vendor)
	}
	penHdn, vendorHdn := parseSnmpV3EngineID([]byte{0x80, 0x00, 0x6C, 0xBD, 0x03, 0x01}) // 27837
	if penHdn != 27837 || vendorHdn != "HanDreamnet" {
		t.Fatalf("expected HanDreamnet PEN 27837, got pen=%d vendor=%q", penHdn, vendorHdn)
	}

	// Live mock SNMPv3 responder returns EngineID with PEN=9 -> vendor must be identified without credentials
	pc, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("ListenPacket failed: %v", err)
	}
	defer pc.Close()
	go func() {
		buf := make([]byte, 2048)
		for {
			n, addr, rErr := pc.ReadFrom(buf)
			if rErr != nil {
				return
			}
			if n > 6 && buf[2] == 0x02 && buf[3] == 0x01 && buf[4] == 0x03 {
				_, _ = pc.WriteTo(buildMockSnmpV3ReportResponse(), addr)
			}
		}
	}()

	port := pc.LocalAddr().(*net.UDPAddr).Port
	fp := probeSNMPHostFingerprintOnPort(context.Background(), "127.0.0.1", port, 180, nil)
	if fp.EnginePEN != 9 || fp.Vendor != "Cisco Systems" || fp.EngineIDHex == "" {
		t.Fatalf("expected credential-free SNMPv3 EngineID vendor Cisco Systems (PEN 9), got %+v", fp)
	}

	// Verify TimeTicks (0x43) and Integer (0x02) decoding in SNMPv2c response
	encodeNumVB := func(oid []int, tag byte, val []byte) []byte {
		return wrapBERTLV(0x30, append(wrapBERTLV(0x06, encodeBEROidBytes(oid)), wrapBERTLV(tag, val)...))
	}
	vbList := wrapBERTLV(0x30, bytes.Join([][]byte{
		encodeNumVB([]int{1, 3, 6, 1, 2, 1, 1, 3, 0}, 0x43, []byte{0x00, 0x01, 0x5F, 0x90}), // 90000 ticks = 900s
		encodeNumVB([]int{1, 3, 6, 1, 2, 1, 2, 1, 0}, 0x02, []byte{0x1C}),                   // 28 ports
	}, nil))
	pdu := wrapBERTLV(0xA2, bytes.Join([][]byte{
		wrapBERTLV(0x02, []byte{0x01}),
		{0x02, 0x01, 0x00},
		{0x02, 0x01, 0x00},
		vbList,
	}, nil))
	resp := wrapBERTLV(0x30, bytes.Join([][]byte{
		{0x02, 0x01, 0x01},
		wrapBERTLV(0x04, []byte("public")),
		pdu,
	}, nil))
	isSnmp, _, _, vals, _ := parseSnmpResponsePacketWithMeta(resp)
	if !isSnmp || vals[oidSysUpTime] != "90000" || vals[oidIfNumber] != "28" {
		t.Fatalf("expected uptime=90000 ifNumber=28, got isSnmp=%v vals=%+v", isSnmp, vals)
	}
}

func TestAnalyzeUnmanagedHubArpClassification(t *testing.T) {
	req := unmanagedHubDiscoveryRequest{
		Subnet:    "192.168.0",
		GatewayIP: "192.168.0.1",
		Targets: []unmanagedHubDiscoveryTarget{
			{IP: "192.168.0.1", MAC: "00:11:22:33:44:01", Vendor: "Cisco"},
			{IP: "192.168.0.2", MAC: "00:11:22:33:44:01", Vendor: "Cisco"}, // Gateway Proxy-ARP
			{IP: "192.168.0.10", MAC: "00:AA:BB:CC:DD:10", Vendor: "TP-Link"},
			{IP: "192.168.0.11", MAC: "00:AA:BB:CC:DD:10", Vendor: "TP-Link"}, // Shared burned-in bridge MAC
			{IP: "192.168.0.20", MAC: "02:42:AC:11:00:02", Vendor: "Docker"},
			{IP: "192.168.0.21", MAC: "02:42:AC:11:00:02", Vendor: "Docker"}, // Virtual/container MAC
			{IP: "192.168.0.30", MAC: "DA:A1:19:11:22:33", Vendor: "Randomized"},
			{IP: "192.168.0.31", MAC: "DA:A1:19:11:22:33", Vendor: "Randomized"}, // Randomized LAA MAC
			{IP: "192.168.0.40", MAC: "01:00:5E:00:00:01"},                       // Multicast invalid ARP MAC
		},
	}

	resp := analyzeUnmanagedHubSignals(context.Background(), req, map[string]string{}, nil)
	if len(resp.DuplicateMacGroups) != 3 {
		t.Fatalf("expected 3 non-gateway duplicate MAC groups, got %d: %+v", len(resp.DuplicateMacGroups), resp.DuplicateMacGroups)
	}
	if resp.DuplicateMacGroups[0].GroupKind != "repeater_bridge" || !resp.DuplicateMacGroups[0].LikelyBridgeOrHub {
		t.Fatalf("expected burned-in shared MAC ranked first as repeater_bridge, got %+v", resp.DuplicateMacGroups[0])
	}

	sawVM, sawLAA, sawGwProxy, sawInvalid := false, false, false, false
	for _, g := range resp.DuplicateMacGroups {
		if g.GroupKind == "vm_or_nat" && g.IsVirtualMAC && !g.LikelyBridgeOrHub {
			sawVM = true
		}
		if g.GroupKind == "laa_random_mac" && g.IsRandomizedMAC && !g.LikelyBridgeOrHub {
			sawLAA = true
		}
	}
	for _, a := range resp.ArpAnomalies {
		if a.Kind == "proxy_arp_gateway" && a.Severity == "info" {
			sawGwProxy = true
		}
		if a.Kind == "invalid_arp_mac" {
			sawInvalid = true
		}
	}
	if !sawVM || !sawLAA || !sawGwProxy || !sawInvalid {
		t.Fatalf("missing expected ARP classifications: vm=%v laa=%v gwProxy=%v invalid=%v anomalies=%+v", sawVM, sawLAA, sawGwProxy, sawInvalid, resp.ArpAnomalies)
	}
}
