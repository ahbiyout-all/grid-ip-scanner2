# Grid IP Scanner2 파일 및 디렉토리 구조 명세서 (File Structure & Component Specifications)

본 문서는 **Grid IP Scanner2 (v2.11.0)** 프로젝트를 구성하는 모든 디렉토리와 파일의 역할, 세부 동작 원리, 상호 작용 관계 및 상용 빌드 프로세스에서의 사용처를 일목요연하게 정리한 공식 기술 구조 가이드입니다.

---

## 📂 1. 전체 디렉토리 요약 구조 (Directory Tree)

```text
Grid IP Scanner2 Root/
│
├── 📂 .github/                     # GitHub 자동화 및 워크플로우 폴더
│   └── 📂 workflows/
│       ├── build-and-release.yml   # GitHub Actions CI/CD (Windows .exe/인스톨러, Android APK, 모바일 PWA)
│       └── mobile-release.yml      # 모바일 전용 독립 릴리스 워크플로우
│
├── 📂 components/                  # React 개별 컴포넌트 폴더 (23종 공용 뷰·인스펙터·셀·컨트롤 + edition/community/ 4파일[3종 모달+index.ts])
│   ├── CidrBlockBar.tsx            # [v2.7.0] 가변 CIDR(/20~/30) 256호스트 /24 세그먼트 블록 전환 바
│   ├── DetachedTopologyWindow.tsx  # [v2.8.1] 데스크톱 전용 독립 토폴로지 맵 창(`?window=topology`) 루트 워크스페이스 · 세션 격리 동기화
│   ├── DeviceTableView.tsx         # [v2.7.0] 정렬·검색·일괄 체크박스 선택·L2 스위치/포트·인라인 별칭 편집 고밀도 테이블 뷰
│   ├── DeviceTimelineTab.tsx       # [v2.7.0] 장치 상세 인스펙터용 접속·포트 변동 시계열 타임라인 탭 및 CSV 내보내기
│   ├── EngineConnectModal.tsx      # 모바일·원격 브라우저용 로컬 Go 스캔 엔진 엔드포인트 연결/테스트 모달
│   ├── HelpUpdateModal.tsx         # 도움말, 버전 정보 및 업데이트 확인 통합 모달
│   ├── HubLocatorAndDistancePanel.tsx # [v2.11.0] 허브 논리적 거리 추정, 제조사별 TDR CLI 명령어 복사 및 현장 포트 LED 점멸 전송 패널
│   ├── IPCell.tsx                  # 16x16 그리드 개별 IP 상태, 지연시간(RTT) 히트맵 틴팅·수치 표기, Diff 뱃지, Proxy-ARP 및 일괄 선택 셀 컴포넌트
│   ├── InterfaceExplorerModal.tsx  # 전체 물리/가상/VPN 네트워크 어댑터 탐색 및 서브넷 원클릭 전환 모달
│   ├── MultiSubnetBar.tsx          # 온디맨드 다중 서브넷/VLAN 전환 바, 활성 VLAN Tag ID 인디케이터 & 순차 Batch Sweep 컨트롤
│   ├── NativeModulesModal.tsx      # 12대 C/C++ 네이티브 DLL 엔진 & 내장 패킷/L2 캡처 엔진(`Npcap`/`내장 PktMon`/관리자 승격) 진단 콘솔
│   ├── PreferencesTrayModal.tsx    # 환경설정, 자율 트레이 요약, 스케줄러 제어, DND/이벤트 알림 정책, 접이식 OS 도구 모달
│   ├── ProFeatureLockedModal.tsx   # PRO/Enterprise/에디션 기능 안내 모달
│   ├── QuickConnectModal.tsx       # Listening Ports 클릭 시 포트별 권장 프로토콜(아이콘/뱃지)·URI 복사·원격 실행 모달
│   ├── RttSparkline.tsx            # 기기별 실시간 RTT 지연 추이 SVG 미니 스파크라인 차트
│   ├── TextScaleControl.tsx        # [v2.7.0] 앱 전체 UI·그리드·테이블 85%~130%(5% 단위) 통합 글자 배율 컨트롤 & 마이그레이션 유틸리티
│   ├── TopologyInspectorPanel.tsx  # [v2.11.0] 선택 노드·링크용 우측 컨텍스트 인스펙터(거리 추정/TDR·LED 로케이터, 업링크 브레드크럼, 내장 캡처/30초 청취/관리자 승격, L2/L3 허브 요약·포트 매트릭스, 실제 L3 Traceroute)
│   ├── TopologyMapView.tsx         # [v2.11.0] 슬림 단일 행 툴바 + 즉시 검색/점프 + 장애·경고 경로 하이라이트 + 키보드 탐색 + 가상 허브 시뮬레이터 연동 3모드 토폴로지 맵
│   ├── TrayStatusIndicator.tsx     # 트레이 실시간 스캔 진척도 및 침입 경보 타임스탬프 보조 인디케이터
│   ├── UnmanagedHubModal.tsx       # [v2.11.0] 다중 신호 점수화 기반 비관리형 허브 탐색·LED 확인·중간 경로 배치 모달
│   ├── UpdateModal.tsx             # GitHub Releases 실시간 업데이트 센터 안내 및 다운로드 모달
│   └── VirtualHubSimulatorModal.tsx # [v2.11.0] 생성된 정면 패널 이미지 기반 가상 관리형/비관리형/산업용 스위칭 허브 & 6종 LED 점멸 시뮬레이터
│
├── 📂 services/                    # 비즈니스 로직 및 코어 엔진 서비스 폴더 (26종 공용 서비스 모듈)
│   ├── apiConfig.ts                # 백엔드 API 베이스 URL, 자동 엔진 탐지(`probeEngineInfo`) 및 `safeTimeout` 타임아웃 가드 유틸리티
│   ├── cidrUtils.ts                # [v2.7.0] 가변 CIDR(/20~/30) 파싱(4옥텟 엄격 검증), 256호스트 블록 분할, IPv4 수치 비교 유틸리티
│   ├── clipboard.ts                # Clipboard API + 레거시 Fallback 클립보드 복사 유틸리티
│   ├── conflictDetector.ts         # IP/MAC 충돌 탐지, Gateway Proxy-ARP 비알림 분리 및 Soft Trust 알고리즘
│   ├── deviceAliasManager.ts       # 사용자 장치 별칭 및 메모 관리
│   ├── deviceTelemetryUtils.ts     # 기기별 실시간 RTT 추이·포트 장애 진단 임계치 계산 유틸리티
│   ├── hubDistanceAndLocatorUtils.ts # [v2.11.0] 허브 논리적 거리 추정, 엄격 IPv4 검증(`isStrictIpv4Address`) 및 UDP LED 비콘 API 클라이언트
│   ├── localAttachmentService.ts   # [v2.10.3] 패시브 LLDP/LLDP-MED/CDP/EDP/FDP/MNDP · SNMP FDB · 비관리형 허브 · 다중 홉 업링크 체인(`uplinkChain`) 통합 내 접속 포트 추론 서비스
│   ├── multiSubnetManager.ts       # 다중 서브넷/VLAN 프로필, 대역별 독립 결과 캐시 & 교차 대역 KPI 집계 서비스
│   ├── nativeModulesService.ts     # 네이티브 DLL 진단, 토폴로지 맵/가드, 패킷 텔레메트리, 서브넷 탐색 및 트레이 API 클라이언트
│   ├── ouiClassifier.ts            # OUI + 포트/mDNS/UPnP 다중 신호 시맨틱 분류 및 LAA 랜덤 MAC 역추적
│   ├── remoteActionService.ts      # 원격 진단 및 제어 액션 서비스 (IPv4/포트 엄격 검증 · 501 폴백 분리 & 안전 SSH 호출)
│   ├── reportBasicService.ts       # [v2.8.0] Free 티어용 16×16 Excel Grid(`.xls`) 및 표준 보고서 생성 유틸리티
│   ├── reportGenerator.ts          # A4 최적화 스마트 페이지네이션 PDF/HTML(칩셋 OUI & 실제 제조사 분리) 엔진
│   ├── scanSessionPersistence.ts   # [v2.10.5] 트레이 최소화/창 복원용 스캔 결과·필터·서브넷 세션 저장 및 58 KiB Beacon 컴팩션 직렬화 서비스
│   ├── switchVendorCatalog.ts      # [v2.11.0] 검증된 글로벌 스위치 제조사·IANA PEN DB(약 50종, EFM `12874` 교정, 최장 별칭 우선 매칭, TDR CLI 템플릿)
│   ├── timelineService.ts          # [v2.7.0] 단말별 접속·포트 변동 타임라인 조회/요약/정리/CSV 내보내기 서비스
│   ├── topologyGraphBuilder.ts     # [v2.9.0] 다단계 L2/L3 토폴로지 빌더(LLDP 스위치 체인·SNMP FDB 물리 포트·하이퍼바이저↔VM·L3 홉·비순환 BFS·보안 상관 병합·실제 Traceroute 홉 오버레이 병합)
│   ├── topologyLayoutEngine.ts     # [v2.9.0] Reingold-Tilford 서브트리 계층형/그룹형/방사형 레이아웃, 16+자식 축약·경로 추적, RTT 히트맵, Traceroute 홉 스타일 포함 독립 SVG·2x PNG·미니맵 PNG 내보내기
│   ├── topologyLayoutStore.ts      # [v2.9.0] `subnet:vlan:layoutMode` 스코프별 수동 드래그 배치 및 허브 접기/펼치기 `localStorage` 영구 저장소 (최대 40개 스코프 LRU)
│   ├── topologySearchAndFaultUtils.ts # 토폴로지 즉시 검색/점프, 장애·경고 경로 하이라이트 및 키보드 이동 계산 유틸리티
│   ├── topologyTracerouteService.ts# [v2.9.0] 실제 L3 Traceroute(`/api/topology-traceroute`) 및 실시간 경유 홉 RTT 재진단(`/api/topology-hop-probe`) API 클라이언트 (`AbortController` 지원)
│   ├── topologyWindowSync.ts       # [v2.9.0] 데스크톱 독립 토폴로지 창 판별, 경량 결과 컴팩션, 세션 격리 · 다중 선택/Traceroute/레이아웃 양방향 동기화 브리지
│   ├── unmanagedHubDiscovery.ts    # [v2.11.0] SNMP FDB/패시브 L2/ARP 공유 MAC/스위치 장비/RTT 군집 다중 신호 점수화 비관리형 허브 탐색기
│   ├── updateChecker.ts            # GitHub Releases API 조회 및 버전 비교 실시간 업데이트 체커 (v2.11.0)
│   └── virtualHubCatalog.ts        # [v2.11.0] 가상 관리형/비관리형/산업용 스위치 데이터 모델, 포트 오버레이 좌표 및 Go 동기화 LED 점멸 파형 엔진
│
├── 📂 native_dll/                  # 순수 C99 / C++17 12대 네이티브 가속 DLL 엔진 소스
│   ├── grid_topology_guard.c/.h    # 순수 창작 O(N) 서브넷 토폴로지 해시 & Proxy-ARP/LAA 분리 (v2.6.1)
│   ├── grid_probe_engine.c/.h      # 벡터화 비동기 ICMP 배치 스위프 (`Probe_SweepCidrAsyncBatch`, v2.6.0)
│   ├── grid_port_iocp.c/.h         # Win32 IOCP+ConnectEx 다중 호스트 포트 스위프 (`PortScan_IocpMultiHostSweep`)
│   ├── grid_discovery.c/.h         # 네이티브 SSDP / mDNS 라벨 파싱 & 다중 프로토콜 탐색 엔진
│   ├── grid_oui_trie.c/.h          # Bitwise OUI CIDR(/24, /28, /36) 고속 트라이 탐색 엔진
│   ├── grid_banner_grabber.c/.h    # 비파괴 다중 recv HTTP/서비스 배너 추출 엔진
│   ├── grid_pcap_analyzer.c/.h     # Npcap + `Pcap_InspectPacketProfileJson` 패킷 텔레메트리·OS TTL·Live ARP 검증 (`v2.6.2`)
│   ├── grid_fingerprint_engine.c/.h# AI 휴리스틱 기기 지문 분석 & 리스크 점수 산출 엔진
│   ├── grid_net_driver.c/.h/.go    # 코어 네이티브 소켓 드라이버 및 Go FFI 바인딩
│   ├── grid_vault_driver.c/.h/.go  # `GVAULT11` PBKDF2-HMAC-SHA256 스택 고속 경로 보안 볼트 C 드라이버
│   ├── oui_validator.cpp/.h        # Wireshark/IEEE `manuf` 무결성 & CIDR 충돌 검증기
│   ├── secure_vault.cpp/.h         # C++17 AES-256-GCM 네이티브 암호화 엔진 (`v2.6.0`)
│   └── build_all_dlls.bat          # MSYS2 GCC 16.1.0 정적 링크(`-static-libgcc -static-libstdc++`) 전수 빌드 스크립트
│
├── 📂 docs/                        # 시스템 및 프로그램 공식 기술 문서 허브 (2026-12-16 v2.10.9 최신화)
│   ├── README.md                   # 문서 저장소 총괄 가이드 및 색인 목차
│   ├── GOOGLE_BLOGGER_POST.md      # 구글 블로거 포스팅 가이드 ([작성 모드 (서식 있는 텍스트)])
│   ├── GOOGLE_BLOGGER_POST.html    # 구글 블로거 포스팅 가이드 ([HTML 편집 모드] 전용 소스)
│   ├── GITHUB_GUIDE.md             # 깃허브 연동, .gitignore 규칙 및 CI/CD 자동 배포 가이드
│   ├── GRID_TOPOLOGY_GUARD_DLL_SPEC.md # 순수 창작 DLL 명세 및 12대 DLL 감사·하드닝 보고서
│   ├── SCHEDULED_SCAN_SPEC.md      # 정기 자동 스캔 스케줄러, 일시정지 및 트레이 연동 명세서
│   ├── SNAPSHOT_DIFF_SPEC.md       # 딥 스냅샷 비교 엔진 v2 및 1:1 대조 스튜디오 명세서
│   ├── MOBILE_GITHUB_GUIDE.md      # 모바일 APK 및 PWA 단일 리포지토리 배포 가이드
│   ├── WorkLog.md                  # 개발 및 기능 구현 공식 작업 일지
│   ├── VERSIONING_POLICY.md        # SemVer 3단계 버전 관리 규정 및 SSOT 12대 타깃 동기화 지침
│   ├── PATCH_NOTE.md               # 기능 추가 및 패치 이력 (2026-12-16 v2.10.9 최신화)
│   ├── GRID_IP_SCANNER_2.md        # 서비스 개요 및 제품 설명서 백서
│   ├── SECURITY_REPORT.md          # 보안 점검 및 암호화 검증 보고서 (v2.10.9 반영)
│   ├── FILE_STRUCTURE_GUIDE.md     # [본 문서] 파일 구조 및 디렉토리 상세 명세서
│   └── LICENSE.md                  # 프로그램 이중 라이선스 및 준수 명세 계약서
│
├── 📂 installer/                   # Windows 정식 인스톨러 패키징 툴체인
│   ├── Grid_IP_Scanner2_Dedicated_Setup.iss # Inno Setup 6 인스톨러 (12대 DLL 분리 배치, 선택적 Npcap OEM 슬롯, 포그라운드 무클릭 자동 제거)
│   ├── build-installer.js          # 버전 자동 동기화 및 인스톨러 빌드 오케스트레이터
│   └── setup_builder.go            # 스탠드얼론 Go 자체 압축해제 설치 빌더(Zip-Slip 격리·System32 절대경로·CreateTemp 적용)
│
├── 📂 public/                      # 브라우저 정적 에셋 폴더
│   ├── favicon.ico / icon.ico      # 멀티레이어 고해상도 아이콘 (16~256px)
│   ├── logo.png                    # 풀 블리드(Full-Bleed) 공식 대표 로고 이미지
│   └── manifest.json               # PWA 모바일 웹 매니페스트
│
├── 📂 src/assets/images/           # [v2.11.0] 생성된 가상 스위칭 허브 전면 패널 스튜디오 이미지(`managed_switch_24p_*.jpg`, `unmanaged_hub_8p_*.jpg`, `industrial_switch_8p_*.jpg`)
├── 📝 App.tsx / index.css / index.html / types.ts / vite-env.d.ts # React 19 + Tailwind v4 코어 (통합 배율 85%~130%, `?window=topology` 독립 창 분기, Vite 에셋 타입 선언)
├── ⚡ main.js / preload.js         # Electron 데스크톱 메인 프로세스(`isTrustedIpcSender` IPC 프레임 검증, 셸리스 `execFile` OS 유틸리티, 독립 창 샌드박스)
├── 🐹 main.go / engine.go / name_resolver.go / edition_types.go / edition_community.go / edition_commercial.go # Go 병렬 백엔드, 검증된 IANA PEN 맵 & 능동 UDP 161 SNMP 스위치 발굴, 로컬 오리진 가드, 엄격 JSON 검증
├── 🐹 hub_port_locator.go / unmanaged_hub_discovery.go # [v2.11.0] 사설 IPv4 전용 포트 LED 점멸 비콘 API(`/api/hub/port-beacon`, `/stop`, 동시 4개 제한) & 네이티브 비관리형 허브 탐색기
├── 🐹 l2_lldp_listener.go / l2_lldp_capture_*.go / pktmon_windows.go / pktmon_parser.go # Free 패시브 LLDP/LLDP-MED/CDP/EDP/FDP & 무드라이버 MikroTik MNDP(UDP 5678), Windows 내장 서명 `PktMon` 커널 L2 캡처·Win32 `IcmpSendEcho` 무드라이버 텔레메트리 폴백, 120s TTL L2 링 버퍼 캐시 & 30초 집중 청취(`/api/l2-neighbors/probe`)
├── 🐹 topology_traceroute.go       # [v2.9.0] 크로스플랫폼 L3 Traceroute 실행/파싱, 엄격 JSON 입력 검증 및 실시간 홉 도달성 프로브 API (`/api/topology-traceroute`, `/api/topology-hop-probe`)
├── 🐹 cidr_engine.go               # [v2.7.0] 가변 CIDR(/20~/30) 파싱·청킹 스캔 플래너
├── 🐹 timeline_store.go            # [v2.7.0] JSONL/JSON 기반 단말 접속·포트 변동 시계열 타임라인 DB (호스트명/제조사 변경 요약 분리)
├── 🐹 tray_engine.go               # Go 자율 백그라운드 트레이 엔진(10초 단일 타임아웃 스윕, 이벤트 쿨다운/DND, 스케줄러, `/api/ui-session` UTF-8 룬 안전 절단·깊은 복사 세션 브리지, 엄격 JSON 검증 HTTP API)
├── 🐹 native_modules_bridge.go / native_modules_bridge_other.go / pktinspect_other.go # 경로 고정 `LoadLibraryExW` C-DLL 브리지, 캡처 백엔드 진단(`activeCaptureBackend`/`isAdmin`/`pktmonAvailable`) & 무드라이버 ICMP/TCP 패킷 검사 폴백
├── 🐹 utils_windows.go / utils_other.go # Win32 ARGB 배지 HICON, SCM 서비스(`--service`), 풍선 알림, Close-to-Tray, 5단계 런처(450ms 프로필 락 재시도), `EnumWindows` 토폴로지 창 포커스 복원, 외장 드라이브 안전 콘솔 실행기(`CreateProcessW`)
├── 📱 android/.../MobileEngineServer.java # Android 내장 HTTP/SSE 로컬 엔진 (UTF-8 바이트 기반 본문 프레이밍·조기 EOF/400/413 가드, 동적 오리진/`Sec-Fetch-Site` 및 `[::1]` 검증, DNS 비의존 `isValidIPv4` 검사, 정규 별칭 JSON)
├── 🧪 tests/*.test.ts & hub_port_locator_test.go / main_test.go / pktmon_parser_test.go / name_resolver_snmp_test.go / *_test.go # TS 단위 테스트 스위트(80+건, `hubDistanceAndVendor`, `virtualHubCatalog`, `topologySearchAndFaultUtils`, `unmanagedHubDiscovery` 등) & Go 백엔드 테스트 스위트
├── 📝 master_oui.txt               # 9만여 건의 가공된 IEEE/Wireshark OUI 로컬 정적 데이터베이스
├── 🛠️ build-win.js / scripts/      # SSOT 12타깃 동기화(`sync-version.js --check`), 패키징(`package-portable.js`, `package-mobile.js`, `package-android.js`), 배포(`build-distribution.js`), 업데이터(`auto-update.bat`) & 12-DLL 빌드
└── ⚙️ package.json / go.mod / winres.json # 의존성 및 v2.11.0 메타데이터
```

