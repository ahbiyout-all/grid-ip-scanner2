# 🌐 Grid IP Scanner2 (v2.21.0)

> **초고속 네트워크 IP 스캐닝, IP 충돌 탐지, A4 최적화 PDF 감사 보고서 및 낯선 기기 감지 시스템**  
> **High-Performance Network IP Scanner, Conflict Detector & Intruder Defense Suite**

---

## 📌 개요 (Overview)

**Grid IP Scanner2**는 C++/Go 기반의 고성능 네이티브 엔진과 React 19 / Vite 기반의 직관적인 사용자 인터페이스를 결합한 종합 네트워크 관리 및 보안 모니터링 솔루션입니다.  
로컬 네트워크(LAN) 내 활성 기기 탐지, MAC 주소 기반 제조사 분석, IP/MAC 충돌 탐지, **Soft Trust 유예 기간을 지원하는 낯선 기기 감시 모드**, 그리고 **A4 규격에 완벽히 맞춘 고품질 PDF 보안 감사 보고서 출력 엔진**을 제공합니다.

---

## ✨ 핵심 기능 (Key Features)

1. **⚡ 초고속 가변 CIDR 스캐닝 (`/20`–`/30`), 분할 그리드·테이블 뷰 & 3계층 토폴로지**
   - Go 기반 멀티스레드 Ping/ARP/mDNS 스캐닝 엔진 및 **`/30`~`/20` (최대 4,094 호스트) 가변 CIDR 확장 스캔 (`cidr_engine.go`, `CidrBlockBar`, `DeviceTableView`)** — Free `≤/23`, Pro `/22`, Enterprise `/21`–`/20` 지원
   - 9만 건 이상의 IEEE/Wireshark OUI 마스터 DB를 통한 MAC 제조사 즉각 식별 및 **단말별 접속·포트 변동 이력 타임라인 DB (`timeline_store.go`, `DeviceTimelineTab`, 8종 시계열 이벤트)**
   - **🔌 Npcap 비의존 Windows 내장 커널 패킷 캡처(`PktMon`) · 상시 L2 링 버퍼 캐시(120s) · UDP 161 SNMP 스위치 자동 발굴 & 허브 콘솔 통합 관제 (`pktmon_windows.go`, `pktmon_parser.go`, `l2_lldp_listener.go`, `name_resolver.go`, `localAttachmentService.ts`, `snmp_l2.go`, `snmp_protocol.go`, `snmp_history_api.go`, `HubDevicePanel`, `SnmpSwitchConfigModal`)**: Npcap 미설치 현장 Windows PC에서도 관리자 권한 시 Microsoft 서명 내장 `PktMon` 커널 캡처로 LLDP·LLDP-MED·CDP·EDP·FDP 프레임을 수집하고 120초 TTL 상시 캐시·`30초 집중 청취`·원클릭 관리자 승격을 지원(Free). 서브넷 스캔 중 읽기 전용 `UDP 161` 프로브(`public`+볼트)로 ICMP 차단 스위치를 자동 발굴하고, Pro 세션에서 자동 FDB·비관리형 허브 분기 트리·실시간 포트 CRC/오류/드롭 델타 경보·포트별 PoE 전력/상태·Q-BRIDGE 태그 VLAN 필터링·SNMPv3 SHA256/AES256 & RAM 보안 프로파일 볼트·장비별 영구 이력 저장 및 기간 비교(`1h`/`24h`/`7d`)를 통합 제공합니다(Pro 2대 / Enterprise 무제한)
   - **⚡ 다중 단말 일괄 WoL 및 원격 제어 큐 (`batch_queue.go`, `BatchQueueDrawer`)**: `Ctrl/Cmd+Click`·체크박스 복수 선택 기반 일괄 WoL/Ping/원격 점검 큐, 동시 워커(1–4)·패킷 지연(100–2000ms)·중단·재시도 제어 (Pro 16대 / Enterprise 무제한)
   - 25개 주요 서비스 포트 정밀 스캐닝·위험도 분류 및 **Listening Ports 클릭 빠른 연결(`QuickConnectModal`)**
   - **🗺️ 다단계 계층·경로(L2/L3) 토폴로지 맵 · 실제 Traceroute 경로/진단 · VLAN 필터 · SVG 펄스/건강 상태 링 (`TopologyMapView`, `TopologyInspectorPanel`, `topologyGraphBuilder`, `topologyLayoutEngine`, `topologyLayoutStore`, `topologyTracerouteService`, `topology_traceroute.go`)**: 게이트웨이(Tier 0) ➔ LLDP 스위치 체인/L3 세그먼트 라우터(Tier 1) ➔ 하이퍼바이저/물리 호스트(Tier 2) ➔ 가상머신/단말(Tier 3+) 다단계 업링크를 자동 연결하고 **순수 벡터 SVG 카메라·픽셀 스냅·`geometricPrecision` 고선명 텍스트 렌더링**, **활성 연결 SVG 이동 펄스 오브 및 발광 건강 상태 링**, **툴바·모바일 VLAN ID 활성 장치 필터 드롭다운(상위 업링크 보존)**, **계층형/그룹형/방사형 3종 레이아웃**, **실제 L3 Traceroute·홉 RTT 재진단(Free)**, **스코프별 배치 영구 저장(Free)**, **전체화면 모드(단일 창 통합)** 및 Pro 티어 **SNMP LLDP/FDB 매핑·보안 상관분석**을 제공합니다.
   - **💻 외장 드라이브/USB 안전 콘솔 실행 (`utils_windows.go`)**: 외장 SSD/USB 등 비-시스템 드라이브에서 포터블 실행 시에도 `CreateProcessW`(`CREATE_NEW_CONSOLE`)와 OS 시스템 드라이브(`System32`) 작업 디렉터리 및 절대 경로 도구 해결(`ping.exe`, `tracert.exe`, `ssh.exe`)을 통해 장치 프로필·토폴로지 인스펙터의 콘솔 핑/경로 추적/SSH가 안정적으로 동작합니다.
   - **🔥 그리드 지연시간(RTT) 히트맵 · 헤더 실시간 활성 카운터 · 모바일 노치 안전 여백**: 16×16 그리드 셀 배경 틴팅 및 RTT 수치(`ms`/`!`) 시각화(`IPCell`), 데스크톱·모바일 헤더 실시간 활성 장치 수 상시 표시, 모바일 노치/펀치홀 안전 여백(`--mobile-notch-offset`) 적용
   - **🔬 네이티브 패킷 정밀 텔레메트리 (`grid_pcap_analyzer.dll v2.6.2` + 무드라이버 `IcmpSendEcho`/TCP 폴백)**: 장치 상세 프로필 및 DLL 콘솔에서 Npcap 유무와 무관하게 **TTL/초기 TTL/추정 홉 수, TCP 핸드셰이크 RTT(Min/Avg/Max/Jitter), OS 추정, Live ARP 스푸핑 정합성 검사** 실시간 실행
   - **🌐 온디맨드 다중 서브넷 & VLAN 통합 대시보드 (`MultiSubnetBar`, `MultiSubnetModal`)**: 상단 **`다중 서브넷·VLAN`**(`VLAN`) 버튼 클릭 시 즉시 표시되며, **활성 프로필 VLAN Tag ID 인디케이터**, 로컬 NIC/VLAN CIDR 자동 탐색(`/api/subnets/discover`), 커스텀 CIDR(`/20`–`/30`) 등록, **Free 최대 2개 서브넷 전환**, **Pro(5대역)/Enterprise(무제한) 순차 일괄 스윕 및 교차 대역 이상 징후 대시보드** 제공
   - **🏷️ 다중 프로토콜 제품 지문 분류 · Apple 모델 ID · SNMP OID 하위 트리 & 사용자 분류 규칙(프리셋 4종) (`appleModelCatalog`, `productFingerprintCatalog`, `classificationRulesStore`, `ClassificationRulesModal`)**: 9만 건 OUI + Apple Bonjour HW 모델 ID + 38+ SNMP `sysObjectID` 하위 트리 최장 접두사 + WSD/SMB/TLS/HTTP 헤더/패시브 ICMP TTL 다중 신호 시맨틱 분류, LAA 랜덤 MAC 역추적, 11개 필드 사용자 정의 규칙 및 4종 현장 프리셋 팩(국내 인프라/보안·CCTV/사무·프린터/OT·설비)을 제공합니다.
   - **📋 원클릭 IP 주소 복사 & 🔍 통합 글자 확대·축소 (`85%~130%`, `TextScaleControl`)**: 장치 상세 프로필 패널의 원클릭 IP 복사, 그리고 상단 헤더 바(데스크톱·모바일)와 장치 프로필 패널에서 동기화 제어되는 85%~130%(5% 단위, `Ctrl/Cmd + +/-/0`) 앱 전체 UI·그리드·테이블 통합 글자 배율 조절 지원 (A4 출력/SVG 토폴로지 격리)
   - **🛡️ Windows 인스톨러 UAC 권한 승계 & 2대 활성 C 네이티브 DLL 분리 설치**: Inno Setup 6 커널 UAC 권한 승계(`runascurrentuser`) 및 포그라운드 무클릭 자동 업그레이드·2대 핵심 C DLL(`grid_port_iocp.dll`, `grid_pcap_analyzer.dll`) 분리 배치 (프로브·디스커버리·배너·OUI·지문·토폴로지 가드는 순수 Go 통합)
   - **🔧 제조사별 TDR 케이블 진단 CLI & 글로벌 IANA PEN 카탈로그 (`HubLocatorAndDistancePanel`, `switchVendorCatalog.ts`)**: 약 50개 검증된 글로벌 스위치 PEN(EFM/ipTIME `12874` 교정 포함) 및 제조사별 TDR 케이블 진단 CLI 복사 안내를 제공합니다 (UDP 포트 LED 비콘 및 RTT 거리 대역 추정 제거).
   - **🩺 현장 네트워크 진단 센터 (`FieldDiagnosticsModal`, `field-diagnostics/*`, `field_diagnostics.go`, `diagnostics_history_api.go`, `port_labels_api.go`)**: 4탭 통합 진단 센터에서 원클릭 6단계 AutoTest(`/api/autotest`), 연속 링크 품질 테스트(`/api/link-quality`), 진단 이력 저장·비교(A→B Diff), 포트별 패치 패널·단자함·케이블 라벨 매핑(수식 안전 CSV 내보내기), 다중 제조사 TDR/광 DOM·`EtherLike-MIB` 읽기 전용 진단 및 성적서(요약/JSON `v2`/인쇄용 HTML) 내보내기를 제공합니다.
   - **⚡ `React.lazy` 대규모 코드 분할 · 거대 컴포넌트 서브모듈 분리 · 원클릭 대응 · 보안/SLA 참고 지표 (`components/app/*`, `components/topology/*`, `incidentResponseService`, `topologyTimelineReplay`, `securityScoreService`, `reportSharedUtils`, `HeaderToolsMenu`)**: 대형 모달·토폴로지 동적 지연 로딩, `App.tsx`/`TopologyMapView.tsx`/허브·보고서 센터의 기능별 서브모듈 분리 및 리포트 공통 유틸 모듈 분리, 상단 툴바(`보기·도구`) 통합 단순화, 장식용 토폴로지 입자 색상/속도 UI 제거, 비파괴 **감시 태그** Go 영구 저장/자동 만료(TTL), 토폴로지 타임라인 재생/장애 북마크/PNG·CSV 내보내기, 참고용 보안 점수(`0–100`/`A–F`) 및 24시간 SLA 참고치를 제공합니다.
   - **🧭 장소 · 이동 작업공간 분리 관리 · 게이트웨이 MAC 식별 & 실시간 망 변경 배너 (`siteLocationManager.ts`, `SiteLocationModal.tsx`)**: 사무실·고객사·지점·재택·외근 등 최대 24개 장소별로 스캔 결과·서브넷·별칭·신뢰 기기·스냅샷·분류 오버라이드·포트 라벨·토폴로지 배치를 완전 분리 보관하며, 동일 사설 IP 대역(`192.168.1.0/24` 등)도 게이트웨이 MAC 지문으로 정확히 구분하고 네트워크 이동 감지 시 1클릭 전환·망 정렬 배너와 JSON 백업/복원 번들을 제공합니다.
   - **🚦 3단계 시맨틱 버저닝(SemVer) 및 26대 SSOT 자동 동기화**: MAJOR.MINOR.PATCH 원칙 수립 및 구글 블로거/깃허브 배포 자산 최적화 관리 (`v2.21.0`)

