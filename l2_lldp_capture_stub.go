//go:build !windows && !linux
// +build !windows,!linux

package main

func capturePlatformL2NeighborFrames(durationMs int, adapterHint string) ([]rawL2CaptureFrame, string, bool, string) {
	return nil, "unsupported", false, "Passive L2 LLDP/CDP capture is supported on Windows (Npcap) and Linux (AF_PACKET)"
}
