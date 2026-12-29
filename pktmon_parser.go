package main

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"net"
	"strings"
)

const (
	maxParsedPktmonFrames = 64
	maxParsedFrameBytes   = 4096
)

type passiveArpObservation struct {
	SenderIP    string
	SenderMAC   string
	TargetIP    string
	Operation   uint16 // 1=request, 2=reply
	IsGratuitous bool
}

func frameDedupSignature(pkt []byte) string {
	// Hash full frame (capped at maxParsedFrameBytes) so distinct LLDP-MED/CDP TLVs
	// past byte 160 never collide under truncation.
	limit := len(pkt)
	if limit > maxParsedFrameBytes {
		limit = maxParsedFrameBytes
	}
	sum := sha256.Sum256(pkt[:limit])
	return string(sum[:])
}

// isTargetL2NeighborFrameBytes reports whether raw Ethernet frame bytes represent an
// LLDP, CDP, EDP, or FDP discovery advertisement (supporting up to 2 VLAN 802.1Q/1ad tags).
func isTargetL2NeighborFrameBytes(buf []byte) bool {
	if len(buf) < 18 || len(buf) > maxParsedFrameBytes {
		return false
	}

	isLldpDst := buf[0] == 0x01 && buf[1] == 0x80 && buf[2] == 0xC2 &&
		buf[3] == 0x00 && buf[4] == 0x00 && (buf[5] == 0x0E || buf[5] == 0x03 || buf[5] == 0x00)
	isCdpDst := buf[0] == 0x01 && buf[1] == 0x00 && buf[2] == 0x0C &&
		buf[3] == 0xCC && buf[4] == 0xCC && buf[5] == 0xCC
	isEdpDst := buf[0] == 0x00 && buf[1] == 0xE0 && buf[2] == 0x2B &&
		buf[3] == 0x00 && buf[4] == 0x00 && buf[5] == 0x00
	isFdpDst := buf[0] == 0x01 && buf[1] == 0xE0 && buf[2] == 0x52 &&
		buf[3] == 0xCC && buf[4] == 0xCC && buf[5] == 0xCC

	off := 12
	for tagDepth := 0; tagDepth < 2 && off+4 <= len(buf); tagDepth++ {
		tpid := (uint16(buf[off]) << 8) | uint16(buf[off+1])
		if tpid == 0x8100 || tpid == 0x88A8 {
			off += 4
		} else {
			break
		}
	}
	if off+2 > len(buf) {
		return false
	}
	ethType := (uint16(buf[off]) << 8) | uint16(buf[off+1])
	return ethType == 0x88CC || isLldpDst || isCdpDst || isEdpDst || isFdpDst
}

// parsePktmonRunningStatus detects whether an external PktMon trace is currently active.
func parsePktmonRunningStatus(statusOut string) bool {
	lower := strings.ToLower(strings.TrimSpace(statusOut))
	if lower == "" {
		return false
	}
	if strings.Contains(lower, "not running") ||
		strings.Contains(lower, "실행되고 있지") ||
		strings.Contains(lower, "실행 중이 아니") ||
		strings.Contains(lower, "stopped") ||
		strings.Contains(lower, "중지됨") ||
		strings.Contains(lower, "없습니다") {
		return false
	}
	if strings.Contains(lower, "logger parameters") ||
		strings.Contains(lower, "logger is running") ||
		strings.Contains(lower, "collecting") ||
		strings.Contains(lower, "capture type:") ||
		strings.Contains(lower, "logging mode:") ||
		strings.Contains(lower, "로거 매개 변수") ||
		strings.Contains(lower, "캡처 유형") ||
		strings.Contains(lower, "로깅 모드") ||
		strings.Contains(lower, "실행 중") ||
		strings.Contains(lower, "running") {
		return true
	}
	return false
}

// parsePcapL2Frames extracts Ethernet L2 discovery frames (LLDP/CDP/EDP/FDP) from standard
// libpcap (.pcap) or pcapng buffers emitted by Windows `pktmon etl2pcap`.
func parsePcapL2Frames(data []byte, backendTag string) []rawL2CaptureFrame {
	if len(data) < 24 {
		return nil
	}

	magic := binary.BigEndian.Uint32(data[0:4])
	switch magic {
	case 0x0A0D0D0A:
		return parsePcapNgL2Frames(data, backendTag)
	case 0xD4C3B2A1, 0x4D3CB2A1:
		return parseClassicPcapL2Frames(data, binary.LittleEndian, backendTag)
	case 0xA1B2C3D4, 0xA1B23C4D:
		return parseClassicPcapL2Frames(data, binary.BigEndian, backendTag)
	default:
		return nil
	}
}

