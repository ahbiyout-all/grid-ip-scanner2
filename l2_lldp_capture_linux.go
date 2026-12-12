//go:build linux
// +build linux

package main

import (
	"net"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

func htonsL2Port(v uint16) uint16 {
	var b [2]byte
	b[0] = byte(v >> 8)
	b[1] = byte(v)
	return *(*uint16)(unsafe.Pointer(&b[0]))
}

func capturePlatformL2NeighborFrames(durationMs int, adapterHint string) ([]rawL2CaptureFrame, string, bool, string) {
	proto := int(htonsL2Port(0x0003)) // ETH_P_ALL
	fd, err := syscall.Socket(syscall.AF_PACKET, syscall.SOCK_RAW, proto)
	if err != nil {
		msg := err.Error()
		if err == syscall.EPERM || err == syscall.EACCES || strings.Contains(strings.ToLower(msg), "operation not permitted") {
			return nil, "permission_required", false, "Raw AF_PACKET capture requires root or CAP_NET_RAW capability"
		}
		return nil, "error", false, msg
	}
	defer syscall.Close(fd)

	_ = syscall.SetNonblock(fd, true)

	ifIndexMeta := make(map[int]InterfaceInfo)
	for _, inf := range getAllInterfaces() {
		if sysIf, iErr := net.InterfaceByName(inf.Name); iErr == nil {
			ifIndexMeta[sysIf.Index] = inf
		}
	}

	deadline := time.Now().Add(time.Duration(durationMs) * time.Millisecond)
	buf := make([]byte, 2048)
	seen := make(map[string]bool)
	var frames []rawL2CaptureFrame

	for time.Now().Before(deadline) {
		n, sa, rErr := syscall.Recvfrom(fd, buf, 0)
		if rErr != nil {
			if rErr == syscall.EAGAIN || rErr == syscall.EWOULDBLOCK || rErr == syscall.EINTR {
				time.Sleep(25 * time.Millisecond)
				continue
			}
			break
		}
		if n < 18 {
			continue
		}

		// Strip up to 2 VLAN tags (802.1Q 0x8100 / 802.1ad 0x88A8) and match LLDP/CDP/EDP/FDP frames
		isLldpDst := buf[0] == 0x01 && buf[1] == 0x80 && buf[2] == 0xC2 &&
			buf[3] == 0x00 && buf[4] == 0x00 && (buf[5] == 0x0E || buf[5] == 0x03 || buf[5] == 0x00)
		isCdpDst := buf[0] == 0x01 && buf[1] == 0x00 && buf[2] == 0x0C &&
			buf[3] == 0xCC && buf[4] == 0xCC && buf[5] == 0xCC
		isEdpDst := buf[0] == 0x00 && buf[1] == 0xE0 && buf[2] == 0x2B &&
			buf[3] == 0x00 && buf[4] == 0x00 && buf[5] == 0x00
		isFdpDst := buf[0] == 0x01 && buf[1] == 0xE0 && buf[2] == 0x52 &&
			buf[3] == 0xCC && buf[4] == 0xCC && buf[5] == 0xCC

		off := 12
		for tagDepth := 0; tagDepth < 2 && off+4 <= n; tagDepth++ {
			tpid := (uint16(buf[off]) << 8) | uint16(buf[off+1])
			if tpid == 0x8100 || tpid == 0x88A8 {
				off += 4
			} else {
				break
			}
		}
		if off+2 > n {
			continue
		}
		ethType := (uint16(buf[off]) << 8) | uint16(buf[off+1])
		if ethType != 0x88CC && !isLldpDst && !isCdpDst && !isEdpDst && !isFdpDst {
			continue
		}

		aName := ""
		aIP := ""
		aMAC := ""
		if ll, ok := sa.(*syscall.SockaddrLinklayer); ok {
			if meta, exists := ifIndexMeta[ll.Ifindex]; exists {
				aName = meta.Name
				aIP = meta.IP
				aMAC = meta.MAC
			} else if nif, nErr := net.InterfaceByIndex(ll.Ifindex); nErr == nil {
				aName = nif.Name
				aMAC = strings.ToUpper(nif.HardwareAddr.String())
			}
		}

		if adapterHint != "" && aName != "" && !strings.EqualFold(aName, adapterHint) && aIP != adapterHint {
			continue
		}

		sig := aName + "|" + string(buf[:minInt(n, 160)])
		if seen[sig] {
			continue
		}
		seen[sig] = true

		copied := make([]byte, n)
		copy(copied, buf[:n])
		frames = append(frames, rawL2CaptureFrame{
			AdapterName: aName,
			AdapterIP:   aIP,
			AdapterMAC:  aMAC,
			RawBytes:    copied,
		})
		if len(frames) >= 8 {
			break
		}
	}

	if len(frames) == 0 {
		return nil, "no_frames", false, ""
	}
	return frames, "ok", false, ""
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
