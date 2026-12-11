package main

import (
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
)

type rawL2CaptureFrame struct {
	AdapterName string
	AdapterDesc string
	AdapterIP   string
	AdapterMAC  string
	RawBytes    []byte
	FrameHex    string
}

type L2NeighborAdvertisement struct {
	Protocol     string `json:"protocol"` // "lldp" | "cdp"
	AdapterName  string `json:"adapterName"`
	AdapterIP    string `json:"adapterIp,omitempty"`
	AdapterMAC   string `json:"adapterMac,omitempty"`
	SwitchName   string `json:"switchName"`
	SwitchDescr  string `json:"switchDescr,omitempty"`
	SwitchModel  string `json:"switchModel,omitempty"`
	ChassisID    string `json:"chassisId,omitempty"`
	PortID       string `json:"portId"`
	PortDescr    string `json:"portDescr,omitempty"`
	ManagementIP string `json:"managementIp,omitempty"`
	NativeVlanID int    `json:"nativeVlanId,omitempty"`
	TTLSeconds   int    `json:"ttlSeconds,omitempty"`
	SourceMAC    string `json:"sourceMac,omitempty"`
	ObservedAtMs int64  `json:"observedAtMs"`
}

type L2NeighborProbeResponse struct {
	Success         bool                      `json:"success"`
	Status          string                    `json:"status"` // "ok" | "no_frames" | "npcap_required" | "permission_required" | "unsupported" | "error"
	Neighbors       []L2NeighborAdvertisement `json:"neighbors"`
	PrimaryNeighbor *L2NeighborAdvertisement  `json:"primaryNeighbor,omitempty"`
	NpcapAvailable  bool                      `json:"npcapAvailable"`
	DurationMs      int64                     `json:"durationMs"`
	LastProbedAtMs  int64                     `json:"lastProbedAtMs"`
	Hint            string                    `json:"hint,omitempty"`
	Error           string                    `json:"error,omitempty"`
}

var (
	l2ProbeExecMu   sync.Mutex
	l2ProbeMu       sync.RWMutex
	l2LastProbeResp *L2NeighborProbeResponse
)

func formatL2MAC(b []byte) string {
	if len(b) < 6 {
		return ""
	}
	return fmt.Sprintf("%02X:%02X:%02X:%02X:%02X:%02X", b[0], b[1], b[2], b[3], b[4], b[5])
}

func sanitizeL2PrintableString(raw []byte) string {
	cleaned := strings.Map(func(r rune) rune {
		if r == '\r' || r == '\n' || r == '\t' {
			return ' '
		}
		if r < 0x20 || r == unicode.ReplacementChar {
			return -1
		}
		return r
	}, string(raw))
	return strings.TrimSpace(strings.Join(strings.Fields(cleaned), " "))
}

