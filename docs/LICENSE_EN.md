# Grid IP Scanner2 Software License Agreement (English)

> **Dual-Licensed Software:** Provided under the **GNU GPL v3.0** for the open-source Community Edition, or under a **Non-Exclusive Proprietary Commercial License** for commercial editions, closed-source deployment, and authorized OEM/white-labeling.  
> *(This document is the English counterpart to [the Korean License Agreement (`LICENSE_KR.md`)](LICENSE_KR.md).)*

---

Copyright © 2025-2026 **AhBiYout**. All rights reserved.

This software and its accompanying documentation (the **"Software"**) are distributed under a **Dual License** structure comprising the **Free Community Edition (GNU GPL v3.0)** and the **Non-Exclusive Proprietary Commercial Edition (Pro / Enterprise / OEM)**.

## 1. Product Tiers & Grant of Rights

### 1.1. Free Community Edition (`GNU GPL v3.0`)
- **Scope**: Applies strictly to the **open-source Community Edition** codebase. It does **not** grant rights to official Pro/Enterprise commercial binaries, commercial license keys, or proprietary commercial modules.
- **Eligible Users**: All users, including individuals, businesses, academic researchers, and public institutions.
- **Included Features**:
  - High-speed ICMP Ping scanning across local C-Class (`/24`) and variable CIDR ranges up to `/23` (510 hosts)
  - 16×16 visual grid (heatmap) and table views, plus built-in OUI vendor lookup (90,168+ entries)
  - Switching between up to 2 subnet/VLAN profiles, basic single-subnet topology map, and single-host packet telemetry
  - Device connection & state timeline (24 hours / up to 50 events)
  - Single-sheet `Grid_16x16` Excel (`.xlsx`) and standard-scope PDF, CSV, JSON, and Markdown exports
- **Distribution Conditions & Trademark Reservation**:
  - Whenever you distribute **either unmodified binaries or modified/derivative works** externally, you must preserve all copyright notices and provide the **complete corresponding source code** under **GNU GPL v3.0**.
  - If you wish to deploy closed-source builds, rebrand/white-label, or access Pro/Enterprise commercial capabilities without GPL obligations, you must obtain a **Commercial Edition license (Section 1.2)**.
  - GNU GPL v3.0 grants no trademark rights. Modified or forked redistributions must remove or replace the **"Grid IP Scanner2"** name, official logos, icons, and **"AhBiYout"** brand marks unless expressly authorized in writing.

### 1.2. Commercial Edition (`Non-Exclusive Proprietary Commercial License`)
- **Eligible Users**: Any individual, business, or organization requiring deep auditing, automated monitoring, larger subnet sweeps, or closed-source deployment.
- **Expanded Capabilities**:
  - Deep port auditing, 24/7 Intruder Watch, and Wake-on-LAN (WoL) remote boot
  - 4-state Snapshot Diff analysis, automated scan scheduler, security audit & Diff PDF reports with white-label logo branding, and full multi-sheet Excel workbooks (`.xlsx`)
  - Topology security correlation and Continuous ARP Spoof Guard
  - Expanded variable CIDR support (Pro `/22` · Enterprise `/20`–`/21`) and extended device timeline retention (Pro 30 days · Enterprise unlimited)
  - SNMP L2 switch mapping (Pro up to 2 switches · Enterprise unlimited), batch operation queue (Pro up to 16 targets · Enterprise unlimited), and sequential multi-subnet batch sweeps (Pro up to 5 subnets · Enterprise unlimited)
- **Licensing Options (End-User Keys vs. OEM / Redistribution Agreements)**:
  - **Annual Pass (1-Year Subscription)**: Grants full access to the licensed edition's capabilities and version updates for 365 days from activation.
  - **Lifetime Perpetual License**: A one-time purchase granting perpetual usage rights with no expiration date (including supported minor and major updates).
  - **Scope Limit of End-User Keys**: A Pro / Enterprise license key grants a **non-exclusive, non-transferable, non-sublicensable** right solely for direct end-user or internal execution of the official binary. **Purchasing an end-user license key does NOT grant rights to modify, white-label, repackage, or commercially redistribute the Software.**
