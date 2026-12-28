# Grid IP Scanner2 — Software License & Usage Agreement
# (소프트웨어 이용 약관 및 이중 라이선스 안내)

Copyright © 2025-2026 AhBiYout. All rights reserved.

------------------------------------------------------------------------
[ 한국어 | Korean ]
------------------------------------------------------------------------

본 문서는 Grid IP Scanner2(이하 "본 소프트웨어")의 설치, 사용, 배포 및
라이선스 준수에 관한 공식 약관입니다. 설치 또는 실행 시 아래 약관에
동의한 것으로 간주됩니다.

1. 이중 라이선스 정책 (Dual Licensing Policy)
본 소프트웨어는 이용 목적에 따라 두 가지 라이선스 체계를 제공합니다.

• 커뮤니티 에디션 (무료 이용) — GNU GPL v3.0
  - 적용 범위: 오픈소스 커뮤니티 에디션 범위로 한정되며, 공식
    Pro/Enterprise 상용 바이너리·유료 키 및 독자 상용 모듈 권한은
    포함되지 않습니다.
  - 개인, 기업, 교육·연구 및 오픈소스 목적의 사용자는 무료로 자유롭게
    설치 및 사용할 수 있습니다.
  - 원본 또는 수정·파생 저작물을 외부에 배포하는 경우, 모든 저작권
    고지를 유지하고 전체 대응 소스코드를 GNU GPL v3.0으로 공개·제공
    해야 합니다. (소스코드 비공개 배포·리브랜딩·상용 기능 이용을
    원하는 경우 아래 상용 라이선스를 선택해야 합니다.)
  - 상표권 유보: 수정본·포크 재배포 시 저작권자(AhBiYout)의 허가 없이
    'Grid IP Scanner2' 명칭과 공식 로고·아이콘을 사용할 수 없습니다.

• 상용 에디션 (Pro / Enterprise / OEM) — 비독점·비공개 상용 라이선스
  - [최종 사용자용 상용 키 (Pro / Enterprise)]: 정식 발급된 라이선스
    키는 공식 바이너리의 직접·내부 업무 사용에 한정한 비독점·양도 불가·
    서브라이선스 금지 사용권만 부여합니다. 일반 라이선스 키만으로는
    리브랜딩, 수정, 재포장 또는 상용 재배포가 허용되지 않습니다.
  - [OEM / 화이트라벨 / 상용 재배포 계약]: 소스코드 비공개 배포,
    자사 브랜드 리브랜딩(White-labeling), 유료 패키지 납품 또는 서비스
    통합은 저작권자(AhBiYout)와 별도 서면 상용 계약을 체결해야 하며,
    서면 합의가 없는 한 비독점·바이너리 전용 배포를 원칙으로 합니다.

2. 라이선스 키 보호 및 금지 사항
• 정품 유료 키는 Ed25519 비대칭 서명 및 실행 매체/하드웨어 지문
  바인딩을 통해 무결성을 검증합니다.
• 라이선스 키의 무단 공유·유출·재판매 및 인증 모듈에 대한 역공학,
  패칭, 우회 행위는 금지되며 위반 시 라이선스가 즉시 해지됩니다.

3. 평가 및 상용 키 발급 정책 (Evaluation & Commercial Keys)
• Pro / Enterprise 에디션의 평가 및 정식 활성화에는 저작권자가 발급한
  유효한 Ed25519 서명 라이선스 키(GSCAN.*)가 필요하며, 하드코딩된
  무서명 체험 키는 지원하지 않습니다.
• 라이선스 만료 또는 해제 시 기존 스캔 데이터를 유지한 채 자동으로
  무료 커뮤니티 에디션으로 전환됩니다.

4. 서드파티 오픈소스 및 OUI 데이터베이스 고지
• 본 소프트웨어에 포함된 프론트엔드·백엔드 구성요소(React, TypeScript,
  Tailwind CSS, Lucide Icons, Vite, Go Runtime, Express 등)는 MIT 등
  허용형 오픈소스 라이선스를 준수합니다.
• 하드웨어 제조사 OUI 및 제품 핑거프린트 데이터베이스는 IEEE 공식
  레지스트리(MA-L, MA-M, MA-S, IAB, CID), IANA Private Enterprise
  Numbers(CC0 1.0 퍼블릭 도메인), Ringmast4r OUI-Master-Database(MIT)
  및 Rapid7 Recog 호환 배너 규격(BSD 2-Clause) 등 상업용 허용 기준
  소스를 기반으로 구성되었습니다.

