# 🐙 Grid IP Scanner2 - GitHub 연동 및 CI/CD 자동 배포 가이드 (v2.20.3)

본 문서는 **Grid IP Scanner2 (v2.20.3)** 프로젝트를 공식 깃허브(GitHub) 저장소에 등록하고, **클린 소스코드 전용 `.gitignore` 격리 규칙** 및 **GitHub Actions 클라우드 파이프라인**을 통해 소스코드 푸시 시 2대 핵심 C 네이티브 DLL, Windows 포터블/인스톨러 및 모바일 APK를 전자동으로 생성·배포하는 운영 지침서입니다.

---

## 📌 1. 공식 깃허브 계정 및 저장소 정보 (Repository Identity & Rules)

* **개발자 (Author)**: `AhBiYout`
* **깃허브 네임스페이스 (Organization & Namespace)**: `AhBiYout-all`
* **GitHub 저장소 (Repository Name)**: `grid-ip-scanner2`
* **GitHub 저장소 전체 경로**: `https://github.com/AhBiYout-all/grid-ip-scanner2`
* **공식 원격 저장소 URL**:
  * SSH 방식: `git@github.com:AhBiYout-all/grid-ip-scanner2.git`
  * HTTPS 방식: `https://github.com/AhBiYout-all/grid-ip-scanner2.git`
* **공식 이슈(Issues) URL**: `https://github.com/AhBiYout-all/grid-ip-scanner2/issues`
* **공식 릴리즈(Releases) URL**: `https://github.com/AhBiYout-all/grid-ip-scanner2/releases`
* **공식 구글 블로그**: `https://ahbiyoutvibe.blogspot.com/`
* **소속**: `https://ahbiyoutvibe.blogspot.com`
* **기본 브랜치 (Default Branch)**: `main`

---

## 🔒 2. 개인정보 보호 및 클린 소스 전용 `.gitignore` 원칙

원격 GitHub 저장소에는 **핵심 소스코드, 네이티브 C/C++ 엔진 소스, 공식 문서, 설정 파일 및 빌드 도구만 선별 업로드**되며, 로컬 전용 파일이나 컴파일 산출물은 철저히 배제됩니다:

| 구분 | 포함 (GitHub 푸시 대상) ✅ | 제외 (원격 업로드 완전 차단) 🚫 |
| :--- | :--- | :--- |
| **푸시 스크립트** | *(없음 - 전면 비공개 유지)* | **`github-push.bat`**, **`scripts/github-sync.bat`**, **`scripts/github-mobile-sync.bat`**, **`*.sh`** |
| **소스 코드** | React/TS(`App.tsx`, `index.css`, `components/` 26종 + `field-diagnostics/` 4탭 + `edition/community/` 4파일 포함 `CidrBlockBar.tsx`·`ClassificationRulesModal.tsx`·`DeviceTableView.tsx`·`DeviceTimelineTab.tsx`·`EngineConnectModal.tsx`·`QuickConnectModal.tsx`·`TextScaleControl.tsx`·`TopologyMapView.tsx`·`TopologyInspectorPanel.tsx`·`MultiSubnetBar.tsx`, `services/` 48종 모듈 포함 `appleModelCatalog.ts`·`classificationRulesStore.ts`·`platformCapabilities.ts`·`productFingerprintCatalog.ts`·`localAttachmentService.ts`·`reportSharedUtils.ts`·`topologyLayoutEngine.ts`, 테스트 `tests/*.test.ts` + `src/__tests__/*.test.{ts,tsx}`), Go 백엔드(`main.go`, `pure_go_engines.go`, `engine.go`, `cidr_engine.go`, `timeline_store.go`, `l2_lldp_listener.go`, `l2_lldp_capture_*.go`, `edition_types.go`, `edition_community.go`, `name_resolver.go`, `tray_engine.go`, `native_modules_bridge*.go`, `utils_*.go`, `*_test.go`), 2대 핵심 C 네이티브 DLL 소스(`native_dll/grid_port_iocp.*`, `native_dll/grid_pcap_analyzer.*`), Electron(`main.js`, `preload.js`), OUI DB(`master_oui.txt`), 리소스(`winres.json`, `public/`) | 임시 파일(`*.tmp`, `*.temp`), 백업 파일(`*.bak`), 컴파일된 바이너리(`*.dll`, `*.o`), 테스트 임시 산출물(`*.exe`), 런타임 타임라인 DB(`timeline_events.jsonl`, `timeline_state.json`) |
| **문서 및 설정** | **`README.md`**, **`LICENSE.md`**, **`docs/`** 공개 기술 문서(GitHub 가이드, Blogger `[작성 모드 (서식 있는 텍스트)]`/`[HTML 편집 모드]` 문서, DLL 명세서, 패치노트, 작업일지, 파일 구조 명세서, 플랫폼 분리 가이드 등), **`package.json`**, **`tsconfig.json`**, **`vite.config.ts`**, **`vitest.config.ts`**, **`.github/workflows/`** | **`.env`**, 개인 인증키(`*.key`, `*.pem`), IDE 설정(`.vscode/`, `.idea/`), 로컬 트레이 설정(`tray_config.json`), 봉인 라이선스(`license.sealed.json`) |
| **빌드 스크립트** | **`build.bat`**, **`build.sh`**, **`build-win.js`**, **`generate-assets.js`**, **`native_dll/build_all_dlls.bat`**, **`installer/`**, **`scripts/build-dll.js`**, **`scripts/build-distribution.js`**, **`scripts/package-*.js`**, **`scripts/sync-version.js`**, **`scripts/prune-old-release-assets.js`**, **`scripts/prune-old-artifacts.js`** | *(빌드 재현성을 위해 스크립트 자체는 포함)* |
| **빌드 산출물** | *(GitHub Releases 탭에서만 클라우드 자동 배포)* | **`dist/`**, **`dist_installer/`**, **`dist_releases/`**, **`*.exe`**, **`*.syso`**, **`*.apk`**, **`*.zip`**, **`engine_arm64`**, **`node_modules/`**, **`go/`** |

