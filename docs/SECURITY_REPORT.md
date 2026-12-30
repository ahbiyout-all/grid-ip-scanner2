# 🛡️ Grid IP Scanner2 - 보안 점검 보고서 (Security Audit Report)

> **보안 검증 대상**: Grid IP Scanner2 v2.20.3 (2-DLL Native Architecture + Go Built-in Engines `pure_go_engines.go` + Built-in PktMon L2 Capture, Read-Only UDP 161 SNMP Discovery, Variable CIDR, RAM Vault & Hardened SNMP v3 USM, Ed25519-Only Licensing, XLSX-Only Export, Unified Fullscreen Topology & Open-Core Isolation)  
> **점검 항목**: 하드코딩 체험 키(`GRID-PRO-TRIAL-2026`) 및 LAN `:39281` 비콘 제거, UDP LED 비콘 엔드포인트 제거, 분리 창(`DetachedTopologyWindow`) 및 Electron dead IPC 제거, 파일명 경로 역탐색 차단(`sanitizeReportFilenameSegment`), HTML/XML/CSV 수식 무력화, DOM 단일 대입 배치(`reportGenerator.ts`), Windows 내장 PktMon 필터·세션 자동 정리 및 관리자 승격 경계, 무사전대입 읽기전용 SNMP 탐색 및 RAM 전용 볼트·다운그레이드 차단·UDP 상한, Traceroute/Hop-Probe IPv4 검증 및 타임아웃 바운딩, Electron 셸리스 실행(`execFile`)·SSH 검증, Strict HTTP/JSON/Query 입력 검증, Open-Core 빌드 격리, 의존성 보안 및 백신 오진 대응  
> **최종 판정**: ✅ PASS (2026-12-29 v2.20.1 반영)

---

## 1. 데이터 보관 및 암호화 점검 (Data Storage & Encryption)

- **PBKDF2-HMAC-SHA256 & AES-256-GCM (`GVAULT11`) 암호화 검증**:
  - 사용자 디바이스 별칭(Alias) 및 스냅샷 DB 보관 시 `grid_vault_driver.dll` / `secure_vault.dll` (`v2.6.0`) C/C++ 네이티브 암호화 엔진을 통과합니다.
  - **`GVAULT11` 하드닝 포맷**: 매 암호화 시 16바이트 CSPRNG 솔트(`BCryptGenRandom` / `CryptGenRandom` / `/dev/urandom`)를 생성해 **PBKDF2-HMAC-SHA256(10,000회 반복)** 키 파생을 수행하며, 256바이트 스택 고속 경로(Fast-Path)로 성능 병목 없이 대용량 항목을 암복호화합니다.
  - GCM(Galois/Counter Mode) 128비트 인증 태그 및 상수시간 태그 검증, 엄격한 Base64 패딩 검증을 적용하여 외부 무단 수정·위변조 시 복호화 단계에서 `VAULT_ERR_AUTH_FAILED (-3)` 오류를 반환하고 즉시 차단합니다.
- **메모리 보안**:
  - 메모리 상의 평문 데이터, 솔트, 파생 키는 연산 직후 `SecureZeroMemory` / `ZeroMemory` / `memset` 프로토콜로 소거하여 메모리 덤프 공격에 대비합니다.

---

## 2. 네트워크 및 데이터 프라이버시 (Network Isolation & Zero Telemetry)

- **외부 전송 통제**:
  - 외부 클라우드나 사외 서버로 어떠한 원격 측정(Telemetry) 데이터도 수집 또는 전송하지 않습니다.
  - 모든 ICMP/ARP/IOCP 스캐닝, OUI/UPnP/mDNS 식별 및 토폴로지 분석은 100% 로컬 네트워크 인터페이스에서 직접 수행됩니다.
- **Port Binding Security**:
  - 로컬 내장 Go 서버는 `127.0.0.1` 루프백 인터페이스에만 바인딩되어 외부 네트워크망에서의 웹 UI 무단 접근을 방지합니다.

---

## 3. 낯선 기기 감시, LAA 역추적 & 게이트웨이 Proxy-ARP 분리

- **OUI 시맨틱 다중 시그널 & `grid_topology_guard.dll` (`v2.6.1`)**:
  - MAC 주소만으로 판단하는 한계를 극복하기 위해 OUI 코드, 호스트명, mDNS 레코드, UPnP XML, 개방 포트 프로필을 복합 점수화하여 사설 랜덤 MAC(LAA)도 교차 역추적합니다.
- **게이트웨이 Proxy-ARP 정상 판별 & Soft Trust Grace Period**:
  - 학교·캠퍼스·기업망의 L3 스위치 Proxy-ARP 또는 가상 게이트웨이(VIP) 동일 MAC 다중 IP 응답은 **`Gateway Proxy-ARP` 비알림 Info**로 안전하게 분리하고, 일반 소비자 브랜드(`asus`, `synology`, `qnap`)는 인프라 예외에서 제외하여 실제 악성 MAC 복제/스푸핑 경보를 은폐하지 않습니다.
- **네이티브 패킷 정밀 텔레메트리 (`grid_pcap_analyzer.dll v2.6.2`) & Live ARP 정규화 대조**:
  - 단일 호스트 패킷 정밀 점검(`/api/packet-inspect`) 시 C99 DLL과 Go 폴백 엔진 모두 콜론(`:`), 하이픈(`-`), 점(`.`), 공백을 제거한 12자리 대문자 Hex 정규화(`normalizeMacHex12`)를 공통 적용하여 포맷 차이에 의한 ARP 스푸핑 오탐(False Positive)을 원천 차단하고, 실질적인 L2 MAC 변조 위험만 정확히 경보합니다.
- **3계층 인터랙티브 토폴로지 & 다중 서브넷/VLAN 대역 격리**:
  - `/api/topology-map` 및 `multiSubnetManager.ts`는 로컬 메모리·저장소 내 서브넷별 독립 스캔 캐시(`grid_subnet_cache_v1`)와 VLAN 태그 메타데이터를 대역 단위로 격리 보관하며 외부 전송 없이 교차 대역 이상 징후를 안전하게 집계합니다.

---

## 4. DLL 바이너리 모듈 보안 (Native Code Security & Path Pinning)

- **Safe DLL Path Pinning (`LoadLibraryExW`)**:
  - 2대 핵심 네이티브 C DLL(`grid_port_iocp.dll`, `grid_pcap_analyzer.dll`) 로드 시 `LOAD_LIBRARY_SEARCH_APPLICATION_DIR` 경로 고정 및 `wpcap.dll`의 `LOAD_LIBRARY_SEARCH_SYSTEM32` 고정을 적용해 DLL 하이재킹(DLL Side-Loading) 공격을 원천 차단합니다.
  - `grid_probe_engine`, `grid_discovery`, `grid_banner_grabber` 3종을 추가 정리하고 OUI/지문/토폴로지 가드는 `pure_go_engines.go`로 통합해 네이티브 공격 표면(Attack Surface)을 최소화했습니다.
  - 하드코딩 체험 키(`GRID-PRO-TRIAL-2026`), LAN UDP `:39281` 시트 비콘, UDP 포트 LED 비콘(`/api/hub/port-beacon*`), 구형 Excel 2003 XML(`.xls`) 생성기를 제거해 라이선스·네트워크·파서 공격 표면을 축소했습니다.
