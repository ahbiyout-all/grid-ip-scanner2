//go:build !windows
// +build !windows

package main

import (
	"sync/atomic"
	"testing"
)

func TestGetStorageBindingContextCacheReuse(t *testing.T) {
	dir := t.TempDir()

	otherStorageBindingCacheMu.Lock()
	delete(otherStorageBindingCache, dir)
	origProbe := otherStorageBindingProbeFn
	otherStorageBindingCacheMu.Unlock()

	defer func() {
		otherStorageBindingCacheMu.Lock()
		otherStorageBindingProbeFn = origProbe
		delete(otherStorageBindingCache, dir)
		otherStorageBindingCacheMu.Unlock()
	}()

	var calls int32
	otherStorageBindingCacheMu.Lock()
	otherStorageBindingProbeFn = func(absDir string) StorageBindingInfo {
		atomic.AddInt32(&calls, 1)
		return StorageBindingInfo{
			MediaType:        "fixed_disk",
			BusType:          "linux",
			DeviceLabel:      "Cached Test Disk",
			FingerprintHash:  "0123456789abcdef0123456789abcdef",
			FingerprintShort: "0123456789ab",
		}
	}
	otherStorageBindingCacheMu.Unlock()

	first := GetStorageBindingContext(dir)
	second := GetStorageBindingContext(dir)

	if first.FingerprintHash != second.FingerprintHash || first.DeviceLabel != "Cached Test Disk" {
		t.Fatalf("unexpected cached binding mismatch: first=%+v second=%+v", first, second)
	}
	if got := atomic.LoadInt32(&calls); got != 1 {
		t.Fatalf("expected underlying hardware probe to execute exactly once within TTL, got %d", got)
	}
}
