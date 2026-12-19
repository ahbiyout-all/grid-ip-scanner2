package main

import (
	"encoding/binary"
	"strings"
	"testing"
)

func buildPktmonTestLLDPFrame(dst, src []byte, vlanTags []uint16) []byte {
	frame := make([]byte, 0, 64)
	frame = append(frame, dst...)
	frame = append(frame, src...)
	for _, tpid := range vlanTags {
		frame = append(frame, byte(tpid>>8), byte(tpid), 0x00, 0x0A)
	}
	frame = append(frame, 0x88, 0xCC) // EtherType LLDP
	// Minimal LLDP TLVs: Chassis ID (type 1), Port ID (type 2), TTL (type 3), End (type 0)
	frame = append(frame,
		0x02, 0x07, 0x04, 0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0x01,
		0x04, 0x05, 0x05, 'G', 'i', '1', '/', '0',
		0x06, 0x02, 0x00, 0x78,
		0x00, 0x00,
	)
	return frame
}

func buildTestClassicPcap(packets [][]byte, linkType uint32, le bool) []byte {
	var bo binary.ByteOrder = binary.LittleEndian
	magic := uint32(0xA1B2C3D4)
	if !le {
		bo = binary.BigEndian
	}
	out := make([]byte, 24)
	bo.PutUint32(out[0:4], magic)
	bo.PutUint16(out[4:6], 2)
	bo.PutUint16(out[6:8], 4)
	bo.PutUint32(out[16:20], 65535)
	bo.PutUint32(out[20:24], linkType)

	for i, pkt := range packets {
		hdr := make([]byte, 16)
		bo.PutUint32(hdr[0:4], uint32(1700000000+i))
		bo.PutUint32(hdr[8:12], uint32(len(pkt)))
		bo.PutUint32(hdr[12:16], uint32(len(pkt)))
		out = append(out, hdr...)
		out = append(out, pkt...)
	}
	return out
}

func padTo4Bytes(b []byte) []byte {
	rem := len(b) % 4
	if rem == 0 {
		return b
	}
	return append(b, make([]byte, 4-rem)...)
}

func buildTestPcapNg(packets [][]byte) []byte {
	bo := binary.LittleEndian
	wrapBlock := func(blockType uint32, body []byte) []byte {
		totalLen := uint32(12 + len(body))
		blk := make([]byte, 8+len(body)+4)
		bo.PutUint32(blk[0:4], blockType)
		bo.PutUint32(blk[4:8], totalLen)
		copy(blk[8:], body)
		bo.PutUint32(blk[8+len(body):], totalLen)
		return blk
	}

	shbBody := make([]byte, 16)
	bo.PutUint32(shbBody[0:4], 0x1A2B3C4D)
	bo.PutUint16(shbBody[4:6], 1)
	bo.PutUint16(shbBody[6:8], 0)
	binary.LittleEndian.PutUint64(shbBody[8:16], ^uint64(0))
	out := wrapBlock(0x0A0D0D0A, shbBody)

	idbBody := make([]byte, 8)
	bo.PutUint16(idbBody[0:2], 1) // LINKTYPE_ETHERNET
	bo.PutUint32(idbBody[4:8], 65535)
	out = append(out, wrapBlock(0x00000001, idbBody)...)

	for _, pkt := range packets {
		padded := padTo4Bytes(append([]byte(nil), pkt...))
		epbBody := make([]byte, 20+len(padded))
		bo.PutUint32(epbBody[0:4], 0)
		bo.PutUint32(epbBody[12:16], uint32(len(pkt)))
		bo.PutUint32(epbBody[16:20], uint32(len(pkt)))
		copy(epbBody[20:], padded)
		out = append(out, wrapBlock(0x00000006, epbBody)...)
	}
	return out
}

func TestIsTargetL2NeighborFrameBytes(t *testing.T) {
	lldpDst := []byte{0x01, 0x80, 0xC2, 0x00, 0x00, 0x0E}
	cdpDst := []byte{0x01, 0x00, 0x0C, 0xCC, 0xCC, 0xCC}
	edpDst := []byte{0x00, 0xE0, 0x2B, 0x00, 0x00, 0x00}
	fdpDst := []byte{0x01, 0xE0, 0x52, 0xCC, 0xCC, 0xCC}
	src := []byte{0x00, 0x11, 0x22, 0x33, 0x44, 0x55}

	if !isTargetL2NeighborFrameBytes(buildPktmonTestLLDPFrame(lldpDst, src, nil)) {
		t.Fatalf("expected plain LLDP frame to match")
	}
	if !isTargetL2NeighborFrameBytes(buildPktmonTestLLDPFrame(lldpDst, src, []uint16{0x8100})) {
		t.Fatalf("expected single 802.1Q VLAN LLDP frame to match")
	}
	if !isTargetL2NeighborFrameBytes(buildPktmonTestLLDPFrame(lldpDst, src, []uint16{0x88A8, 0x8100})) {
		t.Fatalf("expected double-tagged Q-in-Q LLDP frame to match")
	}

	makeSnapFrame := func(dst []byte) []byte {
		f := make([]byte, 28)
		copy(f[0:6], dst)
		copy(f[6:12], src)
		f[12], f[13] = 0x00, 0x14
		f[14], f[15], f[16] = 0xAA, 0xAA, 0x03
		return f
	}
	for _, dst := range [][]byte{cdpDst, edpDst, fdpDst} {
		if !isTargetL2NeighborFrameBytes(makeSnapFrame(dst)) {
			t.Fatalf("expected L2 frame with dst %x to match", dst)
		}
	}

	ipv4Unicast := make([]byte, 42)
	copy(ipv4Unicast[0:6], []byte{0x00, 0xAA, 0xBB, 0xCC, 0xDD, 0xEE})
	copy(ipv4Unicast[6:12], src)
	ipv4Unicast[12], ipv4Unicast[13] = 0x08, 0x00
	if isTargetL2NeighborFrameBytes(ipv4Unicast) {
		t.Fatalf("expected standard IPv4 unicast frame to be rejected")
	}
	if isTargetL2NeighborFrameBytes([]byte{0x01, 0x80, 0xC2}) {
		t.Fatalf("expected short buffer to be rejected")
	}
}

