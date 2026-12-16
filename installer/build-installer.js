/**
 * Grid IP Scanner2 - Automated Windows Installer Build Orchestrator
 * Parses version from docs/PATCH_NOTE.md and compiles official Inno Setup installer
 * or generates standalone Windows GUI Setup.exe fallback via Go.
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

console.log('🚀 Grid IP Scanner2 - Installer Packaging Pipeline Initialized');

// 1. Resolve current version from package.json or docs/PATCH_NOTE.md
let version = '';
const pkgPath = path.join(__dirname, '..', 'package.json');
if (fs.existsSync(pkgPath)) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (pkg.version && /^\d+\.\d+\.\d+$/.test(pkg.version)) version = pkg.version;
  } catch (e) {}
}
if (!version) {
  const patchNotePath = path.join(__dirname, '..', 'docs', 'PATCH_NOTE.md');
  if (fs.existsSync(patchNotePath)) {
    const content = fs.readFileSync(patchNotePath, 'utf8');
    const match = content.match(/#\s*Grid IP Scanner2\s*-\s*Patch Note\s*\(v?([0-9.]+)\)/i) || content.match(/\(v([0-9.]+)\)/i);
    if (match && match[1]) {
      version = match[1];
    }
  }
}
if (!version) {
  console.error('❌ Error: Unable to resolve product version from package.json or docs/PATCH_NOTE.md.');
  process.exit(1);
}
console.log(`📌 Target Product Version: v${version}`);

// 2. Ensure dist_installer folder exists & resolve target edition
const rootDir = path.join(__dirname, '..');
const hasCommercialModule =
  fs.existsSync(path.join(rootDir, 'commercial', 'frontend', 'index.ts')) &&
  fs.existsSync(path.join(rootDir, 'commercial', 'backend', 'license_guard.go'));
const requestedEdition = (process.env.EDITION || process.env.VITE_EDITION || '').trim().toLowerCase();
const resolvedEdition =
  requestedEdition === 'community'
    ? 'community'
    : requestedEdition === 'commercial' || hasCommercialModule
    ? 'commercial'
    : 'community';
const editionPrefix = resolvedEdition === 'commercial' ? 'Grid_IP_Scanner2_Pro' : 'Grid_IP_Scanner2';
console.log(`🏷️ Installer Edition: ${resolvedEdition.toUpperCase()} (prefix: ${editionPrefix})`);

const distInstallerDir = path.join(rootDir, 'dist_installer');
if (!fs.existsSync(distInstallerDir)) {
  fs.mkdirSync(distInstallerDir, { recursive: true });
}

// 2.2 Ensure dist/ matches target version & edition before Inno Setup packs ..\dist\*
const distDir = path.join(rootDir, 'dist');
let distFresh = false;
try {
  const metaPath = path.join(distDir, '.build-meta.json');
  if (fs.existsSync(path.join(distDir, 'index.html')) && fs.existsSync(metaPath)) {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    distFresh = meta.version === version && meta.edition === resolvedEdition;
  }
} catch (_) {}

if (!distFresh) {
  console.log(`📦 Refreshing Web UI bundle (dist/) for v${version} (${resolvedEdition}) before installer packaging...`);
  execSync('npx vite build', {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, EDITION: resolvedEdition, VITE_EDITION: resolvedEdition }
  });
}

// 2.5 Ensure root executable matches current build/edition for Inno Setup compilation
const primaryExe = path.join(rootDir, 'Grid_IP_Scanner2.exe');
const versionedExe = path.join(rootDir, `Grid IP Scanner2 v${version}.exe`);
const candidatePaths = [
  versionedExe,
  path.join(rootDir, 'dist_releases', `v${version}`, 'portable', `${editionPrefix}_v${version}_Portable.exe`),
  path.join(rootDir, 'dist_releases', `v${version}`, 'portable', `Grid IP Scanner2 v${version}.exe`),
  path.join(rootDir, 'dist_releases', `v${version}`, 'unpacked', 'Grid_IP_Scanner2.exe')
];

let refreshedFrom = null;
for (const p of candidatePaths) {
  if (fs.existsSync(p)) {
    try {
      if (path.resolve(p) !== path.resolve(primaryExe)) {
        fs.copyFileSync(p, primaryExe);
      }
      refreshedFrom = p;
      console.log(`✅ Synchronized executable: ${p} -> Grid_IP_Scanner2.exe for Inno Setup`);
      break;
    } catch (e) {
      console.warn(`⚠️ Warning: Failed to copy ${p} to Grid_IP_Scanner2.exe: ${e.message}`);
    }
  }
}

if (!refreshedFrom && fs.existsSync(primaryExe)) {
  console.warn('⚠️ Warning: No versioned source executable found; falling back to existing root Grid_IP_Scanner2.exe.');
}

if (fs.existsSync(primaryExe)) {
  const exeSize = fs.statSync(primaryExe).size;
  console.log(`📦 Primary application executable verified: Grid_IP_Scanner2.exe (${(exeSize / (1024 * 1024)).toFixed(2)} MB)`);
} else {
  console.warn('⚠️ Warning: Primary application executable (Grid_IP_Scanner2.exe) not found prior to Inno Setup packaging!');
}

// 3. Update version in Inno Setup scripts if needed
const issFiles = ['Grid_IP_Scanner2_Dedicated_Setup.iss'];
const issPath = path.join(__dirname, 'Grid_IP_Scanner2_Dedicated_Setup.iss');

issFiles.forEach(fileName => {
  const filePath = path.join(__dirname, fileName);
  if (fs.existsSync(filePath)) {
    let issContent = fs.readFileSync(filePath, 'utf8');
    issContent = issContent.replace(/#define MyAppVersion "[^"]*"/, `#define MyAppVersion "${version}"`);
    issContent = issContent.replace(/#define MyAppExeName "[^"]*"/, `#define MyAppExeName "Grid_IP_Scanner2.exe"`);
    issContent = issContent.replace(/#define MyAppSourceExe .*/, `#define MyAppSourceExe "Grid IP Scanner2 v" + MyAppVersion + ".exe"`);
    issContent = issContent.replace(/^UpdateUninstallRegKey=.*$/gm, '; UpdateUninstallRegKey removed (unrecognized in Inno Setup 6)');
    issContent = issContent.replace(/^PrivilegesRequiredOverridesAllowed=none.*$/gm, '; PrivilegesRequiredOverridesAllowed omitted (defaults to none in Inno Setup)');
    fs.writeFileSync(filePath, issContent, 'utf8');
    console.log(`✅ Inno Setup script (${fileName}) version and directives sanitized.`);
  }
});

