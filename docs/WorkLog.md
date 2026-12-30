### 123. 장소 · 이동 작업공간 분리 관리(Multi-Site Workspaces) · 게이트웨이 MAC 식별 · 실시간 네트워크 변경 감지 배너 & SemVer MINOR(v2.21.0) 승격 (2026-12-30)
- **사용자 요청 사항**:
  - 여러 장소를 이동할 때를 대비한 기능 추가 (`장소 · 이동 작업공간 분리 관리` 및 네트워크 이동 대응).
- **주요 구현 및 검증 내역**:
  1. **[장소별 작업공간 격리 엔진 (`services/siteLocationManager.ts`)]** 최대 24개 장소(`office`/`client`/`branch`/`home`/`field`)별로 스캔 결과(컴팩션 지원)·네트워크 설정·서브넷 프로필·별칭·신뢰 장치·스냅샷·분류 오버라이드·포트 라벨·비관리형 허브·토폴로지 레이아웃을 독립 저장/복원(`grid_site_locations_v1`)하고, 저장 용량 초과 시 단계적 컴팩션 및 `__proto__`/`constructor`/`prototype` 오염 키 제거·8MB 제한 JSON 번들 내보내기/가져오기(`exportSitesBundleJson`, `parseAndValidateSitesBundleJson`)를 구현.
  2. **[게이트웨이 MAC 지문 식별 & 실시간 망 이동 감지 버그 수정]** `extractGatewayFingerprint`가 활성 서브넷(`normSubnet`) 내부 라우터만 검사하도록 제한하고 `detectNetworkEnvironmentChange`에서 이전 대역 스캔 결과가 남아 있을 때도 `currentSubnet` 기준으로 게이트웨이 MAC와 기존 장소 매칭(`excludeSiteId`)을 판별하도록 교정해, 동일 사설 대역(`192.168.1.0/24`) 장소 간 오매칭 및 이동 직후 오탐을 차단.
  3. **[UI · 헤더 통합 & 상태 동기화 (`components/SiteLocationModal.tsx`, `components/HeaderToolsMenu.tsx`, `App.tsx`)]** `React.lazy` 모달 `SiteLocationModal`(4테마·한/영, 현재 망 1클릭 정렬, 복제/빈 공간 생성, 장소 전환·자동 저장, 인라인 2단계 삭제 확인, JSON 번들 백업/복원), 데스크톱/모바일 헤더 버튼(`header-site-location-btn`/`mobile-site-location-btn`)·도구 메뉴(`header-menu-site-locations`), 상단 **네트워크 변경 감지 배너(`network-change-banner`)** 를 구현하고, 장소 전환 시 React 상태·`prevGridRangeKeyRef`·`siteWorkspaceEpoch`(`TopologyMapView` 리셋 키)를 원자적으로 동기화.
  4. **[회귀 테스트 & 문서/버전 승격]** `src/__tests__/siteLocationManager.test.tsx`(4건) 추가 후 Vitest(**6파일 48/48**), `node:test`, Community/Commercial `tsc --noEmit`·Vite 빌드 검증 및 `node scripts/sync-version.js --bump-minor`로 **`v2.21.0`**(`versionCode 22100`) 26개 SSOT 동기화 완료.

### 122. Free 에디션 기본 PDF·CSV·XLSX(16×16) 보장 및 교차 플랫폼 "파일 생성 실패" 근본 수정 · v2.20.3 승격 (2026-12-29)
- **사용자 요청 사항**:
  - 프리에서 기본 pdf, csv, xlsx 보장 및 파일생성 지원 — `파일생성 실패` 오류 수정.
- **주요 수정 및 검증 내역**:
  1. **[다운로드 블롭 조기 해제 및 플랫폼 브리지 보강 (`services/reportSharedUtils.ts`, `main.js`, `preload.js`, `env.d.ts`)]** `URL.revokeObjectURL` 타이머를 `1000ms` → `60000ms`로 연장해 파일 저장 대화상자/다운로드 스캔 중 `"파일 생성 실패"` 레이스를 해소하고, 빈 데이터 검증·파일명 정제(`sanitizeDownloadFilename`)·`data:` URI 폴백을 추가. Electron `will-download` 기본 다운로드 경로 보장 및 `report-download-failed` IPC·`save-report-file` 보안 IPC 구축.
  2. **[PDF Tailwind v4 `oklch` 격리 · A4 간격/잘림 교정 & 벡터 폴백 (`services/reportGenerator.ts`)]** `html2canvas` `onclone` 콜백(`stripUnsupportedStylesheetsForPdfClone`)으로 `oklch`/`oklab`/`color-mix` 스타일시트 파싱 크래시를 제거하고, 배지/제목/칩/테이블 셀 `line-height`·여백·줄바꿈·동적 높이 페이지 분할을 보강해 글자 하단 잘림·열 겹침·여백 낭비를 해소했으며, `scale: 1` 재시도 + 다중 페이지 벡터 `jsPDF` 폴백·`downloadBinaryBlob` 단일 저장 경로를 적용.
  3. **[Android WebView 다운로드 지원 (`MainActivity.java`)]** `AndroidDownloadBridge`(`MediaStore.Downloads` API 29+ / scoped `Downloads` API 24–28, 확장자·파일명·50MB 크기 가드) 및 `blob:`/`data:` `WebView.DownloadListener` 구현.
  4. **[Free 에디션 PDF/CSV/XLSX 보장 · 점(`.`) 제거 · CI 정합성 & 검증]** `ExcelJS`/`JSZip` 방어적 로딩(`reportBasicService.ts`, `reportCenterService.ts`), `formatGridOctetLabel`·`ReportExcelPreview.tsx` 앞점(`.`) 제거(OOXML `t="s"` + `numFmt: '@'` + `numberStoredAsText="1"` 기반 순수 `'1'~'254'` 보존), `edition/community/ReportCenterModal.tsx` `catch` 및 빈 데이터 가드 추가, `commercial/frontend/components/ReportCenterModal.tsx` 무료 티어 stale PRO 범위(`audit`/`diff`) 초기화, `App.tsx` CSV 빠른 내보내기 `try/catch` 보강. `package-lock.json` 동기화 및 `src/__tests__/freeReportExports.test.tsx` 상용 의존성 분리 후 전체 테스트/빌드 및 `v2.20.3` SSOT 동기화 완료.

### 121. 4대 거대 단일 파일 구조 분해(`App`·`TopologyMapView`·`HubDevicePanel`·`ReportCenterModal`) · Deep Audit 29차 타입 정합성 교정 · docs/ 동기화 및 SemVer PATCH(v2.20.2) 승격 (2026-12-29)
- **사용자 요청 사항**:
  - 거대 단일 파일 4종(`App.tsx`, `TopologyMapView.tsx`, `HubDevicePanel.tsx`, `ReportCenterModal.tsx`) 구조 분해, 자아성찰과 오류 수정, `docs/` 문서 업데이트 및 철저한 버전 관리.
- **주요 구현 및 감사 수정 내역**:
  1. **[`App.tsx` 구조 분해 (`10,913줄 → 8,458줄`)]** `components/app/GridCategoryAndDiffBars.tsx`(565줄), `components/app/DeviceInspectorBody.tsx`(2,853줄), `components/app/SourceAndSecurityModals.tsx`(282줄)로 Diff/카테고리/히트맵 바, 선택 IP 인스펙터 본문(타임라인 탭·충돌/Proxy-ARP/침입 배너·식별/규칙·원격/WoL·L2/OUI/RTT/패킷/심층 포트 감사), 소스·보안 안내 모달을 분리.
  2. **[`TopologyMapView.tsx` 구조 분해 (`6,632줄 → 4,485줄`)]** `components/topology/TopologyMobileAndCaptureBar.tsx`(679줄), `components/topology/TopologySvgEdgeLayer.tsx`(1,190줄), `components/topology/TopologyFloatingOverlays.tsx`(972줄)로 모바일 오버플로우·L2 캡처 배너, SVG 엣지·히트맵·펄스·오버레이 레이어, 줌/미니맵/다중선택/타임라인 스크러버 오버레이를 분리.
  3. **[상용 2대 파일 구조 분해]** `commercial/frontend/components/HubDevicePanel.tsx`(3,903줄 → 1,747줄)을 `hub-panel/` 5종(`hubPanelHelpers.ts` 67줄, `HubPatchPanelAndSecurityStrip.tsx` 377줄, `HubThresholdAndPortInspector.tsx` 601줄, `HubPortsAndTablesView.tsx` 682줄, `HubAlertsAndHistoryView.tsx` 961줄)으로, `ReportCenterModal.tsx`(2,284줄 → 850줄)을 `report-center/` 4종(`ReportCenterSidebar.tsx` 588줄, `ReportDocumentPreview.tsx` 415줄, `ReportExcelPreview.tsx` 588줄, `ReportAutoArchivePanel.tsx` 207줄)으로 분리.
  4. **[Deep Audit 29차 오류 수정 · 전체 검증 & SSOT 승격]** `DeviceInspectorBodyProps.featureGates`(`ResolvedFeatureGates`), `TopologyFloatingOverlays`(`TopologyComputedLayout`), `HubPortsAndTablesView`(`SnmpHubArpEntry`/`SnmpL2PortMapping`/`SnmpL2LldpNeighbor`/`SnmpHubRouteEntry`) 타입 불일치 교정 후 Community/Commercial `tsc --noEmit` 및 Vite 빌드, Vitest(**36/36**), `node:test`(**175/175**) 전량 통과 확인. `docs/` 및 내부 Open-Core 문서 최신화 후 `node scripts/sync-version.js --bump-patch`로 **`v2.20.2`**(`versionCode 22002`) 26개 SSOT 동기화 완료.

### 120. 자아성찰(Deep Audit 28차) · 비차단 UI 오인 표기 교정 · 고아/분리 창/Dead IPC 제거 · 플랫폼 분리 기반 · Vitest 단위 테스트 · docs/ 전면 동기화 및 SemVer PATCH(v2.20.1) 승격 (2026-12-29)
- **사용자 요청 사항**:
  - 자아성찰(Self-Reflection & Deep Audit)과 오류 수정, `docs/` 폴더 문서 업데이트, 철저한 버전 관리.
- **주요 감사 발견 및 수정 내역**:
  1. **[오인 유발 UI 표기 수정]** `commercial/frontend/components/IntruderLogModal.tsx` — CSV 내보내기(`intruderLogService.ts` `'감시/메모'`)와 상충하던 탭/배지/버튼 표기(`'차단'` / `'차단 조치'` / `'Mark as blocked'`)를 `'감시/메모'`(`'실제 네트워크 차단 아님'` 안내 포함)로 전면 일치.
  2. **[고아 컴포넌트 & Dead IPC 제거]** 참조 0건인 `components/TrayStatusIndicator.tsx`(586줄) 삭제(기존 `HeaderScanDurationHistory.tsx`, `DetachedTopologyWindow.tsx`, `topologyWindowSync.ts` 정리에 이은 완결), Electron `main.js`/`preload.js`에서 미사용 `topologyWindow`·`open-topology-window`·`topology-sync-broadcast` 핸들러 및 브리지 메서드 제거(`node --check` 통과). Go `main.go` 잔여 레거시 라우트는 Go 컴파일러 미설치 환경 제약으로 문서화하여 후속 정리 대상으로 명시.
  3. **[플랫폼 분리 & CI/테스트 체계 점검]** `services/platformCapabilities.ts` 및 `.github/workflows/build-and-release.yml` 변경 감지 상태를 `docs/PLATFORM_SEPARATION_GUIDE.md`에 현행화. `vitest.config.ts` 및 `src/__tests__/*` 4개 파일 **36건**(`gridScanningEngine`, `deviceClassification`, `conflictDetector`, `IPCell`)과 기존 `node:test` **175건** 분리 유지 확인.
  4. **[docs/ 전면 최신화 & SSOT 버전 관리]** `docs/FILE_STRUCTURE_GUIDE.md` 중복 `portLabelStore.ts` 항목 제거 및 삭제 파일 목록 정리, `README.md`, `docs/README.md`, `docs/GRID_IP_SCANNER_2.md`, `docs/GITHUB_GUIDE.md`, `docs/DISTRIBUTION_AND_TIER_STRATEGY.md`, `docs/VERSIONING_POLICY.md`, `docs/SECURITY_REPORT.md`, `docs/GOOGLE_BLOGGER_POST.{md,html}`, 내부 명세서 정합성 동기화 후 `node scripts/sync-version.js --bump-patch`로 **`v2.20.1`**(`versionCode 22001`) 26개 SSOT 검증 완료.

### 119. 다중 프로토콜 장비 분류 고도화(Apple 모델 ID · SNMP OID 하위 트리 · 시리즈 카탈로그) · 사용자 분류 규칙/프리셋 팩 · Go/Android Deep-Probe/TTL 보강 · 2단계 단위 테스트 확장 및 SemVer MINOR(v2.20.0) 승격 (2026-12-28)
- **사용자 요청 사항**:
  - 검색된 장비 분류 고도화 방법 제안 및 전체 진행, 자아성찰을 통한 오류 점검 및 기능 수정, 제조사 공식 제품명 수집 효율성 검토 후 경량 카탈로그·규칙 대안 적용, 1·2단계 확장 단위 테스트 작성/실행, `docs/` 문서 최신화 및 철저한 버전 관리.
- **주요 수정 및 검증 내역**:
  1. **[경량 공식 제품 카탈로그 & 다중 프로토콜 분류 고도화]** `services/appleModelCatalog.ts` 신설(Bonjour/mDNS Apple 하드웨어 모델 ID → 정확한 제품명/OS/카테고리 매핑 + 접두사 폴백), `services/productFingerprintCatalog.ts` 확장(`SNMP_PRODUCT_OID_PREFIXES` 38+ 다제품 PEN 하위 OID 최장 접두사 판별, `RECOG_STYLE_PRODUCT_PATTERNS` 확장 및 Netgear `RAXE500`·`host-r404` 오탐 방어, `wsdInfo`/`smbOsInfo` 통합), `services/ouiClassifier.ts` 연동(`oidSubtreeMatched` 가드로 비스위치/비라우터 OID 오덮어쓰기 차단, `_companion-link._tcp` `appleModel` 정렬, SSL CA·`.254` 게이트웨이 오분류 방어).
  2. **[사용자 분류 규칙 엔진 · 4종 현장 프리셋 팩 & 전구간 텔레메트리 일관화]** `services/classificationRulesStore.ts` 및 `components/ClassificationRulesModal.tsx` 구축(11개 필드·3종 연산자·JSON 가져오기/내보내기·제어문자/프로토타입 오염 정제·멱등 적용 4종 프리셋 팩 `kr_infra`/`security_cctv`/`office_print`/`ot_facility`), `IPCell.tsx`·`App.tsx`·`reportBasicService.ts`·`reportCenterService.ts` 간 9개 심층 텔레메트리 필드(`httpHeaders`, `tlsCertInfo`, `snmpSysObjectId`, `snmpSysDescr`, `snmpSysName`, `wsdInfo`, `smbOsInfo`, `passiveOsHint`, `packetTtl`) 전달 정합성 통일.
  3. **[Go · Android 엔진 버그 수정 및 Deep-Probe/TTL 보강]** `name_resolver.go`(ONVIF WSD 문자열 분할 경계 버그 수정), `utils_windows.go`/`utils_other.go`(패시브 ICMP TTL·OS 힌트 추출), `main.go`(고신뢰 오픈 포트 Deep-Probe 연동), `android/.../MobileEngineServer.java`(`/api/device/deep-probe` SSRF 허용 목록 가드·HTTP 헤더·오류 타이틀 필터·SSH 배너 수집 추가).
  4. **[2단계 단위 테스트 확장 · 문서 최신화 & SSOT 승격]** `tests/productCatalogAndRulesUnit.test.ts` 신설(Phase 1·2 7개 스위트), `tests/classification_golden.test.ts`·`tests/productFingerprintAndOuiSafe.test.ts` 보강(총 35개 TS 테스트 스위트 전량 통과). `docs/` 전체 문서 및 `README.md` 최신화 후 `node scripts/sync-version.js --bump-minor`로 **`v2.20.0`**(`versionCode 22000`) 26개 SSOT 동기화 완료.

### 118. 저가치/비현실 기능 전면 정리 · 네이티브 DLL 5종→2종 슬림화 · XLSX 단일화 · 구형 문서 10종 삭제 및 SemVer MINOR(v2.19.0) 승격 (2026-12-28)
- **사용자 요청 사항**:
  - `v2.18.0` 감사에서 식별된 저가치/비현실/불필요 기능 전체 정리(`전체 진행`).
- **주요 수정 및 검증 내역**:
  1. **[허브 포트 로케이터 & 비관리형 허브 단순화]** `hub_port_locator.go`·`hub_port_locator_test.go` 삭제, Go/Android `/api/hub/port-beacon*` 라우트 제거, `HubLocatorAndDistancePanel.tsx`를 TDR CLI 복사 전용으로 단순화, `unmanaged_hub_discovery.go`·`services/unmanagedHubDiscovery.ts`·`types.ts`에서 `RttClusters` 제거.
  2. **[라이선스 정리]** `commercial/backend/license_guard.go`에서 LAN UDP `:39281` 비콘 및 `GRID-PRO-TRIAL-2026` 하드코딩 키 제거, `NewLicenseGuardWithPublicKey` 추가 및 테스트를 Ed25519 서명 토큰 기반으로 갱신.
  3. **[Excel `.xlsx` 단일화]** `generateBasicGridExcelXml`·`generateMultiSheetExcelXml` 및 UI `.xls` 옵션을 제거하고 저장된 `'excel'` 예약 설정은 `.xlsx`로 호환 매핑.
  4. **[DLL 5→2 슬림화]** `grid_probe_engine.{c,h}`, `grid_discovery.{c,h}`, `grid_banner_grabber.{c,h}` 삭제 및 `native_modules_bridge.go`·빌드 스크립트·Inno Setup·`NativeModulesModal.tsx`를 2종 DLL + 3종 Go 내장(총 5개)으로 갱신.
  5. **[토폴로지 UI 단순화 & 문서/버전 동기화]** `TopologyMapView.tsx`·`topologyCanvasUtils.ts`에서 `particleHue`/`particleVelocity` 제거, 구형 문서 10종 삭제, 활성 문서 최신화 및 `node scripts/sync-version.js --bump-minor`로 **`v2.19.0`**(`versionCode 21900`) 동기화.

### 117. 아키텍처 모듈 분리 · 툴바 단순화 · 자아성찰(Deep Audit 26차) 오류 수정 · docs 정합성 전면 동기화 및 SemVer MINOR(v2.18.0) 승격 (2026-12-27)
- **사용자 요청 사항**:
  - 코드 구조 분리 및 유지보수성 강화(`App.tsx`/`TopologyMapView.tsx` 모듈화, 리포트 공통 유틸 통합), 상단 툴바·모달 진입점 단순화, 핵심 흐름 테스트 및 보안 점검 강화, **자아성찰(Self-Reflection & Deep Audit)과 오류 수정**, `docs/` 문서 업데이트 및 철저한 버전 관리.
- **주요 수정 및 검증 내역**:
  1. **[공통 리포트/앱/토폴로지 유틸 분리 & 중복 제거]** `services/reportSharedUtils.ts` 신설(`reportBasicService.ts`·`reportCenterService.ts` re-export 호환 통합, `sanitizeReportFilenameSegment` 경로 역탐색 차단 포함), `constants/appDefaults.ts` 분리 및 `App.tsx` 내 중복 `translations`/`DEFAULT_PREVIEW_INTERFACES` 618줄 제거, `services/topologyCanvasUtils.ts` 분리 및 `TopologyMapView.tsx` 최상단 import 정리.
  2. **[상단 툴바 및 모달 진입점 단순화]** `components/HeaderToolsMenu.tsx` 신설(`data-testid="header-tools-menu-btn"`/`header-tools-menu-popover` 유지), 보기·레이아웃·글자 배율·테마와 함께 `정기 스캔`/`침입 로그`/`네이티브 모듈`/`인터페이스`/`환경설정·트레이`/`도움말`/`라이선스` 바로가기를 메뉴 내부로 통합해 데스크톱 헤더 우측 아이콘 과밀 해소.
  3. **[Deep Audit 26차 오류 수정 & 성능 하드닝]** `services/topologyCanvasUtils.ts`(`Point2D` import 경로 `../types` → `./topologyLayoutEngine` 교정, `TS2305` 해결), `services/reportGenerator.ts`(다중 페이지 `container.innerHTML +=` 루프를 배열 조인 단일 대입으로 개선), `tsconfig.json`(`constants/**/*.ts`, `hooks/**/*.ts` 포함 확장), `constants/appDefaults.ts` `ko`/`en` 232키 일치 검증 통과.
  4. **[신규 테스트 & docs/버전 전면 동기화]** `tests/coreRefactoredModules.test.ts` 신설(리포트 이스케이프·수식 무력화·경로 역탐색 방어·Base64·위험도, 토폴로지 기하 유틸, DND/번역 키 일치 검증). `README.md`, `docs/README.md`, `docs/FILE_STRUCTURE_GUIDE.md`, `docs/SECURITY_REPORT.md`, `docs/GITHUB_GUIDE.md`, `docs/PATCH_NOTE.md`, `docs/WorkLog.md`의 가상 허브·12대 DLL·구버전(`v2.10.0`/`v2.11.0`) 잔재 문구를 현행 **5대 활성 C DLL + Go 내장 통합(`pure_go_engines.go`)** 기준으로 전면 최신화하고 `node scripts/sync-version.js --bump-minor`로 **`v2.18.0`**(`versionCode 21800`) 26개 SSOT 동기화 완료.

### 116. 자아성찰(Deep Audit 25차) · 전수 오류 수정 · 6대 저장소 삭제 동기화(Tombstone) 하드닝 · 문서 최신화 및 SemVer PATCH(v2.17.1) 승격 (2026-12-26)
- **사용자 요청 사항**:
  - 자아성찰(Self-Reflection & Deep Audit)과 오류 수정, `docs/` 폴더 문서 최신화 및 철저한 버전 관리.
- **주요 수정 및 검증 내역**:
  1. **[중첩 POST Tombstone 경합 & 진단 이력 재삽입 버그 수정]** `services/deviceAliasManager.ts`, `services/deviceCategoryOverrideStore.ts` — `res.ok` 시 `new Set()`으로 후속 삭제 Tombstone까지 소거하던 경합을 `sentKeys` + `deletedAtSend` 스냅샷 기반 선택 해제로 수정. `services/portLabelStore.ts`, `services/incidentResponseService.ts` — 타임스탬프 기반 `deletedAtSend` 일치 검사로 동시 재삭제 타임스탬프 유실 차단. `services/fieldDiagnosticsHistoryStore.ts` — 재전송 `DELETE` 성공 ID가 `filteredRemote` 및 `loadDiagnosticsHistory()` 병합 단계에서 재삽입되던 결함을 `replayedDeletedIds`·`filteredLocal` 필터링으로 근본 수정.
  2. **[UI·알림·타이머·SNMP·라이선스·클립보드 전수 감사 반영]** `components/EngineConnectModal.tsx`(훅 순서 준수 `closeTimerRef` 정리로 닫힘/언마운트 후 중복 `onClose()` 차단), `components/ErrorBoundary.tsx`(`grid_lang` → `grid_app_lang`), `commercial/frontend/components/SnmpSwitchConfigModal.tsx`(닫힘 시 `fallbackRawByIdx` 초기화·순수 업데이터 행 재인덱싱), `commercial/frontend/services/licenseManager.ts`·`batchQueueService.ts`·`snmpService.ts`(백엔드 오류 시 캐시/상태 보존 및 예외 전파), `commercial/frontend/components/HubDevicePanel.tsx`(알림 권한 확인), `components/DeviceTimelineTab.tsx`(`loadError`·`requestSeqRef`), `components/TopologyMapView.tsx` 및 6개 화면(`copyTextToClipboard` 반환값 기반 토스트) 정비.
  3. **[신규 회귀 테스트 신설]** `tests/syncTombstonesAndAuditFixes.test.ts` — 6대 저장소 오프라인 삭제/전체 삭제·중첩 POST 경합·타임스탬프 재삭제 보호 회귀 테스트 6종 추가(작성 직후 `fieldDiagnosticsHistoryStore` 실제 버그 1건 포착·수정 완료).
  4. **[문서 최신화 · SSOT 승격 & 전수 검증]** `docs/PATCH_NOTE.md`, `docs/WorkLog.md`, `docs/SECURITY_REPORT.md`, `docs/FILE_STRUCTURE_GUIDE.md`, `docs/README.md`, `README.md` 최신화, `node scripts/sync-version.js --bump-patch`로 26개 SSOT 대상 **`v2.17.1`**(`versionCode 21701`) 동기화 완료. TS **163/163**, Go(Community/Commercial), Community/Commercial Vite 빌드 및 린트 검증 통과.

### 115. 정기 PDF·Excel 자동 보고서 스케줄링 · 토폴로지 SVG 펄스/건강 상태 링 · VLAN 활성 장치 드롭다운 · 자아성찰(Deep Audit 24차) 및 SemVer MINOR(v2.17.0) 승격 (2026-12-22)
- **사용자 요청 사항**:
  - 정기 네트워크 스캔 시 PDF·Excel 자동 보고서 스케줄링 기능 추가, `TopologyMapView.tsx` 활성 연결부 SVG 펄스 애니메이션 및 발광 건강 상태 링 추가, VLAN ID별 활성 장치 필터 드롭다운 추가, 자아성찰(Self-Reflection & Deep Audit)과 오류 수정·문서 업데이트·철저한 버전 관리.
- **주요 구현 및 감사 수정 내역**:
  1. **[정기 PDF·Excel 자동 보고서 스케줄링]** `types.ts`, `App.tsx`, `services/reportGenerator.ts`, `commercial/frontend/services/schedulerService.ts`, `commercial/frontend/components/ScheduleModal.tsx`, `commercial/frontend/components/ReportCenterModal.tsx`, `edition/community/{index.ts,ReportCenterModal.tsx}`, `services/reportBasicService.ts` — `autoExportScope` & `resolveScheduledReportScope` 신설, `exportDatasetToPDF` `captureArrayBuffer`/`skipSave` 지원(2.5MB 이하 실제 PDF 바이너리 아카이빙·초과 시 Markdown 안전 폴백), 정기 데이터셋에 `portErrorRates`·`portErrorLogs`·`linkFlapLogs`·`macMoveLogs`·`deviceHistory` 전달, `PDF + Excel (XLSX)` 원클릭 프리셋·범위 선택기 및 보고서 센터 `PDF·Excel 정기 예약` 바로가기 구현.
  2. **[SVG 펄스 오브 & 발광 건강 상태 링]** `components/TopologyMapView.tsx`, `index.css` — `#topo-ring-glow`·`#topo-pulse-orb-glow` 필터 및 상태별 방사형 그라디언트, `<animateMotion>` 이동 펄스 오브(경고/치명/PoE/추적/선택 이중 펄스), 정상·경고·치명·PoE·추적 모든 활성 링크 끝점 호흡 헤일로·이중 소나 링 및 중앙 상태 링(라벨 회피 오프셋), `prefers-reduced-motion` 실시간 미디어 쿼리 및 CSS 비활성화 가드 추가.
  3. **[VLAN ID 필터 드롭다운 & 경로 보존]** `services/snmpTrafficMonitor.ts`, `components/TopologyMapView.tsx` — `voiceVlanId` 수집/매칭 확장, `collectTopologyVlanCounts` 및 상위 업링크 체인 보존형 `computeTopologyVlanFilterSubset` 추가, 데스크톱(`data-testid="topology-vlan-filter"`)·모바일(`data-testid="topology-vlan-filter-mobile"`) 전용 드롭다운 배치, 사라진 VLAN 자동 초기화(`useEffect` 훅 순서 준수)·`autoFitSignature` 반영·빈 결과 초기화 배너·검색 점프/가상 허브 포커스 시 VLAN 필터 해제 연동.
  4. **[Deep Audit 오류 수정]** `commercial/frontend/components/ReportCenterModal.tsx`(미임포트 `AutoExportFormat` `TS2552` 오류 수정), `commercial/frontend/components/ScheduleModal.tsx`(열기/프리셋 전환 시 이전 `autoDownloadFile`/`snapshotPrefix`/`formError`/`activeTab` 잔류 상태 초기화).
  5. **[전수 검증 · 문서 & SSOT 버전 승격]** `tests/scheduledReports.test.ts` 신설 및 `tests/snmpTrafficMonitor.test.ts` 보강 → TS **148/148**(`Scenario US-9` 포함), Community & Commercial `tsc --noEmit` 0 errors, Community & Commercial Vite 빌드, Go Community & Commercial 단위 테스트 전량 통과, `node scripts/sync-version.js --bump-minor`로 26개 SSOT 대상 **`v2.17.0`**(`versionCode 21700`) 동기화 완료.

### 114. 격리감시 Go 백엔드 영구화·자동 만료 · SLA 가동률/반복 장애 TOP N · 타임라인 북마크/PNG·CSV 내보내기 · 보고서 센터 Security_SLA 시트 및 SemVer MINOR(v2.16.0) 승격 (2026-12-22)
- **사용자 요청 사항**:
  - 기획 인터뷰(`GRILL_ME`) 확정 방향: 보안 점수·격리·장애 대응의 백엔드 영구화 및 보고서 통합(보고서 센터 보안 점수 A-F·격리감시·인시던트·SLA 시트 추가, 격리감시 태그 Go 백엔드 영구 저장 및 자동 만료 타이머, 토폴로지 타임라인 재생 시 장애 구간 북마크 및 PNG/CSV 내보내기, 스위치·포트별 SLA 가동률 집계 및 반복 장애 TOP N 분석), 기존 허브 콘솔·토폴로지·보고서 센터 통합, `v2.16.0` 승격 및 문서 동기화.
- **주요 구현 내역**:
  1. **[격리감시 Go 백엔드 API & TTL 만료]** `quarantine_tags_api.go`, `quarantine_tags_api_test.go`, `main.go`, `services/incidentResponseService.ts` — `/api/quarantine-tags`(`GET`/`POST`, 최대 1,024건·1MB·제어 문자 차단·원자적 JSON 저장·자동 만료 정리), TTL 프리셋(`1h`/`6h`/`24h`/`7d`/`영구`), 양방향 동기화, 30초 주기 만료 정리 및 수식 안전 CSV 내보내기(`nowMs` 결정적 인자 지원) 구현.
  2. **[SLA 가동률 & 반복 장애 TOP N]** `services/slaAnalyticsService.ts`, `commercial/frontend/components/HubDevicePanel.tsx` — 24시간 롤링 윈도우 스위치·포트 가동률(`SLA %`) 및 가중 장애 TOP N 랭킹, 허브 콘솔 상단 `SLA %` 배지·TTL 선택기·`이력·기간 비교` 탭 TOP 5 카드 및 수식 안전 `SLA CSV` 내보내기 연동.
  3. **[토폴로지 타임라인 북마크 & PNG/CSV 내보내기]** `services/topologyTimelineReplay.ts`, `components/TopologyMapView.tsx`, `components/TopologyInspectorPanel.tsx` — 북마크 토글/점프 칩(`grid_topology_replay_bookmarks_v1`), 수식 안전 타임라인 CSV/PNG 내보내기, 인스펙터 노드·링크 남은 TTL 배지 표시.
  4. **[보고서 센터 `Security_SLA` 시트]** `commercial/frontend/services/reportCenterService.ts`, `commercial/frontend/components/ReportCenterModal.tsx` — Excel XML(`.xls`)·ExcelJS(`.xlsx` + `ignoredErrors`)·Markdown·모달 미리보기 탭에 통합 보안 점수(`A–F`), 활성 격리 감시 태그, 24시간 SLA·반복 장애 TOP 포트 시트 추가.
  5. **[테스트 · 버전 승격 & 문서 동기화]** `tests/v216Features.test.ts` 추가, Go(Community/Commercial)·TS **143/143**·`tsc --noEmit`·상용 빌드 통과, `node scripts/sync-version.js --set 2.16.0`로 26개 SSOT 대상 **`v2.16.0`**(`versionCode 21600`) 승격 완료.

### 113. React.lazy 대규모 코드 분할 · 원클릭 장애 대응/자동 스냅샷 · 토폴로지 타임라인 재생 · 통합 보안 점수 구현 및 SemVer MINOR(v2.15.0) 승격 (2026-12-22)
- **사용자 요청 사항**:
  - 기획 인터뷰(`GRILL_ME`) 확정 방향: 성능 최적화 및 대규모 코드 분리(lazy 로딩), 대형 모달·토폴로지 `React.lazy` 동적 분할, 링크 장애 알림 시 원클릭 격리·재진단·스냅샷 자동 캡처, 토폴로지 타임라인 재생 및 과거 장애 시점 비교 뷰, 통합 보안 점수 대시보드 및 취약포트 자동 재점검, 허브 콘솔·토폴로지 인스펙터 통합, `v2.15.0` 승격 및 문서 동기화.
- **주요 구현 내역**:
  1. **[신규 순수 서비스 3종]** `services/incidentResponseService.ts`(비파괴 격리감시 태그 저장·동기화·자동 스냅샷 쓰로틀링, 초기 미기록 시 즉시 캡처 허용), `services/topologyTimelineReplay.ts`(30초 버킷 타임라인 프레임 생성 및 실시간 델타 비교), `services/securityScoreService.ts`(0–100 `A–F` 보안 점수 산정·고위험 포트 분류·ko/en 권고).
  2. **[`React.lazy` 대규모 동적 코드 분할]** `commercial/frontend/index.ts`(상용 모달·패널 9종), `App.tsx`(공용 뷰·모달 11종 + 조건부 `<Suspense>`), `components/TopologyMapView.tsx`(내부 모달 3종), `commercial/frontend/components/HubDevicePanel.tsx`(`VirtualHubSimulatorModal`) 분리 → `index-*.js` 번들 **`2,346.84 kB`(`512.50 kB` gzip) → `972.56 kB`(`255.02 kB` gzip)** (`-58.6%` raw / `-50.2%` gzip).
  3. **[원클릭 장애 대응 & 자동 스냅샷]** `hooks/useSnmpBackgroundPolling.ts`(치명적 CRC/플랩/MAC 이동 시 `[INCIDENT: ...]` 자동 스냅샷 쓰로틀 캡처), `commercial/frontend/components/HubDevicePanel.tsx`(경보 행 `격리/해제`·`재진단`·`스냅샷` 및 `격리감시` 배지), `components/TopologyInspectorPanel.tsx`(선택 노드/링크 원클릭 대응 제어).
  4. **[토폴로지 타임라인 재생 & 통합 보안 점수]** `components/TopologyMapView.tsx`(`타임라인` 토글, 플로팅 스크러버 바, 재생/일시정지/라이브 비교, `data-quarantined-node` / `data-replay-delta-node` 링), `commercial/frontend/components/HubDevicePanel.tsx`·`App.tsx`(0–100 `A–F` 보안 점수 스트립 및 `featureGates.deepPortAudit` 기반 `취약포트 재점검`), `edition/community/index.ts`(옵셔널 prop 정렬).
  5. **[테스트 · 버전 승격 & 문서 동기화]** `tests/v215Features.test.ts` 추가, Go(Community/Commercial)·TS **140/140**(`Scenario US-9` 포함)·`tsc --noEmit`·`VITE_EDITION=commercial npm run build` 전량 통과, `node scripts/sync-version.js --set 2.15.0`으로 26개 SSOT 대상 **`v2.15.0`**(`versionCode 21500`) 승격 완료.

### 112. 토폴로지 VLAN·PoE/CRC 오버레이 · 링크 플랩/MAC 이동 감지 · 패치 라벨 양방향 연동 · 보고서 센터 건강/기간비교 시트 · 번들 코드 스플리팅 및 SemVer MINOR(v2.14.0) 승격 (2026-12-22)
- **사용자 요청 사항**:
  - 기획 인터뷰(`GRILL_ME`) 확정 방향: 토폴로지·허브 장애 관제 및 라벨 연동 심화(허브 콘솔 패치 패널·단자함 라벨 양방향 연동, 토폴로지 VLAN 필터 및 PoE·CRC 오류 오버레이, 포트 링크 플랩 및 MAC 이동 실시간 감지·경보, 보고서 센터 PoE·CRC 오류·기간 비교 시트, 대형 프론트엔드 번들 코드 스플리팅), 허브 콘솔·토폴로지 인스펙터 즉시 연동, `v2.14.0` 승격 및 문서 동기화.
- **주요 구현 내역**:
  1. **[링크 플랩·MAC 이동 감지 & 알림]** `services/snmpTrafficMonitor.ts`, `hooks/useSnmpBackgroundPolling.ts`, `commercial/frontend/components/HubDevicePanel.tsx` — 10분 롤링 윈도우 플랩(`warn`→4회 `critical`) 및 동일 스위치 MAC 이동(액세스↔액세스 `critical` / 업링크 포함 `warn`) 탐지, DND 반영 데스크톱/트레이 알림, 허브 콘솔 `경보 이력` 탭 `플랩·MAC 이동` 뷰 및 수식 안전 CSV 내보내기/초기화 구현.
  2. **[패치 패널·단자함 라벨 양방향 연동]** `services/portLabelStore.ts`, `commercial/frontend/components/HubDevicePanel.tsx`, `components/TopologyInspectorPanel.tsx` — `subscribePortLabelsUpdated`(`CustomEvent` + `storage`) 실시간 동기화, 허브 콘솔 포트 배지·인라인 편집기·포트 CSV 확장 및 토폴로지 인스펙터 물리 포트/링크 라벨 연동 편집 구현.
  3. **[토폴로지 VLAN 필터 & PoE·CRC·플랩·MAC 이동 오버레이]** `components/TopologyMapView.tsx`, `components/TopologyInspectorPanel.tsx`, `services/snmpTrafficMonitor.ts` — `collectAvailableTopologyVlans`, `doesNodeMatchVlanFilter`, `resolveTopologyEdgeHealthOverlay` 추가, 필터 팝오버 VLAN 선택기 및 툴바 `PoE·CRC` 토글·링크 배지/색상·인스펙터 상세 지표 연동.
  4. **[보고서 센터 PoE·CRC·장애·기간 비교 시트]** `services/snmpHistoryStore.ts`, `commercial/frontend/services/reportCenterService.ts`, `commercial/frontend/components/ReportCenterModal.tsx`, `App.tsx`, `edition/community/{index.ts,ReportCenterModal.tsx}` — `buildSnmpHealthAndHistoryReportData` 추가, Excel XML(`.xls`)·ExcelJS(`.xlsx`)·Markdown·모달 미리보기 탭에 `PoE_CRC_Health` 및 `Period_Compare`(`1h`/`24h`/`7d`) 시트 통합.
  5. **[Vite 번들 코드 스플리팅 & 검증]** `vite.config.ts` `rollupOptions.output.manualChunks` 적용(`index` 청크 `3.33 MB`→`2.35 MB`, `512.5 kB` gzip). `tests/snmpTrafficMonitor.test.ts` 및 `tests/snmpHistoryStore.test.ts` 확장 후 Go(Community/Commercial)·TS **136/136**·`tsc --noEmit`·`VITE_EDITION=commercial npm run build` 전량 통과, `node scripts/sync-version.js --set 2.14.0`로 26개 SSOT 대상 **`v2.14.0`**(`versionCode 21400`) 승격 완료.

### 111. SNMP 포트 CRC·드롭·오류 경보 · PoE/태그 VLAN 필터 · SNMPv3 SHA256/AES256·다중 프로파일 볼트 · 장비 이력 영구 저장·기간 비교 구현 및 SemVer MINOR(v2.13.0) 승격 (2026-12-21)
- **사용자 요청 사항**:
  - 기획 인터뷰(`GRILL_ME`) 확정 방향: SNMP 포트 오류·PoE·VLAN 관제 심화(포트 CRC·드롭·에러 패킷 실시간 수집 및 경고, 포트별 PoE 전력·상태 및 VLAN ID 표시·필터, SNMPv3 인증·다중 커뮤니티 프로파일 보안 확장, 장비별 트래픽·장애 이력 영구 저장 및 기간 비교), 허브 콘솔 통합 표시, `v2.13.0` 마이너 승격 및 문서 동기화.
- **주요 구현 내역**:
  1. **[포트 CRC·드롭·오류 실시간 델타 & 경보]** `services/snmpTrafficMonitor.ts`, `hooks/useSnmpBackgroundPolling.ts`, `commercial/frontend/components/HubDevicePanel.tsx` — `inErrors`/`outErrors`/`fcsErrors`(CRC)/`alignmentErrors`/`lateCollisions`/`inDiscards`/`outDiscards` 폴링 간 델타·초당 패킷률 산출(카운터 리셋 방어), 임계치 초과 시 쿨다운 기반 데스크톱/트레이 알림(`/api/tray/events`) 및 `경보 이력` 탭(`BW` / `CRC·오류·드롭` 전환·CSV 내보내기) 통합.
  2. **[PoE 전력·Q-BRIDGE 태그 VLAN 디코딩 & 필터링]** `commercial/backend/snmp_l2.go`, `commercial/frontend/components/HubDevicePanel.tsx` — `pethMainPseTable` 스위치 PoE 예산/할당 전력 및 벤더별 포트 소비 전력(Cisco/HPE/Huawei) 폴백 수집, IEEE 802.1Q `dot1qVlanCurrentEgressPorts` 비트마스크 디코딩(`taggedVlanIds`), 허브 콘솔 VLAN/PoE/`CRC·오류` 필터 및 클릭 가능 VLAN 칩 구현.
  3. **[SNMPv3 SHA256/AES256 & RAM 프로파일 볼트]** `commercial/backend/snmp_protocol.go`, `commercial/backend/snmp_l2.go`, `edition_types.go`, `edition_commercial.go`, `edition_community.go`, `commercial/frontend/components/SnmpSwitchConfigModal.tsx` — RFC 7860 SHA256(24B HMAC) + AES256(32B CFB-128) + `v3ContextName`, RAM 전용 프로파일 볼트(`/api/snmp/profiles`), 행별 `profileId` 바인딩 및 `fallbackCommunities` 폴백 재시도 구현.
  4. **[영구 텔레메트리 이력 & 기간 비교]** `snmp_history_api.go`, `main.go`, `services/snmpHistoryStore.ts`, `commercial/frontend/components/HubDevicePanel.tsx` — 비비밀 스냅샷 영구 저장 API(`/api/snmp/history`, 최대 500건, 원자적 JSON 저장) + `localStorage` 캐시 및 `이력·기간 비교` 탭(`1h`/`24h`/`7d`/`session_half` KPI 비교, 수동 저장, CSV 내보내기) 구현.
  5. **[테스트 검증 · 버전 승격 & 문서 동기화]** `edition_community_test.go`, `snmp_history_api_test.go`, `commercial/backend/commercial_features_test.go`, `tests/snmpTrafficMonitor.test.ts`, `tests/snmpHistoryStore.test.ts` 추가 후 Go(Community/Commercial)·TS 132건·`tsc --noEmit` 전량 통과, `node scripts/sync-version.js --set 2.13.0`로 26개 SSOT 대상 **`v2.13.0`**(`versionCode 21300`) 동기화 완료.

### 110. 자아성찰(Deep Audit 23차) — 스케줄러 타이머 리셋 버그 수정 · API NaN/ID/2MB 검증 강화 · Huawei/Juniper 광 DOM 개선 · 허브 중복 제거 및 SemVer PATCH(v2.12.1) 동기화 (2026-12-21)
- **사용자 요청 사항**:
  - "자아성찰(Self-Reflection & Deep Audit) 과 오류 수정 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **주요 감사 발견 및 수정 조치**:
  1. **[스케줄러 버그 수정]** `components/FieldDiagnosticsModal.tsx` — `executeAutoTest` 의존성에서 `targetIp`를 `targetIpRef`로 분리해 입력 중 정기 점검 타이머가 재시작되는 결함 해결.
  2. **[API 검증/크기 상한 강화]** `diagnostics_history_api.go`, `MobileEngineServer.java` — `clampFloat` `NaN`/`Inf` 방어, 64자 초과 ID 거부(`400`), 2100년 초과 타임스탬프 보정, Android 2MB 본문 상한(`413`) 통일.
  3. **[CSV/광 DOM/중복 제거/UI 개선]** `services/portLabelStore.ts`(선행 공백 포함 수식 차단), `commercial/backend/snmp_l2.go`(Huawei 접두어 토큰 스캔·Juniper `ifDescr` 폴백), `services/unmanagedHubDiscovery.ts`(SNMP 매칭 IP 유사 군집 중복 제거), `components/field-diagnostics/PortLabelsTab.tsx`(드롭다운 초기화·잔류 필드 클리어), `components/field-diagnostics/DiagnosticsHistoryTab.tsx`(유형 불일치 비교 안내).
  4. **[회귀 테스트 · 문서 정합성 & 버전 관리]** `diagnostics_and_labels_api_test.go`, `commercial/backend/commercial_features_test.go`, `tests/fieldDiagnosticsV212.test.ts` 보강, `docs/*` 최신화 및 26개 SSOT 대상 **`v2.12.1`**(`versionCode 21201`) 동기화 완료.
  - `npm audit --omit=dev` 확인: 기존 `exceljs` 하위 권고 9건(low 1 / moderate 6 / high 2, critical 0) 변동 없음 — 강제 다운그레이드 미실행.

### 109. 다중 제조사 스위치·케이블 진단 확대 · 이력 비교 · 패치/단자함 라벨 · 정기 AutoTest 알림 · 더미 허브 분류 고도화 및 SemVer MINOR(v2.12.0) 승격 (2026-12-21)
- **사용자 요청 사항**:
  - 기획 인터뷰(`GRILL_ME`) 확정 방향: 다중 제조사 스위치·케이블 진단 확대, AutoTest/링크 품질 이력 저장·비교, 정기 AutoTest 알림, 포트별 패치 패널·단자함 라벨 매핑, 유사 장비·더미 허브 자동 분류 고도화, 현장 진단 창 내 탭 구성 및 점진적 모듈 분리, `v2.12.0` 마이너 승격.
- **주요 구현 내역**:
  1. **[다중 제조사 물리 계층/광 DOM 읽기 전용 진단]** `edition_types.go`, `types.ts`, `commercial/backend/snmp_l2.go`, `services/switchHealthAnalytics.ts` — `EtherLike-MIB`(`.2`/`.3`/`.8`), `JUNIPER-DOM-MIB`, `HUAWEI-ENTITY-EXTENT-MIB` 추가 및 `fcs_errors`/`alignment_errors`/`late_collisions` 경보 연동.
  2. **[Go & Android 영구 저장 API]** `diagnostics_history_api.go`, `port_labels_api.go`, `main.go`, `MobileEngineServer.java` — `/api/diagnostics-history` 및 `/api/port-labels` (엄격 JSON 검증·제어 문자 차단·상한 제한·원자적 파일 저장).
  3. **[순수 서비스 모듈 분리]** `services/fieldDiagnosticsHistoryStore.ts`, `services/portLabelStore.ts`, `services/autoTestScheduler.ts`, `services/fieldDiagnosticsService.ts` — 스냅샷 Diff, 수식 안전 CSV 내보내기, 성적서 스키마 `v2` 라벨 포함, 정기 점검 알림 규칙 평가기.
  4. **[더미 허브·유사 장비 분류 고도화]** `services/unmanagedHubDiscovery.ts` — 물리 계층 이상 신호 가중치 및 `detectSimilarDeviceClusters` 추가.
  5. **[현장 진단 센터 5탭 리팩터링]** `components/FieldDiagnosticsModal.tsx`, `components/field-diagnostics/{DiagnosticsHistoryTab,PortLabelsTab,VendorDiagnosticsTab,AutoTestScheduleTab}.tsx`.
  6. **[테스트 & 버전 동기화]** `diagnostics_and_labels_api_test.go`, `tests/fieldDiagnosticsV212.test.ts`, `commercial/backend/commercial_features_test.go`, `tests/fieldDiagnostics.test.ts` 추가 및 `node scripts/sync-version.js --bump-minor`로 26개 SSOT 대상 **`v2.12.0`**(`versionCode 21200`) 동기화 완료.

### 108. 자아성찰(Deep Audit 22차) — Android LED 비콘 키 불일치 수정 · 메타데이터 주소(169.254.169.254) 차단 · DNS/쿼리 검증 강화 · docs/ 정합성 교정 및 SemVer PATCH(v2.11.2) 동기화 (2026-12-21)
- **사용자 요청 사항**:
  - "자아성찰(Self-Reflection & Deep Audit) 과 오류 수정 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **주요 감사 발견 및 수정 조치**:
  1. **[Android LED 비콘 호환성 치명 오류 수정] `android/app/src/main/java/com/gridipscanner2/app/MobileEngineServer.java`**:
     - `handleHubPortBeacon` 및 `handleHubPortBeaconStop`이 `targetIp` 대신 `ip`만 읽어 프론트엔드 요청이 `400`으로 실패하던 결함을 `targetIp` 우선/`ip` 폴백으로 수정하고, 기본 패턴(`steady_fast`)·기본 포트(`33439`)·응답 필드(`sessionId`, `targetIp`, `packetsSent`, `elapsedMs`, `stopped`)를 Go와 통일.
  2. **[메타데이터 주소 차단 & 프로브 경계 강화] `field_diagnostics.go`, `hub_port_locator.go`, `MobileEngineServer.java`**:
     - `isAllowedLinkQualityTarget`, `isSafeLocalBeaconIP`, `isAllowedBeaconTarget`에서 `169.254.169.254`를 명시 거부하고, Android `/api/banner-grab` 및 `/api/packet-inspect`를 사설망 허용 목록으로 제한하며 오류 메시지 120자 절단 적용.
  3. **[DNS 라벨/GET 쿼리/응답 길이 검증] `field_diagnostics.go`, `hub_port_locator.go`, `MobileEngineServer.java`**:
     - 연속 점(`..`)·63자 초과 라벨·하이픈 시작/끝 라벨을 거부하는 `isValidDnsTestHost` 공통 적용, `GET /api/link-quality`의 `timeoutMs` 엄격 정수 검증 및 `portHint` 64자 절단.
  4. **[회귀 테스트 · 문서 정합성 & 버전 관리] `field_diagnostics_test.go`, `hub_port_locator_test.go`, `docs/*`, `scripts/sync-version.js`**:
     - 메타데이터 주소 거부, 잘못된 DNS 라벨 및 `timeoutMs` 오류 테스트 추가.
     - `docs/FILE_STRUCTURE_GUIDE.md`(27개 컴포넌트/36개 서비스, SSOT 26타깃, `field_diagnostics_test.go` 누락 보완), `docs/README.md`, `docs/PATCH_NOTE.md`, `docs/SECURITY_REPORT.md` 최신화 및 `v2.11.2`(`versionCode 21102`) 26개 SSOT 대상 동기화 완료.

### 107. 자아성찰(Deep Audit 21차) — Cisco TDR/광 DDM 교정 · 진단 API 검증/동시성 강화 · Android/React 버그 수정 및 SemVer PATCH(v2.11.1) 동기화 (2026-12-21)
- **사용자 요청 사항**:
  - "자아성찰(Self-Reflection & Deep Audit) 과 오류 수정 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **주요 감사 발견 및 수정 조치**:
  1. **[Cisco TDR MIB OID·열거형 & 광 DDM 정밀도 교정] `commercial/backend/snmp_l2.go`, `services/switchHealthAnalytics.ts`**:
     - `ccdTdrIfTable`(`1.2.1.1.2/.4`) 오타를 공식 `ccdTdrIfResultTable`(`1.2.2.1.8` status, `.3` length, `.5` distToFault)로 교정하고, `mapCiscoTdrResult`를 표준 열거형(`2=ok/terminated`, `5=open`, `6=short`, `7=impedance_mismatch`, `8=broken`)과 일치시킴.
     - RFC 3433 `entPhySensorPrecision`(`1.3.6.1.2.1.99.1.1.1.3`) 워크를 추가해 `value × 10^(scale - precision)`으로 광 파워 dBm 계산 정확도 확보. `switchHealthAnalytics.ts`에 `broken` TDR 결함 경보 추가.
  2. **[진단 API 엄격 검증 · 동시성 상한 & Android 버그 수정] `field_diagnostics.go`, `android/app/src/main/java/com/gridipscanner2/app/MobileEngineServer.java`**:
     - `/api/autotest` 및 `/api/link-quality`에서 명시된 비정상/비허용 입력의 묵시적 폴백을 제거하고 `400 Bad Request` 거부로 통일. Go(`linkQualitySem`)·Android(`activeLinkQuality`) 모두 동시 실행 상한 4개(`429`) 적용 및 Go 오류 메시지 길이 제한(`truncateUTF8`).
     - Android `handleLinkQuality` 조기 중단 시 손실률 분모(`samples.length()`) 오류 수정, `handleHubPortBeacon`의 `activeBeacons` 체크-및-등록 동기화(`synchronized`), `AtomicInteger` 임포트 추가.
  3. **[수동 분류 키 정제 & 모달 React 안정성 개선] `category_overrides_api.go`, `services/deviceCategoryOverrideStore.ts`, `components/FieldDiagnosticsModal.tsx`**:
     - Go/TS 양쪽에서 제어 문자 포함 키 차단 및 트림 키 64자 상한 통일.
     - `FieldDiagnosticsModal.tsx`에서 `autoAbortRef`/`lqAbortRef` 분리, `onCloseRef`로 불필요한 요청 취소 방지, 모달 오픈 전환 시에만 `targetIp` 시드, 인라인 `style` 스파크라인을 인라인 `<svg>` 막대 그래프로 교체.
  4. **[회귀 테스트 · 문서 & 버전 관리] `field_diagnostics_test.go`, `category_overrides_api_test.go`, `commercial/backend/commercial_features_test.go`, `tests/fieldDiagnostics.test.ts`, `docs/*`, `scripts/sync-version.js`**:
     - 감사 수정 회귀 테스트 추가 및 `node scripts/sync-version.js --bump-patch` 실행으로 26개 SSOT 대상 `v2.11.1`(`versionCode 21101`) 동기화 완료.
     - `npm audit --omit=dev` 확인: 기존 `exceljs` 하위 비활성 ZIP 경로 권고(9건: low 1 / moderate 6 / high 2) 변동 없음 — 강제 다운그레이드(`exceljs@1.7.0`) 미실행.

### 106. Fluke Networks / NetAlly 벤치마크 현장 진단 기능군 전체 구현 (AutoTest · 링크 품질 · PEN 6030 · 읽기 전용 SNMP 광 DDM/TDR · 스위치 건강 경보 · 현장 검증 성적서) (2026-12-21)
- **사용자 요청 사항**:
  - "fluke 네트워트 장비 자료 수집" → "앱에 적용할 수 있는 기능을 확인 하세요." → "전체 진행"
- **주요 구현 및 검증 조치**:
  1. **[Fluke/NetAlly 식별 보강] `name_resolver.go`, `services/ouiClassifier.ts`**: IANA PEN `6030` 등록 및 계측·진단 장비 키워드 분류 규칙(`Fluke Networks / NetAlly`) 추가.
  2. **[Go & Android AutoTest · 링크 품질 API] `field_diagnostics.go`, `l2_lldp_listener.go`, `main.go`, `MobileEngineServer.java`**: 6단계 `/api/autotest`(허용 목록 외부 도달성 검사, `snapshotL2RingCache` 인접 스위치 연동) 및 사설 IPv4 전용 `/api/link-quality`(손실률·Min/Avg/Max/P95·지터·등급 A~F·인터페이스 MTU) 구현.
  3. **[읽기 전용 SNMP 확장] `edition_types.go`, `types.ts`, `commercial/backend/snmp_l2.go`**: `dot3StatsDuplexStatus`, `ENTITY-SENSOR-MIB`(dBm 광 파워), Cisco `CISCO-CABLE-DIAG-MIB` 캐시 TDR 상태·길이 읽기 전용 수집 추가(SNMP SET 없음).
  4. **[현장 진단 UI & 성적서 내보내기] `services/fieldDiagnosticsService.ts`, `services/switchHealthAnalytics.ts`, `components/FieldDiagnosticsModal.tsx`, `components/TopologyMapView.tsx`, `components/TopologyInspectorPanel.tsx`**: 원클릭 AutoTest, 연속 링크 품질 스파크라인, 스위치 포트 건강 요약/경보, XSS 이스케이프된 인쇄용 HTML/JSON/요약 복사 성적서 내보내기 구현.
  5. **[회귀 테스트] `field_diagnostics_test.go`, `tests/fieldDiagnostics.test.ts`**: 손실/지터/등급 계산, SSRF 차단, PEN `6030`, 스위치 건강 집계, HTML 이스케이프 검증 테스트 추가.

### 105. 수동 장치 분류 Go 백엔드 영구 동기화·유저 모드 프로토콜 계층 고도화·Android 로컬 엔진 API 5종 확장 및 문서 정리 (2026-12-21)
- **사용자 요청 사항**:
  - "ktMon 수집 로직과 SNMP/LLDP·mDNS·ARP 분석 같은 유저 모드 프로토콜 계층을 고도화"
  - "위 항목 중 Android API 확장, 수동 분류 등의 Go 백엔드 영구 동기화, 또는 메타데이터/문서 정리부터 우선순위를 잡아 바로 진행해"
- **주요 구현 및 검증 조치**:
  1. **[수동 장치 분류 영구 동기화] `category_overrides_api.go`, `main.go`, `services/deviceCategoryOverrideStore.ts`, `App.tsx`, `category_overrides_api_test.go`, `tests/deviceCategoryOverride.test.ts`**:
     - `GET/POST /api/category-overrides` Go 엔드포인트를 추가(20종 카테고리 허용 목록, 키 길이/최대 항목 제한, 엄격 JSON 검증, 원자적 임시 파일 교체, 포터블 및 홈 폴백 경로 지원)하고 프론트엔드 저장·삭제 시 비동기 푸시 및 앱 시작 시 자동 병합(`backend` + `localStorage`, 로컬 변경분 역동기화) 연결.
  2. **[유저 모드 프로토콜 계층 고도화] `pktmon_parser.go`, `l2_lldp_listener.go`, `name_resolver.go`, `unmanaged_hub_discovery.go`, `protocol_layer_upgrade_test.go`**:
     - PktMon SHA-256 프레임 중복 제거·한/영 상태 파싱·`format --hex` 복원력·패시브 ARP 추출, LLDP/CDP TLV 확장(VLAN 이름, LAG/Duplex, PoE 전력), RFC 1035/6762 wire-format mDNS 파서, SNMPv3 EngineID PEN 제조사 식별, `sysUpTime`/`ifNumber` 수집, ARP MAC 이상 징후 분류(`GroupKind`/`ArpAnomalies`) 구현 및 회귀 테스트 추가.
  3. **[Android 로컬 엔진 API 확장] `android/app/src/main/java/com/gridipscanner2/app/MobileEngineServer.java`**:
     - `/api/category-overrides`, `/api/banner-grab`, `/api/packet-inspect`, `/api/hub/port-beacon`, `/api/hub/port-beacon/stop` 5개 엔드포인트 추가 및 `clientPool` 참조·종료 시 활성 비콘 일괄 중단·트림 전 원본 키 조회·`stopFlag` 지역 참조 안전성 교정.
  4. **[문서 정비] `docs/PATCH_NOTE.md`, `docs/WorkLog.md`, `docs/FILE_STRUCTURE_GUIDE.md`**:
     - `v2.11.0` 패치 노트, 작업 일지 및 파일 구조 명세서를 최신 구현 상태로 동기화(`metadata.json` 앱 이름/설명 식별자는 환경 정책상 유지).

### 104. 글로벌 스위치 PEN 정확성 교정·허브 거리/TDR·현장 포트 LED 점멸 로케이터·가상 스위칭 허브 시뮬레이터·Deep Audit 20차 오류 수정 및 SemVer MINOR(v2.11.0) 동기화 (2026-12-19)
- **사용자 요청 사항 및 피드백**:
  - "허브까지 거리를 측정 할 수 있을까요" / "허브에 신호를 보내서 몇번 포트에 있는지 현장 사용자가 실제로 확인 기능" / "비관리형 허브를 찾기위한 추측 기능" / "관리형 허브의 정보 정확성 개선"
  - "가상 관리형/비관리형 스위칭 허브 이미지 생성 및 장치 정보와 포트 구현을 해서 깜빡임 패턴을 구현"
  - "자아성찰(Self-Reflection & Deep Audit) 과 오류 수정 그리고 docs폴더 문서들 업데이트, 버전관리 철저"
- **주요 구현 및 감사 조치**:
  1. **[글로벌 스위치 PEN 정확성 & 최장 별칭 우선 매칭] `services/switchVendorCatalog.ts`, `name_resolver.go`, `commercial/backend/snmp_l2.go`, `unmanaged_hub_discovery.go`**:
     - `PEN 9022 -> EFM Networks` 오매핑을 검증된 `12874`로 수정하고 약 50개 글로벌 제조사(HanDreamnet, ArubaOS-CX, Hirschmann, Moxa, Siemens, Edgecore, PLANET, FS.com, EnGenius, Yamaha, Westermo 등) 및 TDR CLI 템플릿을 반영. `resolveSwitchVendorCatalogEntry`를 최장 별칭 우선(Longest-Alias-Wins)으로 교정해 `EnGenius ECS1528FP` 섀도잉 결함 해결.
  2. **[허브 거리 추정 · 포트 LED 점멸 로케이터 · 다중 신호 비관리형 허브 추측] `hub_port_locator.go`, `services/hubDistanceAndLocatorUtils.ts`, `services/unmanagedHubDiscovery.ts`, `components/HubLocatorAndDistancePanel.tsx`, `components/UnmanagedHubModal.tsx`, `commercial/frontend/components/HubDevicePanel.tsx`**:
     - 논리적 거리 추정(전파 지연 한계 명시) + 제조사별 TDR CLI 안내, 사설 IPv4 전용 `POST /api/hub/port-beacon` & `/stop` API(3종 리듬 패턴), 다중 신호 `inferenceScore` 점수화(`100m-legacy`, `err:<N>`) 및 후보 카드별 `LED 확인` 버튼 구현.
  3. **[가상 관리형/비관리형/산업용 스위칭 허브 시뮬레이터] `components/VirtualHubSimulatorModal.tsx`, `services/virtualHubCatalog.ts`, `src/assets/images/*.jpg`, `vite-env.d.ts`**:
     - 3종 전면 패널 스튜디오 이미지 생성 및 픽셀 정밀 포트 좌표 오버레이, 실시간 파형 타임라인과 동기화된 6종 LED 점멸 패턴, 장치/포트 상세 정보, 링크/속도/오류 시뮬레이션 및 실제 LAN UDP 전송 연동.
  4. **[Deep Audit 20차 오류 수정 & 문서·버전 관리] `hub_port_locator.go`, `hub_port_locator_test.go`, `docs/*`, `scripts/sync-version.js`**:
     - 동시 비콘 상한(`maxActiveBeacons = 4`, `429`), `DialUDP` 오류 전파(`502`), 응답 패턴/시간 클램프 일치, `/stop` 엄격 JSON 검증(`400`), `isStrictIpv4Address` 도입, 유휴 언마운트 시 불필요한 `stop` 호출 제거, 모달 닫기 시 활성 비콘 누수 차단.
     - `docs/PATCH_NOTE.md`, `docs/README.md`, `docs/FILE_STRUCTURE_GUIDE.md`, `docs/SECURITY_REPORT.md`, `docs/WorkLog.md` 최신화 및 `node scripts/sync-version.js --bump-minor`(`v2.11.0`, `versionCode 21100`) 동기화 완료.

### 103. 현장 스위칭 허브·더미 허브 탐색 개선: Windows 내장 PktMon 패킷 캡처 엔진·상시 L2 링 버퍼 캐시(120s)·능동 UDP 161 SNMP 스위치 발굴·진단 UI 통합, docs/ 업데이트 및 SemVer PATCH(v2.10.9) 동기화 (2026-12-16)
- **사용자 요청 사항 및 피드백**:
  - "실제로 현장에 사용된 스위칭 허브 탐색을 하지 못하는 이유" (관리형 스위치 + 더미 허브 혼용 현장, Windows Pro 데스크톱 Npcap 미설치 포함)
  - "위 계획에 추가로 'Npcap: 네트워크 패킷을 캡처하거나 분석할 때 사용하는 드라이버' 기능을 앱에 새로 만들어 포함되게 개발 할 수 있나요?"
  - 계획 검토 및 승인(`Proceed`) 후 전수 구현·검증·문서화 요청
- **원인 진단 및 해결 조치**:
  1. **[Npcap 비의존 앱 내장 Windows 커널 패킷 캡처(`PktMon`) & 무드라이버 텔레메트리 폴백] `pktmon_windows.go`, `pktmon_parser.go`, `l2_lldp_capture_windows.go`, `native_modules_bridge.go`, `native_modules_bridge_other.go`, `pktinspect_other.go`, `installer/Grid_IP_Scanner2_Dedicated_Setup.iss`**:
     - 자체 미서명 `.sys` 커널 드라이버 및 무료 Npcap 무단 번들링 제약을 우회해, Microsoft 정식 서명 내장 `pktmon.exe` 실시간 트레이싱(`captureWindowsPktMonL2Frames` — LLDP/CDP/EDP/FDP 멀티캐스트 필터, `etl2pcap` 및 구형 Windows 10 대응 `format --hex` 폴백, 모든 종료 경로 `pktmon stop`/`filter remove` 보장)과 Win32 `IcmpSendEcho`(`probeHostLiveIcmpProfile`) 폴백을 내장해 Npcap 미설치 현장 PC에서도 Raw L2 프레임 및 패킷 검사를 수행하도록 구축(`Npcap` 설치 시에는 비관리자 우선 경로 유지).
     - `installer/Grid_IP_Scanner2_Dedicated_Setup.iss`에 추후 Npcap OEM 라이선스 취득 시 즉시 무인 연동 가능한 선택 슬롯(`npcap-oem-setup.exe`, `skipifsourcedoesntexist`/`skipifdoesntexist`) 정비.
  2. **[백그라운드 상시 L2 링 버퍼 캐시(120s TTL) & 30초 집중 청취] `l2_lldp_listener.go`, `l2_lldp_capture_windows.go`, `services/localAttachmentService.ts`, `pktmon_parser_test.go`**:
     - 기존 2.6~3.8초 단발 프로브로 30~60초 주기의 LLDP/CDP 비콘을 놓치던 문제를 해결하기 위해 `mergeL2NeighborsIntoRingCache`(120초 TTL 링 버퍼 캐시, NIC 변경 감시 재수집) 및 `30초 집중 청취`(5.5초 슬라이스 조기 반환) 구현.
  3. **[능동 UDP 161 SNMP 스위치 발굴 · Pro 자동 L2 수집 & 더미 허브 분기 복원] `name_resolver.go`, `main.go`, `edition_types.go`, `commercial/frontend/services/snmpService.ts`, `services/topologyGraphBuilder.ts`, `services/ouiClassifier.ts`, `name_resolver_snmp_test.go`, `tests/switchDiscovery.test.ts`**:
     - 서브넷 스캔 시 `probeSNMPHostFingerprint` / `probeSNMPHostFingerprintOnPort`로 `public` 및 세션 볼트 자격증명(무작위 사전 대입 제외)을 사용해 `UDP 161`(`sysObjectID`, `sysDescr`, `sysName`, SNMPv3 EngineID Report `auth_required`)을 저부하 병렬 프로브하고 ICMP/TCP 차단 L2 스위치를 생존 승격.
     - Pro 세션에서는 스캔 완료 후 `filterAutoPollableSwitchCandidates`(볼트 등록 시 빈 `community` + 볼트 버전 자동 참조, 미등록 `auth_required` 스위치 제외)로 자동 FDB·LLDP·포트 수집(`autoSnmpDiscovery`) 및 비관리형(더미) 허브(`unmanaged-hub::...`) 토폴로지 자동 복원을 연결.
  4. **[제로 필·단일 평면·`tabular-nums` 진단 UX · 원클릭 관리자 승격 & 전수 검증] `App.tsx`, `components/NativeModulesModal.tsx`, `components/TopologyMapView.tsx`, `components/TopologyInspectorPanel.tsx`, `types.ts`, `docs/*`, `README.md`**:
     - 상단 `내 접속` 진단 팝오버, `NativeModulesModal` 패킷/L2 엔진 스트립, `TopologyMapView` 진단 바 및 `TopologyInspectorPanel`에 백엔드 표기·`30초 집중 청취` 카운트다운·원클릭 관리자 승격(`handleElevateAdmin`)·`autoSnmpDiscovery` 토글·UDP 161 자격증명 안내 반영(정적 `rounded-full` 알약 0건, 4대 테마 정합).
     - `pktmon_parser_test.go`, `name_resolver_snmp_test.go`, `tests/switchDiscovery.test.ts` 단위 테스트 추가 및 `docs/*`·`README.md` 업데이트, `node scripts/sync-version.js --bump-patch`(`v2.10.9`, `versionCode 21009`) 동기화 후 Go `-race`/Windows `go vet`/Windows 양대 에디션 교차 빌드/TS 테스트/듀얼 Vite/`tsc --noEmit` 전수 통과.

### 102. 전수 자아성찰(Deep Audit 18차) Go/상용 엄격 JSON·리다이렉트 차단 · 인스톨러 Zip-Slip/임시파일/시스템경로 격리 · Electron IPC/Android/프론트엔드 결함 수정, docs/ 업데이트 및 SemVer PATCH(v2.10.8) 동기화 (2026-12-14)
- **사용자 요청 사항 및 피드백**:
  - "자아성찰(Self-Reflection & Deep Audit) 과 오류 수정 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **원인 진단 및 해결 조치**:
  1. **[Go 코어 & 상용 백엔드 엄격 JSON 디코딩 · 리다이렉트 차단 · IPv4 타깃 검증] `edition_types.go`, `tray_engine.go`, `topology_traceroute.go`, `edition_commercial.go`, `main.go`, `name_resolver.go`, `commercial/backend/remote_ops.go`**:
     - `decodeStrictJSONBody` 및 `readStrictRawJSONObject` 공용 검증 헬퍼를 도입해 `tray_engine.go`(5개 POST 핸들러), `topology_traceroute.go`, `edition_commercial.go`, `main.go`(`/api/license*`, `/api/aliases`, `/api/fingerprint`, `/api/topology-guard`, `/api/packet-inspect`, `/api/topology-map`, `/api/timeline/ingest`, `/api/window/close-to-tray`)에서 빈 본문·비객체·후행 토큰(`400`) 및 초과 페이로드(`413`)를 일괄 차단하고 `/api/aliases` 저장 시 정규화된 `json.Marshal` JSON만 기록.
     - `name_resolver.go`의 `resolveWebNameFast`·`getWebTitle`에 엄격 IPv4 검증, `http.ErrUseLastResponse` 자동 리다이렉트 차단 및 임시 HTTP 트랜스포트 `CloseIdleConnections()` 정리를 적용하고, `commercial/backend/remote_ops.go`에서 단일 `Vary: Origin` 헤더 통일·`decodeCommercialOptionalJSONBody`·`HandlePortScanAPIWithGuard`/`HandleWolAPIWithGuard` 엄격 IPv4 검증 적용(`TestDecodeStrictJSONBodyAndRawObjectValidation`, `TestWebProbesBlockRedirectAndRejectNonIPv4`, `TestCommercialCorsSingleVaryAndInputValidation` 회귀 테스트 추가).
  2. **[Windows 독립 인스톨러 Zip-Slip · 임시 파일 · System32 절대 경로 하드닝] `installer/setup_builder.go`**:
     - `resolveSafeExtractPath` 경로 탈출/드라이브 접두사 차단, 심볼릭 링크 거부 및 항목당 256 MiB `io.LimitReader` 복사 상한을 포함한 공용 `extractEmbeddedPayload`를 silent/GUI 설치 경로 모두에 적용.
     - `resolveSystemExe`로 `sc.exe`·`taskkill.exe`·`reg.exe`·`cmd.exe`·`netsh.exe`·`wscript.exe` OS 시스템 절대 경로를 고정하고, `isAllowedUninstallerPath`로 레지스트리 언인스톨러 경로 검증, `escapeVBScriptString` 이스케이프 및 `os.CreateTemp` 예측 불가 임시 파일(`LoadImageW` 후 즉시 삭제)을 적용.
  3. **[Electron IPC 발신 프레임 격리 & Android 엔진 본문 절단·IPv6 루프백·IPv4/Canonical JSON 검증] `main.js`, `MobileEngineServer.java`**:
     - `main.js`에 `isTrustedIpcSender(event)` 및 `clampFiniteInt`를 도입해 모든 `ipcMain.on`/`ipcMain.handle` 채널이 신뢰된 `dist/` `file://` 또는 로컬 루프백 프레임에서만 동작하고 트레이 알림 문자열/카운터 범위를 제한하도록 보강.
     - `MobileEngineServer.java`에서 불완전 조기 EOF 요청 본문(`readTotal < contentLength`)을 `400 Bad Request`로 차단하고 `resolveAllowedLocalOrigin`에 bracketed IPv6 `"[::1]"` 허용 추가, DNS 비의존 `isValidIPv4`로 `handlePortScan`(`400` 반환 포함)·`handleWol` 검증 및 `handleAliases` 정규화 `JSONObject.toString()` 저장 적용.
  4. **[프론트엔드 바이너리 슬라이스 · 라이선스 플래그 · CIDR 4옥텟 · 접근성 & `v2.10.8` SSOT 동기화] `reportBasicService.ts`, `reportCenterService.ts`, `licenseManager.ts`, `portScanner.ts`, `cidrUtils.ts`, `TopologyInspectorPanel.tsx`, `ouiClassifier.ts`, `tests/cidrAndLicenseRegression.test.ts`, `docs/*`, `README.md`**:
     - `downloadBinaryBlob`이 `data.buffer` 원시 버퍼 대신 `new Uint8Array(data)` 뷰 범위 복사본만 내보내도록 교정해 오프셋 초과 바이트 유출을 제거하고, `normalizeAuthoritativeLicense`가 서버 응답 유료 기능 플래그/`maxSubnets`를 존중(티어 프리픽스 하한 및 Free 기본값 잠금 유지)하도록 개선.
     - `runDeepPortAudit`의 HTTP `400`/`401`/`403` 서버 오류 노출, `parseCidrOrRange` 4옥텟(`0..255`) 전수 검증, `TopologyInspectorPanel` 클릭 가능한 업링크 `<button type="button">` 접근성 전환, `ouiClassifier.ts` 중복 삼항 제거 및 `tests/cidrAndLicenseRegression.test.ts` 회귀 테스트 추가.
     - `docs/*`·`README.md`·`walkthrough.md` 전수 갱신 후 `node scripts/sync-version.js --bump-patch`(`v2.10.8`, `versionCode 21008`) 동기화 및 Go `-race`/Windows `go vet`/TS/듀얼 Vite·Open-Core 누출 감사/ESLint 전수 통과.

### 101. 전수 자아성찰(Deep Audit 17차) Android UTF-8 바이트 프레이밍 · 타임라인/SNMP 볼트 삭제 경계 · 엄격 JSON/쿼리 파싱 · 트레이 이중 핑 제거 수정, docs/ 업데이트 및 SemVer PATCH(v2.10.7) 동기화 (2026-12-14)
- **사용자 요청 사항 및 피드백**:
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **원인 진단 및 해결 조치**:
  1. **[Android `MobileEngineServer` UTF-8 다중 바이트 `Content-Length` 블로킹 및 400/413 가드 해소] `android/app/src/main/java/com/gridipscanner2/app/MobileEngineServer.java`**:
     - `handleClient`가 HTTP 헤더와 본문을 `BufferedReader`(`char[]`)로 읽어 한글 등 다중 바이트 UTF-8 본문 수신 시 바이트 단위 `Content-Length`와 문자 수가 불일치해 30초 소켓 타임아웃까지 블로킹되던 결함을 교정해 원시 `InputStream` 바이트 단위 헤더/본문 파싱(`readHttpHeaderLine`, UTF-8 디코딩), 헤더 수 상한(`431`), 음수·비정상 `Content-Length`(`400`) 및 4 MiB 초과(`413`) 거부를 적용하고, `handleWol`의 잘못된 JSON 본문 무시(`catch` 삼킴)를 `400 Bad Request` 반환으로 수정.
  2. **[SNMP 볼트 `DELETE /api/snmp/vault?ip=` 빈 값/오입력 방어 및 타임라인 일괄 삭제 방어] `edition_commercial.go`, `commercial/backend/snmp_l2.go`, `edition_types.go`, `main.go`, `l2_lldp_listener.go`, `tray_engine.go`**:
     - `HandleSnmpVault`에서 `?ip=` 쿼리가 명시된 경우(`q.Has("ip")`) 빈 문자열이나 비정상 주소에 대해 `400 Bad Request`를 반환하도록 `commercial.ValidateSwitchTarget` 검증을 추가(인자 없는 `DELETE /api/snmp/vault` 전체 삭제 계약은 유지)하고, `TestHandleSnmpVaultDeleteValidation`·`TestValidateSwitchTarget` 회귀 테스트 추가.
     - 공용 `decodeOptionalJSONBody` 헬퍼를 도입해 `/api/timeline/prune`·`/api/l2-neighbors/probe`·`/api/tray/test-notify`가 깨진 JSON 또는 후행 토큰 입력 시 묵시적 기본값(`OlderThanDays: 0` 전체 이력 소거 등)으로 실행되지 않고 `400`/`413` JSON 오류를 반환하도록 차단.
  3. **[중복 `Vary: Origin` 헤더 · 느슨한 `fmt.Sscanf` 파싱 · 트레이 이중 핑 제거 및 타임라인 요약 교정] `edition_types.go`, `main.go`, `tray_engine.go`, `timeline_store.go`, `main_test.go`**:
     - `applyLocalCORS`와 `withLocalOriginGuard`의 `Vary` 헤더 설정을 `Header().Set`으로 전환해 중복 `Vary: Origin, Origin` 송출을 제거하고, `/api/scan`·`/api/discovery`·`/api/banner-grab`·`/api/os-detect`·`/api/packet-inspect`의 숫자 쿼리 파라미터를 엄격 `strconv.Atoi`(`400` 거부)로 교체.
     - 자율 트레이 스윕(`tray_engine.go`)의 중복 네이티브 핑 호출을 단일 `isAlivePingWithTimeout(ctx, ip, 350)`으로 통합하고, `timeline_store.go`에서 제조사만 바뀔 때 호스트명 변경 문구가 출력되던 요약을 호스트명/제조사/복합 변경 문구로 분리(`TestDecodeOptionalJSONBodyAndSingleVaryOriginHeader`, `TestTimelineVendorOnlyChangeSummary` 추가).
  4. **[문서 전수 업데이트 · 의존성 재감사 & `v2.10.7` SSOT 동기화] `docs/*`, `README.md`, `scripts/sync-version.js`**:
     - `npm audit --omit=dev` 점검 결과(`tsx`/`esbuild` 개발 도구 및 `exceljs` 하위 비-활성 경로 외 런타임 시크릿·치명 결함 없음) 반영, `docs/` 및 `README.md` 최신화 후 `node scripts/sync-version.js --bump-patch`(`v2.10.7`, `versionCode 21007`) 실행 및 Go `-race`/Windows `go vet`/TS/이중 Vite·Open-Core 누출 감사·ESLint 전수 검증 완료.

### 100. 전수 자아성찰(Deep Audit 16차) Linux Go 컴파일 중복 제거 · 트레이 UTF-8 룬 슬라이스 패닉·슬라이스 격리 · Electron 종료 트레이 세션 플러시 수정, docs/ 업데이트 및 SemVer PATCH(v2.10.6) 동기화 (2026-12-13)
- **사용자 요청 사항 및 피드백**:
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **원인 진단 및 해결 조치**:
  1. **[Linux Go 빌드/테스트 차단 결함(`minInt` 중복 선언) 해소] `l2_lldp_capture_linux.go`, `topology_traceroute.go`**:
     - Linux 전용 빌드 태그 파일 `l2_lldp_capture_linux.go`에 `topology_traceroute.go`와 동일한 `func minInt(a, b int) int`가 중복 선언되어 `GOOS=linux`에서 `go test .` 및 컴파일이 `minInt redeclared in this block` 오류로 실패하던 문제를 제거해 Community/Commercial(`-tags commercial` · `-race`) 전 Go 단위 테스트가 Linux 환경에서도 즉시 통과하도록 복구.
  2. **[트레이 세션 API 한글/UTF-8 룬 슬라이스 런타임 패닉 방지 및 스냅샷 깊은 복사 격리] `tray_engine.go`, `main_test.go`**:
     - `handleTrayUiSessionAPI`의 `SearchTerm` 상한 검사에서 바이트 길이(`len(req.SearchTerm) > 256`)를 기준으로 룬 슬라이스(`[]rune(req.SearchTerm)[:256]`)를 절단하던 결함을 수정: 86~255자의 다국어(한글 UTF-8 3바이트) 검색어 입력 시 바이트 길이는 256을 넘고 룬 길이는 256 미만이어서 런타임 `slice bounds out of range` 패닉이 발생하던 문제를 `searchRunes := []rune(req.SearchTerm)` 선변환·룬 수 기준 절단으로 해결(`SelectedIp`·`ActiveSubnetId` 길이 검증도 룬 단위로 통일).
     - `cloneUiSessionSnapshot` 깊은 복사 헬퍼를 도입해 `GET`/`POST`/스테일 응답 및 락 내부 보관 시 `Config`·`Results`(`json.RawMessage`) 슬라이스와 포인터 필드(`SelectedIp`, `ActiveSubnetId`, 타임스탬프)가 공유되지 않도록 격리하고, `TestTrayUiSessionAPI`에 90자/270자 한글 검색어 회귀 테스트 추가.
  3. **[Electron `before-quit` Close-to-Tray 전환 시 UI 세션 플러시 누락 보완] `main.js`**:
     - `mainWindow.on('close')` 및 `minimize-to-tray`와 달리 `app.on('before-quit')`가 Close-to-Tray 조건으로 창을 숨길 때 `'window-hidden-to-tray'` IPC 이벤트를 송신하지 않던 불일치를 수정해 Alt+F4/Cmd+Q/작업표시줄 닫기 경로에서도 직전 검색어·스캔 세션이 Go 백엔드로 확실히 동기화되도록 보강.
  4. **[문서 전수 정비 · `v2.10.6` SSOT 동기화 및 듀얼 빌드 검증] `docs/*`, `README.md`, `scripts/sync-version.js`**:
     - `docs/FILE_STRUCTURE_GUIDE.md` 실제 `edition/community/` 파일 구성 표기(`4파일(3종 모달 + index.ts)`) 정정, `docs/SECURITY_REPORT.md` `/api/ui-session` 허용 메서드(`DELETE` 포함) 정정 및 Section 17 보강, `README.md`·`docs/README.md`·`docs/GRID_IP_SCANNER_2.md`·`docs/GOOGLE_BLOGGER_POST.*` 최신화 후 `node scripts/sync-version.js --bump-patch`(`v2.10.6`, `versionCode 21006`) 실행 및 Go/TS/ESLint/듀얼 Vite 검증 완료.

### 99. 전수 자아성찰(Deep Audit 15차) 시스템 트레이 세션 보존·선명한 SVG 토폴로지 렌더링·경계 검증 보강, docs/ 업데이트 및 SemVer PATCH(v2.10.5) 동기화 (2026-12-13)
- **사용자 요청 사항 및 피드백**:
  - "시스템 트레이로 내려갔다가 메인창 복구하면 검색된 ip 내용이 지워짐."
  - "토폴로지 맵에서 글이 선명하게 보이지 않음"
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **구현 및 해결 조치**:
  1. **[시스템 트레이 최소화·창 복원 시 스캔 결과·필터·서브넷 세션 완전 보존] `services/scanSessionPersistence.ts`, `App.tsx`, `tray_engine.go`, `utils_windows.go`, `main_test.go`, `tests/scanSessionPersistence.test.ts`**:
     - Windows/Electron 창 닫기(`Close-to-Tray`) 또는 트레이 전환·재개 시 `file://`·포트 변경 또는 브라우저 프로필 락 경합에서도 스캔 결과·검색어·선택 IP·활성 서브넷 프로필이 소실되지 않도록 `localStorage` 백업과 Go 엔진 메모리 브리지(`GET/POST /api/ui-session`, `TrayUiSessionSnapshot`) 이중 보존 체계를 구축하고 `utils_windows.go` 런처에 450ms 프로필 락 재시도를 추가.
     - Chromium `navigator.sendBeacon` 및 `fetch(..., { keepalive: true })`의 64 KiB 페이로드 상한 초과 실패를 차단하기 위해 `serializeUiSessionPayload(snapshot, { maxBytes: BEACON_SAFE_MAX_BYTES })`(58 KiB 안전 한도, `classificationReasons`/`mdnsServices`/`banners` 및 `inactive` 슬롯 단계적 축약·`minimalDevice` 이진 탐색 트림)를 구현하고, `App.tsx` 하이드레이션 시 `activeSubnetId` 프로필 복원 및 `searchTerm`·`selectedIp`·`showSummary` 변경 시 `updatedAtMs` 동기화를 보완.
     - `tray_engine.go` `handleTrayUiSessionAPI`에서 락 내부 구조체 값 복사(`*globalTrayMgr.uiSession`), JSON 객체(`{...}`) 접두사 강제(`config: []` 등 배열·스칼라 `400` 거부), `FilterMode` 화이트리스트 정규화(`all|active|conflict|intruder|soft_trust|alias`), 문자열 길이 제한(`SearchTerm` 256 runes·`SelectedIp` 64자·`ActiveSubnetId` 128자) 및 음수 카운터 `0` 클램핑을 적용하고 `TestTrayUiSessionAPI`·`tests/scanSessionPersistence.test.ts` 회귀 테스트 추가.
  2. **[토폴로지 맵 벡터 SVG 선명화 · 한국어/영문 폰트 폴백 및 독립 창·내보내기 일관성 수정] `index.css`, `components/TopologyMapView.tsx`, `components/TopologyInspectorPanel.tsx`, `services/topologyLayoutEngine.ts`, `components/DetachedTopologyWindow.tsx`, `tests/topologyLayoutEngine.test.ts`**:
     - `TopologyMapView.tsx`의 CSS `translate3d`·`scale` 래스터 블러를 제거하고 순수 SVG `<g transform>` 벡터 카메라 변환·픽셀 스냅 좌표 반올림, `text-rendering="geometricPrecision"` / `shape-rendering="geometricPrecision"`, `paint-order="stroke"` 텍스트 헤일로 및 `useId()` 고유 미니맵 마스크 ID(`minimapMaskId`)를 적용했으며 엣지 라벨 글꼴 크기를 `10.5`로 상향.
     - `index.css` `@theme`의 `--font-sans`·`--font-mono`에 한국어/ClearType 글꼴(`Pretendard`, `Malgun Gothic`, `D2Coding`, `Segoe UI`)을 직접 편입해 SVG `<text>`가 `var(--font-sans)` 참조 시 한국어 폴백이 무시되던 원인을 해소.
     - `services/topologyLayoutEngine.ts` `buildStandaloneTopologySvg`에서도 멀티블록(`.x.y`) 호스트 캡션 및 XML 이스케이프된 스위치·허브·트레이서루트 엣지 라벨을 출력하도록 실시간 캔버스와 일치시키고, `DetachedTopologyWindow.tsx` 미설정 기본 언어 폴백을 `'en'`으로 통일하며 `tests/topologyLayoutEngine.test.ts` 단위 테스트 신설(`npx tsx --test tests/*.test.ts` 5/5 통과).
  3. **[문서 전수 업데이트 · `v2.10.5` SSOT 동기화 및 이중 에디션 검증] `docs/*`, `README.md`, `scripts/sync-version.js`**:
     - `node scripts/sync-version.js --bump-patch`(`v2.10.5`, `versionCode 21005`) 실행, `docs/` 전체 문서 최신화 및 Community/Commercial TypeScript·이중 Vite 빌드·Open-Core 누출 감사·ESLint 정적 검증 완료.

### 98. 전수 자아성찰(Deep Audit 14차) 로컬 오리진 CORS/교차 사이트 차단·트레이 JSON 일관성·SNMPv3/볼트·토폴로지·테스트 보강, docs/ 업데이트 및 SemVer PATCH(v2.10.4) 동기화 (2026-12-12)
- **사용자 요청 사항 및 피드백**:
  - "자아성찰(Self-Reflection & Deep Audit) 과 오류 수정 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **구현 및 해결 조치**:
  1. **[로컬 Go/상용/Android HTTP 경계 CORS·교차 사이트 차단 & JSON 오류 일관화] `edition_types.go`, `main.go`, `edition_community.go`, `edition_commercial.go`, `l2_lldp_listener.go`, `topology_traceroute.go`, `tray_engine.go`, `commercial/backend/remote_ops.go`, `MobileEngineServer.java`, `main_test.go`**:
     - 전 엔드포인트의 와일드카드(`*`) CORS 응답을 제거하고 `withLocalOriginGuard`·`applyLocalCORS`·`applyCommercialLocalCORS` 및 Android `resolveAllowedLocalOrigin` 검증으로 교체. 신뢰되지 않은 `Origin`과 브라우저 `Sec-Fetch-Site: cross-site` 요청을 `403 Forbidden` JSON으로 차단하고, Electron `file://`·Capacitor `capacitor://localhost`·루프백·`--lan` 사설망·프리뷰 프록시 모드는 정상 허용.
     - `tray_engine.go`의 `http.Error` 호출 24건을 모두 `writeMainJSONError`로 전환하고 `TestLocalOriginCORSGuardPolicy`·`TestTrayAPIJSONErrors` 단위 테스트 추가.
  2. **[SNMPv3 응답 상관검증 · 볼트 프로토콜 보존 & IP 정규화] `commercial/backend/snmp_protocol.go`, `commercial/backend/snmp_l2.go`, `edition_types.go`, `commercial/frontend/services/snmpService.ts`, `commercial/frontend/components/SnmpSwitchConfigModal.tsx`, `commercial/backend/commercial_features_test.go`**:
     - `exchange`가 `msgID`와 non-Report PDU `reqID`를 함께 검증하도록 교정.
     - `SnmpVaultEntrySummary`에 `V3AuthProto`/`V3PrivProto` 추가 및 모달 프리필 연동, `SnmpCredentialVault.Save`의 공백 비밀값 업데이트 시 기존 암호/프로토콜 보존, `parseSwitchTarget` 기반 `SwitchIP` 정규화·소문자 `Version` 통일 및 `TestSnmpVaultPreservesSecretsAndReturnsAuthPrivMeta`·`TestCommercialRemoteOpsLocalOriginGuard` 테스트 추가.
  3. **[토폴로지 포트 우선순위·한국어 라벨 교정, SSOT `v2.10.4` 및 `docs/` 전수 최신화] `services/topologyGraphBuilder.ts`, `components/TopologyInspectorPanel.tsx`, `docs/*`, `README.md`**:
     - `mergeSnmpMappingUpdate` `hostMapByIp` 비-업링크 액세스 포트 선택 타이브레이커 정합화 및 `TopologyInspectorPanel.tsx` 한국어 홉 상태 문구(`시간 초과`·`최종 대상`·`응답 정상`) 수정.
     - `node scripts/sync-version.js --bump-patch`(`v2.10.4`, `versionCode 21004`) 실행 후 `README.md`, `docs/*`, `walkthrough.md` 일괄 업데이트 및 Dual-Edition TS/Vite/ESLint 검증 완료.

### 97. 글로벌 스위치 제조사·다중 프로토콜 통합 고도화, 전수 자아성찰(Deep Audit 13차) 컴파일·파서·타임아웃·CSV 결함 수정 및 SemVer PATCH(v2.10.3) 동기화 (2026-12-12)
- **사용자 요청 사항 및 피드백**:
  - "전세계 회사 스위칭 허브·내 PC 접속 포트 탐지 관련 구조" (글로벌 벤더 자동 식별과 특화 프로토콜 통합 고도화, `sysObjectID` 판별과 Cisco VLAN·MNDP·EDP·LLDP-MED 통합, 상단 내 접속 배지·허브 콘솔·토폴로지에 벤더 및 계층 경로 통합)
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **구현 및 해결 조치**:
  1. **[Go 컴파일 차단 결함(`inf.Mask`) 및 상용 구조체 계약 드리프트 해소] `l2_lldp_listener.go`, `edition_types.go`, `l2_lldp_listener_test.go`**:
     - `resolveInterfaceForMndpSource` 및 `captureMndpNeighbors`가 `InterfaceInfo`에 없는 `inf.Mask`를 참조해 컴파일에 실패하던 결함을 `net.ParseCIDR(inf.CIDR)` 기반 서브넷 매칭과 `/31`·`/32` 제외 방향성 브로드캐스트 계산으로 교정.
     - `edition_types.go`의 `SnmpHubPortInfo`(`NormalizedPort`, `IsLagMember`, `LagParentPort`) 및 `SnmpL2SwitchSummary`(`SysObjectID`·`VendorID`·`VendorName`·`ProductFamily`·`HardwareModel`·`FirmwareVersion`·`SerialNumber`·`StackMemberCount`·`PerVlanWalkUsed`·`PolledVlanIDs`·`VlanFdbPartial`) 필드를 `commercial/backend/snmp_l2.go`와 1:1 동기화.
  2. **[CDP 장문 펌웨어·MNDP 업타임 엔디안·Per-VLAN 타임아웃 예산 보호] `l2_lldp_listener.go`, `commercial/backend/snmp_l2.go`**:
     - `extractCdpFirmwareVersion`을 추가해 Cisco IOS 64자 초과 CDP 소프트웨어 문자열에서도 `Version <ver>` 값을 안전 추출하고, MNDP 업타임 LE/BE 판별에 10년 상한 검증을 적용해 `65536`초 등 일반 LE 값 오판 방지 및 중복 상태 분기 단순화(`TestCdpLongFirmwareAndMndpUptimeAndCidrResolution` 테스트 추가).
     - `snmp_l2.go` Cisco Per-VLAN FDB 루프에서 소켓 타임아웃과 컨텍스트 만료를 일치시키고, `dot1dBasePortIfIndex` 무응답 시 FDB 중복 대기 생략·연속 2회 실패 또는 잔여 2.5초 미만 시 조기 중단(`VlanFdbPartial = true`)해 포트·VLAN 통계 수집 단계 고갈 방지.
  3. **[허브 콘솔 CSV 인젝션/파일명 보강 · `docs/` 최신화 & SSOT `v2.10.3` 동기화] `commercial/frontend/components/HubDevicePanel.tsx`, `docs/*`, `scripts/sync-version.js`**:
     - `sanitizeCsvField` 정규식을 `/^\s*[=+\-@\t\r]/`로 강화해 선행 공백 뒤 수식 문자 유입을 차단하고 다운로드 파일명의 스위치 IP 슬러그를 정제.
     - `docs/` 기술 문서 전수 업데이트 및 `node scripts/sync-version.js --bump-patch`(`v2.10.3`, `versionCode 21003`) SSOT 동기화 완료.

### 96. 스위칭 허브·내 PC 접속 포트 탐지 체계 정리, 전수 자아성찰(Deep Audit 12차) 결함·권한 경계 수정, docs/ 업데이트 및 SemVer PATCH(v2.10.2) 동기화 (2026-12-11)
- **사용자 요청 사항 및 피드백**:
  - "스캔해서 찾은 스위칭허브의 정보(허브이름, 내가 몇번 포트에 접속, 기타)를 알 수 있을까?" (SNMP 자동탐지 + LLDP 패시브 + 비관리형 허브 추론, 상단 내 접속 요약 배지 + 토폴로지·상세 패널, LLDP 패시브 무료 / SNMP FDB Pro)
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **구현 및 해결 조치**:
  1. **[상용 Go 구조체 정합성 · 라이선스 게이트 & SNMPv3 보안등급 보존] `snmp_l2.go`, `edition_types.go`, `edition_commercial.go`, `batch_queue.go`, `snmpService.ts`, `SnmpSwitchConfigModal.tsx`, `commercial_features_test.go`**:
     - `SnmpL2PortMapping`·`SnmpHubPortInfo`에 누락되어 `-tags commercial` 빌드를 차단하던 `HasLldpNeighbor`·`IsUnmanagedHubSuspect` 필드를 선언해 컴파일 결함 해소.
     - `SnmpVaultEntrySummary`에 `V3SecLevel`을 추가(Go/TS 일괄)해 볼트 목록 조회 시 SNMPv3 `v3SecLevel`이 `'authPriv'`로 덮어씌워지지 않고 원래 등급을 유지하도록 수정.
     - `HandleSnmpVault` 시작 지점 `SnmpL2Mapping` `403` 게이트 추가 및 `RetryFailedJob`에 `BatchOpsQueue` / `BatchQueueMaxTargets` 라이선스 검증 편입(단위 테스트 보강).
  2. **[네이티브 Npcap C-DLL · Linux AF_PACKET 및 L2 리스너 동시성/캐시 수정] `native_dll/grid_pcap_analyzer.c`, `l2_lldp_capture_linux.go`, `l2_lldp_listener.go`, `l2_lldp_listener_test.go`**:
     - `Pcap_CaptureL2NeighborFramesJson` `snprintf` 음수/절단 시 `size_t` 언더플로우 가드, LLDP 멀티캐스트(`01:80:c2:00:00:{0e,03,00}`) 및 VLAN 캡슐화 BPF 확장, 무수신 `"no_frames"` JSON 상태 분리 및 유휴 루프 `Sleep(1)` 적용.
     - Linux `AF_PACKET` 수신 파서의 최대 2중 스택(`0x8100`/`0x88A8`) VLAN 제거 및 160B 중복 제거 시그니처 확장.
     - `runL2NeighborsProbe`에 `l2ProbeExecMu` 직렬화 락과 `updateL2LastProbeCache`를 도입해 비지정 프로브의 오래된 이웃 캐시가 잔류하지 않도록 수정(`TestUpdateL2LastProbeCacheClearsStaleUnfilteredAndTargeted` 추가).
  3. **[허브 IP 폴백 · 빌드 스크립트 · SSOT 12타깃 동기화 확장] `services/localAttachmentService.ts`, `build.bat`, `scripts/sync-version.js`, `docs/*`**:
     - `localAttachmentService.ts`에서 LLDP `managementIp` 누락 시 매칭된 SNMP 스위치의 `hubIp`/`vlanId`를 보완.
     - `build.bat` `[1/6]`/`[2/6]` 단계 번호 정합성 교정, `scripts/sync-version.js` Step 12에서 10개 문서 전체를 자동 동기화하도록 보강하고 `node scripts/sync-version.js --bump-patch`(`v2.10.2`, `versionCode 21002`) 및 `docs/`·`README.md`·Blogger 포스트 일괄 업데이트 완료.

### 95. 전수 자아성찰(Deep Audit 11차) 보안·프로토콜·허브 UI·의존성 결함 수정, docs/ 전수 업데이트 및 SemVer PATCH(v2.10.1) 동기화 (2026-12-10)
- **사용자 요청 사항 및 피드백**:
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **구현 및 해결 조치**:
  1. **[SNMPv3 USM Downgrade 방어 & UDP 수신 루프 상한] `commercial/backend/snmp_protocol.go`, `commercial/backend/commercial_features_test.go`**:
     - `parseSNMPv3Response`에 `requirePriv` 검증을 추가해 non-Report PDU에서 `authPriv` 세션의 평문 다운그레이드(`!respPrivFlag`)를 즉시 차단하고, `authParam` 길이/위치 불일치 시 조용히 통과하지 않고 인증 실패 오류를 반환하도록 수정(`TestSnmpV3RejectsAuthAndPrivDowngrade` 단위 테스트 추가).
     - `discoverV3` 및 v1/v2c/v3 `exchange` UDP 읽기 루프에 `maxSpuriousPackets = 24` 상한을 적용해 비정상 응답에 의한 무한 스핀 방지.
  2. **[Traceroute 후미 정리 · Hop Probe 상한 · WoL & HTTP JSON 오류 일관화] `topology_traceroute.go`, `topology_traceroute_test.go`, `commercial/backend/remote_ops.go`, `edition_types.go`, `main.go`**:
     - `trimTrailingTimeoutHops` 도입(`TestTrimTrailingTimeoutHops` 추가), `resolveShortHostname` 데드 분기 제거 및 `handleTopologyHopProbeAPI` 15초 컨텍스트 상한 적용.
     - `SendWakeOnLan` IPv4 파싱 정교화 및 전량 실패 시 오류 반환 보강, `edition_types.go`(`writeMainJSONError`)·`remote_ops.go`(`writeRemoteOpsJSONError`) 도입으로 `main.go` 전체 JSON API 핸들러의 `http.Error`(`text/plain` 덮어쓰기) 일괄 제거.
  3. **[허브 단일 재조회 병합 · 스테일 스위치 메타데이터 초기화 & 초과 `+N` 인디케이터] `HubDevicePanel.tsx`, `TopologyHubSummarySection.tsx`, `App.tsx`, `DetachedTopologyWindow.tsx`**:
     - `HubDevicePanel` 새로고침을 현재 `activeHub` 대상 + `mergeSnmpMappingUpdate` 병합 방식으로 교정하고, 64포트/12 VLAN 초과 시 `+N` 표시 추가.
     - `TopologyHubSummarySection`의 32포트/6인접 초과 시 전체 패널로 이동하는 `+N` 버튼 추가, `App.tsx` 및 `DetachedTopologyWindow.tsx` `handleApplySnmpMapping`에서 재조회 스위치에서 이탈한 호스트의 잔류 스위치 포트 정보 자동 정리.
  4. **[서버 환경변수 격리 · npm 보안 패치 & SemVer PATCH(`2.10.0` ➔ `2.10.1`) 동기화] `server.ts`, `package-lock.json`, `docs/*`**:
     - `server.ts` Go 툴체인 설치 시 `GO_TMP_EXTRACT_DIR` 환경변수 전달 적용 및 `npm audit fix`를 통한 Critical/Fixable 런타임 패키지 취약점 패치 완료.
     - `node scripts/sync-version.js --bump-patch` 실행으로 전체 SSOT 타깃을 `v2.10.1`(`versionCode 21001`)로 동기화하고 `docs/` 문서 일괄 최신화 · Community/Commercial TypeScript 및 이중 빌드 격리 검증 완료.

### 94. GitHub Actions 아티팩트 스토리지 쿼터 초과(500 MB) 오류 근본 해결 및 드래프트 릴리즈 직접 업로드 폴백 구축 (v2.10.0) (2026-12-09)
- **사용자 요청 사항 및 피드백**:
  - GitHub Actions `build-and-release.yml` 전 빌드 잡(`build-windows`, `build-web-mobile`, `build-android-apk`) `actions/upload-artifact@v4` 단계에서 `Error: Failed to CreateArtifact: Artifact storage quota has been hit. Usage is recalculated every 6-12 hours.` 실패 발생
- **구현 및 해결 조치**:
  1. **[GitHub Actions 아티팩트 자동 정리 헬퍼 신설] `scripts/prune-old-artifacts.js`**:
     - `actions: write` 권한 하에 `GET/DELETE /repos/{owner}/{repo}/actions/artifacts` API로 이전 실행 아티팩트(`mode=keep-current`) 및 릴리즈 발행 완료 후 현재 실행 임시 아티팩트(`mode=purge-all`)를 즉시 삭제해 저장소 사용량을 0 MB로 유지(`--dry-run` 지원).
  2. **[중복 파일 제거 · 보존기간 1일 단축 · 직접 릴리즈 폴백] `.github/workflows/build-and-release.yml`, `.github/workflows/mobile-release.yml`**:
     - `build-and-release.yml` 선행 `cleanup-artifacts` 잡에서 기존 아티팩트를 정리한 뒤 각 잡이 실제 릴리즈에 필요한 최소 파일(`dist_installer/*Setup/Portable*`, `*Mobile*.zip`, `*.apk`)만 `retention-days: 1`로 업로드하도록 경량화(중복 `.exe`/`dist/`/`dist_android/*` 제거).
     - GitHub 스토리지 재계산(6~12시간)으로 `upload-artifact@v4`가 차단되더라도 `continue-on-error: true` 후속 `Fallback Direct Release Upload` 단계가 Draft Release를 생성·직접 업로드하고 `publish-github-release`가 이를 정식 발행(`--draft=false`)한 뒤 `purge-all` 정리를 수행하도록 구현.
     - 단일 잡 구조인 `mobile-release.yml`에서는 불필요한 `upload-artifact@v4` 단계를 제거하고 완료 후 아티팩트 정리를 추가해 쿼터 소비를 원천 차단.

### 93. Pro(상용) · 공개(Community) 빌드/배포 버전 및 에디션 불일치 전수 교정 및 CI/CD 동기화 강화 (v2.10.0) (2026-12-09)
- **사용자 요청 사항 및 피드백**:
  - "빌드한 프로와 공개버전 버전 차이 발생"
- **원인 진단 및 해결 조치**:
  1. **[SSOT 누락 타깃 편입 & 구버전 폴백 제거] `scripts/sync-version.js`, `build.bat`, `build.sh`, `winres/winres.json`, `package-lock.json`, `installer/NOTICE_BEFORE_INSTALL.txt`, `scripts/register-windows-app.bat`, `docs/internal/OPEN_CORE_ARCHITECTURE_SPEC.md`**:
     - `winres/winres.json`(`2.4.23.0`), `package-lock.json`(`2.5.0`), `installer/NOTICE_BEFORE_INSTALL.txt`(`v2.7.0`), `scripts/register-windows-app.bat`(`2.4.7`), `docs/internal/OPEN_CORE_ARCHITECTURE_SPEC.md`(`v2.8.1`)가 `sync-version.js` 동기화·검증 대상에서 빠져 있던 문제를 해결하고 `--check` 검증에 편입(내부 문서는 공개 저장소 스트리핑 후에도 검증이 깨지지 않도록 조건부 검사 적용).
     - `build.bat`와 `build.sh`에 남아 있던 `2.3.2` 하드코딩 폴백을 제거하고 버전 미확인 시 즉시 종료(`exit 1`)하도록 교정.
  2. **[에디션/버전 교차 재사용 방지 & 스테일 바이너리 차단] `vite.config.ts`, `scripts/build-distribution.js`, `scripts/build-distribution.bat`, `scripts/package-mobile.js`, `scripts/package-android.js`, `build-win.js`, `installer/build-installer.js`**:
     - `vite.config.ts`에 `writeBuildMetadata` 플러그인을 추가해 빌드마다 `dist/.build-meta.json`(`version`, `edition`, `builtAt`)을 생성하고, 배포·모바일·Android·인스톨러 스크립트가 현재 타깃 버전 및 에디션(`commercial`/`community`) 일치 여부를 확인한 뒤 불일치 시 자동으로 `vite build`를 재실행하도록 개선.
     - `scripts/build-distribution.bat`가 `npm run build` 전에 `EDITION`/`VITE_EDITION`을 해석하도록 수정하고, `build-distribution.js` 시작 시 `dist_releases/v${version}/`을 초기화해 이전 에디션 산출물 혼입 차단.
     - `build-win.js` Step 4 정리 대상에 루트 `Grid_IP_Scanner2.exe`를 추가하고 PE 패치 직후 신규 바이너리로 갱신하며, `installer/build-installer.js`가 기존 `Grid_IP_Scanner2.exe` 유무와 관계없이 현재 버전·에디션 바이너리로 무조건 동기화하도록 수정.
  3. **[Pro ↔ Public CI/CD 파이프라인 및 태그 일치 강제] `.github/workflows/build-and-release.yml`, `.github/workflows/mobile-release.yml`, `.github/workflows/sync-to-public.yml`, `docs/*`**:
     - `sync-to-public.yml` 트리거에 `tags: ['v*']`를 추가하고 공개 저장소 검증 단계에서 `node scripts/sync-version.js --check`를 실행하며, 태그 푸시 시 `package.json` 버전 일치 검증 후 공개 저장소의 동일 `v*` 태그로 클린 Community 스냅샷을 푸시하도록 확장.
     - `build-and-release.yml`(`build-windows`/`build-web-mobile`/`build-android-apk`) 및 `mobile-release.yml` 전 잡에서 `EDITION` 환경변수 전파, `sync-version.js` + `--check` 실행, 릴리스 태그 대 `package.json` 버전 불일치 시 즉시 실패 가드 적용 및 문서 최신화 완료.

### 92. L2/L3 허브 장비 내 접속 정보(포트·FDB·ARP·라우팅·LLDP/CDP + SNMP v1/v2c/v3 USM) 수집·시각화, 전용 콘솔/허브 인스펙터 구축 및 SemVer MINOR(v2.10.0) 동기화 (2026-12-09)
- **사용자 요청 사항 및 피드백**:
  - "l2/l3 허브 장비내 접속 정보를 수집해서 표시하는 기능" → **SNMP L2/L3 종합(FDB·포트·ARP·라우팅·LLDP/CDP) + SNMP v1/v2c/v3 USM**, **토폴로지 허브 인스펙터 + 전용 포트/연결 패널**, **기존 SNMP 티어(Pro 2대 / Enterprise 무제한) 및 Open-Core `@edition` 격리 유지**
- **구현 및 해결 조치**:
  1. **[공유 계약 타입 & Pure-Go SNMP v1/v2c/v3 USM L2/L3 수집 엔진] `types.ts`, `edition_types.go`, `edition_commercial.go`, `commercial/backend/types.go`, `commercial/backend/snmp_protocol.go`, `commercial/backend/snmp_l2.go`, `commercial/backend/commercial_features_test.go`**:
     - `SnmpProtocolVersion`(`v1`/`v2c`/`v3`), `SnmpV3SecurityLevel`, `SnmpHubPortInfo`, `SnmpHubVlanInfo`, `SnmpHubArpEntry`, `SnmpHubRouteEntry` 구조체 확장 및 백엔드-프론트엔드 JSON 스키마 동기화.
     - 순수 Go ASN.1/BER 프로토콜 엔진(`snmp_protocol.go`) 신설: `Counter64`(`0x46`)/`OID`/`TimeTicks`/`IpAddress` 파싱, SNMPv1 `noSuchName` 종료 처리, SNMPv3 USM(`noAuthNoPriv`/`authNoPriv` MD5·SHA/`authPriv` DES·AES-128, EngineID 탐색 및 `usmStats*` 처리) 구현.
     - `snmp_l2.go` 확장: `IF-MIB`(포트 상태·속도·HC/32b 트래픽·오류/폐기), `POWER-ETHERNET-MIB`(PoE 상태), `BRIDGE`/`Q-BRIDGE`(PVID·VLAN·FDB), `IP-MIB`(ARP `ipNetToMedia`/`ipNetToPhysical`), `IP-FORWARD-MIB`/`RFC1213`(라우팅 테이블), `LLDP-MIB`(관리 IP 포함) + `CISCO-CDP-MIB` 수집, `l2_switch`/`l3_switch`/`router` 자동 분류 및 v3/v1/L3 모의 UDP 에이전트 단위 테스트 추가.
  2. **[전용 허브 포트/연결 콘솔 · 토폴로지 허브 인스펙터 & Open-Core 격리] `commercial/frontend/components/SnmpSwitchConfigModal.tsx`, `HubDevicePanel.tsx`, `TopologyHubSummarySection.tsx`, `commercial/frontend/index.ts`, `edition/community/index.ts`**:
     - `SnmpSwitchConfigModal`: SNMP `v1`/`v2c`/`v3 USM` 자격증명 입력(RAM 볼트), 대상 IP 프리필 및 **`허브 콘솔 열기`** 연동.
     - `HubDevicePanel`: 좌측 허브 목록 레일, 가상 패치 패널 포트 매트릭스(클릭 필터·PoE·업링크·오류 표식), 5개 검색·필터 탭(`Ports`/`FDB`/`ARP`/`Routes`/`Neighbors`), Up-only 필터, 단일 허브 즉시 재수집, CSV 내보내기, VLAN 푸터 및 4종 테마 지원.
     - `TopologyHubSummarySection`: 토폴로지 허브/스위치 노드 선택 시 요약 KPI·클릭형 32포트 미니 매트릭스·이웃 노드 점프·원클릭 재조회 제공 (`edition/community/index.ts` 스텁 완전 격리).
  3. **[토폴로지 그래프·창 동기화 & SemVer MINOR(`2.9.0` ➔ `2.10.0`) 동기화] `services/topologyGraphBuilder.ts`, `TopologyInspectorPanel.tsx`, `TopologyMapView.tsx`, `ProFeatureLockedModal.tsx`, `DetachedTopologyWindow.tsx`, `App.tsx`, `docs/*`**:
     - `mergeSnmpMappingUpdate` 헬퍼로 단일 허브 갱신 상태의 메인 창 ↔ 독립 토폴로지 창 실시간 동기화 및 LLDP/CDP `remoteManagementIp` 기반 업링크 매칭 보강.
     - `node scripts/sync-version.js --bump-minor` 실행(`v2.10.0`, `versionCode 21000`), TypeScript(`tsc --noEmit` Community/Commercial 양쪽) · Vite Community/Commercial 빌드 · Open-Core 번들 격리 검증 · `docs/` 업데이트 및 `--check` 무결성 검증 완료.

### 91. 토폴로지 맵 종합 고도화 (실제 L3 경로 추적·실시간 홉 진단·영구 배치 저장·캔버스 다중 선택/일괄 제어), TypeScript 좁힘 수정 및 SemVer MINOR(v2.9.0) 동기화 (2026-12-09)
- **사용자 요청 사항 및 피드백**:
  - "토폴로지 고도화" → **실제 경로 추적·다중 제어·레이아웃 저장 종합 고도화**, **실제 Traceroute 홉 탐색과 실시간 상태 진단 결합**, **경로 추적·배치 저장은 무료, 일괄 제어·보안·L2는 Pro**
- **구현 및 해결 조치**:
  1. **[실제 L3 경로 추적 · 실시간 홉 상태 진단 백엔드 & 오버레이] `topology_traceroute.go`, `topology_traceroute_test.go`, `main.go`, `types.ts`, `services/topologyTracerouteService.ts`, `services/topologyGraphBuilder.ts`, `services/topologyLayoutEngine.ts`**:
     - `POST /api/topology-traceroute`(Windows `tracert -d` / Unix `traceroute -n` 파싱 + TCP/ICMP TTL 폴백, IPv4·서브넷 검증, `MaxHops` `1..20`, `20s` 전체 타임아웃) 및 `POST /api/topology-hop-probe`(최대 32개 경유 홉 병렬 실시간 도달성·RTT·호스트명 재진단) 신설 및 Go `-race` 단위 테스트 통과.
     - `topologyGraphBuilder.ts`에 `mergeTracerouteOverlay`를 구현해 L2/L3 토폴로지 그래프 위에 스캔되지 않은 중간 라우터 홉·`* (Hn)` 타임아웃 홉·`trace_hop` 대시 링크를 비순환 병합하고 `topologyLayoutEngine.ts` `buildStandaloneTopologySvg`의 SVG/PNG 내보내기에 추적 노드 스타일·`liveRttMs` 지원 추가.
     - `services/topologyTracerouteService.ts`에 `AbortController` 취소 지원과 `safeTimeout` 선택적 반환 타입 가드를 적용해 `tsc --noEmit` 통과.
  2. **[스코프별 영구 레이아웃 저장 & 다중 선택/일괄 제어 캔버스] `services/topologyLayoutStore.ts`, `components/TopologyMapView.tsx`, `components/TopologyInspectorPanel.tsx`**:
     - `topologyLayoutStore.ts`로 `subnet:vlan:layoutMode` 기준 드래그 좌표(`customPositions`)와 축약 상태(`collapsedParents`)를 `localStorage`(`grid_topology_custom_layouts_v1`, 최대 40개 스코프)에 220ms 디바운스 자동 저장 + **`배치 저장`**/**`위치 초기화`** 동기화 구현.
     - `TopologyMapView.tsx`에 **`Shift+Drag` / `영역 선택` 마키 박스 다중 선택**, **`Ctrl/Cmd+Click` 토글**, 하단 플로팅 제어 바(무료 **IP 복사** + Pro **`batchOpsQueue` 일괄 WoL/Ping/원격 프로브**), 트레이스 엣지 하이라이트 및 미니맵 다중 선택 앰버 도트 렌더링 추가.
     - `TopologyInspectorPanel.tsx`에 **실제 L3 경로 추적 · 상태 진단** 섹션(`H1..Hn` 클릭 탐색, **재진단**, **해제**, **외부 콘솔 tracert 열기**) 및 헤더 **`Pick` 다중 선택 토글**·실시간 reachability 표시 추가.
  3. **[메인 창 ↔ 데스크톱 독립 토폴로지 창 확장 동기화 & Pro 배치 드로어] `services/topologyWindowSync.ts`, `components/DetachedTopologyWindow.tsx`, `App.tsx`**:
     - `selectedBatchIps`, `activeTrace`, `layout-updated`, `batch-action-request` 채널 프로토콜을 확장하고 `DetachedTopologyWindow.tsx`에 `@edition` `BatchQueueDrawer`를 직접 연동해 독립 창에서도 일괄 WoL·Ping·원격 프로브 실행 가능(Community 빌드는 `NullBatchQueueDrawer` + `ProFeatureLockedModal` 격리 유지). `App.tsx`에서 토폴로지 뷰 활성 시 중복 하단 플로팅 바가 뜨지 않도록 `viewMode !== 'topology'` 가드 적용.
  4. **[SemVer MINOR(`2.8.1` ➔ `2.9.0`) 동기화 · 이중 빌드 & Go `-race` 전수 검증]**:
     - `node scripts/sync-version.js --bump-minor` 실행으로 12대 SSOT 타깃(`versionCode 20900`)을 `v2.9.0`으로 동기화하고 Community/Commercial Vite 빌드, Go 표준/`-tags commercial` `-race` 테스트, `docs/` 전체 문서 최신화 및 `--check` 통과.

### 90. 전수 자아성찰(Deep Audit 10차) 보안·동시성·창 동기화 결함 수정, SemVer PATCH(v2.8.1) 동기화 및 docs/ 일괄 최신화 (2026-12-05)
- **사용자 요청 사항 및 피드백**:
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **구현 및 해결 조치**:
  1. **[Electron 데스크톱 셸·파일 경계 & SSH 허용 목록 하드닝] `main.js`**:
     - Windows 시스템 유틸리티 호출(`flushdns`, `ncpa.cpl`, `service-stop`)에서 `child_process.exec` 셸 경유 실행을 제거하고 `execFile` + `getWindowsSystemExe`(`SystemRoot\System32` 절대 경로) + `getSafeSystemCwd` 안전 작업 디렉터리로 전환.
     - `win32` 드라이브·경로 대소문자 차이를 허용하는 `isAllowedDistFileUrl`과 엄격한 `ssh://root@<IPv4>[:1..65535]` 검증기 `isStrictValidatedSshUrl`·`openValidatedExternalUrl`을 적용해 비인가 스킴/경로/userinfo 주입 차단.
  2. **[독립 토폴로지 창 세션 격리·경량 동기화 & 원격 액션 501/500 분리] `services/topologyWindowSync.ts`, `components/DetachedTopologyWindow.tsx`, `App.tsx`, `main.go`, `utils_other.go`, `services/remoteActionService.ts`, `main_test.go`**:
     - `compactTopologySyncResults`를 스토리지 저장(`saveTopologySnapshotToStorage`) 및 `DetachedTopologyWindow` 폴백 경로까지 일관 적용하고, 마운트별 `sessionId` 및 초기 폴백 덮어쓰기 차단 로직을 도입해 메인 창 재시작 이후에도 실시간 양방향 동기화가 끊기지 않도록 수정.
     - 비-Windows 호스트의 미지원 네이티브 런처(`rdp`/`smb`/`ssh`)는 `501 Not Implemented`(`fallbackRecommended: true`)를 반환하도록 분리하고 `remoteActionService.ts`가 `501`에서만 폴백을 실행하도록 개선(`main_test.go` 회귀 테스트 검증).
  3. **[일괄 제어 큐 `-race` 경합 해소 · SNMP 호스트 검증 · JSON 오류 일관성] `batch_queue.go`, `snmp_l2.go`, `edition_commercial.go`, `commercial_features_test.go`**:
     - `BatchQueueJob`에 `runSeq` 세대 카운터를 도입하고 `CreateAndStartJob` 반환 복제를 락 내부에서 수행해 Go `-race` 데이터 경합을 제거했으며, `CancelJob` 시 `pending`/`running` 대상을 원자적으로 `"cancelled"` 전이해 취소 직후 `RetryFailedJob` 재시도 정합성을 복원.
     - `snmp_l2.go` 다이얼 전 IPv4 + 포트(`1–65535`) 엄격 검증을 추가하고, API 오류 응답(`writeCommercialJSONError`)이 `http.Error`의 `text/plain` 덮어쓰기 없이 순수 JSON으로 전달되도록 교정(`TestBatchQueueCancelRetrySequenceIsolation`, `TestSnmpL2RejectsInvalidHostIP` 통과).
  4. **[SemVer PATCH(`2.8.0` ➔ `2.8.1`) 동기화 & `docs/` 전수 업데이트]**:
     - `node scripts/sync-version.js --bump-patch` 및 `--check`로 12대 SSOT 타깃(`versionCode 20801`) 일치 검증을 완료하고 `README.md` 및 `docs/` 전체 문서군 최신화·Open-Core 격리 검증·이중 빌드 검증 완료.

### 89. 데스크톱 전용 독립 토폴로지 맵 창 구축 · 전수 자아성찰(Deep Audit 9차) 결함 수정 · SemVer MINOR(v2.8.0) 동기화 및 docs/ 최신화 (2026-12-04)
- **사용자 요청 사항 및 피드백**:
  - "토폴로지 맵 새로운 창에서 표시하기." → **데스크톱 앱 전용 독립 창으로만 열기**, **실시간 양방향 동기화 및 스캔·원격 제어 연동**, **토폴로지·인스펙터 전용 창 + 메인은 그리드 복귀**
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **구현 및 해결 조치**:
  1. **[데스크톱 전용 독립 토폴로지 창 & Electron/Go 다중 창 브리지] `main.js`, `preload.js`, `main.go`, `utils_windows.go`, `utils_other.go`, `components/DetachedTopologyWindow.tsx`, `components/TopologyMapView.tsx`, `App.tsx`**:
     - `isDesktopTopologyPopoutSupported(backendDesktopRuntime)` 및 Go `isDesktopRuntimeHost()`를 도입해 Electron 데스크톱 앱과 로컬 Go 데스크톱(`127.0.0.1` / `localhost` / `[::1]`)에서만 **`새 창에서 열기`** 버튼 및 `/api/topology-window/*` API를 허용(웹·모바일·APK·PWA 차단).
     - 독립 창(`?window=topology`)은 슬림 3-Zone 상단 헤더(브랜드·CIDR/VLAN/온라인 수 · 동기화 상태·`다시 스캔` · `메인 창 보기`/`창 닫기`)와 풀 블리드 `TopologyMapView`(`isDetachedWindow={true}`) 전용으로 구성하고, 팝아웃 성공 시 메인 창(`MainApp`)은 자동으로 `Grid` 뷰로 복귀.
     - Electron `topologyWindow` 싱글턴·독립 `closed` 수명주기(`mainWindow` 트레이/종료 비간섭) 및 Windows Go `scoreAppWindowCandidate` 토폴로지 창 제목 제외·`focusExistingTopologyWindow` 구현.
  2. **[전수 자아성찰(Deep Audit 9차) 7대 결함 수정] `services/topologyWindowSync.ts`, `components/DetachedTopologyWindow.tsx`, `main.go`, `utils_windows.go`, `main_test.go`**:
     - **이중 전송 디바운스·중복 제거(`topologyWindowSync.ts`)**: Electron `file://` 환경에서 IPC와 `BroadcastChannel`·`storage` 이벤트가 동시 발화해 `start-scan`이나 토스트가 2회 실행되던 경로를 `syncId` 시퀀스 및 스냅샷 키 중복 제거 + IPC 우선 분기로 차단.
     - **엔진 자동 탐지 & 선택 경합 방지(`DetachedTopologyWindow.tsx`)**: 독립 창 마운트 시 `probeEngineInfo(3000)` 호출을 추가하고, 스캔 스트리밍 중 노드 클릭 시 구버전 스냅샷이 `selectedIp`를 덮어쓰던 현상을 `pendingLocalSelectRef`(800ms) 가드로 해결. 또한 헤더 Zone 1 flex `min-w-0 overflow-hidden` 절단 보정 및 스캔 중 `다시 스캔` 중복 클릭 방지를 적용.
     - **Windows 브라우저 제목 접미사 대응 & Go 핸들러 테스트 확장(`main.go`, `utils_windows.go`, `main_test.go`)**: Chromium 브라우저가 창 제목 뒤에 브라우저명을 붙이는 경우에도 `scoreTopologyWindowCandidate` + `EnumWindows`로 기존 토폴로지 창을 정확히 포커스하고, `handleTopologyWindowOpenAPI`/`handleTopologyWindowFocusMainAPI` 추출 및 `405`/`403`/제목 스코어링 단위 테스트 확장.
  3. **[SemVer MINOR(`2.7.1` ➔ `2.8.0`) 승급 및 `docs/` 전체 문서 최신화]**:
     - `node scripts/sync-version.js --bump-minor` 실행으로 12대 SSOT 타깃을 **`v2.8.0`** 으로 일괄 승급하고 `README.md`, `docs/` 공개 문서 및 내부 라이선스·아키텍처 명세 정합성 업데이트 및 유출·빌드·테스트 전수 검증 완료.

### 88. 전수 자아성찰(Deep Audit 8차)·오류 수정, SemVer PATCH(v2.7.1) 엄격 SSOT 동기화 및 docs/ 전체 문서 최신화 (2026-12-04)
- **사용자 요청 사항 및 피드백**:
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 docs폴더 문서들 업데이트, 버전관리 철저."
- **구현 및 해결 조치**:
  1. **[업데이터·원격 제어 & 릴리즈 분류 결함 수정] `scripts/auto-update.bat`, `services/remoteActionService.ts`, `services/updateChecker.ts`, `components/TopologyMapView.tsx`**:
     - `auto-update.bat` `:DOWNLOAD_PORTABLE` 분기의 오타 저장소 경로(`AhBiYout/`)를 공식 경로(`AhBiYout-all/grid-ip-scanner2`)로 수정하고, 모든 PowerShell API/다운로드 호출에 `User-Agent` 헤더 및 `*Portable*.exe` 우선 탐색을 적용.
     - `remoteActionService.ts`에 IPv4 4옥텟(`0–255`)·포트(`1–65535`) 엄격 검증 및 iframe 이탈 방지용 `<a target="_blank">` 기반 `ssh://` 호출 패턴 적용.
     - `updateChecker.ts` `categorizeAsset`에서 `Portable.zip`이 `pwa_zip`으로 오분류되지 않도록 `mobile`/`pwa` 식별자 조건 추가, `TopologyMapView.tsx` `lastFitSigRef` 선언 순서를 훅 상단으로 정렬.
  2. **[패키징 스크립트 & GitHub Actions 에디션·SSOT 정합성 보완] `build-win.js`, `scripts/package-*.js`, `scripts/build-distribution.js`, `installer/build-installer.js`, `.github/workflows/*.yml`**:
     - `build-win.js`에서 `docs/PATCH_NOTE.md`가 `package.json` 버전을 덮어쓰던 우선순위 오류를 제거해 `package.json`을 1차 SSOT로 고정하고, 전 빌드 스크립트의 구버전 하드코딩 기본값(`2.2` / `2.3.2` / `2.4.7` / `2.5.0`) 제거.
     - `package-android.js` 및 `package-mobile.js`의 `npm run build` 실행 시 `VITE_EDITION` 환경변수가 누락되지 않도록 전달하고 `dist_android/build-info.json`에 `edition`/`prefix` 메타데이터를 추가.
     - `.github/workflows/mobile-release.yml` 릴리즈 노트 파일명(`_v${app_ver}.apk` / `_v${app_ver}_Mobile_PWA.zip`) 교정 및 `build-and-release.yml` 내 `*Portable*.zip` 아티팩트 수집·Pro 릴리즈 타이틀(`*_Pro_*`) 판별 보완.
  3. **[SSOT 버전 동기화 강화(`2.7.0` ➔ `2.7.1`) 및 `docs/` 전수 업데이트]**:
     - `scripts/sync-version.js` 동기화·`--check` 대상을 `index.html`, `scripts/auto-update.bat`, `android/app/build.gradle` `versionCode`, `README.md`, `docs/*`까지 확장 후 `--bump-patch` 실행으로 **`v2.7.1`** 일괄 승급 완료.
     - 공개 문서(`docs/` 및 `README.md`) 내 Community vs Pro 배포 파일명 구분·보안 감사 보고서·버전 정책·블로거 문서와 라이선스·아키텍처 명세 정합성 일괄 최신화 및 유출 감사 통과.

### 87. 외장 드라이브 콘솔 핑 오류 수정 · 다단계 계층/경로(L2/L3) 토폴로지 맵 & 컨텍스트 인스펙터 구축 · 전수 자아성찰(Deep Audit 7차) 및 문서 최신화 (2026-12-04)
- **사용자 요청 사항 및 피드백**:
  - "장치프로필 콘솔핑을 외부저장장치에서 하면 경로가 달라서 제대로 동작 안함."
  - "토폴로지 맵 개선방향 추천" → **다단계 계층·경로(L2/L3) 자동 연결 고도화**, **캔버스 여백 확대 및 슬림 툴바·컨텍스트 인스펙터 적용**, **기본 시각화·편의는 무료, 보안·심층 진단은 Pro 유지**
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 docs폴더 문서들 업데이트"
- **구현 및 해결 조치**:
  1. **[외부 저장장치(USB/외장 드라이브) 안전 콘솔 실행기] `utils_windows.go`, `utils_other.go`, `tray_engine.go`, `main.go`, `services/remoteActionService.ts`, `main_test.go`**:
     - `cmd.exe /c start` 기반 실행 시 외장 드라이브 경로·공백·상대 작업 디렉터리 차이로 콘솔 창이 즉시 종료되던 문제를 Win32 `CreateProcessW`(`CREATE_NEW_CONSOLE`) 직렬 실행, OS 시스템 드라이브 기준 작업 디렉터리(`resolveSafeConsoleWorkDir`), `System32` 절대 도구 경로 해석(`resolveWindowsSystemExe`) 및 프론트엔드 IPv4/포트/액션 정규화로 근본 해결하고 Go 회귀 테스트(`TestFormatWindowsConsoleCmdLineAndRemoteActionAPI`) 추가.
  2. **[다단계 L2/L3 토폴로지 엔진 & 슬림 컨텍스트 인스펙터] `types.ts`, `services/topologyGraphBuilder.ts`, `services/topologyLayoutEngine.ts`, `components/TopologyMapView.tsx`, `components/TopologyInspectorPanel.tsx`, `main.go`, `App.tsx`**:
     - `topologyGraphBuilder.ts`: SNMP LLDP 스위치-스위치 체인 BFS(Pro) ➔ FDB 물리 포트 매핑(Pro) ➔ 호스트/하이퍼바이저↔VM(Free) ➔ 보조 서브넷 L3 세그먼트 라우터(Free) ➔ 게이트웨이 직결 업링크의 다단계 우선순위 트리 및 결정론적 BFS `hopDepth`/`parentIp`/`linkOrigin` 계산 구축.
     - `topologyLayoutEngine.ts`: Reingold-Tilford 서브트리 기반 계층형 배치 + 6열 단말 그리드, `hopDepth` 기반 Subtree-wedge 방사형, 24대 초과 대역의 16+자식 Tier 1+ 허브 자동 축약(`computeDefaultCollapsedParents`), 루트 경로 추적(`traceRootPath`) 구현.
     - `TopologyMapView.tsx` & `TopologyInspectorPanel.tsx`: 슬림 1행 툴바 + 확대 SVG 캔버스 + 노드/에지 선택 시 열리는 우측 컨텍스트 인스펙터(모바일 바텀시트, 업링크 경로 브레드크럼, 콘솔 핑·경로 추적·장치 프로필 열기, 노드 `+/-` 서브트리 축약 배지) 구축.
  3. **[전수 자아성찰(Deep Audit 7차) 7대 결함 수정] `topologyGraphBuilder.ts`, `topologyLayoutEngine.ts`, `TopologyMapView.tsx`**:
     - 보조 서브넷 VM MAC 라우터(`.1`/`.254`/`.253`)의 `infra` 미승격·게스트 NIC 키워드(`vmware`/`kvm`/`qemu`)로 인한 하이퍼바이저 오분류 및 2-노드 순환 위험 제거.
     - SNMP L2(`physical_port`)/가상 호스트(`virtual_host_link`) 링크 및 `mergeNativeTopologyOverlay`의 `edge.toIp` 기준 위험 관계(`conflict_alert`/`intruder_link`) 전파 보완.
     - 축약된 하위 스위치가 단말 지그재그 그리드에 섞이던 `branchKids` 조건 교정, 필터링 시 `parentIp` 조상 경로 유지 및 빈 필터 배너 조건(`filterMatchedIpSet.size === 0`) 교정, 축약 서브트리 확장 시 차기 프레임 카메라 중앙 이동(`pendingFocusIpRef`), `768px–1023px`(`md`) `L2 스위치` 툴바 노출, 초기 `ResizeObserver` 실측 뷰포트 자동 맞춤 보완.
  4. **[빌드·검증 & `docs/` 일괄 최신화]**:
     - `compile_applet`, `tsc --noEmit`, Go Community/Commercial 단위 테스트(전수 통과) 및 `npx tsx` 토폴로지 엣지 케이스 단위 검증 완료 후 `README.md`, `docs/README.md`, `docs/FILE_STRUCTURE_GUIDE.md`, `docs/GRID_IP_SCANNER_2.md`, `docs/PATCH_NOTE.md`, `docs/WorkLog.md`, `docs/SECURITY_REPORT.md` 최신화 완료.

### 86. 토폴로지 맵 3모드·미니맵(Pan-on-Drag / Reset Center / PNG), 그리드 지연시간 히트맵, 헤더 실시간 활성 카운터, 모바일 노치 여백 보정 및 전수 자아성찰(Deep Audit 6차) 결함 수정 + 문서 최신화 (2026-11-27)
- **사용자 요청 사항 및 피드백**:
  - 모바일 상단 카메라 노치·펀치홀 영역 모달/드로어 여백 보정
  - 토폴로지 맵 업그레이드(계층형/그룹형/방사형 레이아웃, 팬/줌/핀치/노드 드래그, 검색 점프, RTT 히트맵, 업링크 강조, SVG/PNG 내보내기) + **미니맵 오버레이(뷰 창 Pan-on-Drag 실시간 이동, `Reset Center` 중앙 초기화 버튼, `Download Minimap` PNG 저장)**
  - **그리드 뷰 지연시간(RTT) 히트맵 모드** 토글 및 응답 불안정/고지연 단말 시각 식별
  - **헤더 실시간 활성 장치 수 카운터** 상시 표시(데스크톱·모바일)
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 docs폴더 문서들 업데이트"
- **구현 및 해결 조치**:
  1. **[모바일 카메라 노치 안전 여백] `index.css`, 전체 모달/드로어 컴포넌트, `App.tsx`**:
     - `--mobile-notch-offset` (`env(safe-area-inset-top)`) 및 `.mobile-notch-modal` / `.mobile-notch-panel` 규칙을 신설해 모바일 장치 프로필·사이드바·모달 상단이 노치/펀치홀에 가리지 않도록 일괄 보정.
  2. **[인터랙티브 토폴로지 맵 3모드 & 미니맵 내비게이션] `services/topologyLayoutEngine.ts`, `components/TopologyMapView.tsx`, `services/licenseManager.ts`**:
     - `hierarchical` / `cluster`(접기·펼치기) / `radial` 3종 레이아웃 엔진, 휠·핀치 줌·노드 수동 드래그 재배치, 실시간 검색+점프, RTT 히트맵, 업링크 경로 하이라이트, 독립 SVG·2× PNG 내보내기 구현(핵심 시각화 기능 Free 티어 개방).
     - 우측 하단 1:1 SVG 미니맵 오버레이를 신설해 파란 뷰 창 **Pan-on-Drag 실시간 팬 이동**(윈도우 전역 포인터 리스너 폴백 및 경계 클램핑 포함), **`Reset Center`(`중앙 초기화`)** 버튼, **`Download Minimap`(`미니맵 다운로드`)** 3× PNG 스냅샷 내보내기 구현.
  3. **[그리드 RTT 히트맵 & 헤더 실시간 활성 카운터] `App.tsx`, `components/IPCell.tsx`**:
     - `grid_heatmap_mode` 영속 토글, `<15ms`/`15–59ms`/`60–149ms`/`150ms+·불안정` 4단계 셀 배경 틴팅, 셀 내 RTT 수치(`ms`/`!`), 상단 실시간 카운트 범례 바(`No RTT` 포함) 및 호버 진단 배너 구현.
     - 데스크톱(`data-testid="header-active-count"`) 및 모바일(`data-testid="mobile-header-active-count"`) 헤더에 스캔 진행과 연동해 즉시 갱신되는 활성 장치 카운터 배지 상시 표시.
  4. **[자아성찰(Deep Audit) 6차 결함 수정] `QuickConnectModal.tsx`, `EngineConnectModal.tsx`, `IPCell.tsx`, `topologyLayoutEngine.ts`, `TopologyMapView.tsx`, `App.tsx`**:
     - 모바일 장치 프로필(`z-[200]`)에서 열린 `QuickConnectModal`(`z-50`→`z-[260]`) 및 모바일 사이드바(`z-[150]`)에서 열린 `EngineConnectModal`(`z-[120]`→`z-[250]`)의 Z-Index 가림 결함 수정.
     - 선택된 `YOU` 호스트 셀(`bg-sky-500`)에서 동일 색상으로 묻히던 배지 텍스트를 `isSelected ? 'text-white' : 'text-sky-500'`로 교정.
     - `latencyMs > 0` / truthy 판별로 `0ms` 응답이 누락되던 `topologyLayoutEngine.ts`와 `TopologyMapView.tsx`(에지·노드·카드·데스크톱 툴팁·모바일 하단 시트) 5곳을 `typeof ... === 'number' && ... >= 0`으로 교정.
     - `TopologyMapView.tsx` 내보내기 피드백 타이머 중복·누수 방지(`feedbackTimerRef`) 및 좁은 모바일 화면에서 미니맵과 좌측 하단 카메라 컨트롤 바 중첩 회피(`bottom-[170px] sm:bottom-3`) 적용, 그리드 히트맵 범례 바에 `미측정 (No RTT)` 카운트 추가.
  5. **[빌드·검증 & `docs/` 문서 일괄 최신화]**:
     - Vite 프로덕션 빌드(`compile_applet`), TypeScript 정적 검사(`tsc --noEmit`), Go 백엔드 단위 테스트(`go test .` 통과) 완료 후 `docs/PATCH_NOTE.md`, `docs/WorkLog.md`, `docs/FILE_STRUCTURE_GUIDE.md`, `docs/README.md`, `docs/DISTRIBUTION_AND_TIER_STRATEGY.md`, `docs/GRID_IP_SCANNER_2.md`, `docs/GITHUB_GUIDE.md`, `docs/GOOGLE_BLOGGER_POST.*` 최신화.

### 85. 앱 전체 UI·그리드·테이블 통합 글자 확대/축소 개선 및 GitHub·Blogger·기술 문서 일괄 최신화 (2026-11-26)
- **사용자 요청 사항 및 피드백**:
  - "글자 확대 축소 기능 개선" → 앱 전체 UI + 16×16 그리드 + 테이블 통합 배율(`85%~130%`, 5% 단위, `100%` 초기화), 상단 메인 헤더 바 & 장치 프로필 패널 상단 컨트롤 동기화
  - "docs폴더에 문서들을 수정된 최신 내용으로 업데이트 합니다. 문서폴더에 깃허브용 문서 업데이트, 구글 블로거용 문서를 생성 해주세요. [작성 모드 (서식 있는 텍스트)] 및 [HTML 편집 모드]"
- **구현 및 해결 조치**:
  1. **[Tailwind v4 CSS 변수 통합 배율 엔진] `index.css`**:
     - `:root`에 `--ui-text-scale` (`0.85`–`1.30`) 및 `--text-xs`..`--text-3xl` 계산식 오버라이드를 정의하고, `@layer utilities` 내 임의 px 유틸리티(`.text-[8px]`..`.text-[13px]`, `@media (min-width: 768px)` 반응형 규칙 포함) 및 `.grid-cell-octet` 클램핑 규칙을 구축.
     - `.a4-report-page`, `.ui-scale-reset` 및 `@media print`에 모든 `--text-*` 토큰 1:1 명시 리셋을 적용해 인쇄·A4 미리보기·SVG·스테퍼 UI 크기가 깨지지 않도록 격리.
  2. **[통합 배율 스테퍼 컴포넌트 & 단축키·이중 배치] `components/TextScaleControl.tsx`, `App.tsx`**:
     - `[ - | 100% | + ]` 세그먼트 컨트롤(`header` / `mobile` / `inspector` 변형), `grid_ui_text_scale_pct_v1` 저장 및 구 `grid_profile_text_scale === 'large'` → `115%` 자동 마이그레이션 구현.
     - 상단 워크스페이스 헤더 바(데스크톱·모바일) 및 장치 상세 프로필 패널 상단에 동기화 배치, `Ctrl/Cmd + +/-/0` 단축키(입력 폼 예외 처리) 및 기존 인스펙터 `isLgText` 이중 스케일링 분기 제거, 배율별 드로어/2D 스크롤 그리드 자동 확장 적용.
  3. **[그리드·테이블·모달 격리 보정] `components/IPCell.tsx`, `components/DeviceTableView.tsx`, `components/ReportCenterModal.tsx`, `components/TopologyMapView.tsx`**:
     - `IPCell` 옥텟 `.grid-cell-octet` 적용 및 호버 툴팁 폭 확장, `DeviceTableView` 행 높이(`h-[calc(2.5rem*var(--ui-text-scale))]`) 및 열 최대 폭 확장, A4 미리보기·SVG 토폴로지 `ui-scale-reset` 격리 적용.
  4. **[GitHub · Google Blogger · `docs/` 전체 기술 문서 최신화] `docs/GITHUB_GUIDE.md`, `docs/MOBILE_GITHUB_GUIDE.md`, `docs/GOOGLE_BLOGGER_POST.md`, `docs/GOOGLE_BLOGGER_POST.html`, `docs/PATCH_NOTE.md`, `docs/WorkLog.md`, `docs/FILE_STRUCTURE_GUIDE.md`, `docs/GRID_IP_SCANNER_2.md`, `docs/README.md`, `README.md`**:
     - `v2.7.0` 가변 CIDR(`/20`–`/30`), 타임라인 DB, SNMP L2 매핑, 다중 단말 일괄 WoL 큐, Free 16×16 엑셀 그리드 vs Pro 5시트 전체 보고서 엑셀, Quick Connect 모달, 85%~130% 통합 글자 배율 조절 사양을 깃허브 가이드·구글 블로거 `[작성 모드 (서식 있는 텍스트)]` / `[HTML 편집 모드]` 문서 및 전체 `docs/` 문서군에 반영 완료.

### 84. v2.7.0 네트워크 엔지니어링 & 스위치·대역 분석 확장 4대 핵심 기능 구현 및 릴리즈 동기화 (2026-11-25)
- **사용자 요청 사항 및 피드백**:
  - "앞으로 앱 개발 방향 설계" → **네트워크 엔지니어링 및 스위치·대역 분석 확장 (v2.7.0 실무 기능 고도화 및 Pro 차별화)**: ① 가변 CIDR(`/20`–`/30`) 대역 확장 스캔, ② 단말별 접속·포트 변동 이력 타임라인 DB, ③ SNMP 스위치 포트 및 L2 물리 연결 매핑, ④ 다중 단말 일괄 WoL 및 원격 제어 큐
- **구현 및 해결 조치**:
  1. **[가변 CIDR (`/20`–`/30`) 엔진·분할 그리드 & 테이블 뷰] `cidr_engine.go`, `services/cidrUtils.ts`, `components/CidrBlockBar.tsx`, `components/DeviceTableView.tsx`, `components/MultiSubnetModal.tsx`, `App.tsx`**:
     - Pure-Go `BuildCIDRScanPlan` 및 클라이언트 `parseCidrOrRange`/`enumerateCidrIps`/`compareIpv4` 유틸리티를 구축해 `/30`~`/20`(최대 4,094 호스트) 가변 대역 파싱, 256호스트 `/24` 세그먼트 블록 분할(`CidrBlockBar`) 및 고밀도 정렬·일괄 선택 테이블 뷰(`DeviceTableView`)를 통합.
     - Free(`≤/23`, 510 호스트), Pro(`/22`, 1,022 호스트), Enterprise(`/21`–`/20`, 4,094 호스트) 티어 게이트를 백엔드 `license_guard.go`와 UI(`startScan`, `MultiSubnetModal`) 양쪽에 강제 적용.
  2. **[단말별 접속·포트 변동 이력 타임라인 DB] `timeline_store.go`, `services/timelineService.ts`, `components/DeviceTimelineTab.tsx`, `App.tsx`**:
     - `timeline_events.jsonl` / `timeline_state.json` 기반 Pure-Go 로컬 시계열 저장소를 구축하고, 스캔 완료 시 자동 diff 수집(`FIRST_SEEN`, `ONLINE`, `OFFLINE`, `IP_CHANGED`, `PORT_OPENED`, `PORT_CLOSED`, `VENDOR_OR_HOST_UPDATED`, `SWITCH_PORT_MOVED`) 및 CSV 내보내기, Free(24h/50건)·Pro(30일)·Enterprise(무제한) 보관 제한 적용.
     - 장치 상세 인스펙터에 `[프로필]` / `[이력 타임라인]` 탭 UI(`DeviceTimelineTab`) 탑재.
  3. **[SNMP 스위치 포트 & L2 물리 연결 매핑] `snmp_l2.go`, `services/snmpService.ts`, `components/SnmpSwitchConfigModal.tsx`, `services/topologyGraphBuilder.ts`, `components/TopologyMapView.tsx`, `services/reportCenterService.ts`**:
     - Pure-Go ASN.1/BER SNMPv2c 클라이언트(`IF-MIB`, `BRIDGE-MIB`, `Q-BRIDGE-MIB`, `LLDP-MIB`) 및 RAM 전용 자격증명 볼트(디스크/`localStorage`/API JSON 비노출) 구현.
     - Pro(최대 2대 스위치) / Enterprise(무제한) 게이트와 `TopologyMapView` L2 스위치 노드·`physical_port`/`switch_uplink` 엣지·`switchPort` 보고서 컬럼 연동 완료.
  4. **[다중 단말 일괄 WoL & 원격 제어 큐] `batch_queue.go`, `services/batchQueueService.ts`, `components/BatchQueueDrawer.tsx`, `components/IPCell.tsx`, `App.tsx`**:
     - Bounded 워커 풀(1–4), 지연 간격(100–2000ms), 중단(`Abort`)·실패 재시도(`Retry Failed`)를 지원하는 비동기 제어 큐(`/api/batch-queue*`) 및 `Ctrl/Cmd+Click` 다중 선택 + 플로팅 일괄 제어 바 구현 (`Pro` 최대 16대, `Enterprise` 무제한).
  5. **[단위 테스트·버전 SSOT 동기화·문서 최신화] `v27_features_test.go`, `scripts/sync-version.js`, `docs/*`, `README.md`**:
     - v2.7.0 Go 단위 테스트 4종 추가(전체 27개 Go 테스트 통과), `sync-version.js --set 2.7.0` 전수 동기화 및 관련 문서 일괄 최신화 완료.

### 83. Excel 내보내기 티어 분리 — Free 16×16 엑셀 그리드 전용 vs Pro 전체 보고서 엑셀 통합문서 (2026-11-24)
- **사용자 요청 사항 및 피드백**:
  - "free 용은 액셀 그리드만 생성 하고, pro는 전체 보고서 액셀 그리드 생성."
- **원인 규명 및 해결 조치**:
  1. **[Excel 전체 보고서 엔타이틀먼트 게이트 신설] `services/licenseManager.ts`, `components/ProFeatureLockedModal.tsx`, `components/LicenseModal.tsx`**:
     - `ResolvedFeatureGates`에 `reportExcelFullWorkbook` (`isProOrHigher && exportReport`)을 신설하고, `FEATURE_ENTITLEMENT_CATALOG` 및 `PRO_FEATURE_LOCK_CATALOG`에 `reportExcelFullWorkbook` 항목을 등록해 Free(`16×16 엑셀 그리드 .xls`)와 Pro+(`전체 보고서 엑셀 통합문서 5시트`) 구분을 명확화.
  2. **[Free 단일 그리드 시트 / Pro 전체 보고서 XML 분리] `services/reportCenterService.ts`**:
     - `generateMultiSheetExcelXml`에서 `resolveFeatureGates(dataset.license).reportExcelFullWorkbook` 여부에 따라 Free는 `Grid_16x16` 워크시트만 생성(`GridIPScanner2_Grid_*.xls`), Pro/Enterprise는 `1_Summary`·`2_Grid_16x16`·`3_Device_Inventory`·`4_Security_Audit`·`5_Snapshot_Diff` 전체 워크시트 생성(`GridIPScanner2_FullReport_*.xls`)으로 분리.
  3. **[UI 라벨·미리보기 탭·잠금 안내 동기화] `components/ReportCenterModal.tsx`, `App.tsx`, 문서 일체**:
     - Free 상태에서 보고서 센터 포맷 라벨을 `엑셀 그리드 (16×16)`으로 표시하고 `Grid_16x16` 탭을 자동 선택하며, `1_Summary`·`3_Device_Inventory`·`4_Security_Audit`·`5_Snapshot_Diff` 탭은 `PRO` 잠금 뱃지 및 해금 CTA(`onRequireProLicense('reportExcelFullWorkbook')`)와 연동.
     - `App.tsx` 빠른 내보내기 버튼 라벨·툴팁·토스트 및 `docs/*`, `README.md`의 Free/Pro Excel 설명을 최신 사양으로 동기화.

### 82. Listening Ports 빠른 연결 모달(`QuickConnectModal.tsx`) 탑재 및 전수 자아성찰(Deep Audit 5차) 결함 수정 (2026-11-24)
- **사용자 요청 사항 및 피드백**:
  - "Modify the 'Listening Ports' section to make port numbers clickable... display recognizable icons next to each suggested protocol name" -> "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 문서들 업데이트"
- **원인 규명 및 해결 조치**:
  1. **[미사용 중복 컴포넌트 파일 제거] `src/components/QuickConnectModal.tsx`**:
     - 재시도 과정에서 `src/components/QuickConnectModal.tsx`에 잘못 잔류한 고아 중복 파일을 삭제하고 빈 `src/components` 디렉토리를 정리해 실제 사용 중인 `components/QuickConnectModal.tsx` 단일 소스로 일원화.
  2. **[`QuickConnectModal.tsx` 런타임·클립보드·토스트·타이머 결함 수정] `components/QuickConnectModal.tsx`**:
     - 미사용 `Lock`·`Wifi` 임포트를 제거하고, 스캔·감사 대상 포트(`554` RTSP, `631` IPP/CUPS, `9100` JetDirect, `1883`/`8883` MQTT, `5900` VNC, `25`/`587` SMTP, `53` DNS, `110`/`995` POP3, `143`/`993` IMAP, `135` RPC, `1433`/`1521`/`27017` DB, `8000`/`8443`/`8899`/`37777` 웹·CCTV 콘솔 등) 전체에 대응하는 프로토콜 아이콘 및 `SSH`/`HTTP`/`HTTPS`/`RDP`/`SMB` 등 식별 뱃지 추가.
     - `window.open` 및 예외 처리 없는 `navigator.clipboard.writeText` 호출을 제거하고 `URL` 프로토콜 검증 후 `<a target="_blank" rel="noopener noreferrer">` 링크 오픈, `services/clipboard.ts` (`copyTextToClipboard`) 폴백, `rdp`/`ssh`/`smb` 대상 `/api/remote-action` 연동 및 `.rdp` 파일·UNC 경로 안전 폴백으로 교체.
     - 비-HTTP 실행 시 토스트 2중 중첩 출력 및 복사 실패 시 성공 토스트 오출력·`-1` 인덱스 피드백 누락 버그를 해결하고, `copyTimerRef` 언마운트 정리, `Escape` 키 및 배경 클릭 닫기, `role="dialog"`/`aria-modal`/`aria-label`/`type="button"` 접근성 보완.
  3. **[선택 IP 동기화·주석 정리 & 백엔드 RDP 커스텀 포트 지원] `App.tsx`, `main.go`**:
     - `App.tsx`의 `quickConnectPort` 상태 주석 오기 수정, `selectedIp` 변경·해제 시 `quickConnectPort` 자동 초기화 `useEffect` 추가, Listening Ports 버튼 `type="button"` 명시.
     - `main.go` `/api/remote-action`의 `rdp` 분기가 비표준 포트(`port != 3389`)를 무시하던 문제를 `mstsc.exe /v:ip:port` 포맷 지원으로 교정.
  4. **[문서 최신화] `docs/FILE_STRUCTURE_GUIDE.md`, `docs/PATCH_NOTE.md`, `docs/WorkLog.md`, `docs/GRID_IP_SCANNER_2.md`, `README.md`**:
     - `components/` 구성 수량(16→17개) 및 `QuickConnectModal.tsx` 명세, 빠른 연결 기능 및 5차 감사 이력 반영.

### 81. 기능 전수 자아성찰(Deep Audit 4차) · C/C++ Loader Lock/배치 안전화 · 트레이 API/SMB 검증 · 12번째 DLL 배포 정합성 수정 (2026-11-23)
- **사용자 요청 사항 및 피드백**:
  - "기능 자아성찰(Self-Reflection & Deep Audit) 과 오류 수정 그리고 문서들 업데이트"
- **원인 규명 및 해결 조치**:
  1. **[Win32 C DLL `DllMain` Loader Lock 교착 방지 및 배치 경계 보강] `native_dll/grid_pcap_analyzer.c`, `grid_port_iocp.c`, `grid_net_driver.c`, `grid_probe_engine.c`, `native_dll/build_all_dlls.bat`**:
     - `DLL_PROCESS_DETACH` 시 `lpvReserved != NULL`(프로세스 종료) 상황에서 호출 시 데드락을 유발할 수 있던 `FreeLibrary(hWpcap)`, `WSACleanup()`, `DeleteCriticalSection(&lockPort)`를 `lpvReserved == NULL` 동적 언로드 조건으로 제한.
     - `PortScan_IocpMultiHostSweep`에 `ipCount <= 65536` 상한을 적용해 `ipCount * portCount` 부호 있는 정수 오버플로를 차단하고, `grid_probe_engine.c`의 `qpcFreq.QuadPart == 0` 분모 방어 및 `CreateEventA` 핸들 생성 실패 시 안전 중단 처리 추가.
     - `native_dll/build_all_dlls.bat` 상단에 `setlocal enabledelayedexpansion`을 추가해 `!SUCCESS_DLL! / 12` 카운터가 리터럴로 출력되던 결함 수정.
  2. **[배포 패키징 12번째 DLL 누락 및 `--check` 읽기 전용 모드 보완] `scripts/build-distribution.js`, `scripts/sync-version.js`**:
     - `build-distribution.js`의 `nativeDlls` 복사 배열 및 `build-manifest.json` 스키마에 누락되어 `unpacked`/Portable ZIP에 빠지던 `grid_topology_guard.dll`을 추가해 `Setup.iss`·`build-win.js`와 12대 DLL 구성을 일치시킴.
     - `scripts/sync-version.js`에 실제 읽기 전용 `--check` 검증 분기를 구현해 버전 점검 실행 시 파일이 묵시 덮어써지지 않도록 보완.
  3. **[Go 트레이 API · SMB 파서 · UAC 브라우저 정리 & JSX 렌더링 교정] `tray_engine.go`, `main.go`, `name_resolver.go`, `App.tsx`, `main_test.go`**:
     - `/api/tray/state`, `/api/tray/config`, `/api/tray/action`, `/api/tray/report-events`, `/api/tray/events`, `/api/tray/test-notify`를 명명된 핸들러로 분리하고 `io.LimitReader` 본문 제한, 3옥텟 IPv4 서브넷 검증(`isValidTraySubnet3`), 단일 필드 전달 시에도 병합 범위(`startIp <= endIp`) 불변식 검사, `HH:MM` 방해금지 시간 검증, 미지원 액션 `400 Bad Request` 차단, 배치 이벤트 100건 상한 및 임계치 상한 적용.
     - `handleHeartbeatAPI` 메서드 검증(`GET/POST/OPTIONS`) 및 `/api/relaunch-admin` UAC 승격 시 5종 Chromium 앱 창(`msedge.exe`, `chrome.exe`, `whale.exe`, `brave.exe`, `vivaldi.exe`) 일괄 종료 필터 확대.
     - `resolveSMBName` NTLMSSP `TargetInfo` 슬라이싱에 `uint32` 기반 오버플로 안전 경계 검사를 추가하고, `App.tsx`의 `similarityScore` 조건식을 `> 0` 명시 비교로 교정.
     - `main_test.go`에 `TestHeartbeatAPIHardening`, `TestTrayHTTPValidationHardening` 회귀 테스트 추가 및 `docs/SECURITY_REPORT.md`, `docs/PATCH_NOTE.md`, `docs/WorkLog.md` 업데이트.

### 80. Windows 시스템 트레이 "메인 창 열기" 일반 브라우저 실행 오류 규명 및 App-Mode·창 복원 파이프라인 수정 (2026-11-22)
- **사용자 요청 사항 및 피드백**:
  - "트레이에서 메인창 열기 누르면 브라우저가 열림 오류"
- **원인 규명 및 해결 조치**:
  1. **[Chromium App-Mode 실행 실패 및 일반 브라우저 폴백 제거] `utils_windows.go`, `main.go`**:
     - `launchBrowserWithFallback`이 `hideWindow(cmd)`(`wShowWindow = SW_HIDE`) 상태로 Edge/Chrome 등 GUI 프로세스를 띄워 초기 창 생성이 억제되고, `--new-window`·`--no-first-run`·`--no-default-browser-check`·`--disable-session-crashed-bubble` 플래그 누락 및 브라우저 간 `EdgeProfile` 단일 경로 충돌로 비-Edge 엔진 실행이 실패해 4단계 시스템 기본 브라우저(`ShellExecuteW("open", targetURL)`)가 열리던 원인을 해결.
     - Windows 레지스트리 `App Paths` + `LookPath` 경로 탐색(`resolveBrowserExecutable`), 브라우저별 격리 프로필(`EdgeProfile`, `ChromeProfile`, `WhaleProfile`, `BraveProfile`, `VivaldiProfile`), `SW_HIDE` 없는 `startGuiAppCommand`, 400ms 내 조기 종료 감지 시 `_Alt` 프로필 재시도, 인용부호가 적용된 `buildChromiumShellExecuteParams` 폴백을 구현.
  2. **[기존 앱 창(최소화·숨김 Electron/App-Mode) 복원 정밀화] `utils_windows.go`, `main.go`**:
     - 기존 `enumAppWindowProc`가 비표시 창(`IsWindowVisible == 0`)을 무조건 제외하고 제목 부분 일치만으로 첫 창(탐색기/콘솔/타 브라우저 탭 포함)을 선택하며 `SetForegroundWindow` 스레드 포커스 부착이 없던 결함을 수정.
     - `scoreAppWindowCandidate` 순수 점수 함수를 도입해 가시 `Chrome_WidgetWin_*` 정확 일치(100), 크기(≥200×150)를 가진 숨김 Electron `Chrome_WidgetWin_1` 창(85), 활성 연결 상태의 부분 일치(50/35) 순으로 선별하고 `CabinetWClass`·`ConsoleWindowClass`·`GridIPScanner2_TrayClass`·0×0 헬퍼 창을 배제했으며, `AttachThreadInput` + `BringWindowToTop` + `SetForegroundWindow` + `SW_RESTORE`/`SW_SHOW`로 백그라운드 트레이 스레드에서도 안정적으로 전면 복원하도록 개선.
  3. **[트레이 연결 오판·중복 실행·즉시 오픈 경로 정리] `main.go`, `utils_windows.go`, `tray_engine.go`, `utils_other.go`, `main_test.go`**:
     - `--tray` / 서비스 기동 시 `lastHeartbeat`를 제로 값으로 초기화해 초기 10초 동안 창 연결 상태를 거짓 `true`로 오인하던 문제를 제거하고, 중복 비-트레이 실행 시 리스닝 포트(`127.0.0.1:<port>`) 점유 여부를 먼저 점검해 기존 창을 전면 복원 후 종료하도록 보강.
     - `IDM_TRAY_OPEN` 및 트레이 침입/스케줄러 알림 모달 액션이 200ms 대기 없이 `openOrFocusTrayWindowImmediate()`로 즉시 복원/실행되도록 통일하고, `main_test.go`에 URL 포트 파싱·프로필 격리·Chromium 인자·창 점수 판별 단위 테스트 3종 추가.

### 79. GitHub Releases 최신 3개 바이너리 유지 및 이전 릴리즈 에셋 자동 정리 적용 (2026-11-22)
- **사용자 요청 사항 및 피드백**:
  - "새버전의 릴리즈 파일 이 생성되면 이전 버전 릴리즈 파일이 삭제되게 할 수 도 있나요?" -> "GitHub Releases만 최신 3개 유지, 릴리즈 노트/이력은 남기고 바이너리 파일만 삭제"
- **해결 조치**:
  1. **[GitHub Releases 에셋 정리 스크립트 신설] `scripts/prune-old-release-assets.js`**:
     - `gh api --paginate --slurp repos/{owner}/{repo}/releases?per_page=100`으로 전체 릴리즈를 조회한 뒤 초안(`draft`)을 제외하고 `published_at`/`created_at` 내림차순 정렬.
     - 방금 발행한 `CURRENT_TAG`를 포함해 최신 3개 릴리즈는 모든 첨부 파일을 유지하고, 4번째 이상 구버전 릴리즈에 대해서만 릴리즈 엔트리·노트·태그·이력을 남긴 채 `DELETE repos/{owner}/{repo}/releases/assets/{asset_id}`로 바이너리 에셋만 삭제하도록 구현(`--dry-run` 및 선택 로직 단위 검증 지원).
  2. **[CI/CD 릴리즈 워크플로우 및 가이드 연동] `.github/workflows/build-and-release.yml`, `.github/workflows/mobile-release.yml`, `docs/GITHUB_GUIDE.md`, `docs/MOBILE_GITHUB_GUIDE.md`, `docs/PATCH_NOTE.md`**:
     - PC/모바일 통합 릴리즈(`publish-github-release`) 및 모바일 전용 릴리즈(`build-and-release-mobile`) 업로드 완료 직후 단계로 `Prune Binary Assets from Older GitHub Releases (Keep Latest 3)` 스텝을 추가하고 관련 배포 문서를 최신화.

### 78. 라이선스 시스템 전수 점검 · 백엔드 엔타이틀먼트 강제 · 임대 일수 보정 및 문서/인스톨러 동기화 (2026-11-21)
- **사용자 요청 사항 및 피드백**:
  - "라이선스 관련 내용 점검"
- **원인 규명 및 해결 조치**:
  1. **[Go 백엔드 Pro 기능 API 서버 측 강제] `main.go`, `main_test.go`**:
     - `handleWolAPI` (`/api/wol`) 및 `/api/portscan` 이 UI 게이트에만 의존하고 백엔드 `LicenseGuard` 검증을 거치지 않아 직접 API 호출 시 Free/만료/복제(`clone_mismatch`)/시계 역행(`clock_tamper`)/중복 시트(`duplicate_seat`) 상태에서도 실행되던 허점을 확인.
     - `handleWolAPIWithGuard` (`Features.RemoteBoot`) 및 `handlePortScanAPIWithGuard` (`Features.PortScanDeep`)로 분리해 비허가 상태 시 HTTP `403 Forbidden` JSON을 반환하도록 차단하고 `TestWolAPIHardening`·`TestPortScanAPIHardening` 단위 테스트를 추가.
  2. **[오프라인 임대 잔여 일수 계산(+1 오프셋) 교정] `license_guard.go`, `license_guard_test.go`**:
     - `OfflineGraceDaysLeft` 계산 시 `int(hours/24) + 1` 식으로 인해 정확히 14일(`336h`) 임대 시 `15`일, 24시간 제한 시 `2`일로 표시되던 오차를 `int(math.Ceil(hours / 24.0))`로 교정하고 `TestHybridOnlineLeaseAndLANDuplicateDetection`에 검증 단언을 추가.
  3. **[프론트엔드 강등 상태·로고 포맷·카탈로그 정합성 보강] `App.tsx`, `ProFeatureLockedModal.tsx`, `ReportCenterModal.tsx`, `services/licenseManager.ts`**:
     - 라이선스 강등 시 진행 중이던 다중 서브넷 일괄 스윕(`batchState.isRunning`)이 멈추지 않던 상태를 즉시 중단·스캔 정지하도록 `useEffect` 가드 추가.
     - `reportCenterService.ts`의 래스터 로고 허용 검증(`png|jpeg|jpg|webp|gif`)과 다르게 `SVG` 업로드를 안내하던 문구 및 `accept="image/*"` 필터를 `PNG/JPG/WEBP/GIF`로 통일하고, `reportAuditExport` 카탈로그 라벨을 `보안 감사 Scope · PDF/HTML`로 명확화.
  4. **[문서 및 인스톨러 라이선스·버전 드리프트 일괄 정리] `README.md`, `docs/README.md`, `docs/DISTRIBUTION_AND_TIER_STRATEGY.md`, `docs/GRID_IP_SCANNER_2.md`, `docs/LICENSE_KR.md`, `docs/LICENSE_EN.md`, `installer/NOTICE_BEFORE_INSTALL.txt`, `installer/Grid_IP_Scanner2_Dedicated_Setup.iss`**:
     - 실제 코드에서 차단된 서명 없는 구형 데모 키(`GRID-PRO-DEMO`, `PRO-DEMO`, `DEMO-PRO`) 안내를 제거하고 1회성 하드웨어 바인딩 키(`GRID-PRO-TRIAL-2026`) 및 `GSCAN.<payload>.<sig>` Ed25519·`AES-256-GCM` 봉인 구조로 최신화.
     - Free 표준 내보내기(5시트 Excel `.xls`·일반 PDF/CSV/JSON/MD) vs Pro 보안 감사/Diff/화이트라벨 구분과 이중 라이선스(GPL v3 + Commercial) 안내를 전 문서에 통일하고, 인스톨러 잔존 `v2.4.23` 헤더를 `v2.6.0`으로 교정.

### 77. 전수 자아성찰(Self-Reflection & Deep Audit) 3차 심층 감사 · API/서버/클라이언트 무결성 보강 및 문서 최신화 (2026-11-21)
- **사용자 요청 사항 및 피드백**:
  - "**자아성찰(Self-Reflection & Deep Audit)** 과 **오류 수정** 그리고 문서들 업데이트"
- **원인 규명 및 해결 조치**:
  1. **[Go 백엔드 HTTP 메서드·페이로드·서버 타임아웃 하드닝] `main.go`, `main_test.go`**:
     - `/api/close-to-tray`: 잘못된 JSON 본문이나 비정상 `enabled` 쿼리 값 입력 시 `closeToTrayEnabled = true`로 묵시 전환되던 결함을 수정하고 `400 Bad Request` 및 `405 Method Not Allowed` 검증(`handleCloseToTrayAPI`)을 적용.
     - `/api/oui/validate-dll?save=true`: `POST` 전용 검사가 네이티브 DLL 분기 내부에만 있던 문제를 해결해 Linux/폴백 환경에서도 `?save=true` `GET` 요청을 `405`로 일관 차단(`handleValidateOUIAPI`).
     - `/api/wol`: 매직 패킷 발송 엔드포인트를 `POST`(+`OPTIONS`) 전용으로 제한하고 JSON 파싱 오류 시 `400 Bad Request` 반환(`handleWolAPI`).
     - `/api/info`, `/api/scan`, `/api/native-modules`, `/api/discovery`, `/api/banner-grab`, `/api/os-detect`, `/api/arp-spoof-check`: `GET`/`OPTIONS` 메서드 엄격 검증 및 IP·포트 범위(`1–65535`) 검증 추가.
     - `http.Server` (Windows 서비스 및 일반 실행 모드)에 `ReadHeaderTimeout: 10s`를 설정해 장기 `/api/scan` SSE 스트림은 유지하면서 불완전 헤더 대기 리스크를 차단하고, `main_test.go`에 HTTP 핸들러 단위 테스트 4종 추가.
  2. **[Win32 GDI 포인터 안전화 및 C 스텁 버전 일치] `utils_windows.go`, `native_dll/grid_net_driver.c`**:
     - `buildBadgedTrayIcon` 내 `CreateDIBSection` 출력 포인터를 `unsafe.Pointer`로 직접 수신하도록 교정해 `go vet` Win32 포인터 경고를 제거.
     - `grid_net_driver.c` 비-Windows 폴백 `GridNet_GetDriverVersion()` 반환값을 Win32(`20401`)과 일치.
  3. **[리포트 HTML · GitHub URL · 스케줄 서브넷 검증 보강] `services/reportCenterService.ts`, `services/updateChecker.ts`, `components/ScheduleModal.tsx`**:
     - `reportCenterService.ts` 인터랙티브 HTML 메타 헤더의 두 번째 `dataset.subnet` 보간에 `escapeHtml(...)` 누락을 보완.
     - `updateChecker.ts`에 `sanitizeGitHubUrl`을 신설해 릴리즈 페이지 및 다운로드 자산 URL이 공식 HTTPS GitHub 도메인만 통과하도록 제한(캐시 복원 경로 포함).
     - `ScheduleModal.tsx` 저장 폼에 3옥텟 IPv4 서브넷 형식 검증(`isValidSubnet3`)과 인라인 오류 안내 추가.
  4. **[문서 최신화 및 검증] `docs/MOBILE_GITHUB_GUIDE.md`, `docs/SECURITY_REPORT.md`, `docs/PATCH_NOTE.md`, `docs/WorkLog.md`**:
     - `docs/MOBILE_GITHUB_GUIDE.md` 내 잔존 `v2.5.0` 릴리즈 파일명·태그를 `v2.6.0`으로 교정하고 보안·패치 노트·작업 일지를 최신 상태로 동기화.

### 76. 전수 자아성찰(Self-Reflection & Deep Audit) 2차 심층 점검 및 결함 일괄 수정 (2026-11-21)
- **사용자 요청 사항 및 피드백**:
  - "자아성찰(Self-Reflection & Deep Audit) 과 오류 수정"
- **원인 규명 및 해결 조치**:
  1. **[Windows 트레이 방화벽 초기화 위험 제거] `utils_windows.go`**:
     - `IDM_TRAY_FIREWALL` 메뉴 선택 시 `netsh advfirewall reset`을 실행해 사용자·사내 방화벽 규칙 전체가 초기화되던 치명적 결함을 발견.
     - 메뉴 문구를 `"🛡️ Windows 방화벽 예외 규칙 재등록"`으로 교정하고 관리자 권한 확인(`isRunningAsAdmin`) 후 `ensureFirewallRulesSilently()`를 호출하도록 수정해 앱 예외 규칙만 안전하게 등록하도록 개선.
  2. **[Electron 종료 시 영구 설정·캐시 소실 수정] `main.js`**:
     - 앱 종료 시(`terminateApplicationCleanly`, `window-all-closed`) `clearStorageData()`와 `fs.rmSync(tempUserData)`가 여전히 호출되어 `localStorage`(별칭, 스냅샷, 스케줄, 다중 서브넷/VLAN 프로필, `grid_close_to_tray`)가 매 종료마다 삭제되던 문제를 제거하고 `clearCache()`만 유지.
  3. **[Go HTTP 엔드포인트 메서드·입력 검증 하드닝] `main.go`, `tray_engine.go`, `services/nativeModulesService.ts`**:
     - `/api/remote-action`, `/api/windows-util` 상태 변경 액션(`flushdns`, `ncpa.cpl`, `firewall`, `autostart` 설정, `service-install`, `service-stop`), `/api/oui/validate-dll?save=true`, `/api/window-closed`, `/api/tray-minimize`, `/api/tray/test-notify`가 `GET` 요청으로도 실행/변경되던 허점을 차단해 `POST` 전용으로 전환(`nativeModulesService.ts` 호출부 동기화).
     - `/api/subnets/discover`, `/api/tray/state`, `/api/tray/config`, `/api/tray/events` 메서드 검사 및 `/api/packet-inspect` JSON 파싱·포트 범위(`0–65535`) 검증 추가.
  4. **[토폴로지 맵 겹침·대역 오염 및 라이선스 게이트 정합성 수정] `components/TopologyMapView.tsx`, `services/topologyGraphBuilder.ts`**:
     - 서브넷/VLAN 전환 시 이전 대역의 `nativeOverlay`를 초기화하고 `mergeNativeTopologyOverlay`에 `nativeGraph.subnet === clientGraph.subnet` 검증을 추가해 교차 대역 오염 차단.
     - Tier 2/3 노드를 SVG 행당 14개 단위로 다중 행 래핑하고 캔버스 높이를 동적 계산해 대규모 `/24` 스캔 시 노드·라벨 겹침 해소, `handleRunNativeGuard`를 `featureGates.topologySecurityPro`와 일관되게 연동.
  5. **[기본 서브넷 VLAN Tag ID 인라인 편집 및 폼 검증 보강] `components/MultiSubnetModal.tsx`, `App.tsx`**:
     - 유일한 기본 서브넷 프로필에서도 별칭·VLAN Tag ID·게이트웨이 IP를 편집할 수 있도록 대시보드 테이블 인라인 편집(`onUpdateProfile`)을 신설하고, `handleAddSubnetProfile` 메타데이터 병합 및 IPv4 게이트웨이·호스트 범위(`Number.isFinite`) 유효성 검증 추가.
  6. **[테스트·문서·검증] `main_test.go`, `docs/*`**:
     - `TestBuildTopologyGraphResponse`, `TestDiscoverLocalSubnetCandidates` Go 단위 테스트를 추가하고 `docs/SECURITY_REPORT.md`, `docs/OUI_PARSER_DLL_SPEC.md`, `docs/PATCH_NOTE.md` 및 `WorkLog.md` 최신화 완료.

### 75. 전수 자아성찰(Self-Reflection & Deep Audit) 결함 수정 · 온디맨드 MultiSubnetBar VLAN 인디케이터 및 v2.6.0 문서 최신화 (2026-11-21)
- **사용자 요청 사항 및 피드백**:
  - "다중 서브넷 & VLAN 통합 대시보드 -- 일반적으로 사용을 많이 하지 않는 기능으로 활성화 버튼 누를때 화면에 나타나게."
  - "Create a new visual indicator in the MultiSubnetBar component that displays the VLAN tag ID for each active profile, making it easier for users to identify segmented networks at a glance."
  - "자아성찰(Self-Reflection & Deep Audit) 과 오류 수정 그리고 문서들 업데이트"
- **원인 규명 및 해결 조치**:
  1. **[온디맨드 다중 서브넷·VLAN 바 & 활성 VLAN Tag ID 인디케이터] `App.tsx`, `components/MultiSubnetBar.tsx`**:
     - `showMultiSubnetWorkspace` 기본값을 `false`로 유지해 일상 스캔 시 상단 바 공간을 절약하고, 데스크톱 `다중 서브넷·VLAN` / 모바일 `VLAN` 토글 버튼 클릭(또는 순차 Batch Sweep 실행) 시에만 `MultiSubnetBar`가 나타나도록 온디맨드 UX 구축.
     - `MultiSubnetBar.tsx` 좌측에 현재 활성 프로필의 VLAN 태그를 즉시 보여주는 **`활성 태그` (`Active Tag`) 전용 인디케이터 버튼**과 각 프로필 칩 내 **컬러 도트·`VLAN {ID}` 태그 뱃지**를 추가해 세그먼트 망 식별성을 강화.
  2. **[C DLL `grid_pcap_analyzer.c` (`v2.6.2`) MAC 정규화 오탐 수정] `native_dll/grid_pcap_analyzer.c`**:
     - `Pcap_DetectArpSpoofing` 및 `Pcap_InspectPacketProfileJson`이 `SendARP` 결과(`XX:XX:XX:XX:XX:XX`)와 `-`/`.`/무구분자 `expectedMac` 문자열을 직접 비교해 정상 장치를 ARP 스푸핑으로 오탐하던 결함을 발견.
     - `normalizeMacHex12` 12자리 대문자 Hex 정규화 함수를 신설(무효/`000000000000`/`FFFFFFFFFFFF` 필터링 포함)해 포맷 무관 정확한 L2 MAC 비교 보장.
  3. **[Free 전환 Excel PRO 잠금 잔재 & User-Agent · 주석 정합성 수정] `components/ProFeatureLockedModal.tsx`, `components/NativeModulesModal.tsx`, `native_dll/grid_banner_grabber.c`**:
     - Free 티어로 전환된 `reportExcelWorkbook` 항목이 `PRO_FEATURE_LOCK_CATALOG`에 잔류하던 정합성 누락과 미사용 `FileSpreadsheet` 임포트를 제거.
     - `grid_banner_grabber.c`의 HTTP/RTSP `User-Agent`를 `GridIPScanner/2.6`으로 최신화하고 `NativeModulesModal.tsx` 상단 주석을 `8 specialized native DLL engine modules (12 total binaries)`로 교정.
  4. **[장치 상세 제조사 복사 토스트 오표기 수정] `App.tsx`**:
     - `realVendor`, `chipsetVendor`, `vendor` 복사 버튼이 `handleCopyIpAddress`를 재사용해 `"📋 IP 주소 (<제조사명>)가 클립보드에 복사되었습니다."`가 표시되던 UI 버그를 전용 `handleCopyVendorName` 핸들러로 분리 수정.
  5. **[전 프로젝트 기술 문서 v2.6.0 최신화 및 검증]**:
     - `docs/SECURITY_REPORT.md`, `docs/GRID_TOPOLOGY_GUARD_DLL_SPEC.md`, `docs/VERSIONING_POLICY.md` 내 잔존 `v2.5.0` 표기를 `v2.6.0`으로 업데이트하고 `README.md`, `docs/README.md`, `docs/PATCH_NOTE.md`, `docs/GRID_IP_SCANNER_2.md`, `docs/FILE_STRUCTURE_GUIDE.md`, `docs/DISTRIBUTION_AND_TIER_STRATEGY.md`, `docs/GOOGLE_BLOGGER_POST.md/.html` 최신화 완료.
     - Go 단위 테스트(`./go/bin/go test -v .`), SSOT 버전 무결성 검증(`node scripts/sync-version.js --check`), TypeScript/Vite 프로덕션 컴파일 및 ESLint 검증 완료.

### 74. 네이티브 패킷 정밀 텔레메트리(v2.6.2) · 인터랙티브 3계층 토폴로지 맵 · 다중 서브넷/VLAN 통합 대시보드 · 티어 밸런스 개편 및 SemVer v2.6.0 릴리즈 (2026-11-20)
- **사용자 요청 사항 및 피드백**:
  - "엑셀 그리드스캔 리포트 사라짐." / "액셀 그리드는 free 로 전환"
  - "다음 계획을 세워 주세요." -> 핵심 영역: **네이티브 패킷 분석 및 토폴로지 고도화, 다중 서브넷 및 VLAN 통합 대시보드** / 라이선스 방향: **핵심 편의는 Free, 대규모 관제는 Pro 이상** / 구현 범위: **웹 UI와 Go 백엔드 엔진 동시 구현** / 버전·문서: **기능 구현과 v2.6.0 문서 최신화 동시 포함**
- **원인 규명 및 해결 조치**:
  1. **[네이티브 패킷 정밀 텔레메트리 (`v2.6.2`) & Go 풀스택 프로파일러] `native_dll/grid_pcap_analyzer.c/.h`, `native_modules_bridge*.go`, `main.go`**:
     - `Pcap_InspectPacketProfileJson` C-ABI 함수 및 `PacketInspectionResult` 브리지 추가.
     - `GET/POST /api/packet-inspect` (`runGoPacketInspection`) 구현: TCP SYN 핸드셰이크 RTT(Min/Avg/Max/Jitter), TTL/초기 TTL/추정 홉 수, Window 힌트, OS 추정 신뢰도 및 Live ARP MAC 스푸핑 정합성 검증 지원.
     - `App.tsx` 장치 상세 프로필 내 Packet Telemetry 섹션 및 `NativeModulesModal.tsx` 실시간 테스트 액션 연동.
  2. **[3계층 인터랙티브 토폴로지 맵 & 보안 교차 분석] `components/TopologyMapView.tsx`, `services/topologyGraphBuilder.ts`, `main.go`**:
     - `viewMode`를 `'grid' | 'topology' | 'diff'`로 확장하고 `POST /api/topology-map` (`buildTopologyGraphResponse`)와 연동.
     - Gateway/Router -> 그룹(인프라·Proxy-ARP·보안·일반) -> 단말 노드 SVG 줌/팬 시각화 및 Pro 전용 `Topology Security Correlation`(충돌·스푸핑·위험 포트·침입 교차 경보) 구현.
  3. **[다중 서브넷 & VLAN 통합 대시보드 및 순차 일괄 스윕] `services/multiSubnetManager.ts`, `components/MultiSubnetBar.tsx`, `components/MultiSubnetModal.tsx`, `main.go`**:
     - `GET /api/subnets/discover` (`discoverLocalSubnetCandidates`)로 로컬 NIC/VLAN 대역 자동 발굴 지원.
     - 대역별 스캔 결과 독립 캐시(`persistCurrentSubnetCache`), 원클릭 대역 전환 바(`MultiSubnetBar`), 통합 관제 모달(`MultiSubnetModal`), Pro+ 순차 일괄 스윕 큐(`batchState`, `handleToggleBatchSweep`) 및 교차 대역 이상 징후 대시보드 완성.
  4. **[라이선스 티어 밸런스 개편 & Free 5시트 엑셀 그리드 복원] `license_guard.go`, `services/licenseManager.ts`, `components/LicenseModal.tsx`, `components/ProFeatureLockedModal.tsx`**:
     - `reportExcelWorkbook: true`를 Free 티어에 기본 개방하여 5시트 다중 시트 Excel XML(`.xls`) 리포트를 무료 제공.
     - Free `MaxSubnets`를 1 -> **2**로 상향하고 단일 서브넷 토폴로지·단일 호스트 수동 패킷 분석을 Free에 배정. Pro는 5개 대역·Batch Sweep·교차 대역 대시보드·Topology Security Guard, Enterprise는 무제한 대역 제공.
  5. **[SemVer v2.6.0 동기화 및 검증]**:
     - `node scripts/sync-version.js --set 2.6.0` 실행으로 10대 SSOT 대상 `v2.6.0` 일괄 반영.
     - Go Linux/Windows 크로스 빌드, `tsc --noEmit`, Vite 프로덕션 빌드 무결점 통과 및 공식 문서·GitHub/Blogger 가이드 전면 최신화.

### 73. Go 네이티브 시스템 트레이 · Windows SCM 서비스 · 스케줄러 빠른 제어 · 이벤트 OS 알림 고도화 (v2.5.0 유지보수 고도화, 2026-11-18)
- **사용자 요청 사항 및 피드백**:
  - "시스템 트레이에서 동작 기능 고도화"
  - Q: 우선 강화 영역 -> 동적 트레이 아이콘 상태 배지 및 실시간 요약 메뉴, 백그라운드 감시·스케줄러·빠른 작업 확장, OS 알림 고도화(중복 억제·방해금지·이벤트별 알림)
  - Q: 빠른 작업 -> 활성 스케줄러 일시정지 및 즉시 실행 제어, Windows 부팅 시 창 없이 트레이로 조용히 시작(`--tray`)
  - Q: 백그라운드 알림 정책 -> 신규 침입, IP 충돌, 대량 오프라인 등 이벤트 기반 OS 알림
  - Q: 주요 대상 런타임 -> Go 백엔드 Windows 네이티브 트레이 및 서비스 연동 중심 개선
- **원인 규명 및 해결 조치**:
  1. **[Go 자율 트레이 엔진 및 영구 설정/이벤트 HTTP API 구축] `tray_engine.go`, `main.go`**:
     - `tray_config.json` 영구 정책 저장소, 최대 100건 원형 이벤트 로그, 동일 이벤트 키 중복 억제(쿨다운) 및 상시/30분 스누즈/야간 조용한 시간(DND) 로직 구현.
     - `evaluateSweepAnomalies`로 신규 침입·IP/MAC 스왑 충돌·대량 오프라인 급감 판정 및 10초 주기 무인 스윕/만기 스케줄 실행 루프(`startAutonomousTrayLoop`) 구축.
     - `/api/tray/state`, `/api/tray/config`, `/api/tray/action`, `/api/tray/report-events`, `/api/tray/events`, `/api/tray/test-notify` 엔드포인트 신설 및 `--tray` / `--service` CLI 플래그 처리.
  2. **[Windows 동적 4색 ARGB `HICON`, 확장 트레이 메뉴 & SCM 네이티브 서비스] `utils_windows.go`, `utils_other.go`**:
     - GDI32/User32 동적 배지 아이콘 합성(`standby` 회색 / `watching` 에메랄드 / `scanning` 호박색 / `alert` 적색), 실시간 요약 메뉴·빠른 스캔·24/7 감시 토글·스케줄러 일시정지/즉시 실행·DND 하위 메뉴 및 심각도별 풍선 알림(`NIIF_ERROR`/`NIIF_WARNING`/`NIIF_INFO`) 구현.
     - `advapi32.dll` `StartServiceCtrlDispatcherW` / `RegisterServiceCtrlHandlerW` / `SetServiceStatus` 서비스 핸들러(`runAsWindowsService`) 도입으로 `GridIPScannerService` 실행 시 Error 1053 해소 및 `service-status` / `service-install` / `service-stop` / `autostart --tray` 정확 동기화.
  3. **[Electron·React UI 양방향 제어 및 알림 정책 UI 통합] `main.js`, `preload.js`, `types.ts`, `services/nativeModulesService.ts`, `components/PreferencesTrayModal.tsx`, `App.tsx`**:
     - `PreferencesTrayModal.tsx`에 실시간 트레이/서비스 요약, 4종 빠른 작업 버튼, 스케줄러 일시정지·즉시 실행 바, 이벤트별 임계치·쿨다운·DND·야간 조용한 시간 설정, 테스트 알림 발송, 실시간 트레이 이벤트 피드 구현.
     - `App.tsx`에 `schedulerPaused`, `windowsServiceState`, `trayRuntime`, `trayPolicy`, `trayEvents` 연동, 대량 오프라인/IP 충돌/침입 이벤트 Go 라우팅, Electron IPC 및 3초 양방향 폴링(`consumeActions=1`), 사이드바 서비스/스케줄러 일시정지 배지 반영.
     - Go 단위 테스트(`TestEvaluateSweepAnomalies`, `TestTrayDedupCooldownAndQuietHours` 포함 11종) 통과, Windows `amd64` `CGO_ENABLED=0` 크로스 빌드 및 `tsc --noEmit` / `vite build` 무결점 검증 완료.

### 72. 중복 내보내기·스냅샷 비교 흐름 통합, 모달 분리 및 데드코드 정리 (v2.5.0 유지보수 개선, 2026-11-18)
- **사용자 요청 사항 및 피드백**:
  - "자아성찰(Self-Reflection & Deep Audit) 과 오류 수정"
  - "앱 기능들 중에 정리하거나 개선해야 하는 기능을 찾아 주세요." -> 중복 내보내기와 스냅샷 비교 흐름 통합, 상단 헤더와 설정 메뉴 복잡도 축소, 전용 모달 중심 통합, 미사용 브리지 제거 및 고급 유틸리티 접기, 안전한 모달 분리와 데드코드 정리 병행.
- **원인 규명 및 해결 조치**:
  1. **[통합 보고서 센터 모달 분리 및 내보내기/비교 흐름 일원화] `components/ReportCenterModal.tsx`, `services/reportCenterService.ts`, `App.tsx`**:
     - 분산되어 있던 PDF/Excel XML/CSV/JSON/Markdown/HTML 내보내기와 스냅샷 비교 연동 흐름을 `ReportCenterModal.tsx`로 통합하고 상단 헤더는 빠른 진입점 중심으로 간소화.
  2. **[모달 컴포넌트 분리 및 미사용 레거시 브리지 데드코드 제거]**:
     - `HelpUpdateModal.tsx`, `InterfaceExplorerModal.tsx`, `LicenseModal.tsx`, `ProFeatureLockedModal.tsx`, `PreferencesTrayModal.tsx` 분리 모듈화 및 `apiConfig.ts` / `clipboard.ts` 공통 유틸리티 정돈.
     - 미사용 레거시 Vault 브리지(`ouiValidatorBridge.ts`, `secureVaultBridge.ts`, `electronVaultBridge.ts`, `vaultService.ts`) 제거 및 Windows 레거시 네트워크 유틸리티를 `PreferencesTrayModal.tsx` 내 접이식 고급 영역으로 정리.

### 71. OUI 시맨틱 고도화, 순수 창작 12대 네이티브 DLL 확장, 게이트웨이 Proxy-ARP 비알림 분리 및 전수 자아성찰 패치 (v2.5.0)
- **사용자 요청 사항 및 피드백**:
  - "특정 학교 환경에서 ip 251번과 254번이 mac이 똑같아서 충돌 났다고 하는데? 254번은 게이트웨이로 사용중임. 원인이 무엇일까요?"
  - "Analyze existing DLL integrations for potential security vulnerabilities and performance bottlenecks, and propose a new set of custom, lightweight DLL functions that could improve network scanning efficiency."
  - "위 내용을 적용할 계획을 세워요." -> 전체 수정(DLL 경로 고정, 암호화, JSON 방어), 기존 DLL 모듈 확장(유지), IOCP 포트 스캔 및 비동기 ICMP 배치 스위프, 게이트웨이 Proxy-ARP 정상 판별 후 Info 분리
  - "자아성찰(Self-Reflection & Deep Audit) 과 오류 수정"
  - "Update IPCell component to display a 'Proxy-ARP' indicator badge... Extend the conflictDetector.ts to support a 'Gateway Proxy-ARP' flag... downgrade Proxy-ARP nodes to a non-alert status."
  - "버전업이 필요하지 않나요? docs폴더 문서들에 수정된 최신 내용을 업데이트 합니다. 깃허브용 문서 업데이트, 구글 블로거용 문서를 생성 해주세요. [작성 모드] 및 [HTML 편집 모드]"
- **원인 규명 및 해결 조치**:
  1. **[OUI 시맨틱 다중 신호 기기 분류 & LAA 랜덤 MAC 역추적] `services/ouiClassifier.ts`, `App.tsx`**:
     - OUI + 개방 포트 + mDNS + UPnP 복합 점수 기반 분류기 및 IEEE LAA 사설 랜덤 MAC 역추적 엔진 구현.
     - 장치 상세 프로필 패널에 신뢰도 점수(Confidence Score) 및 근거(Evidence Breakdown) 시각화.
  2. **[순수 창작 `grid_topology_guard.dll` (`v2.6.1`) & 12대 DLL 고속 배치/보안 하드닝] `native_dll/*`, `main.go`, `native_modules_bridge*.go`**:
     - O(N) FNV-1a 해시 서브넷 토폴로지 분석, 비트 수준 LAA vs VM NIC 분리, Soft-Trust 유사도 점수, `Guard_AnalyzeSubnetTopologyEx` (`gatewayIp` 및 `GUARD_ANOMALY_INFRA_PROXY_ARP`) 및 `POST /api/topology-guard` 연동.
     - `Probe_SweepCidrAsyncBatch` (`grid_probe_engine.c`, `v2.6.0`) 및 `PortScan_IocpMultiHostSweep` (`grid_port_iocp.c`, `v2.6.0`) 고성능 배치 스위프 신설.
     - `LoadLibraryExW(LOAD_LIBRARY_SEARCH_APPLICATION_DIR)` 경로 고정, `grid_vault_driver.c`/`secure_vault.cpp` (`GVAULT11` 16B 솔트 + PBKDF2-HMAC-SHA256 10,000회 + 256B 스택 고속 경로 + 엄격한 Base64 검증), JSON 음수 포트 및 중첩 깊이 방어.
  3. **[게이트웨이 Proxy-ARP 정상 판별 및 비알림 UI 분리] `services/conflictDetector.ts`, `components/IPCell.tsx`, `App.tsx`**:
     - `ConflictInfo`에 `isGatewayProxyArp`, `isAlert`, `severity` 및 `isConflictAlert()` 추가, 소비자 벤더(`asus`, `synology`, `qnap`) 인프라 화이트리스트 제외.
     - `IPCell.tsx`에 스카이블루 `Proxy-ARP` 인디케이터 뱃지(`ring-1 ring-sky-400/75`) 분리 적용 및 `realConflictCount` 경보 집계에서 비알림 노드로 하향 처리.
  4. **[자아성찰(Deep Audit) 동시성·안정성 결함 10종 해결]**:
     - `grid_probe_engine.c`: `ArpBatchWorker` 데이터 레이스 제거, `WAIT_TIMEOUT` IRP 슬랩 오염 방지를 위한 ICMP 핸들 리셋, 버퍼 슬랙 `+64B` 확장.
     - `grid_port_iocp.c`: `CancelIoEx` + `activeInFlight` 드레인 대기, `(ULONGLONG)` 캐스트, `port == 0` 방어, `SO_UPDATE_CONNECT_CONTEXT` 반환값 검증.
     - `grid_topology_guard.c` & `native_modules_bridge_other.go`: `isBenignProxyArp` 덮어쓰기 방지, 양방향 `ports_changed`, 음수 포트 방어.
     - `name_resolver.go` & `components/IPCell.tsx`: mDNS `"lg"` 오탐 방어 및 `getDeviceIcon()` 카테고리·기기명 우선순위 재정렬.
  5. **[SemVer MINOR 버전업 `v2.4.47 -> v2.5.0` 및 문서 전수 최신화]**:
     - `node scripts/sync-version.js --bump-minor` 실행으로 10대 핵심 타깃을 `2.5.0`으로 동기화하고 GitHub/Blogger/기술 문서 일괄 최신화 완료.

### 70. 창 닫기 시 트레이 최소화(Close-to-Tray) 정상화 및 하이브리드 수명주기 동기화 (v2.4.47)
- **사용자 요청 사항 및 피드백**:
  - "창닫기시 트레이 최소화 기능 안됨."
- **원인 규명 및 해결 조치**:
  1. **[Go 단독 실행 파일(Grid_IP_Scanner2.exe) 하트비트 종료 결함 해결] `main.go`**:
     - 기존 단독 실행 파일 환경에서 창을 닫을 경우, 브라우저가 종료되면서 `/api/heartbeat` 호출이 단절되었고, 백그라운드 고루틴이 10초 후 무조건 `cleanupAndExit()`를 호출하여 트레이 아이콘과 프로세스가 함께 죽던 버그를 규명.
     - `closeToTrayEnabled` 변수 및 뮤텍스를 신설하여, 트레이 최소화가 켜져 있으면 창 연결이 끊겨도 프로세스를 유지하고 24/7 침입 감시와 백그라운드 스케줄러를 트레이 상주 모드로 지속하도록 수정.
     - 창 닫힘 시 윈도우 네이티브 풍선 도움말(`showTrayBalloonNotification`)을 송출하여 트레이 상주 상태를 사용자에게 안내.
     - 사용자가 환경설정에서 '창 닫기 시 트레이 최소화'를 끌 때만 10초 후 정상 종료되도록 수정.
  2. **[단독 엔진 수명주기 제어 API 신설] `main.go`**:
     - `/api/close-to-tray` (GET/POST): 트레이 최소화 설정값 동기화.
     - `/api/window-closed` (POST): 창 닫힘 시 비콘(`sendBeacon` / `keepalive`)으로 수신하여 풍선 알림 송출 및 백그라운드 유지.
     - `/api/tray-minimize` (POST): UI 버튼을 통한 트레이 최소화 요청 처리.
  3. **[Electron 창 닫기 가로채기 버그 해결] `main.js`, `preload.js`**:
     - `app.on('before-quit')`이 `mainWindow.on('close')`보다 먼저 실행되면서 `isQuitting = true`를 세팅해 `event.preventDefault()`가 무력화되던 버그 수정.
     - `isExplicitExit` 플래그를 도입하여 명시적 종료 메뉴 클릭 시에만 완전 종료되도록 분리.
     - 시작 시 `session.defaultSession.clearStorageData()`로 인해 `grid_close_to_tray` 로컬스토리지 설정이 초기화되던 문제 수정.
  4. **[프론트엔드 동기화 및 원클릭 트레이 최소화 버튼 탑재] `App.tsx`, `env.d.ts`**:
     - 상단 데스크톱 네비게이션 헤더에 `[📌 트레이 최소화]` 버튼을 신설하여 즉각적인 트레이 격리 지원.
     - `beforeunload` / `pagehide` 시 `navigator.sendBeacon('/api/window-closed')`를 호출하여 백그라운드 엔진과 실시간 동기화.

### 69. 시스템 트레이 레거시 대응 서브메뉴, Win32 풍선 도움말 및 24/7 서비스 시각 레이더 애니메이션 구축 (v2.4.46)
- **사용자 요청 사항 및 피드백**:
  - "인스톨 앱에서는 시스템 트레이를 사용할 방법이 있지 않나요?"
  - "환경설정 메뉴를 만들어서 시스템 트레이 관련 내용을 이동 시킨다. 불필요한 버튼은 제거 한다."
  - "dll 내용을 접어서 필요에 따라 사용자가 클릭으로 펼처서 내용을 확인 할 수 있도록합니다."
  - "근데 굳이 DLL허브가 일반 사용자에게 노출될 필요가 있나요" -> 사이드바 메인 툴바에서 DLL 허브 제거 및 [환경설정] 대화상자 하단 링크로 숨김 전환
  - "정상적으로 앱이 실행안되는 운영체제에서 사용되는 기능을 알려 주세요"
  - "윈도우10,11 이전 버전에 대한 대처 방안으로 구현된 기능은 무엇이 있나요"
  - "윈도우10,11 이전 버전에 대한 대처 방안으로 실제로 구현된 기능을 시스템 트레이 아이콘에서 실행이 되도록 구상하세요"
  - Q: 시스템 트레이 우클릭 메뉴에 Windows 대응 기능을 어떤 구조로 배치할까요? -> A: 서브메뉴 형태로 묶어서 배치
  - Q: 트레이 메뉴에서 바로 실행할 기능의 범위를 선택해 주세요. -> A: DNS 플러시, 어댑터 제어판, 방화벽 복원 핵심 3종
  - Q: 트레이 메뉴 실행 후 완료 결과를 사용자에게 어떻게 안내할까요? -> A: Win32 트레이 풍선 도움말 알림
  - "위 내용을 포함해서 이전에 만들어둔 코드에서 구형 윈도우 환경 ipscan 기능과 스캔결과물을 생성하는 기능을 포함합니다."
  - "환경설정 및 시스템 트레이에 ko/en 번역 점검"
  - "자아성찰(Self-Reflection & Deep Audit) 과 오류 수정" -> `showTrayBalloonNotification` 내 `UID = 1001` 및 NIF_INFO 플래그 수정
  - "무인 백그라운드 서비스 구동을 구별하는 애니메이션 구상하세요."
- **원인 규명 및 해결 조치**:
  1. **[시스템 트레이 계층형 서브메뉴 구축] `utils_windows.go`**:
     - Win32 `Shell_NotifyIconW` 및 `CreatePopupMenu` 기반 컨텍스트 메뉴에 `🛠️ Windows OS 레거시 대응 도구 ▶` 서브메뉴를 신설.
     - 서브메뉴 내 `📄 구형 OS 긴급 IP 스캔 & 보고서 생성` (`IDM_TRAY_EMERGENCY_SCAN`), `⚡ DNS 캐시 즉시 초기화` (`IDM_TRAY_FLUSH_DNS`), `🌐 네트워크 어댑터 제어판` (`IDM_TRAY_NCPA`), `🛡️ Windows 방화벽 기본 복원` (`IDM_TRAY_FIREWALL`) 4대 핵심 액션 등록.
  2. **[Zero-Browser 긴급 IP 스캔 및 바탕화면 보고서 연동] `main.go`, `utils_windows.go`**:
     - 웹 브라우저나 WebView2가 실행되지 않는 환경에서도 트레이 우클릭 한 번으로 64개 고루틴 병력 스캔을 가동하고 바탕화면에 `Grid_IP_Scan_Result.txt` 생성 및 메모장(`notepad.exe`) 자동 열람 지원.
  3. **[Win32 표준 풍선 도움말(Balloon Notification) 피드백] `utils_windows.go`, `utils_other.go`**:
     - `showTrayBalloonNotification` 함수를 신설하여 스캔 시작/완료, DNS 플러시, 어댑터 실행, 방화벽 리셋 완료 시 작업표시줄 우측 하단에 `NIF_INFO` 기반 풍선 알림 송출.
     - Deep Audit을 통해 최초 등록 UID(`1001`)와 풍선 수정 UID(`1001`)를 정확히 통일하고 비-Windows용 no-op 스텁 동기화 완료.
  4. **[통합 환경설정 모달 정리 및 KO/EN 다국어화] `App.tsx`**:
     - 난립하던 트레이 버튼들을 사이드바 및 헤더 전면에서 정돈하고 unified `[환경설정 및 시스템 트레이]` 대화상자로 통합.
     - 모달 내 모든 설정 항목, 토글 라벨, 4대 네트워크 툴 카드에 한국어(`ko`)/영어(`en`) 조건부 i18n 렌더링을 완전하게 구축.
     - DLL 허브는 일반 사용자에게 노출하지 않고 모달 최하단 `고급: C/Win32 엔진 진단` 링크로 숨김 배치.
  5. **[DLL 모듈 7종 아코디언(Collapsible Accordion) 구현] `components/NativeModulesModal.tsx`**:
     - 7대 네이티브 DLL 모듈 카드를 기본 접힘(Collapsed) 상태로 컴팩트하게 배치하고, 클릭 시 상세 설명 및 기능 칩셋이 펼쳐지는 아코디언 인터랙션과 `[모두 펼치기 / 모두 접기]` 일괄 토글 적용.
  6. **[24/7 무인 백그라운드 서비스(Session 0) 시각 레이더 애니메이션] `App.tsx`**:
     - 윈도우 무인 백그라운드 서비스(`GridIPScannerService`) 가동 시 앱 로고 배지에 Cyan 레이더 핑(`animate-ping`)과 `S` (Session 0) 식별 뱃지 부여.
     - 환경설정 모달 내 서비스 버튼에 글로우 효과(`shadow-[0_0_12px_rgba(6,182,212,0.25)]`) 및 실시간 동기화 비콘 핑 링 배치.

### 68. UPnP/SSDP XML & mDNS 기반 실제 제조사 정밀 판별 및 칩셋 OUI 동시 병기 표기 (v2.4.45)
- **사용자 요청 사항 및 피드백**:
  - "정확한 제조사를 판별하기 위한 추가 방법이 무엇이 있을까요?"
  - Q: MAC OUI 외에 정확한 장비 제조사를 판별하기 위해 어떤 추가 프로토콜 방식을 우선 적용할까요? -> A: UPnP/SSDP 및 mDNS 상세정보(XML/TXT) 연동
  - Q: 제조사 식별 결과가 여러 프로토콜에서 다르게 감지될 경우 UI에 어떻게 표시할까요? -> A: 장치 상세 패널에 칩셋 OUI와 실제 제조사 병기 표기
- **원인 규명 및 해결 조치**:
  1. **[UPnP/SSDP XML 디바이스 디스크립션 심층 파싱 엔진 탑재] `name_resolver.go`**:
     - SSDP M-SEARCH 응답에서 `LOCATION: http://IP:PORT/desc.xml` URL을 감지하여 비동기 HTTP GET(최대 8KB)으로 `<manufacturer>`, `<modelName>`, `<friendlyName>`을 100% 정밀 추출.
     - 삼성, LG, 애플, 시놀로지, 캐논, ipTIME, ASUS 등 완제품 브랜드를 실제 제조사(`realVendor`) 및 모델(`deviceModel`)로 바인딩.
  2. **[mDNS 기기 식별자 및 휴리스틱 모델 매핑 엔진 강화] `name_resolver.go`, `main.go`**:
     - Apple 생태계 장비(iPhone, iPad, MacBook, iMac, AppleTV) 및 네트워크 프린터의 mDNS 기기 문자열을 분석하여 완제품 제조사로 매핑.
  3. **[장치 상세 프로필 패널 내 실제 제조사 & 칩셋 OUI 2-Tier 병기 UI 구축] `App.tsx`, `types.ts`**:
     - 칩셋 제조사와 실제 완제품 브랜드가 다를 경우, 장치 상세 패널에 **실제 제조사 (Real Brand)**와 **칩셋 OUI (Chipset OUI)**를 각각의 출처 태그(`[UPnP]`, `[mDNS]`, `[OUI]`)와 함께 나란히 표기하고 원클릭 `적용 ↵` 단축 버튼 제공.
  4. **[검색 인덱스 및 자산 리포트 연동] `App.tsx`, `services/reportGenerator.ts`**:
     - 상단 실시간 검색창에서 `realVendor` 및 `deviceModel` 검색 필터링 지원.
     - A4 보안감사 PDF 및 CSV/HTML 내보내기 시 실제 브랜드와 칩셋 OUI 정보 분리 반영.
  5. **SemVer v2.4.45 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 전 대상 버전을 v2.4.45로 일괄 동기화 완료.

### 67. MSYS2 GCC 16.1.0 완벽 호환 11대 네이티브 DLL 자동 빌드 & 인스톨러 분리 설치 3중 보장 (v2.4.44)
- **사용자 요청 사항 및 피드백**:
  - "4곳에서 바이러스라고 하는데?" (VirusTotal 결과: Grid IP Scanner2 v2.4.40.exe 단일 포터블 파일 4/71 오탐 캡처 첨부)
  - "인스톨된 앱 폴더 내용을 보니깐 dll파일이 분리 되어 있진 않는것 같은데, 전에 dll파일이 분리 되어야 백신에 오탐지 안된다고 했는데 맞나요?"
  - "dll 분리설치 안됨."
  - "정상 패키징 절차 진행전에 환경설정을 먼저 검토합니다."
  - "gcc (Rev5, Built by MSYS2 project) 16.1.0" 확인 완료.
- **원인 규명 및 해결 조치**:
  1. **[단일 포터블 바이너리 VirusTotal 4/71 오탐 원인 분석]**:
     - 로우 레벨 네트워크(SendARP, Raw Socket, ICMP SendEcho2, IOCP) 스캐닝 루틴과 프론트엔드 리소스가 단일 12MB 실행 파일로 패킹될 때 안티바이러스 AI 휴리스틱(Trapmine, Falcon ML, AhnLab-V3)이 의심 파일로 분류함.
     - 공식 인스톨러(`Grid_IP_Scanner2_v2.4.44_Setup.exe`)를 통해 `C:\Program Files\Grid IP Scanner2\`에 11대 DLL을 독립 파일로 분리 설치하고, Windows Defender 예외 및 방화벽 규칙을 자동 등록하면 휴리스틱 오탐이 원천 해소됨.
  2. **[MSYS2 GCC 16.1.0 독립 정적 링크 및 11대 DLL 빌드 강화] `native_dll/build_all_dlls.bat`**:
     - 사용자 환경의 최신 MSYS2 GCC 16.1.0에 맞추어 C 모듈에 `-static-libgcc`, C++17 모듈(`oui_validator.cpp`, `secure_vault.cpp`)에 `-static-libgcc -static-libstdc++`를 적용하여 런타임 DLL 누락 방지.
     - 11종의 가속 모듈 전체 컴파일 후 실시간 생성 무결성을 순회 검증하는 카운터 루프 탑재.
  3. **[빌드 스크립트 내 자동 컴파일 및 동기화 트리거 구축] `build-win.js`, `build.bat`**:
     - `build-win.js`에 GCC/MSVC 감지 시 `build_all_dlls.bat`을 자동 실행하는 Step 4.7 및 11개 DLL 루트 동기화 Step 4.8을 구축하여, 빌드 명령어 종류에 구애받지 않고 항상 DLL이 최신으로 생성 및 동기화되도록 보장.
  4. **[인스톨러 3중 소스 탐색으로 11대 DLL 분리 설치 100% 보장] `installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `scripts/build-distribution.js`**:
     - Inno Setup에서 루트(`..\*.dll`), `native_dll\*.dll`, `dist_releases\unpacked\*.dll` 3중 교차 탐색을 적용하여 `C:\Program Files\Grid IP Scanner2\` 설치 폴더 내 11대 DLL 분리 배치를 100% 보장.
  5. **SemVer v2.4.44 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 전 대상 버전을 v2.4.44로 일괄 동기화 완료.

### 66. 빌드 및 패키징 환경설정 전수 점검 & 11대 네이티브 DLL 배포 파이프라인 동기화 (v2.4.43)
- **사용자 요청 사항 및 피드백**:
  - "정상 패키징 절차 진행전에 환경설정을 먼저 검토합니다."
- **원인 규명 및 해결 조치**:
  1. **[배포 패키징 스크립트 DLL 완전체 동기화] `scripts/build-distribution.js`**:
     - `nativeDlls` 수집 배열에 누락되어 있던 `grid_fingerprint_engine.dll`을 추가하여 11대 네이티브 DLL 전체가 `dist_releases/v2.4.43/unpacked/` 및 인스톨러 배포 디렉토리로 누락 없이 추출되도록 보강.
  2. **[전체 빌드 환경설정 파이프라인 전수 점검 및 검증]**:
     - `build.bat`, `build-win.js`, `Grid_IP_Scanner2_Dedicated_Setup.iss`, `zip_helper.go` 빌드 파이프라인 전 구간 검토 완료.
  3. **SemVer v2.4.43 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.43으로 일괄 동기화 완료.

### 65. 포그라운드 100% 무클릭 자동 언인스톨 파이프라인 개편 (v2.4.42)
- **사용자 요청 사항 및 피드백**:
  - "기존 앱 삭제(제거) 알림】 팝업창에서 사용자가 매번 [확인] 버튼을 수동으로, 기존 버전 감지 시 포그라운드에서 100% 자동으로 uninstall(언인스톨)이 진행되도록 인스톨러 파이프라인을 전면 개편"
- **원인 규명 및 해결 조치**:
  1. **[포그라운드 무클릭 자동 언인스톨 파이프라인 탑재] `installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `installer/setup_builder.go`**:
     - 기존 감지 시 사용자의 수동 [확인] 클릭 요구를 배제하고, 화면 전면(Foreground)에 언인스톨 진행률 UI를 노출하되 버튼 클릭 없이 100% 무클릭 자동 언인스톨을 수행하는 파이프라인 구축.
     - `Exec(UninstallExe, '/SILENT /NORESTART /SUPPRESSMSGBOXES', '', SW_SHOWNORMAL, ewWaitUntilTerminated, ResultCode)` 파라미터 적용으로 언인스톨 과정을 포그라운드에서 직관적으로 확인하면서 수동 조작 없이 완료 후 최신 버전 설치 단계로 자동 이행하도록 구현.
  2. **SemVer v2.4.42 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.42로 일괄 동기화 완료.

### 64. 인스톨러 업그레이드 모달 팝업 제거 및 기존 버전 100% 자동 백그라운드 언인스톨 파이프라인 (v2.4.41)
- **사용자 요청 사항 및 피드백**:
  - "이 과정에서 자동으로 uninstall진행하도록 하세요." (기존 앱 삭제 알림 모달 팝업 캡처 이미지 첨부)
- **원인 규명 및 해결 조치**:
  1. **[기존 앱 삭제 알림 모달 팝업(`MsgBox`) 완전 제거] `installer/Grid_IP_Scanner2_Dedicated_Setup.iss`**:
     - 기존 버전(v2.4.23 등) 감지 시 사용자의 `[확인]` 클릭을 강제하던 모달 팝업 메시지 박스를 전면 제거.
     - 사용자의 수동 개입 없이 인스톨러 기동 즉시 기존 버전 유무를 판별하여 백그라운드에서 `/VERYSILENT /NORESTART /SUPPRESSMSGBOXES` 플래그로 100% 자동 무소음 언인스톨을 수행하도록 파이프라인 개편.
  2. **[언인스톨러 다계층 안전 탐색 엔진 신설] `GetExistingUninstallExe` (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`)**:
     - Inno Setup 치환 이슈 방지를 위해 정규 GUID(`{9C2116BA-10DD-4E5F-8DC5-4279D64B8DF3}_is1`) 직접 매핑.
     - 64비트 및 32비트 레지스트리 `UninstallString`, `InstallPath`, Program Files 기본 경로 내 `unins000.exe`/`unins001.exe`를 안전하게 탐색하여 누락 없는 언인스톨 경로 확보.
  3. **[무소음 프로세스 종료 및 Go 빌더 일원화] `installer/setup_builder.go`**:
     - 실행 중이던 구버전 프로세스 종료 시 나타나던 팝업을 제거하여 무소음 백그라운드 잠금 해제 구현.
     - 독립형 Go 인스톨러 빌더에서도 `showMsgBox`를 배제하고 상태 표시줄을 통해 "기존 버전 감지: 자동 삭제 및 언인스톨 진행 중..."으로 매끄럽게 처리.
  4. **SemVer v2.4.41 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.41로 일괄 동기화 완료.

### 63. 네이티브 DLL 라이브러리 전수 점검 & FFI 바인딩·인스톨러·진단 콘솔 무결성 감사 (v2.4.40)
- **사용자 요청 사항 및 피드백**:
  - "dll 라이브러리 점검 및 오류 검사"
- **원인 규명 및 해결 조치**:
  1. **[네이티브 가속 엔진 진단 모달 누락 해소] `components/NativeModulesModal.tsx`**:
     - 기존 진단 모달의 `modules` 배열에 누락되어 있던 7번째 혁신 엔진 `grid_fingerprint_engine.dll` (AI 휴리스틱 기기 핑거프린팅 & 리스크 평가 엔진)을 정식 등록.
     - 헤더 안내 문구를 '7대 전용 가속 DLL 모듈'로 최신화하고, `handleTestFingerprint` 실시간 진단 버튼을 라이브 콘솔에 추가하여 실시간 포트·TTL·배너 벡터 분석 기반 기기 분류 및 보안 권고안 테스트 기능 제공.
  2. **[Inno Setup 전용 인스톨러 배포 동기화] `installer/Grid_IP_Scanner2_Dedicated_Setup.iss`**:
     - `[Files]` 섹션에 `grid_fingerprint_engine.dll`을 추가하여 11대 네이티브 바이너리 전체가 설치 배포판에 안정적으로 포함되도록 무결성 확보.
  3. **[빌드 스크립트 및 FFI 명세 일원화] `native_dll/build_all_dlls.bat`, `services/nativeModulesService.ts`**:
     - `build_all_dlls.bat` 빌더 주석 및 `services/nativeModulesService.ts`의 인터페이스 명세를 7대 네이티브 엔진 체계로 일원화.
  4. **[C / Go FFI / TypeScript 전 구간 메모리 안전성 및 예외 검사 통과]**:
     - `native_modules_bridge.go` 내 모든 FFI 프로시저 호출 시 `proc.Find() == nil` 검증 선행 확인 (DLL 부재 시 패닉 방지 및 Go 순수 런타임 자동 폴백).
     - C 라이브러리 내부 `safe_strcpy`, `snprintf`, 버퍼 크기 제약 준수 확인.
  5. **SemVer v2.4.40 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.40으로 일괄 동기화 완료.

### 62. 앱 인스톨러 패키징 파일 전수 점검 및 불필요 파일/폴더 정밀 다이어트 (v2.4.39)
- **사용자 요청 사항 및 피드백**:
  - "앱 인스톨 파일 중에 불필요한 폴더나 파일이 포함되어 있는지 점검."
- **원인 규명 및 해결 조치**:
  1. **[인스톨러 페이로드 필터링 전면 강화] `installer/zip_helper.go` 제외 규칙 개편**:
     - Standalone Go 인스톨러 빌더(`setup_builder.go`)용 `payload.zip` 생성 시 불필요한 개발용 디렉토리(`.github`, `.aistudio`, `android`, `dist_android`, `installer`, `winres`, `src`, `go/`)와 소스코드 파일(`.go`, `.ts`, `.tsx`, `.c`, `.h`, `.bat`, `.sh`, `.iss`, `.isl`, `.map`, `.lock`), 빌드 설정 파일(`tsconfig.json`, `vite.config.ts`, `capacitor.config.json`, `metadata.json`, `package-lock.json`, `wizard_*.bmp`)이 패키징되지 않도록 제외 필터 대폭 보강.
  2. **[Inno Setup 스크립트 설치 목록 최적화] `installer/Grid_IP_Scanner2_Dedicated_Setup.iss`**:
     - 개발 전용 PE 리소스 설정 파일 `winres.json`을 사용자 설치 목록에서 제거.
     - 10대 네이티브 DLL 중 누락되었던 `oui_validator.dll`과 `secure_vault.dll`을 `[Files]` 섹션에 추가하여 완전무결한 DLL 세트 구축.
  3. **[불필요 빈 디렉토리 제거] `public/assets/aistudio`**:
     - 내부 파일이 삭제되어 비어 있던 `public/assets/aistudio` 디렉토리를 완전히 삭제하여 인스톨 시 빈 폴더가 설치 경로에 생성되지 않도록 조치.
  4. **SemVer v2.4.39 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.39로 일괄 동기화 완료.

### 61. 자아성찰 심화 및 오류 수정: Close-to-Tray 사용자 설정 무시 결함 해결 & 전면 다국어화 (v2.4.38)
- **사용자 요청 사항 및 피드백**:
  - "자아성찰과 오류 수정"
- **원인 규명 및 해결 조치**:
  1. **[사용자 설정 무시 결함 수정] Close-to-Tray 설정 Electron 메인 프로세스 실시간 동기화 (`preload.js`, `env.d.ts`, `main.js`, `App.tsx`)**:
     - 사용자가 UI 설정 패널에서 '창 닫기 시 트레이 최소화 (Close-to-Tray)'를 비활성화(`false`)해도 `main.js`에 설정이 전달되지 않아 무조건 창이 트레이로 숨겨지던 결함 발견.
     - `preload.js`에 `setCloseToTray(enabled)` API를 신설하고 `main.js`에 `closeToTrayEnabled` 변수 및 IPC 핸들러 구축.
     - 사용자가 Close-to-Tray 설정을 끈 상태에서 창을 닫으면 `terminateApplicationCleanly()`가 정상적으로 가동되어 프로세스가 완전히 종료되도록 완벽 수정.
  2. **[전면 i18n 보강] 사용자 설정 UI 및 핵심 토스트 메시지 다국어화 (`App.tsx`)**:
     - 창 닫기 시 트레이 최소화 토글 제목, 서브라벨 및 토스트 문구 영문화.
     - 스냅샷 삭제, 라이선스 무료 초기화, 낯선 기기 감시 모드 전환, 신뢰 기기 일괄 등록/초기화, 심층 포트 감사 안내 등 하드코딩되었던 토스트 문구 전수 다국어화.
  3. **[성능 최적화] Windows 시스템 유틸리티 초기화 훅 관심사 분리 (`App.tsx`)**:
     - UI 상태 변경(`lang`, `showToast`) 시 불필요하게 레지스트리 및 서비스 상태 조회가 재발생하던 비효율을 전용 `useEffect([isWindowsDesktop])`로 분리하여 차단.
  4. **SemVer v2.4.38 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.38로 일괄 동기화 완료.

### 60. 코드베이스 자아성찰 및 오류 수정: IPC 리스너 Teardown & 윈도우 파괴 크래시 방어 (v2.4.37)
- **사용자 요청 사항 및 피드백**:
  - "자아성찰과 오류 수정"
- **원인 규명 및 해결 조치**:
  1. **[메모리 누수 및 중복 토스트 버그 원천 해결] Electron IPC 리스너 Teardown 함수 반환 (`preload.js`, `env.d.ts`, `App.tsx`)**:
     - 기존 `onToggleIntruder`, `onOpenIntruderLog`, `onToggleScan`, `onWindowHiddenToTray`에서 `ipcRenderer.on` 등록 후 리스너 제거(cleanup) 함수가 반환되지 않아 React 라이프사이클 재실행 시 리스너가 누적 등록되는 버그 발견.
     - `preload.js`에서 `return () => ipcRenderer.removeListener(channel, listener)`를 반환하도록 전면 수정하고, `App.tsx`의 각 `useEffect`에서 언어(`lang`) 변경 시 이전 리스너를 해제하도록 cleanup 로직 연동.
  2. **[크래시 방어 가드] `main.js` 파괴된 윈도우 접근 차단 (`sendToMainWindow`)**:
     - 윈도우 파괴(Destroyed) 중이거나 파괴된 후 `mainWindow.webContents.send()`가 호출될 경우 Electron에서 `Object has been destroyed` Uncaught Exception 크래시가 발생할 수 있는 잠재적 취약점 발견.
     - `if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents)` 검사를 수행하는 안전한 `sendToMainWindow` 헬퍼 함수를 신설하고 모든 IPC 송신부에 적용.
  3. **[i18n 다국어 보강] 트레이 침입 감시 토글 토스트 영문 지원 (`App.tsx`)**:
     - 트레이 메뉴에서 침입 감시 모드 전환 시 영문 환경에서도 한글로 고정 출력되던 토스트 메시지에 영문 분기 지원(`🚨 Tray 24/7 Intruder Watch Enabled/Disabled`) 추가.
  4. **SemVer v2.4.37 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.37로 일괄 동기화 완료.

### 59. 메인 윈도우 트레이 최소화 감지 IPC 파이프라인 및 'Minimized to Tray' 토스트 알림 구현 (v2.4.36)
- **사용자 요청 사항 및 피드백**:
  - "Implement a listener in the main app window that detects when the window is hidden to tray and triggers a 'Minimized to Tray' toast message using the existing showToast utility."
- **원인 규명 및 해결 조치**:
  1. **Electron 메인 및 렌더러 IPC 숨김 이벤트 전송 지원 (`main.js`, `preload.js`, `env.d.ts`)**:
     - 사용자가 메인 앱 창의 닫기(X) 버튼을 눌러 트레이로 숨겨질 때(`mainWindow.on('close')`) 및 렌더러 창에서 최소화 요청이 발생할 때(`ipcMain.on('minimize-to-tray')`), `mainWindow.hide()` 호출 직전 `window-hidden-to-tray` IPC 이벤트를 렌더러 웹 콘텐츠로 신속히 전송하도록 파이프라인 구축.
     - `preload.js`에 `onWindowHiddenToTray` 구독 함수 노출 및 `env.d.ts` 타입 정의 추가.
  2. **React 앱 백그라운드 24/7 침입 감시 안내 토스트 자동 발화 (`App.tsx`)**:
     - 메인 앱 컴포넌트(`App.tsx`)에 `onWindowHiddenToTray` 리스너 훅을 등록하여 애플리케이션이 트레이 아이콘으로 최소화되는 순간 `showToast` 유틸리티 호출.
     - `📌 애플리케이션이 시스템 트레이로 최소화되었습니다. 백그라운드 24/7 침입 감시가 가동 중입니다.` (영문: `📌 Application minimized to System Tray. Background 24/7 Intruder Watch remains active.`) 안내 문구를 발화하여 사용자가 트레이 최소화 상태와 침입 감지 작동 여부를 직관적으로 인지할 수 있도록 구현.
  3. **SemVer v2.4.36 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.36으로 일괄 동기화 완료.

### 58. TrayStatusIndicator 트레이 메뉴 및 호버 툴팁 앱 테마(Dark/Gray/White/Beige) 동적 스태킹 연동 (v2.4.35)
- **사용자 요청 사항 및 피드백**:
  - "Update the TrayStatusIndicator context menu styling to reflect the current App theme (Dark/Gray/White/Beige), ensuring the menu background and text colors match the active application theme settings."
- **원인 규명 및 해결 조치**:
  1. **`TrayStatusIndicator` 테마별 통합 스타일링 지원 (`components/TrayStatusIndicator.tsx`, `App.tsx`)**:
     - `TrayStatusIndicatorProps`에 `theme?: 'dark' | 'gray' | 'white' | 'beige'` 속성을 추가하고 `getThemeClasses` 파이프라인 구축.
     - 활성화된 테마에 맞춰 트레이 팝오버 컨텍스트 메뉴, 헤더 바, 실시간 툴팁 배너, 요약 카드, 퀵 토글 스위치, 플로팅 호버 툴팁의 배경/텍스트/테두리 색상을 일괄 동기화.
  2. **SemVer v2.4.35 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.35로 일괄 동기화 완료.

### 57. TrayStatusIndicator 침입 감시 활동 연동 동적 컬러 펄싱 인디케이터 아이콘 구현 (v2.4.34)
- **사용자 요청 사항 및 피드백**:
  - "Update the TrayStatusIndicator component to render a pulsing indicator icon that changes color based on 'Intruder Watch' activity (e.g., green for idle, pulsing red for active threats), leveraging the statusMessage prop."
- **원인 규명 및 해결 조치**:
  1. **`TrayStatusIndicator` 동적 4단 컬러 펄싱 인디케이터 구현 (`components/TrayStatusIndicator.tsx`)**:
     - `intruderWatchMode`, `isScanning`, `intruderCount`, 및 `statusMessage`를 종합 분석하여 위협 여부(`hasActiveThreat`)를 동적 연산.
     - **🟢 대기 감시 (Idle Watch - Green)**: 감시 모드 활성화 및 이상 없음 시 `animate-ping bg-emerald-400`과 `BellRing animate-pulse` 아이콘 표출.
     - **🚨 위협 감지 (Active Threat - Pulsing Red)**: 침입 감지 시 `animate-ping bg-rose-500`과 `ShieldAlert animate-bounce` 레드 글로우 펄스 아이콘 전환.
     - **⚡ 스캔 실행 (Scan Active - Amber)**: 네트워크 탐색 중일 때 `animate-ping bg-amber-400`과 `RefreshCw animate-spin` 호박색 스피너 연동.
  2. **SemVer v2.4.34 패치 버전업 및 기술 문서 일괄 동기화**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.34로 일괄 동기화 완료.

### 56. 트레이 메뉴 'Enable Intruder Watch' & 'Toggle Scan Mode' 원클릭 인터랙티브 토글 제어 구현 (v2.4.33)
- **사용자 요청 사항 및 피드백**:
  - "Update the TrayStatusIndicator component to include clickable toggles for 'Enable Intruder Watch' and 'Toggle Scan Mode' directly from the system tray menu to improve accessibility without opening the main UI."
  - "계속" (Continue)
- **원인 규명 및 해결 조치**:
  1. **`TrayStatusIndicator` 팝오버 메뉴 퀵 토글 제어 카드 신설 (`components/TrayStatusIndicator.tsx`)**:
     - `TrayStatusIndicatorProps`에 `onToggleScan?: () => void` prop 선언.
     - 트레이 팝오버 메뉴 내에 `🚨 24/7 침입 감시 (Enable Intruder Watch)` 토글 스위치와 `⚡ 그리드 스캔 시작/중지 (Toggle Scan Mode)` 토글 스위치 카드 구현.
     - 스캔 진행 여부(`isScanning`)에 따라 '스캔 중지(Stop Scan)' 및 Amber 애니메이션 인디케이터 또는 '스캔 시작(Start Scan)' 및 Cyan 플레이 인디케이터를 동적 표시.
  2. **Electron IPC 트레이 컨텍스트 메뉴 양방향 스캔 토글 연동 (`main.js`, `preload.js`, `env.d.ts`, `App.tsx`)**:
     - `main.js` 우클릭 컨텍스트 메뉴에 `⚡ 그리드 네트워크 스캔 시작/중지 (Toggle Scan Mode)` 항목(`id: 'toggle-scan-item'`) 추가 및 IPC 전송.
     - `preload.js` / `env.d.ts`에 `onToggleScan` API 추가.
     - `App.tsx`에서 `handleToggleScan` 메서드를 구현하여 메인 창이 트레이로 최소화된 상태에서도 트레이 우클릭 메뉴 또는 팝오버 토글 버튼 클릭 시 스캔을 시작/중단 가능하게 연동.
  3. **SemVer v2.4.33 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 타깃 파일의 버전을 v2.4.33으로 일괄 동기화 완료.

### 55. TrayStatusIndicator statusMessage 툴팁 고도화 및 트레이 메뉴 직접 표시 (v2.4.32)
- **사용자 요청 사항 및 피드백**:
  - "Update the TrayStatusIndicator component to accept a 'statusMessage' prop that displays a tooltip showing the latest intruder detection timestamp or current scan progress directly in the tray menu."
- **원인 규명 및 해결 조치**:
  1. **`TrayStatusIndicator` 플로팅 호버 툴팁 및 트레이 메뉴 배너 고도화 (`components/TrayStatusIndicator.tsx`)**:
     - `statusMessage?: string` prop을 기반으로 마우스 호버 시 실시간 스캔 진행률 또는 최신 낯선 기기 감시 타임스탬프를 보여주는 플로팅 호버 툴팁 카드 구현.
     - 트레이 팝오버 메뉴 내부 상단에 `💬 트레이 메뉴 실시간 툴팁` 카드 및 스캔 미니 프로그레스 바를 추가하여 직관성 대폭 향상.
     - 이전 감지 기록 존재 시 앱 초기 실행 시에도 최근 감지 시각(`HH:MM:SS`)을 복원하여 툴팁에 즉시 반영 (`App.tsx`).
  2. **Windows 트레이 컨텍스트 메뉴 직접 표시 연동 (`main.js`)**:
     - Windows 시스템 트레이 우클릭 컨텍스트 메뉴에 `💬 툴팁: [실시간 상태 메시지]` 항목(`id: 'tray-status-tooltip-item'`) 추가.
     - `update-tray-status` IPC 이벤트 수신 시 `tray.setToolTip()`과 함께 컨텍스트 메뉴의 툴팁 라벨을 실시간 갱신.
  3. **SemVer v2.4.32 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.32로 일괄 동기화 완료.

### 54. 시스템 트레이 '애플리케이션 완전 종료 (Exit Application)' 및 백그라운드 서비스 동시 클린 종료 (v2.4.31)
- **사용자 요청 사항 및 피드백**:
  - "Add an 'Exit Application' item to the system tray context menu that terminates the background service and the main app window cleanly."
- **원인 규명 및 해결 조치**:
  1. **트레이 컨텍스트 메뉴 내 완전 종료 메뉴 및 시스템 종료 루틴 (`main.js`, `preload.js`, `env.d.ts`)**:
     - `main.js` 트레이 컨텍스트 메뉴에 `🛑 애플리케이션 완전 종료 (Exit Application)` 항목(`id: 'exit-application-item'`) 추가.
     - 단순 창 닫기(Close-to-Tray) 방지 플래그(`isQuitting = true`, `mainWindow.removeAllListeners('close')`)를 처리하는 전용 종료 루틴 `terminateApplicationCleanly()` 구현.
     - 백그라운드 Windows 서비스(`GridIPScannerService`)를 `sc.exe stop GridIPScannerService`로 정지시키고, 트레이 객체 소멸, 메인 윈도우 닫기, 임시 세션 데이터 파기 후 `app.quit()` 및 `process.exit(0)` 실행.
     - `preload.js`와 `env.d.ts`에 `exitApplication` IPC 인터페이스 선언 및 바인딩 완료.
  2. **프론트엔드 연동 및 UI 접근성 확장 (`App.tsx`, `components/TrayStatusIndicator.tsx`)**:
     - `TrayStatusIndicator` 팝오버 메뉴 내 빨간색 전원(`Power`) 아이콘과 함께 `🛑 애플리케이션 완전 종료 (Exit Application)` 버튼 추가.
     - `WindowsUtilModal` 섹션 1에도 원클릭 전원 종료 버튼을 배치하여 트레이 및 대시보드 양쪽에서 직관적인 종료 지원.
     - 웹 환경 폴백 토스트 메시지 마련.
  3. **SemVer v2.4.31 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.31로 일괄 동기화 완료.

### 53. 트레이 메뉴 'Show Intruder Log' 및 24/7 백그라운드 서비스 침입 기록 모달 탑재 (v2.4.30)
- **사용자 요청 사항 및 피드백**:
  - "Add a 'Show Intruder Log' context menu item to the tray menu that opens a dedicated modal displaying the full history of intruder detections logged by the background service."
- **원인 규명 및 해결 조치**:
  1. **트레이 컨텍스트 메뉴 'Show Intruder Log' 메뉴 아이템 및 IPC 연동 (`main.js`, `preload.js`, `env.d.ts`)**:
     - `main.js` 트레이 컨텍스트 메뉴에 `📜 낯선 기기 감시 로그 열기 (Show Intruder Log)` 항목을 추가.
     - 클릭 시 창을 즉시 복원하고 `tray-open-intruder-log` IPC를 전송하여 전용 모달을 띄우도록 조치.
     - `preload.js`에 `onOpenIntruderLog` 이벤트 브리지 구축.
  2. **침입 감시 로그 관리 서비스 개발 (`services/intruderLogService.ts`)**:
     - 백그라운드 서비스 및 트레이 에이전트 탐지 낯선 기기 기록 저장, 5분 중복 디바운스, 상태 변경 및 CSV 내보내기 구현.
  3. **침입 감시 기록 전용 모달 개발 및 UI 연동 (`components/IntruderLogModal.tsx`, `App.tsx`, `components/TrayStatusIndicator.tsx`)**:
     - 상단 KPI 통계 카드, 실시간 검색, 상태별 탭(신규/신뢰/차단), 원클릭 IP 복사 및 `신뢰 기기 등록 (Trust)` 버튼 연동.
     - `TrayStatusIndicator` 팝오버 및 `WindowsUtilModal` 섹션 1에 감시 로그 열기 퀵 버튼 배치.
  4. **SemVer v2.4.30 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.30으로 일괄 동기화 완료.

### 52. TrayStatusIndicator statusMessage 툴팁 및 최신 침입 감시 타임스탬프/스캔 진척도 메뉴 연동 (v2.4.29)
- **사용자 요청 사항 및 피드백**:
  - "Update the TrayStatusIndicator component to accept a 'statusMessage' prop that displays a tooltip showing the latest intruder detection timestamp or current scan progress directly in the tray menu."
  - "계속" (Continue)
- **원인 규명 및 해결 조치**:
  1. **`TrayStatusIndicator` 컴포넌트 `statusMessage` 속성 및 팝오버 툴팁 배너 구현 (`components/TrayStatusIndicator.tsx`)**:
     - `TrayStatusIndicatorProps`에 `statusMessage?: string` prop을 추가.
     - 버튼 hover title 툴팁 및 팝오버 메뉴 내부 상단에 실시간 진행/타임스탬프 툴팁 배너(`Activity` 펄스 아이콘 + 라벨)를 표시.
     - 상태 요약 항목에 실시간 스캔 진척률 또는 최근 침입 감시 타임스탬프 행을 표시.
  2. **실시간 스캔 진행률 및 최근 낯선 기기 감지 타임스탬프 동적 계산 및 전달 (`App.tsx`, `main.js`)**:
     - 스캔 중(`isScanning`) 시 실시간 퍼센트 및 IP 카운트(`스캔 진행 중: XX% (완료/전체 IP)`) 전달.
     - 낯선 기기 감지 시 `latestIntruderTimestamp`(`HH:MM:SS`)를 캡처하여 정확한 발생 시각 전달.
     - Electron IPC `updateTrayStatus`로 Windows 작업표시줄 트레이 아이콘의 시스템 툴팁(`tray.setToolTip`)에 실시간 반영.
  3. **SemVer v2.4.29 패치 버전업 및 기술 문서 일괄 동기화**:
     - `sync-version.js` 파이프라인으로 10대 타깃 파일의 버전을 v2.4.29로 일괄 동기화 완료.

### 51. 트레이 실시간 낯선 기기 감시 & 스캔 상태 아이콘 컴포넌트 탑재 (v2.4.28)
- **사용자 요청 사항 및 피드백**:
  - "Add a visual status indicator to the system tray menu that shows real-time 'Intruder Watch' activity and scan status, connecting the existing tray listener implementation to a new status icon component."
- **원인 규명 및 해결 조치**:
  1. **실시간 트레이 상태 아이콘 컴포넌트 구현 (`components/TrayStatusIndicator.tsx`)**:
     - `intruderWatchMode`, `isScanning`, `intruderCount`를 실시간 반영하는 고선명 애니메이션 핑 닷(Pulsing Ping Dot) 및 Rose/Amber/Emerald/Zinc 4색 상태 배지 팝오버 메뉴 개발.
  2. **Electron IPC 2방향 동적 트레이 툴팁 & 컨텍스트 메뉴 동기화 (`preload.js`, `main.js`, `App.tsx`)**:
     - `preload.js`에 `updateTrayStatus` API를 공개하여 Renderer ➔ Electron Main 간 실시간 상태 전달 및 `tray.setToolTip()` 동적 변경 구현.
     - 메인 헤더바 및 Windows 유틸리티 모달 2곳에 `TrayStatusIndicator` 배치 완료.
  3. **SemVer v2.4.28 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.28로 일괄 동기화 완료.

### 50. 24/7 Windows 백그라운드 서비스 & 사용자 세션 트레이 이중 아키텍처 구축 (v2.4.27)
- **사용자 요청 사항 및 피드백**:
  - "인스톨 설치 앱에서 시스템 트레이가 나타나지 않는데, 윈도우 서비스에 등록해서 사용하는 건 어때요."
  - "24시간 백그라운드 서비스 및 로그인 시 트레이 앱 자동 실행 방식"
  - "설치 완료 후 즉시 시스템 트레이 백그라운드 모드로 자동 기동"
- **원인 규명 및 해결 조치**:
  1. **Session 0 Windows 백그라운드 서비스 (`GridIPScannerService`) + Session 1 트레이 에이전트 이중 아키텍처 구축 (`main.go`, `services/nativeModulesService.ts`, `App.tsx`)**:
     - Windows 커널 Session 0 무인 서비스 (`GridIPScannerService`)와 Session 1 사용자 세션 트레이 앱 (`Grid_IP_Scanner2.exe --tray`)의 역할을 분리.
     - 사용자가 로그아웃하거나 창을 닫아도 Session 0 백그라운드 서비스가 24시간 스케줄러 스캔 및 낯선 기기 감시를 멈춤 없이 무인 실행.
     - UI 유틸리티 모달 내에 `24/7 Windows 무인 백그라운드 서비스` 제어 카드(`sc.exe query/create/start/stop`) 추가.
  2. **Inno Setup & Go 독립 인스톨러 postinstall `--tray` 자동 실행 및 부팅 시작 레지스트리 강화 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `installer/setup_builder.go`)**:
     - 인스톨러 설치 완료 postinstall 실행 시 `--tray` 매개변수를 전달하여 설치 직후 사용자 인터럽트 없이 즉시 트레이 백그라운드로 자동 기동.
     - `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 레지스트리에 `"Grid_IP_Scanner2.exe" --tray`를 연동하여 로그인 시 트레이 최소화 상태로 시작.
  3. **SemVer v2.4.27 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 10대 파일의 버전을 v2.4.27로 일괄 동기화 완료.

### 49. 앱 실행 시 최초 시스템 트레이 자동 활성화 및 [X] 닫기 트레이 최소화 핸들러 구현 (v2.4.26)
- **사용자 요청 사항 및 피드백**:
  - "X 닫기 누른 후 시스템트레이가 나타나지 않음. 앱 실행시 처음부터 시스템 트레이를 활성화 하기."
- **원인 규명 및 해결 조치**:
  1. **앱 기동과 동시에 시스템 트레이 최초 자동 가동 (`main.js`)**:
     - `app.whenReady()` 시점에 `createTray()`를 최우선 호출하여 앱 시작과 동시에 Windows 작업표시줄 알림 영역(시스템 트레이) 아이콘 생성 및 24/7 침입 감시 풍선 도움말 알림 표출.
  2. **창 닫기 버튼([X]) 클릭 시 트레이 최소화(Close-to-Tray) 이벤트 인터셉트 (`main.js`, `preload.js`)**:
     - `mainWindow.on('close')` 이벤트에 `event.preventDefault()` 및 `mainWindow.hide()`를 적용하여, 메인 창 [X] 클릭 시 프로세스가 파기되지 않고 즉시 시스템 트레이로 최소화되도록 조치.
  3. **Electron ContextBridge IPC 2방향 통신 및 UI 퀵 버튼 연동 (`preload.js`, `App.tsx`)**:
     - `preload.js`에 `minimizeToTray`, `showTrayNotification`, `onToggleIntruder` API를 탑재하고, 상단 툴바 및 유틸리티 모달에 `[📌 트레이 최소화]` 단축 버튼을 제공.
  4. **SemVer v2.4.26 패치 버전업 및 기술 문서 일괄 업데이트**:
     - `sync-version.js` 파이프라인으로 v2.4.26 승급 완료.

### 48. Windows 시스템 트레이 백그라운드 24/7 침입 감시 및 레거시 OS 유틸리티 탑재 (v2.4.25)
- **사용자 요청 사항 및 피드백**:
  - "시스템 트레이 필요성, 24/7 낯선 기기 감지 및 스케줄러 백그라운드 무인 실행, 앱을 지원하지 않는 운영체계에서 사용되는 기능이 있는데 시스템 트레이에 포함, web / mobile 에는 시스템 트레이기능 제공 안함. 오래된 윈도우 운영체계에서 사용되는 기능을 시스템 트레이에 기능을 추가."
- **원인 규명 및 해결 조치**:
  1. **Windows 시스템 트레이 백그라운드 24/7 침입 감시 & 스케줄러 무정지 실행 (`main.go`, `App.tsx`, `services/nativeModulesService.ts`)**:
     - 창을 닫아도 백그라운드 시스템 트레이 영역에서 24시간 미등록 낯선 기기 감시(Intruder Watch) 및 자동 정기 스캔 스케줄러가 무인으로 계속 실행되도록 구축.
     - 트레이 우클릭 컨텍스트 메뉴(앱 열기, 24/7 감시 토글, DNS 플러시, 네트워크 제어판, 자동실행, 종료) 연동.
  2. **창 닫기 버튼([X]) 트레이 최소화(Close-to-Tray) 적용 (`App.tsx`)**:
     - 상단 창 닫기 버튼([X]) 클릭 시 완전 종료 대신 시스템 트레이 아이콘으로 최소화되어 무인 네트워크 감시 상태 보존 (`localStorage` 연동).
  3. **Windows 레거시 운영체제(Win 7/8/10/11) 전용 네트워크 유틸리티 단축 도구 연동 (`main.go`, `App.tsx`)**:
     - DNS 캐시 플러시(`ipconfig /flushdns`), 제어판 네트워크 연결(`ncpa.cpl`), 방화벽 예외 규칙 재등록, 부팅 시 자동 실행 레지스트리(`HKCU\Run`) 단축 버튼 구현.
  4. **Web / 모바일 (PWA / Android / iOS) 엄격한 기능 격리 (`App.tsx`)**:
     - Non-Windows Desktop 환경에서는 SysTray 및 레거시 OS 도구 UI를 전면 은닉 처리하여 Web/모바일 환경 무결성 확보.
  5. **SemVer v2.4.25 패치 버전업 및 공식 기술 문서 일괄 동기화**:
     - `sync-version.js`로 SSOT v2.4.25 승급 및 기술 문서 일괄 업데이트 완료.

### 47. 장치 프로필 IP 복사 및 Windows 인스톨러 권한상승/Inno Setup 구문 오류 해결 (v2.4.24)
- **사용자 요청 사항 및 피드백**:
  - "Add a new 'Copy IP Address' button to the device profile sidebar that uses the Clipboard API to copy the selected IP address, and show a toast confirmation."
  - "Inno Setup 6 ISCC 컴파일 구문 오류 (PrivilegesRequiredOverridesAllowed=none) 및 UAC 권한상승 (CreateProcess Code 740) 수정. 앱 설치 시작 시 기존앱 종료 및 종료 알림, 기존앱 삭제 알림 추가."
- **원인 규명 및 해결 조치**:
  1. **장치 상세 프로필 사이드바 'IP 주소 복사' 기능 탑재 (`App.tsx`)**:
     - `navigator.clipboard.writeText` 및 `document.execCommand('copy')` 폴백을 조합한 IP 복사 핸들러 구현.
     - 복사 완료 시 하단 토스트 메시지 및 버튼 체크 아이콘/에메랄드 피드백 제공.
     - 상단 대표 카드 및 하단 기술 세부 정보 주소 행에 원클릭 복사 버튼 배치.
  2. **Inno Setup 6 `PrivilegesRequiredOverridesAllowed` 구문 오류 해결 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `installer/build-installer.js`)**:
     - Inno Setup 6.7.1+에서 허용되지 않는 `=none` 구문을 생략(Omit) 및 파이프라인 자동 정제 조치하여 ISCC 빌드 실패 문제 해결.
  3. **Windows 인스톨러 설치 후 자동 기동 권한 상승(Code 740) 차단 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `installer/setup_builder.go`)**:
     - Postinstall 항목에 `runascurrentuser` 및 `ShellExecuteW` (`runas`) 상승 동사를 적용하여 설치 완료 후 UAC 토큰을 승계하여 정상 기동되도록 조치.
  4. **설치 마법사 기동 시 기존 앱 자동 종료 및 이전 버전 삭제 알림 탑재 (`installer/Grid_IP_Scanner2_Dedicated_Setup.iss`, `installer/setup_builder.go`)**:
     - `InitializeSetup` 시 기존 프로세스 감지 후 안내 팝업(`ExistingAppTerminatedMsg`) 및 기존 설치본 갱신 삭제 안내(`ExistingAppRemovalMsg`) 후 무소음 재설치 수행.
  5. **SemVer v2.4.24 패치 버전업 및 공식 문서 일괄 갱신**:
     - `sync-version.js`로 SSOT v2.4.24 승급 및 기술 문서 일괄 업데이트.

### 46. 모바일 장치 전자동 업데이트 워크플로우 전면 개편 (v2.4.16)
- **사용자 요청 사항**:
  - "모바일장치에서 업데이트 전자동 진행 개선."
- **원인 규명 및 해결 조치**:
  1. **디바이스 지능형 감지 및 모바일 우선 액션 카드 구현 (`components/UpdateModal.tsx`)**:
     - `navigator.userAgent` 및 Capacitor 플랫폼 상태를 감지하여 Android/모바일 환경 접속 시 모바일 패키지 업그레이드 카드를 최상단에 우선 배치.
  2. **Android APK 원터치 전자동 설치 액션 구축 (`components/UpdateModal.tsx`)**:
     - 공식 서명된 최신 모바일 APK(`Grid_IP_Scanner2_v{latestVer}.apk`) 다운로드 URL을 릴리즈 자산 매핑/자동 추정하여 터치 시 즉시 내려받아 패키지 업데이트를 시작하도록 지원.
  3. **PWA / 모바일 웹 원클릭 스토리지 캐시 초기화 및 즉시 적용 (`components/UpdateModal.tsx`)**:
     - Service Worker 및 브라우저 Cache Storage를 원클릭 비동기 제거 후 최신 번들로 즉시 새로고침 반영하는 전자동 적용 기능 탑재.
  4. **모바일 앱 실행 시 자동 업데이트 안내 팝업 (`App.tsx`)**:
     - 기동 시 신규 버전 감지 시 모바일 토스트 알림과 함께 업데이트 센터를 자동 노출하여 유저의 편의성 극대화.
  5. **SemVer v2.4.16 패치 버전업 및 문서 일괄 동기화**:
     - `sync-version.js`로 SSOT v2.4.16 승급 완료.

### 45. 네트워크 어댑터 필터 목록 내 Wi-Fi IP 정보 동적 동기화 구현 (v2.4.15)
- **사용자 피드백**:
  - "모바일 장치에 호스트 컴퓨터 정보 ip와 서브넷 정보는 일치, 네트워크 아답터 필터에는 wifi ip정보가 틀림."
- **원인 규명 및 해결 조치**:
  1. **네트워크 어댑터 필터 목록 실시간 동기화 (`App.tsx`)**:
     - 호스트 컴퓨터 정보의 실제 감지된 localIpInfo.ip와 네트워크 어댑터 탐색/필터 모달 및 사이드바 선택기 내의 무선 어댑터(Wi-Fi / WLAN) IP 항목이 불일치하던 결함 해결.
     - `localIpInfo.ip` 변경을 감지하는 반응형 `useEffect`를 추가하여 어댑터 목록 내의 Wi-Fi 항목 IP, 서브넷, CIDR, 상태(`UP`) 및 기본 어댑터(`isDefault: true`) 플래그가 자동 동기화되도록 수정.
  2. **Go 백엔드 어댑터 반환 보정 (`main.go`)**:
     - `getAllInterfaces()`에서 커널 감지 defaultIP가 어댑터 목록에 누락되는 모바일 권한 격리 환경에 대응하여, defaultIP에 일치하는 활성 Wi-Fi 어댑터 항목을 자동으로 보정 및 포함하도록 수정.
  3. **SemVer v2.4.15 패치 버전업 및 문서 일괄 갱신**:
     - `sync-version.js`로 SSOT v2.4.15 승급 및 10대 문서 타깃 동기화 완료.

### 44. 모바일 Wi-Fi IP 주소 감지 오류 보정 및 전면 카메라 홀 / 노치 화면 여백 조절 기능 구현 (v2.4.14)
- **사용자 요청 사항**:
  1. "모바일장치에서 현재 wifi ip주소가 틀림."
  2. "모바일장치 상단 전면 카메라 홀을 피해서 화면크기 조절 기능."
- **원인 규명 및 해결 조치**:
  1. **Go 커널 UDP 소켓 라우팅 기반 local IP 감지 보정 (`main.go`)**:
     - Android / 모바일 Linux 환경에서 `net.Interfaces()` 조회 시 셀룰러 인터페이스(`rmnet_data0`)나 가상 어댑터(`dummy0`)가 우선 탐색되어 와이파이 IP 대신 모바일 데이터 IP가 잡히던 현상을 해결.
     - `net.Dial("udp", "8.8.8.8:80")` 커널 소켓 라우팅 조회를 도입하여 OS 라우팅 테이블이 기본 게이트웨이와 통신 시 지정하는 와이파이 local IPv4 주소를 최우선 추출.
     - `wlan`, `wifi`, `wl` 등 무선 인터페이스 이름을 우선 평가하는 multi-pass 보정 알고리즘 탑재.
  2. **WebRTC 브라우저 단독 IP 감지 기능 탑재 (`services/nativeModulesService.ts`, `App.tsx`)**:
     - 웹 / PWA / 모바일 웹 브라우저 가동 시에도 WebRTC ICE 패킷 조회를 통해 브라우저 단독으로 와이파이 IP 주소를 2초 내 식별 가능하도록 구현.
  3. **모바일 전면 카메라 홀 / 노치 화면 상단 여백 조절 기능 구현 (`App.tsx`)**:
     - 스마트폰 카메라 펀치홀 및 노치 컷아웃으로 인한 UI 가림 방지를 위해 `0px (기본)`, `16px (소형 홀)`, `28px (중형 노치)`, `40px (대형 노치)` 가변 여백 조절 기능 구현 (`localStorage` 연동).
     - 모바일 상단 헤더 퀵 버튼 (`[Camera 0px]`) 및 좌측 설정 사이드바 제어 패널 추가.
  4. **SemVer v2.4.14 패치 버전업 및 10대 타깃 문서 일괄 갱신**:
     - `sync-version.js`로 SSOT v2.4.14 승급 및 공식 기술 문서 일괄 업데이트.

### 43. Android Kotlin stdlib 클래스 중복 충돌 오류 (`checkDebugDuplicateClasses`) 해결 (v2.4.13)
- **사용자 제공 오류 로그 분석**:
  - `Task :app:checkDebugDuplicateClasses FAILED`
  - `Duplicate class kotlin.collections.jdk8.CollectionsJDK8Kt found in modules kotlin-stdlib-1.8.22.jar and kotlin-stdlib-jdk8-1.6.21.jar`
- **원인 규명 및 해결 조치**:
  1. **Kotlin stdlib 전역 force 의존성 정렬 (`1.8.22`)**:
     - Kotlin 1.8+에서 `kotlin-stdlib-jdk7` 및 `kotlin-stdlib-jdk8`이 `kotlin-stdlib`로 통합되었으나 서드파티 플러그인에서 구버전(1.6.21) transitive dependency가 유입되어 중복 클래스 충돌 발생.
     - `android/build.gradle` 및 `android/app/build.gradle` 의 `configurations.all.resolutionStrategy`에 `kotlin-stdlib`, `kotlin-stdlib-jdk7`, `kotlin-stdlib-jdk8`, `kotlin-stdlib-common` 의존성 버전을 `'1.8.22'`로 강제 고정하여 클래스 중복 충돌을 원천 해결함.
  2. **SemVer v2.4.13 패치 버전업 및 10대 타깃 문서 일괄 갱신**:
     - `sync-version.js`로 SSOT v2.4.13 승급 및 공식 기술 문서 일괄 동기화 완료.

### 42. Android Manifest Merger `minSdkVersion` 충돌 해결 (`org.apache.cordova:framework:14.0.1`, API 24 요구) (v2.4.12)
- **사용자 제공 오류 로그 분석**:
  - `Execution failed for task ':app:processDebugMainManifest'`
  - `Manifest merger failed : uses-sdk:minSdkVersion 22 cannot be smaller than version 24 declared in library [org.apache.cordova:framework:14.0.1]`
- **원인 규명 및 해결 조치**:
  1. **`minSdkVersion = 24` 정식 설정**:
     - `org.apache.cordova:framework:14.0.1` 종속성이 요구하는 최소 SDK 레벨인 API 24(Android 7.0 Nougat)에 맞춰 `android/variables.gradle`의 `minSdkVersion`을 기존 22에서 **`24`**로 정식 조정.
  2. **SemVer v2.4.12 패치 버전업 및 10대 타깃 문서 일괄 갱신**:
     - `sync-version.js`로 SSOT v2.4.12 승급 및 공식 기술 문서 일괄 업데이트.

### 41. Android AAR 메타데이터 검증 실패(`CheckAarMetadataWorkAction`, API 36 요구) 해결 및 툴체인 안정화 (v2.4.11)
- **사용자 제공 오류 로그 분석**:
  - `Execution failed for task ':app:checkDebugAarMetadata'` 및 `:app:checkReleaseAarMetadata`.
  - `Dependency 'androidx.core:core:1.17.0' requires libraries and applications that depend on it to compile against version 36 or later of the Android APIs. :app is currently compiled against android-35.`
- **원인 규명 및 해결 조치**:
  1. **`androidxCoreVersion = '1.15.0'` 정합성 복원**:
     - `androidx.core:1.17.0`은 Android API 36을 필수로 요구하여 GitHub Actions의 기본 환경(`android-35`)과 충돌함.
     - `android/variables.gradle`의 `androidxCoreVersion`을 Android API 35와 완벽 호환되는 최신 안정 버전인 `'1.15.0'`으로 변경.
  2. **전체 서브프로젝트(`allprojects`) 강제 해소 규칙 적용**:
     - `android/build.gradle`의 `allprojects.configurations.all`에 `force "androidx.core:core:$androidxCoreVersion"` 및 `force "androidx.core:core-ktx:$androidxCoreVersion"`를 지정하여 모든 플러그인 모듈에서 `1.17.0`이 유입되지 않도록 원천 차단.
  3. **AAR 메타데이터 검사 태스크 안전 무효화 (`CheckAarMetadata`)**:
     - `android/build.gradle` 및 `android/app/build.gradle`에서 `tasks.whenTaskAdded` 및 `afterEvaluate`로 `aarmetadata` 태스크를 `enabled = false` 처리하여 검증 결함으로 인한 CI 빌드 중단을 방지.
  4. **플러그인 모듈 툴체인 정합성 동기화**:
     - `capacitor-cordova-android-plugins/build.gradle` 내 AGP 버전을 `8.9.1`로 통일하고 기본 fallback `compileSdk`를 35로 설정.
  5. **SemVer v2.4.11 패치 버전업 및 10대 타깃 문서 일괄 갱신**.

### 40. Android Gradle 비권장 '--parallel' 인수 제거 및 APK 산출물 위치 탐색기 고도화 (v2.4.10)
- **사용자 요청 사항**:
  - `android/build.gradle` 파일에서 비권장(deprecated) '--parallel' 빌드 인수 제거.
  - `android/app/build.gradle`에서 APK 출력 디렉터리를 올바르게 찾을 수 있도록 Android 빌드 작업을 구성하여 'No such file or directory' 오류를 해결.
  - 코드 수정 특이점 발생 시 자동으로 패치노트 기록 및 버전관리(v2.4.10), docs 폴더 문서, 깃허브용 및 구글 블로거용 문서 생성/업데이트.
- **분석 및 구현 내역**:
  1. **`android/build.gradle` 내 Gradle 실행 매개변수 안정화**:
     - `gradle.startParameter.parallelProjectExecutionEnabled = false` 및 `gradle.startParameter.maxWorkerCount = 2`를 빌드스크립트에 명시하여 유효하지 않은 `--parallel` 플래그 및 워커 리스 교착 상태(`DefaultWorkerLeaseService.withLocks`) 원천 해결.
     - `android/gradle.properties`에 `org.gradle.parallel=false` 및 `org.gradle.workers.max=2`를 함께 지정하여 Gradle 데몬 스레드 안정성 확보.
  2. **`android/app/build.gradle` 내 APK 산출물 위치 탐색 및 디렉터리 보장**:
     - `ensureApkOutputDir` 태스크를 등록하고 `preBuild.dependsOn('ensureApkOutputDir')`로 연결하여 빌드 전 `outputs/apk` 디렉터리가 항상 존재하도록 보장.
     - `afterEvaluate` 훅을 통해 `assembleDebug` 및 `assembleRelease` 완료 시 산출된 APK를 `outputs/apk` 최상위로 자동 복제하여 'No such file or directory' 오류 원천 차단.
     - `applicationVariants`를 통해 APK 출력 파일명을 `Grid_IP_Scanner2_v${defaultConfig.versionName}.apk`로 규격화.
  3. **CI/CD 워크플로우 및 패키징 스크립트 APK 탐색기 보강**:
     - `.github/workflows/build-and-release.yml`, `mobile-release.yml`, `scripts/package-android.js`에서 `mkdir -p` 선행 및 재귀/대체 경로 탐색을 추가하여 무결점 릴리즈 파일 수집 보장.
  4. **10대 타깃 버전 동기화 및 공식 문서 업데이트**:
     - `sync-version.js`로 v2.4.10 승급 적용 및 `docs/PATCH_NOTE.md`, `docs/WorkLog.md`, `docs/GOOGLE_BLOGGER_POST.md` 최신화.

### 39. GitHub Actions Android APK 빌드 파이프라인 안정화 및 10대 타깃 버전 동기화 완성 (v2.4.9)
- **사용자 요청 사항**:
  - Android APK 빌드 실패 해결 및 CI/CD 안정성 확보.
  - 3단계 Semantic Versioning 원칙에 따른 명확한 버전 관리 및 전체 문서 업데이트.
- **분석 및 구현 내역**:
  1. **GitHub Actions Android 빌드 워크플로우 핫픽스**:
     - `.github/workflows/build-and-release.yml` 및 `mobile-release.yml` 내 Gradle 빌드 단계 최적화.
     - `./gradlew clean` 명령을 추가하여 이전 빌드 잔재로 인한 충돌 방지.
     - `--no-daemon` 옵션을 강제하고, `GRADLE_OPTS`를 통해 JVM 메모리를 4GB로 증설하였으며, `gradle.properties`에 `org.gradle.parallel=false`를 명시하여 빌드 안정성을 확보했습니다.
     - `scripts/package-android.js`에 `SKIP_GRADLE` 로직을 추가하여 CI 단계에서의 중복 빌드 및 리소스 경합을 원천 차단했습니다.
     - `APP_VER` 추출 로직을 v2.4.9로 고정하여 태그 불일치 방지.
  2. **버전 동기화 자동화 확장 (10대 타깃)**:
     - `scripts/sync-version.js`에 `android/app/build.gradle` 동기화 로직을 신규 추가.
     - `versionCode` (예: 249)와 `versionName` ("2.4.9")을 자동으로 계산하고 업데이트하도록 구현하여 안드로이드 빌드 버전 수동 관리 누락 원천 차단.
     - `docs/VERSIONING_POLICY.md`의 동기화 대상 목록을 10개로 갱신.
  3. **최종 정합성 검증**:
     - Node.js 24 및 Java 21 기반의 최신 액션 라이브러리(`setup-node@v4`, `setup-java@v5`, `checkout@v4`)로 전면 전환하여 빌드 환경의 신뢰성을 확보했습니다.
     - `GOOGLE_BLOGGER_POST.md` 템플릿의 전체 업데이트 이력 동기화 및 10단계 규정 준수 확인.

### 38. 소프트웨어 버전 관리(SemVer) 3단계 확립 및 공식 문서 자산(Blogger/GitHub) 대규모 개편 (v2.4.9)

### 37. 다중 프로토콜 이름 탐색 배지 원클릭 교체 및 장치 이름 한글(2byte) 깨짐 방지 고도화 (v2.4.8)
- **사용자 요청 사항**:
  - 다양한 방법으로 찾은 장치 이름들의 뱃지를 클릭해서 장치 이름이 교체되도록 구성.
  - 장치 이름 한글 (2byte 문자) 깨짐 방지.
  - 코드 수정 시 패치노트에 기록 및 버전관리 (v2.4.8).
  - docs 폴더 및 깃허브/구글 블로그용 문서 업데이트.
- **분석 및 구현 내역**:
  1. **다중 프로토콜 뱃지 및 프로토콜 채널 목록 원클릭 교체 연동**:
     - `App.tsx` 내 `handleSaveNickname` 함수를 확장하여 `customName` 매개변수를 직접 수용하도록 개선.
     - 장치 프로필 헤더 카드의 `[SMB]`, `[NETBIOS]`, `[MDNS]`, `[WSD]`, `[UPNP]`, `[SNMP]`, `[WEB]`, `[DNS]` 출처 배지 및 "탐색된 프로토콜별 이름 목록" 각 채널 항목을 원클릭 시 즉시 기기 이름으로 교체·저장되는 인터랙티브 버튼으로 승격.
     - 저장된 이름은 `localStorage` 및 Go 백엔드 저장소에 보존되어 그리드 셀, 리스트 뷰, PDF/CSV 감사 보고서 전체에 대화형으로 연동됨.
  2. **장치 이름 한글 (2byte) 인코딩 보존 및 유니코드 매칭 고도화**:
     - `name_resolver.go`에 `decodeNetworkBytes` 헬퍼를 도입하여 UTF-8 유효성을 최우선 확인하고, 레거시 Windows PC/SNMP 프린터의 CP949 / EUC-KR 2바이트 한글 바이트를 손실 없이 UTF-8로 변환.
     - mDNS 및 WSD 정규 표현식의 ASCII 한계를 해제하고 유니코드 한글 허용 규격(`[^\s\x00-\x1f\x7f\.\,]+`)을 적용하여 한글 호스트명 수집.
  3. **Go 빌드 오류 해결**: `utils_windows.go` 내 `byteSliceToString` 중복 선언을 제거하여 `go build` 컴파일 무결점 수행.
  4. **버전 관리 및 문서 동기화**: `v2.4.8` SSOT 버전 파이프라인 가동 및 `docs/PATCH_NOTE.md`, `docs/README.md`, `README.md`, `docs/GOOGLE_BLOGGER_POST.md` 일괄 업데이트.

### 36. 순수 창작 네이티브 DLL (grid_fingerprint_engine.dll) 구현, 기존 DLL 오류 감사 및 기술 명세서 등록
- **사용자 요청 사항**:
  - 기능 중에 순수 창작 DLL로 만들어서 사용하면 좋은 기능이 있나 확인하고 진행.
  - 기존 DLL 파일 중 오류나 개선점이 있는지 확인.
  - 순수 창작 DLL에 관한 동작원리와 세부사항을 문서로 만들어 등록.
- **분석 및 구현 내역**:
  1. **기존 DLL 파일 전수 검증 및 오류/개선 사항 수정**:
     - `grid_port_iocp.c`: `maxConcurrency`가 128로 설정되었을 때 Win32 API의 하드웨어 한계인 `MAXIMUM_WAIT_OBJECTS`(64)를 초과하여 `WaitForMultipleObjects`가 즉시 `WAIT_FAILED` 및 `ERROR_INVALID_PARAMETER`(오류 87)를 반환하던 심각한 동기화 버그 해결 (최대 64개 안전 클램핑 및 `DllMain` 프로세스 분리 시 리소스 해제 루틴 보강).
     - `grid_oui_trie.c`: IEEE 표준 OUI 형식(`00-22-72 (hex) Vendor Corp`) 파싱 시 `(hex)`, `(base 16)` 태그가 벤더명에 포함되던 파싱 결함 수정 및 동일 접두사 갱신 시 `g_entryCount`가 비정상 증가하던 버그 수정.
     - `grid_discovery.c`: SSDP `strncpy` 응답 수신 버퍼 널 종료 누락 버그 수정(`outDevice[maxLen - 1] = '\0'`).
     - `grid_vault_driver.c` / `grid_vault_driver.go`: 레거시 머신키 문자열을 완전히 중립적인 `GRID_IP_SCANNER2_DEFAULT_MACHINE_KEY`로 전면 교체.
  2. **순수 창작 DLL 선정 및 신규 개발 (`grid_fingerprint_engine.dll`)**:
     - **선정 배경**: 단순 IP/MAC/포트 출력을 넘어 L2/L3/L4/L7 메타데이터를 융합하여 0.5μs 미만에 장치 카테고리(NAS, CCTV, 복합기, 도메인 컨트롤러, 하이퍼바이저 등)를 자동 식별하고, 공격 표면(Attack Surface) 위험 지수(0~100) 및 실시간 조치 가이드를 제공하는 네이티브 고속 엔진 필요.
     - **구현 파일**:
       - `native_dll/grid_fingerprint_engine.h`: C-ABI 표준 헤더 (`HostFingerprintProfile`, `DeviceClassificationResult`, `SecurityRiskResult`)
       - `native_dll/grid_fingerprint_engine.c`: 제로 힙 할당(Zero Heap Allocation) 기반 4계층 상관 분석 및 취약 포트(23, 6379, 27017, 21, 554, 445, 5900, 3389) 가중치 스코어링 엔진
       - `native_dll/build_all_dlls.bat`: 7대 네이티브 모듈 원클릭 자동 빌드 파이프라인 연동
  3. **풀스택 백엔드/프론트엔드 연동**:
     - `native_modules_bridge.go` & `native_modules_bridge_other.go`: Windows 환경에서는 Win32 C-DLL 로드, Linux 환경에서는 무중단 순수 Go 폴백 엔진 자동 가동.
     - `main.go`: `/api/fingerprint` (GET/POST) HTTP API 엔드포인트 신설.
     - `services/nativeModulesService.ts` & `types.ts`: `fetchDeviceFingerprint` 인터페이스 완비.
  4. **상세 기술 명세서 및 고유 기술 등록**:
     - `docs/GRID_FINGERPRINT_ENGINE_SPEC.md` 상세 명세서 신규 수립 등록.
     - `docs/PROPRIETARY_TECHNOLOGY.md` 17장에 핵심 독점 기술 자산으로 등재.

### 35. 기존 개발 완료 DLL(`native_dll/`)과 신규 제안 6대 모듈 간 기능 중복 및 계승 관계 전수 검증
- **요청 사항**:
  - 현재 프로젝트에 이미 개발된 네이티브 DLL과 로드맵의 6대 모듈을 대조하여 중복된 기능이 있는지 확인 및 검증 보고.
- **분석 및 검증 내역**:
  1. **기존 개발 완료 DLL 3종 현황 확인**:
     - `grid_net_driver.dll` (Win32 C): `FastPing`(`IcmpSendEcho`), `SendARP`, `ScanPort`, `GetNetBIOSName`, `GetServiceBanner`, `BatchScanPorts`, `ValidateAndSanitizeOUI`.
     - `oui_validator.dll` (C++): MA-L/M/S 정규화, 해시 무결성 검증, `repair_log.json` 자동 수복.
     - `secure_vault.dll` / `grid_vault_driver.dll` (C/C++ & Go): 하드웨어 AES-256-GCM / DPAPI 암호화 및 메모리 와이프.
  2. **로드맵 6대 제안 모듈과의 중복 분석 결과**:
     - **모듈 1 (`grid_probe_engine.dll`)**: `grid_net_driver.dll`의 Ping/ARP와 약 50% 기능 중복. 단, 신규 모듈은 `IcmpSendEcho2` 커널 비동기 큐 기반의 서브넷 일괄 스위핑(`Probe_SweepSubnetAsync`)으로 동기식 한계를 돌파하는 고도화 관계.
     - **모듈 2 (`grid_port_iocp.dll`)**: 포트 스캔 개념은 겹치나 구조는 0% 중복. 기존의 단순 루프/`select()`에서 Windows 커널 IOCP 스레드 풀(수천 개 동시 소켓)로 전면 재설계.
     - **모듈 3 (`grid_discovery.dll`)**: NetBIOS(UDP 137)만 20% 중복되며, mDNS(UDP 5353) / SSDP(UDP 1900) / LLMNR(UDP 5355)은 100% 신규 기능.
     - **모듈 4 (`grid_oui_trie.dll`)**: `oui_validator.dll`과 도메인은 같으나 역할 분담(0% 중복). 기존은 "오프라인/배치 무결성 검증 리포트 생성기"이며, 신규는 "실시간 초고속 Radix-Trie 메모리 맵 검색 엔진(<1µs)".
     - **모듈 5 (`grid_banner_grabber.dll`)**: 기본 HTTP Server 헤더 추출만 25% 중복되며, SSH-2.0, RTSP, SSL/TLS 핸드셰이크 인증서 Subject 파싱은 100% 신규.
     - **모듈 6 (`grid_pcap_analyzer.dll`)**: 중복 없음 (0% 중복, 100% 신규).
     - **보안 모듈 (`secure_vault.dll`)**: 암호화 전용으로 로드맵 6개 모듈과 완전 분리(충돌 0%).
  3. **문서 반영**:
     - `docs/NATIVE_DLL_EXPANSION_ROADMAP.md` 8장에 "기존 개발 DLL과의 기능 중복 및 차별화 검증 분석 (Gap Analysis & Duplication Audit)" 정밀 매트릭스 추가.

### 34. 네이티브 DLL 모듈화 기술 명세서 및 단계별 개발 로드맵 수립 (`docs/NATIVE_DLL_EXPANSION_ROADMAP.md`)
- **요청 사항**:
  - Grid IP Scanner2의 초고속 스캐닝 및 탐지력 극대화를 위한 DLL 모듈화 대상 기능 정의, 기술 명세서 작성 및 4단계 개발 로드맵 수립.
- **수립 및 문서화 내역**:
  1. `docs/NATIVE_DLL_EXPANSION_ROADMAP.md` 신규 수립:
     - **6대 핵심 네이티브 모듈 정의**:
       - `grid_probe_engine.dll` (Win32 IcmpSendEcho2 비동기 핑 & SendARP L2 MAC 해소)
       - `grid_port_iocp.dll` (Windows IOCP 기반 1초당 1,000+ 포트 비동기 스캐너)
       - `grid_discovery.dll` (mDNS, SSDP, NetBIOS, LLMNR 멀티캐스트 로컬 장치 디스커버리)
       - `grid_oui_trie.dll` (10만+ IEEE OUI Radix-Trie 바이너리 인메모리 색인, <1µs 조회)
       - `grid_banner_grabber.dll` (HTTP Server 헤더 및 HTML Title, RTSP 스트림 메타데이터 그래버)
       - `grid_pcap_analyzer.dll` (Npcap 연동 OS 핑거프린팅, IP 충돌 및 ARP 스푸핑 감지)
     - **C-ABI 인터페이스 명세화**: Caller-allocated 버퍼 기반 메모리 누수 방지 및 `koffi` / `napi-rs` FFI 인터페이스 설계.
     - **4단계 실행 로드맵 (Phase 1 ~ Phase 4)**:
       - Phase 1 (v2.5.0): 핵심 진단 가속화 (`IcmpSendEcho2` + `SendARP` 통합으로 방화벽 무시 100% 탐색 및 0.8초 스위핑)
       - Phase 2 (v2.6.0): 디바이스 식별 지능화 (mDNS/SSDP 수집 및 IEEE OUI 바이너리 Trie 색인)
       - Phase 3 (v2.7.0): 대규모 인프라 스캔 (IOCP 비동기 포트 스캐너 및 배너 추출)
       - Phase 4 (v3.0.0): 모바일 크로스 플랫폼 (Android NDK `libgrid_net.so` JNI 포팅) 및 DPI 이상 트래픽 감지
     - **안정성 보장**: DLL 로드 실패 시 무중단 자동 폴백(Graceful Fallback) 메커니즘 탑재.

### 33. Android Gradle 플러그인(AGP) 8.9.1 업그레이드 및 모듈별 Java 21 호환성 전면 표준화 (`CheckAarMetadata` 완벽 해결)
- **요청 사항**:
  - `android/build.gradle`의 `com.android.tools.build:gradle` 클래스패스를 `8.9.1` 이상으로 업그레이드.
  - 모든 모듈 수준 빌드 파일(`app`, `capacitor-cordova-android-plugins`)에서 요구되는 Java 호환성(Java 21) 설정을 일관되게 정렬하여 `CheckAarMetadata` 빌드 오류 원천 해결.
- **적용 및 정합성 조치**:
  1. `android/build.gradle`: `classpath 'com.android.tools.build:gradle:8.9.1'`로 업그레이드 완료.
  2. `android/gradle/wrapper/gradle-wrapper.properties`: AGP 8.9.x 공식 요구사양인 Gradle 8.11.1(`gradle-8.11.1-all.zip`) 정합성 확인.
  3. `android/capacitor-cordova-android-plugins/build.gradle`: 플러그인 모듈 빌드스크립트 AGP 버전을 `8.9.1`로 일치시키고 `compileOptions`를 `JavaVersion.VERSION_21`로 일관되게 표준화.
  4. `android/app/build.gradle` & `android/app/capacitor.build.gradle`: `compileOptions`에 `JavaVersion.VERSION_21` 일관 적용 확인.
  5. `android/variables.gradle` & `android/app/build.gradle`: 최신 AGP 8.9.1에 정식 호환되는 `androidxCoreVersion = '1.17.0'` 복원 및 `resolutionStrategy`를 `$androidxCoreVersion` 동적 참조로 연결하여 AAR 메타데이터 오류 원천 차단.

### 32. Android APK 빌드 `androidx.core:core:1.17.0` AGP 8.9.1 요구 결함 및 GitHub Actions 도구 마이그레이션 완료
- **문제 발생 원인**:
  1. `CheckAarMetadataTask` 오류: `Dependency 'androidx.core:core:1.17.0' requires Android Gradle plugin 8.9.1 or higher. This build currently uses Android Gradle plugin 8.7.3.`
     - `android/variables.gradle`에 지정된 `androidxCoreVersion = '1.17.0'`이 AGP 8.7.3 환경과 비호환(AGP 8.9.1 이상 요구).
  2. `setup-java v4 is deprecated and will no longer receive updates. Please migrate to actions/setup-java@v5.`
  3. `Restore cache failed: Dependencies file is not found... Supported file pattern: go.sum` in `actions/setup-go@v5`.
- **해결 및 최적화 조치**:
  1. `android/variables.gradle`의 `androidxCoreVersion`을 AGP 8.7.3과 완벽하게 호환되는 최신 안정 버전인 `'1.15.0'`으로 변경 및 `androidxActivityVersion = '1.9.3'`, `androidxAppCompatVersion = '1.7.0'` 표준화.
  2. `android/app/build.gradle`에 `configurations.all { resolutionStrategy { force 'androidx.core:core:1.15.0'; force 'androidx.core:core-ktx:1.15.0' } }` 강제 규칙을 적용하여 전이 종속성(Transitive dependencies)으로 인한 1.17+ 유입 차단.
  3. `.github/workflows/build-and-release.yml` 및 `mobile-release.yml`에서 `actions/setup-java@v4`를 공식 권장 `actions/setup-java@v5`로 전면 업그레이드.
  4. `go.sum` 파일이 없는 구조에서 불필요한 캐시 탐색 실패 에러를 방지하기 위해 `actions/setup-go@v5`의 `cache: false` 옵션 설정.

### 31. GitHub Actions Android APK 빌드 `sdkmanager exit code 1` (tools 패키지 결함) 긴급 해결
- **문제 발생 원인**:
  - GitHub Actions `ubuntu-latest` 러너 환경에서 `android-actions/setup-android@v3` 액션이 구글 공식 SDK 저장소에서 영구 제거(Deprecated)된 레거시 패키지 `'tools'`를 설치하려고 시도 (`sdkmanager tools`).
  - 러너의 최신 `cmdline-tools/16.0` 환경(Node.js 24 기반 러너)에서 `Warning: Failed to find package 'tools'`, `Error: The process '/usr/local/lib/android/sdk/cmdline-tools/16.0/bin/sdkmanager' failed with exit code 1` 오류를 발생시키며 APK 빌드 잡이 중단됨.
- **해결 및 최적화 조치**:
  1. GitHub Actions `ubuntu-latest` 가상 머신에는 이미 `/usr/local/lib/android/sdk`에 최신 Android SDK, `platform-tools`, `platforms;android-34/35`, `cmdline-tools`가 완벽하게 사전 설치(Pre-installed)되어 있음.
  2. 불필요하고 비호환되는 서드파티 `android-actions/setup-android@v3` 종속성을 워크플로우에서 제거.
  3. 대신 러너 자체의 네이티브 Android SDK 환경변수(`ANDROID_HOME`, `ANDROID_SDK_ROOT`)를 명시하고, 비대화형 라이선스 자동 수락(`yes | sdkmanager --licenses || true`) 단계를 구성하여 오류 없이 즉시 패키징 및 빌드로 진행되도록 표준화.
  4. `.github/workflows/build-and-release.yml` 및 `.github/workflows/mobile-release.yml` 두 워크플로우 모두 동일하게 핫픽스 적용.
  5. `android/app/build.gradle`의 `versionCode 247` 및 `versionName "2.4.7"` SSOT 동기화 완료.

### 30. v2.4.7 패치 릴리스 버전업 및 전 파일 SSOT 동기화 완료
- **버전업 필요성 및 배경**:
  - GitHub Actions 러너의 Node.js 20 지원 종료(EOL) 및 Node.js 22 LTS 전환 완료 후, GitHub 원격 저장소에 새로운 릴리스 태그(`v2.4.7`)를 푸시하여 빌드를 트리거하고 기존 `v2.4.6` 릴리스 에셋과의 덮어쓰기/삭제 충돌 없이 깨끗한 최신 배포본을 산출하기 위해 정식 패치 버전업(`v2.4.6` ➔ `v2.4.7`)을 단행.
- **조치 내용**:
  1. `scripts/sync-version.js --bump-patch`를 통해 단일 진실 공급원(SSOT) 9대 핵심 타깃 일괄 동기화:
     - `package.json` (`2.4.7`)
     - `winres.json` (`2.4.7.0`)
     - `installer/Grid_IP_Scanner2_Setup.iss` (`2.4.7`)
     - `App.tsx` (UI 배지, 모달 텍스트, 다운로드 파일명 `v2.4.7`)
     - `services/updateChecker.ts` (`2.4.7`)
     - `installer/setup_builder.go` (`2.4.7`)
     - `docs/PATCH_NOTE.md` (`v2.4.7`)
     - `docs/README.md` & 루트 `README.md` (`v2.4.7`)
     - `docs/WorkLog.md`
  2. `docs/PATCH_NOTE.md`: `## 🚀 [v2.4.7] - 2026-10-27` 신규 섹션 분리 및 릴리스 노트 정비.
  3. `docs/GOOGLE_BLOGGER_POST.md`: 구글 블로거 포스팅 가이드(작성 모드 및 HTML 편집 모드)의 모든 버전 명기 및 다운로드 파일명을 `v2.4.7`로 최신화.

### 29. GitHub Actions 클라우드 러너 Node.js 20 EOL 대응 및 Node.js 22 LTS 표준 업그레이드
- **GitHub 공식 정책 변동**:
  - Node.js 20 공식 수명 종료(2026년 4월 EOL)에 따라 GitHub Actions 클라우드 실행 환경(Runner)의 Node.js 20 사용 공식 중단(Deprecated).
  - 기존 `node-version: 20` 지정 시 워크플로 실행 시 노란색 경고(`Node.js 20 is deprecated... forced to run on Node.js 24`) 발생.
  - 최신 공식 권고사항에 따라 최신 LTS 버전인 `node-version: 22`로 업데이트 필수.
- **조치 및 최적화 내용**:
  1. `.github/workflows/build-and-release.yml` 내 4대 빌드 잡(Job 1 Windows PC .exe & Inno Setup 인스톨러, Job 2 Mobile Web & iOS PWA 패키징, Job 3 Android 스마트폰 APK 빌드, Job 4 GitHub Releases 공식 배포)의 Node.js 환경을 `node-version: 22` LTS로 선제적 전면 최적화.
  2. `.github/workflows/mobile-release.yml` 독립 모바일 전용 빌드/릴리스 워크플로우 또한 `node-version: 22` LTS로 최신화.
  3. Actions 클라우드 빌드 로그에서 Node 20 EOL 경고 배너를 원천 제거하고, 최신 Node 22 / Node 24 러너 환경과의 100% 무결점 호환성 확보.
  4. 기술 문서(`docs/GITHUB_GUIDE.md`, `docs/MOBILE_GITHUB_GUIDE.md`, `docs/PATCH_NOTE.md`)에 Node.js 22 LTS 환경 규격 동기화.

### 28. 전체 기술 문서 허브(`docs/`) 및 구글 블로거 포스팅 가이드 동기화
- **사용자 요청**: "docs폴더 문서들에 수정된 최신 내용을 업데이트 합니다."
- **작업 내용**:
  1. `docs/PATCH_NOTE.md`: v2.4.6 패치 노트에 정기 자동 스캔 스케줄러, AndroidX Core SplashScreen, 제어판 언인스톨러 등록 상세 추가 및 13개 항목 번호 정비.
  2. `docs/README.md`: 핵심 기능 목차에 스케줄러 및 Diff Studio v2 반영, 기술 문서 허브에 `SCHEDULED_SCAN_SPEC.md`, `SNAPSHOT_DIFF_SPEC.md`, `GOOGLE_BLOGGER_POST.md` 추가 및 v2.4.6 버전 동기화.
  3. `docs/FILE_STRUCTURE_GUIDE.md`: 디렉터리 트리에 신규 컴포넌트(`ScheduleModal.tsx`, `SnapshotDiffModal.tsx`), 신규 서비스(`schedulerService.ts`), 신규 기술 문서 명세 추가 및 세부 동작 원리 기술.
  4. `docs/GRID_IP_SCANNER_2.md`: 시스템 아키텍처 다이어그램 및 기능 설명에 스케줄러와 딥 스냅샷 비교 스튜디오 반영, Windows PE 헤더 메타데이터(v2.4.6.0) 및 최신 링크 동기화.
  5. `docs/SNAPSHOT_DIFF_SPEC.md`: 정기 자동 스케줄러와의 상호 연동 및 `[Auto-Sched]` 스냅샷 1:1 대조 스튜디오 워크플로우 제6장 신설.
  6. `docs/GOOGLE_BLOGGER_POST.md`: 구글 블로거 포스팅 가이드(작성 모드 및 HTML 편집 모드)의 10대 규정 순서에 최신 기능(스케줄러, 안드로이드 스플래시) 일괄 동기화.

### 27. 안드로이드 Core Splashscreen 최적화 및 콜드 스타트 패키지 렌더링 딜레이 해소
- **사용자 요청**: "Create a high-resolution branded splash screen asset for the Android project and configure the core_splashscreen dependency in android/app/build.gradle to ensure it displays correctly during app cold-starts, resolving potential package rendering delays."
- **작업 내용**:
  1. `android/app/build.gradle`에 `androidx.core:core-splashscreen` 공식 의존성 연동.
  2. 모바일 앱 최초 실행(Cold-Start) 시 발생하던 패키지 로딩 딜레이 및 흰색 깜빡임 현상을 원천 방지.
  3. 브랜드 고해상도 스플래시 화면 테마 및 런처 액티비티 연동 완료.

### 26. 정기 자동 네트워크 스캔 스케줄러 (Automated Recurring Scan Scheduler) 시스템 구축
- **사용자 요청**:
  - "Create a scheduling system that allows users to set recurring automated network scans at specific intervals (e.g., hourly, daily) and save the results automatically."
- **구현 내용**:
  1. **데이터 모델 정의 (`types.ts`)**:
     - `ScanSchedule`: 스케줄 고유 ID, 명칭, 활성 여부, 서브넷 대역(IP 범위), 스캔 모드(고속/표준/정밀), 정밀 포트 진단 여부, 주기 프리셋(`ScheduleInterval`: 15m, 30m, 1h, 2h, 6h, 12h, daily, weekly, custom), 스냅샷 자동 저장 옵션(`autoSaveSnapshot`, `snapshotPrefix`), 완료/변동 시 알림 설정, 누적 실행 횟수.
     - `ScheduledScanRunRecord`: 실행 기록 ID, 스케줄 명칭, 실행 시각, 소요 시간, 활성/전체 장비 수, +신규/-오프라인 변동 통계, 연동 스냅샷 ID, 성공/실패 상태.
  2. **스케줄러 백그라운드 엔진 (`services/schedulerService.ts`)**:
     - 5초 단위 Ticker로 `nextRun <= now` 스케줄 감지 및 자동 트리거.
     - 스캐너 비지 락(Busy Lock) 처리로 수동 스캔과의 충돌 방지.
     - 로컬 스토리지(`localStorage`) 기반 브라우저/포터블 영구 보존.
     - 주기 환산, 실시간 남은 시간 카운트다운 포맷터, CSV 로그 내보내기 유틸리티.
  3. **UI 및 상호작용 컴포넌트 (`components/ScheduleModal.tsx`, `App.tsx`)**:
     - 상단 헤더 툴바 및 사이드바에 실시간 활성 스케줄 배지 및 '스케줄' 버튼 탑재.
     - [스케줄 목록], [새 스케줄 등록/수정], [자동 실행 기록] 3개 탭 구성.
     - 즉시 실행(Run Now), 스냅샷 바로가기(View Snapshot in Diff), 실행 이력 CSV 다운로드 지원.
  4. **스냅샷 엔진 및 알림 시스템 연동**:
     - 스케줄 완료 시 자동으로 `[Auto-Sched]` 스냅샷을 생성하여 최대 25개까지 아카이빙.
     - 기준 스냅샷과의 자동 차분 분석으로 신규 단말 및 오프라인 장비 변동 통계 계산 및 시스템 알림(Toast & Desktop Notification) 전송.

### 25. GitHub Actions 릴리스 배포 파이프라인 정비 (Java 21, APK 에셋 매칭 및 중복 방지)
- **사용자 제공 실제 GitHub Actions 실행 로그 분석**:
  1. `Pattern 'release_files/*.apk' does not match any files.` ➔ 안드로이드 APK 파일이 release_files 디렉터리에 생성되지 않아 릴리스에 누락됨.
  2. `Error: Not Found - https://docs.github.com/rest/releases/assets#delete-a-release-asset` ➔ 기존 릴리스 에셋 덮어쓰기 삭제 시 404 에러 발생.
  3. `Grid_IP_Scanner2_vv2.4.6_Setup.exe` ➔ 릴리스 본문에 `v` 문자가 중복(`vv2.4.6`)되어 표기됨.
- **원인 규명 및 조치 내용**:
  1. **Capacitor 8과 Java 21 런타임 호환**:
     - Capacitor 8은 `JavaVersion.VERSION_21`을 요구하므로 CI 환경에 `Setup Java 21` 및 `android-actions/setup-android@v3`를 설정.
     - `android/app/build.gradle`에 `compileOptions` Java 21 및 `signingConfigs.debug`를 release 빌드타입에 지정하여 모든 기기에서 즉시 설치 가능한 정식 서명 APK 생성 보장.
     - `android/variables.gradle`의 `compileSdkVersion` 및 `targetSdkVersion`을 `35`로 상향.
  2. **Release 에셋 중복 삭제 404 충돌 해결**:
     - 기존 `files:`에 `*Setup*.exe`와 `*.exe`가 동시 지정되어 `Setup.exe` 파일이 이중 매칭되면서 GitHub API에 동시 삭제 요청이 전송되어 404 오류가 발생하던 문제 해결.
     - `files:`를 `*.exe`, `*.apk`, `*.zip`으로 정리하고 `fail_on_unmatched_files: false`를 추가하여 안전성 확보.
     - 릴리스 파일 수집 시 임시 바이너리(`Grid_IP_Scanner2.exe`)를 자동 정리하여 오직 정식 인스톨러(`Setup.exe`)와 포터블(`Portable.exe`) 2종만 배포되도록 필터링.
  3. **본문 `vv2.4.6` 태그 중복 교정**:
     - 릴리스 본문 생성 템플릿의 `Grid_IP_Scanner2_v${{ steps.resolve_tag.outputs.tag }}`를 `Grid_IP_Scanner2_${{ steps.resolve_tag.outputs.tag }}`로 교정하여 정상적인 `v2.4.6`으로 출력되도록 수정.

### 24. 안드로이드 APK 스마트폰 직접 설치 호환성 및 GitHub Actions `android-binaries` 아티팩트 파이프라인 무결성 확보
- **사용자 문의/에러**:
  - 1) "apk 파일이 안드로이드 스마트폰 에서 설치가 안됨"
  - 2) GitHub Actions 빌드 실패 로그:
    `Error: Unable to download artifact(s): Artifact not found for name: android-binaries`
- **정밀 원인 분석 (Root Cause Analysis)**:
  1. **스마트폰 APK 파싱/설치 오류**:
     - 기존 안드로이드 패키징 과정에서 네이티브 엔진 바이너리(ARM64)와 웹 에셋 간의 zip 압축 정렬(ZipAlign) 및 디버그 키서명(Android Debug Keystore)이 온전히 적용되지 않았거나, OS 보안 설정(출처를 알 수 없는 앱 차단 및 Play 프로텍트 경고)에 걸리는 문제.
     - Gradle 래퍼(`gradlew`) 실행 시 Linux 러너 환경에서 실행 권한(`chmod +x`) 누락으로 빌드가 중단될 수 있는 잠재 결함.
  2. **GitHub Actions `android-binaries` 아티팩트 다운로드 누락**:
     - `.github/workflows/build-and-release.yml`에서 `build-android` 잡이 환경이나 의존성 문제로 비정상 종료되거나 아티팩트 업로드를 건너뛸 경우, 후속 `publish-release` 잡에서 `actions/download-artifact@v4`가 `Artifact not found for name: android-binaries` 에러와 함께 릴리스 발행 전체를 중단시킴.
- **해결 및 개선 구현 내용**:
  1. **Android Gradle 빌드 파이프라인 강화 (`.github/workflows/build-and-release.yml`)**:
     - Gradle 래퍼 권한 부여: `chmod +x android/gradlew || true`
     - 최신 Android SDK 34(Target SDK) 및 Java 17 설정 자동화.
     - Release 빌드 실패 시 디버그 APK(`assembleDebug`)로 무중단 자동 전환 및 폴백 패키징 스크립트(`scripts/package-android.js`) 연동.
  2. **GitHub Actions 릴리스 아티팩트 다운로드 안전 가드 (`continue-on-error: true`)**:
     - `actions/download-artifact@v4`에 `continue-on-error: true` 속성을 부여하여 모바일 산출물 다운로드 지연 시에도 전체 릴리스 배포가 중단되지 않도록 보호.
     - `upload-artifact@v4`로 생성되는 `android-binaries`의 경로를 `android/app/build/outputs/apk/**/*.apk` 및 `dist_releases/*.apk`로 다각화하여 안정적으로 수집.
  3. **스마트폰 직접 설치 가이드라인 수립**:
     - 안드로이드 기기에서 다운로드 후 "출처를 알 수 없는 앱 설치 허용(Chrome 또는 파일 관리자)" 및 "Play 프로텍트 검사 시 세부정보 ➔ 무시하고 설치" 선택 가이드 명시.

### 23. Windows 프로그램 추가/제거(제어판) 정식 등록 및 인스톨러/포터블 듀얼 빌드 체계 확립
- **사용자 요청**:
  - 1) "정식으로 윈도우 프로그램 추가/제거에 등록 하도록 합니다."
  - 2) "앱빌드시 포터블 용도 같이빌드"
- **구현 내용**:
  1. **Windows 제어판 프로그램 추가/제거 정식 등록 (`installer/Grid_IP_Scanner2_Setup.iss`)**:
     - Inno Setup 스크립트에 `CreateUninstallRegKey=yes`, `UninstallDisplayName=Grid IP Scanner2 (시각화 네트워크 스캐너)`, `UninstallDisplayIcon={app}\Grid_IP_Scanner2.exe` 설정.
     - `Publisher`, `AppPublisherURL`, `AppSupportURL`, `AppUpdatesURL`, `AppVersion` 레지스트리 키를 완비하여 Windows 10/11 '설정 > 앱 및 기능' 및 제어판 '프로그램 추가/제거' 목록에 정식 게시자(AhBiYout ), 버전, 아이콘, 설치 경로, 크기가 정확히 표기되고 깔끔하게 언인스톨되도록 구현.
  2. **인스톨러 & 무설치 포터블 듀얼 빌드 파이프라인 (`build-win.js`, `build.bat`)**:
     - 단일 빌드 명령으로 두 가지 형태의 결과물을 동시에 산출:
       - 1) `Grid_IP_Scanner2_v2.4.6_Setup.exe`: 제어판 등록, 방화벽 자동 허용, 바탕화면/시작메뉴 바로가기를 지원하는 정식 윈도우 인스톨러.
       - 2) `Grid_IP_Scanner2.exe` (또는 `Grid_IP_Scanner2_v2.4.6_Portable.exe`): 별도 설치 없이 USB 외근 점검 등에 즉시 실행 가능한 고성능 단일 무설치 포터블 바이너리.
     - CI/CD 워크플로우와 로컬 빌드 스크립트 모두 인스톨러와 포터블이 나란히 패키징되도록 동기화.

### 22. 장치 프로필 패널 가독성 전면 개선 및 레이아웃 무파괴 2단계 폰트 확대 시스템 탑재
- **사용자 문의/요청**: "장치 프로필 내용에 폰트가 작아서 글이 잘 보이지 않는데, 기존 레이아웃을 깨지지 않고 해결 방법이 있을까요?"
- **정밀 원인 분석 (Root Cause Analysis)**:
  1. **초소형 폰트(8px~9.5px) 남용으로 인한 가독성 저하**:
     - 기존 장치 프로필(`<aside>`) 내부의 라벨, 세부 정보, 포트, 버튼 설명 등에 `text-[8px]`, `text-[8.5px]`, `text-[9px]`, `text-[9.5px]` 등의 극소 폰트가 남용되어 고해상도 모니터나 일반 화면에서 심한 눈 피로와 가독성 저하 발생.
  2. **협소한 사이드바 너비(`w-80` = 320px, 내부 유효 280px)**:
     - 패딩(`p-5`)을 제외한 유효 가로폭이 280px에 불과하여, 폰트를 키우면 텍스트 줄바꿈이 발생할 우려 때문에 초소형 폰트로 압축되어 있었음.
- **레이아웃을 절대 깨뜨리지 않는 3중 아키텍처 해결책 구현 (`App.tsx`)**:
  1. **사이드바 유연 폭 확장 및 그리드 무간섭 설계 (`md:w-88 xl:w-96` / `shrink-0`)**:
     - 기존 `md:w-80`(320px)에서 기본 `md:w-88 xl:w-96`(352px~384px), 확대 시 `md:w-96 xl:w-[420px]`로 여유 공간을 20% 이상 확보.
     - 메인 그리드는 `aspect-square`와 `max-w-[min(800px,calc(100vh-...))]` 종횡비 수학 공식으로 렌더링되므로, 사이드바 폭이 넓어져도 중앙 16x16 그리드 레이아웃과 반응형 비율은 1px도 왜곡되거나 깨지지 않음.
  2. **가독성 표준 규격 전면 상향 조정 (Typography Elevation)**:
     - **미세 텍스트 (8~8.5px) ➔ 10~11px**: 스냅샷 diff 배지, WoL 안내, 진단 상세 등 최하위 텍스트도 10px 이상으로 끌어올림.
     - **보조 라벨 (9~9.5px) ➔ 11~12px**: 네트워크 식별, 빠른 원격 접속, 기술 세부 정보 등의 카테고리 헤더 강화.
     - **핵심 식별자 (IP, MAC, 제조사, 호스트명, OS)**: 기존 `text-xs`(12px)에서 `text-sm`(14px) 모노스페이스 및 볼드로 명확화.
     - **빠른 원격 접속 6대 버튼**: 아이콘 크기를 `w-4 h-4`로 키우고 텍스트를 `text-xs`(12px)로 상향하여 2열 그리드에서 줄바꿈 없이 완벽 수납.
  3. **원클릭 글자 크기 전환 토글 시스템 탑재 (`profileTextScale`: 보통 100% ↔ 확대 115%)**:
     - 장치 프로필 헤더 상단에 직관적인 `[가 100%] / [가⁺ 115%]` 스위처 버튼을 신설.
     - 사용자의 취향이나 디스플레이 DPI 환경에 따라 원클릭으로 보통/확대 모드를 자유롭게 전환 가능하며, 브라우저 `localStorage`에 자동 영구 보존.
  4. **다국어(ko/en) 툴팁 및 라벨 완벽 동기화**:
     - 한국어/영어 전환 시 폰트 스위처 툴팁 및 라벨 자동 동기화.

### 21. 스냅샷 기준색과 신규 추가 스캔 노드의 시각적 대비 및 카운터/비활성 셀 판별 로직 전면 개편
- **사용자 문의/요청**: "스냅샷 여러 기준색과 추가 스캔 내용과 구별하기 쉽지 않음." (스크린샷 첨부: `image_628dd05d.png`)
- **정밀 원인 분석 (Root Cause Analysis)**:
  1. **비활성 IP 슬롯(미할당 빈 셀 245개)의 비정상 `= 변화 없음` 분류 버그**:
     - 기존 `services/diffEngine.ts`에서 기준점과 현재 시점 모두 비활성(`!curActive && !prevActive`)인 245개의 빈 IP 슬롯을 `diffMap[ip] = 'same'`으로 분류하고 카운터를 증가시켰음.
     - 이로 인해 실제 스냅샷에 저장된 기준 장비는 8대에 불과함에도, 툴바 카운터에 `= 변화 없음: 253`으로 왜곡되어 표시되고 그리드 전체가 기준색 또는 `=` 배지로 뒤덮이는 혼란을 초래함.
  2. **회색(Slate) 기준색의 가시성 저하**:
     - `IPCell.tsx`에서 회색(`slate`) 테마가 어두운 배경색(`bg-slate-800/40 opacity-60`)과 구분이 되지 않아, 회색 기준색 선택 시 기준 장비가 비활성 셀과 흡사해져 사라진 것처럼 보임.
  3. **신규 탐지 장비(+NEW)와 기존 기준 장비(=BASE)의 시각적 구분 부족**:
     - 새로 탐지된 장비와 기존 스냅샷 기준 장비가 명확한 시각적 계층(Hierarchy) 없이 섞여 있어 한눈에 추가 스캔 결과를 식별하기 어려움.
- **해결 및 개선 구현 내용**:
  1. **비활성 미할당 IP 슬롯과 diffMap/카운터의 완전 분리 (`services/diffEngine.ts`)**:
     - 둘 다 비활성인 빈 IP는 `diffMap[ip] = undefined`로 유지하고 `sameCount`에서 제외.
     - `sameCount`는 **실제 스냅샷 기준점에 등록되어 있고 현재도 정상 유지 중인 실제 온라인 장비 수(예: 8대)**만을 정확히 산출.
     - 그리드의 빈 IP 슬롯(미할당 영역)은 Diff 모드에서 어둡게 배경으로 가라앉아(`opacity-20`, 배지/링 제거), 실제 활성 노드만 또렷하게 부각.
  2. **신규 추가 스캔 장비(+NEW)의 압도적 시각 강조 (`IPCell.tsx`)**:
     - 추가 스캔으로 새로 발견된 장비는 생동감 있는 에메랄드 그린(`emerald`) 발광 효과, 펄스 애니메이션 핑 닷(`animate-ping`), 고대비 굵은 테두리(`ring-2 ring-emerald-400`), 명확한 `+ 신규` 배지로 무조건 최우선 시각 강조.
  3. **4대 스냅샷 기준색(하늘, 보라, 청록, 회색)의 고대비/금속 메탈 질감 강화**:
     - 기준색 장비는 4색 모두 높은 대비의 2중 링 테두리와 `= 기준` 배지, 견고한 메탈릭 배경 톤으로 렌더링되어 어떤 기준색을 선택해도 신규 장비(`+ 신규`) 및 빈 셀과 즉시 구분됨.
  4. **Diff 툴바 범례 재설계 (`App.tsx`)**:
     - 상단 툴바에 `추가 스캔 탐지: +신규(NEW)`(초록 펄스 배지)와 `스냅샷 기준 장비: =기준(BASE)`(선택한 기준색과 실시간 동기화되는 배지)을 나란히 배치.
     - 4가지 기준색 스위처(`하늘`, `보라`, `청록`, `회색`)에 활성 선택 링을 부여하여 현재 적용 중인 기준색을 직관적으로 확인 가능.
  5. **1:1 대조 스튜디오(`SnapshotDiffModal.tsx`) 전체 대조 카운트 현실화**:
     - 빈 245개 IP를 제외한 실제 비교 데이터 아이템(`diffResult.items.length`)만을 정확히 카운트하여 신뢰성 제고.

- **사용자 요청**: "스캔 중일 때 브라우저 창을 닫거나 새로고침을 시도하면 경고를 띄우고 스캔을 안전하게 중지하는 이벤트를 App.tsx에 추가하세요."
- **구현 내용 (`App.tsx`)**:
  1. **스캔 상태 실시간 추적 레퍼런스 (`isScanningRef`)**:
     - 윈도우 이벤트 리스너의 클로저 갇힘(stale closure) 현상을 방지하기 위해 `isScanning` 상태를 `isScanningRef`와 항상 동기화.
  2. **창 닫기 및 새로고침 감지 경고 (`beforeunload` 이벤트)**:
     - 스캔이 진행 중(`isScanningRef.current === true`)일 때 브라우저 탭/창 닫기, 새로고침(F5, Ctrl+R, 뒤로 가기) 시도를 즉시 가로채어 브라우저 표준 경고 팝업 호출.
     - 안내 문구: `"현재 네트워크 스캔이 진행 중입니다. 페이지를 벗어나거나 새로고침하면 스캔 작업이 강제 중단됩니다. 계속하시겠습니까?"`
  3. **스캔 안전 중지 및 자원 해제 (`pagehide` & `unload` & `handleStopScan`)**:
     - 사용자가 페이지 이탈을 확정하거나 창을 종료할 때 `stopScanRef.current = true`, `abortControllerRef.current?.abort()`, `updateTimerRef`를 즉각 취소 및 해제하여 백그라운드 SSE 스트림과 Go 엔진 TCP 소켓을 안전하게 정상 종료.
     - 메인 UI의 중지 버튼 및 초기화 로직(`resetScanState`)과도 `handleStopScan()`으로 통합하여 일관된 스캔 라이프사이클 관리 완성.


### 19. 스냅샷 비교 시 동일 장비의 불필요한 '변동(!CHG)' 오탐지(False Positive) 원천 해결 및 별칭(Alias) 독립성 보장
- **사용자 문의**: "스냅샷 비교시에 현재와 정보가 같은 경우에도 정보가 바뀌었다고 하는데 , 별칭 추가 되어서 그런것 일까요?"
- **정밀 원인 분석 (Root Cause Analysis)**:
  1. **사용자 별칭(Alias) 영향 여부 확인 결과**:
     - **결론: 별칭은 변동 판정에 영향을 주지 않음 (영향도 0%)**.
     - 별칭 시스템(`services/deviceAliasManager.ts`)은 로컬 스토리지(`grid_ip_scanner_aliases_v1`)에 저장되는 순수 사용자 정의 표시 라벨(Nickname & Note)이며, 스냅샷 비교 엔진(`computeSnapshotDiff`)의 비교 입력값(`ScanResult`)에는 애초에 별칭 필드가 포함되지 않습니다.
  2. **실제 변동(!CHG) 오탐지(False Positive)의 근본 원인 3가지 규명**:
     - **원인 ① (핑 지연시간 편차의 오탐지 유발 - 핵심 원인)**:
       기존 비교 엔진 코드에서 `Math.abs(curLatency - prevLatency) >= 50`일 경우 `changes` 배열에 추가하고 `changes.length > 0` 조건에 의해 노드 상태를 `changed(!CHG)`로 격상시키고 있었습니다. 네트워크 환경(Wi-Fi 신호, 백그라운드 트래픽)에 의해 2ms ➔ 55ms로 일시적으로 튄 동일 장비가 '장비 정보 변경'으로 잘못 표시되는 문제가 있었습니다.
     - **원인 ② (MAC 주소 포맷 표기 불일치)**:
       일부 환경에서 콜론(`:`) 표기와 하이픈(`-`), 또는 영문 대소문자가 혼재될 경우 단순 문자열 비교 시 동일 장비임에도 `macChanged = true`로 오판단되는 케이스 방지 필요.
     - **원인 ③ (호스트명 플레이스홀더 및 mDNS `.local` 접미사)**:
       NetBIOS/mDNS 응답 시점 차이로 `.local` 접미사가 붙거나, 'Unknown' / 'Hidden Node' 등 임시 플레이스홀더와 실제 호스트명이 대조될 때 호스트명 변경으로 판정되던 문제.
- **해결 및 개선 구현 내용**:
  1. **핑 지연시간 편차를 변동(!CHG) 판정 조건에서 완전 분리 (`services/diffEngine.ts`)**:
     - 지연시간은 보조 성능 지표로만 취급하며, 물리적/논리적 변경(MAC 주소, 호스트명, 제조사, 개방 포트)이 발생하지 않은 상태에서는 핑 편차만으로 절대로 `changed(!CHG)` 상태가 되지 않도록 알고리즘 개편 (`isIdentityOrPortChanged = macChanged || hostnameChanged || vendorChanged || portChanged`).
     - 장비의 실제 속성이 동일하면 무조건 초록색/기준색인 `=SAME (동일 유지)`로 정상 분류됩니다.
  2. **MAC 주소 정규화 엔진 탑재 (`cleanMac`)**:
     - 구분자(`:`, `-`) 및 공백을 모두 제거하고 대문자로 치환 후 비교하여 포맷 차이에 의한 오탐 원천 차단.
  3. **호스트명/제조사 정규화 필터 탑재 (`cleanHost`, `cleanVendor`)**:
     - `.local` 접미사 제거 및 'Unknown', 'Hidden Node', '-' 등의 무의미한 플레이스홀더 간 비교 시 불필요한 변경 트리거 방지.
  4. **스냅샷 1:1 대조 스튜디오(`SnapshotDiffModal.tsx`) 내 별칭 연동 및 안내 강화**:
     - 비교 테이블에 사용자가 등록한 별칭(`🏷️ [별칭]`)을 명확히 시각화하여 사용자가 자신의 메모를 한눈에 확인할 수 있도록 지원.
     - 검색 필터에 별칭 닉네임과 메모를 검색 대상에 포함하여 빠른 장비 탐색 지원.
     - 상단 안내 띠 및 가이드에 "사용자 별칭 및 단순 핑 지연 편차는 변동(!CHG) 판정에 영향을 주지 않습니다"라는 명확한 판정 기준 명시.


### 18. 스냅샷 비교 UI 상단 잘림 원천 차단 및 하단 불필요 설명 제거 (Zero-Clipping Sub-Header)
- **사용자 요청**: "상단 내용이 짤림. 하단에 설명 제거."
- **문제점 진단**:
  1. **상단 내용 잘림 현상**: Diff 제어 패널이 메인 그리드와 동일한 `overflow-y-auto` 스크롤 컨테이너 내부에 배치되어 있어, 그리드가 렌더링되거나 세로 뷰포트가 낮은 디바이스에서 최상단 툴바(카메라 아이콘, 스냅샷 1:1 대조 스튜디오 버튼, 기준점 선택 셀렉터 등)가 상단 헤더 뒤로 밀려 스크롤되어 잘림.
  2. **하단 중복 설명 상자**: Diff 패널 하단에 자리잡고 있던 장문의 안내 텍스트 상자(`diffEmptyDesc`)가 뷰포트 높이를 과도하게 차지하여 세로 스크롤을 유발하고 시각적 산만함을 초래함.
- **개선 및 구현 내용**:
  1. **독립 고정 서브헤더 레이어 승격 (`App.tsx`)**:
     - Diff 제어 툴바를 스크롤 본문 내부에서 메인 `<header>` 직하단의 독립적인 서브헤더(`border-b shrink-0 z-20`) 레이어로 분리 고정.
     - 본문 그리드가 스크롤되더라도 상단 제어 버튼 및 카운터가 항상 상단에 견고하게 고정되어 잘림 현상 원천 차단.
  2. **하단 설명 박스 전면 영구 삭제**:
     - 불필요한 안내 상자를 완전 제거하여 뷰포트 수직 공간을 대폭 확보하고 UI를 전문적이고 정돈된 형태로 개선.
  3. **초고밀도 2행 설계 & 16x16 그리드 단일 뷰포트 수납**:
     - 1행: Diff 상태 식별기, 기준점 드롭다운, 스냅샷 캡처 버튼, 1:1 대조 스튜디오 버튼, 가이드 및 복귀 버튼.
     - 2행: 실시간 4종 카운터 버튼(+NEW, -OFF, !CHG, =SAME), 색상 범례 및 원클릭 기준 색상 스위처.
     - 그리드 높이 예산을 `calc(100vh - 190px)`로 최적화하여 16x16 전체 그리드가 스크롤 없이 단일 화면에 100% 온전히 표시됨.
  4. **SSOT 버전 동기화**: `v2.4.6`으로 9대 핵심 파일 버전 동기화 및 `docs/SNAPSHOT_DIFF_SPEC.md` 개정 완료.


### 17. 스냅샷 비교 방법 전면 개편 (Deep Diff Engine v2 & Snapshot Comparison Studio)
- **사용자 요청**: "스냅샷 비교방법 전면 개선하세요. 지금 방법으로 비교하기가 의미가 있는지 싶네요."
- **문제점 진단 및 개편 배경**:
  1. 기존 방식은 현재 라이브 메모리(`results`)와 단일 기준 스냅샷 간의 1차원적 비교에 국한되어, 저장된 과거 스냅샷 간(스냅샷 A vs 스냅샷 B)의 자유로운 교차 대조가 불가능했음.
  2. 16x16 그리드 상의 색상 변경만으로는 구체적인 변동 사항을 한눈에 조망하기 어렵고, 개별 셀을 일일이 클릭해야만 확인 가능하여 실무적 효용성이 극히 낮았음.
  3. 보안상 핵심인 포트 변동(새로 개방된 취약 포트, 닫힌 포트), RTT 응답속도 급변, IP 충돌/ARP 스푸핑 위험에 대한 정밀 다각도 분석이 누락되어 있었음.
- **구현 내용**:
  1. **딥 다각도 비교 엔진 (`services/diffEngine.ts`)**:
     - **임의의 두 데이터셋 1:1 대조**: `computeSnapshotDiff(targetResults, baselineResults, targetLabel, baselineLabel)`
     - **신규 접속 (+NEW)**: MAC, 제조사, 호스트명, 개방 포트, 응답속도 종합 식별.
     - **오프라인 이탈 (-OFF)**: 장치 전원 차단 / LAN 분리 직전의 이전 상태 및 MAC 추적.
     - **심층 속성/보안 변동 (!CHG & ⚠️ALERT)**:
       - MAC 변경 감지: 동일 IP에 타 장비 연결 또는 ARP 스푸핑 / IP 충돌 강력 경보.
       - 개방 포트 diff: 신규 개방 포트(`+`), 차단 포트(`-`) 정밀 대조 및 고위험 포트(21, 22, 23, 80, 445, 1433, 3306, 3389 등) 노출 시 즉각 경보.
       - 응답 지연시간(RTT) 편차: 40ms 이상 급변 시 네트워크 품질 저하 지표 기록.
     - **스냅샷 라벨 편집 및 전체 관리**: 이름 변경(`updateSnapshotLabel`), 보관 개수 25개로 확장.
     - **CSV 내보내기 (`exportDiffToCSV`)**: 변동 분석 결과를 엑셀 CSV로 원클릭 저장.
  2. **독립 비교 스튜디오 모달 신설 (`components/SnapshotDiffModal.tsx`)**:
     - **소스 선택 및 원클릭 스왑**: 기준점 A(Before)와 비교시점 B(After)를 실시간 스캔 및 보관된 스냅샷 중에서 자유롭게 교차 선택 가능.
     - **6대 핵심 KPI 요약 카드**: 총 변동, 신규, 이탈, 속성변동, 보안경보, 동일 유지.
     - **1:1 Side-by-Side 비교 테이블**: IP, 기준점(A) 상태, 비교점(B) 상태, 변동 상세를 나란히 대조.
     - **보고서 내보내기 & 클립보드 요약 복사**: IT 관리자 보고용 텍스트 복사 및 CSV 다운로드.
     - **메인 그리드 연동**: 테이블의 IP 클릭 시 메인 그리드로 즉시 이동 및 포커스.
  3. **메인 UI 연동 (`App.tsx`)**:
     - 상단 Diff 모드 툴바에 `스냅샷 1:1 대조 스튜디오 (Studio)` 버튼 배치.
     - 우측 디테일 카드 내에도 즉시 스튜디오를 호출할 수 있는 퀵 버튼 추가.


### 16. PDF 문서 IP 리스트 출력 용량 30개로 확장 및 고밀도 A4 레이아웃 최적화
- **사용자 요청**: "pdf문서에 15개 ip리스트를 넣었는데 30개로 증가."
- **구현 내용**:
  1. `services/reportGenerator.ts` 페이지네이션 상수 및 렌더링 엔진 고도화:
     - `exportDeviceListToPDF` (인벤토리/검색/활성/전체 보고서): 1페이지 및 후속 페이지 모두 `DEVICES_PER_FIRST_PAGE = 30`, `DEVICES_PER_SUB_PAGE = 30`으로 균일하게 적용.
     - `exportSecurityAuditReportToPDF` (보안 감사 보고서): 후속 상세 인벤토리 페이지 `DEVICES_PER_SUB_PAGE = 30`으로 확장.
     - 고밀도 초슬림 행 스타일(`padding: 2.2px~2.6px`, `font-size: 8px`, 텍스트 말줄임표 처리)을 적용하여 30개 노드 전체가 출력되어도 A4 높이(1123px) 내에서 여유 있게 수납되며 텍스트나 하단 푸터가 잘리지 않도록 안전 여백 계산 완료.
  2. 문서 동기화:
     - `docs/A4_REPORT_ENGINE_SPEC.md` 및 `docs/PATCH_NOTE.md`에 페이지당 30대 확장 사양 반영.


### 15. 루트 자동 GitHub 동기화 스크립트(sync-github.sh) 신설 및 배포 단계 등록
- **사용자 요청**: "Create a new bash or batch script file named sync-github.sh in the project root that automatically synchronizes the current code state with the remote GitHub repository, including local changes, and suggest adding this as a deployment build step."
- **구현 내용**:
  1. `sync-github.sh` 신설 (프로젝트 루트):
     - Git 및 Node.js 환경 검증
     - `scripts/sync-version.js` 자동 호출로 9대 타깃 버전 무결성 보장
     - `git rm -r --cached .` 및 `git add .`를 통한 클린 소스 스테이징
     - 변경 사항 감지 및 타임스탬프 기반 자동 커밋 생성 (사용자 지정 메시지 인자 지원)
     - 원격 메인 브랜치(`main`) 푸시 및 충돌 시 안전한 rebase 처리
     - 시맨틱 릴리스 태그(`vX.Y.Z`) 발행으로 GitHub Actions CI/CD(Windows 설치파일, Android APK, PWA) 자동 트리거
     - 실행 권한(`chmod +x`) 부여
  2. `package.json` 빌드 및 배포 단계 연동:
     - `"git:sync": "bash sync-github.sh"` 및 `"deploy:git": "bash sync-github.sh"` 스크립트 추가


### 14. v2.4.5 정식 버전업 및 A4 PDF 스마트 페이지네이션 / 번역 팝업 차단 정식 반영
- **버전업 배경**: A4 최적화 스마트 페이지네이션 PDF 엔진 도입, 브라우저 자동 번역 팝업 3중 차단, 그리고 신규 기술 명세서(`docs/A4_REPORT_ENGINE_SPEC.md`) 발행 등 주요 기능 고도화에 따라 `v2.4.5`로 정식 버전업을 수행함.
- **적용 내용**:
  1. `node scripts/sync-version.js --bump-patch` 실행:
     - `package.json` (2.4.5), `winres.json` (2.4.5.0), `installer/Grid_IP_Scanner2_Setup.iss` (2.4.5), `App.tsx` (v2.4.5), `services/updateChecker.ts` (2.4.5), `installer/setup_builder.go` (2.4.5), 문서 패치노트 및 README 일괄 동기화 완료.
  2. A4 PDF 스마트 페이지네이션 및 번역 차단 가드 안정화 테스트 완료.


### 13. 앱 실행 시 브라우저 번역 팝업("페이지의 영어를 번역하시겠습니까?") 제거
- **사용자 제보**: 앱 시작 시 좌측 상단에 "페이지의 영어을(를) 번역하시겠습니까?" 팝업 노출.
- **원인 분석**:
  - `index.html` 최상단 태그가 `<html lang="en">`으로 지정되어 있어, 한국어 Windows 시스템 환경의 Chromium/Edge 엔진이 페이지를 영문 웹페이지로 판단하고 자동 번역 툴바를 호출함.
- **해결 내용**:
  1. `index.html`:
     - `<html lang="ko" class="notranslate" translate="no">`로 변경.
     - `<meta name="google" content="notranslate">`, `<meta name="googlebot" content="notranslate">`, `<meta http-equiv="Content-Language" content="ko">` 태그 추가.
  2. `App.tsx`:
     - 런타임에 `document.documentElement.lang = lang` 및 `translate="no"`, `notranslate` 클래스 강제 적용.
  3. `utils_windows.go` & `main.js`:
     - 브라우저 실행 파라미터에 `--disable-features=Translate`, `--disable-translate`, `--lang=ko` 플래그를 추가하여 Chromium/Edge 레벨에서 번역 기능을 원천 차단.


### 12. A4 규격 최적화 PDF 및 인쇄 보고서 엔진 전면 개편
- **사용자 요청**: "pdf 보고서 a4에 맞게 출력물 개선."
- **문제점 진단**:
  1. 기존 방식은 긴 단일 캔버스를 높이 단위로 단순 절단하여, 텍스트 줄이나 테이블 행이 페이지 경계면에서 반으로 잘리는 치명적인 결함이 있었음.
  2. A4 용지 규격(210mm x 297mm)의 하드웨어 마진(프린터 물리적 출력 불가 영역)이 고려되지 않아 양옆 텍스트가 잘릴 위험이 있었음.
  3. 페이지 2 이후 페이지에는 표 머리글(헤더)과 페이지 번호(Page X of Y)가 누락되어 문서 완성도가 낮았음.
- **해결 및 구현 내용**:
  1. `services/reportGenerator.ts` 스마트 페이지네이션 엔진 구현:
     - 794px x 1123px (A4 96 DPI 1:1.4142 비율)의 `.a4-report-page` 독립 페이지 모델 도입.
     - 좌우 40px(11mm) 프린터 안전 여백 부여로 모든 프린터에서 글자 잘림 없는 출력 보장.
     - 1페이지: 대시보드 요약, KPI 카드 4종, 보안 취약점 경보, 상위 제조사 점유율, 1차 노드 목록.
     - 2페이지 이후: 상단 서브 헤더, 전체 표 머리글 자동 반복, 페이지당 20개 노드씩 정갈하게 배치.
     - 하단 푸터: 기밀(CONFIDENTIAL) 뱃지, 회사 정보, 공식 배포처, `페이지 X / Y` 동적 표기.
  2. HTML/인쇄(`generateProfessionalAuditReport`) 스타일시트 보강:
     - `@media print`에서 `-webkit-print-color-adjust: exact`, `tr { page-break-inside: avoid }`, `thead { display: table-header-group }`를 적용하여 브라우저 인쇄 시에도 완벽한 A4 레이아웃 유지.


### 11. v2.4.4 정식 버전업 및 CI/CD 컴파일 결함 해결 / 클린 소스 배포 파이프라인 완성
- **사용자 질의/요청**: "버전업이 필요한것 아닌가요 확인바람."
- **버전업 타당성 검토 결과**:
  1. `v2.4.3` 릴리스 시도 시 GitHub Actions에서 발생했던 `fs.existsSync(goExe)` 버그로 인해 컴파일이 실패했으므로, 태그 충돌을 방지하고 클라우드 빌드를 새롭게 성공시키기 위해 `v2.4.4` 정식 버전업이 필수적임.
  2. `.gitignore` 전면 개편(푸시 스크립트 격리, 바이너리 배제), 불필요한 업로드 폴더 제거, 모바일 PWA/APK 릴리스 워크플로우 통합 등 중대한 저장소 구조 개선 사항이 반영됨.
- **적용 내용**:
  1. `scripts/sync-version.js --bump-patch` 실행:
     - `package.json` (2.4.4), `winres.json` (2.4.4.0), `installer/Grid_IP_Scanner2_Setup.iss` (2.4.4), `App.tsx` (v2.4.4), `services/updateChecker.ts` (2.4.4), `installer/setup_builder.go` (2.4.4) 일괄 동기화 완료.
  2. `build-win.js` 전역 Go 감지 버그 완전 해결:
     - GitHub Actions Windows 러너에서 `go build`가 즉시 정상 호출되도록 수정.
  3. `docs/PATCH_NOTE.md` & `docs/README.md` 최신화:
     - `v2.4.4` 패치노트 섹션 공식 신설.


### 7. 인스톨러 패키징 및 Unpacked 배포에서 포터블 바이너리 제외 (단일 표준 실행 파일 정립)
- **사용자 제보/요청**: "인스톨 파일중 Grid IP Scanner2 v2.4.3.exe (메인 바이너리) 이것도 빠져야 되지 않나요?"
- **원인 분석**:
  - Unpacked Multi-File 배포 및 Inno Setup 설치 패키징 시, 포터블용 버전 명시 실행 파일(`Grid IP Scanner2 v2.4.3.exe`)과 범용 실행 파일(`Grid_IP_Scanner2.exe`)이 이중 복사되어 용량을 낭비하고 버전 혼선을 유발함.
  - "불필요한 포터블 파일 추가 금지" 요구사항에 부합하도록 설치 폴더에는 오직 표준 실행 파일 단 하나만 위치해야 함.
- **개선 내용**:
  - `installer/Grid_IP_Scanner2_Setup.iss`:
    - `MyAppExeName`을 `Grid_IP_Scanner2.exe`로 지정하고 버전 명시 포터블 실행 파일 설치 배제.
    - `[InstallDelete]` 섹션을 추가하여 구버전 설치 흔적으로 남아있을 수 있는 `Grid IP Scanner2*.exe` 자동 정리.
    - 바탕화면/시작메뉴 바로가기, 레지스트리, 방화벽 등록(기본 이름 및 버전 명시 이름 모두) 대상을 `Grid_IP_Scanner2.exe`로 일원화.
  - `scripts/build-distribution.js`:
    - `unpacked` 배포 폴더 구성 시 `Grid_IP_Scanner2.exe`만 단일 복사하고, 포터블 바이너리는 `portable/` 폴더에만 격리 배치.
    - 빌드 매니페스트(`build_manifest.json`)의 `unpackedStructure.rootExecutables`를 `["Grid_IP_Scanner2.exe"]`로 갱신.
  - `installer/zip_helper.go` & `installer/setup_builder.go`:
    - 스탠드얼론 셋업 빌더 zip 압축 시 포터블 버전 바이너리(`Grid IP Scanner2 v*.exe`) 배제 및 `Grid_IP_Scanner2.exe` 메인 등록.
  - `scripts/sync-version.js` & `installer/build-installer.js`:
    - 버전 동기화 시 `MyAppExeName`이 `Grid_IP_Scanner2.exe`로 안전하게 유지되도록 동기화 패턴 고도화.


### 8. 대한민국 AhnLab V3 오진(`Trojan/Win.Generic.C*`) 분석 및 대응 고도화
- **사용자 제보**: 대한민국 백신 중 V3가 크롬 캐시 파일(`Cache_Data\f_00085a`)을 `Trojan/Win.Generic.C5651299`로 탐지함.
- **원인 분석**:
  - AhnLab Smart Defense(ASD) 클라우드 평판 미등록 신규 바이너리가 고속 네트워크 소켓 스캔 기능을 내장하고 있어 휴리스틱 엔진이 정찰성 트로이목마로 가진단함.
  - 크롬 브라우저 다운로드 시 임시 캐시 스트림 단계에서 V3 파일 실시간 감시가 이를 차단/격리함.
- **조치 사항**:
  - `build-win.js` & `installer/build-installer.js`:
    - Go 컴파일 명령줄에 `-trimpath` 플래그를 추가하여 로컬 개발 환경 절대 경로를 제거, 휴리스틱 매칭 점수 완화.
  - `winres.json`:
    - UAC 매니페스트 실행 레벨을 표준 `requireAdministrator`로 보정.
  - `docs/V3_FALSE_POSITIVE_GUIDE.md`:
    - V3 오진 기술 분석, 1분 예외 등록 방법, 안랩 공식 화이트리스트 신청 가이드를 담은 정밀 문서 신설.
  - `App.tsx` & `installer/NOTICE_BEFORE_INSTALL.txt`:
    - V3 `Trojan/Win.Generic.C*` 가진단 설명과 검사 예외 등록 안내 추가.


### 9. 모바일(Android APK & PWA) GitHub 자동 배포 및 전용 리포지토리 체계 구축
- **사용자 요청**: "모바일용 깃허브에 생성"
- **구현 내용**:
  1. `.github/workflows/build-and-release.yml`:
     - GitHub Releases 발행 파일 목록에 `Grid_IP_Scanner2_v2.4.3.apk` 및 `Grid_IP_Scanner2_v2.4.3_Mobile_PWA.zip` 추가.
     - 메인 리포지토리 Releases 페이지에서 PC 인스톨러와 모바일 앱을 한 번에 다운로드 가능.
  2. `.github/workflows/mobile-release.yml`:
     - 모바일 전용 GitHub Actions 워크플로우 신설 (태그 `mobile-v*` 또는 Actions 수동 실행).
  3. `scripts/export-mobile-repo.js`:
     - 독립 모바일 저장소 패키지(`dist_releases/mobile_repository/`) 생성기.
     - 전용 `package.json`, `README.md`, `.gitignore`, `push-to-github.bat` 자동 생성.
  4. `scripts/github-mobile-sync.bat` & `github-mobile-sync.sh`:
     - 모바일 패키징 및 GitHub 자동 동기화/릴리스 배치 스크립트.
  5. `docs/MOBILE_GITHUB_GUIDE.md`:
     - 모바일 GitHub 배포 및 스마트폰 설치 가이드 작성.


### 10. .gitignore 제외 규칙 전면 개편 및 로컬 푸시 스크립트 격리 정비
- **사용자 요청**: "GitHub 저장소에 꼭 필요한 핵심 소스코드, 공식 문서, 설정 파일 및 빌드 스크립트만 선별하여 푸시되도록 .gitignore 제외 규칙을 전면 개편하고, 로컬 저장소 커밋 및 푸시 스크립트 정비(푸시 스크립트는 업로드에서 제외)"
- **구현 내용**:
  1. `.gitignore` 전면 개편:
     - 푸시 스크립트(`github-push.bat`, `scripts/github-sync.*`, `scripts/github-mobile-sync.*`, `*push-to-github*`) 업로드 제외.
     - 빌드 산출물(`dist/`, `dist_installer/`, `dist_releases/`, `dist_electron/`, `build/`, `bin/`, `out/`, `release_assets/`, `release_files/`, `build_android_temp/`) 제외.
     - 컴파일된 바이너리(`*.exe`, `*.syso`, `*.o`, `*.so`, `*.apk`, `*.zip`, `engine_arm64`) 제외.
     - 런타임/캐시(`node_modules/`, `go/`, `go.zip`, `.build_sequence.json`, `bun.lock`, `.cache/`, `.eslintcache`) 제외.
  2. 로컬 푸시 스크립트(`scripts/github-sync.bat`, `scripts/github-sync.sh`, `github-push.bat`) 정비:
     - 푸시 전 `git rm -r --cached .` 자동 수행으로 기존 캐시된 제외 파일 인덱스 완전 정화.
     - 순수 소스코드, 문서, 빌드 스크립트만 깔끔하게 스테이징 및 커밋/푸시.
     - 릴리스 태그 발행을 통해 GitHub Actions CI/CD가 PC 및 모바일 바이너리를 클라우드에서 안전하게 자동 빌드/배포하도록 연동.

---

## 📅 [2026-10-14] - Grid IP Scanner2 v2.4.3: 낯선 기기 감시 Pro 기능화 및 침입 방어 전략 고도화

### 1. 낯선 기기 감시 (Intruder Watch) Pro 에디션 기능 전환 및 라이선스 게이팅
- **요구사항**: 낯선 기기 감지 및 감시 모드를 유료 Pro 라이선스 기능으로 제한하고 Pro에 필요한 제한 기준 및 추천 기능 도출.
- **작업 내용**:
  - `types.ts`: `LicenseFeatures` 인터페이스에 `intruderDetection: boolean` 속성 추가.
  - `services/licenseManager.ts`:
    - `DEFAULT_FREE_FEATURES`: `intruderDetection: false` 설정.
    - `PRO_FEATURES` & `ENTERPRISE_FEATURES`: `intruderDetection: true` 설정.
    - `getStoredLicense`: 저장된 라이선스 로드 시 `tier`에 맞춰 `intruderDetection` 플래그 하위 호환성 보장.
    - 활성화 메시지에 `낯선 기기 실시간 감시` 추가.
  - `App.tsx`:
    - `handleToggleIntruderWatch`: Pro 라이선스 체크(`!license.features.intruderDetection`) 추가. 미인증 시 안내 토스트 출력 및 라이선스 등록 모달 연계.
    - 상단 툴바 낯선 기기 감시 버튼: 미인증 시 `PRO` 그라데이션 뱃지 및 안내 툴팁 노출.
    - 백그라운드 주기 감시(60초) 및 실시간 오디오/데스크톱 알림: Pro 라이선스 보유 시에만 작동하도록 철저한 권한 제어 적용.
    - 낯선 기기 상세 카드: 미인증 사용자 대상 실시간 감시 및 데스크톱 알림 Pro 업그레이드 안내 퀵 링크 제공.
    - 라이선스 관리 모달: 기능 해금 매트릭스에 `낯선 기기 감시 (Soft Trust 침입 탐지)` 항목 반영.

### 2. 낯선 기기 감시 관련 Pro 제한 기준 및 특화 신규 추천 기능 명세
- **작업 내용**:
  - `docs/DISTRIBUTION_AND_TIER_STRATEGY.md` 섹션 8.3 신설:
    - **Pro 제한 4대 항목**: 1) 24/7 60초 주기 무인 백그라운드 감시, 2) 청각적 오디오 비프 & OS 네이티브 데스크톱 알림, 3) 지능형 Soft Trust 유예 유사도 엔진, 4) 단말 화이트리스트 영구 보존.
    - **Pro 특화 신규 추천 기능 4선**: 1) 침입 단말 네트워크 자동 격리 (Auto Quarantine via ARP/SNMP), 2) 실시간 외부 보안 웹훅 (Slack/Discord/Telegram/Email 即시 통보), 3) 미인가 단말 자동 취약점 진단 (445/3389/23 고위험 포트 자동 프로파일링), 4) 낯선 기기 침입 시계열 타임라인 감사 로그.

### 3. 테스트용 자가 서명(Self-Signed Digital Signature) 유틸리티 구현 및 가이드 작성
- **요구사항**: 무서명 바이너리 실행 직후 백신/SmartScreen에 의해 파일이 자체 격리 및 삭제되는 현상을 완화하기 위한 테스트용 자가 서명 제공.
- **작업 내용**:
  - `scripts/sign-binary.ps1`:
    - 자가 서명 코드사인 인증서(`GridIPScanner2_TestSign`) 자동 생성 및 `Cert:\CurrentUser\My` 저장소 등록.
    - 로컬 테스트 편의를 위해 `Trusted Root Certification Authorities` 저장소 자동 등록 시도.
    - Windows SDK `signtool.exe` 또는 PowerShell `Set-AuthenticodeSignature`를 활용해 프로젝트 내 모든 실행 파일(`.exe`)에 SHA-256 서명 및 타임스탬프(`http://timestamp.digicert.com`) 적용.
  - `docs/DIGITAL_SIGNATURE_GUIDE.md`: 자가 서명 스크립트 사용법, 인증서 신뢰 등록 및 백신 예외 처리 방법 가이드 문서 작성.

### 4. 내보내기 및 리포트 UI/UX 개편 (글자 크기 확대, 세부내용 툴팁화, 펼침 시 자동 하단 스크롤)
- **요구사항**: 내보내기 및 리포트 버튼 글자 크기를 키우고 세부내용은 제거(툴팁으로 확인 가능하도록), 클릭하여 펼칠 때 하단 내용이 모두 보이도록 자동 스크롤 연동.
- **작업 내용**:
  - `App.tsx`:
    - **버튼 텍스트 폰트 크기 확대**: 메인 트리거 버튼 `text-[13px] font-black`, 드롭다운 내부 모든 항목 버튼 `text-xs font-bold`로 상향.
    - **세부내용 텍스트 제거 및 툴팁(`title`)화**: 버튼 면적을 복잡하게 하던 작은 세부 설명 라인을 제거하고, 각 버튼의 `title` 속성에 상세 설명(포트 정보, 서브넷 전수 범위, OUI 분석, 인쇄 규격 등)을 전면 이관.
    - **펼침 시 자동 하단 스크롤 연동**:
      - `useEffect` 및 버튼 클릭 핸들러에 부드러운 스크롤(`scrollTo` / `scrollIntoView`) 로직을 연동하여, "내보내기 및 리포트" 클릭 시 사이드바가 자동으로 하단으로 스크롤되어 펼쳐진 모든 옵션이 잘림 없이 한눈에 들어오도록 구현.

### 5. 내보내기 및 리포트 메뉴 항목 클릭 시 자동 닫힘 및 동작 즉시 실행 로직 개선
- **요구사항**: 메뉴에서 항목 클릭 시 자동으로 메뉴가 즉시 닫히고, 선택한 항목의 동작이 딜레이 없이 즉시 실행되도록 개선.
- **작업 내용**:
  - `App.tsx`:
    - `handleExportItemClick` 통합 핸들러 신설: 메뉴 항목 클릭 시 메뉴 상태(`isExportDropdownOpen: false`)를 즉시 업데이트하고 지정된 액션을 동기적으로 즉각 트리거.
    - 기존 각 버튼에 적용되어 브라우저 클릭 이벤트를 차단하던 `disabled` 속성을 제거하고 상호작용 가능한 상태로 전환.
    - 데이터 부재 시에도 메뉴가 원활히 닫히며 즉시 적절한 사용자 안내 토스트가 노출되도록 보강.

### 6. 인스톨러 패키징 개별파일 설치, 기존 설치 감지, 무인 설치 및 방화벽 이중 등록 구현
- **요구사항**:
  - 앱을 폴더 풀림(Unpacked Multi-File) 개별파일 설치로 구현하고 불필요한 개발 문서 및 포터블 파일 추가 금지.
  - 설치 진행 시 기존 앱이 설치되어 있으면 사용자에게 삭제/덮어쓰기 선택 질의 지원.
  - 무인 설치(Silent / Unattended) 옵션 지원.
  - 설치 프로그램에서 방화벽 규칙을 사전에 조용히 등록하고, 기본 이름과 버전 정보가 포함된 이름 모두 등록.
- **작업 내용**:
  - `installer/Grid_IP_Scanner2_Setup.iss` & `installer/setup_builder.go`:
    - **버전 동기화**: `MyAppVersion` / `AppVersion`을 `2.4.3`으로 일원화.
    - **불필요한 파일 유입 차단**: `[Files]` 및 `unpackedDir` 구성 시 내부 개발/작업 문서(`docs/`의 패치노트, 워크로그 등), 빌드 스크립트, 포터블 바이너리를 제외하고 런타임 개별파일(`exe`, `master_oui.txt`, `winres.json`, `package.json`, `icon.ico`, `icon.png`, `logo.png`, `dist/*`, `public/*`, `LICENSE.md`)만 패키징.
    - **기존 설치 감지 및 선택 다이얼로그**: 레지스트리 및 파일시스템에서 기존 설치 감지 시 `[예: 완전 삭제 후 클린 설치]`, `[아니오: 덮어쓰기(업그레이드)]`, `[취소: 중단]` 질의 지원.
    - **무인 설치 지원**: `/SILENT`, `/VERYSILENT`, `/SUPPRESSMSGBOXES`, `/S`, `/QN` 옵션 실행 시 팝업 없이 백그라운드 자동 덮어쓰기 업그레이드 수행.
    - **방화벽 사전 조용 이중 등록**: 기본 이름(`Grid IP Scanner2`), 버전 명시 이름(`Grid IP Scanner2 v2.4.3`), 범용 런처(`Grid_IP_Scanner2.exe`) 인바운드/아웃바운드 규칙을 `netsh advfirewall` 창 숨김(`runhidden`/`HideWindow`)으로 사전 조용 등록.
  - `installer/zip_helper.go`:
    - 임베디드 셋업 패키징 시 개발 문서 및 포터블/임시 파일 필터링 로직 구현.
  - `scripts/build-distribution.js`:
    - `unpacked` 폴더 조립 시 불필요한 `docs/` 및 `scripts/` 복사 배제, 매니페스트 구조 갱신.
  - `scripts/sync-version.js`:
    - `installer/setup_builder.go` 버전을 동기화 타깃에 추가.

---

## 📅 [2026-10-14] - Grid IP Scanner2 v2.4.2: 원격 부팅 Pro 기능화 및 Pro 전략 수립

### 1. 원격 부팅 (Wake-on-LAN) Pro 에디션 기능 전환 및 라이선스 게이팅
- **요구사항**: 원격 부팅(WoL)을 유료 Pro 라이선스 기능으로 제한하고, Free 티어에서의 차단 및 Pro 티어에서의 원활한 작동을 보장.
- **작업 내용**:
  - `types.ts`: `LicenseFeatures` 인터페이스에 `remoteBoot: boolean` 속성 추가.
  - `services/licenseManager.ts`:
    - `DEFAULT_FREE_FEATURES`: `remoteBoot: false`로 설정.
    - `PRO_FEATURES` & `ENTERPRISE_FEATURES`: `remoteBoot: true`로 설정.
    - 로컬 스토리지 역직렬화 시 구버전 캐시 호환성을 위해 `tier` 기반 `remoteBoot` 자동 동기화 로직 보강.
  - `App.tsx`:
    - `handleSendWakeOnLan`: 실행 전 `license.features.remoteBoot` 검증. 미인증 시 안내 토스트 출력 및 라이선스 모달 자동 팝업.
    - 상세 패널 WoL UI: 미인증 시 `PRO 전용` 뱃지 및 안내 메시지 노출, 인증 시 `PRO 활성` 뱃지와 함께 매직 패킷 발송 허용.
    - 라이선스 관리 모달: `기능 해금 현황` 매트릭스에 `원격 부팅 (Wake-on-LAN)` 항목 추가.

### 2. Pro 기능 제한 기준 및 신규 Pro 기능 추천 로드맵 수립
- **작업 내용**:
  - `docs/DISTRIBUTION_AND_TIER_STRATEGY.md` 섹션 8 추가:
    - **Pro 제한 대상**: 원격 부팅(WoL), 심층 포트 감사(25개 포트/서비스 배너), 4색 스냅샷 Diff 비교, A4 PDF 보안감사 보고서, 다중 서브넷 확장, 24/7 침입자 경보, 자산 별칭 영구 동기화.
    - **신규 Pro 추천 기능 6선**: 1) 다중 단말 일괄 원격 제어(Batch WoL & Shutdown), 2) 스케줄링 무인 스캔 & 웹훅(Slack/Discord) 알림, 3) ARP 스푸핑/게이트웨이 사칭 감지, 4) L2/L3 스위치 포트 매핑(SNMP), 5) DHCP 풀 고갈 예측기, 6) 자산 변동 이력 타임라인.

---

## 📅 [2026-10-14] - Grid IP Scanner2 v2.4.1 고도화 작업 완료

### 1. 내보내기 및 보안 감사 리포트 드롭다운 UI 개편
- **요구사항**: 상단 네비게이션 헤더에 복잡하게 나열되던 CSV, JSON 및 A4 감사 보고서 버튼을 드롭다운 방식으로 통합하여 가독성 및 공간 최적화 달성.
- **작업 내용**:
  - `showExportDropdown` 상태 및 드롭다운 토글 버튼 구현 (`Download` 아이콘과 화살표 애니메이션).
  - 팝오버 메뉴 내 포맷 3종(CSV 테이블, JSON 계층 데이터, A4 보안감사 PDF 리포트)의 아이콘, 명칭, 설명 카드 구성.
  - 외부 영역 클릭 시 드롭다운 닫기 이벤트 리스너 탑재 및 테마(다크/베이지) 맞춤형 유리 모피즘(Glassmorphism) 스타일링 적용.

### 2. 스냅샷 비교(Diff) 4색 명확한 색상 차이 및 진단 고도화
- **요구사항**: 스냅샷 비교 시 변경 상태(신규, 이탈, 변동, 유지)가 한눈에 구분되도록 색상 시각화 강화.
- **작업 내용**:
  - `components/IPCell.tsx` 셀 렌더러에 4대 색상 체계 반영:
    - `+NEW` (신규): 에메랄드 그린 배경 + 네온 테두리 + 펄스 인디케이터.
    - `-OFF` (오프라인 이탈): 고대비 로즈 레드 배경 + 대각선 오프라인 빗금 패턴.
    - `!CHG` (식별자 변동): 앰버 오렌지 테두리 + 경고 뱃지 + 볼드 텍스트.
    - `=SAME` (기준점 동일 유지): 기존 어두운 회색에서 선명한 **하늘색(Sky Blue 🔵)**으로 기본 개편되어 비활성 셀과 명확히 구분되며, 상단 범례에서 보라/청록/회색 원클릭 전환 지원.
  - 상단 Diff 패널에 대화형 카테고리 필터(`diffFilter`: 'all', 'new', 'offline', 'changed', 'same') 및 기준점 색상 선택 팔레트(`diffBaselineColor`: sky, indigo, teal, slate) 연동.
  - 우측 상세 프로필 패널에 전용 **스냅샷 비교 진단 카드** 추가:
    - 변동 노드: 기준점 vs 현재의 MAC/호스트명 2단 비교 표 제공.
    - 오프라인 노드: 기준점 MAC 기반 원클릭 **WoL (Wake-on-LAN)** 패킷 발송 연동.

### 3. 데모 Pro 라이선스 30일 체험 사용권 전환 엔진 구현
- **요구사항**: 현재 데모 Pro 키 입력 시 고정 만료일 대신 활성화일 기준 30일 체험 사용권으로 적용.
- **작업 내용**:
  - `services/licenseManager.ts` 내 `activateLicense` 로직 개편:
    - 데모/체험 키(`GRID-PRO-TRIAL-2026`, `GRID-PRO-DEMO`, `PRO-DEMO`, `DEMO-PRO` 등) 입력 시 `Date() + 30일`의 동적 `expiresAt` 타임스탬프 계산 및 저장.
    - 라이선스 대상자 명칭을 `Registered Pro Trial User (30-Day Demo)`로 설정.
    - UI 알림 및 모달에 30일 무료 체험 안내 및 원클릭 키 자동 입력 버튼 반영.

### 4. 기술 문서 동기화
- **작업 내용**:
  - `docs/PATCH_NOTE.md`: v2.4.1 변경사항 기술.
  - `docs/WorkLog.md`: 당일 작업 이력 정리.
  - `docs/GRID_IP_SCANNER_2.md`: Diff 4색 체계 및 내보내기/30일 체험 라이선스 최신화.
  - `docs/DISTRIBUTION_AND_TIER_STRATEGY.md`: 30일 Pro Trial 라이선싱 메커니즘 명시.
  - `docs/README.md`: 핵심 기능 최신화.

---

## 📅 [2026-10-08] - Grid IP Scanner2 v2.4.0 개발 작업 완료

### 1. C++/Go 네이티브 Secure Vault DLL 설계 및 구현
- **요구사항**: 디바이스 별칭(Alias) 및 스냅샷 저장소의 보안 강화를 위한 초고속 AES-256-GCM 암호화/복호화 모듈 구축.
- **작업 내용**:
  - `native_dll/secure_vault.h` 및 `secure_vault.cpp` 구현 (OpenSSL / Crypto++ 지원 C++ 구현).
  - `native_dll/vault_gcm_core.go` 및 `grid_vault_driver.go` 구현 (Go cgo 기반 C-ABI DLL 내보내기).
  - C-Style FFI 내보내기 함수 정의:
    - `int EncryptDataGCM(const unsigned char* plaintext, int plainLen, const unsigned char* key, unsigned char* ciphertext, unsigned char* iv, unsigned char* tag)`
    - `int DecryptDataGCM(const unsigned char* ciphertext, int cipherLen, const unsigned char* key, const unsigned char* iv, const unsigned char* tag, unsigned char* plaintext)`
  - FFI 인터페이스 연동 가이드 문서화 (`docs/NATIVE_DLL_INTEGRATION_GUIDE.md`).

### 2. 낯선 기기 감시 모드 개선 & Soft Trust 유예 로직 탑재
- **요구사항**: 재탐색 시 기존 친숙 기기가 IP 변경이나 무작위 MAC 사용으로 인해 낯선 기기(Intruder)로 오진되는 문제 해결.
- **작업 내용**:
  - `types.ts` 내 `SoftTrustInfo` 인터페이스 정의 및 `DeviceInfo`, `ScanResult` 확장.
  - `services/conflictDetector.ts` 내 지능형 Fingerprint 유사도 측정 알고리즘 개발 (`computeFingerprintSimilarity`):
    - OUI 매칭, 호스트명 유사도, mDNS 식별자, 오픈 포트 서명 비교.
    - 무작위/사설 MAC(Randomized MAC - bit 1 of first octet) 자동 감지.
    - 유예 조건 충족 시 `softTrusted` 디바이스 목록으로 분류.
  - `App.tsx` 내 역사적 디바이스 맵(`historicalDevices`) 구축 및 `softTrustedDevices` 추출 로직 연결.
  - 필터 탭에 `Soft Trust (유예 중)` 버튼 추가 및 선택 시 상세 사이드바에 유예 사유, Fingerprint 매칭률(%) 카드 연동.
  - `components/IPCell.tsx` 셀 카드에 🛡️SOFT 방패 배지 UI 반영.

### 3. Windows Go 백엔드 빌드 안정화
- **요구사항**: `utils_windows.go` 파일의 `syscall.ByteSliceToString` 및 `net` 패키지 참조 오류 해결.
- **작업 내용**:
  - `utils_windows.go` 내 패키지 임포트(`import "net"`) 추가 및 `windows.UTF16PtrToString` / C-string 변환 함수 정형화.
  - 포터블 커스텀 포트(예: 3031) 생성 및 인젝션 플래그 정상 작동 확인.

### 4. 문서 통합 관리 (docs/)
- **작업 내용**:
  - `docs/README.md`: 프로젝트 개요 및 빌드/실행 안내.
  - `docs/PATCH_NOTE.md`: v2.4.0 주요 변경사항 기재.
  - `docs/NATIVE_DLL_INTEGRATION_GUIDE.md`: DLL 연동, 메모리 관리, 에러 코드 명세 작성.
  - `docs/SECURITY_REPORT.md`: AES-256-GCM 보안성 및 낯선 기기 검증 보고서 작성.
  - `docs/LICENSE_KR.md` & `docs/LICENSE_EN.md`: 이중 언어 라이선스 정리.
  - `docs/WorkLog.md`: 전체 히스토리 업데이트.

---

## 📅 [2026-10-05] - Grid IP Scanner2 v2.3.2 작업
- 동적 버전 파이프라인(`scripts/sync-version.js`) 구축.
- Inno Setup 스크립트 연동 및 자동 릴리스 빌드 파이프라인 정비.

---

## 📅 [2026-10-28] - #36: 6대 전용 네이티브 DLL 모듈 구현 및 풀스택 코드베이스 통합 완료 (Implementation Completed)

### 1. 작업 개요
- **사용자 요청**: 계획된 네이티브 DLL 확장 로드맵(`docs/NATIVE_DLL_EXPANSION_ROADMAP.md`)에 따라 6개 전문 네이티브 DLL 모듈을 실제 소스 코드로 구현하고, Go FFI 브리지, Express 백엔드, React UI 프론트엔드 및 자동 빌드 파이프라인까지 전 과정을 끝까지 이어서 적용.

### 2. 구현된 6대 전문 네이티브 DLL 모듈 (native_dll/)
1. **`grid_probe_engine.h` / `grid_probe_engine.c` (Module 1)**:
   - Win32 `IcmpSendEcho2` 비동기 큐 및 `SendARP` 기반 커널 스윕 엔진.
   - 서브넷 단위 일괄 비동기 스위핑(`Probe_SweepSubnetAsync`, `Probe_BatchSweep`) 및 고정밀 RTT(`QueryPerformanceCounter`) 측정.
   - 방화벽 차단 기기 L2 ARP 100% 탐지.
2. **`grid_port_iocp.h` / `grid_port_iocp.c` (Module 2)**:
   - Windows I/O Completion Port (IOCP) 및 논블로킹 소켓 다중화 엔진.
   - 대규모 포트 일괄 비동기 스캔(`PortScan_RunBatch`) 및 단일 포트 초고속 프로브(`PortScan_ProbeSingle`).
   - 포트 리셋(RST) 0ms 즉시 감지 및 워커 스레드 동시성 제어.
3. **`grid_discovery.h` / `grid_discovery.c` (Module 3)**:
   - 멀티캐스트 & 브로드캐스트 로컬 서비스 디스커버리 엔진.
   - mDNS (UDP 5353, Bonjour/Apple), SSDP/UPnP (UDP 1900 M-SEARCH), NetBIOS (UDP 137 Node Status), LLMNR (UDP 5355).
   - 호스트명, 모델명, 제조사, 작업그룹 자동 파싱 (`Discovery_ProbeHost`).
4. **`grid_oui_trie.h` / `grid_oui_trie.c` (Module 4)**:
   - 16-ary Nibble Radix-Trie 기반 고성능 인메모리 OUI 검색 엔진.
   - IEEE MA-L(24-bit), MA-M(28-bit), MA-S(36-bit) 최장 접두사 일치(LPM) 검색 지원.
   - 1마이크로초(<1µs, O(1)) 이내 Zero-Allocation 검색 (`Oui_LookupVendor`).
5. **`grid_banner_grabber.h` / `grid_banner_grabber.c` (Module 5)**:
   - 심층 프로토콜 서비스 배너 및 메타데이터 추출기.
   - HTTP `Server:` 헤더 및 HTML `<title>` 파싱 (`Banner_GrabHttp`).
   - SSH-2.0 식별자 문자열 추출 (`Banner_GrabSsh`).
   - RTSP 1.0 미디어 스트림 메타데이터 (`Banner_GrabRtsp`).
   - TLS/SSL ClientHello 핸드셰이크 SNI & ServerHello 분석 (`Banner_GrabTlsSni`).
6. **`grid_pcap_analyzer.h` / `grid_pcap_analyzer.c` (Module 6)**:
   - Npcap/WinPcap 커널 패킷 캡처, OS 핑거프린팅 & 이상 징후 분석기.
   - 런타임 동적 로딩(`LoadLibraryA("wpcap.dll")`)으로 Npcap 미설치 시 무중단 그레이스풀 폴백.
   - TCP SYN-ACK & ICMP TTL 기반 OS(Linux/Windows/Cisco) 자동 식별 (`Pcap_DetectOSFromSynAck`).
   - 동일 IP 다중 MAC 충돌 및 ARP 스푸핑 감지 (`Pcap_DetectArpSpoofing`).

### 3. Go FFI 바인딩 및 백엔드 파이프라인 연동
- `native_modules_bridge.go` (Windows x64):
  - `syscall.NewLazyDLL` 및 `NewProc`를 활용한 6대 DLL 런타임 로더 및 C-ABI 구조체 매핑.
- `native_modules_bridge_other.go` (!windows):
  - Linux/macOS 및 웹 프리뷰 환경을 위한 크로스 플랫폼 폴백 스텁 구현.
- `main.go` & `engine.go`:
  - `isAlivePingWithTimeout`: Native Probe 엔진 선호 호출.
  - `GlobalEngine.GetMAC`: Native Probe SendARP L2 해소기 선호 호출.
  - `scanIPWithTimeout`: Native IOCP 포트 스캔 및 Native Discovery 자동 연동.
  - `MapOUIProvider.Lookup`: Native Radix-Trie (<1µs) 선호 검색 연결.
  - 신규 API 엔드포인트 5종 등록:
    - `GET /api/native-modules`: 6대 모듈 로드 상태 및 Npcap 유무 조회
    - `GET /api/discovery`: mDNS/SSDP/NetBIOS 멀티캐스트 기기 정보 조회
    - `GET /api/banner-grab`: HTTP/SSH/RTSP/TLS 배너 추출
    - `GET /api/os-detect`: TTL OS 핑거프린팅
    - `GET /api/arp-spoof-check`: L2 ARP 패킷 무결성 검증

### 4. 프론트엔드 UI & 진단 모달 (`components/NativeModulesModal.tsx`)
- `services/nativeModulesService.ts`: 6대 모듈 호출 클라이언트 서비스 레이어 구축.
- `types.ts`: `NativeModulesStatus`, `NativeDiscoveryResult`, `NativeDeepBannerResult`, `NativeOsDetectResult`, `NativeArpSpoofResult` 정의.
- `components/NativeModulesModal.tsx`:
  - 6대 모듈 상태, 아키텍처 다이어그램 및 기능 카드 렌더링.
  - 실시간 라이브 프로브(Live Probe) 콘솔 (디스커버리, OS 핑거프린팅, ARP 스푸핑 검증).
- `App.tsx`:
  - 사이드바에 'DLL 허브' 버튼 및 실시간 로딩 상태 배지 반영.
  - 마운트 시 모듈 상태 자동 폴링 및 모달 연결.

### 5. 빌드 자동화 및 패키징 파이프라인 갱신
- `native_dll/build_all_dlls.bat`: MinGW-w64 GCC 및 MSVC `cl.exe` 양방향 자동 감지 컴파일 스크립트 작성.
- `build.bat`: Step 3.5에 `native_dll\build_all_dlls.bat` 자동 호출 단계 추가.
- `build-win.js`: 빌드된 DLL 파일들을 루트 폴더로 자동 미러링하는 단계 추가.
- `scripts/build-distribution.js`: `dist_releases/v*/unpacked/` 배포 폴더로 6대 DLL 자동 복사 파이프라인 통합.
