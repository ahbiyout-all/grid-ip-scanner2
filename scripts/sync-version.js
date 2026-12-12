/**
 * Grid IP Scanner2 - Multi-Tier Version Synchronization Orchestrator
 * Single Source of Truth (SSOT) Version Pipeline
 *
 * Synchronizes and verifies semantic version (vX.Y.Z) across manifests,
 * build installers, updater scripts, HTML metadata, Android Gradle, and docs:
 * - package.json
 * - winres.json
 * - installer/Grid_IP_Scanner2_Dedicated_Setup.iss
 * - installer/setup_builder.go
 * - services/updateChecker.ts & App.tsx
 * - index.html (JSON-LD softwareVersion)
 * - scripts/auto-update.bat (LOCAL_VER fallback)
 * - android/app/build.gradle (versionCode & versionName)
 * - README.md, docs/README.md, docs/PATCH_NOTE.md & active doc headers/artifacts
 *
 * Usage:
 *   node scripts/sync-version.js              # Sync all files with current package.json version
 *   node scripts/sync-version.js --check        # Read-only verification across all SSOT targets
 *   node scripts/sync-version.js --bump-patch   # Increment patch version (2.7.0 -> 2.7.1) and sync
 *   node scripts/sync-version.js --bump-minor   # Increment minor version (2.7.0 -> 2.8.0) and sync
 *   node scripts/sync-version.js --bump-major   # Increment major version (2.7.0 -> 3.0.0) and sync
 *   node scripts/sync-version.js --set 2.7.1    # Set specific version and sync
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const pkgPath = path.join(rootDir, 'package.json');

if (!fs.existsSync(pkgPath)) {
  console.error('❌ package.json not found at:', pkgPath);
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const currentVer = String(pkg.version || '').trim();
if (!/^\d+\.\d+\.\d+$/.test(currentVer)) {
  console.error(`❌ Invalid or missing package.json version: "${currentVer}"`);
  process.exit(1);
}

const args = process.argv.slice(2);
let targetVer = currentVer;

if (args.includes('--bump-major')) {
  const parts = currentVer.split('.').map(Number);
  parts[0] = (parts[0] || 0) + 1;
  parts[1] = 0;
  parts[2] = 0;
  targetVer = parts.join('.');
} else if (args.includes('--bump-minor')) {
  const parts = currentVer.split('.').map(Number);
  parts[1] = (parts[1] || 0) + 1;
  parts[2] = 0;
  targetVer = parts.join('.');
} else if (args.includes('--bump-patch')) {
  const parts = currentVer.split('.').map(Number);
  parts[2] = (parts[2] || 0) + 1;
  targetVer = parts.join('.');
} else if (args.includes('--set')) {
  const idx = args.indexOf('--set');
  if (idx !== -1 && args[idx + 1]) {
    targetVer = args[idx + 1].replace(/^v/i, '').trim();
  }
}

if (!/^\d+\.\d+\.\d+$/.test(targetVer)) {
  console.error(`❌ Invalid SemVer format: "${targetVer}". Expected format: MAJOR.MINOR.PATCH (e.g. 2.7.1)`);
  process.exit(1);
}

const parts = targetVer.split('.').map(Number);
const expectedVerCode = parts[0] * 10000 + parts[1] * 100 + (parts[2] || 0);
const quadVer = `${targetVer}.0`;
const checkOnly = args.includes('--check');

console.log(`\n======================================================`);
console.log(`🔄 Grid IP Scanner2 Version Sync Pipeline`);
console.log(`   Mode          : ${checkOnly ? 'CHECK (Read-Only)' : 'SYNC'}`);
console.log(`   Source Version: v${currentVer}`);
console.log(`   Target Version: v${targetVer}`);
console.log(`======================================================\n`);

function syncArtifactNames(text, ver) {
  return text
    .replace(/Grid_IP_Scanner2(_Pro)?_v\d+\.\d+\.\d+_Setup\.exe/g, `Grid_IP_Scanner2$1_v${ver}_Setup.exe`)
    .replace(/Grid_IP_Scanner2(_Pro)?_v\d+\.\d+\.\d+_Portable\.exe/g, `Grid_IP_Scanner2$1_v${ver}_Portable.exe`)
    .replace(/Grid_IP_Scanner2(_Pro)?_v\d+\.\d+\.\d+_Portable\.zip/g, `Grid_IP_Scanner2$1_v${ver}_Portable.zip`)
    .replace(/Grid_IP_Scanner2(_Pro)?_v\d+\.\d+\.\d+_Mobile_PWA\.zip/g, `Grid_IP_Scanner2$1_v${ver}_Mobile_PWA.zip`)
    .replace(/Grid_IP_Scanner2(_Pro)?_v\d+\.\d+\.\d+\.apk/g, `Grid_IP_Scanner2$1_v${ver}.apk`);
}

function checkArtifactVersions(text, ver) {
  const matches = text.match(/Grid_IP_Scanner2(?:_Pro)?_v(\d+\.\d+\.\d+)(?:_Setup\.exe|_Portable\.exe|_Portable\.zip|_Mobile_PWA\.zip|\.apk)/g) || [];
  const stale = matches.filter((m) => !m.includes(`_v${ver}`));
  return { count: matches.length, stale };
}

if (checkOnly) {
  let mismatches = 0;
  const verify = (label, ok, detail) => {
    if (ok) {
      console.log(`✅ [CHECK] ${label}: OK`);
    } else {
      console.error(`❌ [CHECK] ${label}: MISMATCH (${detail})`);
      mismatches++;
    }
  };

  verify('package.json', pkg.version === targetVer, pkg.version);

  ['winres.json', path.join('winres', 'winres.json')].forEach((relPath) => {
    const winresPath = path.join(rootDir, relPath);
    if (fs.existsSync(winresPath)) {
      const winres = JSON.parse(fs.readFileSync(winresPath, 'utf8'));
      const manifestVer = winres.RT_MANIFEST?.['#1']?.['0409']?.identity?.version;
      const fixedProd = winres.RT_VERSION?.['#1']?.['0000']?.fixed?.product_version;
      const fixedFile = winres.RT_VERSION?.['#1']?.['0000']?.fixed?.file_version;
      const origKo = winres.RT_VERSION?.['#1']?.['0000']?.info?.['0412']?.OriginalFilename;
      const ok =
        manifestVer === quadVer &&
        fixedProd === quadVer &&
        fixedFile === quadVer &&
        origKo === `Grid IP Scanner2 v${targetVer}.exe`;
      verify(relPath.replace(/\\/g, '/'), ok, `${manifestVer} / ${fixedProd} / ${origKo}`);
    }
  });

  const pkgLockPath = path.join(rootDir, 'package-lock.json');
  if (fs.existsSync(pkgLockPath)) {
    const lock = JSON.parse(fs.readFileSync(pkgLockPath, 'utf8'));
    const rootLockOk = lock.version === targetVer;
    const selfPkgOk = !lock.packages?.[''] || lock.packages[''].version === targetVer;
    verify('package-lock.json', rootLockOk && selfPkgOk, `root=${lock.version}, pkg=${lock.packages?.['']?.version}`);
  }

  const noticePath = path.join(rootDir, 'installer', 'NOTICE_BEFORE_INSTALL.txt');
  if (fs.existsSync(noticePath)) {
    const notice = fs.readFileSync(noticePath, 'utf8');
    const m = notice.match(/Grid IP Scanner2 v(\d+\.\d+\.\d+)/);
    verify('installer/NOTICE_BEFORE_INSTALL.txt', Boolean(m && m[1] === targetVer), m ? m[1] : 'missing');
  }

  const regBatPath = path.join(rootDir, 'scripts', 'register-windows-app.bat');
  if (fs.existsSync(regBatPath)) {
    const regBat = fs.readFileSync(regBatPath, 'utf8');
    const mDispName = regBat.match(/DisplayName" \/t REG_SZ \/d "Grid IP Scanner2 v(\d+\.\d+\.\d+)"/);
    const mDispVer = regBat.match(/DisplayVersion" \/t REG_SZ \/d "(\d+\.\d+\.\d+)"/);
    const mRegVer = regBat.match(/\\Grid IP Scanner2" \/v "Version" \/t REG_SZ \/d "(\d+\.\d+\.\d+)"/);
    const ok = Boolean(
      mDispName && mDispName[1] === targetVer &&
      mDispVer && mDispVer[1] === targetVer &&
      mRegVer && mRegVer[1] === targetVer
    );
    verify(
      'scripts/register-windows-app.bat',
      ok,
      `${mDispName?.[1] || 'missing'} / ${mDispVer?.[1] || 'missing'} / ${mRegVer?.[1] || 'missing'}`
    );
  }

  const issPath = path.join(rootDir, 'installer', 'Grid_IP_Scanner2_Dedicated_Setup.iss');
  if (fs.existsSync(issPath)) {
    const iss = fs.readFileSync(issPath, 'utf8');
    const m = iss.match(/#define MyAppVersion "([^"]*)"/);
    verify('installer/Grid_IP_Scanner2_Dedicated_Setup.iss', m && m[1] === targetVer, m ? m[1] : 'missing');
  }

  const appTsxPath = path.join(rootDir, 'App.tsx');
  if (fs.existsSync(appTsxPath)) {
    const appTsx = fs.readFileSync(appTsxPath, 'utf8');
    const importsCurrent = appTsx.includes('CURRENT_APP_VERSION');
    const staleRefs = appTsx.match(/Grid IP Scanner2 v\d+\.\d+\.\d+/g) || [];
    const staleMismatches = staleRefs.filter((s) => !s.endsWith(`v${targetVer}`));
    verify('App.tsx', importsCurrent && staleMismatches.length === 0, staleMismatches.join(', ') || 'missing CURRENT_APP_VERSION');
  }

  const ucPath = path.join(rootDir, 'services', 'updateChecker.ts');
  if (fs.existsSync(ucPath)) {
    const uc = fs.readFileSync(ucPath, 'utf8');
    const m = uc.match(/export const CURRENT_APP_VERSION = '([^']*)';/);
    verify('services/updateChecker.ts', m && m[1] === targetVer, m ? m[1] : 'missing');
  }

  const indexHtmlPath = path.join(rootDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    const html = fs.readFileSync(indexHtmlPath, 'utf8');
    const m = html.match(/"softwareVersion"\s*:\s*"([^"]*)"/);
    verify('index.html', m && m[1] === targetVer, m ? m[1] : 'missing');
  }

  const autoUpdatePath = path.join(rootDir, 'scripts', 'auto-update.bat');
  if (fs.existsSync(autoUpdatePath)) {
    const bat = fs.readFileSync(autoUpdatePath, 'utf8');
    const m = bat.match(/set LOCAL_VER=(\d+\.\d+\.\d+)/i);
    verify('scripts/auto-update.bat', m && m[1] === targetVer, m ? m[1] : 'missing');
  }

  const setupGoPath = path.join(rootDir, 'installer', 'setup_builder.go');
  if (fs.existsSync(setupGoPath)) {
    const setupGo = fs.readFileSync(setupGoPath, 'utf8');
    const m = setupGo.match(/AppVersion\s*=\s*"([^"]*)"/);
    verify('installer/setup_builder.go', m && m[1] === targetVer, m ? m[1] : 'missing');
  }

  const gradlePath = path.join(rootDir, 'android', 'app', 'build.gradle');
  if (fs.existsSync(gradlePath)) {
    const gradle = fs.readFileSync(gradlePath, 'utf8');
    const mName = gradle.match(/versionName\s+"([^"]*)"/);
    const mCode = gradle.match(/versionCode\s+(\d+)/);
    const codeOk = mCode && Number(mCode[1]) === expectedVerCode;
    verify(
      'android/app/build.gradle',
      Boolean(mName && mName[1] === targetVer && codeOk),
      `name=${mName ? mName[1] : 'missing'}, code=${mCode ? mCode[1] : 'missing'} (expected ${expectedVerCode})`
    );
  }

  const patchPath = path.join(rootDir, 'docs', 'PATCH_NOTE.md');
  if (fs.existsSync(patchPath)) {
    const patch = fs.readFileSync(patchPath, 'utf8');
    const m = patch.match(/^#\s*Grid IP Scanner2\s*-\s*Patch Note\s*\(v([^)]*)\)/im);
    verify('docs/PATCH_NOTE.md', m && m[1] === targetVer, m ? m[1] : 'missing');
  }

  [path.join(rootDir, 'README.md'), path.join(rootDir, 'docs', 'README.md')].forEach((rmPath) => {
    if (fs.existsSync(rmPath)) {
      const readme = fs.readFileSync(rmPath, 'utf8');
      const m = readme.match(/^#\s*🌐\s*Grid IP Scanner2\s*\(v([^)]*)\)/im);
      const arts = checkArtifactVersions(readme, targetVer);
      verify(
        path.relative(rootDir, rmPath),
        Boolean(m && m[1] === targetVer && arts.stale.length === 0),
        `header=${m ? m[1] : 'missing'}, staleArtifacts=[${arts.stale.join(', ')}]`
      );
    }
  });

  const docHeaderChecks = [
    { rel: 'docs/GITHUB_GUIDE.md', re: /\(v(\d+\.\d+\.\d+)\)/ },
    { rel: 'docs/MOBILE_GITHUB_GUIDE.md', re: /\(v(\d+\.\d+\.\d+)\)/ },
    { rel: 'docs/SECURITY_REPORT.md', re: /Grid IP Scanner2 v(\d+\.\d+\.\d+)/ },
    { rel: 'docs/FILE_STRUCTURE_GUIDE.md', re: /Grid IP Scanner2 \(v(\d+\.\d+\.\d+)\)/ },
    { rel: 'docs/GRID_IP_SCANNER_2.md', re: /Grid IP Scanner2 \(v(\d+\.\d+\.\d+)\)/ },
    { rel: 'docs/DISTRIBUTION_AND_TIER_STRATEGY.md', re: /\*\*소프트웨어 버전\*\*:\s*v(\d+\.\d+\.\d+)/ },
    { rel: 'docs/VERSIONING_POLICY.md', re: /\(v(\d+\.\d+\.\d+)\s*적용\)/ },
    { rel: 'docs/GOOGLE_BLOGGER_POST.md', re: /\*\*현재 버전\*\*:\s*v(\d+\.\d+\.\d+)/ },
    { rel: 'docs/GOOGLE_BLOGGER_POST.html', re: /Grid IP Scanner2 v(\d+\.\d+\.\d+)/ },
    { rel: 'docs/internal/OPEN_CORE_ARCHITECTURE_SPEC.md', re: /최신\s*`?v(\d+\.\d+\.\d+)`?/ },
  ];

  docHeaderChecks.forEach(({ rel, re }) => {
    const fp = path.join(rootDir, rel);
    if (fs.existsSync(fp)) {
      const txt = fs.readFileSync(fp, 'utf8');
      const m = txt.match(re);
      const arts = checkArtifactVersions(txt, targetVer);
      verify(
        rel,
        Boolean(m && m[1] === targetVer && arts.stale.length === 0),
        `ver=${m ? m[1] : 'missing'}, staleArtifacts=[${arts.stale.join(', ')}]`
      );
    }
  });

  if (mismatches > 0) {
    console.error(`\n❌ Version check failed with ${mismatches} mismatch(es).\n`);
    process.exit(1);
  }
  console.log(`\n🎉 Version check passed: All SSOT targets match v${targetVer}!\n`);
  process.exit(0);
}

// 1. Synchronize package.json
pkg.version = targetVer;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
console.log(`✅ [1/12] package.json -> version "${targetVer}"`);

// 1.5. Synchronize package-lock.json root version metadata
const pkgLockPath = path.join(rootDir, 'package-lock.json');
if (fs.existsSync(pkgLockPath)) {
  try {
    const lock = JSON.parse(fs.readFileSync(pkgLockPath, 'utf8'));
    lock.version = targetVer;
    if (lock.packages?.['']) {
      lock.packages[''].version = targetVer;
    }
    fs.writeFileSync(pkgLockPath, JSON.stringify(lock, null, 2) + '\n', 'utf8');
    console.log(`✅ [1.5/12] package-lock.json -> version "${targetVer}"`);
  } catch (e) {
    console.warn(`⚠️ Warning: Failed to update package-lock.json:`, e.message);
  }
}

// 2. Synchronize winres.json & winres/winres.json
['winres.json', path.join('winres', 'winres.json')].forEach((relPath) => {
  const winresPath = path.join(rootDir, relPath);
  if (fs.existsSync(winresPath)) {
    try {
      const winres = JSON.parse(fs.readFileSync(winresPath, 'utf8'));
      if (winres.RT_MANIFEST?.['#1']?.['0409']?.identity) {
        winres.RT_MANIFEST['#1']['0409'].identity.version = quadVer;
      }
      if (winres.RT_VERSION?.['#1']?.['0000']) {
        const v = winres.RT_VERSION['#1']['0000'];
        v.fixed = { file_version: quadVer, product_version: quadVer };
        ['0412', '0409'].forEach((lang) => {
          if (v.info?.[lang]) {
            v.info[lang].FileVersion = quadVer;
            v.info[lang].ProductVersion = quadVer;
            v.info[lang].OriginalFilename = `Grid IP Scanner2 v${targetVer}.exe`;
          }
        });
      }
      fs.writeFileSync(winresPath, JSON.stringify(winres, null, 2) + '\n', 'utf8');
      console.log(`✅ [2/12] ${relPath.replace(/\\/g, '/')} -> fixed/info "${quadVer}"`);
    } catch (e) {
      console.warn(`⚠️ Warning: Failed to update ${relPath}:`, e.message);
    }
  }
});

// 2.5. Synchronize installer/NOTICE_BEFORE_INSTALL.txt & scripts/register-windows-app.bat
const noticePath = path.join(rootDir, 'installer', 'NOTICE_BEFORE_INSTALL.txt');
if (fs.existsSync(noticePath)) {
  let notice = fs.readFileSync(noticePath, 'utf8');
  notice = notice.replace(/Grid IP Scanner2 v\d+\.\d+\.\d+/g, `Grid IP Scanner2 v${targetVer}`);
  fs.writeFileSync(noticePath, notice, 'utf8');
  console.log(`✅ [2.5/12] installer/NOTICE_BEFORE_INSTALL.txt -> v${targetVer}`);
}

const regBatPath = path.join(rootDir, 'scripts', 'register-windows-app.bat');
if (fs.existsSync(regBatPath)) {
  let regBat = fs.readFileSync(regBatPath, 'utf8');
  regBat = regBat
    .replace(/(DisplayName" \/t REG_SZ \/d ")Grid IP Scanner2 v\d+\.\d+\.\d+(")/g, `$1Grid IP Scanner2 v${targetVer}$2`)
    .replace(/(DisplayVersion" \/t REG_SZ \/d ")\d+\.\d+\.\d+(")/g, `$1${targetVer}$2`)
    .replace(/(\\Grid IP Scanner2" \/v "Version" \/t REG_SZ \/d ")\d+\.\d+\.\d+(")/g, `$1${targetVer}$2`);
  fs.writeFileSync(regBatPath, regBat, 'utf8');
  console.log(`✅ [2.5/12] scripts/register-windows-app.bat -> v${targetVer}`);
}

// 3. Synchronize Inno Setup script (installer/Grid_IP_Scanner2_Dedicated_Setup.iss)
const issPath = path.join(rootDir, 'installer', 'Grid_IP_Scanner2_Dedicated_Setup.iss');
if (fs.existsSync(issPath)) {
  let iss = fs.readFileSync(issPath, 'utf8');
  iss = iss.replace(/#define MyAppVersion "[^"]*"/, `#define MyAppVersion "${targetVer}"`);
  iss = iss.replace(/#define MyAppExeName "[^"]*"/, `#define MyAppExeName "Grid_IP_Scanner2.exe"`);
  iss = iss.replace(/#define MyAppSourceExe .*/, `#define MyAppSourceExe "Grid IP Scanner2 v" + MyAppVersion + ".exe"`);
  fs.writeFileSync(issPath, iss, 'utf8');
  console.log(`✅ [3/12] installer/Grid_IP_Scanner2_Dedicated_Setup.iss -> MyAppVersion "${targetVer}"`);
}

