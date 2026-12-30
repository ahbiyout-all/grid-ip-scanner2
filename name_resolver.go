package main

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf16"
	"unicode/utf8"
)

var (
	reMdnsLocal         = regexp.MustCompile(`([^\s\x00-\x1f\x7f\.\,]{1,50})\.local`)
	reWsdScopesComp     = regexp.MustCompile(`(?i)<wsd:Scopes[^>]*>.*?/computer/([^\/\s<]+).*?</wsd:Scopes>`)
	reWsdScopesHardware = regexp.MustCompile(`(?i)onvif://www\.onvif\.org/hardware/([^\s<]+)`)
	reWsdTypes          = regexp.MustCompile(`(?i)<[^:>]*:?Types[^>]*>(.*?)</[^:>]*:?Types>`)
	reUPnPManufacturer  = regexp.MustCompile(`(?i)<manufacturer[^>]*>(.*?)</manufacturer>`)
	reUPnPModelName     = regexp.MustCompile(`(?i)<modelName[^>]*>(.*?)</modelName>`)
	reUPnPFriendlyName  = regexp.MustCompile(`(?i)<friendlyName[^>]*>(.*?)</friendlyName>`)
	reUPnPDeviceType    = regexp.MustCompile(`(?i)<deviceType[^>]*>(.*?)</deviceType>`)
	reWebHTMLTitle      = regexp.MustCompile(`(?i)<title[^>]*>(.*?)</title>`)
	reWWWAuthRealm      = regexp.MustCompile(`(?i)realm="([^"]{1,80})"`)
)

func isValidLocalSSDPURL(rawURL, targetIP string) bool {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return false
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return false
	}
	return u.Hostname() == targetIP
}

// NameSourceType represents the protocol or method used to resolve a device's name
type NameSourceType string

const (
	NameSourceCustom  = "CUSTOM"
	NameSourceSMB     = "SMB"
	NameSourceNetBIOS = "NETBIOS"
	NameSourceMDNS    = "MDNS"
	NameSourceWSD     = "WSD"
	NameSourceUPnP    = "UPNP"
	NameSourceSNMP    = "SNMP"
	NameSourceDNS     = "DNS"
	NameSourceWeb     = "WEB"
	NameSourceUnknown = "UNKNOWN"
)

// NameResolutionResult contains the consolidated resolution output
type NameResolutionResult struct {
	BestName         string                 `json:"bestName"`
	PrimarySource    string                 `json:"primarySource"`
	HostnameSources  map[string]string      `json:"hostnameSources"`
	RealVendor       string                 `json:"realVendor,omitempty"`
	DeviceModel      string                 `json:"deviceModel,omitempty"`
	VendorSource     string                 `json:"vendorSource,omitempty"`
	SnmpFingerprint  *SnmpSwitchFingerprint `json:"snmpFingerprint,omitempty"`
	HttpHeaders      string                 `json:"httpHeaders,omitempty"`
	TlsCertInfo      string                 `json:"tlsCertInfo,omitempty"`
	MdnsServices     []string               `json:"mdnsServices,omitempty"`
	WsdInfo          string                 `json:"wsdInfo,omitempty"`
	UpnpDeviceType   string                 `json:"upnpDeviceType,omitempty"`
	SmbOsInfo        string                 `json:"smbOsInfo,omitempty"`
	SshBanner        string                 `json:"sshBanner,omitempty"`
	LldpCapabilities []string               `json:"lldpCapabilities,omitempty"`
}

// SnmpSwitchFingerprint captures active UDP 161 SNMP switch/router telemetry.
type SnmpSwitchFingerprint struct {
	Udp161Open    bool   `json:"udp161Open"`
	AuthStatus    string `json:"authStatus"` // "matched" | "auth_required" | "none"
	SysName       string `json:"sysName,omitempty"`
	SysDescr      string `json:"sysDescr,omitempty"`
	SysObjectID   string `json:"sysObjectId,omitempty"`
	Vendor        string `json:"vendor,omitempty"`
	ModelHint     string `json:"modelHint,omitempty"`
	EngineIDHex   string `json:"engineIdHex,omitempty"`
	EnginePEN     int    `json:"enginePen,omitempty"`
	UptimeSeconds uint64 `json:"uptimeSeconds,omitempty"`
	IfNumber      int    `json:"ifNumber,omitempty"`
}

// decodeNetworkBytes converts raw network bytes into valid UTF-8, handling both UTF-8 and ANSI multi-byte Korean characters
func decodeNetworkBytes(b []byte) string {
	if len(b) == 0 {
		return ""
	}
	// Check if already valid UTF-8
	if utf8.Valid(b) {
		return string(b)
	}
	return byteSliceToString(b)
}

// sanitizeDeviceName removes control characters, nulls, and trailing dots
func sanitizeDeviceName(s string) string {
	s = strings.TrimSpace(s)
	s = strings.TrimSuffix(s, ".")
	s = strings.ReplaceAll(s, "\x00", "")
	s = strings.ReplaceAll(s, "\r", "")
	s = strings.ReplaceAll(s, "\n", " ")
	s = strings.Join(strings.Fields(s), " ")
	return s
}

// decodeUTF16LE converts little-endian UTF-16 bytes to Go string
func decodeUTF16LE(b []byte) string {
	if len(b)%2 != 0 {
		b = b[:len(b)-1]
	}
	u16s := make([]uint16, len(b)/2)
	for i := 0; i < len(u16s); i++ {
		u16s[i] = binary.LittleEndian.Uint16(b[i*2 : i*2+2])
	}
	return string(utf16.Decode(u16s))
}

// ============================================================================
// 1. SMB NTLMSSP Negotiate / Challenge Probe (Port 445)
// Resolves Windows 10/11 & Server NetBIOS computer names and DNS hostnames
// ============================================================================

func resolveSMBName(ctx context.Context, ip string, timeoutMs int) string {
	name, _ := resolveSMBDetails(ctx, ip, timeoutMs)
	return name
}