func parseL2NeighborFrame(raw []byte, adapterName, adapterIP, adapterMAC string) (*L2NeighborAdvertisement, bool) {
	if len(raw) < 18 {
		return nil, false
	}

	dstMAC := raw[0:6]
	srcMAC := formatL2MAC(raw[6:12])
	off := 12

	// Skip one or two 802.1Q / 802.1ad VLAN tags if present
	for tagDepth := 0; tagDepth < 2 && off+4 <= len(raw); tagDepth++ {
		ethType := binary.BigEndian.Uint16(raw[off : off+2])
		if ethType == 0x8100 || ethType == 0x88A8 {
			off += 4
		} else {
			break
		}
	}
	if off+2 > len(raw) {
		return nil, false
	}

	ethTypeOrLen := binary.BigEndian.Uint16(raw[off : off+2])
	payload := raw[off+2:]

	// 1. IEEE 802.1AB LLDP (EtherType 0x88CC)
	if ethTypeOrLen == 0x88CC {
		adv, ok := parseLLDPPayload(payload)
		if !ok {
			return nil, false
		}
		adv.Protocol = "lldp"
		adv.AdapterName = adapterName
		adv.AdapterIP = adapterIP
		adv.AdapterMAC = adapterMAC
		adv.SourceMAC = srcMAC
		if adv.ChassisID == "" {
			adv.ChassisID = srcMAC
		}
		if adv.SwitchName == "" {
			adv.SwitchName = adv.ChassisID
		}
		adv.ObservedAtMs = time.Now().UnixMilli()
		return adv, true
	}

	// 2. Cisco Discovery Protocol (CDP): dst 01:00:0C:CC:CC:CC + LLC AA AA 03 + SNAP 00 00 0C 20 00
	isCdpDst := len(dstMAC) == 6 &&
		dstMAC[0] == 0x01 && dstMAC[1] == 0x00 && dstMAC[2] == 0x0C &&
		dstMAC[3] == 0xCC && dstMAC[4] == 0xCC && dstMAC[5] == 0xCC
	if isCdpDst && ethTypeOrLen <= 1500 && len(payload) >= 12 {
		// LLC (AA AA 03) + OUI (00 00 0C) + PID (20 00) = 8 bytes
		if payload[0] == 0xAA && payload[1] == 0xAA && payload[2] == 0x03 &&
			payload[3] == 0x00 && payload[4] == 0x00 && payload[5] == 0x0C &&
			payload[6] == 0x20 && payload[7] == 0x00 {
			adv, ok := parseCDPPayload(payload[8:])
			if !ok {
				return nil, false
			}
			adv.Protocol = "cdp"
			adv.AdapterName = adapterName
			adv.AdapterIP = adapterIP
			adv.AdapterMAC = adapterMAC
			adv.SourceMAC = srcMAC
			adv.ChassisID = srcMAC
			if adv.SwitchName == "" {
				adv.SwitchName = srcMAC
			}
			adv.ObservedAtMs = time.Now().UnixMilli()
			return adv, true
		}
	}

	return nil, false
}

func parseLLDPPayload(payload []byte) (*L2NeighborAdvertisement, bool) {
	adv := &L2NeighborAdvertisement{}
	pos := 0
	sawMandatory := 0

	for pos+2 <= len(payload) {
		hdr := binary.BigEndian.Uint16(payload[pos : pos+2])
		tlvType := int((hdr >> 9) & 0x7F)
		tlvLen := int(hdr & 0x01FF)
		pos += 2

		if tlvType == 0 {
			break
		}
		if pos+tlvLen > len(payload) {
			break
		}
		val := payload[pos : pos+tlvLen]
		pos += tlvLen

		switch tlvType {
		case 1: // Chassis ID
			if len(val) >= 2 {
				sawMandatory++
				subType := val[0]
				body := val[1:]
				if subType == 4 && len(body) >= 6 {
					adv.ChassisID = formatL2MAC(body[:6])
				} else if subType == 5 && len(body) >= 5 && body[0] == 1 {
					adv.ChassisID = net.IP(body[1:5]).String()
				} else {
					adv.ChassisID = sanitizeL2PrintableString(body)
				}
			}
		case 2: // Port ID
			if len(val) >= 2 {
				sawMandatory++
				subType := val[0]
				body := val[1:]
				if subType == 3 && len(body) >= 6 {
					adv.PortID = formatL2MAC(body[:6])
				} else if subType == 4 && len(body) >= 5 && body[0] == 1 {
					adv.PortID = net.IP(body[1:5]).String()
				} else {
					adv.PortID = sanitizeL2PrintableString(body)
				}
			}
		case 3: // TTL
			if len(val) >= 2 {
				sawMandatory++
				adv.TTLSeconds = int(binary.BigEndian.Uint16(val[:2]))
			}
		case 4: // Port Description
			if pd := sanitizeL2PrintableString(val); pd != "" {
				adv.PortDescr = pd
			}
		case 5: // System Name
			if sn := sanitizeL2PrintableString(val); sn != "" {
				adv.SwitchName = sn
			}
		case 6: // System Description
			if sd := sanitizeL2PrintableString(val); sd != "" {
				adv.SwitchDescr = sd
				if len(sd) > 96 {
					adv.SwitchModel = strings.TrimSpace(sd[:96])
				} else {
					adv.SwitchModel = sd
				}
			}
		case 8: // Management Address
			if len(val) >= 2 {
				addrStrLen := int(val[0])
				if addrStrLen >= 5 && 1+addrStrLen <= len(val) && val[1] == 1 {
					ip := net.IP(val[2:6]).String()
					if ip != "" && ip != "0.0.0.0" && adv.ManagementIP == "" {
						adv.ManagementIP = ip
					}
				}
			}
		case 127: // Organizationally Specific TLV
			// IEEE 802.1 OUI = 00-80-C2, Subtype 1 = Port VLAN ID (PVID)
			if len(val) >= 6 && val[0] == 0x00 && val[1] == 0x80 && val[2] == 0xC2 && val[3] == 0x01 {
				pvid := int(binary.BigEndian.Uint16(val[4:6]))
				if pvid > 0 && pvid < 4096 {
					adv.NativeVlanID = pvid
				}
			}
		}
	}

	if sawMandatory < 2 && adv.PortID == "" && adv.SwitchName == "" {
		return nil, false
	}
	if adv.PortID == "" && adv.PortDescr != "" {
		adv.PortID = adv.PortDescr
	}
	if adv.PortID == "" {
		adv.PortID = "Unknown Port"
	}
	return adv, true
}

