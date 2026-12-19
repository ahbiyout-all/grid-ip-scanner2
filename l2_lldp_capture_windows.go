//go:build windows
// +build windows

package main

import (
	"context"
	"time"
)

func capturePlatformL2NeighborFrames(durationMs int, adapterHint string) ([]rawL2CaptureFrame, string, bool, string) {
	// 1. Prefer high-speed Npcap capture when installed and DLL-loaded
	frames, status, npcapReady, errMsg := tryNativePcapCaptureL2Frames(durationMs, adapterHint)
	if npcapReady {
		for i := range frames {
			frames[i].CaptureBackend = "npcap_raw"
		}
		return frames, status, true, errMsg
	}

	// 2. Built-in Windows OS-signed kernel PktMon fallback (no external driver install required)
	if !isPktmonAvailable() {
		return frames, status, false, errMsg
	}
	if !isRunningAsAdmin() {
		return nil, "permission_required", false, "Npcap 미설치 환경에서는 관리자 권한으로 실행 시 Windows 내장 PktMon L2 캡처 엔진이 자동 활성화됩니다."
	}

	// Capture in responsive chunks (5s slices up to requested durationMs) so switches
	// beaconing early are surfaced immediately instead of waiting a full 30s window.
	if durationMs < 1500 {
		durationMs = 1500
	}
	remaining := durationMs
	for remaining > 0 {
		sliceMs := remaining
		if sliceMs > 5500 && remaining > 7500 {
			sliceMs = 5500
		}
		ctx, cancel := context.WithTimeout(context.Background(), time.Duration(sliceMs+7000)*time.Millisecond)
		pktFrames, pktStatus, pktErr := captureWindowsPktMonL2Frames(ctx, sliceMs, adapterHint)
		cancel()

		if pktStatus == "ok" && len(pktFrames) > 0 {
			return pktFrames, "ok", false, ""
		}
		if pktStatus == "permission_required" || pktStatus == "pktmon_busy" {
			return nil, pktStatus, false, pktErr
		}
		if pktStatus == "error" && remaining == durationMs {
			return nil, "error", false, pktErr
		}
		remaining -= sliceMs
	}

	return nil, "no_frames", false, ""
}