func parseClassicPcapL2Frames(data []byte, bo binary.ByteOrder, backendTag string) []rawL2CaptureFrame {
	if len(data) < 24 {
		return nil
	}
	linkType := bo.Uint32(data[20:24])
	// LINKTYPE_ETHERNET (1) or null/generic raw Ethernet
	if linkType != 1 && linkType != 0 {
		return nil
	}

	var out []rawL2CaptureFrame
	seen := make(map[string]bool)
	pos := 24
	for pos+16 <= len(data) && len(out) < maxParsedPktmonFrames {
		inclLen := int(bo.Uint32(data[pos+8 : pos+12]))
		pos += 16
		if inclLen < 0 || inclLen > 65535 || pos+inclLen > len(data) {
			break
		}
		pkt := data[pos : pos+inclLen]
		pos += inclLen

		if !isTargetL2NeighborFrameBytes(pkt) {
			continue
		}
		sig := frameDedupSignature(pkt)
		if seen[sig] {
			continue
		}
		seen[sig] = true
		copied := make([]byte, len(pkt))
		copy(copied, pkt)
		out = append(out, rawL2CaptureFrame{
			RawBytes:       copied,
			CaptureBackend: backendTag,
		})
	}
	return out
}

func parsePcapNgL2Frames(data []byte, backendTag string) []rawL2CaptureFrame {
	if len(data) < 28 {
		return nil
	}

	var bo binary.ByteOrder = binary.LittleEndian
	if len(data) >= 12 {
		byteOrderMagic := binary.LittleEndian.Uint32(data[8:12])
		if byteOrderMagic == 0x4D3C2B1A {
			bo = binary.BigEndian
		}
	}

	var linkTypes []uint16
	var out []rawL2CaptureFrame
	seen := make(map[string]bool)

	pos := 0
	for pos+12 <= len(data) && len(out) < maxParsedPktmonFrames {
		blockType := bo.Uint32(data[pos : pos+4])
		blockLen := int(bo.Uint32(data[pos+4 : pos+8]))
		if blockLen < 12 || blockLen%4 != 0 || pos+blockLen > len(data) {
			break
		}
		body := data[pos+8 : pos+blockLen-4]
		switch blockType {
		case 0x0A0D0D0A: // SHB
			if len(body) >= 4 {
				bomLE := binary.LittleEndian.Uint32(body[0:4])
				if bomLE == 0x1A2B3C4D {
					bo = binary.LittleEndian
				} else if bomLE == 0x4D3C2B1A {
					bo = binary.BigEndian
				}
			}
			linkTypes = linkTypes[:0]
		case 0x00000001: // IDB
			if len(body) >= 8 {
				lt := bo.Uint16(body[0:2])
				linkTypes = append(linkTypes, lt)
			}
		case 0x00000006: // EPB
			if len(body) >= 20 {
				ifIdx := int(bo.Uint32(body[0:4]))
				capLen := int(bo.Uint32(body[12:16]))
				isEth := len(linkTypes) == 0 || (ifIdx >= 0 && ifIdx < len(linkTypes) && linkTypes[ifIdx] == 1)
				if isEth && capLen > 0 && capLen <= len(body)-20 {
					pkt := body[20 : 20+capLen]
					if isTargetL2NeighborFrameBytes(pkt) {
						sig := frameDedupSignature(pkt)
						if !seen[sig] {
							seen[sig] = true
							copied := make([]byte, len(pkt))
							copy(copied, pkt)
							out = append(out, rawL2CaptureFrame{
								RawBytes:       copied,
								CaptureBackend: backendTag,
							})
						}
					}
				}
			}
		case 0x00000003: // SPB
			if len(body) >= 4 {
				pkt := body[4:]
				if isTargetL2NeighborFrameBytes(pkt) {
					sig := frameDedupSignature(pkt)
					if !seen[sig] {
						seen[sig] = true
						copied := make([]byte, len(pkt))
						copy(copied, pkt)
						out = append(out, rawL2CaptureFrame{
							RawBytes:       copied,
							CaptureBackend: backendTag,
						})
					}
				}
			}
		}
		pos += blockLen
	}
	return out
}

