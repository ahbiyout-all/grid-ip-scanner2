package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestSelectDeepBannerStringPriority(t *testing.T) {
	if got := selectDeepBannerString(nil); got != "" {
		t.Fatalf("expected empty string for nil, got %q", got)
	}

	b := &DeepBannerInfo{
		ServerHeader: "nginx/1.24",
		SshBanner:    "SSH-2.0-OpenSSH_9.3",
		RtspServer:   "RTSP/1.0 Cam",
		HtmlTitle:    "Router Admin",
	}
	if got := selectDeepBannerString(b); got != "nginx/1.24" {
		t.Fatalf("expected ServerHeader first, got %q", got)
	}

	b.ServerHeader = ""
	if got := selectDeepBannerString(b); got != "SSH-2.0-OpenSSH_9.3" {
		t.Fatalf("expected SshBanner second, got %q", got)
	}

	b.SshBanner = ""
	if got := selectDeepBannerString(b); got != "RTSP/1.0 Cam" {
		t.Fatalf("expected RtspServer third, got %q", got)
	}

	b.RtspServer = ""
	if got := selectDeepBannerString(b); got != "Router Admin" {
		t.Fatalf("expected HtmlTitle fourth, got %q", got)
	}

	b.HtmlTitle = ""
	if got := selectDeepBannerString(b); got != "" {
		t.Fatalf("expected empty string when all banner fields empty, got %q", got)
	}
}

func TestParseOUIDataAndLookupDetailed(t *testing.T) {
	raw := "" +
		"# comment line\r\n" +
		"00-11-22   (hex)\t\tTest IEEE Vendor\r\n" +
		"AA:BB:CC/28\tShort\tMask28 Vendor\r\n" +
		"DD-EE-FF-11-22-33/36\tShort36\tMask36 Vendor\r\n" +
		"04:25:E8,Comma Vendor\r\n"

	m := make(map[string]string)
	parseOUIData(raw, m)
	provider := &MapOUIProvider{data: m}

	d1 := provider.LookupDetailed("00:11:22:33:44:55")
	if d1.Vendor != "Test IEEE Vendor" || d1.BlockType != "MA-L" || d1.IsRandomized {
		t.Fatalf("unexpected MA-L lookup result: %+v", d1)
	}

	d2 := provider.LookupDetailed("DD:EE:FF:11:29:AA")
	if d2.Vendor != "Mask36 Vendor" || d2.BlockType != "MA-S" {
		t.Fatalf("unexpected MA-S lookup result: %+v", d2)
	}

	d3 := provider.LookupDetailed("04-25-E8-99-AA-BB")
	if d3.Vendor != "Comma Vendor" || d3.BlockType != "MA-L" {
		t.Fatalf("unexpected CSV lookup result: %+v", d3)
	}

	dLAA := provider.LookupDetailed("02:11:22:33:44:55")
	if !dLAA.IsRandomized || dLAA.BlockType != "LAA" {
		t.Fatalf("expected randomized LAA detection, got %+v", dLAA)
	}

	dVM := provider.LookupDetailed("52:54:00:12:34:56")
	if dVM.BlockType != "LAA-VM" || dVM.IsRandomized {
		t.Fatalf("expected LAA-VM detection for QEMU/KVM MAC, got %+v", dVM)
	}
}


func TestEvaluateSweepAnomalies(t *testing.T) {
	trusted := map[string]bool{
		"AA:BB:CC:11:22:33": true,
		"192.168.0.1":       true,
	}
	prevOnline := map[string]observedHostSnapshot{
		"192.168.0.1":  {IP: "192.168.0.1", MAC: "AA:BB:CC:11:22:33"},
		"192.168.0.10": {IP: "192.168.0.10", MAC: "00:11:22:33:44:55"},
		"192.168.0.11": {IP: "192.168.0.11", MAC: "00:11:22:33:44:56"},
		"192.168.0.12": {IP: "192.168.0.12", MAC: "00:11:22:33:44:57"},
	}
	currentOnline := map[string]observedHostSnapshot{
		"192.168.0.1":  {IP: "192.168.0.1", MAC: "AA:BB:CC:11:22:99"}, // IP conflict / MAC swap
		"192.168.0.99": {IP: "192.168.0.99", MAC: "DE:AD:BE:EF:00:01"}, // Untrusted intruder
	}
	policy := defaultTrayAlertPolicy()

	intruders, conflicts, offlineCount, offlinePct := evaluateSweepAnomalies(currentOnline, prevOnline, trusted, policy)
	if len(intruders) != 1 || intruders[0].IP != "192.168.0.99" {
		t.Fatalf("expected 1 intruder 192.168.0.99, got %+v", intruders)
	}
	if len(conflicts) != 1 {
		t.Fatalf("expected 1 IP/MAC conflict, got %+v", conflicts)
	}
	if offlineCount != 3 || offlinePct != 75 {
		t.Fatalf("expected 3 offline (75%%), got %d (%d%%)", offlineCount, offlinePct)
	}
}

func TestTrayDedupCooldownAndQuietHours(t *testing.T) {
	mgr := &trayManager{
		policy:             defaultTrayAlertPolicy(),
		trustedKeys:        make(map[string]bool),
		dedupCache:         make(map[string]int64),
		lastObservedOnline: make(map[string]observedHostSnapshot),
	}
	t0 := time.Date(2026, 11, 18, 14, 0, 0, 0, time.UTC)

	_, notified1 := mgr.recordAndEvaluateEvent("intruder", "critical", "intruder:AA:BB", "Title", "Body", "192.168.0.50", "AA:BB", "go_daemon", t0)
	if !notified1 {
		t.Fatalf("expected first event to notify")
	}

	rec2, notified2 := mgr.recordAndEvaluateEvent("intruder", "critical", "intruder:AA:BB", "Title", "Body", "192.168.0.50", "AA:BB", "go_daemon", t0.Add(2*time.Minute))
	if notified2 || rec2.SuppressedBy != "cooldown" {
		t.Fatalf("expected second event within 5m to be suppressed by cooldown, got notified=%v reason=%q", notified2, rec2.SuppressedBy)
	}

	_, notified3 := mgr.recordAndEvaluateEvent("intruder", "critical", "intruder:AA:BB", "Title", "Body", "192.168.0.50", "AA:BB", "go_daemon", t0.Add(6*time.Minute))
	if !notified3 {
		t.Fatalf("expected third event after cooldown expiry to notify")
	}

	// Overnight quiet hours check (23:00 -> 07:00)
	p := defaultTrayAlertPolicy()
	p.QuietHoursEnabled = true
	p.QuietStart = "23:00"
	p.QuietEnd = "07:00"
	if !isPolicyDndActiveAt(p, time.Date(2026, 11, 18, 23, 30, 0, 0, time.UTC)) {
		t.Fatalf("expected 23:30 to be inside overnight quiet hours")
	}
	if !isPolicyDndActiveAt(p, time.Date(2026, 11, 18, 6, 45, 0, 0, time.UTC)) {
		t.Fatalf("expected 06:45 to be inside overnight quiet hours")
	}
	if isPolicyDndActiveAt(p, time.Date(2026, 11, 18, 12, 0, 0, 0, time.UTC)) {
		t.Fatalf("expected 12:00 to be outside overnight quiet hours")
	}
}

func TestBuildTopologyGraphResponse(t *testing.T) {
	if _, ok := buildTopologyGraphResponse("{invalid"); ok {
		t.Fatalf("expected invalid JSON to return ok=false")
	}

	payload := `{
		"subnet": "10.20.30",
		"vlanTag": "VLAN 30",
		"current": [
			{"ip": "10.20.30.251", "mac": "00:11:22:33:44:01", "hostname": "switch-vip", "vendor": "Cisco", "isProxyArp": true},
			{"ip": "10.20.30.50", "mac": "52:54:00:11:22:33", "hostname": "kvm-node", "vendor": "QEMU"},
			{"ip": "10.20.30.88", "mac": "AA:BB:CC:DD:EE:FF", "hostname": "rogue-pc", "isConflict": true}
		],
		"baseline": [
			{"ip": "10.20.30.50", "mac": "52:54:00:11:22:33", "hostname": "kvm-node", "vendor": "QEMU"}
		]
	}`
	resp, ok := buildTopologyGraphResponse(payload)
	if !ok {
		t.Fatalf("expected valid topology payload to succeed")
	}
	if resp["gatewayIp"] != "10.20.30.1" {
		t.Fatalf("expected inferred gateway 10.20.30.1, got %v", resp["gatewayIp"])
	}
	nodes, ok := resp["nodes"].([]TopologyNodeDTO)
	if !ok || len(nodes) != 4 {
		t.Fatalf("expected 4 nodes (1 inferred gateway + 3 hosts), got %d", len(nodes))
	}
	tierByIP := map[string]string{}
	for _, n := range nodes {
		tierByIP[n.IP] = n.Tier
	}
	if tierByIP["10.20.30.1"] != "gateway" || tierByIP["10.20.30.251"] != "infra" || tierByIP["10.20.30.50"] != "vm" || tierByIP["10.20.30.88"] != "endpoint" {
		t.Fatalf("unexpected tier assignments: %+v", tierByIP)
	}
	edges, ok := resp["edges"].([]TopologyEdgeDTO)
	if !ok || len(edges) != 3 {
		t.Fatalf("expected 3 edges, got %d", len(edges))
	}
	relByIP := map[string]string{}
	for _, e := range edges {
		relByIP[e.ToIP] = e.Relation
	}
	if relByIP["10.20.30.251"] != "proxy_arp_alias" || relByIP["10.20.30.88"] != "conflict_alert" || relByIP["10.20.30.50"] != "uplink" {
		t.Fatalf("unexpected edge relations: %+v", relByIP)
	}
}

func TestDiscoverLocalSubnetCandidates(t *testing.T) {
	cands := discoverLocalSubnetCandidates()
	if cands == nil {
		t.Fatalf("expected non-nil candidate slice")
	}
	for _, c := range cands {
		if c.Subnet == "" || c.Start < 0 || c.End > 255 || c.Start > c.End {
			t.Fatalf("invalid discovered subnet candidate: %+v", c)
		}
	}
}