---

## 🛠️ 2. 개별 파일 상세 명세 및 동작 원리

### 💻 2-1. 프론트엔드 계층 (Frontend Layer)

#### 📝 `App.tsx` & 모달·뷰 분리 구조 (`components/*.tsx`)
* **역할**: 프론트엔드의 4대 메인 뷰(`grid` / `table` / `topology` / `diff`), 테마 선택(Dark/Gray/White/Beige) 관리, 실시간 헤더 활성 장치 카운터(`header-active-count` / `mobile-header-active-count`), 그리드 지연시간(RTT) 히트맵 모드(`gridHeatmapMode` + `gridHeatmapStats`), 모바일 카메라 노치 안전 여백(`--mobile-notch-offset`), 실시간 SSE 스트리밍 수신 및 버퍼링 제어, 세부 IP 프로필 사이드바·드로어, 다중 서브넷/VLAN 캐시 전환·순차 Batch Sweep 및 데스크톱 독립 토폴로지 새 창·Go/Electron 트레이 양방향 상태 동기화를 전담합니다.
* **컴포넌트 분리**: 다단계 L2/L3 토폴로지 워크스페이스 및 데스크톱 전용 독립 새 창(`TopologyMapView.tsx` + `TopologyInspectorPanel.tsx` + `DetachedTopologyWindow.tsx` + `services/topologyGraphBuilder.ts` + `services/topologyLayoutEngine.ts` + `services/topologyLayoutStore.ts` + `services/topologyTracerouteService.ts` + `services/topologyWindowSync.ts`), 다중 서브넷 바·통합 대시보드(`MultiSubnetBar.tsx`, `MultiSubnetModal.tsx`), 포트 빠른 연결 모달(`QuickConnectModal.tsx`), 모바일 엔진 연결 모달(`EngineConnectModal.tsx`), 통합 보고서 센터(`ReportCenterModal.tsx`), 환경설정·트레이(`PreferencesTrayModal.tsx`), 도움말/업데이트(`HelpUpdateModal.tsx`), 어댑터 탐색기(`InterfaceExplorerModal.tsx`), 라이선스(`LicenseModal.tsx`), PRO 잠금 안내(`ProFeatureLockedModal.tsx`)를 독립 컴포넌트로 분리했습니다.