func resolveSMBDetails(ctx context.Context, ip string, timeoutMs int) (string, string) {
	dialer := &net.Dialer{Timeout: time.Duration(timeoutMs) * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "tcp", fmt.Sprintf("%s:445", ip))
	if err != nil {
		return "", ""
	}
	defer conn.Close()

	deadline := time.Now().Add(time.Duration(timeoutMs) * time.Millisecond)
	_ = conn.SetDeadline(deadline)
	stopWatch := context.AfterFunc(ctx, func() {
		_ = conn.SetDeadline(time.Now())
	})
	defer stopWatch()

	// SMB2 Negotiate Protocol Request (Dialects: 0x0202, 0x0210, 0x0300, 0x0302)
	// NetBIOS Session header (4 bytes) + SMB2 Header (64 bytes) + Negotiate Context (36 bytes + 8 bytes dialects)
	smb2Negotiate := []byte{
		// NetBIOS Session Header (length = 108 bytes -> 0x00006c)
		0x00, 0x00, 0x00, 0x6c,
		// SMB2 Header
		0xfe, 'S', 'M', 'B', // ProtocolId (\xfeSMB)
		0x40, 0x00, // StructureSize (64)
		0x00, 0x00, // CreditCharge
		0x00, 0x00, // ChannelSequence / Reserved
		0x00, 0x00, 0x00, 0x00, // Status
		0x00, 0x00, // Command (0x0000 = NEGOTIATE)
		0x1f, 0x00, // CreditsRequested (31)
		0x00, 0x00, 0x00, 0x00, // Flags
		0x00, 0x00, 0x00, 0x00, // NextCommand
		0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // MessageId (0)
		0xfe, 0xff, 0x00, 0x00, // ProcessId (0xfffe)
		0x00, 0x00, 0x00, 0x00, // TreeId
		0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // SessionId
		0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
		0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // Signature
		// Negotiate Request
		0x24, 0x00, // StructureSize (36)
		0x04, 0x00, // DialectCount (4)
		0x01, 0x00, // SecurityMode (Signing Enabled)
		0x00, 0x00, // Reserved
		0x40, 0x00, 0x00, 0x00, // Capabilities
		0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77,
		0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff, // ClientGuid
		0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // ClientStartTime
		// Dialects: SMB 2.0.2, SMB 2.1, SMB 3.0, SMB 3.0.2
		0x02, 0x02, 0x10, 0x02, 0x00, 0x03, 0x02, 0x03,
	}

	if _, err := conn.Write(smb2Negotiate); err != nil {
		return "", ""
	}

	respBuf := make([]byte, 4096)
	n, err := conn.Read(respBuf)
	if err != nil || n < 68 {
		return "", ""
	}

	// Verify SMB2 Header in response
	if !bytes.Equal(respBuf[4:8], []byte{0xfe, 'S', 'M', 'B'}) {
		return "", ""
	}

	// Now send SMB2 Session Setup Request containing NTLMSSP NEGOTIATE
	// NTLMSSP Negotiate Message (32 bytes)
	ntlmsspNeg := []byte{
		'N', 'T', 'L', 'M', 'S', 'S', 'P', 0x00, // Identifier
		0x01, 0x00, 0x00, 0x00, // Message Type 1 (Negotiate)
		0x05, 0xb2, 0x08, 0xa2, // Negotiate Flags (Unicode, OEM, Request Target, NTLM, etc.)
		0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // Domain info
		0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // Workstation info
	}

	secBlobLen := len(ntlmsspNeg)
	secBlobOffset := 64 + 24 // SMB2 header (64) + Session Setup header (24) = 88 bytes from NetBIOS header

	sessSetupReq := make([]byte, 4+64+24+secBlobLen)
	// NetBIOS Session Header
	totalLen := 64 + 24 + secBlobLen
	sessSetupReq[1] = byte((totalLen >> 16) & 0xff)
	sessSetupReq[2] = byte((totalLen >> 8) & 0xff)
	sessSetupReq[3] = byte(totalLen & 0xff)

	// SMB2 Header
	copy(sessSetupReq[4:8], []byte{0xfe, 'S', 'M', 'B'})
	sessSetupReq[8] = 0x40                                // StructureSize
	sessSetupReq[16] = 0x01                               // Command 0x0001 (SESSION_SETUP)
	sessSetupReq[18] = 0x1f                               // CreditsRequested
	binary.LittleEndian.PutUint64(sessSetupReq[28:36], 1) // MessageId 1
	sessSetupReq[36] = 0xfe
	sessSetupReq[37] = 0xff // ProcessId

	// Session Setup Request Body
	bodyOffset := 4 + 64
	sessSetupReq[bodyOffset] = 0x19 // StructureSize (25)
	sessSetupReq[bodyOffset+1] = 0x00
	sessSetupReq[bodyOffset+2] = 0x00 // Flags
	sessSetupReq[bodyOffset+3] = 0x01 // SecurityMode
	sessSetupReq[bodyOffset+4] = 0x00 // Capabilities
	// SecurityBufferOffset (relative to start of SMB2 header at index 4)
	binary.LittleEndian.PutUint16(sessSetupReq[bodyOffset+12:bodyOffset+14], uint16(secBlobOffset))
	binary.LittleEndian.PutUint16(sessSetupReq[bodyOffset+14:bodyOffset+16], uint16(secBlobLen))

	// Copy NTLMSSP payload
	copy(sessSetupReq[4+secBlobOffset:], ntlmsspNeg)

	if _, err := conn.Write(sessSetupReq); err != nil {
		return "", ""
	}

	n, err = conn.Read(respBuf)
	if err != nil || n < 120 {
		return "", ""
	}

	// Search for NTLMSSP Challenge message signature ("NTLMSSP\x00\x02") in the response
	ntlmIdx := bytes.Index(respBuf[:n], []byte("NTLMSSP\x00\x02\x00\x00\x00"))
	if ntlmIdx == -1 {
		return "", ""
	}

	challenge := respBuf[ntlmIdx:n]
	if len(challenge) < 48 {
		return "", ""
	}

	var osParts []string
	// Parse optional 8-byte NTLMSSP Version structure at offset 48 when NTLMSSP_NEGOTIATE_VERSION (0x02000000) is set
	negFlags := binary.LittleEndian.Uint32(challenge[20:24])
	if (negFlags&0x02000000) != 0 && len(challenge) >= 56 {
		major := int(challenge[48])
		minor := int(challenge[49])
		build := int(binary.LittleEndian.Uint16(challenge[50:52]))
		if major == 10 && minor == 0 {
			if build >= 22000 {
				osParts = append(osParts, fmt.Sprintf("Windows 11/Server2025 (10.0.%d)", build))
			} else if build >= 17763 {
				osParts = append(osParts, fmt.Sprintf("Windows 10/Server (10.0.%d)", build))
			} else {
				osParts = append(osParts, fmt.Sprintf("Windows 10.0.%d", build))
			}
		} else if major == 6 && minor == 3 {
			osParts = append(osParts, fmt.Sprintf("Windows 8.1/Server2012R2 (6.3.%d)", build))
		} else if major == 6 && minor == 1 && build == 0 {
			osParts = append(osParts, "Samba/POSIX")
		} else if major == 6 && minor == 1 {
			osParts = append(osParts, fmt.Sprintf("Windows 7/Server2008R2 (6.1.%d)", build))
		} else if major > 0 && build == 0 {
			osParts = append(osParts, fmt.Sprintf("Samba/Non-Windows (%d.%d)", major, minor))
		} else if major > 0 {
			osParts = append(osParts, fmt.Sprintf("Windows %d.%d.%d", major, minor, build))
		}
	}

	// Parse TargetInfo fields in NTLMSSP Challenge:
	// TargetInfo length is at challenge offset 40 (uint16), offset is at challenge offset 44 (uint32)
	targetInfoLen := int(binary.LittleEndian.Uint16(challenge[40:42]))
	rawTargetInfoOffset := binary.LittleEndian.Uint32(challenge[44:48])

	if rawTargetInfoOffset > uint32(len(challenge)) || targetInfoLen < 0 || targetInfoLen > len(challenge)-int(rawTargetInfoOffset) {
		return "", strings.Join(osParts, " | ")
	}
	targetInfoOffset := int(rawTargetInfoOffset)

	targetInfo := challenge[targetInfoOffset : targetInfoOffset+targetInfoLen]
	idx := 0
	var nbComputerName, dnsComputerName, dnsDomainName, nbDomainName string

	for idx+4 <= len(targetInfo) {
		avId := binary.LittleEndian.Uint16(targetInfo[idx : idx+2])
		avLen := int(binary.LittleEndian.Uint16(targetInfo[idx+2 : idx+4]))
		idx += 4
		if avId == 0x0000 || idx+avLen > len(targetInfo) { // MsvAvEOL
			break
		}
		valBytes := targetInfo[idx : idx+avLen]
		valStr := decodeUTF16LE(valBytes)

		switch avId {
		case 0x0001: // MsvAvNbComputerName
			nbComputerName = sanitizeDeviceName(valStr)
		case 0x0002: // MsvAvNbDomainName
			nbDomainName = sanitizeDeviceName(valStr)
		case 0x0003: // MsvAvDnsComputerName
			dnsComputerName = sanitizeDeviceName(valStr)
		case 0x0004: // MsvAvDnsDomainName
			dnsDomainName = sanitizeDeviceName(valStr)
		}
		idx += avLen
	}

	if dnsDomainName != "" {
		osParts = append(osParts, "Domain: "+dnsDomainName)
	} else if nbDomainName != "" && !strings.EqualFold(nbDomainName, nbComputerName) {
		osParts = append(osParts, "Workgroup: "+nbDomainName)
	}
	osInfo := strings.Join(osParts, " | ")

	if nbComputerName != "" {
		return nbComputerName, osInfo
	}
	if dnsComputerName != "" {
		return strings.Split(dnsComputerName, ".")[0], osInfo
	}

	return "", osInfo
}

// ============================================================================
// 2. NetBIOS Node Status Direct Socket Query (UDP 137)
// Fast in-memory parsing without spawning external nbtstat.exe
// ============================================================================

func resolveNetBIOSNameFast(ctx context.Context, ip string, timeoutMs int) string {
	dialer := &net.Dialer{Timeout: time.Duration(timeoutMs) * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "udp", fmt.Sprintf("%s:137", ip))
	if err != nil {
		return ""
	}
	defer conn.Close()

	_ = conn.SetDeadline(time.Now().Add(time.Duration(timeoutMs) * time.Millisecond))
	stopWatch := context.AfterFunc(ctx, func() {
		_ = conn.SetReadDeadline(time.Now())
	})
	defer stopWatch()

	// NetBIOS Node Status Request Packet (Wildcard '*')
	packet := []byte{
		0x80, 0x90, // Transaction ID
		0x00, 0x00, // Flags (Query)
		0x00, 0x01, // Questions (1)
		0x00, 0x00, 0x00, 0x00, // Answer RRs, Authority RRs
		0x00, 0x00, // Additional RRs
		// Encoded '*' (0x20 + 'CKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' + 0x00)
		0x20, 0x43, 0x4b, 0x41, 0x41, 0x41, 0x41, 0x41,
		0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
		0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
		0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
		0x41, 0x00,
		0x00, 0x21, // Type: NBSTAT (0x0021)
		0x00, 0x01, // Class: IN (0x0001)
	}

	if _, err := conn.Write(packet); err != nil {
		return ""
	}

	buf := make([]byte, 1024)
	n, err := conn.Read(buf)
	if err != nil || n < 57 {
		return ""
	}

	// NetBIOS Node Status response has answer count, name count at offset 56
	numNames := int(buf[56])
	offset := 57

	var bestName string
	var serverName string

	for i := 0; i < numNames && offset+18 <= n; i++ {
		rawName := strings.TrimSpace(decodeNetworkBytes(buf[offset : offset+15]))
		nameType := buf[offset+15]
		flags := binary.BigEndian.Uint16(buf[offset+16 : offset+18])
		isGroup := (flags & 0x8000) != 0

		// Type 0x00 & Unique = Workstation / Machine Name
		if nameType == 0x00 && !isGroup && rawName != "" && !strings.Contains(rawName, "__MSBROWSE__") {
			bestName = sanitizeDeviceName(rawName)
			break
		}
		// Type 0x20 & Unique = File Server Name
		if nameType == 0x20 && !isGroup && serverName == "" {
			serverName = sanitizeDeviceName(rawName)
		}
		offset += 18
	}

	if bestName != "" {
		return bestName
	}
	return serverName
}

// ============================================================================
// 3. mDNS / Bonjour Direct Unicast Query (UDP 5353)
// Resolves Apple Mac, iPhone, iPad, Linux/Avahi, Smart TVs, IoT devices
// ============================================================================

// decodeDNSName decodes an RFC 1035 / RFC 6762 DNS wire-format domain name supporting
// compression pointers (0xC0) with cycle/bounds protection.
func decodeDNSName(packet []byte, offset int) (name string, nextOffset int, ok bool) {
	if offset < 0 || offset >= len(packet) {
		return "", offset, false
	}
	var labels []string
	cur := offset
	jumped := false
	nextOffset = offset
	const maxJumps = 16
	jumps := 0

	for cur < len(packet) {
		length := int(packet[cur])
		if length == 0 {
			if !jumped {
				nextOffset = cur + 1
			}
			return strings.Join(labels, "."), nextOffset, true
		}
		// Compression pointer (top two bits = 11)
		if (length & 0xC0) == 0xC0 {
			if cur+1 >= len(packet) {
				return "", offset, false
			}
			ptr := ((length & 0x3F) << 8) | int(packet[cur+1])
			if ptr >= len(packet) || jumps >= maxJumps {
				return "", offset, false
			}
			if !jumped {
				nextOffset = cur + 2
				jumped = true
			}
			cur = ptr
			jumps++
			continue
		}
		// Reject invalid extended label types
		if (length & 0xC0) != 0 {
			return "", offset, false
		}
		cur++
		if cur+length > len(packet) {
			return "", offset, false
		}
		label := decodeNetworkBytes(packet[cur : cur+length])
		if label != "" {
			labels = append(labels, label)
		}
		cur += length
		if !jumped {
			nextOffset = cur
		}
	}
	return "", offset, false
}

