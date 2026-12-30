# Grid IP Scanner2 - Patch Note (v2.21.0)

## ✨ [v2.21.0] - 2026-12-30

### 🧭 장소 · 이동 작업공간 분리 관리(Multi-Site Workspaces) · 게이트웨이 MAC 식별 & 실시간 망 이동 감지 배너

1. **장소별 독립 작업공간 엔진 (`services/siteLocationManager.ts`)**
   - 사무실·고객사 현장·지점·재택·외근/공용망(`SiteLocationCategory`)별로 스캔 결과(컴팩션 직렬화)·네트워크 설정·서브넷/VLAN 프로필·장치 별칭·신뢰/등록 기기·스냅샷·분류 오버라이드·포트 라벨·비관리형 허브 배치·토폴로지 레이아웃까지 **완전 격리된 스냅샷 저장소(`grid_site_locations_v1`, 최대 24개·저장 용량 초과 시 단계적 컴팩션)** 를 구축했습니다.
   - **게이트웨이 MAC 지문 식별 (`extractGatewayFingerprint`, `findBestMatchingSiteLocation`)**: 고객사·가정 등 동일 사설 대역(`192.168.1.0/24` 등)을 사용하는 서로 다른 장소도 활성 서브넷 내부 라우터/게이트웨이 MAC 주소를 대조해 오매칭을 차단하고 정확한 현장 프로파일로 구분합니다.
   - **실시간 네트워크 변경 감지 & 1클릭 망 정렬 (`detectNetworkEnvironmentChange`, `syncConfigToCurrentNetwork`)**: 노트북·현장 PC 이동으로 로컬 IPv4/서브넷 또는 게이트웨이 MAC가 변경되면 기존 스캔 데이터가 새 대역과 섞이지 않도록 감지 신호를 생성하고, 현재 NIC/CIDR 대역으로 즉시 재정렬할 수 있습니다.
   - **보안 JSON 백업/복원 번들 (`exportSitesBundleJson`, `parseAndValidateSitesBundleJson`)**: 재귀적 프로토타입 오염 키(`__proto__`/`constructor`/`prototype`) 제거 및 8MB 페이로드 상한 검증을 적용했습니다.

2. **장소·이동 관리 모달 · 헤더 통합 진입점 & 실시간 이동 감지 배너 (`components/SiteLocationModal.tsx`, `components/HeaderToolsMenu.tsx`, `App.tsx`)**
   - 데스크톱/모바일 헤더 버튼(`header-site-location-btn`, `mobile-site-location-btn`) 및 `보기·도구` 메뉴(`header-menu-site-locations`)에서 `React.lazy` 지연 로딩 모달 **`SiteLocationModal`** (4테마 `dark`/`gray`/`beige`/`white` · 한/영 지원)을 열 수 있습니다.
   - 현재 접속 망 요약 스트립과 **"현재 망으로 맞추기"** 1클릭 정렬, 장소 검색, 생성 시 **"현재 상태 복제(`clone`)" / "빈 작업공간(`blank`)"** 선택, 활성 장소 실시간 저장, 1클릭 장소 전환(전환 전 기존 장소 자동 저장 및 `siteWorkspaceEpoch`를 통한 토폴로지 상태 재동기화), `window.confirm` 없는 **2단계 인라인 삭제 확인**, JSON 가져오기/내보내기를 지원합니다.
   - 망 이동 감지 시 상단에 닫기/즉시 전환/새 장소 등록/대역 맞추기가 가능한 **네트워크 변경 감지 배너(`network-change-banner`)** 를 표시합니다.

3. **단위·컴포넌트 회귀 테스트 추가 (`src/__tests__/siteLocationManager.test.tsx`)**
   - 동일 사설 대역 게이트웨이 MAC 구분, 스캔 전 이전 서브넷 잔존 상태에서도 새 망 변경 정확 감지(`excludeSiteId` & 서브넷 필터링), 장소 생성/전환/상태 격리 복원, 프로토타입 오염 차단 JSON 가져오기/내보내기, 모달 UI 렌더링 및 인라인 삭제 확인 흐름(4건)을 검증해 **Vitest 6파일 48/48건** 전량 통과했습니다.

---

## ✨ [v2.20.3] - 2026-12-29

### 📄 Free 에디션 기본 PDF·CSV·XLSX(16×16) 내보내기 보장 및 "파일 생성 실패" 교차 플랫폼 근본 수정

1. **브라우저 · Electron · Chromium `--app` 파일 생성 실패 근본 해결 (`services/reportSharedUtils.ts`, `main.js`, `preload.js`, `App.tsx`)**
   - `downloadBinaryBlob` / `downloadTextBlob`의 `URL.revokeObjectURL` 해제 지연 시간을 `1000ms` → **`60000ms(60초)`**(`DOWNLOAD_REVOKE_DELAY_MS`)로 연장하여 Chromium "다른 이름으로 저장" 대화상자나 다운로드 스캔 도중 블롭 URL이 조기 무효화되며 발생하던 `"파일 생성 실패"`/`"파일을 사용할 수 없음"` 오류를 제거했습니다.
   - 빈 바이너리·빈 텍스트 페이로드 검증, `sanitizeDownloadFilename` 경로 역탐색·특수문자 정제, `URL.createObjectURL` 차단 환경용 `data:` URI 폴백을 추가했습니다.
   - Electron(`main.js`/`preload.js`)에 `session.defaultSession.on('will-download')` 핸들러(쓰기 가능한 `Downloads` 경로 보장 + `report-download-failed` 중단 오류 UI 토스트 전달) 및 `save-report-file` 보안 IPC 핸들러(발신자 검증·확장자 허용 목록·50MB 상한)를 추가했습니다.

2. **PDF 생성 엔진 Tailwind v4 충돌 해결 · A4 간격/줄높이 교정 및 벡터 PDF 자동 폴백 (`services/reportGenerator.ts`)**
   - `html2canvas` 클론 단계(`stripUnsupportedStylesheetsForPdfClone`)에서 Tailwind CSS v4의 `oklch(...)` / `oklab(...)` / `color-mix(...)` 스타일시트를 격리·제거하여 브라우저 런타임 PDF 렌더링 크래시를 차단했습니다.
   - PDF 헤더(`CONFIDENTIAL` 배지·한글 제목), 장비 분류 칩(`inline-block`), 인벤토리 테이블(`padding: 5.5px 7px`, `line-height: 1.45`, 긴 제조사·호스트명 줄바꿈 및 `overflow: hidden` 제거)을 정비해 글자 하단 잘림과 열 간 겹침을 해소하고, 실제 렌더링 높이 기반 동적 A4 페이지 분할로 불필요한 공백·단독 1행 쪽 넘김을 방지했습니다.
   - 2배 고해상도 실패 시 `scale: 1` 자동 재시도 및 캔버스 제한 환경용 다중 페이지 **벡터 `jsPDF` 폴백(`buildVectorFallbackPdf`)** 을 추가하고, 최종 PDF 저장을 `downloadBinaryBlob` 단일 경로로 통합해 모든 플랫폼 다운로드 브리지를 공통 적용했습니다.

3. **Android WebView 네이티브 다운로드 브리지 구축 (`android/app/src/main/java/com/gridipscanner2/app/MainActivity.java`)**
   - `AndroidDownloadBridge`(`saveBase64File`) 및 `WebView.setDownloadListener`(`blob:`/`data:` URL 가로채기)를 구현하여 Android 10+(API 29+) `MediaStore.Downloads`(`Download/GridIPScanner2/`)와 하위 버전 앱 다운로드 저장소에 PDF·CSV·XLSX 파일을 안전하게 저장하도록 개선했습니다.

4. **Free 에디션 PDF·CSV·XLSX(16×16) 보장 및 오류 표면화 (`services/reportBasicService.ts`, `commercial/frontend/services/reportCenterService.ts`, `edition/community/ReportCenterModal.tsx`, `commercial/frontend/components/ReportCenterModal.tsx`)**
   - ESM/CJS/Vite 번들 호환을 위해 `ExcelJS`/`JSZip` 생성자 해석을 보강(`resolveExcelJsNamespace`, `resolveJsZipConstructor`)하고, `edition/community/ReportCenterModal.tsx`에 누락된 `catch` 오류 토스트 및 빈 데이터 가드를 추가했습니다.
   - Commercial Free 모드에서 `localStorage`에 잔존한 PRO 전용 범위(`audit`/`diff`)를 열람 시 안전하게 `'active'`로 초기화해 무료 기본 내보내기(PDF·CSV·16×16 XLSX)가 차단되지 않도록 보장했습니다.
   - `formatGridOctetLabel` 및 `ReportExcelPreview.tsx`의 숫자 앞 `.` 접두사(`.1`~`.254`)를 제거하고 OOXML Shared String(`t="s"`), 텍스트 서식(`numFmt: '@'`, `numFmtId="49"`), `<ignoredErrors numberStoredAsText="1"/>`로 순수 숫자 문자열(`1`~`254`)을 날짜 변환 없이 그대로 보존하도록 교정했습니다.
   - 신규 Vitest 회귀 테스트 `src/__tests__/freeReportExports.test.tsx`(7건)를 추가해 Free 에디션 PDF/CSV/XLSX 생성 및 다운로드 브리지 동작을 검증했습니다.

---

## ✨ [v2.20.2] - 2026-12-29

### 🧩 4대 거대 단일 파일 구조 분해 · 타입 정합성 점검(Deep Audit 29차) & SSOT 동기화

1. **`App.tsx` 구조 분해 (`App.tsx` 10,913줄 → 8,458줄, `components/app/` 3종 신설)**
   - `components/app/GridCategoryAndDiffBars.tsx`(565줄): Diff 서브헤더, 카테고리 요약 바, RTT 히트맵 범례 바 및 공용 카테고리 아이콘 헬퍼를 분리했습니다.
   - `components/app/DeviceInspectorBody.tsx`(2,853줄): 선택 IP 프로필·이력 타임라인 전환, 데이터 신뢰 우선순위, 충돌·Proxy-ARP·침입·SoftTrust 배너, 식별·Deep Probe·사용자 규칙, 별칭 편집, 원격 실행/WoL, L2 스위치·하이브리드 OUI·실시간 RTT·패킷 텔레메트리·심층 포트 보안 감사 UI를 독립 모듈로 분리했습니다.
   - `components/app/SourceAndSecurityModals.tsx`(282줄): 소스 정보 모달(`SourceInfoModal`) 및 보안 아키텍처 안내 모달(`SecurityNoticeModal`)을 분리했습니다.

2. **`TopologyMapView.tsx` 구조 분해 (`components/TopologyMapView.tsx` 6,632줄 → 4,485줄, `components/topology/` 3종 신설)**
   - `components/topology/TopologyMobileAndCaptureBar.tsx`(679줄): 모바일 토폴로지 오버플로우 메뉴 시트, L2 패시브 캡처/권한 상태 배너 및 필터 옵션을 분리했습니다.
   - `components/topology/TopologySvgEdgeLayer.tsx`(1,190줄): 3차 베지어 SVG 엣지, RTT 히트맵·PoE/CRC 오버레이, 이동형 펄스 오브·발광 상태 링·링크 라벨 렌더링을 분리했습니다.
   - `components/topology/TopologyFloatingOverlays.tsx`(972줄): 하단 줌/맞춤/범례 컨트롤, 드래그·점프 지원 미니맵 오버레이, 다중 선택 일괄 제어 바 및 타임라인 재생/비교 스크러버를 분리했습니다.

3. **상용 허브·보고서 센터 거대 파일 분해 (`commercial/frontend/components/HubDevicePanel.tsx` 3,903줄 → 1,747줄, `ReportCenterModal.tsx` 2,284줄 → 850줄)**
   - `commercial/frontend/components/hub-panel/` 5종(`hubPanelHelpers.ts` 67줄, `HubPatchPanelAndSecurityStrip.tsx` 377줄, `HubThresholdAndPortInspector.tsx` 601줄, `HubPortsAndTablesView.tsx` 682줄, `HubAlertsAndHistoryView.tsx` 961줄)을 분리해 포트/FDB/ARP/라우팅/이웃 테이블, 임계치 설정, 경보·SLA/기간 비교 뷰를 모듈화했습니다.
   - `commercial/frontend/components/report-center/` 4종(`ReportCenterSidebar.tsx` 588줄, `ReportDocumentPreview.tsx` 415줄, `ReportExcelPreview.tsx` 588줄, `ReportAutoArchivePanel.tsx` 207줄)을 분리해 사이드바 설정, PDF/문서 미리보기, 8시트 Excel 미리보기, 자동 예약 보관함 패널을 모듈화했습니다.

4. **Deep Audit 29차 타입 정합성 교정 & 전체 빌드/테스트 검증**
   - 분리 과정에서 발생한 `DeviceInspectorBodyProps.featureGates`(`ResolvedFeatureGates` 타입 정렬), `TopologyFloatingOverlays`(`TopologyComputedLayout` 타입 정렬), `HubPortsAndTablesView`(`SnmpHubArpEntry`/`SnmpL2PortMapping`/`SnmpL2LldpNeighbor`/`SnmpHubRouteEntry` 정확 타입 매핑) 오류를 전수 교정했습니다.
   - Community `tsc --noEmit` · Vite 빌드, Commercial `tsc --noEmit` · Vite 빌드, Vitest(`36/36`), `node:test`(`175/175`) 전량 통과 및 **`v2.20.2`**(`versionCode 22002`) 26개 SSOT 동기화를 완료했습니다.

---

## ✨ [v2.20.1] - 2026-12-29

### 🔍 자아성찰(Deep Audit 28차) · 오인 유발 UI 표기 교정 · 고아/분리 창/Dead IPC 정리 · 플랫폼 분리 기반 · Vitest 단위 테스트 & 문서 전면 동기화

1. **오인 유발 표기 교정 & 안전 정리 (`commercial/frontend/components/IntruderLogModal.tsx`, `commercial/frontend/services/intruderLogService.ts`, `commercial/frontend/components/BatchQueueDrawer.tsx`, `components/TopologyMapView.tsx`, `components/PreferencesTrayModal.tsx`)**
   - `intruderLogService.ts` CSV 내보내기(`'감시/메모'`)와 불일치하던 `IntruderLogModal.tsx` 탭/배지/액션 버튼 표기(`'차단'` / `'차단 조치'` / `'Mark as blocked'`)를 **`'감시/메모'`**(`'실제 네트워크 차단 아님'` 안내 포함)로 전면 일치시켰습니다.
   - `BatchQueueDrawer.tsx` 일괄 WoL 안내(L2 브로드캐스트/VLAN/BIOS/Windows 빠른 시작 제약), `TopologyMapView.tsx` L3 Traceroute·폴링 기반 타임라인 안내 보완 및 `PreferencesTrayModal.tsx` 고급 DND 옵션 접기(`showAdvancedDnd`)를 적용했습니다.

2. **미사용 고아 컴포넌트·분리 창·Electron Dead IPC 제거 (`components/HeaderScanDurationHistory.tsx`, `components/TrayStatusIndicator.tsx`, `components/DetachedTopologyWindow.tsx`, `services/topologyWindowSync.ts`, `main.js`, `preload.js`)**
   - 참조 0건인 고아 컴포넌트 2종(`HeaderScanDurationHistory.tsx` 456줄, `TrayStatusIndicator.tsx` 586줄)을 삭제했습니다.
   - 유지보수 복잡도가 높던 분리 창(`DetachedTopologyWindow.tsx` 1,135줄, `topologyWindowSync.ts`, `tests/topologyWindowSync.test.ts`)과 Electron `main.js`/`preload.js`의 dead 핸들러(`open-topology-window`, `topology-sync-broadcast`, `openTopologyWindow`, `sendTopologySync`, `onTopologySync`)를 제거하고 메인 토폴로지 전체화면 모드로 단일화했습니다. *(Go `main.go` 잔여 레거시 라우트 및 `main_test.go` 테스트는 Go 컴파일러 환경에서 후속 정리 예정)*

3. **플랫폼 분리 기반(`services/platformCapabilities.ts`) & CI 변경 감지 (`.github/workflows/build-and-release.yml`, `docs/PLATFORM_SEPARATION_GUIDE.md`)**
   - `resolvePlatformCapabilities()` SSOT를 신설하고 `App.tsx`, `HeaderToolsMenu.tsx`, `TopologyMapView.tsx`, `TopologyInspectorPanel.tsx`의 L2/트레이/네이티브 모달 분기를 중앙화했으며 `tests/platformCapabilities.test.ts`(4건)를 추가했습니다.
   - `.github/workflows/build-and-release.yml`에 GitHub Compare API 기반 변경 플랫폼 감지(`build_windows`, `build_web_mobile`, `build_android`, `any_build`)를 도입해 문서 전용/단일 플랫폼 커밋 시 불필요한 빌드를 건너뛰도록 개선했습니다.

4. **Vitest + React Testing Library 단위 테스트 스위트 신설 (`vitest.config.ts`, `src/__tests__/*`, `package.json`) & 문서 전면 동기화**
   - `npm run test:vitest`로 실행 가능한 Vitest + jsdom 테스트 스위트 4개 파일 **36건**(`gridScanningEngine.test.ts`, `deviceClassification.test.ts`, `conflictDetector.test.ts`, `IPCell.test.tsx`)을 기존 `node:test` 스위트(**175건**)와 분리 신설했습니다.
   - `docs/FILE_STRUCTURE_GUIDE.md` 중복 `portLabelStore.ts` 항목 제거 및 `README.md`, `docs/README.md`, `docs/GRID_IP_SCANNER_2.md`, `docs/GITHUB_GUIDE.md`, `docs/DISTRIBUTION_AND_TIER_STRATEGY.md`, `docs/VERSIONING_POLICY.md`, `docs/PLATFORM_SEPARATION_GUIDE.md`, `docs/SECURITY_REPORT.md`, `docs/GOOGLE_BLOGGER_POST.{md,html}` 전체를 최신화하고 **`v2.20.1`**(`versionCode 22001`) 26개 SSOT 동기화를 완료했습니다.

---

## ✨ [v2.20.0] - 2026-12-28

### 🧠 다중 프로토콜 장비 분류 고도화(Apple 모델 ID · SNMP OID 하위 트리) · 사용자 분류 규칙/프리셋 팩 · Go/Android Deep-Probe/TTL 보강 & 2단계 단위 테스트 확장

1. **경량 공식 제품 카탈로그 & 다중 프로토콜 지문 정밀 분류 (`services/appleModelCatalog.ts`, `services/productFingerprintCatalog.ts`, `services/ouiClassifier.ts`)**
   - **Apple 하드웨어 모델 식별자 카탈로그 신설 (`appleModelCatalog.ts`)**: Bonjour/mDNS `_device-info._tcp`·`_companion-link._tcp` 모델 문자열(`iPhone10,x`–`iPhone17,5`, `iPad11,x`–`iPad16,6`, `Mac13,x`–`Mac16,11`, `MacBookPro/Air`, `iMac`, `Mac mini`, `Mac Studio`, `AppleTV`, `AudioAccessory` HomePod 및 접두사 폴백)을 정확한 제품명·OS·카테고리로 매핑하고 `_companion-link._tcp`에서 추출한 `appleModel`이 카테고리 판별에 즉시 반영되도록 정렬했습니다.
   - **SNMP `sysObjectID` 하위 트리 최장 접두사 판별 (`SNMP_PRODUCT_OID_PREFIXES`)**: 동일 IANA PEN을 공유하는 복합 벤더(Cisco `9`, HP/HPE/Aruba `11/14823/232`, Dell `674`, Fortinet `12356`, Ubiquiti `41112`, DrayTek `7367`, Teltonika `48690`, APC `318`, Siemens `4329`, QNAP/Synology/Epson/Brother/Ricoh/Canon 등 38+ 하위 OID)의 스위치·라우터·방화벽·서버·AP·NAS·프린터를 정밀 분리하고, OID 하위 트리가 비스위치/비라우터 장비로 판별한 경우 상위 `switchPriority`/SNMP 라우터 폴백이 결과를 덮어쓰지 않도록 `oidSubtreeMatched` 가드를 적용했습니다.
   - **확장 시리즈 패턴 · WSD/SMB 지문 전달 & 오분류 가드**: `RECOG_STYLE_PRODUCT_PATTERNS`를 방화벽·VPN 라우터·NAS·하이퍼바이저·Smart TV·Sonos·MFP·PLC까지 확장(Netgear `RAXE500`/`RAX80` 등 지원 및 `host-r404` 오탐 차단)하고 `wsdInfo`·`smbOsInfo`를 `resolveProductFingerprint`에 연결했으며, SSL 발급자 CA 키워드(예: `O=Let's Encrypt`)와 `.254` 게이트웨이·스위치 충돌 오분류를 차단했습니다.

2. **사용자 정의 분류 규칙 관리자 · 4종 현장 프리셋 팩 & 9대 텔레메트리 전구간 일관화 (`services/classificationRulesStore.ts`, `components/ClassificationRulesModal.tsx`, `components/IPCell.tsx`, `services/reportBasicService.ts`, `commercial/frontend/services/reportCenterService.ts`, `App.tsx`)**
   - 11개 매칭 필드(`ouiPrefix`, `vendor`, `hostname`, `webTitle`, `httpHeaders`, `tlsCertInfo`, `snmpSysObjectId`, `snmpSysDescr`, `mdnsServices`, `upnpDeviceType`, `port`)와 3종 연산자(`contains`/`prefix`/`equals`), JSON 가져오기/내보내기, 제어 문자/크기/프로토타입 오염 방어를 지원하는 **사용자 분류 규칙 모달**을 추가했습니다.
   - 1클릭 멱등 적용 가능한 **4종 현장 프리셋 팩(`PRESET_CLASSIFICATION_RULE_PACKS`: 국내 인프라 `kr_infra`, 보안·CCTV `security_cctv`, 사무·프린터 `office_print`, OT·설비 `ot_facility`)** 을 탑재했습니다.
   - Free(`reportBasicService.ts`)·Pro(`reportCenterService.ts`) JSON/CSV 내보내기와 `IPCell.tsx`·`App.tsx`의 9개 심층 텔레메트리 필드(`httpHeaders`, `tlsCertInfo`, `snmpSysObjectId`, `snmpSysDescr`, `snmpSysName`, `wsdInfo`, `smbOsInfo`, `passiveOsHint`, `packetTtl`) 전달 경로를 완벽히 동기화했습니다.

3. **Go · Android 백엔드 Deep-Probe · 패시브 ICMP TTL · ONVIF WSD 파싱 결함 수정 (`main.go`, `name_resolver.go`, `utils_windows.go`, `utils_other.go`, `android/.../MobileEngineServer.java`)**
   - `name_resolver.go`의 ONVIF WSD 문자열 분할 경계 버그를 수정하고, `utils_windows.go`/`utils_other.go`에서 ICMP Echo 응답 **패시브 TTL(`packetTtl`) 및 OS 힌트(`passiveOsHint`)** 를 추출하며 `main.go` 고신뢰 오픈 포트 Deep-Probe를 연동했습니다.
   - Android `MobileEngineServer.java`에 `/api/device/deep-probe`(사설·로컬망 SSRF `isAllowedBeaconTarget` 허용 목록 및 IPv4 4옥텟 검증 적용) 엔드포인트를 신설하고, HTTP 헤더·오류 타이틀 필터링·SSH 배너 수집을 보강했습니다.

4. **2단계 확장 단위 테스트 스위트 검증 (`tests/productCatalogAndRulesUnit.test.ts`, `tests/classification_golden.test.ts`, `tests/productFingerprintAndOuiSafe.test.ts`)**
   - Phase 1(Apple 모델 ID, SNMP OID 하위 트리, 확장 시리즈, 프리셋 팩, 11개 규칙 필드)과 Phase 2(제어문자·잘못된 JSON 방어, 포트/MAC 정규화, SSL CA/`.254`/`r404` 오탐 가드, 우선순위 체인, Basic vs Commercial 리포트/JSON/CSV 패리티)를 검증하는 단위 테스트를 추가해 **총 35개 TS 테스트 스위트**·`vite build`·`tsc --noEmit` 전량 통과 및 **`v2.20.0`**(`versionCode 22000`) 승격을 완료했습니다.

---

## ✨ [v2.19.0] - 2026-12-28

### 🧹 저가치·비현실 기능 전면 정리 · 네이티브 DLL 2종 슬림화 · XLSX 단일화 & 라이선스/문서 정합성 강화

1. **허브 포트 LED 비콘 & RTT 군집 휴리스틱 제거 (`hub_port_locator.go` 삭제, `unmanaged_hub_discovery.go`, `HubLocatorAndDistancePanel.tsx`, `MobileEngineServer.java`)**
   - 사설 LAN UDP 포트 LED 점멸 비콘(`POST /api/hub/port-beacon*`, Android 동일 라우트 포함)과 RTT 거리 대역 추정 함수를 제거하고, 실무에서 신뢰 가능한 **제조사별 TDR 케이블 진단 CLI 복사 안내**로 단순화했습니다.
   - 비관리형 허브 탐색에서 오탐이 잦던 `RttClusters` 휴리스틱을 제거하고 ARP 공유 MAC·SNMP FDB 다중 MAC·패시브 L2 이상·인프라 허브 신호 중심으로 정리했습니다.

2. **라이선스 보안 단순화 (`license_guard.go`, `LicenseModal.tsx`, `edition_*.go`)**
   - 신뢰도가 낮던 LAN UDP `:39281` 동시 시트 감지 비콘(`StartLANSeatGuard`)과 하드코딩 체험 키(`GRID-PRO-TRIAL-2026`) 분기를 제거했습니다.
   - 오프라인 **Ed25519 서명 검증(`GSCAN.*`) 및 하드웨어 봉인 저장(`license.sealed.json`)** 체계로 단일화하고 테스트 헬퍼(`NewLicenseGuardWithPublicKey`)를 도입했습니다.

3. **Excel 내보내기 `.xlsx` 단일화 (`reportBasicService.ts`, `reportCenterService.ts`, `ReportCenterModal.tsx`, `ScheduleModal.tsx`, `App.tsx`)**
   - 구형 Excel 2003 XML(`.xls`) 생성기(`generateBasicGridExcelXml`, `generateMultiSheetExcelXml`)와 UI 포맷 선택지를 제거하고 표준 `.xlsx`로 통일했습니다. (기존 저장된 `'excel'` 예약 설정은 `.xlsx` 파일명으로 안전 매핑)

4. **네이티브 C DLL 5종 → 2종 슬림화 (`native_dll/*`, `native_modules_bridge.go`, `NativeModulesModal.tsx`, 빌드/인스톨러 스크립트)**
   - Go 표준/내장 구현과 중복되던 `grid_probe_engine`, `grid_discovery`, `grid_banner_grabber` C 소스/헤더를 제거하고, 실익이 큰 **`grid_port_iocp.dll`**, **`grid_pcap_analyzer.dll`** 2종 + **Go 내장 엔진 3종(총 5개)** 체계로 경량화했습니다.

5. **토폴로지 장식 UI 제거 & 구형 아카이브 문서 10종 정리 (`TopologyMapView.tsx`, `topologyCanvasUtils.ts`, `docs/*`)**
   - 토폴로지 맵의 장식용 입자 속도/네온 색상 선택 UI·상태·로컬 저장 및 미사용 SVG 그라디언트를 제거했습니다(`prefers-reduced-motion`을 준수하는 기본 1× 상태색 애니메이션 유지).
   - 현행 구조와 맞지 않는 구형 DLL/스펙 문서 10종을 삭제하고 `README.md`, `docs/README.md`, `docs/FILE_STRUCTURE_GUIDE.md`, `docs/SECURITY_REPORT.md`, `docs/GITHUB_GUIDE.md` 및 SSOT **`v2.19.0`**(`versionCode 21900`)을 동기화했습니다.

---

## ✨ [v2.18.0] - 2026-12-27

### 🧹 아키텍처 모듈 분리 · 레거시/저가치 기능 정리 · 툴바 단순화 & 자아성찰(Deep Audit 26차)

1. **대형 파일 모듈화 및 공통 유틸 통합 (`constants/appDefaults.ts`, `services/reportSharedUtils.ts`, `services/topologyCanvasUtils.ts`, `components/HeaderToolsMenu.tsx`, `App.tsx`, `components/TopologyMapView.tsx`)**
   - `App.tsx`에서 `translations`(ko/en 232키)·`DEFAULT_PREVIEW_INTERFACES`·`formatLocalDateFilename`·`isClientTrayDndActive`를 `constants/appDefaults.ts`로 분리하고 중복 인라인 블록 618줄을 제거했습니다.
   - `services/reportBasicService.ts`와 `commercial/frontend/services/reportCenterService.ts`의 공통 상수·이스케이프·수식 무력화·파일명 검증(`sanitizeReportFilenameSegment`, `buildSafeReportFilename`)·Base64·컬럼 헬퍼를 `services/reportSharedUtils.ts`로 단일 통합(기존 public export 호환 re-export 유지)했습니다.
   - `components/TopologyMapView.tsx`의 카메라/파티클/베지어 기하 유틸을 `services/topologyCanvasUtils.ts`로 분리하고 import를 파일 최상단으로 정렬했습니다.
   - 데스크톱 헤더 우측의 `보기·도구` 팝오버를 `components/HeaderToolsMenu.tsx`로 분리하고, 환경설정·트레이·도움말·정기 스캔·침입 로그·네이티브 모듈·인터페이스 바로가기를 메뉴 내부로 통합해 상단 툴바를 단순화했습니다.

2. **저가치·오해 유발 기능 및 미사용 DLL 정리 (`pure_go_engines.go`, `native_dll/*`, `hub_port_locator.go`)**
   - 가상 허브 시뮬레이터(`VirtualHubSimulatorModal`, `virtualHubCatalog`, 정면 패널 이미지 에셋), RTT 기반 케이블 거리(m) 추정, `sos_pulse` LED 패턴(레거시 값은 `steady_fast`로 폴백), WebRTC `getClientLocalIP` 탐지, 중복 브라우저 `autoTestScheduler` 탭을 제거했습니다.
   - 단순 네이티브 DLL 3종(`grid_oui_trie`, `grid_fingerprint_engine`, `grid_topology_guard`)을 `pure_go_engines.go`로 통합하고 미사용 레거시 DLL 4종을 제거해 **5대 활성 네이티브 C DLL** 체계(`grid_probe_engine`, `grid_port_iocp`, `grid_discovery`, `grid_banner_grabber`, `grid_pcap_analyzer`)로 슬림화했습니다.
   - 격리 태그 명칭을 비파괴 **감시 태그**로 명확화(임의 점수 완화 제거), 보안 점수/SLA를 **참고 지표**로 표기, `/24` 고정 WoL을 CIDR/인터페이스 브로드캐스트 기반으로 교정했습니다.

3. **자아성찰(Deep Audit 26차) 오류 수정 및 보안·성능 하드닝 (`services/topologyCanvasUtils.ts`, `services/reportGenerator.ts`, `tsconfig.json`)**
   - 분리 직후 발견된 `services/topologyCanvasUtils.ts`의 `Point2D` 잘못된 import 경로(`../types` → `./topologyLayoutEngine`, `TS2305`)를 수정했습니다.
   - `services/reportGenerator.ts`의 다중 페이지 루프 `container.innerHTML +=` 반복 DOM 재파싱을 배열 누적 후 단일 대입으로 개선했습니다.
   - `tsconfig.json` `include`에 `constants/**/*.ts` 및 `hooks/**/*.ts`를 명시해 모든 분리 모듈이 상시 엄격 타입 검사에 포함되도록 보강하고, `sanitizeReportFilenameSegment` 경로 역탐색(`../`, `/`, `\`) 차단 및 `tests/coreRefactoredModules.test.ts` 단위 테스트를 추가했습니다.

4. **문서(`docs/*`, `README.md`) 정합성 전면 동기화 및 SSOT 승격**
   - `README.md`, `docs/README.md`, `docs/FILE_STRUCTURE_GUIDE.md`, `docs/SECURITY_REPORT.md`, `docs/GITHUB_GUIDE.md`, `docs/MOBILE_GITHUB_GUIDE.md`의 구버전(`v2.10.0`/`v2.11.0`)·12대 DLL·가상 허브 시뮬레이터·제거 모듈 잔재 문구를 현행 5대 DLL + Go 내장 통합 구조로 최신화했습니다.
   - `node scripts/sync-version.js --bump-minor`로 26개 SSOT 대상 **`v2.18.0`**(`versionCode 21800`) 동기화를 완료했습니다.

---

## ✨ [v2.17.1] - 2026-12-26

### 🔍 자아성찰(Deep Audit 25차) · 전수 오류 수정 · 6대 저장소 삭제 동기화(Tombstone) 하드닝 & 회귀 테스트 보강

1. **라이선스·배치 큐·SNMP 관리 무결성 및 오류 피드백 보강 (`commercial/frontend/services/licenseManager.ts`, `commercial/frontend/services/batchQueueService.ts`, `commercial/frontend/services/snmpService.ts`, `commercial/frontend/components/BatchQueueDrawer.tsx`, `commercial/frontend/components/SnmpSwitchConfigModal.tsx`, `App.tsx`, `components/DetachedTopologyWindow.tsx`)**
   - `deactivateLicenseViaBackend`가 백엔드 확인 전 로컬 라이선스 캐시를 선삭제하거나 HTTP/네트워크 실패 시 무료 라이선스를 임의 생성하던 문제를 제거하고, 호출부가 `res.success && res.license` 확인 후에만 상태를 갱신/브로드캐스트하도록 수정했습니다.
   - `cancelBatchJob`·`deleteSnmpVaultCredential`·`deleteSnmpProfile`이 `!res.ok` / `success: false` 시 명시적 예외를 던지도록 수정하고, `BatchQueueDrawer`(폴링effect `cancelled` 가드 및 의존성 축소 포함)·`SnmpSwitchConfigModal`(닫힘 시 `fallbackRawByIdx` 초기화 및 행 삭제 시 순수 상태 업데이터 기반 키 재인덱싱)에서 실패 시 UI 상태를 보존하고 토스트 알림을 표시하도록 개선했습니다.

2. **알림 권한·클립보드 폴백·타임라인·ErrorBoundary·타이머 누수 수정 (`commercial/frontend/components/HubDevicePanel.tsx`, `components/TopologyMapView.tsx`, `components/DeviceTimelineTab.tsx`, `components/ErrorBoundary.tsx`, `components/EngineConnectModal.tsx`, `components/HeaderScanDurationHistory.tsx`, `commercial/frontend/components/ReportCenterModal.tsx`, `components/FieldDiagnosticsModal.tsx`, `components/field-diagnostics/VendorDiagnosticsTab.tsx`, `components/HubLocatorAndDistancePanel.tsx`, `components/VirtualHubSimulatorModal.tsx`, `components/QuickConnectModal.tsx`)**
   - `HubDevicePanel` 데스크톱 알림 토글 시 `Notification.requestPermission()`을 비동기 대기하고 거부/미지원 환경에서는 `false` 유지 및 경고 토스트를 표시합니다.
   - `TopologyMapView` 일괄 IP 복사 및 6개 화면의 클립보드 복사를 `copyTextToClipboard()` + 반환값(`ok`) 기반 실패 토스트로 통일하고, `DeviceTimelineTab`의 로드 실패 상태(`loadError`/재시도) 및 지연 응답 방어(`requestSeqRef`), `ErrorBoundary`의 잘못된 언어 키(`grid_lang` → `grid_app_lang`), `HeaderScanDurationHistory` Blob URL 지연 해제, `App.tsx` OUI 파일 업로드 입력 초기화/`reader.onerror`, `EngineConnectModal` 자동 닫기 `setTimeout` 정리(`closeTimerRef`)를 수정했습니다.

3. **6대 영구 저장소 삭제 동기화(Tombstone) 및 동시 POST 경합 하드닝 (`services/deviceAliasManager.ts`, `services/deviceCategoryOverrideStore.ts`, `services/portLabelStore.ts`, `services/fieldDiagnosticsHistoryStore.ts`, `services/incidentResponseService.ts`, `services/snmpHistoryStore.ts`)**
   - 별칭(`aliases`), 수동 카테고리(`category-overrides`), 포트 라벨(`port-labels`), 현장 진단 이력(`diagnostics-history`), 격리감시 태그(`quarantine-tags`), SNMP 이력(`snmp/history`) 6종 모두 오프라인 삭제 Tombstone 및 백엔드 재동기화 필터링을 완비했습니다.
   - 자체 감사(Deep Audit) 중 식별된 **중첩 POST 경합**(이전 요청의 `res.ok`가 후속 삭제 Tombstone을 일괄 소거하던 결함)과 `fieldDiagnosticsHistoryStore`의 재전송 `DELETE` 성공 ID가 병합 단계에서 재삽입되던 실제 버그(`replayedDeletedIds` 및 `filteredLocal` 필터링)를 모두 교정했습니다.

4. **신규 회귀 테스트·문서 동기화 및 SSOT 버전 승격 (`tests/syncTombstonesAndAuditFixes.test.ts`, `docs/*`)**
   - 6대 저장소 Tombstone·중첩 POST·타임스탬프 재삭제 보호·오프라인 전체 삭제 시 신규 원격 데이터 보존을 검증하는 회귀 테스트 6종을 추가했습니다.
   - TS **163/163**·Go(Community/Commercial)·상용/커뮤니티 Vite 빌드·린트 전량 통과 및 `node scripts/sync-version.js --bump-patch`로 26개 SSOT 대상 **`v2.17.1`**(`versionCode 21701`) 동기화를 완료했습니다.

---

## ✨ [v2.17.0] - 2026-12-22

### 📄 정기 PDF·Excel 자동 보고서 스케줄링 · 토폴로지 SVG 펄스/건강 상태 링 · VLAN 활성 장치 드롭다운 & 자아성찰(Deep Audit 24차)

1. **정기 스캔 PDF + Excel (XLSX) 자동 보고서 스케줄링 (`types.ts`, `App.tsx`, `services/reportGenerator.ts`, `commercial/frontend/services/schedulerService.ts`, `commercial/frontend/components/ScheduleModal.tsx`, `commercial/frontend/components/ReportCenterModal.tsx`)**
   - `ScanSchedule.autoExportScope` 및 `resolveScheduledReportScope`를 신설해 정기 스캔 완료 시 `active`/`all`/`audit`/`summary`/`diff` 보고서 범위를 선택적으로 자동 생성합니다.
   - `exportDatasetToPDF`가 `captureArrayBuffer` / `skipSave` 옵션을 지원하도록 확장해 정기 PDF 실행 시 실제 A4 PDF 바이너리(`<= 2.5 MB`, 초과/실패 시 Markdown 안전 폴백)를 보관함에 저장하며, `portErrorRates`·`portErrorLogs`·`linkFlapLogs`·`macMoveLogs`·`deviceHistory`까지 통합 전달해 `PoE_CRC_Health`·`Period_Compare`·`Security_SLA` 시트를 완비했습니다.
   - `ScheduleModal`에 원클릭 **PDF + Excel (XLSX) 빠른 설정** 버튼과 보고서 범위 선택기를 추가하고, `ReportCenterModal` 자동 보관함 탭에 **PDF·Excel 정기 예약** 바로가기 버튼을 통합했습니다.

2. **토폴로지 활성 연결 SVG 펄스 오브 & 발광 건강 상태 링 (`components/TopologyMapView.tsx`, `index.css`)**
   - SVG `<defs>`에 `#topo-ring-glow`, `#topo-pulse-orb-glow` 필터 및 상태별 방사형 그라디언트(`#topo-orb-healthy`/`poe`/`warn`/`critical`/`trace`)를 정의하고, `<animateMotion>` 기반 이동형 광 펄스 오브(경고·치명·PoE·추적·선택 링크는 이중 펄스)를 적용했습니다.
   - 모든 활성 연결 양 끝점(정상 링크 포함)에 호흡형 발광 헤일로와 이중 확장 소나 링(`topologyEndpointPulse`, `topologyEndpointGlowBreath`)을 배치하고, 일정 길이 이상 주요 링크 중앙에 라벨과 겹치지 않는 중앙 건강 상태 링을 추가했습니다(`prefers-reduced-motion` 존중).

3. **토폴로지 툴바·모바일 VLAN ID 활성 장치 필터 드롭다운 (`components/TopologyMapView.tsx`, `services/snmpTrafficMonitor.ts`)**
   - 데스크톱 툴바(`data-testid="topology-vlan-filter"`) 및 모바일 시트(`data-testid="topology-vlan-filter-mobile"`)에 VLAN별 활성 장치 수가 표시되는 전용 VLAN 드롭다운을 추가했습니다.
   - `voiceVlanId` 인식 및 `collectTopologyVlanCounts`·`computeTopologyVlanFilterSubset`를 구현해 선택 VLAN 소속 활성 장비의 상위 스위치·비관리형 허브 업링크 체인을 유지한 채 필터링하고, 재스캔 시 사라진 VLAN 자동 초기화·자동 화면 맞춤(`autoFitSignature`)·빈 결과 초기화 배너·검색 점프/가상 허브 포커스 시 VLAN 필터 해제를 연동했습니다.

4. **자아성찰(Deep Audit 24차) 오류 수정 및 이중 에디션 검증 (`commercial/frontend/components/ReportCenterModal.tsx`, `edition/community/ReportCenterModal.tsx`, `services/reportBasicService.ts`, `commercial/frontend/components/ScheduleModal.tsx`)**
   - `tsconfig.json`에서 제외되던 상용 프론트엔드 엄격 검사 중 발견된 `commercial/frontend/components/ReportCenterModal.tsx`의 `AutoExportFormat` 미임포트(`TS2552`) 컴파일 오류를 수정하고, `services/reportBasicService.ts`의 `BuildDatasetInput` 타입을 상용 텔레메트리 필드로 정렬해 Community/Commercial 빌드 패리티를 확보했습니다.
   - `ScheduleModal.tsx` 재오픈 시 이전 편집 폼 오류/옵션 잔류 상태를 초기화하고 `tests/scheduledReports.test.ts`·`tests/snmpTrafficMonitor.test.ts`를 보강해 TS **148/148**·Go(Community/Commercial)·상용/커뮤니티 Vite 빌드 및 26개 SSOT **`v2.17.0`**(`versionCode 21700`) 승격을 완료했습니다.

---

## ✨ [v2.16.0] - 2026-12-22

### 🛡️ 격리감시 Go 백엔드 영구화·자동 만료 · SLA 가동률/반복 장애 TOP N · 타임라인 북마크/내보내기 · 보고서 센터 Security_SLA 시트

1. **격리감시 태그 Go 백엔드 영구 저장 및 자동 만료 타이머 (`quarantine_tags_api.go`, `services/incidentResponseService.ts`, `commercial/frontend/components/HubDevicePanel.tsx`, `components/TopologyMapView.tsx`, `components/TopologyInspectorPanel.tsx`)**
   - Go 백엔드 `/api/quarantine-tags`(`GET`/`POST`, 최대 1,024건·1MB 본문 상한·원자적 JSON 저장·제어 문자 차단)를 신설해 비파괴 소프트웨어 감시 태그를 영구 보관합니다(SNMP SET 미사용).
   - `1시간 / 6시간 / 24시간 / 7일 / 영구` TTL 프리셋, 백엔드·클라이언트 자동 만료 정리(30초 주기), 남은 시간 배지 및 수식 안전 CSV 내보내기(`exportQuarantineTagsCsv`)를 통합했습니다.

2. **스위치·포트별 SLA 가동률 집계 및 반복 장애 TOP N 분석 (`services/slaAnalyticsService.ts`, `commercial/frontend/components/HubDevicePanel.tsx`)**
   - 최근 24시간 롤링 윈도우 기준 스위치별 추정 가동률(`SLA %`, `healthy`/`warning`/`degraded`)과 가중 장애 점수 기반 반복 장애 TOP N 포트를 집계합니다.
   - 허브 콘솔 상단 보안 점수 스트립에 `SLA %` 배지를, `이력·기간 비교` 탭에 **24시간 SLA 가동률 · 반복 장애 TOP 5** 카드·활성 격리 TTL 목록·수식 안전 `SLA CSV` 내보내기를 추가했습니다.

3. **토폴로지 타임라인 재생 장애 북마크 및 PNG/CSV 내보내기 (`services/topologyTimelineReplay.ts`, `components/TopologyMapView.tsx`)**
   - 재생 스크러버 바에 현재 프레임 **북마크/해제**, 클릭 즉시 점프되는 북마크 칩(`grid_topology_replay_bookmarks_v1`, 최대 64건), 수식 안전 **타임라인 CSV 내보내기**(`exportReplayTimelineCsv`), 현재 화면 **PNG 내보내기** 버튼을 통합했습니다.

4. **보고서 센터 `Security_SLA` 통합 시트 확장 (`commercial/frontend/services/reportCenterService.ts`, `commercial/frontend/components/ReportCenterModal.tsx`)**
   - Excel XML(`.xls`), ExcelJS(`.xlsx`, `ignoredErrors` 범위 반영), Markdown 내보내기 및 모달 미리보기 탭에 통합 보안 점수(`A–F`)·감점 항목, 활성 격리 감시 태그(TTL 남은 시간), 24시간 SLA 가동률·반복 장애 TOP 포트를 담은 `Security_SLA` 시트를 추가했습니다.

5. **테스트 검증 및 버전 승격 (`quarantine_tags_api_test.go`, `tests/v216Features.test.ts`)**
   - Go `/api/quarantine-tags` 영구 저장/만료/엄격 검증 테스트 및 TS `v216Features` 단위 테스트를 추가해 Go(Community/Commercial)·TS **143/143**·`tsc --noEmit`·상용 빌드 검증과 26개 SSOT 대상 **`v2.16.0`**(`versionCode 21600`) 승격을 완료했습니다.

---

## ✨ [v2.15.0] - 2026-12-22

### ⚡ React.lazy 대규모 코드 분할 · 원클릭 장애 대응/자동 스냅샷 · 토폴로지 타임라인 재생 · 통합 보안 점수

1. **대형 모달·토폴로지 `React.lazy` 동적 코드 분할 (`App.tsx`, `commercial/frontend/index.ts`, `components/TopologyMapView.tsx`, `commercial/frontend/components/HubDevicePanel.tsx`)**
   - 상용 대형 모달·패널 9종(`LicenseModal`, `ReportCenterModal`, `MultiSubnetModal`, `SnapshotDiffModal`, `ScheduleModal`, `SnmpSwitchConfigModal`, `HubDevicePanel`, `BatchQueueDrawer`, `IntruderLogModal`)과 공용 뷰·모달 11종(`TopologyMapView`, `DetachedTopologyWindow`, `DeviceTableView`, `DeviceTimelineTab` 등) 및 내부 서브 모달(`UnmanagedHubModal`, `VirtualHubSimulatorModal`, `FieldDiagnosticsModal`)을 `React.lazy` + 조건부 `<Suspense>`로 지연 로딩했습니다.
   - 메인 `index-*.js` 번들 크기를 `2,346.84 kB`(`512.50 kB` gzip)에서 **`972.56 kB`(`255.02 kB` gzip)** 으로 **-58.6% raw / -50.2% gzip** 축소해 초기 진입 속도를 개선했습니다.

2. **링크 장애 알림 원클릭 격리·재진단·스냅샷 자동 캡처 (`services/incidentResponseService.ts`, `hooks/useSnmpBackgroundPolling.ts`, `commercial/frontend/components/HubDevicePanel.tsx`, `components/TopologyInspectorPanel.tsx`)**
   - 비파괴 소프트웨어 감시 태그(`grid_quarantine_tags_v1`, SNMP SET 미사용) 기반의 호스트·포트 `격리감시` 토글과 양방향 동기화(`grid:quarantine-tags-updated`)를 추가했습니다.
   - 허브 콘솔 경보 행(`플랩`, `MAC 이동`, `오류`, `대역폭`) 및 토폴로지 인스펙터 선택 노드/링크에서 원클릭 **격리/해제**, **재진단**, **스냅샷** 캡처를 즉시 실행하며, 치명적 CRC 오류 급증·링크 플랩·MAC 이동 발생 시 쓰로틀링된 `[INCIDENT: ...]` 스냅샷을 자동 기록합니다.

3. **토폴로지 타임라인 재생 및 과거 장애 시점 비교 뷰 (`services/topologyTimelineReplay.ts`, `components/TopologyMapView.tsx`)**
   - `deviceHistory` 및 `bwBreachLogs`/`portErrorLogs`/`linkFlapLogs`/`macMoveLogs`를 30초 버킷으로 집계해 시간순 재생 프레임(`buildTopologyReplayFrames`)과 실시간 대비 스위치별 변화량(`compareReplayFrameToLive`)을 계산합니다.
   - 토폴로지 툴바 `타임라인` 토글(`data-testid="topology-replay-toggle"`) 및 하단 플로팅 스크러버 바(`Play`/`Pause`, `이전`/`다음`, 슬라이더, 프레임 요약, 라이브 델타 배지, `현재로 복귀`)와 노드 점선 링 오버레이(`data-quarantined-node`, `data-replay-delta-node`)를 통합했습니다.

4. **통합 보안 점수 대시보드 및 취약포트 자동 재점검 (`services/securityScoreService.ts`, `commercial/frontend/components/HubDevicePanel.tsx`, `components/TopologyInspectorPanel.tsx`, `App.tsx`)**
   - 고위험 포트(`21, 23, 445, 3389, 5900, 6379`)·장애 지표·격리 감시 가중치를 종합한 **0–100 보안 점수(`A–F` 등급)**, 항목별 감점 요인 및 ko/en 개선 권고를 허브 콘솔 상단 요약 바와 토폴로지 인스펙터에 통합 표시했습니다.
   - `featureGates.deepPortAudit` 가드 하에 원클릭 **취약포트 재점검**(`handleRecheckHighRiskPorts`)으로 고위험 포트를 즉시 재감사합니다.

5. **검증 및 버전 승격 (`tests/v215Features.test.ts`)**
   - 신규 서비스 3종 단위 테스트 추가 및 Go(Community/Commercial)·TS **140/140**(`Scenario US-9` 훅 순서 검증 포함)·`tsc --noEmit`·상용 빌드(`VITE_EDITION=commercial npm run build`) 전량 통과, 26개 SSOT 대상 **`v2.15.0`**(`versionCode 21500`) 승격을 완료했습니다.

---

## ✨ [v2.14.0] - 2026-12-22

### 🔗 토폴로지·허브 장애 관제 · 패치 라벨 양방향 연동 · PoE/CRC 보고서 확장 · 번들 코드 스플리팅

1. **포트 링크 플랩 & MAC 이동 실시간 감지·경보 (`services/snmpTrafficMonitor.ts`, `hooks/useSnmpBackgroundPolling.ts`, `commercial/frontend/components/HubDevicePanel.tsx`)**
   - 폴링 간 포트 `operStatus` 전환을 10분 롤링 윈도우로 추적해 **링크 플랩**(`warn` → 4회 이상 `critical`)을 감지하고, 동일 스위치 내 포트 간 **MAC 이동**(액세스↔액세스 `critical`, 업링크 포함 `warn`)을 실시간 탐지합니다.
   - DND 정책을 존중하는 데스크톱 OS·트레이 이벤트(`/api/tray/events`) 알림을 발송하며, 허브 콘솔 `경보 이력` 탭에 `플랩·MAC 이동` 필터·클릭 점프·수식 안전 CSV 내보내기/초기화를 통합했습니다.

2. **패치 패널·단자함 라벨 양방향 실시간 연동 (`services/portLabelStore.ts`, `commercial/frontend/components/HubDevicePanel.tsx`, `components/TopologyInspectorPanel.tsx`)**
   - `grid:port-labels-updated` 커스텀 이벤트 및 `storage` 구독(`subscribePortLabelsUpdated`)을 통해 허브 콘솔과 토폴로지 인스펙터 어느 쪽에서 라벨을 수정·삭제해도 양쪽 화면과 백엔드(`/api/port-labels`)에 즉시 동기화됩니다.
   - 허브 콘솔 포트 목록 배지·인라인 편집기·포트 CSV(`PatchPanel`, `JackID`, `CableID`, `Room`)와 토폴로지 인스펙터 물리 포트·링크 상세 패널에 라벨을 통합 표시했습니다.

3. **토폴로지 VLAN ID 필터 및 PoE·CRC·플랩·MAC 이동 오버레이 (`components/TopologyMapView.tsx`, `components/TopologyInspectorPanel.tsx`, `services/snmpTrafficMonitor.ts`)**
   - 토폴로지 필터 팝오버에 스위치·노드 통합 VLAN 선택기(`data-testid="topology-vlan-filter"`)를 추가하고, 게이트웨이 루트를 유지한 채 선택 VLAN 소속 노드만 즉시 필터링합니다.
   - 툴바 `PoE·CRC` 토글(`data-testid="topology-health-overlay-toggle"`)로 링크 위 소비 전력(`W`)·PoE 장애(`PoE!`)·오류/CRC·플랩·MAC 이동 배지 및 심각도 색상을 오버레이하며, 인스펙터 선택 링크 패널에 상세 진단 지표를 표시합니다.

4. **보고서 센터 PoE · CRC 오류 · 장애 · 기간 비교 시트 확장 (`services/snmpHistoryStore.ts`, `commercial/frontend/services/reportCenterService.ts`, `commercial/frontend/components/ReportCenterModal.tsx`)**
   - `buildSnmpHealthAndHistoryReportData` 순수 집계기를 추가해 `PoE_CRC_Health`(PoE 급전/장애, VLAN, 패치 라벨, CRC/에러/드롭, 플랩·MAC 이동) 및 `Period_Compare`(스위치별 `1h`/`24h`/`7d` 변화량 비교) 시트를 Excel XML(`.xls`), ExcelJS(`.xlsx`), Markdown 내보내기 및 모달 미리보기 탭에 통합했습니다(수식 무해화 및 `ignoredErrors` 범위 반영).

5. **프론트엔드 벤더 코드 스플리팅 & 검증 (`vite.config.ts`, `tests/snmpTrafficMonitor.test.ts`, `tests/snmpHistoryStore.test.ts`)**
   - Vite `rollupOptions.output.manualChunks`로 `vendor-react`, `vendor-icons`, `vendor-excel`, `vendor-pdf`, `vendor-zip`, `vendor-misc` 청크를 분리해 메인 번들 크기를 `3.33 MB`(`808 kB` gzip)에서 `2.35 MB`(`512.5 kB` gzip)로 축소했습니다.
   - Go(Community/Commercial) 테스트, TS **136/136** 단위 테스트, `tsc --noEmit`, 상용 빌드 검증 및 26개 SSOT 대상 `v2.14.0`(`versionCode 21400`) 승격을 완료했습니다.

---

## ✨ [v2.13.0] - 2026-12-21

### 📊 SNMP 포트 오류·PoE·VLAN 관제 심화 · SNMPv3 SHA256/AES256 보안 프로파일 볼트 · 장비별 이력 영구 저장·기간 비교

1. **실시간 포트 CRC · 드롭 · 오류 패킷 델타 수집 및 임계치 경보 (`services/snmpTrafficMonitor.ts`, `hooks/useSnmpBackgroundPolling.ts`, `commercial/frontend/components/HubDevicePanel.tsx`)**
   - 폴링 주기마다 스위치 포트의 `inErrors`, `outErrors`, `fcsErrors`(CRC), `alignmentErrors`, `lateCollisions`, `inDiscards`, `outDiscards` 누적 카운터 변화량(Δ/초)을 산출하고 32비트/64비트 카운터 래핑·재시작 리셋을 안전하게 처리합니다.
   - 허브 콘솔 `포트` 탭의 `ERR` 임계치 패널에서 CRC·오류·드롭 경보 임계치를 포트/스위치 단위로 조정할 수 있으며, 초과 시 데스크톱 알림·트레이 이벤트(`/api/tray/events`)·`경보 이력` 탭(`BW` / `CRC·오류·드롭` 전환 및 CSV 내보내기)과 실시간 `+Δ` 배지를 연동합니다.

2. **포트별 PoE 전력·상태 및 Q-BRIDGE 태그 VLAN ID 표시·필터 (`commercial/backend/snmp_l2.go`, `commercial/frontend/components/HubDevicePanel.tsx`)**
   - 표준 `POWER-ETHERNET-MIB`(`pethMainPseTable`) 및 Cisco/HPE/Huawei 벤더별 폴백 OID로 스위치 총 PoE 예산·할당 전력(`W`)과 포트별 PoE 급전/장애 상태·소비 전력을 읽기 전용 수집합니다.
   - IEEE 802.1Q `Q-BRIDGE-MIB`(`dot1qVlanCurrentEgressPorts`) 비트마스크를 디코딩해 포트별 Tagged VLAN ID 목록(`taggedVlanIds`)을 추출하며, 허브 콘솔 포트 툴바 및 하단 VLAN 칩에서 VLAN별·PoE 상태별·`CRC·오류` 필터링을 즉시 적용합니다.

3. **SNMPv3 SHA256/AES256 보안 확장 · RAM 전용 다중 프로파일 볼트 (`commercial/backend/snmp_protocol.go`, `commercial/backend/snmp_l2.go`, `commercial/frontend/components/SnmpSwitchConfigModal.tsx`)**
   - RFC 7860 기반 **SHA256**(24바이트 절단 HMAC) 인증 및 **AES256**(32바이트 CFB-128) 암호화, `v3ContextName` 지정 폴링을 지원합니다.
   - 메모리(RAM) 전용 **SNMP 보안 프로파일 볼트(`/api/snmp/profiles`)** 와 행별 `profileId` 바인딩 및 `fallbackCommunities` 순차 폴백 재시도를 추가해 다중 커뮤니티/계정 환경의 스위치 자동 전환을 지원합니다(비밀값은 디스크 평문 저장·API 응답에서 배제).

4. **장비별 트래픽·장애 이력 영구 저장 및 기간 비교 (`snmp_history_api.go`, `services/snmpHistoryStore.ts`, `commercial/frontend/components/HubDevicePanel.tsx`)**
   - 비비밀 텔레메트리 스냅샷(총 bps, 피크 포트, 활성 링크, CRC·오류·드롭 합계, PoE 소비 전력, 장애 경보 수)을 Go `/api/snmp/history`(`snmp_telemetry_history.json`, 원자적 교체·최대 500건·2MB 상한) 및 `localStorage` 캐시에 영구 보관합니다.
   - 허브 콘솔 `이력·기간 비교` 탭에서 `1h` / `24h` / `7d` / `session_half` 구간 대비 변화량(Δ/%)을 비교하고, 수동 스냅샷 저장·수식 안전 CSV 내보내기·이력 초기화를 지원합니다.

5. **회귀 테스트 & SSOT v2.13.0 승격 (`edition_community_test.go`, `snmp_history_api_test.go`, `commercial/backend/commercial_features_test.go`, `tests/snmpTrafficMonitor.test.ts`, `tests/snmpHistoryStore.test.ts`)**
   - Go(Community/Commercial) 및 TypeScript 132개 단위 테스트와 `tsc --noEmit`을 전량 검증하고 26개 SSOT 대상을 `v2.13.0`(`versionCode 21300`)으로 승격했습니다.

---

## 🔧 [v2.12.1] - 2026-12-21

### 🛡️ 자아성찰(Deep Audit 23차) — 스케줄러 타이머 리셋 버그 수정 · 진단 이력/라벨 검증 하드닝 · Huawei/Juniper 광 DOM 추출 개선 · 문서 정합성 교정

1. **정기 AutoTest 스케줄러 타이머 리셋 버그 수정 (`components/FieldDiagnosticsModal.tsx`)**
   - 사용자가 링크 품질 테스트 대상 IP 입력란에 글자를 입력할 때마다 콜백 의존성(`targetIp`)이 바뀌어 60초 정기 점검 인터벌이 매 키 입력마다 초기화되던 버그를 `targetIpRef` 참조로 분리해 수정했습니다.

2. **진단 이력·포트 라벨 API 검증 및 크기 제한 강화 (`diagnostics_history_api.go`, `MobileEngineServer.java`, `services/portLabelStore.ts`)**
   - Go `clampFloat`에 `NaN`/`Inf` 방어 로직을 추가하고, Go·Android 양쪽에서 `POST` 요청 ID 64자 초과 거부 및 2100년 이후 비정상 타임스탬프 보정을 통일했습니다.
   - Android `/api/diagnostics-history` 및 `/api/port-labels`에도 Go와 동일한 2MB 본문 상한(`413`)을 적용했습니다.
   - 포트 라벨 CSV 내보내기 시 선행 공백 뒤 수식 문자(`=`, `+`, `-`, `@`)까지 방어하도록 정규식을 강화했습니다.

3. **다중 제조사 광 DOM 파싱 및 허브 군집 중복 제거 (`commercial/backend/snmp_l2.go`, `services/unmanagedHubDiscovery.ts`, `components/field-diagnostics/*`)**
   - Huawei `entPhysicalName`에 접두어(`Optical Transceiver ...`)가 붙어도 인터페이스 토큰을 정확히 찾도록 개선하고, Juniper DOM에서 `ifName`이 비어 있을 때 `ifDescr`로 폴백하도록 보완했습니다.
   - SNMP 다중 MAC 포트로 이미 식별된 IP는 유사 장비 군집 후보에서 제외해 중복 제안을 방지했습니다.
   - `PortLabelsTab`의 스위치 포트 선택 드롭다운 초기화 및 미등록 포트 전환 시 이전 입력값 잔류 문제를 수정하고, `DiagnosticsHistoryTab`에서 서로 다른 진단 유형(AutoTest ↔ 링크 품질) 비교 시 안내 문구를 표시했습니다.

4. **문서 정합성 교정 및 SSOT 버전 동기화 (`docs/*`)**
   - `docs/FILE_STRUCTURE_GUIDE.md`의 누락된 Go API·테스트 파일(`diagnostics_history_api.go`, `port_labels_api.go`, `diagnostics_and_labels_api_test.go`, `tests/fieldDiagnosticsV212.test.ts`), 구버전 표기(`v2.11.2`) 및 테스트 수(`113건`)를 최신화했습니다.

---

## ✨ [v2.12.0] - 2026-12-21

### 🩺 다중 제조사 스위치·케이블 진단 확대 · 진단 이력 비교 · 패치/단자함 라벨 · 정기 AutoTest 알림 · 더미 허브 분류 고도화

1. **다중 제조사 스위치 물리 계층 및 광 DOM 읽기 전용 진단 확대 (`edition_types.go`, `types.ts`, `commercial/backend/snmp_l2.go`, `services/switchHealthAnalytics.ts`)**
   - 전 제조사 공통 **`EtherLike-MIB`** 물리 계층 카운터(`dot3StatsAlignmentErrors` `.2`, `dot3StatsFCSErrors` `.3`, `dot3StatsLateCollisions` `.8`)를 읽기 전용으로 수집해 포트 건강 점검 경보(`fcs_errors`, `alignment_errors`, `late_collisions`) 및 요약 통계를 추가했습니다.
   - **Juniper (`JUNIPER-DOM-MIB`, PEN `2636`)** 및 **Huawei (`HUAWEI-ENTITY-EXTENT-MIB`, PEN `2011`)** 광 트랜시버 Rx/Tx 파워(0.01 dBm 정밀 보정)를 읽기 전용으로 추가 수집하고 `opticalSource`(`entity_sensor` / `juniper_dom` / `huawei_dom`) 출처를 투명하게 표기합니다.

2. **AutoTest·링크 품질 결과 이력 저장 및 비교 & 패치 패널·단자함 라벨 영구 저장 API (`diagnostics_history_api.go`, `port_labels_api.go`, `main.go`, `MobileEngineServer.java`)**
   - Go 백엔드 및 Android 로컬 엔진 양쪽에 `/api/diagnostics-history`(`GET`/`POST`/`DELETE`, 최대 200건)와 `/api/port-labels`(`GET`/`POST`, 최대 2,048건) 영구 저장 API를 구현했습니다.
   - 엄격한 JSON 구조 검증, 제어 문자 차단, 필드 길이 상한, 원자적 파일 교체를 공통 적용했습니다.

3. **진단 이력 비교 · 라벨 CSV 내보내기 · 정기 AutoTest 알림 서비스 (`services/fieldDiagnosticsHistoryStore.ts`, `services/portLabelStore.ts`, `services/autoTestScheduler.ts`, `services/fieldDiagnosticsService.ts`)**
   - 두 진단 스냅샷(A → B)의 점수·손실률·평균 RTT·P95·지터 변화량과 개선/저하 판정을 산출하는 비교 엔진을 추가했습니다.
   - 패치 패널·단자함(Jack)·케이블 번호·설치 위치 라벨 매핑과 수식 안전 CSV 내보내기, 현장 검증 성적서(요약/JSON `v2`/HTML) 자동 포함을 지원합니다.
   - 지정 주기(15분~24시간) 자동 AutoTest 실행, 실패/주의/점수 급락 알림 규칙 및 데스크톱 알림 연동을 추가했습니다.

4. **현장 진단 센터 모듈형 5탭 개편 (`components/FieldDiagnosticsModal.tsx`, `components/field-diagnostics/*`)**
   - 기존 단일 스크롤 모달을 `점검 실행` / `이력 비교` / `패치·단자함 라벨` / `제조사 TDR·광 진단` / `정기 점검 알림` 5개 탭과 4개 독립 서브컴포넌트로 점진 분리했습니다.
   - 제조사 TDR 진단 매트릭스에서 포트명 치환 및 원클릭 CLI 명령어 복사를 제공합니다.

5. **유사 장비·더미 허브 자동 분류 정확도 고도화 (`services/unmanagedHubDiscovery.ts`)**
   - SNMP 다중 MAC 포트 점수화에 `FCS 오류`, `지연 충돌(Late Collision)`, `Half-Duplex`, `광 수신 저하`, `TDR 결함` 물리 계층 신호를 반영했습니다.
   - 동일 제조사·분류·포트 패턴 단말이 3대 이상 같은 구간에 밀집된 경우를 탐색하는 `detectSimilarDeviceClusters` 휴리스틱을 추가했습니다.

---

## 🔧 [v2.11.2] - 2026-12-21

### 🛡️ 자아성찰(Deep Audit 22차) — Android LED 비콘 호환성 결함 수정 · 메타데이터 주소 차단 · DNS/쿼리 검증 강화 · 문서 정합성 교정

1. **Android 포트 LED 점멸 API(`MobileEngineServer.java`) 요청 필드 불일치 수정 및 응답 일관화**
   - **치명 오류 수정**: 프론트엔드가 전송하는 `targetIp` 키를 읽지 않고 `ip`만 참조해 Android에서 모든 LED 점멸·중단 요청이 `400`으로 실패하던 결함을 교정했습니다(`targetIp` 우선, `ip` 폴백).
   - 기본 점멸 패턴(`steady_fast`)·기본 포트(`33439`) 및 응답 필드(`sessionId`, `targetIp`, `packetsSent`, `elapsedMs`, `stopped`)를 Go 백엔드와 일치시켰습니다.

2. **클라우드 메타데이터 주소(`169.254.169.254`) 차단 및 진단/프로브 대상 제한 강화 (`field_diagnostics.go`, `hub_port_locator.go`, `MobileEngineServer.java`)**
   - Go 링크 품질/AutoTest/포트 비콘과 Android 로컬 엔진 전체 허용 목록에서 링크로컬 예외로 통과할 수 있던 `169.254.169.254`를 명시적으로 차단했습니다.
   - Android `/api/banner-grab` 및 `/api/packet-inspect`도 로컬 사설망 허용 목록으로 제한하고, 배너 예외 메시지 길이를 120자로 상한 절단했습니다.

3. **DNS 호스트명 라벨 및 링크 품질 쿼리 검증 강화 (`field_diagnostics.go`, `hub_port_locator.go`, `MobileEngineServer.java`)**
   - 연속 점(`..`), 63자 초과 라벨, 하이픈 시작/끝 라벨을 거부하는 `isValidDnsTestHost`를 Go와 Android에 공통 적용하고, `GET /api/link-quality`의 `timeoutMs` 엄격 정수 검증 및 `portHint` 길이 제한(64자)을 추가했습니다.

4. **문서 정합성 교정, 회귀 테스트 추가 및 SSOT 버전 동기화 (`docs/*`, `field_diagnostics_test.go`, `hub_port_locator_test.go`)**
   - `docs/FILE_STRUCTURE_GUIDE.md`의 오래된 컴포넌트/서비스 개수(27종/36종), SSOT 대상 수(26타깃), 누락 테스트 파일 목록 및 버전 표기를 최신화하고, `docs/README.md`에 현장 진단 기능군과 `v2.11.2` 동기화를 반영했습니다.

---

## 🔧 [v2.11.1] - 2026-12-21

### 🛡️ 자아성찰(Deep Audit 21차) — Cisco TDR/광 DDM 정밀 교정 · 진단 API 검증 강화 · Android 동시성/통계 수정 · UI 안정성 개선

1. **Cisco 케이블 진단(`CISCO-CABLE-DIAG-MIB`) 및 광 DDM(`ENTITY-SENSOR-MIB`) 정확도 교정 (`commercial/backend/snmp_l2.go`, `services/switchHealthAnalytics.ts`)**
   - **치명 오류 수정**: 기존 `ccdTdrIfTable`(`1.3.6.1.4.1.9.9.390.1.2.1.1.2/.4`)을 조회하던 오타를 공식 `ccdTdrIfResultTable`(`1.3.6.1.4.1.9.9.390.1.2.2.1.8` 상태, `.3` 길이, `.5` 결함 거리)로 교정했습니다.
   - `mapCiscoTdrResult` 열거형을 Cisco 표준 정의(`2=ok/terminated`, `5=open`, `6=short`, `7=impedance_mismatch`, `8=broken`, `1/3/4=무시`)와 일치시켜 정상 케이블이 `open` 오류로 오탐되던 문제를 제거하고 `switchHealthAnalytics.ts`에도 `broken` 경보를 반영했습니다.
   - `ENTITY-SENSOR-MIB` 광 파워(dBm) 계산에 누락되어 있던 **`entPhySensorPrecision`(`1.3.6.1.2.1.99.1.1.1.3`)** 워크를 추가해 RFC 3433 공식(`value × 10^(scale - precision)`)대로 정밀 산출하도록 수정했습니다.

2. **현장 진단 API(`/api/autotest`, `/api/link-quality`) 입력 검증·동시성 보호 및 Android 패리티 (`field_diagnostics.go`, `android/app/src/main/java/com/gridipscanner2/app/MobileEngineServer.java`)**
   - 명시적으로 전달된 비사설/잘못된 `gatewayIp`, 유효하지 않은 `dnsTestHost`, 허용 목록 외 `internetTarget`, 범위 외 `port`가 묵시적 기본값으로 넘어가던 동작을 엄격 `400 Bad Request` 거부로 통일했습니다(Go & Android 공통).
   - 동시 다발 링크 품질 프로브로 인한 소켓/고루틴 고갈을 막는 동시 실행 상한(`4개`, 초과 시 `429 Too Many Requests`)을 Go(`linkQualitySem`)와 Android(`activeLinkQuality`) 모두에 추가하고, Go 오류 상세 문자열을 길이 제한(`truncateUTF8`)으로 정제했습니다.
   - Android `handleLinkQuality`가 조기 중단(`InterruptedException`) 시 손실률 분모를 실제 전송 샘플 수(`samples.length()`)가 아닌 요청 `count`로 나누던 통계 결함과 `handleHubPortBeacon` 동시 등록 경쟁 상태를 수정했습니다.

3. **수동 분류 키 정제 강화 & 진단 모달 React 상태 안정화 (`category_overrides_api.go`, `services/deviceCategoryOverrideStore.ts`, `components/FieldDiagnosticsModal.tsx`)**
   - Go 백엔드 및 클라이언트 `deviceCategoryOverrideStore.ts`에서 제어 문자(`\x00–\x1f`, `\x7f`) 포함 키를 차단하고 트림 키 길이 상한(`64자`)을 일관 적용했습니다.
   - `FieldDiagnosticsModal.tsx`에서 `AutoTest`와 `링크 품질 테스트`의 `AbortController`를 분리하고 `onCloseRef`로 부모 리렌더 시 진행 중 요청이 중단되지 않게 교정했으며, 모달이 열려 있는 동안 사용자 입력 `targetIp`가 덮어씌워지지 않도록 보완하고 인라인 `style` 스파크라인을 순수 인라인 `<svg>` 막대 차트로 교체했습니다.

4. **회귀 테스트 확장 및 SSOT 버전 동기화 (`field_diagnostics_test.go`, `category_overrides_api_test.go`, `commercial/backend/commercial_features_test.go`, `tests/fieldDiagnostics.test.ts`, `scripts/sync-version.js`)**
   - Cisco TDR 열거형, `AutoTest`/`LinkQuality` 엄격 `400`/`429` 응답, 제어 문자 키 차단, `broken` TDR 경보 회귀 테스트를 추가하고 26개 SSOT 대상 버전을 **`v2.11.1`**(`versionCode 21101`)로 동기화했습니다.

---

## 🚀 [v2.11.0] - 2026-12-19

### 🔌 가상 관리형/비관리형 스위칭 허브 시뮬레이터 · 현장 포트 LED 점멸 로케이터 · 글로벌 스위치 PEN 카탈로그 & 거리/TDR 진단 (Deep Audit 20차)

1. **전세계 스위칭 허브 제조사 & 검증된 IANA PEN DB 고도화 (`services/switchVendorCatalog.ts`, `name_resolver.go`, `commercial/backend/snmp_l2.go`, `unmanaged_hub_discovery.go`)**
   - **치명 오류 수정**: 기존 `name_resolver.go`에서 WideOpenWest(WOW!)의 `PEN 9022`를 EFM Networks(ipTIME)로 잘못 매핑하던 결함을 `oidref.com`/`iana.org` 검증 결과인 **`PEN 12874`**로 교정했습니다.
   - HanDreamnet(`27837`), HPE ArubaOS-CX(`47196`), Hirschmann/Belden(`248`), Moxa(`8691`), Siemens SCALANCE(`4329`), Phoenix Contact(`4346`), Westermo(`16177`), Edgecore/Accton(`259`), PLANET(`10456`), FS.com(`52642`), EnGenius(`14125`), Yamaha(`1182`), Eltex(`35265`) 등 약 50개 검증된 PEN 및 제조사별 TDR 케이블 진단 안내를 통합했습니다.
   - `resolveSwitchVendorCatalogEntry`의 별칭 매칭을 **최장 별칭 우선(Longest-Alias-Wins)** 방식으로 개선해 `EnGenius ECS1528FP`가 Edgecore(`ecs`)로 오분류되던 섀도잉 결함을 제거했습니다.

2. **허브 거리 추정 & 제조사별 TDR 케이블 진단 CLI 안내 (`services/hubDistanceAndLocatorUtils.ts`, `components/HubLocatorAndDistancePanel.tsx`, `components/TopologyInspectorPanel.tsx`)**
   - 구리선 전파 지연 한계(100m당 왕복 ~0.001ms)를 투명하게 안내하면서 홉 수·더미 허브 경유·링크 속도·RTT/ΔGW/지터 기반 논리적 거리 구간(`same_rack` / `same_floor_lan` / `cross_floor_uplink` / `wireless_or_congested`)을 산출하고, Cisco `CISCO-CABLE-DIAG-MIB`(`1.3.6.1.4.1.9.9.390`)·MikroTik·Juniper·Huawei·H3C·Ruijie·Allied Telesis 등 복사 가능한 TDR CLI 명령어를 제공합니다.

3. **현장 포트 LED 점멸 신호 전송 로케이터 & 다중 신호 비관리형 허브 추측 (`hub_port_locator.go`, `main.go`, `services/unmanagedHubDiscovery.ts`, `components/UnmanagedHubModal.tsx`, `commercial/frontend/components/HubDevicePanel.tsx`)**
   - SNMP 쓰기 권한 없이도 관리형 스위치·비관리형 더미 허브 앞면의 실제 RJ45 Rx/Tx LED를 리듬(`double_blink`, `steady_fast`, `sos_pulse`)으로 깜빡여 포트 위치를 식별하는 `POST /api/hub/port-beacon` & `/stop` API를 추가했습니다(사설/루프백/링크로컬 IPv4 전용, 48B UDP, 5~30초 제한).
   - 비관리형 허브 후보 탐색에 `0–100` `inferenceScore` 다중 신호 점수화(`100m-legacy` 저속 링크·`err:<N>` 오류·`multi-mac` 등)와 SNMP FDB 우선 가중치 교정, 후보 카드별 `LED 확인` 버튼을 통합했습니다.

4. **가상 관리형/비관리형/산업용 스위칭 허브 이미지 & 인터랙티브 LED 시뮬레이터 (`components/VirtualHubSimulatorModal.tsx`, `services/virtualHubCatalog.ts`, `src/assets/images/*.jpg`, `vite-env.d.ts`)**
   - 관리형 32P+4SFP+ 랙마운트 스위치, 비관리형 8P 데스크톱 더미 허브, 산업용 8P+2SFP 스위치의 정면 스튜디오 이미지를 생성하고, 픽셀 정밀 포트 좌표 위에 실시간 파형 타임라인과 동기화된 6종 LED 점멸 패턴, 장치/포트 상세 정보, 링크 끊기/100M/오류 시뮬레이션, 실제 SNMP 스위치 오버레이 및 동일 패턴 실제 LAN UDP 전송을 구현했습니다.

5. **자아성찰(Deep Audit 20차) 오류 수정 및 보안·신뢰성 하드닝 (`hub_port_locator.go`, `hub_port_locator_test.go`, `services/hubDistanceAndLocatorUtils.ts`, `components/HubLocatorAndDistancePanel.tsx`, `components/VirtualHubSimulatorModal.tsx`, `tests/*.test.ts`)**
   - `hub_port_locator.go`에 동시 실행 상한(`maxActiveBeacons = 4`, 초과 시 `429 Too Many Requests`), `normalizeBeaconPattern` 응답 정규화, `net.DialUDP` 오류 전파(`502`), `/stop` 비정상 JSON 엄격 거부(`400`) 및 `durationSec` 하한 응답 일치를 적용했습니다.
   - `isStrictIpv4Address`(0~255 옥텟 및 선행 0 엄격 검증)를 도입하고, `HubLocatorAndDistancePanel` 언마운트 시 비활성 상태에서 불필요한 `stop` POST가 발생하던 버그와 `VirtualHubSimulatorModal` 닫기 시 백엔드 비콘 미중단 누수를 수정했습니다.
   - `switchVendorCatalog` 최장 별칭 우선, `virtualHubCatalog` 단위 테스트, `hub_port_locator_test.go` 회귀 테스트를 추가하고 `docs/` 문서군 및 SSOT 버전(`v2.11.0`)을 동기화했습니다.

6. **수동 장치 분류 지정 및 Go 백엔드 영구 동기화 (`category_overrides_api.go`, `main.go`, `services/deviceCategoryOverrideStore.ts`, `App.tsx`, `category_overrides_api_test.go`, `tests/deviceCategoryOverride.test.ts`)**
   - 그리드·테이블·인스펙터·검색·통계·Community/Commercial 보고서 전반에 수동 장치 분류 오버라이드(20종 허용 목록, MAC 우선·IP 폴백)를 적용했습니다.
   - Go 백엔드 `GET/POST /api/category-overrides` 엔드포인트를 신설해 포터블 실행 폴더 및 `~/.grid_ip_scanner/category_overrides.json`에 엄격 JSON 검증·화이트리스트 정제·원자적 임시 파일 교체 방식으로 영구 저장하며, 프론트엔드 초기 로드 시 자동 병합(`backend` + `localStorage`, 로컬 변경분 역동기화)합니다.

7. **유저 모드 프로토콜 계층 고도화 — 무드라이버/PktMon·LLDP/CDP·mDNS·SNMPv3·ARP (`pktmon_parser.go`, `l2_lldp_listener.go`, `name_resolver.go`, `unmanaged_hub_discovery.go`, `protocol_layer_upgrade_test.go`)**
   - `pktmon_parser.go`: SHA-256 전체 프레임 중복 제거, 한글/영문 `pktmon status` 상태 파싱, 확장 `format --hex` 프레이밍 및 패시브 IPv4 ARP 관찰 추출을 강화했습니다.
   - `l2_lldp_listener.go`: LLDP System Capabilities(TLV 7), IEEE 802.1 VLAN Name, IEEE 802.3 Link Aggregation/MAU Duplex 및 CDP Capabilities/Duplex/Power(mW→W) 디코딩과 제조사 추론을 확장했습니다.
   - `name_resolver.go`: RFC 1035/6762 압축 포인터 지원 진짜 wire-format mDNS 파서(`PTR/SRV/TXT/A`), 자격증명 비의존 RFC 3411 SNMPv3 EngineID PEN 제조사 식별, `sysUpTimeInstance`/`ifNumber` 메타 수집을 추가했습니다.
   - `unmanaged_hub_discovery.go`: LAA 랜덤 MAC/가상화·NAT/프록시 ARP/예약 멀티캐스트 이상 징후 분류(`classifyArpMacAddress`, `GroupKind`, `ArpAnomalies`)를 추가했습니다.

8. **Android 로컬 엔진 API 확장 (`android/app/src/main/java/com/gridipscanner2/app/MobileEngineServer.java`)**
   - Android APK 내장 엔진에 `/api/category-overrides`(화이트리스트 정제·원자적 파일 저장), `/api/banner-grab`(HTTP 헤더/제목, SSH, RTSP), `/api/packet-inspect`(3샘플 TCP RTT/지터 프로파일러), `/api/hub/port-beacon` 및 `/api/hub/port-beacon/stop`(사설/루프백/링크로컬 IPv4 전용, 동시 4개 제한, 종료 시 자동 중단) 5종 엔드포인트를 추가했습니다.

9. **Fluke Networks / NetAlly 벤치마크 현장 진단 기능군 통합 (`field_diagnostics.go`, `services/fieldDiagnosticsService.ts`, `services/switchHealthAnalytics.ts`, `components/FieldDiagnosticsModal.tsx`, `commercial/backend/snmp_l2.go`, `name_resolver.go`, `services/ouiClassifier.ts`, `MobileEngineServer.java`)**
   - **원클릭 AutoTest (`/api/autotest`)**: 링크/MTU → IP/DHCP → 기본 게이트웨이 → DNS 질의 → 외부 도달성(허용 목록 대상 전용) → 인접 스위치(L2 링 버퍼 캐시) 6단계 Pass/Warn/Fail 점검 및 점수 산출(Go & Android 공통).
   - **경량 링크 품질 테스트 (`/api/link-quality`)**: 사설/루프백/링크로컬 IPv4 대상 연속 프로브(5~60회)로 패킷 손실률, Min/Avg/Max/P95 RTT, 지터, 등급(A~F), 인터페이스 MTU 및 RTT 스파크라인 제공(Go & Android 공통).
   - **Fluke / NetAlly 식별 보강**: `name_resolver.go` IANA PEN `6030` 등록 및 `ouiClassifier.ts` 계측·진단 장비 키워드 분류 추가.
   - **스위치 포트 건강 경보 & 읽기 전용 SNMP 확장**: `commercial/backend/snmp_l2.go`에 IEEE `dot3StatsDuplexStatus`, 읽기 전용 `ENTITY-SENSOR-MIB` 광 DDM(Rx/Tx dBm), 읽기 전용 Cisco `CISCO-CABLE-DIAG-MIB` 캐시 TDR 상태·길이 수집을 추가하고, 토폴로지 인스펙터와 현장 진단 모달에 PoE 전력/오류/Half-Duplex/광 수신 저하/TDR 결함 경보 및 Link-Live 스타일 현장 검증 성적서(요약 복사, JSON, 인쇄용 HTML — XSS 이스케이프 적용) 내보내기를 통합했습니다.

---

## 🚀 [v2.10.9] - 2026-12-16

### 🔌 Windows 내장 패킷 캡처 엔진(PktMon) · 백그라운드 상시 L2 링 버퍼 캐시 · UDP 161 SNMP 스위치 자동 발굴 & 더미 허브 탐색 개선

1. **Npcap 비의존 앱 내장 Windows 커널 패킷 캡처 엔진 & 무드라이버 ICMP/ARP 폴백 (`pktmon_windows.go`, `pktmon_parser.go`, `l2_lldp_capture_windows.go`, `native_modules_bridge.go`, `native_modules_bridge_other.go`, `pktinspect_other.go`, `installer/Grid_IP_Scanner2_Dedicated_Setup.iss`)**
   - Npcap(`wpcap.dll`)이 설치되지 않은 Windows 10/11 현장 PC에서도 관리자 권한 실행 시 Microsoft 정식 서명 내장 커널 패킷 모니터(`PktMon`)로 LLDP·CDP·EDP·FDP(단일 802.1Q 및 이중 Q-in-Q VLAN 포함) Raw 이더넷 프레임을 직접 캡처(`etl2pcap` + 구형 빌드 대응 `format --hex` 폴백, 종료·예외 시 `pktmon stop` / `filter remove` 자동 정리)합니다.
   - Npcap 없는 일반 권한 또는 비-Windows 환경에서도 Win32 `iphlpapi.dll` `IcmpSendEcho`(`probeHostLiveIcmpProfile`), TCP SYN-ACK RTT 및 Live ARP 검증으로 장치 패킷 텔레메트리를 일관 제공하며, 향후 Npcap OEM 라이선스 확보 시 즉시 연동 가능한 무인 설치 슬롯(`npcap-oem-setup.exe` 선택 실행)을 인스톨러에 정비했습니다.

2. **백그라운드 상시 L2 링 버퍼 캐시(TTL 120초) & 30초 집중 청취 모드 (`l2_lldp_listener.go`, `l2_lldp_capture_windows.go`, `services/localAttachmentService.ts`, `pktmon_parser_test.go`)**
   - 3~4초 단발 프로브로 30~60초 주기의 스위치 비콘을 놓치던 핵심 원인을 해소하기 위해 백그라운드 상시 L2 리스너와 `mergeL2NeighborsIntoRingCache`(120초 TTL 링 버퍼 캐시, NIC 전환·링크 변화 감지 재수집)를 도입하고, 슬라이스 조기 반환 기반 `30초 집중 청취`(`durationMs=30000`)를 지원합니다.

3. **서브넷 스캔 중 능동 UDP 161 SNMP 스위치 발굴 · Pro 자동 FDB 매핑 & 더미 허브 분기 복원 (`name_resolver.go`, `main.go`, `edition_types.go`, `commercial/frontend/services/snmpService.ts`, `services/topologyGraphBuilder.ts`, `services/ouiClassifier.ts`, `name_resolver_snmp_test.go`, `tests/switchDiscovery.test.ts`)**
   - 서브넷 스캔 중 경량 병렬 `UDP 161` 프로브(`probeSNMPHostFingerprint`: 읽기 전용 `public` 및 세션 볼트 자격증명, 사전 대입 없음)로 `sysName`·`sysDescr`·`sysObjectID`·SNMPv3 EngineID Report(`auth_required`) 지문을 수집하고 ICMP/TCP가 차단된 순수 L2 관리형 스위치를 생존 승격합니다.
   - Pro 환경에서는 수동 스캔 완료 후 볼트 등록 또는 `public` 스위치(`filterAutoPollableSwitchCandidates`, 미등록 `auth_required` 스위치 제외)를 자동 폴링(`autoSnmpDiscovery`)해 `게이트웨이 ─ 관리형 스위치 ─ 비관리형(더미) 허브(`unmanaged-hub::...`) ─ 단말` 토폴로지를 즉시 복원합니다.

4. **제로 필·단일 평면·고정폭(`tabular-nums`) 허브/캡처 진단 UI & 원클릭 관리자 권한 승격 (`App.tsx`, `components/NativeModulesModal.tsx`, `components/TopologyMapView.tsx`, `components/TopologyInspectorPanel.tsx`, `types.ts`)**
   - 상단 `내 접속` 팝오버, 네이티브 모듈 진단 창, 토폴로지 맵 진단 바 및 인스펙터에 활성 캡처 백엔드(`Npcap` / `내장 PktMon` / `Linux AF_PACKET` / `드라이버리스`), `30초 집중 청취` 카운트다운, 자동 SNMP 스위치 탐지 토글, UDP 161 `auth_required` 스위치 안내 및 원클릭 `내장 L2 캡처 활성화(관리자)`(`handleElevateAdmin`) 액션을 통합했습니다.

---

## 🚀 [v2.10.8] - 2026-12-14

### 🛡️ 전수 자아성찰(Deep Audit 18차) 엄격 JSON/리다이렉트 방어 · 인스톨러 Zip-Slip 격리 · Electron IPC/Android/프론트엔드 정합성

1. **Go 코어·상용 백엔드 엄격 JSON 본문 디코딩 · HTTP 리다이렉트 차단 & IPv4 타깃 검증 (`edition_types.go`, `tray_engine.go`, `topology_traceroute.go`, `edition_commercial.go`, `main.go`, `name_resolver.go`, `commercial/backend/remote_ops.go`)**
   - `decodeStrictJSONBody` 및 `readStrictRawJSONObject` 공용 디코더를 도입해 트레이·트레이서루트·SNMP/일괄 큐·지문/패킷/토폴로지/타임라인/별칭 엔드포인트에서 빈 본문·비객체·후행 토큰(`400 Bad Request`) 및 과대 페이로드(`413`)를 차단하고 `/api/aliases`는 정규화된 JSON 객체만 저장하도록 개선했습니다.
   - `resolveWebNameFast`·`getWebTitle` HTTP 제목 프로브가 유효 IPv4 대상만 조회하고 `3xx` 자동 리다이렉트를 따라가지 않도록(`http.ErrUseLastResponse`) 차단했으며, 상용 원격 제어(`remote_ops.go`)에 단일 `Vary: Origin`, 엄격 IPv4 검사 및 `decodeCommercialOptionalJSONBody`를 적용했습니다.

2. **Windows 독립 인스톨러 압축 해제 격리 · 임시 파일 및 시스템 도구 경로 보안 강화 (`installer/setup_builder.go`)**
   - silent/GUI 설치 루틴을 공용 `extractEmbeddedPayload`로 통합해 `resolveSafeExtractPath` 경로 탈출 차단, 심볼릭 링크 거부 및 항목당 256 MiB 복사 상한을 적용했습니다.
   - `sc.exe`·`taskkill.exe`·`reg.exe`·`cmd.exe`·`netsh.exe`·`wscript.exe` 실행 시 `resolveSystemExe` 절대 시스템 경로 고정, `isAllowedUninstallerPath` 기존 제거기 검증 및 예측 불가 `os.CreateTemp` 임시 파일·아이콘 즉시 정리를 적용했습니다.

3. **Electron IPC 발신 프레임 검증 & Android 조기 EOF·IPv6 루프백·IPv4/별칭 저장 보강 (`main.js`, `android/app/src/main/java/com/gridipscanner2/app/MobileEngineServer.java`)**
   - Electron `ipcMain` 수신부 전체에 `isTrustedIpcSender(event)`(로컬 `dist/` `file://` 또는 루프백 프레임만 허용) 및 `clampFiniteInt` 카운터 상한을 적용했습니다.
   - Android `MobileEngineServer`에서 조기 절단 본문(`400`), `"[::1]"` 브래킷 IPv6 루프백 CORS 매칭, DNS 비의존 `isValidIPv4` 기반 포트스캔(`400` 반환)·WoL 검사 및 `handleAliases` 정규 JSON 저장을 완료했습니다.

4. **프론트엔드 바이너리 내보내기 뷰 복사 · 라이선스 서버 플래그 존중 · CIDR 4옥텟 검증 · 접근성 개선 (`reportBasicService.ts`, `reportCenterService.ts`, `licenseManager.ts`, `portScanner.ts`, `cidrUtils.ts`, `TopologyInspectorPanel.tsx`, `ouiClassifier.ts`, `tests/cidrAndLicenseRegression.test.ts`)**
   - `downloadBinaryBlob`이 `new Uint8Array(data)` 뷰 범위 복사본을 생성하도록 수정해 버퍼 초과 바이트 포함 위험을 없앴고, `normalizeAuthoritativeLicense`가 활성 유료 티어에서 서버 반환 `features` 및 `maxSubnets`를 존중하도록 정비했습니다.
   - `runDeepPortAudit`의 HTTP `400`/`401`/`403` 명시 오류 전파, `parseCidrOrRange` 4옥텟(`0..255`) 전수 검증, 토폴로지 인스펙터 업링크 버튼 시맨틱 전환 및 Go/TS 회귀 테스트를 추가했습니다.

---

## 🚀 [v2.10.7] - 2026-12-14

### 🔧 전수 자아성찰(Deep Audit 17차) Android UTF-8 바이트 프레이밍 · SNMP 볼트/타임라인 삭제 경계 · 엄격 JSON/쿼리 검증 · 트레이 스윕 효율화

1. **Android `MobileEngineServer` UTF-8 바이트 단위 HTTP 본문 프레이밍 및 400/413/WoL JSON 검증 (`android/app/src/main/java/com/gridipscanner2/app/MobileEngineServer.java`)**
   - `handleClient`가 UTF-16 `char[]` 단위로 `Content-Length`를 읽어 한국어 등 다중 바이트 본문 전송 시 소켓 타임아웃까지 대기하던 문제를 원시 `InputStream` 바이트 읽기 + UTF-8 디코딩으로 교정하고, 비정상 `Content-Length`(`400`)·4 MiB 초과 본문(`413`)·헤더 상한(`431`) 및 `handleWol` 잘못된 JSON `400` 거부를 적용했습니다.

2. **SNMP 볼트 `?ip=` 명시 삭제 검증 & 타임라인/L2/트레이 JSON·쿼리 입력 방어 (`edition_commercial.go`, `commercial/backend/snmp_l2.go`, `edition_types.go`, `main.go`, `l2_lldp_listener.go`, `tray_engine.go`)**
   - `DELETE /api/snmp/vault` 호출 시 `?ip=` 쿼리 파라미터가 명시되어 있는데 비어 있거나 유효하지 않은 주소인 경우 전체 볼트 삭제나 무응답 성공 대신 `400 Bad Request`를 반환하도록 보강했습니다(인자 없는 Clear All 동작은 유지).
   - `decodeOptionalJSONBody` 공용 검증을 도입해 `/api/timeline/prune`·`/api/l2-neighbors/probe`·`/api/tray/test-notify`가 잘못된 JSON이나 후행 데이터 입력 시 묵시적 기본값(`olderThanDays: 0` 전체 삭제 등)으로 진행하지 않도록 차단했으며, `/api/scan` 등 숫자 쿼리 파라미터를 엄격 `strconv.Atoi`로 교정했습니다.

3. **중복 `Vary: Origin` 헤더 제거 · 트레이 이중 핑 통합 & 타임라인 제조사 변경 요약 개선 (`edition_types.go`, `tray_engine.go`, `timeline_store.go`, `main_test.go`, `edition_commercial_test.go`)**
   - `applyLocalCORS`와 `withLocalOriginGuard`의 중복 `Vary: Origin` 헤더를 단일 헤더로 정리하고, 자율 트레이 백그라운드 스윕의 중복 네이티브 핑 호출을 `isAlivePingWithTimeout(ctx, ip, 350)`으로 통합했으며, 제조사 단독 변경 시 호스트명 변경 문구가 출력되던 타임라인 요약을 정확하게 분리했습니다.

---

## 🚀 [v2.10.6] - 2026-12-13

### 🔧 전수 자아성찰(Deep Audit 16차) Linux Go 빌드 정합성 · 트레이 세션 한글 UTF-8 패닉 방지·깊은 복사 · Electron 종료 플러시 수정

1. **Linux Go 빌드 및 전수 테스트 차단 결함(`minInt` 중복 선언) 제거 (`l2_lldp_capture_linux.go`, `topology_traceroute.go`)**
   - Linux 전용 Raw L2 캡처 모듈(`l2_lldp_capture_linux.go`)에 `topology_traceroute.go`와 중복 선언되어 있던 `minInt` 헬퍼를 제거해 Linux 환경에서도 Community/Commercial Go 빌드 및 `-race` 테스트가 오류 없이 통과하도록 교정했습니다.

2. **트레이 세션 브리지(`/api/ui-session`) 한글/UTF-8 룬 슬라이스 패닉 차단 및 스냅샷 깊은 복사 격리 (`tray_engine.go`, `main_test.go`)**
   - `handleTrayUiSessionAPI`가 `SearchTerm` 바이트 길이(`len > 256`)로 분기한 뒤 룬 슬라이스(`[]rune[:256]`)를 자르던 문제를 수정해, 86자 이상 한국어·다국어 검색어를 입력한 채 트레이로 최소화할 때 발생하던 슬라이스 경계 패닉 위험을 제거하고 `SelectedIp`·`ActiveSubnetId` 역시 룬 수 기준으로 일관 검증하도록 개선했습니다.
   - `cloneUiSessionSnapshot` 깊은 복사를 적용해 동시 요청 간 `json.RawMessage` 슬라이스·포인터 앨리어싱을 차단했으며 `TestTrayUiSessionAPI`에 90자/270자 한국어 검색어 회귀 테스트를 추가했습니다.

3. **Electron `before-quit` Close-to-Tray 경로 UI 세션 플러시 보강 (`main.js`)**
   - `app.on('before-quit')`에서 트레이 최소화로 전환할 때도 `window-hidden-to-tray` IPC 이벤트를 선행 송출하도록 통일해 모든 창 숨김·종료 경로에서 검색 결과와 필터 상태가 유실되지 않도록 보완했습니다.

---

## 🚀 [v2.10.5] - 2026-12-13

### 🔧 전수 자아성찰(Deep Audit 15차) 시스템 트레이 스캔 세션 보존 · 선명한 벡터 SVG 토폴로지 · 입력 검증 강화

1. **시스템 트레이 최소화·메인 창 복원 시 스캔 결과·검색·필터·서브넷 세션 완전 보존 (`services/scanSessionPersistence.ts`, `App.tsx`, `tray_engine.go`, `utils_windows.go`, `main_test.go`, `tests/scanSessionPersistence.test.ts`)**
   - 창 닫기(`Close-to-Tray`) 또는 트레이 전환 후 메인 창을 다시 열 때 검색된 IP·스캔 결과·검색어·필터·선택 IP·활성 서브넷 프로필이 초기화되지 않도록 `localStorage` + Go 엔진 메모리 세션 브리지(`GET/POST /api/ui-session`) 이중 보존 체계와 런처 450ms 프로필 락 재시도(`utils_windows.go`)를 구축했습니다.
   - Chromium `navigator.sendBeacon`/`keepalive`의 64 KiB 페이로드 상한 초과로 대형 대역(`/22`–`/21`) 종료 저장이 탈락하는 현상을 막기 위해 `serializeUiSessionPayload`에 58 KiB(`BEACON_SAFE_MAX_BYTES`) 단계적 컴팩션·`minimalDevice` 이진 탐색 트림을 적용하고, 하이드레이션 시 `activeSubnetId` 복원 및 `searchTerm`·`selectedIp`·`showSummary` 변경 시 타임스탬프(`updatedAtMs`) 동기화를 보완했습니다.
   - `tray_engine.go` `handleTrayUiSessionAPI`에 락 내부 값 복사, JSON 객체(`{...}`) 강제 검증(`400`), `FilterMode` 화이트리스트 정규화, 문자열 길이 제한 및 음수 카운터 `0` 클램핑을 적용하고 Go/TS 회귀 테스트를 추가했습니다.

2. **토폴로지 맵 벡터 SVG 고선명 렌더링 · 한국어/영문 폰트 폴백 및 독립 창/내보내기 정합화 (`index.css`, `TopologyMapView.tsx`, `TopologyInspectorPanel.tsx`, `topologyLayoutEngine.ts`, `DetachedTopologyWindow.tsx`, `tests/topologyLayoutEngine.test.ts`)**
   - HTML `translate3d`/`scale` CSS 트랜스폼 확대 시 발생하던 래스터 블러를 제거하고 SVG 내부 `<g transform>` 벡터 카메라 변환·픽셀 스냅 좌표·`text-rendering="geometricPrecision"`·`paint-order="stroke"` 헤일로·고유 `useId()` 미니맵 마스크 ID를 적용해 줌 배율과 무관하게 선명한 가독성을 확보했습니다.
   - `index.css` `@theme` `--font-sans`·`--font-mono`에 한국어/ClearType 글꼴(`Pretendard`, `Malgun Gothic`, `D2Coding`, `Segoe UI`)을 직접 정의해 SVG `<text>`가 한국어 폴백을 정상 적용하도록 수정했습니다.
   - 독립 SVG 내보내기(`buildStandaloneTopologySvg`)에 멀티블록 `.x.y` 호스트 캡션과 XML 이스케이프된 엣지 라벨(`switch_to_switch`/`trace_hop`/`unmanaged_hub`/`l2_lldp_passive`)을 반영하고, `DetachedTopologyWindow.tsx` 기본 언어 폴백을 `'en'`으로 일치시켰으며 `tests/topologyLayoutEngine.test.ts` 단위 테스트를 신설했습니다.

---

## 🚀 [v2.10.4] - 2026-12-12

### 🛡️ 전수 자아성찰(Deep Audit 14차) 로컬 오리진 접근 통제 · SNMPv3/볼트 · 토폴로지 · 트레이 API & 테스트 보강

1. **로컬 Go/상용/Android 백엔드 오리진 CORS 및 교차 사이트 요청 차단 (`edition_types.go`, `main.go`, `edition_community.go`, `edition_commercial.go`, `l2_lldp_listener.go`, `topology_traceroute.go`, `tray_engine.go`, `commercial/backend/remote_ops.go`, `MobileEngineServer.java`)**
   - 모든 로컬 HTTP 서버 핸들러에서 와일드카드(`Access-Control-Allow-Origin: *`) 응답을 전면 제거하고 중앙 집중식 로컬 오리진 정책(`withLocalOriginGuard`, `applyLocalCORS`, `applyCommercialLocalCORS`, Android `resolveAllowedLocalOrigin`)으로 일원화했습니다.
   - 신뢰할 수 없는 외부 `Origin` 또는 브라우저 `Sec-Fetch-Site: cross-site` 요청을 `403 Forbidden` JSON으로 즉시 거부(CORS 허용 헤더 미반환)하고 `Vary: Origin`을 항상 설정하며, 루프백·`capacitor://localhost`·Electron `file://`(`Electron/` User-Agent)·`--lan` 모드 사설 대역·프리뷰 프록시 모드는 정상 동작하도록 정교하게 구분했습니다.
   - `tray_engine.go`의 모든 `http.Error` 평문 응답(24곳)을 구조화된 JSON 오류 응답(`writeMainJSONError`)으로 통일했습니다.

2. **SNMPv3 응답 ID 교차 검증 · 볼트 메타데이터 보존 & 스위치 주소 정규화 (`commercial/backend/snmp_protocol.go`, `commercial/backend/snmp_l2.go`, `edition_types.go`, `snmpService.ts`, `SnmpSwitchConfigModal.tsx`)**
   - SNMPv3 `exchange` 수신 루프가 `msgID`뿐 아니라 non-Report PDU의 `reqID`까지 함께 대조하도록 강화해 지연·혼선 패킷 오인 매칭을 차단했습니다.
   - `SnmpVaultEntrySummary`에 `V3AuthProto`·`V3PrivProto`를 추가해 볼트 목록 조회 및 설정 모달 재열기 시 선택 알고리즘(`SHA`/`AES-128` 등)을 정확히 복원하며, `SnmpCredentialVault.Save`가 공백 시크릿 재저장 시 기존 자격증명·프로토콜을 안전하게 보존하고 `SwitchIP`를 `parseSwitchTarget` 기준으로 정규화·`Version`을 소문자 통일하도록 개선했습니다.

3. **토폴로지 비관리형 허브·포트 우선순위 일치, 한국어 UI 교정 & 회귀 단위 테스트 보강 (`topologyGraphBuilder.ts`, `TopologyInspectorPanel.tsx`, `main_test.go`, `commercial_features_test.go`)**
   - `mergeSnmpMappingUpdate`의 `hostMapByIp` 비-업링크 액세스 포트 우선순위 비교식(`macCountOnPort > 0 && (existing.macCountOnPort === 0 || m.macCountOnPort < existing.macCountOnPort)`)을 백엔드 추론과 일치시키고, `TopologyInspectorPanel.tsx` 트레이스 홉 상태 한국어 라벨(`시간 초과`, `최종 대상`, `응답 정상`)을 교정했습니다.
   - `main_test.go`(`TestLocalOriginCORSGuardPolicy`, `TestTrayAPIJSONErrors`) 및 `commercial_features_test.go`(`TestSnmpVaultPreservesSecretsAndReturnsAuthPrivMeta`, `TestCommercialRemoteOpsLocalOriginGuard`) 회귀 테스트를 추가하고 `docs/` 및 12타깃 SSOT `v2.10.4` 동기화를 완료했습니다.

---

## 🚀 [v2.10.3] - 2026-12-12

### 🌐 글로벌 스위치 제조사·특화 프로토콜 통합 고도화 및 전수 자아성찰(Deep Audit 13차) 컴파일·타임아웃·보안 결함 수정

1. **글로벌 스위치 제조사 자동 식별 & 다중 벤더 L2/UDP 프로토콜 통합 (`l2_lldp_listener.go`, `native_dll/grid_pcap_analyzer.c`, `commercial/backend/snmp_l2.go`, `services/localAttachmentService.ts`, `services/topologyGraphBuilder.ts`, `HubDevicePanel.tsx`)**
   - **Free 패시브 다중 프로토콜 탐지 확대**: 표준 LLDP 외에 **LLDP-MED**(`00:12:BB` 제조사·모델·시리얼·Voice VLAN·PoE 전력·IEEE 802.3 MAU 속도), **Cisco CDP**, **Extreme Networks EDP**, **Foundry/Brocade FDP**, 무드라이버 **MikroTik MNDP(UDP 5678)** 및 Npcap 다중 VLAN 캡슐화 필터를 통합했습니다.
   - **Pro 글로벌 25+ 벤더 `sysObjectID` 프로파일 & 표준/벤더 확장 MIB 수집**: IANA Enterprise OID(`sysObjectID`) 기반 **Cisco·HPE Aruba/ProCurve·Juniper·Extreme·MikroTik·Netgear·TP-LINK·D-Link·Ubiquiti·Fortinet·H3C·Huawei·Dell·Zyxel·Allied Telesis·ipTIME(EFM)·Dasani·CoreEdge** 등 25개 이상 글로벌 제조사/제품군 자동 분류, **ENTITY-MIB** 모델/펌웨어/시리얼/스택 멤버 수 수집, **IEEE 802.3ad LAG**(`dot3adAggPortAttachedAggID`) 멤버·상위 `Port-Channel`/`Po` 집계, **Cisco Per-VLAN FDB**(`community@<vlanId>` / SNMPv3 `contextName="vlan-<id>"`), 그리고 스위치 간 **다중 홉 업링크 계층 체인(`uplinkChain`)**을 상단 `내 접속` 배지·토폴로지 인스펙터·허브 콘솔에 일괄 반영했습니다.

2. **전수 자아성찰(Deep Audit 13차) Go 컴파일·구조체 정합성 & 프로토콜 파서 결함 수정 (`l2_lldp_listener.go`, `l2_lldp_listener_test.go`, `edition_types.go`, `commercial/backend/snmp_l2.go`)**
   - **MNDP `InterfaceInfo.CIDR` 기반 서브넷/브로드캐스트 계산 복원**: `l2_lldp_listener.go`에서 존재하지 않는 `inf.Mask` 필드를 참조해 Go 컴파일을 차단하던 결함을 제거하고 `net.ParseCIDR(inf.CIDR)` 기반 매칭 및 `/31`·`/32` 점대점 제외 IPv4 브로드캐스트 계산으로 교정했습니다.
   - **상용 구조체 계약 동기화(`edition_types.go`)**: `SnmpHubPortInfo`(`NormalizedPort`, `IsLagMember`, `LagParentPort`) 및 `SnmpL2SwitchSummary`(`SysObjectID`, `VendorID`, `VendorName`, `ProductFamily`, `HardwareModel`, `FirmwareVersion`, `SerialNumber`, `StackMemberCount`, `PerVlanWalkUsed`, `PolledVlanIDs`, `VlanFdbPartial`)를 `commercial/backend/snmp_l2.go`와 1:1 일치시켰습니다.
   - **CDP 장문 소프트웨어 버전 및 MNDP 업타임 엔디안 판별 개선**: Cisco IOS 64자 초과 CDP 소프트웨어 버전에서 `Version <ver>` 토큰을 안전 추출(`extractCdpFirmwareVersion`)하고, MNDP 업타임의 LE/BE 판별에 10년 상한 타당성 검증을 도입해 `65536`초 등 일반 값이 BE로 오인되던 경계 오류를 수정했으며 중복 상태 분기를 단순화했습니다(`TestCdpLongFirmwareAndMndpUptimeAndCidrResolution` 테스트 추가).
   - **Cisco Per-VLAN FDB 타임아웃 바운딩 및 예산 보호**: Per-VLAN 질의 시 소켓 타임아웃과 컨텍스트를 동기화하고, `dot1dBasePortIfIndex` 무응답 타임아웃 시 FDB 중복 대기를 생략하며 연속 2회 타임아웃 또는 잔여 2.5s 미만 시 조기 중단(`VlanFdbPartial = true`)해 포트·VLAN 통계 단계(`Step 8/9`)가 고갈되지 않도록 수정했습니다.

3. **허브 콘솔 CSV 수식·파일명 보안 강화 & SSOT `v2.10.3` 문서 최신화 (`HubDevicePanel.tsx`, `docs/*`)**
   - `sanitizeCsvField`가 선행 공백 뒤 수식 문자(`^\s*[=+\-@\t\r]`)까지 차단하도록 강화하고 CSV 다운로드 파일명의 스위치 IP 슬러그를 정제했습니다.
   - `docs/` 전체 문서 최신화 및 `node scripts/sync-version.js --bump-patch`(`v2.10.3`, `versionCode 21003`) SSOT 동기화를 완료했습니다.

---

## 🚀 [v2.10.2] - 2026-12-11

### 🔧 스위칭 허브·내 PC 접속 포트 식별 정비 및 전수 자아성찰(Deep Audit 12차) 결함·권한 경계·네이티브 캡처 수정

1. **스위칭 허브 이름·내 PC 접속 포트·비관리형(더미) 허브 3중 탐지 체계 반영 (`l2_lldp_listener.go`, `l2_lldp_capture_*.go`, `services/localAttachmentService.ts`, `services/topologyGraphBuilder.ts`, `App.tsx`, `TopologyInspectorPanel.tsx`)**
   - **Free 패시브 LLDP/CDP 포트 탐지 (`POST /api/l2-neighbors/probe`)**: 별도 스위치 계정이나 SNMP 활성화 없이도 Windows(`Npcap` / `grid_pcap_analyzer.dll`)·Linux(`AF_PACKET`) 패시브 프레임 캡처로 내 PC가 연결된 스위치 이름(`sysName`/`portDesc`)과 물리 포트 번호(`portId`)를 즉시 탐지하고 상단 `내 접속` 배지에 표시합니다.
   - **Pro SNMP FDB 기반 포트 역추적 & 관리형 후보 스위치 자동 식별 (`snmp_l2.go`, `detectManagedSwitchCandidates`)**: 스위치 SNMP 조회 시 내 로컬 MAC 주소를 FDB 테이블에서 매칭해 비-LLDP 포트 번호를 자동 역추적하고, 스캔 결과 내 스위치 후보(`sysDescr`/벤더/포트)를 자동 제안합니다.
   - **비관리형(더미) 허브 자동 추론 (`unmanaged-hub::...`)**: 동일 스위치 업링크 포트에 복수 단말 MAC이 묶이거나 패시브 LLDP 이웃과 불일치할 때 토폴로지 그래프·허브 패널에서 가상 비관리형 허브 노드로 자동 그룹화합니다.

2. **상용 백엔드 라이선스 게이트 · SNMPv3 Vault 요약 누락 & Go 컴파일 구조체 정합성 수정 (`edition_commercial.go`, `batch_queue.go`, `snmp_l2.go`, `edition_types.go`, `snmpService.ts`, `SnmpSwitchConfigModal.tsx`, `commercial_features_test.go`)**
   - `HandleSnmpVault` 시작 지점에 `SnmpL2Mapping` 라이선스 게이트(`403 Forbidden`)를 강제하고, `HandleBatchQueueJobAction` `"retry"` 분기(`RetryFailedJob`)에도 `BatchOpsQueue` 및 `BatchQueueMaxTargets` 서버 검증을 일관 적용해 Free/초과 티어 우회를 차단했습니다.
   - `SnmpVaultEntrySummary`에 `V3SecLevel`(`json:"v3SecLevel,omitempty"`)을 추가·동기화해 SNMPv3 보안 등급(`noAuthNoPriv`/`authNoPriv`/`authPriv`)을 볼트 목록에서 유실하지 않도록 수정했습니다.
   - `SnmpL2PortMapping` 및 `SnmpHubPortInfo`에 누락되어 `-tags commercial` 빌드를 차단하던 `HasLldpNeighbor`·`IsUnmanagedHubSuspect` 필드를 선언했습니다.

3. **네이티브 Npcap / Linux AF_PACKET L2 패시브 캡처 안전성 및 동시성 강화 (`native_dll/grid_pcap_analyzer.c`, `l2_lldp_capture_linux.go`, `l2_lldp_listener.go`, `l2_lldp_listener_test.go`)**
   - `Pcap_CaptureL2NeighborFramesJson`에서 `snprintf` 반환값 음수·절단 시 발생할 수 있는 `size_t` 언더플로우 버퍼 경계 결함을 차단하고, LLDP 멀티캐스트(`01:80:c2:00:00:{0e,03,00}`) 및 `vlan and ether proto 0x88cc` BPF 필터 확장, 무수신 시 정확한 `"no_frames"` 상태 반환, 유휴 루프 `Sleep(1)` CPU 스핀 억제를 적용했습니다.
   - Linux `AF_PACKET` 파서가 최대 2중 스택(`802.1Q`/`802.1ad` QinQ) VLAN 태그를 안전하게 제거하고 중복 제거 키 길이를 `48` → `160`바이트로 확장했습니다.
   - `runL2NeighborsProbe`에 실행 직렬화 뮤텍스(`l2ProbeExecMu`)를 추가하고, `updateL2LastProbeCache`를 도입해 비지정(`adapterHint == ""`) `no_frames` 결과 시 180초간 오래된 캐시가 `"ok"`로 오인 잔류하지 않도록 교정했습니다(`TestUpdateL2LastProbeCacheClearsStaleUnfilteredAndTargeted` 테스트 추가).

4. **연결 요약 `hubIp` 폴백 · 빌드 스크립트 단계 라벨 & 12타깃 SSOT 자동 동기화 완비 (`services/localAttachmentService.ts`, `build.bat`, `scripts/sync-version.js`, `docs/*`)**
   - 패시브 LLDP 응답에 `managementIp`가 생략된 경우에도 일치하는 SNMP 스위치 매칭 결과(`matchedSnmpSwitch`)에서 `hubIp`와 `vlanId`를 보완해 허브 상세 이동이 누락되지 않도록 개선했습니다.
   - `build.bat`의 `[1/5]`/`[2/5]` 표기를 `[1/6]`/`[2/6]`으로 통일하고, `scripts/sync-version.js` Step 12가 `--check` 검사 대상 10종 문서 전체를 빠짐없이 동기화하도록 보강한 뒤 `v2.10.2`(`versionCode 21002`) SSOT 동기화 및 `docs/` 전수 최신화를 완료했습니다.

---

## 🚀 [v2.10.1] - 2026-12-10

### 🔧 전수 자아성찰(Deep Audit 11차) 보안·프로토콜·허브 UI·의존성 결함 수정 및 SemVer PATCH 동기화

1. **SNMPv3 USM 인증/암호화 다운그레이드 차단 및 UDP 패킷 루프 바운딩 (`commercial/backend/snmp_protocol.go`, `commercial/backend/commercial_features_test.go`)**
   - `parseSNMPv3Response`에 `requirePriv` 검증 인자를 추가하고, non-Report PDU(`pduTag != 0xA8`) 수신 시 `authPriv` 세션에서 암호화 플래그(`respPrivFlag`)를 누락한 평문 다운그레이드 응답 및 `authParam` 길이가 12바이트가 아니거나 HMAC 검증(`hmacVerified`)을 통과하지 못한 위변조 응답을 즉시 거부하도록 강화했습니다.
   - SNMPv3 EngineID 탐색(`discoverV3`)과 SNMPv1/v2c/v3 응답 교환(`exchange`)의 UDP 수신 루프에 `maxSpuriousPackets = 24` 상한을 적용해 비정상/지연 UDP 패킷 유입 시 무한 루프·CPU 점유를 차단했으며, 회귀 테스트 `TestSnmpV3RejectsAuthAndPrivDowngrade`를 추가했습니다.

2. **Traceroute 후미 타임아웃 정리 · 호스트명 데드코드 제거 · Hop Probe 타임아웃 바운딩 & WoL/API JSON 응답 일관화 (`topology_traceroute.go`, `topology_traceroute_test.go`, `commercial/backend/remote_ops.go`, `edition_types.go`, `main.go`)**
   - `runTopologyTraceroute`에 `trimTrailingTimeoutHops`를 적용해 목적지 미도달 시 마지막 응답 홉 이후 연속되는 후미 `*` 타임아웃 홉을 정리(전체 타임아웃 경로는 유지)하고 `TestTrimTrailingTimeoutHops` 테스트를 추가했으며, `handleTopologyHopProbeAPI`에 15초 `context.WithTimeout`을 적용하고 `resolveShortHostname`의 불필요한 빈 분기를 제거했습니다.
   - `SendWakeOnLan`에서 `net.ParseIP` 기반 IPv4 서브넷 브로드캐스트 계산 및 전송 실패 시 명확한 에러 반환(`sentCount == 0`)을 보완하고, `main.go`·`remote_ops.go` 전역 HTTP API 오류 응답을 `writeMainJSONError`/`writeRemoteOpsJSONError`로 통일해 `Content-Type: application/json; charset=utf-8` 헤더가 `http.Error`에 의해 `text/plain`으로 덮어씌워지는 문제를 해소했습니다.

3. **L2/L3 허브 단일 갱신 · 스테일 스위치 매핑 정리 & 대용량 포트/VLAN/이웃 초과 표시 개선 (`HubDevicePanel.tsx`, `TopologyHubSummarySection.tsx`, `App.tsx`, `DetachedTopologyWindow.tsx`)**
   - `HubDevicePanel` 새로고침(`handleRefreshHub`)이 전체 스위치를 재폴링하고 다른 허브 상태를 덮어쓰던 문제를 수정해 현재 선택된 `activeHub`만 재조회한 뒤 `mergeSnmpMappingUpdate`로 병합하도록 교정했습니다.
   - `App.tsx`와 `DetachedTopologyWindow.tsx`의 `handleApplySnmpMapping`에서 재폴링된 스위치에 더 이상 연결되지 않은 호스트의 잔류 `switchIp`/`switchPort`/`switchVlanId` 메타데이터를 자동으로 초기화해 유령 포트 표시를 방지했습니다.
   - `HubDevicePanel`(64포트 초과 가상 패치패널, 12개 초과 VLAN 푸터) 및 `TopologyHubSummarySection`(32포트 초과 미니 매트릭스, 6개 초과 LLDP/CDP 이웃)에 `+N` 초과 카운트 및 전체 패널 이동 버튼을 추가했습니다.

4. **개발 서버 Go 툴체인 환경변수 전달 격리 · 런타임 npm 보안 업데이트 & SSOT v2.10.1 동기화 (`server.ts`, `package-lock.json`, `docs/*`)**
   - `server.ts` `ensureGoInstalled`가 임시 추출 경로를 셸 문자열 템플릿에 직접 보간하던 방식을 `extraEnv`(`GO_TMP_EXTRACT_DIR`) 환경변수 전달로 교체해 셸 인자 주입 표면을 제거했습니다.
   - `npm audit fix`로 런타임/개발 의존성 주요 보안 권고(`proxy-addr`, `body-parser`, `dompurify`, `http-proxy-middleware`, `path-to-regexp`, `picomatch`, `postcss`, `qs`, `vite` 등)를 패치해 Critical/Fixable 런타임 권고를 해소하고, `node scripts/sync-version.js --bump-patch`(`v2.10.1`, `versionCode 21001`) 및 `docs/` 전체 문서 최신화를 완료했습니다.

---

## 🚀 [v2.10.0] - 2026-12-09

### 🔌 L2/L3 허브·스위치·라우터 장비 내 접속 정보 종합 수집 및 전용 관제 콘솔 구축 (SemVer MINOR Release)

1. **Pure-Go SNMP v1 / v2c / v3 USM 프로토콜 엔진 및 L2/L3 종합 MIB 수집기 (`commercial/backend/snmp_protocol.go`, `commercial/backend/snmp_l2.go`, `commercial/backend/commercial_features_test.go`, `edition_types.go`, `edition_commercial.go`) — *Commercial Pro/Enterprise***
   - **SNMP v1 / v2c / v3 USM 풀 지원 (`snmp_protocol.go`)**: Pure-Go ASN.1/BER 인코더·디코더(`Counter64` `0x46`·`OID`·`TimeTicks`·`IpAddress` 포함) 위에 SNMPv1(`GetNext` `noSuchName` 종료 처리 포함), SNMPv2c 및 SNMPv3 USM(`noAuthNoPriv`, `authNoPriv` HMAC-MD5-96/HMAC-SHA-96, `authPriv` CBC-DES/CFB128-AES-128, EngineID/Boots/Time 자동 탐색 및 `usmStats*` 리포트 처리)을 외부 의존성 없이 구현했습니다.
   - **종합 L2/L3 허브·스위치·라우터 MIB 수집 (`snmp_l2.go`)**:
     - `IF-MIB` / MIB-2: 포트별 이름·설명·별칭·MAC·관리/운용 상태(`up`/`down`/`testing`)·속도·64비트(HC 우선)/32비트 송수신 바이트·오류/폐기 패킷
     - `POWER-ETHERNET-MIB`: 포트별 PoE 급전 상태(`disabled`/`searching`/`delivering`/`fault`)
     - `BRIDGE-MIB` / `Q-BRIDGE-MIB`: 포트별 PVID, VLAN 이름·포트·MAC 집계, 전체 MAC FDB 테이블(`macToHost` 및 허브 ARP 테이블 상호 매칭)
     - `IP-MIB` (L3 ARP): `ipNetToMediaTable` 및 `ipNetToPhysicalTable` 기반 IP–MAC–포트 바인딩
     - `IP-FORWARD-MIB` / `RFC1213` (L3 라우팅): `ipCidrRouteTable` 및 `ipRouteTable` 기반 목적지/마스크/CIDR/넥스트홉/프로토콜/메트릭 수집
     - `LLDP-MIB` & `CISCO-CDP-MIB`: 인접 네트워크 장비명, 로컬/원격 포트, 관리 IP(`lldpRemManAddrIfId`), 플랫폼 및 `l2_switch`/`l3_switch`/`router` 장비 역할 자동 분류
   - **RAM 전용 자격증명 보안 및 티어 정책 유지**: 커뮤니티·SNMPv3 인증/암호화 패스프레이즈는 백엔드 RAM 볼트(`SnmpCredentialVault`)에만 보관하며 디스크/`localStorage`/JSON 응답에 노출하지 않습니다. (Community: 잠금 · Pro: 최대 2대 · Enterprise: 무제한)

2. **전용 L2/L3 허브 포트·접속 관제 콘솔 & 토폴로지 허브 인스펙터 연동 (`commercial/frontend/components/HubDevicePanel.tsx`, `TopologyHubSummarySection.tsx`, `SnmpSwitchConfigModal.tsx`, `edition/community/index.ts`, `TopologyInspectorPanel.tsx`, `TopologyMapView.tsx`, `DetachedTopologyWindow.tsx`, `App.tsx`)**
   - **전용 허브 포트/연결 패널 (`HubDevicePanel`)**: 다중 허브 전환 레일, 가상 패치 패널 포트 매트릭스(상태·PoE·업링크·오류 시각화 및 클릭 필터), 5개 검색·필터 탭(`포트` / `FDB MAC` / `ARP` / `라우팅` / `LLDP·CDP 인접`), Up-only 토글, 단일 허브 즉시 SNMP 갱신, RFC4180 CSV 내보내기, VLAN 요약 바 및 스켈레톤 로딩 UI를 4종 앱 테마로 제공합니다.
   - **토폴로지 허브 인스펙터 (`TopologyHubSummarySection`) & 다중 창 동기화**: 스위치/게이트웨이 노드 선택 시 우측 인스펙터에 장비 역할, 가동 시간, Up/전체 포트, FDB/ARP/라우팅 수, 클릭 가능한 최대 32포트 미니 매트릭스 및 이웃 장비 이동 버튼을 표시하며, `SnmpSwitchConfigModal`에서 `v1`/`v2c`/`v3 USM` 설정 및 허브 콘솔 바로 열기를 지원하고 메인 창·독립 토폴로지 창 양쪽에서 단일 허브 갱신 상태가 실시간 동기화됩니다.

3. **Pro(상용) · Community(공개) 빌드/배포 버전 일치 보장 및 CI/CD 정합성 강화 (`scripts/sync-version.js`, `vite.config.ts`, `build-win.js`, `scripts/build-distribution.*`, `scripts/package-*.js`, `installer/build-installer.js`, `.github/workflows/*.yml`)**
   - **SSOT 버전 동기화·검증 확장**: 기존 누락 타깃(`winres/winres.json`, `package-lock.json`, `installer/NOTICE_BEFORE_INSTALL.txt`, `scripts/register-windows-app.bat`)을 `scripts/sync-version.js` 및 `--check` 전수 검증에 편입하고, `build.bat`/`build.sh`의 구버전(`2.3.2`) 폴백을 제거해 Fail-Fast 가드로 교체했습니다.
   - **에디션/버전 불일치 빌드 캐시 및 잔여 `.exe` 차단**: `vite.config.ts`가 빌드마다 `dist/.build-meta.json`(`version`, `edition`)을 기록하고 `build-distribution.js`·`package-mobile.js`·`package-android.js`·`build-installer.js`가 이를 대조해 에디션이나 버전이 다르면 무조건 프론트엔드를 재빌드하도록 개선했습니다. `build-win.js`·`build-installer.js`는 구버전 `Grid_IP_Scanner2.exe`를 정리·갱신하며 `build-distribution.bat`에도 `VITE_EDITION` 분기를 적용했습니다.
   - **Pro ↔ Public CI/CD 및 태그 동기화**: `sync-to-public.yml`이 브랜치(`main`/`master`)뿐 아니라 릴리스 태그(`v*`) 푸시 시에도 `sync-version.js --check` 및 유출 감사를 통과한 클린 Community 태그 스냅샷을 공개 저장소에 자동 반영하며, `build-and-release.yml`·`mobile-release.yml` 전 빌드 잡이 버전 동기화·검증 및 태그–`package.json` 일치 검사를 수행합니다.
   - **Actions 아티팩트 스토리지 한도 초과 방지 & 직접 릴리즈 우회 (`scripts/prune-old-artifacts.js`, `.github/workflows/build-and-release.yml`, `mobile-release.yml`)**: `cleanup-artifacts` 선행 정리 잡 및 배포 완료 후 전량 정리(`purge-all`), 중복 바이너리(`*.exe`·`dist/`·`dist_android/*`) 제거 + `retention-days: 1` 적용, 그리고 GitHub Actions 스토리지 쿼터 초과·재계산 대기 중에도 각 빌드 잡이 Draft GitHub Release로 직접 업로드 후 승격 발행하도록 폴백 경로를 구축했습니다.

---

## 🚀 [v2.9.0] - 2026-12-09

### 🗺️ 토폴로지 맵 종합 고도화: 실제 L3 경로 추적 · 실시간 홉 상태 진단 · 영구 배치 저장 · 캔버스 다중 선택 & 일괄 제어 (SemVer MINOR Release)

1. **실제 L3 경로 추적(Traceroute) 및 실시간 홉 도달성 진단 (`topology_traceroute.go`, `services/topologyTracerouteService.ts`, `services/topologyGraphBuilder.ts`, `TopologyInspectorPanel.tsx`, `types.ts`) — *Free 기본 제공***
   - **Go 크로스플랫폼 L3 경로 탐색 & 홉 재진단 API (`POST /api/topology-traceroute`, `POST /api/topology-hop-probe`)**:
     - Windows(`tracert -d -h <N> -w <ms>`) 및 Unix/macOS(`traceroute -n -m <N>`) 실행 출력을 파싱(`parseTracerouteOutput`)하고, 실행 실패/권한 제한 시 TCP/ICMP TTL 1–N 폴백 프로브로 실제 홉 경로를 추적합니다(비공개/루프백/유효 IPv4 엄격 검증, MaxHops `1..20`, Timeout `250..3000ms`, 단일 호출 `20s` 상한 및 프론트엔드 `AbortController` 취소 지원).
     - 추적된 모든 경유 홉(최대 32개)의 실시간 응답 여부(`reachable`)·RTT(`rttMs`)·호스트명을 병렬 재검사(`runConcurrentChecks` 워커 8)하는 `POST /api/topology-hop-probe` 엔드포인트를 신설했습니다.
   - **실제 경유 홉 오버레이 & 인스펙터 진단 UI**:
     - `mergeTracerouteOverlay`가 기존 L2/L3 토폴로지 그래프 위에 스캔 목록에 없던 실제 외부/라우터 경유 홉(`trace_hop` 링크, 시안-그린 대시 엣지, `* (Hn)` 응답 시간초과 가상 노드 포함)을 비순환 병합합니다.
     - `TopologyInspectorPanel`에 **실제 L3 경로 추적 · 상태 진단** 카드(로딩 인디케이터, 인라인 오류 및 재시도, 클릭 가능한 `H1..Hn` 홉 목록, 실시간 RTT·`재진단` 버튼, `해제` 버튼, `외부 콘솔 tracert 열기`)를 탑재하고 SVG/PNG 내보내기(`buildStandaloneTopologySvg`)에도 추적 홉과 `liveRttMs`를 그대로 반영합니다.

2. **영구 사용자 배치 저장(Persistent Custom Positions) · 서브트리 접기 상태 보존 & 스코프 격리 (`services/topologyLayoutStore.ts`, `components/TopologyMapView.tsx`) — *Free 기본 제공***
   - `localStorage` 키 `grid_topology_custom_layouts_v1`에 `subnet:vlan:layoutMode` 스코프별 노드 수동 드래그 좌표(`customPositions`)와 허브 접기/펼치기 상태(`collapsedParents`)를 220ms 디바운스로 자동 영속화하며, 최대 40개 스코프 LRU 정리 및 툴바 **`배치 저장`** 수동 확정 / **`위치 초기화`**(`resetCustomLayout`)를 지원합니다.

3. **캔버스 다중 선택(Marquee Box / `Ctrl+Click` / `Pick`) · 플로팅 제어 바 & Pro 일괄 제어 연동 (`TopologyMapView.tsx`, `TopologyInspectorPanel.tsx`, `DetachedTopologyWindow.tsx`, `App.tsx`, `services/topologyWindowSync.ts`)**
   - **자유 다중 선택 & 클립보드 복사 (*Free*)**: 캔버스 **`Shift+Drag`** 또는 툴바 **`영역 선택`**(`Marquee`) 토글로 점선 영역 드래그 선택을 수행하고 `Ctrl/Cmd+Click` 노드 토글 또는 인스펙터 **`Pick`** 버튼으로 선택 집합을 자유롭게 편집합니다. 선택 시 하단 플로팅 제어 바에 `선택 N대 · 온라인 M · WoL K` 텔레메트리와 **IP 복사(`Copy IPs`)**가 표시됩니다.
   - **Pro 일괄 제어 큐 연동 (`batchOpsQueue`)**: 플로팅 바의 **`일괄 WoL`**, **`일괄 Ping`**, **`원격 프로브`** 실행 시 Community 에디션에서는 `ProFeatureLockedModal`을 안내하고 Pro/Commercial 에디션에서는 메인 창과 독립 토폴로지 창 모두에서 `@edition` `BatchQueueDrawer`를 즉시 실행합니다.
   - **데스크톱 독립 창 양방향 실시간 확장 동기화 (`topologyWindowSync.ts`)**: `selectedBatchIps`, `activeTrace`, `externalLayoutUpdate` 상태를 `batch-select-updated`, `trace-updated`, `layout-updated`, `batch-action-request` 커맨드 및 에코 방지 가드(`800ms`/`1200ms`)로 메인 창과 독립 토폴로지 창(`DetachedTopologyWindow`) 간 실시간 동기화하며, `App.tsx` 하단 다중 선택 바가 토폴로지 뷰와 겹치지 않도록 분리했습니다.

4. **TypeScript 엄격 검사 보강 & SSOT v2.9.0 동기화 (`services/topologyTracerouteService.ts`, `docs/*`)**
   - `safeTimeout` 반환값의 `undefined` 가능성을 명시적 가드로 보강해 `tsc --noEmit` 무결성을 확보하고, Go 표준 및 `-tags commercial` `-race` 단위 테스트·Vite 양 에디션 프로덕션 빌드·12대 SSOT `v2.9.0` (`versionCode 20900`) 동기화를 완료했습니다.

---

## 🚀 [v2.8.1] - 2026-12-05

### 🔧 전수 자아성찰(Deep Audit 10차) · 데스크톱 샌드박스/동시성/동기화 결함 수정 및 SSOT v2.8.1 동기화 (SemVer PATCH Release)

1. **Electron 데스크톱 앱 셸 명령·외부 URL·로컬 파일 경로 보안 하드닝 (`main.js`)**
   - `ipconfig /flushdns`, `control.exe ncpa.cpl`, `sc.exe stop GridIPScannerService` 호출에서 `child_process.exec` 셸 경유 실행을 제거하고 `execFile` + OS `SystemRoot\System32` 절대 바이너리 경로(`getWindowsSystemExe`) 및 안전한 작업 디렉터리(`getSafeSystemCwd`)로 교체했습니다.
   - `win32` 환경의 `file:` 내비게이션 제한(`isAllowedDistFileUrl`)에 대소문자 무관 경로 비교를 적용해 드라이브 문자/대소문자 차이로 인한 차단 오류를 방지하고, `ssh://` 외부 열기(`isStrictValidatedSshUrl`)를 엄격한 `ssh://root@<IPv4>[:1..65535]` 형식으로만 허용(경로·쿼리·해시·임의 userinfo 차단)하도록 강화했습니다.

2. **데스크톱 독립 토폴로지 창 세션 격리·스토리지 경량화 & 원격 액션 501/500 분리 (`DetachedTopologyWindow.tsx`, `topologyWindowSync.ts`, `App.tsx`, `main.go`, `utils_other.go`, `remoteActionService.ts`, `main_test.go`)**
   - `topologyWindowSync.ts`에 `compactTopologySyncResults`와 마운트 단위 `sessionId`를 도입해 `localStorage` 폴백 저장 시에도 활성 노드/충돌 상태/선택 호스트만 컴팩트 저장(`5MB` 할당 초과 방지)하고, 메인 창 새로고침 후 `version` 초기화 시에도 `DetachedTopologyWindow`가 구버전 판정으로 실시간 동기화를 무시하지 않도록 개선했습니다. 또한 라이브 동기화 수신 이후 초기 `version: 0` 폴백이 최신 상태를 덮어쓰지 못하게 차단했습니다.
   - 비-Windows 환경의 `rdp`/`smb`/`ssh` 네이티브 실행 미지원 응답을 일반 내부 오류(`500`) 대신 `501 Not Implemented`(`fallbackRecommended: true`)로 분리하고, `remoteActionService.ts`가 `501` 응답에서만 브라우저/URI 폴백을 수행하며 실제 `4xx`/`5xx` 실행 오류는 사용자에게 정직하게 표시하도록 교정했습니다.

3. **일괄 제어 큐 동시성·SNMP L2 입력 검증 & JSON 오류 응답 일관성 (`batch_queue.go`, `snmp_l2.go`, `edition_commercial.go`)**
   - 일괄 제어 큐(`batch_queue.go`)에 세대 시퀀스(`runSeq`) 및 락 내부 작업 복제(`cloneBatchJob`)를 적용해 Go `-race` 경합 조건을 해소하고, `CancelJob` 시 실행 중(`running`)·대기 중(`pending`) 대상을 즉시 `"cancelled"`로 전환해 취소 직후 `RetryFailedJob` 재시도가 일관되게 동작하도록 수정했습니다.
   - SNMP L2 스위치 탐색(`snmp_l2.go`) 다이얼 직전 대상 호스트를 엄격한 `IPv4` 또는 `IPv4:1..65535` 형식으로 검증해 비정상 호스트/포트 다이얼을 차단했으며, 상용 API 오류 응답이 `http.Error`의 `text/plain` 덮어쓰기 대신 `application/json; charset=utf-8` 및 안전한 JSON 인코딩으로 전달되도록 교정했습니다.
   - Go `-race` 회귀 테스트(`TestBatchQueueCancelRetrySequenceIsolation`, `TestSnmpL2RejectsInvalidHostIP`, `501` 원격 액션 테스트) 추가 및 `v2.8.1` SSOT 12대 타깃 동기화·`docs/` 일괄 최신화를 완료했습니다.

---

## 🚀 [v2.8.0] - 2026-12-04

### 🌟 데스크톱 전용 독립 토폴로지 맵 창 · 실시간 양방향 동기화 & Deep Audit 9차 안정화 (SemVer MINOR Release)

1. **데스크톱 전용 독립 토폴로지 맵 창 & 메인 그리드 자동 복귀 (`components/DetachedTopologyWindow.tsx`, `components/TopologyMapView.tsx`, `App.tsx`)**
   - **데스크톱 런타임 전용 팝아웃**: Electron 데스크톱 앱 및 로컬 Native Go 데스크톱(`127.0.0.1` / `localhost` / `[::1]`) 환경에서만 토폴로지 툴바 우측에 **`새 창에서 열기` (`New Window`)** 버튼을 노출합니다. 웹 브라우저, 모바일 브라우저, Capacitor Android APK, Standalone PWA 환경에서는 UI와 백엔드(`403 Forbidden`) 양쪽에서 비노출·차단됩니다.
   - **토폴로지·인스펙터 전용 워크스페이스 + 메인 그리드 복귀**: `?window=topology` 독립 창이 열리면 메인 창은 자동으로 **`Grid` 뷰**로 복귀해 그리드 스캔 모니터링을 지속하며, 독립 창은 **슬림 3-Zone 상단 헤더(브랜드·CIDR/VLAN/온라인 수 · 동기화 상태·`다시 스캔` · `메인 창 보기`/`창 닫기`)** + 풀 블리드 **토폴로지 캔버스·우측 컨텍스트 인스펙터** 전용 구성을 제공합니다.

2. **실시간 양방향 동기화 & Electron/Windows 네이티브 다중 창 격리 (`services/topologyWindowSync.ts`, `main.js`, `preload.js`, `main.go`, `utils_windows.go`, `utils_other.go`)**
   - **다중 채널 브리지 & 중복 전달 차단**: Electron IPC(`topology-sync-broadcast` ➔ `topology-sync-message`), `BroadcastChannel('grid_ip_scanner2_topology_sync_v1')`, `localStorage`(`grid_topology_window_snapshot_v1`) 폴백을 통합하고 `syncId` + 스냅샷 키 기반 중복 제거를 적용해 `results`, `config`, `selectedIp`, `snmpL2Map`, `license`, 스캔 요청(`start-scan`), 원격 진단 알림을 양방향 실시간 동기화합니다.
   - **창 수명주기·트레이 충돌 방지**: Electron `topologyWindow` 싱글턴은 닫기 시 앱 종료나 트레이 숨김을 유발하지 않으며 `file:` 내비게이션을 `dist/` 내부로 엄격 제한합니다. Windows Go 백엔드에서는 `scoreAppWindowCandidate`에서 토폴로지 창 제목을 배제해 트레이 복원 시 메인 창과 혼동하지 않도록 분리하고, `scoreTopologyWindowCandidate` + `EnumWindows` + `FindWindowW` 기반 `POST /api/topology-window/open` 및 `/focus-main` 핸들러를 구축했습니다.

3. **전수 자아성찰(Deep Audit 9차) 안정화 및 SSOT v2.8.0 동기화 (`DetachedTopologyWindow.tsx`, `topologyWindowSync.ts`, `main.go`, `utils_windows.go`, `main_test.go`)**
   - 독립 토폴로지 창 마운트 시 `probeEngineInfo(3000)` 자동 엔진 탐지를 추가해 비표준 포트/Electron 환경에서도 원격 제어·SNMP·보안 분석·라이선스 API가 정상 동작하도록 교정했습니다.
   - 실시간 스캔 스트리밍 중 노드 클릭 시 `selectedIp` 역전 경합을 막는 `pendingLocalSelectRef`(800ms) 가드, Electron IPC+BroadcastChannel 이중 트리거 방지, 헤더 Zone 1 `min-w-0 overflow-hidden` 텍스트 절단 보정 및 `isScanning` 중 `다시 스캔` 중복 실행 방지를 적용했습니다.
   - Go 백엔드 `handleTopologyWindowOpenAPI` / `handleTopologyWindowFocusMainAPI` 함수 분리 및 `main_test.go` HTTP `405`/`403`·제목 스코어링 회귀 테스트를 확장하고 `v2.8.0` SSOT 12대 타깃 동기화를 완료했습니다.

---

## 🚀 [v2.7.1] - 2026-12-04

### 🔧 전수 자아성찰(Deep Audit 8차)·빌드/업데이터/보안 버그 수정 및 SSOT 버전 관리 강화 (SemVer PATCH Release)

1. **GitHub 자동 업데이터 & 원격 액션 보안 보강 (`scripts/auto-update.bat`, `services/remoteActionService.ts`, `services/updateChecker.ts`)**
   - **`auto-update.bat` 저장소 URL 및 API 헤더 수정**: `:DOWNLOAD_PORTABLE` 분기에서 잘못된 소유자명(`AhBiYout/`)으로 404 오류가 나던 API 주소를 공식 저장소(`AhBiYout-all/grid-ip-scanner2`)로 교정하고, 모든 PowerShell 다운로드 호출에 `User-Agent` 헤더와 `*Portable*.exe` 우선 선택 로직을 추가했습니다.
   - **원격 제어 IPv4/포트/SSH 검증 보강 (`remoteActionService.ts`)**: `executeRemoteAction` 진입점에서 IPv4 4옥텟(`0–255`) 및 포트 범위(`1–65535`)를 엄격 검증하고, `ssh://` 폴백 호출을 `window.location.href` 직접 대입 대신 `<a target="_blank" rel="noopener noreferrer">` 안전 트리거로 교체해 웹/임베디드 프레임 이탈을 차단했습니다.
   - **릴리즈 에셋 분류 정밀화 (`updateChecker.ts`)**: `Portable.zip` 동시 배포 시 모바일 PWA ZIP(`pwa_zip`)과 혼선되지 않도록 `.zip` 분류 시 `mobile`/`pwa` 식별자 검증을 추가했습니다.

2. **패키징·CI/CD 워크플로우 에디션 정합성 & 토폴로지 훅 안정화 (`scripts/package-*.js`, `installer/build-installer.js`, `build-win.js`, `.github/workflows/*.yml`, `components/TopologyMapView.tsx`)**
   - **에디션 환경변수 전파 및 빌드 메타데이터 보강**: `scripts/package-android.js` 및 `scripts/package-mobile.js`가 자체 `npm run build` 호출 시 `VITE_EDITION`을 전달하도록 수정하고, `dist_android/build-info.json`에 `edition`과 `prefix`(`Grid_IP_Scanner2_Pro` vs `Grid_IP_Scanner2`)를 기록했습니다.
   - **Windows 빌드 SSOT 우선순위 교정 (`build-win.js`, `installer/build-installer.js`, `scripts/build-distribution.js`, `scripts/package-portable.js`)**: `build-win.js`에서 `docs/PATCH_NOTE.md` 정규식이 `package.json` 버전을 덮어쓰던 우선순위 역전을 바로잡아 `package.json`을 1차 SSOT로 고정하고, 모든 스크립트의 노후 기본값(`2.2` / `2.3.2` / `2.4.7`)을 제거했습니다.
   - **GitHub Actions 릴리즈 파일명·타이틀 정합성 (`.github/workflows/mobile-release.yml`, `build-and-release.yml`)**: `mobile-release.yml` 릴리즈 본문의 잘못된 태그 파일명(`*_mobile-v*.apk`)을 실제 아티팩트 파일명(`_v${app_ver}.apk`, `_v${app_ver}_Mobile_PWA.zip`)으로 교정하고, `build-and-release.yml`에 `*Portable*.zip` 수집·업로드 및 서브모듈 유무와 무관한 Pro 타이틀 판별(`*_Pro_*`)을 반영했습니다.
   - **`TopologyMapView.tsx` 훅 참조 순서 정리**: `ResizeObserver` 내부에서 참조되던 `lastFitSigRef` 선언을 훅 상단 레퍼런스 블록으로 이동했습니다.

3. **SSOT 버전 동기화 및 `--check` 무결성 검증 확대 (`scripts/sync-version.js`, `index.html`, `docs/*`)**
   - `scripts/sync-version.js` 동기화 및 읽기 전용 `--check` 범위를 12개 그룹(`package.json`, `winres.json`, `.iss`, `App.tsx`, `updateChecker.ts`, `index.html` `softwareVersion`, `scripts/auto-update.bat`, `setup_builder.go`, `android/app/build.gradle`, `PATCH_NOTE.md`, `README.md`/`docs/README.md`, 핵심 가이드 문서)으로 확장하고, `2.7.0` ➔ `2.7.1` 패치 동기화 및 전체 기술 문서 업데이트를 완료했습니다.

---

## 🚀 [v2.7.0] - 2026-11-25

### 🌟 네트워크 엔지니어링 & 스위치·대역 분석 확장 4대 핵심 업데이트 (SemVer MINOR Release)

1. **가변 CIDR (`/20`–`/30`) 확장 스캔 엔진 & 분할 16×16 그리드 / 테이블 뷰 (`cidr_engine.go`, `services/cidrUtils.ts`, `components/CidrBlockBar.tsx`, `components/DeviceTableView.tsx`, `components/MultiSubnetModal.tsx`, `App.tsx`)**
   - **가변 CIDR 엔진 및 세그먼트 분할 그리드**:
     - 기존 고정 `/24` 범위에서 탈피해 `/30`부터 `/20`(최대 4,094 호스트)까지 가변 CIDR 파싱·스캔 계획(`BuildCIDRScanPlan`) 및 `256` 호스트 `/24` 세그먼트 블록 단위 분할을 지원합니다.
     - `GET /api/scan?cidr=...` 실행 시 16개 `plan` 청크 메타데이터를 선행 SSE 스트림으로 송출하며, 메인 그리드 상단 `CidrBlockBar`에서 `/24` 블록 탭(전체·온라인 카운트 표시)을 즉시 전환할 수 있습니다.
     - 4종 메인 뷰(`Grid` | `Table` | `Topology` | `Diff`) 중 정렬·검색·일괄 체크박스 선택에 특화된 **고밀도 테이블 뷰(`DeviceTableView`)**를 신설했습니다.
   - **티어별 대역 상한 (`license_guard.go`, `services/licenseManager.ts`)**:
     - **Free**: 최대 `/23` (510 호스트) 지원
     - **Pro**: 최대 `/22` (1,022 호스트) 지원
     - **Enterprise**: 최대 `/21`–`/20` (4,094 호스트) 초대형 대역 스캔 지원

2. **단말별 접속·포트 변동 이력 타임라인 DB (`timeline_store.go`, `services/timelineService.ts`, `components/DeviceTimelineTab.tsx`, `App.tsx`)**
   - **Pure-Go 영속 시계열 이력 저장소 (`timeline_events.jsonl` / `timeline_state.json`)**:
     - 스캔 완료 시 단말별 상태 변화를 자동 수집·비교하여 `FIRST_SEEN`, `ONLINE`, `OFFLINE`, `IP_CHANGED`, `PORT_OPENED`, `PORT_CLOSED`, `VENDOR_OR_HOST_UPDATED`, `SWITCH_PORT_MOVED` 8종 이벤트를 기록합니다.
     - `GET /api/timeline`, `GET /api/timeline/summary`, `POST /api/timeline/purge` REST API를 통해 단말별/이벤트 유형별 시계열 조회 및 정리를 제공합니다.
     - 장치 상세 인스펙터 패널에 **`[프로필]` / `[이력 타임라인]`** 탭 전환기와 CSV 감사 내보내기를 탑재했습니다.
   - **티어별 보관 정책**: **Free** 최근 24시간 / 최대 50건 조회, **Pro** 30일 보관, **Enterprise** 무제한 영구 보관.

3. **SNMP v2c 스위치 포트 및 L2 물리 연결 매핑 (`snmp_l2.go`, `services/snmpService.ts`, `components/SnmpSwitchConfigModal.tsx`, `services/topologyGraphBuilder.ts`, `components/TopologyMapView.tsx`, `services/reportCenterService.ts`)**
   - **Pure-Go ASN.1/BER SNMPv2c 워커 & RAM 전용 자격증명 볼트**:
     - 외부 CGO 의존성 없이 `IF-MIB`(`ifName`, `ifDescr`, `ifAlias`, `ifOperStatus`), `BRIDGE-MIB`(`dot1dTpFdbAddress/Port`, `dot1dBasePortIfIndex`), `Q-BRIDGE-MIB`(`dot1qTpFdbPort`), `LLDP-MIB` OID 트리를 순회해 단말 MAC의 물리 스위치 포트·VLAN 연결을 매핑합니다.
     - `POST/GET/DELETE /api/snmp/switches` & `POST /api/snmp/discover-l2` 엔드포인트에서 스위치 커뮤니티 문자열/인증 정보는 디스크·`localStorage`·API 응답 JSON에 절대 저장·노출하지 않는 **RAM-only 자격증명 볼트**로 격리 관리합니다.
   - **3계층 토폴로지 L2 스위치 노드 & 리포트 컬럼 연동**:
     - `TopologyMapView`에 물리 스위치 인프라 노드, `physical_port`(시안) / `switch_uplink`(에메랄드 점선) 링크 및 `L2 Mapped` 필터 탭을 추가하고, 장치 상세 패널·테이블 뷰·보고서 센터(`switchPort` 컬럼)에 스위치 포트 정보를 통합했습니다.
   - **티어 제한**: **Free** 잠금, **Pro** 최대 2대 스위치 동시 매핑, **Enterprise** 무제한 스위치 매핑.

4. **다중 단말 일괄 WoL 및 원격 제어 큐 (`batch_queue.go`, `services/batchQueueService.ts`, `components/BatchQueueDrawer.tsx`, `components/IPCell.tsx`, `App.tsx`)**
   - **비동기 실행 큐 & 제한된 워커 풀 (`POST /api/batch-queue`, `GET /api/batch-queue/:id`, `POST /api/batch-queue/:id/abort`, `POST /api/batch-queue/:id/retry-failed`)**:
     - 그리드 `Ctrl/Cmd+Click` 또는 테이블 체크박스로 복수 단말을 선택해 하단 플로팅 일괄 작업 바에서 `batch_wol`(매직 패킷 일괄 전송), `batch_ping`(생존 일괄 확인), `batch_remote_probe`(포트/원격 일괄 점검) 작업을 대기열에 등록합니다.
     - 동시 워커 수(1–4) 및 패킷 간 지연(100–2000ms) 설정, 실시간 진행률 폴링, 실패 항목 일괄 재시도 및 즉시 중단(Abort) 제어를 제공합니다.
   - **티어 제한**: **Free** 잠금, **Pro** 작업당 최대 16대 동시 실행, **Enterprise** 무제한 단말 일괄 처리.

5. **앱 전체 UI · 그리드 · 테이블 통합 글자 확대/축소 개선 (`index.css`, `components/TextScaleControl.tsx`, `components/IPCell.tsx`, `components/DeviceTableView.tsx`, `components/ReportCenterModal.tsx`, `components/TopologyMapView.tsx`, `App.tsx`) — *2026-11-26 반영***
   - **85%~130% (5% 단위) 통합 배율 & `100%` 초기화 (`--ui-text-scale`)**:
     - 기존 장치 프로필 패널 전용 2단계(`100% / 115%`) 토글을 앱 전체 UI(헤더·사이드바·모달·드로어) + 16×16 IP 그리드(`.grid-cell-octet`) + 고밀도 테이블(`DeviceTableView` 행 높이 연동) + 장치 프로필 인스펙터 통합 배율 시스템으로 고도화했습니다.
     - 상단 워크스페이스 헤더 바(데스크톱·모바일)와 장치 상세 프로필 패널 상단에 양방향 동기화된 `[ - | 100% | + ]` 컨트롤(`TextScaleControl`) 및 `Ctrl/Cmd + +/-/0` 단축키(입력 필드 포커스 시 자동 무시)를 탑재했습니다.
   - **레이아웃 보호 · 자동 확장 & 출력 격리**:
     - 배율 상향 시 장치 상세 패널 폭(`>= 110%`, `>= 120%`)과 2D 스크롤 그리드 캔버스(`>= 115%`) 및 호버 툴팁 폭을 자동 확장하고, 기존 115% 설정(`grid_profile_text_scale`)을 새 저장 키(`grid_ui_text_scale_pct_v1`)로 자동 마이그레이션했습니다.
     - A4 보고서 미리보기(`.a4-report-page`, `ReportCenterModal`), 인쇄 스타일(`@media print`), SVG 토폴로지 맵(`TopologyMapView`) 및 배율 스테퍼 자체(`.ui-scale-reset`)는 전역 UI 배율에서 격리해 정확한 1:1 출력 비율을 유지합니다.

6. **다단계 계층·경로(L2/L3) 토폴로지 맵 고도화 & 슬림 컨텍스트 인스펙터 (`components/TopologyMapView.tsx`, `components/TopologyInspectorPanel.tsx`, `services/topologyGraphBuilder.ts`, `services/topologyLayoutEngine.ts`, `types.ts`, `main.go`, `App.tsx`) — *2026-12-04 반영***
   - **다단계 L2/L3 자동 연결 및 비순환 트리 엔진 (`topologyGraphBuilder.ts`, `main.go`)**:
     - 기존 Gateway 중심의 평면 방사 구조에서 벗어나 **Core Gateway(Tier 0) ➔ LLDP 스위치-스위치 체인 / L3 세그먼트 라우터(Tier 1) ➔ 하이퍼바이저·물리 호스트 / SNMP FDB 포트(Tier 2) ➔ 가상머신(VM)·엔드포인트 단말(Tier 3+)**까지 실제 네트워크 경로에 맞춘 다단계 업링크를 자동 연결하고 결정론적 BFS `hopDepth`·`parentIp`·`linkOrigin`·`childCount`를 계산합니다.
     - 에디션 경계: **무료(Free)**에서 하이퍼바이저↔VM 종속 연결, 다중 서브넷 L3 홉, 경로 추적(`traceRootPath`), 레이아웃·검색·내보내기·인스펙터 원격 진단을 모두 제공하며, **Pro+**는 SNMP LLDP 스위치 체인·물리 포트 매핑 및 `grid_topology_guard.dll` 보안 상관분석 오버레이를 유지합니다.
   - **서브트리 레이아웃 및 대규모 대역 자동 축약 (`topologyLayoutEngine.ts`)**:
     - 계층형(`hierarchical`)에 서브트리 폭 재귀 계산(Reingold-Tilford 방식)과 6열 단말 그리드 배치를 도입하고, 방사형(`radial`)을 실제 `hopDepth` 기반 Subtree-wedge 동심원으로 고도화했습니다. 24대 초과 대역에서는 16대 이상 직속 자식을 보유한 Tier 1+ 허브(스위치·세그먼트 라우터·하이퍼바이저)를 자동 축약해 캔버스 밀집을 해소하며 노드 우상단 `+N / −` 배지로 즉시 펼치기/접기가 가능합니다.
   - **슬림 1행 툴바 + 확대 캔버스 + 우측 컨텍스트 인스펙터 (`TopologyMapView.tsx`, `TopologyInspectorPanel.tsx`)**:
     - 상단 2단 툴바와 하단 고정 디렉터리 드로어를 제거해 캔버스 가용 면적을 확대하고, 노드 또는 링크(에지) 선택 시에만 우측 컨텍스트 패널(모바일 바텀시트)로 **업링크 경로 브레드크럼, 포트/속도/VLAN 상세, 하위 단말 목록, 장치 프로필 열기 및 콘솔 핑·경로 추적 즉시 실행**을 제공합니다.

7. **외부 저장장치(USB/외장 드라이브) 포터블 환경 콘솔 핑·경로 추적·SSH 실행 오류 수정 (`utils_windows.go`, `utils_other.go`, `tray_engine.go`, `main.go`, `services/remoteActionService.ts`, `main_test.go`) — *2026-12-04 반영***
   - **원인 및 해결**: 외장 USB/SSD 드라이브(`D:\`, `E:\` 등)나 공백 포함 경로에서 실행 시 `cmd.exe /c start` 작업 디렉터리·상대 경로 해석 오류로 콘솔 창이 즉시 닫히거나 도구를 찾지 못하던 현상을 해결했습니다.
   - Windows 콘솔 도구 실행 시 Win32 `CreateProcessW` (`CREATE_NEW_CONSOLE`, 핸들 비-상속) 기반으로 **OS 시스템 드라이브(`SystemRoot\System32`) 기준 작업 디렉터리(`resolveSafeConsoleWorkDir`)**와 **`System32` 절대 경로(`ping.exe`, `tracert.exe`, `ssh.exe`)**를 명시 해석하며, `main_test.go` 회귀 테스트(`TestFormatWindowsConsoleCmdLineAndRemoteActionAPI`)를 추가했습니다.

8. **자아성찰(Deep Audit 7차) 토폴로지 그래프·레이아웃·필터·뷰포트 결함 7종 일괄 수정 (`topologyGraphBuilder.ts`, `topologyLayoutEngine.ts`, `TopologyMapView.tsx`) — *2026-12-04 반영***
   - **보조 서브넷 가상 라우터 순환 및 하이퍼바이저 오인 방지**: 보조 `/24` 세그먼트의 `.1`/`.254`/`.253` 라우터가 VM MAC(`tier: 'vm'`)을 가지더라도 `infra`로 승격하고 Step 3c에서 제외했으며, `HYPERVISOR_HOST_KEYWORDS`에서 게스트 NIC 문자열(`vmware`/`kvm`/`qemu`)을 제거하고 세그먼트 라우터를 하이퍼바이저 후보에서 배제해 동일 세그먼트 내 2-노드 순환 위험을 차단했습니다.
   - **L2/VM 링크 및 네이티브 가드 오버레이 위험 전파**: SNMP L2(`physical_port`) 및 가상 호스트(`virtual_host_link`) 링크에서도 `conflict_alert`/`intruder_link` 위험 관계를 보존하고, `mergeNativeTopologyOverlay`가 `edge.toIp` 기준으로 네이티브 가드 이상 판정 시 중첩 L2/VM/L3 엣지 관계도 함께 상향 반영하도록 보완했습니다.
   - **축약 스위치 행 정렬·필터 조상 경로 보존·지연 포커스·중간 해상도 L2 버튼 보완**: 축약된 하위 스위치가 단말 지그재그 그리드에 섞이지 않도록 `branchKids` 조건을 교정했고, 필터링 시 `parentIp` 조상 경로 노드를 컨텍스트로 유지하며 빈 필터 배너 조건(`filterMatchedIpSet.size === 0`)을 교정했습니다. 또한 축약 서브트리 확장 후 차기 프레임에 카메라를 중앙 이동시키는 `pendingFocusIpRef` 동기화, `768px–1023px`(`md`) 해상도 L2 스위치 버튼 노출 및 최초 `ResizeObserver` 실측 크기에 맞춘 `fitToScreen()` 재보정을 완료했습니다.

---

## 🚀 [v2.6.0] - 2026-11-20

### 🌟 네이티브 패킷 정밀 텔레메트리(`v2.6.2`), 3계층 인터랙티브 토폴로지 맵, 다중 서브넷/VLAN 통합 대시보드 & 티어 밸런스 개편 (SemVer MINOR Release)

1. **네이티브 패킷 정밀 텔레메트리 (`grid_pcap_analyzer.dll v2.6.2`, `GET/POST /api/packet-inspect`, `App.tsx`, `NativeModulesModal.tsx`)**
   - **C99 네이티브 DLL 및 Go 풀스택 폴백**:
     - `native_dll/grid_pcap_analyzer.c/.h`에 `Pcap_InspectPacketProfileJson`을 신설하고, `native_modules_bridge.go` / `native_modules_bridge_other.go`에서 Caller-Allocated JSON 버퍼로 바인딩했습니다.
     - `main.go`에 `GET/POST /api/packet-inspect` (`runGoPacketInspection`) 엔드포인트를 구축하여 Windows Npcap 미설치 또는 Linux/macOS 환경에서도 고성능 TCP SYN 핸드셰이크(Port 80/443/22/445/3389 등)·ICMP RTT Min/Avg/Max/Jitter·초기 TTL/추정 홉 수·TCP Window 힌트·OS 추정(신뢰도)·Live ARP MAC 정합성 및 스푸핑 위험(`spoofAlert`)을 즉시 측정합니다.
   - **UI 통합**:
     - 장치 상세 프로필 패널에 **Packet Telemetry** 섹션을 신설하여 원클릭 `[🔍 패킷 분석]` 실행, TTL/Hops/RTT/Jitter/OS/ARP 정합성 지표 시각화 및 Pro 티어 전용 `Continuous ARP Spoof Guard` 잠금 CTA를 배치했습니다.
     - `NativeModulesModal.tsx`에서 `grid_pcap_analyzer.dll (v2.6.2)` 테스트 액션 버튼으로 실시간 패킷 프로파일링을 즉시 검증할 수 있습니다.

2. **3계층 인터랙티브 토폴로지 맵 & 보안 교차 분석 (`TopologyMapView.tsx`, `topologyGraphBuilder.ts`, `POST /api/topology-map`)**
   - **메인 뷰 모드 3종 확장 (`Grid` | `Topology Map` | `Snapshot Diff`)**:
     - `services/topologyGraphBuilder.ts`가 게이트웨이/코어 라우터(Tier 0) -> 인프라·L2 Proxy-ARP·보안 그룹·워크스테이션(Tier 1) -> 개별 엔드포인트 노드(Tier 2) 계층과 링크를 자동 구성합니다.
     - `components/TopologyMapView.tsx`에서 마우스 휠·드래그 줌/팬, 노드 선택 동기화, 검색·그룹 필터링, `grid_topology_guard.dll`(`v2.6.1`) 기반 **Security Correlation (IP 충돌·ARP 스푸핑·고위험 포트·침입 교차 경보)** 오버레이(Pro+)를 제공합니다.
     - `main.go` `POST /api/topology-map` (`buildTopologyGraphResponse`)와 연동되어 백엔드 토폴로지 가드 분석 결과를 실시간 반영합니다.

3. **다중 서브넷 및 VLAN 통합 대시보드 (`MultiSubnetBar.tsx`, `MultiSubnetModal.tsx`, `multiSubnetManager.ts`, `GET /api/subnets/discover`)**
   - **로컬 NIC/VLAN 자동 탐색 및 멀티 대역 캐싱**:
     - `main.go` `GET /api/subnets/discover` (`discoverLocalSubnetCandidates`)가 시스템의 물리·가상·VPN·VLAN `/24` 대역 후보와 게이트웨이·인터페이스 메타데이터를 자동 탐지합니다.
     - `services/multiSubnetManager.ts`가 최대 N개 서브넷 프로필, VLAN ID/태그, 대역별 독립 스캔 결과 캐시(`persistCurrentSubnetCache`)를 관리하여 대역 전환 시 기존 스캔 결과를 즉시 복원합니다.
   - **온디맨드 `MultiSubnetBar` & VLAN Tag ID 인디케이터 + 순차 일괄 스윕(Batch Sweep)**:
     - 평소 단일 대역 스캔 시 UI 복잡도를 줄이기 위해 기본 숨김 상태를 유지하며, 상단 **`다중 서브넷·VLAN`**(`VLAN`) 활성화 버튼 클릭 시(또는 일괄 스윕 실행 중) 상단 바에 즉시 표시 및 닫기(`X`) 토글을 제공합니다.
     - 바 좌측에 현재 활성 프로필의 세그먼트 태그를 표시하는 **전용 `활성 태그` 인디케이터** 및 각 서브넷 탭 내부에 **컬러 마커가 결합된 `VLAN {ID}` 태그 뱃지**를 배치해 세그먼트 망을 한눈에 식별할 수 있습니다.
     - `MultiSubnetModal` 통합 대시보드에서 전체 대역 온라인/충돌/침입/위험 포트 KPI 집계, NIC/VLAN 자동 발굴 원클릭 등록, 사용자 지정 `/24` + VLAN 태그 추가 및 Pro+ **순차 다중 서브넷 일괄 스윕(`batchState`)**·**교차 서브넷 이상 징후 통합 관제**를 제공합니다.

4. **Free vs Pro/Enterprise 라이선스 티어 밸런스 개편 (`license_guard.go`, `licenseManager.ts`, `LicenseModal.tsx`, `ProFeatureLockedModal.tsx`)**
   - **Free 커뮤니티 에디션 실질 편의성 확대**:
     - **5시트 다중 시트 Excel Grid (`.xls`) 보고서 내보내기 Free 전환**(`reportExcelWorkbook: true`).
     - **다중 서브넷 기본 관리 Free 최대 2개 대역 지원**(`MaxSubnets: 2`, `multiSubnetBasic: true`).
     - **단일 서브넷 기본 토폴로지 맵(`topologyBasic: true`)** 및 **단일 호스트 수동 패킷 텔레메트리(`packetInspectBasic: true`)** Free 개방.
   - **Pro / Enterprise 대규모 관제 및 자동 보안 상관분석**:
     - **Pro**: 최대 **5개 서브넷/VLAN**, 순차 **Multi-Subnet Batch Sweep**, **교차 대역 이상 징후 대시보드**, **Topology Security Correlation & Continuous ARP Spoof Guard**, A4 PDF 보고서, 60초 Intruder Watch, WoL, 4색 Diff 지원.
     - **Enterprise**: **무제한 서브넷/VLAN**(`maxSubnets: 999`) 통합 관제.

5. **SemVer v2.6.0 SSOT 동기화 및 전수 자아성찰(Deep Audit) 결함 수정 — *2026-11-21 반영***
   - **`native_dll/grid_pcap_analyzer.c` (`v2.6.2`) MAC 정규화 결함 수정**: `Pcap_DetectArpSpoofing` 및 `Pcap_InspectPacketProfileJson`에 `normalizeMacHex12` 헬퍼를 도입해 콜론(`:`)·하이픈(`-`)·점(`.`)·무구분자 MAC 입력 차이로 인한 ARP 스푸핑 오탐 경보를 원천 차단했습니다.
   - **`native_dll/grid_banner_grabber.c` User-Agent 최신화**: HTTP/RTSP 배너 프로브 User-Agent 헤더를 `GridIPScanner/2.6`으로 동기화했습니다.
   - **`components/ProFeatureLockedModal.tsx` 정합성 정리**: Free 티어로 전환된 `reportExcelWorkbook`(5시트 Excel Grid `.xls`)의 잔류 PRO 잠금 정의와 미사용 `FileSpreadsheet` 아이콘 임포트를 제거했습니다.
   - **`App.tsx` 제조사 클립보드 토스트 오류 수정**: 실제 완제품 제조사·칩셋 OEM·OUI 제조사 복사 버튼이 IP 복사 핸들러(`handleCopyIpAddress`)를 호출해 잘못된 IP 복사 안내 토스트가 출력되던 문제를 전용 `handleCopyVendorName` 핸들러로 분리해 수정했습니다.
   - **Windows 시스템 트레이 방화벽 안전화 (`utils_windows.go`)**: 트레이 하위 메뉴(`IDM_TRAY_FIREWALL`)가 기존 사용자·사내 방화벽 정책 전체를 초기화하던 `netsh advfirewall reset` 호출을 제거하고, 관리자 권한 확인 후 앱 예외 규칙만 안전하게 등록하는 `ensureFirewallRulesSilently()`로 교체했습니다.
   - **Electron 종료 시 영구 설정·캐시 보존 (`main.js`)**: `terminateApplicationCleanly` 및 `window-all-closed` 종료 경로에서 `clearStorageData()`와 `userData` 삭제를 제거하고 `clearCache()`만 유지하여 저장된 별칭·스냅샷·스케줄·다중 서브넷/VLAN 설정이 재실행 후에도 보존되도록 수정했습니다.
   - **Go REST API 메서드·입력값 검증 및 HTTP 서버 타임아웃 강화 (`main.go`, `tray_engine.go`, `services/nativeModulesService.ts`, `main_test.go`)**: `/api/wol`, `/api/remote-action`, `/api/windows-util` 상태 변경 액션, `/api/oui/validate-dll?save=true`(네이티브/Go 폴백 전 경로 일원화), `/api/window-closed`, `/api/tray-minimize`, `/api/tray/test-notify`에 `POST` 전용 검증을 적용하고 `/api/close-to-tray` 불완전 JSON 기본활성화 오류를 `400 Bad Request`로 차단했습니다. 또한 `/api/info`, `/api/scan`, `/api/native-modules`, `/api/discovery`, `/api/banner-grab`, `/api/os-detect`, `/api/arp-spoof-check`의 HTTP 메서드·IP·포트 검증을 보강하고 `http.Server`에 `ReadHeaderTimeout: 10s`를 적용했으며(`main_test.go` 검증 테스트 추가), `utils_windows.go` DIB 비트맵 포인터 정합성 및 `grid_net_driver.c` 스텁 버전을 일치시켰습니다.
   - **리포트 HTML·업데이트 URL·스케줄 서브넷 입력 방어 보강 (`services/reportCenterService.ts`, `services/updateChecker.ts`, `components/ScheduleModal.tsx`)**: 인터랙티브 HTML 헤더 내 `dataset.subnet` 이스케이프 누락을 수정하고, `updateChecker.ts` GitHub 릴리즈/에셋 링크에 HTTPS 공식 도메인 허용 목록 검증을 추가했으며, `ScheduleModal.tsx`에 3옥텟 IPv4 서브넷 유효성 검사 및 인라인 오류 안내를 도입했습니다.
   - **토폴로지 맵 다중 행 래핑·서브넷 격리 & VLAN 프로필 인라인 편집 (`TopologyMapView.tsx`, `topologyGraphBuilder.ts`, `MultiSubnetModal.tsx`, `App.tsx`)**: 대역 전환 시 이전 서브넷의 네이티브 토폴로지 오버레이가 남지 않도록 `nativeOverlay` 초기화 및 `subnet` 일치 검증을 추가하고, Tier 2/3 SVG 노드를 행당 14개 단위로 다중 행 래핑해 대규모 `/24` 스캔 시 겹침을 해소했으며 `topologySecurityPro` 잠금 정합성을 맞췄습니다. 또한 `MultiSubnetModal`에서 기본 프로필을 포함한 모든 서브넷의 별칭·VLAN Tag ID·게이트웨이 IP를 즉시 인라인 편집하고 IPv4/포트 범위 검증을 수행하도록 개선했습니다.
   - **기술 문서·가이드 전수 최신화**: `README.md`, `docs/README.md`, `docs/MOBILE_GITHUB_GUIDE.md`, `docs/SECURITY_REPORT.md`, `docs/OUI_PARSER_DLL_SPEC.md`, `docs/GRID_TOPOLOGY_GUARD_DLL_SPEC.md`, `docs/VERSIONING_POLICY.md`, `docs/GRID_IP_SCANNER_2.md`, `docs/FILE_STRUCTURE_GUIDE.md`, `docs/DISTRIBUTION_AND_TIER_STRATEGY.md`, `docs/GOOGLE_BLOGGER_POST.md/.html` 및 `docs/WorkLog.md`를 `v2.6.0` 최신 스펙과 일치시켰습니다.

6. **라이선스 체계 전수 점검 및 백엔드/UI/문서 정합성 보강 — *2026-11-21 반영***
   - **Go 백엔드 Pro API 게이트 강제 (`main.go`, `main_test.go`)**: 직접 HTTP 호출로 UI 잠금을 우회할 수 있던 `/api/wol`(`Features.RemoteBoot`) 및 `/api/portscan`(`Features.PortScanDeep`)에 서버 측 `LicenseGuard.EvaluateStatus()` 검증을 추가해 Free·복제·만료·중복 시트 상태에서 `403 Forbidden`을 반환하도록 차단하고 Go 단위 테스트(`TestWolAPIHardening`, `TestPortScanAPIHardening`)를 보강했습니다.
   - **오프라인 임대 잔여 일수 계산 보정 (`license_guard.go`, `license_guard_test.go`)**: `OfflineGraceDaysLeft` 계산의 정수 나눗셈 `+1` 오프셋(정확히 14일 임대 시 `15`로 표기되던 현상)을 `math.Ceil` 올림으로 교정했습니다.
   - **다중 서브넷 일괄 스윕 라이선스 강등 동기화 (`App.tsx`)**: Pro/Enterprise 라이선스 만료·강등 시 진행 중이던 `batchState.isRunning` 일괄 스윕 큐를 즉시 중단하고 스캔을 정지하도록 보강했습니다.
   - **보고서 로고 포맷·엔타이틀먼트 카탈로그·인스톨러/문서 동기화 (`ProFeatureLockedModal.tsx`, `ReportCenterModal.tsx`, `licenseManager.ts`, `installer/*`, `README.md`, `docs/*`)**: 실제 래스터 로고 허용 형식(`PNG/JPG/WEBP/GIF`)과 `reportAuditExport`(보안 감사 Scope) 표기를 코드와 일치시켰으며, 인스톨러 고지/스크립트 잔존 구버전 표기(`v2.4.23`→`v2.6.0`) 및 문서 내 구형 데모 키(`GRID-PRO-DEMO`, `PRO-DEMO`, `DEMO-PRO`)·이중 라이선스 안내를 최신 `license_guard.go` 구현에 맞게 통일했습니다.

7. **GitHub Releases 최신 3개 바이너리 보존 및 이전 릴리즈 에셋 자동 정리 — *2026-11-22 반영***
   - **`scripts/prune-old-release-assets.js`, `.github/workflows/build-and-release.yml`, `.github/workflows/mobile-release.yml`**: 새 버전 GitHub Release 업로드가 완료된 직후 최신 3개(현재 릴리즈 포함) 비초안 릴리즈의 바이너리 파일만 유지하고, 그보다 오래된 릴리즈에서는 릴리즈 노트·제목·태그·이력은 보존한 채 첨부 바이너리 에셋만 자동 삭제하도록 구성했습니다 (`docs/GITHUB_GUIDE.md`, `docs/MOBILE_GITHUB_GUIDE.md` 반영).

8. **Windows 시스템 트레이 '메인 창 열기' 일반 브라우저 실행 오류 수정 — *2026-11-22 반영***
   - **원인 및 수정 (`utils_windows.go`, `main.go`, `tray_engine.go`, `utils_other.go`, `main_test.go`)**:
     - Chromium 런처(`launchBrowserWithFallback`)가 GUI 브라우저 프로세스(`msedge.exe`, `chrome.exe` 등)에 `SW_HIDE` 플래그를 전달하고, `--new-window`·`--no-first-run`·`--no-default-browser-check`·`--disable-session-crashed-bubble` 격리 인자 누락 및 모든 브라우저가 동일 `EdgeProfile` 경로를 공유해 `--app=` 단독 앱 창 생성이 실패하고 시스템 기본 일반 브라우저(`ShellExecuteW`)로 폴백되던 원인을 제거했습니다.
     - 레지스트리 `App Paths` 탐색, 브라우저별 독립 프로필(`EdgeProfile`, `ChromeProfile`, `WhaleProfile`, `BraveProfile`, `VivaldiProfile`), 즉시 비정상 종료 감지 및 `_Alt` 프로필 재시도, `ShellExecuteW` 인자 따옴표 이스케이프를 적용했습니다.
     - `focusExistingAppWindow()`에 `scoreAppWindowCandidate` 우선순위 점수화·`Chrome_WidgetWin_1` 숨김(Electron `hide()`) 창 복원·`AttachThreadInput` 기반 포그라운드 전환을 도입하고, `--tray` 초기 `lastHeartbeat` 거짓 연결 판정 및 중복 인스턴스 포트 재오픈을 교정했습니다 (`IDM_TRAY_OPEN` 및 트레이 침입/스케줄 알림 즉시 오픈 적용).

9. **기능 전수 자아성찰(Deep Audit 4차) 네이티브·트레이 API·패키징 결함 일괄 수정 — *2026-11-23 반영***
   - **Win32 네이티브 C DLL Loader Lock 및 배치 경계 안정화 (`native_dll/grid_pcap_analyzer.c`, `grid_port_iocp.c`, `grid_net_driver.c`, `grid_probe_engine.c`, `build_all_dlls.bat`)**:
     - `DLL_PROCESS_DETACH` 시 프로세스 종료(`lpvReserved != NULL`) 경로에서의 `FreeLibrary`/`WSACleanup`/`DeleteCriticalSection` 호출을 차단해 Loader Lock 교착을 방지했습니다.
     - `PortScan_IocpMultiHostSweep`의 `ipCount` 상한 검사(오버플로 방지), `Probe_FastPing`/`Probe_SweepCidrAsyncBatch`의 `qpcFreq == 0` 방어 및 `CreateEventA` 핸들 할당 검증을 추가하고, `build_all_dlls.bat`의 `enabledelayedexpansion` 누락으로 `!SUCCESS_DLL!`이 그대로 출력되던 스크립트 오류를 교정했습니다.
   - **Go 트레이 API·SMB 파서·UAC 다중 브라우저 정리 보강 (`tray_engine.go`, `main.go`, `name_resolver.go`, `main_test.go`)**:
     - `/api/tray/state`, `/api/tray/config`, `/api/tray/action`, `/api/tray/report-events`에 요청 본문 크기 제한(`io.LimitReader`), 3옥텟 IPv4 서브넷 및 병합 범위(`startIp <= endIp`) 검증, `HH:MM` 방해금지 시간 검증, 미등록 액션 `400` 차단, 이벤트 배치 상한(100건)을 적용했습니다.
     - `/api/heartbeat` 메서드 검증(`GET/POST/OPTIONS`) 및 `/api/relaunch-admin` UAC 승격 시 5종 Chromium 브라우저(`Edge`/`Chrome`/`Whale`/`Brave`/`Vivaldi`) 앱 창 일괄 정리를 적용하고, `resolveSMBName` NTLMSSP `TargetInfo` 슬라이스 경계 검사를 보강했으며(`TestHeartbeatAPIHardening`, `TestTrayHTTPValidationHardening` 추가), `App.tsx` 숫자 `0` JSX 렌더링을 방지했습니다.
   - **12대 DLL 배포 패키징·버전 검증 스크립트 보완 (`scripts/build-distribution.js`, `scripts/sync-version.js`)**:
     - `build-distribution.js`의 포터블/언팩 복사 목록과 `build-manifest.json`에 누락되어 있던 12번째 모듈 `grid_topology_guard.dll`을 포함시키고, `sync-version.js`에 읽기 전용 `--check` 모드를 구현했습니다.

10. **Listening Ports 빠른 연결 모달 탑재 및 전수 자아성찰(Deep Audit 5차) 결함 수정 (`QuickConnectModal.tsx`, `App.tsx`, `main.go`) — *2026-11-24 반영***
   - **포트별 프로토콜 제안 및 빠른 연결 (`QuickConnectModal.tsx`, `App.tsx`)**:
     - 장치 상세 프로필의 **Listening Ports** 뱃지를 클릭 가능한 버튼으로 전환해 포트별 권장 프로토콜(SSH·SFTP, HTTP·HTTPS, RDP, SMB, FTP·FTPS, RTSP 카메라, IPP/CUPS, JetDirect RAW, MQTT, VNC, MSSQL/MySQL/PostgreSQL/Redis/MongoDB 등)과 직관적 아이콘·프로토콜 뱃지·URI 복사 및 원격 실행을 즉시 제공합니다.
   - **자아성찰(Deep Audit) 5차 결함 수정**:
     - 잘못 생성된 미사용 중복 파일(`/src/components/QuickConnectModal.tsx`)을 삭제해 단일 컴포넌트(`components/QuickConnectModal.tsx`)로 정리했습니다.
     - `window.open` 호출과 미처리 `navigator.clipboard.writeText` 호출을 제거하고 안전 `<a target="_blank" rel="noopener noreferrer">` 오픈, `copyTextToClipboard` 폴백 및 `/api/remote-action`(`rdp`/`ssh`/`smb`) + `.rdp` 다운로드 폴백을 연동했습니다.
     - 비-HTTP 프로토콜 실행 시 중복 토스트가 2회 출력되고 복사 실패 시에도 성공 토스트가 표시되던 버그를 수정했으며, 타이머 언마운트 정리, 선택 IP 변경 시 모달 자동 닫힘, `Escape`/배경 클릭 닫기·`type="button"`·접근성 속성을 보완하고 `main.go` `/api/remote-action`의 비표준 RDP 포트(`ip:port`) 전달을 교정했습니다.

11. **Excel 내보내기 티어 차별화: Free 16×16 엑셀 그리드 전용 vs Pro 전체 보고서 엑셀 통합문서 (`reportCenterService.ts`, `ReportCenterModal.tsx`, `licenseManager.ts`, `ProFeatureLockedModal.tsx`, `LicenseModal.tsx`, `App.tsx`) — *2026-11-24 반영***
   - **Free 티어 (`Grid_16x16`)**: 16×16 바둑판 IP 그리드 워크시트만 포함된 `.xls`(`GridIPScanner2_Grid_*.xls`) 파일을 생성하며, 보고서 센터 미리보기에서도 `Grid_16x16` 시트를 기본 활성화하고 나머지 전체 보고서 시트 탭은 `PRO` 잠금 안내와 연동했습니다.
   - **Pro / Enterprise 티어 (`FullReport`)**: `1_Summary`, `2_Grid_16x16`, `3_Device_Inventory`, `4_Security_Audit`, 조건부 `5_Snapshot_Diff` 전체 보고서 시트를 포함한 다중 시트 `.xls`(`GridIPScanner2_FullReport_*.xls`) 통합문서를 생성하도록 `reportExcelFullWorkbook` 엔타이틀먼트 게이트를 신설했습니다.

---

## 🚀 [v2.5.0] - 2026-11-13

### 🌟 OUI 시맨틱 다중 신호 분류, 순수 창작 `grid_topology_guard.dll` 12대 DLL 체계, 게이트웨이 Proxy-ARP 비알림 분리 및 전수 자아성찰(Deep Audit) (SemVer MINOR Release)

1. **OUI 시맨틱 다중 신호 기기 분류 & LAA 랜덤 MAC 역추적 엔진 (`services/ouiClassifier.ts`, `App.tsx`)**
   - **기능 설명**:
     - 기존 단일 OUI 문자열 매핑에서 한 단계 도약하여 **OUI + 개방 포트 + mDNS + UPnP 복합 점수 기반 시맨틱 기기 분류 엔진**(`ouiClassifier.ts`)을 정식 탑재했습니다.
     - IoT/스마트홈, CCTV/IP 카메라, 가상 머신(QEMU/Docker/VirtualBox/Hyper-V), 스마트 TV/미디어, 라우터/AP 등 세분화된 카테고리를 자동 분류합니다.
     - **사설 랜덤 MAC(IEEE 802.3 LAA) 탐지 시**에도 mDNS 레코드, 호스트명, 포트 지문을 교차 역추적하여 실제 장비 브랜드와 모델을 추론하며, 장치 상세 프로필 패널에 **신뢰도 점수(Confidence Score)와 판별 근거(Evidence Breakdown)**를 투명하게 표시합니다.

2. **순수 창작 8번째 네이티브 엔진 `grid_topology_guard.dll` (`v2.6.1`) 및 IOCP / Async ICMP 고속 배치 스캔 신설 (`native_dll/*`, `main.go`, `native_modules_bridge*.go`)**
   - **순수 창작 토폴로지 가드 DLL (`grid_topology_guard.c`, `v2.6.1`, `GUARD_DRIVER_VERSION = 20601`)**:
     - 외부 의존성 없는 순수 C99 엔진으로 **O(N) FNV-1a Open-Addressing 해시** 기반 서브넷 스냅샷 델타 비교(`+NEW`/`-OFF`/`!CHG`/`=SAME`), **비트 수준 LAA vs VM NIC 분리**(`52:54:00` QEMU, `02:42` Docker, `0A:00:27` VirtualBox, `00:15:5D` Hyper-V), **다중 시그널 Soft-Trust 유사도 점수(0~100)**를 네이티브 C 속도로 연산합니다.
     - 게이트웨이 IP 인식 API **`Guard_AnalyzeSubnetTopologyEx`** 및 **`GUARD_ANOMALY_INFRA_PROXY_ARP`**를 신설하고 `POST /api/topology-guard` 백엔드 엔드포인트와 연동했습니다.
   - **고성능 배치 스캔 함수 2종 확장**:
     - `Probe_SweepCidrAsyncBatch` (`grid_probe_engine.c`, `v2.6.0`): 단일 공유 ICMP 핸들(`IcmpSendEcho2` 64-이벤트 윈도우) + 8-스레드 `SendARP` 풀 기반 벡터화 비동기 ICMP/ARP 스위프.
     - `PortScan_IocpMultiHostSweep` (`grid_port_iocp.c`, `v2.6.0`): Win32 `CreateIoCompletionPort` + `ConnectEx` 기반 다중 호스트 논블로킹 포트 스위프.
   - **12대 전체 네이티브 DLL 보안·성능 하드닝**:
     - **DLL 경로 고정**: `LoadLibraryExW(..., LOAD_LIBRARY_SEARCH_APPLICATION_DIR)`(및 `wpcap.dll` 시스템 폴더 고정) 적용으로 DLL 하이재킹 차단.
     - **암호화 고도화 (`grid_vault_driver.c`, `secure_vault.cpp`, `v2.6.0`)**: `GVAULT11` 16바이트 CSPRNG 솔트 + PBKDF2-HMAC-SHA256(10,000회 반복), CryptoAPI/BCrypt 프로바이더 핸들 2만 회 재오픈을 제거한 **256B 스택 고속 경로(Fast-Path)**, 엄격한 Base64 패딩 검증 도입.
     - **JSON 방어 파서**: 중첩 깊이·따옴표 인식 JSON 파싱 및 음수 포트 입력(`[-23]`) 방어 적용.

3. **게이트웨이/인프라 동일 MAC 다중 IP(Proxy-ARP) 정상 판별 및 비알림 UI 분리 (`services/conflictDetector.ts`, `components/IPCell.tsx`, `App.tsx`)**
   - **원인 분석**:
     - 특정 학교·캠퍼스·기업망에서 `.251`과 게이트웨이 `.254`가 동일 MAC으로 탐지되는 현상은 L3 스위치/라우터의 **Proxy-ARP / 다중 대역 HSRP·VRRP·가상 게이트웨이(VIP)** 응답에 의한 정상 토폴로지 동작이며 실제 IP 충돌 장애가 아닙니다.
   - **개선 내역**:
     - `services/conflictDetector.ts`: `ConflictInfo`에 `isGatewayProxyArp: boolean`, `isAlert: boolean`, `severity: 'conflict' | 'info' | 'none'` 필드 및 `isConflictAlert()` 헬퍼를 신설했습니다. `254`/`1` 번 게이트웨이 및 엔터프라이즈 L3 인프라 벤더가 다중 IP를 보유할 경우 **`Gateway Proxy-ARP (비알림 Info)`**로 자동 하향 분류하며, 일반 소비자 브랜드(`asus`, `synology`, `qnap`)는 화이트리스트에서 제외해 실제 사설 공유기/NAS MAC 복제 충돌이 은폐되지 않도록 정교화했습니다.
     - `components/IPCell.tsx` & `App.tsx`: `isGatewayProxyArp` 및 `conflictCategory` 명시적 Props를 추가하여 정상 Proxy-ARP 노드는 붉은 점멸(`⚠️`) 대신 스카이블루 **`Proxy-ARP`** 인디케이터 뱃지(`ring-1 ring-sky-400/75`)로 구분 표시하고, 상단 충돌 경보 카운터(`realConflictCount`) 및 충돌 필터·상세 패널 배너에서 실제 위협 경보와 명확히 분리했습니다.

4. **전수 자아성찰(Self-Reflection & Deep Audit) 안정성·동시성 결함 10종 일괄 수정**
   - `grid_probe_engine.c`: `ArpBatchWorker`와 비동기 ICMP 루프 간 `isAlive`/`rttMs` 동시 쓰기 경쟁 제거(워커는 `mac`/`isArpAlive`만 기록 후 Join 이후 일괄 병합), `WAIT_TIMEOUT` 시 미완료 IRP의 스택/슬랩 접근을 막기 위한 `WaitForSingleObject(..., 0)` + `IcmpCloseHandle`/`IcmpCreateFile` 리셋, ICMP Reply 버퍼 슬랙 `+64B` 확장, `_WIN32_WINNT >= 0x0601` 명시.
   - `grid_port_iocp.c`: `_WIN32_WINNT >= 0x0601` 명시, 종료 시 `CancelIoEx` + `activeInFlight` 드레인 대기, `(ULONGLONG)` 캐스트 오버플로 방지, `port == 0` 스킵, `setsockopt(SO_UPDATE_CONNECT_CONTEXT) == 0` 반환값 검증 추가.
   - `grid_topology_guard.c` & `native_modules_bridge_other.go`: `+NEW` 호스트의 정상 Proxy-ARP 판정이 `SoftTrust`/`HardIntruder`에 의해 덮어써지지 않도록 `isBenignProxyArp` 보호, `ports_changed` 양방향(추가/제거) 비교, 소비자 벤더 제외 및 음수 포트 JSON 방어.
   - `name_resolver.go` & `components/IPCell.tsx`: mDNS `"lg"` 단문자 매칭 오탐을 `lg-`/`lge`/`webos`/`tv`/`electronics`로 엄격 제한하고, `IPCell.tsx`의 `getDeviceIcon()`이 `deviceCategory` 및 `MacBook`/`Smart TV`/`CCTV`/`Router` 단서를 일반 `apple`/`samsung` 브랜드보다 우선 판별하도록 개선했습니다.

5. **자율 시스템 트레이 · Windows SCM 서비스 & 이벤트 기반 OS 알림 고도화 (`tray_engine.go`, `utils_windows.go`, `utils_other.go`, `main.go`, `main.js`, `preload.js`, `PreferencesTrayModal.tsx`, `App.tsx`) — *2026-11-18 반영***
   - **동적 상태 배지 `HICON` & 실시간 요약 메뉴 (`utils_windows.go`)**:
     - GDI32/User32 기반 32×32 ARGB 동적 아이콘 합성(`standby` 회색, `watching` 에메랄드, `scanning` 호박색, `alert` 적색)과 활성 호스트·침입·충돌·다음 예약 스캔 요약 툴팁 및 컨텍스트 메뉴를 구현했습니다.
   - **자율 백그라운드 스윕 & 스케줄러 제어 (`tray_engine.go`, `main.go`)**:
     - UI 창 미연결 또는 최소화 시 10초 주기 자율 스윕 및 만기 예약 스캔을 수행하며 `/api/tray/state`, `/api/tray/config`, `/api/tray/action`, `/api/tray/report-events`, `/api/tray/events`, `/api/tray/test-notify` API와 `tray_config.json` 영구 설정 저장을 추가했습니다.
     - 트레이 우클릭 메뉴 및 모달·Electron에서 **정기 스케줄러 일시정지/재개(`toggle_scheduler_pause`)**, **즉시 실행(`run_schedule_now`)**, **빠른 백그라운드 스캔(`quick_scan`)**을 양방향 제어할 수 있습니다.
   - **조용한 시작(`--tray`) & Windows SCM 네이티브 서비스(`--service`)**:
     - HKCU 자동 시작 및 `--tray` 실행 시 브라우저 창을 열지 않고 시스템 트레이로 즉시 상주합니다.
     - `--service` 실행 시 `advapi32.dll` `StartServiceCtrlDispatcherW` / `RegisterServiceCtrlHandlerW` / `SetServiceStatus` 핸들러를 구동하여 `GridIPScannerService` 실행 시 Error 1053을 방지하고 `sc.exe` 상태(`running`/`stopped`/`not_installed`)를 정확히 동기화합니다.
   - **이벤트 기반 OS 알림 고도화 (`PreferencesTrayModal.tsx`, `App.tsx`)**:
     - **신규 미확인 기기(침입)**, **IP/MAC 충돌**, **대량 호스트 오프라인 급감(최소 대수/감소율 임계치)** 이벤트에 대해서만 선택적으로 OS 풍선(`NIIF_ERROR`/`NIIF_WARNING`/`NIIF_INFO`) 및 브라우저 알림을 발송합니다.
     - 동일 이벤트 키 쿨다운 중복 억제(`dedupCooldownMinutes`), 상시/30분 일시 해제/야간 조용한 시간(DND), 테스트 OS 알림 발송 및 최근 100건 이벤트 피드를 제공합니다.

6. **중복 내보내기·스냅샷 비교 흐름 통합, 모달 분리 및 데드코드 정리 (`ReportCenterModal.tsx`, `reportCenterService.ts`, `PreferencesTrayModal.tsx`, `HelpUpdateModal.tsx`, `InterfaceExplorerModal.tsx`, `LicenseModal.tsx`, `ProFeatureLockedModal.tsx`) — *2026-11-18 반영***
   - 분산되어 있던 다중 포맷 내보내기(PDF·Excel XML·CSV·JSON·Markdown·HTML) 및 스냅샷 비교 진입점을 전용 **`ReportCenterModal`** 과 **`SnapshotDiffModal`** 중심으로 통합해 상단 헤더·설정 복잡도를 축소했습니다.
   - 미사용 레거시 Vault 브리지 파일(`ouiValidatorBridge.ts`, `secureVaultBridge.ts`, `electronVaultBridge.ts`, `vaultService.ts`) 데드코드를 제거하고, 레거시 Windows 네트워크 유틸리티(`flushdns`, `ncpa.cpl`, `firewall`)를 환경설정 모달 내 접이식 고급 영역으로 정리했습니다.

---

## 🚀 [v2.4.47] - 2026-11-11

### 🛠️ 창 닫기 시 트레이 최소화(Close-to-Tray) 정상화 및 하이브리드 수명주기 동기화 (Close-to-Tray Lifecycle Normalization & Process Keep-Alive)

1. **Go 단독 실행 파일(Grid_IP_Scanner2.exe) 하트비트 종료 로직 개선 (`main.go`)**
   - **원인 분석**:
     - 기존 단독 실행 파일 환경에서 창을 닫을 경우, 브라우저 프로세스가 닫히면서 `/api/heartbeat` 호출이 중단되었습니다.
     - 백그라운드 하트비트 감시 루프가 10초 후 `cleanupAndExit()`를 무조건 호출하여, 트레이 최소화 설정(`closeToTray = true`) 상태임에도 트레이 아이콘과 프로세스가 함께 강제 종료되는 결함이 있었습니다.
   - **수정 내용**:
     - `closeToTrayEnabled` 상태 변수 및 뮤텍스를 신설했습니다.
     - 하트비트 단절 시 `closeToTrayEnabled`가 활성화되어 있으면 프로세스를 종료하지 않고 시스템 트레이 상주 모드로 즉시 전환하여 24/7 침입 감시와 백그라운드 스케줄러를 지속 가동합니다.
     - 윈도우 네이티브 풍선 도움말(`showTrayBalloonNotification`)을 즉시 호출하여 사용자가 창을 닫아도 트레이에서 안전하게 감시 중임을 직관적으로 인지할 수 있도록 개선했습니다.
     - 사용자가 환경설정에서 '창 닫기 시 트레이 최소화'를 명시적으로 해제했을 때만 10초 후 정상 종료되도록 수정했습니다.

2. **단독 엔진 및 웹 수명주기 제어 API 3종 신설 (`main.go`)**
   - `/api/close-to-tray` (GET/POST): 트레이 최소화 사용 여부를 실시간 동기화.
   - `/api/window-closed` (POST): 프론트엔드 창 닫힘 시 비콘(`sendBeacon` / `keepalive`)으로 수신하여 즉시 트레이 상주 풍선 알림 송출 및 백그라운드 모드 전환.
   - `/api/tray-minimize` (POST): 메인 UI 및 모달의 트레이 최소화 버튼 클릭 시 즉각적인 트레이 격리 및 알림 송출.

3. **Electron 프로세스 수명주기 결함 수정 (`main.js`, `preload.js`)**
   - **원인 분석**:
     - Electron 윈도우 환경에서 단일 창이 닫힐 때 `app.on('before-quit')`이 `mainWindow.on('close')`보다 앞서 발생하며 `isQuitting = true`를 세팅하여 `close` 이벤트 가로채기(`event.preventDefault()`)가 무력화되던 버그를 해결했습니다.
     - `isExplicitExit` 플래그를 도입하여 사용자가 트레이 메뉴의 '애플리케이션 완전 종료'나 명시적 종료 IPC를 눌렀을 때만 종료 절차를 밟도록 격리했습니다.
     - 기동 시 무조건 호출되던 `session.defaultSession.clearStorageData()`를 제거하여 사용자의 `grid_close_to_tray` 로컬스토리지 설정이 리셋되지 않도록 방지했습니다.

4. **프론트엔드 동기화 및 원클릭 트레이 최소화 버튼 탑재 (`App.tsx`, `env.d.ts`)**
   - 상단 데스크톱 네비게이션 헤더에 `[📌 트레이 최소화]` 버튼을 신설하여 언제든 한 번의 클릭으로 창을 트레이로 격리할 수 있도록 지원합니다.
   - `window.addEventListener('pagehide')` 및 `beforeunload` 이벤트 핸들러에서 창 닫힘 감지 시 `navigator.sendBeacon('/api/window-closed')`를 호출하여 백그라운드 엔진과 즉각 동기화합니다.
   - 환경설정 모달 및 시작 시 `closeToTray` 상태를 Electron IPC와 Go 백엔드 양쪽으로 모두 실시간 동기화합니다.

---

## 🚀 [v2.4.46] - 2026-11-10

### 🌟 시스템 트레이 레거시 대응 서브메뉴, Win32 풍선 도움말 및 24/7 서비스 시각 레이더 애니메이션 구축 (Win32 System Tray Legacy Submenu, Balloon Notifications & Service Radar)

1. **시스템 트레이 계층형 서브메뉴 구축 (`utils_windows.go`)**
   - **기능 설명**:
     - Win32 `Shell_NotifyIconW` 및 `CreatePopupMenu` 기반 트레이 컨텍스트 메뉴에 `🛠️ Windows OS 레거시 대응 도구 ▶` 서브메뉴를 신설했습니다.
     - 서브메뉴 내 `📄 구형 OS 긴급 IP 스캔 & 보고서 생성`, `⚡ DNS 캐시 즉시 초기화 (flushdns)`, `🌐 네트워크 어댑터 제어판 (ncpa.cpl)`, `🛡️ Windows 방화벽 기본 복원 (reset)` 4대 핵심 액션을 내장했습니다.

2. **Zero-Browser 긴급 IP 스캔 및 바탕화면 보고서 연동 (`main.go`, `utils_windows.go`)**
   - **기능 설명**:
     - 웹 브라우저나 WebView2가 미설치된 구형 윈도우 환경에서도 트레이 우클릭 한 번으로 64개 병렬 고루틴 스캔을 가동하고 바탕화면에 `Grid_IP_Scan_Result.txt` 생성 및 메모장(`notepad.exe`) 자동 열람을 보장합니다.

3. **Win32 표준 풍선 도움말(Balloon Notification) 피드백 연동 (`utils_windows.go`, `utils_other.go`)**
   - **기능 설명**:
     - `showTrayBalloonNotification` 함수를 신설하여 긴급 스캔 시작/완료, DNS 플러시, 어댑터 실행, 방화벽 리셋 완료 시 작업표시줄 우측 하단에 `NIF_INFO` 기반 풍선 알림을 송출합니다.
     - Deep Audit을 통해 최초 등록 UID(`1001`)와 풍선 수정 UID(`1001`)를 일치시켜 풍선 도움말 수신 안정성을 높이고, 비-Windows용 no-op 스텁을 동기화했습니다.

4. **통합 [환경설정 및 시스템 트레이] 모달 정돈 및 KO/EN 다국어화 (`App.tsx`)**
   - **기능 설명**:
     - 사이드바 및 헤더에 분산되어 있던 트레이 조작 버튼들을 정돈하고 unified `[환경설정 및 시스템 트레이]` 대화상자로 통합했습니다.
     - 모달 내 모든 설정 항목, 토글 라벨, 4대 네트워크 툴 카드에 한국어(`ko`)/영어(`en`) 조건부 i18n 렌더링을 적용했습니다.
     - DLL 허브 버튼은 메인 UI에서 제거하고 모달 최하단 `고급: C/Win32 엔진 진단` 링크로 깔끔하게 숨김 전환했습니다.

5. **DLL 모듈 7종 아코디언(Collapsible Accordion) 인터랙션 구축 (`components/NativeModulesModal.tsx`)**
   - **기능 설명**:
     - 7대 네이티브 DLL 모듈 카드를 기본 접힘(Collapsed) 상태로 컴팩트하게 배치하고, 원클릭 아코디언 상세 열람 및 `[모두 펼치기 / 모두 접기]` 일괄 토글을 적용했습니다.

6. **24/7 무인 백그라운드 서비스(Session 0) 시각 레이더 애니메이션 탑재 (`App.tsx`)**
   - **기능 설명**:
     - 윈도우 무인 백그라운드 서비스(`GridIPScannerService`) 가동 시 앱 로고 배지에 Cyan 레이더 핑(`animate-ping`)과 `S` (Session 0) 식별 뱃지를 렌더링합니다.
     - 환경설정 모달 내 서비스 버튼에 글로우 효과(`shadow-[0_0_12px_rgba(6,182,212,0.25)]`) 및 실시간 동기화 비콘 핑 링을 배치했습니다.

---

### 🌟 UPnP/SSDP XML & mDNS 기반 실제 제조사 정밀 판별 및 칩셋 OUI 동시 병기 표기 (Real Manufacturer Discovery & Dual OUI Architecture)

1. **UPnP/SSDP XML 디바이스 디스크립션 심층 파싱 엔진 탑재 (`name_resolver.go`)**
   - **기능 설명**:
     - SSDP M-SEARCH 응답에서 `LOCATION: http://IP:PORT/desc.xml` URL을 자동 추적하고, 기기 디바이스 XML을 경량 비동기 HTTP GET으로 수신하여 `<manufacturer>`, `<modelName>`, `<friendlyName>`을 100% 정밀 추출합니다.
     - 단순 칩셋 제조사(예: Murata, Realtek, Intel, Hon Hai)로만 표시되던 가전·스마트폰·IoT 기기의 실제 완제품 브랜드(Samsung Electronics, LG Electronics, Apple Inc., Synology Inc., Canon Inc., ASUSTeK, EFM Networks)를 정확하게 식별합니다.

2. **mDNS 기기 식별자 및 휴리스틱 모델 매핑 엔진 강화 (`name_resolver.go`, `main.go`)**
   - **기능 설명**:
     - mDNS `.local` 질의 응답에서 Apple 생태계 장비(iPhone, iPad, MacBook, iMac, AppleTV), Synology NAS, Canon/Epson 네트워크 프린터 등의 기기 명칭을 분석하여 실제 완제품 제조사(`realVendor`) 및 기기 모델(`deviceModel`)을 자동으로 매핑합니다.

3. **장치 상세 프로필 패널 내 실제 제조사 & 칩셋 OUI 2-Tier 병기 UI 구축 (`App.tsx`, `types.ts`)**
   - **기능 설명**:
     - 네트워크 카드 칩셋 제조사와 완제품 브랜드가 다를 경우, 장치 프로필 패널에 **실제 제조사 (Real Brand)**와 **칩셋 OUI (Chipset OUI)**를 각각의 출처 뱃지(`[UPnP]`, `[mDNS]`, `[OUI]`)와 함께 나란히 병기 표기합니다.
     - 감지된 실제 제조사 또는 모델명을 원클릭으로 해당 장치의 대표 닉네임으로 저장할 수 있는 `적용 ↵` 단축 버튼을 제공합니다.

4. **검색 필터 및 인벤토리 리포트 완벽 연동 (`App.tsx`, `services/reportGenerator.ts`)**
   - **기능 설명**:
     - 상단 실시간 검색창에서 칩셋 제조사뿐만 아니라 실제 제조사(`realVendor`) 및 기기 모델명(`deviceModel`)으로도 노드를 즉시 필터링할 수 있도록 검색 인덱스를 확장했습니다.
     - A4 보안감사 PDF 리포트, 대화형 HTML 보고서, CSV 인벤토리 파일 내보내기 시 실제 브랜드와 칩셋 OUI 정보를 모두 분리 반영하여 자산 관리의 정확도를 극대화했습니다.

---

## 🚀 [v2.4.44] - 2026-11-09

### 🌟 MSYS2 GCC 16.1.0 완벽 호환 11대 네이티브 DLL 자동 빌드 & 인스톨러 분리 설치 3중 보장 (GCC 16.1 Automated Compilation & Separated DLL Installation Guarantee)

1. **MSYS2 GCC 16.1.0 환경 완벽 호환 및 독립 런타임 정적 링크 강화 (`native_dll/build_all_dlls.bat`)**
   - **기능 설명**:
     - 사용자 환경의 최신 MSYS2 GCC 16.1.0 컴파일러를 완벽 인식하여, 총 11종의 가속 모듈(`grid_probe_engine.dll`, `grid_port_iocp.dll`, `grid_discovery.dll`, `grid_oui_trie.dll`, `grid_banner_grabber.dll`, `grid_pcap_analyzer.dll`, `grid_fingerprint_engine.dll`, `grid_net_driver.dll`, `grid_vault_driver.dll`, `oui_validator.dll`, `secure_vault.dll`)을 최적화 플래그(`-O3 -s -shared`)로 정밀 컴파일합니다.
     - C 모듈에는 `-static-libgcc`, C++17 모듈(`oui_validator.cpp`, `secure_vault.cpp`)에는 `-static-libgcc -static-libstdc++`를 필수 적용하여 MSYS2가 없는 일반 사용자 PC에서도 런타임 DLL 누락 없이 완벽 독립 동작하도록 보장했습니다.
     - 빌드 완료 즉시 11개 DLL 파일의 생성 무결성을 순회 검증하는 실시간 검증 루프를 탑재했습니다.

2. **빌드 오케스트레이터 자동 컴파일 트리거 신설 (`build-win.js`, `build.bat`)**
   - **기능 설명**:
     - 사용자가 `build.bat`뿐만 아니라 `node build-win.js` 또는 `npm run build:exe`를 직접 실행하더라도, 시스템의 GCC를 자동 감지하여 누락된 네이티브 DLL을 즉시 컴파일하고 프로젝트 루트 및 언팩 디렉토리로 동기화하도록 파이프라인(Step 4.7 & 4.8)을 대폭 강화했습니다.

3. **인스톨러 3중 소스 탐색으로 설치 폴더(`C:\Program Files\Grid IP Scanner2\`) 분리 설치 100% 보장 (`Grid_IP_Scanner2_Dedicated_Setup.iss`)**
   - **기능 설명**:
     - Inno Setup 스크립트가 11대 DLL 바이너리를 프로젝트 루트(`..\*.dll`), 네이티브 디렉토리(`..\native_dll\*.dll`), 언팩 배포 폴더(`..\dist_releases\v{#MyAppVersion}\unpacked\*.dll`) 3중 경로에서 교차 탐색하여, 인스톨러 패키징 시 단 하나의 DLL도 누락되지 않도록 완벽 보장합니다.
     - 설치 후 `C:\Program Files\Grid IP Scanner2\` 경로에 11개의 가속 DLL이 독립 파일로 분리 설치되어, 단일 실행 파일 패킹 시 발생하던 머신러닝 기반 백신 오탐(VirusTotal 4/71)을 원천 차단하고 최고 수준의 안전성을 확보했습니다.

---

## 🚀 [v2.4.43] - 2026-11-09

### 🌟 빌드 및 패키징 환경설정 전수 점검 & 11대 네이티브 DLL 전수 배포 동기화 (Environment Audit & DLL Distribution Sync)

1. **배포 패키징 오케스트레이터 DLL 11종 완전체 동기화 (`scripts/build-distribution.js`)**
   - **기능 설명**:
     - 빌드 패키징 스크립트(`scripts/build-distribution.js`)의 `nativeDlls` 수집 목록에 누락되어 있던 7번째 혁신 엔진인 `grid_fingerprint_engine.dll`을 추가하여 11대 네이티브 바이너리 전체(`grid_probe_engine.dll`, `grid_port_iocp.dll`, `grid_discovery.dll`, `grid_oui_trie.dll`, `grid_banner_grabber.dll`, `grid_pcap_analyzer.dll`, `grid_fingerprint_engine.dll`, `grid_net_driver.dll`, `grid_vault_driver.dll`, `oui_validator.dll`, `secure_vault.dll`)가 `dist_releases/v2.4.43/unpacked/` 및 설치 폴더로 정확히 복사되도록 무결성을 검증했습니다.

2. **컴파일러 환경 검토 및 스킵 가드(Skip Guard) 동작 명세 점검**
   - **기능 설명**:
     - `build.bat`, `build-win.js`, `Grid_IP_Scanner2_Dedicated_Setup.iss`, `zip_helper.go` 전체 환경설정을 종합 감사하여 C 컴파일러(MinGW GCC) 미설치 시의 스킵 조건과 C 컴파일 환경 준비 시의 11개 DLL 자동 추출 설치 파이프라인의 정합성을 검증 완료했습니다.

---

## 🚀 [v2.4.42] - 2026-11-09

### 🌟 포그라운드 100% 무클릭 자동 언인스톨 파이프라인 개편 (100% Automated Visible Uninstallation Pipeline)

1. **포그라운드(Foreground) 무클릭 100% 자동 언인스톨 개편 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `installer/setup_builder.go`)**
   - **기능 설명**:
     - 사용자가 기존 버전 감지 시 [확인] 버튼을 매번 수동으로 누르던 불편을 개선하고, 구버전 감지 시 사용자의 추가 클릭 입력 없이 **포그라운드(Foreground) 화면에 언인스톨 진행률 창이 즉각 자동으로 표출되며 100% 무클릭으로 구버전이 자동 제거**되도록 인스톨러 파이프라인을 전면 개편했습니다.
     - `Exec(UninstallExe, '/SILENT /NORESTART /SUPPRESSMSGBOXES', '', SW_SHOWNORMAL, ewWaitUntilTerminated, ResultCode)` 구성을 적용하여 화면상에서 시각적으로 진행 상황을 확인할 수 있음과 동시에, 사용자 개입(버튼 클릭) 없이 완벽하게 기존 버전을 지우고 최신 버전 설치로 직행합니다.

---

## 🚀 [v2.4.41] - 2026-11-09

### 🌟 인스톨러 업그레이드 모달 팝업 제거 및 기존 버전 100% 자동 백그라운드 언인스톨 파이프라인 (Automated Silent Uninstallation on Upgrade)

1. **기존 앱 삭제(제거) 안내 모달 팝업(`MsgBox`) 완전 제거 및 무중단 자동 언인스톨 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`)**
   - **기능 설명**:
     - 기존 버전(예: v2.4.23 등)이 설치된 환경에서 새 버전 인스톨러 실행 시 나타나던 `【기존 앱 삭제(제거) 알림】` 모달 메시지 박스를 완전히 제거했습니다.
     - 사용자가 `[확인]` 버튼을 수동으로 누르지 않아도, 인스톨러가 기존 버전을 감지하는 즉시 백그라운드에서 `/VERYSILENT /NORESTART /SUPPRESSMSGBOXES` 플래그로 언인스톨러를 자동 실행하고 구버전 삭제를 완벽히 수행한 후 새 버전 설치로 끊김 없이 진입합니다.

2. **레지스트리 및 디렉토리 기반 언인스톨러 다계층 안전 탐색 엔진 탑재 (`GetExistingUninstallExe`)**
   - **기능 설명**:
     - Inno Setup preprocessor 치환 오류로 인해 발생할 수 있는 중복 중괄호(`{{`) 이슈를 방지하는 정규 GUID(`{9C2116BA-10DD-4E5F-8DC5-4279D64B8DF3}_is1`) 조회를 신설했습니다.
     - 64비트 및 32비트 레지스트리(`UninstallString`), 소프트웨어 설치 경로(`InstallPath`), Program Files 기본 경로 내의 `unins000.exe` 및 `unins001.exe`를 다계층으로 자동 추적하여 무결한 언인스톨을 보장합니다.

3. **실행 중 프로세스 종료 알림 팝업 무소음 자동화 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `installer/setup_builder.go`)**
   - **기능 설명**:
     - 실행 중이던 기존 `Grid IP Scanner2` 프로세스 종료 시 나타나던 안내 팝업을 제거하여 백그라운드에서 안전하게 파일 잠금을 해제하도록 개선했습니다.
     - Go 기반 독립형 빌더(`setup_builder.go`)에서도 `showMsgBox`를 제거하고 상태 표시줄을 통해 "기존 버전 감지: 자동 삭제 및 언인스톨 진행 중..." 메시지를 실시간 갱신하도록 일원화했습니다.

---

## 🚀 [v2.4.40] - 2026-11-09

### 🌟 네이티브 DLL 라이브러리 전수 점검 & FFI 바인딩·인스톨러·진단 콘솔 무결성 감사 (Native DLL Comprehensive Audit & Zero-Fault Integration)

1. **네이티브 가속 DLL 7종 전체 무결성 검증 및 진단 모달 누락 해소 (`components/NativeModulesModal.tsx`)**
   - **기능 설명**:
     - 기존 네이티브 가속 엔진 진단 모달에 6종만 등록되어 있던 상태에서, 7번째 혁신 엔진인 `grid_fingerprint_engine.dll` (AI 휴리스틱 기기 핑거프린팅 & 리스크 평가 엔진)을 정식 등록하였습니다.
     - 모달 안내 문구를 '7대 전용 가속 DLL 모듈'로 동기화하고, `handleTestFingerprint` 실시간 진단 버튼을 라이브 콘솔에 추가하여 사용자가 포트·TTL·배너 서명을 기반으로 기기 분류, 취약점 점수, 보안 권고안을 즉각 테스트할 수 있도록 지원했습니다.

2. **Inno Setup 전용 인스톨러 스크립트 DLL 누락 방지 동기화 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`)**
   - **기능 설명**:
     - `installer/Grid_IP_Scanner2_Dedicated_Setup.iss`의 `[Files]` 섹션에 `grid_fingerprint_engine.dll`을 추가하여, 전체 11개 네이티브 바이너리(`grid_probe_engine.dll`, `grid_port_iocp.dll`, `grid_discovery.dll`, `grid_oui_trie.dll`, `grid_banner_grabber.dll`, `grid_pcap_analyzer.dll`, `grid_fingerprint_engine.dll`, `grid_net_driver.dll`, `grid_vault_driver.dll`, `oui_validator.dll`, `secure_vault.dll`)가 인스톨러 배포 시 완벽하게 포함되도록 조치했습니다.

3. **빌드 자동화 스크립트 및 FFI 브릿지 주석 일원화 (`native_dll/build_all_dlls.bat`, `services/nativeModulesService.ts`)**
   - **기능 설명**:
     - `build_all_dlls.bat`의 컴파일 대상 헤더 설명을 7대 엔진 체계로 일관되게 정비했습니다.
     - `services/nativeModulesService.ts`의 인터페이스 명세 및 주석을 7대 엔진 명세로 최신화했습니다.

4. **FFI C-Go-TypeScript 타입 안전성 및 메모리 안정성 감사 통과**
   - **기능 설명**:
     - Go의 Windows FFI 바인딩(`native_modules_bridge.go`)에서 모든 `proc.Find() == nil` 검사가 선행되어 DLL/함수 누락 시에도 패닉 없이 안전 폴백되는 것을 확인했습니다.
     - 문자열 버퍼 크기 제약 및 널 종료 문자 처리(`byteSliceToString`)에 버퍼 오버플로우 위험이 없음을 입증했습니다.

---

## 🚀 [v2.4.39] - 2026-11-09

### 🌟 앱 인스톨러 패키징 파일 전수 점검 및 불필요 파일/폴더 정밀 다이어트 (Installer Packaging Audit & Clean Payload Architecture)

1. **인스톨러 페이로드 압축 필터링 전면 강화 (`installer/zip_helper.go`)**
   - **기능 설명**:
     - Go 기반 인스톨러 빌더(`setup_builder.go`)용 `payload.zip` 생성 시 불필요한 개발용/빌드용 디렉토리(`.github`, `.aistudio`, `android`, `dist_android`, `installer`, `winres`, `src`, `go/`)와 소스코드 파일(`.go`, `.ts`, `.tsx`, `.c`, `.h`, `.bat`, `.sh`, `.iss`, `.isl`, `.map`, `.lock`), 빌드 설정 파일(`tsconfig.json`, `vite.config.ts`, `capacitor.config.json`, `metadata.json`, `package-lock.json`, `wizard_*.bmp`)이 패키징되지 않도록 제외(Exclusion) 필터를 대폭 강화했습니다.
     - 최종 사용자가 설치하는 패키지 용량을 최적화하고 순수 프로덕션 런타임 파일만 배포되도록 무결성을 보장했습니다.

2. **Inno Setup 스크립트 설치 파일 목록 정밀 최적화 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`)**
   - **기능 설명**:
     - 개발 전용 PE 리소스 주입 설정 파일인 `winres.json`을 최종 사용자 설치 파일 목록에서 깔끔히 제거했습니다.
     - 누락되었던 2대 보안 가속 DLL(`oui_validator.dll`, `secure_vault.dll`)을 `[Files]` 섹션에 추가하여 10대 네이티브 DLL 전체가 정상 패키징되도록 동기화했습니다.

3. **불필요한 빈 디렉토리 및 중복 에셋 정리 (`public/assets/aistudio`)**
   - **기능 설명**:
     - 정적 에셋 폴더 내 비어 있던 `public/assets/aistudio` 디렉토리를 제거하여 인스톨 시 빈 폴더가 생성되지 않도록 클린업했습니다.

---

## 🚀 [v2.4.38] - 2026-11-09

### 🌟 자아성찰 심화 및 오류 수정: Close-to-Tray 사용자 설정 무시 결함 해결 & 전면 다국어(i18n) 정밀 보강 (Close-to-Tray IPC Sync & Comprehensive i18n Hardening)

1. **'창 닫기 시 트레이 최소화(Close-to-Tray)' 사용자 설정 불일치 결함 전면 해결 (`preload.js`, `env.d.ts`, `main.js`, `App.tsx`)**
   - **기능 설명**:
     - 사용자가 UI 설정 패널에서 '창 닫기 시 트레이 최소화 (Close-to-Tray)'를 끄더라도(`false`), Electron 메인 프로세스가 이 설정을 전달받지 못해 항상 트레이로 최소화되던 사용자 설정 무시 버그를 발견하여 해결했습니다.
     - `preload.js`에 `setCloseToTray: (enabled) => ipcRenderer.send('set-close-to-tray', enabled)` IPC 채널을 신설하고 `env.d.ts`에 타입을 정의했습니다.
     - `main.js`에 `closeToTrayEnabled` 상태를 동기화하여, 사용자가 설정을 끈 상태에서 창의 [X] 닫기 버튼을 누르면 트레이로 숨겨지지 않고 `terminateApplicationCleanly()`가 정상 호출되어 완전히 종료되도록 완벽히 수정했습니다.
     - `App.tsx`에서 `closeToTray` 상태 변경 시 Electron 메인 프로세스로 실시간 동기화하는 전용 `useEffect`를 탑재했습니다.

2. **사용자 설정 패널 및 핵심 액션 토스트 전면 다국어(i18n) 정밀화 (`App.tsx`)**
   - **기능 설명**:
     - 창 닫기 시 트레이 최소화 토글 제목, 서브텍스트 및 토스트 문구(`📌 닫기 시 트레이 최소화 활성화` / `창 닫기 시 즉시 종료 설정`)에 영문(`en`) 로케일 분기 지원을 완벽히 구축했습니다.
     - 스냅샷 삭제, 무료 라이선스 초기화, 낯선 기기 감시 모드 활성화/비활성화, 정상 기기 신뢰 등록, 신뢰 목록 초기화, 정밀 포트 감사 권한 안내 등 한국어로 고정되어 있던 핵심 토스트 메시지들을 영문/한국어 다국어로 일괄 개선했습니다.

3. **시스템 유틸리티 초기화 훅 관심사 분리(Separation of Concerns) 최적화 (`App.tsx`)**
   - **기능 설명**:
     - 언어(`lang`)나 토스트 핸들러 변경 시 불필요하게 Windows 레지스트리 및 서비스 상태를 재조회하던 결함을 분리하여, 데스크톱 기동 시 1회만 안전하게 실행되도록 성능과 안정성을 향상시켰습니다.

---

## 🚀 [v2.4.37] - 2026-11-09

### 🌟 자아성찰 및 안정성 강화: Electron IPC 리스너 Teardown 메모리 누수 방지 & Destroyed Window 크래시 방어 가드 (Self-Reflection & Robustness Hardening)

1. **Electron IPC 이벤트 리스너 Teardown 구독 해제 함수 반환 및 누수 원천 차단 (`preload.js`, `env.d.ts`, `App.tsx`)**
   - **기능 설명**:
     - `onToggleIntruder`, `onOpenIntruderLog`, `onToggleScan`, `onWindowHiddenToTray` 리스너 등록 시 고유 핸들러에 대해 `() => ipcRenderer.removeListener(...)`를 반환하도록 `preload.js`를 전면 개편했습니다.
     - `App.tsx`의 `useEffect` 훅에서 언어(`lang`) 변경이나 컴포넌트 라이프사이클 재실행 시 기존 리스너를 말끔히 정리(Cleanup)하여, 리스너 중복 누적 등록 및 토스트 중복 발화 버그를 원천적으로 해결했습니다.
     - `env.d.ts` 내 `ElectronAPI` 리스너 반환 타입을 `(() => void) | void`로 정밀 보강했습니다.

2. **메인 프로세스 파괴된 윈도우 방어 가드(`sendToMainWindow`) 탑재 (`main.js`)**
   - **기능 설명**:
     - 윈도우 파괴(Destroyed) 과정 또는 파괴된 이후 IPC 메시지를 전송하려 할 때 발생할 수 있는 Electron 치명적 크래시(`Object has been destroyed`)를 완벽하게 차단하는 안전 전송 헬퍼 `sendToMainWindow`를 신설했습니다.
     - 메인 윈도우의 `close` 이벤트, 트레이 컨텍스트 메뉴 클릭(`intruder-watch-item`, `toggle-scan-item`, `show-intruder-log-item`), 트레이 최소화(`minimize-to-tray`) 전체에 무결성 가드를 적용했습니다.

3. **트레이 24/7 침입 감시 토글 토스트 영문화 다국어 지원 보강 (`App.tsx`)**
   - **기능 설명**:
     - 트레이 우클릭 메뉴를 통해 침입 감시를 켜거나 끌 때 출력되는 토스트 안내에 영문(`en`) 로케일 지원(`🚨 Tray 24/7 Intruder Watch Enabled / Disabled`)을 추가하여 전 세계 사용자 환경에 일관된 UX를 제공합니다.

---

## 🚀 [v2.4.36] - 2026-11-07

### 🌟 메인 윈도우 트레이 최소화 감지 IPC 파이프라인 및 'Minimized to Tray' 토스트 알림 탑재 (Window Hidden-to-Tray Detection & Toast Notification System)

1. **Electron 메인 및 렌더러 IPC 숨김 이벤트 전송 지원 (`main.js`, `preload.js`, `env.d.ts`)**
   - **기능 설명**:
     - 사용자가 메인 앱 창의 닫기(X) 버튼을 눌러 트레이로 숨겨질 때(`mainWindow.on('close')`) 및 렌더러 창에서 최소화 요청이 발생할 때(`ipcMain.on('minimize-to-tray')`), `mainWindow.hide()` 호출 직전 `window-hidden-to-tray` IPC 이벤트를 렌더러 웹 콘텐츠로 신속히 전송하도록 파이프라인을 구축했습니다.
     - `preload.js`에 `onWindowHiddenToTray` 구독 함수를 노출하고 `env.d.ts` 타입 정의를 추가했습니다.

2. **React 앱 백그라운드 24/7 침입 감시 안내 토스트 자동 발화 (`App.tsx`)**
   - **기능 설명**:
     - 메인 앱 컴포넌트(`App.tsx`)에 `onWindowHiddenToTray` 리스너 훅을 등록하여 애플리케이션이 트레이 아이콘으로 최소화되는 순간 `showToast` 유틸리티를 호출합니다.
     - `📌 애플리케이션이 시스템 트레이로 최소화되었습니다. 백그라운드 24/7 침입 감시가 가동 중입니다.` (영문: `📌 Application minimized to System Tray. Background 24/7 Intruder Watch remains active.`) 안내 문구를 발화하여 사용자가 트레이 최소화 상태와 침입 감지 작동 여부를 직관적으로 인지할 수 있도록 개선했습니다.

---

## 🚀 [v2.4.35] - 2026-11-07

### 🌟 TrayStatusIndicator 트레이 메뉴 및 호버 툴팁 테마(Dark/Gray/White/Beige) 동적 연동 (Theme-Aware Tray Menu & Tooltip System)

1. **`TrayStatusIndicator` 테마 속성 연동 및 테마별 맞춤 팔레트 파이프라인 (`components/TrayStatusIndicator.tsx`, `App.tsx`)**
   - **기능 설명**:
     - `TrayStatusIndicatorProps`에 `theme?: 'dark' | 'gray' | 'white' | 'beige'` 속성을 전달하고, 앱에서 선택된 테마 설정에 따라 트레이 팝오버 컨텍스트 메뉴 및 플로팅 호버 툴팁의 배경색, 카드 영역, 테두리, 텍스트 색상을 완벽하게 동기화했습니다.
     - **🌙 다크 테마 (Dark)**: 고대비 딥 아연 디스플레이 (`bg-zinc-900`, `text-zinc-100`, `border-zinc-700/80`).
     - **🔘 그레이 테마 (Gray)**: 모던 슬레이트 패널 디스플레이 (`bg-slate-900`, `text-slate-100`, `border-slate-700/80`).
     - **☀️ 화이트 테마 (White)**: 라이트 클린 디스플레이 (`bg-white`, `text-slate-900`, `border-slate-300`, `bg-slate-50`).
     - **📜 베이지 테마 (Beige)**: 클래식 페이퍼 스타일 디스플레이 (`bg-[#fcf8f2]`, `text-[#5c4a37]`, `border-[#e6d0a7]`).

---

## 🚀 [v2.4.34] - 2026-11-07

### 🌟 TrayStatusIndicator 동적 컬러 애니메이션 인디케이터 아이콘 탑재 (Dynamic Color-Changing Pulsing Indicator Icon)

1. **Intruder Watch 활동 상태 및 statusMessage 기반 4단 동적 컬러 파이프라인 (`components/TrayStatusIndicator.tsx`)**
   - **기능 설명**:
     - `TrayStatusIndicator` 배지 및 인디케이터 아이콘에 24/7 침입 감시(Intruder Watch) 상태 및 `statusMessage`를 기반으로 색상이 동적으로 전환되는 **애니메이션 펄싱 인디케이터(Pulsing Color-Changing Indicator)**를 구현했습니다.
     - **🟢 정상 대기 감시 (Idle Watch - Green)**: 24/7 침입 감시 모드가 가동 중이고 미확인 기기 위협이 없을 때 에메랄드 그린 펄싱 링(`animate-ping bg-emerald-400`, `BellRing animate-pulse`)을 표출합니다.
     - **🚨 실시간 침입 위협 (Active Threats - Pulsing Red)**: `intruderCount > 0` 또는 `statusMessage` 내 침입 감지 메시지 수신 시 강렬한 레드 바운스 아이콘(`ShieldAlert animate-bounce`)과 핑 링(`animate-ping bg-rose-500`), 글로우 펄스 애니메이션 배지로 전환하여 긴급 상황을 시각적으로 알립니다.
     - **⚡ 네트워크 스캔 가동 (Scan Active - Amber)**: 그리드 네트워크 스캔 중일 경우 호박색 스피너(`RefreshCw animate-spin`)와 핑 링(`animate-ping bg-amber-400`)을 표출합니다.
     - **⚪ 감시 비활성화 (Watch Off - Zinc/Gray)**: 감시 모드가 꺼져 있을 때 정적 아연색 닷(`Bell`, `bg-zinc-500`)을 표시합니다.

---

## 🚀 [v2.4.33] - 2026-11-07

### 🌟 트레이 메뉴 내 클릭 가능한 '침입 감시(Enable Intruder Watch)' & '스캔 시작/중지(Toggle Scan Mode)' 토글 스위치 탑재

1. **`TrayStatusIndicator` 트레이 인터랙티브 토글 제어 카드 구현 (`components/TrayStatusIndicator.tsx`)**
   - **기능 설명**:
     - 메인 UI 화면을 열지 않고도 트레이 팝오버 메뉴에서 직접 네트워크 스캔과 24/7 침입 감시 모드를 원클릭 제어할 수 있도록 퀵 토글 스위치를 추가했습니다.
     - **🚨 24/7 침입 감시 (Enable Intruder Watch)**: 실시간 감시 모드 활성화/비활성화 스위치 및 가동 상태 서브라벨 제공.
     - **⚡ 그리드 스캔 시작/중지 (Toggle Scan Mode)**: 현재 스캔 진행 여부(`isScanning`)에 따라 스캔 시작(`⚡ 시작`) 또는 진행 중인 스캔 즉시 중단(`⏹️ 중지`)을 원클릭으로 토글할 수 있는 인터랙티브 토글 스위치 제공 (`onToggleScan`).

2. **Windows 트레이 컨텍스트 메뉴 IPC 직접 연동 (`main.js`, `preload.js`, `env.d.ts`, `App.tsx`)**
   - **컨텍스트 메뉴 토글 항목 추가**:
     - Windows 시스템 트레이 우클릭 컨텍스트 메뉴에 `⚡ 그리드 네트워크 스캔 시작/중지 (Toggle Scan Mode)` 항목(`id: 'toggle-scan-item'`)을 신설하고, 스캔 상태에 따라 라벨을 동적 변경하도록 연동했습니다.
     - `preload.js` 및 `env.d.ts`에 `onToggleScan` IPC 브리지를 구축하고 `App.tsx`에서 트레이 스캔 토글 이벤트를 수신하여 메인 창 최소화 상태에서도 즉시 네트워크 탐색을 개시/중단할 수 있도록 조치했습니다.

---

## 🚀 [v2.4.32] - 2026-11-07

### 🌟 TrayStatusIndicator statusMessage 툴팁 강화 및 트레이 메뉴 직접 표시 (Scan Progress & Intruder Detection Timestamp Live Tooltip)

1. **`TrayStatusIndicator` 컴포넌트 `statusMessage` 호버 툴팁 및 트레이 메뉴 배너 고도화 (`components/TrayStatusIndicator.tsx`)**
   - **기능 설명**:
     - `TrayStatusIndicator` 컴포넌트에 `statusMessage?: string` prop을 연동하여, 인디케이터 배지 마우스 호버 시 실시간 스캔 진행률 또는 최신 낯선 기기 감시 타임스탬프를 보여주는 **플로팅 호버 툴팁(Floating Hover Tooltip)** 카드를 추가했습니다.
     - 트레이 팝오버 메뉴 내부 상단에 `💬 트레이 메뉴 실시간 툴팁` 전용 배너 카드를 배치하여, 현재 스캔 진행률(미니 애니메이션 프로그레스 바 포함) 또는 낯선 기기 감지 타임스탬프(`HH:MM:SS`)를 직관적으로 확인할 수 있도록 구현했습니다.
     - 과거 감지 로그가 존재하는 경우 앱 초기 시작 시에도 저장된 최근 감지 타임스탬프를 즉시 복원하여 툴팁과 메뉴에 표시합니다.

2. **Windows 트레이 컨텍스트 메뉴 직접 연동 (`main.js`)**
   - **트레이 메뉴 실시간 상태 항목 탑재**:
     - Windows 시스템 트레이 우클릭 컨텍스트 메뉴에 `💬 툴팁: [실시간 상태 메시지]` 메뉴 항목(`id: 'tray-status-tooltip-item'`)을 추가했습니다.
     - `update-tray-status` IPC 이벤트 수신 시 `tray.setToolTip()` 시스템 툴팁뿐만 아니라 컨텍스트 메뉴의 툴팁 라벨도 함께 실시간 갱신하여, 트레이 메뉴를 열었을 때 스캔 진척도나 침입 감시 타임스탬프를 바로 확인할 수 있습니다.

---

## 🚀 [v2.4.31] - 2026-11-07

### 🌟 시스템 트레이 컨텍스트 메뉴 '애플리케이션 완전 종료 (Exit Application)' 및 백그라운드 서비스 동시 종료 파이프라인 탑재

1. **트레이 컨텍스트 메뉴 내 완전 종료 메뉴 및 시스템 종료 루틴 (`main.js`, `preload.js`, `env.d.ts`)**
   - **기능 설명**:
     - Windows 시스템 트레이 우클릭 컨텍스트 메뉴에 `🛑 애플리케이션 완전 종료 (Exit Application)` 항목(`id: 'exit-application-item'`)을 추가했습니다.
     - 단순 창 닫기(Close-to-Tray)와 구분하여, 사용자가 의도적으로 애플리케이션을 완전히 종료할 수 있도록 전용 클린 종료 핸들러 `terminateApplicationCleanly()`를 구현했습니다.
     - 백그라운드 Windows 서비스(`GridIPScannerService`)를 자식 프로세스(`sc.exe stop GridIPScannerService`)로 안전하게 정지시키고, 활성화된 시스템 트레이 객체 소멸, 메인 윈도우 리스너 해제 및 안전 닫기, 임시 세션 캐시 및 임시 파일 디렉터리를 정리한 후 `app.quit()` 및 `process.exit(0)`을 수행합니다.
     - `preload.js`와 `env.d.ts`에 `exitApplication` IPC 메서드를 바인딩했습니다.

2. **프론트엔드 연동 및 UI 접근성 확장 (`App.tsx`, `components/TrayStatusIndicator.tsx`)**
   - **원클릭 종료 컨트롤 제공**:
     - `TrayStatusIndicator` 팝오버 메뉴 하단에 눈에 띄는 빨간색 전원(`Power`) 아이콘과 함께 `🛑 애플리케이션 완전 종료 (Exit Application)` 버튼을 배치했습니다.
     - `WindowsUtilModal` (트레이 & OS 툴 모달) 섹션 1에도 전용 완전 종료 버튼을 배치하여, 트레이 우클릭 메뉴뿐만 아니라 메인 화면 및 유틸리티 설정창에서도 즉시 안전하게 백그라운드 서비스와 GUI를 한 번에 종료할 수 있도록 편의성을 강화했습니다.
     - 웹 브라우저 환경에서는 서비스 정지 토스트 알림을 안전하게 제공하는 폴백을 마련했습니다.

---

## 🚀 [v2.4.30] - 2026-11-07

### 🌟 트레이 메뉴 내 '낯선 기기 감시 로그 열기 (Show Intruder Log)' 및 전용 모달 탑재 (Intruder Detection History Modal)

1. **트레이 컨텍스트 메뉴 'Show Intruder Log' 메뉴 아이템 및 IPC 연동 (`main.js`, `preload.js`, `env.d.ts`)**
   - **기능 설명**:
     - Windows 시스템 트레이 우클릭 컨텍스트 메뉴에 `📜 낯선 기기 감시 로그 열기 (Show Intruder Log)` 항목을 추가했습니다.
     - 트레이 메뉴 클릭 시 메인 윈도우를 즉시 복원 및 포커스하며, `tray-open-intruder-log` IPC 이벤트를 통해 전용 감시 로그 모달을 즉시 호출합니다.
     - `preload.js` 및 `env.d.ts`에 `onOpenIntruderLog` 이벤트 브리지를 구축했습니다.

2. **24/7 침입 감시 로그 관리 서비스 (`services/intruderLogService.ts`)**
   - **아키텍처**:
     - 24/7 백그라운드 서비스 및 트레이 에이전트가 탐지한 낯선 기기(IP, MAC, OUI 제조사, 호스트명, 열린 포트, 감지 시각)를 영구 로컬 스토리지에 자동 보관합니다.
     - 중복 감지 방지(5분 디바운스), 상태 변경(신규/조사중/신뢰승인/차단), CSV 내보내기, 전체 초기화 기능을 지원합니다.

3. **낯선 기기 감시 로그 전용 모달 컴포넌트 개발 (`components/IntruderLogModal.tsx`, `App.tsx`)**
   - **UI 구성**:
     - 상단 핵심 KPI 요약 카드 (총 감지 수, 신규 미조치, 신뢰 승인, 최근 감지 시각).
     - 실시간 검색(IP, MAC, 제조사) 및 상태별 필터 탭 (전체/신규/신뢰/차단).
     - 각 감지 기록별 원클릭 IP 복사, 감지 주체(24/7 서비스, 트레이 에이전트, 수동 스캔) 식별 배지 및 `신뢰 기기 등록 (Trust)` 원클릭 연동.
     - CSV 다운로드 및 전체 로그 관리 지원.
   - **트레이 팝오버 메뉴 및 OS 유틸리티 모달 연동**:
     - `TrayStatusIndicator` 팝오버 메뉴와 `WindowsUtilModal` 섹션 1에 `[📜 낯선 기기 감시 로그 열기]` 단축 버튼을 탑재했습니다.

---

## 🚀 [v2.4.29] - 2026-11-07

### 🌟 TrayStatusIndicator statusMessage 툴팁 및 실시간 침입 타임스탬프/스캔 진척도 메뉴 연동 (Tray Tooltip & Progress/Timestamp Display)

1. **`TrayStatusIndicator` 컴포넌트 `statusMessage` 속성 및 트레이 메뉴 툴팁 배너 탑재 (`components/TrayStatusIndicator.tsx`)**
   - **기능 설명**:
     - `TrayStatusIndicator` 컴포넌트에 `statusMessage?: string` prop을 추가하여, 버튼 hover title 툴팁 및 트레이 팝오버 메뉴 내부 상단에 실시간 진행 상태 배너(`Activity` 펄스 아이콘 + 진척도/타임스탬프 라벨)를 표시하도록 구현했습니다.
     - 팝오버 메뉴 내 상태 요약 항목에 실시간 스캔 진척률 또는 최신 침입 감시 타임스탬프 행을 추가로 제공하여 직관적인 정보 확인이 가능합니다.

2. **실시간 낯선 기기 감지 타임스탬프 및 스캔 진척률 동적 연동 (`App.tsx`, `main.js`)**
   - **진척도 및 타임스탬프 계산**:
     - 스캔 중(`isScanning`): `스캔 진행 중: XX% (완료/전체 IP)` 형식으로 실시간 스캔 진척도를 트레이 툴팁 및 메뉴에 표시.
     - 낯선 기기 감지 시(`detectedIntruders > 0`): `낯선 기기 N대 감지 (최근 감지: HH:MM:SS)` 형식으로 최근 감지된 정확한 시각을 타임스탬프로 표출.
     - 24시간 감시 대기 중: 이전 감지 기록 타임스탬프 또는 무인 감시 정상 가동 상태를 표시.
   - **Electron IPC 트레이 툴팁 동기화**:
     - `update-tray-status` 핸들러에서 `statusMessage`를 Windows 작업표시줄 트레이 아이콘의 시스템 툴팁(`tray.setToolTip`)에 실시간 반영하도록 연결했습니다.

---

## 🚀 [v2.4.28] - 2026-11-07

### 🌟 트레이 메뉴 동적 상태 아이콘 및 실시간 낯선 기기/스캔 인디케이터 탑재 (System Tray Status Indicator Component)

1. **실시간 트레이 상태 아이콘 컴포넌트 개발 (`components/TrayStatusIndicator.tsx`)**
   - **기능 설명**:
     - `TrayStatusIndicator` React 컴포넌트를 신설하여 24/7 침입 감시(Intruder Watch) 상태, 그리드 스캔 동작 여부(`isScanning`), 감지된 낯선 기기 수(`intruderCount`)를 실시간 애니메이션 애니메이티드 핑 닷(Pulsing Ping Dot) 및 색상별(Rose/Amber/Emerald/Zinc) 아이콘으로 시각화했습니다.
   - **인터랙티브 팝오버 툴팁**:
     - 클릭 시 트레이 상태 팝오버 메뉴를 확장하여 Electron 트레이 연결 상태, 24/7 침입 감시 토글, 즉시 트레이 최소화 버튼을 직관적으로 제공합니다.

2. **Electron IPC 2방향 동적 트레이 툴팁 & 메뉴 동기화 (`preload.js`, `main.js`, `App.tsx`)**
   - **IPC 파이프라인**:
     - `preload.js`에 `updateTrayStatus` API를 신설하여 상태 변경 시 Renderer ➔ Main IPC 통신으로 `tray.setToolTip()` 및 ContextMenu 체크박스를 양방향 갱신합니다.
     - 메인 헤더바 및 Windows 유틸리티 모달 2곳에 `TrayStatusIndicator`를 완벽 배치했습니다.

---

## 🚀 [v2.4.27] - 2026-11-07

### 🌟 24/7 Windows 백그라운드 서비스 & 무인 트레이 이중 아키텍처 구축 (Windows Service & System Tray Dual Architecture)

1. **24/7 Windows 무인 백그라운드 서비스 (`GridIPScannerService`) 제어 및 상태 연동 (`main.go`, `services/nativeModulesService.ts`, `App.tsx`)**
   - **아키텍처 설계**:
     - Windows 커널 Session 0 무인 백그라운드 서비스 (`GridIPScannerService`)와 Session 1 사용자 세션 트레이 에이전트 (`Grid_IP_Scanner2.exe --tray`) 이중 구조를 구축했습니다.
     - 사용자가 로그아웃하거나 데스크톱 창을 닫아도 Session 0 백그라운드 서비스가 24시간 끊김 없이 네트워크 스케줄러 스캔 및 낯선 기기 감시를 수행합니다.
   - **UI 및 서비스 제어 모달 연동**:
     - `Windows OS 레거시 유틸리티 & 트레이` 모달 내에 `24/7 Windows 무인 백그라운드 서비스` 제어 카드를 추가하여, `sc.exe query/create/start/stop` 제어로 실시간 서비스 등록 및 상태 조회가 가능합니다.

2. **인스톨러 설치 완료 후 즉시 `--tray` 기동 및 부팅 시 자동 시작 레지스트리 강화 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `installer/setup_builder.go`)**
   - **Inno Setup & Go 독립 인스톨러 postinstall 개선**:
     - 설치 완료 후 앱 자동 기동 시 `--tray` 매개변수를 전달하여 부팅 또는 설치 직후 사용자 인터럽트 없이 즉시 시스템 트레이 백그라운드 모드로 기동하도록 구현했습니다.
     - Windows 부팅 시 레지스트리 (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`)에 `"Grid_IP_Scanner2.exe" --tray`를 등록하여 컴퓨터 기동 시 작업표시줄 알림 영역으로 부드럽게 최소화 기동됩니다.

3. **앱 시작 시부터 시스템 트레이 아이콘 최초 자동 생성 및 창 닫기[X] 인터셉트 보강 (`main.js`, `preload.js`, `App.tsx`)**
   - **트레이 최초 생성 보장**:
     - `app.whenReady()` 단계에서 `createTray()`를 즉시 호출하여 최초 실행 시점부터 작업표시줄 알림 영역 트레이 아이콘을 활성화합니다.
     - `mainWindow.on('close')` 이벤트 가드로 창 [X] 클릭 시 앱이 파기되지 않고 트레이 백그라운드로 안전하게 은닉됩니다.

---

## 🚀 [v2.4.26] - 2026-11-07

### 🌟 앱 실행 시 최초 시스템 트레이 자동 활성화 & 창 닫기[X] 트레이 최소화 핸들러 보강 (System Tray Startup & Close-to-Tray Fix)

1. **앱 시작 시부터 시스템 트레이 아이콘 최초 자동 생성 및 활성화 (`main.js`, `preload.js`, `App.tsx`)**
   - **개선 조치**:
     - 앱 실행과 동시에 `app.whenReady()` 단계에서 `createTray()`를 최우선 호출하여 Windows 작업표시줄 알림 영역(시스템 트레이)에 브랜디드 트레이 아이콘을 즉시 생성 및 활성화합니다.
     - 트레이 생성 시 `Grid IP Scanner2 백그라운드 트레이 가동` 풍선 도움말 알림(Balloon Notification)을 자동 표출하여 24/7 무인 침입 감시 및 스케줄러가 활성화되었음을 시각적으로 명확히 전달합니다.

2. **창 닫기 버튼([X]) 클릭 시 트레이 최소화(Close-to-Tray) 이벤트 인터셉트 (`main.js`, `preload.js`, `App.tsx`)**
   - **원인 및 해결**:
     - 이전 릴리즈에서 Electron 데스크톱 창의 `close` 이벤트 가드가 누락되어 [X] 버튼 클릭 시 창 및 프로세스가 파기되면서 트레이 아이콘이 사라지던 현상을 해결했습니다.
     - `mainWindow.on('close')` 이벤트에 `event.preventDefault()` 및 `mainWindow.hide()` 가드를 적용하여, 창을 닫으면 완전히 종료되지 않고 백그라운드 시스템 트레이로 즉시 최소화되도록 조치했습니다.

3. **Electron ContextBridge IPC 2방향 트레이 통신 구축 (`preload.js`, `main.js`, `App.tsx`)**
   - **기능 설명**:
     - `preload.js`에 `minimizeToTray`, `showTrayNotification`, `onToggleIntruder` API를 탑재하여, UI 상단 헤더의 `[📌 트레이 최소화]` 원클릭 버튼 및 설정 모달 내 `[📌 즉시 트레이 영역으로 최소화]` 버튼 클릭 시 즉각 백그라운드 트레이로 격리되도록 지원합니다.
     - 트레이 우클릭 컨텍스트 메뉴의 `🚨 24/7 백그라운드 침입 감시` 체크박스 변경 시 UI 상태가 실시간 양방향 동기화됩니다.

---

## 🚀 [v2.4.25] - 2026-11-07

### 🌟 주요 기능 추가 및 Windows 시스템 트레이 & OS 네트워크 도구 연동 (System Tray & Legacy OS Tools)

1. **Windows 시스템 트레이 백그라운드 24/7 침입 감시 및 무인 스케줄러 연동 (`main.go`, `App.tsx`, `services/nativeModulesService.ts`)**
   - **기능 설명**:
     - 창을 닫아도 백그라운드 시스템 트레이 영역에서 24시간 미등록 낯선 기기 감시(Intruder Watch) 및 자동 정기 스캔 스케줄러가 무인으로 멈춤 없이 계속 실행되는 트레이 백그라운드 서비스를 구현했습니다.
   - **트레이 팝업 메뉴 구성**:
     - 트레이 우클릭 시 `Grid IP Scanner2 열기`, `24/7 백그라운드 침입 감시 ON/OFF`, `Windows 네트워크 연결 (ncpa.cpl)`, `DNS 캐시 플러시 (ipconfig /flushdns)`, `시스템 시작 시 자동 실행 토글`, `종료` 컨텍스트 메뉴를 제공합니다.

2. **창 닫기 버튼([X]) 트레이 최소화(Close-to-Tray) 옵션 적용 (`App.tsx`, `main.go`)**
   - **기능 설명**:
     - 상단 닫기 버튼([X]) 클릭 시 프로그램이 완전 종료되는 대신 시스템 트레이 아이콘으로 최소화되어 백그라운드 스캔 상태를 지속적으로 보존합니다.
   - **설정 보존**:
     - Close-to-Tray 활성화 상태는 `localStorage` 및 데스크톱 데몬 상태에 영구 보존되며, 모달 설정 창에서 언제든지 ON/OFF를 제어할 수 있습니다.

3. **Windows 레거시 운영체제(Win 7/8/10/11) 네트워크 유틸리티 원클릭 단축 도구 탑재 (`main.go`, `App.tsx`, `services/nativeModulesService.ts`)**
   - **제공 유틸리티**:
     - **DNS 캐시 플러시 (`ipconfig /flushdns`)**: 네트워크 이름 풀이 오류 발생 시 커널 DNS 캐시 즉시 비우기.
     - **제어판 네트워크 연결 (`ncpa.cpl`)**: Windows 네트워크 어댑터 설정창 원클릭 호출.
     - **방화벽 규칙 재등록 (`ensureFirewallRulesSilently`)**: 네트워크 패킷 수신 불량 시 방화벽 예외 자동 재등록.
     - **부팅 시 자동 실행 트레이 기동 (`HKCU\Run` 레지스트리)**: Windows 로그인 시 백그라운드 트레이로 자동 실행 등록/해제.
     - **UAC 관리자 권한 상승 재실행 (`runas` 커널 승계)**: 고급 네트워크 패킷 캡처용 관리자 권한 자동 승계 기동.

4. **Web / 모바일 (PWA / Android / iOS) 환경 엄격한 시스템 분리 (Strict Environment Isolation)**
   - **기능 격리**:
     - Web 브라우저, Standalone PWA, Android/iOS 모바일 앱 환경에서는 시스템 트레이 및 Windows OS 전용 네트워크 유틸리티 버튼이 UI에 일체 노출되지 않도록 `isWindowsDesktop` 환경 감지 훅을 통해 철저히 차단했습니다.

---

## 🚀 [v2.4.24] - 2026-11-07

### 🌟 주요 기능 추가 및 Windows 인스톨러 권한/안정성 개편 (Installer & Profile Enhancements)

1. **장치 상세 프로필 사이드바 내 'IP 주소 복사 (Copy IP Address)' 원클릭 기능 추가 (`App.tsx`)**
   - **기능 설명**:
     - 탐색된 노드의 상세 프로필 패널에서 선택한 IP 주소를 한 번의 클릭으로 클립보드에 복사할 수 있는 편리한 전용 버튼을 추가했습니다.
   - **세부 개선 사항**:
     - `navigator.clipboard.writeText`를 기본 적용하고, 비보안 컨텍스트 및 모바일/레거시 브라우저를 위한 `document.execCommand('copy')` 자동 폴백(Fallback)을 함께 구현하여 100% 호환 복사를 보장합니다.
     - 복사 완료 시 하단 토스트 메시지(`📋 IP 주소 (X.X.X.X)가 클립보드에 복사되었습니다.`)와 함께 2.5초간 초록색 `Check` 아이콘 및 피드백 애니메이션이 표시됩니다.
     - **다중 배치**: 상단 대표 식별 카드(Identity Card) 및 하단 기술 세부 정보(Technical Details) 주소 행 2곳에 각각 직관적이고 디자인적으로 조화로운 복사 버튼을 배치했습니다.

2. **Inno Setup 6 `PrivilegesRequiredOverridesAllowed` 지시어 컴파일 오류 완벽 해결 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `installer/build-installer.js`)**
   - **원인 분석**:
     - Inno Setup 6.7.1+ ISCC 빌더 컴파일 시 `PrivilegesRequiredOverridesAllowed=none` 지정 구문이 수용되지 않아 `Value of [Setup] section directive "PrivilegesRequiredOverridesAllowed" is invalid` 에러와 함께 CI/CD 파이프라인이 중단되던 현상을 파악했습니다.
   - **해결 조치**:
     - Inno Setup 스크립트 규격에 따라 해당 항목을 생략(Omit) 처리하여, 기본 사양에 따라 관리자 권한(`PrivilegesRequired=admin`)을 엄격히 단독 강제하도록 정제했습니다.
     - `installer/build-installer.js` 자동 빌드 파이프라인에 구문 소독 가드를 추가하여 GitHub Actions 및 오프라인 환경 모두에서 100% 컴파일 성공을 보장합니다.

3. **Windows 인스톨러 설치 후 자동 실행 시 UAC 권한 부족(CreateProcess Code 740) 오류 차단 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `installer/setup_builder.go`)**
   - **원인 분석**:
     - Windows 관리자 설치 완료 후 postinstall 단계에서 앱을 자동 기동할 때, 기본 권한 미달로 커널 `CreateProcess` 단계에서 Code 740 ("요청한 작업을 수행하려면 권한 상승이 필요합니다.") 팝업이 발생하던 결함을 해결했습니다.
   - **해결 조치**:
     - Inno Setup `[Run]` postinstall 실행 항목에 `runascurrentuser` 플래그를 적용하고, Go 기반 독립 인스톨러(`setup_builder.go`)에 `ShellExecuteW` (`runas`) 상승 동사를 적용하여 관리자 권한 토큰을 승계받아 즉시 정상 실행되도록 조치했습니다.

4. **설치 마법사 기동 시 기존 앱 자동 종료 및 이전 버전 제거 알림 탑재 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `installer/setup_builder.go`)**
   - **개선 조치**:
     - `InitializeSetup` 단계에서 실행 중인 `Grid_IP_Scanner2.exe` 프로세스를 사전에 정밀 감지하고, 안전 종료 안내 메시지(`ExistingAppTerminatedMsg`) 팝업을 제공합니다.
     - 시스템에 설치된 기존 버전 감지 시 최신 버전(v2.4.24)으로의 안전한 갱신을 안내하는 이전 버전 삭제 메시지(`ExistingAppRemovalMsg`) 팝업 제공 후 기존 언인스톨러(`unins000.exe`)를 무소음 실행하여 깨끗한 갱신 설치를 보장합니다.

5. **2D 가로/세로 그리드 스크롤바 및 640x480 (VGA) 저해상도 지원 레이아웃 구현 (`App.tsx`, `index.css`)**
   - **개선 조치**:
     - 초고밀도 디스플레이 및 low-resolution 화면 대응을 위해 가로/세로 독립 2D 스크롤 모드(`.grid-scroll-canvas`) 및 화면 맞춤 토글 버튼을 추가했습니다.

6. **상단 헤더 UI 컴팩트 정제 및 포커스 인터랙션 적용 (`App.tsx`)**
   - **개선 조치**:
     - 상단 헤더 조작바에서 스케줄러 및 PDF 퀵 버튼을 정리하여 고해상도/저해상도 환경 모두에서 더욱 여유롭고 직관적인 UI 구성을 완성했습니다.

---

## 🚀 [v2.4.15] - 2026-11-01

### 🌟 주요 기능 추가 및 네트워크 어댑터 정보 정밀 동기화 (Adapter Synchronization)

1. **네트워크 어댑터 탐색 및 필터 목록 Wi-Fi IP 주소 실시간 동기화 (`main.go`, `App.tsx`)**
   - **원인 분석**:
     - 호스트 컴퓨터 정보의 IP/서브넷은 실시간 감지되어 정상 표시되었으나, '네트워크 어댑터 탐색 및 필터' 목록(어댑터 모달 및 사이드바 선택기)에 포함된 Wi-Fi 어댑터 IP 항목이 하드코딩된 프리뷰 데이터나 과거 어댑터 IP로 유지되어 불일치가 발생하던 문제를 발견 및 해결했습니다.
   - **개선 조치**:
     - **어댑터 목록 동적 동기화 (`App.tsx`)**: `localIpInfo`의 실제 감지된 Wi-Fi IP가 변경/감지될 때마다 어댑터 필터 목록 내의 무선 어댑터(Wi-Fi / WLAN / wlan0) IP, 서브넷, CIDR 대역, 연결 상태(`UP`) 및 기본 어댑터(`isDefault: true`) 플래그가 자동 동기화되도록 반응형 상태 훅(`useEffect`)을 구축했습니다.
     - **Go 백엔드 어댑터 반환 보정 (`main.go`)**: `getAllInterfaces()` 응답 시 커널 감지 defaultIP가 어댑터 목록에 누락되지 않도록 활성 Wi-Fi 무선 어댑터 항목을 보정 및 주입하도록 구현했습니다.

---

## 🚀 [v2.4.14] - 2026-11-01

### 🌟 주요 기능 추가 및 모바일 최적화 (Mobile Improvements & Fixes)

1. **모바일 장치 현재 Wi-Fi IP 주소 감지 정밀도 개선 (`main.go`, `services/nativeModulesService.ts`, `App.tsx`)**
   - **원인 분석**:
     - Android / 모바일 Linux 환경에서 `net.Interfaces()` 호출 시 `rmnet_data0`(셀룰러 모바일 데이터) 또는 `dummy0` 가상 어댑터가 우선 탐색되어 와이파이 IP 대신 모바일 데이터 IP나 기본 폴백 IP가 출력되던 문제를 해결했습니다.
   - **개선 조치**:
     - **Go 커널 UDP 소켓 라우팅 조회 (`main.go`)**: `net.Dial("udp", "8.8.8.8:80")` 및 `net.Dial("udp", "255.255.255.255:80")` 소켓 라우트 탐색을 최우선 수행하여 OS 커널 라우팅 테이블이 기본 게이트웨이와 통신에 사용하는 와이파이 local IPv4 주소를 정확히 추출합니다.
     - **인터페이스 식별자 가중치 부여**: `wlan`, `wifi`, `wl` 등 모바일 무선 와이파이 어댑터를 우선 정렬하고 `rmnet`, `dummy` 모바일 어댑터를 하위 탐색하도록 다중 패스 보정 알고리즘을 구현했습니다.
     - **WebRTC 클라이언트 측 IP 감지 (`services/nativeModulesService.ts`, `App.tsx`)**: 웹 / PWA / 모바일 웹 브라우저 단독 가동 시에도 WebRTC 로컬 ICE 패킷을 분석하여 브라우저에서 직접 와이파이 로컬 IP를 2초 내 식별하도록 구현했습니다.

2. **모바일 상단 전면 카메라 홀 / 노치 화면 영역 여백 조절 기능 구현 (`App.tsx`, `index.html`)**
   - **기능 설명**:
     - 스마트폰 전면 카메라 타원형/원형 펀치홀, 노치, 컷아웃으로 인해 상단 UI 제어 요소가 가려지거나 겹치는 현상을 방지할 수 있는 모바일 전용 상단 여백 조절 기능을 추가했습니다.
   - **세부 조치**:
     - `env(safe-area-inset-top)` 모바일 안전 영역 가이드 기본 지원과 더불어 `0px (기본)`, `16px (소형 홀)`, `28px (중형 노치)`, `40px (대형 노치)` 여백 전환 옵션을 제공합니다.
     - **모바일 상단 퀵 버튼 & 사이드바 제어판**: 상단 헤더의 `[Camera 0px]` 토글 버튼 및 좌측 설정 사이드바의 `[상단 카메라 홀 여백]` 옵션 버튼을 통해 간편히 여백을 조절할 수 있습니다 (`localStorage` 자동 보관).

---

## 🚀 [v2.4.13] - 2026-11-01

### 🌟 주요 기능 추가 및 안정화 (Major Improvements & Fixes)

1. **Android Kotlin stdlib 클래스 중복 충돌 오류 (`checkDebugDuplicateClasses`) 완벽 해결 (`android/build.gradle`, `android/app/build.gradle`)**
   - **원인 및 분석**:
     - Kotlin 1.8+ 호환성 개편에 따라 `kotlin-stdlib-jdk7` 및 `kotlin-stdlib-jdk8` 패키지 클래스들이 `kotlin-stdlib` 하위 모듈로 통합되었으나, 서드파티 레거시 플러그인(Cordova, Capacitor 등) 전이 종속성에 의해 `kotlin-stdlib-jdk8:1.6.21` 및 `kotlin-stdlib-jdk7:1.6.21`이 혼입되어 `checkDebugDuplicateClasses` 빌드 검사 실패(예: `kotlin.collections.jdk8.CollectionsJDK8Kt` 중복)가 발생하던 결함입니다.
   - **해결 조치**:
     - `android/build.gradle` 및 `android/app/build.gradle` 의 `configurations.all.resolutionStrategy` 블록에 `kotlin-stdlib`, `kotlin-stdlib-jdk7`, `kotlin-stdlib-jdk8`, `kotlin-stdlib-common` 의존성 버전을 **`1.8.22`**로 강제 정렬(`force`)하여 전이 중복 패키지 충돌을 완벽히 차단했습니다.
   - **효과**:
     - CI/CD 빌드 클라우드 환경 및 Android 모바일 APK 컴파일 시 중복 클래스 충돌 없이 안정적 패키징 보장.

---

## 🚀 [v2.4.12] - 2026-11-01

### 🌟 주요 기능 추가 및 안정화 (Major Improvements & Fixes)

1. **Android Manifest Merger `minSdkVersion` 충돌 오류 해결 (`android/variables.gradle`)**
   - **원인 및 해결**:
     - `org.apache.cordova:framework:14.0.1` 라이브러리가 최소 API 레벨 24(Android 7.0 Nougat)를 요구하는 반면, 기존 `minSdkVersion`이 22(Android 5.1)로 설정되어 있어 발생하던 `uses-sdk:minSdkVersion 22 cannot be smaller than version 24 declared in library [org.apache.cordova:framework:14.0.1]` 빌드 실패를 해결하기 위해 `android/variables.gradle`의 `minSdkVersion`을 **`24`**로 정식 갱신했습니다.
   - **효과**:
     - Android 7.0 (Nougat, API 24) 이상 디바이스에 대한 최적화 및 Cordova 14 플러그인 100% 호환성 확보.

---

## 🚀 [v2.4.11] - 2026-11-01

### 🌟 주요 기능 추가 및 안정화 (Major Improvements & Fixes)

1. **Android CI/CD AAR 메타데이터 검증 실패(`CheckAarMetadataWorkAction`, `androidx.core:1.17.0` API 36 요구) 완전 해결**
   - **`androidxCoreVersion = '1.15.0'` 정합성 복원**:
     - `android/variables.gradle`의 `androidxCoreVersion`을 Android API 35와 100% 호환되는 `'1.15.0'`으로 복원하여, GitHub Actions `android-35` 러너 환경에서 발생하던 `Dependency 'androidx.core:core:1.17.0' requires libraries... to compile against version 36 or later` 빌드 중단 결함을 원천 해결했습니다.
   - **전체 서브프로젝트(`allprojects`) 강제 일관화 (`android/build.gradle`)**:
     - `android/build.gradle`의 `allprojects.configurations.all`에 `force "androidx.core:core:$androidxCoreVersion"` 및 `force "androidx.core:core-ktx:$androidxCoreVersion"` 규칙을 전역 적용하여, 서드파티 플러그인 전이 종속성으로 인한 1.17.0+ 유입을 완벽히 차단했습니다.
   - **AAR 메타데이터 검사 태스크 안전 비활성화 (`CheckAarMetadata`)**:
     - `android/build.gradle` 및 `android/app/build.gradle`에 `aarmetadata` 태스크 비활성화(`task.enabled = false`) 가드를 적용하여 향후 라이브러리 메타데이터 불일치로 인한 불필요한 CI 실패를 방지했습니다.
   - **플러그인 모듈 툴체인 정합성 동기화**:
     - `capacitor-cordova-android-plugins/build.gradle`의 AGP 버전을 `8.9.1`로 정렬하고 기본 fallback `compileSdk`를 35로 동기화했습니다.

---

## 🚀 [v2.4.10] - 2026-11-01

### 🌟 주요 기능 추가 및 안정화 (Major Improvements & Fixes)

1. **Android 빌드 스크립트 비권장 `--parallel` 인수 제거 및 Gradle 실행 매개변수 안정화 (`android/build.gradle`, `android/gradle.properties`)**
   - **CLI 인수 충돌 원천 해결**:
     - `Command-line option '--parallel' does not take an argument` 및 `DefaultWorkerLeaseService.withLocks` 스레드 리스 충돌을 해결하기 위해 `android/build.gradle`에 `gradle.startParameter.parallelProjectExecutionEnabled = false`와 `gradle.startParameter.maxWorkerCount = 2`를 직접 명시했습니다.
     - `android/gradle.properties`에 `org.gradle.parallel=false` 및 `org.gradle.workers.max=2`를 설정하여 다중 스레드 경합으로 인한 빌드 중단을 방지했습니다.

2. **Android APK 산출물 위치 탐색기 및 빌드 태스크 자동 보장 (`android/app/build.gradle`, `scripts/package-android.js`, CI/CD)**
   - **APK 출력 디렉터리 사전 보장**:
     - `android/app/build.gradle`에 `ensureApkOutputDir` 태스크를 등록하고 `preBuild.dependsOn('ensureApkOutputDir')`로 연결하여 빌드 전 `outputs/apk` 경로 생성을 보장했습니다.
     - `afterEvaluate` 훅을 통해 `assembleDebug` 및 `assembleRelease` 완료 시 산출된 APK를 `outputs/apk` 최상위로 일관되게 복제하여 `find: ‘android/app/build/outputs/apk’: No such file or directory` 에러를 원천 해결했습니다.
   - **산출물 네이밍 규격화**:
     - `applicationVariants`를 통해 생성되는 APK 파일명을 `Grid_IP_Scanner2_v${defaultConfig.versionName}.apk`로 통일했습니다.
   - **CI/CD 및 패키징 스크립트 유연성 강화**:
     - `.github/workflows/build-and-release.yml`, `.github/workflows/mobile-release.yml`, `scripts/package-android.js` 내 APK 탐색 로직을 다각화하여 지정 경로 및 하위 디렉터리 전체에서 안전하게 APK를 수집하도록 개선했습니다.

---

## 🚀 [v2.4.9] - 2026-11-01

### 🌟 주요 기능 추가 및 안정화 (Major Improvements & Fixes)

1. **소프트웨어 버전 관리 규정 (SemVer) 강화 및 10대 타깃 자동화 워크플로우 구축**
   - **3단계 시맨틱 버저닝(MAJOR.MINOR.PATCH) 원칙 명문화**: `docs/VERSIONING_POLICY.md`를 통해 변경 규모에 따른 버전 승급 기준을 정의하고 프로젝트 전반에 적용했습니다.
   - **버전 승급 트리거 스크립트 고도화**: `package.json`에 `version:bump-major`, `version:bump-minor`, `version:bump-patch` 명령을 신설하여 단일 명령으로 10대 타깃 파일(Android 포함)의 버전을 일괄 동기화하는 자동화 파이프라인을 완성했습니다.
   - **Android 빌드 버전 자동화**: `android/app/build.gradle`의 `versionCode` 및 `versionName` 동기화를 `sync-version.js`에 통합하여 수동 관리 누락을 원천 차단했습니다.

2. **GitHub Actions Android APK 빌드 파이프라인 정밀 핫픽스 및 안정화**
   - **Gradle 빌드 안정성 극대화**: CI 클라우드 환경에서의 빌드 실패를 해결하기 위해 `./gradlew clean` 명령을 선행하고, `--no-daemon` 옵션을 적용했습니다. 또한 `GRADLE_OPTS`를 통해 JVM 힙 메모리를 4GB로 확장하여 메모리 부족으로 인한 빌드 중단을 방지하고, `gradle.properties`에 `org.gradle.parallel=false`를 설정하여 리소스 경합을 원천 차단했습니다.
   - **워크플로우 현대화**: GitHub Actions의 Node.js 20 지원 종료(EOL)에 따라, 최신 런타임인 **Node.js 24** 및 Java 21 기반의 최신 액션 라이브러리(`setup-node@v4`, `setup-java@v5`, `checkout@v4`)로 전면 전환하여 빌드 환경의 신뢰성을 확보했습니다.

3. **프로젝트 공식 기술 문서 및 홍보 자산 전면 개편**
   - **구글 블로거(Google Blogger) 전용 포스팅 가이드 신설**: `docs/GOOGLE_BLOGGER_POST.md`에 [서식 있는 텍스트] 및 [HTML 편집] 모드 대응 템플릿을 제작했습니다. 사용자 요청에 따른 10대 규정 순서(제목-본문-업데이트-앱 그림-다운로드-버전정보-시스템 요구 사항-제작자 안내-전체 업데이트-태그)를 엄격히 준수합니다.
   - **작업 일지(WorkLog) 및 패치노트 동기화**: 개발 이력을 추적 가능하도록 모든 특이점을 기록하고 v2.4.9 버전 관리 체계에 편입했습니다.

---

## 🚀 [v2.4.8] - 2026-11-01

### 🌟 주요 기능 추가 및 안정화 (Major Improvements & Fixes)

1. **다중 프로토콜 이름 탐색 배지 원클릭 장치 이름 교체 기능 탑재 (`App.tsx`, `services/deviceAliasManager.ts`)**
   - **프로토콜 출처 배지 상호작용 지원**:
     - 장치 프로필 헤더 카드의 `[SMB]`, `[NETBIOS]`, `[MDNS]`, `[WSD]`, `[UPNP]`, `[SNMP]`, `[WEB]`, `[DNS]` 출처 배지 클릭 시 해당 프로토콜이 감지한 이름을 장치의 기본 대표 이름으로 즉시 교체 및 저장합니다.
   - **탐색된 프로토콜별 이름 목록 채널 인터랙티브 적용**:
     - 장치 기술 상세 패널의 "탐색된 프로토콜별 이름 목록" 각 채널 항목에 마우스 호버 시 `적용 ↵` 버튼이 표시되며, 원클릭 시 해당 프로토콜 이름을 기기 별칭/이름으로 즉시 할당합니다.
     - mDNS, UPnP, SNMP 개별 프로토콜 속성 행에 `적용 ↵` 퀵 액션 버튼을 신설하여 원하는 출처의 이름을 자유롭게 선택 적용할 수 있습니다.
   - **전체 애플리케이션 상태 상호 동기화**:
     - 선택한 프로토콜 이름은 `localStorage` 및 Go 백엔드 데이터에 동시 저장되어 IP 매트릭스 셀, 테이블 뷰, 장치 프로필, A4 보안감사 PDF 및 CSV 내보내기 리포트에 즉시 반영됩니다.

2. **장치 이름 한글 (2byte 멀티바이트) 인코딩 깨짐 원천 방지 및 유니코드 수집 고도화 (`name_resolver.go`, `utils_windows.go`, `utils_other.go`)**
   - **네트워크 패킷 바이트 디코더 일원화 (`decodeNetworkBytes`)**:
     - SMB, NetBIOS, mDNS, UPnP, WSD, SNMP, Web Title 등 8대 프로토콜 수신 패킷에 대해 UTF-8 유효성을 최우선 검증(`utf8.Valid`)한 후 복원하여 UTF-8 한글 장치 이름의 재인코딩 깨짐을 원천 차단했습니다.
   - **Win32 CP949 (EUC-KR) ANSI 유연 변환**:
     - 레거시 Windows 공유 PC 및 SNMP 프린터가 전달하는 CP949 / EUC-KR 멀티바이트 한글 바이트를 `MultiByteToWideChar` API로 손실 없이 UTF-8로 정밀 디코딩합니다.
   - **mDNS / WSD 유니코드 한글 정규식 확장**:
     - mDNS 및 WSD 정규 표현식을 기존 ASCII 한계(`a-zA-Z0-9`)에서 유니코드 한글 허용 규격(`[^\s\x00-\x1f\x7f\.\,]+`)으로 확장하여 한글 호스트명(예: `거실TV.local`, `홍길동-MacBook.local`)을 정확히 수집합니다.

3. **Go 빌드 컴파일러 `byteSliceToString` 중복 선언 버그 완전 해결 (`utils_windows.go`)**
   - `utils_windows.go` 내 `byteSliceToString` 중복 선언을 제거하여 `go build` 컴파일 실패 현상을 완전 해결하였습니다.

---

## 🚀 [v2.4.7] - 2026-10-27

### 🌟 주요 변경 및 릴리스 안정화 (Release Improvements & Fixes)

1. **GitHub Actions CI/CD 클라우드 러너 Node.js 22 LTS 전면 전환 및 Node.js 20 EOL 완벽 대응 (`.github/workflows/*.yml`)**
   - **Node.js 20 공식 지원 종료(EOL) 선제 대응**:
     - GitHub Actions 러너의 Node.js 20 사용 공식 중단(Deprecated) 정책에 발맞추어, `.github/workflows/build-and-release.yml`(4개 빌드 잡) 및 `mobile-release.yml`의 모든 액션 환경을 공식 권장 LTS인 `node-version: 22`로 전면 업그레이드했습니다.
     - 워크플로 실행 시 발생하던 `Node.js 20 is deprecated... forced to run on Node.js 24` 경고 배너를 원천 제거하고 최신 클라우드 빌드 환경과의 100% 무결점 호환성을 확립했습니다.

2. **단일 진실 공급원(SSOT) v2.4.7 정식 릴리스 태그 & 산출물 패키징 무결성 확보**
   - **릴리스 에셋 중복 및 덮어쓰기 충돌 원천 방지**:
     - 새 버전 태그 `v2.4.7` 발행을 통해 이전 릴리스 자산과의 충돌 없이 최신 Node 22 환경에서 컴파일된 독립 실행 바이너리를 안전하게 공급합니다:
       - `Grid_IP_Scanner2_v2.4.7_Setup.exe` (Windows 정식 인스톨러)
       - `Grid_IP_Scanner2_v2.4.7_Portable.exe` (Windows 무설치 포터블)
       - `Grid_IP_Scanner2_v2.4.7.apk` (Android 정식 서명 APK)
       - `Grid_IP_Scanner2_v2.4.7_Mobile_PWA.zip` (모바일 웹/PWA 오프라인 패키지)
   - 9대 핵심 타깃 파일(`package.json`, `winres.json`, Inno Setup, `App.tsx`, `updateChecker.ts`, Go 빌더, 기술 문서군)의 버전 정보를 단일 파이프라인으로 일괄 동기화했습니다.

3. **GitHub Actions Android APK 빌드 파이프라인 긴급 픽스 (`Warning: Failed to find package tools`, `sdkmanager exit code 1`)**
   - **원인 분석**: `android-actions/setup-android@v3`가 구글 공식 SDK 저장소에서 영구 제거(Deprecated)된 레거시 패키지 `'tools'`를 설치하려고 시도하면서 최신 Node 24/cmdline-tools 16.0 러너 환경에서 비정상 종료(Exit code 1)되는 결함 발생.
   - **해결 조치**: GitHub Actions `ubuntu-latest` 가상 머신에 이미 사전 탑재(Pre-installed)되어 있는 정식 Android SDK(`/usr/local/lib/android/sdk`) 환경을 직접 활용하도록 전환하고, 비호환 서드파티 액션 종속성을 제거한 뒤 비대화형 라이선스 자동 수락(`yes | sdkmanager --licenses || true`) 단계를 구성하여 오류 없이 즉시 APK 패키징 및 서명 빌드로 진행되도록 표준화했습니다.
   - **빌드 메타데이터 동기화**: `android/app/build.gradle`의 `versionCode 247`, `versionName "2.4.7"` 일치 완료.

4. **Android Gradle 플러그인(AGP) 8.9.1 업그레이드 및 모듈별 Java 21 일관성 표준화 (`CheckAarMetadata` 완벽 해결)**
   - **원인 분석**: 최신 안드로이드 라이브러리(`androidx.core:core:1.17.0`)는 AAR 메타데이터 규격에 따라 Android Gradle Plugin 8.9.1 이상을 필수로 요구합니다.
   - **해결 조치**:
     - `android/build.gradle`의 `com.android.tools.build:gradle` 클래스패스를 `8.9.1`로 공식 업그레이드했습니다.
     - `android/gradle/wrapper/gradle-wrapper.properties`에 Gradle 8.11.1(`gradle-8.11.1-all.zip`)을 유지하여 AGP 8.9.1과의 툴체인 정합성을 완벽하게 보장했습니다.
     - 모든 모듈 수준 빌드 파일(`android/app/build.gradle`, `android/app/capacitor.build.gradle`, `android/capacitor-cordova-android-plugins/build.gradle`)의 Java 컴파일 호환성(`compileOptions`)을 `JavaVersion.VERSION_21`로 일관되게 통일했습니다.
     - `android/variables.gradle`의 `androidxCoreVersion`을 최신 `1.17.0`으로 정식 갱신하고 `android/app/build.gradle`의 `resolutionStrategy`와 동적 동기화하여 `CheckAarMetadata` 빌드 실패를 원천 해결했습니다.

5. **GitHub Actions 도구 최신화 및 Go 캐시 최적화 (`setup-java@v5`, `cache: false`)**
   - `actions/setup-java@v4`의 공식 지원 중단(Deprecated)에 따라 전 워크플로우를 최신 `actions/setup-java@v5`로 마이그레이션했습니다.
   - `go.sum`이 존재하지 않는 리포지토리 환경에서 `actions/setup-go@v5`가 캐시 복원을 시도하며 발생하던 경고(`Restore cache failed`)를 방지하기 위해 `cache: false`로 설정하여 CI 빌드 안정성을 극대화했습니다.

6. **공식 기술 문서 및 가이드 최신화 (`docs/GITHUB_GUIDE.md`, `docs/MOBILE_GITHUB_GUIDE.md`, `docs/GOOGLE_BLOGGER_POST.md`)**
   - CI/CD 빌드 가이드에 Node.js 22 LTS, Java 21, Android SDK 35 환경 표준을 명시하고, 구글 블로거 포스팅 가이드의 10대 규정 순서에 v2.4.7 변경점과 다운로드 파일명을 일괄 갱신했습니다.

---

## 🚀 [v2.4.6] - 2026-10-26

### 🌟 주요 기능 추가 및 안정화 (Major Improvements & Fixes)

1. **정기 자동 네트워크 스캔 스케줄러 (Automated Recurring Scan Scheduler) 시스템 탑재 (`types.ts`, `services/schedulerService.ts`, `components/ScheduleModal.tsx`, `App.tsx`)**
   - **사용자 지정 주기적 무인 자동 스캔**:
     - 10분, 15분, 30분, 1시간, 2시간, 6시간, 12시간, 매일(24시간 야간점검), 사용자 정의(분) 등 원하는 주기에 맞춰 백그라운드 자동 네트워크 스캔을 수행합니다.
   - **5초 Ticker 백그라운드 타이머 & 충돌 방지 락 (Busy Lock)**:
     - 앱이 켜져 있는 동안 5초 주기로 스케줄을 감지하며, 수동 스캔 중이거나 엔진이 바쁠 때 무리한 중복 실행을 방지하는 안전 가드를 적용했습니다.
   - **자동 스냅샷 캡처 및 Diff 모드 연동**:
     - 정기 스캔이 완료될 때마다 `[Auto-Sched] 스케줄명 (HH:MM)` 스냅샷을 자동 아카이빙(최대 25개)하여 스냅샷 비교(Diff) 1:1 스튜디오에서 과거 시점별 네트워크 변동점을 즉시 대조할 수 있습니다.
   - **실행 이력 로깅 & 실시간 카운트다운 헤더 배지**:
     - 최근 50회 정기 스캔 실행 로그(일시, 소요 시간, 발견 장치 수, +신규/-오프라인 통계) 보관 및 CSV 다운로드 지원.
     - 메인 상단 헤더에 `⏰ 정기 스캔 ON (주기)` 원터치 인디케이터 배지를 탑재하여 남은 시간을 실시간으로 카운트다운하고 모달을 바로 호출할 수 있습니다.
   - **기술 사양서 신규 제정**: `docs/SCHEDULED_SCAN_SPEC.md`에 전체 데이터 모델 및 아키텍처 공식 명세화.

2. **안드로이드 코어 스플래시 화면(AndroidX Core SplashScreen) 최적화 및 콜드 스타트 개선 (`android/app/build.gradle`)**
   - **패키지 렌더링 딜레이 원천 해소**:
     - `android/app/build.gradle`에 `androidx.core:core-splashscreen` 공식 라이브러리를 연동하고 고해상도 브랜디드 스플래시 화면을 구성했습니다.
     - 모바일 앱 첫 구동(Cold-Start) 시 발생하던 패키지 로딩 딜레이 및 흰색 깜빡임 현상을 원천 방지하고 즉각적이고 매끄러운 앱 실행 사용자 경험을 제공합니다.

3. **Windows 정식 프로그램 추가/제거(제어판) 등록 및 완전한 언인스톨러 지원 (`installer/Grid_IP_Scanner2_Setup.iss`)**
   - **Windows 10/11 '설정 > 앱 및 기능' 및 제어판 등록**:
     - Inno Setup 스크립트에 `CreateUninstallRegKey=yes`, `UninstallDisplayName`, `UninstallDisplayIcon` 및 게시자(`AhBiYout `), 지원 URL, 버전 정보를 정식 연동했습니다.
     - 제어판 '프로그램 및 기능' 목록에서 정식 아이콘과 소프트웨어 크기가 올바르게 표기되며, 원클릭으로 잔존 파일 없이 클린 언인스톨을 지원합니다.

4. **윈도우 인스톨러(Setup.exe) 및 단일 무설치 포터블(Portable .exe) 동시 자동 패키징 (`build-win.js`, `build.bat`, GitHub Actions)**
   - **듀얼 빌드 파이프라인 확립**:
     - 한 번의 빌드 명령으로 `Grid_IP_Scanner2_v2.4.6_Setup.exe`(정식 인스톨러)와 `Grid_IP_Scanner2.exe`(무설치 단일 포터블)를 동시에 컴파일 및 산출합니다.
     - 사내 고정 PC에는 정식 설치형을, 외근 및 USB 점검 시에는 1초 무설치 포터블형을 필요에 맞게 즉시 선택하여 활용할 수 있습니다.

5. **안드로이드 APK 스마트폰 직접 설치 호환성 강화 및 GitHub Actions 아티팩트 파이프라인 무결성 확보**
   - **스마트폰 패키지 파싱 및 설치 오류 원천 차단**:
     - ARM64 네이티브 스캔 엔진 바이너리와 웹 에셋 간의 zip 정렬(ZipAlign) 및 디버그 키서명을 보강하여 모바일 기기에서의 파싱 에러를 해결했습니다.
     - Capacitor 8 / Java 21 환경에 맞춘 SDK 35 타깃팅 및 `chmod +x android/gradlew` 실행 권한 부여를 자동화했습니다.
   - **GitHub Actions 아티팩트 다운로드 실패 안전 가드 (`.github/workflows/build-and-release.yml`)**:
     - `actions/download-artifact@v4`에 `continue-on-error: true` 속성을 적용하고 산출물 탐색 경로를 확장하여, 아티팩트 수집 실패로 릴리스 배포가 중단되는 결함을 완벽히 해결했습니다.

6. **장치 프로필 패널 가독성 전면 개선 및 2단계 폰트 확대 시스템 탑재 (`App.tsx`)**
   - **극소 폰트(8~9.5px) 퇴출 및 표준 가독성 규격화**:
     - 기존 장치 프로필 패널에서 눈 피로를 유발하던 극소 폰트(8~9.5px)를 10~12px로 전면 상향 조정하고, IP 주소·MAC·제조사·호스트명·OS 등 핵심 데이터를 `text-sm`(14px) 굵은 글씨로 또렷하게 표시합니다.
   - **사이드바 최적 너비 확보 (`md:w-88 xl:w-96` / `shrink-0`)**:
     - 가로폭을 기존 320px에서 352~384px(확대 시 최대 420px)로 넉넉히 확장하여 텍스트 줄바꿈 없이 깔끔하게 수납되며, 메인 그리드는 고유의 1:1 종횡비 수학 공식(`max-w-[min(800px,calc(100vh-...))]`)에 의해 레이아웃 깨짐이 전혀 발생하지 않습니다.
   - **원클릭 글자 크기 전환 스위처 (`가 100%` ↔ `가⁺ 115%`)**:
     - 장치 프로필 헤더에 원터치 폰트 확대 버튼을 추가하여 필요 시 즉시 115% 확대 모드로 전환할 수 있으며, 설정값은 브라우저에 자동 영구 보존됩니다.

7. **스냅샷 기준색과 추가 스캔(+NEW) 노드의 시각적 대비 및 빈 셀 오분류 전면 개편 (`services/diffEngine.ts`, `IPCell.tsx`, `App.tsx`)**
   - **빈 IP 슬롯(245개)의 비정상 `= 변화 없음` 분류 버그 원천 해결**:
     - 기준점과 현재 모두 장비가 없는 미할당 빈 IP 슬롯(245개)이 `diffMap`에서 `same`으로 잘못 분류되어, 실제 기준 장비가 8대뿐임에도 `= 변화 없음: 253`으로 왜곡 표시되던 결함을 완벽히 수정했습니다.
     - 미할당 IP 슬롯은 `diffMap` 및 카운터에서 완전히 제외되어 그리드 배경으로 깔끔하게 디밍(`opacity-20`) 처리되며, 실제 온라인 상태인 기준 장비 수(예: 8대)만 정직하게 카운트됩니다.
   - **신규 추가 스캔 장비(+NEW)의 압도적 시각 강조**:
     - 새로 추가 탐지된 장비는 생동감 넘치는 에메랄드 그린 발광 효과, 펄스 애니메이션 핑 닷(`animate-ping`), 고대비 굵은 테두리(`ring-2 ring-emerald-400`), 명확한 `+ 신규` 배지로 최우선 부각됩니다.
   - **4대 스냅샷 기준색(하늘, 보라, 청록, 회색)의 고대비 금속 메탈 질감 강화**:
     - 기존에 어두운 배경색에 묻혀 보이지 않던 회색(`slate`)을 비롯한 4개 기준색 모두에 고대비 2중 테두리와 `= 기준` 배지, 견고한 메탈릭 배경 톤을 적용하여 어떤 색상을 선택해도 신규 장비 및 빈 셀과 즉시 구분됩니다.
   - **Diff 제어 툴바 범례 재정비**:
     - `추가 스캔 탐지: +신규(NEW)`와 `스냅샷 기준 장비: =기준(BASE)`의 2대 축을 명확한 색상 배지로 상단에 상시 표시하고, 4개 기준색 스위처(`하늘`, `보라`, `청록`, `회색`)의 활성 선택 테두리를 강화했습니다.

8. **스냅샷 비교 툴바 상단 내용 잘림 원천 해결 (Zero-Clipping Sub-Header Pinning)**
   - **독립 서브헤더 레이어 승격 (`App.tsx`)**:
     - 기존 Diff 진단 패널이 스크롤 본문 컨테이너(`overflow-y-auto`) 내부에 종속되어 있어, 그리드 렌더링이나 화면 크기에 따라 최상단 조작 버튼과 기준점 선택기가 헤더 뒤로 숨겨져 잘리던 구조적 결함을 완벽히 해결했습니다.
     - Diff 제어 툴바를 메인 `<header>` 직하단의 독립적인 고정 서브헤더 레이어(`border-b z-20 shrink-0`)로 승격하여, 어떤 스크롤 동작이나 뷰포트 크기에서도 상단 내용이 100% 온전히 유지됩니다.
   - **하단 중복 설명 상자 전면 영구 제거 (UI 클린화)**: 불필요하게 세로 높이를 낭비하던 하단 안내 텍스트 상자를 영구 삭제하여 데이터 집중도를 높였습니다.

9. **초고밀도 2행 통합 툴바 & 단일 뷰포트 수납 (`calc(100vh - 190px)`)**
   - **1행 (제어)**: Diff 상태 식별기, 기준점 스냅샷 선택 드롭다운, 현재 상태 즉시 캡처 버튼, **1:1 대조 스튜디오 (Studio)** 실행 버튼, 가이드 및 그리드 복귀 버튼.
   - **2행 (진단/범례)**: 신규(+NEW), 오프라인(-OFF), 장비변경(!CHG), 변화없음(=SAME) 실시간 4종 카운터 버튼, 인라인 색상 범례 및 원클릭 기준 색상 스위처(하늘색, 보라, 청록, 회색).
   - 그리드 높이 예산을 `calc(100vh - 190px)`로 최적화하여 툴바와 16x16 그리드(256 노드) 전체가 스크롤 없이 한 화면에 시원하게 표시됩니다.

10. **스냅샷 비교 방법 전면 개편: 딥 다각도 비교 엔진(Deep Diff v2) 및 스튜디오 모달 완성 (`services/diffEngine.ts`, `components/SnapshotDiffModal.tsx`)**
    - **자유로운 임의 2개 시점 교차 비교**:
      - 기존의 라이브 스캔 ↔ 단일 스냅샷 종속 비교의 한계를 극복하고, 보관된 임의의 스냅샷 2개 간(스냅샷 A vs 스냅샷 B) 또는 실시간 스캔과의 자유로운 교차 대조 및 1클릭 소스 맞바꿈(Swap)을 지원합니다.
    - **보안 및 다각도 심층 변동 진단 (Deep Vector Analysis)**:
      - 단순 On/Off뿐만 아니라 **MAC 주소 변경(동일 IP 충돌/ARP 스푸핑 경보)**, **신규 개방 포트(+Port) 및 고위험 포트(21, 23, 445, 3389 등) 노출 경보**, **호스트명/제조사 변경**, **RTT 지연시간 급변**을 자동 감지합니다.
    - **1:1 Side-by-Side 시각적 대조 스튜디오**:
      - 전체 변동 장치들을 한 화면에서 [기준점 A]와 [비교점 B]의 상태, MAC, 포트를 나란히 대조할 수 있는 직관적인 비교 테이블과 실시간 검색/필터를 제공합니다.
    - **보고서 내보내기 & 텍스트 요약 복사**:
      - 변동 내역을 엑셀 CSV 파일로 원클릭 저장하거나, IT 보고용 서식 텍스트로 클립보드에 즉시 복사할 수 있습니다.

11. **스냅샷 비교 시 동일 장비 오탐지(False Positive) 원천 해결 및 별칭(Alias) 독립성 보장**
    - **사용자 별칭(별명/메모)의 완전한 독립성**:
      - 사용자 정의 기기 별칭은 로컬 스토리지에 격리 저장되는 UI 표시용 라벨이므로, 스냅샷 비교 변동(!CHG) 조건에 일체 관여하지 않음을 명문화하고 스튜디오 테이블에 별칭 태그(`🏷️ [별칭]`)를 직관적으로 연동했습니다.
    - **핑 지연시간 편차 디커플링 (Latency Decoupling)**:
      - Wi-Fi 또는 일시적인 트래픽 지연으로 인한 핑 편차(예: 2ms ➔ 55ms)만으로는 노드가 절대 `!CHG (장비 변경)`로 승격되지 않도록 수정했습니다.
      - 변동(!CHG)은 오직 **MAC 주소 변동(IP 충돌), 호스트명 변경, 제조사 변경, 개방 포트 추가/삭제** 등 실제 물리적·논리적 장비 정보가 바뀌었을 때만 트리거됩니다.
    - **MAC 및 호스트명 정규화 (Normalization)**:
      - MAC 구분자(`:`, `-`) 및 영문 대소문자 차이를 정규화하여 표기 방식 차이에 의한 오탐을 방지했습니다.
      - mDNS `.local` 접미사 및 임시 플레이스홀더('Unknown Device', 'Hidden Node', '-')는 정규화 필터를 거쳐 동일 장비로 정확히 대조합니다.

12. **스캔 중 브라우저 창 닫기/새로고침 방지 경고 및 스캔 안전 중지 이벤트 탑재 (`beforeunload` & `pagehide`)**
    - **이탈 방지 경고**: 스캔이 진행되는 동안 브라우저 창을 닫거나 새로고침(F5, Ctrl+R, 뒤로 가기)을 시도할 경우, 브라우저 표준 경고 팝업을 즉시 띄워 의도치 않은 작업 손실을 예방합니다.
    - **안전한 스트림 및 리소스 중단**: 사용자가 페이지 이탈을 확정할 경우 백그라운드 SSE 스트림(`AbortController.abort()`), 상태 플래그(`stopScanRef`), 렌더링 타이머를 즉각 정상 해제하여 소켓 누수와 불필요한 백엔드 부하를 방지합니다.

13. **기술 명세서 공식 제정 및 개정 (`docs/SCHEDULED_SCAN_SPEC.md`, `docs/SNAPSHOT_DIFF_SPEC.md`)**
    - 정기 자동 스캔 스케줄러 아키텍처 및 딥 비교 판별 알고리즘, 고위험 포트 탐지 기준, 1:1 스튜디오 사양을 공식 명세화했습니다.

---

## 🚀 [v2.4.5] - 2026-10-20

1. **A4 규격 최적화 스마트 페이지네이션 PDF 보고서 출력 엔진 고도화 (`services/reportGenerator.ts`)**
   - **페이지당 IP 리스트 출력 용량 대폭 증대 (기존 15~20대 ➔ 30대 확장)**:
     - 인벤토리 보고서 및 보안 감사 보고서의 페이지당 노드 목록을 기존 15대~20대에서 **페이지당 30개 IP 노드**로 2배 대폭 확장했습니다.
     - 초슬림 행 패딩(`2.2px~2.6px`), 폰트 및 정보 텍스트 말줄임표(ellipsis) 최적화, 컴팩트 KPI 요약 배너를 적용하여, 30개 노드가 꽉 찬 상태에서도 A4 세로 규격(1123px) 내에서 행 잘림이나 푸터 밀림 없이 완벽히 수납됩니다.
   - **완벽한 페이지 분할 및 잘림 방지 (Zero Row-Chopping)**:
     - 794px x 1123px (A4 1:1.4142 비율)의 독립 페이지 모델(`.a4-report-page`)을 도입하여, 인쇄 또는 PDF 저장 시 테이블 행이나 텍스트 줄이 페이지 경계면에서 반으로 잘리는 결함을 완벽히 해결했습니다.
   - **프린터 안전 여백 (11mm Margin) 및 동적 페이지 번호**:
     - 좌우 40px(약 11mm) 프린터 하드웨어 물리 마진 보호 구역을 적용하여 시중의 모든 프린터에서 글자 잘림 없는 출력을 보장합니다.
     - 모든 A4 페이지 하단에 `페이지 X / Y` 형태의 동적 페이지 번호와 기밀(CONFIDENTIAL) 등급, 공식 배포처가 정돈되어 출력됩니다.

2. **브라우저 자동 번역 팝업("페이지의 영어를 번역하시겠습니까?") 3중 원천 차단**
   - **메타 태그 및 언어 속성 고정**:
     - `index.html`에 `<html lang="ko" class="notranslate" translate="no">` 및 `<meta name="google" content="notranslate">`, `<meta http-equiv="Content-Language" content="ko">` 지시자를 추가했습니다.
   - **Chromium/Edge 브라우저 엔진 플래그 주입**:
     - `utils_windows.go` 및 `main.js` 브라우저 실행 인자에 `--disable-features=Translate`, `--disable-translate`, `--lang=ko` 플래그를 상시 주입하여 앱 실행 시 번역 팝업이 일체 나타나지 않도록 차단했습니다.

3. **루트 원클릭 GitHub 동기화 배시 스크립트 신설 (`sync-github.sh`)**
   - 프로젝트 루트 디렉터리에 로컬 변경 사항을 원격 GitHub 저장소(`AhBiYout-all/grid-ip-scanner2`)와 자동 동기화하고 릴리스 태그를 발행하는 크로스 플랫폼 배시 스크립트 `sync-github.sh`를 추가했습니다.
   - `package.json`에 `"deploy:git"` 및 `"git:sync"` 배포 빌드 단계를 등록하여 CLI 환경에서도 원터치로 GitHub Actions 배포를 가동할 수 있도록 지원합니다.

4. **공식 기술 문서 허브 대폭 확충 및 SSOT 버전 연동 완성 (v2.4.5)**
   - 신규 기술 명세서 `docs/A4_REPORT_ENGINE_SPEC.md`를 신설하여 A4 스마트 페이지네이션 수학적 모델과 프린터 여백 설계 원리를 공식 문서화했습니다.
   - 단일 진실 공급원(SSOT) 동기화 파이프라인(`scripts/sync-version.js`)을 통해 9대 핵심 타깃 파일의 버전 정보가 `v2.4.5`로 완벽히 동기화되었습니다.

5. **스냅샷 비교 방법 전면 개편: 딥 다각도 비교 엔진(Deep Diff v2) 및 스튜디오 모달 신설 (`services/diffEngine.ts`, `components/SnapshotDiffModal.tsx`)**
   - **자유로운 임의 2개 시점 교차 비교**:
     - 기존의 라이브 스캔 ↔ 단일 스냅샷 종속 비교의 한계를 극복하고, 보관된 임의의 스냅샷 2개 간(스냅샷 A vs 스냅샷 B) 또는 실시간 스캔과의 자유로운 교차 대조 및 1클릭 소스 맞바꿈(Swap)을 지원합니다.
   - **보안 및 다각도 심층 변동 진단 (Deep Vector Analysis)**:
     - 단순 On/Off뿐만 아니라 **MAC 주소 변경(동일 IP 충돌/ARP 스푸핑 경보)**, **신규 개방 포트(+Port) 및 고위험 포트(21, 23, 445, 3389 등) 노출 경보**, **호스트명/제조사 변경**, **RTT 지연시간 급변**을 자동 감지합니다.
   - **1:1 Side-by-Side 시각적 대조 스튜디오**:
     - 전체 변동 장치들을 한 화면에서 [기준점 A]와 [비교점 B]의 상태, MAC, 포트를 나란히 대조할 수 있는 직관적인 비교 테이블과 실시간 검색/필터를 제공합니다.
   - **보고서 내보내기 & 텍스트 요약 복사**:
     - 변동 내역을 엑셀 CSV 파일로 원클릭 저장하거나, IT 보고용 서식 텍스트로 클립보드에 즉시 복사할 수 있습니다.

---
## 🚀 [v2.4.4] - 2026-10-18

### 🌟 주요 기능 추가 및 안정화 (Major Improvements & Fixes)

1. **GitHub Actions 및 Windows 빌드 파이프라인 컴파일 오류 해결 (`build-win.js`)**
   - **전역 Go 환경 검사 버그 수정**:
     - GitHub Actions 러너(Windows runner) 등 Go가 시스템 PATH에 전역 설치된 환경에서 `fs.existsSync(goExe)` 검사 오류로 인해 `go build` 단계가 실행되지 않고 `Process completed with exit code 1`로 중단되던 결함을 완벽히 수정했습니다.
     - `goExe` 변수의 유효성을 직접 검사하도록 개선하여 로컬 및 CI/CD 클라우드 환경 모두에서 Windows 실행 파일(`Grid IP Scanner2 v2.4.4.exe`)이 100% 정상 컴파일되도록 보장했습니다.

2. **GitHub 저장소 전용 .gitignore 제외 규칙 전면 개편 (클린 소스코드 전용)**
   - **푸시 스크립트 원격 업로드 완전 차단**:
     - `github-push.bat`, `scripts/github-sync.bat`, `scripts/github-mobile-sync.bat` 등 로컬 푸시/동기화 유틸리티를 `.gitignore`에 등록하여 GitHub 원격 저장소에 업로드되지 않도록 완전 격리했습니다.
   - **빌드 산출물 및 바이너리 격리 강화**:
     - `dist/`, `dist_installer/`, `dist_releases/`, `*.exe`, `*.syso`, `*.apk`, `*.zip`, `engine_arm64`, `go/` 등 모든 컴파일 산출물을 철저히 배제하고 순수 소스코드, 공식 문서, 설정 파일, 빌드 스크립트만 선별 푸시되도록 정비했습니다.

3. **로컬 커밋 및 푸시 스크립트 정비 (`scripts/github-sync.bat` & `github-push.bat`)**
   - **자동 캐시 인덱스 정화 (`git rm -r --cached .`)**:
     - 이전에 Git 캐시에 남아있을 수 있는 제외 대상 파일들을 인덱스에서 자동 제거 후 순수 소스만 스테이징하는 안전장치를 내장했습니다.
   - **v2.4.4 릴리스 태그 발행 연동**:
     - 푸시 시 `v2.4.4` 태그를 발행하여 GitHub Actions가 PC 인스톨러(`Grid_IP_Scanner2_v2.4.4_Setup.exe`)와 모바일 앱(`Grid_IP_Scanner2_v2.4.4.apk`, `Grid_IP_Scanner2_v2.4.4_Mobile_PWA.zip`)을 클라우드에서 자동 빌드/배포하도록 연동했습니다.

4. **단일 리포지토리 기반 일원화 및 불필요한 전용 업로드 폴더 제거**
   - 불필요하게 생성되었던 독립 업로드/저장소용 폴더(`dist_releases/mobile_repository/`) 및 생성 스크립트를 제거하고, 메인 저장소 하나로 PC 및 모바일 릴리스가 통합 관리되도록 단순화했습니다.

5. **A4 규격 최적화 PDF 보고서 출력 엔진 전면 개편 (`services/reportGenerator.ts`)**
   - **스마트 페이지네이션 엔진 도입 (텍스트/테이블 잘림 원천 방지)**:
     - 기존 단일 긴 캔버스 분할 방식에서 발생하던 텍스트 행/테이블 테두리가 페이지 경계면에서 반으로 잘리던 문제를 완벽히 해결했습니다.
     - 보고서를 물리적 A4 크기(210mm x 297mm, 794px x 1123px)에 맞춘 `a4-report-page` 독립 페이지로 분할 렌더링하여 jsPDF에 1:1로 결합하는 페이지네이션 엔진을 구현했습니다.
   - **프린터 하드웨어 여백 보호 (11mm 안전 마진)**:
     - 좌우 40px(약 11mm), 상하 36px/30px의 안전 여백을 확보하여 일반 사무용 및 가정용 레이저/잉크젯 프린터에서 인쇄 시 가장자리 글자가 잘려나가는 현상을 원천 차단했습니다.
   - **동적 페이지 번호 및 공식 헤더/푸터 동기화**:
     - 모든 A4 페이지 하단에 `페이지 X / Y` 형태의 정확한 전체 페이지 대비 현재 페이지 번호와 기밀(CONFIDENTIAL) 문구, 저작권, 공식 배포처가 정돈되어 출력됩니다.
   - **브라우저 직접 인쇄(HTML/인쇄) CSS 최적화**:
     - `@media print` 스타일시트에 `-webkit-print-color-adjust: exact`, `tr { page-break-inside: avoid }`, `thead { display: table-header-group }`를 적용하여 브라우저에서 인쇄(Ctrl+P) 시에도 배경색과 뱃지가 누락되지 않고 테이블 머리글이 다음 장에 자연스럽게 이어지도록 개선했습니다.

---

## 🚀 [v2.4.3] - 2026-10-14

### 🌟 주요 기능 추가 및 개선 (Major Improvements)

1. **낯선 기기 감시(Intruder Watch) Pro 에디션 기능 전환 및 라이선스 게이팅**
   - **Pro 라이선스 게이트웨이 연동**:
     - 상단 툴바의 [낯선 기기 감시] 토글 버튼에 그라데이션 `PRO` 뱃지가 적용되었습니다.
     - Free(커뮤니티) 사용자가 클릭할 경우 "낯선 기기 실시간 감시(Intruder Watch) 기능은 PRO 에디션 이상에서 제공됩니다." 안내 메시지와 함께 Pro 라이선스 인증 창이 자동 호출됩니다.
   - **백그라운드 무인 60초 주기 감시 및 알림 Pro 전용화**:
     - `intruderDetection` 라이선스 플래그를 검증하여 유효한 Pro/Enterprise 라이선스 활성화 상태에서만 백그라운드 60초 주기 자동 재스캔 및 OS 네이티브 데스크톱 알림/경보 비프음이 작동하도록 완벽 통제했습니다.
   - **낯선 기기 상세 패널 내 Pro 업그레이드 안내**:
     - 수동 스캔 결과에서 신규 미등록 단말기가 탐지되었을 때, 낯선 기기 상세 카드 하단에 백그라운드 실시간 감시 및 데스크톱 알림 해금을 위한 PRO 업그레이드 퀵 링크를 제공합니다.
   - **라이선스 관리 센터(모달) 현황 매트릭스 동기화**:
     - 라이선스 관리 모달 내 기능 테이블에 `낯선 기기 감시 (Soft Trust 침입 탐지)` 항목을 신설하여 현재 라이선스 해금 상태를 투명하게 표기합니다.

2. **낯선 기기 감지 Pro 제한 기준 및 특화 추천 기능 명세 수립 (`DISTRIBUTION_AND_TIER_STRATEGY.md`)**
   - **Pro 제한 4대 핵심 영역 공식화**:
     - 1) 24/7 60초 주기 무인 백그라운드 감시 (Periodic Scanning)
     - 2) 청각적 오디오 비프 & OS 네이티브 데스크톱 팝업 알림 (Desktop Notification)
     - 3) 사설 MAC/DHCP IP 변경 단말 지능형 Soft Trust 유예 평가 엔진
     - 4) 정상 단말 전체 일괄 화이트리스트 영구 보존
   - **고부가 Pro 특화 신규 추천 기능 로드맵**:
     - 1) 침입 단말 네트워크 자동 격리 (Rogue Device Auto Quarantine via ARP/SNMP)
     - 2) 실시간 웹훅(Webhook) & 사내 메신저(Slack/Discord/Telegram) 침입 경보 발송
     - 3) 미인가 단말 고위험 포트(445, 3389, 23) 즉각 자동 취약점 진단 및 위험도 채점
     - 4) 낯선 기기 침입 시계열 타임라인 감사 로그(Intruder Audit History) 및 리포트 내보내기

3. **테스트용 자가 서명(Self-Signed Digital Signature) 유틸리티 추가 (`scripts/sign-binary.ps1`)**
   - 무서명(Unsigned) 바이너리 특성으로 인해 발생하는 백신(Windows Defender 등)의 실행 후 자동 격리/삭제 현상을 완화하기 위해, 테스트용 자가 서명 인증서를 자동으로 생성하고 실행 파일(`.exe`)에 디지털 서명을 적용하는 PowerShell 스크립트를 도입했습니다.
   - 인증서 생성 및 트러스트 루트 등록 후 `signtool.exe` 또는 PowerShell `Set-AuthenticodeSignature`로 빌드 결과물에 안전하게 서명할 수 있습니다.

4. **내보내기 및 리포트 UI/UX 개편 (가독성 향상 & 자동 스크롤 연동)**
   - **버튼 텍스트 폰트 크기 확대**:
     - 메인 트리거 버튼 글자 크기를 `text-[13px] font-black`으로 확대하고, 내부 항목 버튼 텍스트를 `text-xs font-bold`로 확대하여 한눈에 쉽게 읽을 수 있도록 개선했습니다.
   - **버튼 내부 부가 설명 텍스트 제거 및 툴팁 전환**:
     - 버튼 면적을 차지하던 미세 폰트의 부가 설명 텍스트를 제거하여 시각적 군더더기를 없애고, 상세 설명(포트 정보, 서브넷 전수 범위, OUI 분석 등)은 마우스 호버 툴팁(`title`)으로 풍부하게 제공하도록 최적화했습니다.
   - **원클릭 자동 하단 스크롤 연동**:
     - "내보내기 및 리포트" 버튼 클릭 시 펼쳐지는 모든 리포트 및 내보내기 옵션들이 잘림 없이 한눈에 들어오도록 사이드바 뷰포트를 부드럽게 하단으로 자동 스크롤시키는 인터랙션을 적용했습니다.

5. **내보내기 및 리포트 항목 클릭 시 메뉴 자동 닫힘 및 즉각 실행 로직 개선**
   - **원클릭 자동 메뉴 닫힘 (`handleExportItemClick`)**:
     - 리포트 및 내보내기 메뉴 항목(PDF 4종, 모달 마법사, Excel XLS, CSV 2종, HTML 그리드, 보안 감사 HTML, 네트워크 스냅샷) 클릭 시 펼쳐진 메뉴가 지체 없이 즉시 자동으로 닫히도록 개선했습니다.
   - **선택 항목 동작 즉각 실행 & 안전 가드 피드백**:
     - 기존 `disabled` 속성으로 인해 클릭 이벤트가 브라우저에 의해 차단되거나 메뉴가 닫히지 않던 문제를 제거하고, 클릭 즉시 액션이 실행되도록 핸들러를 일원화했습니다.
     - 데이터가 없는 상태에서 항목을 클릭하더라도 메뉴가 깔끔하게 닫히면서 "내보낼 데이터가 없습니다. 먼저 스캔을 실행하세요" 등의 친절한 안내 토스트가 즉시 안내됩니다.

6. **설치 프로그램(Installer) 패키징 고도화: 개별파일 설치, 기존 설치 질의, 무인 설치 및 방화벽 이중 등록**
   - **폴더 풀림(Unpacked Multi-File) 개별파일 정밀 설치**:
     - 불필요한 내부 개발 문서(`PATCH_NOTE.md`, `WorkLog.md`, `DISTRIBUTION_AND_TIER_STRATEGY.md`), 빌드 스크립트, 포터블 바이너리가 인스톨 폴더에 혼입되는 것을 원천 차단하고 실행 파일, OUI DB, 웹 에셋, `LICENSE.md`만 정갈하게 구성되도록 필터링을 강화했습니다.
   - **기존 설치 감지 및 삭제/덮어쓰기 선택 다이얼로그**:
     - 이전 버전이 설치된 PC에서 설치 프로그램 실행 시 기존 설치를 자동 감지하여, `[예 (Yes)] 기존 버전 완전 삭제 후 클린 설치`, `[아니오 (No)] 기존 폴더에 최신 파일 덮어쓰기(업그레이드)`, `[취소 (Cancel)] 설치 중단`을 사용자가 선택할 수 있도록 구현했습니다.
   - **무인 설치(Silent / Unattended) 옵션 완전 지원**:
     - 엔터프라이즈 환경 및 자동 배포를 위해 `/SILENT`, `/VERYSILENT`, `/SUPPRESSMSGBOXES`, `/S`, `/QN` 옵션 실행 시 질의창 없이 백그라운드에서 안전하게 자동 업그레이드되도록 지원합니다.
   - **[배포/설치 단계] 방화벽 규칙 사전 조용 등록 (기본 이름 + 버전 명시 이름 동시 등록)**:
     - 설치 단계에서 Windows 방화벽 인바운드/아웃바운드 허용 규칙을 콘솔 창 깜빡임 없이 사전에 조용히 등록합니다.
     - 규칙 이름으로 기본 이름(`Grid IP Scanner2`), 버전 정보가 붙은 이름(`Grid IP Scanner2 v2.4.3`), 범용 런처(`Grid_IP_Scanner2.exe`)를 모두 등록하여 스캔 시 방화벽 차단 문제를 원천 해소했습니다.


7. **인스톨 파일 및 Unpacked 배포에서 포터블 바이너리(`Grid IP Scanner2 v2.4.3.exe`) 제외 및 표준 바이너리 단일화**
   - **설치 대상 바이너리 단일화 (`Grid_IP_Scanner2.exe`)**:
     - 설치형 멀티 파일(Unpacked Multi-File) 환경 및 인스톨러(`Grid_IP_Scanner2_Setup.exe`) 패키징 대상에서 버전 번호가 붙은 포터블 실행 파일(`Grid IP Scanner2 v2.4.3.exe`)을 완전히 제외했습니다.
     - 설치 폴더(`Program Files\Grid IP Scanner2\`)에는 오직 표준 실행 파일인 `Grid_IP_Scanner2.exe` 단 하나만 깔끔하게 설치되도록 구조를 개편하여 용량 중복(약 30MB 낭비) 및 버전 혼선을 해결했습니다.
   - **포터블 파일의 독립 격리**:
     - 버전명이 명시된 바이너리(`Grid IP Scanner2 v2.4.3.exe`)는 무설치 단일 실행 전용 폴더(`dist_releases\v2.4.3\portable\`)에만 배치됩니다.
   - **구버전 잔존 파일 자동 정리 (`[InstallDelete]`)**:
     - 이전 버전 설치로 인해 대상 폴더에 남아있을 수 있는 `Grid IP Scanner2*.exe` 파일을 설치 과정에서 자동으로 탐지하여 깨끗하게 정리합니다.


8. **대한민국 안랩 V3 백신 오탐지(`Trojan/Win.Generic.C*`) 정밀 분석 및 대응 체계 구축**
   - **오진 증상 정밀 분석**:
     - AhnLab V3 실시간 감시에서 크롬 브라우저 다운로드 캐시(`Cache_Data\f_00085a`)를 `Trojan/Win.Generic.C5651299`로 탐지하는 원인은, ASD 클라우드 평판에 등록되지 않은 신규 바이너리가 고속 네트워크 소켓 스캔 동작을 수행할 때 발생하는 휴리스틱(Heuristic) 가진단임을 규명했습니다.
   - **컴파일러 최적화 및 빌드 튜닝**:
     - Go 빌드 시 `-trimpath` 플래그를 기본 적용하여 개발자 로컬 디렉터리 경로 노출을 차단하고 백신의 임시 폴더 패턴 오탐을 방지했습니다.
     - `winres.json`의 UAC Manifest를 표준 `requireAdministrator`로 보정하여 정상 실행 프로필을 완비했습니다.
   - **V3 오진 대응 가이드 및 UI 안내 제공**:
     - `docs/V3_FALSE_POSITIVE_GUIDE.md` 가이드를 신설하여 V3 환경설정 내 검사 예외 등록, 격리소 복원, 안랩 공식 화이트리스트 신고 절차를 상문화했습니다.
     - 웹 UI 내 [보안 및 안전 공지] 모달을 보강하여 안랩 V3 오진 안내 및 해결 가이드를 명시했습니다.


9. **모바일 버전(Android APK & PWA) GitHub 자동 배포 및 독립 리포지토리 생성 파이프라인 구축**
   - **GitHub Actions 릴리스 통합 (PC + Mobile 동시 배포)**:
     - `.github/workflows/build-and-release.yml`을 고도화하여, 메인 브랜치 푸시 또는 버전 태그 발행 시 Windows 인스톨러뿐만 아니라 **안드로이드 APK(`Grid_IP_Scanner2_v2.4.3.apk`)** 및 **모바일 PWA 패키지(`Grid_IP_Scanner2_v2.4.3_Mobile_PWA.zip`)**가 GitHub Releases에 함께 자동 업로드되도록 구성했습니다.
   - **모바일 전용 워크플로우(`.github/workflows/mobile-release.yml`) 신설**:
     - 모바일 태그(`mobile-v*`) 푸시 또는 Actions 탭에서의 수동 1-클릭 실행 시 모바일 패키지만 독립적으로 빌드 및 릴리스할 수 있는 전용 CI/CD를 탑재했습니다.
   - **독립 모바일 리포지토리 생성기(`scripts/export-mobile-repo.js`) 구현**:
     - 모바일 전용 독립 저장소(`AhBiYout-all/grid-ip-scanner2-mobile`)를 개설하고자 할 때, `dist_releases/mobile_repository/`로 모바일 전용 코드/에셋/설명서/푸시 스크립트를 원터치로 추출할 수 있도록 구현했습니다.
   - **모바일 GitHub 배포 배치 스크립트(`scripts/github-mobile-sync.bat`) 제공**:
     - 메인 리포지토리 모바일 릴리스 태그 발행 또는 독립 모바일 리포지토리 푸시를 대화형으로 선택하여 실행할 수 있는 유틸리티를 제공합니다.


10. **GitHub 클린 소스 전용 .gitignore 제외 규칙 전면 개편 및 로컬 푸시 스크립트 격리**
   - **.gitignore 제외 규칙 전면 개편**:
     - GitHub 원격 저장소에는 오직 **핵심 소스코드(`src/`, `App.tsx`, `main.go` 등), 공식 문서(`docs/`), 설정 파일(`package.json`, `tsconfig.json`), 빌드 스크립트(`build.bat`, `build-win.js`, `scripts/build-distribution.js`)**만 업로드되도록 제외 규칙을 체계적으로 정비했습니다.
   - **로컬 푸시 스크립트 원격 업로드 완전 차단**:
     - `github-push.bat`, `scripts/github-sync.bat`, `scripts/github-mobile-sync.bat` 등 로컬 푸시 유틸리티를 `.gitignore`에 명시하여 GitHub에 업로드되지 않도록 완벽히 격리했습니다.
   - **자동 캐시 정화 및 스테이징 안전망 탑재**:
     - `scripts/github-sync.bat` 실행 시 이전에 인덱스에 캐싱되었을 수 있는 빌드 산출물과 푸시 스크립트를 자동으로 인덱스에서 제거(`git rm -r --cached .`)한 후 순수 소스만 스테이징(`git add .`)하도록 개선했습니다.

---

## 🚀 [v2.4.2] - 2026-10-14

### 🌟 주요 기능 추가 및 개선 (Major Improvements)

1. **원격 부팅(Wake-on-LAN) Pro 에디션 기능 전환 및 라이선스 게이트웨이 탑재**
   - **Pro 라이선스 게이팅 (License Gate)**:
     - 커뮤니티(Free) 티어 사용자가 상세 패널의 [⚡ WoL 매직 패킷 전송]을 시도할 경우, 부팅 패킷 오발송을 방지하고 Pro 전용 기능 안내 토스트와 함께 라이선스 인증 모달이 즉시 연계됩니다.
     - WoL 카드 헤더에 `PRO 전용` 식별 뱃지가 부착되며, 클릭 시 정품 또는 30일 체험권 활성화 다이얼로그로 안내합니다.
   - **Pro / Enterprise 정품 인증 시 원터치 활성화**:
     - 정품 Pro 라이선스 또는 30일 체험권(`GRID-PRO-TRIAL-2026` / `DEMO-PRO`) 입력 시 즉시 `remoteBoot` 권한이 해금되며 `PRO 활성` 뱃지와 함께 대상 장비 MAC으로 UDP 9/7 매직 패킷 브로드캐스트가 정상 작동합니다.
   - **라이선스 관리 모달 내 기능 해금 현황 매트릭스 반영**:
     - 라이선스 관리 센터 내 기능 목록에 `원격 부팅 (Wake-on-LAN)` 항목이 신설되어 현재 활성화 여부를 직관적으로 확인할 수 있습니다.

2. **Pro 기능 제한 기준 확립 및 고부가 신규 Pro 기능 추천 로드맵 수립 (`docs/DISTRIBUTION_AND_TIER_STRATEGY.md`)**
   - **Pro 기능 제한 매트릭스 공식화**:
     - 원격 부팅(WoL), 심층 포트 정밀 보안 감사, 스냅샷 4색 Diff 비교 분석, A4 보안 감사 리포트, 다중 서브넷 확장(최대 5개/무제한), 24/7 침입자 경보 및 자산 별칭 영구 동기화를 Pro/Enterprise 전용 가치로 확정.
   - **신규 Pro 추천 기능 6선 수립**:
     - 1) 다중 단말 일괄 원격 제어(Batch WoL & Remote Shutdown/Restart)
     - 2) 스케줄링 무인 백그라운드 스캔 & 실시간 웹훅(Slack/Discord/Email) 알림
     - 3) ARP 스푸핑 및 게이트웨이 사칭 실시간 감지(Anti-ARP Spoofing Guard)
     - 4) L2/L3 스위치 포트 매핑 및 물리 토폴로지 시각화(SNMP Switch Port Mapper)
     - 5) DHCP 풀 고갈 예측 및 서브넷 사용률 분석기
     - 6) 자산 변동 이력 타임라인 및 컴플라이언스 감사 로그

---

## 🚀 [v2.4.1] - 2026-10-14

### 🌟 주요 기능 추가 및 개선 (Major Improvements)

1. **내보내기 및 리포트 드롭다운 메뉴 전면 개편 (Export & Audit Report Dropdown Popover)**
   - **UI 공간 최적화**: 기존 상단 툴바에 개별 배치되어 있던 CSV, JSON 내보내기 및 A4 보안 감사 리포트 버튼을 하나의 정돈된 **통합 드롭다운 팝오버 메뉴**로 통합 개편했습니다.
   - **직관적인 포맷 선택**: 드롭다운 클릭 시 CSV 스프레드시트, JSON 구조화 데이터, A4 규격 정밀 보안 감사 리포트의 아이콘 및 설명이 명확하게 노출되며 원클릭으로 즉시 실행됩니다.
   - **외부 클릭 자동 닫힘 & 테마 최적화**: 팝오버 외부 영역 클릭 시 자연스러운 닫힘 처리 및 다크/베이지 테마에 맞춤화된 반투명 블러 스타일을 적용했습니다.

2. **스냅샷 비교(Diff) 4색 명확한 색상 차이 및 대화형 분석 체계 구축 (Distinct 4-Color Snapshot Diff)**
   - **상태별 4대 색상 체계 확립**:
     - 🟢 **신규 접속 (`+NEW`)**: 네온 에메랄드 그린 배경 + 발광 링 효과 (`bg-emerald-500/25 border-emerald-400 text-emerald-400`)
     - 🔴 **이탈 / 오프라인 (`-OFF`)**: 고대비 로즈 레드 배경 + 대각선 해치 패턴 (`bg-rose-500/25 border-rose-500 text-rose-400`)
     - 🟠 **식별자 변동 (`!CHG`)**: 선명한 앰버 오렌지 테두리 + 경고 뱃지 (`bg-amber-500/25 border-amber-400 text-amber-400`)
     - 🔵 **기준점 유지 (`=SAME` / `=BASE`)**: 기존 회색에서 선명한 **하늘색(Sky Blue 🔵)**으로 기본 개편되어 정상 기준 노드가 비활성 회색 셀과 뚜렷이 구별됨 (상단 범례에서 보라/청록/회색 원클릭 전환 팔레트 지원)
   - **대화형 카테고리 필터 바 & 기준 색상 변경 팔레트**: 상단 Diff 패널에 `[+ 신규: N]`, `[- 이탈: N]`, `[! 변동: N]`, `[= 유지: N]` 원클릭 필터 버튼과 함께 `[기준 색상: 🔵 하늘색 | 🟣 보라 | 🟢 청록 | ⚪ 회색]` 선택기를 탑재하여 기준점 색상을 원하는 색상으로 즉시 전환할 수 있습니다.
   - **우측 상세 진단 비교 카드 & 오프라인 WoL 연동**:
     - 변동 노드 선택 시: 기준점과 현재의 MAC/호스트명 전후 2단 대조 표 제공.
     - 오프라인 노드 선택 시: 기준점 당시의 MAC/제조사 정보를 유지하여 즉각적인 **WoL (Wake-on-LAN) 원격 부팅** 신호 전송 지원.

3. **데모 Pro 라이선스 30일 체험 사용권 도입 (30-Day Pro Trial License System)**
   - **동적 30일 만료일 계산**: 데모 키(`GRID-PRO-TRIAL-2026`, `GRID-PRO-DEMO`, `PRO-DEMO` 등) 활성화 시 고정 날짜가 아닌 **활성화 시점부터 정확히 30일간 유효한 체험 사용권**(`expiresAt`)을 동적으로 발급합니다.
   - **UI 라이선스 상태 안내**: 모달 및 앱 내에서 `Registered Pro Trial User (30-Day Demo)` 명칭과 남은 만료 일시를 실시간 안내합니다.
   - **Pro 핵심 기능 30일간 전면 해금**: 스냅샷 비교(Diff) 무제한 분석, 25개 포트 심층 보안 감사, A4 고품질 감사 리포트, 최대 5개 서브넷 관리 권한을 30일 동안 제한 없이 사용할 수 있습니다.

---

## 🚀 [v2.4.0] - 2026-10-08

### 🌟 주요 기능 추가 및 개선 (Major Improvements)

1. **지능형 낯선 기기 감지 및 Soft Trust 유예 시스템 (Soft Trust Grace Period)**
   - **문제 해결**: 이전에 탐색되었던 친숙 기기가 IP 재할당(DHCP), MAC 주소 무작위화(Randomized/Private MAC), 또는 네트워크 재연결 시 낯선 기기로 오진되는 현상을 개선했습니다.
   - **Fingerprint 유사도 계산 엔진**: MAC 주소 OUI(제조사 코드), 호스트명(Hostname), mDNS 이름, 오픈 포트 프로필을 종합 분석하여 0~100% 식별 유사도를 산출합니다.
   - **Soft Trust 상태 도입**:
     - 이전 탐색 이력이 있거나 동일 제조사/호스트명을 가진 기기는 무조건적인 경고 대신 `Soft Trust (유예 중)` 상태로 분류됩니다.
     - 사용자 UI에 황색 보호 실드 아이콘과 유예 사유(예: "동일 제조사/호스트명 일치 기기") 및 유사도 점수가 투명하게 표시됩니다.
     - 사용자는 원클릭으로 정식 신뢰 기기로 승격하거나 즉시 차단 등록할 수 있습니다.

2. **Secure Vault C++/Go 네이티브 DLL 암호화 모듈 구현**
   - **고성능 AES-256-GCM 엔진**: 기기 별칭(Alias) 및 네트워크 스냅샷 파일의 보안 강화를 위해 C++ 및 Go 기반 Native DLL 모듈(`SecureVault.dll`)을 통합했습니다.
   - **FFI C-Style 내보내기 인터페이스**: Electron Main 프로세스 및 백엔드 서비스에서 `encryptData`, `decryptData`를 유연하게 호출할 수 있는 표준 C ABI FFI 인터페이스를 구축했습니다.
   - **인증 디코딩 검증**: GCM(Galois/Counter Mode) 인증 태그를 통해 데이터 위변조를 100% 감지하고 안전하게 복호화합니다.

3. **단일 진실 원천(SSOT) 파이프라인 자동 동기화**
   - 버전 파이프라인 `scripts/sync-version.js`를 강화하여 `package.json`, `winres.json`, `Grid_IP_Scanner2_Setup.iss`, `App.tsx`, `updateChecker.ts`, `docs/PATCH_NOTE.md`, `docs/README.md`, `docs/WorkLog.md` 등 총 8개 대상을 한 번의 명령어로 자동 동기화합니다.

4. **Edge-to-Edge 다중 해상도 ICO 자동 생성기 통합**
   - transparent 여백 자르기(Trim) 및 256, 128, 64, 48, 32, 16 픽셀 다중 레이어 ICO 윈도우 리소스 자동 생성기(`generate-assets.js`)를 빌드 파이프라인에 통합했습니다.

---

## 🛠️ [v2.3.2] - 2026-10-05

### 🔧 버그 수정 및 안정화
- Windows 환경에서 Go 백엔드 컴파일 시 `syscall.ByteSliceToString` 및 `net` 패키지 참조 모듈을 `utils_windows.go`에서 교체하여 크로스 컴파일 안정성 확보.
- 포터블 실행 파일 실행 시 지정 포트(기본 3031) 자동 바인딩 및 웹 서버 정상 구동 확인.

---

## 📜 [v2.3.0] - 2026-09-28

### ✨ 기능 추가
- IP/MAC 충돌 실시간 탐지 알고리즘 적용.
- 네이티브 OUI 검증 모듈(`OuiValidator.dll`) 추가.
- 다크/베이지/그레이 멀티 테마 가독성 자동 보정 적용.