func parseCDPPayload(payload []byte) (*L2NeighborAdvertisement, bool) {
	// CDP header: Version (1B), TTL (1B), Checksum (2B)
	if len(payload) < 8 {
		return nil, false
	}
	adv := &L2NeighborAdvertisement{
		TTLSeconds: int(payload[1]),
	}
	pos := 4

	for pos+4 <= len(payload) {
		tlvType := binary.BigEndian.Uint16(payload[pos : pos+2])
		tlvLen := int(binary.BigEndian.Uint16(payload[pos+2 : pos+4]))
		if tlvLen < 4 || pos+tlvLen > len(payload) {
			break
		}
		val := payload[pos+4 : pos+tlvLen]
		pos += tlvLen

		switch tlvType {
		case 0x0001: // Device ID
			if dn := sanitizeL2PrintableString(val); dn != "" {
				adv.SwitchName = dn
			}
		case 0x0002: // Addresses
			if len(val) >= 4 {
				addrCount := int(binary.BigEndian.Uint32(val[:4]))
				ap := 4
				for i := 0; i < addrCount && ap+4 <= len(val); i++ {
					protoType := val[ap]
					protoLen := int(val[ap+1])
					ap += 2
					if ap+protoLen+2 > len(val) {
						break
					}
					isIPv4 := protoType == 1 && protoLen == 1 && val[ap] == 0xCC
					ap += protoLen
					addrLen := int(binary.BigEndian.Uint16(val[ap : ap+2]))
					ap += 2
					if ap+addrLen > len(val) {
						break
					}
					if isIPv4 && addrLen == 4 && adv.ManagementIP == "" {
						adv.ManagementIP = net.IP(val[ap : ap+4]).String()
					}
					ap += addrLen
				}
			}
		case 0x0003: // Port ID
			if pid := sanitizeL2PrintableString(val); pid != "" {
				adv.PortID = pid
			}
		case 0x0005: // Software Version
			if sd := sanitizeL2PrintableString(val); sd != "" {
				adv.SwitchDescr = sd
			}
		case 0x0006: // Platform
			if plat := sanitizeL2PrintableString(val); plat != "" {
				adv.SwitchModel = plat
			}
		case 0x000A: // Native VLAN ID
			if len(val) >= 2 {
				vlan := int(binary.BigEndian.Uint16(val[:2]))
				if vlan > 0 && vlan < 4096 {
					adv.NativeVlanID = vlan
				}
			}
		}
	}

	if adv.SwitchName == "" && adv.PortID == "" {
		return nil, false
	}
	if adv.PortID == "" {
		adv.PortID = "Unknown Port"
	}
	return adv, true
}