#### 📝 `components/PreferencesTrayModal.tsx` & `tray_engine.go` & `utils_windows.go`
* **역할**: Windows 네이티브 트레이(`Shell_NotifyIconW`)·SCM 서비스(`GridIPScannerService`)·Electron 트레이·웹 UI 간의 양방향 제어 허브입니다.
* **주요 동작**:
  - **동적 배지 아이콘 & 요약 메뉴**: `standby`/`watching`/`scanning`/`alert` 상태에 따른 32×32 ARGB 동적 배지 `HICON` 생성 및 실시간 상태 요약.
  - **자율 감시 & 조용한 시작(`--tray`)**: UI 창 종료 또는 `--tray` 부팅 시 Go 엔진이 10초 주기로 자율 스윕·만기 스케줄을 수행.
  - **Windows SCM 서비스(`--service`)**: `advapi32.dll` Service Control Dispatcher를 통해 Session 0 서비스 상태(`running`/`stopped`/`not_installed`) 정확 제어.
  - **고도화 알림 정책**: 신규 침입·IP 충돌·대량 오프라인 급감 이벤트 필터링, 쿨다운 중복 억제, 상시/30분 일시 해제/야간 예약 방해금지(DND), 접이식 Windows 레거시 도구(`flushdns`, `ncpa.cpl`, `firewall`) 제공.