// 4. Synchronize App.tsx string references (if any explicit strings remain)
const appTsxPath = path.join(rootDir, 'App.tsx');
if (fs.existsSync(appTsxPath)) {
  let appTsx = fs.readFileSync(appTsxPath, 'utf8');
  appTsx = appTsx.replace(/(<span[^>]*font-mono[^>]*>)\s*v\d+\.\d+\.\d+\s*(<\/span>)/g, `$1v${targetVer}$2`);
  appTsx = appTsx.replace(/Grid IP Scanner2 v\d+\.\d+\.\d+/g, `Grid IP Scanner2 v${targetVer}`);
  appTsx = syncArtifactNames(appTsx, targetVer);
  fs.writeFileSync(appTsxPath, appTsx, 'utf8');
  console.log(`✅ [4/12] App.tsx -> synced with v${targetVer}`);
}

// 5. Synchronize services/updateChecker.ts
const updateCheckerPath = path.join(rootDir, 'services', 'updateChecker.ts');
if (fs.existsSync(updateCheckerPath)) {
  let uc = fs.readFileSync(updateCheckerPath, 'utf8');
  uc = uc.replace(/export const CURRENT_APP_VERSION = '[^']*';/, `export const CURRENT_APP_VERSION = '${targetVer}';`);
  fs.writeFileSync(updateCheckerPath, uc, 'utf8');
  console.log(`✅ [5/12] services/updateChecker.ts -> CURRENT_APP_VERSION = '${targetVer}'`);
}