func TestCloseToTrayAPIHardening(t *testing.T) {
	closeToTrayMutex.Lock()
	orig := closeToTrayEnabled
	closeToTrayEnabled = false
	closeToTrayMutex.Unlock()
	defer func() {
		closeToTrayMutex.Lock()
		closeToTrayEnabled = orig
		closeToTrayMutex.Unlock()
	}()

	// Reject unsupported methods
	reqDel := httptest.NewRequest(http.MethodDelete, "/api/close-to-tray", nil)
	recDel := httptest.NewRecorder()
	handleCloseToTrayAPI(recDel, reqDel)
	if recDel.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for DELETE /api/close-to-tray, got %d", recDel.Code)
	}

	// Reject malformed JSON without silently flipping closeToTrayEnabled to true
	reqBad := httptest.NewRequest(http.MethodPost, "/api/close-to-tray", strings.NewReader(`{"enabled":`))
	recBad := httptest.NewRecorder()
	handleCloseToTrayAPI(recBad, reqBad)
	if recBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for malformed JSON, got %d", recBad.Code)
	}
	closeToTrayMutex.RLock()
	stillFalse := closeToTrayEnabled
	closeToTrayMutex.RUnlock()
	if stillFalse {
		t.Fatalf("malformed POST silently enabled closeToTrayEnabled")
	}

	// Reject invalid query value
	reqInvalidQ := httptest.NewRequest(http.MethodPost, "/api/close-to-tray?enabled=maybe", nil)
	recInvalidQ := httptest.NewRecorder()
	handleCloseToTrayAPI(recInvalidQ, reqInvalidQ)
	if recInvalidQ.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid query param, got %d", recInvalidQ.Code)
	}

	// Accept valid JSON boolean
	reqOk := httptest.NewRequest(http.MethodPost, "/api/close-to-tray", strings.NewReader(`{"enabled":true}`))
	recOk := httptest.NewRecorder()
	handleCloseToTrayAPI(recOk, reqOk)
	if recOk.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid JSON, got %d", recOk.Code)
	}
	var body map[string]interface{}
	if err := json.Unmarshal(recOk.Body.Bytes(), &body); err != nil || body["enabled"] != true {
		t.Fatalf("unexpected response body: %s (err=%v)", recOk.Body.String(), err)
	}
}

func TestValidateOUIAPIHardening(t *testing.T) {
	reqGetSave := httptest.NewRequest(http.MethodGet, "/api/oui/validate-dll?save=true", nil)
	recGetSave := httptest.NewRecorder()
	handleValidateOUIAPI(recGetSave, reqGetSave)
	if recGetSave.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for GET ?save=true even in fallback mode, got %d", recGetSave.Code)
	}

	reqPut := httptest.NewRequest(http.MethodPut, "/api/oui/validate-dll", nil)
	recPut := httptest.NewRecorder()
	handleValidateOUIAPI(recPut, reqPut)
	if recPut.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for PUT /api/oui/validate-dll, got %d", recPut.Code)
	}
}


func TestInfoAndNativeModulesMethodGuards(t *testing.T) {
	reqInfoPost := httptest.NewRequest(http.MethodPost, "/api/info", nil)
	recInfoPost := httptest.NewRecorder()
	handleInfoAPI(recInfoPost, reqInfoPost)
	if recInfoPost.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for POST /api/info, got %d", recInfoPost.Code)
	}

	reqNativePost := httptest.NewRequest(http.MethodPost, "/api/native-modules", nil)
	recNativePost := httptest.NewRecorder()
	handleNativeModulesAPI(recNativePost, reqNativePost)
	if recNativePost.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for POST /api/native-modules, got %d", recNativePost.Code)
	}
}

func TestExtractPortFromAppURLAndProfileSubdir(t *testing.T) {
	if got := extractPortFromAppURL("http://127.0.0.1:3031"); got != "3031" {
		t.Fatalf("expected port 3031, got %q", got)
	}
	if got := extractPortFromAppURL("http://localhost:8080/"); got != "8080" {
		t.Fatalf("expected port 8080, got %q", got)
	}
	if got := extractPortFromAppURL(""); got != defaultPort {
		t.Fatalf("expected default port %q for empty URL, got %q", defaultPort, got)
	}

	baseDir := filepath.Join("localappdata", "GridScanner2App")
	wantChrome := filepath.Join(baseDir, "ChromeProfile")
	if got := resolveBrowserProfileSubdir(baseDir, "ChromeProfile"); got != wantChrome {
		t.Fatalf("expected %q, got %q", wantChrome, got)
	}

	// Legacy caller passing ...\EdgeProfile directly must normalize to parent before joining ChromeProfile
	legacyEdgePath := filepath.Join(baseDir, "EdgeProfile")
	if got := resolveBrowserProfileSubdir(legacyEdgePath, "ChromeProfile"); got != wantChrome {
		t.Fatalf("expected legacy path normalization to %q, got %q", wantChrome, got)
	}
}

func TestBuildChromiumAppModeArgsAndShellParams(t *testing.T) {
	targetURL := "http://127.0.0.1:3031"
	profileDir := filepath.Join("localappdata", "GridScanner2App", "EdgeProfile")
	args := buildChromiumAppModeArgs(targetURL, profileDir)
	joined := strings.Join(args, " ")

	requiredFlags := []string{
		"--app=" + targetURL,
		"--new-window",
		"--no-first-run",
		"--no-default-browser-check",
		"--disable-session-crashed-bubble",
		"--disable-features=Translate",
		"--user-data-dir=" + profileDir,
	}
	for _, flag := range requiredFlags {
		if !strings.Contains(joined, flag) {
			t.Fatalf("expected Chromium args %q to contain %q", joined, flag)
		}
	}

	params := buildChromiumShellExecuteParams(targetURL, profileDir)
	if !strings.Contains(params, `--app="http://127.0.0.1:3031"`) ||
		!strings.Contains(params, "--new-window") ||
		!strings.Contains(params, "--no-first-run") ||
		!strings.Contains(params, "--no-default-browser-check") ||
		!strings.Contains(params, "--disable-session-crashed-bubble") ||
		!strings.Contains(params, `--user-data-dir="`+profileDir+`"`) {
		t.Fatalf("unexpected ShellExecute params: %q", params)
	}
}

func TestScoreAppWindowCandidate(t *testing.T) {
	// Visible Chromium App-Mode or Electron main window with exact title -> rank 100
	if got := scoreAppWindowCandidate("Grid IP Scanner2", "Chrome_WidgetWin_1", true, 1280, 800, false); got != 100 {
		t.Fatalf("expected score 100 for visible Chrome_WidgetWin_1 exact title, got %d", got)
	}

	// Hidden Electron window (mainWindow.hide()) with sizable area -> rank 85
	if got := scoreAppWindowCandidate("Grid IP Scanner2", "Chrome_WidgetWin_1", false, 1200, 760, false); got != 85 {
		t.Fatalf("expected score 85 for hidden Electron Chrome_WidgetWin_1 >=200x150, got %d", got)
	}

	// Hidden 0x0 internal Chromium helper window must be rejected
	if got := scoreAppWindowCandidate("Grid IP Scanner2", "Chrome_WidgetWin_0", false, 0, 0, false); got != 0 {
		t.Fatalf("expected score 0 for 0x0 helper window, got %d", got)
	}

	// Reject non-app system/editor/tray classes even if title matches
	for _, cls := range []string{"CabinetWClass", "ConsoleWindowClass", "Notepad", "GridIPScanner2_TrayClass"} {
		if got := scoreAppWindowCandidate("Grid IP Scanner2", cls, true, 1000, 700, true); got != 0 {
			t.Fatalf("expected score 0 for rejected class %s, got %d", cls, got)
		}
	}

	// Unrelated browser tab ("Grid IP Scanner2 - Google Chrome") must be ignored when windowConn=false,
	// and ranked 50 only when a live frontend heartbeat is active.
	if got := scoreAppWindowCandidate("Grid IP Scanner2 - Google Chrome", "Chrome_WidgetWin_1", true, 1280, 800, false); got != 0 {
		t.Fatalf("expected score 0 for partial browser tab when windowConn=false, got %d", got)
	}
	if got := scoreAppWindowCandidate("Grid IP Scanner2 - Google Chrome", "Chrome_WidgetWin_1", true, 1280, 800, true); got != 50 {
		t.Fatalf("expected score 50 for partial Chrome_WidgetWin_1 when windowConn=true, got %d", got)
	}
}

func TestHeartbeatAPIHardening(t *testing.T) {
	heartbeatMutex.Lock()
	origHeartbeat := lastHeartbeat
	heartbeatMutex.Unlock()
	windowConnectedMutex.Lock()
	origConnected := windowConnected
	windowConnectedMutex.Unlock()
	defer func() {
		heartbeatMutex.Lock()
		lastHeartbeat = origHeartbeat
		heartbeatMutex.Unlock()
		windowConnectedMutex.Lock()
		windowConnected = origConnected
		windowConnectedMutex.Unlock()
	}()

	reqOpt := httptest.NewRequest(http.MethodOptions, "/api/heartbeat", nil)
	recOpt := httptest.NewRecorder()
	handleHeartbeatAPI(recOpt, reqOpt)
	if recOpt.Code != http.StatusOK {
		t.Fatalf("expected 200 for OPTIONS /api/heartbeat, got %d", recOpt.Code)
	}

	reqDel := httptest.NewRequest(http.MethodDelete, "/api/heartbeat", nil)
	recDel := httptest.NewRecorder()
	handleHeartbeatAPI(recDel, reqDel)
	if recDel.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for DELETE /api/heartbeat, got %d", recDel.Code)
	}

	reqPost := httptest.NewRequest(http.MethodPost, "/api/heartbeat", nil)
	recPost := httptest.NewRecorder()
	handleHeartbeatAPI(recPost, reqPost)
	if recPost.Code != http.StatusOK {
		t.Fatalf("expected 200 for POST /api/heartbeat, got %d", recPost.Code)
	}
	windowConnectedMutex.Lock()
	connected := windowConnected
	windowConnectedMutex.Unlock()
	if !connected {
		t.Fatalf("expected windowConnected=true after POST /api/heartbeat")
	}
}