// parseMDNSResponsePacket parses DNS wire-format PTR/SRV/TXT/A records from mDNS replies.
func parseMDNSResponsePacket(packet []byte) (hostname string, txtModel string, services []string) {
	if len(packet) < 12 {
		return "", "", nil
	}
	flags := binary.BigEndian.Uint16(packet[2:4])
	// Must be a DNS response (QR bit = 1)
	if (flags & 0x8000) == 0 {
		return "", "", nil
	}
	qdCount := int(binary.BigEndian.Uint16(packet[4:6]))
	anCount := int(binary.BigEndian.Uint16(packet[6:8]))
	nsCount := int(binary.BigEndian.Uint16(packet[8:10]))
	arCount := int(binary.BigEndian.Uint16(packet[10:12]))

	pos := 12
	for i := 0; i < qdCount; i++ {
		_, nextPos, ok := decodeDNSName(packet, pos)
		if !ok || nextPos+4 > len(packet) {
			return hostname, txtModel, services
		}
		pos = nextPos + 4
	}

	seenSvc := make(map[string]bool)
	extractLocalHost := func(candidate string) string {
		trimmed := strings.TrimSuffix(strings.TrimSpace(candidate), ".")
		lower := strings.ToLower(trimmed)
		if !strings.HasSuffix(lower, ".local") {
			return ""
		}
		base := trimmed[:len(trimmed)-len(".local")]
		if idx := strings.LastIndexByte(base, '.'); idx >= 0 {
			base = base[idx+1:]
		}
		base = sanitizeDeviceName(base)
		if base == "" || strings.HasPrefix(base, "_") || strings.EqualFold(base, "_services") || strings.EqualFold(base, "_dns-sd") {
			return ""
		}
		return base
	}

	totalRR := anCount + nsCount + arCount
	if totalRR > 64 {
		totalRR = 64
	}
	for i := 0; i < totalRR; i++ {
		rrName, nextPos, ok := decodeDNSName(packet, pos)
		if !ok || nextPos+10 > len(packet) {
			break
		}
		rrType := binary.BigEndian.Uint16(packet[nextPos : nextPos+2])
		rdLen := int(binary.BigEndian.Uint16(packet[nextPos+8 : nextPos+10]))
		rdataStart := nextPos + 10
		if rdLen < 0 || rdataStart+rdLen > len(packet) {
			break
		}
		rdata := packet[rdataStart : rdataStart+rdLen]
		pos = rdataStart + rdLen

		switch rrType {
		case 12: // PTR
			target, _, tOk := decodeDNSName(packet, rdataStart)
			if tOk {
				if h := extractLocalHost(target); h != "" && hostname == "" {
					hostname = h
				}
				lowerTarget := strings.ToLower(target)
				if strings.Contains(lowerTarget, "._tcp.local") || strings.Contains(lowerTarget, "._udp.local") {
					if !seenSvc[lowerTarget] && len(services) < 12 {
						seenSvc[lowerTarget] = true
						services = append(services, sanitizeDeviceName(target))
					}
				}
			}
		case 33: // SRV (priority 2B, weight 2B, port 2B, target name)
			if rdLen > 6 {
				target, _, tOk := decodeDNSName(packet, rdataStart+6)
				if tOk {
					if h := extractLocalHost(target); h != "" && hostname == "" {
						hostname = h
					}
				}
			}
		case 1: // A
			if h := extractLocalHost(rrName); h != "" && hostname == "" {
				hostname = h
			}
		case 16: // TXT (length-prefixed key=value strings)
			tp := 0
			for tp < len(rdata) {
				sLen := int(rdata[tp])
				tp++
				if sLen <= 0 || tp+sLen > len(rdata) {
					break
				}
				entry := sanitizeDeviceName(decodeNetworkBytes(rdata[tp : tp+sLen]))
				tp += sLen
				eq := strings.IndexByte(entry, '=')
				if eq <= 0 || eq >= len(entry)-1 {
					continue
				}
				k := strings.ToLower(strings.TrimSpace(entry[:eq]))
				v := strings.TrimSpace(entry[eq+1:])
				if v != "" && txtModel == "" && (k == "md" || k == "model" || k == "am" || k == "ty" || k == "product") {
					txtModel = v
				}
			}
		}
	}
	return hostname, txtModel, services
}

func resolveMDNSNameFast(ctx context.Context, ip string, timeoutMs int) string {
	host, txtModel, _ := resolveMDNSDetails(ctx, ip, timeoutMs)
	if host != "" {
		return host
	}
	return txtModel
}

func resolveMDNSDetails(ctx context.Context, ip string, timeoutMs int) (string, string, []string) {
	dialer := &net.Dialer{Timeout: time.Duration(timeoutMs) * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "udp", fmt.Sprintf("%s:5353", ip))
	if err != nil {
		return "", "", nil
	}
	defer conn.Close()

	_ = conn.SetDeadline(time.Now().Add(time.Duration(timeoutMs) * time.Millisecond))
	stopWatch := context.AfterFunc(ctx, func() {
		_ = conn.SetReadDeadline(time.Now())
	})
	defer stopWatch()

	// Reverse IP in-addr.arpa for unicast PTR lookup
	parts := strings.Split(ip, ".")
	if len(parts) != 4 {
		return "", "", nil
	}
	revAddr := fmt.Sprintf("%s.%s.%s.%s.in-addr.arpa", parts[3], parts[2], parts[1], parts[0])

	var query bytes.Buffer
	query.Write([]byte{0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00})
	for _, label := range strings.Split(revAddr, ".") {
		query.WriteByte(byte(len(label)))
		query.WriteString(label)
	}
	query.WriteByte(0x00)
	query.Write([]byte{0x00, 0x0c, 0x00, 0x01}) // PTR, Class IN

	if _, err := conn.Write(query.Bytes()); err != nil {
		return "", "", nil
	}

	buf := make([]byte, 2048)
	n, err := conn.Read(buf)
	if err != nil || n < 12 {
		return "", "", nil
	}

	// Primary: RFC 1035 / RFC 6762 wire-format parser (preserves hostname, TXT model, and service PTRs)
	host, txtModel, services := parseMDNSResponsePacket(buf[:n])
	if host != "" || txtModel != "" || len(services) > 0 {
		return host, txtModel, services
	}

	// Secondary fallback: legacy printable regex
	respStr := decodeNetworkBytes(buf[:n])
	match := reMdnsLocal.FindStringSubmatch(respStr)
	if len(match) > 1 {
		found := sanitizeDeviceName(match[1])
		if !strings.EqualFold(found, "_services") && !strings.EqualFold(found, "_dns-sd") {
			return found, "", nil
		}
	}

	return "", "", nil
}

// ============================================================================
// 4. WS-Discovery Direct Probe (UDP 3702)
// Resolves Windows 10/11 Discovery, ONVIF IP Cameras, Network Printers
// ============================================================================

func resolveWSDNameFast(ctx context.Context, ip string, timeoutMs int) string {
	name, _ := resolveWSDDetails(ctx, ip, timeoutMs)
	return name
}

func resolveWSDDetails(ctx context.Context, ip string, timeoutMs int) (string, string) {
	dialer := &net.Dialer{Timeout: time.Duration(timeoutMs) * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "udp", fmt.Sprintf("%s:3702", ip))
	if err != nil {
		return "", ""
	}
	defer conn.Close()

	_ = conn.SetDeadline(time.Now().Add(time.Duration(timeoutMs) * time.Millisecond))
	stopWatch := context.AfterFunc(ctx, func() {
		_ = conn.SetReadDeadline(time.Now())
	})
	defer stopWatch()

	wsdProbe := "<?xml version=\"1.0\" encoding=\"utf-8\"?>" +
		"<soap:Envelope xmlns:soap=\"http://www.w3.org/2003/05/soap-envelope\" xmlns:wsa=\"http://schemas.xmlsoap.org/ws/2004/08/addressing\" xmlns:wsd=\"http://schemas.xmlsoap.org/ws/2005/04/discovery\">" +
		"<soap:Header>" +
		"<wsa:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</wsa:To>" +
		"<wsa:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</wsa:Action>" +
		"<wsa:MessageID>urn:uuid:68e8e7a0-0000-0000-0000-000000000001</wsa:MessageID>" +
		"</soap:Header>" +
		"<soap:Body><wsd:Probe/></soap:Body>" +
		"</soap:Envelope>"

	if _, err := conn.Write([]byte(wsdProbe)); err != nil {
		return "", ""
	}

	buf := make([]byte, 2048)
	n, err := conn.Read(buf)
	if err != nil || n == 0 {
		return "", ""
	}

	xmlStr := decodeNetworkBytes(buf[:n])
	var name string
	var infoParts []string

	// Parse ONVIF name/hardware scopes and WSD Types
	if strings.Contains(xmlStr, "onvif://www.onvif.org/name/") {
		parts := strings.Split(xmlStr, "onvif://www.onvif.org/name/")
		if len(parts) > 1 {
			rawScope := strings.SplitN(parts[1], "<", 2)[0]
			if fields := strings.Fields(rawScope); len(fields) > 0 {
				name = sanitizeDeviceName(fields[0])
			}
		}
	}
	if match := reWsdScopesHardware.FindStringSubmatch(xmlStr); len(match) > 1 {
		hw := sanitizeDeviceName(match[1])
		if hw != "" {
			infoParts = append(infoParts, "onvif-hw:"+hw)
			if name == "" {
				name = hw
			}
		}
	}
	if match := reWsdTypes.FindStringSubmatch(xmlStr); len(match) > 1 {
		tVal := sanitizeDeviceName(match[1])
		if tVal != "" {
			infoParts = append(infoParts, "types:"+truncateUTF8(tVal, 120))
		}
	}
	if match := reWsdScopesComp.FindStringSubmatch(xmlStr); len(match) > 1 {
		comp := sanitizeDeviceName(match[1])
		if comp != "" {
			infoParts = append(infoParts, "computer:"+comp)
			if name == "" {
				name = comp
			}
		}
	}

	return name, strings.Join(infoParts, " | ")
}

// ============================================================================
// 5. SSDP / UPnP Direct Probe (UDP 1900)
// Resolves Smart TVs, Media Renderers, Routers, Home Appliances
// ============================================================================

type UPnPProbeDetails struct {
	BestName     string
	Manufacturer string
	ModelName    string
	FriendlyName string
	ServerHeader string
	DeviceType   string
}