---

## 🚀 3. GitHub Actions 자동 빌드 파이프라인 명세 (`.github/workflows/build-and-release.yml`)

저장소에 코드를 `git push`하거나 새 버전 태그(예: `v2.20.0`)를 푸시하면 깃허브 클라우드 러너가 스스로 다음 빌드 잡(Job)을 수행합니다:

### 💻 Job 1: Windows PC 2-DLL · 인스톨러 · 포터블 동시 빌드 (`build-windows`)
* **구동 환경**: `windows-latest` 가상 머신
* **수행 절차**:
  1. `actions/checkout@v5`로 최신 소스코드 동기화
  2. Node.js v24, Go v1.22 및 MinGW/GCC 컴파일러 자동 세팅
  3. 2대 핵심 C 네이티브 DLL(`grid_port_iocp.dll`, `grid_pcap_analyzer.dll`) 정적 링크 컴파일
  4. `npm run build:exe` 실행 ➔ **무설치 포터블 바이너리(`Grid_IP_Scanner2.exe` / `Grid_IP_Scanner2_v2.20.3_Portable.exe`) 컴파일**
  5. Inno Setup 6 자동 설치 및 `npm run build:installer` 실행 ➔ **2대 DLL 분리 배치형 정식 윈도우 인스톨러(`Grid_IP_Scanner2_v2.20.3_Setup.exe`) 자동 패키징** (제어판 프로그램 추가/제거 및 포그라운드 무클릭 업그레이드 포함)

### 📱 Job 2: 모바일 웹 & iOS PWA 패키징 (`build-web-mobile`)
* **구동 환경**: `ubuntu-latest` 고속 컨테이너
* **수행 절차**:
  1. `npm run build`로 모바일 최적화 웹 PWA 번들 컴파일
  2. `node scripts/package-mobile.js` 실행 및 모바일 오프라인 zip 패키지 생성

### 🤖 Job 3: Android 스마트폰 설치 파일 빌드 (`build-android-apk`)
* **구동 환경**: `ubuntu-latest` + Node.js 24 + Go 1.22 + Java 21 + Android SDK 35
* **수행 절차**:
  1. `chmod +x android/gradlew` 실행 권한 부여
  2. Go ARM64 네이티브 스캔 엔진(`cidr_engine.go`, `timeline_store.go`, `topology_traceroute.go`, `snmp_protocol.go`, `snmp_l2.go`, `batch_queue.go` 포함) 크로스 컴파일
  3. `assembleRelease` 또는 `assembleDebug` 실행 및 ZipAlign/서명 처리 ➔ **안드로이드 APK(`Grid_IP_Scanner2_v2.20.3.apk`) 패키징**

### 📦 Job 4: GitHub Releases 공식 릴리즈 자동 발행 (`publish-github-release`)
* **발동 조건**: `v*` 형태의 시맨틱 버전 태그 푸시 또는 main 브랜치 푸시
* **에디션별 파일명 자동 접두어 구분**:
  - **Community Edition (`GNU GPL v3.0`)**: `Grid_IP_Scanner2_v2.20.0_*`
  - **Commercial Pro Edition**: `Grid_IP_Scanner2_Pro_v2.20.0_*`
* **첨부 릴리즈 파일**:
  1. `Grid_IP_Scanner2[_Pro]_v2.20.0_Setup.exe` (Windows 정식 인스톨러 - 2대 DLL 분리 배치 & 제어판 등록)
  2. `Grid_IP_Scanner2[_Pro]_v2.20.0_Portable.exe` / `Grid_IP_Scanner2[_Pro]_v2.20.0_Portable.zip` (Windows 무설치 포터블 & 언팩 압축 번들)
  3. `Grid_IP_Scanner2[_Pro]_v2.20.0.apk` (안드로이드 스마트폰 직접 설치 파일)
  4. `Grid_IP_Scanner2[_Pro]_v2.20.0_Mobile_PWA.zip` (모바일 웹 & iOS PWA 패키지)