2. **📄 통합 보고서 센터 & `.xlsx` 표준 Excel · A4 PDF (`components/ReportCenterModal.tsx`, `services/reportCenterService.ts`, `services/reportGenerator.ts`)**
   - **티어별 OOXML(`.xlsx`) 및 표준 내보내기**: **Free 티어**는 **16×16 엑셀 그리드 시트(`Grid_16x16`) 전용 `.xlsx`** 및 일반 범위의 PDF·HTML·CSV·JSON·Markdown을 무료 제공하며, **Pro+**는 `1_Summary`·`2_Grid_16x16`·`3_Device_Inventory`·`4_Security_Audit`·`5_Snapshot_Diff`·`Traffic_Peaks`·`PoE_CRC_Health`(PoE/VLAN/패치 라벨/CRC/플랩/MAC 이동)·`Period_Compare`(`1h`/`24h`/`7d`) 전체 워크북을 생성 (구형 `.xls` 제거)
   - **Pro+ 정밀 보안 감사 & 비교 보고서**: 보안 감사 범위(`audit`) PDF/HTML, 스냅샷 Diff(`diff`) 리포트, 자동 예약 아카이브 및 화이트라벨 로고(`PNG/JPG/WEBP/GIF`)·브랜딩 커스터마이징 제공
   - **스마트 페이지네이션 (Zero Row-Chopping)**: 794px x 1123px (A4 1:1.4142 비율) 독립 페이지 모델 및 11mm 안전 여백으로 테이블 행·텍스트 잘림 원천 방지
   - **동적 페이지 번호 & 직접 인쇄**: 모든 페이지에 `페이지 X / Y` 및 공식 푸터 동기화, `@media print` 고해상도 스타일시트 지원

