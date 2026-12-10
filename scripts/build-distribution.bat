@echo off
setlocal enabledelayedexpansion
:: ======================================================================
:: Grid IP Scanner2 - Automated Multi-Folder Distribution Builder
:: Creates isolated build folders under dist_releases/ for each build sequence
:: Copyright (c) 2025-2026 AhBiYout  All rights reserved.
:: ======================================================================

title Grid IP Scanner2 - Multi-Folder Distribution Builder
color 0A
cls

echo ======================================================================
echo       GRID IP SCANNER2 - AUTOMATED DISTRIBUTION PACKAGING PIPELINE   
echo ======================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    color 0C
    echo ERROR: Node.js was not found in system PATH.
    echo Please install Node.js (v18+) and try again.
    pause
    exit /b 1
)

echo [1/3] Synchronizing versions across SSOT targets...
call node scripts\sync-version.js
if %errorlevel% neq 0 (
    color 0C
    echo ERROR: Version synchronization failed!
    pause
    exit /b 1
)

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

echo.
echo [2/3] Building assets, portable exe and installer (%VITE_EDITION%)...
call npm run build
if %errorlevel% neq 0 (
    color 0C
    echo ERROR: Frontend Vite build failed!
    pause
    exit /b 1
)
call node generate-assets.js

echo.
echo [2.5/3] Applying Self-Signed Digital Signature to built executables...
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\sign-binary.ps1

echo.
echo [3/3] Orchestrating multi-folder release outputs (%VITE_EDITION%)...
call node scripts\build-distribution.js

if %errorlevel% equ 0 (
    color 0A
    echo.
    echo ======================================================================
    echo  SUCCESS: All distribution folders generated under dist_releases/
    echo ======================================================================
) else (
    color 0C
    echo.
    echo ======================================================================
    echo  ERROR: Distribution build failed!
    echo ======================================================================
)

echo.
pause