#### 📝 `components/ReportCenterModal.tsx`, `services/reportCenterService.ts`, `services/reportGenerator.ts`
* **역할**: **Free 티어 16×16 Excel Grid(`.xls`)·CSV·JSON·Markdown**과 **Pro+ 전체 보고서 5시트 Excel 통합문서(`.xls`)·A4 PDF 보안 감사 보고서·인쇄/그리드 HTML** 및 스냅샷 비교 흐름을 통합한 전용 리포팅 센터입니다.
* **주요 동작**:
  - **티어별 Excel Grid XML(`.xls`) 생성**: Free 티어에서는 `Grid_16x16` 시트만 생성(`GridIPScanner2_Grid_*.xls`)하고, Pro+에서는 `1_Summary`, `2_Grid_16x16`, `3_Device_Inventory`, `4_Security_Audit`, 조건부 `5_Snapshot_Diff` 전체 보고서 시트를 포함한 풀 통합문서(`GridIPScanner2_FullReport_*.xls`)를 생성합니다.
  - **스마트 페이지네이션 (Zero Row-Chopping)**: 794px x 1123px (A4 1:1.4142 비율)의 `.a4-report-page` 독립 페이지 단위로 컨텐츠를 사전 분할하여 jsPDF에 1:1로 결합함으로써 페이지 경계면 테이블/텍스트 잘림을 원천 방지합니다.
  - **프린터 안전 여백 (11mm Margin) 및 자동 리포트 보관**: 좌우 40px(약 11mm) 안전 여백, `페이지 X / Y` 동적 푸터, 스케줄 연동 자동 보고서 보관 및 `@media print` 인쇄 지원.

