//go:build windows
// +build windows

package main

func capturePlatformL2NeighborFrames(durationMs int, adapterHint string) ([]rawL2CaptureFrame, string, bool, string) {
	return tryNativePcapCaptureL2Frames(durationMs, adapterHint)
}