func resolveUPnPExtended(ctx context.Context, ip string, timeoutMs int) UPnPProbeDetails {
	var details UPnPProbeDetails
	dialer := &net.Dialer{Timeout: time.Duration(timeoutMs) * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "udp", fmt.Sprintf("%s:1900", ip))
	if err != nil {
		return details
	}
	defer conn.Close()

	_ = conn.SetDeadline(time.Now().Add(time.Duration(timeoutMs) * time.Millisecond))
	stopWatch := context.AfterFunc(ctx, func() {
		_ = conn.SetReadDeadline(time.Now())
	})
	defer stopWatch()

	msg := "M-SEARCH * HTTP/1.1\r\n" +
		"HOST: 239.255.255.250:1900\r\n" +
		"MAN: \"ssdp:discover\"\r\n" +
		"MX: 1\r\n" +
		"ST: ssdp:all\r\n\r\n"

	if _, err := conn.Write([]byte(msg)); err != nil {
		return details
	}

	buf := make([]byte, 2048)
	n, err := conn.Read(buf)
	if err != nil || n == 0 {
		return details
	}

	resp := string(buf[:n])
	lines := strings.Split(resp, "\r\n")
	var locationURL string

	for _, l := range lines {
		lower := strings.ToLower(l)
		if strings.HasPrefix(lower, "location:") {
			locationURL = strings.TrimSpace(l[9:])
		} else if strings.HasPrefix(lower, "server:") {
			details.ServerHeader = strings.TrimSpace(l[7:])
		}
	}

	// If location URL is provided on the exact target host, try fast XML description fetch (up to 8KB)
	if locationURL != "" && isValidLocalSSDPURL(locationURL, ip) {
		httpCli := &http.Client{
			Timeout: 350 * time.Millisecond,
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				return http.ErrUseLastResponse
			},
		}
		if req, reqErr := http.NewRequestWithContext(ctx, "GET", locationURL, nil); reqErr == nil {
			if respXml, err := httpCli.Do(req); err == nil {
				defer respXml.Body.Close()
				body, _ := io.ReadAll(io.LimitReader(respXml.Body, 8192))
				bodyStr := decodeNetworkBytes(body)

				if m := reUPnPManufacturer.FindStringSubmatch(bodyStr); len(m) > 1 {
					details.Manufacturer = sanitizeDeviceName(m[1])
				}
				if m := reUPnPModelName.FindStringSubmatch(bodyStr); len(m) > 1 {
					details.ModelName = sanitizeDeviceName(m[1])
				}
				if m := reUPnPFriendlyName.FindStringSubmatch(bodyStr); len(m) > 1 {
					details.FriendlyName = sanitizeDeviceName(m[1])
				}
				if m := reUPnPDeviceType.FindStringSubmatch(bodyStr); len(m) > 1 {
					details.DeviceType = sanitizeDeviceName(m[1])
				}
			}
		}
	}

	// Fallback to Server header vendor extraction if manufacturer is empty
	if details.Manufacturer == "" && details.ServerHeader != "" {
		srvLower := strings.ToLower(details.ServerHeader)
		if strings.Contains(srvLower, "synology") {
			details.Manufacturer = "Synology Inc."
		} else if strings.Contains(srvLower, "iptime") || strings.Contains(srvLower, "efm") {
			details.Manufacturer = "EFM Networks (ipTIME)"
		} else if strings.Contains(srvLower, "samsung") {
			details.Manufacturer = "Samsung Electronics"
		} else if strings.Contains(srvLower, "lg") {
			details.Manufacturer = "LG Electronics"
		} else if strings.Contains(srvLower, "asus") {
			details.Manufacturer = "ASUSTeK Computer Inc."
		} else if strings.Contains(srvLower, "qnap") {
			details.Manufacturer = "QNAP Systems, Inc."
		} else if strings.Contains(srvLower, "canon") {
			details.Manufacturer = "Canon Inc."
		}
	}

	if details.FriendlyName != "" {
		details.BestName = details.FriendlyName
	} else if details.ModelName != "" {
		details.BestName = details.ModelName
	} else if details.ServerHeader != "" && !strings.Contains(strings.ToLower(details.ServerHeader), "upnp/1.0") {
		details.BestName = sanitizeDeviceName(details.ServerHeader)
	}

	return details
}

func resolveUPnPNameFast(ctx context.Context, ip string, timeoutMs int) string {
	d := resolveUPnPExtended(ctx, ip, timeoutMs)
	return d.BestName
}

// ============================================================================
// 6. SNMP Multi-OID Switch Fingerprint & Discovery (UDP 161)
// Resolves Switches, Routers, NAS, and ICMP-blocked Network Infrastructure
// ============================================================================

const (
	oidSysDescr       = "1.3.6.1.2.1.1.1.0"
	oidSysObjectID    = "1.3.6.1.2.1.1.2.0"
	oidSysUpTime      = "1.3.6.1.2.1.1.3.0"
	oidSysName        = "1.3.6.1.2.1.1.5.0"
	oidIfNumber       = "1.3.6.1.2.1.2.1.0"
)

var snmpEnterprisePENMap = map[int]string{
	9:      "Cisco Systems",
	11:     "HPE",
	43:     "3Com / HPE",
	45:     "Avaya / Nortel (BayStack)",
	119:    "NEC",
	171:    "D-Link",
	207:    "Allied Telesis",
	211:    "Fujitsu",
	232:    "HPE ProLiant / iLO",
	248:    "Hirschmann / Belden",
	253:    "Xerox",
	258:    "Panasonic",
	259:    "Edgecore / Accton",
	278:    "APRESIA Systems",
	311:    "Microsoft",
	318:    "APC / Schneider Electric",
	367:    "Ricoh",
	368:    "Axis Communications",
	476:    "Vertiv / Liebert",
	534:    "Eaton",
	553:    "GarrettCom (Belden)",
	637:    "Nokia / Alcatel-Lucent",
	641:    "Lexmark",
	674:    "Dell Technologies",
	890:    "ZyXEL",
	1182:   "Yamaha",
	1248:   "Seiko Epson",
	1347:   "Kyocera",
	1588:   "Brocade (Broadcom)",
	1602:   "Canon Inc.",
	1916:   "Extreme Networks",
	1919:   "Rockwell Automation",
	1966:   "Perle Systems",
	1991:   "Brocade / Ruckus / Foundry",
	2011:   "Huawei",
	2021:   "Linux / Net-SNMP",
	2254:   "Delta Electronics",
	2272:   "Avaya / Nortel / Rapid City",
	2356:   "LANCOM Systems",
	2435:   "Brother Industries",
	2604:   "Sophos",
	2636:   "Juniper Networks",
	2971:   "Corecess",
	3097:   "WatchGuard",
	3320:   "BDCOM",
	3375:   "F5 Networks",
	3808:   "CyberPower",
	3902:   "ZTE",
	3955:   "Linksys",
	4329:   "Siemens (SCALANCE)",
	4346:   "Phoenix Contact",
	4526:   "NETGEAR",
	4756:   "CTC Union",
	4881:   "Ruijie Networks",
	5227:   "Buffalo Inc.",
	6027:   "Dell Networking / Force10",
	6030:   "Fluke Networks / NetAlly",
	6296:   "Dasan Networks",
	6486:   "Alcatel-Lucent Enterprise",
	6527:   "Nokia",
	6574:   "Synology Inc.",
	7367:   "DrayTek",
	7800:   "Ubiquoss",
	8072:   "Linux / Net-SNMP",
	8691:   "Moxa",
	8741:   "SonicWall",
	8886:   "Raisecom",
	10002:  "Ubiquiti Inc.",
	10188:  "Piolink",
	10456:  "PLANET Technology",
	10642:  "Zebra Technologies",
	10876:  "Supermicro",
	11618:  "SOLTECH",
	11863:  "TP-Link",
	12244:  "Celestica",
	12356:  "Fortinet",
	12874:  "EFM Networks (ipTIME)",
	13576:  "WAGO",
	13742:  "Raritan",
	14125:  "EnGenius / Senao",
	14823:  "HPE Aruba",
	14988:  "MikroTik",
	15004:  "Siemens RUGGEDCOM",
	16177:  "Westermo",
	17713:  "Cambium Networks",
	18334:  "Konica Minolta",
	19046:  "Lenovo",
	21109:  "HARTING",
	21839:  "ALAXALA Networks",
	23695:  "Peplink",
	24681:  "QNAP Systems",
	25053:  "Ruckus / CommScope",
	25461:  "Palo Alto Networks",
	25506:  "H3C",
	26067:  "Kyland Technology",
	27837:  "HanDreamnet",
	30065:  "Arista Networks",
	35265:  "Eltex",
	36849:  "Hanwha Vision",
	38189:  "Weidmüller",
	38477:  "Antaira Technologies",
	39165:  "Hikvision",
	41112:  "Ubiquiti Inc.",
	42397:  "Grandstream Networks",
	46242:  "Netonix",
	46419:  "Araknis Networks (Snap One)",
	47196:  "HPE Aruba (ArubaOS-CX)",
	48690:  "Teltonika Networks",
	50536:  "iXsystems / TrueNAS",
	51242:  "UfiSpace",
	52642:  "FS.com",
	100484: "Dahua Technology",
}

func encodeBERLength(n int) []byte {
	if n < 0x80 {
		return []byte{byte(n)}
	}
	if n <= 0xFF {
		return []byte{0x81, byte(n)}
	}
	return []byte{0x82, byte(n >> 8), byte(n & 0xFF)}
}

func wrapBERTLV(tag byte, payload []byte) []byte {
	lenBytes := encodeBERLength(len(payload))
	out := make([]byte, 0, 1+len(lenBytes)+len(payload))
	out = append(out, tag)
	out = append(out, lenBytes...)
	out = append(out, payload...)
	return out
}

func encodeBEROidBytes(arcs []int) []byte {
	if len(arcs) < 2 {
		return nil
	}
	out := []byte{byte(arcs[0]*40 + arcs[1])}
	for _, arc := range arcs[2:] {
		if arc < 0x80 {
			out = append(out, byte(arc))
			continue
		}
		var parts []byte
		v := arc
		parts = append(parts, byte(v&0x7F))
		for v >= 0x80 {
			v >>= 7
			parts = append(parts, byte((v&0x7F)|0x80))
		}
		for i := len(parts) - 1; i >= 0; i-- {
			out = append(out, parts[i])
		}
	}
	return out
}

func decodeBEROidBytes(raw []byte) string {
	if len(raw) == 0 {
		return ""
	}
	first := int(raw[0]) / 40
	second := int(raw[0]) % 40
	if first > 2 {
		first = 2
		second = int(raw[0]) - 80
	}
	parts := []string{fmt.Sprintf("%d", first), fmt.Sprintf("%d", second)}
	val := 0
	inSubId := false
	for i := 1; i < len(raw); i++ {
		b := raw[i]
		val = (val << 7) | int(b&0x7F)
		inSubId = true
		if (b & 0x80) == 0 {
			parts = append(parts, fmt.Sprintf("%d", val))
			val = 0
			inSubId = false
		}
	}
	if inSubId {
		parts = append(parts, fmt.Sprintf("%d", val))
	}
	return strings.Join(parts, ".")
}

func readBERTLV(buf []byte, off int) (tag byte, val []byte, nextOff int, ok bool) {
	if off < 0 || off+2 > len(buf) {
		return 0, nil, off, false
	}
	tag = buf[off]
	lByte := buf[off+1]
	hdrLen := 2
	var valLen int
	if lByte < 0x80 {
		valLen = int(lByte)
	} else {
		numBytes := int(lByte & 0x7F)
		if numBytes == 0 || numBytes > 4 || off+2+numBytes > len(buf) {
			return 0, nil, off, false
		}
		hdrLen += numBytes
		for i := 0; i < numBytes; i++ {
			valLen = (valLen << 8) | int(buf[off+2+i])
		}
	}
	if valLen < 0 || off+hdrLen+valLen > len(buf) {
		return 0, nil, off, false
	}
	return tag, buf[off+hdrLen : off+hdrLen+valLen], off + hdrLen + valLen, true
}