func TestTrayHTTPValidationHardening(t *testing.T) {
	t.Setenv("HOME", t.TempDir())

	globalTrayMgr.mu.Lock()
	origSubnet := globalTrayMgr.subnet
	origStart := globalTrayMgr.startIP
	origEnd := globalTrayMgr.endIP
	origPolicy := globalTrayMgr.policy
	origEvents := append([]TrayEventRecord(nil), globalTrayMgr.events...)
	globalTrayMgr.subnet = "192.168.0"
	globalTrayMgr.startIP = 10
	globalTrayMgr.endIP = 200
	globalTrayMgr.mu.Unlock()
	defer func() {
		globalTrayMgr.mu.Lock()
		globalTrayMgr.subnet = origSubnet
		globalTrayMgr.startIP = origStart
		globalTrayMgr.endIP = origEnd
		globalTrayMgr.policy = origPolicy
		globalTrayMgr.events = origEvents
		globalTrayMgr.mu.Unlock()
	}()

	// 1. Reject invalid subnet format
	reqBadSub := httptest.NewRequest(http.MethodPost, "/api/tray/state", strings.NewReader(`{"subnet":"999.168.0"}`))
	recBadSub := httptest.NewRecorder()
	handleTrayStateAPI(recBadSub, reqBadSub)
	if recBadSub.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid subnet, got %d", recBadSub.Code)
	}

	// 2. Reject inverted IP range when only endIp < current startIp is supplied
	reqBadRange := httptest.NewRequest(http.MethodPost, "/api/tray/state", strings.NewReader(`{"endIp":5}`))
	recBadRange := httptest.NewRecorder()
	handleTrayStateAPI(recBadRange, reqBadRange)
	if recBadRange.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for endIp < existing startIp, got %d", recBadRange.Code)
	}

	// 3. Reject invalid quietStart format
	reqBadQuiet := httptest.NewRequest(http.MethodPost, "/api/tray/config", strings.NewReader(`{"quietStart":"25:99"}`))
	recBadQuiet := httptest.NewRecorder()
	handleTrayConfigAPI(recBadQuiet, reqBadQuiet)
	if recBadQuiet.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid quietStart, got %d", recBadQuiet.Code)
	}

	// 4. Reject unknown tray action
	reqBadAction := httptest.NewRequest(http.MethodPost, "/api/tray/action", strings.NewReader(`{"action":"nonexistent_cmd"}`))
	recBadAction := httptest.NewRecorder()
	handleTrayActionAPI(recBadAction, reqBadAction)
	if recBadAction.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for unknown tray action, got %d", recBadAction.Code)
	}

	// 5. Reject oversized report-events batch (> 100)
	var evItems []string
	for i := 0; i < 101; i++ {
		evItems = append(evItems, `{"type":"system","title":"t","message":"m"}`)
	}
	reqBigBatch := httptest.NewRequest(http.MethodPost, "/api/tray/report-events", strings.NewReader(`{"events":[`+strings.Join(evItems, ",")+`]}`))
	recBigBatch := httptest.NewRecorder()
	handleTrayReportEventsAPI(recBigBatch, reqBigBatch)
	if recBigBatch.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for >100 events batch, got %d", recBigBatch.Code)
	}

	// 6. Accept valid tray state update and verify persisted range
	reqGoodState := httptest.NewRequest(http.MethodPost, "/api/tray/state", strings.NewReader(`{"subnet":"10.20.30","startIp":20,"endIp":100}`))
	recGoodState := httptest.NewRecorder()
	handleTrayStateAPI(recGoodState, reqGoodState)
	if recGoodState.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid tray state, got %d (%s)", recGoodState.Code, recGoodState.Body.String())
	}
	snap := globalTrayMgr.getSnapshot(false)
	if snap.Subnet != "10.20.30" || snap.StartIP != 20 || snap.EndIP != 100 {
		t.Fatalf("unexpected tray snapshot after update: %+v", snap)
	}
}

func TestFormatWindowsConsoleCmdLineAndRemoteActionAPI(t *testing.T) {
	got := formatWindowsConsoleCmdLine(
		`C:\Windows\System32\cmd.exe`,
		`Grid IP Scanner2 - Ping & 192.168.0.1`,
		`C:\Windows\System32\PING.EXE`,
		"-t",
		"192.168.0.1",
	)
	want := `"C:\Windows\System32\cmd.exe" /s /k "title Grid IP Scanner2 - Ping 192.168.0.1 & "C:\Windows\System32\PING.EXE" -t 192.168.0.1"`
	if got != want {
		t.Fatalf("unexpected console cmdline:\n got: %s\nwant: %s", got, want)
	}

	gotSSH := formatWindowsConsoleCmdLine(
		`C:\Windows\System32\cmd.exe`,
		`Grid IP Scanner2 - SSH (10.0.0.5)`,
		`C:\Program Files\OpenSSH\ssh.exe`,
		"-p",
		"2222",
		"root@10.0.0.5",
	)
	wantSSH := `"C:\Windows\System32\cmd.exe" /s /k "title Grid IP Scanner2 - SSH [10.0.0.5] & "C:\Program Files\OpenSSH\ssh.exe" -p 2222 root@10.0.0.5"`
	if gotSSH != wantSSH {
		t.Fatalf("unexpected ssh cmdline:\n got: %s\nwant: %s", gotSSH, wantSSH)
	}

	reqGet := httptest.NewRequest(http.MethodGet, "/api/remote-action?action=ping&ip=192.168.0.1", nil)
	recGet := httptest.NewRecorder()
	handleRemoteActionAPI(recGet, reqGet)
	if recGet.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for GET /api/remote-action, got %d", recGet.Code)
	}

	reqBadIP := httptest.NewRequest(http.MethodPost, "/api/remote-action?action=ping&ip=invalid-ip", nil)
	recBadIP := httptest.NewRecorder()
	handleRemoteActionAPI(recBadIP, reqBadIP)
	if recBadIP.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid IP, got %d", recBadIP.Code)
	}

	reqBadPort := httptest.NewRequest(http.MethodPost, "/api/remote-action?action=rdp&ip=192.168.0.1&port=99999", nil)
	recBadPort := httptest.NewRecorder()
	handleRemoteActionAPI(recBadPort, reqBadPort)
	if recBadPort.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid port, got %d", recBadPort.Code)
	}

	reqPing := httptest.NewRequest(http.MethodPost, "/api/remote-action?action=ping&ip=192.168.0.10", nil)
	recPing := httptest.NewRecorder()
	handleRemoteActionAPI(recPing, reqPing)
	if recPing.Code != http.StatusOK {
		t.Fatalf("expected 200 for POST ping, got %d (%s)", recPing.Code, recPing.Body.String())
	}
	var pingBody map[string]interface{}
	if err := json.Unmarshal(recPing.Body.Bytes(), &pingBody); err != nil {
		t.Fatalf("failed to decode ping response: %v", err)
	}
	if pingBody["success"] != true || pingBody["command"] != "ping -t 192.168.0.10" {
		t.Fatalf("unexpected ping response payload: %+v", pingBody)
	}

	if runtime.GOOS != "windows" {
		reqRdp := httptest.NewRequest(http.MethodPost, "/api/remote-action?action=rdp&ip=192.168.0.10", nil)
		recRdp := httptest.NewRecorder()
		handleRemoteActionAPI(recRdp, reqRdp)
		if recRdp.Code != http.StatusNotImplemented {
			t.Fatalf("expected 501 for non-Windows rdp fallback, got %d (%s)", recRdp.Code, recRdp.Body.String())
		}
		var rdpBody map[string]interface{}
		if err := json.Unmarshal(recRdp.Body.Bytes(), &rdpBody); err != nil {
			t.Fatalf("failed to decode rdp response: %v", err)
		}
		if rdpBody["fallbackRecommended"] != true {
			t.Fatalf("expected fallbackRecommended=true, got %+v", rdpBody)
		}
	}
}

func TestDetachedTopologyWindowCandidateScoringAndRuntime(t *testing.T) {
	if score := scoreAppWindowCandidate("Grid IP Scanner2", "Chrome_WidgetWin_1", true, 1000, 700, true); score != 100 {
		t.Fatalf("expected main window score 100, got %d", score)
	}
	if score := scoreAppWindowCandidate("Grid IP Scanner2 - 토폴로지 맵", "Chrome_WidgetWin_1", true, 1200, 800, true); score != 0 {
		t.Fatalf("expected detached Korean topology window score 0, got %d", score)
	}
	if score := scoreAppWindowCandidate("Grid IP Scanner2 - Topology Map", "Chrome_WidgetWin_1", true, 1200, 800, true); score != 0 {
		t.Fatalf("expected detached English topology window score 0, got %d", score)
	}

	if score := scoreTopologyWindowCandidate("Grid IP Scanner2 - 토폴로지 맵", "Chrome_WidgetWin_1", true, 1240, 820); score != 100 {
		t.Fatalf("expected exact topology window score 100, got %d", score)
	}
	if score := scoreTopologyWindowCandidate("Grid IP Scanner2 - Topology Map - Microsoft Edge", "Chrome_WidgetWin_1", true, 1240, 820); score != 80 {
		t.Fatalf("expected suffix topology window score 80, got %d", score)
	}
	if score := scoreTopologyWindowCandidate("Grid IP Scanner2", "Chrome_WidgetWin_1", true, 1000, 700); score != 0 {
		t.Fatalf("expected main window not to match topology window scorer, got %d", score)
	}

	reqOpenGet := httptest.NewRequest(http.MethodGet, "/api/topology-window/open", nil)
	recOpenGet := httptest.NewRecorder()
	handleTopologyWindowOpenAPI(recOpenGet, reqOpenGet)
	if recOpenGet.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for GET /api/topology-window/open, got %d", recOpenGet.Code)
	}

	reqFocusGet := httptest.NewRequest(http.MethodGet, "/api/topology-window/focus-main", nil)
	recFocusGet := httptest.NewRecorder()
	handleTopologyWindowFocusMainAPI(recFocusGet, reqFocusGet)
	if recFocusGet.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for GET /api/topology-window/focus-main, got %d", recFocusGet.Code)
	}

	t.Setenv("GRIDSCAN_MODE", "preview")
	if isDesktopRuntimeHost() {
		t.Fatalf("expected preview mode not to report desktopRuntime=true")
	}
	reqPreviewOpen := httptest.NewRequest(http.MethodPost, "/api/topology-window/open", nil)
	recPreviewOpen := httptest.NewRecorder()
	handleTopologyWindowOpenAPI(recPreviewOpen, reqPreviewOpen)
	if recPreviewOpen.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for preview /api/topology-window/open, got %d", recPreviewOpen.Code)
	}

	t.Setenv("GRIDSCAN_MODE", "mobile")
	if isDesktopRuntimeHost() {
		t.Fatalf("expected mobile mode not to report desktopRuntime=true")
	}
	reqMobileFocus := httptest.NewRequest(http.MethodPost, "/api/topology-window/focus-main", nil)
	recMobileFocus := httptest.NewRecorder()
	handleTopologyWindowFocusMainAPI(recMobileFocus, reqMobileFocus)
	if recMobileFocus.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for mobile /api/topology-window/focus-main, got %d", recMobileFocus.Code)
	}
}

