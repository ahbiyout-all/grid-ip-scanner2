# Grid IP Scanner2 — Software License & Intellectual Property Agreement

> **Dual-Licensed Software:** Available under the **GNU General Public License v3.0 (GPL v3.0)** for the open-source Community Edition, or under a **Non-Exclusive Proprietary Commercial License** for commercial editions, closed-source deployment, and authorized OEM/white-labeling.  
> *(이중 라이선스 소프트웨어: 오픈소스 커뮤니티 에디션 범위에는 **GNU GPL v3.0**이 적용되며, 상용 에디션·소스코드 비공개 배포·공인 OEM/리브랜딩에는 **비독점·비공개 상용 라이선스**가 적용됩니다.)*

---

## English

### 1. Dual Licensing Model

This software and its accompanying documentation (the **"Software"**), authored by **AhBiYout**, are offered under two separate licensing tracks depending on your intended use:

#### Option A — Community Edition (`GNU GPL v3.0`)
* **Scope**: Applies strictly to the **open-source Community Edition** codebase. It does **not** grant rights to official Pro/Enterprise commercial binaries, commercial license keys, or proprietary commercial assets.
* **Intended For**: Individuals, businesses, researchers, and open-source contributors using, inspecting, or modifying the Community Edition under copyleft terms.
* **Key Terms**:
  * You may freely use, inspect, and modify the Community Edition source code.
  * Whenever you distribute **either unmodified binaries or modified/derivative works** externally, you must preserve all copyright notices and provide the **complete corresponding source code** under the same **GNU GPL v3.0** license.
  * **Dual-License Choice**: GNU GPL v3.0 does not permit closed-source distribution; if you wish to deploy closed-source builds, white-label/rebrand, or use Pro/Enterprise commercial features, you must obtain a license under **Option B** instead of Option A.
  * **Trademark Reservation**: GNU GPL v3.0 does **not** grant any trademark or brand rights. Any modified or forked redistribution must remove or replace the **"Grid IP Scanner2"** product name, official logos, icons, and **"AhBiYout"** marks unless expressly permitted in writing.

#### Option B — Proprietary Commercial License (`Pro / Enterprise / OEM`)
* **Intended For**: Any individual, business, or organization seeking to unlock Pro/Enterprise commercial capabilities, or to package, white-label/rebrand, embed, or commercially redistribute the Software without GNU GPL v3.0 source-disclosure obligations.
* **Two Distinct Grant Scopes (Strictly Separated)**:
  1. **End-User Commercial Key (`Pro / Enterprise Edition`)**: Granted via a valid cryptographic license key purchased from **AhBiYout**. Confers a **non-exclusive, non-transferable, non-sublicensable** right strictly for internal/end-user execution of the official binary. **A Pro/Enterprise license key does NOT authorize modification, white-labeling, repackaging, or commercial redistribution.**
  2. **OEM / White-Label / Commercial Redistribution License**: Any closed-source redistribution, white-labeling/rebranding, commercial bundling, or service integration requires a **separate written Commercial License Agreement** executed with **AhBiYout**. Unless expressly stated in that written agreement, all rights granted are **non-exclusive, non-transferable, non-sublicensable**, and limited to compiled binary distribution without source-code delivery or derivative resale rights.

### 2. Contributor License Terms (Dual-License Preservation)

By submitting any pull request, patch, issue fix, or code contribution to this repository, you confirm that you have the legal right to submit it and grant **AhBiYout** a perpetual, worldwide, non-exclusive, royalty-free, irrevocable license to use, reproduce, modify, distribute, and **relicense your contribution under both GNU GPL v3.0 and Proprietary Commercial Licenses**.

### 3. Third-Party Components & OUI Data Attribution

* **Permissive Frameworks & Runtimes**: Core dependencies—including `React`, `TypeScript`, `Tailwind CSS`, `Lucide Icons`, `Vite`, `jsPDF`, `html2canvas`, `Go Runtime`, and `Express`—are distributed under permissive open-source licenses (such as **MIT** and **BSD-3-Clause**), in full compliance with their respective copyright and attribution notices.
* **Hardware Vendor OUI Database**: Built-in MAC-to-vendor lookup data (90,168+ entries supporting 24-bit MA-L, 28-bit MA-M, and 36-bit MA-S masks) is compiled and sanitized from the official IEEE OUI Registry, the Wireshark Automated Manuf Database, and the Ringmast4r OUI-Master-Database (MIT), respecting upstream attribution and synchronization policies.