#### 📝 `services/schedulerService.ts`
* **역할**: 정기 자동 네트워크 스캔 스케줄의 로컬 저장소 CRUD, 주기 환산, 백그라운드 5초 Ticker 검사 및 스냅샷/리포트 자동 저장을 전담하는 스케줄링 코어 서비스입니다.
* **주요 동작**:
  - `grid_ip_scanner_schedules_v1`, `grid_ip_scanner_schedule_history_v1`, `grid_scheduler_paused` 키를 통해 스케줄·이력·트레이 일시정지 상태를 영구 보관합니다.
  - 15분, 30분, 1시간, 2시간, 6시간, 12시간, 매일, 매주 및 사용자 정의 분 단위 주기를 지원하며 `tray_engine.go`의 `TrayScheduleSummary`와 동기화됩니다.
  - 실행 완료 시 `[Auto-Sched] 스케줄명 (HH:MM)` 스냅샷 자동 저장(최대 25개) 및 실행 이력 CSV 다운로드(`exportScheduleHistoryToCSV`)를 지원합니다.

#### 📝 `components/ScheduleModal.tsx`
* **역할**: 사용자가 정기 자동 스캔 일정을 등록, 수정, 삭제하고 최근 실행 기록을 조회할 수 있는 대화형 관리자 모달 컴포넌트입니다.
* **주요 특징**:
  - [스케줄 목록], [새 스케줄 등록/수정], [자동 실행 기록]의 직관적인 3개 탭 구성.
  - 현재 실행 대기 상태와 다음 실행까지 남은 시간 카운트다운을 실시간 렌더링.
  - 즉시 실행(Run Now) 및 연동된 스냅샷 Diff 바로가기 버튼 제공.