func TestParsePcapAndPktmonHexFrames(t *testing.T) {
	lldpDst := []byte{0x01, 0x80, 0xC2, 0x00, 0x00, 0x0E}
	src := []byte{0x00, 0x22, 0x33, 0x44, 0x55, 0x66}
	lldp := buildPktmonTestLLDPFrame(lldpDst, src, []uint16{0x8100})
	nonL2 := make([]byte, 32)
	nonL2[12], nonL2[13] = 0x08, 0x06 // ARP

	pcapBuf := buildTestClassicPcap([][]byte{nonL2, lldp, lldp}, 1, true)
	frames := parsePcapL2Frames(pcapBuf, "pktmon")
	if len(frames) != 1 {
		t.Fatalf("expected 1 deduplicated LLDP frame from classic pcap, got %d", len(frames))
	}
	if frames[0].CaptureBackend != "pktmon" {
		t.Fatalf("unexpected backend tag %q", frames[0].CaptureBackend)
	}

	pcapngBuf := buildTestPcapNg([][]byte{nonL2, lldp})
	ngFrames := parsePcapL2Frames(pcapngBuf, "pktmon")
	if len(ngFrames) != 1 {
		t.Fatalf("expected 1 LLDP frame from pcapng, got %d", len(ngFrames))
	}

	var hexDump strings.Builder
	hexDump.WriteString("Packet 1\n")
	hexDump.WriteString("0000: ")
	for _, b := range nonL2 {
		hexDump.WriteString(strings.ToLower(string([]byte{
			"0123456789abcdef"[b>>4], "0123456789abcdef"[b&0x0F], ' ',
		})))
	}
	hexDump.WriteString("\n\nPacket 2\n")
	for i := 0; i < len(lldp); i += 16 {
		end := i + 16
		if end > len(lldp) {
			end = len(lldp)
		}
		hexDump.WriteString("0000: ")
		for _, b := range lldp[i:end] {
			hexDump.WriteString(strings.ToLower(string([]byte{
				"0123456789abcdef"[b>>4], "0123456789abcdef"[b&0x0F], ' ',
			})))
		}
		hexDump.WriteString("\n")
	}

	hexFrames := parsePktmonFormatHexFrames(hexDump.String(), "pktmon")
	if len(hexFrames) != 1 {
		t.Fatalf("expected 1 LLDP frame from pktmon hex dump, got %d", len(hexFrames))
	}
}

func TestParsePktmonRunningStatus(t *testing.T) {
	if parsePktmonRunningStatus("Packet Monitor is not running.") {
		t.Fatalf("expected not-running English output to return false")
	}
	if parsePktmonRunningStatus("패킷 모니터가 실행되고 있지 않습니다.") {
		t.Fatalf("expected not-running Korean output to return false")
	}
	if !parsePktmonRunningStatus("Logger Parameters:\n  Logging Mode: Circular") {
		t.Fatalf("expected active logger output to return true")
	}
	if !parsePktmonRunningStatus("캡처 유형: 모든 패킷\n실행 중") {
		t.Fatalf("expected active Korean output to return true")
	}
}

func TestL2RingBufferTTLMergeAndReset(t *testing.T) {
	resetL2NeighborRingCache()
	defer resetL2NeighborRingCache()

	baseNow := int64(1700000000000)
	sw1 := L2NeighborAdvertisement{
		Protocol:     "lldp",
		AdapterName:  "Ethernet",
		SwitchName:   "SW-ACCESS-1",
		PortID:       "Gi1/0/12",
		SourceMAC:    "00:11:22:33:44:55",
		ObservedAtMs: baseNow,
	}

	merged, usedCached := mergeL2NeighborsIntoRingCache([]L2NeighborAdvertisement{sw1}, baseNow)
	if len(merged) != 1 || usedCached {
		t.Fatalf("expected 1 fresh entry and usedCached=false, got len=%d usedCached=%v", len(merged), usedCached)
	}

	// Empty live pass 15s later should still keep cached entry within 120s TTL
	merged2, usedCached2 := mergeL2NeighborsIntoRingCache(nil, baseNow+15000)
	if len(merged2) != 1 || !usedCached2 {
		t.Fatalf("expected cached entry retained at +15s, got len=%d usedCached=%v", len(merged2), usedCached2)
	}

	// After 125s (>120s TTL), stale entry must be evicted
	merged3, _ := mergeL2NeighborsIntoRingCache(nil, baseNow+125000)
	if len(merged3) != 0 {
		t.Fatalf("expected expired ring cache entry evicted after 125s, got len=%d", len(merged3))
	}
}
