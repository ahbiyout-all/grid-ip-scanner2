# Grid IP Scanner2 파일 및 디렉토리 구조 명세서 (File Structure & Component Specifications)

본 문서는 **Grid IP Scanner2 (v2.21.0)** 프로젝트를 구성하는 모든 디렉토리와 파일의 역할, 세부 동작 원리, 상호 작용 관계 및 상용 빌드 프로세스에서의 사용처를 일목요연하게 정리한 공식 기술 구조 가이드입니다.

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
├── 📂 components/                  # React 개별 컴포넌트 폴더 (공용 27종 + app/ 3종 · topology/ 3종 · field-diagnostics/ 3종 + edition/community/ 4파일)
│   ├── 📂 app/                     # [v2.20.2] App.tsx 분해 서브모듈 3종 (GridCategoryAndDiffBars, DeviceInspectorBody, SourceAndSecurityModals)
│   ├── CidrBlockBar.tsx            # [v2.7.0] 가변 CIDR(/20~/30) 256호스트 /24 세그먼트 블록 전환 바
│   ├── ClassificationRulesModal.tsx # [v2.20.0] 11개 필드·3종 연산자 사용자 정의 장비 분류 규칙 관리자 & 4종 현장 프리셋 팩(kr_infra/security_cctv/office_print/ot_facility) 모달
│   ├── DeviceTableView.tsx         # [v2.7.0] 정렬·검색·일괄 체크박스 선택·L2 스위치/포트·인라인 별칭 편집 고밀도 테이블 뷰
│   ├── DeviceTimelineTab.tsx       # [v2.7.0] 장치 상세 인스펙터용 접속·포트 변동 시계열 타임라인 탭 및 CSV 내보내기
│   ├── EngineConnectModal.tsx      # 모바일·원격 브라우저용 로컬 Go 스캔 엔진 엔드포인트 연결/테스트 모달
│   ├── ErrorBoundary.tsx           # React 렌더링 예외 격리 및 복구 안내 경계 컴포넌트
│   ├── FieldDiagnosticsModal.tsx   # [v2.18.0] 4탭 현장 네트워크 진단 센터(점검 실행·이력 비교·패치/단자함 라벨·제조사 TDR/DOM)
│   ├── 📂 field-diagnostics/       # FieldDiagnosticsModal 분리 탭 3종 (DiagnosticsHistoryTab, PortLabelsTab, VendorDiagnosticsTab)
│   ├── HeaderPingSummaryChart.tsx  # 헤더 상단 실시간 응답 지연 요약 미니 차트
│   ├── HeaderToolsMenu.tsx         # [v2.18.0] 데스크톱 헤더 통합 `보기·도구` 및 보조 모달/설정 바로가기 드롭다운
│   ├── HelpUpdateModal.tsx         # 도움말, 버전 정보 및 업데이트 확인 통합 모달
│   ├── HubLocatorAndDistancePanel.tsx # [v2.19.0] 제조사별 TDR 케이블 진단 CLI 복사 패널 (UDP LED 비콘/RTT 거리 대역 제거)
│   ├── IPCell.tsx                  # 16x16 그리드 개별 IP 상태, 지연시간(RTT) 히트맵 틴팅·수치 표기, Diff 뱃지, Proxy-ARP, 9대 심층 텔레메트리 배지 & 일괄 선택 셀 컴포넌트
│   ├── IpPortComboBar.tsx          # IP/포트 빠른 검색·연결 콤보 바
│   ├── InterfaceExplorerModal.tsx  # 전체 물리/가상/VPN 네트워크 어댑터 탐색 및 서브넷 원클릭 전환 모달
│   ├── MultiSubnetBar.tsx          # 온디맨드 다중 서브넷/VLAN 전환 바, 활성 VLAN Tag ID 인디케이터 & 순차 Batch Sweep 컨트롤
│   ├── NativeModulesModal.tsx      # [v2.19.0] 2대 활성 C 네이티브 DLL 엔진 & 3대 Go 내장 엔진(`Npcap`/`내장 PktMon`/관리자 승격) 진단 콘솔
│   ├── PreferencesTrayModal.tsx    # 환경설정, 자율 트레이 요약, 스케줄러 제어, DND/이벤트 알림 정책, 접이식 OS 도구 모달
│   ├── ProFeatureLockedModal.tsx   # PRO/Enterprise/에디션 기능 안내 모달
│   ├── QuickConnectModal.tsx       # Listening Ports 클릭 시 포트별 권장 프로토콜(아이콘/뱃지)·URI 복사·원격 실행 모달
│   ├── RttSparkline.tsx            # 기기별 실시간 RTT 지연 추이 SVG 미니 스파크라인 차트
│   ├── SiteLocationModal.tsx       # [v2.21.0] 장소·이동 작업공간 관리 모달 (독립 상태 스냅샷 전환, 복제/빈 공간 생성, 게이트웨이 MAC 식별, 1클릭 현재 망 정렬, JSON 번들 내보내기/가져오기)
│   ├── TextScaleControl.tsx        # [v2.7.0] 앱 전체 UI·그리드·테이블 85%~130%(5% 단위) 통합 글자 배율 컨트롤 & 마이그레이션 유틸리티
│   ├── TopologyInspectorPanel.tsx  # [v2.18.0] 선택 노드·링크용 우측 컨텍스트 인스펙터(패치 라벨 양방향 편집, PoE/CRC/플랩/MAC 이동 상세, 참고 등급·감시 태그 배지, 원클릭 대응, 실제 L3 Traceroute)
│   ├── TopologyMapView.tsx         # [v2.20.2] 4,485줄 경량화 — topology/ 서브모듈 3종 분리 + React.lazy 내부 모달 분할 + `topologyCanvasUtils` + SVG 펄스 오브/발광 건강 링 + VLAN ID 드롭다운 + 타임라인 재생·비교 스크러버
│   ├── 📂 topology/                # [v2.20.2] TopologyMapView 분해 서브모듈 3종 (TopologyMobileAndCaptureBar, TopologySvgEdgeLayer, TopologyFloatingOverlays)
│   ├── TrafficSparkline.tsx        # [v2.13.0] SNMP 포트 실시간 처리량 SVG 스파크라인 및 평균 초과 펄스 전환 차트
│   ├── UnmanagedHubModal.tsx       # [v2.18.0] 휴리스틱 참고 힌트 기반 비관리형 허브 수동 배치·중간 경로 편집 모달
│   └── UpdateModal.tsx             # GitHub Releases 실시간 업데이트 센터 안내 및 다운로드 모달
│
├── 📂 constants/                   # [v2.18.0] 앱 전역 기본값 및 다국어 리소스
│   └── appDefaults.ts              # `translations`(ko/en 232키), `DEFAULT_PREVIEW_INTERFACES`, `formatLocalDateFilename`, `isClientTrayDndActive`
│
├── 📂 hooks/                       # 공용 React 커스텀 훅 폴더
│   └── useSnmpBackgroundPolling.ts # 백그라운드 SNMP 포트 트래픽/CRC·오류 델타 폴링, 링크 플랩/MAC 이동 감지, 치명적 장애 시 `[INCIDENT]` 자동 스냅샷 훅
│
├── 📂 services/                    # 비즈니스 로직 및 코어 엔진 서비스 폴더 (50종)
│   ├── apiConfig.ts                # 백엔드 API 베이스 URL, 자동 엔진 탐지(`probeEngineInfo`) 및 `safeTimeout` 타임아웃 가드 유틸리티
│   ├── appleModelCatalog.ts        # [v2.20.0] Bonjour/mDNS Apple 하드웨어 모델 ID(iPhone/iPad/Mac/AppleTV/HomePod) 정밀 모델·OS·카테고리 매핑 카탈로그
│   ├── cidrUtils.ts                # [v2.7.0] 가변 CIDR(/20~/30) 파싱(4옥텟 엄격 검증), 256호스트 블록 분할, IPv4 수치 비교 유틸리티
│   ├── classificationRulesStore.ts # [v2.20.0] 사용자 분류 규칙 영구 저장·JSON 가져오기/내보내기·입력 정제 및 4종 현장 프리셋 팩 엔진
│   ├── clipboard.ts                # Clipboard API + 레거시 Fallback 클립보드 복사 유틸리티
│   ├── conflictDetector.ts         # IP/MAC 충돌 탐지, Gateway Proxy-ARP 비알림 분리 및 Soft Trust 알고리즘
│   ├── deviceAliasManager.ts       # [v2.17.1] 사용자 장치 별칭·메모 관리 및 중첩 POST 경합 방어형 삭제 Tombstone 동기화 저장소
│   ├── deviceCategoryOverrideStore.ts # [v2.17.1] 수동 장치 분류 오버라이드(MAC 우선·IP 폴백) + 중첩 POST 경합 방어형 Tombstone 양방향 동기화 저장소
│   ├── deviceTelemetryUtils.ts     # 기기별 실시간 RTT 추이·포트 장애 진단 임계치 계산 유틸리티
│   ├── fieldDiagnosticsHistoryStore.ts # [v2.17.1] AutoTest/링크 품질 진단 이력 영구 동기화(오프라인 삭제 Tombstone·재전송 필터링) 및 스냅샷 비교(A→B Diff) 엔진
│   ├── fieldDiagnosticsService.ts  # [v2.18.0] AutoTest·링크 품질 테스트 API 클라이언트 및 라벨 포함 성적서(HTML/JSON v2/요약) 생성기 (`reportSharedUtils.escapeHtml` 공유)
│   ├── incidentResponseService.ts  # [v2.18.0] 비파괴 호스트·포트 감시 태그 저장·타임스탬프 Tombstone 양방향 동기화(`grid:quarantine-tags-updated`) 및 자동 스냅샷 쓰로틀 판단 서비스
│   ├── portLabelStore.ts           # [v2.17.1] 포트별 패치 패널·단자함·케이블 라벨 영구 저장소, 타임스탬프 Tombstone 양방향 동기화 및 수식 안전 CSV 내보내기
│   ├── securityScoreService.ts     # [v2.18.0] 고위험 포트·장애 지표 기반 0–100(`A–F`) 보안 참고 지표 및 ko/en 개선 권고 산출기
│   ├── siteLocationManager.ts      # [v2.21.0] 장소별 작업공간 격리 저장(스캔·서브넷·별칭·신뢰장치·스냅샷·레이아웃), 게이트웨이 MAC 지문 식별, 실시간 망 이동 감지 및 프로토타입 안전 JSON 번들 입출력 서비스
│   ├── slaAnalyticsService.ts      # [v2.18.0] 24시간 롤링 윈도우 스위치·포트 SLA 참고치, 반복 장애 TOP N 분석 및 수식 안전 CSV 내보내기
│   ├── switchHealthAnalytics.ts    # [v2.12.0] 스위치 포트 PoE·오류·EtherLike FCS/Align/LateColl·Half-Duplex·광 DDM·캐시 TDR 결함 분석기
│   ├── hubDistanceAndLocatorUtils.ts # [v2.19.0] 엄격 IPv4 검증, 제조사별 TDR 케이블 진단 CLI 가이드 및 홉 카운트 유틸 (UDP LED 비콘/RTT 거리 추정 제거)
│   ├── localAttachmentService.ts   # [v2.10.3] 패시브 LLDP/LLDP-MED/CDP/EDP/FDP/MNDP · SNMP FDB · 비관리형 허브 · 다중 홉 업링크 체인(`uplinkChain`) 통합 내 접속 포트 추론 서비스
│   ├── multiSubnetManager.ts       # 다중 서브넷/VLAN 프로필, 대역별 독립 결과 캐시 & 교차 대역 KPI 집계 서비스
│   ├── nativeModulesService.ts     # 네이티브 DLL 진단, 토폴로지 맵/가드, 패킷 텔레메트리, 서브넷 탐색 및 트레이 API 클라이언트
│   ├── ouiClassifier.ts            # [v2.20.0] OUI + Apple HW ID + SNMP OID 하위 트리 + WSD/SMB/TLS/HTTP 다중 신호 시맨틱 분류, LAA 랜덤 MAC 역추적 & 사용자 규칙 엔진 연동
│   ├── platformCapabilities.ts     # [v2.20.1] Android / Desktop(Go·Electron) / Web 런타임 기능 플래그 단일 진실 공급원(SSOT)
│   ├── productFingerprintCatalog.ts # [v2.20.0] 확장 IANA PEN · 38+ `SNMP_PRODUCT_OID_PREFIXES` 최장 접두사 판별 · `RECOG_STYLE_PRODUCT_PATTERNS` · WSD/SMB 제품 지문 카탈로그
│   ├── remoteActionService.ts      # 원격 진단 및 제어 액션 서비스 (IPv4/포트 엄격 검증 · 501 폴백 분리 & 안전 SSH 호출)
│   ├── reportSharedUtils.ts        # [v2.18.0] 리포트 공통 상수·이스케이프·수식 무력화·경로 역탐색 방지 파일명·Base64·컬럼 헬퍼 통합 모듈
│   ├── reportBasicService.ts       # [v2.20.0] Free 티어용 16×16 Excel Grid(`.xlsx` 단일화)·표준 보고서·9대 텔레메트리 JSON/CSV 생성기 (`reportSharedUtils` 재수출)
│   ├── reportGenerator.ts          # [v2.18.0] A4 최적화 스마트 페이지네이션 PDF/HTML 엔진 (다중 페이지 단일 DOM 대입 적용)
│   ├── scanSessionPersistence.ts   # [v2.10.5] 트레이 최소화/창 복원용 스캔 결과·필터·서브넷 세션 저장 및 58 KiB Beacon 컴팩션 직렬화 서비스
│   ├── snmpHistoryStore.ts         # [v2.17.1] 장비별 비비밀 SNMP 텔레메트리 스냅샷 영구 저장(`/api/snmp/history` + 오프라인 삭제 Tombstone)·기간 비교·보고서 건강/비교 집계·CSV 내보내기
│   ├── snmpPollScheduler.ts        # [v2.13.0] 백그라운드 SNMP 포트 트래픽 자동 폴링 주기 계산 및 스위치 스케줄러
│   ├── snmpTrafficMonitor.ts       # [v2.17.0] 포트 대역폭/CRC·오류·드롭 델타, 링크 플랩/MAC 이동 감지, 상위 업링크 보존 VLAN 필터 및 PoE·CRC 오버레이 평가기
│   ├── switchVendorCatalog.ts      # [v2.11.0] 검증된 글로벌 스위치 제조사·IANA PEN DB(약 50종, EFM `12874` 교정, 최장 별칭 우선 매칭, TDR CLI 템플릿)
│   ├── timelineService.ts          # [v2.7.0] 단말별 접속·포트 변동 타임라인 조회/요약/정리/CSV 내보내기 서비스
│   ├── topologyCanvasUtils.ts      # [v2.19.0] 토폴로지 카메라·노드 반경·3차 베지어 기하 유틸 (입자 프리셋/속도 제거)
│   ├── topologyGraphBuilder.ts     # [v2.9.0] 다단계 L2/L3 토폴로지 빌더(LLDP 스위치 체인·SNMP FDB 물리 포트·하이퍼바이저↔VM·L3 홉·비순환 BFS·보안 상관 병합·실제 Traceroute 홉 오버레이 병합)
│   ├── topologyLayoutEngine.ts     # [v2.9.0] Reingold-Tilford 서브트리 계층형/그룹형/방사형 레이아웃, 16+자식 축약·경로 추적, RTT 히트맵, 독립 SVG·2x PNG·미니맵 PNG 내보내기
│   ├── topologyLayoutStore.ts      # [v2.9.0] `subnet:vlan:layoutMode` 스코프별 수동 드래그 배치 및 허브 접기/펼치기 `localStorage` 영구 저장소 (최대 40개 스코프 LRU)
│   ├── topologySearchAndFaultUtils.ts # 토폴로지 즉시 검색/점프, 장애·경고 경로 하이라이트 및 키보드 이동 계산 유틸리티
│   ├── topologyTimelineReplay.ts   # [v2.15.0] 텔레메트리·경보 이력 30초 버킷 타임라인 프레임 생성 및 실시간 대비 스위치별 델타 비교 엔진
│   ├── topologyTracerouteService.ts# [v2.9.0] 실제 L3 Traceroute(`/api/topology-traceroute`) 및 실시간 경유 홉 RTT 재진단(`/api/topology-hop-probe`) API 클라이언트 (`AbortController` 지원)
│   ├── unmanagedHubDiscovery.ts    # [v2.12.0] 물리 계층 이상 신호 가중치 및 유사 장비 군집(`detectSimilarDeviceClusters`) 확장 비관리형 허브 탐색기
│   └── updateChecker.ts            # GitHub Releases API 조회 및 버전 비교 실시간 업데이트 체커
│
├── 📂 native_dll/                  # [v2.19.0] 순수 C99 2대 핵심 네이티브 가속 DLL 엔진 소스 (프로브·디스커버리·배너·OUI·지문·토폴로지 가드는 Go 통합)
│   ├── grid_port_iocp.c/.h         # Win32 IOCP+ConnectEx 다중 호스트 포트 스위프 (`PortScan_IocpMultiHostSweep`)
│   ├── grid_pcap_analyzer.c/.h     # Npcap + `Pcap_InspectPacketProfileJson` 패킷 텔레메트리·OS TTL·Live ARP 검증
│   └── build_all_dlls.bat          # MSYS2 GCC 정적 링크(`-static-libgcc`) 2대 DLL 빌드 스크립트
│
├── 📂 docs/                        # 시스템 및 프로그램 공식 기술 문서 허브 (2026-12-28 v2.20.0 최신화, 구형 스펙 10종 제거)
│   ├── README.md                   # 문서 저장소 총괄 가이드 및 색인 목차
│   ├── GOOGLE_BLOGGER_POST.md      # 구글 블로거 포스팅 가이드 ([작성 모드 (서식 있는 텍스트)])
│   ├── GOOGLE_BLOGGER_POST.html    # 구글 블로거 포스팅 가이드 ([HTML 편집 모드] 전용 소스)
│   ├── GITHUB_GUIDE.md             # 깃허브 연동, .gitignore 규칙 및 CI/CD 자동 배포 가이드
│   ├── SCHEDULED_SCAN_SPEC.md      # 정기 자동 스캔 스케줄러, PDF/Excel 자동 보고서·일시정지 및 트레이 연동 명세서
│   ├── SNAPSHOT_DIFF_SPEC.md       # 딥 스냅샷 비교 엔진 v2 및 1:1 대조 스튜디오 명세서
│   ├── MOBILE_GITHUB_GUIDE.md      # 모바일 APK 및 PWA 단일 리포지토리 배포 가이드
│   ├── WorkLog.md                  # 개발 및 기능 구현 공식 작업 일지 (2026-12-30 v2.21.0 최신화)
│   ├── VERSIONING_POLICY.md        # SemVer 3단계 버전 관리 규정 및 SSOT 26대 타깃 동기화 지침
│   ├── PATCH_NOTE.md               # 기능 추가 및 패치 이력 (2026-12-30 v2.21.0 최신화)
│   ├── PLATFORM_SEPARATION_GUIDE.md # [v2.20.1] Android / Desktop / Web 단계적 분리 가이드 및 API 계약 매트릭스
│   ├── GRID_IP_SCANNER_2.md        # 서비스 개요 및 제품 설명서 백서
│   ├── SECURITY_REPORT.md          # 보안 점검 및 암호화 검증 보고서 (2026-12-29 v2.20.1 반영)
│   ├── FILE_STRUCTURE_GUIDE.md     # [본 문서] 파일 구조 및 디렉토리 상세 명세서
│   └── LICENSE.md                  # 프로그램 이중 라이선스 및 준수 명세 계약서
│
├── 📂 installer/                   # Windows 정식 인스톨러 패키징 툴체인
│   ├── Grid_IP_Scanner2_Dedicated_Setup.iss # Inno Setup 6 인스톨러 (2대 핵심 DLL 분리 배치, 선택적 Npcap OEM 슬롯, 포그라운드 무클릭 자동 제거)
│   ├── build-installer.js          # 버전 자동 동기화 및 인스톨러 빌드 오케스트레이터
│   └── setup_builder.go            # 스탠드얼론 Go 자체 압축해제 설치 빌더(Zip-Slip 격리·System32 절대경로·CreateTemp 적용)
│
├── 📂 public/                      # 브라우저 정적 에셋 폴더
│   ├── favicon.ico / icon.ico      # 멀티레이어 고해상도 아이콘 (16~256px)
│   ├── logo.png                    # 풀 블리드(Full-Bleed) 공식 대표 로고 이미지
│   └── manifest.json               # PWA 모바일 웹 매니페스트
│
├── 📝 App.tsx / index.css / index.html / types.ts / vite-env.d.ts # React 19 + Tailwind v4 코어 (`App.tsx` 8,458줄 + `components/app/` 3종 분리, 통합 배율 85%~130%, 단일 창 전체화면 토폴로지)
├── ⚡ main.js / preload.js         # Electron 데스크톱 메인 프로세스(`isTrustedIpcSender` IPC 프레임 검증, 셸리스 `execFile` OS 유틸리티, 트레이 제어)
├── 🐹 main.go / pure_go_engines.go / engine.go / name_resolver.go / edition_types.go / edition_community.go / edition_commercial.go # Go 병렬 백엔드, Go 내장 OUI/지문/토폴로지 가드 통합(`pure_go_engines.go`), ONVIF WSD 파서 수정 & 오픈 포트 Deep-Probe, IANA PEN 맵 & 능동 UDP 161 SNMP 스위치 발굴, 로컬 오리진 가드, 엄격 JSON 검증
├── 🐹 category_overrides_api.go    # [v2.11.0] 수동 장치 분류 오버라이드 영구 동기화 API (`GET/POST /api/category-overrides`, 20종 허용 목록·엄격 JSON·원자적 파일 저장)
├── 🐹 diagnostics_history_api.go   # [v2.12.0] AutoTest·링크 품질 이력 영구 저장 API (`GET/POST/DELETE /api/diagnostics-history`, 최대 200건, 원자적 저장)
├── 🐹 field_diagnostics.go         # [v2.11.0] 원클릭 AutoTest(`/api/autotest`)·경량 링크 품질(`/api/link-quality`, 손실률/지터/P95/MTU) 진단 엔진
├── 🐹 port_labels_api.go           # [v2.12.0] 포트별 패치 패널·단자함·케이블 라벨 영구 저장 API (`GET/POST /api/port-labels`, 최대 2,048건)
├── 🐹 quarantine_tags_api.go       # [v2.16.0] 비파괴 격리감시 태그 영구 저장 및 자동 만료(TTL) API (`GET/POST /api/quarantine-tags`, 최대 1,024건·1MB)
├── 🐹 snmp_history_api.go          # [v2.13.0] 비비밀 SNMP 트래픽·장애 텔레메트리 스냅샷 영구 저장 API (`GET/POST/DELETE /api/snmp/history`, 최대 500건, 원자적 교체)
├── 🐹 unmanaged_hub_discovery.go   # [v2.19.0] ARP MAC 이상 징후 분류·비관리형 허브 탐색기 (RTT 군집 휴리스틱 제거)
├── 🐹 l2_lldp_listener.go / l2_lldp_capture_*.go / pktmon_windows.go / pktmon_parser.go # Free 패시브 LLDP/LLDP-MED/CDP/EDP/FDP & 무드라이버 MikroTik MNDP(UDP 5678), Windows 내장 서명 `PktMon` 커널 L2 캡처·Win32 `IcmpSendEcho` 무드라이버 텔레메트리 폴백, 120s TTL L2 링 버퍼 캐시 & 30초 집중 청취(`/api/l2-neighbors/probe`)
├── 🐹 topology_traceroute.go       # [v2.9.0] 크로스플랫폼 L3 Traceroute 실행/파싱, 엄격 JSON 입력 검증 및 실시간 홉 도달성 프로브 API (`/api/topology-traceroute`, `/api/topology-hop-probe`)
├── 🐹 cidr_engine.go               # [v2.7.0] 가변 CIDR(/20~/30) 파싱·청킹 스캔 플래너
├── 🐹 timeline_store.go            # [v2.7.0] JSONL/JSON 기반 단말 접속·포트 변동 시계열 타임라인 DB (호스트명/제조사 변경 요약 분리)
├── 🐹 tray_engine.go               # Go 자율 백그라운드 트레이 엔진(10초 단일 타임아웃 스윕, 이벤트 쿨다운/DND, 스케줄러, `/api/ui-session` UTF-8 룬 안전 절단·깊은 복사 세션 브리지, 엄격 JSON 검증 HTTP API)
├── 🐹 native_modules_bridge.go / native_modules_bridge_other.go / pktinspect_other.go # 경로 고정 `LoadLibraryExW` C-DLL 브리지, 캡처 백엔드 진단(`activeCaptureBackend`/`isAdmin`/`pktmonAvailable`) & 무드라이버 ICMP/TCP 패킷 검사 폴백
├── 🐹 utils_windows.go / utils_other.go # Win32 ARGB 배지 HICON, SCM 서비스(`--service`), 풍선 알림, Close-to-Tray, 5단계 런처(450ms 프로필 락 재시도), 패시브 ICMP Echo TTL/OS 힌트 추출, `EnumWindows` 토폴로지 창 포커스 복원, 외장 드라이브 안전 콘솔 실행기(`CreateProcessW`)
├── 📱 android/.../MobileEngineServer.java # Android 내장 HTTP/SSE 로컬 엔진 (UTF-8 바이트 프레이밍·오리진/IPv4 검증, `/api/device/deep-probe` SSRF 허용 목록 프로브·HTTP 헤더·SSH 배너·`/api/category-overrides`·`/api/diagnostics-history`·`/api/port-labels`·`/api/banner-grab`·`/api/packet-inspect` 포함)
├── 🧪 tests/*.test.ts (`node:test` 175건) · src/__tests__/*.test.{ts,tsx} (Vitest + RTL 6파일 48건) & Go 단위 테스트 (`vitest.config.ts`, `siteLocationManager.test.tsx`, `freeReportExports.test.tsx`, `platformCapabilities.test.ts`, `gridScanningEngine.test.ts`, `deviceClassification.test.ts`, `conflictDetector.test.ts`, `IPCell.test.tsx`, `productCatalogAndRulesUnit.test.ts`, `main_test.go`, `*_test.go`)
├── 📝 master_oui.txt               # 9만여 건의 가공된 IEEE/Wireshark OUI 로컬 정적 데이터베이스
├── 🛠️ build-win.js / scripts/      # SSOT 26타깃 동기화(`sync-version.js --check`), 패키징(`package-portable.js`, `package-mobile.js`, `package-android.js`), 배포(`build-distribution.js`), 업데이터(`auto-update.bat`) & 2-DLL 빌드
├── ⚙️ vite.config.ts / vitest.config.ts # [v2.20.1] 프론트엔드 벤더 코드 스플리팅(`manualChunks`), `React.lazy` 동적 청크 분할, Vitest + jsdom 설정
└── ⚙️ package.json / go.mod / winres.json # 의존성 및 v2.21.0 메타데이터
```

---

## 🛠️ 2. 개별 파일 상세 명세 및 동작 원리

### 💻 2-1. 프론트엔드 계층 (Frontend Layer)

#### 📝 `App.tsx` & 모달·뷰 분리 구조 (`components/*.tsx`)
* **역할**: 프론트엔드의 4대 메인 뷰(`grid` / `table` / `topology` / `diff`), 테마 선택(Dark/Gray/White/Beige) 관리, 실시간 헤더 활성 장치 카운터(`header-active-count` / `mobile-header-active-count`), 그리드 지연시간(RTT) 히트맵 모드(`gridHeatmapMode` + `gridHeatmapStats`), 모바일 카메라 노치 안전 여백(`--mobile-notch-offset`), 실시간 SSE 스트리밍 수신 및 버퍼링 제어, 세부 IP 프로필 사이드바·드로어, 다중 서브넷/VLAN 캐시 전환·순차 Batch Sweep 및 Go/Electron 트레이 양방향 상태 동기화를 전담합니다.
* **컴포넌트 분리**: 다단계 L2/L3 토폴로지 워크스페이스(`TopologyMapView.tsx` + `TopologyInspectorPanel.tsx` + `services/topologyGraphBuilder.ts` + `services/topologyLayoutEngine.ts` + `services/topologyLayoutStore.ts` + `services/topologyTracerouteService.ts`), 다중 서브넷 바·통합 대시보드(`MultiSubnetBar.tsx`, `MultiSubnetModal.tsx`), 포트 빠른 연결 모달(`QuickConnectModal.tsx`), 모바일 엔진 연결 모달(`EngineConnectModal.tsx`), 통합 보고서 센터(`ReportCenterModal.tsx`), 환경설정·트레이(`PreferencesTrayModal.tsx`), 도움말/업데이트(`HelpUpdateModal.tsx`), 어댑터 탐색기(`InterfaceExplorerModal.tsx`), 라이선스(`LicenseModal.tsx`), PRO 잠금 안내(`ProFeatureLockedModal.tsx`)를 독립 컴포넌트로 분리했습니다.

#### 📝 `components/PreferencesTrayModal.tsx` & `tray_engine.go` & `utils_windows.go`
* **역할**: Windows 네이티브 트레이(`Shell_NotifyIconW`)·SCM 서비스(`GridIPScannerService`)·Electron 트레이·웹 UI 간의 양방향 제어 허브입니다.
* **주요 동작**:
  - **동적 배지 아이콘 & 요약 메뉴**: `standby`/`watching`/`scanning`/`alert` 상태에 따른 32×32 ARGB 동적 배지 `HICON` 생성 및 실시간 상태 요약.
  - **자율 감시 & 조용한 시작(`--tray`)**: UI 창 종료 또는 `--tray` 부팅 시 Go 엔진이 10초 주기로 자율 스윕·만기 스케줄을 수행.
  - **Windows SCM 서비스(`--service`)**: `advapi32.dll` Service Control Dispatcher를 통해 Session 0 서비스 상태(`running`/`stopped`/`not_installed`) 정확 제어.
  - **고도화 알림 정책**: 신규 침입·IP 충돌·대량 오프라인 급감 이벤트 필터링, 쿨다운 중복 억제, 상시/30분 일시 해제/야간 예약 방해금지(DND), 접이식 Windows 레거시 도구(`flushdns`, `ncpa.cpl`, `firewall`) 제공.

#### 📝 `components/ReportCenterModal.tsx`, `services/reportCenterService.ts`, `services/reportGenerator.ts`
* **역할**: **Free 티어 16×16 Excel Grid(`.xlsx`)·CSV·JSON·Markdown**과 **Pro+ 전체 보고서 8시트 Excel 통합문서(`PoE_CRC_Health`·`Period_Compare` 포함)·A4 PDF 보안 감사 보고서·인쇄/그리드 HTML** 및 스냅샷 비교 흐름을 통합한 전용 리포팅 센터입니다.
* **주요 동작**:
  - **티어별 Excel(`.xlsx`) 생성**: Free 티어에서는 `Grid_16x16` 시트만 생성(`GridIPScanner2_Grid_*.xlsx`)하고, Pro+에서는 `1_Summary`, `2_Grid_16x16`, `3_Device_Inventory`, `4_Security_Audit`, 조건부 `5_Snapshot_Diff` 전체 보고서 시트를 포함한 풀 통합문서(`GridIPScanner2_FullReport_*.xlsx`)를 생성합니다.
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

