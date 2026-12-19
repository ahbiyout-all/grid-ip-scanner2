package main

import (
	"encoding/binary"
	"encoding/hex"
	"strings"
)

const (
	maxParsedPktmonFrames = 64
	maxParsedFrameBytes   = 4096
)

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
		strings.Contains(lower, "없습니다") {
		return false
	}
	if strings.Contains(lower, "logger parameters") ||
		strings.Contains(lower, "capture type:") ||
		strings.Contains(lower, "logging mode:") ||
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
		sigLen := len(pkt)
		if sigLen > 160 {
			sigLen = 160
		}
		sig := string(pkt[:sigLen])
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
						sigLen := len(pkt)
						if sigLen > 160 {
							sigLen = 160
						}
						sig := string(pkt[:sigLen])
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
					sigLen := len(pkt)
					if sigLen > 160 {
						sigLen = 160
					}
					sig := string(pkt[:sigLen])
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
		sigLen := len(rawBytes)
		if sigLen > 160 {
			sigLen = 160
		}
		sig := string(rawBytes[:sigLen])
		if seen[sig] {
			return
		}
		seen[sig] = true
		out = append(out, rawL2CaptureFrame{
			RawBytes:       rawBytes,
			CaptureBackend: backendTag,
		})
	}

	lines := strings.Split(text, "\n")
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			flush()
			continue
		}
		// Match hex-dump lines such as "0000: 01 80 c2 00 00 0e ..." or contiguous hex tokens
		if idx := strings.Index(trimmed, ":"); idx > 0 && idx <= 6 {
			prefix := strings.TrimSpace(trimmed[:idx])
			if isHexToken(prefix) {
				rest := strings.TrimSpace(trimmed[idx+1:])
				fields := strings.Fields(rest)
				for _, tok := range fields {
					cleanTok := strings.Trim(tok, "|-:")
					if len(cleanTok) == 2 && isHexToken(cleanTok) {
						hexBuf.WriteString(cleanTok)
					} else if len(cleanTok) == 4 && isHexToken(cleanTok) {
						hexBuf.WriteString(cleanTok)
					} else {
						break
					}
				}
				continue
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