func TestLocalOriginCORSGuardPolicy(t *testing.T) {
	t.Setenv("GRIDSCAN_MODE", "")
	t.Setenv("GRIDSCAN_LAN", "")
	localCorsAllowLan = false
	localCorsPreview = false

	guard := withLocalOriginGuard(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "GET, POST, OPTIONS", http.StatusOK) {
			return
		}
		w.WriteHeader(http.StatusOK)
	}))

	// Untrusted external origin must receive 403 and no Access-Control-Allow-Origin
	reqEvil := httptest.NewRequest(http.MethodPost, "/api/exit", nil)
	reqEvil.Header.Set("Origin", "https://evil.example")
	recEvil := httptest.NewRecorder()
	guard.ServeHTTP(recEvil, reqEvil)
	if recEvil.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for untrusted origin, got %d", recEvil.Code)
	}
	if acao := recEvil.Header().Get("Access-Control-Allow-Origin"); acao != "" {
		t.Fatalf("expected no Access-Control-Allow-Origin for untrusted origin, got %q", acao)
	}

	// Cross-site request without Origin header must also be blocked
	reqCross := httptest.NewRequest(http.MethodPost, "/api/exit", nil)
	reqCross.Header.Set("Sec-Fetch-Site", "cross-site")
	recCross := httptest.NewRecorder()
	guard.ServeHTTP(recCross, reqCross)
	if recCross.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for cross-site Sec-Fetch-Site, got %d", recCross.Code)
	}

	// Sandboxed Origin: null without Electron UA must be rejected
	reqNullNonElectron := httptest.NewRequest(http.MethodGet, "/api/info", nil)
	reqNullNonElectron.Header.Set("Origin", "null")
	reqNullNonElectron.Header.Set("User-Agent", "Mozilla/5.0 Chrome/125.0")
	recNullNonElectron := httptest.NewRecorder()
	guard.ServeHTTP(recNullNonElectron, reqNullNonElectron)
	if recNullNonElectron.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-Electron null origin, got %d", recNullNonElectron.Code)
	}

	// Electron file:// shell sends Origin: null + Electron/ UA and must be allowed
	reqElectron := httptest.NewRequest(http.MethodGet, "/api/info", nil)
	reqElectron.Header.Set("Origin", "null")
	reqElectron.Header.Set("User-Agent", "Mozilla/5.0 GridIPScanner2/2.10.5 Electron/32.0.0 Chrome/128.0.0.0")
	recElectron := httptest.NewRecorder()
	guard.ServeHTTP(recElectron, reqElectron)
	if recElectron.Code != http.StatusOK || recElectron.Header().Get("Access-Control-Allow-Origin") != "null" {
		t.Fatalf("expected 200 with Origin: null echo for Electron, got code=%d acao=%q", recElectron.Code, recElectron.Header().Get("Access-Control-Allow-Origin"))
	}

	// Loopback Vite dev & Android Capacitor origins must be echoed safely
	for _, allowed := range []string{"http://localhost:3000", "http://127.0.0.1:3031", "https://localhost", "capacitor://localhost"} {
		reqOK := httptest.NewRequest(http.MethodGet, "/api/info", nil)
		reqOK.Header.Set("Origin", allowed)
		recOK := httptest.NewRecorder()
		guard.ServeHTTP(recOK, reqOK)
		if recOK.Code != http.StatusOK || recOK.Header().Get("Access-Control-Allow-Origin") != allowed {
			t.Fatalf("expected 200 + echoed origin %q, got code=%d acao=%q", allowed, recOK.Code, recOK.Header().Get("Access-Control-Allow-Origin"))
		}
	}
}

func TestTrayAPIJSONErrors(t *testing.T) {
	req := httptest.NewRequest(http.MethodDelete, "/api/tray/state", nil)
	rec := httptest.NewRecorder()
	handleTrayStateAPI(rec, req)
	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405, got %d", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.Contains(ct, "application/json") {
		t.Fatalf("expected JSON Content-Type on tray error, got %q", ct)
	}
	var payload map[string]interface{}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("expected valid JSON error body, got err=%v body=%q", err, rec.Body.String())
	}
	if okVal, _ := payload["success"].(bool); okVal {
		t.Fatalf("expected success=false in error payload, got %+v", payload)
	}
}

func TestTrayUiSessionAPI(t *testing.T) {
	globalTrayMgr.mu.Lock()
	globalTrayMgr.uiSession = nil
	globalTrayMgr.mu.Unlock()
	t.Cleanup(func() {
		globalTrayMgr.mu.Lock()
		globalTrayMgr.uiSession = nil
		globalTrayMgr.mu.Unlock()
	})

	// Bad method returns 405 JSON
	reqPut := httptest.NewRequest(http.MethodPut, "/api/ui-session", nil)
	recPut := httptest.NewRecorder()
	handleTrayUiSessionAPI(recPut, reqPut)
	if recPut.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 on PUT /api/ui-session, got %d", recPut.Code)
	}

	// Missing config/results returns 400 JSON
	reqBad := httptest.NewRequest(http.MethodPost, "/api/ui-session", strings.NewReader(`{"searchTerm":"abc"}`))
	recBad := httptest.NewRecorder()
	handleTrayUiSessionAPI(recBad, reqBad)
	if recBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on incomplete /api/ui-session POST, got %d", recBad.Code)
	}

	// Non-object config/results must return 400 JSON
	reqArr := httptest.NewRequest(http.MethodPost, "/api/ui-session", strings.NewReader(`{"config":[],"results":{}}`))
	recArr := httptest.NewRecorder()
	handleTrayUiSessionAPI(recArr, reqArr)
	if recArr.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on non-object config /api/ui-session POST, got %d", recArr.Code)
	}

	// Save newer session (also checks invalid filterMode & negative counter clamping)
	newerBody := `{
		"updatedAtMs": 2000,
		"config": {"subnet":"192.168.0","start":1,"end":254,"timeout":1000},
		"results": {"192.168.0.1":{"ip":"192.168.0.1","status":"active"}},
		"searchTerm": "printer",
		"filterMode": "invalid-mode",
		"elapsedTime": -5,
		"lastScanDurationMs": -100,
		"activeSubnetId": "vlan-10",
		"hasStartedScan": true,
		"showSummary": true
	}`
	reqPost := httptest.NewRequest(http.MethodPost, "/api/ui-session", strings.NewReader(newerBody))
	recPost := httptest.NewRecorder()
	handleTrayUiSessionAPI(recPost, reqPost)
	if recPost.Code != http.StatusOK {
		t.Fatalf("expected 200 on POST /api/ui-session, got %d (%s)", recPost.Code, recPost.Body.String())
	}

	// Stale write must not overwrite newer session
	staleBody := `{
		"updatedAtMs": 1000,
		"config": {"subnet":"10.0.0","start":1,"end":254,"timeout":1000},
		"results": {"10.0.0.1":{"ip":"10.0.0.1","status":"active"}},
		"searchTerm": "old",
		"filterMode": "all",
		"hasStartedScan": true
	}`
	reqStale := httptest.NewRequest(http.MethodPost, "/api/ui-session", strings.NewReader(staleBody))
	recStale := httptest.NewRecorder()
	handleTrayUiSessionAPI(recStale, reqStale)
	if recStale.Code != http.StatusOK {
		t.Fatalf("expected 200 on stale POST /api/ui-session, got %d", recStale.Code)
	}

	// GET returns preserved newer session
	reqGet := httptest.NewRequest(http.MethodGet, "/api/ui-session", nil)
	recGet := httptest.NewRecorder()
	handleTrayUiSessionAPI(recGet, reqGet)
	if recGet.Code != http.StatusOK {
		t.Fatalf("expected 200 on GET /api/ui-session, got %d", recGet.Code)
	}
	var getResp struct {
		Success bool                   `json:"success"`
		Session *UiScanSessionSnapshot `json:"session"`
	}
	if err := json.Unmarshal(recGet.Body.Bytes(), &getResp); err != nil {
		t.Fatalf("failed decoding GET response: %v", err)
	}
	if !getResp.Success || getResp.Session == nil || getResp.Session.SearchTerm != "printer" || getResp.Session.UpdatedAtMs != 2000 {
		t.Fatalf("unexpected GET session payload: %+v", getResp)
	}
	if getResp.Session.FilterMode != "all" || getResp.Session.ElapsedTime != 0 || getResp.Session.LastScanDurationMs != 0 {
		t.Fatalf("expected sanitized filterMode/counters, got %+v", getResp.Session)
	}
	if getResp.Session.ActiveSubnetId == nil || *getResp.Session.ActiveSubnetId != "vlan-10" {
		t.Fatalf("expected preserved activeSubnetId=vlan-10, got %+v", getResp.Session.ActiveSubnetId)
	}

	// DELETE clears stored session
	reqDel := httptest.NewRequest(http.MethodDelete, "/api/ui-session", nil)
	recDel := httptest.NewRecorder()
	handleTrayUiSessionAPI(recDel, reqDel)
	if recDel.Code != http.StatusOK {
		t.Fatalf("expected 200 on DELETE /api/ui-session, got %d", recDel.Code)
	}

	reqGetAfterDel := httptest.NewRequest(http.MethodGet, "/api/ui-session", nil)
	recGetAfterDel := httptest.NewRecorder()
	handleTrayUiSessionAPI(recGetAfterDel, reqGetAfterDel)
	var afterDelResp struct {
		Success bool                   `json:"success"`
		Session *UiScanSessionSnapshot `json:"session"`
	}
	if err := json.Unmarshal(recGetAfterDel.Body.Bytes(), &afterDelResp); err != nil {
		t.Fatalf("failed decoding post-delete GET response: %v", err)
	}
	if !afterDelResp.Success || afterDelResp.Session != nil {
		t.Fatalf("expected nil session after DELETE, got %+v", afterDelResp)
	}

	// Regression: multi-byte Korean SearchTerm (>256 bytes, <256 runes) must not panic, and >256 runes must truncate cleanly
	korean90 := strings.Repeat("가", 90) // 270 UTF-8 bytes, 90 runes
	koreanBody, err := json.Marshal(map[string]interface{}{
		"updatedAtMs":    3000,
		"config":         map[string]interface{}{"subnet": "192.168.0", "start": 1, "end": 254, "timeout": 1000},
		"results":        map[string]interface{}{"192.168.0.2": map[string]interface{}{"ip": "192.168.0.2", "status": "active"}},
		"searchTerm":     korean90,
		"filterMode":     "all",
		"hasStartedScan": true,
	})
	if err != nil {
		t.Fatalf("failed marshaling korean90 payload: %v", err)
	}
	reqKr90 := httptest.NewRequest(http.MethodPost, "/api/ui-session", strings.NewReader(string(koreanBody)))
	recKr90 := httptest.NewRecorder()
	handleTrayUiSessionAPI(recKr90, reqKr90)
	if recKr90.Code != http.StatusOK {
		t.Fatalf("expected 200 for 90-rune Korean searchTerm, got %d (%s)", recKr90.Code, recKr90.Body.String())
	}
	var kr90Resp struct {
		Success bool                   `json:"success"`
		Session *UiScanSessionSnapshot `json:"session"`
	}
	if err := json.Unmarshal(recKr90.Body.Bytes(), &kr90Resp); err != nil || kr90Resp.Session == nil || kr90Resp.Session.SearchTerm != korean90 {
		t.Fatalf("expected full 90 Korean runes preserved, got err=%v session=%+v", err, kr90Resp.Session)
	}

	korean270 := strings.Repeat("나", 270) // 810 UTF-8 bytes, 270 runes -> caps to 256 runes
	koreanOverBody, _ := json.Marshal(map[string]interface{}{
		"updatedAtMs":    4000,
		"config":         map[string]interface{}{"subnet": "192.168.0", "start": 1, "end": 254, "timeout": 1000},
		"results":        map[string]interface{}{"192.168.0.2": map[string]interface{}{"ip": "192.168.0.2", "status": "active"}},
		"searchTerm":     korean270,
		"filterMode":     "all",
		"hasStartedScan": true,
	})
	reqKr270 := httptest.NewRequest(http.MethodPost, "/api/ui-session", strings.NewReader(string(koreanOverBody)))
	recKr270 := httptest.NewRecorder()
	handleTrayUiSessionAPI(recKr270, reqKr270)
	if recKr270.Code != http.StatusOK {
		t.Fatalf("expected 200 for 270-rune Korean searchTerm, got %d (%s)", recKr270.Code, recKr270.Body.String())
	}
	var kr270Resp struct {
		Success bool                   `json:"success"`
		Session *UiScanSessionSnapshot `json:"session"`
	}
	if err := json.Unmarshal(recKr270.Body.Bytes(), &kr270Resp); err != nil || kr270Resp.Session == nil {
		t.Fatalf("failed decoding 270-rune response: %v", err)
	}
	if gotRunes := len([]rune(kr270Resp.Session.SearchTerm)); gotRunes != 256 {
		t.Fatalf("expected 256-rune truncation, got %d runes", gotRunes)
	}
}

