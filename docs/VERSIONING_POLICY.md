# Grid IP Scanner2 - 소프트웨어 버전 관리 규정 (Versioning Policy)

본 문서는 **Grid IP Scanner2** 프로젝트의 소프트웨어 버전 관리(Semantic Versioning: SemVer) 표준 원칙과 코드 수정 시 패치노트 기록 및 문서 관리 지침을 정의합니다.

---

## 📌 1. 시맨틱 버저닝 (Semantic Versioning 2.0.0) 기본 원칙

Grid IP Scanner2의 모든 릴리즈 및 패치는 **`MAJOR.MINOR.PATCH` (예: `v2.2.1`)** 3단계 체계에 따라 엄격히 관리됩니다.

```
      v [ MAJOR ] . [ MINOR ] . [ PATCH ]
           │             │             │
           │             │             └── 버그 수정, 보안 패치, DB 갱신, 세부 최적화 (하위 호환 유지)
           │             └──────────────── 새 기능 추가, 새 모드/플랫폼 지원 (하위 호환 유지)
           └────────────────────────────── 아키텍처 전면 개편, 호환되지 않는 변경 (하위 호환 불가)
```

---

## 🚦 2. 버전 승급 기준 (3단계 상세 구분)

### 🔴 1) MAJOR (X.0.0) - 주 버전 (대규모 개편)
* **적용 시점**: 하위 호환성이 보장되지 않는 대규모 변경 또는 시스템 전면 재설계
* **주요 사례**:
  - v1.x ➡️ v2.0: 단일 스캔 엔진에서 16x16 고유 그리드 맵 + Go 네이티브 하이브리드 아키텍처로 전면 개편
  - 백엔드와 프론트엔드 간의 통신 프로토콜(SSE, REST API 스펙)의 파괴적 변경
  - 지원 운영체제 또는 핵심 런타임의 근본적 전환

### 🟡 2) MINOR (x.Y.0) - 부 버전 (기능 추가)
* **적용 시점**: 기존 버전과의 하위 호환성을 완벽히 유지하면서 새로운 핵심 기능이나 플랫폼 지원이 추가될 때
* **주요 사례**:
  - 새로운 스캔 모드 추가 (예: 초고속 모드, 정밀 모드, 비상 모드)
  - 스마트폰/태블릿 모바일 지원 (Capacitor/Android APK 네이티브 패키징 및 모바일 원격 제어)
  - 5단계 적응형 런처 파이프라인(Edge, Chrome, Whale, Native OS) 도입
  - 신규 보고서 출력 포맷 지원 (Excel, CSV, JSON 등)

### 🟢 3) PATCH (x.y.Z) - 수치 버전 (패치 및 버그 수정)
* **적용 시점**: 기존 기능의 스펙 변경 없이 버그 수정, 안정화, 성능 최적화, 정적 데이터베이스 갱신이 이루어질 때
* **주요 사례**:
  - IEEE OUI 제조사 데이터베이스 갱신 (예: 90,168건 최신화 및 다중 비트 마스크 파서 개선)
  - 포트 충돌 방지 및 프로세스 자동 회수(Safe Relaunch) 로직 개선
  - 네트워크 어댑터 선택 상태 영속 유지(React State Retention) 버그 수정
  - UI 레이아웃 미세 조정, 번역 텍스트 보완, 문서 업데이트

### 🛠️ 2.1. 3단계 시맨틱 버저닝 명령어 트리거

Grid IP Scanner2 프로젝트는 변경 규모에 따라 아래 원클릭 npm/Node 커맨드를 사용하여 3단계 버전을 승급하고 **12대 SSOT 타깃 그룹**에 즉시 동기화 및 무결성 검증(`--check`)을 수행합니다.

```bash
# 🟢 1. PATCH 승급 (수치 패치 / 버그 수정 / 문서·안정화): X.Y.Z ➔ X.Y.Z+1
npm run version:bump-patch   # 또는 npm run version:bump

# 🟡 2. MINOR 승급 (부 버전 / 하위 호환 신규 기능 추가): X.Y.Z ➔ X.Y+1.0
npm run version:bump-minor

# 🔴 3. MAJOR 승급 (주 버전 / 파괴적 아키텍처 개편): X.Y.Z ➔ X+1.0.0
npm run version:bump-major

# 🔄 4. 지정 버전 수동 설정 및 일괄 동기화 / 읽기 전용 무결성 검증
node scripts/sync-version.js --set 2.8.1
node scripts/sync-version.js --check
```

---

## 📝 3. 코드 수정 특이점 발생 시 패치노트 기록 규칙