func buildSnmpGetPacket(version int, community string, reqID int32, oidList [][]int) []byte {
	var varBinds []byte
	for _, oid := range oidList {
		oidTLV := wrapBERTLV(0x06, encodeBEROidBytes(oid))
		nullTLV := []byte{0x05, 0x00}
		varBind := wrapBERTLV(0x30, append(oidTLV, nullTLV...))
		varBinds = append(varBinds, varBind...)
	}
	varBindSeq := wrapBERTLV(0x30, varBinds)

	var reqIDBuf [4]byte
	binary.BigEndian.PutUint32(reqIDBuf[:], uint32(reqID))
	pduBody := make([]byte, 0, 16+len(varBindSeq))
	pduBody = append(pduBody, wrapBERTLV(0x02, reqIDBuf[:])...)
	pduBody = append(pduBody, 0x02, 0x01, 0x00) // error-status
	pduBody = append(pduBody, 0x02, 0x01, 0x00) // error-index
	pduBody = append(pduBody, varBindSeq...)
	pdu := wrapBERTLV(0xA0, pduBody)

	msgBody := make([]byte, 0, 16+len(community)+len(pdu))
	msgBody = append(msgBody, 0x02, 0x01, byte(version))
	msgBody = append(msgBody, wrapBERTLV(0x04, []byte(community))...)
	msgBody = append(msgBody, pdu...)
	return wrapBERTLV(0x30, msgBody)
}

func buildSnmpV3DiscoveryPacket() []byte {
	// RFC 3414 SNMPv3 EngineID discovery: msgFlags=0x04 (reportable), USM empty user, ScopedPDU Get sysObjectID.0
	msgID := wrapBERTLV(0x02, []byte{0x13, 0x37, 0x00, 0x03})
	maxSize := wrapBERTLV(0x02, []byte{0x05, 0xDC}) // 1500
	flags := wrapBERTLV(0x04, []byte{0x04})         // reportable, noAuthNoPriv
	secModel := wrapBERTLV(0x02, []byte{0x03})      // USM
	globalData := wrapBERTLV(0x30, bytes.Join([][]byte{msgID, maxSize, flags, secModel}, nil))

	usmSeq := wrapBERTLV(0x30, bytes.Join([][]byte{
		wrapBERTLV(0x04, nil), // authEngineId
		{0x02, 0x01, 0x00},    // engineBoots
		{0x02, 0x01, 0x00},    // engineTime
		wrapBERTLV(0x04, nil), // userName
		wrapBERTLV(0x04, nil), // authParams
		wrapBERTLV(0x04, nil), // privParams
	}, nil))
	secParams := wrapBERTLV(0x04, usmSeq)

	oidTLV := wrapBERTLV(0x06, encodeBEROidBytes([]int{1, 3, 6, 1, 2, 1, 1, 2, 0}))
	vb := wrapBERTLV(0x30, append(oidTLV, 0x05, 0x00))
	vbList := wrapBERTLV(0x30, vb)
	pdu := wrapBERTLV(0xA0, bytes.Join([][]byte{
		wrapBERTLV(0x02, []byte{0x13, 0x37, 0x00, 0x04}),
		{0x02, 0x01, 0x00},
		{0x02, 0x01, 0x00},
		vbList,
	}, nil))
	scopedPdu := wrapBERTLV(0x30, bytes.Join([][]byte{
		wrapBERTLV(0x04, nil),
		wrapBERTLV(0x04, nil),
		pdu,
	}, nil))

	msg := bytes.Join([][]byte{
		{0x02, 0x01, 0x03}, // version = 3
		globalData,
		secParams,
		scopedPdu,
	}, nil)
	return wrapBERTLV(0x30, msg)
}

// parseSnmpV3EngineID extracts the RFC 3411 §5 enterprise PEN and vendor name
// from an SNMPv3 authEngineID octet string without requiring credentials.
func parseSnmpV3EngineID(engineID []byte) (enterprisePEN int, vendor string) {
	if len(engineID) < 5 {
		return 0, ""
	}
	// RFC 3411: bit 31 = 1 indicates IANA enterprise-formatted EngineID
	if (engineID[0] & 0x80) == 0 {
		return 0, ""
	}
	pen := (int(engineID[0]&0x7F) << 24) |
		(int(engineID[1]) << 16) |
		(int(engineID[2]) << 8) |
		int(engineID[3])
	if pen <= 0 {
		return 0, ""
	}
	if v, ok := snmpEnterprisePENMap[pen]; ok {
		return pen, v
	}
	return pen, ""
}

func decodeBERUint64(raw []byte) (uint64, bool) {
	if len(raw) == 0 || len(raw) > 8 {
		return 0, false
	}
	var v uint64
	for _, b := range raw {
		v = (v << 8) | uint64(b)
	}
	return v, true
}

func parseSnmpResponsePacketWithMeta(packet []byte) (isSnmp bool, isReport bool, errStatus int, values map[string]string, engineID []byte) {
	values = make(map[string]string)
	topTag, msgBody, _, ok := readBERTLV(packet, 0)
	if !ok || topTag != 0x30 || len(msgBody) < 6 {
		return false, false, 0, values, nil
	}

	verTag, verVal, off, ok := readBERTLV(msgBody, 0)
	if !ok || verTag != 0x02 || len(verVal) == 0 || len(verVal) > 2 {
		return false, false, 0, values, nil
	}
	ver := int(verVal[len(verVal)-1])

	if ver == 3 {
		// GlobalData + SecParams + ScopedPDU
		_, _, off, ok = readBERTLV(msgBody, off) // msgGlobalData
		if !ok {
			return false, false, 0, values, nil
		}
		secTag, secVal, nextOff, secOk := readBERTLV(msgBody, off) // msgSecurityParameters
		if !secOk {
			return false, false, 0, values, nil
		}
		off = nextOff
		// RFC 3414 USM security parameters are wrapped in an OCTET STRING containing a SEQUENCE
		// whose first element is msgAuthoritativeEngineID.
		if secTag == 0x04 && len(secVal) >= 4 {
			if usmTag, usmBody, _, uOk := readBERTLV(secVal, 0); uOk && usmTag == 0x30 {
				if eidTag, eidRaw, _, eOk := readBERTLV(usmBody, 0); eOk && eidTag == 0x04 && len(eidRaw) >= 5 {
					engineID = append([]byte(nil), eidRaw...)
				}
			}
		}
		scTag, scBody, _, ok := readBERTLV(msgBody, off)
		if !ok || scTag != 0x30 {
			return false, false, 0, values, nil
		}
		ctxEidTag, ctxEidRaw, scOff, ok := readBERTLV(scBody, 0) // contextEngineID
		if !ok {
			return false, false, 0, values, nil
		}
		if len(engineID) == 0 && ctxEidTag == 0x04 && len(ctxEidRaw) >= 5 {
			engineID = append([]byte(nil), ctxEidRaw...)
		}
		_, _, scOff, ok = readBERTLV(scBody, scOff) // contextName
		if !ok {
			return false, false, 0, values, nil
		}
		pduTag, _, _, ok := readBERTLV(scBody, scOff)
		if !ok {
			return false, false, 0, values, nil
		}
		if pduTag == 0xA8 || pduTag == 0xA2 {
			return true, pduTag == 0xA8, 0, values, engineID
		}
		return false, false, 0, values, nil
	}

	if ver != 0 && ver != 1 {
		return false, false, 0, values, nil
	}

	commTag, _, off, ok := readBERTLV(msgBody, off)
	if !ok || commTag != 0x04 {
		return false, false, 0, values, nil
	}
	pduTag, pduBody, _, ok := readBERTLV(msgBody, off)
	if !ok {
		return false, false, 0, values, nil
	}
	if pduTag != 0xA2 && pduTag != 0xA8 {
		return false, false, 0, values, nil
	}
	isSnmp = true
	isReport = (pduTag == 0xA8)

	// RequestID + ErrorStatus + ErrorIndex + VarBindList
	_, _, pduOff, ok := readBERTLV(pduBody, 0)
	if !ok {
		return isSnmp, isReport, 0, values, nil
	}
	errTag, errVal, pduOff, ok := readBERTLV(pduBody, pduOff)
	if ok && errTag == 0x02 && len(errVal) > 0 {
		errStatus = int(errVal[len(errVal)-1])
	}
	_, _, pduOff, ok = readBERTLV(pduBody, pduOff) // error-index
	if !ok {
		return isSnmp, isReport, errStatus, values, nil
	}
	vblTag, vblBody, _, ok := readBERTLV(pduBody, pduOff)
	if !ok || vblTag != 0x30 {
		return isSnmp, isReport, errStatus, values, nil
	}

	vbOff := 0
	for vbOff < len(vblBody) {
		vbTag, vbSeq, nextVbOff, vbOk := readBERTLV(vblBody, vbOff)
		if !vbOk || vbTag != 0x30 {
			break
		}
		vbOff = nextVbOff
		oidTag, oidRaw, valOff, oidOk := readBERTLV(vbSeq, 0)
		if !oidOk || oidTag != 0x06 {
			continue
		}
		oidStr := decodeBEROidBytes(oidRaw)
		valTag, valRaw, _, valOk := readBERTLV(vbSeq, valOff)
		if !valOk {
			continue
		}
		// Skip SNMPv2 exception tags (0x80 noSuchObject, 0x81 noSuchInstance, 0x82 endOfMibView) and NULL (0x05)
		switch valTag {
		case 0x04:
			if s := sanitizeDeviceName(decodeNetworkBytes(valRaw)); s != "" {
				values[oidStr] = s
			}
		case 0x06:
			if decoded := decodeBEROidBytes(valRaw); decoded != "" {
				values[oidStr] = decoded
			}
		case 0x02, 0x41, 0x42, 0x43: // INTEGER, Counter32, Gauge32, TimeTicks
			if num, nOk := decodeBERUint64(valRaw); nOk {
				values[oidStr] = fmt.Sprintf("%d", num)
			}
		}
	}

	return isSnmp, isReport, errStatus, values, nil
}

func parseSnmpResponsePacket(packet []byte) (isSnmp bool, isReport bool, errStatus int, values map[string]string) {
	isSnmp, isReport, errStatus, values, _ = parseSnmpResponsePacketWithMeta(packet)
	return isSnmp, isReport, errStatus, values
}