// 6. Synchronize index.html JSON-LD softwareVersion
const indexHtmlPath = path.join(rootDir, 'index.html');
if (fs.existsSync(indexHtmlPath)) {
  let html = fs.readFileSync(indexHtmlPath, 'utf8');
  html = html.replace(/"softwareVersion"\s*:\s*"[^"]*"/, `"softwareVersion": "${targetVer}"`);
  fs.writeFileSync(indexHtmlPath, html, 'utf8');
  console.log(`✅ [6/12] index.html -> softwareVersion "${targetVer}"`);
}

// 7. Synchronize scripts/auto-update.bat fallback LOCAL_VER
const autoUpdatePath = path.join(rootDir, 'scripts', 'auto-update.bat');
if (fs.existsSync(autoUpdatePath)) {
  let bat = fs.readFileSync(autoUpdatePath, 'utf8');
  bat = bat.replace(/set LOCAL_VER=\d+\.\d+\.\d+/i, `set LOCAL_VER=${targetVer}`);
  fs.writeFileSync(autoUpdatePath, bat, 'utf8');
  console.log(`✅ [7/12] scripts/auto-update.bat -> LOCAL_VER=${targetVer}`);
}

// 8. Synchronize installer/setup_builder.go
const setupGoPath = path.join(rootDir, 'installer', 'setup_builder.go');
if (fs.existsSync(setupGoPath)) {
  let setupGo = fs.readFileSync(setupGoPath, 'utf8');
  setupGo = setupGo.replace(/AppVersion\s*=\s*"[^"]*"/, `AppVersion = "${targetVer}"`);
  fs.writeFileSync(setupGoPath, setupGo, 'utf8');
  console.log(`✅ [8/12] installer/setup_builder.go -> AppVersion "${targetVer}"`);
}

