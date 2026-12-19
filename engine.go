package main

import (
	"context"
	"fmt"
	"net"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"time"
)

// ScanEngine represents a highly optimized network discovery engine
type ScanEngine struct {
	arpCache     map[string]string
	arpMissCache map[string]time.Time
	localIfMacs  map[string]string
	localIfTime  time.Time
	arpCacheMut  sync.RWMutex
	arpCacheTime time.Time
}

var GlobalEngine = &ScanEngine{
	arpCache:     make(map[string]string),
	arpMissCache: make(map[string]time.Time),
	localIfMacs:  make(map[string]string),
}

func collectLocalInterfaceMACMap() map[string]string {
	localMap := make(map[string]string)
	ifaces, err := net.Interfaces()
	if err != nil {
		return localMap
	}
	for _, iface := range ifaces {
		mac := strings.ToUpper(strings.ReplaceAll(iface.HardwareAddr.String(), "-", ":"))
		if mac == "" {
			continue
		}
		addrs, _ := iface.Addrs()
		for _, addr := range addrs {
			var currentIP net.IP
			switch v := addr.(type) {
			case *net.IPNet:
				currentIP = v.IP
			case *net.IPAddr:
				currentIP = v.IP
			}
			if currentIP != nil && currentIP.To4() != nil {
				localMap[currentIP.To4().String()] = mac
			}
		}
	}
	return localMap
}

func (e *ScanEngine) lookupLocalInterfaceMAC(ip string) string {
	e.arpCacheMut.RLock()
	if e.localIfMacs != nil && time.Since(e.localIfTime) < 10*time.Second {
		mac := e.localIfMacs[ip]
		e.arpCacheMut.RUnlock()
		return mac
	}
	e.arpCacheMut.RUnlock()

	localMap := collectLocalInterfaceMACMap()
	e.arpCacheMut.Lock()
	e.localIfMacs = localMap
	e.localIfTime = time.Now()
	mac := e.localIfMacs[ip]
	e.arpCacheMut.Unlock()
	return mac
}

// Prepare warms up the engine (e.g. loads ARP tables into memory)
func (e *ScanEngine) Prepare() {
	e.arpCacheMut.RLock()
	recent := time.Since(e.arpCacheTime) < 5*time.Second
	e.arpCacheMut.RUnlock()
	if recent {
		return
	}

	localMap := collectLocalInterfaceMACMap()

	arpCtx, cancel := context.WithTimeout(context.Background(), 600*time.Millisecond)
	defer cancel()

	cmd := exec.CommandContext(arpCtx, "arp", "-a")
	hideWindow(cmd)
	out, _ := cmd.Output()
	lines := strings.Split(string(out), "\n")

	newCache := make(map[string]string)
	for _, line := range lines {
		fields := strings.Fields(line)
		if len(fields) >= 2 {
			// Basic heuristic to find IP and MAC on a line
			var ip, mac string
			for _, f := range fields {
				if net.ParseIP(strings.Trim(f, "()")) != nil {
					ip = strings.Trim(f, "()")
				} else if strings.Contains(f, "-") || strings.Contains(f, ":") {
					mac = f
				}
			}

			if ip != "" && mac != "" {
				mac = strings.ToUpper(mac)
				mac = strings.ReplaceAll(mac, "-", ":")
				parts := strings.Split(mac, ":")
				if len(parts) == 6 {
					for i, p := range parts {
						if len(p) == 1 {
							parts[i] = "0" + p
						}
					}
					newCache[ip] = strings.Join(parts, ":")
				}
			}
		}
	}

	e.arpCacheMut.Lock()
	e.arpCache = newCache
	e.arpMissCache = make(map[string]time.Time)
	e.localIfMacs = localMap
	e.localIfTime = time.Now()
	e.arpCacheTime = time.Now()
	e.arpCacheMut.Unlock()
}

func (e *ScanEngine) GetMAC(ip string) string {
	return e.GetMACWithContext(context.Background(), ip)
}

