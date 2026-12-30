@echo off
setlocal enabledelayedexpansion
:: ======================================================================
:: Grid IP Scanner2 - Automated Real-Time GitHub Releases Updater
:: Developer: AhBiYout | GitHub Account / Namespace: AhBiYout-all
:: Repository: grid-ip-scanner2
:: Copyright (c) 2026 AhBiYout. All rights reserved.
:: ======================================================================

title Grid IP Scanner2 - Auto Updater
color 0B
cls

echo ======================================================================
echo       GRID IP SCANNER2 - AUTOMATED GITHUB RELEASES UPDATER
echo       Developer: AhBiYout  ^|  Target: AhBiYout-all/grid-ip-scanner2
echo ======================================================================
echo.

:: 1. Extract local current version (script-relative package.json first, then CWD)
set "LOCAL_VER="
set "PKG_JSON=%~dp0..\package.json"
if not exist "%PKG_JSON%" set "PKG_JSON=package.json"
where node >nul 2>nul
if %errorlevel% equ 0 (
    if exist "%PKG_JSON%" (
        for /f "usebackq tokens=*" %%v in (`node -p "try{require(process.argv[1]).version||''}catch(e){''}" "%PKG_JSON%" 2^>nul`) do set "LOCAL_VER=%%v"
    )
)
if "%LOCAL_VER%"=="" set LOCAL_VER=2.20.3
echo [*] Local Version : v%LOCAL_VER%
echo [*] Checking GitHub Releases API (AhBiYout-all/grid-ip-scanner2)...
echo.

:: 2. Query GitHub Releases API via PowerShell with TLS 1.2 and SemVer comparison
set "PS_CHECK=[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12; $ErrorActionPreference='Stop'; function Parse-Ver($s){ $c = (($s -replace '^[vV]+','').Trim() -split '\+')[0]; $d = $c.IndexOf('-'); $core = if($d -ge 0){ $c.Substring(0,$d) } else { $c }; $pre = if($d -ge 0){ $c.Substring($d+1).Split('.') | Where-Object { $_ -ne '' } } else { @() }; $nums = @($core.Split('.') | ForEach-Object { if($_ -match '^(\d+)'){ [int]$matches[1] } else { 0 } }); return @{ Core=$nums; Pre=$pre } }; function Cmp-Ver($a,$b){ $va=Parse-Ver $a; $vb=Parse-Ver $b; $len=[Math]::Max($va.Core.Count,$vb.Core.Count); for($i=0;$i -lt $len;$i++){ $n1=if($i -lt $va.Core.Count){$va.Core[$i]}else{0}; $n2=if($i -lt $vb.Core.Count){$vb.Core[$i]}else{0}; if($n1 -gt $n2){return 1}; if($n1 -lt $n2){return -1} }; if($va.Pre.Count -eq 0 -and $vb.Pre.Count -eq 0){return 0}; if($va.Pre.Count -eq 0){return 1}; if($vb.Pre.Count -eq 0){return -1}; $plen=[Math]::Max($va.Pre.Count,$vb.Pre.Count); for($i=0;$i -lt $plen;$i++){ if($i -ge $va.Pre.Count){return -1}; if($i -ge $vb.Pre.Count){return 1}; $p1=$va.Pre[$i]; $p2=$vb.Pre[$i]; if($p1 -eq $p2){continue}; $is1=($p1 -match '^\d+$'); $is2=($p2 -match '^\d+$'); if($is1 -and $is2){ if([int]$p1 -gt [int]$p2){return 1}; if([int]$p1 -lt [int]$p2){return -1} } elseif($is1 -ne $is2){ if($is1){return -1} else {return 1} } else { if($p1 -gt $p2){return 1} else {return -1} } }; return 0 }; try { $res = Invoke-RestMethod -Uri 'https://api.github.com/repos/AhBiYout-all/grid-ip-scanner2/releases/latest' -Headers @{'User-Agent'='Grid-IP-Scanner2-Updater';'Accept'='application/vnd.github.v3+json'} -TimeoutSec 15; $tag = (([string]$res.tag_name) -replace '^[vV]+','').Trim(); if(-not $tag){ throw 'Empty release tag_name' }; [Console]::WriteLine('TAG:' + $tag); [Console]::WriteLine('CMP:' + (Cmp-Ver $tag $env:LOCAL_VER)); } catch { [Console]::WriteLine('ERR:' + $_.Exception.Message) }"

set "REMOTE_TAG="
set "VER_CMP="
set "CHECK_ERR="

