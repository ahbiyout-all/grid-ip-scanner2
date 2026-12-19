# 🛡️ Grid IP Scanner2 - 보안 점검 보고서 (Security Audit Report)

> **보안 검증 대상**: Grid IP Scanner2 v2.11.0 (12-DLL Native Architecture + Built-in PktMon L2 Capture, Read-Only UDP 161 SNMP Discovery, Variable CIDR, RAM Vault & Hardened SNMP v3 USM HMAC-MD5/SHA + DES/AES-128, L2/L3 Hub Telemetry, Live Traceroute/Hop Probe, Detached Desktop Window & Open-Core Isolation)  
> **점검 항목**: PBKDF2+AES-256-GCM 암호화, Windows 내장 PktMon 필터·세션 자동 정리 및 관리자 승격 경계, 무사전대입 읽기전용 SNMP 탐색 및 RAM 전용 볼트·다운그레이드 차단·UDP 상한, Traceroute/Hop-Probe IPv4 검증 및 타임아웃 바운딩, Electron 셸리스 실행(`execFile`)·SSH 검증, 동시성(`-race`) 안전 큐, 안전 콘솔 실행(`CreateProcessW`), 데스크톱 독립 창 경계·내비게이션 제한, Strict HTTP/JSON/Query 입력 검증, Open-Core 빌드 격리, 의존성 보안 및 백신 오진 대응  
> **최종 판정**: ✅ PASS (보안 수준 최우수)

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
  - 12대 네이티브 DLL 로드 시 `LOAD_LIBRARY_SEARCH_APPLICATION_DIR` 경로 고정 및 `wpcap.dll`의 `LOAD_LIBRARY_SEARCH_SYSTEM32` 고정을 적용해 DLL 하이재킹(DLL Side-Loading) 공격을 원천 차단합니다.
- **JSON 입력 방어 · Loader Lock & 배치 경계 안전화**:
  - 네이티브 C JSON 브리지(`grid_topology_guard.c`, `grid_fingerprint_engine.c`)는 중첩 깊이·따옴표 인식 파서 및 음수 포트(`[-23]`) 방어 로직을 탑재했습니다.
  - Win32 DLL 진입점(`grid_pcap_analyzer.c`, `grid_port_iocp.c`, `grid_net_driver.c`)은 `DLL_PROCESS_DETACH` 시 `lpvReserved == NULL` 동적 언로드 조건에서만 `FreeLibrary`/`WSACleanup`/`DeleteCriticalSection`을 호출해 프로세스 종료 Loader Lock 교착을 차단하며, `grid_port_iocp.c`·`grid_probe_engine.c`는 다중 호스트 작업량(`ipCount` 상한), `qpcFreq` 0-나눗셈 방지 및 `CreateEventA` 할당 검증을 준수합니다.
- **Fallback 안전장치**:
  - DLL 로드 실패 또는 비-Windows 환경 발생 시 Go/WebAssembly 내장 `crypto` 및 순수 Go 토폴로지 모듈로 무중단 폴백하여 가용성을 보장합니다.

---

## 5. A4 최적화 PDF 보안 감사 보고서 무결성 (A4 Audit Report Engine)

- **100% 로컬 클라이언트 생성**:
  - 외부 렌더링 서버나 서드파티 클라우드를 경유하지 않고, `services/reportGenerator.ts` 내장 스마트 페이지네이션 엔진을 통해 브라우저/로컬 메모리 상에서만 PDF 바이너리를 직접 생성합니다.
- **A4 규격 정합성 및 기밀 등급 표기**:
  - 인쇄 시 행 잘림 없는 794x1123px A4 페이지 모델 적용 및 매 페이지 하단 `CONFIDENTIAL` 보안 등급과 동적 페이지 번호 동기화.

---

## 6. 백신 오진(False Positive) 방어 및 V3 대응

- **12대 네이티브 DLL 분리 설치 & 컴파일 경로 난독화 (`-trimpath`)**:
  - 정식 인스톨러(`Setup.exe`) 설치 시 12개 네이티브 DLL을 독립 바이너리로 분리 배치하고, `-trimpath` 및 정적 링크(`-static-libgcc -static-libstdc++`)를 적용해 휴리스틱 오탐 점수를 최소화했습니다.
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

## 9. v2.8.0 데스크톱 독립 토폴로지 창 보안·수명주기·동기화 무결성 (Deep Audit 9차)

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

## 21. v2.11.0 사설망 전용 포트 LED 점멸 비콘 안전 통제 · 동시성 상한 · 엄격 IPv4/JSON 검증 (Deep Audit 20차)

- **사설 LAN 전용 전송 격리 & 동시성 DoS 방어 (`hub_port_locator.go`)**:
  - `isSafeLocalBeaconIP`가 RFC1918 사설·루프백·링크로컬 IPv4만 허용하고 공인 IP·멀티캐스트·IPv6 주소를 서버 측에서 즉시 거부(`400 Bad Request`)합니다.
  - `maxActiveBeacons = 4` 전역 동시 전송 상한(`429 Too Many Requests`), 동일 IP 중복 실행 자동 취소, 48B 소형 페이로드, 5~30초 강제 클램핑, `normalizeBeaconPattern` 응답 정규화, `net.DialUDP` 오류 전파(`502 Bad Gateway`), `/api/hub/port-beacon/stop` 비정상 JSON 엄격 거부(`400`)를 적용했습니다.
- **클라이언트 측 엄격 IPv4 검증 & 비콘 누수 차단 (`hubDistanceAndLocatorUtils.ts`, `HubLocatorAndDistancePanel.tsx`, `VirtualHubSimulatorModal.tsx`)**:
  - `isStrictIpv4Address`로 4옥텟(`0..255`) 및 선행 0 오입력을 차단하고, 비활성 언마운트 시 불필요한 `stop` 요청 제거 및 가상 허브 시뮬레이터 닫기/언마운트 시 활성 백엔드 비콘 즉시 중단(`stopHubPortBeacon`)을 보장합니다.

---

© 2026 **Grid IP Scanner2 Security Team**. Confidential Security Audit Record (v2.11.0, Audited 2026-12-19).

