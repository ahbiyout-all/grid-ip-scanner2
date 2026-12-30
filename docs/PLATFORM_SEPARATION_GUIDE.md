# Grid IP Scanner2 — Android / Desktop / Web 분리 방향 가이드

> 기준 시점: `v2.20.1` (2026-12-29)  
> 목적: 단일 저장소에 혼재된 **Web(React/Vite)**, **Desktop(Electron + Go + Native DLL)**, **Android(Capacitor + Java `MobileEngineServer`)** 코드를 단계적으로 분리해, 실행 환경별 기능 혼선과 빌드·유지보수 비용을 줄이기 위한 기준안.

---

## 1. 현재 구조의 핵심 문제

1. **공용 UI에 플랫폼 전용 기능이 혼재**
   - `App.tsx`, `TopologyMapView.tsx`, `TopologyInspectorPanel.tsx`, `PreferencesTrayModal.tsx`가 Go/Windows 네이티브 기능(Npcap, PktMon, 관리자 권한 상승, Windows 서비스, 트레이)과 Android/Web 공용 UI를 한 코드 경로에서 다룹니다.
   - `isCapacitorNative()` 가드를 계속 수동으로 추가해야 하는 구조라, 새 기능 추가 시 Android·Web에 동작하지 않는 Windows 안내가 다시 노출되기 쉽습니다.
2. **엔진 API 계약 이원화**
   - Desktop은 Go 백엔드(`main.go` 및 `*.go`), Android는 Java 내장 서버(`android/app/src/main/java/com/gridipscanner2/app/MobileEngineServer.java`)가 동일 포트 체계(`127.0.0.1:3031+`)를 구현합니다.
   - Go에 추가된 API가 Android 서버에 누락되거나 스키마가 어긋나는 문제가 발생합니다. (예: `/api/license/*`, `/api/native-modules`는 수동으로 맞춰둔 상태)
3. **빌드·릴리즈·보조 스크립트 집중**
   - 루트 `package.json`에 Web 개발, 버전 동기화(26타깃), Windows EXE/인스톨러/포터블/DLL, Android APK/모바일 번들, 로컬 전용 Git 스크립트(`.gitignore` 대상)가 한데 모여 있습니다.
   - `.github/workflows/`도 `build-and-release.yml`, `mobile-release.yml`, `sync-to-public.yml`이 단일 저장소 변경에 묶여 있습니다.

---

## 2. 권장 목표 구조: **1단계 모노레포(논리 분리) → 필요 시 2단계 저장소 분리**

현재 1인/소규모 유지보수 환경에서 **즉시 Git 저장소를 2개로 쪼개면** `services/` 공용 스캔 로직과 타입(`types.ts`), API 계약을 양쪽에 중복 복사해야 하는 비용이 더 커집니다.  
따라서 **먼저 단일 저장소 내부에서 패키지를 명확히 분리(워크스페이스)**하고, 팀·릴리즈 주기가 완전히 갈라질 때만 별도 저장소로 분리하는 것을 권장합니다.

```text
grid-ip-scanner2/
├── packages/
│   ├── core/              # 순수 TS 공용 모델·유틸 (types, cidrUtils, ouiClassifier, reportSharedUtils 등)
│   └── ui/                # 플랫폼 독립 공용 React 컴포넌트 (테이블, 리포트, 토폴로지 캔버스 등)
├── apps/
│   ├── web/               # Vite SPA + server.ts (브라우저/PWA 전용 진입점)
│   ├── desktop/           # Electron(main.js, preload.js) + Windows 전용 UI(트레이/서비스/Npcap/PktMon)
│   └── android/           # Capacitor + android/ Java(MobileEngineServer) + 모바일 경량 UI
├── engines/
│   └── go-desktop/        # *.go, native_dll/, installer/, winres/
├── scripts/
│   ├── version/           # sync-version.js
│   ├── desktop/           # build-win.js, build-distribution.js, package-portable.js, build-dll.js, sign-binary.ps1
│   └── android/           # package-android.js, package-mobile.js
└── docs/
```

