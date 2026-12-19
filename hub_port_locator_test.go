package main

import "testing"

func TestIsSafeLocalBeaconIP(t *testing.T) {
	allowed := []string{
		"192.168.0.10",
		"10.20.30.40",
		"172.16.5.12",
		"172.31.255.1",
		"127.0.0.1",
		"169.254.12.34",
		" 192.168.1.50 ",
	}
	for _, raw := range allowed {
		ip, ok := isSafeLocalBeaconIP(raw)
		if !ok || ip == nil {
			t.Errorf("expected %q to be allowed as safe local beacon IP", raw)
		}
	}

	rejected := []string{
		"",
		"not-an-ip",
		"8.8.8.8",
		"1.1.1.1",
		"172.32.0.1",
		"172.15.255.255",
		"100.64.0.1",
		"224.0.0.1",
		"255.255.255.255",
		"::1",
		"fe80::1",
	}
	for _, raw := range rejected {
		if _, ok := isSafeLocalBeaconIP(raw); ok {
			t.Errorf("expected %q to be rejected for local beacon IP", raw)
		}
	}
}

func TestNormalizeBeaconPattern(t *testing.T) {
	cases := map[string]string{
		"double_blink":   "double_blink",
		" sos_pulse ":    "sos_pulse",
		"steady_fast":    "steady_fast",
		"":               "steady_fast",
		"unknown_rhythm": "steady_fast",
	}
	for input, want := range cases {
		if got := normalizeBeaconPattern(input); got != want {
			t.Errorf("normalizeBeaconPattern(%q) = %q, want %q", input, got, want)
		}
	}
}
