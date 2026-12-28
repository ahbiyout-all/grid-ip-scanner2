# Grid IP Scanner2 - Automated Recurring Scan Scheduler Specification

## 1. 개요 (Overview)
**Grid IP Scanner2**의 정기 자동 스케줄러(Automated Recurring Scan Scheduler)는 사용자가 수동으로 스캔 버튼을 누르지 않아도, 원하는 주기(15분, 30분, 1시간, 6시간, 매일 24시간 야간점검 등)에 맞춰 백그라운드에서 지정된 서브넷 대역을 자동으로 스캔하고, 결과를 스냅샷 아카이브 및 이력 로그에 영구 저장하는 엔터프라이즈급 자동화 시스템입니다.

---

## 2. 핵심 아키텍처 및 데이터 모델

### 2.1 스케줄 설정 (`ScanSchedule`)
```typescript
export interface ScanSchedule {
  id: string;                      // 스케줄 고유 식별자 (예: sched_1793087318_x9a1c)
  name: string;                    // 사용자 친화적 스케줄 명칭 (예: '본사 3층 1시간 정기 감시')
  enabled: boolean;                // 활성/비활성 토글 상태
  subnet: string;                  // 대상 서브넷 (예: '192.168.0')
  start: number;                   // 시작 IP 오프셋 (1~254)
  end: number;                     // 종료 IP 오프셋 (1~254)
  scanMode: 'fast' | 'standard' | 'precision'; // 스캔 속도/정밀도 모드
  deepScan: boolean;               // 주요 12개 서비스 포트 심층 점검 여부
  intervalType: ScheduleInterval;  // '15m' | '30m' | 'hourly' | 'every_2h' | 'every_6h' | 'every_12h' | 'daily' | 'weekly' | 'custom'
  intervalMinutes: number;         // 환산된 분 단위 주기 (예: 60, 360, 1440 등)
  autoSaveSnapshot: boolean;       // 스캔 완료 시 스냅샷 자동 생성/보관 여부
  snapshotPrefix?: string;         // 스냅샷 라벨 접두어 (기본값: '[Auto-Sched]')
  notifyOnCompletion: boolean;     // 스캔 완료 시 브라우저/시스템 알림 전송
  notifyOnChangesOnly: boolean;    // 신규 장비(+NEW) 또는 오프라인(-OFF) 변동 시에만 알림
  autoExportEnabled?: boolean;     // 스캔 완료 시 다중 포맷 보고서 자동 생성 여부
  autoExportFormats?: AutoExportFormat[]; // 'pdf' | 'xlsx' | 'excel' | 'csv' | 'json' | 'markdown' | 'html'
  autoExportScope?: ReportScope;   // 'active' | 'all' | 'audit' | 'summary' | 'diff' (기본값: 'active' 또는 변동 시 'diff')
  autoExportOnChangesOnly?: boolean; // 변동 시에만 자동 내보내기
  autoDownloadFile?: boolean;      // 파일 자동 다운로드 트리거
  lastRun?: number;                // 최근 실행 타임스탬프 (ms)
  nextRun?: number;                // 다음 실행 예정 타임스탬프 (ms)
  createdAt: number;               // 생성 일시
  updatedAt: number;               // 최근 수정 일시
  totalRuns: number;               // 총 누적 자동 실행 횟수
}
```

### 2.2 실행 이력 로그 (`ScheduledScanRunRecord`)
```typescript
export interface ScheduledScanRunRecord {
  id: string;                      // 실행 기록 ID
  scheduleId: string;              // 연동된 스케줄 ID
  scheduleName: string;            // 실행 당시 스케줄 명칭
  timestamp: number;               // 실행 완료 시각
  subnet: string;                  // 스캔 서브넷
  activeCount: number;             // 응답한 온라인 활성 장치 수
  totalCount: number;              // 전체 검사 대상 수
  durationMs: number;              // 스캔 소요 시간 (밀리초)
  snapshotId?: string;             // 생성된 스냅샷 ID (Diff 모달 바로가기 연동)
  autoReportIds?: string[];        // 자동 생성된 ReportCenter 아카이브 ID 목록
  newDevicesCount?: number;        // 기준점 대비 신규 발견 장치 수
  offlineDevicesCount?: number;    // 기준점 대비 오프라인 전환 장치 수
  changedDevicesCount?: number;    // MAC/포트 변조 장치 수
  status: 'success' | 'failed' | 'aborted'; // 실행 결과
  errorMessage?: string;
}
```

---

## 3. 주요 기능 명세