---

## 3. 영역별 소속 분류 (현재 파일 기준)

| 구분 | 현재 위치 | 특징 및 비고 |
| --- | --- | --- |
| **공용 Core / UI** | `types.ts`, `services/*`, `components/DeviceTableView.tsx`, `components/TopologyMapView.tsx`, `components/CidrBlockBar.tsx`, `components/UnmanagedHubModal.tsx`, `commercial/frontend/*` | Web·Desktop·Android 공통. **플랫폼 직접 분기 제거 대상** |
| **Desktop 전용** | `*.go` (`main.go`, `l2_lldp_*`, `npcap_*`, `pktmon_*`, `tray_engine.go`, `timeline_store.go` 등), `native_dll/`, `installer/`, `winres/`, `main.js`, `preload.js`, `components/NativeModulesModal.tsx`, `components/PreferencesTrayModal.tsx` | Windows 관리자 권한, Npcap/PktMon, 트레이·Session 0 서비스, C DLL 의존 |
| **Android 전용** | `android/` (`MainActivity.java`, `MobileEngineServer.java`), `public/manifest.json` 모바일 아이콘 자산, `scripts/package-android.js`, `scripts/package-mobile.js` | 경량 스캔/포트스캔/WoL/별칭 중심. 원시 소켓·LLDP·Npcap 불가 |
| **Web/PWA 전용** | `server.ts`, `public/manifest.json`, `public/logo-*.png`, `vite.config.ts` | 백엔드 프록시 부재 시 `/api/*` 불가, 오프라인 UI·문서/데모 확인 중심 |

---

## 4. Go vs Android 엔진 API 경계 (Contract Matrix)

분리 전 반드시 **"공통 API"**와 **"Desktop 전용 API"**를 명시적으로 고정해야 합니다.

- **공통 필수 API (`MobileEngineServer.java` 현재 구현 기준)**
  - `/api/info`, `/api/heartbeat`, `/api/autotest`
  - `/api/scan`, `/api/portscan`, `/api/banner-grab`, `/api/device/deep-probe`, `/api/subnets/discover`, `/api/wol`, `/api/link-quality`
  - `/api/aliases`, `/api/category-overrides`, `/api/port-labels`, `/api/diagnostics-history`
  - `/api/license`, `/api/license/status`, `/api/license/activate`, `/api/license/refresh`, `/api/license/deactivate` *(Android는 Community 무료 호환 응답)*
  - `/api/native-modules` *(Android는 `platform: "android"`, `l2CaptureReady: false` 반환)*
  - `/api/tray/state`, `/api/packet-inspect` *(Android에서 지원 범위 제한 시 명시적 필드/상태코드로 구분)*
- **Desktop(Go) 전용 API (Android/Web에 미노출·미호출)**
  - Npcap/PktMon 실시간 L2 캡처 및 LLDP/CDP 청취 (`l2_lldp_*`, `npcap_*`, `pktmon_*`)
  - Windows 서비스 등록/제어·관리자 권한 상승·네이티브 트레이 제어 (`tray_engine.go`, `native_modules_bridge.go`)
  - 원시 패킷 검사·장기 타임라인 DB(`timeline_store.go`), 데스크톱 전용 C DLL(`native_dll/`)

> 원칙: 프론트엔드에서는 `isCapacitorNative()` 같은 산발적 조건문 대신, `/api/info` 또는 `/api/native-modules`에서 내려주는 **단일 `PlatformCapabilities` 객체**(예: `{ l2PassiveCapture, windowsService, systemTray, adminElevation, rawPacketCapture }`)로 기능 노출을 제어합니다.

---

## 5. 단계별 마이그레이션 로드맵

