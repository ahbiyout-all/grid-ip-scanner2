package main

import (
	"testing"
	"time"
)

func TestCIDRPlanChunkingAndTierGates(t *testing.T) {
	// 1. /22 yields 4 /24 blocks and 1,022 usable hosts
	plan22, err := ParseCIDRPlan("10.20.0.0/22", 1, 254)
	if err != nil {
		t.Fatalf("ParseCIDRPlan /22 failed: %v", err)
	}
	if plan22.NormalizedCIDR != "10.20.0.0/22" || plan22.TotalHosts != 1022 || len(plan22.Blocks) != 4 {
		t.Fatalf("unexpected /22 plan: %+v", plan22)
	}
	if plan22.Blocks[0].Subnet != "10.20.0" || plan22.Blocks[0].Start != 1 || plan22.Blocks[0].End != 255 {
		t.Fatalf("unexpected /22 block 0: %+v", plan22.Blocks[0])
	}
	if plan22.Blocks[3].Subnet != "10.20.3" || plan22.Blocks[3].Start != 0 || plan22.Blocks[3].End != 254 {
		t.Fatalf("unexpected /22 block 3: %+v", plan22.Blocks[3])
	}

	// 2. /23 yields 2 /24 blocks and 510 usable hosts
	plan23, err := ParseCIDRPlan("192.168.40.5/23", 1, 254)
	if err != nil {
		t.Fatalf("ParseCIDRPlan /23 failed: %v", err)
	}
	if plan23.NormalizedCIDR != "192.168.40.0/23" || plan23.TotalHosts != 510 || len(plan23.Blocks) != 2 {
		t.Fatalf("unexpected /23 plan: %+v", plan23)
	}

	// 3. /19 should be rejected
	if _, err := ParseCIDRPlan("10.0.0.0/19", 1, 254); err == nil {
		t.Fatalf("expected /19 to be rejected")
	}

	// 4. Tier checks
	freeSt := LicenseStatusResponse{Tier: "free", Features: freeFeatures()}
	proSt := LicenseStatusResponse{
		Tier: "pro",
		Features: LicenseFeatures{
			VisualGrid:      true,
			FastPing:        true,
			OUILookup:       true,
			VariableCidrPro: true,
			MaxCidrPrefix:   22,
		},
	}
	entSt := LicenseStatusResponse{
		Tier: "enterprise",
		Features: LicenseFeatures{
			VisualGrid:             true,
			FastPing:               true,
			OUILookup:              true,
			VariableCidrPro:        true,
			VariableCidrEnterprise: true,
			MaxCidrPrefix:          20,
		},
	}

	if ok, _, _ := CheckCIDRTierAllowed(plan23, freeSt); !ok {
		t.Fatalf("expected Free tier to allow /23")
	}
	if ok, req, _ := CheckCIDRTierAllowed(plan22, freeSt); ok || req != "pro" {
		t.Fatalf("expected Free tier to block /22 and require pro, got ok=%v req=%s", ok, req)
	}
	if ok, _, _ := CheckCIDRTierAllowed(plan22, proSt); !ok {
		t.Fatalf("expected Pro tier to allow /22")
	}

	plan20, err := ParseCIDRPlan("172.16.0.0/20", 1, 254)
	if err != nil {
		t.Fatalf("ParseCIDRPlan /20 failed: %v", err)
	}
	if plan20.TotalHosts != 4094 || len(plan20.Blocks) != 16 {
		t.Fatalf("unexpected /20 plan: total=%d blocks=%d", plan20.TotalHosts, len(plan20.Blocks))
	}
	if ok, req, _ := CheckCIDRTierAllowed(plan20, proSt); ok || req != "enterprise" {
		t.Fatalf("expected Pro tier to block /20 and require enterprise")
	}
	if ok, _, _ := CheckCIDRTierAllowed(plan20, entSt); !ok {
		t.Fatalf("expected Enterprise tier to allow /20")
	}
}

func TestTimelineStoreMutationsPersistenceAndFreeTruncation(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2026, 11, 20, 10, 0, 0, 0, time.UTC)
	ts := newTimelineStore(dir)
	ts.nowFunc = func() time.Time { return now }

	mac := "AA:BB:CC:11:22:33"

	// Sweep 1: FIRST_SEEN
	n := ts.IngestScanResults([]ScanResult{
		{IP: "192.168.1.50", Alive: true, Latency: 4, MAC: mac, Hostname: "workstation-1", Vendor: "Dell Inc.", OpenPorts: []int{22, 80}},
	})
	if n != 1 {
		t.Fatalf("expected 1 FIRST_SEEN event, got %d", n)
	}

	// Sweep 2 (+2h): port 443 opened & port 80 closed
	now = now.Add(2 * time.Hour)
	n = ts.IngestScanResults([]ScanResult{
		{IP: "192.168.1.50", Alive: true, Latency: 3, MAC: mac, Hostname: "workstation-1", Vendor: "Dell Inc.", OpenPorts: []int{22, 443}},
	})
	if n != 2 {
		t.Fatalf("expected PORT_OPENED + PORT_CLOSED (2 events), got %d", n)
	}

	// Sweep 3 (+3h): goes offline
	now = now.Add(3 * time.Hour)
	n = ts.IngestScanResults([]ScanResult{
		{IP: "192.168.1.50", Alive: false},
	})
	if n != 1 {
		t.Fatalf("expected 1 OFFLINE event, got %d", n)
	}

	// Sweep 4 (+40h - outside Free 24h window): DHCP renewal moves MAC to .88 and comes online
	now = now.Add(40 * time.Hour)
	n = ts.IngestScanResults([]ScanResult{
		{IP: "192.168.1.88", Alive: true, Latency: 5, MAC: mac, Hostname: "workstation-1", Vendor: "Dell Inc.", OpenPorts: []int{22, 443}},
	})
	if n < 2 {
		t.Fatalf("expected IP_CHANGED + ONLINE events, got %d", n)
	}

	reloaded := newTimelineStore(dir)
	reloaded.nowFunc = func() time.Time { return now }

	freeRes := reloaded.QueryDeviceTimeline("192.168.1.88", mac, "", 100, LicenseStatusResponse{Tier: "free", Features: freeFeatures()})
	if !freeRes.TruncatedByTier || freeRes.TotalMatched < 6 || len(freeRes.Events) >= freeRes.TotalMatched {
		t.Fatalf("expected Free 24h window truncation, got events=%d total=%d truncated=%v", len(freeRes.Events), freeRes.TotalMatched, freeRes.TruncatedByTier)
	}
}