- **OEM, White-Labeling & Commercial Redistribution**: Any individual, business, or organization wishing to embed, bundle, white-label/rebrand, or commercially redistribute the Software without GPL obligations must execute a **separate written Commercial License Agreement** with **AhBiYout**. Unless expressly specified in that written agreement, all granted rights are **non-exclusive, non-transferable, non-sublicensable**, and limited to compiled binary distribution (excluding source-code delivery or modification for resale).

---

## 2. License Key Integrity & Restrictions

1. **Issuance & Verification**: Paid license keys are issued to the designated user email or organization name and verified offline or via hybrid lease using **Ed25519 asymmetric signatures** paired with hardware/media fingerprint binding (`license.sealed.json`).
2. **No Unauthorized Sharing**: Sharing, transferring, reselling, or publicly posting issued license keys is strictly prohibited.
3. **Anti-Tampering & Anti-Circumvention**: Reverse engineering, decompiling, patching the activation module, or creating and distributing key generators (keygens) to bypass license enforcement is prohibited.
4. **Enforcement**: Any violation of these terms results in immediate revocation of the license key and may incur civil or criminal liability under applicable law.

---

## 3. Evaluation & Commercial Key Policy

- Evaluating or activating Pro / Enterprise features requires a valid **Ed25519-signed license key (`GSCAN.*`)** issued by the copyright holder. No hardcoded or unsigned trial keys are included or accepted.
- Upon expiration or deactivation, the application cleanly reverts to the Free Community Edition while preserving all existing scan data and local preferences.

---

## 4. Redistribution, Commercial Resale & Contributions

1. **Unmodified Official Binaries**: Free redistribution of unmodified official installers (`.exe`) and portable archives (`.zip`) for non-commercial or community reference purposes is permitted, provided GNU GPL v3.0 copyright and source-availability notices remain intact.
2. **Unauthorized Commercial Resale, Rebranding & Trademark Misuse**: Reselling the Software (Free or Commercial editions), bundling it into paid offerings, white-labeling/repackaging it on the sole basis of a standard Pro/Enterprise key, or using the **"Grid IP Scanner2"** name/logo on modified third-party forks without prior written consent from **AhBiYout** is prohibited.
3. **Contributor License Terms (CLA)**: By submitting pull requests, patches, or code contributions to the repository, you grant **AhBiYout** a perpetual, worldwide, non-exclusive, royalty-free, irrevocable license to use, modify, distribute, and **relicense your contribution under both GNU GPL v3.0 and Proprietary Commercial Licenses**.

---

## 5. Third-Party Components & OUI Database Attribution

- Underlying frontend and backend libraries (`React`, `TypeScript`, `Tailwind CSS`, `Lucide Icons`, `Vite`, `jsPDF`, `html2canvas`, `Go Runtime`, `Express`, etc.) are used in accordance with their permissive open-source licenses (such as **MIT** and **BSD-3-Clause**) and notice requirements.
- Hardware vendor OUI and product fingerprint intelligence is compiled strictly from commercially permissive and public registries including the official IEEE Registration Authority (MA-L, MA-M, MA-S, IAB, CID), IANA Private Enterprise Numbers (**CC0 1.0** Public Domain), Ringmast4r OUI-Master-Database (**MIT**), and Rapid7 Recog-compatible protocol signatures (**BSD-2-Clause**), honoring all upstream attribution notices.

---

## 6. Disclaimer of Warranty & Limitation of Liability

THE SOFTWARE IS PROVIDED **"AS IS"**, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, OR NONINFRINGEMENT. IN NO EVENT SHALL THE COPYRIGHT HOLDER (**AhBiYout**) BE LIABLE FOR ANY CLAIM, DAMAGES, DATA LOSS, SYSTEM DISRUPTION, OR NETWORK IMPACT ARISING OUT OF OR IN CONNECTION WITH THE USE OF THIS SOFTWARE.

---

### 📞 Licensing & Commercial Inquiries
- **Copyright Holder / Author**: AhBiYout
- **GitHub**: [github.com/AhBiYout-all/grid-ip-scanner2](https://github.com/AhBiYout-all/grid-ip-scanner2)
- **Official Blog**: [ahbiyoutvibe.blogspot.com](https://ahbiyoutvibe.blogspot.com/)

© 2025-2026 **AhBiYout**. All rights reserved.
