//go:build windows
// +build windows

package main

import (
	"context"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unsafe"
)

var (
	pktmonOpMu       sync.Mutex
	pktmonAvailOnce  sync.Once
	pktmonAvailCache bool

	procIcmpCreateFile  = modiphlpapi.NewProc("IcmpCreateFile")
	procIcmpCloseHandle = modiphlpapi.NewProc("IcmpCloseHandle")
	procIcmpSendEcho    = modiphlpapi.NewProc("IcmpSendEcho")
)

type winIPOptionInfo struct {
	Ttl         byte
	Tos         byte
	Flags       byte
	OptionsSize byte
	OptionsData uintptr
}

type winIcmpEchoReply struct {
	Address       uint32
	Status        uint32
	RoundTripTime uint32
	DataSize      uint16
	Reserved      uint16
	Data          uintptr
	Options       winIPOptionInfo
}

func isPktmonAvailable() bool {
	pktmonAvailOnce.Do(func() {
		exe := resolveWindowsSystemExe("pktmon.exe")
		if exe == "" {
			pktmonAvailCache = false
			return
		}
		if st, err := os.Stat(exe); err == nil && !st.IsDir() {
			pktmonAvailCache = true
			return
		}
		pktmonAvailCache = false
	})
	return pktmonAvailCache
}

func runPktmonCmd(ctx context.Context, args ...string) ([]byte, error) {
	cmd := newPlatformSystemCmd(ctx, "pktmon.exe", args...)
	hideWindow(cmd)
	return cmd.CombinedOutput()
}

func cleanupPktmonTraceAndFilters() {
	cleanCtx, cancel := context.WithTimeout(context.Background(), 2500*time.Millisecond)
	defer cancel()
	_, _ = runPktmonCmd(cleanCtx, "stop")
	_, _ = runPktmonCmd(cleanCtx, "filter", "remove")
}

// captureWindowsPktMonL2Frames uses Windows OS-signed kernel Packet Monitor (PktMon.sys)
// to capture LLDP/CDP/EDP/FDP frames without Npcap. Requires Administrator privileges.
func captureWindowsPktMonL2Frames(ctx context.Context, durationMs int, adapterHint string) ([]rawL2CaptureFrame, string, string) {
	if !isPktmonAvailable() {
		return nil, "npcap_required", "Windows PktMon subsystem not found on this OS build"
	}
	if !isRunningAsAdmin() {
		return nil, "permission_required", "Built-in Windows PktMon capture requires Administrator elevation"
	}

	pktmonOpMu.Lock()
	defer pktmonOpMu.Unlock()

	statusCtx, statusCancel := context.WithTimeout(ctx, 1800*time.Millisecond)
	statusOut, _ := runPktmonCmd(statusCtx, "status")
	statusCancel()
	if parsePktmonRunningStatus(string(statusOut)) {
		return nil, "pktmon_busy", "An external PktMon session is already running on this host"
	}

	tmpDir, err := os.MkdirTemp("", "gridscan-pktmon-*")
	if err != nil {
		return nil, "error", fmt.Sprintf("Failed to allocate PktMon workspace: %v", err)
	}
	defer os.RemoveAll(tmpDir)

	etlPath := filepath.Join(tmpDir, "l2cap.etl")
	pcapPath := filepath.Join(tmpDir, "l2cap.pcap")
	txtPath := filepath.Join(tmpDir, "l2cap.txt")

	// Guarantee full cleanup of filters and active trace on any exit path
	started := false
	defer func() {
		if started {
			cleanupPktmonTraceAndFilters()
		} else {
			cleanCtx, cancel := context.WithTimeout(context.Background(), 1500*time.Millisecond)
			_, _ = runPktmonCmd(cleanCtx, "filter", "remove")
			cancel()
		}
	}()

	setupCtx, setupCancel := context.WithTimeout(ctx, 3000*time.Millisecond)
	_, _ = runPktmonCmd(setupCtx, "filter", "remove")

	macFilters := []struct {
		name string
		mac  string
	}{
		{name: "GridLLDP", mac: "01-80-C2-00-00-0E"},
		{name: "GridLLDPAll", mac: "01-80-C2-00-00-03"},
		{name: "GridLLDPBridge", mac: "01-80-C2-00-00-00"},
		{name: "GridCDP", mac: "01-00-0C-CC-CC-CC"},
		{name: "GridEDP", mac: "00-E0-2B-00-00-00"},
		{name: "GridFDP", mac: "01-E0-52-CC-CC-CC"},
	}
	addedFilter := false
	for _, f := range macFilters {
		if _, fErr := runPktmonCmd(setupCtx, "filter", "add", f.name, "-m", f.mac); fErr == nil {
			addedFilter = true
		}
	}
	setupCancel()
	if !addedFilter {
		return nil, "error", "Failed to register PktMon L2 multicast filters"
	}

	startCtx, startCancel := context.WithTimeout(ctx, 3000*time.Millisecond)
	startOut, startErr := runPktmonCmd(
		startCtx,
		"start",
		"--capture",
		"--pkt-size", "1536",
		"--comp", "nics",
		"--file-size", "8",
		"--file-name", etlPath,
	)
	startCancel()
	if startErr != nil {
		return nil, "error", fmt.Sprintf("Failed to start PktMon capture: %v (%s)", startErr, strings.TrimSpace(string(startOut)))
	}
	started = true

	listenTimer := time.NewTimer(time.Duration(durationMs) * time.Millisecond)
	select {
	case <-ctx.Done():
		listenTimer.Stop()
	case <-listenTimer.C:
	}

	// Stop trace immediately before ETL conversion
	cleanupPktmonTraceAndFilters()
	started = false

	var frames []rawL2CaptureFrame
	pcapCtx, pcapCancel := context.WithTimeout(context.Background(), 4000*time.Millisecond)
	_, etl2pcapErr := runPktmonCmd(pcapCtx, "etl2pcap", etlPath, "--out", pcapPath)
	pcapCancel()
	if etl2pcapErr == nil {
		if rawPcap, rErr := os.ReadFile(pcapPath); rErr == nil && len(rawPcap) > 0 {
			frames = parsePcapL2Frames(rawPcap, "builtin_pktmon")
		}
	}

	// Fallback to `pktmon format --hex` for older Windows 10 builds without etl2pcap
	if len(frames) == 0 {
		fmtCtx, fmtCancel := context.WithTimeout(context.Background(), 4000*time.Millisecond)
		_, fmtErr := runPktmonCmd(fmtCtx, "format", etlPath, "--hex", "-o", txtPath)
		if fmtErr != nil {
			_, fmtErr = runPktmonCmd(fmtCtx, "format", etlPath, "-o", txtPath)
		}
		fmtCancel()
		if fmtErr == nil {
			if rawTxt, rErr := os.ReadFile(txtPath); rErr == nil && len(rawTxt) > 0 {
				frames = parsePktmonFormatHexFrames(string(rawTxt), "builtin_pktmon")
			}
		}
	}

	if len(frames) == 0 {
		return nil, "no_frames", ""
	}

	ifaces := getAllInterfaces()
	defaultIP, _ := getLocalIP()
	defName, defIP, defMAC := resolveInterfaceMetaByIPOrName(defaultIP, adapterHint, ifaces)
	for i := range frames {
		if frames[i].AdapterName == "" {
			frames[i].AdapterName = defName
			frames[i].AdapterIP = defIP
			frames[i].AdapterMAC = defMAC
		}
		frames[i].CaptureBackend = "builtin_pktmon"
	}

	return frames, "ok", ""
}