3. **📸 딥 스냅샷 비교(Deep Diff v2) 4색 진단 & 1:1 대조 스튜디오 (`components/SnapshotDiffModal.tsx`)**
   - **4색 컬러 진단 및 메탈릭 베이스라인**:
     - 🟢 **신규 접속 (`+NEW`)**: 네온 에메랄드 그린 발광 + 펄스 애니메이션 링
     - 🔴 **이탈 / 오프라인 (`-OFF`)**: 고대비 로즈 레드 배경 + 대각선 빗금 패턴
     - 🟠 **식별자 변동 (`!CHG`)**: 선명한 앰버 오렌지 테두리 + 경고 뱃지 (MAC 변조/포트 노출 감지)
     - 🔵 **기준점 유지 (`=SAME` / `=BASE`)**: 4색 메탈릭 베이스라인(하늘, 보라, 청록, 회색) 지원
   - **미할당 빈 IP 슬롯(245개) 완전 분리**: 장비 없는 빈 슬롯을 `=SAME`에서 제외하여 실제 온라인 장비만 정확히 계측
   - **1:1 Side-by-Side 대조 스튜디오**: 임의 2개 시점(A ↔ B) 교차 비교, CSV 보고서 및 IT 요약 복사
   - **Zero-Clipping 고정 서브헤더**: 스크롤 및 해상도에 무관하게 툴바 상단 잘림 0% 보장
   - **85%~130% 통합 글자 확대·축소 (`[ - | 100% | + ]`)**: 앱 전체 UI, 16×16 IP 그리드, 고밀도 테이블 및 장치 상세 패널 통합 가독성 배율 조절 및 `100%` 초기화 지원

