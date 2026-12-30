/**
 * Grid IP Scanner2 - Master Native DLL Build Orchestrator
 * Compiles & distributes the 2 high-value C native DLLs into root, winres/, and dist_installer/.
 * Copyright (c) 2025-2026 AhBiYout. All rights reserved.
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

console.log('🚀 Grid IP Scanner2 - Master Native DLL Build Orchestrator (2 Modules) Started');

const rootDir = path.resolve(__dirname, '..');
const nativeDllDir = path.join(rootDir, 'native_dll');

const DLL_TARGETS = [
  {
    name: 'grid_port_iocp.dll',
    src: 'grid_port_iocp.c',
    lang: 'c',
    define: 'BUILDING_GRID_PORT_IOCP',
    libs: ['-lws2_32'],
  },
  {
    name: 'grid_pcap_analyzer.dll',
    src: 'grid_pcap_analyzer.c',
    lang: 'c',
    define: 'BUILDING_GRID_PCAP_ANALYZER',
    libs: ['-lws2_32', '-liphlpapi'],
  },
];

function findCompiler(candidates) {
  for (const cc of candidates) {
    try {
      execSync(`${cc} --version`, { stdio: 'ignore' });
      return cc;
    } catch {
      // Not available
    }
  }
  return null;
}

const cCompiler = findCompiler(['x86_64-w64-mingw32-gcc', 'gcc', 'clang']);
const cppCompiler = findCompiler(['x86_64-w64-mingw32-g++', 'g++', 'clang++']) || cCompiler;

if (!cCompiler) {
  console.log('ℹ️ Notice: No Windows/MinGW C compiler found in PATH. Skipping DLL compilation; Go runtime fallbacks remain active.');
} else {
  console.log(`   - Detected C Compiler: ${cCompiler} | C++ Compiler: ${cppCompiler}`);
  for (const mod of DLL_TARGETS) {
    const srcPath = path.join(nativeDllDir, mod.src);
    const outInNative = path.join(nativeDllDir, mod.name);
    if (!fs.existsSync(srcPath)) continue;

    const compiler = mod.lang === 'cpp' ? cppCompiler : cCompiler;
    const stdFlag = mod.lang === 'cpp' ? '-std=c++17 -static-libstdc++' : '';
    const cmd = `${compiler} -O3 -s -shared -Wall -D${mod.define} ${stdFlag} -static-libgcc "${srcPath}" -o "${outInNative}" ${mod.libs.join(' ')}`;
    try {
      execSync(cmd, { cwd: nativeDllDir, stdio: 'inherit' });
      console.log(`✅ [OK] Compiled ${mod.name}`);
    } catch (e) {
      console.warn(`⚠️ [WARN] Failed to compile ${mod.name}: ${e.message}`);
    }
  }
}

// Synchronize any available DLLs from native_dll/ to root, winres/, and dist_installer/
let syncedCount = 0;
const winresDir = path.join(rootDir, 'winres');
const distInstallerDir = path.join(rootDir, 'dist_installer');

for (const mod of DLL_TARGETS) {
  const srcDll = path.join(nativeDllDir, mod.name);
  const rootDll = path.join(rootDir, mod.name);
  const activeSrc = fs.existsSync(srcDll) ? srcDll : (fs.existsSync(rootDll) ? rootDll : null);
  if (!activeSrc) continue;

  if (activeSrc !== rootDll) {
    fs.copyFileSync(activeSrc, rootDll);
  }
  if (fs.existsSync(winresDir)) {
    fs.copyFileSync(activeSrc, path.join(winresDir, mod.name));
  }
  if (fs.existsSync(distInstallerDir)) {
    fs.copyFileSync(activeSrc, path.join(distInstallerDir, mod.name));
  }
  syncedCount++;
}

console.log(`📦 Synchronized ${syncedCount}/${DLL_TARGETS.length} Native DLL modules.`);
console.log('✨ Native DLL Orchestrator execution complete!\n');