// 9. Synchronize Android version (android/app/build.gradle)
const androidGradlePath = path.join(rootDir, 'android', 'app', 'build.gradle');
if (fs.existsSync(androidGradlePath)) {
  let gradle = fs.readFileSync(androidGradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${expectedVerCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${targetVer}"`);
  fs.writeFileSync(androidGradlePath, gradle, 'utf8');
  console.log(`✅ [9/12] android/app/build.gradle -> versionCode ${expectedVerCode}, versionName "${targetVer}"`);
}

// 10. Synchronize docs/PATCH_NOTE.md header
const patchNotePath = path.join(rootDir, 'docs', 'PATCH_NOTE.md');
if (fs.existsSync(patchNotePath)) {
  let patch = fs.readFileSync(patchNotePath, 'utf8');
  patch = patch.replace(/^#\s*Grid IP Scanner2\s*-\s*Patch Note\s*\(v[^)]*\)/im, `# Grid IP Scanner2 - Patch Note (v${targetVer})`);
  fs.writeFileSync(patchNotePath, patch, 'utf8');
  console.log(`✅ [10/12] docs/PATCH_NOTE.md -> Header (v${targetVer})`);
}

// 11. Synchronize README.md & docs/README.md
[path.join(rootDir, 'README.md'), path.join(rootDir, 'docs', 'README.md')].forEach((rmPath) => {
  if (fs.existsSync(rmPath)) {
    let readme = fs.readFileSync(rmPath, 'utf8');
    readme = readme.replace(/^#\s*🌐\s*Grid IP Scanner2\s*\(v[^)]*\)/im, `# 🌐 Grid IP Scanner2 (v${targetVer})`);
    readme = readme.replace(/최신\s*v\d+\.\d+\.\d+\s*버전/g, `최신 v${targetVer} 버전`);
    readme = readme.replace(/git commit -m "chore: release v\d+\.\d+\.\d+"/g, `git commit -m "chore: release v${targetVer}"`);
    readme = readme.replace(/git tag v\d+\.\d+\.\d+/g, `git tag v${targetVer}`);
    readme = syncArtifactNames(readme, targetVer);
    fs.writeFileSync(rmPath, readme, 'utf8');
    console.log(`✅ [11/12] ${path.relative(rootDir, rmPath)} -> v${targetVer}`);
  }
});

// 12. Synchronize active doc release artifacts & headers (preserving historical changelogs)
const activeDocs = [
  'docs/GITHUB_GUIDE.md',
  'docs/MOBILE_GITHUB_GUIDE.md',
  'docs/SECURITY_REPORT.md',
  'docs/FILE_STRUCTURE_GUIDE.md',
  'docs/GRID_IP_SCANNER_2.md',
  'docs/DISTRIBUTION_AND_TIER_STRATEGY.md',
  'docs/VERSIONING_POLICY.md',
  'docs/GOOGLE_BLOGGER_POST.md',
  'docs/GOOGLE_BLOGGER_POST.html',
  'docs/internal/OPEN_CORE_ARCHITECTURE_SPEC.md',
];
activeDocs.forEach((rel) => {
  const fp = path.join(rootDir, rel);
  if (!fs.existsSync(fp)) return;
  let txt = fs.readFileSync(fp, 'utf8');
  txt = syncArtifactNames(txt, targetVer);
  if (rel === 'docs/GITHUB_GUIDE.md' || rel === 'docs/MOBILE_GITHUB_GUIDE.md') {
    txt = txt
      .replace(/^(# .*\(v)\d+\.\d+\.\d+(\))/m, `$1${targetVer}$2`)
      .replace(/\*\*Grid IP Scanner2 \(v\d+\.\d+\.\d+\)\*\*/g, `**Grid IP Scanner2 (v${targetVer})**`)
      .replace(/versionCode \d+, versionName "\d+\.\d+\.\d+"/g, `versionCode ${expectedVerCode}, versionName "${targetVer}"`)
      .replace(/git tag v\d+\.\d+\.\d+/g, `git tag v${targetVer}`)
      .replace(/git tag mobile-v\d+\.\d+\.\d+/g, `git tag mobile-v${targetVer}`)
      .replace(/git push origin mobile-v\d+\.\d+\.\d+/g, `git push origin mobile-v${targetVer}`);
  } else if (rel === 'docs/SECURITY_REPORT.md') {
    txt = txt.replace(/(Grid IP Scanner2 v)\d+\.\d+\.\d+/g, `$1${targetVer}`);
  } else if (rel === 'docs/FILE_STRUCTURE_GUIDE.md' || rel === 'docs/GRID_IP_SCANNER_2.md') {
    txt = txt.replace(/(Grid IP Scanner2 \(v)\d+\.\d+\.\d+(\))/g, `$1${targetVer}$2`);
  } else if (rel === 'docs/DISTRIBUTION_AND_TIER_STRATEGY.md') {
    txt = txt.replace(/(\*\*소프트웨어 버전\*\*:\s*v)\d+\.\d+\.\d+/g, `$1${targetVer}`);
  } else if (rel === 'docs/VERSIONING_POLICY.md') {
    txt = txt.replace(/(\(v)\d+\.\d+\.\d+(\s*적용\))/g, `$1${targetVer}$2`);
  } else if (rel === 'docs/GOOGLE_BLOGGER_POST.md') {
    txt = txt.replace(/(\*\*현재 버전\*\*:\s*v)\d+\.\d+\.\d+/g, `$1${targetVer}`);
  } else if (rel === 'docs/GOOGLE_BLOGGER_POST.html') {
    txt = txt.replace(/(Grid IP Scanner2 v)\d+\.\d+\.\d+/g, `$1${targetVer}`);
  } else if (rel === 'docs/internal/OPEN_CORE_ARCHITECTURE_SPEC.md') {
    txt = txt.replace(/(최신\s*`?v)\d+\.\d+\.\d+(`?)/g, `$1${targetVer}$2`);
  }
  fs.writeFileSync(fp, txt, 'utf8');
});
console.log(`✅ [12/12] Active documentation artifacts & guides synced to v${targetVer}`);

console.log(`\n🎉 Version synchronization complete: All SSOT targets set to v${targetVer}!\n`);