// 4. Check for Inno Setup Compiler (ISCC) on system
const localAppData = process.env.LOCALAPPDATA || '';
const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
const programFiles = process.env.ProgramFiles || 'C:\\Program Files';

const defaultInnoPaths = [
  'iscc',
  path.join(programFilesX86, 'Inno Setup 6', 'ISCC.exe'),
  path.join(programFiles, 'Inno Setup 6', 'ISCC.exe'),
  path.join(programFilesX86, 'Inno Setup 5', 'ISCC.exe'),
  path.join(programFiles, 'Inno Setup 5', 'ISCC.exe'),
  path.join(localAppData, 'Programs', 'Inno Setup 6', 'ISCC.exe'),
  'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',
  'C:\\Program Files\\Inno Setup 6\\ISCC.exe'
];

let isccExe = null;
for (const p of defaultInnoPaths) {
  try {
    if (p === 'iscc') {
      const checkCmd = process.platform === 'win32' ? 'where iscc' : 'which iscc';
      execSync(checkCmd, { stdio: 'ignore' });
      isccExe = 'iscc';
      console.log(`🔍 Inno Setup compiler detected via PATH: ${isccExe}`);
      break;
    } else if (fs.existsSync(p)) {
      isccExe = p;
      console.log(`🔍 Inno Setup compiler detected at: ${isccExe}`);
      break;
    }
  } catch (e) {
    // continue
  }
}

const setupBaseName = `${editionPrefix}_v${version}_Setup`;
const targetSetupExe = path.join(distInstallerDir, `${setupBaseName}.exe`);

// 3.5. Clean up old installer binary if present to guarantee fresh compilation
if (fs.existsSync(targetSetupExe)) {
  try {
    fs.unlinkSync(targetSetupExe);
    console.log(`🧹 Stale installer binary removed for fresh build: ${targetSetupExe}`);
  } catch (e) {
    console.warn(`⚠️ Warning: Could not remove old installer binary: ${e.message}`);
  }
}

let innoBuildSuccess = false;
if (isccExe) {
  console.log(`🔨 Compiling official Inno Setup installer using: ${isccExe}...`);
  console.log(`   - Script target: ${issPath}`);
  console.log(`   - Output directory: ${distInstallerDir}`);
  try {
    execSync(`"${isccExe}" /O"${distInstallerDir}" /F"${setupBaseName}" "${issPath}"`, {
      cwd: __dirname,
      stdio: 'inherit'
    });
    if (fs.existsSync(targetSetupExe)) {
      innoBuildSuccess = true;
      console.log(`\n🎉 Official Inno Setup 8-Step Wizard successfully built: ${targetSetupExe}!`);
    }
  } catch (err) {
    console.error('\n❌ Inno Setup (ISCC.exe) compilation FAILED:');
    if (err.stdout) console.error(err.stdout.toString());
    if (err.stderr) console.error(err.stderr.toString());
    console.error('Error detail:', err.message);
  }
} else {
  console.warn('\n⚠️ [NOTICE] Inno Setup 6 (ISCC.exe) was NOT found on this system!');
  console.warn('   To build the authentic 8-step Inno Setup installer, please install Inno Setup 6 from:');
  console.warn('   👉 https://jrsoftware.org/isdl.php');
}