4. **⏰ 정기 자동 네트워크 스캔 스케줄러 (`services/schedulerService.ts`, `components/ScheduleModal.tsx`)**
   - **무인 백그라운드 주기적 스캔**: 15분, 30분, 1시간, 2시간, 6시간, 12시간, 매일/매주 및 사용자 지정 분 단위 주기 자동 실행
   - **5초 Ticker · Busy Lock & 트레이 일시정지 제어**: 수동 스캔 시 중복 방지 안전 가드, 트레이/UI 양방향 **일시정지·재개 및 즉시 실행(`run_schedule_now`)** 제어
   - **스냅샷 자동 캡처 (`[Auto-Sched]`) & 자동 내보내기**: 스캔 완료 시 시점별 스냅샷 아카이빙 및 다중 포맷 자동 보고서 저장 연계
   - **실행 이력 로깅 & 실시간 카운트다운**: 최근 50회 실행 이력 보관, CSV 내보내기, 헤더 원터치 카운트다운 및 일시정지 배지 연동

5. **📌 자율 시스템 트레이 · Windows SCM 서비스 & 이벤트 기반 OS 알림 고도화 (`tray_engine.go`, `utils_windows.go`, `PreferencesTrayModal.tsx`)**
   - **동적 상태 배지 아이콘 & 실시간 요약 메뉴**: 상태(`standby` / `watching` / `scanning` / `alert`)에 맞춘 GDI32/User32 32×32 ARGB 동적 배지 `HICON` 및 활성 호스트·침입·충돌·다음 스케줄 요약 메뉴
   - **창 없는 조용한 시작(`--tray`) & 10초 무인 자율 스윕 · 창 복원 세션 보존 (`/api/ui-session`)**: Windows 부팅 자동 시작(`--tray`) 또는 UI 창 종료 상태에서도 Go 자율 루프가 24/7 감시·만기 스케줄 실행을 유지하며, 트레이 복원 시 `scanSessionPersistence.ts`(58 KiB Beacon 컴팩션) + `/api/ui-session` 브리지로 스캔 결과·검색·필터·서브넷 상태를 손실 없이 복구
   - **Windows SCM 네이티브 서비스(`--service`)**: `advapi32.dll` `StartServiceCtrlDispatcherW` 구현으로 `GridIPScannerService` 서비스 제어 관리자 무결성 확보(Error 1053 방지)
   - **이벤트별 OS 알림 · 쿨다운 · 방해금지(DND)**: 신규 침입, IP/MAC 충돌, 대량 호스트 오프라인 급감(대수/% 임계치) 알림 및 동일 키 쿨다운 중복 억제, 상시/30분 일시 해제/야간 조용한 시간 지원
   - **Pro 라이선스 & Soft Trust Grace Period**: 사설 랜덤 MAC 또는 DHCP 재할당 단말에 대한 과도한 오경보 방지 유예 평가