#### 📝 `services/diffEngine.ts`
* **역할**: 스캔 스냅샷의 저장/복원 및 두 시점(스냅샷 A vs 스냅샷 B 또는 실시간 스캔) 간의 심층 다각도 차분 분석을 수행하는 딥 비교 엔진입니다.
* **주요 동작**:
  - 4색 상태 판별: 신규 접속(+NEW), 오프라인(-OFF), 속성/보안 변동(!CHG), 정상 유지(=SAME).
  - 미할당 빈 IP 슬롯(245개)을 계산에서 분리하여 실제 온라인 장비만 정확히 계측.
  - MAC 주소 변조(동일 IP 충돌/ARP 스푸핑 의심) 및 11개 주요 취약 포트(21, 23, 445, 3389 등) 신규 개방 감지.
  - 핑 지연시간 편차 디커플링 및 MAC/호스트명 정규화로 오탐(False Positive) 원천 방지.

#### 📝 `components/SnapshotDiffModal.tsx`
* **역할**: 임의의 두 시점 간의 네트워크 변경점을 나란히 대조할 수 있는 1:1 Side-by-Side 대조 스튜디오 인터페이스입니다.
* **주요 특징**:
  - 소스 맞바꿈(Swap), 6대 KPI 요약 카드, 실시간 텍스트 검색 및 보안 경보 전용 필터 탭 제공.
  - 변동 장치의 과거 vs 현재 상태, MAC, 개방 포트 나란히 대조 및 CSV 내보내기/클립보드 요약 복사 지원.

#### 📝 `index.html`
* **역할**: 웹 및 데스크톱 앱의 기본 HTML 템플릿입니다.
* **주요 특징**:
  - `<html lang="ko" class="notranslate" translate="no">` 및 `<meta name="google" content="notranslate">` 메타 태그를 명시하여 Chromium/Edge 브라우저가 영문 페이지로 오인하고 번역 제안 팝업을 띄우는 현상을 원천 차단했습니다.

