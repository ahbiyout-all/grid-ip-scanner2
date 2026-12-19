package main

import (
	"fmt"
	"regexp"
	"strings"
)

type NpcapDriverInfo struct {
	Installed     bool
	DriverVersion string
	InstallMode   string // "npcap_native" | "winpcap_compat" | "winpcap_legacy" | "driver_only" | "not_installed" | "not_applicable"
	DriverPath    string
	ServiceState  string // "running" | "stopped" | "pending" | "registered" | "not_registered" | "unsupported"
}

var (
	reNpcapLibVersion = regexp.MustCompile(`(?i)\b(?:Npcap|WinPcap)\s+version\s+([0-9]+(?:\.[0-9]+){1,3})`)
	reGenericSemVer   = regexp.MustCompile(`\b([0-9]+\.[0-9]+(?:\.[0-9]+){0,2})\b`)
)

func extractNpcapVersionFromLibString(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if m := reNpcapLibVersion.FindStringSubmatch(trimmed); len(m) == 2 {
		return m[1]
	}
	if m := reGenericSemVer.FindStringSubmatch(trimmed); len(m) == 2 {
		return m[1]
	}
	return ""
}

func normalizeNpcapVersionString(raw string) string {
	v := strings.TrimSpace(raw)
	v = strings.TrimPrefix(v, "v")
	v = strings.TrimPrefix(v, "V")
	return strings.TrimSpace(v)
}

func formatWin32FileVersion(ms, ls uint32) string {
	major := (ms >> 16) & 0xFFFF
	minor := ms & 0xFFFF
	build := (ls >> 16) & 0xFFFF
	rev := ls & 0xFFFF
	if major == 0 && minor == 0 && build == 0 && rev == 0 {
		return ""
	}
	if build == 0 && rev == 0 {
		return fmt.Sprintf("%d.%d", major, minor)
	}
	if rev == 0 {
		return fmt.Sprintf("%d.%d.%d", major, minor, build)
	}
	return fmt.Sprintf("%d.%d.%d.%d", major, minor, build, rev)
}

func computeNpcapInstallMode(npcapSysExists, npcapWpcapExists, sysWpcapExists, winpcapNpfExists, regInstalled, svcRegistered bool) string {
	if npcapSysExists || npcapWpcapExists || regInstalled || svcRegistered {
		if sysWpcapExists {
			return "winpcap_compat"
		}
		if npcapWpcapExists {
			return "npcap_native"
		}
		return "driver_only"
	}
	if winpcapNpfExists {
		return "winpcap_legacy"
	}
	return "not_installed"
}
