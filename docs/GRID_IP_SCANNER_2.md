# Grid IP Scanner2
## 📋 기술 설명서 및 개발 백서 (Technical Documentation & Architecture Whitepaper)

본 문서는 **Grid IP Scanner2 (v2.20.0)**의 시스템 아키텍처, **가변 CIDR(`/20`–`/30`, 최대 4,094 호스트) 확장 스캔 · `/24` 블록 분할 & 고밀도 테이블 뷰(`DeviceTableView`)**, **단말별 접속·포트 변동 이력 타임라인 DB(`timeline_store.go` / `DeviceTimelineTab`)**, **Npcap 비의존 Windows 내장 커널 패킷 캡처(`PktMon`) · 상시 L2 링 버퍼 캐시(120s) · 패시브 LLDP/LLDP-MED/CDP/EDP/FDP & MikroTik MNDP 내 PC 접속 포트 탐지(`pktmon_windows.go`·`pktmon_parser.go`·`l2_lldp_listener.go`·`localAttachmentService.ts`)**, **서브넷 스캔 중 능동 UDP 161 SNMP 스위치 자동 발굴(`name_resolver.go`) & Pro SNMP v1/v2c/v3 USM 글로벌 25+ 벤더(`sysObjectID`·ENTITY-MIB·Cisco Per-VLAN·IEEE 802.3ad LAG) L2/L3 허브·스위치·라우터 자동 수집(`snmp_protocol.go`·`snmp_l2.go` · 비관리형 더미 허브 복원 · `HubDevicePanel` & `TopologyHubSummarySection`)**, **다중 단말 일괄 WoL & 원격 제어 큐(`BatchQueueDrawer`)**, **앱 전체 UI·그리드·테이블 통합 글자 배율 조절(`85%~130%`, `TextScaleControl`)**, 16x16 시각화 그리드 맵, **다단계 계층·경로(L2/L3) 토폴로지 맵 · 실제 L3 Traceroute 경로/실시간 홉 진단 · 스코프별 영구 배치 저장 · 캔버스 다중 선택·일괄 제어 · 데스크톱 전용 독립 창(`DetachedTopologyWindow`, `topologyWindowSync.ts`) & 보안 교차 분석**, **외장 드라이브 안전 콘솔 실행(`CreateProcessW` + `System32`)**, **네이티브 패킷 정밀 텔레메트리(`grid_pcap_analyzer.dll` + 무드라이버 `IcmpSendEcho`/TCP 폴백)**, **다중 서브넷·VLAN 통합 대시보드(`MultiSubnetBar` / `MultiSubnetModal` / Batch Sweep)**, **Free 16×16 엑셀 그리드(.xlsx) & Pro 전체 보고서 엑셀 통합문서(.xlsx) + Quick Connect 빠른 연결 모달**, **OUI 시맨틱 다중 신호 기기 분류 & LAA 랜덤 MAC 역추적**, **게이트웨이/인프라 Proxy-ARP 비알림 분리**, **2대 핵심 C 네이티브 DLL(`grid_port_iocp.dll`, `grid_pcap_analyzer.dll`) + Go 내장 엔진(`pure_go_engines.go`)**, **Go 자율 트레이 엔진(`tray_engine.go`)·동적 4색 배지 `HICON`·Windows SCM 네이티브 서비스(`--service`)·조용한 부팅(`--tray`)·이벤트 기반 OS 알림 고도화**, **통합 보고서 센터 및 A4 PDF 보고서 엔진**, 정기 자동 네트워크 스캔 스케줄러, 딥 스냅샷 비교(Diff v2) 1:1 대조 스튜디오, Inno Setup 6 윈도우 인스톨러 툴체인 및 안드로이드 APK 배포 체계를 체계적으로 기술한 공식 제품 가이드입니다.

---

## 1. 프로젝트 개요 및 아키텍처

**Grid IP Scanner2**는 로컬 네트워크 대역(`/30`~`/20` 가변 CIDR 및 다중 서브넷/VLAN)의 모든 IP 주소를 실시간으로 고속 탐색하여 시각적 **16x16 그리드 맵**, **고밀도 테이블 뷰**, **다단계 L2/L3 인터랙티브 토폴로지 맵(실제 L3 경로 추적·영구 배치·데스크톱 독립 창 지원)**으로 한눈에 파악할 수 있도록 설계된 고성능 올인원 네트워크 엔지니어링 및 보안 감사 도구입니다.

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                  Grid IP Scanner2 System Flow (v2.20.0)                 │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
         ┌───────────────────────────┴───────────────────────────┐
         ▼                                                       ▼