- **리포트·파일명·HTML 하드닝 (Deep Audit 26차)**:
  - `services/reportSharedUtils.ts`에서 `escapeHtml`, `escapeXml`, `sanitizeCsvCell`, `neutralizeExcelFormula`, `sanitizeHexColor`, `sanitizeImageDataUrl`, `sanitizeReportFilenameSegment`(경로 역탐색 `../`·`/`·`\` 제거)를 단일 통합해 모든 내보내기 경로에 일관 적용합니다.
  - 전체 `.ts`/`.tsx`에서 `dangerouslySetInnerHTML`, `document.write`, `eval`, `new Function` 미사용을 확인했으며, 유일한 `innerHTML` 사용처(`services/reportGenerator.ts`)는 모든 동적 필드를 이스케이프한 뒤 단일 배열 조인 대입으로 처리합니다.
  - WebRTC `getClientLocalIP` 로컬 IP 스니핑 및 가상 허브 시뮬레이터 잔재를 제거했습니다.
- **Fallback 안전장치**:
  - DLL 로드 실패 또는 비-Windows 환경 발생 시 순수 Go 분석·토폴로지 모듈(`pure_go_engines.go`)로 무중단 폴백하여 가용성을 보장합니다.

---

## 5. A4 최적화 PDF 보안 감사 보고서 무결성 (A4 Audit Report Engine)

- **100% 로컬 클라이언트 생성**:
  - 외부 렌더링 서버나 서드파티 클라우드를 경유하지 않고, `services/reportGenerator.ts` 내장 스마트 페이지네이션 엔진을 통해 브라우저/로컬 메모리 상에서만 PDF 바이너리를 직접 생성합니다.
- **A4 규격 정합성 및 기밀 등급 표기**:
  - 인쇄 시 행 잘림 없는 794x1123px A4 페이지 모델 적용 및 매 페이지 하단 `CONFIDENTIAL` 보안 등급과 동적 페이지 번호 동기화.

---

## 6. 백신 오진(False Positive) 방어 및 V3 대응

- **2대 핵심 네이티브 DLL 분리 설치 & 컴파일 경로 난독화 (`-trimpath`)**:
  - 정식 인스톨러(`Setup.exe`) 설치 시 2개 핵심 네이티브 DLL(`grid_port_iocp.dll`, `grid_pcap_analyzer.dll`)을 독립 바이너리로 분리 배치하고, `-trimpath` 및 정적 링크(`-static-libgcc`)를 적용해 휴리스틱 오탐 점수를 최소화했습니다.
- **공식 오진 소명 및 예외 가이드**:
  - `docs/V3_FALSE_POSITIVE_GUIDE.md`를 통해 안랩 Smart Defense(ASD) 오탐 분석 및 검사 예외 등록 지침을 제공합니다.

---

## 7. 로컬 HTTP API 메서드 통제 · 서버 타임아웃 및 클라이언트 무결성 (v2.6.0 Deep Audit)

- **상태 변경/OS 명령/매직 패킷 엔드포인트 `POST` 전용 통제 (`main.go`, `tray_engine.go`, `services/nativeModulesService.ts`)**:
  - Wake-on-LAN 브로드캐스트(`/api/wol`), 프로세스 호출(`/api/remote-action`), Windows 시스템 유틸리티 실행(`/api/windows-util` 내 `flushdns`, `ncpa.cpl`, `firewall`, `autostart` 변경, `service-install`, `service-stop`), OUI 캐시 저장(`/api/oui/validate-dll?save=true` — 네이티브/Go 폴백 경로 모두 적용), 창/트레이 제어(`/api/window-closed`, `/api/tray-minimize`, `/api/tray/test-notify`) 엔드포인트에 대해 `GET` 요청 실행을 차단하고 명시적 `POST` 메서드만 허용합니다.
  - `/api/close-to-tray`는 잘못된 JSON 본문이나 비정상 `enabled` 문자열 입력 시 상태가 묵시적으로 켜지지 않도록 `400 Bad Request`를 반환합니다.
  - `/api/info`, `/api/scan`, `/api/native-modules`, `/api/discovery`, `/api/banner-grab`, `/api/os-detect`, `/api/arp-spoof-check`, `/api/subnets/discover`, `/api/tray/*`에 대해 허용된 HTTP 메서드(`GET`/`POST`/`DELETE`/`OPTIONS`) 외 요청을 `405 Method Not Allowed`로 차단하며, `/api/packet-inspect` 및 `/api/banner-grab`은 JSON 구문과 TCP 포트 범위(`0–65535` / `1–65535`) 및 정규화된 IP 입력을 검증합니다.
- **HTTP 서버 헤더 타임아웃 적용 (`main.go`)**:
  - Windows 서비스 및 데스크톱/프리뷰 `http.Server` 인스턴스에 `ReadHeaderTimeout: 10s`를 적용해 장시간 `/api/scan` SSE 스트리밍은 방해하지 않으면서 불완전한 헤더 대기(Slowloris) 연결 점유를 방지합니다.
- **프론트엔드 출력 이스케이프 · 외부 URL 검증 및 스케줄 입력 보강 (`reportCenterService.ts`, `updateChecker.ts`, `ScheduleModal.tsx`)**:
  - `reportCenterService.ts` 인터랙티브 HTML 메타 헤더의 모든 `dataset.subnet` 보간에 `escapeHtml(...)`을 일관 적용하고, `updateChecker.ts`는 GitHub Releases 응답 및 로컬 캐시 URL을 HTTPS + 공식 GitHub 도메인 허용 목록(`github.com`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com`, `codeload.github.com`)으로 검증합니다.
  - `ScheduleModal.tsx`는 3옥텟 IPv4 서브넷 유효성을 저장 전 엄격 검증하며, `utils_windows.go` DIB 픽셀 포인터 처리의 `unsafe.Pointer` 안전성까지 정비했습니다.
- **비파괴적 Windows 방화벽 예외 등록 (`utils_windows.go`)**:
  - 시스템 트레이 메뉴의 방화벽 동작(`IDM_TRAY_FIREWALL`)이 시스템 전체 방화벽 정책을 초기화하던 `netsh advfirewall reset` 대신 관리자 권한 확인 후 `ensureFirewallRulesSilently()`를 호출해 Grid IP Scanner2 예외 규칙만 안전하게 재등록하도록 개선했습니다.
- **Electron 데스크톱 영구 설정 보존 (`main.js`)**:
  - 앱 종료(`terminateApplicationCleanly`, `window-all-closed`) 시 휘발성 HTTP 캐시(`clearCache`)만 비우고 `localStorage` 및 `userData` 디렉터리를 유지해 저장된 별칭, 스냅샷, 스케줄, 다중 서브넷/VLAN 프로파일이 재시작 후에도 손실되지 않도록 보호합니다.
- **네이티브 `DllMain`·SMB 버퍼·트레이 API 입력 경계 & 다중 브라우저 정리 보강 (`v2.6.0` 4차 Audit)**:
  - `name_resolver.go`의 NTLMSSP `TargetInfo` 파싱에 부호 없는 오프셋·길이 경계 검사를 추가하고, `/api/heartbeat` 메서드 통제 및 UAC 관리자 재실행 시 5종 Chromium 앱 창(`Edge`/`Chrome`/`Whale`/`Brave`/`Vivaldi`) 일괄 정리 필터를 적용했습니다.
  - `/api/tray/state`, `/api/tray/config`, `/api/tray/action`, `/api/tray/report-events`에 본문 크기 제한(`io.LimitReader`), 3옥텟 IPv4 서브넷·병합 IP 범위(`startIp <= endIp`)·`HH:MM` 방해금지 시간 검증, 허용 액션 화이트리스트(`400`) 및 이벤트 배치 상한(100건)을 적용했습니다.
  - `scripts/build-distribution.js` 언팩·매니페스트 누락(`grid_topology_guard.dll`)과 `build_all_dlls.bat` 지연 확장 누락을 함께 교정했습니다.
- **외장 드라이브 안전 콘솔 실행 & 다단계 토폴로지 위협 전파 검증 (`2026-12-04 Deep Audit`)**:
  - `utils_windows.go` 콘솔 도구(`ping`, `tracert`, `ssh`) 실행 시 셸 경유(`cmd /c start`) 대신 Win32 `CreateProcessW`(`CREATE_NEW_CONSOLE`, 핸들 비-상속) + OS `SystemRoot\System32` 고정 작업 디렉터리 및 절대 경로 바이너리 해석(`resolveWindowsSystemExe`)을 적용해 USB·외장 드라이브 실행 환경에서의 작업 디렉터리 변조·실행 하이재킹을 원천 차단했습니다.
  - `topologyGraphBuilder.ts`는 SNMP L2/가상 호스트 다단계 링크에서도 `conflict_alert`/`intruder_link` 위험 관계가 묵시 은폐되지 않고 네이티브 가드(`grid_topology_guard.dll`) 판정이 `edge.toIp` 기준으로 즉시 엣지 경보까지 전파되도록 보장합니다.

---

## 8. v2.7.0 / v2.7.1 아키텍처 보안 · 입력 검증 · Open-Core 격리 검증 (Deep Audit 8차)

- **RAM 전용 SNMP 자격증명 볼트 & 일괄 제어 큐 경계 (`snmp_l2.go`, `batch_queue.go`)**:
  - SNMP v2c/v3 커뮤니티·인증 문자열은 디스크, `localStorage`, JSONL 타임라인, HTTP 응답 JSON에 일절 기록하지 않고 서버 RAM 볼트에만 격리 보관합니다.
  - 다중 단말 일괄 제어 큐는 동시 워커(1–4)·패킷 지연(100–2000ms) 및 에디션별 대상 수 상한을 서버 측에서 강제 검증합니다.
- **프론트엔드 원격 액션 & 업데이터 URL 검증 보강 (`remoteActionService.ts`, `updateChecker.ts`, `scripts/auto-update.bat`)**:
  - `remoteActionService.ts`는 IPv4 4옥텟(`0–255`) 및 포트 범위(`1–65535`) 검증을 통과한 대상만 허용하며, `ssh://` 호출 시 `<a target="_blank" rel="noopener noreferrer">` 분리 호출을 적용했습니다.
  - `updateChecker.ts` 및 `scripts/auto-update.bat`는 공식 GitHub 저장소(`AhBiYout-all/grid-ip-scanner2`) 및 HTTPS 허용 도메인만 조회하고, `.zip` 아티팩트 분류 시 `mobile`/`pwa` 식별자를 검사해 포터블 아카이브와의 혼선을 차단합니다.
- **Open-Core 컴파일 타임 에디션 격리 및 SSOT 무결성 (`vite.config.ts`, `edition_community.go`, `scripts/sync-version.js`)**:
  - Community(`GNU GPL v3.0`) 빌드 시 상용 라이선스 서명키·봉인 로직·엔터프라이즈 백엔드 모듈이 번들 및 Go 바이너리에 전혀 링크되지 않음을 정적 검색 및 빌드 산출물 유출 감사로 상시 검증합니다.

---

## 9. [역사적 기록 · v2.20.1 UI/Electron 제거] v2.8.0 데스크톱 독립 토폴로지 창 보안·수명주기·동기화 무결성 (Deep Audit 9차)
> *참고: `DetachedTopologyWindow.tsx`, `topologyWindowSync.ts` 및 Electron `main.js`/`preload.js` 관련 IPC는 유지보수 단순화를 위해 v2.20.1에서 제거되었고 메인 토폴로지 전체화면 모드로 단일화되었습니다. (Go `main.go` 잔여 레거시 라우트는 Go 빌드 환경에서 후속 정리 예정)*

- **데스크톱 런타임 전용 경계 및 `403 Forbidden` 강제 (`main.go`, `topologyWindowSync.ts`)**:
  - `POST /api/topology-window/open` 및 `POST /api/topology-window/focus-main` 핸들러는 Go 서버가 데스크톱 OS 호스트(`isDesktopRuntimeHost()` — Android, `GRIDSCAN_MODE=preview`/`mobile` 배제)로 동작할 때만 `200`을 허용하며 비데스크톱 요청은 `403 Forbidden` 및 `GET` 등 비허용 메서드는 `405 Method Not Allowed`로 차단합니다.
  - 프론트엔드 역시 Electron 또는 로컬 루프백(`127.0.0.1`/`localhost`/`[::1]`) 데스크톱 호스트에서만 팝아웃 버튼을 렌더링하고 모바일/PWA에서는 원천 숨김 처리합니다.
- **Electron 독립 `BrowserWindow` 샌드박스 및 `file://` 경로 구속 (`main.js`, `preload.js`)**:
  - `topologyWindow`는 `nodeIntegration: false`, `contextIsolation: true`를 강제하며, `setWindowOpenHandler`로 `http:`/`https:` 외 위험 스킴을 전면 거부하고 `will-navigate` 리스너로 `file:` 로드를 `path.resolve(dist)` 디렉터리 내부로 엄격 구속합니다.
  - 닫기 이벤트가 메인 창/트레이 수명주기에 영향을 주지 않도록 격리하고 `terminateApplicationCleanly()`에서 잔존 윈도우를 일괄 회수합니다.
- **창 간 양방향 동기화 중복 차단 및 경합 보호 (`topologyWindowSync.ts`, `DetachedTopologyWindow.tsx`)**:
  - `syncId` 메시지 식별자 + `localStorage` 이벤트 중복 필터링으로 IPC/BroadcastChannel 이중 실행을 차단하고, 800ms 로컬 선택 보호 윈도우(`pendingLocalSelectRef`)로 실시간 스캔 중 선택 상태 덮어쓰기를 방지합니다.

---

## 10. v2.8.1 전수 자아성찰 보안·동시성·모래상자 하드닝 (Deep Audit 10차)

- **Electron 셸리스 OS 실행 · `win32` 경로 대소문자 안전 비교 & SSH 허용 목록 (`main.js`)**:
  - `ipconfig /flushdns`, `control.exe ncpa.cpl`, `sc.exe stop GridIPScannerService` 실행 시 `child_process.exec` 셸 경유 호출을 전면 제거하고 `execFile` + 고정 `SystemRoot\System32` 절대 바이너리 경로(`getWindowsSystemExe`) 및 안전 작업 디렉터리(`getSafeSystemCwd`)로 교체해 인자/환경 주입 표면을 원천 제거했습니다.
  - `win32` 대소문자 무관 `dist/` 파일 URL 검증(`isAllowedDistFileUrl`)과 `ssh://root@<IPv4>[:1..65535]` 엄격 검증(`isStrictValidatedSshUrl` — 임의 경로·쿼리·프래그먼트·비정상 userinfo 차단)을 적용했습니다.
- **독립 창 세션 재연결 격리 & HTTP `501` 폴백 경계 분리 (`DetachedTopologyWindow.tsx`, `topologyWindowSync.ts`, `main.go`, `utils_other.go`, `remoteActionService.ts`)**:
  - `sessionId` 기반 리비전 재설정 및 경량 결과 컴팩션(`compactTopologySyncResults`)으로 스토리지 고갈 및 메인 창 재시작 이후 동기화 단절을 해소하고, 비-Windows 미지원 네이티브 실행기에 HTTP `501 Not Implemented` + `fallbackRecommended: true`를 명시해 실제 실행 실패(`500`)와의 혼동을 차단했습니다.
- **일괄 제어 큐 세대 시퀀스(`-race` 검증) · SNMP L2 IPv4/포트 검증 & 순수 JSON 오류 응답 (`batch_queue.go`, `snmp_l2.go`, `edition_commercial.go`)**:
  - `BatchQueueJob.runSeq` 세대 보호 및 락 내부 작업 복제·원자적 `"cancelled"` 상태 전환으로 Go `-race` 데이터 경합을 해소하고, SNMP L2 스위치 다이얼 전 IPv4 + 선택적 포트(`1–65535`) 엄격 검증 및 `Content-Type: application/json; charset=utf-8` 직렬화 오류 응답(`writeCommercialJSONError`)을 적용했습니다.

## 11. v2.9.0 토폴로지 L3 Traceroute · Hop Probe 경계 & 다중 제어 격리 검증

- **Traceroute / Hop Probe 엄격 입력 검증 및 실행 상한 (`topology_traceroute.go`, `topology_traceroute_test.go`)**:
  - `POST /api/topology-traceroute` 및 `POST /api/topology-hop-probe`는 `POST`/`OPTIONS` 외 메서드를 `405 Method Not Allowed`로 차단하며, 대상 IP·게이트웨이·프로브 IP 목록(최대 32개)에 엄격한 IPv4 파싱 검증을 적용해 잘못된 인자/명령 주입(`400 Bad Request`)을 차단합니다.
  - 셸 경유 없이 OS 네이티브 인자 배열(`exec.CommandContext(..., "tracert", "-d", ...)` / `"traceroute", "-n", ...`)로 실행하며, `MaxHops`(`1..20`)·`TimeoutMs`(`250..3000ms`)·전체 컨텍스트 `20s` 상한 및 프론트엔드 `AbortController` 취소로 리소스 고갈(DoS)을 방지합니다.
- **영구 배치 저장 & Open-Core 일괄 제어 경계 (`topologyLayoutStore.ts`, `TopologyMapView.tsx`, `DetachedTopologyWindow.tsx`)**:
  - 무료 사용자 영역(`topologyTracerouteService.ts`, `topologyLayoutStore.ts` LRU 40스코프 cap, 마키 다중 선택·IP 복사)은 로컬 브라우저/루프백 API로만 동작하며, 플로팅 바의 일괄 WoL·Ping·원격 프로브 실행은 `featureGates.batchOpsQueue` + `@edition`(`NullBatchQueueDrawer` vs `BatchQueueDrawer`) + Go 백엔드 라이선스 검증으로 이중 보호됩니다.

## 12. v2.10.1 SNMPv3 USM Downgrade 방어 · UDP Read 상한 · 의존성 보안 강화 (Deep Audit 11차)

- **SNMPv3 USM 인증/암호화 다운그레이드 차단 및 UDP 수신 상한 (`commercial/backend/snmp_protocol.go`, `commercial/backend/commercial_features_test.go`)**:
  - `parseSNMPv3Response`에 `requirePriv` 검증 인자를 추가해 `authPriv` 세션에서 non-Report PDU가 암호화 플래그 없이 평문으로 내려오는 다운그레이드 공격을 거부하며, 비정상 `authParam` 길이 또는 HMAC 검증 미통과 패킷을 무검증 허용하지 않고 즉시 오류로 차단합니다(`TestSnmpV3RejectsAuthAndPrivDowngrade` 단위 테스트 추가).
  - SNMPv3 EngineID 탐색(`discoverV3`)과 SNMPv1/v2c/v3 `exchange` UDP 수신 루프에 `maxSpuriousPackets = 24` 상한을 적용해 비정상 패킷 플러딩 시 무한 루프를 방지합니다.
- **API JSON 직렬화 일관성 · Hop Probe 컨텍스트 상한 · 개발 서버 환경변수 전달 격리 (`main.go`, `edition_types.go`, `remote_ops.go`, `topology_traceroute.go`, `server.ts`)**:
  - `main.go` 및 `remote_ops.go`의 HTTP API 핸들러에서 `http.Error` 호출을 `writeMainJSONError` / `writeRemoteOpsJSONError`로 전면 교체해 오류 응답에서도 `application/json; charset=utf-8` 헤더와 구조화된 JSON 본문을 일관되게 유지합니다.
  - `handleTopologyHopProbeAPI` 병렬 프로브 실행에 `15s` 요청 컨텍스트 상한을 적용하고, `server.ts` Go 툴체인 설치 보조 명령이 경로 문자열을 셸 명령에 직접 보간하지 않고 `GO_TMP_EXTRACT_DIR` 환경변수를 통해 안전하게 전달하도록 수정했습니다.
- **의존성 보안 패치 (`package-lock.json`)**:
  - `npm audit fix`로 런타임/개발 의존성 보안 권고(`proxy-addr`, `body-parser`, `dompurify`, `http-proxy-middleware`, `path-to-regexp`, `picomatch`, `postcss`, `qs`, `vite` 등)를 패치해 Critical 및 수정 가능한 런타임 권고를 해소했습니다.

## 13. v2.10.2 스위칭 허브 패시브 캡처 · 상용 엔드포인트 권한 경계 · 메모리 안전성 강화 (Deep Audit 12차)

- **네이티브 C-DLL 경계 안전성 & OS 저수준 패킷 파싱 하드닝 (`native_dll/grid_pcap_analyzer.c`, `l2_lldp_capture_linux.go`, `l2_lldp_listener.go`)**:
  - `Pcap_CaptureL2NeighborFramesJson`에서 `snprintf` 반환값이 음수이거나 버퍼를 초과할 때 발생하던 `size_t` 잔여 길이 언더플로우 가능성을 제거하고, 유휴 스핀 대기(`Sleep(1)`) 및 비지정 무수신 프로브 시 `"no_frames"` 상태와 스테일 캐시 무효화(`updateL2LastProbeCache` + `l2ProbeExecMu` 직렬화)를 강제했습니다.
  - Linux `AF_PACKET` 리스너에서 최대 2중(`0x8100`/`0x88A8` QinQ) VLAN 태그를 엄격한 슬라이스 길이 경계 검사 아래 제거하고 LLDP 멀티캐스트 MAC과 CDP 프레임만 허용하도록 좁혔습니다.
- **서버 측 상용 엔드포인트 라이선스 게이트 & SNMPv3 등급 무결성 (`edition_commercial.go`, `batch_queue.go`, `snmp_l2.go`, `edition_types.go`, `SnmpSwitchConfigModal.tsx`)**:
  - `HandleSnmpVault` 진입부에 `SnmpL2Mapping` 라이선스 게이트(`403 Forbidden`)를 추가하고, `HandleBatchQueueJobAction` `"retry"` 액션(`RetryFailedJob`)에도 `BatchOpsQueue` 및 `BatchQueueMaxTargets` 서버 측 강제 검사를 적용했습니다.
  - `SnmpVaultEntrySummary`에 `V3SecLevel`을 포함해 볼트 목록 API와 설정 모달 간 SNMPv3 보안 등급(`noAuthNoPriv`/`authNoPriv`/`authPriv`) 불일치·덮어쓰기를 방지했습니다.

## 14. v2.10.3 글로벌 프로토콜 확장 · 타임아웃 예산 보호 & CSV 인젝션/파일명 강화 (Deep Audit 13차)

- **네트워크 경계 안전성 · 타임아웃/가용성 보호 (`l2_lldp_listener.go`, `commercial/backend/snmp_l2.go`, `edition_types.go`)**:
  - `captureMndpNeighbors` 및 `resolveInterfaceForMndpSource`에서 `net.ParseCIDR(inf.CIDR)` 기반 서브넷 검증을 복원하고 `/31`·`/32` 점대점 인터페이스에 대한 잘못된 IPv4 브로드캐스트 송신을 차단했습니다.
  - `snmp_l2.go` Cisco Per-VLAN FDB 수집에서 소켓/컨텍스트 타임아웃 동기화, 무응답 `dot1dBasePortIfIndex` 시 후속 FDB 중복 대기 제거, 연속 2회 타임아웃 또는 잔여 2.5초 미만 시 조기 중단(`VlanFdbPartial = true`)으로 15초 스위치 질의 예산 고갈(가용성 저하)을 방지했습니다.
  - `edition_types.go`와 `commercial/backend/snmp_l2.go` 간 `SnmpHubPortInfo`·`SnmpL2SwitchSummary` JSON 계약을 1:1 동기화하고 `RunSnmpL2Mapping` RAM 볼트 자격증명 비노출 및 `HandleSnmpVault`/`HandleSnmpL2Map` 서버 티어 강제를 재검증했습니다.
- **CSV 수식 인젝션 방어 & npm 의존성 감사 (`commercial/frontend/components/HubDevicePanel.tsx`, `package-lock.json`)**:
  - `sanitizeCsvField`를 `^\s*[=+\-@\t\r]` 패턴으로 보강해 선행 공백 뒤 수식 문자 유입을 차단하고, CSV 내보내기 파일명의 `switchIp` 슬러그를 `[a-zA-Z0-9._-]` 외 문자 치환(`_`)으로 정제했습니다.
  - `npm audit` 전수 점검 결과 프로덕션 런타임 핵심 의존성 내 Critical 결함 0건(High 3건: 패키징/빌드 전용 `tar` 및 `exceljs` 하위 `unzipper`, 본 앱 `.xls` XML 내보내기 경로에서는 미사용)으로 격리 확인했습니다.

## 15. v2.10.4 로컬 오리진 CORS/교차 사이트 통제 · SNMPv3/볼트 무결성 & 트레이 JSON 일관화 (Deep Audit 14차)

- **로컬 HTTP API 오리진 격리 & 교차 사이트 요청 차단 (`edition_types.go`, `main.go`, `edition_community.go`, `edition_commercial.go`, `l2_lldp_listener.go`, `topology_traceroute.go`, `tray_engine.go`, `commercial/backend/remote_ops.go`, `MobileEngineServer.java`)**:
  - Go 데스크톱 백엔드(`127.0.0.1`/LAN 모드), 상용 원격 핸들러(`remote_ops.go`) 및 Android 내장 엔진(`MobileEngineServer`)에서 `Access-Control-Allow-Origin: *` 와일드카드 응답을 전면 폐기하고 `withLocalOriginGuard`·`applyLocalCORS`·`applyCommercialLocalCORS`·`resolveAllowedLocalOrigin` 검증 미들웨어로 전환했습니다.
  - 신뢰 목록 외 외부 웹사이트 `Origin` 또는 브라우저 `Sec-Fetch-Site: cross-site` 헤더가 포함된 요청은 상태 변경·조회 여부와 무관하게 `403 Forbidden` JSON 오류로 차단(CORS 허용 헤더 미송출)하며 `Vary: Origin`을 항상 반환합니다.
  - Electron `file://` 데스크톱 앱(`Electron/` User-Agent 검증), Android `https://localhost`/`capacitor://localhost`, 루프백 호스트 및 `--lan` 모드 사설 대역(RFC1918/link-local)은 정상 허용하며, `tray_engine.go`의 24개 오류 분기를 모두 구조화된 JSON 오류 응답(`writeMainJSONError`)으로 통일했습니다.
- **SNMPv3 메시지/요청 ID 상관검증 · 볼트 프로토콜 보존 & 회귀 테스트 보강 (`commercial/backend/snmp_protocol.go`, `commercial/backend/snmp_l2.go`, `main_test.go`, `commercial/backend/commercial_features_test.go`)**:
  - `exchange` 수신 루프가 `msgID`와 함께 non-Report PDU의 `reqID`를 교차 검증해 지연/불일치 패킷 수용 가능성을 차단했습니다.
  - `SnmpCredentialVault.Save`가 `SwitchIP`를 `parseSwitchTarget`으로 정규화하고 빈 시크릿 재저장 시 기존 자격증명과 SNMPv3 인증/암호화 알고리즘(`V3AuthProto`, `V3PrivProto`)을 유실 없이 보존하도록 보강했으며, Go 단위 테스트(`TestLocalOriginCORSGuardPolicy`, `TestTrayAPIJSONErrors`, `TestSnmpVaultPreservesSecretsAndReturnsAuthPrivMeta`, `TestCommercialRemoteOpsLocalOriginGuard`)를 추가했습니다.

## 16. v2.10.5 트레이 세션 브리지 경계 검증 · SVG XML 이스케이프 & 런처 프로필 락 안정화 (Deep Audit 15차)

- **`/api/ui-session` 트레이 UI 세션 메모리 브리지 입력 경계 강제 (`tray_engine.go`, `services/scanSessionPersistence.ts`, `main_test.go`)**:
  - `POST /api/ui-session`은 `GET`/`POST`/`DELETE`/`OPTIONS` 외 메서드를 `405`로 차단하며, `config`·`results` 필드에 대해 JSON 객체(`{...}`) 접두사를 검증해 배열(`[]`) 또는 스칼라 주입을 `400 Bad Request`로 거부합니다.
  - `filterMode`를 화이트리스트(`all`, `active`, `conflict`, `intruder`, `soft_trust`, `alias`)로 정규화하고, `searchTerm`(256 runes)·`selectedIp`(64 runes)·`activeSubnetId`(128 runes) 길이 상한 및 음수 타이밍 카운터 `0` 클램핑, 깊은 복사 격리를 적용해 경합·과대 페이로드 위험을 차단했습니다(`TestTrayUiSessionAPI` 검증).
  - 클라이언트 `serializeUiSessionPayload`는 Chromium `sendBeacon`/`keepalive` 64 KiB 한계 미만(`58 KiB` 상한)으로 단계적 컴팩션해 대형 대역 종료 시 상태 유실 없이 안전 직렬화합니다.
- **토폴로지 독립 SVG XML 이스케이프 & 마스크 ID 충돌 격리 (`services/topologyLayoutEngine.ts`, `components/TopologyMapView.tsx`)**:
  - `buildStandaloneTopologySvg` 엣지 라벨(`&`, `<`, `>`, `"`, `'`)에 `escapeXml`을 일괄 적용해 SVG/XML 마크업 깨짐을 방지하고, `TopologyMapView` 미니맵 마스크 ID를 React `useId()`로 격리해 메인 창·독립 창 간 SVG 참조 충돌을 제거했습니다.

## 17. v2.10.6 UTF-8 룬 경계 안정성 · 세션 스냅샷 깊은 복사 · Electron 종료 플러시 (Deep Audit 16차)

- **다국어(한글) UTF-8 검색어 런타임 패닉 제거 & 스냅샷 깊은 복사 (`tray_engine.go`, `main_test.go`)**:
  - `handleTrayUiSessionAPI`가 바이트 길이(`len > 256`)를 기준으로 `[]rune[:256]` 슬라이스를 절단해 86자 이상 한국어 입력 시 발생하던 슬라이스 범위 초과 패닉을 룬 수(`[]rune`) 선변환으로 근본 해결했습니다.
  - `cloneUiSessionSnapshot` 깊은 복사를 통해 동시 `GET`/`POST` 요청 간 `Config`/`Results` 바이트 슬라이스 및 포인터 앨리어싱을 차단했으며 `-race` 동시성 테스트를 통과했습니다.
- **Linux 빌드 정합성 및 Electron `before-quit` 세션 플러시 일관화 (`l2_lldp_capture_linux.go`, `main.js`)**:
  - `l2_lldp_capture_linux.go` 중복 `minInt` 심볼을 제거해 Linux Go 테스트·빌드를 정상화하고, Electron `before-quit` Close-to-Tray 숨김 경로에서도 `window-hidden-to-tray` 이벤트를 일관 송신하도록 보강했습니다.

## 18. v2.10.7 HTTP 프레이밍·파괴적 쿼리/JSON 입력 경계 강화 & 의존성 감사 (Deep Audit 17차)

- **Android 내장 엔진 UTF-8 바이트 정확한 본문 프레이밍 & 크기/구문 방어 (`MobileEngineServer.java`)**:
  - HTTP `Content-Length`를 UTF-16 문자가 아닌 원시 UTF-8 바이트 단위로 읽어 다중 바이트(한글 별칭 등) 요청 시 소켓 타임아웃 블로킹을 제거하고, 음수/비정상 `Content-Length`(`400`)·4 MiB 초과 페이로드(`413`)·헤더 수 상한(`431`) 및 `handleWol` 잘못된 JSON `400` 거부를 강제했습니다.
- **SNMP 볼트 삭제 파라미터 검증 & 타임라인·L2·트레이 JSON/쿼리 무결성 (`edition_commercial.go`, `commercial/backend/snmp_l2.go`, `edition_types.go`, `main.go`, `l2_lldp_listener.go`, `tray_engine.go`)**:
  - `DELETE /api/snmp/vault`에 `?ip=` 쿼리 파라미터가 명시된 경우(`q.Has("ip")`) `commercial.ValidateSwitchTarget`으로 검증해 빈 값이나 오입력에 의한 전체 볼트 삭제를 `400 Bad Request`로 차단(파라미터 없는 Clear All은 기존과 동일 유지)하고, `decodeOptionalJSONBody`를 도입해 `/api/timeline/prune`·`/api/l2-neighbors/probe`·`/api/tray/test-notify`의 깨진/후행/초과 JSON이 묵시적 기본값(`OlderThanDays: 0` 전체 삭제)으로 통과하지 않도록 교정했습니다.
  - `applyLocalCORS`·`withLocalOriginGuard` 중복 `Vary: Origin` 헤더 제거 및 `/api/scan` 등 숫자 쿼리 파라미터의 엄격 `strconv.Atoi` 검증을 적용하고 `TestHandleSnmpVaultDeleteValidation`·`TestDecodeOptionalJSONBodyAndSingleVaryOriginHeader` 회귀 테스트를 추가했습니다.
- **`npm audit --omit=dev` 의존성 공급망 점검 (`package-lock.json`)**:
  - 실행 감사 결과 런타임 경로 내 직접 시크릿 노출 및 악용 가능한 원격 취약점은 없으며, 기존 `exceljs` 하위 레거시 ZIP 의존성(`unzipper`/`glob`/`uuid`) 권고 9건(메이저 다운그레이드 비권고)은 본 앱의 `.xlsx` 생성 스트리밍/`Grid_16x16` 경로와 격리됨을 확인했습니다.

## 19. v2.10.8 엄격 JSON/리다이렉트 방어 · 인스톨러 Zip-Slip 격리 · Electron IPC/Android 입력 검증 (Deep Audit 18차)

- **Go 코어·상용 백엔드 엄격 JSON 본문 디코딩 · 리다이렉트 차단 & IPv4 타깃 제한 (`edition_types.go`, `tray_engine.go`, `topology_traceroute.go`, `edition_commercial.go`, `main.go`, `name_resolver.go`, `commercial/backend/remote_ops.go`)**:
  - `decodeStrictJSONBody` 및 `readStrictRawJSONObject` 공용 디코더를 도입해 트레이·트레이서루트·SNMP 볼트/일괄 큐·라이선스/지문/패킷/토폴로지/타임라인 핸들러의 빈 본문·비객체·후행 토큰(`400`) 및 초과 본문(`413`)을 일괄 차단하고 `/api/aliases`는 정규화된 `json.Marshal` JSON만 기록합니다.
  - `resolveWebNameFast`·`getWebTitle` HTTP 제목 프로브가 유효 IPv4 대상만 조회하고 `http.ErrUseLastResponse`로 `3xx` 자동 리다이렉트 추적을 차단하며, 상용 `remote_ops.go`에 단일 `Vary: Origin` 헤더, 엄격 IPv4 검증 및 `decodeCommercialOptionalJSONBody`를 적용했습니다.
- **Windows 독립 인스톨러 압축 해제 경계 · 시스템 바이너리 고정 · 예측 불가 임시 파일 (`installer/setup_builder.go`)**:
  - `extractEmbeddedPayload` 공통 추출기로 `resolveSafeExtractPath` 디렉터리 탈출/드라이브 접두사 차단, 심볼릭 링크 거부 및 항목당 256 MiB 복사 상한을 적용했습니다.
  - `resolveSystemExe`로 Windows 시스템 도구(`sc.exe`, `taskkill.exe`, `reg.exe`, `cmd.exe`, `netsh.exe`, `wscript.exe`) 경로를 고정하고 `isAllowedUninstallerPath` 제거기 검증, `escapeVBScriptString` 및 `os.CreateTemp` 임시 파일·아이콘 즉시 정리를 적용했습니다.
- **Electron IPC 발신 프레임 검증 · Android 조기 EOF/IPv6/IPv4 검증 & 프론트엔드 버퍼 경계 (`main.js`, `MobileEngineServer.java`, `reportBasicService.ts`, `reportCenterService.ts`, `cidrUtils.ts`, `portScanner.ts`)**:
  - `main.js` 모든 `ipcMain.on`/`ipcMain.handle` 리스너에 `isTrustedIpcSender(event)` 및 `clampFiniteInt` 상한 검증을 추가해 비신뢰 프레임 호출 및 비정상 카운터 전달을 차단했습니다.
  - Android `MobileEngineServer`의 불완전 조기 EOF 요청 `400` 거부, `"[::1]"` IPv6 루프백 CORS 허용, DNS 비의존 `isValidIPv4` 포트스캔(`400` 반환)/WoL 검증 및 정규 JSON 별칭 저장을 완료했으며, 프론트엔드 `downloadBinaryBlob` `new Uint8Array(data)` 뷰 범위 복사 및 `parseCidrOrRange` 4옥텟(`0..255`) 전수 검증을 적용했습니다.

## 20. v2.10.9 Windows 내장 PktMon 커널 캡처 세션 격리 · 절제된 UDP 161 SNMP 탐색 · 권한 상승 경계 (Deep Audit 19차)

- **내장 `PktMon` OS 서명 캡처 세션 수명주기 및 시스템 경로 고정 (`pktmon_windows.go`, `pktmon_parser.go`)**:
  - 미서명 커널 `.sys` 로딩이나 외부 드라이버 무단 동봉 없이 OS 정식 서명 `System32\pktmon.exe`(`resolveWindowsSystemExe`)만 절대 경로로 호출하고, 외부 `PktMon` 트레이스 실행 중에는 `pktmon_busy`를 반환해 호스트의 기존 진단 세션을 덮어쓰지 않습니다.
  - `etlPath`·`pcapPath`·`txtPath`를 격리된 임시 디렉터리(`os.MkdirTemp`)에 생성해 종료 시 `os.RemoveAll`로 제거하며, 모든 정상/타임아웃/취소 경로 `defer`에서 `pktmon stop` 및 `pktmon filter remove`를 보장해 네트워크 스택에 잔여 필터가 남지 않도록 검증했습니다.
  - `parsePcapL2Frames`·`parsePktmonFormatHexFrames` 파서는 최대 프레임 수(64개)·바이트 상한(4,096B)·블록 길이(`blockLen >= 12 && % 4 == 0`) 및 LLDP/CDP/EDP/FDP L2 프레임 시그니처를 엄격 검사해 기형 덤프에 의한 메모리 과할당을 차단합니다.
- **무-사전대입 읽기 전용 UDP 161 SNMP 탐색 & 잠금 방지 (`name_resolver.go`, `commercial/frontend/services/snmpService.ts`)**:
  - 서브넷 스캔 중 `probeSNMPHostFingerprint`는 읽기 전용 `public` 및 사용자 세션 볼트에 명시 등록된 자격 증명(GET `sysObjectID`/`sysDescr`/`sysName` 3개 OID + SNMPv3 EngineID Discovery)만 질의하며, 임의 커뮤니티/비밀번호 사전 대입(Brute-Force)을 수행하지 않습니다.
  - `filterAutoPollableSwitchCandidates`는 볼트 미등록 `auth_required` 스위치를 자동 폴링 대상에서 자동 제외해 스위치 SNMP 계정 잠금(Auth Lockout)을 방지합니다.

## 21. v2.11.0 사설망 전용 포트 LED 점멸 비콘 안전 통제 *(v2.19.0 기능 제거)*

> **상태 변경 (`v2.19.0`)**: UDP 포트 LED 점멸 비콘(`hub_port_locator.go`, `/api/hub/port-beacon*`) 및 가상 허브 시뮬레이터 모달(`VirtualHubSimulatorModal.tsx`)은 실사용 가치 검토 후 **`v2.19.0`에서 전면 제거**되었으며, 아래 기록은 제거 전 과거 감사 이력으로만 보존됩니다.

- *(이력)* 사설 LAN 전용 전송 격리(`isSafeLocalBeaconIP`), 동시 전송 상한(`maxActiveBeacons = 4`), 엄격 IPv4/JSON 검증을 적용했던 구간입니다.

## 22. v2.11.1 현장 진단 입력 검증·동시성 보호 · Cisco TDR/광 DDM 정밀화 · 제어 문자 키 차단 (Deep Audit 21차)

- **진단 엔드포인트 엄격 검증 & 동시 실행 보호 (`field_diagnostics.go`, `MobileEngineServer.java`)**:
  - `/api/autotest`·`/api/link-quality`에 명시된 비사설/잘못된 `gatewayIp`, 유효하지 않은 `dnsTestHost`, 허용 목록 외 `internetTarget`, 범위 외 `port`를 묵시적 기본값 대신 즉시 `400 Bad Request`로 차단합니다.
  - Go(`linkQualitySem`)와 Android(`activeLinkQuality`) 모두 최대 4개 동시 실행 상한(`429 Too Many Requests`)을 적용하고, Android 포트 LED 비콘 등록 경로를 `synchronized (activeBeacons)`로 보호해 경쟁 상태를 제거했습니다.
- **수동 분류 키 정제 & Cisco/광 DDM 읽기 전용 무결성 (`category_overrides_api.go`, `deviceCategoryOverrideStore.ts`, `commercial/backend/snmp_l2.go`)**:
  - Go/TS 양쪽에서 제어 문자(`\x00–\x1f`, `\x7f`) 포함 키를 차단하고 트림 키 길이 상한(`64자`)을 일치시켰습니다.
  - Cisco 케이블 진단 조회를 읽기 전용 `ccdTdrIfResultTable`(`1.3.6.1.4.1.9.9.390.1.2.2.1.8/.3/.5`) 및 표준 열거형으로 바로잡고, `ENTITY-SENSOR-MIB` `entPhySensorPrecision` 스케일링을 반영해 오탐 경보를 제거했습니다(SNMP SET 없음).
- **`npm audit --omit=dev` 점검 결과**:
  - 신규 런타임 의존성 추가 없음. 기존 `exceljs` 하위 레거시 ZIP 의존성 권고 9건(1 low, 6 moderate, 2 high; `--force` 시 `exceljs@1.7.0` 파괴적 다운그레이드 유발)은 그대로 격리·유지됨을 재확인했습니다.

## 23. v2.11.2 메타데이터 주소(169.254.169.254) 차단 · Android 프로브 정합성 · DNS 라벨 검증 (Deep Audit 22차)

- **클라우드 메타데이터 주소 명시 차단 & 로컬망 제한 (`field_diagnostics.go`, `MobileEngineServer.java`)**:
  - Go(`/api/autotest`, `/api/link-quality`) 및 Android 로컬 엔진 전체 허용 목록에서 링크로컬 범주에 포함되던 `169.254.169.254`를 명시적으로 거부합니다. *(참고: `/api/hub/port-beacon*` 및 `hub_port_locator.go`는 `v2.19.0`에서 제거되었습니다.)*
  - Android `/api/banner-grab` 및 `/api/packet-inspect` 대상 역시 로컬 허용 목록 IPv4로 제한하고, 배너 예외 메시지 길이를 120자로 절단해 과도한 내부 정보 노출을 방지했습니다.
- **입력 정밀 검증 (`field_diagnostics.go`, `MobileEngineServer.java`)**:
  - 연속 점(`..`)·63자 초과 라벨·하이픈 경계 위반을 차단하는 `isValidDnsTestHost`를 Go와 Android에 공통 적용했으며, `GET /api/link-quality`의 `timeoutMs` 엄격 정수 검증 및 `portHint` 64자 상한 절단을 추가했습니다.

## 24. v2.12.0 진단 이력·포트 라벨 영구 저장 API 보호 · CSV 수식 안전화 · 읽기 전용 다중 제조사 MIB 확장

- **신규 영구 저장 API 엄격 검증 (`diagnostics_history_api.go`, `port_labels_api.go`, `MobileEngineServer.java`)**:
  - `/api/diagnostics-history`(최대 200건, 2MB 본문 상한) 및 `/api/port-labels`(최대 2,048건, 2MB 본문 상한)는 엄격 JSON 디코딩, 제어 문자(`\x00–\x1f`, `\x7f`) 제거/거부, 수치 클램핑 및 임시 파일 원자적 교체를 적용합니다.
- **내보내기 및 읽기 전용 SNMP 무결성 (`services/portLabelStore.ts`, `services/fieldDiagnosticsService.ts`, `commercial/backend/snmp_l2.go`)**:
  - 포트 라벨 CSV 내보내기 시 수식 트리거 문자(`=`, `+`, `-`, `@`, `\t`, `\r`) 앞에 작은따옴표를 붙여 스프레드시트 수식 실행 위험을 완화하며, HTML 성적서에 포함되는 모든 라벨 값은 `escapeHtml` 처리합니다.
  - 신규 `EtherLike-MIB`, `JUNIPER-DOM-MIB`, `HUAWEI-ENTITY-EXTENT-MIB` 조회는 모두 **읽기 전용(SNMP GET/WALK)** 으로만 동작합니다.

## 25. v2.12.1 진단 이력·포트 라벨 검증 강화 · CSV 공백 우회 차단 · 스케줄러/UI 안정화 (Deep Audit 23차)

- **진단 이력 API 수치·식별자·크기 검증 통일 (`diagnostics_history_api.go`, `MobileEngineServer.java`)**:
  - `clampFloat`에 `NaN`/`Inf` 방어를 추가하고, Go·Android 양쪽에서 `POST` ID 64자 초과 거부(`400`), 2100년 초과 타임스탬프 보정, Android 2MB 본문 상한(`413`)을 일치시켰습니다.
- **CSV 수식 방어 강화 (`services/portLabelStore.ts`)**:
  - 선행 공백 뒤 수식 트리거 문자(`=`, `+`, `-`, `@`)까지 작은따옴표로 무해화하도록 정규식을 보강했습니다.
- **`npm audit --omit=dev` 점검 결과**:
  - 신규 런타임 의존성 추가 없음. 기존 `exceljs` 하위 레거시 ZIP 의존성 권고 9건(low 1 / moderate 6 / high 2 / critical 0) 변동 없음을 확인했습니다.

## 26. v2.13.0 SNMPv3 SHA256/AES256 · RAM 프로파일 볼트 · 영구 이력 API 무결성 & CSV 수식 방어

- **SNMPv3 암호화 확장 & RAM 전용 프로파일 볼트 (`commercial/backend/snmp_protocol.go`, `commercial/backend/snmp_l2.go`, `edition_commercial.go`)**:
  - RFC 7860 기반 SHA256 24바이트 HMAC 인증과 AES256 32바이트 CFB-128 암호화를 구현하고, 커뮤니티 문자열·v3 인증/암호 키 등 비밀 정보는 메모리(`RAM`) 볼트(`/api/snmp/profiles`)에만 유지하며 응답 DTO에 절대 노출하지 않습니다.
  - Community 에디션 바이너리에서는 `/api/snmp/profiles` 요청에 일관되게 `403 Forbidden`을 반환합니다.
- **영구 텔레메트리 이력 API 입력 검증 & CSV 안전화 (`snmp_history_api.go`, `services/snmpHistoryStore.ts`, `commercial/frontend/components/HubDevicePanel.tsx`)**:
  - `/api/snmp/history`는 비비밀 텔레메트리 요약만 저장하며, 엄격한 단일 JSON 객체 파싱(후행 토큰 `400` 거부), 제어 문자 제거, `NaN`/`Inf`/타임스탬프 클램핑, 2MB 본문 상한(`413`), 최대 500건 보존 및 임시 파일 원자적 교체를 적용합니다.
  - 경보/스냅샷 CSV 내보내기 시 선행 공백 뒤 수식 트리거 문자(`=`, `+`, `-`, `@`, `\t`, `\r`)까지 작은따옴표(`'`)로 무해화합니다.

## 27. v2.14.0 링크 플랩·MAC 이동 경보 CSV 무해화 · 보고서 수식 방어 · 패치 라벨 동기화 검증

- **신규 이상 징후·보고서 내보내기 수식 차단 (`services/snmpTrafficMonitor.ts`, `commercial/frontend/services/reportCenterService.ts`)**:
  - `buildLinkFlapCsv`, `buildMacMoveCsv` 및 확장된 `PoE_CRC_Health` / `Period_Compare` Excel XML(`.xls`)·ExcelJS(`.xlsx`) 시트의 모든 사용자/장비 유래 텍스트 셀(스위치명, 포트 별칭, 패치 라벨, VLAN 태그 목록)에 `sanitizeCsvField` 및 `neutralizeExcelFormula`를 일관 적용했습니다.
  - `ignoredErrors` 범위를 신규 시트(`sheetIndex + 1`, `sheetIndex + 2`)까지 확장해 숫자/텍스트 혼용 셀을 안전하게 표시합니다.
- **패치 라벨 클라이언트 동기화 및 경계 보호 (`services/portLabelStore.ts`)**:
  - 양방향 실시간 동기화 이벤트(`grid:port-labels-updated`)는 정제된 `PortLabelMap`(`sanitizePortLabelMap` 제어 문자 제거·필드 길이 상한·최대 2,048건)만 전파하며, 백엔드 저장은 기존 `/api/port-labels` 검증 계약을 그대로 재사용합니다.
- **빌드 분리 & 회귀 검증**:
  - `vite.config.ts` 벤더 청크 분리에 신규 외부 의존성 추가가 없으며, Go(Community/Commercial)·TS 136건 테스트 전량 통과를 확인했습니다.

## 28. v2.15.0 비파괴 격리감시 태그 · 자동 스냅샷 경계 보호 · 취약포트 재점검 게이트 & 동적 분할 검증

- **비파괴 소프트웨어 격리감시 (`services/incidentResponseService.ts`)**:
  - 호스트/포트 `격리감시` 태그(`grid_quarantine_tags_v1`)는 UI 및 보안 점수 가중치에만 반영되는 소프트웨어 감시 표시로, 실제 스위치에 `SNMP SET` 등 상태 변경 패킷을 전송하지 않습니다.
  - 저장소 로드·이벤트 동기화 시 `sanitizeQuarantineMap`을 통해 키/필드 형식을 정제하며, 쓰로틀링된 자동 스냅샷(`shouldAutoCaptureIncidentSnapshot`)은 비비밀 텔레메트리 요약(`[INCIDENT: ...]`)만 기록합니다.
- **권한 게이트 기반 취약포트 재점검 & 동적 청크 분할 (`App.tsx`, `services/securityScoreService.ts`, `commercial/frontend/index.ts`)**:
  - 원클릭 고위험 포트(`21, 23, 445, 3389, 5900, 6379`) 재점검(`handleRecheckHighRiskPorts`)은 `featureGates.deepPortAudit` 및 기존 `runDeepPortAudit` 로컬 검증 경로를 그대로 재사용합니다.
  - `React.lazy` 코드 분할은 신규 외부 의존성 없이 수행되었으며, `Scenario US-9` 훅 순서 검증을 포함한 TS **140/140** 테스트, Go(Community/Commercial) 테스트, `tsc --noEmit` 및 상용 프로덕션 빌드 통과를 확인했습니다.

## 29. v2.16.0 격리감시 Go API 엄격 검증 · TTL 자동 만료 · SLA/리플레이 CSV·보고서 무해화

- **격리감시 영구 저장 API (`/api/quarantine-tags`, `quarantine_tags_api.go`)**:
  - 비파괴 소프트웨어 감시 태그만 저장하며(`SNMP SET` 없음), `applyLocalCORS`, 단일 JSON 객체 엄격 파싱(`decodeStrictJSONBody`, 후행 토큰 `400`), 본문 `1MB` 상한, 최대 `1,024`건, 키 제어 문자 차단, 필드 길이 및 타임스탬프(`2100-01-01` 상한) 검증, 원자적 임시 파일 교체를 적용합니다.
  - 만료된 태그(`expiresAtMs > 0 && expiresAtMs <= nowMs`)는 `GET`/`POST` 및 클라이언트 30초 정리 타이머에서 자동 제거됩니다.
- **CSV / Excel 내보내기 수식 방어 (`services/incidentResponseService.ts`, `services/slaAnalyticsService.ts`, `services/topologyTimelineReplay.ts`, `commercial/frontend/services/reportCenterService.ts`)**:
  - 신규 `exportQuarantineTagsCsv`, `exportSlaReportCsv`, `exportReplayTimelineCsv` 및 보고서 센터 `Security_SLA` 시트의 모든 외부/사용자 유래 문자열에 선행 공백 포함 수식 무해화(`'`, `neutralizeExcelFormula`)를 적용했습니다.
  - `ignoredErrors` 범위에 `Security_SLA` 시트(`trafficSheetIndex + 3`)를 추가했습니다.

## 30. v2.17.0 정기 PDF·XLSX 아카이브 경계 · SVG 애니메이션 모션 안전성 · 상용 프론트엔드 전수 감사 (Deep Audit 24차)

- **정기 PDF + Excel 자동 아카이브 경계 보호 (`services/reportGenerator.ts`, `App.tsx`, `commercial/frontend/services/schedulerService.ts`)**:
  - `exportDatasetToPDF`의 `captureArrayBuffer` / `skipSave` 경로로 생성된 정기 PDF 바이너리는 `localStorage` 용량 고갈을 방지하기 위해 `2.5 MB` 상한을 적용하며, 상한 초과 또는 렌더링 예외 시에도 수식/HTML 이스케이프가 적용된 Markdown 폴백으로 아카이빙을 보존합니다.
  - 정기 스케줄 보고서 데이터셋은 기존 보고서 센터와 동일한 `BuildDatasetInput` 계약 및 수식 무해화 파이프라인을 통과하며, `ScheduleModal` 오픈 시 이전 폼 상태·오류를 초기화해 의도치 않은 자동 다운로드/범위 설정 잔류를 차단합니다.
- **토폴로지 VLAN 필터 및 SVG 모션 안전성 (`components/TopologyMapView.tsx`, `services/snmpTrafficMonitor.ts`, `index.css`)**:
  - VLAN 필터링(`computeTopologyVlanFilterSubset`)은 읽기 전용 `vlanId`·`voiceVlanId`·`taggedVlanIds` 기반으로 동작하며 게이트웨이·상위 업링크 체인을 보존해 고립 노드/오판독을 방지합니다. SVG 펄스/발광 애니메이션은 `prefers-reduced-motion` 미디어 쿼리를 실시간 준수합니다.
- **상용 프론트엔드 엄격 TypeScript 감사 & 전수 검증**:
  - 기본 `tsconfig.json`에서 제외되던 `commercial/frontend/**`를 별도 엄격 검사하여 `ReportCenterModal.tsx`의 `AutoExportFormat` 미임포트(`TS2552`) 및 `reportBasicService.ts` 인터페이스 패리티 오류를 해소했습니다. TS **148/148**, Go(Community/Commercial), Community/Commercial Vite 빌드 전량 통과.

## 31. v2.17.1 라이선스 해제 무결성 · 알림 권한 · SNMP 삭제/폴백 격리 · 6대 저장소 Tombstone 동기화 하드닝 (Deep Audit 25차)

- **라이선스 해제·배치 큐·SNMP 삭제 무결성 (`licenseManager.ts`, `batchQueueService.ts`, `snmpService.ts`, `SnmpSwitchConfigModal.tsx`, `BatchQueueDrawer.tsx`)**:
  - `deactivateLicenseViaBackend`는 백엔드 확인 전 로컬 라이선스 캐시를 선제 삭제하지 않고 실패 시 가짜 무료 라이선스를 반환하지 않습니다. `cancelBatchJob`·`deleteSnmpVaultCredential`·`deleteSnmpProfile` 실패 시 예외를 전파해 UI가 비동기 실패를 성공으로 오인하지 않도록 차단했으며, `SnmpSwitchConfigModal` 닫힘/행 삭제 시 스위치별 `fallbackRawByIdx` 비밀/보조 상태 누수를 방지합니다.
- **알림 권한 · 오류 경계 · 클립보드/리소스 수명주기 안전성 (`HubDevicePanel.tsx`, `ErrorBoundary.tsx`, `EngineConnectModal.tsx`, `DeviceTimelineTab.tsx`, `TopologyMapView.tsx`)**:
  - 데스크톱 알림 활성화 전 `Notification.requestPermission()`을 강제 검증하고, `ErrorBoundary` 다국어 키 오타(`grid_lang` → `grid_app_lang`), `EngineConnectModal` 미정리 `setTimeout`, `HeaderScanDurationHistory` Blob URL 즉시 해제 및 클립보드 실패 묵음 처리를 일괄 교정했습니다.
- **6대 클라이언트 저장소 Tombstone 동기화 및 중첩 POST 경합 차단 (`deviceAliasManager.ts`, `deviceCategoryOverrideStore.ts`, `portLabelStore.ts`, `fieldDiagnosticsHistoryStore.ts`, `incidentResponseService.ts`, `snmpHistoryStore.ts`)**:
  - 오프라인 삭제/초기화 시 재동기화 부활을 방지하는 Tombstone 기록·재전송과 함께, 중첩 `POST` 완료 시 후속 삭제 Tombstone을 덮어쓰던 경합(`sentKeys` + `deletedAtSend`) 및 진단 이력 재전송 `DELETE` 후 로컬 재삽입 결함을 교정하고 `tests/syncTombstonesAndAuditFixes.test.ts` 회귀 테스트로 고정했습니다. TS **163/163**, Go(Community/Commercial), Community/Commercial Vite 빌드 전량 통과.

## 32. v2.20.0 사용자 분류 규칙 입력 정제 · Android Deep-Probe SSRF 방어 & OID 하위 트리 오분류 차단 (Deep Audit 27차)

- **사용자 분류 규칙 저장소·가져오기 입력 정제 (`services/classificationRulesStore.ts`, `components/ClassificationRulesModal.tsx`)**:
  - `localStorage` 복원 및 외부 JSON 가져오기(`importClassificationRulesJson`) 시 허용 필드 11종·연산자 3종·구체 카테고리 ID 화이트리스트 검증과 제어 문자(`\x00–\x1f`, `\x7f`) 제거, 규칙·문자열 길이 상한(`max 200 rules` / `256 KiB` JSON) 및 비-객체/프로토타입 키 차단으로 변조 페이로드 유입을 방지합니다.
  - 사용자 규칙·OUI·지문 평가 결과를 내보내는 `reportBasicService.ts` 및 `reportCenterService.ts`의 모든 신규 텔레메트리 필드는 기존 `sanitizeCsvCell`·`neutralizeExcelFormula`·`escapeHtml` 파이프라인을 그대로 통과합니다.
- **Android `/api/device/deep-probe` SSRF 경계 & Go 파서 경계 안전성 (`MobileEngineServer.java`, `name_resolver.go`, `services/ouiClassifier.ts`)**:
  - Android 내장 HTTP 서버의 `/api/device/deep-probe` 핸들러는 사설/로컬망 허용 목록(`isAllowedBeaconTarget` — `169.254.169.254` 메타데이터 및 공인 IP 제외)과 엄격 4옥텟 IPv4 검증을 통과한 대상에만 TCP/HTTP/TLS/SSH 배너 조회를 허용하며, 응답 배너·헤더·타이틀을 길이 상한 및 오류 타이틀 필터로 정제합니다.
  - `name_resolver.go`의 ONVIF WSD 분할 슬라이스 경계 결함, SSL 발급자 CA 오판독 및 `host-r404` 정규식 오탐을 수정하고 `tests/productCatalogAndRulesUnit.test.ts` 2단계 단위 테스트(총 35개 TS 스위트)로 검증했습니다.

## 33. v2.20.1 자아성찰 전수 감사 · 오인 유발 UI 표기 수정 · Dead Electron IPC 제거 & Vitest 회귀 테스트 (Deep Audit 28차)

- **비차단 감시 로그 UI 오인 표기 교정 (`commercial/frontend/components/IntruderLogModal.tsx`)**:
  - `intruderLogService.ts` CSV 내보내기(`'감시/메모'`)와 상충하던 `IntruderLogModal.tsx` 탭/배지/버튼 표기(`'차단'` / `'차단 조치'` / `'Mark as blocked'`)를 **`'감시/메모'`**(`'실제 네트워크 차단 아님'` 안내 포함)로 전면 일치시켜 사용자 오판을 제거했습니다.
- **미사용 컴포넌트 & Electron Dead IPC 표면 축소 (`main.js`, `preload.js`, `components/TrayStatusIndicator.tsx`)**:
  - 참조 0건인 고아 컴포넌트(`TrayStatusIndicator.tsx`, 586줄)를 삭제하고, 제거된 분리 창(`DetachedTopologyWindow`)의 잔존 Electron IPC 핸들러(`open-topology-window`, `topology-sync-broadcast`) 및 preload 브리지(`openTopologyWindow`, `sendTopologySync`, `onTopologySync`)를 제거해 불필요한 IPC 공격 표면을 축소했습니다.
- **플랫폼 기능 플래그 SSOT & 자동 테스트 보강 (`services/platformCapabilities.ts`, `.github/workflows/build-and-release.yml`, `src/__tests__/`)**:
  - `resolvePlatformCapabilities()`로 Android/Desktop/Web 노출 경계를 일원화하고, Vitest + React Testing Library 단위 테스트 36건(`gridScanningEngine`, `deviceClassification`, `conflictDetector`, `IPCell`)과 기존 `node:test` 175건을 모두 통과시켰습니다.

---

© 2026 **Grid IP Scanner2 Security Team**. Confidential Security Audit Record (v2.20.1, Audited 2026-12-29).