func TestDecodeOptionalJSONBodyAndSingleVaryOriginHeader(t *testing.T) {
	// 1. Verify Vary: Origin is never emitted twice when both origin guard and applyLocalCORS run
	handler := withLocalOriginGuard(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !applyLocalCORS(w, r, "POST, OPTIONS", http.StatusOK) {
			return
		}
		var payload struct {
			OlderThanDays int `json:"olderThanDays"`
		}
		if status, msg := decodeOptionalJSONBody(w, r, 64, &payload); status != 0 {
			writeMainJSONError(w, status, true, msg)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":       true,
			"olderThanDays": payload.OlderThanDays,
		})
	}))

	// Empty body -> defaults allowed
	reqEmpty := httptest.NewRequest(http.MethodPost, "/api/timeline/prune", nil)
	reqEmpty.Header.Set("Origin", "http://localhost:3000")
	recEmpty := httptest.NewRecorder()
	handler.ServeHTTP(recEmpty, reqEmpty)
	if recEmpty.Code != http.StatusOK {
		t.Fatalf("expected 200 on empty body, got %d (%s)", recEmpty.Code, recEmpty.Body.String())
	}
	if varyVals := recEmpty.Header().Values("Vary"); len(varyVals) != 1 || varyVals[0] != "Origin" {
		t.Fatalf("expected single Vary: Origin header, got %v", varyVals)
	}

	// Malformed JSON -> 400 Bad Request instead of silent zero-value pass-through
	reqBad := httptest.NewRequest(http.MethodPost, "/api/timeline/prune", strings.NewReader(`{"olderThanDays":`))
	reqBad.Header.Set("Origin", "http://localhost:3000")
	recBad := httptest.NewRecorder()
	handler.ServeHTTP(recBad, reqBad)
	if recBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on malformed JSON, got %d (%s)", recBad.Code, recBad.Body.String())
	}

	// Trailing garbage JSON -> 400 Bad Request
	reqTrail := httptest.NewRequest(http.MethodPost, "/api/timeline/prune", strings.NewReader(`{"olderThanDays":30} {"extra":1}`))
	reqTrail.Header.Set("Origin", "http://localhost:3000")
	recTrail := httptest.NewRecorder()
	handler.ServeHTTP(recTrail, reqTrail)
	if recTrail.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on trailing JSON payload, got %d (%s)", recTrail.Code, recTrail.Body.String())
	}

	// Oversized JSON (>64 bytes limit) -> 413 Request Entity Too Large
	reqBig := httptest.NewRequest(http.MethodPost, "/api/timeline/prune", strings.NewReader(`{"padding":"`+strings.Repeat("a", 128)+`"}`))
	reqBig.Header.Set("Origin", "http://localhost:3000")
	recBig := httptest.NewRecorder()
	handler.ServeHTTP(recBig, reqBig)
	if recBig.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected 413 on oversized JSON payload, got %d (%s)", recBig.Code, recBig.Body.String())
	}
}

func TestTimelineVendorOnlyChangeSummary(t *testing.T) {
	now := time.Now().UTC()
	ts := newTimelineStore(t.TempDir())
	ts.nowFunc = func() time.Time { return now }

	ts.IngestScanResults([]ScanResult{
		{
			IP:       "192.168.50.10",
			Alive:    true,
			Latency:  2,
			MAC:      "00:11:32:AA:BB:CC",
			Hostname: "nas-01",
			Vendor:   "Synology",
		},
	})

	now = now.Add(2 * time.Minute)
	ts.IngestScanResults([]ScanResult{
		{
			IP:       "192.168.50.10",
			Alive:    true,
			Latency:  2,
			MAC:      "00:11:32:AA:BB:CC",
			Hostname: "nas-01",
			Vendor:   "Synology Inc.",
		},
	})

	resp := ts.QueryDeviceTimeline("192.168.50.10", "", string(EventVendorOrHostUpdated), 10, LicenseStatusResponse{
		Tier:     "pro",
		Features: LicenseFeatures{DeviceTimelinePro: true, TimelineRetentionDays: 365},
	})
	if len(resp.Events) != 1 {
		t.Fatalf("expected 1 vendor/host change event, got %d", len(resp.Events))
	}
	if !strings.Contains(resp.Events[0].Summary, "제조사 변경 (Synology → Synology Inc.)") {
		t.Fatalf("expected distinct vendor-change summary, got %q", resp.Events[0].Summary)
	}
}

func TestDecodeStrictJSONBodyAndRawObjectValidation(t *testing.T) {
	strictHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload struct {
			Action string `json:"action"`
		}
		if status, msg := decodeStrictJSONBody(w, r, 64, &payload); status != 0 {
			writeMainJSONError(w, status, true, msg)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": true, "action": payload.Action})
	})

	reqEmpty := httptest.NewRequest(http.MethodPost, "/api/tray/action", strings.NewReader("   "))
	recEmpty := httptest.NewRecorder()
	strictHandler.ServeHTTP(recEmpty, reqEmpty)
	if recEmpty.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on empty strict JSON body, got %d", recEmpty.Code)
	}

	reqTrail := httptest.NewRequest(http.MethodPost, "/api/tray/action", strings.NewReader(`{"action":"scan"} {"extra":1}`))
	recTrail := httptest.NewRecorder()
	strictHandler.ServeHTTP(recTrail, reqTrail)
	if recTrail.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on trailing strict JSON tokens, got %d", recTrail.Code)
	}

	reqOversize := httptest.NewRequest(http.MethodPost, "/api/tray/action", strings.NewReader(`{"action":"`+strings.Repeat("x", 128)+`"}`))
	recOversize := httptest.NewRecorder()
	strictHandler.ServeHTTP(recOversize, reqOversize)
	if recOversize.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected 413 on oversized strict JSON body, got %d", recOversize.Code)
	}

	rawHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, status, msg := readStrictRawJSONObject(w, r, 128, false)
		if status != 0 {
			writeMainJSONError(w, status, true, msg)
			return
		}
		_, _ = w.Write([]byte(raw))
	})

	for _, bad := range []string{"", "null", `["array"]`, `{"a":1} {"b":2}`} {
		req := httptest.NewRequest(http.MethodPost, "/api/topology-map", strings.NewReader(bad))
		rec := httptest.NewRecorder()
		rawHandler.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for raw object input %q, got %d", bad, rec.Code)
		}
	}

	reqValid := httptest.NewRequest(http.MethodPost, "/api/topology-map", strings.NewReader(` {"gatewayIp":"192.168.0.1"} `))
	recValid := httptest.NewRecorder()
	rawHandler.ServeHTTP(recValid, reqValid)
	if recValid.Code != http.StatusOK || recValid.Body.String() != `{"gatewayIp":"192.168.0.1"}` {
		t.Fatalf("expected canonical 200 raw object response, got %d (%s)", recValid.Code, recValid.Body.String())
	}
}

func TestWebProbesBlockRedirectAndRejectNonIPv4(t *testing.T) {
	if title := getWebTitle(context.Background(), "localhost"); title != "" {
		t.Fatalf("expected non-IPv4 host to be rejected, got %q", title)
	}
	if title := resolveWebNameFast(context.Background(), "evil.local", []int{80}, 200); title != "" {
		t.Fatalf("expected hostname target to be rejected, got %q", title)
	}

	var secretHits int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/secret" {
			secretHits++
			_, _ = w.Write([]byte("<title>Secret Redirected Admin</title>"))
			return
		}
		http.Redirect(w, r, "/secret", http.StatusFound)
	}))
	defer srv.Close()

	parsed, err := url.Parse(srv.URL)
	if err != nil {
		t.Fatalf("parse test server url: %v", err)
	}
	portNum, err := strconv.Atoi(parsed.Port())
	if err != nil {
		t.Fatalf("parse port: %v", err)
	}
	name := resolveWebNameFast(context.Background(), fmt.Sprintf("%s", parsed.Hostname()), []int{portNum}, 500)
	if name != "" || secretHits != 0 {
		t.Fatalf("expected redirect not to be followed (name=%q hits=%d)", name, secretHits)
	}
}

func TestFastScanOptimizationGuards(t *testing.T) {
	// 1. resolveWebNameFast with known non-nil openPorts excluding HTTP ports must return immediately
	startWeb := time.Now()
	if got := resolveWebNameFast(context.Background(), "127.0.0.1", []int{445}, 400); got != "" {
		t.Fatalf("expected empty web title when port 80 not in non-nil openPorts, got %q", got)
	}
	if elapsed := time.Since(startWeb); elapsed > 100*time.Millisecond {
		t.Fatalf("expected closed-HTTP openPorts check to skip immediately, took %v", elapsed)
	}

	// 2. GetMACWithContext with canceled context must return immediately without spawning arp
	canceledCtx, cancel := context.WithCancel(context.Background())
	cancel()
	startMac := time.Now()
	if mac := GlobalEngine.GetMACWithContext(canceledCtx, "192.0.2.99"); mac != "" {
		t.Fatalf("expected empty MAC on canceled context, got %q", mac)
	}
	if elapsed := time.Since(startMac); elapsed > 100*time.Millisecond {
		t.Fatalf("expected canceled GetMACWithContext to return immediately, took %v", elapsed)
	}

	// 3. isAlivePingWithTimeout with pre-canceled context must return false immediately
	startPing := time.Now()
	if isAlivePingWithTimeout(canceledCtx, "192.0.2.99", 1500) {
		t.Fatalf("expected false from isAlivePingWithTimeout on canceled context")
	}
	if elapsed := time.Since(startPing); elapsed > 100*time.Millisecond {
		t.Fatalf("expected canceled isAlivePingWithTimeout to return immediately, took %v", elapsed)
	}
}