// probeHostLiveIcmpProfile measures live ICMP reply TTL and RTT telemetry on Windows
// via iphlpapi.dll IcmpSendEcho (requires zero kernel driver installation).
func probeHostLiveIcmpProfile(targetIP string, timeoutMs int) (ttl int, rttSamples []float64, ok bool) {
	if procIcmpCreateFile.Find() != nil || procIcmpSendEcho.Find() != nil || procIcmpCloseHandle.Find() != nil {
		return 0, nil, false
	}
	parsed := net.ParseIP(strings.TrimSpace(targetIP)).To4()
	if parsed == nil {
		return 0, nil, false
	}
	destAddr := uint32(parsed[0]) | uint32(parsed[1])<<8 | uint32(parsed[2])<<16 | uint32(parsed[3])<<24

	hIcmp, _, _ := procIcmpCreateFile.Call()
	if hIcmp == 0 || hIcmp == ^uintptr(0) {
		return 0, nil, false
	}
	defer procIcmpCloseHandle.Call(hIcmp)

	if timeoutMs < 150 {
		timeoutMs = 150
	} else if timeoutMs > 1200 {
		timeoutMs = 1200
	}

	sendData := []byte("GridIPScan2ICMP")
	replyBuf := make([]byte, unsafe.Sizeof(winIcmpEchoReply{})+uintptr(len(sendData))+64)

	for i := 0; i < 3; i++ {
		t0 := time.Now()
		ret, _, _ := procIcmpSendEcho.Call(
			hIcmp,
			uintptr(destAddr),
			uintptr(unsafe.Pointer(&sendData[0])),
			uintptr(len(sendData)),
			0,
			uintptr(unsafe.Pointer(&replyBuf[0])),
			uintptr(len(replyBuf)),
			uintptr(timeoutMs),
		)
		if ret > 0 {
			reply := (*winIcmpEchoReply)(unsafe.Pointer(&replyBuf[0]))
			if reply.Status == 0 {
				if ttl == 0 && reply.Options.Ttl > 0 {
					ttl = int(reply.Options.Ttl)
				}
				elapsedMs := float64(time.Since(t0).Microseconds()) / 1000.0
				if reply.RoundTripTime > 0 && elapsedMs < float64(reply.RoundTripTime) {
					elapsedMs = float64(reply.RoundTripTime)
				}
				rttSamples = append(rttSamples, elapsedMs)
				ok = true
			}
		}
	}
	return ttl, rttSamples, ok
}