func resolveInterfaceMetaByIPOrName(ipHint, nameHint string, ifaces []InterfaceInfo) (string, string, string) {
	for _, inf := range ifaces {
		if ipHint != "" && inf.IP == ipHint {
			return inf.Name, inf.IP, strings.ToUpper(inf.MAC)
		}
	}
	lowerHint := strings.ToLower(strings.TrimSpace(nameHint))
	if lowerHint != "" {
		for _, inf := range ifaces {
			if strings.EqualFold(inf.Name, nameHint) ||
				(inf.Name != "" && strings.Contains(lowerHint, strings.ToLower(inf.Name))) {
				return inf.Name, inf.IP, strings.ToUpper(inf.MAC)
			}
		}
	}
	if nameHint != "" {
		return nameHint, ipHint, ""
	}
	if ipHint != "" {
		return ipHint, ipHint, ""
	}
	return "Local NIC", "", ""
}

func updateL2LastProbeCache(resp L2NeighborProbeResponse, adapterHint string) {
	l2ProbeMu.Lock()
	defer l2ProbeMu.Unlock()

	trimmedHint := strings.TrimSpace(adapterHint)
	if trimmedHint == "" || len(resp.Neighbors) > 0 || l2LastProbeResp == nil {
		copiedResp := resp
		copiedResp.Neighbors = append([]L2NeighborAdvertisement(nil), resp.Neighbors...)
		if resp.PrimaryNeighbor != nil {
			p := *resp.PrimaryNeighbor
			copiedResp.PrimaryNeighbor = &p
		}
		l2LastProbeResp = &copiedResp
		return
	}

	// Targeted adapter probe saw no frames: keep non-matching adapters only if fresh (< 180s)
	nowMs := time.Now().UnixMilli()
	var preserved []L2NeighborAdvertisement
	if resp.Status == "no_frames" && nowMs-l2LastProbeResp.LastProbedAtMs < 180000 {
		for _, nb := range l2LastProbeResp.Neighbors {
			if !strings.EqualFold(nb.AdapterName, trimmedHint) && nb.AdapterIP != trimmedHint {
				preserved = append(preserved, nb)
			}
		}
	}
	merged := resp
	if len(preserved) > 0 {
		merged.Neighbors = preserved
		p := preserved[0]
		merged.PrimaryNeighbor = &p
		merged.Success = true
		merged.Status = "ok"
	} else {
		merged.Neighbors = []L2NeighborAdvertisement{}
		merged.PrimaryNeighbor = nil
	}
	l2LastProbeResp = &merged
}