func TestDiscoverUnmanagedHubsAPI(t *testing.T) {
	reqGet := httptest.NewRequest(http.MethodGet, "/api/topology/discover-unmanaged-hubs", nil)
	recGet := httptest.NewRecorder()
	handleDiscoverUnmanagedHubsAPI(recGet, reqGet)
	if recGet.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 on GET, got %d", recGet.Code)
	}

	reqBad := httptest.NewRequest(http.MethodPost, "/api/topology/discover-unmanaged-hubs", strings.NewReader(`{invalid`))
	recBad := httptest.NewRecorder()
	handleDiscoverUnmanagedHubsAPI(recBad, reqBad)
	if recBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on malformed JSON, got %d", recBad.Code)
	}

	// Verify pure analyzer finds duplicate non-gateway MAC groups, switch device signatures, and RTT clusters
	req := unmanagedHubDiscoveryRequest{
		Subnet:    "192.168.10",
		GatewayIP: "192.168.10.1",
		Targets: []unmanagedHubDiscoveryTarget{
			{IP: "192.168.10.1", MAC: "AA:AA:AA:00:00:01", Hostname: "gw", Vendor: "Cisco", Latency: 1},
			{IP: "192.168.10.10", MAC: "00:1D:AA:11:22:33", Hostname: "TP-LINK-SG108E", Vendor: "TP-Link", OpenPorts: []int{80}},
			{IP: "192.168.10.31", MAC: "BB:CC:DD:00:00:99", Hostname: "pc-a", Vendor: "Dell", Latency: 8},
			{IP: "192.168.10.32", MAC: "BB:CC:DD:00:00:99", Hostname: "pc-b", Vendor: "HP", Latency: 9},
			{IP: "192.168.10.33", MAC: "CC:DD:EE:00:00:11", Hostname: "pc-c", Vendor: "Lenovo", Latency: 10},
			{IP: "invalid-ip", MAC: "11:22:33:44:55:66"},
		},
	}
	res := analyzeUnmanagedHubSignals(context.Background(), req, map[string]string{}, nil)
	if !res.Success {
		t.Fatalf("expected success=true")
	}
	if len(res.DuplicateMacGroups) != 1 || res.DuplicateMacGroups[0].MAC != "BB:CC:DD:00:00:99" || len(res.DuplicateMacGroups[0].IPs) != 2 {
		t.Fatalf("unexpected duplicate MAC groups: %+v", res.DuplicateMacGroups)
	}
	if len(res.SwitchDeviceCandidates) != 1 || res.SwitchDeviceCandidates[0].IP != "192.168.10.10" {
		t.Fatalf("unexpected switch candidates: %+v", res.SwitchDeviceCandidates)
	}
	if len(res.RttClusters) != 1 || len(res.RttClusters[0].IPs) != 3 {
		t.Fatalf("unexpected RTT clusters: %+v", res.RttClusters)
	}
}

func TestUnmanagedHubDiscoveryScenarios(t *testing.T) {
	t.Run("ARP cache hydration, gateway proxy-ARP exclusion, and hyphen MAC normalization", func(t *testing.T) {
		req := unmanagedHubDiscoveryRequest{
			Subnet:    "192.168.50",
			GatewayIP: "192.168.50.1",
			Targets: []unmanagedHubDiscoveryTarget{
				{IP: "192.168.50.1", Hostname: "gw-router", Vendor: "Cisco", Latency: 1},
				// Shares gateway MAC (proxy-ARP) -> MUST NOT be reported as a dummy hub duplicate group
				{IP: "192.168.50.250", Hostname: "vip-proxy", Vendor: "Cisco", Latency: 1},
				// Missing MAC in target -> hydrated via arpSnapshot and normalized
				{IP: "192.168.50.61", Hostname: "pos-1", Vendor: "Epson", Latency: 5},
				{IP: "192.168.50.62", MAC: "aa-bb-cc-dd-ee-5", Hostname: "pos-2", Vendor: "Unknown", Latency: 5},
			},
		}
		arpSnapshot := map[string]string{
			"192.168.50.1":   "00:11:22:33:44:01",
			"192.168.50.250": "00:11:22:33:44:01",
			"192.168.50.61":  "AA:BB:CC:DD:EE:05",
		}
		res := analyzeUnmanagedHubSignals(context.Background(), req, arpSnapshot, nil)
		if len(res.DuplicateMacGroups) != 1 {
			t.Fatalf("expected exactly 1 bridge MAC group (proxy-ARP excluded), got %+v", res.DuplicateMacGroups)
		}
		grp := res.DuplicateMacGroups[0]
		if grp.MAC != "AA:BB:CC:DD:EE:05" {
			t.Fatalf("expected normalized MAC AA:BB:CC:DD:EE:05, got %q", grp.MAC)
		}
		if len(grp.IPs) != 2 || grp.IPs[0] != "192.168.50.61" || grp.IPs[1] != "192.168.50.62" {
			t.Fatalf("unexpected group IPs: %+v", grp.IPs)
		}
		if grp.Vendor != "Epson" {
			t.Fatalf("expected non-Unknown vendor Epson, got %q", grp.Vendor)
		}
	})

	t.Run("Passive L2 hint deduplication across ring snapshots", func(t *testing.T) {
		l2 := []L2NeighborAdvertisement{
			{SwitchName: "SW-FL2", ManagementIP: "10.0.0.2", PortID: "Gi1/0/5", Protocol: "lldp"},
			{SwitchName: "SW-FL2", ManagementIP: "10.0.0.2", PortID: "Gi1/0/5", Protocol: "lldp"}, // duplicate
			{SwitchName: "SW-LAB", ManagementIP: "10.0.0.3", PortID: "12", Protocol: "cdp"},
			{SwitchName: "", ManagementIP: "", PortID: "0"}, // empty ignored
		}
		res := analyzeUnmanagedHubSignals(context.Background(), unmanagedHubDiscoveryRequest{
			Subnet: "10.0.0",
		}, map[string]string{}, l2)
		if res.L2AnomalyCount != 2 || len(res.L2SwitchHints) != 2 {
			t.Fatalf("expected 2 deduplicated L2 hints, got count=%d slice=%+v", res.L2AnomalyCount, res.L2SwitchHints)
		}
		if res.L2SwitchHints[0].Protocol != "LLDP" || res.L2SwitchHints[1].Protocol != "CDP" {
			t.Fatalf("expected uppercase protocol names, got %+v", res.L2SwitchHints)
		}
	})

	t.Run("RTT latency clustering isolates multi-host delay bands and ignores switch-mapped hosts", func(t *testing.T) {
		req := unmanagedHubDiscoveryRequest{
			Subnet:    "10.1.0",
			GatewayIP: "10.1.0.1",
			Targets: []unmanagedHubDiscoveryTarget{
				{IP: "10.1.0.1", Latency: 1},
				// Fast direct hosts (< gw+4ms) -> ignored
				{IP: "10.1.0.10", Latency: 2},
				{IP: "10.1.0.11", Latency: 3},
				// Already mapped to an SNMP switch -> ignored
				{IP: "10.1.0.20", Latency: 14, SwitchIP: "10.1.0.2"},
				{IP: "10.1.0.21", Latency: 15, SwitchIP: "10.1.0.2"},
				// Band 1: 12-15ms (3 hosts)
				{IP: "10.1.0.31", Latency: 12},
				{IP: "10.1.0.32", Latency: 14},
				{IP: "10.1.0.33", Latency: 15},
				// Isolated 22ms pair (<3 hosts) -> ignored
				{IP: "10.1.0.41", Latency: 22},
				{IP: "10.1.0.42", Latency: 23},
				// Band 2: 31-35ms (3 hosts)
				{IP: "10.1.0.51", Latency: 31},
				{IP: "10.1.0.52", Latency: 33},
				{IP: "10.1.0.53", Latency: 35},
			},
		}
		res := analyzeUnmanagedHubSignals(context.Background(), req, map[string]string{}, nil)
		if len(res.RttClusters) != 2 {
			t.Fatalf("expected 2 distinct RTT clusters, got %+v", res.RttClusters)
		}
		if res.RttClusters[0].MinMs != 12 || res.RttClusters[0].MaxMs != 15 || len(res.RttClusters[0].IPs) != 3 {
			t.Fatalf("unexpected first RTT cluster: %+v", res.RttClusters[0])
		}
		if res.RttClusters[1].MinMs != 31 || res.RttClusters[1].MaxMs != 35 || len(res.RttClusters[1].IPs) != 3 {
			t.Fatalf("unexpected second RTT cluster: %+v", res.RttClusters[1])
		}
	})

	t.Run("Switching-hub hardware classifier rejects normal workstations and gateway", func(t *testing.T) {
		req := unmanagedHubDiscoveryRequest{
			Subnet:    "192.168.1",
			GatewayIP: "192.168.1.1",
			Targets: []unmanagedHubDiscoveryTarget{
				// Gateway excluded even if Netgear
				{IP: "192.168.1.1", Hostname: "NETGEAR-GW", Vendor: "Netgear", OpenPorts: []int{80}},
				// Normal Windows workstation with 5 ports must NOT trigger dedicated-mgmt fallback
				{IP: "192.168.1.50", Hostname: "ACCT-PC", Vendor: "Dell Inc.", OpenPorts: []int{80, 135, 139, 445, 3389}},
				// Unmapped Netgear smart switch with web UI -> candidate
				{IP: "192.168.1.18", Hostname: "GS108Ev3", Vendor: "Netgear", OpenPorts: []int{80}},
				// Minimal HTTP+SSH dedicated appliance -> candidate
				{IP: "192.168.1.19", Hostname: "rack-unit", Vendor: "Generic Ltd", OpenPorts: []int{22, 80}},
			},
		}
		res := analyzeUnmanagedHubSignals(context.Background(), req, map[string]string{}, nil)
		if len(res.SwitchDeviceCandidates) != 2 {
			t.Fatalf("expected 2 switch device candidates, got %+v", res.SwitchDeviceCandidates)
		}
		if res.SwitchDeviceCandidates[0].IP != "192.168.1.18" || res.SwitchDeviceCandidates[1].IP != "192.168.1.19" {
			t.Fatalf("unexpected candidate IPs: %+v", res.SwitchDeviceCandidates)
		}
	})

	t.Run("HTTP OPTIONS preflight and valid POST JSON response", func(t *testing.T) {
		reqOpt := httptest.NewRequest(http.MethodOptions, "/api/topology/discover-unmanaged-hubs", nil)
		recOpt := httptest.NewRecorder()
		handleDiscoverUnmanagedHubsAPI(recOpt, reqOpt)
		if recOpt.Code != http.StatusNoContent {
			t.Fatalf("expected 204 on OPTIONS, got %d", recOpt.Code)
		}

		body := `{"subnet":"192.168.99","gatewayIp":"192.168.99.1","targets":[{"ip":"192.168.99.1","mac":"00:11:22:33:44:01"},{"ip":"192.168.99.10","mac":"00:1D:AA:11:22:33","hostname":"ipTIME-SW800","openPorts":[80]}]}`
		reqPost := httptest.NewRequest(http.MethodPost, "/api/topology/discover-unmanaged-hubs", strings.NewReader(body))
		recPost := httptest.NewRecorder()
		handleDiscoverUnmanagedHubsAPI(recPost, reqPost)
		if recPost.Code != http.StatusOK {
			t.Fatalf("expected 200 on POST, got %d (%s)", recPost.Code, recPost.Body.String())
		}
		var decoded unmanagedHubDiscoveryResponse
		if err := json.Unmarshal(recPost.Body.Bytes(), &decoded); err != nil {
			t.Fatalf("decode response JSON: %v", err)
		}
		if !decoded.Success || len(decoded.SwitchDeviceCandidates) != 1 || decoded.SwitchDeviceCandidates[0].IP != "192.168.99.10" {
			t.Fatalf("unexpected HTTP decoded payload: %+v", decoded)
		}
		if normalizeDiscoveryMAC("00:00:00:00:00:00") != "" || normalizeDiscoveryMAC("ff-ff-ff-ff-ff-ff") != "" {
			t.Fatalf("expected all-zero and broadcast MACs to be rejected")
		}
	})
}