func inferVendorFromSnmpFingerprint(sysObjectID, sysDescr string) (vendor string, modelHint string) {
	// 1. Parse enterprise PEN from 1.3.6.1.4.1.<PEN>...
	const penPrefix = "1.3.6.1.4.1."
	if strings.HasPrefix(sysObjectID, penPrefix) {
		rest := strings.TrimPrefix(sysObjectID, penPrefix)
		penStr := rest
		if dot := strings.IndexByte(rest, '.'); dot > 0 {
			penStr = rest[:dot]
		}
		var pen int
		if _, err := fmt.Sscanf(penStr, "%d", &pen); err == nil && pen > 0 {
			if v, ok := snmpEnterprisePENMap[pen]; ok {
				vendor = v
			}
		}
	}

	// 2. Refine vendor & model hint from sysDescr
	lower := strings.ToLower(sysDescr)
	switch {
	case strings.Contains(lower, "cisco") || strings.Contains(lower, "catalyst") || strings.Contains(lower, "nexus") || strings.Contains(lower, "ios"):
		if vendor == "" {
			vendor = "Cisco Systems"
		}
	case strings.Contains(lower, "aruba"):
		vendor = "HPE Aruba"
	case strings.Contains(lower, "procurve") || strings.Contains(lower, "hpe") || strings.Contains(lower, "comware"):
		if vendor == "" {
			vendor = "HPE"
		}
	case strings.Contains(lower, "mikrotik") || strings.Contains(lower, "routeros"):
		vendor = "MikroTik"
	case strings.Contains(lower, "ubiquiti") || strings.Contains(lower, "unifi") || strings.Contains(lower, "edgeswitch"):
		vendor = "Ubiquiti Inc."
	case strings.Contains(lower, "netgear"):
		vendor = "NETGEAR"
	case strings.Contains(lower, "tp-link") || strings.Contains(lower, "jetstream"):
		vendor = "TP-Link"
	case strings.Contains(lower, "d-link") || strings.Contains(lower, "dgs-") || strings.Contains(lower, "des-"):
		vendor = "D-Link"
	case strings.Contains(lower, "dasan"):
		vendor = "Dasan Networks"
	case strings.Contains(lower, "ubiquoss"):
		vendor = "Ubiquoss"
	case strings.Contains(lower, "handreamnet") || strings.Contains(lower, "subgate"):
		vendor = "HanDreamnet"
	case strings.Contains(lower, "piolink") || strings.Contains(lower, "tifront"):
		vendor = "Piolink"
	case strings.Contains(lower, "corecess"):
		vendor = "Corecess"
	case strings.Contains(lower, "soltech"):
		vendor = "SOLTECH"
	case strings.Contains(lower, "netis"):
		vendor = "netis (Netcore)"
	case strings.Contains(lower, "iptime") || strings.Contains(lower, "efm"):
		vendor = "EFM Networks (ipTIME)"
	case strings.Contains(lower, "allied telesis") || strings.Contains(lower, "alliedware"):
		vendor = "Allied Telesis"
	case strings.Contains(lower, "hirschmann") || strings.Contains(lower, "hios"):
		vendor = "Hirschmann / Belden"
	case strings.Contains(lower, "moxa"):
		vendor = "Moxa"
	case strings.Contains(lower, "antaira"):
		vendor = "Antaira Technologies"
	case strings.Contains(lower, "ruggedcom"):
		vendor = "Siemens RUGGEDCOM"
	case strings.Contains(lower, "teltonika") || strings.Contains(lower, "tswos"):
		vendor = "Teltonika Networks"
	case strings.Contains(lower, "grandstream") || strings.Contains(lower, "gwn78"):
		vendor = "Grandstream Networks"
	case strings.Contains(lower, "cambium") || strings.Contains(lower, "cnmatrix"):
		vendor = "Cambium Networks"
	case strings.Contains(lower, "lancom"):
		vendor = "LANCOM Systems"
	case strings.Contains(lower, "araknis"):
		vendor = "Araknis Networks (Snap One)"
	case strings.Contains(lower, "netonix"):
		vendor = "Netonix"
	case strings.Contains(lower, "alaxala"):
		vendor = "ALAXALA Networks"
	case strings.Contains(lower, "apresia"):
		vendor = "APRESIA Systems"
	case strings.Contains(lower, "vigorswitch") || strings.Contains(lower, "draytek"):
		vendor = "DrayTek"
	case strings.Contains(lower, "weidmuller") || strings.Contains(lower, "weidmüller"):
		vendor = "Weidmüller"
	case strings.Contains(lower, "harting") || strings.Contains(lower, "ha-vis"):
		vendor = "HARTING"
	case strings.Contains(lower, "kyland") || strings.Contains(lower, "sicom"):
		vendor = "Kyland Technology"
	case strings.Contains(lower, "raisecom") || strings.Contains(lower, "iscom"):
		vendor = "Raisecom"
	case strings.Contains(lower, "bdcom"):
		vendor = "BDCOM"
	case strings.Contains(lower, "ufispace"):
		vendor = "UfiSpace"
	case strings.Contains(lower, "ctc union"):
		vendor = "CTC Union"
	case strings.Contains(lower, "scalance") || strings.Contains(lower, "siemens"):
		vendor = "Siemens (SCALANCE)"
	case strings.Contains(lower, "edgecore") || strings.Contains(lower, "accton"):
		vendor = "Edgecore / Accton"
	case strings.Contains(lower, "planet"):
		vendor = "PLANET Technology"
	case strings.Contains(lower, "fsos") || strings.Contains(lower, "picos") || strings.Contains(lower, "fs.com"):
		vendor = "FS.com"
	case strings.Contains(lower, "omniswitch") || strings.Contains(lower, "alcatel"):
		vendor = "Alcatel-Lucent Enterprise"
	case strings.Contains(lower, "ruijie") || strings.Contains(lower, "reyee"):
		vendor = "Ruijie Networks"
	case strings.Contains(lower, "yamaha") || strings.Contains(lower, "swx"):
		vendor = "Yamaha"
	case strings.Contains(lower, "westermo") || strings.Contains(lower, "weos"):
		vendor = "Westermo"
	case strings.Contains(lower, "engenius"):
		vendor = "EnGenius / Senao"
	case strings.Contains(lower, "zte") || strings.Contains(lower, "zxr10"):
		vendor = "ZTE"
	case strings.Contains(lower, "zyxel"):
		vendor = "ZyXEL"
	case strings.Contains(lower, "eltex"):
		vendor = "Eltex"
	case strings.Contains(lower, "juniper") || strings.Contains(lower, "junos"):
		vendor = "Juniper Networks"
	case strings.Contains(lower, "fortinet") || strings.Contains(lower, "fortigate") || strings.Contains(lower, "fortiswitch"):
		vendor = "Fortinet"
	case strings.Contains(lower, "fluke") || strings.Contains(lower, "netally") || strings.Contains(lower, "linkrunner") || strings.Contains(lower, "etherscope") || strings.Contains(lower, "linkiq") || strings.Contains(lower, "linksprinter"):
		vendor = "Fluke Networks / NetAlly"
	case strings.Contains(lower, "synology"):
		vendor = "Synology Inc."
	case strings.Contains(lower, "qnap"):
		vendor = "QNAP Systems"
	}

	if sysDescr != "" {
		modelHint = truncateUTF8(sanitizeDeviceName(sysDescr), 64)
	}
	return vendor, modelHint
}

func probeSNMPHostFingerprint(ctx context.Context, ip string, timeoutMs int, extraCommunities []string) SnmpSwitchFingerprint {
	return probeSNMPHostFingerprintOnPort(ctx, ip, 161, timeoutMs, extraCommunities)
}

func probeSNMPHostFingerprintOnPort(ctx context.Context, ip string, port int, timeoutMs int, extraCommunities []string) SnmpSwitchFingerprint {
	fp := SnmpSwitchFingerprint{
		AuthStatus: "none",
	}
	if port <= 0 {
		port = 161
	}
	if timeoutMs < 120 {
		timeoutMs = 120
	} else if timeoutMs > 1200 {
		timeoutMs = 1200
	}

	dialer := &net.Dialer{Timeout: time.Duration(timeoutMs) * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "udp", net.JoinHostPort(ip, fmt.Sprintf("%d", port)))
	if err != nil {
		return fp
	}
	defer conn.Close()

	// Candidate community order: vault/custom communities first, then default "public"
	seenComm := make(map[string]bool)
	var communities []string
	for _, c := range extraCommunities {
		trimmed := strings.TrimSpace(c)
		if trimmed != "" && !seenComm[trimmed] {
			seenComm[trimmed] = true
			communities = append(communities, trimmed)
		}
	}
	if !seenComm["public"] {
		communities = append(communities, "public")
	}

	oids := [][]int{
		{1, 3, 6, 1, 2, 1, 1, 5, 0}, // sysName.0
		{1, 3, 6, 1, 2, 1, 1, 1, 0}, // sysDescr.0
		{1, 3, 6, 1, 2, 1, 1, 2, 0}, // sysObjectID.0
		{1, 3, 6, 1, 2, 1, 1, 3, 0}, // sysUpTimeInstance
		{1, 3, 6, 1, 2, 1, 2, 1, 0}, // ifNumber.0
	}
	buf := make([]byte, 2048)

	// Send candidate SNMPv2c/v1 GETs + SNMPv3 EngineID discovery in a single UDP burst
	// so dead/unresponsive IPs pay at most 1 timeout window instead of 3-5 sequential waits.
	reqCounter := int32(0x13370001)
	for idx, comm := range communities {
		if ctx.Err() != nil {
			return fp
		}
		reqCounter++
		pktV2 := buildSnmpGetPacket(1, comm, reqCounter, oids)
		if _, wErr := conn.Write(pktV2); wErr != nil {
			return fp
		}
		// Include SNMPv1 fallback for primary community (or explicit custom communities)
		if idx == 0 {
			reqCounter++
			pktV1 := buildSnmpGetPacket(0, comm, reqCounter, oids)
			_, _ = conn.Write(pktV1)
		}
	}
	if ctx.Err() == nil {
		_, _ = conn.Write(buildSnmpV3DiscoveryPacket())
	}

	stopWatch := context.AfterFunc(ctx, func() {
		_ = conn.SetReadDeadline(time.Now())
	})
	defer stopWatch()

	deadline := time.Now().Add(time.Duration(timeoutMs) * time.Millisecond)
	_ = conn.SetReadDeadline(deadline)

	for {
		if ctx.Err() != nil {
			return fp
		}
		n, rErr := conn.Read(buf)
		if rErr != nil || n < 12 {
			break
		}
		isSnmp, isReport, errStatus, vals, engineID := parseSnmpResponsePacketWithMeta(buf[:n])
		if !isSnmp {
			continue
		}
		fp.Udp161Open = true
		if len(engineID) > 0 && fp.EngineIDHex == "" {
			fp.EngineIDHex = fmt.Sprintf("%x", engineID)
			if pen, engVendor := parseSnmpV3EngineID(engineID); pen > 0 {
				fp.EnginePEN = pen
				if fp.Vendor == "" && engVendor != "" {
					fp.Vendor = engVendor
				}
			}
		}
		if !isReport && len(vals) > 0 {
			fp.SysName = vals[oidSysName]
			fp.SysDescr = vals[oidSysDescr]
			fp.SysObjectID = vals[oidSysObjectID]
			if ticksStr := vals[oidSysUpTime]; ticksStr != "" {
				var ticks uint64
				if _, err := fmt.Sscanf(ticksStr, "%d", &ticks); err == nil && ticks > 0 {
					fp.UptimeSeconds = ticks / 100
				}
			}
			if ifNumStr := vals[oidIfNumber]; ifNumStr != "" {
				var ifNum int
				if _, err := fmt.Sscanf(ifNumStr, "%d", &ifNum); err == nil && ifNum > 0 && ifNum <= 4096 {
					fp.IfNumber = ifNum
				}
			}
			if fp.SysName != "" || fp.SysDescr != "" || fp.SysObjectID != "" {
				fp.AuthStatus = "matched"
				if v, mh := inferVendorFromSnmpFingerprint(fp.SysObjectID, fp.SysDescr); v != "" || mh != "" {
					if v != "" {
						fp.Vendor = v
					}
					fp.ModelHint = mh
				}
				return fp
			}
		}
		if isReport || errStatus != 0 {
			if fp.AuthStatus == "none" {
				fp.AuthStatus = "auth_required"
			}
			// Wait only a brief grace window in case a matched community response is also in flight
			graceDeadline := time.Now().Add(35 * time.Millisecond)
			if graceDeadline.Before(deadline) {
				deadline = graceDeadline
				_ = conn.SetReadDeadline(deadline)
			}
		}
	}

	return fp
}