프로젝트 소스 코드에 의미 있는 변경이나 특이점이 발생할 경우, 다음 절차에 따라 **`docs/PATCH_NOTE.md`**에 즉시 기록하고 버전을 동기화합니다.

### 📋 기록 표준 템플릿
```markdown
### [버전번호] - [패치 타이틀 요약] (YYYY-MM-DD)
* **분류**: `MAJOR` | `MINOR` | `PATCH`
* **배경 및 목적**: 수정 또는 추가가 필요했던 배경
* **주요 변경 사항**:
  - 핵심 구현 내용 1
  - 핵심 구현 내용 2
* **영향을 받는 모듈**: `main.go`, `App.tsx`, `components/...` 등
* **호환성 및 특이점**: 사용자 또는 개발자가 주의해야 할 점
```

---

## 📂 4. `docs/` 폴더 문서 체계 및 관리 지침

`docs/` 폴더는 프로젝트의 모든 기술 사양, 구조, 라이선스, 패치 이력을 중앙 집중식으로 보관하며 **`docs/README.md` 총괄 허브**를 중심으로 체계적으로 관리됩니다.

| 문서 파일명 | 문서 내용 및 역할 |
|---|---|
| **`docs/README.md`** | 문서 저장소 총괄 가이드 및 색인 목차 |
| **`docs/VERSIONING_POLICY.md`** | SemVer 3단계 버전 관리 규정 및 패치노트 기록 지침 (본 문서) |
| **`docs/PATCH_NOTE.md`** | 전체 버전별 패치 내역, 버그 수정 및 릴리즈 노트 |
| **`docs/WorkLog.md`** | 개발 및 기능 구현 공식 작업 일지 (일자별 변경 상세) |
| **`docs/GRID_IP_SCANNER_2.md`** | 서비스 개요, 기술 사양 및 사용자 매뉴얼 백서 |
| **`docs/FILE_STRUCTURE_GUIDE.md`** | 프로젝트 전체 디렉터리, 컴포넌트 및 아키텍처 가이드 |
| **`docs/GOOGLE_BLOGGER_POST.md`** | 구글 블로거 포스팅 가이드 (`[작성 모드 (서식 있는 텍스트)]`) |
| **`docs/GOOGLE_BLOGGER_POST.html`** | 구글 블로거 포스팅 가이드 (`[HTML 편집 모드]` 전용 소스) |
| **`docs/GITHUB_GUIDE.md`** | GitHub 공식 연동, .gitignore 규칙 및 CI/CD 자동 배포 가이드 |
| **`docs/MOBILE_GITHUB_GUIDE.md`** | 모바일 APK 및 PWA 단일 리포지토리 자동 배포 가이드 |
| **`docs/V3_FALSE_POSITIVE_GUIDE.md`** | AhnLab V3 오진 분석 및 화이트리스트 신청 가이드 |
| **`docs/DIGITAL_SIGNATURE_GUIDE.md`** | 테스트용 자가 서명(PowerShell) 가이드 |
| **`docs/DISTRIBUTION_AND_TIER_STRATEGY.md`** | 포터블 & 인스톨러 배포 전략 및 유료화 아키텍처 사양서 |
| **`docs/PROPRIETARY_TECHNOLOGY.md`** | 15대 핵심 독점 기술 및 코어 엔진 기술 명세서 |
| **`docs/OUI_DATABASE_SPEC.md`** | OUI 계층형 데이터베이스 및 이중 미러링 기술 명세서 |
| **`docs/GRID_TOPOLOGY_GUARD_DLL_SPEC.md`** | 순수 창작 `grid_topology_guard.dll` 명세 및 12대 DLL 감사·하드닝 보고서 |
| **`docs/SECURITY_REPORT.md`** | 보안 점검 및 암호화 검증 보고서 |
| **`docs/A4_REPORT_ENGINE_SPEC.md`** | A4 규격 최적화 PDF 보고서 및 브라우저 제어 기술 명세서 |
| **`docs/LICENSE.md` / `LICENSE_KR.md` / `LICENSE_EN.md`** | 오픈소스(GPL v3) 및 상용(Commercial) 이중 라이선스 계약서 및 한·영 전문 |

### 💡 신규 문서 생성 지침
* 새로운 하위 시스템(예: 새로운 프로토콜, 클라우드 연동, CI/CD 배포 파이프라인 등)이 도입되거나 독립된 설명이 필요할 경우, `docs/` 폴더에 즉시 신규 마크다운 문서를 생성하고 `docs/README.md` 인덱스에 등록합니다.
* 모든 문서는 작성 일자, 작성자(AhBiYout), 공식 링크(`ahbiyoutvibe.blogspot.com`, `https://github.com/AhBiYout-all/grid-ip-scanner2`)를 명시하여 표준성을 유지합니다.