* **이전 릴리즈 바이너리 자동 정리 (`scripts/prune-old-release-assets.js`)**: 새 릴리즈 업로드가 완료된 뒤 **현재 릴리즈 + 이전 버전 3개(총 최신 4개 GitHub Releases)**의 바이너리 에셋을 모두 유지하고, 그 이전(4번째 이전 버전 / 총 5번째 이상) 구버전 릴리즈부터 릴리즈 노트·제목·태그·변경 이력은 보존한 채 첨부 바이너리 파일만 자동 삭제
* **Actions 아티팩트 스토리지 자동 정리 및 쿼터 우회 (`scripts/prune-old-artifacts.js`)**: 빌드 시작 전·배포 완료 후 임시 워크플로 아티팩트(`retention-days: 1`, 중복 바이너리 제외)를 즉시 정리해 GitHub Actions 저장소 용량 한도 초과를 방지하며, 저장소 쿼터 반영 지연 시에도 각 잡이 드래프트 릴리즈 직접 업로드로 자동 우회
* 사용자가 `https://github.com/AhBiYout-all/grid-ip-scanner2/releases`에서 즉시 다운로드 가능

---

## 🔄 4. 지속적 버전 연동 (Single Source of Truth) 메커니즘

버전 불일치가 발생하지 않도록 **중앙 집중형 버전 동기화 엔진(`scripts/sync-version.js`)**이 탑재되어 있습니다:
* **단일 원천(SSOT)**: `package.json`의 `"version"`을 기준으로 삼거나, `node scripts/sync-version.js --bump-patch` / `--bump-minor` 실행 시 1회 명령으로 다음 12개 핵심 그룹(총 26개 SSOT 타깃)이 동시 수정되며, `--check` 플래그로 읽기 전용 무결성 검증이 가능합니다:
  1. `package.json` & `package-lock.json`: `"version": "2.20.0"`
  2. `winres.json` & `winres/winres.json`: Windows 바이너리 메타데이터 및 PE 리소스 버전 정보 (`2.20.0.0`)
  3. `installer/Grid_IP_Scanner2_Dedicated_Setup.iss` & `installer/NOTICE_BEFORE_INSTALL.txt`: Inno Setup 인스톨러 스크립트 정의
  4. `App.tsx`: `CURRENT_APP_VERSION` 기반 UI 뱃지 연동 검증
  5. `services/updateChecker.ts`: 실시간 릴리즈 비교 기준 버전 (`2.20.0`)
  6. `index.html`: Schema.org JSON-LD `"softwareVersion": "2.20.0"`
  7. `scripts/auto-update.bat` & `scripts/register-windows-app.bat`: 콘솔 업데이터 기본 `LOCAL_VER=2.20.0`
  8. `installer/setup_builder.go`: 내장 셋업 빌더 버전 (`2.20.0`)
  9. `android/app/build.gradle`: 안드로이드 빌드 버전 정보 (`versionCode 22000`, `versionName "2.20.0"`)
  10. `docs/PATCH_NOTE.md`: 패치 노트 최상단 헤더 버전
  11. `docs/README.md` & `README.md`: 공식 문서 허브 최신 버전 및 배포 파일명
  12. `docs/` 핵심 배포·정책·기술 가이드 파일명 및 활성 버전 헤더 동기화

---

## ⚡ 5. GitHub Releases 기반 실시간 자동 업데이트 시스템

* **인앱 자동 감지 (`services/updateChecker.ts`, `components/UpdateModal.tsx`)**:
  - 앱 구동 2.5초 후 GitHub Releases API(`api.github.com/repos/AhBiYout-all/grid-ip-scanner2/releases/latest`)를 백그라운드에서 실시간 조회.
  - 최신 릴리즈가 존재할 경우 **업데이트 알림 팝업창(UpdateModal) 자동 실행** (공식 HTTPS GitHub 도메인 허용 목록 검증 적용).
  - 원클릭으로 최신 `Setup.exe` 다운로드 및 패치노트 확인 가능.
* **자동 업데이트 스크립트 (`scripts/auto-update.bat`)**:
  - 콘솔에서 최신 공식 인스톨러를 자동 다운로드받고 설치할 수 있는 자동화 배치 파일 제공.

---

## 💻 6. 로컬 동기화 및 푸시 방법

저장소를 클론한 표준 개발 환경에서는 `git` 태그 푸시로, 로컬 관리자 PC에서는 전용 푸시 스크립트로 바이너리·임시 파일 없이 **순수 소스코드만 GitHub에 깨끗하게 업로드**하며 릴리스를 자동 트리거할 수 있습니다:
```bash
# [표준 Git 배포] 소스 푸시 및 v2.20.0 릴리스 태그 발행
git add .
git commit -m "chore: release v2.20.0"
git tag v2.20.3
git push origin main --tags
```
```cmd
:: [로컬 관리자 전용] 방법 1 (원클릭)
github-push.bat

:: [로컬 관리자 전용] 방법 2 (터미널)
npm run git:push
```
