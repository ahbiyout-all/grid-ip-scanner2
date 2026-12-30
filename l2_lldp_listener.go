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
	AdapterName    string
	AdapterDesc    string
	AdapterIP      string
	AdapterMAC     string
	RawBytes       []byte
	FrameHex       string
	CaptureBackend string
}

type L2NeighborAdvertisement struct {
	Protocol       string  `json:"protocol"` // "lldp" | "cdp" | "edp" | "fdp" | "mndp"
	ProtocolDetail string  `json:"protocolDetail,omitempty"`
	AdapterName    string  `json:"adapterName"`
	AdapterIP      string  `json:"adapterIp,omitempty"`
	AdapterMAC     string  `json:"adapterMac,omitempty"`
	SwitchName     string  `json:"switchName"`
	SwitchDescr    string  `json:"switchDescr,omitempty"`
	SwitchModel    string  `json:"switchModel,omitempty"`
	VendorName     string  `json:"vendorName,omitempty"`
	HardwareModel  string  `json:"hardwareModel,omitempty"`
	FirmwareRev    string  `json:"firmwareRev,omitempty"`
	SerialNumber   string  `json:"serialNumber,omitempty"`
	AssetID        string  `json:"assetId,omitempty"`
	MedDeviceClass string  `json:"medDeviceClass,omitempty"`
	ChassisID      string  `json:"chassisId,omitempty"`
	PortID         string  `json:"portId"`
	PortDescr      string  `json:"portDescr,omitempty"`
	PortSpeedMbps  int     `json:"portSpeedMbps,omitempty"`
	ManagementIP   string  `json:"managementIp,omitempty"`
	NativeVlanID       int      `json:"nativeVlanId,omitempty"`
	NativeVlanName     string   `json:"nativeVlanName,omitempty"`
	VoiceVlanID        int      `json:"voiceVlanId,omitempty"`
	SystemCapabilities []string `json:"systemCapabilities,omitempty"`
	IsBridgeCapable    bool     `json:"isBridgeCapable,omitempty"`
	IsRouterCapable    bool     `json:"isRouterCapable,omitempty"`
	LinkDuplex         string   `json:"linkDuplex,omitempty"`
	LinkAggregated     bool     `json:"linkAggregated,omitempty"`
	PoePowerWatts      float64  `json:"poePowerWatts,omitempty"`
	PoePowerSource     string   `json:"poePowerSource,omitempty"`
	TTLSeconds         int      `json:"ttlSeconds,omitempty"`
	UptimeSeconds      uint64   `json:"uptimeSeconds,omitempty"`
	SourceMAC          string   `json:"sourceMac,omitempty"`
	CaptureBackend     string   `json:"captureBackend,omitempty"`
	ObservedAtMs       int64    `json:"observedAtMs"`
}

type L2NeighborProbeResponse struct {
	Success           bool                      `json:"success"`
	Status            string                    `json:"status"` // "ok" | "no_frames" | "npcap_required" | "permission_required" | "pktmon_busy" | "unsupported" | "error"
	Neighbors         []L2NeighborAdvertisement `json:"neighbors"`
	PrimaryNeighbor   *L2NeighborAdvertisement  `json:"primaryNeighbor,omitempty"`
	NpcapAvailable    bool                      `json:"npcapAvailable"`
	RawL2Available    bool                      `json:"rawL2Available"`
	MndpAvailable     bool                      `json:"mndpAvailable"`
	ActiveBackend     string                    `json:"activeBackend,omitempty"`
	IsAdmin           bool                      `json:"isAdmin"`
	PktmonAvailable   bool                      `json:"pktmonAvailable"`
	FromCache         bool                      `json:"fromCache,omitempty"`
	CacheAgeMs        int64                     `json:"cacheAgeMs,omitempty"`
	CapturedProtocols []string                  `json:"capturedProtocols,omitempty"`
	DurationMs        int64                     `json:"durationMs"`
	LastProbedAtMs    int64                     `json:"lastProbedAtMs"`
	Hint              string                    `json:"hint,omitempty"`
	Error             string                    `json:"error,omitempty"`
}

const l2NeighborRingCacheTTLMs int64 = 120000

