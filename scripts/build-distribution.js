/**
 * Grid IP Scanner2 - Automated Multi-Folder Distribution & Build Orchestrator
 * Creates dedicated versioned/build-numbered folders under `dist_releases/`
 * including Unpacked Multi-File, Portable EXE, Official Installer, Mobile PWA, and Android APK.
 * 
 * Copyright (c) 2025-2026 AhBiYout  All rights reserved.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const crypto = require('crypto');

const rootDir = path.resolve(__dirname, '..');

// 1. Resolve Semantic Version
const pkgPath = path.join(rootDir, 'package.json');
function resolveAppVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (pkg.version && /^\d+\.\d+\.\d+$/.test(pkg.version)) return pkg.version;
  } catch (_) {}
  const patchPath = path.join(rootDir, 'docs', 'PATCH_NOTE.md');
  if (fs.existsSync(patchPath)) {
    const m = fs.readFileSync(patchPath, 'utf8').match(/\(v(\d+\.\d+\.\d+)\)/i);
    if (m && m[1]) return m[1];
  }
  throw new Error('Unable to resolve app version from package.json or docs/PATCH_NOTE.md');
}
const version = resolveAppVersion();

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

if (resolvedEdition === 'commercial' && !hasCommercialModule) {
  console.error('❌ Error: Commercial edition requested, but private ./commercial/ module is missing.');
  process.exit(1);
}

const buildEnv = { ...process.env, EDITION: resolvedEdition, VITE_EDITION: resolvedEdition };
const editionPrefix = resolvedEdition === 'commercial' ? 'Grid_IP_Scanner2_Pro' : 'Grid_IP_Scanner2';

function isDistBundleFresh(distDir, expectedVersion, expectedEdition) {
  if (process.env.FORCE_REBUILD === '1') return false;
  const indexHtml = path.join(distDir, 'index.html');
  const metaPath = path.join(distDir, '.build-meta.json');
  if (!fs.existsSync(indexHtml) || !fs.existsSync(metaPath)) return false;
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    return meta.version === expectedVersion && meta.edition === expectedEdition;
  } catch (_) {
    return false;
  }
}

console.log(`\n======================================================`);
console.log(`🚀 Grid IP Scanner2 - Multi-Folder Distribution Builder`);
console.log(`   Target Version: v${version}`);
console.log(`   Target Edition: ${resolvedEdition.toUpperCase()}`);
console.log(`======================================================\n`);

// 2. Resolve Build Number Sequence
const buildsTrackingFile = path.join(rootDir, '.build_sequence.json');
let buildHistory = { lastBuildNumber: 0, builds: {} };
if (fs.existsSync(buildsTrackingFile)) {
  try {
    buildHistory = JSON.parse(fs.readFileSync(buildsTrackingFile, 'utf8'));
  } catch (e) {}
}

const currentBuildNumber = (buildHistory.lastBuildNumber || 0) + 1;
buildHistory.lastBuildNumber = currentBuildNumber;

const buildKey = `v${version}_build_${String(currentBuildNumber).padStart(3, '0')}`;
const timestamp = new Date().toISOString();

// 3. Output Base Folder: dist_releases/
const baseDistDir = path.join(rootDir, 'dist_releases');
const versionFolder = path.join(baseDistDir, `v${version}`);
const buildFolder = path.join(baseDistDir, 'build_history', buildKey);

// Reset latest version folder so artifacts from another edition cannot linger alongside current build
if (fs.existsSync(versionFolder)) {
  fs.rmSync(versionFolder, { recursive: true, force: true });
}

// Create folder structure
const targetFolders = [versionFolder, buildFolder];
targetFolders.forEach(folder => {
  ['portable', 'installer', 'unpacked', 'mobile'].forEach(sub => {
    fs.mkdirSync(path.join(folder, sub), { recursive: true });
  });
});

console.log(`📂 Output Root Folder: dist_releases/`);
console.log(`   ├── 📁 v${version}/ (Latest for v${version})`);
console.log(`   └── 📁 build_history/${buildKey}/ (Sequence Build #${currentBuildNumber})\n`);

// Helper: Calculate SHA256
function getFileSha256(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

// Helper: Copy directory recursively
function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// Helper: Create zip archive cross-platform
function createZip(sourceDir, targetZip) {
  if (fs.existsSync(targetZip)) {
    try { fs.unlinkSync(targetZip); } catch(e) {}
  }
  if (process.platform === 'win32') {
    try {
      execSync(`powershell -Command "Compress-Archive -Path '${sourceDir}/*' -DestinationPath '${targetZip}' -Force"`, { stdio: 'ignore' });
      if (fs.existsSync(targetZip)) return true;
    } catch(e) {}
  }
  try {
    const pyCmd = `python3 -c "import zipfile, os, sys; src, dst = sys.argv[1], sys.argv[2]; z = zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED); [z.write(os.path.join(r, f), os.path.relpath(os.path.join(r, f), src)) for r, d, files in os.walk(src) for f in files]; z.close()" "${sourceDir}" "${targetZip}"`;
    execSync(pyCmd, { stdio: 'ignore' });
    if (fs.existsSync(targetZip)) return true;
  } catch(e) {}
  try {
    execSync(`cd "${sourceDir}" && zip -r "${targetZip}" ./*`, { stdio: 'ignore' });
    if (fs.existsSync(targetZip)) return true;
  } catch(e) {}
  return fs.existsSync(targetZip);
}


// =====================================================================
// STEP 1: Build Frontend Assets (Vite)
// =====================================================================
console.log(`📦 [1/5] Building Web Front-End (Vite - ${resolvedEdition})...`);
if (!isDistBundleFresh(path.join(rootDir, 'dist'), version, resolvedEdition)) {
  execSync('npx vite build', { cwd: rootDir, stdio: 'inherit', env: buildEnv });
} else {
  console.log(`   - [OK] Front-end Web UI bundle (dist/index.html) verified for v${version} (${resolvedEdition}).`);
}

// =====================================================================
// STEP 2: Generate Mobile PWA & Android APK Packages
// =====================================================================
console.log(`\n📱 [2/5] Packaging Mobile PWA and Android APK...`);
try {
  execSync('node scripts/package-mobile.js', { cwd: rootDir, stdio: 'inherit', env: buildEnv });
  execSync('node scripts/package-android.js', { cwd: rootDir, stdio: 'inherit', env: buildEnv });
} catch (e) {
  console.warn(`   - Mobile packaging notice: ${e.message}`);
}

const pwaZipName = `${editionPrefix}_v${version}_Mobile_PWA.zip`;
const apkName = `${editionPrefix}_v${version}.apk`;
const rootPwaZip = path.join(rootDir, pwaZipName);
const rootApk = path.join(rootDir, apkName);

targetFolders.forEach(folder => {
  const mobileDir = path.join(folder, 'mobile');
  if (fs.existsSync(rootPwaZip)) fs.copyFileSync(rootPwaZip, path.join(mobileDir, pwaZipName));
  if (fs.existsSync(rootApk)) fs.copyFileSync(rootApk, path.join(mobileDir, apkName));
});

// =====================================================================
// STEP 3: Assemble Unpacked Multi-File Application Directory & Portable Packages
// =====================================================================
console.log(`\n📂 [3/5] Assembling Unpacked Multi-File Directory & Portable Packages...`);
const exeName = `Grid IP Scanner2 v${version}.exe`;
const portableExeName = `${editionPrefix}_v${version}_Portable.exe`;
const portableZipName = `${editionPrefix}_v${version}_Portable.zip`;
const rootExe = path.join(rootDir, exeName);

// Also ensure rootDir has Grid_IP_Scanner2.exe available for Inno Setup compilation
if (fs.existsSync(rootExe)) {
  fs.copyFileSync(rootExe, path.join(rootDir, 'Grid_IP_Scanner2.exe'));
}

const distInstallerDir = path.join(rootDir, 'dist_installer');
if (!fs.existsSync(distInstallerDir)) fs.mkdirSync(distInstallerDir, { recursive: true });

targetFolders.forEach(folder => {
  const unpackedDir = path.join(folder, 'unpacked');
  const portableDir = path.join(folder, 'portable');
  
  // 1. Unpacked folder gets ONLY the standard executable: Grid_IP_Scanner2.exe
  if (fs.existsSync(rootExe)) {
    fs.copyFileSync(rootExe, path.join(unpackedDir, 'Grid_IP_Scanner2.exe'));
    
    // Version-tagged standalone executables are placed in portable/ folder
    fs.copyFileSync(rootExe, path.join(portableDir, exeName));
    fs.copyFileSync(rootExe, path.join(portableDir, portableExeName));
    fs.copyFileSync(rootExe, path.join(distInstallerDir, portableExeName));
  }

  // Clean up any legacy versioned executable in unpacked folder if present
  const legacyInUnpacked = path.join(unpackedDir, exeName);
  if (fs.existsSync(legacyInUnpacked)) {
    try { fs.unlinkSync(legacyInUnpacked); } catch (e) {}
  }

  // 2. Copy databases & configuration files
  ['master_oui.txt', 'winres.json', 'package.json', 'icon.ico', 'icon.png'].forEach(f => {
    const src = path.join(rootDir, f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(unpackedDir, f));
  });
  if (fs.existsSync(path.join(rootDir, 'public', 'logo.png'))) {
    fs.copyFileSync(path.join(rootDir, 'public', 'logo.png'), path.join(unpackedDir, 'logo.png'));
  }
  if (fs.existsSync(path.join(rootDir, 'docs', 'LICENSE.md'))) {
    fs.copyFileSync(path.join(rootDir, 'docs', 'LICENSE.md'), path.join(unpackedDir, 'LICENSE.md'));
  }

  // 2.5. Copy native acceleration DLL modules to unpacked folder
  const nativeDlls = [
    'grid_probe_engine.dll',
    'grid_port_iocp.dll',
    'grid_discovery.dll',
    'grid_oui_trie.dll',
    'grid_banner_grabber.dll',
    'grid_pcap_analyzer.dll',
    'grid_fingerprint_engine.dll',
    'grid_topology_guard.dll',
    'grid_net_driver.dll',
    'grid_vault_driver.dll',
    'oui_validator.dll',
    'secure_vault.dll'
  ];
  nativeDlls.forEach(dll => {
    const srcRoot = path.join(rootDir, dll);
    const srcNative = path.join(rootDir, 'native_dll', dll);
    if (fs.existsSync(srcRoot)) {
      fs.copyFileSync(srcRoot, path.join(unpackedDir, dll));
    } else if (fs.existsSync(srcNative)) {
      fs.copyFileSync(srcNative, path.join(unpackedDir, dll));
    }
  });

  // 3. Copy essential sub-directories
  copyDir(path.join(rootDir, 'dist'), path.join(unpackedDir, 'dist'));
  copyDir(path.join(rootDir, 'public'), path.join(unpackedDir, 'public'));
});

// Build Portable ZIP bundle from versionFolder/unpacked
const versionUnpackedDir = path.join(versionFolder, 'unpacked');
if (fs.existsSync(versionUnpackedDir)) {
  const versionPortableZip = path.join(versionFolder, 'portable', portableZipName);
  const buildHistoryPortableZip = path.join(buildFolder, 'portable', portableZipName);
  const distInstallerPortableZip = path.join(distInstallerDir, portableZipName);

  if (createZip(versionUnpackedDir, versionPortableZip)) {
    fs.copyFileSync(versionPortableZip, buildHistoryPortableZip);
    fs.copyFileSync(versionPortableZip, distInstallerPortableZip);
    console.log(`   - [OK] Portable ZIP archive compiled: ${portableZipName}`);
  }
}

console.log(`   - [OK] Unpacked Multi-File folder & Portable packages assembled.`);

// =====================================================================
// STEP 4: Build Official Inno Setup Multi-File Installer
// =====================================================================
console.log(`\n🔨 [4/5] Building Inno Setup Multi-File Installer...`);
try {
  execSync('node installer/build-installer.js', { cwd: rootDir, stdio: 'inherit', env: buildEnv });
} catch (e) {
  console.warn(`   - Inno Setup notice: ${e.message}`);
}

const installerName = `${editionPrefix}_v${version}_Setup.exe`;
const rootInstaller = path.join(rootDir, 'dist_installer', installerName);

targetFolders.forEach(folder => {
  const instDir = path.join(folder, 'installer');
  if (fs.existsSync(rootInstaller)) {
    fs.copyFileSync(rootInstaller, path.join(instDir, installerName));
  }
  // Copy Inno Setup script and builder for reference / manual compilation
  ['Grid_IP_Scanner2_Dedicated_Setup.iss', 'build-installer.js'].forEach(file => {
    const srcPath = path.join(rootDir, 'installer', file);
    if (fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, path.join(instDir, file));
    }
  });
});

// =====================================================================
// STEP 5: Generate Detailed Build Manifest (SHA256 & Metadata)
// =====================================================================
console.log(`\n📋 [5/5] Generating Build Manifest & Checksums...`);
const manifest = {
  product: 'Grid IP Scanner2',
  edition: resolvedEdition,
  version: version,
  buildNumber: currentBuildNumber,
  buildKey: buildKey,
  timestamp: timestamp,
  author: 'AhBiYout',
  publisher: 'AhBiYout',
  repository: 'https://github.com/AhBiYout-all/grid-ip-scanner2',
  unpackedStructure: {
    rootExecutables: ['Grid_IP_Scanner2.exe'],
    nativeDlls: [
      'grid_probe_engine.dll',
      'grid_port_iocp.dll',
      'grid_discovery.dll',
      'grid_oui_trie.dll',
      'grid_banner_grabber.dll',
      'grid_pcap_analyzer.dll',
      'grid_fingerprint_engine.dll',
      'grid_topology_guard.dll',
      'grid_net_driver.dll',
      'grid_vault_driver.dll',
      'oui_validator.dll',
      'secure_vault.dll'
    ],
    dataFiles: ['master_oui.txt', 'winres.json', 'package.json', 'LICENSE.md'],
    assetFiles: ['icon.ico', 'icon.png', 'logo.png'],
    directories: ['dist/', 'public/']
  },
  firewallRules: [
    { name: 'Grid IP Scanner2', direction: 'in', protocol: 'any' },
    { name: 'Grid IP Scanner2 (Inbound)', direction: 'in', protocol: 'any' },
    { name: 'Grid IP Scanner2 (Outbound)', direction: 'out', protocol: 'any' },
    { name: `Grid IP Scanner2 v${version}`, direction: 'in', protocol: 'any' },
    { name: `Grid IP Scanner2 v${version} (Inbound)`, direction: 'in', protocol: 'any' },
    { name: `Grid IP Scanner2 v${version} (Outbound)`, direction: 'out', protocol: 'any' }
  ],
  artifacts: {
    installer: {
      filename: installerName,
      sha256: getFileSha256(path.join(versionFolder, 'installer', installerName)),
      sizeBytes: fs.existsSync(path.join(versionFolder, 'installer', installerName)) ? fs.statSync(path.join(versionFolder, 'installer', installerName)).size : 0
    },
    portableExe: {
      filename: portableExeName,
      sha256: getFileSha256(path.join(versionFolder, 'portable', portableExeName)),
      sizeBytes: fs.existsSync(path.join(versionFolder, 'portable', portableExeName)) ? fs.statSync(path.join(versionFolder, 'portable', portableExeName)).size : 0
    },
    portableZip: {
      filename: portableZipName,
      sha256: getFileSha256(path.join(versionFolder, 'portable', portableZipName)),
      sizeBytes: fs.existsSync(path.join(versionFolder, 'portable', portableZipName)) ? fs.statSync(path.join(versionFolder, 'portable', portableZipName)).size : 0
    },
    mobilePwaZip: {
      filename: pwaZipName,
      sha256: getFileSha256(path.join(versionFolder, 'mobile', pwaZipName)),
      sizeBytes: fs.existsSync(path.join(versionFolder, 'mobile', pwaZipName)) ? fs.statSync(path.join(versionFolder, 'mobile', pwaZipName)).size : 0
    },
    androidApk: {
      filename: apkName,
      sha256: getFileSha256(path.join(versionFolder, 'mobile', apkName)),
      sizeBytes: fs.existsSync(path.join(versionFolder, 'mobile', apkName)) ? fs.statSync(path.join(versionFolder, 'mobile', apkName)).size : 0
    }
  }
};

targetFolders.forEach(folder => {
  fs.writeFileSync(path.join(folder, 'build_manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
});

// Update build history
buildHistory.builds[buildKey] = {
  version,
  edition: resolvedEdition,
  timestamp,
  artifacts: manifest.artifacts
};
fs.writeFileSync(buildsTrackingFile, JSON.stringify(buildHistory, null, 2) + '\n', 'utf8');

console.log(`\n======================================================`);
console.log(`🎉 Distribution Packaging Complete!`);
console.log(`   📁 Version Folder : dist_releases/v${version}/`);
console.log(`   📁 Sequence Folder: dist_releases/build_history/${buildKey}/`);
console.log(`======================================================\n`);
