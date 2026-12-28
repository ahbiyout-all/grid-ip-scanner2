@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
REM ==============================================================================
REM Grid IP Scanner2 - Master Native DLLs Automated Multi-Target Builder
REM Compiles the 2 High-Value Native DLL Modules:
REM   1. grid_port_iocp.dll        - IOCP High-Concurrency Port Scanner
REM   2. grid_pcap_analyzer.dll    - Npcap/WinPcap Kernel Packet Analyzer
REM (Note: Probe, discovery, banner grabber, OUI lookup, fingerprinting, and topology guard run in pure Go.)
REM Copyright (c) 2025-2026 AhBiYout. All rights reserved.
REM ==============================================================================

echo ==============================================================================
echo     GRID IP SCANNER2 - MASTER NATIVE DLL MULTI-MODULE COMPILER
echo ==============================================================================
echo.

where gcc >nul 2>nul
if %ERRORLEVEL% EQU 0 goto BUILD_GCC

where cl >nul 2>nul
if %ERRORLEVEL% EQU 0 goto BUILD_MSVC

echo [!] Notice: Neither GCC nor MSVC C-compiler was found in PATH.
echo [*] Native DLL compilation skipped. The application will use high-speed Go runtime fallbacks.
echo.
endlocal
exit /b 0

:BUILD_GCC
echo [*] Compiler: MinGW-w64 GCC detected.
echo.

where g++ >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    set "CXX_CMD=gcc"
) else (
    set "CXX_CMD=g++"
)

echo [1/2] Compiling grid_port_iocp.dll...
gcc -O3 -s -shared -Wall -DBUILDING_GRID_PORT_IOCP -static-libgcc -o grid_port_iocp.dll grid_port_iocp.c -lws2_32 -Wl,--out-implib,libgrid_port_iocp.a
if %ERRORLEVEL% NEQ 0 echo [X] Failed to compile grid_port_iocp.dll

echo [2/2] Compiling grid_pcap_analyzer.dll...
gcc -O3 -s -shared -Wall -DBUILDING_GRID_PCAP_ANALYZER -static-libgcc -o grid_pcap_analyzer.dll grid_pcap_analyzer.c -lws2_32 -liphlpapi -Wl,--out-implib,libgrid_pcap_analyzer.a
if %ERRORLEVEL% NEQ 0 echo [X] Failed to compile grid_pcap_analyzer.dll

goto COPY_AND_FINISH

:BUILD_MSVC
echo [*] Compiler: Microsoft Visual C++ detected.
echo.
cl /O2 /LD /DBUILDING_GRID_PORT_IOCP grid_port_iocp.c /Fe:grid_port_iocp.dll ws2_32.lib
cl /O2 /LD /DBUILDING_GRID_PCAP_ANALYZER grid_pcap_analyzer.c /Fe:grid_pcap_analyzer.dll ws2_32.lib iphlpapi.lib

:COPY_AND_FINISH
echo.
echo [*] Synchronizing compiled DLLs to project root...
copy /Y *.dll ..\ >nul 2>nul
if exist "..\dist_releases" (
    echo [*] Syncing DLLs to dist_releases unpacked folders...
    for /d %%D in (..\dist_releases\v*) do (
        if exist "%%D\unpacked" copy /Y *.dll "%%D\unpacked\" >nul 2>nul
    )
)

echo.
echo [*] Verifying all 2 compiled DLL binaries:
set /a SUCCESS_DLL=0
for %%F in (grid_port_iocp.dll grid_pcap_analyzer.dll) do (
    if exist "%%F" (
        set /a SUCCESS_DLL+=1
        echo   [OK] %%F
    ) else (
        echo   [X] MISSING: %%F
    )
)
echo.
echo [OK] !SUCCESS_DLL! / 2 Native Acceleration DLLs successfully built and deployed.
endlocal
exit /b 0