---

## 🔄 5. 단일 진실 공급원(SSOT) 동적 버전 추출 및 12대 타깃 동기화 파이프라인

배포/빌드 스크립트(`.bat`, `.sh`, `.js`) 내 임의의 구버전 하드코딩을 원천 금지하며, 다단 동적 추출 및 자동 동기화·검증 엔진(`scripts/sync-version.js`)을 통해 전체 시스템 버전을 단 1회 명령으로 동기화하고 `--check`로 CI/로컬 무결성을 검증합니다.

### 5.1. 다단 동적 버전 추출 순서 (Tiered Dynamic Resolution)
1. **1차 기준 (Primary SSOT)**: `package.json` 파일의 `"version"` SemVer(`MAJOR.MINOR.PATCH`) 프로퍼티를 최우선 기준으로 판독합니다.
2. **2차 기준 (Fallback)**: `package.json`이 없거나 유효 버전이 비어 있는 경우에만 `docs/PATCH_NOTE.md` 최상단 헤더(`# Grid IP Scanner2 - Patch Note (vX.Y.Z)`)에서 버전을 파싱합니다.
3. **3차 기준 (Fail-Fast Guard)**: 상기 1·2차 기준 모두 유효하지 않으면 구버전을 조용히 폴백하지 않고 명확한 오류 코드(`exit 1`)로 빌드를 중단해 버전 불일치 배포를 원천 차단합니다.

### 5.2. 핵심 타깃 일괄 동기화 & `--check` 검증 (Single Source of Truth)
`node scripts/sync-version.js` 실행 시 다음 영역이 일괄 동기화되며, `node scripts/sync-version.js --check` 실행 시 전 영역의 일치 여부를 자동 검증합니다. 또한 Vite 프로덕션 빌드 시 생성되는 `dist/.build-meta.json`(`version`, `edition`)과 CI 태그 검사로 Pro·Community 간 빌드 캐시/태그 불일치를 차단합니다:
1. `package.json` & `package-lock.json` (`"version": "X.Y.Z"`)
2. `winres.json` & `winres/winres.json` (PE 메타데이터 `RT_MANIFEST` & `RT_VERSION` quad-version `"X.Y.Z.0"`, `OriginalFilename`)
3. `installer/Grid_IP_Scanner2_Dedicated_Setup.iss` & `installer/NOTICE_BEFORE_INSTALL.txt` (`#define MyAppVersion "X.Y.Z"`, 설치 안내 버전)
4. `App.tsx` (`CURRENT_APP_VERSION` 기반 UI 뱃지 연동 검증)
5. `services/updateChecker.ts` (`export const CURRENT_APP_VERSION = 'X.Y.Z'`)
6. `index.html` (Schema.org JSON-LD `"softwareVersion": "X.Y.Z"`)
7. `scripts/auto-update.bat` & `scripts/register-windows-app.bat` (`LOCAL_VER` 및 앱 등록 버전 `X.Y.Z`)
8. `installer/setup_builder.go` (`AppVersion = "X.Y.Z"`)
9. `android/app/build.gradle` (`versionCode` `M*10000+m*100+p` & `versionName "X.Y.Z"`)
10. `docs/PATCH_NOTE.md` (최상단 헤더 타이틀 `# Grid IP Scanner2 - Patch Note (vX.Y.Z)`)
11. `README.md` & `docs/README.md` (`# 🌐 Grid IP Scanner2 (vX.Y.Z)` 및 활성 배포 파일명)
12. `docs/` 핵심 가이드 및 배포 문서군 (`VERSIONING_POLICY.md`, `SECURITY_REPORT.md`, `GITHUB_GUIDE.md`, `MOBILE_GITHUB_GUIDE.md`, `DISTRIBUTION_AND_TIER_STRATEGY.md`, `FILE_STRUCTURE_GUIDE.md`, `GRID_IP_SCANNER_2.md`, `GOOGLE_BLOGGER_POST.md/.html`)

---
* **문서 제정 및 최신 개정일**: 2026년 12월 10일 (v2.10.1 적용)
* **책임 부서**: Grid IP Scanner2 코어 개발 연구팀 (AhBiYout / [ahbiyoutvibe.blogspot.com](https://ahbiyoutvibe.blogspot.com/))