func resolveSNMPNameFast(ctx context.Context, ip string, timeoutMs int) string {
	fp := probeSNMPHostFingerprint(ctx, ip, timeoutMs, nil)
	if fp.SysName != "" {
		return fp.SysName
	}
	return ""
}

// ============================================================================
// 7. HTTP/HTTPS Web Title & TLS Certificate Common Name (CN)
// Resolves Router Admin Pages, Web Cameras, Synology NAS, Network Devices
// ============================================================================

func resolveWebNameFast(ctx context.Context, ip string, openPorts []int, timeoutMs int) string {
	title, _, _ := resolveWebDetails(ctx, ip, openPorts, timeoutMs)
	return title
}

func resolveWebDetails(ctx context.Context, ip string, openPorts []int, timeoutMs int) (string, string, string) {
	candidatePorts := []int{80, 443, 8080, 8443, 5000}
	var testPorts []int

	if openPorts != nil {
		for _, p := range openPorts {
			for _, cp := range candidatePorts {
				if p == cp {
					testPorts = append(testPorts, p)
					break
				}
			}
		}
		if len(testPorts) == 0 {
			return "", "", ""
		}
	} else {
		testPorts = []int{80}
	}

	parsedIP := net.ParseIP(strings.TrimSpace(ip))
	if parsedIP == nil || parsedIP.To4() == nil {
		return "", "", ""
	}
	targetIP := parsedIP.To4().String()

	customTransport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
		DialContext: (&net.Dialer{
			Timeout: time.Duration(timeoutMs) * time.Millisecond,
		}).DialContext,
	}
	defer customTransport.CloseIdleConnections()

	client := &http.Client{
		Transport: customTransport,
		Timeout:   time.Duration(timeoutMs) * time.Millisecond,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}

	var bestTitle string
	var headerParts []string
	var tlsParts []string
	seenHeader := make(map[string]bool)
	addHeaderPart := func(part string) {
		part = sanitizeDeviceName(part)
		if part == "" || seenHeader[strings.ToLower(part)] {
			return
		}
		seenHeader[strings.ToLower(part)] = true
		headerParts = append(headerParts, truncateUTF8(part, 80))
	}

	for _, port := range testPorts {
		scheme := "http"
		if port == 443 || port == 8443 {
			scheme = "https"
		}
		targetURL := fmt.Sprintf("%s://%s:%d", scheme, targetIP, port)
		req, err := http.NewRequestWithContext(ctx, "GET", targetURL, nil)
		if err != nil {
			continue
		}
		req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")

		resp, err := client.Do(req)
		if err != nil {
			continue
		}

		// Capture Server, X-Powered-By, WWW-Authenticate realm headers
		if srv := resp.Header.Get("Server"); srv != "" {
			addHeaderPart("Server: " + srv)
		}
		if xpb := resp.Header.Get("X-Powered-By"); xpb != "" {
			addHeaderPart("X-Powered-By: " + xpb)
		}
		if auth := resp.Header.Get("WWW-Authenticate"); auth != "" {
			if rm := reWWWAuthRealm.FindStringSubmatch(auth); len(rm) > 1 {
				addHeaderPart("Realm: " + rm[1])
			} else {
				addHeaderPart("Auth: " + auth)
			}
		}

		// Capture TLS Peer Certificate metadata WITHOUT discarding HTML <title> or headers
		var certCN string
		if resp.TLS != nil && len(resp.TLS.PeerCertificates) > 0 {
			cert := resp.TLS.PeerCertificates[0]
			if cert.Subject.CommonName != "" && !strings.EqualFold(cert.Subject.CommonName, "localhost") {
				certCN = sanitizeDeviceName(cert.Subject.CommonName)
				tlsParts = append(tlsParts, "CN="+certCN)
			}
			if len(cert.Subject.Organization) > 0 {
				org := sanitizeDeviceName(cert.Subject.Organization[0])
				if org != "" {
					tlsParts = append(tlsParts, "O="+org)
				}
			}
			if len(cert.Issuer.CommonName) > 0 {
				iss := sanitizeDeviceName(cert.Issuer.CommonName)
				if iss != "" && iss != certCN {
					tlsParts = append(tlsParts, "Issuer="+iss)
				}
			}
			if len(cert.DNSNames) > 0 {
				sanLimit := len(cert.DNSNames)
				if sanLimit > 3 {
					sanLimit = 3
				}
				tlsParts = append(tlsParts, "SAN="+strings.Join(cert.DNSNames[:sanLimit], ","))
			}
		}

		body, err := io.ReadAll(io.LimitReader(resp.Body, 16384))
		resp.Body.Close()
		if err == nil {
			if matches := reWebHTMLTitle.FindStringSubmatch(decodeNetworkBytes(body)); len(matches) > 1 {
				title := sanitizeDeviceName(matches[1])
				lowerTitle := strings.ToLower(title)
				isBogusTitle := title == "" ||
					strings.Contains(lowerTitle, "301 moved") ||
					strings.Contains(lowerTitle, "302 found") ||
					strings.Contains(lowerTitle, "307 temporary") ||
					strings.Contains(lowerTitle, "308 permanent") ||
					strings.Contains(lowerTitle, "404 not found") ||
					strings.Contains(lowerTitle, "403 forbidden") ||
					strings.Contains(lowerTitle, "401 unauthorized") ||
					lowerTitle == "object moved" ||
					lowerTitle == "redirecting" ||
					lowerTitle == "document" ||
					lowerTitle == "index"
				if !isBogusTitle {
					bestTitle = truncateUTF8(title, 48)
				}
			}
		}
		if bestTitle == "" && certCN != "" && !strings.Contains(certCN, "*") {
			bestTitle = truncateUTF8(certCN, 48)
		}
		// Only break early once we also have TLS cert info OR no HTTPS ports remain to inspect
		hasHttpsPending := false
		if len(tlsParts) == 0 {
			for _, p := range testPorts {
				if (p == 443 || p == 8443) && p != port && scheme != "https" {
					hasHttpsPending = true
					break
				}
			}
		}
		if bestTitle != "" && len(headerParts) > 0 && !hasHttpsPending {
			break
		}
	}

	return bestTitle, truncateUTF8(strings.Join(headerParts, " | "), 240), truncateUTF8(strings.Join(tlsParts, " | "), 240)
}

// resolveSSHBannerFast reads the non-intrusive SSH greeting line when port 22 is open.
func resolveSSHBannerFast(ctx context.Context, ip string, openPorts []int, timeoutMs int) string {
	has22 := false
	for _, p := range openPorts {
		if p == 22 {
			has22 = true
			break
		}
	}
	if !has22 {
		return ""
	}
	tMs := timeoutMs
	if tMs > 350 {
		tMs = 350
	}
	dialer := &net.Dialer{Timeout: time.Duration(tMs) * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "tcp", net.JoinHostPort(ip, "22"))
	if err != nil {
		return ""
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(time.Duration(tMs) * time.Millisecond))
	stopWatch := context.AfterFunc(ctx, func() {
		_ = conn.SetReadDeadline(time.Now())
	})
	defer stopWatch()

	buf := make([]byte, 256)
	n, err := conn.Read(buf)
	if err != nil || n == 0 {
		return ""
	}
	line := strings.SplitN(decodeNetworkBytes(buf[:n]), "\n", 2)[0]
	line = sanitizeDeviceName(line)
	if !strings.HasPrefix(line, "SSH-") {
		return ""
	}
	return truncateUTF8(line, 96)
}

func normalizeLldpMacHex(mac string) string {
	var b strings.Builder
	for i := 0; i < len(mac); i++ {
		c := mac[i]
		if (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F') {
			b.WriteByte(c)
		}
	}
	return strings.ToUpper(b.String())
}

func lookupLldpCapabilitiesForHost(ip string) []string {
	return lookupLldpCapabilitiesForDevice(ip, "")
}