// Fallback logic: In CI/GitHub Actions, DO NOT secretly fall back to Go single-screen builder!
const isCI = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';
if (!innoBuildSuccess && isCI) {
  console.error('\n❌ CRITICAL: Official Inno Setup compiler failed in CI environment!');
  console.error('   Aborting to prevent distributing outdated Go single-screen setup.');
  process.exit(1);
}

// Fallback: ONLY in non-CI local offline development without Inno Setup
if (!innoBuildSuccess && !fs.existsSync(targetSetupExe)) {
  console.log('\n🔨 [Local Fallback] Generating Standalone Windows Setup.exe Installer via Go compiler...');
  try {
    let goExe = 'go';
    const localGoWin = path.join(rootDir, 'go', 'bin', 'go.exe');
    const localGoNix = path.join(rootDir, 'go', 'bin', 'go');
    if (fs.existsSync(localGoWin)) goExe = localGoWin;
    else if (fs.existsSync(localGoNix)) goExe = localGoNix;

    const payloadZip = path.join(__dirname, 'payload.zip');
    const unpackedDir = path.join(rootDir, 'dist_releases', `v${version}`, 'unpacked');
    const sourceDir = fs.existsSync(unpackedDir) ? unpackedDir : rootDir;
    
    if (fs.existsSync(payloadZip)) fs.unlinkSync(payloadZip);

    // Create zip of files using zip_helper.go
    const zipHelper = path.join(__dirname, 'zip_helper.go');
    execSync(`"${goExe}" run "${zipHelper}" "${sourceDir}" "${payloadZip}"`, { cwd: __dirname, stdio: 'inherit' });

    // Compile setup_builder.go with GOOS=windows GOARCH=amd64
    const setupGo = path.join(__dirname, 'setup_builder.go');
    execSync(`"${goExe}" build -trimpath -ldflags="-s -w -H windowsgui" -o "${targetSetupExe}" "${setupGo}"`, {
      cwd: __dirname,
      env: { ...process.env, GOOS: 'windows', GOARCH: 'amd64' },
      stdio: 'inherit'
    });

    // Clean up temporary payload zip
    if (fs.existsSync(payloadZip)) fs.unlinkSync(payloadZip);

    console.log(`\n🎉 Standalone Windows Setup.exe successfully created: ${targetSetupExe}!`);
  } catch (e) {
    console.warn(`⚠️ Standalone Setup compiler notice: ${e.message}`);
  }
}

// 5. Verify Installer executable integrity (Never corrupt Inno Setup binary with external PE patchers)
if (fs.existsSync(targetSetupExe)) {
  const finalSize = fs.statSync(targetSetupExe).size;
  const sizeMb = (finalSize / (1024 * 1024)).toFixed(2);
  console.log(`\n📦 Installer output verified: ${targetSetupExe} (${sizeMb} MB)`);

  // ONLY patch standalone Go fallback binary; NEVER patch Inno Setup binaries as it corrupts its embedded archive
  if (!innoBuildSuccess) {
    try {
      let goExe = 'go';
      const localGoWin = path.join(rootDir, 'go', 'bin', 'go.exe');
      const localGoNix = path.join(rootDir, 'go', 'bin', 'go');
      if (fs.existsSync(localGoWin)) goExe = localGoWin;
      else if (fs.existsSync(localGoNix)) goExe = localGoNix;

      const winresJson = path.join(rootDir, 'winres', 'winres.json');
      const winresFallback = path.join(rootDir, 'winres.json');
      const patchTarget = fs.existsSync(winresJson) ? winresJson : (fs.existsSync(winresFallback) ? winresFallback : null);

      if (patchTarget) {
        execSync(`"${goExe}" run github.com/tc-hib/go-winres@latest patch --in "${patchTarget}" "${targetSetupExe}"`, {
          cwd: rootDir,
          stdio: 'inherit'
        });
        console.log(`   - [OK] Icon patched on fallback Go binary.`);
      }
    } catch (patchErr) {
      console.warn(`   - Notice: Fallback icon patch notice: ${patchErr.message}`);
    }
  } else {
    console.log(`   - [OK] Inno Setup native icons & PE resources preserved intact (No external PE corruption applied).`);
  }
}