6. **⚠️ 게이트웨이 Proxy-ARP 정상 분리 & IP/MAC 충돌 감지 (`conflictDetector.ts`, `IPCell.tsx`)**
   - 학교/기업망 게이트웨이(`.254`/`.1`) L3 스위치 Proxy-ARP 동일 MAC 다중 IP 응답을 **`Gateway Proxy-ARP` 비알림 Info**로 분리하고 스카이블루 **`Proxy-ARP`** 뱃지로 표기해 실제 MAC 복제/스푸핑 경보(`⚠️`)와 구분

7. **🔒 2대 활성 C 네이티브 DLL 엔진 & Go 내장 분석 통합 (`pure_go_engines.go`)**
   - `grid_port_iocp.dll`(`PortScan_IocpMultiHostSweep`) 및 `grid_pcap_analyzer.dll` 패킷 텔레메트리와 Go 내장 프로브/디스커버리/배너/OUI/지문/토폴로지 가드 통합 적용

8. **🔑 오프라인 Ed25519 라이선스 매니저 & 하드웨어 바인딩 (`license_guard.go`, `components/LicenseModal.tsx`)**
   - Go 백엔드 SPKI Ed25519 비대칭 서명 검증(`GSCAN.<payload>.<sig>`), `AES-256-GCM` 하드웨어 봉인(`license.sealed.json`) 지원
   - 하드코딩 체험 키(`GRID-PRO-TRIAL-2026`) 및 LAN UDP `:39281` 시트 비콘은 보안·신뢰성 원칙에 따라 제거되었습니다.