for /f "usebackq tokens=1,* delims=:" %%a in (`powershell -NoProfile -NonInteractive -Command "%PS_CHECK%" 2^>nul`) do (
    if "%%a"=="TAG" set "REMOTE_TAG=%%b"
    if "%%a"=="CMP" set "VER_CMP=%%b"
    if "%%a"=="ERR" set "CHECK_ERR=%%b"
)

if defined CHECK_ERR (
    echo [!] Note: GitHub API query returned: !CHECK_ERR!
)

if "%REMOTE_TAG%"=="" (
    color 0E
    echo [i] No published releases found on GitHub repository yet or API/network error occurred.
    echo     GitHub Repository: https://github.com/AhBiYout-all/grid-ip-scanner2/releases
    echo     Current local version: v%LOCAL_VER%
    echo.
    pause
    exit /b 0
)

echo [*] Remote Version: v%REMOTE_TAG%
echo.

if "%VER_CMP%"=="0" (
    color 0A
    echo ======================================================================
    echo [OK] Grid IP Scanner2 is already at the latest version v%LOCAL_VER%!
    echo ======================================================================
    echo.
    pause
    exit /b 0
)

if "%VER_CMP%"=="-1" (
    color 0E
    echo ======================================================================
    echo [OK] Local version v%LOCAL_VER% is newer than latest release v%REMOTE_TAG%.
    echo      Downgrade skipped.
    echo ======================================================================
    echo.
    pause
    exit /b 0
)

color 0A
echo ======================================================================
echo [UPDATE AVAILABLE] A new version is available: v%REMOTE_TAG%!
echo ======================================================================
echo.
echo Select download option:
echo   [1] Download Windows Portable (.exe)
echo   [2] Download Windows Official Installer (Setup.exe)
echo   [3] Download Android Mobile APK (.apk)
echo   [4] Open GitHub Releases in Browser
echo   [5] Cancel
echo.

set /p CHOICE="Enter choice (1-5): "
if "%CHOICE%"=="1" goto DOWNLOAD_PORTABLE
if "%CHOICE%"=="2" goto DOWNLOAD_INSTALLER
if "%CHOICE%"=="3" goto DOWNLOAD_APK
if "%CHOICE%"=="4" goto OPEN_BROWSER
goto EXIT

:DOWNLOAD_PORTABLE
echo.
echo [*] Downloading Grid IP Scanner2 v%REMOTE_TAG% Portable...
powershell -NoProfile -NonInteractive -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12; $ErrorActionPreference='Stop'; $allowed=@('github.com','objects.githubusercontent.com','release-assets.githubusercontent.com','github-releases.githubusercontent.com'); try { $headers=@{'User-Agent'='Grid-IP-Scanner2-Updater';'Accept'='application/vnd.github.v3+json'}; $res=Invoke-RestMethod -Uri 'https://api.github.com/repos/AhBiYout-all/grid-ip-scanner2/releases/latest' -Headers $headers -TimeoutSec 20; $asset=$res.assets | Where-Object { $_.name -like '*Portable*.exe' } | Select-Object -First 1; if(-not $asset){ $asset=$res.assets | Where-Object { $_.name -like '*.exe' -and $_.name -notlike '*Setup*' } | Select-Object -First 1 }; if($asset){ $u=[Uri]$asset.browser_download_url; if($u.Scheme -ne 'https' -or $allowed -notcontains $u.Host.ToLower()){ throw ('Untrusted asset host: ' + $u.Host) }; $outName=[IO.Path]::GetFileName([string]$asset.name); Write-Host ('Downloading ' + $outName); Invoke-WebRequest -UseBasicParsing -Uri $u.AbsoluteUri -Headers @{'User-Agent'='Grid-IP-Scanner2-Updater'} -OutFile $outName -TimeoutSec 180; $fullPath=(Resolve-Path $outName).Path; $fi=Get-Item -LiteralPath $fullPath; $fs=[IO.File]::OpenRead($fullPath); try { $b1=$fs.ReadByte(); $b2=$fs.ReadByte() } finally { $fs.Dispose() }; if($fi.Length -le 65536 -or $b1 -ne 0x4D -or $b2 -ne 0x5A){ Remove-Item -LiteralPath $fullPath -Force -ErrorAction SilentlyContinue; throw 'Downloaded file is not a valid Windows executable' }; Write-Host ('Download complete: ' + $outName) } else { Write-Host 'Portable exe asset not found, opening release page...'; Start-Process 'https://github.com/AhBiYout-all/grid-ip-scanner2/releases' } } catch { Write-Host ('Download failed: ' + $_.Exception.Message) }"
echo.
pause
goto EXIT

