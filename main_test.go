package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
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