9. **📦 클린 소스 배포 & 전자동 패키징 (Portable & Setup Installer & Mobile APK)**
   - Windows 제어판 프로그램 추가/제거 및 클린 언인스톨러 등록 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`)
   - 단일 무설치 포터블 실행 파일(`Grid_IP_Scanner2.exe`)과 정식 인스톨러 동시 듀얼 빌드
   - 안드로이드 Core Splashscreen 최적화, 패키지 렌더링 딜레이 해소, ZipAlign 및 키서명 안정화 APK
   - 로컬 푸시 스크립트 격리 및 클린 소스코드 전용 `.gitignore` 체계

10. **🚫 브라우저 자동 번역 팝업 원천 차단**
    - `index.html` 내 `notranslate` 및 `lang="ko"` 명시, 브라우저 실행 시 `--disable-features=Translate`, `--disable-translate`, `--lang=ko` 인자 주입으로 번역 제안 팝업 차단

11. **🚀 원클릭 GitHub 동기화 파이프라인 (`sync-github.sh` & `github-push.bat`)**
    - CLI/Bash 및 Windows 환경 모두에서 단 1회 명령으로 로컬 변경 사항을 커밋하고 GitHub Actions CI/CD를 호출하여 빌드 자동화

---

## 🏗️ 시스템 아키텍처 (System Architecture)

```text
[ Browser / Electron / Capacitor ] <--- HTTP / SSE / Tray Sync ---> [ Go Backend & Autonomous Tray Core ]
          │                                                                     │
  React 19 + Vite + Tailwind v4                                   cidr_engine.go (/20~/30) & timeline_store.go
  Grid / Table / Topology / Diff v2                               snmp_l2.go + l2_lldp_listener.go + pktmon_windows.go
  TopologyMapView & LayoutStore                                   topology_traceroute.go (/traceroute, /hop-probe)
  HubDevicePanel & TopologyHubSummary                             name_resolver.go (UDP 161 SNMP Discovery) & batch_queue.go
  SnmpSwitchConfigModal & BatchQueueDrawer                        tray_engine.go (10s Daemon, DND/Cooldown)
  MultiSubnetBar & ReportCenter                                   2 Native C DLL Bridges (Path-Pinned)
  OUI Semantic + Proxy-ARP + L2 Capture UI                        - grid_port_iocp.dll, grid_pcap_analyzer.dll + Go Engines
```

---

## 🚀 시작하기 (Getting Started)

### 개발 환경 구동 (Development)
```bash
npm install
npm run dev