// parsePktmonFormatHexFrames parses raw hex packet dumps from `pktmon format --hex`
// when older Windows 10 builds lack `pktmon etl2pcap`.
func parsePktmonFormatHexFrames(text string, backendTag string) []rawL2CaptureFrame {
	if strings.TrimSpace(text) == "" {
		return nil
	}
	var out []rawL2CaptureFrame
	seen := make(map[string]bool)

	var hexBuf strings.Builder
	flush := func() {
		if hexBuf.Len() == 0 || len(out) >= maxParsedPktmonFrames {
			hexBuf.Reset()
			return
		}
		rawHex := hexBuf.String()
		hexBuf.Reset()
		if len(rawHex) < 36 || len(rawHex)%2 != 0 || len(rawHex) > maxParsedFrameBytes*2 {
			return
		}
		rawBytes, err := hex.DecodeString(rawHex)
		if err != nil || !isTargetL2NeighborFrameBytes(rawBytes) {
			return
		}
		sig := frameDedupSignature(rawBytes)
		if seen[sig] {
			return
		}
		seen[sig] = true
		out = append(out, rawL2CaptureFrame{
			RawBytes:       rawBytes,
			CaptureBackend: backendTag,
		})
	}

	writeHexFields := func(fields []string) bool {
		wroteAny := false
		for _, tok := range fields {
			cleanTok := strings.Trim(tok, "|-:")
			if (len(cleanTok) == 2 || len(cleanTok) == 4) && isHexToken(cleanTok) {
				hexBuf.WriteString(cleanTok)
				wroteAny = true
			} else if cleanTok == "" {
				continue
			} else {
				// Stop at trailing ASCII dump column
				break
			}
		}
		return wroteAny
	}

	lines := strings.Split(text, "\n")
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			flush()
			continue
		}
		lowerTrim := strings.ToLower(trimmed)
		if strings.HasPrefix(lowerTrim, "packet ") ||
			strings.HasPrefix(lowerTrim, "pktsize") ||
			strings.HasPrefix(lowerTrim, "pkt ") ||
			strings.HasPrefix(lowerTrim, "drop ") ||
			strings.HasPrefix(lowerTrim, "flow ") {
			flush()
			continue
		}
		// Match hex-dump lines with colon offset: "0000: 01 80 c2 ..." or "0x0000: 01 80 ..."
		if idx := strings.Index(trimmed, ":"); idx > 0 && idx <= 8 {
			prefix := strings.TrimSpace(trimmed[:idx])
			prefixHex := strings.TrimPrefix(strings.ToLower(prefix), "0x")
			if isHexToken(prefixHex) {
				rest := strings.TrimSpace(trimmed[idx+1:])
				if writeHexFields(strings.Fields(rest)) {
					continue
				}
			}
		}
		// Match space-separated hex-dump offset lines without colon: "0000   01 80 c2 ..."
		fields := strings.Fields(trimmed)
		if len(fields) >= 2 && (len(fields[0]) == 4 || len(fields[0]) == 6 || len(fields[0]) == 8) {
			offHex := strings.TrimPrefix(strings.ToLower(fields[0]), "0x")
			if isHexToken(offHex) && (len(fields[1]) == 2 || len(fields[1]) == 4) && isHexToken(strings.Trim(fields[1], "|-:")) {
				if writeHexFields(fields[1:]) {
					continue
				}
			}
		}
		// Detect standalone contiguous hex payload line >= 36 hex chars
		compact := strings.ReplaceAll(strings.ReplaceAll(trimmed, " ", ""), "-", "")
		if len(compact) >= 36 && len(compact)%2 == 0 && isHexToken(compact) {
			hexBuf.WriteString(compact)
			continue
		}
		flush()
	}
	flush()
	return out
}

func parseEthernetArpObservation(pkt []byte) (passiveArpObservation, bool) {
	var obs passiveArpObservation
	if len(pkt) < 42 || len(pkt) > maxParsedFrameBytes {
		return obs, false
	}
	off := 12
	for tagDepth := 0; tagDepth < 2 && off+4 <= len(pkt); tagDepth++ {
		tpid := (uint16(pkt[off]) << 8) | uint16(pkt[off+1])
		if tpid == 0x8100 || tpid == 0x88A8 {
			off += 4
		} else {
			break
		}
	}
	if off+2+28 > len(pkt) {
		return obs, false
	}
	ethType := binary.BigEndian.Uint16(pkt[off : off+2])
	if ethType != 0x0806 {
		return obs, false
	}
	arp := pkt[off+2:]
	htype := binary.BigEndian.Uint16(arp[0:2])
	ptype := binary.BigEndian.Uint16(arp[2:4])
	hlen, plen := arp[4], arp[5]
	op := binary.BigEndian.Uint16(arp[6:8])
	if htype != 1 || ptype != 0x0800 || hlen != 6 || plen != 4 || (op != 1 && op != 2) {
		return obs, false
	}
	senderIP := net.IP(arp[14:18]).String()
	targetIP := net.IP(arp[24:28]).String()
	if senderIP == "0.0.0.0" || senderIP == "" {
		return obs, false
	}
	senderMAC := fmt.Sprintf("%02X:%02X:%02X:%02X:%02X:%02X",
		arp[8], arp[9], arp[10], arp[11], arp[12], arp[13])
	if senderMAC == "00:00:00:00:00:00" || senderMAC == "FF:FF:FF:FF:FF:FF" {
		return obs, false
	}
	return passiveArpObservation{
		SenderIP:     senderIP,
		SenderMAC:    senderMAC,
		TargetIP:     targetIP,
		Operation:    op,
		IsGratuitous: senderIP == targetIP,
	}, true
}