var (
	l2ProbeExecMu     sync.Mutex
	l2ProbeMu         sync.RWMutex
	l2LastProbeResp   *L2NeighborProbeResponse
	l2RingCache       = make(map[string]L2NeighborAdvertisement)
	l2BgMonitorOnce   sync.Once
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

func inferVendorNameFromL2(existing, switchDescr, switchModel, protocol string) string {
	if strings.TrimSpace(existing) != "" {
		return strings.TrimSpace(existing)
	}
	hay := strings.ToLower(switchDescr + " " + switchModel)
	switch {
	case strings.Contains(hay, "cisco") || strings.Contains(hay, "catalyst") || strings.Contains(hay, "nexus") || strings.Contains(hay, "nx-os") || strings.Contains(hay, "cisco ios"):
		return "Cisco"
	case strings.Contains(hay, "aruba") || strings.Contains(hay, "aos-cx") || strings.Contains(hay, "arubaos"):
		return "HPE Aruba"
	case strings.Contains(hay, "procurve") || strings.Contains(hay, "hewlett") || strings.Contains(hay, "hp switch") || strings.Contains(hay, "hpe"):
		return "HPE"
	case strings.Contains(hay, "h3c") || strings.Contains(hay, "comware"):
		return "H3C"
	case strings.Contains(hay, "juniper") || strings.Contains(hay, "junos"):
		return "Juniper Networks"
	case strings.Contains(hay, "extreme") || strings.Contains(hay, "exos") || strings.Contains(hay, "extremexos") || strings.Contains(hay, "voss"):
		return "Extreme Networks"
	case strings.Contains(hay, "arista") || strings.Contains(hay, "eos"):
		return "Arista Networks"
	case strings.Contains(hay, "huawei") || strings.Contains(hay, "versatile routing") || strings.Contains(hay, "vrp"):
		return "Huawei"
	case strings.Contains(hay, "ruijie"):
		return "Ruijie Networks"
	case strings.Contains(hay, "mikrotik") || strings.Contains(hay, "routeros") || strings.Contains(hay, "swos"):
		return "MikroTik"
	case strings.Contains(hay, "ubiquiti") || strings.Contains(hay, "unifi") || strings.Contains(hay, "edgeswitch"):
		return "Ubiquiti"
	case strings.Contains(hay, "fortinet") || strings.Contains(hay, "fortiswitch"):
		return "Fortinet"
	case strings.Contains(hay, "dell") || strings.Contains(hay, "force10") || strings.Contains(hay, "powerconnect"):
		return "Dell Technologies"
	case strings.Contains(hay, "brocade") || strings.Contains(hay, "ruckus") || strings.Contains(hay, "foundry") || strings.Contains(hay, "fastiron"):
		return "Brocade / Ruckus"
	case strings.Contains(hay, "allied telesis") || strings.Contains(hay, "alliedware"):
		return "Allied Telesis"
	case strings.Contains(hay, "tp-link") || strings.Contains(hay, "jetstream") || strings.Contains(hay, "omada"):
		return "TP-Link"
	case strings.Contains(hay, "netgear"):
		return "Netgear"
	case strings.Contains(hay, "d-link") || strings.Contains(hay, "dlink"):
		return "D-Link"
	case strings.Contains(hay, "zyxel"):
		return "Zyxel"
	case strings.Contains(hay, "dasan"):
		return "Dasan Networks"
	case strings.Contains(hay, "ubiquoss"):
		return "Ubiquoss"
	case strings.Contains(hay, "handreamnet") || strings.Contains(hay, "subgate"):
		return "HanDreamnet"
	case strings.Contains(hay, "hirschmann") || strings.Contains(hay, "hios"):
		return "Hirschmann / Belden"
	case strings.Contains(hay, "moxa"):
		return "Moxa"
	case strings.Contains(hay, "ruggedcom"):
		return "Siemens RUGGEDCOM"
	case strings.Contains(hay, "scalance") || strings.Contains(hay, "siemens"):
		return "Siemens (SCALANCE)"
	case strings.Contains(hay, "edgecore") || strings.Contains(hay, "accton"):
		return "Edgecore / Accton"
	case strings.Contains(hay, "planet"):
		return "PLANET Technology"
	case strings.Contains(hay, "fs.com") || strings.Contains(hay, "fsos") || strings.Contains(hay, "picos"):
		return "FS.com"
	case strings.Contains(hay, "engenius"):
		return "EnGenius / Senao"
	case strings.Contains(hay, "westermo") || strings.Contains(hay, "weos"):
		return "Westermo"
	case strings.Contains(hay, "yamaha") || strings.Contains(hay, "swx"):
		return "Yamaha"
	case strings.Contains(hay, "iptime") || strings.Contains(hay, "efm"):
		return "EFM ipTIME"
	case strings.Contains(hay, "piolink") || strings.Contains(hay, "tifront"):
		return "Piolink"
	case strings.Contains(hay, "soltech"):
		return "SOLTECH"
	case strings.Contains(hay, "corecess"):
		return "Corecess"
	case strings.Contains(hay, "netis"):
		return "netis (Netcore)"
	case strings.Contains(hay, "antaira"):
		return "Antaira Technologies"
	case strings.Contains(hay, "cambium") || strings.Contains(hay, "cnmatrix"):
		return "Cambium Networks"
	case strings.Contains(hay, "grandstream") || strings.Contains(hay, "gwn78"):
		return "Grandstream Networks"
	case strings.Contains(hay, "araknis"):
		return "Araknis Networks (Snap One)"
	case strings.Contains(hay, "netonix"):
		return "Netonix"
	case strings.Contains(hay, "alta labs"):
		return "Alta Labs"
	case strings.Contains(hay, "perle"):
		return "Perle Systems"
	case strings.Contains(hay, "garrettcom"):
		return "GarrettCom (Belden)"
	case strings.Contains(hay, "celestica"):
		return "Celestica"
	case strings.Contains(hay, "teltonika") || strings.Contains(hay, "tswos"):
		return "Teltonika Networks"
	case strings.Contains(hay, "lancom"):
		return "LANCOM Systems"
	case strings.Contains(hay, "weidmuller") || strings.Contains(hay, "weidmüller"):
		return "Weidmüller"
	case strings.Contains(hay, "harting") || strings.Contains(hay, "ha-vis"):
		return "HARTING"
	case strings.Contains(hay, "wago"):
		return "WAGO"
	case strings.Contains(hay, "sophos"):
		return "Sophos"
	case strings.Contains(hay, "alaxala"):
		return "ALAXALA Networks"
	case strings.Contains(hay, "apresia"):
		return "APRESIA Systems"
	case strings.Contains(hay, "elecom") || strings.Contains(hay, "ehb-"):
		return "ELECOM"
	case strings.Contains(hay, "vigorswitch") || strings.Contains(hay, "draytek"):
		return "DrayTek"
	case strings.Contains(hay, "bdcom"):
		return "BDCOM"
	case strings.Contains(hay, "raisecom") || strings.Contains(hay, "iscom"):
		return "Raisecom"
	case strings.Contains(hay, "kyland") || strings.Contains(hay, "sicom"):
		return "Kyland Technology"
	case strings.Contains(hay, "ctc union"):
		return "CTC Union"
	case strings.Contains(hay, "ufispace"):
		return "UfiSpace"
	case strings.Contains(hay, "advantech") || strings.Contains(hay, "eki-"):
		return "Advantech"
	case strings.Contains(hay, "trendnet"):
		return "TRENDnet"
	case strings.Contains(hay, "mellanox") || strings.Contains(hay, "cumulus"):
		return "NVIDIA / Mellanox"
	case strings.Contains(hay, "etherwan"):
		return "EtherWAN Systems"
	case strings.Contains(hay, "red lion") || strings.Contains(hay, "n-tron"):
		return "Red Lion (N-Tron)"
	case strings.Contains(hay, "korenix") || strings.Contains(hay, "jetnet"):
		return "Korenix Technology"
	case strings.Contains(hay, "qnap") || strings.Contains(hay, "qsw"):
		return "QNAP Systems"
	case strings.Contains(hay, "eltex"):
		return "Eltex"
	case strings.Contains(hay, "tenda"):
		return "Tenda"
	case strings.Contains(hay, "zte") || strings.Contains(hay, "zxr10"):
		return "ZTE"
	}

	switch protocol {
	case "cdp":
		return "Cisco"
	case "edp":
		return "Extreme Networks"
	case "fdp":
		return "Brocade / Foundry"
	case "mndp":
		return "MikroTik"
	}
	return ""
}

func mapIeee8023MauSpeedMbps(mauType uint16) int {
	switch mauType {
	case 10, 11: // 10BASE-T
		return 10
	case 15, 16, 17, 18, 19, 20: // 100BASE-TX/FX
		return 100
	case 21, 22, 23, 24, 25, 26, 29, 30: // 1000BASE-X/T
		return 1000
	case 31, 32, 33, 34, 35, 36, 37, 38, 39, 40: // 10GBASE-*
		return 10000
	case 46: // 2.5GBASE-T (RFC 7326 / IEEE 802.3bz)
		return 2500
	case 47: // 5GBASE-T
		return 5000
	default:
		return 0
	}
}

func mapLldpMedDeviceClass(classCode byte) string {
	switch classCode {
	case 1:
		return "Endpoint Class I"
	case 2:
		return "Endpoint Class II"
	case 3:
		return "Endpoint Class III"
	case 4:
		return "Network Connectivity"
	default:
		return ""
	}
}

func decodeLldpSystemCapabilities(enabled uint16) []string {
	var caps []string
	if (enabled & 0x0002) != 0 {
		caps = append(caps, "repeater")
	}
	if (enabled & 0x0004) != 0 {
		caps = append(caps, "bridge")
	}
	if (enabled & 0x0008) != 0 {
		caps = append(caps, "wlan_ap")
	}
	if (enabled & 0x0010) != 0 {
		caps = append(caps, "router")
	}
	if (enabled & 0x0020) != 0 {
		caps = append(caps, "telephone")
	}
	if (enabled & 0x0040) != 0 {
		caps = append(caps, "docsis")
	}
	if (enabled & 0x0080) != 0 {
		caps = append(caps, "station")
	}
	return caps
}

func decodeCdpCapabilities(mask uint32) []string {
	var caps []string
	if (mask & 0x01) != 0 {
		caps = append(caps, "router")
	}
	if (mask & 0x02) != 0 || (mask & 0x08) != 0 {
		caps = append(caps, "bridge")
	}
	if (mask & 0x10) != 0 {
		caps = append(caps, "station")
	}
	if (mask & 0x40) != 0 {
		caps = append(caps, "repeater")
	}
	if (mask & 0x80) != 0 {
		caps = append(caps, "telephone")
	}
	return caps
}

func inferIeee8023MauDuplex(mauType uint16) string {
	switch mauType {
	case 10, 15, 17, 19, 21, 23, 25, 29: // Half-duplex MAU types
		return "half"
	case 11, 16, 18, 20, 22, 24, 26, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 46, 47:
		return "full"
	default:
		return ""
	}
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

	// 1. IEEE 802.1AB LLDP (+ TIA-1057 LLDP-MED) (EtherType 0x88CC)
	if ethTypeOrLen == 0x88CC {
		adv, ok := parseLLDPPayload(payload)
		if !ok {
			return nil, false
		}
		adv.Protocol = "lldp"
		if adv.ProtocolDetail == "" {
			adv.ProtocolDetail = "LLDP"
		}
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
		adv.VendorName = inferVendorNameFromL2(adv.VendorName, adv.SwitchDescr, adv.HardwareModel+" "+adv.SwitchModel, adv.Protocol)
		adv.ObservedAtMs = time.Now().UnixMilli()
		return adv, true
	}

	// 2. IEEE 802.2 LLC/SNAP encapsulated frames (CDP, EDP, FDP)
	if ethTypeOrLen <= 1500 && len(payload) >= 12 &&
		payload[0] == 0xAA && payload[1] == 0xAA && payload[2] == 0x03 {

		// Cisco Discovery Protocol (CDP): dst 01:00:0C:CC:CC:CC + OUI 00:00:0C + PID 20:00
		isCdpDst := dstMAC[0] == 0x01 && dstMAC[1] == 0x00 && dstMAC[2] == 0x0C &&
			dstMAC[3] == 0xCC && dstMAC[4] == 0xCC && dstMAC[5] == 0xCC
		if isCdpDst && payload[3] == 0x00 && payload[4] == 0x00 && payload[5] == 0x0C &&
			payload[6] == 0x20 && payload[7] == 0x00 {
			adv, ok := parseCDPPayload(payload[8:])
			if !ok {
				return nil, false
			}
			adv.Protocol = "cdp"
			adv.ProtocolDetail = "CDP"
			adv.AdapterName = adapterName
			adv.AdapterIP = adapterIP
			adv.AdapterMAC = adapterMAC
			adv.SourceMAC = srcMAC
			adv.ChassisID = srcMAC
			if adv.SwitchName == "" {
				adv.SwitchName = srcMAC
			}
			adv.VendorName = inferVendorNameFromL2(adv.VendorName, adv.SwitchDescr, adv.HardwareModel+" "+adv.SwitchModel, adv.Protocol)
			adv.ObservedAtMs = time.Now().UnixMilli()
			return adv, true
		}

		// Extreme Discovery Protocol (EDP): dst 00:E0:2B:00:00:00 + OUI 00:E0:2B + PID 00:BB
		isEdpDst := dstMAC[0] == 0x00 && dstMAC[1] == 0xE0 && dstMAC[2] == 0x2B &&
			dstMAC[3] == 0x00 && dstMAC[4] == 0x00 && dstMAC[5] == 0x00
		if isEdpDst && payload[3] == 0x00 && payload[4] == 0xE0 && payload[5] == 0x2B &&
			payload[6] == 0x00 && payload[7] == 0xBB {
			adv, ok := parseEDPPayload(payload[8:])
			if !ok {
				return nil, false
			}
			adv.Protocol = "edp"
			adv.ProtocolDetail = "EDP"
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
			adv.VendorName = inferVendorNameFromL2(adv.VendorName, adv.SwitchDescr, adv.HardwareModel+" "+adv.SwitchModel, adv.Protocol)
			adv.ObservedAtMs = time.Now().UnixMilli()
			return adv, true
		}

		// Foundry / Brocade Discovery Protocol (FDP): dst 01:E0:52:CC:CC:CC + OUI 00:E0:52 + PID 20:00
		isFdpDst := dstMAC[0] == 0x01 && dstMAC[1] == 0xE0 && dstMAC[2] == 0x52 &&
			dstMAC[3] == 0xCC && dstMAC[4] == 0xCC && dstMAC[5] == 0xCC
		if isFdpDst && payload[3] == 0x00 && payload[4] == 0xE0 && payload[5] == 0x52 &&
			payload[6] == 0x20 && payload[7] == 0x00 {
			adv, ok := parseCDPPayload(payload[8:])
			if !ok {
				return nil, false
			}
			adv.Protocol = "fdp"
			adv.ProtocolDetail = "FDP"
			adv.AdapterName = adapterName
			adv.AdapterIP = adapterIP
			adv.AdapterMAC = adapterMAC
			adv.SourceMAC = srcMAC
			adv.ChassisID = srcMAC
			if adv.SwitchName == "" {
				adv.SwitchName = srcMAC
			}
			adv.VendorName = inferVendorNameFromL2(adv.VendorName, adv.SwitchDescr, adv.HardwareModel+" "+adv.SwitchModel, adv.Protocol)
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
				if adv.SwitchModel == "" {
					if len(sd) > 96 {
						adv.SwitchModel = strings.TrimSpace(sd[:96])
					} else {
						adv.SwitchModel = sd
					}
				}
			}
		case 7: // System Capabilities (2B supported, 2B enabled)
			if len(val) >= 4 {
				enabled := binary.BigEndian.Uint16(val[2:4])
				caps := decodeLldpSystemCapabilities(enabled)
				if len(caps) > 0 {
					adv.SystemCapabilities = caps
				}
				if (enabled & 0x0004) != 0 {
					adv.IsBridgeCapable = true
				}
				if (enabled & 0x0010) != 0 {
					adv.IsRouterCapable = true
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
			if len(val) < 4 {
				continue
			}
			// IEEE 802.1 OUI = 00-80-C2
			if val[0] == 0x00 && val[1] == 0x80 && val[2] == 0xC2 {
				subType := val[3]
				if subType == 0x01 && len(val) >= 6 { // Port VLAN ID (PVID)
					pvid := int(binary.BigEndian.Uint16(val[4:6]))
					if pvid > 0 && pvid < 4096 {
						adv.NativeVlanID = pvid
					}
				} else if subType == 0x03 && len(val) >= 7 { // VLAN Name (2B VID + 1B len + name)
					vid := int(binary.BigEndian.Uint16(val[4:6]))
					nameLen := int(val[6])
					if nameLen > 0 && 7+nameLen <= len(val) {
						if vname := sanitizeL2PrintableString(val[7 : 7+nameLen]); vname != "" {
							if adv.NativeVlanName == "" || (adv.NativeVlanID > 0 && vid == adv.NativeVlanID) {
								adv.NativeVlanName = vname
							}
						}
					}
				}
			} else if val[0] == 0x00 && val[1] == 0x12 && val[2] == 0x0F { // IEEE 802.3
				subType := val[3]
				if subType == 0x01 && len(val) >= 9 { // MAC/PHY Configuration/Status
					mau := binary.BigEndian.Uint16(val[7:9])
					if spd := mapIeee8023MauSpeedMbps(mau); spd > 0 {
						adv.PortSpeedMbps = spd
					}
					if adv.LinkDuplex == "" {
						if duplex := inferIeee8023MauDuplex(mau); duplex != "" {
							adv.LinkDuplex = duplex
						}
					}
				} else if subType == 0x03 && len(val) >= 5 { // Link Aggregation
					if (val[4] & 0x02) != 0 { // Aggregation status = enabled
						adv.LinkAggregated = true
					}
				}
			} else if val[0] == 0x00 && val[1] == 0x12 && val[2] == 0xBB { // TIA-1057 LLDP-MED
				adv.ProtocolDetail = "LLDP-MED"
				subType := val[3]
				body := val[4:]
				switch subType {
				case 1: // LLDP-MED Capabilities
					if len(body) >= 3 {
						if cls := mapLldpMedDeviceClass(body[2]); cls != "" {
							adv.MedDeviceClass = cls
						}
					}
				case 2: // Network Policy
					if len(body) >= 4 {
						appType := body[0]
						word := (uint32(body[1]) << 16) | (uint32(body[2]) << 8) | uint32(body[3])
						unknownFlag := (word >> 23) & 0x01
						vlanID := int((word >> 9) & 0x0FFF)
						if unknownFlag == 0 && vlanID > 0 && vlanID < 4096 && appType == 1 {
							adv.VoiceVlanID = vlanID
						}
					}
				case 4: // Extended Power-via-MDI
					if len(body) >= 3 {
						pwrType := (body[0] >> 6) & 0x03
						pwrSrc := (body[0] >> 4) & 0x03
						tenthsWatts := int(binary.BigEndian.Uint16(body[1:3]))
						if tenthsWatts > 0 && tenthsWatts <= 1023 {
							adv.PoePowerWatts = float64(tenthsWatts) / 10.0
						}
						switch pwrType {
						case 0:
							if pwrSrc == 2 {
								adv.PoePowerSource = "PSE Backup"
							} else {
								adv.PoePowerSource = "PSE Primary"
							}
						case 1:
							adv.PoePowerSource = "PD"
						}
					}
				case 5: // Hardware Revision
					if s := sanitizeL2PrintableString(body); s != "" && adv.HardwareModel == "" {
						adv.HardwareModel = s
					}
				case 6: // Firmware Revision
					if s := sanitizeL2PrintableString(body); s != "" {
						adv.FirmwareRev = s
					}
				case 7: // Software Revision
					if s := sanitizeL2PrintableString(body); s != "" && adv.FirmwareRev == "" {
						adv.FirmwareRev = s
					}
				case 8: // Serial Number
					if s := sanitizeL2PrintableString(body); s != "" {
						adv.SerialNumber = s
					}
				case 9: // Manufacturer Name
					if s := sanitizeL2PrintableString(body); s != "" {
						adv.VendorName = s
					}
				case 10: // Model Name
					if s := sanitizeL2PrintableString(body); s != "" {
						adv.HardwareModel = s
						adv.SwitchModel = s
					}
				case 11: // Asset ID
					if s := sanitizeL2PrintableString(body); s != "" {
						adv.AssetID = s
					}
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
	// CDP/FDP header: Version (1B), TTL (1B), Checksum (2B)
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
		case 0x0004: // Capabilities (4-byte bitmask)
			if len(val) >= 4 {
				capMask := binary.BigEndian.Uint32(val[:4])
				caps := decodeCdpCapabilities(capMask)
				if len(caps) > 0 {
					adv.SystemCapabilities = caps
				}
				if (capMask & 0x0A) != 0 { // Trans-Bridge (0x02) or Switch (0x08)
					adv.IsBridgeCapable = true
				}
				if (capMask & 0x01) != 0 { // Router (0x01)
					adv.IsRouterCapable = true
				}
			}
		case 0x0005: // Software Version
			if sd := sanitizeL2PrintableString(val); sd != "" {
				adv.SwitchDescr = sd
				adv.FirmwareRev = extractCdpFirmwareVersion(sd)
			}
		case 0x0006: // Platform
			if plat := sanitizeL2PrintableString(val); plat != "" {
				adv.SwitchModel = plat
				adv.HardwareModel = plat
			}
		case 0x000A: // Native VLAN ID
			if len(val) >= 2 {
				vlan := int(binary.BigEndian.Uint16(val[:2]))
				if vlan > 0 && vlan < 4096 {
					adv.NativeVlanID = vlan
				}
			}
		case 0x000B: // Duplex (1 byte: 0=half, 1=full)
			if len(val) >= 1 {
				if val[0] == 1 {
					adv.LinkDuplex = "full"
				} else if val[0] == 0 {
					adv.LinkDuplex = "half"
				}
			}
		case 0x0010: // Power Consumption (mW)
			if len(val) >= 2 {
				mw := int(binary.BigEndian.Uint16(val[:2]))
				if mw > 0 && mw <= 100000 {
					adv.PoePowerWatts = float64(mw) / 1000.0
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

func extractCdpFirmwareVersion(sd string) string {
	trimmed := strings.TrimSpace(sd)
	if trimmed == "" {
		return ""
	}
	lower := strings.ToLower(trimmed)
	if idx := strings.Index(lower, "version "); idx >= 0 {
		rest := strings.TrimSpace(trimmed[idx+len("version "):])
		if sep := strings.IndexAny(rest, ",;\r\n"); sep >= 0 {
			rest = strings.TrimSpace(rest[:sep])
		}
		if rest != "" {
			if len(rest) > 96 {
				return rest[:96]
			}
			return rest
		}
	}
	if len(trimmed) > 96 {
		return strings.TrimSpace(trimmed[:96])
	}
	return trimmed
}

func parseEDPPayload(payload []byte) (*L2NeighborAdvertisement, bool) {
	// EDP base header: version(1), reserved(1), checksum(2), seq(2), idType(2), idMAC(6) = 14 bytes
	if len(payload) < 18 {
		return nil, false
	}
	adv := &L2NeighborAdvertisement{
		VendorName: "Extreme Networks",
		ChassisID:  formatL2MAC(payload[8:14]),
	}
	pos := 14

	for pos+4 <= len(payload) {
		if payload[pos] != 0x99 {
			break
		}
		tlvType := payload[pos+1]
		tlvLen := int(binary.BigEndian.Uint16(payload[pos+2 : pos+4]))
		if tlvType == 0x00 {
			break
		}
		if tlvLen < 4 || pos+tlvLen > len(payload) {
			break
		}
		val := payload[pos+4 : pos+tlvLen]
		pos += tlvLen

		switch tlvType {
		case 0x01: // Display / System Name
			if name := sanitizeL2PrintableString(val); name != "" {
				adv.SwitchName = name
			}
		case 0x02: // Info (Slot, Port, VC, SW version)
			if len(val) >= 4 {
				slotRaw := binary.BigEndian.Uint16(val[0:2])
				portRaw := binary.BigEndian.Uint16(val[2:4])
				if slotRaw == 0xFFFF {
					adv.PortID = fmt.Sprintf("Port %d", portRaw+1)
				} else {
					adv.PortID = fmt.Sprintf("%d:%d", slotRaw+1, portRaw+1)
				}
			}
			if len(val) >= 16 {
				maj, min, maint, build := val[12], val[13], val[14], val[15]
				if maj > 0 || min > 0 {
					adv.FirmwareRev = fmt.Sprintf("ExtremeXOS %d.%d.%d.%d", maj, min, maint, build)
					adv.SwitchDescr = adv.FirmwareRev
					if adv.HardwareModel == "" {
						adv.HardwareModel = "Extreme Summit / EXOS Switch"
						adv.SwitchModel = adv.HardwareModel
					}
				}
			}
		case 0x05: // VLAN info (Flags 2B, VlanID 2B, ... optional name)
			if len(val) >= 4 {
				vid := int(binary.BigEndian.Uint16(val[2:4]))
				if vid > 0 && vid < 4096 && adv.NativeVlanID == 0 {
					adv.NativeVlanID = vid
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

func parseMNDPPayload(payload []byte, remoteIP string) (*L2NeighborAdvertisement, bool) {
	// MNDP UDP payload starts with 4-byte header (2B type/ttl + 2B seqNo) followed by TLVs (2B Type + 2B Len + Val)
	if len(payload) < 8 {
		return nil, false
	}
	adv := &L2NeighborAdvertisement{
		Protocol:       "mndp",
		ProtocolDetail: "MNDP",
		VendorName:     "MikroTik",
		TTLSeconds:     180,
	}
	pos := 4
	parsedAny := false

	for pos+4 <= len(payload) {
		tlvType := binary.BigEndian.Uint16(payload[pos : pos+2])
		tlvLen := int(binary.BigEndian.Uint16(payload[pos+2 : pos+4]))
		pos += 4
		if tlvLen < 0 || pos+tlvLen > len(payload) {
			break
		}
		val := payload[pos : pos+tlvLen]
		pos += tlvLen

		switch tlvType {
		case 0x0001: // MAC Address
			if len(val) >= 6 {
				mac := formatL2MAC(val[:6])
				adv.SourceMAC = mac
				adv.ChassisID = mac
				parsedAny = true
			}
		case 0x0005: // Identity
			if s := sanitizeL2PrintableString(val); s != "" {
				adv.SwitchName = s
				parsedAny = true
			}
		case 0x0007: // RouterOS Version
			if s := sanitizeL2PrintableString(val); s != "" {
				adv.FirmwareRev = s
				parsedAny = true
			}
		case 0x0008: // Platform
			if s := sanitizeL2PrintableString(val); s != "" {
				adv.SwitchDescr = s
				if strings.TrimSpace(s) != "" && !strings.EqualFold(s, "MikroTik") {
					adv.VendorName = "MikroTik"
				}
				parsedAny = true
			}
		case 0x000A: // Uptime (seconds)
			if len(val) >= 4 {
				const maxReasonableUptimeSec = uint64(10 * 365 * 24 * 60 * 60)
				// RouterOS emits 4-byte uptime in little-endian on x86/ARM/CHR and big-endian on legacy PPC/MIPS-BE
				upLE := uint64(binary.LittleEndian.Uint32(val[:4]))
				upBE := uint64(binary.BigEndian.Uint32(val[:4]))
				switch {
				case upLE > 0 && upLE <= maxReasonableUptimeSec:
					adv.UptimeSeconds = upLE
				case upBE > 0 && upBE <= maxReasonableUptimeSec:
					adv.UptimeSeconds = upBE
				case upLE > 0 && (upBE == 0 || upLE < upBE):
					adv.UptimeSeconds = upLE
				default:
					adv.UptimeSeconds = upBE
				}
			}
		case 0x000C: // Board Name
			if s := sanitizeL2PrintableString(val); s != "" {
				adv.HardwareModel = s
				adv.SwitchModel = s
				parsedAny = true
			}
		case 0x0010: // Interface Name
			if s := sanitizeL2PrintableString(val); s != "" {
				adv.PortID = s
				parsedAny = true
			}
		case 0x0011: // IPv4 Address
			if len(val) >= 4 {
				ip := net.IP(val[:4]).String()
				if ip != "" && ip != "0.0.0.0" {
					adv.ManagementIP = ip
					parsedAny = true
				}
			}
		}
	}

	if !parsedAny {
		return nil, false
	}
	if adv.ManagementIP == "" && net.ParseIP(remoteIP) != nil {
		adv.ManagementIP = remoteIP
	}
	if adv.SwitchName == "" {
		adv.SwitchName = firstNonEmpty(adv.ManagementIP, adv.ChassisID, "MikroTik")
	}
	if adv.PortID == "" {
		adv.PortID = "Unknown Port"
	}
	if adv.SwitchDescr == "" && adv.FirmwareRev != "" {
		adv.SwitchDescr = "RouterOS " + adv.FirmwareRev
	}
	adv.CaptureBackend = "mndp_udp"
	adv.ObservedAtMs = time.Now().UnixMilli()
	return adv, true
}

func resolveInterfaceForMndpSource(remoteIP string, ifaces []InterfaceInfo, defaultIP string) (string, string, string) {
	parsedRemote := net.ParseIP(strings.TrimSpace(remoteIP)).To4()
	if parsedRemote != nil {
		for _, inf := range ifaces {
			if inf.Type == "loopback" || inf.IP == "" {
				continue
			}
			infIP := net.ParseIP(inf.IP).To4()
			if infIP == nil {
				continue
			}
			if inf.CIDR != "" {
				if _, ipNet, cErr := net.ParseCIDR(strings.TrimSpace(inf.CIDR)); cErr == nil && ipNet != nil {
					if ipNet.Contains(parsedRemote) {
						return inf.Name, inf.IP, strings.ToUpper(inf.MAC)
					}
				}
			}
			if infIP[0] == parsedRemote[0] && infIP[1] == parsedRemote[1] && infIP[2] == parsedRemote[2] {
				return inf.Name, inf.IP, strings.ToUpper(inf.MAC)
			}
		}
	}
	if defaultIP != "" {
		return resolveInterfaceMetaByIPOrName(defaultIP, "", ifaces)
	}
	return "Local NIC", "", ""
}

func captureMndpNeighbors(durationMs int, activeProbe bool, adapterHint string, ifaces []InterfaceInfo, defaultIP string) ([]L2NeighborAdvertisement, bool) {
	// Bind UDP :5678 passively if available; fall back to ephemeral UDP socket when activeProbe is enabled
	boundPassive := true
	conn, err := net.ListenPacket("udp4", ":5678")
	if err != nil {
		boundPassive = false
		if !activeProbe {
			return nil, false
		}
		conn, err = net.ListenPacket("udp4", ":0")
		if err != nil {
			return nil, false
		}
	}
	defer conn.Close()

	if activeProbe {
		query := []byte{0x00, 0x00, 0x00, 0x00}
		if bcastAddr, err := net.ResolveUDPAddr("udp4", "255.255.255.255:5678"); err == nil {
			_, _ = conn.WriteTo(query, bcastAddr)
		}
		for _, inf := range ifaces {
			if inf.Type == "loopback" || inf.Status != "up" || inf.IP == "" {
				continue
			}
			if adapterHint != "" && !strings.EqualFold(inf.Name, adapterHint) && inf.IP != adapterHint {
				continue
			}
			ip4 := net.ParseIP(inf.IP).To4()
			if ip4 != nil && inf.CIDR != "" {
				if _, ipNet, cErr := net.ParseCIDR(strings.TrimSpace(inf.CIDR)); cErr == nil && ipNet != nil && len(ipNet.Mask) == 4 {
					ones, bits := ipNet.Mask.Size()
					if bits == 32 && ones > 0 && ones < 31 {
						var bcast [4]byte
						for i := 0; i < 4; i++ {
							bcast[i] = ip4[i] | ^ipNet.Mask[i]
						}
						dst := &net.UDPAddr{IP: net.IPv4(bcast[0], bcast[1], bcast[2], bcast[3]), Port: 5678}
						_, _ = conn.WriteTo(query, dst)
					}
				}
			}
		}
	}

	windowMs := durationMs
	if windowMs > 2800 {
		windowMs = 2800
	}
	if windowMs < 800 {
		windowMs = 800
	}
	deadline := time.Now().Add(time.Duration(windowMs) * time.Millisecond)
	_ = conn.SetReadDeadline(deadline)

	buf := make([]byte, 2048)
	dedup := make(map[string]L2NeighborAdvertisement)
	firstHitAt := time.Time{}

	for time.Now().Before(deadline) {
		readDeadline := deadline
		if !firstHitAt.IsZero() {
			early := firstHitAt.Add(650 * time.Millisecond)
			if early.Before(readDeadline) {
				readDeadline = early
			}
		}
		_ = conn.SetReadDeadline(readDeadline)
		n, addr, rErr := conn.ReadFrom(buf)
		if rErr != nil {
			break
		}
		if n < 8 {
			continue
		}
		remoteIP := ""
		if uAddr, ok := addr.(*net.UDPAddr); ok && uAddr.IP != nil {
			remoteIP = uAddr.IP.String()
		}
		adv, ok := parseMNDPPayload(buf[:n], remoteIP)
		if !ok || adv == nil {
			continue
		}
		aName, aIP, aMAC := resolveInterfaceForMndpSource(firstNonEmpty(remoteIP, adv.ManagementIP), ifaces, defaultIP)
		if adapterHint != "" && aName != "" && !strings.EqualFold(aName, adapterHint) && aIP != adapterHint {
			continue
		}
		adv.AdapterName = aName
		adv.AdapterIP = aIP
		adv.AdapterMAC = aMAC
		key := fmt.Sprintf("mndp|%s|%s|%s|%s", adv.AdapterName, adv.SwitchName, adv.PortID, adv.SourceMAC)
		dedup[key] = *adv
		if firstHitAt.IsZero() {
			firstHitAt = time.Now()
		}
	}

	out := make([]L2NeighborAdvertisement, 0, len(dedup))
	for _, item := range dedup {
		out = append(out, item)
	}
	return out, boundPassive || len(out) > 0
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

func l2ProtocolPriority(proto string) int {
	switch proto {
	case "lldp":
		return 1
	case "cdp":
		return 2
	case "edp":
		return 3
	case "fdp":
		return 4
	case "mndp":
		return 5
	default:
		return 9
	}
}

func l2NeighborKey(adv L2NeighborAdvertisement) string {
	return fmt.Sprintf("%s|%s|%s|%s|%s", adv.Protocol, adv.AdapterName, adv.SwitchName, adv.PortID, adv.SourceMAC)
}

func mergeL2NeighborsIntoRingCache(observed []L2NeighborAdvertisement, nowMs int64) ([]L2NeighborAdvertisement, bool) {
	l2ProbeMu.Lock()
	defer l2ProbeMu.Unlock()

	for k, existing := range l2RingCache {
		if existing.ObservedAtMs > 0 && nowMs-existing.ObservedAtMs > l2NeighborRingCacheTTLMs {
			delete(l2RingCache, k)
		}
	}

	observedKeys := make(map[string]bool, len(observed))
	for _, adv := range observed {
		if adv.ObservedAtMs == 0 {
			adv.ObservedAtMs = nowMs
		}
		k := l2NeighborKey(adv)
		observedKeys[k] = true
		l2RingCache[k] = adv
	}

	merged := make([]L2NeighborAdvertisement, 0, len(l2RingCache))
	usedCached := false
	for k, adv := range l2RingCache {
		merged = append(merged, adv)
		if !observedKeys[k] {
			usedCached = true
		}
	}
	return merged, usedCached
}

func resetL2NeighborRingCache() {
	l2ProbeMu.Lock()
	defer l2ProbeMu.Unlock()
	l2RingCache = make(map[string]L2NeighborAdvertisement)
}

func snapshotL2RingCache(nowMs int64) []L2NeighborAdvertisement {
	l2ProbeMu.Lock()
	defer l2ProbeMu.Unlock()
	out := make([]L2NeighborAdvertisement, 0, len(l2RingCache))
	for k, existing := range l2RingCache {
		if existing.ObservedAtMs > 0 && nowMs-existing.ObservedAtMs > l2NeighborRingCacheTTLMs {
			delete(l2RingCache, k)
			continue
		}
		out = append(out, existing)
	}
	sort.Slice(out, func(i, j int) bool {
		ri := l2ProtocolPriority(out[i].Protocol)
		rj := l2ProtocolPriority(out[j].Protocol)
		if ri != rj {
			return ri < rj
		}
		return out[i].ObservedAtMs > out[j].ObservedAtMs
	})
	return out
}

func runL2NeighborsProbe(durationMs int, adapterHint string, activeMndp bool) L2NeighborProbeResponse {
	l2ProbeExecMu.Lock()
	defer l2ProbeExecMu.Unlock()

	startedAt := time.Now()
	if durationMs <= 0 {
		durationMs = 4500
	}
	if durationMs < 1500 {
		durationMs = 1500
	}
	if durationMs > 35000 {
		durationMs = 35000
	}

	ifaces := getAllInterfaces()
	defaultIP, _ := getLocalIP()
	modSt := getNativeModulesStatus()

	var (
		rawFrames     []rawL2CaptureFrame
		captureStatus string
		npcapReady    bool
		captureErr    string
		mndpNeighbors []L2NeighborAdvertisement
		mndpReady     bool
		wg            sync.WaitGroup
	)

	wg.Add(2)
	go func() {
		defer wg.Done()
		rawFrames, captureStatus, npcapReady, captureErr = capturePlatformL2NeighborFrames(durationMs, adapterHint)
	}()
	go func() {
		defer wg.Done()
		mndpNeighbors, mndpReady = captureMndpNeighbors(durationMs, activeMndp, adapterHint, ifaces, defaultIP)
	}()
	wg.Wait()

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
		if rf.CaptureBackend != "" {
			adv.CaptureBackend = rf.CaptureBackend
		} else if npcapReady {
			adv.CaptureBackend = "npcap_raw"
		}
		key := l2NeighborKey(*adv)
		dedup[key] = *adv
	}

	for _, mndp := range mndpNeighbors {
		if mndp.CaptureBackend == "" {
			mndp.CaptureBackend = "mndp_udp"
		}
		key := l2NeighborKey(mndp)
		if _, exists := dedup[key]; !exists {
			dedup[key] = mndp
		}
	}

	nowMs := time.Now().UnixMilli()
	freshObserved := make([]L2NeighborAdvertisement, 0, len(dedup))
	for _, adv := range dedup {
		freshObserved = append(freshObserved, adv)
	}

	// Retain fresh 120s-TTL ring-buffered switch neighbors across beacon cycles
	neighbors, usedRingCache := mergeL2NeighborsIntoRingCache(freshObserved, nowMs)
	if strings.TrimSpace(adapterHint) != "" {
		filtered := neighbors[:0]
		for _, nb := range neighbors {
			if strings.EqualFold(nb.AdapterName, adapterHint) || nb.AdapterIP == adapterHint {
				filtered = append(filtered, nb)
			}
		}
		neighbors = filtered
	}

	protoSet := make(map[string]bool)
	for _, adv := range neighbors {
		protoSet[firstNonEmpty(adv.ProtocolDetail, strings.ToUpper(adv.Protocol))] = true
	}
	sort.Slice(neighbors, func(i, j int) bool {
		if neighbors[i].AdapterName != neighbors[j].AdapterName {
			return neighbors[i].AdapterName < neighbors[j].AdapterName
		}
		pi, pj := l2ProtocolPriority(neighbors[i].Protocol), l2ProtocolPriority(neighbors[j].Protocol)
		if pi != pj {
			return pi < pj
		}
		return neighbors[i].PortID < neighbors[j].PortID
	})

	capturedProtocols := make([]string, 0, len(protoSet))
	for p := range protoSet {
		capturedProtocols = append(capturedProtocols, p)
	}
	sort.Strings(capturedProtocols)

	var primary *L2NeighborAdvertisement
	if len(neighbors) > 0 {
		bestIdx := 0
		for i, nb := range neighbors {
			cur := neighbors[bestIdx]
			nbDefault := defaultIP != "" && nb.AdapterIP == defaultIP
			curDefault := defaultIP != "" && cur.AdapterIP == defaultIP
			if nbDefault != curDefault {
				if nbDefault {
					bestIdx = i
				}
				continue
			}
			if l2ProtocolPriority(nb.Protocol) < l2ProtocolPriority(cur.Protocol) {
				bestIdx = i
			}
		}
		copied := neighbors[bestIdx]
		primary = &copied
	}

	rawL2Available := npcapReady || modSt.L2CaptureReady || (captureStatus != "npcap_required" && captureStatus != "permission_required" && captureStatus != "unsupported")
	activeBackend := modSt.ActiveCaptureBackend
	if activeBackend == "" {
		if npcapReady {
			activeBackend = "npcap"
		} else {
			activeBackend = "driverless_limited"
		}
	}
	if primary != nil && primary.CaptureBackend == "builtin_pktmon" && activeBackend != "npcap" {
		activeBackend = "builtin_pktmon"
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
		hint = "L2 LLDP/CDP/EDP 프레임 수신은 Npcap 또는 Windows 내장 PktMon(관리자 권한)이 필요하며, MikroTik MNDP(UDP 5678)·SNMP 탐색은 병행 실행됩니다."
	case "permission_required":
		if modSt.PktmonAvailable {
			hint = "Npcap 미설치 PC에서도 관리자 권한으로 재실행하면 Windows 내장 PktMon L2 캡처가 즉시 활성화됩니다."
		} else {
			hint = "Raw L2(LLDP/CDP/EDP) 캡처에는 관리자 또는 CAP_NET_RAW 권한이 필요합니다. (MNDP UDP 5678 탐색은 무권한 지원)"
		}
	case "pktmon_busy":
		hint = "시스템에서 다른 PktMon 캡처 세션이 실행 중이라 내장 L2 캡처를 일시 대기했습니다. 잠시 후 다시 시도하거나 Npcap을 사용하세요."
	case "no_frames":
		hint = "대기 시간 동안 스위치에서 송출된 LLDP/LLDP-MED/CDP/EDP/FDP/MNDP 프레임이 수신되지 않았습니다. 30초 집중 청취를 실행하거나 비관리형(더미) 허브·LLDP 비활성화 여부를 확인하세요."
	case "unsupported":
		hint = "현재 OS에서 Raw L2 캡처가 제한되지만 MNDP(UDP 5678) 및 SNMP FDB 매핑은 사용할 수 있습니다."
	}

	resp := L2NeighborProbeResponse{
		Success:           status == "ok" || status == "no_frames",
		Status:            status,
		Neighbors:         neighbors,
		PrimaryNeighbor:   primary,
		NpcapAvailable:    npcapReady,
		RawL2Available:    rawL2Available,
		MndpAvailable:     mndpReady,
		ActiveBackend:     activeBackend,
		IsAdmin:           modSt.IsAdmin,
		PktmonAvailable:   modSt.PktmonAvailable,
		FromCache:         usedRingCache && len(freshObserved) == 0 && len(neighbors) > 0,
		CapturedProtocols: capturedProtocols,
		DurationMs:        time.Since(startedAt).Milliseconds(),
		LastProbedAtMs:    nowMs,
		Hint:              hint,
		Error:             captureErr,
	}

	updateL2LastProbeCache(resp, adapterHint)

	return resp
}

func startBackgroundL2Monitor(stopCh <-chan struct{}) {
	l2BgMonitorOnce.Do(func() {
		go func() {
			initialTimer := time.NewTimer(2500 * time.Millisecond)
			select {
			case <-stopCh:
				initialTimer.Stop()
				return
			case <-initialTimer.C:
			}

			buildLinkSignature := func() string {
				defIP, _ := getLocalIP()
				ifaces := getAllInterfaces()
				var parts []string
				parts = append(parts, defIP)
				for _, inf := range ifaces {
					if inf.Type == "physical" && inf.Status == "up" && inf.IP != "" {
						parts = append(parts, inf.Name+"="+inf.IP+"@"+inf.MAC)
					}
				}
				sort.Strings(parts[1:])
				return strings.Join(parts, "|")
			}

			lastSig := buildLinkSignature()
			runL2NeighborsProbe(5500, "", true)

			lastProbeAt := time.Now()
			ticker := time.NewTicker(5 * time.Second)
			defer ticker.Stop()

			for {
				select {
				case <-stopCh:
					return
				case <-ticker.C:
					curSig := buildLinkSignature()
					sigChanged := curSig != lastSig
					if sigChanged {
						lastSig = curSig
						resetL2NeighborRingCache()
					}
					if sigChanged || time.Since(lastProbeAt) >= 32*time.Second {
						modSt := getNativeModulesStatus()
						dur := 2500
						if modSt.L2CaptureReady {
							dur = 5200
						}
						runL2NeighborsProbe(dur, "", sigChanged)
						lastProbeAt = time.Now()
					}
				}
			}
		}()
	})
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
	if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusNoContent) {
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")

	if r.Method == http.MethodGet {
		forceLive := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("live")), "1") ||
			strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("live")), "true")
		if !forceLive {
			l2ProbeMu.RLock()
			cached := l2LastProbeResp
			l2ProbeMu.RUnlock()
			if cached != nil {
				copied := *cached
				nowMs := time.Now().UnixMilli()
				if copied.LastProbedAtMs > 0 && nowMs >= copied.LastProbedAtMs {
					copied.CacheAgeMs = nowMs - copied.LastProbedAtMs
				}
				copied.FromCache = true
				_ = json.NewEncoder(w).Encode(copied)
				return
			}
		}
		durMs := 4500
		if rawDur := strings.TrimSpace(r.URL.Query().Get("durationMs")); rawDur != "" {
			if v, err := strconv.Atoi(rawDur); err == nil && v > 0 {
				durMs = v
			}
		}
		adapterHint := strings.TrimSpace(r.URL.Query().Get("adapter"))
		activeMndp := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("activeMndp")), "1") ||
			strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("activeMndp")), "true")
		resp := runL2NeighborsProbe(durMs, adapterHint, activeMndp)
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
		ActiveMndp  *bool  `json:"activeMndp"`
	}
	if status, errMsg := decodeOptionalJSONBody(w, r, 16384, &req); status != 0 {
		writeMainJSONError(w, status, true, errMsg)
		return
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
	activeMndp := true
	if req.ActiveMndp != nil {
		activeMndp = *req.ActiveMndp
	}

	resp := runL2NeighborsProbe(req.DurationMs, strings.TrimSpace(req.AdapterHint), activeMndp)
	_ = json.NewEncoder(w).Encode(resp)
}
