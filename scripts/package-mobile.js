/**
 * Grid IP Scanner2 - Mobile Web & PWA Packaging Orchestrator
 * Packages the production web build into:
 * - Mobile Web & PWA Distribution Zip (Grid_IP_Scanner2_vX.Y.Z_Mobile_PWA.zip)
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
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
const editionPrefix = resolvedEdition === 'commercial' ? 'Grid_IP_Scanner2_Pro' : 'Grid_IP_Scanner2';

console.log(`📱 Packaging Grid IP Scanner2 (${resolvedEdition.toUpperCase()}) Mobile & PWA v${version}...`);

const distDir = path.join(rootDir, 'dist');
function isDistBundleFresh(dir, expectedVersion, expectedEdition) {
  if (process.env.FORCE_REBUILD === '1') return false;
  const indexHtml = path.join(dir, 'index.html');
  const metaPath = path.join(dir, '.build-meta.json');
  if (!fs.existsSync(indexHtml) || !fs.existsSync(metaPath)) return false;
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    return meta.version === expectedVersion && meta.edition === expectedEdition;
  } catch (_) {
    return false;
  }
}

if (!isDistBundleFresh(distDir, version, resolvedEdition)) {
  console.log(`   - Building web assets via npm run build (${resolvedEdition}, v${version})...`);
  execSync('npm run build', {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, EDITION: resolvedEdition, VITE_EDITION: resolvedEdition }
  });
} else {
  console.log(`   - [OK] Reusing verified dist/ bundle for v${version} (${resolvedEdition}).`);
}

// 1. Ensure PWA metadata & touch icons are in dist
const filesToCopy = [
  { src: 'public/manifest.json', dest: 'dist/manifest.json' },
  { src: 'public/logo.png', dest: 'dist/logo.png' },
  { src: 'public/favicon.ico', dest: 'dist/favicon.ico' },
  { src: 'public/icon.ico', dest: 'dist/icon.ico' }
];

filesToCopy.forEach(({ src, dest }) => {
  const srcPath = path.join(rootDir, src);
  const destPath = path.join(rootDir, dest);
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, destPath);
    console.log(`   - [OK] Synced ${src} -> ${dest}`);
  }
});

// Helper to create zip archive cross-platform (PowerShell / Python / Zip)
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

// 2. Create Zip Bundle for Mobile PWA
const zipName = `${editionPrefix}_v${version}_Mobile_PWA.zip`;
const zipPath = path.join(rootDir, zipName);

if (createZip(distDir, zipPath)) {
  console.log(`✅ [OK] Created Mobile PWA Bundle: ${zipName} (${(fs.statSync(zipPath).size / 1024).toFixed(1)} KB)`);
} else {
  console.warn(`⚠️ Warning: Failed to compress zip bundle`);
}

console.log(`\n🎉 Mobile packaging complete for v${version}!\n`);
