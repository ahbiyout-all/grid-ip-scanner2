@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
:: ======================================================================
:: Grid IP Scanner2 - Master Automated Multi-Folder Distribution Builder
:: Copyright (c) 2025-2026 AhBiYout  All rights reserved.
:: ======================================================================

:: 1. Dynamic Version Extraction (Tier 1: package.json, Tier 2 Fallback: docs/PATCH_NOTE.md)
set "APP_VER="
where node >nul 2>nul
if %errorlevel% equ 0 (
    if exist "package.json" (
        for /f "tokens=*" %%v in ('node -p "try{require('./package.json').version}catch(e){}" 2^>nul') do set "APP_VER=%%v"
    )
)
if "%APP_VER%"=="" (
    if exist "docs\PATCH_NOTE.md" (
        for /f "tokens=*" %%v in ('powershell -NoProfile -Command "if(Get-Content docs\PATCH_NOTE.md -Raw -ErrorAction SilentlyContinue -match '\(v?([0-9.]+)\)'){ $matches[1] }" 2^>nul') do set "APP_VER=%%v"
    )
)
if "%APP_VER%"=="" (
    echo ERROR: Failed to resolve version from package.json or docs/PATCH_NOTE.md.
    exit /b 1
)

title Grid IP Scanner2 v%APP_VER% - Automated Multi-Folder Builder
color 0B
cls

echo ======================================================================
echo       GRID IP SCANNER2 v%APP_VER% - AUTOMATED MULTI-FOLDER BUILDER       
echo ======================================================================
echo.

:: STEP 0: Configure port setting (Interactive custom port input)
echo [*] STEP 0: Configure local server / communication port...
echo Please enter the port number for local communication (Default: 3031):
set /p PORT_INPUT="Enter Port Number (Default: 3031): "
if "%PORT_INPUT%"=="" set PORT_INPUT=3031
echo [OK] Custom port selected: %PORT_INPUT%
echo.

:: Step 1: Check Node.js installation
echo [1/6] Checking Node.js environment...
where node >nul 2>nul
if %errorlevel% neq 0 (
    color 0C
    echo ERROR: Node.js was not found in your system PATH.
    echo Please install Node.js from https://nodejs.org/ first.
    echo.
    goto FAILED
)
node --version
echo Node.js is present.
echo.

:: Step 2: Install dependencies if missing
echo [2/6] Verifying node_modules dependencies...
if not exist "node_modules\" (
    echo node_modules directory not found. Running dependency installation...
    call npm install
    if %errorlevel% neq 0 (
        color 0C
        echo ERROR: 'npm install' failed. Please check your internet connection.
        goto FAILED
    )
) else (
    echo node_modules folder already exists. Skipping npm install.
)
echo.

:: Step 2.5: Verify Inno Setup (ISCC.exe) environment
echo [2.5/6] Checking Inno Setup 6 Compiler (ISCC.exe)...
set "ISCC_DETECTED="
where iscc >nul 2>nul
if %errorlevel% equ 0 set "ISCC_DETECTED=iscc"
if "%ISCC_DETECTED%"=="" if exist "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" set "ISCC_DETECTED=C:\Program Files (x86)\Inno Setup 6\ISCC.exe"
if "%ISCC_DETECTED%"=="" if exist "C:\Program Files\Inno Setup 6\ISCC.exe" set "ISCC_DETECTED=C:\Program Files\Inno Setup 6\ISCC.exe"
if "%ISCC_DETECTED%"=="" if not "%LOCALAPPDATA%"=="" if exist "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" set "ISCC_DETECTED=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"

if defined ISCC_DETECTED (
    echo   [OK] Inno Setup 6 detected: !ISCC_DETECTED!
) else (
    echo   [!] Inno Setup 6 not found in PATH or standard Program Files.
    echo       Official 8-step wizard requires Inno Setup 6: https://jrsoftware.org/isdl.php
    echo       Fallback to Go-based setup builder if ISCC is not installed.
)
echo.

:: Step 3: Synchronize versions across all project targets
echo [3/6] Synchronizing Semantic Versions across SSOT targets...
call node scripts\sync-version.js
echo.

