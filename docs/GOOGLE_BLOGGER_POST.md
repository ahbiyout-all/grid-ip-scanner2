# 📝 [구글 블로거 포스팅 완벽 가이드] Grid IP Scanner2 공식 소개 및 배포 (v2.20.1 · 2026-12-29 최신 개편판)
> **공식 블로그**: [https://ahbiyoutvibe.blogspot.com/](https://ahbiyoutvibe.blogspot.com/)  
> **공식 깃허브**: [https://github.com/AhBiYout-all/grid-ip-scanner2](https://github.com/AhBiYout-all/grid-ip-scanner2)  
> **공식 배포사**: [https://ahbiyoutvibe.blogspot.com](https://ahbiyoutvibe.blogspot.com)  
> **현재 버전**: v2.20.3 | **최신 업데이트**: 2026-12-29

---

## 📌 블로거(Blogger) 기본 설정 요약 (메타데이터)
* **맞춤 퍼머링크 (Permalink)**: `grid-ip-scanner2-visual-network-scanner`
* **검색 설명 (Search Description)**:
  > 16x16 시각화 그리드·고밀도 테이블·다단계 L2/L3 토폴로지 맵(실제 L3 Traceroute 경로/실시간 홉 진단·영구 배치 저장·고선명 벡터 SVG·전체화면 모드), 트레이 창 복원 세션 보존, 패시브 LLDP/CDP 내 접속 포트 확인 및 SNMP v1/v2c/v3 L2/L3 허브 관제 콘솔, 가변 CIDR(/20~/30), 단말별 이력 타임라인 DB, 다중 단말 일괄 WoL 제어 큐 및 2대 핵심 C 네이티브 DLL + Go 내장 엔진을 탑재한 차세대 네트워크 스캐너 Grid IP Scanner2 (v2.20.1)를 소개합니다.

---

# 📝 [작성 모드 (서식 있는 텍스트)] 전용 본문

> **사용 방법**: 구글 블로거 글쓰기 화면 좌측 상단 연필 아이콘에서 **[작성 모드]**를 선택한 후, 아래 영역(`1. 제목`부터 `10. 추천 태그`)의 내용을 그대로 복사하여 붙여넣으세요.  
> *(HTML 태그가 직접 필요한 경우에는 동일 폴더의 `docs/GOOGLE_BLOGGER_POST.html` 파일을 사용하세요.)*  
> 규정 순서: **1. 제목 ➔ 2. 본문 ➔ 3. 업데이트 ➔ 4. 앱 그림 ➔ 5. 다운로드 ➔ 6. 버전 정보 ➔ 7. 시스템 요구 사항 ➔ 8. 제작자 및 공식 채널 안내 ➔ 9. 전체 업데이트 ➔ 10. 추천 태그**

---

### 1. 제목
**[무료/초고속] 16x16 그리드 · 고밀도 테이블 · 고선명 벡터 토폴로지(실제 Traceroute/배치 저장/전체화면) · 트레이 세션 복원 · 가변 CIDR(/20~/30) · 패시브 LLDP 내 포트/SNMP L2/L3 허브 관제 콘솔을 탑재한 차세대 네트워크 스캐너: Grid IP Scanner2 (v2.20.1)**

---

### 2. 본문
안녕하세요, **AhBiYout**입니다.

네트워크 관리자, 시스템 엔지니어, 학교·사내 전산 담당자라면 한 번쯤 **Advanced IP Scanner**나 **Angry IP Scanner** 같은 진단 도구를 사용해 보셨을 것입니다. 하지만 기존 도구들은 수백 개의 IP 주소를 단순한 텍스트 행(Row)으로만 나열해 전체 대역의 유휴 공간·L2 스위치 연결 구조·단말별 과거 접속 변동 이력을 파악하기 어려웠습니다. 또한 `/22`·`/20` 같은 확장 서브넷을 스캔하거나 여러 대의 PC를 한 번에 원격 부팅(WoL)·점검하고, 노트북부터 고해상도 모니터까지 편안한 글자 크기로 조절하며 관제하기에는 한계가 있었습니다.

이러한 현장의 실무 요구를 한 번에 해결하기 위해 대폭 진화한 **『Grid IP Scanner2』 (v2.20.1 최신 릴리즈)**는 **16x16 매트릭스 그리드 · 고밀도 테이블 · 다단계 L2/L3 인터랙티브 토폴로지 맵(고선명 벡터 SVG 카메라 · 실제 Traceroute 홉 탐색/실시간 진단 · 영구 배치 저장 · 캔버스 다중 선택 · 전체화면 모드) · 4색 스냅샷 Diff v2** 4종 통합 뷰를 제공할 뿐만 아니라, **가변 CIDR(`/20`–`/30`, 최대 4,094 호스트) 확장 스캔**, **단말별 접속·포트 변동 이력 타임라인 DB**, **패시브 LLDP/CDP 내 PC 접속 포트 탐지(Free) 및 SNMP v1/v2c/v3 L2/L3 허브·스위치 포트 매핑(RAM 전용 볼트)**, **다중 단말 일괄 WoL/원격 제어 큐**, **외장 USB/SSD 드라이브 안전 콘솔 실행**, **85%~130% 앱 전체 UI 통합 글자 배율 조절**, **네이티브 패킷 정밀 텔레메트리(`grid_pcap_analyzer.dll`)**, **다중 서브넷 & VLAN 통합 대시보드**, **Go 자율 시스템 트레이(창 복원 세션 보존) & Windows SCM 서비스**, 그리고 **2대 핵심 C 네이티브 DLL(`grid_port_iocp.dll`, `grid_pcap_analyzer.dll`) + Go 내장 엔진**을 모두 갖춘 차세대 올인원 네트워크 엔지니어링 스캐너입니다.

#### 🚀 Grid IP Scanner2 핵심 기능
* **🗺️ 4대 통합 워크스페이스 뷰 (`Grid` | `Table` | `Topology Map` | `Snapshot Diff`)**:
  - 16x16 그리드 맵(**RTT 지연시간 히트맵 토글** 포함)과 **실시간 헤더 활성 장치 카운터**로 대역 상태를 1초 만에 조망하고, 정렬·검색·일괄 체크박스에 최적화된 **고밀도 테이블 뷰(`DeviceTableView`)**, **게이트웨이 ➔ L2 스위치·L3 라우터 ➔ 하이퍼바이저 ➔ VM/단말 다단계 계층 토폴로지 & 슬림 컨텍스트 인스펙터(전체화면 단일 창 통합)**, **4색 스냅샷 Diff v2**를 원클릭 전환.
  - **실제 L3 Traceroute·영구 배치 저장 & 캔버스 다중 선택 (`v2.9.0+`)**: 인스펙터에서 **실제 경로 추적**을 실행해 스캔 대역 밖 중간 홉(`H1..Hn`)과 실시간 응답 RTT를 캔버스에 중첩 시각화(`재진단`/`해제` 지원, 동일 서브넷/방화벽 환경에서는 생략 가능)하고, 드래그 배치·서브트리 접기 상태를 스코프별로 자동 영속 저장(**무료**). `Shift+Drag` 마키 선택/`Ctrl+Click` 토글 후 하단 바에서 **IP 복사(Free)** 또는 **일괄 WoL/Ping/원격 프로브(Pro)**를 즉시 실행합니다.
  - Pro 티어에서는 Go 내장 **`pure_go_engines.go`** 연동 **Topology Security Correlation(충돌·ARP 스푸핑·위험 포트·침입 교차 분석)** 및 **SNMP LLDP 스위치 체인·FDB 포트 매핑** 제공.
* **🌐 가변 CIDR (`/20`–`/30`, 최대 4,094 호스트) 확장 스캔 & 세그먼트 블록 분할**:
  - 기존 고정 `/24` 범위를 넘어 `/30`부터 초대형 `/20` 대역까지 자동 계획·청킹 스캔하며, 상단 `CidrBlockBar`에서 `256` 호스트 `/24` 블록 탭(전체·활성 수 표시)을 즉시 전환 (Free `≤/23`, Pro `/22`, Enterprise `/21`–`/20`).
* **📜 단말별 접속·포트 변동 이력 타임라인 DB (`DeviceTimelineTab`)**:
  - Go 로컬 영속 시계열 저장소(`timeline_events.jsonl`)에 `FIRST_SEEN`, `ONLINE`, `OFFLINE`, `IP_CHANGED`, `PORT_OPENED`, `PORT_CLOSED`, `VENDOR_OR_HOST_UPDATED`, `SWITCH_PORT_MOVED` 8종 이벤트를 자동 기록하고 CSV 감사 내보내기 지원 (Free 24시간/50건, Pro 30일, Enterprise 무제한).
* **🔌 글로벌 25+ 벤더 SNMP v1/v2c/v3 USM L2/L3 허브·스위치 수집 & 패시브 다중 프로토콜 탐지 (`HubDevicePanel`, `TopologyHubSummarySection`, `SnmpSwitchConfigModal`, `localAttachmentService`)**:
  - Free 티어에서 **LLDP · LLDP-MED · CDP · EDP · FDP · MikroTik MNDP(UDP 5678)** 패시브 내 PC 접속 포트와 업링크 경로를 즉시 확인하고, Pro/Enterprise 티어에서는 `sysObjectID` 25+ 글로벌 벤더 자동 분류·`ENTITY-MIB` 모델/시리얼/스택·`IEEE 802.3ad LAG`·**Cisco Per-VLAN(`@vlan`/`vlan-<id>`)**·Pure-Go `IF-MIB`·PoE·`BRIDGE`/`Q-BRIDGE`·ARP·라우팅·LLDP/CDP 수집과 **RAM 전용 볼트**·포트 패치 패널·다중 홉 업링크 계층·CSV 내보내기를 제공합니다 (Pro 최대 2대 / Enterprise 무제한).
* **⚡ 다중 단말 일괄 WoL 및 원격 제어 큐 (`BatchQueueDrawer`)**:
  - 그리드 `Ctrl/Cmd+Click` 또는 테이블 체크박스로 여러 장비를 선택해 **일괄 매직 패킷(WoL)·일괄 Ping·원격 포트 점검**을 비동기 작업 큐로 실행하며, 동시 워커(1–4)·패킷 지연(100–2000ms)·중단·실패 재시도 지원 (Pro 16대 / Enterprise 무제한).
* **🔍 앱 전체 통합 글자 확대·축소 (`85%~130%`, 5% 단위 · `100%` 초기화)**:
  - 상단 헤더 바(데스크톱·모바일)와 장치 상세 프로필 패널 상단에 동기화된 **`[ - | 100% | + ]`** 배율 컨트롤을 제공하며 **`Ctrl/Cmd + +/-/0`** 단축키로 즉시 조절.
  - A4 리포트 미리보기, 인쇄 레이아웃(`@media print`), SVG 토폴로지 맵은 배율 영향에서 격리해 정확한 1:1 출력 품질 유지.
* **🔬 네이티브 패킷 텔레메트리 & Listening Ports 빠른 연결 (`QuickConnectModal`)**:
  - 선택 호스트의 초기 TTL/추정 홉 수, TCP RTT/Jitter, OS 추정, Live ARP 스푸핑 검증을 원클릭 분석하고, **Listening Ports** 뱃지를 클릭해 SSH·RDP·HTTP/HTTPS·SMB·RTSP 등 프로토콜 아이콘·URI 복사·원격 실행 제안.
* **📊 Free 16×16 엑셀 그리드(.xlsx) & Pro 다중 시트 전체 보고서 + A4 PDF 센터**:
  - **Free 에디션**은 **16×16 엑셀 그리드 시트(`Grid_16x16`) 전용 `.xlsx`** 및 일반 범위 CSV·JSON·Markdown·PDF를 무료 생성하며, **Pro / Enterprise**는 요약·그리드·장비 인벤토리·보안 감사·스냅샷 Diff까지 수록된 **전체 보고서 엑셀 통합문서(`.xlsx`)** 및 A4 스마트 페이지네이션 PDF 보안 감사 보고서(Zero Row-Chopping) 출력.
* **📌 Go 자율 시스템 트레이 & Windows SCM 서비스 (`--tray` / `--service`) + Proxy-ARP 분리**:
  - 4색 동적 ARGB 배지 아이콘, 창 없는 시작(`--tray`), 10초 무인 자율 스윕, 쿨다운·방해금지(DND) 이벤트 OS 알림, 캠퍼스/기업망 게이트웨이 Proxy-ARP 스카이블루 뱃지 분리 및 OUI 시맨틱 LAA 랜덤 MAC 역추적 제공.

---

### 3. 업데이트 (v2.20.1 · 2026-12-29 최신 릴리즈 하이라이트)
* **🧹 자아성찰(Deep Audit 28차) · 단일 창 토폴로지 정리 · 플랫폼 기능 플래그 중앙화 · Vitest 단위 테스트 (`v2.20.1`) — *2026-12-29 반영***:
  - 감시 로그 UI의 오인 유발 표기(`차단`)를 실제 동작에 맞는 **`감시/메모`**로 일치시키고, 분리 창(`DetachedTopologyWindow`)·고아 컴포넌트(`HeaderScanDurationHistory`, `TrayStatusIndicator`)·Electron 잔여 IPC를 정리해 메인 전체화면 토폴로지로 단일화했습니다.
  - `services/platformCapabilities.ts` SSOT 기능 플래그와 CI 플랫폼 변경 감지를 도입하고, **Vitest + React Testing Library 단위 테스트 36건**(기존 `node:test` 175건 병행)을 추가했습니다.
* **🔌 Npcap 비의존 Windows 내장 커널 패킷 캡처(`PktMon`) · 상시 L2 링 버퍼 캐시 & UDP 161 SNMP 스위치 자동 발굴 · 더미 허브 탐색 개선 (`v2.10.9`) — *2026-12-16 반영***:
  - **앱 내장 Zero-External-Driver 패킷/L2 캡처 엔진(`PktMon` + `IcmpSendEcho` 폴백)**: Npcap이 설치되지 않은 Windows 현장 PC에서도 관리자 권한 실행 시 Microsoft 서명 내장 `PktMon` 커널 캡처로 LLDP·CDP·EDP·FDP(VLAN/Q-in-Q 포함) 프레임을 직접 수집하고, 120초 TTL 백그라운드 L2 링 버퍼 캐시·`30초 집중 청취`·원클릭 관리자 승격으로 30~60초 주기의 스위치 비콘 누락을 방지합니다.
  - **능동 UDP 161 SNMP 스위치 발굴 · Pro 자동 수집 & 더미 허브 분기 복원**: 서브넷 스캔 중 읽기 전용(`public`+세션 볼트) `UDP 161` 프로브로 ICMP 차단 관리형 스위치를 발굴하고, Pro 세션에서 자동 FDB 수집 및 비관리형(더미) 허브(`unmanaged-hub::...`) 분기를 즉시 복원하며 제로 필·단일 평면·`tabular-nums` 진단 바를 통합했습니다.
* **🛡️ Deep Audit 18차 엄격 JSON/리다이렉트 방어 · 인스톨러 Zip-Slip 격리 · Electron IPC/Android/프론트엔드 정합성 (`v2.10.8`) — *2026-12-14 반영***:
  - **Go 코어·상용 백엔드 엄격 JSON 본문 디코딩 & 웹 프로브 리다이렉트 차단**: `decodeStrictJSONBody` 및 `readStrictRawJSONObject` 공용 디코더로 트레이·트레이서루트·SNMP·별칭 엔드포인트의 잘못된/후행/초과 JSON 요청을 차단하고, HTTP 제목 프로브의 자동 리다이렉트 추적(`ErrUseLastResponse`)을 막아 IPv4 타깃만 안전 조회하도록 보강했습니다.
  - **Windows 인스톨러·Electron IPC·Android·프론트엔드 전방위 정합성 패치**: 독립 인스톨러 Zip-Slip 경로 탈출/심볼릭 링크 차단 및 `System32` 절대 경로 고정, Electron IPC 발신 프레임 검증, Android 조기 EOF `400`·`[::1]`·엄격 IPv4 검증, 보고서 바이너리 뷰 안전 복사 및 CIDR 4옥텟 검증을 완료했습니다.
* **🛡️ Deep Audit 17차 Android UTF-8 프레이밍 · SNMP 볼트/타임라인 삭제 가드 · 엄격 JSON/쿼리 검증 (`v2.10.7`) — *2026-12-14 반영***:
  - **Android 엔진 UTF-8 바이트 프레이밍 교정 & 크기 가드**: `MobileEngineServer`가 다중 바이트 한글 본문 수신 시 소켓 타임아웃까지 대기하던 문자 단위 읽기를 원시 바이트 기반으로 교정하고 `400`/`413`/`431` 및 WoL JSON 오류 응답을 적용했습니다.
  - **SNMP 볼트·타임라인·트레이 API 입력 검증 강화**: `DELETE /api/snmp/vault?ip=` 빈 값/오입력 방어, `decodeOptionalJSONBody` 공용 검증을 통한 `/api/timeline/prune` 묵시 전체 삭제 방지, 단일 `Vary: Origin` 헤더 통일 및 자율 트레이 스윕 이중 핑 제거를 완료했습니다.
* **🔧 Deep Audit 16차 Linux Go 빌드 · 트레이 세션 한글 UTF-8/깊은 복사 · Electron 종료 플러시 안정화 (`v2.10.6`) — *2026-12-13 반영***:
  - **트레이 UI 세션 브리지 다국어(한글) 룬 슬라이스 패닉 방지 & 깊은 복사 격리**: `handleTrayUiSessionAPI`의 `SearchTerm`/`SelectedIp`/`ActiveSubnetId` 길이 검증을 바이트가 아닌 UTF-8 룬(`[]rune`) 기준으로 교정해 장문 한글 검색어 저장 시 런타임 슬라이스 패닉 위험을 제거하고, `cloneUiSessionSnapshot` 깊은 복사로 동시 요청 간 슬라이스/포인터 공유를 차단했습니다.
  - **Linux Go 빌드 중복 심볼 제거 & Electron Close-to-Tray 종료 경로 통일**: `l2_lldp_capture_linux.go` 중복 헬퍼 제거로 Linux 환경 Go `-race` 빌드를 복구하고, Electron `before-quit` 트레이 전환 시에도 `window-hidden-to-tray` 세션 동기화가 누락 없이 실행되도록 보완했습니다.
* **🗺️ Deep Audit 15차 시스템 트레이 스캔 세션 보존 & 선명한 벡터 SVG 토폴로지 (`v2.10.5`) — *2026-12-13 반영***:
  - **트레이 최소화·창 복원 시 검색된 IP·스캔 결과 완전 보존**: `localStorage` + Go 엔진 메모리 브리지(`/api/ui-session`) 및 58 KiB Beacon 단계적 컴팩션·프로필 락 재시도(`utils_windows.go`)로 메인 창을 트레이에서 다시 열어도 직전 스캔 결과·검색어·필터·활성 서브넷이 그대로 유지됩니다.
  - **토폴로지 맵 고선명 벡터 SVG 카메라·한국어 폰트 폴백 개선**: CSS `translate3d`/`scale` 래스터 블러를 순수 SVG `<g transform>` 변환과 픽셀 스냅·`geometricPrecision` 텍스트/헤일로·한국어 ClearType 폰트 스택(`Pretendard`/`Malgun Gothic`/`D2Coding`)으로 교체해 확대·축소 시에도 또렷한 텍스트 가독성을 구현했습니다.
* **🛡️ Deep Audit 14차 로컬 오리진 보호 · SNMPv3/볼트 · 토폴로지 & 트레이 API 안정화 (`v2.10.4`) — *2026-12-12 반영***:
  - **Go/상용/Android 로컬 HTTP 오리진 격리 & JSON 오류 일관화**: 전 엔드포인트의 와일드카드(`*`) CORS 응답을 제거하고 중앙 오리진·교차 사이트 검증 가드로 대체했으며(`403` 차단 + Electron/Android 앱 호환 유지), 트레이 엔진(`tray_engine.go`)의 모든 오류 응답을 구조화된 JSON으로 통일했습니다.
  - **SNMPv3 응답 ID 상관검증 · 볼트 프로토콜 보존 & 토폴로지 정합화**: SNMPv3 `exchange` 응답 `reqID` 검증, 볼트 공백 재저장 시 기존 자격증명·알고리즘(`authProto`/`privProto`) 보존, 스위치 IP 정규화, 토폴로지 액세스 포트 우선순위 일치·한국어 라벨 교정 및 회귀 단위 테스트를 보강했습니다.
* **🌐 글로벌 스위치 제조사·다중 프로토콜 통합 & Deep Audit 13차 안정화 (`v2.10.3`) — *2026-12-12 반영***:
  - **LLDP-MED · EDP · FDP · MNDP(UDP 5678) & `sysObjectID` 25+ 벤더 · ENTITY-MIB · LAG · Cisco Per-VLAN · 다중 홉 업링크 계층 통합**: 글로벌 엔터프라이즈·캠퍼스 스위치 제조사/모델/시리얼·VLAN/포트 채널·상위 업링크 경로를 `내 접속` 배지, 토폴로지 인스펙터 및 허브 콘솔에 일괄 통합했습니다.
  - **Go 컴파일·파서·타임아웃·CSV 보안 수정**: MNDP `CIDR` 매칭/브로드캐스트 복원, 상용 Go 구조체 동기화, 장문 CDP 버전/MNDP 업타임 보정, Per-VLAN 타임아웃 예산 보호 및 CSV 수식·파일명 하드닝을 완료했습니다.
* **🛡️ 스위칭 허브·내 접속 포트 식별 & Deep Audit 12차 안정화 (`v2.10.2`) — *2026-12-11 반영***:
  - **Free 패시브 LLDP/CDP 내 PC 접속 포트 탐지 & Pro 비관리형(더미) 허브 추론**: 스위치 계정 없이도 내 PC가 꽂힌 스위치명과 포트 번호를 상단 `내 접속` 배지와 인스펙터에서 바로 확인하고, SNMP FDB 내 포트 역추적·비관리형 허브 분기 시각화를 지원합니다.
  - **네이티브 패킷 캡처 경계 안전성 · 상용 API 권한 게이트 & 캐시 무효화**: Npcap/Linux AF_PACKET 캡처 버퍼 경계 및 VLAN 스택 파싱을 보강하고, 비지정 L2 프로브 캐시 정합성·SNMP 볼트 보안등급 보존·일괄 큐 재시도 서버 검증을 완료했습니다.
* **🛡️ Deep Audit 11차 보안·프로토콜·허브 UI·의존성 안정화 (`v2.10.1`) — *2026-12-10 반영***:
  - **SNMPv3 USM 다운그레이드 차단 & API/프로브 안정화**: `authPriv` 세션의 평문 다운그레이드 및 위변조 HMAC 응답 차단, UDP 수신 패킷 상한 적용, Traceroute 후미 타임아웃 정리, Hop Probe 15s 타임아웃 바운딩 및 전역 JSON 오류 직렬화 일관화를 완료했습니다.
  - **허브 단일 재조회 병합 · 스테일 스위치 매핑 정리 & 의존성 보안 패치**: 선택 허브만 재조회·병합하고 이탈 단말의 잔류 스위치 포트 정보를 자동 정리하며, 대용량 포트/VLAN/이웃 `+N` 표시와 주요 런타임 패키지 보안 업데이트를 반영했습니다.
* **🔌 L2/L3 허브·스위치·라우터 장비 내 접속 정보 종합 수집 & 전용 콘솔 (`v2.10.0`) — *2026-12-09 반영***:
  - **SNMP v1/v2c/v3 USM + L2/L3 종합 MIB 수집 (`Pro 2대 / Enterprise 무제한`)**: Pure-Go `snmp_protocol.go`·`snmp_l2.go`가 포트 상태·트래픽/오류·PoE(`POWER-ETHERNET-MIB`)·VLAN/PVID/FDB·L3 ARP·라우팅 테이블·LLDP/CDP 인접 장비를 통합 수집하고 RAM 볼트로 자격증명을 안전 격리합니다.
  - **전용 허브 포트/연결 패널(`HubDevicePanel`) & 토폴로지 허브 인스펙터**: 가상 패치 패널 포트 매트릭스, 5개 검색·필터 탭(`Ports`/`FDB`/`ARP`/`Routes`/`Neighbors`), 단일 허브 실시간 갱신, CSV 내보내기 및 인스펙터 클릭형 32포트 미니 매트릭스를 제공합니다.
* **🗺️ 토폴로지 맵 종합 고도화 (`v2.9.0`) — *2026-12-09 반영***:
  - **실제 L3 Traceroute 경로 탐색 · 실시간 홉 상태 진단 (`Free`)**: `POST /api/topology-traceroute` 및 `/api/topology-hop-probe`로 실제 라우팅 경유 홉(`H1..Hn`)과 `* (Hn)` 타임아웃 노드를 토폴로지에 오버레이하고 홉별 실시간 도달성·RTT 재진단을 제공합니다.
  - **영구 배치 저장 · 마키 다중 선택(`Free`) & Pro 일괄 제어 연동(`batchOpsQueue`)**: `subnet:vlan:layoutMode` 스코프별 노드 드래그 좌표·허브 접기 상태를 영구 저장(`배치 저장`/`위치 초기화`)하고, `Shift+Drag` 영역 선택 또는 `Ctrl/Cmd+Click` 토글 후 **IP 복사(무료)** 및 **일괄 WoL·Ping·원격 프로브(Pro)**를 메인 창·독립 창 양쪽에서 실행합니다.
* **🛡️ Deep Audit 10차 데스크톱 샌드박스·세션 격리·동시성 안정화 (`v2.8.1`) — *2026-12-05 반영***:
  - **Electron 셸리스 OS 유틸리티·경로 하드닝 & 독립 창 세션 격리**: Windows 시스템 도구 호출(`flushdns`, `ncpa.cpl`, `service-stop`)을 `execFile` + `System32` 고정 경로로 전환하고 엄격한 `ssh://` 허용 목록을 적용했으며, 독립 토폴로지 창에 마운트 `sessionId` 및 경량 스토리지 컴팩션을 도입해 메인 창 새로고침 이후에도 실시간 동기화가 끊김 없이 유지됩니다.
  - **일괄 제어 큐 동시성·SNMP 호스트 검증 & 원격 제어 상태 정교화**: 다중 단말 일괄 제어 큐의 동시성 경합과 취소 직후 재시도 상태를 보완하고, SNMP 스위치 IPv4/포트 검증 및 비-Windows `501` 폴백 경계를 정비했습니다.
* **🪟 데스크톱 전용 독립 토폴로지 맵 새 창 & 양방향 실시간 동기화 (`v2.8.0`) — *2026-12-04 반영***:
  - **듀얼 윈도우 멀티모니터 관제 워크스페이스**: 데스크톱 앱(Electron 또는 로컬 Go 데스크톱 호스트) 전용으로 **`[새 창에서 열기]`** 버튼을 제공하며, 토폴로지 캔버스 + 우측 컨텍스트 인스펙터 전용 독립 창을 여는 동시에 기존 메인 창은 즉시 **16×16 그리드 뷰**로 자동 복귀합니다(모바일·PWA·프리뷰 환경 안전 격리).
  - **양방향 실시간 상태/제어 동기화 & Deep Audit 9차 하드닝**: `syncId` 중복 실행 방지 게이트, 로컬 선택 보호(800ms) 및 `probeEngineInfo` 자동 포트 탐지를 통해 두 창 간 스캔 결과, 선택 호스트, 스캔 재시작, 원격 제어 결과를 즉시 동기화하며, Windows `EnumWindows` 접미사 점수 매칭으로 Chromium App-Mode 기존 창 포커스를 정확히 복원합니다.
* **🔧 업데이터·원격 제어·외장 드라이브 안전 콘솔 & Open-Core 빌드 무결성 패치 (`v2.7.1`) — *2026-12-04 반영***:
  - **외장 USB/SSD 드라이브 콘솔 핑·경로 추적·SSH 정상화**: Win32 `CreateProcessW`(`CREATE_NEW_CONSOLE`)와 OS `System32` 작업 디렉터리·절대 경로 도구 해석을 적용해 외부 저장장치에서 실행해도 콘솔 도구가 끊김 없이 동작합니다.
  - **자동 업데이터 & 원격 제어 안정화**: `auto-update.bat` 저장소 URL/헤더 오류 수정, 프론트엔드 IPv4/포트/SSH 호출 보안 강화 및 에디션별 릴리즈 파일명(`Grid_IP_Scanner2_Pro_v2.8.1_*` vs `Grid_IP_Scanner2_v2.8.1_*`)·12타깃 SSOT 버전 검증(`--check`)을 완비했습니다.
* **🗺️ 다단계 계층·경로(L2/L3) 토폴로지 맵 & 슬림 컨텍스트 인스펙터 고도화 — *2026-12-04 반영***:
  - **다단계 업링크 자동 연결**: Core Gateway ➔ LLDP 스위치 체인/L3 세그먼트 라우터 ➔ 하이퍼바이저 ➔ VM/단말까지 비순환 트리를 자동 구성하며, Reingold-Tilford 서브트리 배치 및 대규모(24+ 노드) 대역 16+자식 허브 자동 축약(`+N / −`)을 제공합니다.
  - **슬림 1행 툴바 + 확대 캔버스 + 우측 컨텍스트 인스펙터**: 툴바와 디렉터리를 슬림화하고 노드/링크 클릭 시 우측 인스펙터(모바일 바텀시트)로 업링크 경로 추적, 포트 상세, 즉시 콘솔 핑/트레이서를 제공합니다.
* **🗺️ 인터랙티브 토폴로지 3모드·미니맵 & 그리드 RTT 히트맵 · 헤더 활성 카운터 — *2026-11-27 반영***:
  - 계층형/그룹형/방사형 3종 레이아웃, 팬·휠/핀치 줌·노드 드래그 재배치, 검색 점프, RTT 히트맵, SVG·2× PNG 내보내기, 미니맵 Pan-on-Drag/`Reset Center`/3× PNG, 그리드 RTT 히트맵 및 모바일 노치 안전 여백(`--mobile-notch-offset`) 탑재.
* **🌐 가변 CIDR (`/20`–`/30`) 확장 스캔 · 분할 그리드 & 고밀도 테이블 뷰 (`DeviceTableView`, `CidrBlockBar`)**:
  - `cidr_engine.go` 및 `services/cidrUtils.ts` 도입으로 `/30`~`/20` 최대 4,094 호스트 가변 스캔, `/24` 블록 탭 분할, 컬럼 정렬·빠른 필터·일괄 선택 테이블 뷰를 탑재했습니다.
* **📜 단말별 접속·포트 변동 이력 타임라인 DB (`timeline_store.go`, `DeviceTimelineTab`)**:
  - 스캔 완료 시 단말별 상태·포트·IP·스위치 포트 이동 이력을 8종 시계열 이벤트로 기록하고, 장치 상세 패널 **`[이력 타임라인]`** 탭 및 CSV 감사 내보내기를 제공합니다.
* **🔌 SNMP v2c 스위치 포트 · L2 물리 연결 매핑 (`snmp_l2.go`, `SnmpSwitchConfigModal`)**:
  - Pure-Go SNMPv2c + RAM-only 자격증명 볼트로 스위치 포트 및 VLAN을 매핑해 `TopologyMapView` L2 링크·테이블·보고서 컬럼에 통합 표시합니다.
* **⚡ 다중 단말 일괄 WoL 및 원격 제어 큐 (`batch_queue.go`, `BatchQueueDrawer`)**:
  - `Ctrl/Cmd+Click`·체크박스 다중 선택으로 일괄 WoL·Ping·원격 프로브를 큐에 등록하고 워커 수/지연 시간 조절 및 실패 항목 재시도를 지원합니다.
* **🔍 앱 전체 UI·그리드·테이블 통합 글자 배율 조절 (`85%~130%`, `TextScaleControl`)**:
  - 기존 장치 프로필 패널 전용 2단계(`100%/115%`) 버튼을 앱 전체 UI + 16×16 그리드 + 테이블 + 프로필 통합 **`85%~130%` (5% 단위, `100%` 초기화)** 컨트롤로 고도화하고 상단 메인 헤더 바·모바일 바·장치 프로필 패널 양방향 동기화 및 `Ctrl/Cmd + +/-/0` 단축키를 지원합니다.
* **📊 Excel 내보내기 티어 정교화 & Quick Connect 포트 빠른 연결 모달**:
  - **Free 티어**는 **`Grid_16x16` 엑셀 그리드(.xls)** 전용 생성, **Pro / Enterprise**는 **5시트 전체 보고서 엑셀 통합문서(.xls)** 생성으로 역할을 명확화했으며, 장치 상세 프로필의 **Listening Ports** 클릭 시 포트별 권장 프로토콜을 안내하는 `QuickConnectModal`을 추가했습니다.

---

### 4. 앱 그림 (UI 프리뷰 및 화면 구성)

```text
+---------------------------------------------------------------------------------------------------+
| [Grid IP Scanner2 v2.20.0] [Grid | Table | Topology | Diff]   [- | 100% | +]   [▶ 스캔] [VLAN]   |
| [CIDR 192.168.0.0/22:  전체(142) | .0(48) | .1(52) | .2(31) | .3(11)]                            |
+-----------------------------------------------------------------+---------------------------------+
| [ 16x16 그리드 / 고밀도 테이블 / 3계층 L2 토폴로지 ]            | [ 장치 프로필 | 이력 타임라인 ] |
| [001 GW] ──┬── [Core-SW Gi0/12 · VLAN10] ── [024] [031]        | IP: 192.168.0.24 [복사 📋]      |
|            ├── [보안 주의 그룹] ── [018 ⚠️]                     | 🔌 Switch: Core-SW · Gi0/12     |
| ☑ 3대 선택  [⚡ 일괄 WoL] [📡 일괄 Ping] [🔍 원격 프로브]       | 📜 Timeline: PORT_OPENED 443    |
+-----------------------------------------------------------------+---------------------------------+
| [📊 Free 16x16 Excel Grid / Pro 전체 보고서 (.xlsx)]  [🔌 SNMP L2]  [⚡ Batch Queue]  [📌 트레이] |
+---------------------------------------------------------------------------------------------------+
```

* **화면 1: 가변 CIDR 블록 바 & 4종 통합 워크스페이스**: 상단 **`[ - | 100% | + ]`** 글자 배율 컨트롤로 화면 밀도를 자유롭게 조절하며 `/20`–`/30` 대역의 블록별 그리드·고밀도 테이블·3계층 토폴로지(또는 데스크톱 독립 새 창)를 넘나들며 실시간 관제.
* **화면 2: 장치 상세 프로필 & 이력 타임라인 + Quick Connect**: 선택 단말의 패킷 텔레메트리(TTL/RTT/OS/Live ARP), L2 스위치 포트 연결 정보, `8종 시계열 이벤트 타임라인` 및 Listening Ports 클릭 빠른 연결을 한 패널에서 즉시 실행.
* **화면 3: SNMP L2 스위치 볼트 & 다중 단말 일괄 제어 큐 + 보고서 센터**: 스위치 MIB 탐색, 다중 단말 일괄 WoL/Ping 큐 진행률 모니터링 및 Free 16×16 Excel Grid(`.xlsx`) / Pro 다중 시트 전체 보고서 엑셀·A4 PDF 다운로드 지원.

---

### 5. 다운로드
필요하신 운영체제 및 에디션 환경에 맞춰 최신 `v2.20.0` 빌드를 다운로드하세요:

* 📦 **Windows 정식 인스톨러 (권장 / 2대 핵심 DLL 분리 설치)**: `Grid_IP_Scanner2[_Pro]_v2.20.0_Setup.exe`  
  *(Windows 제어판 정식 등록, 2개 핵심 네이티브 DLL(`grid_port_iocp.dll`, `grid_pcap_analyzer.dll`) 분리 배치로 백신 오탐 예방, 포그라운드 무클릭 자동 업그레이드, UAC 권한 승계, 24/7 서비스 & 트레이 지원)*
* 🚀 **Windows 무설치 포터블**: `Grid_IP_Scanner2[_Pro]_v2.20.0_Portable.exe` / `Grid_IP_Scanner2[_Pro]_v2.20.0_Portable.zip`  
  *(설치 과정 없이 USB/외장 드라이브에서 즉시 실행, `--tray` 조용한 트레이 시작 및 안전 콘솔 실행 지원)*
* 📱 **Android 스마트폰 설치 APK**: `Grid_IP_Scanner2[_Pro]_v2.20.0.apk`  
  *(안드로이드 스마트폰/태블릿 직접 설치용 고성능 패키지)*
* 🌐 **모바일 웹 & iOS PWA 패키지**: `Grid_IP_Scanner2[_Pro]_v2.20.0_Mobile_PWA.zip`
* 🔗 **GitHub 공식 릴리즈 다운로드**: [https://github.com/AhBiYout-all/grid-ip-scanner2/releases](https://github.com/AhBiYout-all/grid-ip-scanner2/releases)

> 🛡️ **백신 오탐지 안내**: 본 소프트웨어는 순수 네트워크 진단 도구입니다. 2대 핵심 네이티브 DLL이 설치 폴더에 투명하게 분리 설치되는 **정식 인스톨러(`Setup.exe`)** 사용 시 안티바이러스 머신러닝 오탐지를 효과적으로 방지할 수 있습니다.

---

### 6. 버전 정보
* **프로그램 명칭**: Grid IP Scanner2
* **현재 릴리즈 버전**: v2.20.0 (Semantic Versioning 2.0.0 — 2026-12-28 최신 반영)
* **최신 업데이트 일자**: 2026-12-28
* **핵심 엔진**: Go Parallel Engineering Core (`pure_go_engines`, `cidr_engine`, `timeline_store`, `topology_traceroute`, `l2_lldp_listener`, `snmp_l2`, `tray_engine`) + 2 Core C Native DLLs (`grid_port_iocp.dll`, `grid_pcap_analyzer.dll`) + React 19 & Tailwind CSS v4 (L2/L3 Hub Console, Live Traceroute Overlay, Detached Desktop Window & Unified Text Scaling)

---

### 7. 시스템 요구 사항
* **Windows PC**: Windows 7 / 8 / 10 / 11 (32bit & 64bit 지원, 서비스 제어·ARP·SNMP 스캔 시 관리자 권한 권장)
* **Android**: Android 7.0 (Nougat, API 24) 이상 (스마트폰 / 태블릿)
* **Web / PWA**: Chromium 기반 브라우저 (Chrome, Edge, Whale, Brave 등)

---

### 8. 제작자 및 공식 채널 안내
* **개발자 및 배포사**: AhBiYout (아비웃)
* **공식 티스토리 / 구글 블로그**: [https://ahbiyoutvibe.blogspot.com/](https://ahbiyoutvibe.blogspot.com/)
* **공식 GitHub 리포지토리**: [https://github.com/AhBiYout-all/grid-ip-scanner2](https://github.com/AhBiYout-all/grid-ip-scanner2)
* **공식 문의 및 지원**: [공식 GitHub 이슈](https://github.com/AhBiYout-all/grid-ip-scanner2/issues)

---

### 9. 전체 업데이트 (기능 개선 히스토리)
패치노트에 기록된 핵심 기능 개선 및 업데이트 전체 히스토리입니다:

* **v2.10.8 · 2026-12-14 (Deep Audit 18차 엄격 JSON/리다이렉트 방어·인스톨러 Zip-Slip 격리·Electron IPC/Android/프론트엔드 정합성 패치)**:
  - Go 코어/상용 HTTP `decodeStrictJSONBody`·`readStrictRawJSONObject` 공용 디코더, HTTP 프로브 리다이렉트 차단·엄격 IPv4 타깃 제한, 독립 인스톨러 Zip-Slip/임시파일/`System32` 고정, Electron IPC 발신 프레임 검증, Android 조기 EOF(`400`)/`[::1]`/IPv4/정규 별칭 JSON 저장, `new Uint8Array(data)` 뷰 범위 복사 및 CIDR 4옥텟 검증을 완료했습니다.
* **v2.10.7 · 2026-12-14 (Deep Audit 17차 Android UTF-8 바이트 프레이밍·SNMP 볼트/타임라인 삭제 가드·엄격 JSON/쿼리 검증 패치)**:
  - Android `MobileEngineServer` UTF-8 바이트 단위 본문 프레이밍·`400`/`413` 가드, `DELETE /api/snmp/vault?ip=` 검증, `decodeOptionalJSONBody` 기반 `/api/timeline/prune` 전체 삭제 방어, 단일 `Vary: Origin`, 엄격 `strconv.Atoi` 쿼리 검증 및 자율 트레이 스윕 단일 타임아웃 프로브 통합을 완료했습니다.
* **v2.10.6 · 2026-12-13 (Deep Audit 16차 Linux Go 빌드·트레이 세션 UTF-8/깊은 복사·Electron 종료 플러시 패치)**:
  - `l2_lldp_capture_linux.go` 중복 `minInt` 제거로 Linux Go `-race` 빌드/테스트를 복구하고, `/api/ui-session` 한글/다국어 검색어 룬 슬라이스 경계 패닉 방지·`cloneUiSessionSnapshot` 깊은 복사 및 Electron `before-quit` 트레이 세션 플러시를 보강했습니다.
* **v2.10.5 · 2026-12-13 (Deep Audit 15차 트레이 세션 보존 · 고선명 벡터 SVG 토폴로지 패치)**:
  - 트레이 최소화·창 복원 시 `localStorage` + Go `/api/ui-session` 브리지(58 KiB Beacon 컴팩션)로 스캔 결과·검색어·필터·서브넷 세션을 완전 보존하고, 토폴로지 맵을 순수 SVG 벡터 카메라·픽셀 스냅·`geometricPrecision`·한국어 ClearType 폰트 폴백으로 개선했습니다.
* **v2.10.4 · 2026-12-12 (Deep Audit 14차 로컬 오리진 보호 · SNMPv3/볼트 · 토폴로지 & 트레이 API 패치)**:
  - Go/상용/Android 로컬 HTTP 서버 와일드카드 CORS 제거 및 오리진/교차 사이트 차단 가드(`withLocalOriginGuard`), 트레이 JSON 오류 일관화, SNMPv3 응답 ID 상관검증·볼트 프로토콜(`authProto`/`privProto`) 보존·스위치 IP 정규화, 토폴로지 포트 우선순위·한국어 라벨 교정 및 회귀 테스트를 완료했습니다.
* **v2.10.3 · 2026-12-12 (글로벌 스위치 제조사·다중 프로토콜 통합 & Deep Audit 13차 안정화 패치)**:
  - LLDP-MED·EDP·FDP·무드라이버 MNDP(UDP 5678), 25+ 벤더 `sysObjectID`, ENTITY-MIB 스택/시리얼, IEEE 802.3ad LAG, Cisco Per-VLAN FDB, 다중 홉 업링크 계층(`uplinkChain`) 통합 및 MNDP CIDR·CDP/MNDP 파서·Per-VLAN 타임아웃·CSV 수식/파일명 보안 수정을 완료했습니다.
* **v2.10.2 · 2026-12-11 (스위칭 허브·내 접속 포트 탐지 & Deep Audit 12차 안정화 패치)**:
  - Free 패시브 LLDP/CDP 내 PC 접속 포트 탐지(`/api/l2-neighbors/probe`)·Pro SNMP FDB 내 포트 역추적 및 비관리형(더미) 허브 추론을 통합하고, Npcap/Linux AF_PACKET 캡처 안전성·L2 프로브 캐시 정합성·SNMPv3 볼트 등급 보존 및 상용 엔드포인트 라이선스 검사를 완료했습니다.
* **v2.10.1 · 2026-12-10 (Deep Audit 11차 SNMPv3 다운그레이드 방어 · 허브 UI · 의존성 보안 패치)**:
  - SNMPv3 USM 인증/암호화 다운그레이드 차단 및 UDP 수신 상한, Traceroute 후미 타임아웃 정리·Hop Probe 타임아웃 바운딩, 허브 단일 재조회 병합·이탈 단말 잔류 포트 정리(`+N` 초과 표시) 및 주요 런타임 패키지 보안 업데이트를 완료했습니다.
* **v2.10.0 · 2026-12-09 (L2/L3 허브·스위치·라우터 장비 내 접속 정보 수집 및 전용 콘솔 릴리즈)**:
  - Pure-Go SNMP v1/v2c/v3 USM 엔진(`snmp_protocol.go`)과 `IF-MIB`·`POWER-ETHERNET-MIB`·`BRIDGE`/`Q-BRIDGE`·`IP-MIB`·`IP-FORWARD-MIB`/`RFC1213`·`LLDP-MIB`/`CISCO-CDP-MIB` 수집(`snmp_l2.go`), 전용 5탭 허브 포트/연결 패널(`HubDevicePanel`) 및 토폴로지 허브 인스펙터(`TopologyHubSummarySection`)를 구축했습니다.
* **v2.9.0 · 2026-12-09 (토폴로지 맵 종합 고도화 — 실제 L3 경로 추적 · 영구 배치 저장 · 캔버스 다중 선택 & 일괄 제어 릴리즈)**:
  - Go 크로스플랫폼 L3 Traceroute(`/api/topology-traceroute`) + 실시간 경유 홉 RTT 재진단(`/api/topology-hop-probe`) 오버레이 및 인스펙터 진단 UI를 무료 탑재하고, 스코프별 노드 드래그 배치·접기 상태 영구 저장(`배치 저장`/`위치 초기화`)·`Shift+Drag` 마키 선택·하단 플로팅 일괄 제어 바(IP 복사 무료, 일괄 WoL/Ping/원격 프로브 Pro) 및 데스크톱 독립 창 양방향 동기화를 완성했습니다.
* **v2.8.1 · 2026-12-05 (Deep Audit 10차 데스크톱 샌드박스·세션 격리·동시성 안정화 패치)**:
  - Electron 셸리스 OS 유틸리티(`execFile` + `System32`), 엄격한 `ssh://` URL 허용 목록, 독립 창 `sessionId` 격리·결과 컴팩션, 일괄 제어 큐 동시성·취소/재시도 무결성, SNMP 호스트 IPv4/포트 검증 및 원격 제어 `501` 폴백 분리를 완료했습니다.
* **v2.8.0 · 2026-12-04 (데스크톱 전용 독립 토폴로지 새 창 · 양방향 실시간 동기화 · Deep Audit 9차 릴리즈)**:
  - Electron & 로컬 Go 데스크톱 호스트 전용 **독립 토폴로지 새 창(`?window=topology`)**, 메인 창 자동 그리드 복귀, `syncId` 중복 게이트·로컬 선택 보호·포트 자동 탐지(`probeEngineInfo`) 및 Windows `EnumWindows` 접미사 점수 포커스 복원 탑재.
* **v2.7.1 · 2026-12-04 (다단계 L2/L3 토폴로지 · 외장 드라이브 콘솔 · Deep Audit 8차 안정화 릴리즈)**:
  - 다단계 계층·경로(L2/L3) 토폴로지 자동 연결(게이트웨이 ➔ L2 스위치/L3 라우터 ➔ 하이퍼바이저 ➔ VM/단말), Reingold-Tilford 서브트리 배치·자동 축약 및 슬림 1행 툴바 + 우측 컨텍스트 인스펙터 적용.
  - USB/외장 드라이브 포터블 실행 시 Win32 `CreateProcessW` + OS `System32` 고정 작업 디렉터리 기반 콘솔 핑/경로 추적/SSH 무오류 실행 및 업데이터·원격 제어·CI 에디션 파일명·12타깃 SSOT(`--check`) 정합성 강화.
* **v2.7.0 · 2026-11-25~27 (네트워크 엔지니어링 확장 · 통합 글자 배율 · Excel 티어 분리 릴리즈)**:
  - 가변 CIDR(`/20`–`/30`, 최대 4,094 호스트) 확장 스캔 엔진(`cidr_engine.go`), `/24` 블록 전환 바(`CidrBlockBar`) 및 고밀도 테이블 뷰(`DeviceTableView`) 탑재.
  - 단말별 접속·포트 변동 시계열 타임라인 DB(`timeline_store.go`, `DeviceTimelineTab`, 8종 이벤트) 및 Pure-Go SNMPv2c 스위치 포트/L2 물리 연결 매핑(`snmp_l2.go`, RAM 전용 볼트) 구현.
  - 다중 단말 일괄 WoL·Ping·원격 프로브 비동기 큐(`batch_queue.go`, `BatchQueueDrawer`) 및 Listening Ports 빠른 연결 모달(`QuickConnectModal`) 탑재.
  - **85%~130%(5% 단위) 앱 전체 UI · 그리드 · 테이블 통합 글자 배율 조절 및 `Ctrl/Cmd + +/-/0` 단축키** 적용(`TextScaleControl`), **Free 16×16 엑셀 그리드(.xls) / Pro 5시트 전체 보고서 엑셀 통합문서(.xls)** 분리 완료.
* **v2.6.0 · 2026-11-20~23 (패킷 텔레메트리 · 3계층 토폴로지 · 다중 서브넷/VLAN · 릴리즈 자동화)**:
  - `grid_pcap_analyzer.dll`(`v2.6.2`) 및 Go `/api/packet-inspect` 프로파일러 탑재로 TTL·홉 수·TCP RTT 지터·OS 추정·Live ARP 정합성 측정.
  - 3계층 인터랙티브 토폴로지 맵(`TopologyMapView.tsx`) 및 다중 서브넷/VLAN 통합 대시보드(`MultiSubnetBar`, `MultiSubnetModal`, Batch Sweep) 구축.
  - GitHub Releases 최신 3개 바이너리 유지 정리, Win32 트레이 창 복원 정밀화 및 Deep Audit 4차 C DLL/Go 트레이 API 결함 수정.
* **v2.5.0 · 2026-11-13~18 (자율 트레이 · OUI 시맨틱 · 12-DLL · Proxy-ARP 릴리즈)**:
  - Go 자율 트레이 엔진(`tray_engine.go`), 동적 4색 ARGB `HICON` 배지, Windows SCM 서비스(`--service`), 창 없는 부팅(`--tray`), 쿨다운·DND 알림 구현.
  - OUI + 포트/mDNS/UPnP 복합 점수 시맨틱 기기 분류 및 IEEE LAA 사설 랜덤 MAC 역추적 엔진(`ouiClassifier.ts`) 탑재.
  - 순수 창작 8번째 네이티브 엔진 `grid_topology_guard.dll`(`v2.6.1`), `Probe_SweepCidrAsyncBatch` / `PortScan_IocpMultiHostSweep`, `GVAULT11` PBKDF2-HMAC-SHA256 스택 고속 경로, 학교·기업망 Proxy-ARP 비알림 분리 적용.
* **v2.4.0 ~ v2.4.47 (2026-10-25 ~ 11-11)**:
  - UPnP/SSDP XML 실제 제조사 판별, MSYS2 GCC 16.1.0 정적 링크 DLL 분리 설치, 정기 자동 스캔 스케줄러, A4 PDF 보안감사 리포트, 4색 스냅샷 Diff 1:1 대조 스튜디오, 원클릭 IP 복사, Android APK 안정화.

---

### 10. 추천 태그
Grid IP Scanner2, IP 스캐너, 네트워크 스캐너, 가변 CIDR, SNMP L2 매핑, 타임라인 DB, 일괄 WoL, 글자 확대 축소, 테이블 뷰, 토폴로지 맵, 패킷 분석, 다중 서브넷, VLAN 대시보드, 엑셀 그리드, 시스템 트레이 감시, Proxy-ARP, 네이티브 DLL, A4 보안감사 PDF, AhBiYout