// parsePcapArpObservations extracts passive IPv4 ARP sender IP<->MAC bindings from classic
// pcap or pcapng buffers so user-mode PktMon captures can spot gratuitous ARP or MAC flips.
func parsePcapArpObservations(data []byte) []passiveArpObservation {
	if len(data) < 24 {
		return nil
	}
	const maxArpObs = 512
	var out []passiveArpObservation
	seen := make(map[string]bool)

	record := func(pkt []byte) {
		if len(out) >= maxArpObs {
			return
		}
		obs, ok := parseEthernetArpObservation(pkt)
		if !ok {
			return
		}
		key := fmt.Sprintf("%s|%s|%d|%v", obs.SenderIP, obs.SenderMAC, obs.Operation, obs.IsGratuitous)
		if seen[key] {
			return
		}
		seen[key] = true
		out = append(out, obs)
	}

	magic := binary.BigEndian.Uint32(data[0:4])
	switch magic {
	case 0x0A0D0D0A:
		var bo binary.ByteOrder = binary.LittleEndian
		if len(data) >= 12 && binary.LittleEndian.Uint32(data[8:12]) == 0x4D3C2B1A {
			bo = binary.BigEndian
		}
		var linkTypes []uint16
		pos := 0
		for pos+12 <= len(data) && len(out) < maxArpObs {
			blockType := bo.Uint32(data[pos : pos+4])
			blockLen := int(bo.Uint32(data[pos+4 : pos+8]))
			if blockLen < 12 || blockLen%4 != 0 || pos+blockLen > len(data) {
				break
			}
			body := data[pos+8 : pos+blockLen-4]
			switch blockType {
			case 0x0A0D0D0A:
				if len(body) >= 4 {
					bomLE := binary.LittleEndian.Uint32(body[0:4])
					if bomLE == 0x1A2B3C4D {
						bo = binary.LittleEndian
					} else if bomLE == 0x4D3C2B1A {
						bo = binary.BigEndian
					}
				}
				linkTypes = linkTypes[:0]
			case 0x00000001:
				if len(body) >= 8 {
					linkTypes = append(linkTypes, bo.Uint16(body[0:2]))
				}
			case 0x00000006:
				if len(body) >= 20 {
					ifIdx := int(bo.Uint32(body[0:4]))
					capLen := int(bo.Uint32(body[12:16]))
					isEth := len(linkTypes) == 0 || (ifIdx >= 0 && ifIdx < len(linkTypes) && linkTypes[ifIdx] == 1)
					if isEth && capLen > 0 && capLen <= len(body)-20 {
						record(body[20 : 20+capLen])
					}
				}
			case 0x00000003:
				if len(body) >= 4 {
					record(body[4:])
				}
			}
			pos += blockLen
		}
	case 0xD4C3B2A1, 0x4D3CB2A1, 0xA1B2C3D4, 0xA1B23C4D:
		var bo binary.ByteOrder = binary.LittleEndian
		if magic == 0xA1B2C3D4 || magic == 0xA1B23C4D {
			bo = binary.BigEndian
		}
		linkType := bo.Uint32(data[20:24])
		if linkType != 1 && linkType != 0 {
			return nil
		}
		pos := 24
		for pos+16 <= len(data) && len(out) < maxArpObs {
			inclLen := int(bo.Uint32(data[pos+8 : pos+12]))
			pos += 16
			if inclLen < 0 || inclLen > 65535 || pos+inclLen > len(data) {
				break
			}
			record(data[pos : pos+inclLen])
			pos += inclLen
		}
	}
	return out
}

func isHexToken(s string) bool {
	if s == "" {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			return false
		}
	}
	return true
}