func (e *ScanEngine) GetMACWithContext(ctx context.Context, ip string) string {
	if ctx == nil {
		ctx = context.Background()
	}
	if ctx.Err() != nil {
		return ""
	}

	// 1. Check cached local interfaces
	if mac := e.lookupLocalInterfaceMAC(ip); mac != "" {
		return mac
	}

	// 2. Check engine's high-speed memory cache
	e.arpCacheMut.RLock()
	mac, ok := e.arpCache[ip]
	missUntil, hasMiss := e.arpMissCache[ip]
	e.arpCacheMut.RUnlock()
	if ok && mac != "" && mac != "FF:FF:FF:FF:FF:FF" && mac != "00:00:00:00:00:00" {
		return mac
	}

	// 2.4. Try Native Probe Engine SendARP
	if nativeMac, ok := tryNativeProbeResolveMac(ip); ok && nativeMac != "" {
		e.arpCacheMut.Lock()
		if e.arpCache == nil {
			e.arpCache = make(map[string]string)
		}
		e.arpCache[ip] = nativeMac
		e.arpCacheMut.Unlock()
		return nativeMac
	}

	// 2.5. Try Direct Win32 SendARP API or Proprietary DLL (0.1ms Ultra Fast Resolution)
	if nativeMac, ok := tryNativeGetMacAddress(ip); ok && nativeMac != "" {
		e.arpCacheMut.Lock()
		if e.arpCache == nil {
			e.arpCache = make(map[string]string)
		}
		e.arpCache[ip] = nativeMac
		e.arpCacheMut.Unlock()
		return nativeMac
	}

	// 3. Fallback to direct targeted arp query if cache miss
	if runtime.GOOS != "windows" {
		return ""
	}
	if hasMiss && time.Now().Before(missUntil) {
		return ""
	}
	if ctx.Err() != nil {
		return ""
	}

	arpCtx, cancel := context.WithTimeout(ctx, 250*time.Millisecond)
	defer cancel()
	cmd := exec.CommandContext(arpCtx, "arp", "-a", ip)
	hideWindow(cmd)
	out, _ := cmd.Output()
	lines := strings.Split(string(out), "\n")
	for _, line := range lines {
		if strings.Contains(line, ip) {
			fields := strings.Fields(line)
			if len(fields) >= 2 {
				mac := strings.ToUpper(fields[1])
				if strings.Contains(mac, "-") || strings.Contains(mac, ":") {
					mac = strings.ReplaceAll(mac, "-", ":")
					parts := strings.Split(mac, ":")
					if len(parts) == 6 {
						for i, p := range parts {
							if len(p) == 1 {
								parts[i] = "0" + p
							}
						}
						finalMac := strings.Join(parts, ":")
						// Save back to cache
						e.arpCacheMut.Lock()
						if e.arpCache == nil {
							e.arpCache = make(map[string]string)
						}
						e.arpCache[ip] = finalMac
						delete(e.arpMissCache, ip)
						e.arpCacheMut.Unlock()

						return finalMac
					}
				}
			}
		}
	}

	e.arpCacheMut.Lock()
	if e.arpMissCache == nil {
		e.arpMissCache = make(map[string]time.Time)
	}
	e.arpMissCache[ip] = time.Now().Add(5 * time.Second)
	e.arpCacheMut.Unlock()
	return ""
}

// FastTCPVerify performs an ultra-fast concurrent port sweep in Go to determine device life
func (e *ScanEngine) FastTCPVerify(ctx context.Context, ip string, timeoutMs int, checkPorts []int) (bool, []int) {
	var openPorts []int
	var portMu sync.Mutex
	var portWg sync.WaitGroup
	alive := false

	// Dial efficiently
	dialer := &net.Dialer{Timeout: time.Duration(timeoutMs) * time.Millisecond}
	
	for _, port := range checkPorts {
		portWg.Add(1)
		go func(p int) {
			defer portWg.Done()
			conn, err := dialer.DialContext(ctx, "tcp", fmt.Sprintf("%s:%d", ip, p))
			if err == nil {
				conn.Close()
				portMu.Lock()
				openPorts = append(openPorts, p)
				alive = true
				portMu.Unlock()
			}
		}(port)
	}
	portWg.Wait()
	
	return alive, openPorts
}

// GetARPCacheSnapshot returns a shallow copy of the current IP->MAC cache safely.
func (e *ScanEngine) GetARPCacheSnapshot() map[string]string {
	e.arpCacheMut.RLock()
	defer e.arpCacheMut.RUnlock()
	out := make(map[string]string, len(e.arpCache))
	for ip, mac := range e.arpCache {
		out[ip] = mac
	}
	return out
}