:DOWNLOAD_INSTALLER
echo.
echo [*] Downloading Grid IP Scanner2 v%REMOTE_TAG% Setup Installer...
powershell -NoProfile -NonInteractive -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12; $ErrorActionPreference='Stop'; $allowed=@('github.com','objects.githubusercontent.com','release-assets.githubusercontent.com','github-releases.githubusercontent.com'); try { $headers=@{'User-Agent'='Grid-IP-Scanner2-Updater';'Accept'='application/vnd.github.v3+json'}; $res=Invoke-RestMethod -Uri 'https://api.github.com/repos/AhBiYout-all/grid-ip-scanner2/releases/latest' -Headers $headers -TimeoutSec 20; $asset=$res.assets | Where-Object { $_.name -like '*Setup*.exe' } | Select-Object -First 1; if($asset){ $u=[Uri]$asset.browser_download_url; if($u.Scheme -ne 'https' -or $allowed -notcontains $u.Host.ToLower()){ throw ('Untrusted asset host: ' + $u.Host) }; $outName=[IO.Path]::GetFileName([string]$asset.name); Write-Host ('Downloading ' + $outName); Invoke-WebRequest -UseBasicParsing -Uri $u.AbsoluteUri -Headers @{'User-Agent'='Grid-IP-Scanner2-Updater'} -OutFile $outName -TimeoutSec 180; $fullPath=(Resolve-Path $outName).Path; $fi=Get-Item -LiteralPath $fullPath; $fs=[IO.File]::OpenRead($fullPath); try { $b1=$fs.ReadByte(); $b2=$fs.ReadByte() } finally { $fs.Dispose() }; if($fi.Length -le 65536 -or $b1 -ne 0x4D -or $b2 -ne 0x5A){ Remove-Item -LiteralPath $fullPath -Force -ErrorAction SilentlyContinue; throw 'Downloaded installer is not a valid Windows executable' }; Write-Host 'Download complete. Running silent upgrade...'; Start-Process -FilePath $fullPath -ArgumentList '/VERYSILENT','/NORESTART','/SUPPRESSMSGBOXES','/AUTOUPDATE' -Verb RunAs -Wait } else { Write-Host 'Setup asset not found, opening release page...'; Start-Process 'https://github.com/AhBiYout-all/grid-ip-scanner2/releases' } } catch { Write-Host ('Download failed: ' + $_.Exception.Message) }"
echo.
pause
goto EXIT

:DOWNLOAD_APK
echo.
echo [*] Downloading Grid IP Scanner2 v%REMOTE_TAG% Android APK...
powershell -NoProfile -NonInteractive -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12; $ErrorActionPreference='Stop'; $allowed=@('github.com','objects.githubusercontent.com','release-assets.githubusercontent.com','github-releases.githubusercontent.com'); try { $headers=@{'User-Agent'='Grid-IP-Scanner2-Updater';'Accept'='application/vnd.github.v3+json'}; $res=Invoke-RestMethod -Uri 'https://api.github.com/repos/AhBiYout-all/grid-ip-scanner2/releases/latest' -Headers $headers -TimeoutSec 20; $asset=$res.assets | Where-Object { $_.name -like '*.apk' } | Select-Object -First 1; if($asset){ $u=[Uri]$asset.browser_download_url; if($u.Scheme -ne 'https' -or $allowed -notcontains $u.Host.ToLower()){ throw ('Untrusted asset host: ' + $u.Host) }; $outName=[IO.Path]::GetFileName([string]$asset.name); Write-Host ('Downloading ' + $outName); Invoke-WebRequest -UseBasicParsing -Uri $u.AbsoluteUri -Headers @{'User-Agent'='Grid-IP-Scanner2-Updater'} -OutFile $outName -TimeoutSec 180; $fi=Get-Item -LiteralPath (Resolve-Path $outName).Path; if($fi.Length -le 65536){ Remove-Item -LiteralPath $fi.FullName -Force -ErrorAction SilentlyContinue; throw 'Downloaded APK is incomplete' }; Write-Host ('Download complete: ' + $outName) } else { Write-Host 'Android APK not found, opening release page...'; Start-Process 'https://github.com/AhBiYout-all/grid-ip-scanner2/releases' } } catch { Write-Host ('Download failed: ' + $_.Exception.Message) }"
echo.
pause
goto EXIT

:OPEN_BROWSER
start "" "https://github.com/AhBiYout-all/grid-ip-scanner2/releases"
goto EXIT

:EXIT
exit /b 0