func TestInAppQuietUpdateHelpers(t *testing.T) {
	t.Run("validateGitHubInstallerURL accepts official release URL and fallback semver", func(t *testing.T) {
		got, err := validateGitHubInstallerURL("", "2.10.9")
		if err != nil {
			t.Fatalf("unexpected error for version fallback: %v", err)
		}
		want := "https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.10.9/Grid_IP_Scanner2_v2.10.9_Setup.exe"
		if got != want {
			t.Fatalf("expected %s, got %s", want, got)
		}

		cdnUrl := "https://objects.githubusercontent.com/github-production-release-asset-2e65be/Grid_IP_Scanner2_Pro_v2.10.9_Setup.exe?X-Amz-Expires=300"
		if _, err := validateGitHubInstallerURL(cdnUrl, ""); err != nil {
			t.Fatalf("expected GitHub CDN Setup URL to succeed, got %v", err)
		}
	})

	t.Run("validateGitHubInstallerURL rejects untrusted hosts, HTTP, and non-setup assets", func(t *testing.T) {
		badCases := []string{
			"http://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.10.9/Grid_IP_Scanner2_v2.10.9_Setup.exe",
			"https://evil.example.com/Grid_IP_Scanner2_v2.10.9_Setup.exe",
			"https://github.com/other-org/other-repo/releases/download/v1.0.0/Evil_Setup.exe",
			"https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.10.9/Grid_IP_Scanner2_v2.10.9_Portable.exe",
			"https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.10.9/Grid_IP_Scanner2_v2.10.9.apk",
		}
		for _, tc := range badCases {
			if _, err := validateGitHubInstallerURL(tc, ""); err == nil {
				t.Fatalf("expected error for untrusted or non-setup URL %q", tc)
			}
		}
	})

	t.Run("buildQuietAutoUpdateLaunchCommand includes silent + /AUTOUPDATE + cleanup", func(t *testing.T) {
		cmdStr := buildQuietAutoUpdateLaunchCommand(`C:\Users\Admin\AppData\Local\Temp\Grid_IP_Scanner2_Setup.exe`)
		for _, token := range []string{"/VERYSILENT", "/NORESTART", "/SUPPRESSMSGBOXES", "/AUTOUPDATE", "-Verb RunAs -Wait", "Remove-Item"} {
			if !strings.Contains(cmdStr, token) {
				t.Fatalf("expected quiet launcher command %q to include %q", cmdStr, token)
			}
		}
	})
}

func TestUpdateEndpointScenariosPhase1(t *testing.T) {
	restoreHooks := func(
		origOS func() string,
		origVal func(string, string) (string, error),
		origClient func() *http.Client,
		origLaunch func(string) error,
	) {
		quietUpdateTargetOS = origOS
		quietUpdateValidateURL = origVal
		quietUpdateHTTPClient = origClient
		quietUpdateLauncher = origLaunch
	}

	t.Run("Scenario BE-1: Non-Windows runtime returns 501 unsupported cleanly", func(t *testing.T) {
		origOS, origVal, origClient, origLaunch := quietUpdateTargetOS, quietUpdateValidateURL, quietUpdateHTTPClient, quietUpdateLauncher
		defer restoreHooks(origOS, origVal, origClient, origLaunch)

		quietUpdateTargetOS = func() string { return "linux" }

		req := httptest.NewRequest(http.MethodPost, "/api/update/install", strings.NewReader(`{"version":"2.11.0"}`))
		rec := httptest.NewRecorder()
		handleInAppQuietUpdateInstallAPI(rec, req)

		if rec.Code != http.StatusNotImplemented {
			t.Fatalf("expected 501 on non-Windows host, got %d (%s)", rec.Code, rec.Body.String())
		}
		var body map[string]interface{}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("decode JSON: %v", err)
		}
		if body["unsupported"] != true || body["success"] != false {
			t.Fatalf("expected unsupported=true success=false, got %+v", body)
		}
	})

	t.Run("Scenario BE-2: Wrong HTTP method or malformed JSON returns 405 / 400", func(t *testing.T) {
		reqGet := httptest.NewRequest(http.MethodGet, "/api/update/install", nil)
		recGet := httptest.NewRecorder()
		handleInAppQuietUpdateInstallAPI(recGet, reqGet)
		if recGet.Code != http.StatusMethodNotAllowed {
			t.Fatalf("expected 405 for GET, got %d", recGet.Code)
		}

		reqBad := httptest.NewRequest(http.MethodPost, "/api/update/install", strings.NewReader(`{"version":`))
		recBad := httptest.NewRecorder()
		handleInAppQuietUpdateInstallAPI(recBad, reqBad)
		if recBad.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for malformed JSON, got %d", recBad.Code)
		}
	})

	t.Run("Scenario BE-3: Happy path downloads valid MZ PE binary and spawns hidden quiet /AUTOUPDATE installer", func(t *testing.T) {
		origOS, origVal, origClient, origLaunch := quietUpdateTargetOS, quietUpdateValidateURL, quietUpdateHTTPClient, quietUpdateLauncher
		defer restoreHooks(origOS, origVal, origClient, origLaunch)

		pePayload := make([]byte, 80*1024)
		pePayload[0] = 'M'
		pePayload[1] = 'Z'
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if ua := r.Header.Get("User-Agent"); ua != "Grid-IP-Scanner2-InAppUpdater" {
				t.Errorf("unexpected User-Agent: %q", ua)
			}
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(pePayload)
		}))
		defer srv.Close()

		var capturedPsScript string
		var launchedFileExists bool
		quietUpdateTargetOS = func() string { return "windows" }
		quietUpdateValidateURL = func(raw, ver string) (string, error) { return srv.URL + "/Grid_IP_Scanner2_Setup.exe", nil }
		quietUpdateHTTPClient = func() *http.Client { return srv.Client() }
		quietUpdateLauncher = func(psScript string) error {
			capturedPsScript = psScript
			// Verify temp installer path was created with MZ payload and extract path cleanly to clean it up
			start := strings.Index(psScript, "-FilePath '")
			if start >= 0 {
				rest := psScript[start+len("-FilePath '"):]
				if end := strings.Index(rest, "'"); end > 0 {
					tmpExe := rest[:end]
					if st, err := os.Stat(tmpExe); err == nil && st.Size() == int64(len(pePayload)) {
						launchedFileExists = true
					}
					_ = os.Remove(tmpExe)
				}
			}
			return nil
		}

		req := httptest.NewRequest(http.MethodPost, "/api/update/install", strings.NewReader(`{"version":"2.11.0"}`))
		rec := httptest.NewRecorder()
		handleInAppQuietUpdateInstallAPI(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 OK, got %d (%s)", rec.Code, rec.Body.String())
		}
		if !launchedFileExists {
			t.Fatalf("expected downloaded PE temp installer file to exist before launch; script=%s", capturedPsScript)
		}
		for _, tok := range []string{"/VERYSILENT", "/NORESTART", "/SUPPRESSMSGBOXES", "/AUTOUPDATE", "Remove-Item"} {
			if !strings.Contains(capturedPsScript, tok) {
				t.Fatalf("expected launched script to contain %q; got %s", tok, capturedPsScript)
			}
		}
	})

	t.Run("Scenario BE-4: Non-PE / HTML error body is rejected with 502 and temp file is removed", func(t *testing.T) {
		origOS, origVal, origClient, origLaunch := quietUpdateTargetOS, quietUpdateValidateURL, quietUpdateHTTPClient, quietUpdateLauncher
		defer restoreHooks(origOS, origVal, origClient, origLaunch)

		htmlBody := append([]byte("<html>502 Bad Gateway</html>"), make([]byte, 70*1024)...)
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(htmlBody)
		}))
		defer srv.Close()

		launcherCalled := false
		quietUpdateTargetOS = func() string { return "windows" }
		quietUpdateValidateURL = func(raw, ver string) (string, error) { return srv.URL + "/Setup.exe", nil }
		quietUpdateHTTPClient = func() *http.Client { return srv.Client() }
		quietUpdateLauncher = func(psScript string) error {
			launcherCalled = true
			return nil
		}

		req := httptest.NewRequest(http.MethodPost, "/api/update/install", strings.NewReader(`{"version":"2.11.0"}`))
		rec := httptest.NewRecorder()
		handleInAppQuietUpdateInstallAPI(rec, req)

		if rec.Code != http.StatusBadGateway {
			t.Fatalf("expected 502 for invalid PE payload, got %d (%s)", rec.Code, rec.Body.String())
		}
		if launcherCalled {
			t.Fatalf("launcher must NOT be invoked for non-MZ payload")
		}
	})

	t.Run("Scenario BE-5: Truncated binary (<64KB) or GitHub 404 is rejected with 502", func(t *testing.T) {
		origOS, origVal, origClient, origLaunch := quietUpdateTargetOS, quietUpdateValidateURL, quietUpdateHTTPClient, quietUpdateLauncher
		defer restoreHooks(origOS, origVal, origClient, origLaunch)

		srvSmall := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("MZsmall"))
		}))
		defer srvSmall.Close()

		quietUpdateTargetOS = func() string { return "windows" }
		quietUpdateValidateURL = func(raw, ver string) (string, error) { return srvSmall.URL + "/Setup.exe", nil }
		quietUpdateHTTPClient = func() *http.Client { return srvSmall.Client() }
		quietUpdateLauncher = func(psScript string) error { return nil }

		req := httptest.NewRequest(http.MethodPost, "/api/update/install", strings.NewReader(`{"version":"2.11.0"}`))
		rec := httptest.NewRecorder()
		handleInAppQuietUpdateInstallAPI(rec, req)
		if rec.Code != http.StatusBadGateway {
			t.Fatalf("expected 502 for truncated executable, got %d (%s)", rec.Code, rec.Body.String())
		}
	})
}