### 4. Prohibited Conduct & License Enforcement

Without a separate written Commercial License Agreement from **AhBiYout**, you may not:
* Distribute modified or proprietary-packaged versions of the Software while omitting the source-code disclosures required by GNU GPL v3.0.
* Use the **"Grid IP Scanner2"** name, official logos, or **"AhBiYout"** branding on modified third-party forks or unofficial redistributions.
* Rebrand, repackage, resell, or sublicense the Software on the sole basis of a standard Pro/Enterprise end-user license key.
* Bypass, reverse-engineer, patch, share, or fabricate cryptographic license verification keys (`Ed25519` / hardware-bound licenses).

### 5. Disclaimer of Warranty & Limitation of Liability

THE SOFTWARE IS PROVIDED **"AS IS"**, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND NONINFRINGEMENT. IN NO EVENT SHALL THE COPYRIGHT HOLDER (**AhBiYout**) BE LIABLE FOR ANY CLAIM, DAMAGES, DATA LOSS, OR NETWORK DISRUPTION ARISING FROM THE USE OF THIS SOFTWARE.

---

## 한국어 (Korean)

### 1. 이중 라이선스 모델 (Dual Licensing Model)

**AhBiYout**이 개발한 **Grid IP Scanner2** 및 관련 문서(이하 **"본 소프트웨어"**)는 이용 및 배포 목적에 따라 아래 두 가지 라이선스 중 하나를 선택하여 적용받습니다.

#### [선택 A] 커뮤니티 에디션 (`GNU GPL v3.0`)
* **적용 범위**: **오픈소스 커뮤니티 에디션** 코드 범위에 한정하여 적용되며, 공식 Pro/Enterprise 상용 바이너리·유료 라이선스 키 또는 독자 상용 모듈에 대한 권한은 포함되지 않습니다.
* **적용 대상**: 개인, 기업, 학술 연구, 오픈소스 기여 등 카피레프트 조건 하에 커뮤니티 에디션을 이용·검토·수정하고자 하는 모든 이용자.
* **주요 조건**:
  * 커뮤니티 에디션 소스코드를 자유롭게 실행, 열람 및 수정할 수 있습니다.
  * **원본 또는 수정·파생 저작물을 외부에 배포할 경우**, 모든 저작권 고지를 유지하고 **전체 대응 소스코드를 동일한 GNU GPL v3.0 조건으로 공개·제공**해야 합니다 (Copyleft 의무).
  * **라이선스 선택 안내**: 소스코드 비공개 배포, 자사 브랜드 리브랜딩 또는 Pro/Enterprise 상용 기능을 이용하려는 경우에는 선택 A 대신 **[선택 B] 상용 라이선스**를 취득해야 합니다.
  * **상표·브랜드 권리 유보**: GNU GPL v3.0은 상표권이나 브랜드 사용권을 부여하지 않습니다. 소스코드를 수정·포크하여 외부에 재배포할 때는 저작권자(**AhBiYout**)의 사전 서면 허가 없이 **"Grid IP Scanner2"** 명칭, 공식 로고·아이콘 및 저작권자 표지를 그대로 사용할 수 없으며 반드시 명칭과 아이콘을 변경해야 합니다.

#### [선택 B] 비독점·비공개 상용 라이선스 (`Proprietary Commercial License`)
* **적용 대상**: Pro / Enterprise 유료 에디션을 이용하거나, GNU GPL v3.0의 소스코드 공개 의무 없이 자사 브랜드로 리브랜딩(White-labeling)·패키징하여 상용 솔루션으로 납품·재배포하고자 하는 **개인·기업·기관 등 모든 이용자**.
* **권한 구분 (최종 사용자 키 vs. OEM·재배포 계약 엄격 분리)**:
  1. **최종 사용자용 상용 키 (`Pro / Enterprise Edition`)**: 저작권자(**AhBiYout**)로부터 정식 발급된 암호화 라이선스 키로 취득하며, 공식 바이너리의 내부 업무·직접 실행에 한정한 **비독점(Non-exclusive)·양도 불가·서브라이선스 금지** 사용권을 부여합니다. **일반 Pro/Enterprise 라이선스 키 구매만으로는 리브랜딩, 수정, 상용 패키징 및 제3자 재배포 권한이 부여되지 않습니다.**
  2. **OEM · 화이트라벨 · 상용 재배포 계약**: 소스코드 비공개 배포, 자사 브랜드 리브랜딩, 상용 제품 번들링 또는 상업적 재배포·서비스 통합에는 **AhBiYout과의 별도 서면 상용 라이선스 계약**이 필수입니다. 서면 계약에 명시적으로 달리 정하지 않는 한 모든 부여 권한은 **비독점·양도 불가·서브라이선스 금지**이며, 컴파일된 바이너리 형태 배포에 한정됩니다(소스코드 제공 및 재판매용 개작 권리 불포함).