### Phase 1 — 기능 플래그 중앙화 (현재 저장소 내, **적용 완료**)
1. ~~`services/platformCapabilities.ts` 신설~~ — `resolvePlatformCapabilities()`, `detectElectronRuntime()` 구현 및 `tests/platformCapabilities.test.ts`(4건) 통과.
2. ~~주요 컴포넌트 전환~~ — `App.tsx`, `HeaderToolsMenu.tsx`, `TopologyMapView.tsx`, `TopologyInspectorPanel.tsx`의 L2/트레이/네이티브 모달 분기를 `resolvePlatformCapabilities()` 기반으로 교체 완료. *(잔여: `EngineConnectModal.tsx`·`App.tsx`의 모바일 브라우저 판별 일부)*
3. ~~독립 토폴로지 창 UI·Electron 정리~~ — `DetachedTopologyWindow.tsx`, `topologyWindowSync.ts`, `main.js`/`preload.js`의 dead IPC 제거 완료. *(잔여: Go 컴파일러가 있는 환경에서 `main.go` `/api/topology-window/*`, `scoreTopologyWindowCandidate`, `main_test.go` `TestDetachedTopologyWindowCandidateScoringAndRuntime` 정리 권장)*

### Phase 2 — 폴더·스크립트 논리 분리 (모노레포화, **부분 진행**)
1. `scripts/`를 `scripts/desktop/`, `scripts/android/`, `scripts/version/`으로 분류하고, `package.json`의 중복 별칭(`version:bump`/`version:bump-patch`, `build:all`/`dist`)과 로컬 전용 `git:*` 스크립트 정책을 정리.
2. ~~CI 플랫폼 변경 감지~~ — `.github/workflows/build-and-release.yml`에 GitHub Compare API 기반 변경 감지(`build_windows`, `build_web_mobile`, `build_android`, `any_build`) 적용 완료.
3. `apps/desktop` 전용 모달(`NativeModulesModal`, `PreferencesTrayModal`)을 동적 import 경계 뒤로 완전히 이동해 Android/Web 번들에서 제외.

### Phase 3 — 저장소 물리 분리 (선택, 필요 시점에만)
아래 조건 중 2개 이상이 충족될 때 `grid-ip-scanner2-android`와 `grid-ip-scanner2-desktop`으로 물리 분리합니다.
- Android 앱과 Windows 데스크톱의 버전 번호·릴리즈 주기를 독립적으로 운영할 때
- Android 담당자와 Desktop/Go 담당자가 서로 달라 권한·CI 분리가 필요할 때
- 공용 `packages/core` 타입·API 스키마 변경이 안정화(월 1회 이하)되었을 때

분리 시 권장 방식:
- `packages/core` 스키마(OpenAPI 또는 JSON Schema)를 단일 소스(SSOT)로 두고 버전 태깅해 양쪽 저장소에서 참조.
- `scripts/sync-version.js`는 각 저장소가 자기 플랫폼 타깃만 동기화하도록 축소(현재 26타깃 결합 해제).

---

## 6. 분리 시 주의사항 (Do / Don't)

- **Do**
  - 기존 API 계약(`aliases.json`, `/api/license/*`, `/api/native-modules` 응답 필드)을 유지한 채 점진적으로 이동합니다.
  - `scripts/sync-version.js --check` 통과 대상 경로를 폴더 이동과 같은 커밋에서 함께 갱신합니다.
- **Don't**
  - `MobileEngineServer.java`와 Go `main.go`를 분리하기 전에 공통 기능 플래그 없이 UI부터 복사해 두 벌로 관리하지 않습니다.
  - `.gitignore`로 제외된 로컬 전용 푸시 스크립트(`github-sync.bat`, `sync-github.sh` 등)를 다른 배포 환경 전제로 문서화하거나 CI에 직접 결합하지 않습니다.
  - 현재 컨테이너처럼 Go/Android 컴파일러가 없는 환경에서 네이티브 코드 이동·리팩토링을 한 번에 진행하지 않습니다.