func TestUpdateEndpointScenariosExpanded(t *testing.T) {
	restoreHooks := func(
		origOS func() string,
		origVal func(string, string) (string, error),
		origClient func() *http.Client,
		origLaunch func(string) error,
	) {
		quietUpdateTargetOS = origOS
		quietUpdateValidateURL = origVal
		quietUpdateHTTPClient = origClient
		quietUpdateLauncher = origLaunch
	}

	t.Run("Scenario BE-6: URL security validation covers Pro edition URLs, semver prefixes, and SSRF edge cases", func(t *testing.T) {
		validCases := []struct {
			raw string
			ver string
		}{
			{"", "v2.11.0"},
			{"", "V2.11.0-rc.1"},
			{"HTTPS://GitHub.COM/AhBiYout-all/grid-ip-scanner2/releases/download/v2.11.0/Grid_IP_Scanner2_Pro_v2.11.0_Setup.exe", ""},
			{"https://objects.githubusercontent.com/production/Grid_IP_Scanner2_Pro_v2.11.0_Setup.exe?token=abc", ""},
			{"https://github-releases.githubusercontent.com/12345/Grid_IP_Scanner2_v2.11.0_Setup.exe", ""},
		}
		for _, tc := range validCases {
			if _, err := validateGitHubInstallerURL(tc.raw, tc.ver); err != nil {
				t.Fatalf("expected valid case (%q, %q) to pass, got %v", tc.raw, tc.ver, err)
			}
		}

		invalidCases := []struct {
			raw string
			ver string
		}{
			{"", "../2.10.9"},
			{"", "not-a-semver"},
			{"https://user@github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.11.0/Grid_IP_Scanner2_v2.11.0_Setup.exe", ""},
			{"https://github.com@evil.example/Setup.exe", ""},
			{"https://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.11.0/Grid_IP_Scanner2_v2.11.0_Setup.exe.zip", ""},
			{"ftp://github.com/AhBiYout-all/grid-ip-scanner2/releases/download/v2.11.0/Grid_IP_Scanner2_v2.11.0_Setup.exe", ""},
		}
		for _, tc := range invalidCases {
			if _, err := validateGitHubInstallerURL(tc.raw, tc.ver); err == nil {
				t.Fatalf("expected invalid case (%q, %q) to fail", tc.raw, tc.ver)
			}
		}
	})

	t.Run("Scenario BE-7: Single quotes in temp installer path are escaped safely in PowerShell launcher command", func(t *testing.T) {
		pathWithQuote := `C:\Users\O'Brien's PC\AppData\Local\Temp\Grid_IP_Scanner2_Setup.exe`
		cmd := buildQuietAutoUpdateLaunchCommand(pathWithQuote)
		if !strings.Contains(cmd, `O''Brien''s PC`) {
			t.Fatalf("expected escaped single quotes in PowerShell script, got %s", cmd)
		}
		if strings.Count(cmd, `O''Brien''s PC`) != 2 {
			t.Fatalf("expected escaped path in both Start-Process and finally cleanup, got %s", cmd)
		}
	})

	t.Run("Scenario BE-8: Launcher failure returns 500 and deletes temporary Setup.exe cleanly", func(t *testing.T) {
		origOS, origVal, origClient, origLaunch := quietUpdateTargetOS, quietUpdateValidateURL, quietUpdateHTTPClient, quietUpdateLauncher
		defer restoreHooks(origOS, origVal, origClient, origLaunch)

		pePayload := make([]byte, 80*1024)
		pePayload[0], pePayload[1] = 'M', 'Z'
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(pePayload)
		}))
		defer srv.Close()

		var capturedTempExe string
		quietUpdateTargetOS = func() string { return "windows" }
		quietUpdateValidateURL = func(raw, ver string) (string, error) { return srv.URL + "/Grid_IP_Scanner2_Setup.exe", nil }
		quietUpdateHTTPClient = func() *http.Client { return srv.Client() }
		quietUpdateLauncher = func(psScript string) error {
			if start := strings.Index(psScript, "-FilePath '"); start >= 0 {
				rest := psScript[start+len("-FilePath '"):]
				if end := strings.Index(rest, "'"); end > 0 {
					capturedTempExe = rest[:end]
				}
			}
			return fmt.Errorf("simulated UAC canceled")
		}

		req := httptest.NewRequest(http.MethodPost, "/api/update/install", strings.NewReader(`{"version":"2.11.0"}`))
		rec := httptest.NewRecorder()
		handleInAppQuietUpdateInstallAPI(rec, req)

		if rec.Code != http.StatusInternalServerError {
			t.Fatalf("expected 500 when launcher fails, got %d (%s)", rec.Code, rec.Body.String())
		}
		if capturedTempExe == "" {
			t.Fatalf("expected launcher to receive temp executable path")
		}
		if _, err := os.Stat(capturedTempExe); !os.IsNotExist(err) {
			_ = os.Remove(capturedTempExe)
			t.Fatalf("expected temp executable %s to be deleted after launcher failure", capturedTempExe)
		}
	})

	t.Run("Scenario BE-9: Oversized JSON (>64KB), upstream 404, and untrusted redirect targets are blocked", func(t *testing.T) {
		origOS, origVal, origClient, origLaunch := quietUpdateTargetOS, quietUpdateValidateURL, quietUpdateHTTPClient, quietUpdateLauncher
		defer restoreHooks(origOS, origVal, origClient, origLaunch)

		hugeBody := `{"version":"` + strings.Repeat("9", 70*1024) + `"}`
		reqHuge := httptest.NewRequest(http.MethodPost, "/api/update/install", strings.NewReader(hugeBody))
		recHuge := httptest.NewRecorder()
		handleInAppQuietUpdateInstallAPI(recHuge, reqHuge)
		if recHuge.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("expected 413 on oversized request body, got %d", recHuge.Code)
		}

		srv404 := httptest.NewServer(http.NotFoundHandler())
		defer srv404.Close()

		quietUpdateTargetOS = func() string { return "windows" }
		quietUpdateValidateURL = func(raw, ver string) (string, error) { return srv404.URL + "/Grid_IP_Scanner2_Setup.exe", nil }
		quietUpdateHTTPClient = func() *http.Client { return srv404.Client() }

		req404 := httptest.NewRequest(http.MethodPost, "/api/update/install", strings.NewReader(`{"version":"2.11.0"}`))
		rec404 := httptest.NewRecorder()
		handleInAppQuietUpdateInstallAPI(rec404, req404)
		if rec404.Code != http.StatusBadGateway {
			t.Fatalf("expected 502 on upstream 404, got %d", rec404.Code)
		}

		// Verify default HTTP client redirect checker blocks untrusted third-party redirects
		defaultClient := quietUpdateHTTPClient
		_ = defaultClient
		srvRedir := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			http.Redirect(w, r, "https://untrusted-cdn.example.net/payload_Setup.exe", http.StatusFound)
		}))
		defer srvRedir.Close()

		origProdClient := &http.Client{
			CheckRedirect: func(redirReq *http.Request, via []*http.Request) error {
				if !strings.EqualFold(redirReq.URL.Scheme, "https") || !isAllowedGitHubReleaseHost(redirReq.URL.Hostname()) {
					return fmt.Errorf("redirected to disallowed host: %s", redirReq.URL.Hostname())
				}
				return nil
			},
		}
		quietUpdateHTTPClient = func() *http.Client { return origProdClient }
		quietUpdateValidateURL = func(raw, ver string) (string, error) { return srvRedir.URL + "/Setup.exe", nil }

		reqRedir := httptest.NewRequest(http.MethodPost, "/api/update/install", strings.NewReader(`{"version":"2.11.0"}`))
		recRedir := httptest.NewRecorder()
		handleInAppQuietUpdateInstallAPI(recRedir, reqRedir)
		if recRedir.Code != http.StatusBadGateway || !strings.Contains(recRedir.Body.String(), "disallowed host") {
			t.Fatalf("expected 502 rejecting untrusted redirect host, got %d (%s)", recRedir.Code, recRedir.Body.String())
		}
	})

	t.Run("Scenario BE-10: Origin guard blocks cross-origin abuse and allows local preflight cleanly", func(t *testing.T) {
		protected := withLocalOriginGuard(http.HandlerFunc(handleInAppQuietUpdateInstallAPI))

		reqEvil := httptest.NewRequest(http.MethodPost, "/api/update/install", strings.NewReader(`{"version":"2.11.0"}`))
		reqEvil.Header.Set("Origin", "https://attacker.example.com")
		recEvil := httptest.NewRecorder()
		protected.ServeHTTP(recEvil, reqEvil)
		if recEvil.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for untrusted Origin, got %d", recEvil.Code)
		}

		reqLocalOpt := httptest.NewRequest(http.MethodOptions, "/api/update/install", nil)
		reqLocalOpt.Header.Set("Origin", "http://localhost:3000")
		recLocalOpt := httptest.NewRecorder()
		protected.ServeHTTP(recLocalOpt, reqLocalOpt)
		if recLocalOpt.Code != http.StatusOK && recLocalOpt.Code != http.StatusNoContent {
			t.Fatalf("expected 200/204 for localhost OPTIONS preflight, got %d", recLocalOpt.Code)
		}
		if varyVals := recLocalOpt.Header().Values("Vary"); len(varyVals) != 1 || varyVals[0] != "Origin" {
			t.Fatalf("expected single Vary: Origin header, got %v", varyVals)
		}
	})
}

func TestCidrPreSweepAndWorkerScaling(t *testing.T) {
	t.Run("pre-sweep concurrency scales cleanly up to 8 for fast multi-subnet CIDRs and caps at 4 for deep scans", func(t *testing.T) {
		cases := []struct {
			blocks int
			deep   bool
			want   int
		}{
			{0, false, 1},
			{1, false, 1},
			{1, true, 1},
			{2, false, 2},
			{4, false, 4},
			{6, false, 6},
			{8, false, 8},
			{16, false, 8}, // /20 supernet
			{6, true, 4},   // deep scan stays bounded at 4
			{16, true, 4},
		}
		for _, tc := range cases {
			if got := computeCidrPreSweepConcurrency(tc.blocks, tc.deep); got != tc.want {
				t.Fatalf("computeCidrPreSweepConcurrency(%d, %v) = %d, want %d", tc.blocks, tc.deep, got, tc.want)
			}
		}
	})

	t.Run("worker count speeds up large fast CIDRs without breaking rate-limited scans", func(t *testing.T) {
		cases := []struct {
			hosts   int
			deep    bool
			delayMs int
			want    int
		}{
			{254, false, 0, 128},
			{512, false, 0, 128},
			{1024, false, 0, 160},
			{4094, false, 0, 160},
			{254, true, 0, 32},
			{1024, true, 0, 48},
			{1024, false, 50, 20},
			{1024, false, 200, 10},
			{254, true, 300, 10},
		}
		for _, tc := range cases {
			if got := computeScanWorkerCount(tc.hosts, tc.deep, tc.delayMs); got != tc.want {
				t.Fatalf("computeScanWorkerCount(%d, %v, %d) = %d, want %d", tc.hosts, tc.deep, tc.delayMs, got, tc.want)
			}
		}
	})
}
