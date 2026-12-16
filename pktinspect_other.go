//go:build !windows
// +build !windows

package main

func isPktmonAvailable() bool {
	return false
}

func probeHostLiveIcmpProfile(targetIP string, timeoutMs int) (int, []float64, bool) {
	return 0, nil, false
}