func lookupLldpCapabilitiesForDevice(ip, mac string) []string {
	normMac := normalizeLldpMacHex(mac)
	if ip == "" && normMac == "" {
		return nil
	}
	neighbors := snapshotL2RingCache(time.Now().UnixMilli())
	seen := make(map[string]bool)
	var caps []string
	for _, n := range neighbors {
		ipMatch := ip != "" && n.ManagementIP == ip
		macMatch := normMac != "" && len(normMac) >= 12 && normalizeLldpMacHex(n.SourceMAC) == normMac
		if !ipMatch && !macMatch {
			continue
		}
		for _, c := range n.SystemCapabilities {
			if c != "" && !seen[c] {
				seen[c] = true
				caps = append(caps, c)
			}
		}
		if n.MedDeviceClass != "" && !seen["MED:"+n.MedDeviceClass] {
			seen["MED:"+n.MedDeviceClass] = true
			caps = append(caps, "MED:"+n.MedDeviceClass)
		}
	}
	return caps
}

// ============================================================================
// 8. Reverse DNS PTR Query
// Resolves Local Router DHCP Reservations & Domain Names
// ============================================================================

func resolveDNSNameFast(ctx context.Context, ip string) string {
	resolver := &net.Resolver{}
	names, err := resolver.LookupAddr(ctx, ip)
	if err == nil && len(names) > 0 {
		clean := sanitizeDeviceName(names[0])
		if clean != "" {
			return clean
		}
	}
	return ""
}

// ============================================================================
// 9. Master Multi-Protocol Parallel Device Name Resolution Orchestrator
// ============================================================================

// ResolveDeviceNamesParallel concurrently probes all 7 protocols and arbitrates the best name
func ResolveDeviceNamesParallel(ctx context.Context, ip string, openPorts []int, timeoutMs int) NameResolutionResult {
	return ResolveDeviceNamesParallelWithHints(ctx, ip, openPorts, timeoutMs, nil, nil)
}

func ResolveDeviceNamesParallelWithHints(ctx context.Context, ip string, openPorts []int, timeoutMs int, extraSnmpCommunities []string, preSnmpFP *SnmpSwitchFingerprint) NameResolutionResult {
	if timeoutMs < 250 {
		timeoutMs = 250
	}
	if timeoutMs > 2000 {
		timeoutMs = 2000
	}

	resCtx, cancel := context.WithTimeout(ctx, time.Duration(timeoutMs)*time.Millisecond)
	defer cancel()

	var wg sync.WaitGroup
	var mu sync.Mutex
	sources := make(map[string]string)

	recordResult := func(source, name string) {
		name = sanitizeDeviceName(name)
		if name == "" {
			return
		}
		mu.Lock()
		sources[source] = name
		mu.Unlock()
	}

	// 1. SMB NTLM Challenge (Port 445)
	var smbOsInfo string
	wg.Add(1)
	go func() {
		defer wg.Done()
		name, osInfo := resolveSMBDetails(resCtx, ip, timeoutMs)
		if name != "" {
			recordResult(NameSourceSMB, name)
		}
		if osInfo != "" {
			mu.Lock()
			smbOsInfo = osInfo
			mu.Unlock()
		}
	}()

	// 2. NetBIOS Direct UDP 137
	wg.Add(1)
	go func() {
		defer wg.Done()
		if name := resolveNetBIOSNameFast(resCtx, ip, timeoutMs); name != "" {
			recordResult(NameSourceNetBIOS, name)
		}
	}()

	// 3. mDNS / Bonjour (UDP 5353) - preserve services & TXT model
	var mdnsServices []string
	var mdnsTxtModel string
	wg.Add(1)
	go func() {
		defer wg.Done()
		host, txtModel, services := resolveMDNSDetails(resCtx, ip, timeoutMs)
		if host != "" {
			recordResult(NameSourceMDNS, host)
		} else if txtModel != "" {
			recordResult(NameSourceMDNS, txtModel)
		}
		mu.Lock()
		if txtModel != "" {
			mdnsTxtModel = txtModel
		}
		if len(services) > 0 {
			mdnsServices = services
		}
		mu.Unlock()
	}()

	// 4. WS-Discovery (UDP 3702) - preserve ONVIF hardware & Types
	var wsdInfo string
	wg.Add(1)
	go func() {
		defer wg.Done()
		name, info := resolveWSDDetails(resCtx, ip, timeoutMs)
		if name != "" {
			recordResult(NameSourceWSD, name)
		}
		if info != "" {
			mu.Lock()
			wsdInfo = info
			mu.Unlock()
		}
	}()

	// 5. SSDP / UPnP (UDP 1900) - preserve deviceType & ServerHeader
	var upnpMfr, upnpModel, upnpDeviceType, upnpServerHeader string
	wg.Add(1)
	go func() {
		defer wg.Done()
		upnpDet := resolveUPnPExtended(resCtx, ip, timeoutMs)
		if upnpDet.BestName != "" {
			recordResult(NameSourceUPnP, upnpDet.BestName)
		}
		mu.Lock()
		if upnpDet.Manufacturer != "" {
			upnpMfr = upnpDet.Manufacturer
		}
		if upnpDet.ModelName != "" {
			upnpModel = upnpDet.ModelName
		}
		if upnpDet.DeviceType != "" {
			upnpDeviceType = upnpDet.DeviceType
		}
		if upnpDet.ServerHeader != "" {
			upnpServerHeader = upnpDet.ServerHeader
		}
		mu.Unlock()
	}()

	// 6. SNMP Multi-OID Probe (UDP 161)
	var snmpFP SnmpSwitchFingerprint
	wg.Add(1)
	go func() {
		defer wg.Done()
		if preSnmpFP != nil && preSnmpFP.Udp161Open {
			snmpFP = *preSnmpFP
		} else {
			snmpFP = probeSNMPHostFingerprint(resCtx, ip, timeoutMs, extraSnmpCommunities)
		}
		if snmpFP.SysName != "" {
			recordResult(NameSourceSNMP, snmpFP.SysName)
		}
	}()

	// 7. Reverse DNS PTR
	wg.Add(1)
	go func() {
		defer wg.Done()
		if name := resolveDNSNameFast(resCtx, ip); name != "" {
			recordResult(NameSourceDNS, name)
		}
	}()

	// 8. Web Title, HTTP Headers & TLS Certificate Metadata
	var httpHeaders, tlsCertInfo string
	wg.Add(1)
	go func() {
		defer wg.Done()
		title, hdrs, tlsInfo := resolveWebDetails(resCtx, ip, openPorts, timeoutMs)
		if title != "" {
			recordResult(NameSourceWeb, title)
		}
		mu.Lock()
		httpHeaders = hdrs
		tlsCertInfo = tlsInfo
		mu.Unlock()
	}()

	// 9. SSH Greeting Banner (only when TCP 22 is open)
	var sshBanner string
	wg.Add(1)
	go func() {
		defer wg.Done()
		if b := resolveSSHBannerFast(resCtx, ip, openPorts, timeoutMs); b != "" {
			mu.Lock()
			sshBanner = b
			mu.Unlock()
		}
	}()

	wg.Wait()

	// Priority Arbitration Matrix:
	// SMB > NetBIOS > mDNS > WSD > UPnP > SNMP > DNS > Web
	priorityList := []string{
		NameSourceSMB,
		NameSourceNetBIOS,
		NameSourceMDNS,
		NameSourceWSD,
		NameSourceUPnP,
		NameSourceSNMP,
		NameSourceDNS,
		NameSourceWeb,
	}

	var bestName string
	var primarySource string = NameSourceUnknown

	for _, p := range priorityList {
		if val, exists := sources[p]; exists && val != "" {
			bestName = val
			primarySource = p
			break
		}
	}

	var realVendor, deviceModel, vendorSource string
	if upnpMfr != "" {
		realVendor = upnpMfr
		vendorSource = NameSourceUPnP
		deviceModel = upnpModel
	}

	if realVendor == "" && snmpFP.Vendor != "" {
		realVendor = snmpFP.Vendor
		vendorSource = NameSourceSNMP
		if deviceModel == "" && snmpFP.ModelHint != "" {
			deviceModel = snmpFP.ModelHint
		}
	}

	// mDNS manufacturer heuristic fallback
	if realVendor == "" {
		if mdnsName, exists := sources[NameSourceMDNS]; exists && mdnsName != "" {
			lowerMdns := strings.ToLower(mdnsName)
			if strings.Contains(lowerMdns, "iphone") || strings.Contains(lowerMdns, "ipad") || strings.Contains(lowerMdns, "macbook") || strings.Contains(lowerMdns, "imac") || strings.Contains(lowerMdns, "apple") {
				realVendor = "Apple Inc."
				vendorSource = NameSourceMDNS
			} else if strings.Contains(lowerMdns, "synology") || strings.Contains(lowerMdns, "diskstation") {
				realVendor = "Synology Inc."
				vendorSource = NameSourceMDNS
			} else if strings.Contains(lowerMdns, "canon") {
				realVendor = "Canon Inc."
				vendorSource = NameSourceMDNS
			} else if strings.Contains(lowerMdns, "epson") {
				realVendor = "Seiko Epson Corp."
				vendorSource = NameSourceMDNS
			} else if strings.Contains(lowerMdns, "samsung") {
				realVendor = "Samsung Electronics"
				vendorSource = NameSourceMDNS
			} else if strings.Contains(lowerMdns, "lg-") || strings.Contains(lowerMdns, "lge") || strings.Contains(lowerMdns, "webos") || (strings.Contains(lowerMdns, "lg") && (strings.Contains(lowerMdns, "tv") || strings.Contains(lowerMdns, "electronics"))) {
				realVendor = "LG Electronics"
				vendorSource = NameSourceMDNS
			}
		}
	}

	var snmpFPPtr *SnmpSwitchFingerprint
	if snmpFP.Udp161Open {
		copied := snmpFP
		snmpFPPtr = &copied
	}

	if deviceModel == "" && mdnsTxtModel != "" {
		deviceModel = mdnsTxtModel
	}
	if upnpServerHeader != "" {
		if httpHeaders != "" {
			httpHeaders = httpHeaders + " | SSDP-Server: " + upnpServerHeader
		} else {
			httpHeaders = "SSDP-Server: " + upnpServerHeader
		}
	}
	lldpCaps := lookupLldpCapabilitiesForHost(ip)

	return NameResolutionResult{
		BestName:         bestName,
		PrimarySource:    primarySource,
		HostnameSources:  sources,
		RealVendor:       realVendor,
		DeviceModel:      deviceModel,
		VendorSource:     vendorSource,
		SnmpFingerprint:  snmpFPPtr,
		HttpHeaders:      truncateUTF8(httpHeaders, 320),
		TlsCertInfo:      tlsCertInfo,
		MdnsServices:     mdnsServices,
		WsdInfo:          wsdInfo,
		UpnpDeviceType:   upnpDeviceType,
		SmbOsInfo:        smbOsInfo,
		SshBanner:        sshBanner,
		LldpCapabilities: lldpCaps,
	}
}