:: Step 3.5: Compile Native Acceleration DLL Modules
if not exist "native_dll\build_all_dlls.bat" goto SKIP_NATIVE_DLL
echo [3.5/6] Building Native Acceleration DLL Modules (12 Modular DLL Targets)...
pushd native_dll
call build_all_dlls.bat
popd
if exist "native_dll\*.dll" (
    copy /Y native_dll\*.dll .\ >nul 2>nul
)
set "READY_DLL_COUNT=0"
for %%F in (grid_probe_engine.dll grid_port_iocp.dll grid_discovery.dll grid_oui_trie.dll grid_banner_grabber.dll grid_pcap_analyzer.dll grid_fingerprint_engine.dll grid_topology_guard.dll grid_net_driver.dll grid_vault_driver.dll oui_validator.dll secure_vault.dll) do (
    if exist "%%F" set /a READY_DLL_COUNT+=1
)
echo [*] Verified !READY_DLL_COUNT! / 12 Native Acceleration DLLs present in root directory.
echo.
:SKIP_NATIVE_DLL

:: Step 4: Build Windows Executable and trigger Multi-Folder Packaging
echo [4/6] Building React Web UI, Standalone Executable, and Distribution Folders...
set "BUILD_EDITION=community"
if /I "%EDITION%"=="commercial" (
    set "BUILD_EDITION=commercial"
) else if /I "%VITE_EDITION%"=="commercial" (
    set "BUILD_EDITION=commercial"
) else if /I "%EDITION%"=="community" (
    set "BUILD_EDITION=community"
) else if /I "%VITE_EDITION%"=="community" (
    set "BUILD_EDITION=community"
) else if exist "commercial\frontend\index.ts" (
    if exist "commercial\backend\license_guard.go" (
        set "BUILD_EDITION=commercial"
    )
)
set "VITE_EDITION=%BUILD_EDITION%"
echo Rebuilding frontend and backend (%VITE_EDITION%) with Port: %PORT_INPUT%...
set VITE_PORT=%PORT_INPUT%

call node build-win.js
if %errorlevel% neq 0 (
    color 0C
    echo.
    echo ERROR: Windows binary compilation failed during execution.
    goto FAILED
)

:: Step 4.5: Automatically apply Self-Signed Digital Signature to built executables
echo.
echo [4.5/6] Applying Self-Signed Digital Signature to built binaries...
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\sign-binary.ps1
echo.

:: Step 5: Multi-Folder Distribution Verification
echo.
echo [5/6] Verifying all generated distribution folder outputs...
set "DIST_BASE=dist_releases\v%APP_VER%"

if exist "%DIST_BASE%\unpacked\" (
    echo   [OK] Unpacked Multi-File Folder : %DIST_BASE%\unpacked\
) else (
    echo   [!] Warning: Unpacked multi-file folder missing.
)

if exist "%DIST_BASE%\portable\" (
    echo   [OK] Portable Executable Folder : %DIST_BASE%\portable\
) else (
    echo   [!] Warning: Portable folder missing.
)

if exist "%DIST_BASE%\installer\" (
    echo   [OK] Inno Setup Installer Folder: %DIST_BASE%\installer\
) else (
    echo   [!] Note: Inno Setup compiler folder: %DIST_BASE%\installer\
)

if exist "%DIST_BASE%\mobile\" (
    echo   [OK] Mobile PWA / Android Folder: %DIST_BASE%\mobile\
)

if exist "%DIST_BASE%\build_manifest.json" (
    echo   [OK] SHA256 Build Manifest File : %DIST_BASE%\build_manifest.json
)

if exist "dist_releases\build_history\" (
    echo   [OK] Build History Directory    : dist_releases\build_history\
)

color 0A
echo.
echo ======================================================================
echo SUCCESS: Grid IP Scanner2 v%APP_VER% Multi-Folder Distribution Complete!
echo Location: %CD%\dist_releases\v%APP_VER%\
echo ======================================================================
echo.
goto SUCCESS

:FAILED
echo.
echo ======================================================================
echo                         BUILD PROCESS FAILED                          
echo ======================================================================
echo Please review the errors printed above.
echo.
pause
exit /b 1

:SUCCESS
echo Press any key to exit.
pause >nul
exit /b 0