┌─────────────────────────────────┐     ┌─────────────────────────────────┐
│  React 19 / Electron Frontend   │     │  Go + 2 Core C DLLs & Engines   │
│  - Grid / Table / Topology/Diff │◄────┤  - cidr_engine (/20~/30 Plan)   │
│  - CidrBlockBar & TimelineTab   │ SSE │  - timeline_store & snmp_l2(RAM)│
│  - SnmpSwitchModal & BatchQueue │     │  - batch_queue & /packet-inspect│
│  - TextScaleControl (85%~130%)  │────►│  - tray_engine.go & SCM Service │
│  - ReportCenter & QuickConnect  │ API │  - pure_go_engines.go (Built-in)│
│  - Ed25519 Offline Licensing    │     │  - grid_port_iocp / pcap_analyz │
└─────────────────────────────────┘     └─────────────────────────────────┘
```

* **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons를 사용하여 현대적인 반응형 UI를 제공합니다. 가변 CIDR `/24` 블록 전환 바(`CidrBlockBar.tsx`), 고밀도 테이블 뷰(`DeviceTableView.tsx`), 단말 이력 타임라인 탭(`DeviceTimelineTab.tsx`), SNMP L2 스위치 설정 모달(`SnmpSwitchConfigModal.tsx`), 다중 단말 일괄 제어 큐 드로어(`BatchQueueDrawer.tsx`), 빠른 연결 모달(`QuickConnectModal.tsx`), 모바일 엔진 연결 모달(`EngineConnectModal.tsx`), 통합 글자 배율 컨트롤(`TextScaleControl.tsx`), **사용자 분류 규칙 모달(`ClassificationRulesModal.tsx`, 11개 필드·4종 현장 프리셋 팩)**, **데스크톱 전용 독립 토폴로지 창 & 양방향 동기화 브리지(`DetachedTopologyWindow.tsx`, `topologyWindowSync.ts`)**, 다단계 L2/L3 인터랙티브 토폴로지 맵·컨텍스트 인스펙터 & 미니맵(`TopologyMapView.tsx`, `TopologyInspectorPanel.tsx`, `topologyGraphBuilder.ts`, `topologyLayoutEngine.ts`), 다중 서브넷/VLAN 바·통합 대시보드(`MultiSubnetBar.tsx`, `MultiSubnetModal.tsx`), **다중 프로토콜 제품 지문·Apple 모델 ID·SNMP OID 하위 트리 분류(`ouiClassifier.ts`, `appleModelCatalog.ts`, `productFingerprintCatalog.ts`, `classificationRulesStore.ts`)**, Proxy-ARP 비알림 분리 & 그리드 지연시간 히트맵(`conflictDetector.ts`, `IPCell.tsx`), 통합 보고서 센터(`ReportCenterModal.tsx`), 트레이/알림 정책 모달(`PreferencesTrayModal.tsx`), 5초 Ticker 스케줄러(`schedulerService.ts`), 1:1 대조 스튜디오(`SnapshotDiffModal.tsx`)가 모듈화되어 탑재되어 있습니다.
* **Backend, Autonomous Tray Engine & 2 Core Native C DLLs**: Go 가변 CIDR 계획/청킹 엔진(`cidr_engine.go`), 시계열 타임라인 저장소(`timeline_store.go`, `timeline_events.jsonl`), Pure-Go SNMP v1/v2c/v3 L2 매핑 + RAM 전용 볼트(`snmp_l2.go`), 일괄 원격 제어 비동기 큐(`batch_queue.go`), Go 내장 OUI/지문/토폴로지 가드 통합 엔진(`pure_go_engines.go`), 병렬 탐색·오픈 포트 Deep-Probe(HTTP 헤더/TLS/SSH/WSD/SMB)·패시브 ICMP TTL 추출·패킷 프로파일링(`/api/packet-inspect`)·다단계 토폴로지 그래프(`/api/topology-map`)·다중 NIC/VLAN 탐색(`/api/subnets/discover`)·외장 드라이브 안전 콘솔 실행기(`utils_windows.go`)·자율 트레이 엔진(`tray_engine.go`)과 경로 고정(`LOAD_LIBRARY_SEARCH_APPLICATION_DIR`) 2대 핵심 C 네이티브 DLL(`grid_port_iocp.dll`, `grid_pcap_analyzer.dll`), 그리고 Android 내장 엔진(`/api/device/deep-probe` 포함)이 결합해 대규모 대역 감사, L2 매핑, 무인 감시, 동적 배지 트레이, Windows SCM 서비스(`--service`), IOCP 포트 스캔 및 패킷 분석을 수행합니다.
* **Adaptive 5-Tier Launcher, Silent Boot (`--tray`) & Close-to-Tray**: 최신 Windows 11/10 Edge 앱 모드부터 `--tray` 무창 트레이 부팅, 창 닫기 후 Go 10초 자율 스윕 전환, 레거시 OS 대응 트레이 서브메뉴, 심각도별 Win32 풍선 알림(`NIIF_ERROR`/`WARNING`/`INFO`), 네이티브 비상 스캔 모드(`notepad.exe`)까지 5단계 자동 폴백을 지원합니다.
* **Dual Distribution (Portable & Installer & Mobile)**: 단일 무설치 포터블(`.exe`), 2대 핵심 DLL 분리 배치형 Inno Setup 6 정식 인스톨러(`Grid_IP_Scanner2_v2.20.0_Setup.exe`), 안드로이드 APK(`Grid_IP_Scanner2_v2.20.0.apk`) 및 PWA 패키지를 제공합니다.

---

## 2. 주요 핵심 기능

### 📌 1. 가변 CIDR (`/20`–`/30`), 고밀도 테이블 뷰 · 3계층 토폴로지 · 타임라인 DB · SNMP L2 · 일괄 큐
* **가변 CIDR 대역 확장 & 분할 블록 뷰 (`cidr_engine.go`, `services/cidrUtils.ts`, `components/CidrBlockBar.tsx`)**:
  - 기존 `/24` 고정을 넘어 `/30`~`/20`(최대 4,094 호스트) 가변 CIDR 입력을 정규화 및 `/24` 세그먼트 청크로 자동 계획·스캔하며, 상단 `CidrBlockBar`에서 `전체` 또는 `256` 호스트 블록별 탭(활성 대수 실시간 표시)을 즉시 전환합니다 (Free 최대 `/23` 510호스트, Pro `/22` 1,022호스트, Enterprise `/21`–`/20` 4,094호스트).
* **고밀도 정렬 테이블 뷰 (`components/DeviceTableView.tsx`)**:
  - `Grid` | `Table` | `Topology Map` | `Snapshot Diff` 4종 워크스페이스로 확장되어 IP·호스트명·제조사·RTT·스위치 포트·위험도 컬럼 정렬, 빠른 필터 및 일괄 선택 체크박스를 제공합니다.
* **단말별 접속·포트 변동 이력 타임라인 DB (`timeline_store.go`, `components/DeviceTimelineTab.tsx`)**:
  - 스캔 완료마다 `timeline_events.jsonl`에 `FIRST_SEEN`, `ONLINE`, `OFFLINE`, `IP_CHANGED`, `PORT_OPENED`, `PORT_CLOSED`, `VENDOR_OR_HOST_UPDATED`, `SWITCH_PORT_MOVED` 8종 시계열 이벤트를 기록하고 장치 프로필 `[이력 타임라인]` 탭 및 CSV 감사 내보내기를 지원합니다 (Free 24시간/50건, Pro 30일, Enterprise 무제한).
* **Npcap 비의존 Windows 내장 커널 패킷 캡처(`PktMon`) · 상시 L2 링 버퍼 캐시(120s) & 30초 집중 청취 (`pktmon_windows.go`, `pktmon_parser.go`, `l2_lldp_listener.go`, `services/localAttachmentService.ts`) — *Free 기본 제공***:
  - Windows `Npcap`(`wpcap.dll`)이 설치된 경우 Npcap 고속 경로를 우선 사용하며, Npcap 미설치 현장 Windows PC에서도 관리자 권한 실행 시 Microsoft 서명 내장 `PktMon` 커널 캡처(`etl2pcap` + `format --hex` 폴백, 종료·예외 시 `stop`/`filter remove` 자동 정리)가 **LLDP · LLDP-MED · CDP · EDP · FDP** 프레임을 수집합니다.
  - 30~60초 스위치 비콘 주기를 놓치지 않도록 120초 TTL 링 버퍼 캐시(`mergeL2NeighborsIntoRingCache`)·NIC 변경 감지 재수집·`30초 집중 청취` 및 원클릭 관리자 승격(`handleElevateAdmin`)과 무드라이버 `UDP 5678 MNDP` 리스너를 함께 제공합니다.
* **능동 UDP 161 SNMP 스위치 발굴 · Pro 자동 수집 & 비관리형(더미) 허브 복원 (`name_resolver.go`, `snmp_l2.go`, `components/SnmpSwitchConfigModal.tsx`, `HubDevicePanel.tsx`)**:
  - 서브넷 스캔 중 읽기 전용(`public` 및 세션 볼트 자격 증명, 사전 대입 없음) `UDP 161` 프로브(`probeSNMPHostFingerprint`)로 `sysObjectID`·`sysDescr`·`sysName`·SNMPv3 `auth_required` 지문을 수집해 ICMP 차단 L2 스위치를 생존 승격합니다.
  - Pro/Enterprise 세션에서는 스캔 직후 볼트 등록 또는 `public` 스위치를 자동 폴링(`autoSnmpDiscovery`)해 IANA 25+ 글로벌 벤더 분류, `ENTITY-MIB`, `IEEE 802.3ad LAG`, **Cisco Per-VLAN FDB(`@vlan`/`vlan-<id>`)**, `IF-MIB`·PoE·`BRIDGE`/`Q-BRIDGE`·`IP-MIB` 수집 및 동일 비-업링크 포트 다수 MAC 기반 **비관리형(더미) 허브(`unmanaged-hub::...`)** 트리를 자동 복원합니다 (Pro 최대 2대 / Enterprise 무제한).
* **다중 단말 일괄 WoL & 원격 제어 큐 (`batch_queue.go`, `components/BatchQueueDrawer.tsx`)**:
  - 그리드 `Ctrl/Cmd+Click` 또는 테이블 체크박스로 복수 단말을 선택해 일괄 WoL, 일괄 Ping, 일괄 원격 포트 점검을 비동기 워커 큐(동시성 1–4, 지연 100–2000ms, 중단/재시도 지원)로 실행합니다 (Pro 16대 / Enterprise 무제한).
* **다단계 계층·경로(L2/L3) 토폴로지 맵 · 실제 Traceroute 경로/진단 · 영구 배치 저장 & 데스크톱 독립 창 (`TopologyMapView.tsx`, `DetachedTopologyWindow.tsx`, `TopologyInspectorPanel.tsx`, `topologyGraphBuilder.ts`, `topologyLayoutEngine.ts`, `topologyLayoutStore.ts`, `topologyTracerouteService.ts`, `topologyWindowSync.ts`, `topology_traceroute.go`)**:
  - 코어 게이트웨이(Tier 0) ➔ LLDP 스위치 체인 / L3 세그먼트 라우터(Tier 1) ➔ 하이퍼바이저·물리 호스트 / SNMP FDB 포트(Tier 2) ➔ 가상머신(VM)·엔드포인트 단말(Tier 3+)까지 비순환 다단계 트리를 구축하고, 순수 SVG `<g transform>` 벡터 카메라·픽셀 스냅·`geometricPrecision` 폰트/스트로크 헤일로 렌더링으로 어떤 줌 배율에서도 선명한 한국어·영문 가독성을 유지합니다.
  - **`POST /api/topology-traceroute` · `POST /api/topology-hop-probe`** 연동을 통해 실제 L3 경유 홉(`trace_hop` / `* (Hn)`) 오버레이 및 실시간 홉 도달성·RTT 재진단을 무료 제공합니다.
  - `localStorage`(`grid_topology_custom_layouts_v1`) 기반 `subnet:vlan:layoutMode` 스코프별 노드 드래그 좌표·서브트리 접기 상태 자동 영속(`배치 저장`/`위치 초기화`)과 **`Shift+Drag` 마키 영역 선택 · `Ctrl/Cmd+Click` 토글 · `Pick` 버튼** 다중 선택을 무료 제공하며, 플로팅 바의 **`IP 복사`(Free)** 및 **`일괄 WoL`/`일괄 Ping`/`원격 프로브`(Pro `batchOpsQueue`)**를 메인 창과 독립 창 양쪽에서 실행할 수 있습니다.
  - Electron·로컬 Go 데스크톱 환경에서는 **`새 창에서 열기`** 버튼으로 `?window=topology` 전용 독립 창을 띄우고 메인 창은 `Grid` 뷰로 자동 복귀하며, 스캔 결과·선택 IP·다중 선택 집합·Traceroute 결과·사용자 배치를 실시간 양방향 동기화합니다.
* **그리드 지연시간(RTT) 히트맵 & 헤더 실시간 활성 장치 카운터 (`App.tsx`, `components/IPCell.tsx`)**:
  - 16×16 그리드 뷰에서 지연시간 히트맵 토글(`grid_heatmap_mode`) 활성화 시 `<15ms` · `15–59ms` · `60–149ms` · `150ms+ / 응답 누락 불안정` 4단계 셀 배경 틴팅, 셀 내부 밀리초(`ms`/`!`) 표기, 상단 실시간 구간별 카운트(`No RTT` 포함) 및 호버 진단 배너를 제공합니다.
  - 데스크톱(`header-active-count`) 및 모바일(`mobile-header-active-count`) 헤더에 스캔 중 실시간 갱신되는 활성 장치 수 배지를 상시 표시하며, `--mobile-notch-offset` 안전 여백으로 모바일 카메라 노치·펀치홀과 모달/드로어 상단 겹침을 방지합니다.
* **네이티브 패킷 정밀 텔레메트리 (`grid_pcap_analyzer.dll v2.6.2`, `GET/POST /api/packet-inspect`)**:
  - 장치 상세 프로필 패널에서 원클릭으로 **TTL/초기 TTL/추정 홉 수, TCP 핸드셰이크 RTT(Min/Avg/Max/Jitter), TCP Window 힌트, OS 추정(신뢰도) 및 Live ARP MAC 정합성**을 실시간 프로파일링합니다.
* **온디맨드 다중 서브넷 및 VLAN 통합 대시보드 (`MultiSubnetBar.tsx`, `MultiSubnetModal.tsx`, `multiSubnetManager.ts`, `GET /api/subnets/discover`)**:
  - 일반 단일 대역 사용 시에는 숨김 상태를 유지하다 상단 **`다중 서브넷·VLAN`**(`VLAN`) 버튼 클릭 시(또는 일괄 스윕 가동 시) 화면에 펼쳐지며, **활성 프로필 VLAN Tag ID 비주얼 인디케이터(`활성 태그` 배지 + 프로파일별 색상 구분 태그 마커)**, 로컬 NIC/VLAN CIDR 자동 탐색 및 대역별 독립 스캔 결과 캐싱, Free 최대 2개 대역 전환 및 **Pro(5대역)/Enterprise(무제한) 순차 일괄 스윕(Batch Sweep)·교차 서브넷 이상 징후 통합 관제**를 제공합니다.
* **스냅샷 Diff 4색 상태 구분 체계 (`services/diffEngine.ts`, `components/IPCell.tsx`, `components/SnapshotDiffModal.tsx`)**:
  - 현재 스캔 결과와 과거 스냅샷 기준점을 대조하여 🟢 신규 접속(`+NEW`), 🔴 이탈/오프라인(`-OFF`), 🟠 식별자 변동(`!CHG`), 🔵 기준점 유지(`=SAME`/`=BASE`) 4색 컬러와 1:1 Side-by-Side 대조 스튜디오를 제공합니다.

### 📌 2. 정기 자동 네트워크 스캔 스케줄러 (`services/schedulerService.ts`, `components/ScheduleModal.tsx`)
* **주기적 무인 자동 스캔**:
  - 15분, 30분, 1시간, 2시간, 6시간, 12시간, 매일/매주 등 주기별 자동 스캔 및 자동 내보내기(`autoExportEnabled`, `autoReportIds`) 지원.
  - 5초 Ticker 백그라운드 타이머, 수동 스캔 시 중복 실행 방지 비지 락(Busy Lock), 트레이/UI 양방향 **일시정지·재개 및 즉시 실행(`run_schedule_now`)** 지원.
* **스냅샷 자동 아카이빙 (`[Auto-Sched]`) & 실시간 카운트다운 헤더 배지**:
  - 스케줄 완료 시 자동으로 시점별 스냅샷을 최대 25개까지 보관하고 메인 헤더에 다음 스캔까지 남은 시간을 실시간 표시합니다.

### 📌 3. 통합 보고서 센터 · Free 16×16 엑셀 그리드 & Pro 다중 시트 전체 보고서 + A4 스마트 PDF 엔진
* **통합 보고서 센터 모달 (`components/ReportCenterModal.tsx`, `services/reportCenterService.ts`)**:
  - **티어별 Excel(`.xlsx`) 생성**: **Free 티어**에서는 **16×16 바둑판 IP 그리드 시트(`Grid_16x16`)만** 생성·다운로드하며, **Pro / Enterprise 티어**에서는 **요약(`1_Summary`)·16×16 그리드(`2_Grid_16x16`)·장비 인벤토리(`3_Device_Inventory`)·보안 감사(`4_Security_Audit`)·스냅샷 Diff(`5_Snapshot_Diff`) 등 전체 보고서 엑셀 통합문서(`.xlsx`)**를 생성합니다.
  - 일반 PDF·CSV·JSON·Markdown 내보내기 및 Pro+ 보안 감사 PDF·인쇄/그리드 HTML·스냅샷 비교를 전용 모달로 일원화.
* **25개 주요 서비스 포트 정밀 진단 & 빠른 연결 모달 (`services/portScanner.ts`, `components/QuickConnectModal.tsx`)**:
  - FTP(21), SSH(22), Telnet(23), SMTP(25), DNS(53), HTTP(80), SMB(445), RTSP(554), IPP(631), MSSQL(1433), MQTT(1883), MySQL(3306), RDP(3389), PostgreSQL(5432), VNC(5900), Redis(6379), JetDirect(9100) 등 주요 포트 위험도(`HIGH`/`MEDIUM`/`SAFE`) 분류 및 Listening Ports 클릭 시 프로토콜 아이콘·URI 복사·원격 실행을 제안하는 **Quick Connect 모달** 제공.
* **A4 규격 스마트 페이지네이션 PDF 엔진 (`services/reportGenerator.ts`)**:
  - **Zero Row-Chopping**: 794px x 1123px (A4 1:1.4142)의 독립 페이지 단위 사전 분할, 11mm 프린터 안전 여백 및 동적 `페이지 X / Y` 푸터를 제공합니다.

### 📌 4. 자율 시스템 트레이 · Windows SCM 서비스 & 이벤트 기반 OS 알림 (`tray_engine.go`, `utils_windows.go`, `components/PreferencesTrayModal.tsx`)
* **동적 4색 ARGB 배지 트레이 아이콘 (`utils_windows.go`)**:
  - 상태(`standby` 회색 / `watching` 에메랄드 / `scanning` 호박색 / `alert` 적색)에 맞춰 32×32 ARGB 배지 `HICON`을 실시간 합성·전환하고 활성 호스트·침입·충돌·다음 스케줄 요약 툴팁과 우클릭 메뉴를 제공.
* **무창 부팅(`--tray`) · 10초 무인 자율 스윕 & Windows SCM 서비스(`--service`) · 창 복원 세션 보존 (`/api/ui-session`)**:
  - Windows 부팅 시 `--tray`로 창 없이 조용히 상주하며, `advapi32.dll` `StartServiceCtrlDispatcherW` 네이티브 서비스 핸들러(`--service`)로 `GridIPScannerService` Error 1053을 방지하고 UI에서 서비스 설치/시작/중지를 통합 제어.
  - 트레이로 최소화 후 메인 창을 복원해도 `scanSessionPersistence.ts`(58 KiB Beacon 컴팩션) + Go 메모리 `/api/ui-session` 브리지로 직전 스캔 결과·검색어·필터·활성 서브넷 프로필이 손실 없이 즉시 복구됩니다.
* **스마트 이벤트 OS 알림 (중복 억제 · 방해금지 DND)**:
  - **신규 침입**, **IP/MAC 충돌**, **대량 호스트 오프라인 급감**(대수/% 임계치) 이벤트별 알림 규칙과 동일 키 쿨다운 중복 억제, 상시/30분 일시 해제/야간 조용한 시간(DND), 최근 이벤트 피드(최대 100건)를 제공.

### 📌 5. 비대칭 암호키 오프라인 라이선스 매니저, 낯선 기기 감시 & WoL Pro 게이트 (`components/LicenseModal.tsx`, `components/ProFeatureLockedModal.tsx`)
* **3단계 라이선스 티어**: Community(Free), Pro, Enterprise.
* **낯선 기기 감시(Intruder Watch) & 원격 부팅(WoL / Batch Queue) Pro 에디션 게이팅 (`App.tsx`, `services/licenseManager.ts`, `license_guard.go`)**:
  - Pro 라이선스 인증 시 60초 주기 무인 백그라운드 침입 감시, 단일/일괄 Wake-on-LAN(UDP 9/7), 가변 CIDR `/22`, 30일 타임라인 DB, SNMP L2 스위치 매핑(2대), 다중 시트 전체 보고서 엑셀(`.xlsx`), 5개 서브넷 Batch Sweep이 해금됩니다.
* **완전한 오프라인 라이선스 인증 (Ed25519 서명 키 전용)**:
  - 인터넷 없는 폐쇄망에서도 SPKI Ed25519 비대칭 서명 검증(`GSCAN.<payload>.<sig>`)과 `AES-256-GCM` 하드웨어 봉인(`license.sealed.json`)으로 안전하게 기능을 해금합니다. 하드코딩된 공용·무서명 체험 키는 지원하지 않습니다.

### 📌 6. 모든 네트워크 어댑터 전수 탐색 및 다차원 필터 시스템 (`components/InterfaceExplorerModal.tsx`)
* Go 백엔드 `getAllInterfaces()` 및 `InterfaceInfo` 구조체를 통해 물리·가상(WSLg/Hyper-V/Docker)·VPN(Tailscale/WireGuard)·루프백 어댑터 상태를 수집하고, 6종 필터 탭 및 `[🎯 이 대역으로 스캔 설정]` 원클릭 전환을 제공합니다.

### 📌 7. 앱 전체 UI·그리드·테이블 통합 글자 배율 조절 & 반응형 2단 헤더 (`components/TextScaleControl.tsx`)
* **통합 글자 확대·축소 (`85%~130%`, 5% 단위 · `100%` 초기화)**:
  - 데스크톱 메인 툴바, 모바일 상단 헤더 1행, 장치 상세 프로필 패널 상단에 양방향 동기화된 `[ - | 100% | + ]` 컨트롤을 배치하고 `Ctrl/Cmd + +/-/0` 키보드 단축키를 지원합니다.
  - 루트 CSS 변수(`--ui-text-scale`) 및 `.grid-cell-octet` 스케일링으로 헤더·사이드바·모달·16×16 그리드·고밀도 테이블·프로필 패널 전체 가독성을 일관 조절하며, A4 보고서 미리보기·인쇄(`@media print`)·SVG 토폴로지(`.ui-scale-reset`)는 원본 정밀 규격으로 격리 보호합니다.
* **반응형 2단 헤더 & 모바일 비잘림 레이아웃**:
  - 데스크톱(`md:flex`)과 모바일(`md:hidden`) 헤더 아키텍처를 분리해 스마트폰 화면(360px~412px)에서도 가로 짤림 없는 조작성과 통합 배율 제어를 제공합니다.

### 📌 8. GitHub Releases 기반 실시간 자동 업데이트 & 도움말 센터 (`components/HelpUpdateModal.tsx`, `components/UpdateModal.tsx`)
* 앱 구동 시 GitHub Releases API(`api.github.com/repos/AhBiYout-all/grid-ip-scanner2/releases/latest`)를 백그라운드 조회해 Windows 포터블/인스톨러/Android APK 원클릭 다운로드 및 `scripts/auto-update.bat`를 제공합니다.

### 📌 9. 스마트 엣지-투-엣지(Edge-to-Edge) 아이콘 자동 크롭 & PE 바이너리 패칭
* `pngjs` 알파 경계 박스 자동 크롭으로 6규격(16~256px) 무손실 ICO를 생성하고, `build-win.js`에서 `go-winres make` 및 `go-winres patch --in winres.json` 2차 직접 PE 주입으로 탐색기/작업표시줄 아이콘을 선명하게 표출합니다.

### 📌 10. 5단계 스마트 적응형 런처 파이프라인 & 네이티브 비상 스캔
* Edge 앱 창 ➔ Chrome 앱 창 ➔ Whale/Brave 앱 창 ➔ 기본 브라우저 ➔ Win32 대화상자(`user32.dll`) 순으로 자동 진단 기동하며, 브라우저 부재 환경에서는 64-워커 비상 스캔 후 `Grid_IP_Scan_Result.txt`를 메모장(`notepad.exe`)으로 자동 출력합니다.

### 📌 11. 관리자 권한 재시작 프로세스 자동 정리 (Safe Relaunch Engine)
* UAC 권한 상승 시 기존 백엔드와 5종 Chromium 독립 앱 창(`Edge`/`Chrome`/`Whale`/`Brave`/`Vivaldi`)을 안전 정리 후 관리자 모드 단일 인스턴스만 재기동합니다.

### 📌 12. IEEE 봇 차단 우회 OUI 동기화 & 다중 프로토콜 제품 지문·사용자 분류 규칙 엔진
* IEEE 공식 5종 레지스트리를 연계해 90,000건 이상의 제조사를 정밀 식별하고, **Apple Bonjour 하드웨어 모델 ID(`appleModelCatalog.ts`) · 38+ `SNMP_PRODUCT_OID_PREFIXES` 하위 트리 최장 접두사(`productFingerprintCatalog.ts`) · WSD/SMB/TLS/HTTP 헤더/패시브 ICMP TTL 9종 심층 텔레메트리**를 복합 점수화(`ouiClassifier.ts`)하여 LAA 랜덤 MAC까지 교차 역추적합니다.
* **사용자 정의 분류 규칙 관리자(`ClassificationRulesModal.tsx`, `classificationRulesStore.ts`)** 에서 11개 필드 기반 규칙 및 4종 현장 프리셋 팩(국내 인프라/보안·CCTV/사무·프린터/OT·설비)을 1클릭 멱등 적용하고 JSON으로 백업/공유할 수 있습니다.

---

## 3. 세부 기술 문서 색인

* **[`docs/README.md`](./README.md)**: 전체 기술 문서 저장소 총괄 허브 (v2.20.0)
* **[`docs/SCHEDULED_SCAN_SPEC.md`](./SCHEDULED_SCAN_SPEC.md)**: 정기 자동 네트워크 스캔 스케줄러 아키텍처 및 데이터 명세서
* **[`docs/SNAPSHOT_DIFF_SPEC.md`](./SNAPSHOT_DIFF_SPEC.md)**: 딥 스냅샷 비교 엔진 v2, 1:1 대조 스튜디오 및 잘림 방지 서브헤더 기술 명세서
* **[`docs/GOOGLE_BLOGGER_POST.md`](./GOOGLE_BLOGGER_POST.md)**: 구글 블로거 포스팅 가이드 (`[작성 모드 (서식 있는 텍스트)]`, v2.20.0)
* **[`docs/GOOGLE_BLOGGER_POST.html`](./GOOGLE_BLOGGER_POST.html)**: 구글 블로거 포스팅 가이드 (`[HTML 편집 모드]`, v2.20.0)
* **[`docs/VERSIONING_POLICY.md`](./VERSIONING_POLICY.md)**: SemVer 3단계 버전 관리 규정 (v2.20.0)
* **[`docs/PATCH_NOTE.md`](./PATCH_NOTE.md)**: 최신 v2.20.0 릴리즈 및 패치 이력
* **[`docs/WorkLog.md`](./WorkLog.md)**: 일자별 기술 개발 및 아키텍처 개편 일지 (v2.20.0)
* **[`docs/FILE_STRUCTURE_GUIDE.md`](./FILE_STRUCTURE_GUIDE.md)**: 프로젝트 전체 디렉터리 및 컴포넌트 명세서 (v2.20.0)
* **[`docs/GITHUB_GUIDE.md`](./GITHUB_GUIDE.md)**: 깃허브 연동 및 GitHub Actions CI/CD 명세서 (v2.20.0)
* **[`docs/MOBILE_GITHUB_GUIDE.md`](./MOBILE_GITHUB_GUIDE.md)**: 모바일 APK 및 PWA 단일 리포지토리 배포 가이드 (v2.20.0)
* **[`docs/DISTRIBUTION_AND_TIER_STRATEGY.md`](./DISTRIBUTION_AND_TIER_STRATEGY.md)**: 포터블/인스톨러 배포 전략 및 유료화 사양서 (v2.20.0)
* **[`docs/PROPRIETARY_TECHNOLOGY.md`](./PROPRIETARY_TECHNOLOGY.md)**: 핵심 독자 기술 및 고유 엔진 명세서
* **[`docs/OUI_DATABASE_SPEC.md`](./OUI_DATABASE_SPEC.md)**: OUI 계층형 매칭 및 이중 미러링 기술 명세서
* **[`docs/SECURITY_REPORT.md`](./SECURITY_REPORT.md)**: 보안 점검 및 암호화 검증 보고서 (v2.20.0)
* **[`docs/LICENSE.md`](./LICENSE.md)**: GPL v3 커뮤니티 에디션 및 상용 독점 이중 라이선스 계약서

---

## 4. Windows 실행 파일 속성 메타데이터 명세 (PE Header)

Windows 탐색기에서 `Grid IP Scanner2 v2.20.0.exe` / `Grid_IP_Scanner2_v2.20.0_Setup.exe` 우클릭 후 `[속성] -> [자세히]` 탭 규격입니다:

| 항목 (Field) | 설정 값 (Value) |
| :--- | :--- |
| **파일 설명 (FileDescription)** | `Grid IP Scanner2` |
| **파일 버전 (FileVersion)** | `2.20.0.0` |
| **제품 이름 (ProductName)** | `Grid IP Scanner2` |
| **제품 버전 (ProductVersion)** | `2.20.0.0` |
| **저작권 (LegalCopyright)** | `Copyright (C) 2025-2026 AhBiYout. All rights reserved.` |
| **원본 파일 이름 (OriginalFilename)** | `Grid IP Scanner2 v2.20.0.exe` |
| **내부 이름 (InternalName)** | `GridIPScanner2` |
| **회사 / 개발자 (CompanyName)** | `AhBiYout` |
| **상표 (LegalTrademarks)** | `Grid IP Scanner2` |
| **설명 / 주석 (Comments)** | `Grid IP Scanner2 - Variable CIDR (/20-/30), Timeline DB, SNMP L2/L3 Hub Telemetry (v1/v2c/v3), Batch Queue, Live L3 Traceroute Topology & Unified Scaling` |
| **지원 언어 (Language)** | `한국어 (0412) / English (0409) / Neutral (0000)` |

---

## 5. 제작자 및 버전 정보

* **소프트웨어 버전**: v2.20.0 (2026-12-28 최신 반영)
* **저작권**: Copyright (c) 2025-2026 AhBiYout. All rights reserved.
* **제작자 (Author)**: AhBiYout
* **공식 GitHub**: [https://github.com/AhBiYout-all/grid-ip-scanner2](https://github.com/AhBiYout-all/grid-ip-scanner2)
* **공식 기술 블로그**: [ahbiyoutvibe.blogspot.com](https://ahbiyoutvibe.blogspot.com/)

*Copyright (c) 2025-2026 AhBiYout. All rights reserved.*