# 단위 테스트 (Vitest + React Testing Library) 및 기존 node:test 스위트
npm run test:vitest
npx tsx --test tests/*.test.ts
```

### 무인 트레이 / Windows 서비스 실행 옵션
```cmd
:: 창 없이 시스템 트레이로 조용히 시작 (Windows 부팅 자동 시작 기본 인자)
Grid_IP_Scanner2.exe --tray

:: Windows 서비스 제어 관리자(SCM) 모드
Grid_IP_Scanner2.exe --service
```

### 버전에 따른 동기화 빌드 (SSOT Version Sync & Build)
```bash
# 패치 버전 자동 상승 및 26대 대상 일괄 동기화 (읽기 전용 검증: --check)
npm run version:bump
node scripts/sync-version.js --check

# 실행 파일 및 Windows 빌드
npm run build:exe

# 설치 프로그램 빌드
npm run build:installer

# 모바일 APK 빌드
npm run build:apk
```

### GitHub 동기화 및 자동 릴리스 (Clean Source Push)
> **참고**: `sync-github.sh` 및 `github-push.bat`는 `.gitignore`로 격리되는 **로컬 관리자 전용 스크립트**입니다. 클론 환경에서는 표준 `git` 명령으로 릴리스 태그를 푸시하십시오.

```bash
# [표준 Git 배포] 소스 푸시 및 릴리스 태그 발행
git add .
git commit -m "chore: release v2.21.0"
git tag v2.21.0
git push origin main --tags

# [로컬 관리자 전용] 유지보수 스크립트가 있는 로컬 환경
./sync-github.sh    # Linux / macOS / Git Bash (또는 npm run deploy:git)
github-push.bat     # Windows (또는 npm run git:push)
```

---

## 📂 문서 구조 (Documentation Hub)

- [`docs/PATCH_NOTE.md`](./PATCH_NOTE.md) : 버전별 변경 내역 및 상세 패치 노트 (2026-12-30 v2.21.0 최신화)
- [`docs/SCHEDULED_SCAN_SPEC.md`](./SCHEDULED_SCAN_SPEC.md) : 정기 자동 네트워크 스캔 스케줄러, PDF+Excel 자동 예약 보고서, 일시정지/즉시 실행 및 트레이 연동 명세서
- [`docs/SNAPSHOT_DIFF_SPEC.md`](./SNAPSHOT_DIFF_SPEC.md) : 딥 스냅샷 비교 엔진 v2, 1:1 대조 스튜디오 및 잘림 방지 서브헤더 기술 명세서
- [`docs/GOOGLE_BLOGGER_POST.md`](./GOOGLE_BLOGGER_POST.md) : 구글 블로거 포스팅 가이드 (`[작성 모드 (서식 있는 텍스트)]`)
- [`docs/GOOGLE_BLOGGER_POST.html`](./GOOGLE_BLOGGER_POST.html) : 구글 블로거 포스팅 가이드 (`[HTML 편집 모드]` 전용 소스)
- [`docs/WorkLog.md`](./WorkLog.md) : 개발 및 기능 구현 공식 작업 일지 (2026-12-30 v2.21.0 최신화)
- [`docs/GITHUB_GUIDE.md`](./GITHUB_GUIDE.md) : 깃허브 연동, .gitignore 격리 규칙 및 CI/CD 자동 배포 가이드 (v2.21.0 최신화)
- [`docs/MOBILE_GITHUB_GUIDE.md`](./MOBILE_GITHUB_GUIDE.md) : 모바일 APK 및 PWA 단일 리포지토리 배포 가이드 (v2.21.0 최신화)
- [`docs/A4_REPORT_ENGINE_SPEC.md`](./A4_REPORT_ENGINE_SPEC.md) : A4 규격 최적화 PDF 보고서 및 브라우저 제어 기술 명세서
- [`docs/FILE_STRUCTURE_GUIDE.md`](./FILE_STRUCTURE_GUIDE.md) : 프로젝트 파일 및 디렉토리 상세 명세서 (2026-12-30 v2.21.0 반영)
- [`docs/GRID_IP_SCANNER_2.md`](./GRID_IP_SCANNER_2.md) : 서비스 개요, 기술 사양 및 사용자 매뉴얼 백서
- [`docs/VERSIONING_POLICY.md`](./VERSIONING_POLICY.md) : SemVer 3단계 버전 관리 규정 및 SSOT 26타깃 동기화 지침 (v2.21.0)
- [`docs/DISTRIBUTION_AND_TIER_STRATEGY.md`](./DISTRIBUTION_AND_TIER_STRATEGY.md) : 포터블 & 인스톨러 배포 전략 및 유료화 사양서
- [`docs/V3_FALSE_POSITIVE_GUIDE.md`](./V3_FALSE_POSITIVE_GUIDE.md) : AhnLab V3 오진 분석 및 화이트리스트 신청 가이드
- [`docs/DIGITAL_SIGNATURE_GUIDE.md`](./DIGITAL_SIGNATURE_GUIDE.md) : 테스트용 자가 서명(PowerShell) 가이드
- [`docs/SECURITY_REPORT.md`](./SECURITY_REPORT.md) : 보안 점검 및 암호화 검증 보고서 (2026-12-30 v2.21.0 최신화)
- [`docs/PROPRIETARY_TECHNOLOGY.md`](./PROPRIETARY_TECHNOLOGY.md) : 15대 핵심 독점 기술 및 코어 엔진 기술 명세서
- [`docs/OUI_DATABASE_SPEC.md`](./OUI_DATABASE_SPEC.md) : OUI 계층형 데이터베이스 및 이중 미러링 기술 명세서
- [`docs/PLATFORM_SEPARATION_GUIDE.md`](./PLATFORM_SEPARATION_GUIDE.md) : Android / Desktop / Web 플랫폼 분리 방향 가이드 (`services/platformCapabilities.ts`, CI 변경 감지)
- [`docs/PURE_NATIVE_DLL_INTEGRATION_GUIDE.md`](./PURE_NATIVE_DLL_INTEGRATION_GUIDE.md) : 순수 창작 네이티브 DLL 연동 및 Caller-Allocates 라이프사이클 종합 가이드
- [`docs/LICENSE_KR.md`](./LICENSE_KR.md) : 한국어 라이선스 전문
- [`docs/LICENSE.md`](./LICENSE.md) : 프로그램 이중 라이선스 계약서