### 3.1 비간섭 무중단 백그라운드 엔진 (`schedulerService.ts` + `tray_engine.go`)
- **실시간 주기적 타이머 (5초 Ticker)**: 앱이 브라우저나 데스크톱에서 실행되는 동안 5초 주기로 활성화된 스케줄의 `nextRun` 상태를 검사하며, 일시정지(`schedulerPaused`) 시 만기 실행을 안전하게 보류합니다.
- **창 종료 시 무인 트레이 백그라운드 실행 (`tray_engine.go`)**: `TrayScheduleSummary` 목록이 Go 백엔드에 실시간 동기화되므로 UI 창이 닫힌 상태(`--tray` 또는 `--service`)에서도 만기 스케줄을 Go 엔진이 단독으로 실행하고 이상 이벤트를 기록합니다.
- **트레이 빠른 제어 (일시정지/재개 & 즉시 실행)**: Windows 네이티브 트레이 메뉴, Electron 트레이, 환경설정/트레이 모달(`PreferencesTrayModal.tsx`) 어디서든 스케줄러 일시정지/재개(`toggle_scheduler_pause`) 및 다음 스케줄 즉시 실행(`run_schedule_now`)을 양방향 동기화합니다.
- **스마트 스케줄링 락 (Busy Avoidance)**: 사용자가 수동으로 스캔 중이거나 엔진이 응답하지 않을 때는 무리하게 중복 실행하지 않고 대기 후 안전하게 처리합니다.
- **영구 보존**: 브라우저 로컬 스토리지(`grid_ip_scanner_schedules_v1`, `grid_ip_scanner_schedule_history_v1`, `grid_scheduler_paused`)와 Go 영구 설정(`tray_config.json`)에 안전하게 저장됩니다.

### 3.2 스냅샷 · 보고서 센터 자동 생성 및 PDF·Excel 바이너리 아카이빙 연동
- 스케줄 완료 시 자동으로 `[Auto-Sched] 스케줄명 (HH:MM)` 형태의 스냅샷을 캡처하여 최대 25개까지 보존하며, `resolveScheduledReportScope`로 결정된 범위(`active` / `all` / `audit` / `summary` / `diff`)와 전체 SNMP·보안 점수·SLA 텔레메트리를 포함해 `ReportCenterModal` 이력에 자동 저장됩니다.
- **실제 PDF 바이너리 & Excel(XLSX) 동시 생성**: `exportDatasetToPDF(..., { captureArrayBuffer: true, skipSave })`로 A4 PDF 바이너리(`<= 2.5 MB`, 초과 시 Markdown 요약 안전 폴백)와 9시트 OOXML `.xlsx` 바이너리를 함께 아카이브하며, 저장된 스냅샷은 `[Diff 모드]` 또는 `[1:1 스튜디오]`에서 언제든 비교할 수 있습니다.

### 3.3 사용자 친화적 UI (`components/ScheduleModal.tsx`, `ReportCenterModal.tsx`, `PreferencesTrayModal.tsx`)
- **사이드바 빠른 진입 & 상태 배지**: 활성 스케줄 수 또는 일시정지(`일시정지`/`PAUSED`) 배지를 실시간 표시합니다.
- **스케줄 목록 탭**: 활성 스케줄 개수, 실시간 남은 시간 카운트다운("24분 12초 후", "대기 중"), 즉시 실행(Run Now) 버튼, 포맷·범위 배지(`PDF/XLSX · AUDIT`), 수정 및 삭제.
- **새 스케줄 등록 탭 & 원클릭 PDF + Excel 프리셋**: 현재 스캐너 서브넷 원클릭 복사, 주기 프리셋 버튼, 사용자 정의 분/시간 입력, 정밀 포트 스캔, **PDF + Excel (XLSX) 빠른 설정**(`data-testid="schedule-pdf-excel-preset"`) 및 보고서 범위 드롭다운(`data-testid="schedule-report-scope"`) 제공.
- **보고서 센터 즉시 예약 연동**: `ReportCenterModal`의 `자동 생성 보관함` 탭에서 **PDF·Excel 정기 예약**(`data-testid="schedule-pdf-excel-btn"`) 버튼 클릭 시 일일 PDF+XLSX 스케줄 작성 화면으로 즉시 이동합니다.
- **실행 이력 탭**: 실행 시각, 소요 시간, 발견된 활성 장비 수, +신규/-오프라인 통계, 스냅샷 바로가기 링크, CSV 다운로드 내보내기.

---

## 4. 검증 결과 (v2.17.0)
- Go 백엔드 단위 테스트 (`go test -count=1 .` 및 `-tags commercial . ./commercial/backend/...`): 전량 통과 (`tray_engine.go`, `quarantine_tags_api.go` 포함)
- TypeScript 단위 테스트 (`tests/*.test.ts`): **148/148** 통과 (`scheduledReports.test.ts` 포함)
- TypeScript 검사 (`tsc --noEmit` Community & Commercial 엄격 검사): 0 Errors
- Vite 프로덕션 빌드 (`VITE_EDITION=community` / `commercial`): 듀얼 에디션 통과 완료