5. 보증의 부인 및 책임 제한 (AS IS)
본 소프트웨어는 명시적 또는 묵시적 보증 없이 "있는 그대로(AS IS)"
제공됩니다. 저작권자는 본 소프트웨어의 사용, 네트워크 스캔 또는 원격
제어(WoL 등)로 인해 발생하는 데이터 손실, 네트워크 장애 및 기타
직·간접적 손해에 대해 법적 책임을 지지 않습니다.


------------------------------------------------------------------------
[ English ]
------------------------------------------------------------------------

This agreement governs the installation, use, and distribution of
Grid IP Scanner2 (the "Software"). By installing or using the Software,
you agree to the terms below.

1. Dual Licensing Policy
The Software is offered under two distinct licensing options depending
on your use case:

• Community Edition (Free) — GNU GPL v3.0
  - Scope: Applies strictly to the open-source Community Edition
    codebase and does not grant rights to official Pro/Enterprise
    binaries, paid keys, or proprietary commercial modules.
  - Individuals, businesses, academic, and open-source users may install
    and use the Community Edition free of charge.
  - Whenever distributing unmodified binaries or modified/derivative
    works externally, you must preserve notices and provide the complete
    corresponding source code under GNU GPL v3.0. (To deploy
    closed-source builds, rebrand, or use commercial features, select
    the Commercial Edition track below.)
  - Trademark Reservation: Modified or forked distributions must not
    use the "Grid IP Scanner2" name, official logos, or icons without
    written permission from AhBiYout.

• Commercial Edition (Pro / Enterprise / OEM) — Non-Exclusive
  Proprietary License
  - [End-User Commercial Keys (Pro / Enterprise)]: A valid license key
    grants a non-exclusive, non-transferable, non-sublicensable right
    solely for end-user/internal binary operation. A standard key does
    NOT permit white-labeling, modification, repackaging, or resale.
  - [OEM / White-Label / Commercial Redistribution]: Closed-source
    redistribution, rebranding, commercial bundling, or service
    integration requires a separate written Commercial License Agreement
    with AhBiYout and is non-exclusive and binary-only unless expressly
    agreed in writing.

2. License Key Integrity & Restrictions
• Commercial license keys are cryptographically verified using Ed25519
  signatures and hardware/media binding.
• Sharing, leaking, reselling license keys, or reverse-engineering,
  patching, or bypassing the license verification module is strictly
  prohibited and results in immediate revocation.

3. Evaluation & Commercial Key Policy
• Evaluating or activating Pro / Enterprise features requires a valid
  Ed25519-signed license key (GSCAN.*) issued by the copyright holder.
  No hardcoded or unsigned trial keys are included or accepted.
• Upon expiration or deactivation, the Software reverts cleanly to the
  Free Community Edition without losing local scan data.

4. Third-Party Components & OUI Database Notice
• Underlying libraries and runtimes (React, TypeScript, Tailwind CSS,
  Lucide Icons, Vite, Go Runtime, Express, etc.) are used in compliance
  with their permissive licenses (such as MIT).
• Hardware vendor OUI and device fingerprint intelligence is compiled
  strictly from commercially permissive/public sources including the
  official IEEE Registration Authority registries (MA-L, MA-M, MA-S,
  IAB, CID), IANA Private Enterprise Numbers (CC0 1.0 Public Domain),
  Ringmast4r OUI-Master-Database (MIT), and Rapid7 Recog-compatible
  banner signatures (BSD 2-Clause).

5. Disclaimer of Warranty & Limitation of Liability
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
OR IMPLIED. IN NO EVENT SHALL THE COPYRIGHT HOLDER (AhBiYout) BE LIABLE
FOR ANY DAMAGES, DATA LOSS, OR NETWORK DISRUPTIONS ARISING FROM THE USE
OF THIS SOFTWARE.

------------------------------------------------------------------------
Contact & Repository:
• Author / Copyright Holder: AhBiYout
• GitHub: https://github.com/AhBiYout-all/grid-ip-scanner2
• Blog:   https://ahbiyoutvibe.blogspot.com/
------------------------------------------------------------------------