### 2. 외부 코드 기여 약관 (Contributor License Agreement, CLA)

본 저장소에 Pull Request, 패치 또는 소스 코드를 제출하는 기여자는 본인이 해당 코드를 제출할 적법한 권한을 보유하고 있음을 확인하며, 저작권자(**AhBiYout**)에게 해당 기여분을 **GNU GPL v3.0 및 비독점·비공개 상용 라이선스 양쪽 모두에 적용·수정·재라이선스 및 배포**할 수 있는 영구적·전 세계적·무상·취소 불가능한 권리를 부여하는 데 동의합니다.

### 3. 서드파티 오픈소스 및 OUI 데이터 귀속 (Attribution)

* **프레임워크 및 런타임**: 본 소프트웨어의 프론트엔드·백엔드 구성 요소(`React`, `TypeScript`, `Tailwind CSS`, `Lucide Icons`, `Vite`, `jsPDF`, `html2canvas`, `Go Runtime`, `Express`)는 **MIT**, **BSD-3-Clause** 등 허용형 오픈소스 라이선스 표준과 저작권 고지 요건을 준수합니다.
* **하드웨어 제조사 OUI 데이터베이스**: 내장된 MAC 제조사 식별 데이터(24비트 MA-L, 28비트 MA-M, 36비트 MA-S 포함 90,168건 이상)는 IEEE 공식 레지스트리, Wireshark Automated Manuf Database 및 Ringmast4r OUI-Master-Database(MIT)를 정제·가공한 것으로, 각 출처의 저작권 고지 및 라이선스 정책을 준수합니다.

### 4. 금지 행위 및 권리 보호

저작권자(**AhBiYout**)와의 별도 서면 상용 라이선스 계약 없이 다음 행위를 하는 것은 금지됩니다.
* GNU GPL v3.0의 소스코드 공개 의무를 이행하지 않은 채 본 프로그램의 코어 로직, UI, 에셋을 변형·패키징하여 유료 판매하거나 재배포하는 행위.
* 수정본 또는 비공식 포크(Fork) 배포물에 저작권자의 허가 없이 **"Grid IP Scanner2"** 명칭·공식 아이콘·로고를 사용하여 공식 제품처럼 사칭·배포하는 행위.
* 일반 Pro/Enterprise 최종 사용자용 라이선스 키만을 근거로 리브랜딩, 재포장, 유료 재판매 또는 서브라이선스를 부여하는 행위.
* 라이선스 키 검증 체계(`Ed25519` 서명 및 하드웨어 바인딩)를 우회·변조·역공학하거나, 발급된 라이선스 키를 무단 공유·유출하는 행위.

### 5. 보증의 부인 및 책임 제한

본 소프트웨어는 상품성이나 특정 목적 적합성에 대한 보증을 포함하여 어떠한 명시적·묵시적 보증도 없이 **"있는 그대로(AS IS)"** 제공됩니다. 저작권자는 본 소프트웨어의 사용, 네트워크 스캔, 원격 제어 등으로 인해 발생하는 데이터 손실, 시스템 장애 또는 직·간접적 손해에 대해 책임을 지지 않습니다.

---

### Licensing & Contact (문의처)
* **Copyright Holder / Author**: AhBiYout
* **GitHub**: [github.com/AhBiYout-all/grid-ip-scanner2](https://github.com/AhBiYout-all/grid-ip-scanner2)
* **Official Blog**: [ahbiyoutvibe.blogspot.com](https://ahbiyoutvibe.blogspot.com/)

*Copyright © 2025-2026 AhBiYout. All rights reserved.*
