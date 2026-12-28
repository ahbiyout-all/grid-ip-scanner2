//go:build !windows
// +build !windows

package main

func inspectLocalNpcapDriver(wpcapLoaded bool) NpcapDriverInfo {
	return NpcapDriverInfo{
		Installed:     false,
		DriverVersion: "",
		InstallMode:   "not_applicable",
		DriverPath:    "",
		ServiceState:  "unsupported",
	}
}
