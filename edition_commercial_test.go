//go:build commercial
// +build commercial

package main

import (
	"testing"
)

func TestCommercialEditionProviderStatusAndRetention(t *testing.T) {
	p := newEditionProvider()
	if !p.IsCommercial() || p.EditionName() != "commercial" {
		t.Fatalf("expected commercial edition provider, got commercial=%v name=%q", p.IsCommercial(), p.EditionName())
	}

	days, maxEv := p.ResolveTimelineRetention(LicenseStatusResponse{
		Tier:     "pro",
		Features: LicenseFeatures{TimelineRetentionDays: 30},
	})
	if days != 30 || maxEv != 0 {
		t.Fatalf("expected pro retention 30d/0 max, got %d/%d", days, maxEv)
	}

	daysEnt, maxEnt := p.ResolveTimelineRetention(LicenseStatusResponse{Tier: "enterprise"})
	if daysEnt != 0 || maxEnt != 0 {
		t.Fatalf("expected enterprise unlimited retention 0/0, got %d/%d", daysEnt, maxEnt)
	}
}
