package com.gridipscanner2.app;

import android.content.Context;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Native Android HTTP + SSE LAN Scanner Engine for Grid IP Scanner2.
 * Runs locally on 127.0.0.1:3031 (or next free port) inside the Android APK process,
 * providing real Wi-Fi interface detection, concurrent TCP/ICMP host probing,
 * mDNS/SSDP discovery, ARP/neighbor cache MAC resolution, port scanning, and WoL.
 */
public class MobileEngineServer {
    private static final String TAG = "GridMobileEngine";
    private static final Pattern TITLE_PATTERN = Pattern.compile("(?is)<title[^>]*>(.*?)</title>");
    private static final int MAX_ACTIVE_LINK_QUALITY = 4;
    private static final Set<String> VALID_CATEGORY_IDS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
        "switch", "router", "printer", "copier", "fax", "hvac", "power", "plc",
        "tv", "cctv", "nas", "iot", "windows", "macos", "linux", "mobile",
        "vm", "media", "console", "generic"
    )));
    private final AtomicInteger activeLinkQuality = new AtomicInteger(0);
    private final Object categoryOverridesLock = new Object();
    private static final int[] QUICK_PORTS = new int[]{
        80, 443, 22, 445, 139, 8080, 3389, 53, 631, 9100, 5000, 8443, 62078, 554, 1883, 8000
    };
    private static final int[] DEEP_EXTRA_PORTS = new int[]{
        21, 23, 25, 110, 135, 143, 161, 1900, 3306, 5353, 5355, 5432, 5900, 8899, 37777
    };

    private final Context appContext;
    private final ExecutorService clientPool = Executors.newCachedThreadPool();
    private final AtomicBoolean running = new AtomicBoolean(false);
    private ServerSocket serverSocket;
    private Thread acceptThread;
    private volatile int port = 3031;
    private final ThreadLocal<String> currentAllowedOrigin = new ThreadLocal<>();

    public MobileEngineServer(Context context) {
        this.appContext = context.getApplicationContext();
    }

    public int getPort() {
        return port;
    }

    public String getBaseUrl() {
        return "http://127.0.0.1:" + port;
    }

    public synchronized void start() {
        if (running.get()) return;
        ServerSocket bound = null;
        for (int candidate = 3031; candidate <= 3045; candidate++) {
            try {
                ServerSocket s = new ServerSocket();
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), candidate), 64);
                bound = s;
                port = candidate;
                break;
            } catch (Exception ignored) {
            }
        }
        if (bound == null) {
            try {
                ServerSocket s = new ServerSocket(0, 64, InetAddress.getByName("127.0.0.1"));
                bound = s;
                port = s.getLocalPort();
            } catch (Exception e) {
                Log.e(TAG, "Failed to bind local mobile engine socket", e);
                return;
            }
        }

        serverSocket = bound;
        running.set(true);
        acceptThread = new Thread(() -> {
            while (running.get() && serverSocket != null && !serverSocket.isClosed()) {
                try {
                    Socket client = serverSocket.accept();
                    clientPool.execute(() -> handleClient(client));
                } catch (Exception e) {
                    if (running.get()) {
                        Log.w(TAG, "Accept error: " + e.getMessage());
                    }
                }
            }
        }, "GridMobileEngine-Accept");
        acceptThread.setDaemon(true);
        acceptThread.start();
        Log.i(TAG, "Native Android scan engine started on " + getBaseUrl());
    }

    public synchronized void stop() {
        running.set(false);
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (Exception ignored) {
        }
        serverSocket = null;
    }

    private void handleClient(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(30000);
            InputStream in = s.getInputStream();
            OutputStream out = s.getOutputStream();

            String requestLine = readHttpHeaderLine(in, 8192);
            if (requestLine == null || requestLine.isEmpty()) return;

            String[] parts = requestLine.split(" ");
            String method = parts.length >= 1 ? parts[0].toUpperCase(Locale.US) : "GET";
            String rawTarget = parts.length >= 2 ? parts[1] : "/";

            int contentLength = 0;
            boolean invalidContentLength = false;
            String requestOrigin = "";
            String secFetchSite = "";
            String headerLine;
            int headerCount = 0;
            while ((headerLine = readHttpHeaderLine(in, 16384)) != null && !headerLine.isEmpty()) {
                if (++headerCount > 128) {
                    writeJsonResponse(out, 431, "{\"success\":false,\"error\":\"Too many headers\"}");
                    return;
                }
                String lower = headerLine.toLowerCase(Locale.US);
                if (lower.startsWith("content-length:")) {
                    try {
                        contentLength = Integer.parseInt(headerLine.substring("content-length:".length()).trim());
                    } catch (NumberFormatException ignored) {
                        invalidContentLength = true;
                    }
                } else if (lower.startsWith("origin:")) {
                    requestOrigin = headerLine.substring("origin:".length()).trim();
                } else if (lower.startsWith("sec-fetch-site:")) {
                    secFetchSite = headerLine.substring("sec-fetch-site:".length()).trim();
                }
            }

            String allowedOrigin = resolveAllowedLocalOrigin(requestOrigin, secFetchSite);
            if (allowedOrigin == null) {
                currentAllowedOrigin.set("");
                writeJsonResponse(out, 403, "{\"success\":false,\"error\":\"Origin not allowed by local security policy\"}");
                return;
            }
            currentAllowedOrigin.set(allowedOrigin);

            if (invalidContentLength || contentLength < 0) {
                writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid Content-Length header\"}");
                return;
            }
            if (contentLength > 4 * 1024 * 1024) {
                writeJsonResponse(out, 413, "{\"success\":false,\"error\":\"Request body too large\"}");
                return;
            }

            String requestBody = "";
            if (contentLength > 0) {
                byte[] buf = new byte[contentLength];
                int readTotal = 0;
                while (readTotal < contentLength) {
                    int n = in.read(buf, readTotal, contentLength - readTotal);
                    if (n < 0) break;
                    readTotal += n;
                }
                if (readTotal < contentLength) {
                    writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Incomplete request body\"}");
                    return;
                }
                requestBody = new String(buf, 0, readTotal, StandardCharsets.UTF_8);
            }

            String path = rawTarget;
            String queryStr = "";
            int qIdx = rawTarget.indexOf('?');
            if (qIdx >= 0) {
                path = rawTarget.substring(0, qIdx);
                queryStr = rawTarget.substring(qIdx + 1);
            }
            Map<String, String> query = parseQuery(queryStr);

            if ("OPTIONS".equals(method)) {
                writeJsonResponse(out, 200, "{}");
                return;
            }

            switch (path) {
                case "/api/heartbeat":
                    writeJsonResponse(out, 200, "{\"ok\":true,\"engine\":\"android-native\",\"port\":" + port + "}");
                    break;
                case "/api/info":
                    writeJsonResponse(out, 200, buildInfoJson().toString());
                    break;
                case "/api/subnets/discover":
                    writeJsonResponse(out, 200, buildDiscoverSubnetsJson().toString());
                    break;
                case "/api/scan":
                    handleScanSse(s, out, query);
                    break;
                case "/api/portscan":
                    JSONObject portResp = handlePortScan(query);
                    int portStatus = portResp.optBoolean("success", false) ? 200 : 400;
                    writeJsonResponse(out, portStatus, portResp.toString());
                    break;
                case "/api/native-modules":
                    writeJsonResponse(out, 200, buildNativeModulesJson().toString());
                    break;
                case "/api/license":
                case "/api/license/status":
                case "/api/license/activate":
                case "/api/license/refresh":
                case "/api/license/deactivate":
                    handleLicenseApi(out, path, method);
                    break;
                case "/api/aliases":
                    handleAliases(out, method, requestBody);
                    break;
                case "/api/category-overrides":
                    handleCategoryOverrides(out, method, requestBody);
                    break;
                case "/api/device/deep-probe":
                    handleDeepProbe(out, method, query, requestBody);
                    break;
                case "/api/banner-grab":
                    handleBannerGrab(out, method, query);
                    break;
                case "/api/packet-inspect":
                    handlePacketInspect(out, method, query, requestBody);
                    break;
                case "/api/autotest":
                    handleAutoTest(out, method, query, requestBody);
                    break;
                case "/api/link-quality":
                    handleLinkQuality(out, method, query, requestBody);
                    break;
                case "/api/diagnostics-history":
                    handleDiagnosticsHistory(out, method, query, requestBody);
                    break;
                case "/api/port-labels":
                    handlePortLabels(out, method, requestBody);
                    break;
                case "/api/wol":
                    handleWol(out, method, query, requestBody);
                    break;
                case "/api/tray/state":
                    writeJsonResponse(out, 200, "{\"success\":true,\"state\":{\"mode\":\"standby\",\"pendingActions\":[]}}");
                    break;
                default:
                    writeJsonResponse(out, 404, "{\"error\":\"Not found\",\"path\":\"" + escapeJson(path) + "\"}");
                    break;
            }
        } catch (Exception e) {
            Log.d(TAG, "Client handler finished: " + e.getMessage());
        } finally {
            currentAllowedOrigin.remove();
        }
    }

    private JSONObject buildNativeModulesJson() throws JSONException {
        JSONObject obj = new JSONObject();
        obj.put("platform", "android");
        obj.put("probeEngine", true);
        obj.put("portIocp", false);
        obj.put("discovery", true);
        obj.put("ouiTrie", false);
        obj.put("bannerGrabber", true);
        obj.put("pcapAnalyzer", false);
        obj.put("fingerprintEngine", false);
        obj.put("topologyGuard", false);
        obj.put("npcapLoaded", false);
        obj.put("npcapInstalled", false);
        obj.put("npcapDriverVersion", "");
        obj.put("npcapInstallMode", "not_installed");
        obj.put("npcapDriverPath", "");
        obj.put("npcapServiceState", "not_installed");
        obj.put("isAdmin", false);
        obj.put("pktmonAvailable", false);
        obj.put("activeCaptureBackend", "driverless_limited");
        obj.put("l2CaptureReady", false);
        obj.put("androidNative", true);
        return obj;
    }

    private JSONObject buildAndroidFreeLicenseJson() throws JSONException {
        JSONObject features = new JSONObject();
        features.put("visualGrid", true);
        features.put("fastPing", true);
        features.put("ouiLookup", true);
        features.put("portScanDeep", false);
        features.put("diffCompare", false);
        features.put("autoMonitor", false);
        features.put("exportReport", false);
        features.put("multiSubnet", false);
        features.put("remoteBoot", false);
        features.put("intruderDetection", false);
        features.put("variableCidrPro", false);
        features.put("variableCidrEnterprise", false);
        features.put("deviceTimelinePro", false);
        features.put("snmpL2Mapping", false);
        features.put("batchOpsQueue", false);
        features.put("maxCidrPrefix", 23);
        features.put("timelineRetentionDays", 1);
        features.put("snmpL2MaxSwitches", 0);
        features.put("batchQueueMaxTargets", 0);

        JSONObject obj = new JSONObject();
        obj.put("edition", "community");
        obj.put("tier", "free");
        obj.put("licenseType", "free");
        obj.put("licensedTo", "Android Mobile Edition");
        obj.put("maxSubnets", 2);
        obj.put("valid", false);
        obj.put("active", false);
        obj.put("features", features);
        obj.put("bindingStatus", "community_free");
        obj.put("bindingReason", "Grid IP Scanner2 Android Edition");
        obj.put("boundMediaType", "android_local");
        obj.put("boundDeviceLabel", "Android");
        obj.put("bindingHashShort", "");
        obj.put("hasHardwareSerial", false);
        obj.put("hybridMode", "unverified");
        obj.put("signatureVerified", false);
        obj.put("backendAuthoritative", true);
        return obj;
    }

    private void handleLicenseApi(OutputStream out, String path, String method) throws Exception {
        if ("/api/license/status".equals(path)) {
            if (!"GET".equals(method)) {
                writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
                return;
            }
            writeJsonResponse(out, 200, buildAndroidFreeLicenseJson().toString());
            return;
        }
        if ("/api/license/activate".equals(path)) {
            if (!"POST".equals(method)) {
                writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
                return;
            }
            JSONObject resp = new JSONObject();
            resp.put("success", false);
            resp.put("error", "commercial_edition_required");
            resp.put("feature", "license_activation");
            resp.put("message", "Android Mobile Edition does not support commercial license activation.");
            resp.put("license", buildAndroidFreeLicenseJson());
            writeJsonResponse(out, 403, resp.toString());
            return;
        }
        if ("/api/license/refresh".equals(path)) {
            if (!"POST".equals(method)) {
                writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
                return;
            }
            JSONObject resp = new JSONObject();
            resp.put("success", false);
            resp.put("error", "commercial_edition_required");
            resp.put("feature", "license_refresh");
            resp.put("message", "Android Mobile Edition does not support commercial license lease refresh.");
            resp.put("license", buildAndroidFreeLicenseJson());
            writeJsonResponse(out, 403, resp.toString());
            return;
        }
        if ("/api/license/deactivate".equals(path)) {
            if (!"POST".equals(method) && !"DELETE".equals(method)) {
                writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
                return;
            }
            JSONObject resp = new JSONObject();
            resp.put("success", false);
            resp.put("error", "commercial_edition_required");
            resp.put("feature", "license_deactivation");
            resp.put("message", "Android Mobile Edition has no active commercial license.");
            resp.put("license", buildAndroidFreeLicenseJson());
            writeJsonResponse(out, 403, resp.toString());
            return;
        }
        // Legacy /api/license route
        if ("GET".equals(method)) {
            writeJsonResponse(out, 200, buildAndroidFreeLicenseJson().toString());
            return;
        }
        if ("POST".equals(method) || "DELETE".equals(method)) {
            JSONObject resp = new JSONObject();
            resp.put("success", false);
            resp.put("error", "commercial_edition_required");
            resp.put("message", "Android Mobile Edition does not support commercial license management.");
            resp.put("license", buildAndroidFreeLicenseJson());
            writeJsonResponse(out, 403, resp.toString());
            return;
        }
        writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
    }

    private String resolveAllowedLocalOrigin(String origin, String secFetchSite) {
        if (origin == null || origin.trim().isEmpty()) {
            return "cross-site".equalsIgnoreCase(safeTrim(secFetchSite)) ? null : "";
        }
        String trimmed = origin.trim();
        try {
            java.net.URI uri = java.net.URI.create(trimmed);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.US);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.US);
            boolean isLoopbackHost = "localhost".equals(host) || "127.0.0.1".equals(host) || "::1".equals(host) || "[::1]".equals(host);
            if (("http".equals(scheme) || "https".equals(scheme) || "capacitor".equals(scheme) || "ionic".equals(scheme) || "app".equals(scheme)) && isLoopbackHost) {
                return trimmed;
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private String buildCorsHeaders() {
        String allowed = currentAllowedOrigin.get();
        StringBuilder sb = new StringBuilder("Vary: Origin\r\n");
        if (allowed != null && !allowed.isEmpty()) {
            sb.append("Access-Control-Allow-Origin: ").append(allowed).append("\r\n")
              .append("Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\n")
              .append("Access-Control-Allow-Headers: Content-Type\r\n");
        }
        return sb.toString();
    }

    private void writeJsonResponse(OutputStream out, int statusCode, String jsonBody) throws Exception {
        byte[] bodyBytes = jsonBody.getBytes(StandardCharsets.UTF_8);
        String statusText;
        switch (statusCode) {
            case 200: statusText = "OK"; break;
            case 400: statusText = "Bad Request"; break;
            case 403: statusText = "Forbidden"; break;
            case 404: statusText = "Not Found"; break;
            case 405: statusText = "Method Not Allowed"; break;
            case 413: statusText = "Payload Too Large"; break;
            case 429: statusText = "Too Many Requests"; break;
            case 502: statusText = "Bad Gateway"; break;
            default: statusText = "Error"; break;
        }
        String headers =
            "HTTP/1.1 " + statusCode + " " + statusText + "\r\n" +
            "Content-Type: application/json; charset=utf-8\r\n" +
            "Content-Length: " + bodyBytes.length + "\r\n" +
            buildCorsHeaders() +
            "Cache-Control: no-store\r\n" +
            "Connection: close\r\n\r\n";
        out.write(headers.getBytes(StandardCharsets.US_ASCII));
        out.write(bodyBytes);
        out.flush();
    }

    private void writeSseEvent(OutputStream out, String payload) throws Exception {
        byte[] bytes = ("data: " + payload + "\n\n").getBytes(StandardCharsets.UTF_8);
        synchronized (out) {
            out.write(bytes);
            out.flush();
        }
    }

    private void handleScanSse(Socket clientSocket, OutputStream out, Map<String, String> query) throws Exception {
        String rawCidr = safeTrim(query.get("cidr"));
        String rawSubnet = safeTrim(query.get("subnet"));
        String rawInput = !rawCidr.isEmpty() ? rawCidr : rawSubnet;
        if (rawInput.isEmpty()) {
            rawInput = getDefaultSubnet();
        }

        int startHint = clampInt(parseIntOr(query.get("start"), 1), 0, 255);
        int endHint = clampInt(parseIntOr(query.get("end"), 254), 0, 255);
        boolean deepScan = "true".equalsIgnoreCase(safeTrim(query.get("deep")));
        int delayMs = clampInt(parseIntOr(query.get("delay"), 0), 0, 2000);
        int timeoutMs = clampInt(parseIntOr(query.get("timeout"), 500), 150, 5000);

        List<CidrBlock> blocks = parseCidrBlocks(rawInput, startHint, endHint);
        if (blocks.isEmpty()) {
            writeJsonResponse(out, 400, "{\"error\":\"Invalid subnet or CIDR format\"}");
            return;
        }

        List<String> targetIps = new ArrayList<>();
        for (CidrBlock blk : blocks) {
            for (int i = blk.start; i <= blk.end; i++) {
                targetIps.add(blk.subnet + "." + i);
            }
        }

        // Switch socket timeout off / long for SSE streaming
        clientSocket.setSoTimeout(0);

        String headers =
            "HTTP/1.1 200 OK\r\n" +
            "Content-Type: text/event-stream; charset=utf-8\r\n" +
            "Cache-Control: no-cache, no-transform\r\n" +
            "Connection: keep-alive\r\n" +
            buildCorsHeaders() +
            "X-Accel-Buffering: no\r\n\r\n";
        out.write(headers.getBytes(StandardCharsets.US_ASCII));
        out.write(": scan-stream-started\n\n".getBytes(StandardCharsets.UTF_8));
        out.flush();

        JSONObject planObj = new JSONObject();
        planObj.put("type", "plan");
        JSONObject planMeta = new JSONObject();
        planMeta.put("totalHosts", targetIps.size());
        planObj.put("plan", planMeta);
        writeSseEvent(out, planObj.toString());

        // Preload ARP/neighbor table & multicast SSDP/mDNS hints in parallel
        final Map<String, String> arpMap = readNeighborMacTable();
        final Map<String, String> ssdpMap = new ConcurrentHashMap<>();
        final Map<String, String> mdnsMap = new ConcurrentHashMap<>();
        Thread discoveryThread = new Thread(() -> {
            runQuickSsdpProbe(ssdpMap);
            runQuickMdnsProbe(mdnsMap);
        });
        discoveryThread.start();
        try {
            discoveryThread.join(450);
        } catch (InterruptedException ignored) {
        }

        // Refresh ARP map once more after multicast burst
        Map<String, String> arpAfter = readNeighborMacTable();
        arpMap.putAll(arpAfter);

        final Map<String, String> localIfMacs = getLocalInterfaceIpToMac();
        int workerCount = deepScan ? 24 : 40;
        if (delayMs > 0) workerCount = 12;
        ExecutorService scanPool = Executors.newFixedThreadPool(workerCount);
        AtomicBoolean aborted = new AtomicBoolean(false);

        try {
            List<Future<?>> futures = new ArrayList<>(targetIps.size());
            for (final String ip : targetIps) {
                futures.add(scanPool.submit(() -> {
                    if (aborted.get() || clientSocket.isClosed()) return;
                    try {
                        JSONObject scanningMsg = new JSONObject();
                        scanningMsg.put("type", "scanning");
                        scanningMsg.put("ip", ip);
                        writeSseEvent(out, scanningMsg.toString());

                        if (delayMs > 0) {
                            Thread.sleep(delayMs);
                        }

                        JSONObject resultData = probeSingleHost(
                            ip, timeoutMs, deepScan, arpMap, ssdpMap, mdnsMap, localIfMacs
                        );

                        JSONObject resMsg = new JSONObject();
                        resMsg.put("type", "result");
                        resMsg.put("data", resultData);
                        writeSseEvent(out, resMsg.toString());
                    } catch (Exception e) {
                        aborted.set(true);
                    }
                }));
            }

            for (Future<?> f : futures) {
                if (aborted.get()) break;
                try {
                    f.get();
                } catch (Exception ignored) {
                }
            }

            if (!aborted.get() && !clientSocket.isClosed()) {
                writeSseEvent(out, "{\"type\":\"complete\"}");
            }
        } finally {
            scanPool.shutdownNow();
        }
    }

    private JSONObject probeSingleHost(
        String ip,
        int timeoutMs,
        boolean deepScan,
        Map<String, String> arpMap,
        Map<String, String> ssdpMap,
        Map<String, String> mdnsMap,
        Map<String, String> localIfMacs
    ) {
        long t0 = System.nanoTime();
        boolean alive = false;
        int latencyMs = 0;
        List<Integer> openPorts = new ArrayList<>();

        boolean isLocalSelf = localIfMacs.containsKey(ip);
        if (isLocalSelf) {
            alive = true;
        }

        // 1. Concurrent TCP quick ports probe (works reliably on non-rooted Android even when ICMP is blocked)
        int[] portsToProbe = deepScan ? concatPorts(QUICK_PORTS, DEEP_EXTRA_PORTS) : new int[]{80, 443, 22, 445, 139, 8080, 3389, 53, 62078, 9100};
        int tcpTimeout = Math.min(Math.max(timeoutMs, 180), 650);

        ExecutorService portPool = Executors.newFixedThreadPool(Math.min(portsToProbe.length, 8));
        List<Future<Integer>> portFutures = new ArrayList<>(portsToProbe.length);
        for (final int p : portsToProbe) {
            portFutures.add(portPool.submit(() -> {
                try (Socket s = new Socket()) {
                    s.connect(new InetSocketAddress(ip, p), tcpTimeout);
                    return p;
                } catch (Exception e) {
                    return -1;
                }
            }));
        }
        for (Future<Integer> pf : portFutures) {
            try {
                int open = pf.get();
                if (open > 0) {
                    openPorts.add(open);
                    alive = true;
                }
            } catch (Exception ignored) {
            }
        }
        portPool.shutdownNow();

        // 2. Fallback ICMP/TCP-Echo reachability if no TCP ports responded
        if (!alive) {
            try {
                InetAddress addr = InetAddress.getByName(ip);
                if (addr.isReachable(Math.min(timeoutMs, 550))) {
                    alive = true;
                }
            } catch (Exception ignored) {
            }
        }

        String mac = localIfMacs.getOrDefault(ip, arpMap.getOrDefault(ip, ""));
        if (mac.isEmpty()) {
            // Re-check neighbor table lazily if host responded
            if (alive) {
                Map<String, String> latestArp = readNeighborMacTable();
                mac = latestArp.getOrDefault(ip, "");
            }
        }
        if (!alive && !mac.isEmpty()) {
            alive = true;
        }

        long elapsedMs = Math.max(1L, (System.nanoTime() - t0) / 1_000_000L);
        latencyMs = alive ? (int) elapsedMs : 0;

        String hostname = "";
        String webTitle = "";
        String httpHeaders = "";
        String sshBanner = "";
        String upnp = ssdpMap.getOrDefault(ip, "");
        String mdns = mdnsMap.getOrDefault(ip, "");
        String nameSource = "";

        if (alive) {
            try {
                InetAddress addr = InetAddress.getByName(ip);
                String canonical = addr.getCanonicalHostName();
                if (canonical != null && !canonical.equals(ip) && !canonical.isEmpty()) {
                    hostname = canonical;
                    nameSource = "DNS";
                }
            } catch (Exception ignored) {
            }

            for (int httpPort : new int[]{80, 8080, 8000, 5000}) {
                if (openPorts.contains(httpPort)) {
                    String[] webDet = grabHttpDetails(ip, httpPort);
                    if (webTitle.isEmpty() && !webDet[0].isEmpty()) {
                        webTitle = webDet[0];
                    }
                    if (!webDet[1].isEmpty()) {
                        httpHeaders = httpHeaders.isEmpty() ? webDet[1] : (httpHeaders + " | " + webDet[1]);
                    }
                    if (!webTitle.isEmpty() && !httpHeaders.isEmpty()) {
                        break;
                    }
                }
            }
            if (hostname.isEmpty() && !webTitle.isEmpty()) {
                nameSource = "WEB";
            }
            if (openPorts.contains(22)) {
                sshBanner = grabSshBanner(ip);
            }
            if (!mdns.isEmpty() && hostname.isEmpty()) {
                hostname = mdns;
                nameSource = "MDNS";
            } else if (!upnp.isEmpty() && hostname.isEmpty()) {
                hostname = upnp;
                nameSource = "UPNP";
            }
            if (isLocalSelf && hostname.isEmpty()) {
                hostname = (Build.MANUFACTURER + " " + Build.MODEL).trim();
                nameSource = "LOCAL";
            }
        }

        Collections.sort(openPorts);

        JSONObject obj = new JSONObject();
        try {
            obj.put("ip", ip);
            obj.put("alive", alive);
            obj.put("latency", latencyMs);
            obj.put("mac", mac.isEmpty() ? "Unknown" : mac);
            obj.put("vendor", "");
            obj.put("hostname", hostname);
            obj.put("webTitle", webTitle);
            if (!httpHeaders.isEmpty()) obj.put("httpHeaders", httpHeaders);
            if (!sshBanner.isEmpty()) obj.put("sshBanner", sshBanner);
            JSONArray portsArr = new JSONArray();
            for (int p : openPorts) portsArr.put(p);
            obj.put("openPorts", portsArr);
            obj.put("mdns", mdns);
            obj.put("upnp", upnp);
            obj.put("snmp", "");
            if (!nameSource.isEmpty()) obj.put("nameSource", nameSource);
        } catch (Exception ignored) {
        }
        return obj;
    }

    private void handleDeepProbe(OutputStream out, String method, Map<String, String> query, String body) throws Exception {
        if (!"GET".equals(method) && !"POST".equals(method)) {
            writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
            return;
        }
        String ip = safeTrim(query.get("ip"));
        if ("POST".equals(method) && ip.isEmpty() && body != null && !body.trim().isEmpty()) {
            try {
                JSONObject req = new JSONObject(body);
                ip = safeTrim(req.optString("ip", ""));
            } catch (Exception e) {
                writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid JSON payload\"}");
                return;
            }
        }
        if (!isAllowedBeaconTarget(ip)) {
            writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Only private/loopback/link-local IPv4 targets are allowed\"}");
            return;
        }

        final Map<String, String> ssdpMap = new ConcurrentHashMap<>();
        final Map<String, String> mdnsMap = new ConcurrentHashMap<>();
        Thread discoveryThread = new Thread(() -> {
            runQuickSsdpProbe(ssdpMap);
            runQuickMdnsProbe(mdnsMap);
        });
        discoveryThread.start();
        try {
            discoveryThread.join(450);
        } catch (InterruptedException ignored) {
        }

        Map<String, String> arpMap = readNeighborMacTable();
        Map<String, String> localIfMacs = getLocalInterfaceIpToMac();
        JSONObject resultData = probeSingleHost(ip, 1000, true, arpMap, ssdpMap, mdnsMap, localIfMacs);
        writeJsonResponse(out, 200, resultData.toString());
    }

    private String grabSshBanner(String ip) {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(ip, 22), 350);
            s.setSoTimeout(350);
            byte[] buf = new byte[256];
            int n = s.getInputStream().read(buf);
            if (n > 0) {
                String line = new String(buf, 0, n, StandardCharsets.UTF_8).split("\n", 2)[0]
                    .replaceAll("[\\r\\n\\t]+", " ").trim();
                if (line.startsWith("SSH-")) {
                    return line.length() > 96 ? line.substring(0, 96) : line;
                }
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    private String[] grabHttpDetails(String ip, int port) {
        String title = "";
        StringBuilder hdrs = new StringBuilder();
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(ip, port), 500);
            s.setSoTimeout(600);
            OutputStream os = s.getOutputStream();
            String req = "GET / HTTP/1.0\r\nHost: " + ip + "\r\nUser-Agent: GridIPScanner2/2.7\r\nConnection: close\r\n\r\n";
            os.write(req.getBytes(StandardCharsets.US_ASCII));
            os.flush();

            InputStream is = s.getInputStream();
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] chunk = new byte[2048];
            int total = 0;
            int n;
            while (total < 16384 && (n = is.read(chunk)) > 0) {
                buf.write(chunk, 0, n);
                total += n;
            }
            String body = buf.toString(StandardCharsets.UTF_8.name());
            int headerEnd = body.indexOf("\r\n\r\n");
            String headerSection = headerEnd >= 0 ? body.substring(0, headerEnd) : "";
            for (String line : headerSection.split("\r\n")) {
                String lowerLine = line.toLowerCase(Locale.US);
                if (lowerLine.startsWith("server:") || lowerLine.startsWith("x-powered-by:") || lowerLine.startsWith("www-authenticate:")) {
                    String cleanLine = cleanBoundedText(line, 80);
                    if (!cleanLine.isEmpty()) {
                        if (hdrs.length() > 0) hdrs.append(" | ");
                        hdrs.append(cleanLine);
                    }
                }
            }
            Matcher m = TITLE_PATTERN.matcher(body);
            if (m.find()) {
                String rawTitle = m.group(1).replaceAll("\\s+", " ").trim();
                String lt = rawTitle.toLowerCase(Locale.US);
                boolean isBogus = rawTitle.isEmpty() ||
                    lt.contains("301 moved") ||
                    lt.contains("302 found") ||
                    lt.contains("307 temporary") ||
                    lt.contains("308 permanent") ||
                    lt.contains("404 not found") ||
                    lt.contains("403 forbidden") ||
                    lt.contains("401 unauthorized") ||
                    "object moved".equals(lt) ||
                    "redirecting".equals(lt) ||
                    "document".equals(lt) ||
                    "index".equals(lt);
                if (!isBogus) {
                    title = rawTitle.length() > 48 ? rawTitle.substring(0, 48) : rawTitle;
                }
            }
        } catch (Exception ignored) {
        }
        String hdrStr = hdrs.toString();
        if (hdrStr.length() > 240) hdrStr = hdrStr.substring(0, 240);
        return new String[]{title, hdrStr};
    }

    private String grabHttpTitle(String ip, int port) {
        return grabHttpDetails(ip, port)[0];
    }

    private static boolean isValidIPv4(String ip) {
        if (ip == null || ip.isEmpty()) return false;
        String[] octets = ip.split("\\.", -1);
        if (octets.length != 4) return false;
        for (String octet : octets) {
            if (octet.isEmpty() || octet.length() > 3) return false;
            for (int i = 0; i < octet.length(); i++) {
                if (!Character.isDigit(octet.charAt(i))) return false;
            }
            int val = Integer.parseInt(octet);
            if (val < 0 || val > 255) return false;
        }
        return true;
    }

    private JSONObject handlePortScan(Map<String, String> query) {
        JSONObject resp = new JSONObject();
        try {
            String ip = safeTrim(query.get("ip"));
            if (!isValidIPv4(ip)) {
                resp.put("success", false);
                resp.put("error", "Valid IPv4 ip parameter is required");
                return resp;
            }
            String portsParam = safeTrim(query.get("ports"));
            List<Integer> ports = new ArrayList<>();
            if (!portsParam.isEmpty()) {
                for (String token : portsParam.split(",")) {
                    try {
                        int p = Integer.parseInt(token.trim());
                        if (p >= 1 && p <= 65535) ports.add(p);
                    } catch (NumberFormatException ignored) {
                    }
                }
            }
            if (ports.isEmpty()) {
                for (int p : QUICK_PORTS) ports.add(p);
                for (int p : DEEP_EXTRA_PORTS) ports.add(p);
            }
            int timeoutMs = clampInt(parseIntOr(query.get("timeout"), 500), 100, 4000);

            ExecutorService pool = Executors.newFixedThreadPool(Math.min(ports.size(), 24));
            List<Future<Integer>> futures = new ArrayList<>();
            for (final int p : ports) {
                futures.add(pool.submit(() -> {
                    try (Socket s = new Socket()) {
                        s.connect(new InetSocketAddress(ip, p), timeoutMs);
                        return p;
                    } catch (Exception e) {
                        return -1;
                    }
                }));
            }
            List<Integer> open = new ArrayList<>();
            for (Future<Integer> f : futures) {
                try {
                    int val = f.get();
                    if (val > 0) open.add(val);
                } catch (Exception ignored) {
                }
            }
            pool.shutdownNow();
            Collections.sort(open);
            JSONArray arr = new JSONArray();
            for (int p : open) arr.put(p);
            resp.put("success", true);
            resp.put("ip", ip);
            resp.put("openPorts", arr);
        } catch (Exception e) {
            try {
                resp.put("success", false);
                resp.put("error", e.getMessage());
            } catch (Exception ignored) {
            }
        }
        return resp;
    }

    private JSONObject buildInfoJson() {
        JSONObject info = new JSONObject();
        try {
            List<JSONObject> ifaceList = collectInterfaces();
            String bestIp = "127.0.0.1";
            String bestSubnet = "192.168.0";

            for (JSONObject item : ifaceList) {
                if (item.optBoolean("isDefault", false)) {
                    bestIp = item.optString("ip", bestIp);
                    bestSubnet = item.optString("subnet", bestSubnet);
                    break;
                }
            }
            if ("127.0.0.1".equals(bestIp)) {
                String wifiIp = getWifiManagerIp();
                if (!wifiIp.isEmpty()) {
                    bestIp = wifiIp;
                    bestSubnet = extractSubnetPrefix(wifiIp);
                    JSONObject syntheticWifi = new JSONObject();
                    syntheticWifi.put("name", "Wi-Fi (wlan0)");
                    syntheticWifi.put("ip", bestIp);
                    syntheticWifi.put("subnet", bestSubnet);
                    syntheticWifi.put("cidr", bestIp + "/24");
                    syntheticWifi.put("status", "up");
                    syntheticWifi.put("type", "physical");
                    syntheticWifi.put("mtu", 1500);
                    syntheticWifi.put("isDefault", true);
                    ifaceList.add(0, syntheticWifi);
                }
            }

            JSONArray arr = new JSONArray();
            for (JSONObject item : ifaceList) arr.put(item);

            String deviceName = ((Build.MANUFACTURER != null ? Build.MANUFACTURER : "") + " " +
                (Build.MODEL != null ? Build.MODEL : "Android")).trim();
            info.put("ip", bestIp);
            info.put("subnet", bestSubnet);
            info.put("interfaces", arr);
            info.put("isAdmin", false);
            info.put("ouiCount", 36000);
            info.put("ouiSource", "Android Native Engine + Client IEEE OUI");
            info.put("ouiCachePath", "");
            info.put("ouiDatabaseLocation", "Android Embedded Engine");
            info.put("computerName", deviceName.isEmpty() ? "Android Mobile" : deviceName);
        } catch (Exception e) {
            Log.w(TAG, "buildInfoJson error: " + e.getMessage());
        }
        return info;
    }

    private JSONObject buildDiscoverSubnetsJson() {
        JSONObject res = new JSONObject();
        try {
            List<JSONObject> ifaces = collectInterfaces();
            JSONArray candidates = new JSONArray();
            for (JSONObject iface : ifaces) {
                String type = iface.optString("type", "other");
                if ("loopback".equals(type)) continue;
                JSONObject cand = new JSONObject();
                cand.put("interfaceName", iface.optString("name", ""));
                cand.put("ip", iface.optString("ip", ""));
                cand.put("subnet", iface.optString("subnet", ""));
                cand.put("cidr", iface.optString("cidr", ""));
                cand.put("type", type);
                cand.put("status", iface.optString("status", "up"));
                candidates.put(cand);
            }
            res.put("success", true);
            res.put("candidates", candidates);
        } catch (Exception e) {
            try {
                res.put("success", false);
                res.put("candidates", new JSONArray());
            } catch (Exception ignored) {
            }
        }
        return res;
    }

    private List<JSONObject> collectInterfaces() {
        List<JSONObject> list = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            if (ifaces == null) return list;

            boolean defaultAssigned = false;
            while (ifaces.hasMoreElements()) {
                NetworkInterface nif = ifaces.nextElement();
                if (!nif.isUp()) continue;
                String name = nif.getName() != null ? nif.getName() : "nic";
                String lower = name.toLowerCase(Locale.US);

                String ipv4 = "";
                int prefix = 24;
                for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                    if (ia.getAddress() instanceof Inet4Address) {
                        ipv4 = ia.getAddress().getHostAddress();
                        prefix = ia.getNetworkPrefixLength();
                        if (prefix <= 0 || prefix > 32) prefix = 24;
                        break;
                    }
                }
                if (ipv4.isEmpty()) continue;

                String type = "other";
                if (nif.isLoopback() || lower.startsWith("lo")) {
                    type = "loopback";
                } else if (lower.startsWith("tun") || lower.startsWith("tap") || lower.startsWith("ppp") || lower.startsWith("wg")) {
                    type = "vpn";
                } else if (lower.startsWith("wlan") || lower.startsWith("eth") || lower.startsWith("en") || lower.startsWith("swlan")) {
                    type = "physical";
                } else if (lower.startsWith("rmnet") || lower.startsWith("ccmni") || lower.startsWith("v4-")) {
                    type = "physical";
                } else if (lower.contains("bridge") || lower.contains("veth") || lower.contains("docker")) {
                    type = "virtual";
                }

                String macStr = "";
                try {
                    byte[] macBytes = nif.getHardwareAddress();
                    if (macBytes != null && macBytes.length == 6) {
                        StringBuilder sb = new StringBuilder();
                        for (int i = 0; i < 6; i++) {
                            if (i > 0) sb.append(':');
                            sb.append(String.format(Locale.US, "%02X", macBytes[i]));
                        }
                        macStr = sb.toString();
                    }
                } catch (Exception ignored) {
                }

                boolean isPrivateV4 = isPrivateIPv4(ipv4);
                boolean isDefault = !defaultAssigned && ("physical".equals(type) || lower.startsWith("wlan")) && isPrivateV4 && !ipv4.startsWith("127.");
                if (isDefault) defaultAssigned = true;

                JSONObject obj = new JSONObject();
                obj.put("name", lower.startsWith("wlan") ? "Wi-Fi (" + name + ")" : name);
                obj.put("ip", ipv4);
                obj.put("subnet", extractSubnetPrefix(ipv4));
                obj.put("cidr", ipv4 + "/" + prefix);
                if (!macStr.isEmpty()) obj.put("mac", macStr);
                obj.put("status", "up");
                obj.put("type", type);
                obj.put("mtu", nif.getMTU());
                obj.put("isDefault", isDefault);
                list.add(obj);
            }
        } catch (Exception e) {
            Log.w(TAG, "collectInterfaces failed: " + e.getMessage());
        }
        return list;
    }

    private String getWifiManagerIp() {
        try {
            WifiManager wm = (WifiManager) appContext.getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                WifiInfo wi = wm.getConnectionInfo();
                if (wi != null) {
                    int ipInt = wi.getIpAddress();
                    if (ipInt != 0) {
                        return String.format(Locale.US, "%d.%d.%d.%d",
                            (ipInt & 0xff), (ipInt >> 8 & 0xff), (ipInt >> 16 & 0xff), (ipInt >> 24 & 0xff));
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    private String getDefaultSubnet() {
        List<JSONObject> list = collectInterfaces();
        for (JSONObject item : list) {
            if (item.optBoolean("isDefault", false)) {
                return item.optString("subnet", "192.168.0");
            }
        }
        String wifiIp = getWifiManagerIp();
        if (!wifiIp.isEmpty()) return extractSubnetPrefix(wifiIp);
        return "192.168.0";
    }

    private Map<String, String> getLocalInterfaceIpToMac() {
        Map<String, String> map = new HashMap<>();
        for (JSONObject item : collectInterfaces()) {
            String ip = item.optString("ip", "");
            String mac = item.optString("mac", "");
            if (!ip.isEmpty() && !mac.isEmpty()) {
                map.put(ip, mac);
            }
        }
        return map;
    }

    private Map<String, String> readNeighborMacTable() {
        Map<String, String> map = new HashMap<>();
        // 1. Try /proc/net/arp (works on Android <= 9 / some ROMs)
        File arpFile = new File("/proc/net/arp");
        if (arpFile.exists() && arpFile.canRead()) {
            try (BufferedReader br = new BufferedReader(new InputStreamReader(new FileInputStream(arpFile), StandardCharsets.UTF_8))) {
                String line;
                boolean first = true;
                while ((line = br.readLine()) != null) {
                    if (first) {
                        first = false;
                        continue;
                    }
                    String[] cols = line.trim().split("\\s+");
                    if (cols.length >= 4) {
                        String ip = cols[0];
                        String mac = cols[3].toUpperCase(Locale.US).replace('-', ':');
                        if (isValidMac(mac) && !"00:00:00:00:00:00".equals(mac)) {
                            map.put(ip, mac);
                        }
                    }
                }
            } catch (Exception ignored) {
            }
        }

        // 2. Try `ip neigh show` fallback
        if (map.isEmpty()) {
            Process proc = null;
            try {
                proc = new ProcessBuilder("ip", "neigh", "show").start();
                try (BufferedReader br = new BufferedReader(new InputStreamReader(proc.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = br.readLine()) != null) {
                        String[] parts = line.trim().split("\\s+");
                        if (parts.length >= 5) {
                            String ip = parts[0];
                            for (int i = 1; i < parts.length - 1; i++) {
                                if ("lladdr".equalsIgnoreCase(parts[i])) {
                                    String mac = parts[i + 1].toUpperCase(Locale.US);
                                    if (isValidMac(mac)) {
                                        map.put(ip, mac);
                                    }
                                    break;
                                }
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (proc != null) proc.destroy();
            }
        }
        return map;
    }

    private void runQuickSsdpProbe(Map<String, String> ssdpMap) {
        WifiManager.MulticastLock lock = acquireMulticastLock();
        try (DatagramSocket sock = new DatagramSocket()) {
            sock.setSoTimeout(350);
            String msg = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\nST: ssdp:all\r\n\r\n";
            byte[] data = msg.getBytes(StandardCharsets.US_ASCII);
            DatagramPacket pkt = new DatagramPacket(data, data.length, InetAddress.getByName("239.255.255.250"), 1900);
            sock.send(pkt);

            long deadline = System.currentTimeMillis() + 350;
            byte[] buf = new byte[2048];
            while (System.currentTimeMillis() < deadline) {
                DatagramPacket resp = new DatagramPacket(buf, buf.length);
                sock.receive(resp);
                String srcIp = resp.getAddress().getHostAddress();
                String payload = new String(resp.getData(), 0, resp.getLength(), StandardCharsets.UTF_8);
                for (String line : payload.split("\r?\n")) {
                    if (line.toUpperCase(Locale.US).startsWith("SERVER:")) {
                        String srv = line.substring(7).trim();
                        if (!srv.isEmpty()) ssdpMap.putIfAbsent(srcIp, srv);
                        break;
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            releaseMulticastLock(lock);
        }
    }

    private void runQuickMdnsProbe(Map<String, String> mdnsMap) {
        WifiManager.MulticastLock lock = acquireMulticastLock();
        try (DatagramSocket sock = new DatagramSocket()) {
            sock.setSoTimeout(250);
            // Minimal DNS-SD PTR query for _services._dns-sd._udp.local
            byte[] query = new byte[]{
                0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
                0x09, '_', 's', 'e', 'r', 'v', 'i', 'c', 'e', 's',
                0x07, '_', 'd', 'n', 's', '-', 's', 'd',
                0x04, '_', 'u', 'd', 'p',
                0x05, 'l', 'o', 'c', 'a', 'l', 0x00,
                0x00, 0x0c, 0x00, 0x01
            };
            DatagramPacket pkt = new DatagramPacket(query, query.length, InetAddress.getByName("224.0.0.251"), 5353);
            sock.send(pkt);
            long deadline = System.currentTimeMillis() + 250;
            byte[] buf = new byte[1500];
            while (System.currentTimeMillis() < deadline) {
                DatagramPacket resp = new DatagramPacket(buf, buf.length);
                sock.receive(resp);
                String srcIp = resp.getAddress().getHostAddress();
                if (!mdnsMap.containsKey(srcIp)) {
                    mdnsMap.put(srcIp, "mDNS Service");
                }
            }
        } catch (Exception ignored) {
        } finally {
            releaseMulticastLock(lock);
        }
    }

    private WifiManager.MulticastLock acquireMulticastLock() {
        try {
            WifiManager wm = (WifiManager) appContext.getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                WifiManager.MulticastLock lock = wm.createMulticastLock("GridIPScanner2");
                lock.setReferenceCounted(false);
                lock.acquire();
                return lock;
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private void releaseMulticastLock(WifiManager.MulticastLock lock) {
        if (lock != null) {
            try {
                if (lock.isHeld()) lock.release();
            } catch (Exception ignored) {
            }
        }
    }

    private final Object aliasesLock = new Object();

    private void handleAliases(OutputStream out, String method, String body) throws Exception {
        File aliasFile = new File(appContext.getFilesDir(), "aliases.json");
        if ("GET".equals(method)) {
            synchronized (aliasesLock) {
                if (!aliasFile.exists()) {
                    writeJsonResponse(out, 200, "{}");
                    return;
                }
                try {
                    byte[] data = readAllBytes(aliasFile);
                    String text = data.length > 0 ? new String(data, StandardCharsets.UTF_8) : "{}";
                    JSONObject parsed = new JSONObject(text);
                    writeJsonResponse(out, 200, parsed.toString());
                } catch (Exception e) {
                    writeJsonResponse(out, 200, "{}");
                }
            }
            return;
        }
        if ("POST".equals(method)) {
            if (body != null && body.getBytes(StandardCharsets.UTF_8).length > 2 * 1024 * 1024) {
                writeJsonResponse(out, 413, "{\"success\":false,\"error\":\"Request body too large\"}");
                return;
            }
            try {
                JSONObject canonicalObj = new JSONObject(body == null ? "" : body);
                synchronized (aliasesLock) {
                    writeFileAtomicLocal(aliasFile, "aliases.json.tmp", canonicalObj.toString());
                }
                writeJsonResponse(out, 200, "{\"success\":true}");
            } catch (Exception e) {
                writeJsonResponse(out, 400, "{\"error\":\"Invalid JSON\"}");
            }
            return;
        }
        writeJsonResponse(out, 405, "{\"error\":\"Method not allowed\"}");
    }

    private JSONObject sanitizeCategoryOverrideJson(JSONObject src) {
        JSONObject clean = new JSONObject();
        Iterator<String> keys = src.keys();
        int count = 0;
        while (keys.hasNext() && count < 4096) {
            String rawKey = keys.next();
            String key = safeTrim(rawKey);
            Object rawVal = src.opt(rawKey);
            if (!(rawVal instanceof String)) continue;
            String val = safeTrim((String) rawVal);
            if (key.isEmpty() || key.length() > 64 || !VALID_CATEGORY_IDS.contains(val)) continue;
            try {
                clean.put(key, val);
                count++;
            } catch (Exception ignored) {
            }
        }
        return clean;
    }

    private void handleCategoryOverrides(OutputStream out, String method, String body) throws Exception {
        File storeFile = new File(appContext.getFilesDir(), "category_overrides.json");
        if ("GET".equals(method)) {
            synchronized (categoryOverridesLock) {
                if (!storeFile.exists()) {
                    writeJsonResponse(out, 200, "{}");
                    return;
                }
                try {
                    byte[] data = readAllBytes(storeFile);
                    String text = data.length > 0 ? new String(data, StandardCharsets.UTF_8) : "{}";
                    JSONObject clean = sanitizeCategoryOverrideJson(new JSONObject(text));
                    writeJsonResponse(out, 200, clean.toString());
                } catch (Exception e) {
                    writeJsonResponse(out, 200, "{}");
                }
            }
            return;
        }
        if ("POST".equals(method)) {
            try {
                JSONObject clean = sanitizeCategoryOverrideJson(new JSONObject(body));
                synchronized (categoryOverridesLock) {
                    File tmpFile = new File(appContext.getFilesDir(), "category_overrides.json.tmp");
                    try (FileOutputStream fos = new FileOutputStream(tmpFile)) {
                        fos.write(clean.toString().getBytes(StandardCharsets.UTF_8));
                    }
                    if (!tmpFile.renameTo(storeFile)) {
                        try (FileOutputStream fos = new FileOutputStream(storeFile)) {
                            fos.write(clean.toString().getBytes(StandardCharsets.UTF_8));
                        }
                        //noinspection ResultOfMethodCallIgnored
                        tmpFile.delete();
                    }
                }
                writeJsonResponse(out, 200, "{\"success\":true}");
            } catch (Exception e) {
                writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid JSON\"}");
            }
            return;
        }
        writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
    }

    private final Object diagnosticsHistoryLock = new Object();
    private final Object portLabelsLock = new Object();

    private String cleanBoundedText(String raw, int maxLen) {
        if (raw == null) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (c < 0x20 || c == 0x7f) continue;
            sb.append(c);
            if (sb.length() >= maxLen) break;
        }
        return sb.toString().trim();
    }

    private boolean hasControlChar(String raw) {
        if (raw == null) return false;
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (c < 0x20 || c == 0x7f) return true;
        }
        return false;
    }

    private double clampDouble(double v, double minV, double maxV) {
        if (Double.isNaN(v) || Double.isInfinite(v)) return minV;
        return Math.max(minV, Math.min(maxV, v));
    }

    private void writeFileAtomicLocal(File storeFile, String tmpName, String content) throws Exception {
        File tmpFile = new File(appContext.getFilesDir(), tmpName);
        try (FileOutputStream fos = new FileOutputStream(tmpFile)) {
            fos.write(content.getBytes(StandardCharsets.UTF_8));
        }
        if (!tmpFile.renameTo(storeFile)) {
            try (FileOutputStream fos = new FileOutputStream(storeFile)) {
                fos.write(content.getBytes(StandardCharsets.UTF_8));
            }
            //noinspection ResultOfMethodCallIgnored
            tmpFile.delete();
        }
    }

    private JSONObject sanitizeDiagnosticsEntry(JSONObject raw) {
        if (raw == null) return null;
        String rawId = safeTrim(raw.optString("id", ""));
        if (rawId.isEmpty() || rawId.length() > 64 || hasControlChar(rawId)) return null;
        String id = cleanBoundedText(rawId, 64);
        if (id.isEmpty()) return null;
        String kind = safeTrim(raw.optString("kind", "")).toLowerCase(Locale.ROOT);
        if (!"autotest".equals(kind) && !"link_quality".equals(kind)) return null;
        String status = safeTrim(raw.optString("overallStatus", "")).toLowerCase(Locale.ROOT);
        if (!"pass".equals(status) && !"warn".equals(status) && !"fail".equals(status)) {
            status = "warn";
        }
        String source = safeTrim(raw.optString("source", "")).toLowerCase(Locale.ROOT);
        if (!"scheduled".equals(source)) {
            source = "manual";
        }
        long ts = raw.optLong("timestampMs", 0L);
        if (ts <= 0L || ts > 4102444800000L) ts = System.currentTimeMillis();
        try {
            JSONObject clean = new JSONObject();
            clean.put("id", id);
            clean.put("kind", kind);
            clean.put("timestampMs", ts);
            String target = cleanBoundedText(raw.optString("target", ""), 96);
            if (!target.isEmpty()) clean.put("target", target);
            clean.put("overallStatus", status);
            clean.put("score", clampInt(raw.optInt("score", 0), 0, 100));
            String grade = cleanBoundedText(raw.optString("grade", ""), 4).toUpperCase(Locale.ROOT);
            if (!grade.isEmpty()) clean.put("grade", grade);
            clean.put("lossPct", clampDouble(raw.optDouble("lossPct", 0.0), 0.0, 100.0));
            clean.put("avgRttMs", clampDouble(raw.optDouble("avgRttMs", 0.0), 0.0, 60000.0));
            clean.put("p95RttMs", clampDouble(raw.optDouble("p95RttMs", 0.0), 0.0, 60000.0));
            clean.put("jitterMs", clampDouble(raw.optDouble("jitterMs", 0.0), 0.0, 60000.0));
            clean.put("passCount", clampInt(raw.optInt("passCount", 0), 0, 100));
            clean.put("warnCount", clampInt(raw.optInt("warnCount", 0), 0, 100));
            clean.put("failCount", clampInt(raw.optInt("failCount", 0), 0, 100));
            String summary = cleanBoundedText(raw.optString("summary", ""), 240);
            if (!summary.isEmpty()) clean.put("summary", summary);
            clean.put("source", source);
            return clean;
        } catch (Exception e) {
            return null;
        }
    }

    private JSONArray readDiagnosticsHistoryLocked(File storeFile) {
        if (!storeFile.exists()) return new JSONArray();
        try {
            byte[] data = readAllBytes(storeFile);
            String text = data.length > 0 ? new String(data, StandardCharsets.UTF_8) : "[]";
            return sanitizeDiagnosticsArray(new JSONArray(text));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private JSONArray sanitizeDiagnosticsArray(JSONArray raw) {
        java.util.List<JSONObject> items = new java.util.ArrayList<>();
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (int i = 0; i < raw.length(); i++) {
            JSONObject clean = sanitizeDiagnosticsEntry(raw.optJSONObject(i));
            if (clean == null) continue;
            String id = clean.optString("id", "");
            if (seen.add(id)) {
                items.add(clean);
            }
        }
        items.sort((a, b) -> Long.compare(b.optLong("timestampMs", 0L), a.optLong("timestampMs", 0L)));
        JSONArray out = new JSONArray();
        int limit = Math.min(items.size(), 200);
        for (int i = 0; i < limit; i++) {
            out.put(items.get(i));
        }
        return out;
    }

    private void handleDiagnosticsHistory(OutputStream out, String method, Map<String, String> query, String body) throws Exception {
        File storeFile = new File(appContext.getFilesDir(), "diagnostics_history.json");
        if ("GET".equals(method)) {
            JSONArray entries;
            synchronized (diagnosticsHistoryLock) {
                entries = readDiagnosticsHistoryLocked(storeFile);
            }
            JSONObject resp = new JSONObject();
            resp.put("success", true);
            resp.put("entries", entries);
            writeJsonResponse(out, 200, resp.toString());
            return;
        }
        if ("POST".equals(method)) {
            if (body != null && body.getBytes(StandardCharsets.UTF_8).length > 2 * 1024 * 1024) {
                writeJsonResponse(out, 413, "{\"success\":false,\"error\":\"Request body too large\"}");
                return;
            }
            try {
                JSONObject req = new JSONObject(body == null ? "" : body);
                JSONObject single = req.optJSONObject("entry");
                JSONArray bulk = req.optJSONArray("entries");
                if (single == null && bulk == null) {
                    writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"entry or entries field is required\"}");
                    return;
                }
                JSONArray next;
                synchronized (diagnosticsHistoryLock) {
                    if (single != null) {
                        JSONObject clean = sanitizeDiagnosticsEntry(single);
                        if (clean == null) {
                            writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid diagnostics history entry\"}");
                            return;
                        }
                        JSONArray merged = new JSONArray();
                        merged.put(clean);
                        JSONArray existing = readDiagnosticsHistoryLocked(storeFile);
                        for (int i = 0; i < existing.length(); i++) {
                            merged.put(existing.optJSONObject(i));
                        }
                        next = sanitizeDiagnosticsArray(merged);
                    } else {
                        next = sanitizeDiagnosticsArray(bulk);
                    }
                    writeFileAtomicLocal(storeFile, "diagnostics_history.json.tmp", next.toString());
                }
                JSONObject resp = new JSONObject();
                resp.put("success", true);
                resp.put("entries", next);
                writeJsonResponse(out, 200, resp.toString());
            } catch (Exception e) {
                writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid JSON\"}");
            }
            return;
        }
        if ("DELETE".equals(method)) {
            String targetId = safeTrim(query.get("id"));
            if (!targetId.isEmpty() && (targetId.length() > 64 || hasControlChar(targetId))) {
                writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid id parameter\"}");
                return;
            }
            JSONArray next = new JSONArray();
            synchronized (diagnosticsHistoryLock) {
                if (!targetId.isEmpty()) {
                    JSONArray existing = readDiagnosticsHistoryLocked(storeFile);
                    for (int i = 0; i < existing.length(); i++) {
                        JSONObject item = existing.optJSONObject(i);
                        if (item != null && !targetId.equals(item.optString("id", ""))) {
                            next.put(item);
                        }
                    }
                }
                writeFileAtomicLocal(storeFile, "diagnostics_history.json.tmp", next.toString());
            }
            JSONObject resp = new JSONObject();
            resp.put("success", true);
            resp.put("entries", next);
            writeJsonResponse(out, 200, resp.toString());
            return;
        }
        writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
    }

    private JSONObject sanitizePortLabelsJson(JSONObject raw) {
        JSONObject clean = new JSONObject();
        if (raw == null) return clean;
        long nowMs = System.currentTimeMillis();
        java.util.Iterator<String> it = raw.keys();
        while (it.hasNext() && clean.length() < 2048) {
            String k = it.next();
            String key = safeTrim(k);
            if (key.isEmpty() || key.length() > 96 || hasControlChar(key)) continue;
            JSONObject v = raw.optJSONObject(k);
            if (v == null) continue;
            String patchPanel = cleanBoundedText(v.optString("patchPanel", ""), 64);
            String jackId = cleanBoundedText(v.optString("jackId", ""), 64);
            String cableId = cleanBoundedText(v.optString("cableId", ""), 64);
            String room = cleanBoundedText(v.optString("room", ""), 64);
            String notes = cleanBoundedText(v.optString("notes", ""), 200);
            if (patchPanel.isEmpty() && jackId.isEmpty() && cableId.isEmpty() && room.isEmpty() && notes.isEmpty()) {
                continue;
            }
            try {
                JSONObject rec = new JSONObject();
                String switchIp = cleanBoundedText(v.optString("switchIp", ""), 64);
                String portName = cleanBoundedText(v.optString("portName", ""), 48);
                if (!switchIp.isEmpty()) rec.put("switchIp", switchIp);
                if (!portName.isEmpty()) rec.put("portName", portName);
                if (!patchPanel.isEmpty()) rec.put("patchPanel", patchPanel);
                if (!jackId.isEmpty()) rec.put("jackId", jackId);
                if (!cableId.isEmpty()) rec.put("cableId", cableId);
                if (!room.isEmpty()) rec.put("room", room);
                if (!notes.isEmpty()) rec.put("notes", notes);
                long updated = v.optLong("updatedAtMs", 0L);
                rec.put("updatedAtMs", updated > 0L ? updated : nowMs);
                clean.put(key, rec);
            } catch (Exception ignored) {
            }
        }
        return clean;
    }

    private void handlePortLabels(OutputStream out, String method, String body) throws Exception {
        File storeFile = new File(appContext.getFilesDir(), "port_labels.json");
        if ("GET".equals(method)) {
            synchronized (portLabelsLock) {
                if (!storeFile.exists()) {
                    writeJsonResponse(out, 200, "{}");
                    return;
                }
                try {
                    byte[] data = readAllBytes(storeFile);
                    String text = data.length > 0 ? new String(data, StandardCharsets.UTF_8) : "{}";
                    writeJsonResponse(out, 200, sanitizePortLabelsJson(new JSONObject(text)).toString());
                } catch (Exception e) {
                    writeJsonResponse(out, 200, "{}");
                }
            }
            return;
        }
        if ("POST".equals(method)) {
            if (body != null && body.getBytes(StandardCharsets.UTF_8).length > 2 * 1024 * 1024) {
                writeJsonResponse(out, 413, "{\"success\":false,\"error\":\"Request body too large\"}");
                return;
            }
            try {
                JSONObject clean = sanitizePortLabelsJson(new JSONObject(body == null ? "" : body));
                synchronized (portLabelsLock) {
                    writeFileAtomicLocal(storeFile, "port_labels.json.tmp", clean.toString());
                }
                writeJsonResponse(out, 200, "{\"success\":true}");
            } catch (Exception e) {
                writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid JSON\"}");
            }
            return;
        }
        writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
    }

    private void handleBannerGrab(OutputStream out, String method, Map<String, String> query) throws Exception {
        if (!"GET".equals(method)) {
            writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
            return;
        }
        String ip = safeTrim(query.get("ip"));
        int targetPort = clampInt(parseIntOr(query.get("port"), 80), 1, 65535);
        int timeoutMs = clampInt(parseIntOr(query.get("timeout"), 1200), 250, 3000);
        if (!isAllowedBeaconTarget(ip)) {
            writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Only private/loopback/link-local IPv4 targets are allowed\"}");
            return;
        }

        JSONObject result = new JSONObject();
        result.put("ip", ip);
        result.put("port", targetPort);
        String serverHeader = "";
        String htmlTitle = "";
        String sshBanner = "";
        String rtspServer = "";

        try (Socket sock = new Socket()) {
            sock.connect(new InetSocketAddress(ip, targetPort), timeoutMs);
            sock.setSoTimeout(timeoutMs);
            OutputStream sockOut = sock.getOutputStream();
            InputStream sockIn = sock.getInputStream();

            if (targetPort == 22 || targetPort == 2222) {
                byte[] buf = new byte[512];
                int n = sockIn.read(buf);
                if (n > 0) {
                    sshBanner = new String(buf, 0, n, StandardCharsets.UTF_8).replaceAll("[\\r\\n]+", " ").trim();
                }
            } else if (targetPort == 554 || targetPort == 8554) {
                String req = "OPTIONS rtsp://" + ip + ":" + targetPort + "/ RTSP/1.0\r\nCSeq: 1\r\n\r\n";
                sockOut.write(req.getBytes(StandardCharsets.US_ASCII));
                sockOut.flush();
                BufferedReader reader = new BufferedReader(new InputStreamReader(sockIn, StandardCharsets.UTF_8));
                String line;
                int lines = 0;
                while ((line = reader.readLine()) != null && lines++ < 20) {
                    if (line.toLowerCase(Locale.US).startsWith("server:")) {
                        rtspServer = line.substring(7).trim();
                    }
                    if (line.isEmpty()) break;
                }
            } else {
                String req = "GET / HTTP/1.0\r\nHost: " + ip + "\r\nConnection: close\r\n\r\n";
                sockOut.write(req.getBytes(StandardCharsets.US_ASCII));
                sockOut.flush();
                byte[] buf = new byte[4096];
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                int n;
                while (bos.size() < 8192 && (n = sockIn.read(buf)) > 0) {
                    bos.write(buf, 0, n);
                }
                String raw = new String(bos.toByteArray(), StandardCharsets.UTF_8);
                int headerEnd = raw.indexOf("\r\n\r\n");
                String headersPart = headerEnd >= 0 ? raw.substring(0, headerEnd) : raw;
                for (String hl : headersPart.split("\r\n")) {
                    if (hl.toLowerCase(Locale.US).startsWith("server:")) {
                        serverHeader = hl.substring(7).trim();
                    }
                }
                Matcher m = TITLE_PATTERN.matcher(raw);
                if (m.find()) {
                    htmlTitle = safeTrim(m.group(1)).replaceAll("\\s+", " ");
                    if (htmlTitle.length() > 120) htmlTitle = htmlTitle.substring(0, 120);
                }
            }
            result.put("success", true);
        } catch (Exception e) {
            String errMsg = safeTrim(e.getMessage());
            if (errMsg.length() > 120) errMsg = errMsg.substring(0, 120);
            result.put("success", false);
            result.put("error", errMsg);
        }

        if (!serverHeader.isEmpty()) result.put("serverHeader", serverHeader);
        if (!htmlTitle.isEmpty()) result.put("htmlTitle", htmlTitle);
        if (!sshBanner.isEmpty()) result.put("sshBanner", sshBanner);
        if (!rtspServer.isEmpty()) result.put("rtspServer", rtspServer);
        writeJsonResponse(out, 200, result.toString());
    }

    private void handlePacketInspect(OutputStream out, String method, Map<String, String> query, String body) throws Exception {
        if (!"GET".equals(method) && !"POST".equals(method)) {
            writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
            return;
        }
        String ip = safeTrim(query.get("ip"));
        int probePort = parseIntOr(query.get("port"), 80);
        if ("POST".equals(method) && !body.trim().isEmpty()) {
            try {
                JSONObject req = new JSONObject(body);
                if (ip.isEmpty()) ip = safeTrim(req.optString("ip", ""));
                if (req.has("port")) probePort = req.optInt("port", probePort);
            } catch (Exception e) {
                writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid JSON payload\"}");
                return;
            }
        }
        if (!isAllowedBeaconTarget(ip)) {
            writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Only private/loopback/link-local IPv4 targets are allowed\"}");
            return;
        }
        probePort = clampInt(probePort, 1, 65535);

        List<Double> rtts = new ArrayList<>();
        int[] tryPorts = new int[]{probePort, 443, 80, 22, 445};
        int activePort = probePort;
        for (int attempt = 0; attempt < 3; attempt++) {
            double sampleMs = -1;
            for (int p : tryPorts) {
                if (attempt > 0 && p != activePort) continue;
                long t0 = System.nanoTime();
                try (Socket sock = new Socket()) {
                    sock.connect(new InetSocketAddress(ip, p), 450);
                    sampleMs = (System.nanoTime() - t0) / 1_000_000.0;
                    activePort = p;
                    break;
                } catch (Exception ignored) {
                }
            }
            if (sampleMs >= 0) {
                rtts.add(sampleMs);
            }
        }

        double minMs = 0, maxMs = 0, avgMs = 0, jitterMs = 0;
        if (!rtts.isEmpty()) {
            minMs = rtts.get(0);
            maxMs = rtts.get(0);
            double sum = 0;
            for (double v : rtts) {
                if (v < minMs) minMs = v;
                if (v > maxMs) maxMs = v;
                sum += v;
            }
            avgMs = sum / rtts.size();
            jitterMs = maxMs - minMs;
        }

        JSONObject resp = new JSONObject();
        resp.put("success", true);
        resp.put("ip", ip);
        resp.put("ttl", 0);
        resp.put("estimatedInitialTtl", 0);
        resp.put("estimatedHops", 0);
        resp.put("tcpHandshakeMs", Math.round(avgMs * 100.0) / 100.0);
        resp.put("tcpProbePort", activePort);
        resp.put("osGuess", "Android TCP Probe (TTL unavailable without raw socket)");
        resp.put("confidence", rtts.isEmpty() ? 0 : 35);
        resp.put("sampleCount", rtts.size());
        resp.put("rttMinMs", Math.round(minMs * 100.0) / 100.0);
        resp.put("rttAvgMs", Math.round(avgMs * 100.0) / 100.0);
        resp.put("rttMaxMs", Math.round(maxMs * 100.0) / 100.0);
        resp.put("jitterMs", Math.round(jitterMs * 100.0) / 100.0);
        resp.put("arpConsistent", true);
        resp.put("npcapAvailable", false);
        resp.put("capturedVia", "android_tcp_probe");
        writeJsonResponse(out, 200, resp.toString());
    }

    private static boolean isAllowedBeaconTarget(String ip) {
        if (!isValidIPv4(ip)) return false;
        if ("169.254.169.254".equals(ip)) return false;
        return isPrivateIPv4(ip) || ip.startsWith("127.") || ip.startsWith("169.254.");
    }

    private static boolean isValidDnsTestHost(String host) {
        if (host == null || host.isEmpty() || host.length() > 128) return false;
        if (host.contains("..")) return false;
        if (!host.matches("^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,126}[a-zA-Z0-9])?$")) return false;
        for (String label : host.split("\\.")) {
            if (label.isEmpty() || label.length() > 63 || label.startsWith("-") || label.endsWith("-")) {
                return false;
            }
        }
        return true;
    }

    private void handleAutoTest(OutputStream out, String method, Map<String, String> query, String body) throws Exception {
        if (!"GET".equals(method) && !"POST".equals(method)) {
            writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
            return;
        }
        long startedAt = System.currentTimeMillis();
        String gwIp = safeTrim(query.get("gatewayIp"));
        String dnsHost = safeTrim(query.get("dnsTestHost"));
        String internetTarget = safeTrim(query.get("internetTarget"));
        if ("POST".equals(method) && !body.trim().isEmpty()) {
            try {
                JSONObject req = new JSONObject(body);
                if (gwIp.isEmpty()) gwIp = safeTrim(req.optString("gatewayIp", ""));
                if (dnsHost.isEmpty()) dnsHost = safeTrim(req.optString("dnsTestHost", ""));
                if (internetTarget.isEmpty()) internetTarget = safeTrim(req.optString("internetTarget", ""));
            } catch (Exception e) {
                writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid JSON payload\"}");
                return;
            }
        }
        Set<String> allowedTargets = new HashSet<>(Arrays.asList(
            "1.1.1.1:443", "1.0.0.1:443", "8.8.8.8:443", "8.8.4.4:443", "9.9.9.9:443"
        ));
        if (!gwIp.isEmpty() && !isAllowedBeaconTarget(gwIp)) {
            writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"gatewayIp must be a private/loopback/link-local IPv4 address\"}");
            return;
        }
        if (!dnsHost.isEmpty() && !isValidDnsTestHost(dnsHost)) {
            writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid dnsTestHost\"}");
            return;
        }
        if (!internetTarget.isEmpty() && !allowedTargets.contains(internetTarget)) {
            writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Disallowed internetTarget\"}");
            return;
        }
        if (dnsHost.isEmpty()) {
            dnsHost = "one.one.one.one";
        }
        if (internetTarget.isEmpty()) {
            internetTarget = "1.1.1.1:443";
        }

        JSONObject info = buildInfoJson();
        String localIp = safeTrim(info.optString("ip", ""));
        String subnet = safeTrim(info.optString("subnet", ""));
        if (!isValidIPv4(gwIp) && !subnet.isEmpty()) {
            gwIp = subnet + ".1";
        }

        JSONArray steps = new JSONArray();
        int score = 0;
        boolean hasFail = false;
        boolean hasWarn = false;

        // 1. Link / Adapter
        JSONObject linkStep = new JSONObject();
        linkStep.put("id", "link");
        linkStep.put("labelKo", "링크 / 어댑터 상태");
        linkStep.put("labelEn", "Link / Adapter Status");
        if (!localIp.isEmpty() && !localIp.startsWith("127.")) {
            linkStep.put("status", "pass");
            linkStep.put("value", "Android Wi-Fi");
            linkStep.put("detail", "Active local interface (" + localIp + ")");
            score += 20;
        } else {
            linkStep.put("status", "fail");
            linkStep.put("detail", "No active Wi-Fi/LAN interface");
            hasFail = true;
        }
        steps.put(linkStep);

        // 2. IP / DHCP
        JSONObject ipStep = new JSONObject();
        ipStep.put("id", "dhcp_ip");
        ipStep.put("labelKo", "IP / DHCP 할당 점검");
        ipStep.put("labelEn", "IP / DHCP Assignment");
        ipStep.put("value", localIp);
        if (localIp.isEmpty() || localIp.startsWith("169.254.")) {
            ipStep.put("status", "fail");
            ipStep.put("detail", "APIPA / missing IPv4 address");
            hasFail = true;
        } else if (localIp.startsWith("127.")) {
            ipStep.put("status", "warn");
            ipStep.put("detail", "Loopback only");
            hasWarn = true;
            score += 10;
        } else {
            ipStep.put("status", "pass");
            ipStep.put("detail", "Valid IPv4 assigned");
            score += 20;
        }
        steps.put(ipStep);

        // 3. Gateway
        JSONObject gwStep = new JSONObject();
        gwStep.put("id", "gateway");
        gwStep.put("labelKo", "기본 게이트웨이 응답");
        gwStep.put("labelEn", "Default Gateway");
        gwStep.put("value", gwIp);
        if (!isValidIPv4(gwIp)) {
            gwStep.put("status", "skip");
            gwStep.put("detail", "No gateway IPv4 available");
            score += 10;
        } else {
            double gwRtt = -1;
            int[] gwPorts = new int[]{80, 443, 53, 22};
            for (int p : gwPorts) {
                long t0 = System.nanoTime();
                try (Socket sock = new Socket()) {
                    sock.connect(new InetSocketAddress(gwIp, p), 500);
                    gwRtt = (System.nanoTime() - t0) / 1_000_000.0;
                    gwStep.put("detail", "TCP/" + p + " reachable (" + (Math.round(gwRtt * 100.0) / 100.0) + "ms)");
                    break;
                } catch (Exception ignored) {
                }
            }
            if (gwRtt >= 0) {
                gwStep.put("latencyMs", Math.round(gwRtt * 100.0) / 100.0);
                if (gwRtt >= 20) {
                    gwStep.put("status", "warn");
                    hasWarn = true;
                    score += 10;
                } else {
                    gwStep.put("status", "pass");
                    score += 20;
                }
            } else {
                gwStep.put("status", "fail");
                gwStep.put("detail", "Gateway TCP/80,443,53,22 unreachable");
                hasFail = true;
            }
        }
        steps.put(gwStep);

        // 4. DNS
        JSONObject dnsStep = new JSONObject();
        dnsStep.put("id", "dns");
        dnsStep.put("labelKo", "DNS 질의 응답");
        dnsStep.put("labelEn", "DNS Resolution");
        dnsStep.put("value", dnsHost);
        try {
            long t0 = System.nanoTime();
            InetAddress[] addrs = InetAddress.getAllByName(dnsHost);
            double dnsMs = (System.nanoTime() - t0) / 1_000_000.0;
            dnsStep.put("latencyMs", Math.round(dnsMs * 100.0) / 100.0);
            if (addrs.length > 0) {
                dnsStep.put("status", dnsMs >= 350 ? "warn" : "pass");
                dnsStep.put("detail", "Resolved " + addrs.length + " record(s) -> " + addrs[0].getHostAddress());
                if (dnsMs >= 350) { hasWarn = true; score += 8; } else { score += 15; }
            } else {
                dnsStep.put("status", "fail");
                dnsStep.put("detail", "No DNS records");
                hasFail = true;
            }
        } catch (Exception e) {
            dnsStep.put("status", "fail");
            dnsStep.put("detail", safeTrim(e.getMessage()));
            hasFail = true;
        }
        steps.put(dnsStep);

        // 5. Internet
        JSONObject netStep = new JSONObject();
        netStep.put("id", "internet");
        netStep.put("labelKo", "외부 인터넷 도달성");
        netStep.put("labelEn", "Internet Reachability");
        netStep.put("value", internetTarget);
        int colonIdx = internetTarget.indexOf(':');
        String netHost = internetTarget.substring(0, colonIdx);
        int netPort = parseIntOr(internetTarget.substring(colonIdx + 1), 443);
        long netT0 = System.nanoTime();
        try (Socket sock = new Socket()) {
            sock.connect(new InetSocketAddress(netHost, netPort), 1800);
            double netMs = (System.nanoTime() - netT0) / 1_000_000.0;
            netStep.put("latencyMs", Math.round(netMs * 100.0) / 100.0);
            netStep.put("status", netMs >= 150 ? "warn" : "pass");
            netStep.put("detail", "TCP connected (" + (Math.round(netMs * 100.0) / 100.0) + "ms)");
            if (netMs >= 150) { hasWarn = true; score += 8; } else { score += 15; }
        } catch (Exception e) {
            netStep.put("status", "fail");
            netStep.put("detail", "Unreachable (" + safeTrim(e.getMessage()) + ")");
            hasFail = true;
        }
        steps.put(netStep);

        // 6. Nearest Switch (no raw L2 socket on unrooted Android)
        JSONObject swStep = new JSONObject();
        swStep.put("id", "nearest_switch");
        swStep.put("labelKo", "인접 스위치 (LLDP/CDP/EDP)");
        swStep.put("labelEn", "Nearest Switch (LLDP/CDP/EDP)");
        swStep.put("status", "skip");
        swStep.put("detail", "Raw L2 LLDP/CDP capture unavailable on Android without root");
        score += 5;
        steps.put(swStep);

        JSONObject resp = new JSONObject();
        resp.put("success", true);
        resp.put("overallStatus", hasFail ? "fail" : (hasWarn ? "warn" : "pass"));
        resp.put("score", Math.min(100, score));
        resp.put("durationMs", System.currentTimeMillis() - startedAt);
        resp.put("testedAtMs", startedAt);
        resp.put("engine", "android-native");
        resp.put("localIp", localIp);
        resp.put("gatewayIp", gwIp);
        resp.put("dnsTestHost", dnsHost);
        resp.put("internetTarget", internetTarget);
        resp.put("steps", steps);
        writeJsonResponse(out, 200, resp.toString());
    }

    private void handleLinkQuality(OutputStream out, String method, Map<String, String> query, String body) throws Exception {
        if (!"GET".equals(method) && !"POST".equals(method)) {
            writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
            return;
        }
        String targetIp = safeTrim(query.get("ip"));
        int probePort = parseIntOr(query.get("port"), 0);
        int count = parseIntOr(query.get("count"), 12);
        int intervalMs = parseIntOr(query.get("intervalMs"), 60);
        if ("POST".equals(method) && !body.trim().isEmpty()) {
            try {
                JSONObject req = new JSONObject(body);
                if (targetIp.isEmpty()) targetIp = safeTrim(req.optString("ip", req.optString("targetIp", "")));
                if (req.has("port")) probePort = req.optInt("port", probePort);
                if (req.has("count")) count = req.optInt("count", count);
                if (req.has("intervalMs")) intervalMs = req.optInt("intervalMs", intervalMs);
            } catch (Exception e) {
                writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid JSON payload\"}");
                return;
            }
        }
        if (!isAllowedBeaconTarget(targetIp)) {
            writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Only private/loopback/link-local IPv4 targets are allowed\"}");
            return;
        }
        if (probePort < 0 || probePort > 65535) {
            writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid port parameter\"}");
            return;
        }
        if (activeLinkQuality.incrementAndGet() > MAX_ACTIVE_LINK_QUALITY) {
            activeLinkQuality.decrementAndGet();
            writeJsonResponse(out, 429, "{\"success\":false,\"error\":\"Too many concurrent link quality tests (max 4)\"}");
            return;
        }
        try {
        count = clampInt(count, 5, 40);
        intervalMs = clampInt(intervalMs, 20, 400);
        long startedAt = System.currentTimeMillis();

        int[] tryPorts = probePort >= 1 && probePort <= 65535
            ? new int[]{probePort, 443, 80, 22, 445, 53}
            : new int[]{443, 80, 22, 445, 53};
        int activePort = 0;
        for (int p : tryPorts) {
            try (Socket sock = new Socket()) {
                sock.connect(new InetSocketAddress(targetIp, p), 450);
                activePort = p;
                break;
            } catch (Exception ignored) {
            }
        }

        JSONArray samples = new JSONArray();
        List<Double> rtts = new ArrayList<>();
        int lost = 0;
        double jitterSum = 0;
        int jitterCnt = 0;
        Double prevRtt = null;

        for (int seq = 1; seq <= count; seq++) {
            JSONObject s = new JSONObject();
            s.put("seq", seq);
            s.put("method", activePort > 0 ? "tcp" : "none");
            boolean ok = false;
            if (activePort > 0) {
                long t0 = System.nanoTime();
                try (Socket sock = new Socket()) {
                    sock.connect(new InetSocketAddress(targetIp, activePort), 500);
                    double rtt = Math.round(((System.nanoTime() - t0) / 1_000_000.0) * 100.0) / 100.0;
                    s.put("success", true);
                    s.put("rttMs", rtt);
                    rtts.add(rtt);
                    if (prevRtt != null) {
                        jitterSum += Math.abs(rtt - prevRtt);
                        jitterCnt++;
                    }
                    prevRtt = rtt;
                    ok = true;
                } catch (Exception ignored) {
                }
            }
            if (!ok) {
                s.put("success", false);
                lost++;
                prevRtt = null;
            }
            samples.put(s);
            if (seq < count) {
                try { Thread.sleep(intervalMs); } catch (InterruptedException ignored) { break; }
            }
        }

        int received = rtts.size();
        int sentTotal = Math.max(1, samples.length());
        double lossPct = Math.round(((lost * 100.0) / sentTotal) * 100.0) / 100.0;
        double minMs = 0, avgMs = 0, maxMs = 0, p95Ms = 0, jitterMs = 0;
        if (!rtts.isEmpty()) {
            Collections.sort(rtts);
            minMs = rtts.get(0);
            maxMs = rtts.get(rtts.size() - 1);
            double sum = 0;
            for (double v : rtts) sum += v;
            avgMs = Math.round((sum / rtts.size()) * 100.0) / 100.0;
            int p95Idx = Math.max(0, Math.min(rtts.size() - 1, (int) Math.ceil(0.95 * rtts.size()) - 1));
            p95Ms = rtts.get(p95Idx);
            if (jitterCnt > 0) jitterMs = Math.round((jitterSum / jitterCnt) * 100.0) / 100.0;
        }
        int score = 0;
        String grade = "F";
        String hint = "unreachable";
        if (received > 0) {
            double rawScore = 100.0 - (lossPct * 1.8) - (avgMs > 5 ? Math.min(25, (avgMs - 5) * 0.4) : 0) - (jitterMs > 2 ? Math.min(25, (jitterMs - 2) * 2.5) : 0);
            score = Math.max(0, Math.min(100, (int) Math.round(rawScore)));
            grade = (score >= 90 && lossPct == 0) ? "A" : (score >= 78 ? "B" : (score >= 62 ? "C" : (score >= 40 ? "D" : "F")));
            hint = lossPct >= 10 ? "packet_loss" : ((jitterMs >= 5 || avgMs >= 20) ? "high_jitter_or_wifi" : ((jitterMs >= 2 || lossPct > 0) ? "minor_jitter" : "healthy"));
        }

        JSONObject resp = new JSONObject();
        resp.put("success", true);
        resp.put("targetIp", targetIp);
        if (activePort > 0) resp.put("probePort", activePort);
        resp.put("method", received > 0 ? "tcp" : "none");
        resp.put("sent", samples.length());
        resp.put("received", received);
        resp.put("lost", lost);
        resp.put("lossPercent", lossPct);
        resp.put("minMs", minMs);
        resp.put("avgMs", avgMs);
        resp.put("maxMs", maxMs);
        resp.put("p95Ms", p95Ms);
        resp.put("jitterMs", jitterMs);
        resp.put("score", score);
        resp.put("qualityGrade", grade);
        resp.put("bottleneckHint", hint);
        resp.put("mtuSource", "unavailable_android");
        resp.put("durationMs", System.currentTimeMillis() - startedAt);
        resp.put("testedAtMs", startedAt);
        resp.put("samples", samples);
        writeJsonResponse(out, 200, resp.toString());
        } finally {
            activeLinkQuality.decrementAndGet();
        }
    }

    private void handleWol(OutputStream out, String method, Map<String, String> query, String body) throws Exception {
        if (!"POST".equals(method)) {
            writeJsonResponse(out, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
            return;
        }
        String mac = safeTrim(query.get("mac"));
        String ip = safeTrim(query.get("ip"));
        if (!body.trim().isEmpty()) {
            try {
                JSONObject obj = new JSONObject(body);
                if (mac.isEmpty()) mac = safeTrim(obj.optString("mac", ""));
                if (ip.isEmpty()) ip = safeTrim(obj.optString("ip", ""));
            } catch (Exception e) {
                writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid JSON payload\"}");
                return;
            }
        }
        if (!ip.isEmpty() && !isValidIPv4(ip)) {
            writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid target IPv4 address\"}");
            return;
        }
        String hex = mac.replaceAll("[^0-9A-Fa-f]", "");
        if (hex.length() != 12) {
            writeJsonResponse(out, 400, "{\"success\":false,\"error\":\"Invalid MAC address\"}");
            return;
        }
        byte[] macBytes = new byte[6];
        for (int i = 0; i < 6; i++) {
            macBytes[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
        }
        byte[] packet = new byte[102];
        for (int i = 0; i < 6; i++) packet[i] = (byte) 0xFF;
        for (int i = 0; i < 16; i++) System.arraycopy(macBytes, 0, packet, 6 + i * 6, 6);

        try (DatagramSocket sock = new DatagramSocket()) {
            sock.setBroadcast(true);
            String targetBcast = "255.255.255.255";
            if (!ip.isEmpty() && ip.contains(".")) {
                String prefix = extractSubnetPrefix(ip);
                if (!prefix.isEmpty()) targetBcast = prefix + ".255";
            }
            DatagramPacket p1 = new DatagramPacket(packet, packet.length, InetAddress.getByName(targetBcast), 9);
            DatagramPacket p2 = new DatagramPacket(packet, packet.length, InetAddress.getByName("255.255.255.255"), 9);
            sock.send(p1);
            sock.send(p2);
            writeJsonResponse(out, 200, "{\"success\":true,\"packetsSent\":2}");
        } catch (Exception e) {
            writeJsonResponse(out, 500, "{\"success\":false,\"error\":\"" + escapeJson(e.getMessage()) + "\"}");
        }
    }

    private static final class CidrBlock {
        final String subnet;
        final int start;
        final int end;
        CidrBlock(String subnet, int start, int end) {
            this.subnet = subnet;
            this.start = start;
            this.end = end;
        }
    }

    private List<CidrBlock> parseCidrBlocks(String rawInput, int startHint, int endHint) {
        List<CidrBlock> list = new ArrayList<>();
        String clean = rawInput.trim();
        if (clean.contains("/")) {
            String[] parts = clean.split("/", 2);
            String ipPart = parts[0].trim();
            int prefix = clampInt(parseIntOr(parts[1].trim(), 24), 16, 32);
            String[] octets = ipPart.split("\\.");
            if (octets.length == 4) {
                long ipNum = 0;
                for (int i = 0; i < 4; i++) {
                    int o = clampInt(parseIntOr(octets[i], 0), 0, 255);
                    ipNum = (ipNum << 8) | o;
                }
                long mask = prefix == 0 ? 0 : (0xFFFFFFFFL << (32 - prefix)) & 0xFFFFFFFFL;
                long network = ipNum & mask;
                long broadcast = network | (~mask & 0xFFFFFFFFL);
                long firstHost = (prefix <= 30) ? network + 1 : network;
                long lastHost = (prefix <= 30) ? broadcast - 1 : broadcast;
                // Cap total hosts at 4096 for mobile responsiveness
                if (lastHost - firstHost > 4095) lastHost = firstHost + 4095;

                Map<String, int[]> grouped = new LinkedHashMap<>();
                for (long h = firstHost; h <= lastHost; h++) {
                    int a = (int) ((h >> 24) & 0xFF);
                    int b = (int) ((h >> 16) & 0xFF);
                    int c = (int) ((h >> 8) & 0xFF);
                    int d = (int) (h & 0xFF);
                    String sub = a + "." + b + "." + c;
                    int[] range = grouped.get(sub);
                    if (range == null) {
                        grouped.put(sub, new int[]{d, d});
                    } else {
                        if (d < range[0]) range[0] = d;
                        if (d > range[1]) range[1] = d;
                    }
                }
                for (Map.Entry<String, int[]> entry : grouped.entrySet()) {
                    list.add(new CidrBlock(entry.getKey(), entry.getValue()[0], entry.getValue()[1]));
                }
                return list;
            }
        }

        String[] octets = clean.split("\\.");
        if (octets.length >= 3) {
            String sub = clampInt(parseIntOr(octets[0], 192), 0, 255) + "." +
                clampInt(parseIntOr(octets[1], 168), 0, 255) + "." +
                clampInt(parseIntOr(octets[2], 0), 0, 255);
            int s = Math.min(startHint, endHint);
            int e = Math.max(startHint, endHint);
            list.add(new CidrBlock(sub, s, e));
        }
        return list;
    }

    private static Map<String, String> parseQuery(String queryStr) {
        Map<String, String> map = new HashMap<>();
        if (queryStr == null || queryStr.isEmpty()) return map;
        for (String pair : queryStr.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0) {
                try {
                    String k = URLDecoder.decode(pair.substring(0, idx), "UTF-8");
                    String v = URLDecoder.decode(pair.substring(idx + 1), "UTF-8");
                    map.put(k, v);
                } catch (Exception ignored) {
                }
            }
        }
        return map;
    }

    private static byte[] readAllBytes(File file) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = fis.read(buf)) >= 0) bos.write(buf, 0, n);
        }
        return bos.toByteArray();
    }

    private static int[] concatPorts(int[] a, int[] b) {
        int[] out = new int[a.length + b.length];
        System.arraycopy(a, 0, out, 0, a.length);
        System.arraycopy(b, 0, out, a.length, b.length);
        return out;
    }

    private static String extractSubnetPrefix(String ip) {
        String[] parts = ip.split("\\.");
        if (parts.length >= 3) return parts[0] + "." + parts[1] + "." + parts[2];
        return "";
    }

    private static boolean isPrivateIPv4(String ip) {
        return ip.startsWith("192.168.") || ip.startsWith("10.") ||
            ip.matches("^172\\.(1[6-9]|2\\d|3[01])\\..*");
    }

    private static boolean isValidMac(String mac) {
        return mac.matches("^([0-9A-F]{2}:){5}[0-9A-F]{2}$");
    }

    private static String safeTrim(String s) {
        return s == null ? "" : s.trim();
    }

    private static int parseIntOr(String s, int fallback) {
        if (s == null || s.trim().isEmpty()) return fallback;
        try {
            return Integer.parseInt(s.trim());
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    private static int clampInt(int v, int min, int max) {
        return Math.max(min, Math.min(max, v));
    }

    private static String escapeJson(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "");
    }

    private static String readHttpHeaderLine(InputStream in, int maxBytes) throws Exception {
        ByteArrayOutputStream lineBuf = new ByteArrayOutputStream();
        int b;
        boolean sawAny = false;
        while ((b = in.read()) != -1) {
            sawAny = true;
            if (b == '\n') {
                break;
            }
            if (b != '\r') {
                if (lineBuf.size() < maxBytes) {
                    lineBuf.write(b);
                }
            }
        }
        if (!sawAny && b == -1) {
            return null;
        }
        return lineBuf.toString(StandardCharsets.UTF_8.name());
    }
}