func runL2NeighborsProbe(durationMs int, adapterHint string) L2NeighborProbeResponse {
	l2ProbeExecMu.Lock()
	defer l2ProbeExecMu.Unlock()

	startedAt := time.Now()
	if durationMs <= 0 {
		durationMs = 4500
	}
	if durationMs < 1500 {
		durationMs = 1500
	}
	if durationMs > 20000 {
		durationMs = 20000
	}

	rawFrames, captureStatus, npcapReady, captureErr := capturePlatformL2NeighborFrames(durationMs, adapterHint)
	ifaces := getAllInterfaces()

	dedup := make(map[string]L2NeighborAdvertisement)
	for _, rf := range rawFrames {
		rawBytes := rf.RawBytes
		if len(rawBytes) == 0 && rf.FrameHex != "" {
			if dec, err := hex.DecodeString(strings.TrimSpace(rf.FrameHex)); err == nil {
				rawBytes = dec
			}
		}
		if len(rawBytes) < 18 {
			continue
		}
		aName, aIP, aMAC := resolveInterfaceMetaByIPOrName(rf.AdapterIP, firstNonEmpty(rf.AdapterName, rf.AdapterDesc), ifaces)
		if rf.AdapterMAC != "" && aMAC == "" {
			aMAC = strings.ToUpper(rf.AdapterMAC)
		}
		adv, ok := parseL2NeighborFrame(rawBytes, aName, aIP, aMAC)
		if !ok || adv == nil {
			continue
		}
		key := fmt.Sprintf("%s|%s|%s|%s|%s", adv.Protocol, adv.AdapterName, adv.SwitchName, adv.PortID, adv.SourceMAC)
		dedup[key] = *adv
	}

	neighbors := make([]L2NeighborAdvertisement, 0, len(dedup))
	for _, adv := range dedup {
		neighbors = append(neighbors, adv)
	}
	sort.Slice(neighbors, func(i, j int) bool {
		if neighbors[i].AdapterName != neighbors[j].AdapterName {
			return neighbors[i].AdapterName < neighbors[j].AdapterName
		}
		if neighbors[i].Protocol != neighbors[j].Protocol {
			return neighbors[i].Protocol < neighbors[j].Protocol
		}
		return neighbors[i].PortID < neighbors[j].PortID
	})

	defaultIP, _ := getLocalIP()
	var primary *L2NeighborAdvertisement
	if len(neighbors) > 0 {
		bestIdx := 0
		for i, nb := range neighbors {
			if defaultIP != "" && nb.AdapterIP == defaultIP {
				bestIdx = i
				break
			}
			if nb.Protocol == "lldp" && neighbors[bestIdx].Protocol != "lldp" {
				bestIdx = i
			}
		}
		copied := neighbors[bestIdx]
		primary = &copied
	}

	status := captureStatus
	if len(neighbors) > 0 {
		status = "ok"
	} else if status == "" {
		status = "no_frames"
	}

	hint := ""
	switch status {
	case "npcap_required":
		hint = "Windows에서 스위칭 허브 LLDP/CDP 프레임을 수신하려면 Npcap(WinPcap 호환 모드 권장)과 Native 모듈이 필요합니다."
	case "permission_required":
		hint = "패시브 LLDP/CDP L2 캡처 권한이 필요합니다. 관리자 권한 또는 CAP_NET_RAW 권한으로 실행하세요."
	case "no_frames":
		hint = "대기 시간 동안 스위치에서 송출된 LLDP/CDP 프레임이 수신되지 않았습니다. 비관리형 허브이거나 스위치 포트에서 LLDP/CDP 전송이 비활성화되어 있을 수 있습니다."
	case "unsupported":
		hint = "현재 운영체제 환경에서는 L2 LLDP/CDP 패시브 캡처가 지원되지 않습니다."
	}

	resp := L2NeighborProbeResponse{
		Success:         status == "ok" || status == "no_frames",
		Status:          status,
		Neighbors:       neighbors,
		PrimaryNeighbor: primary,
		NpcapAvailable:  npcapReady,
		DurationMs:      time.Since(startedAt).Milliseconds(),
		LastProbedAtMs:  time.Now().UnixMilli(),
		Hint:            hint,
		Error:           captureErr,
	}

	updateL2LastProbeCache(resp, adapterHint)

	return resp
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func handleL2NeighborsProbeAPI(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	if r.Method == http.MethodGet {
		forceLive := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("live")), "1") ||
			strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("live")), "true")
		if !forceLive {
			l2ProbeMu.RLock()
			cached := l2LastProbeResp
			l2ProbeMu.RUnlock()
			if cached != nil {
				_ = json.NewEncoder(w).Encode(cached)
				return
			}
		}
		durMs := 4000
		if rawDur := strings.TrimSpace(r.URL.Query().Get("durationMs")); rawDur != "" {
			if v, err := strconv.Atoi(rawDur); err == nil && v > 0 {
				durMs = v
			}
		}
		adapterHint := strings.TrimSpace(r.URL.Query().Get("adapter"))
		resp := runL2NeighborsProbe(durMs, adapterHint)
		_ = json.NewEncoder(w).Encode(resp)
		return
	}

	if r.Method != http.MethodPost {
		writeMainJSONError(w, http.StatusMethodNotAllowed, true, "GET or POST method required")
		return
	}

	var req struct {
		DurationMs  int    `json:"durationMs"`
		AdapterHint string `json:"adapterHint"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&req)
	}
	if req.DurationMs == 0 {
		if rawDur := strings.TrimSpace(r.URL.Query().Get("durationMs")); rawDur != "" {
			if v, err := strconv.Atoi(rawDur); err == nil {
				req.DurationMs = v
			}
		}
	}
	if req.DurationMs == 0 {
		req.DurationMs = 5000
	}

	resp := runL2NeighborsProbe(req.DurationMs, strings.TrimSpace(req.AdapterHint))
	_ = json.NewEncoder(w).Encode(resp)
}
