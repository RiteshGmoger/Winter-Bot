@echo off
setlocal
title PAI - One-Click Windows Installer
echo.
echo   PAI - Personal AI Assistant (v0.1.60)
echo   Locating PAI-Windows.zip in Downloads (or fetching latest package)...
echo.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12; " ^
  "$here = '%~dp0'.TrimEnd('\'); $dl = Join-Path $HOME 'Downloads'; " ^
  "$part = Get-ChildItem -LiteralPath $dl -Filter 'PAI-Windows.zip.*' -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in '.crdownload','.part','.partial' } | Select-Object -First 1; " ^
  "if ($part) { throw ('PAI-Windows.zip is still downloading (' + $part.Name + '). Wait for it to finish.') }; " ^
  "$ps1 = @(Join-Path $here 'Windows\Install-PAI.ps1', Join-Path $here 'Install-PAI.ps1') | Where-Object { (Test-Path -LiteralPath $_) -and (Test-Path -LiteralPath (Join-Path (Split-Path $_ -Parent) 'SHA256.txt')) } | Select-Object -First 1; " ^
  "if ($ps1) { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $ps1; exit $LASTEXITCODE }; " ^
  "$zip = @(Join-Path $here 'PAI-Windows.zip', Join-Path $dl 'PAI-Windows.zip') | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1; " ^
  "$tmp = Join-Path $env:TEMP ('PAI-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Path $tmp -Force | Out-Null; " ^
  "try { " ^
  "  if (-not $zip) { $zip = Join-Path $tmp 'PAI-Windows.zip'; Write-Host '  Downloading PAI-Windows.zip...'; Invoke-WebRequest -Uri 'https://github.com/RiteshGmoger/PAI/releases/latest/download/PAI-Windows.zip' -OutFile $zip -UseBasicParsing }; " ^
  "  Write-Host ('  Extracting ' + $zip + ' ...'); Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path -LiteralPath $zip).Path, (Join-Path $tmp 'out')); " ^
  "  $run = Get-ChildItem (Join-Path $tmp 'out') -Recurse -Filter 'Install-PAI.ps1' | Select-Object -First 1; " ^
  "  if (-not $run) { throw 'Install-PAI.ps1 missing from archive.' }; " ^
  "  Get-ChildItem -LiteralPath $run.DirectoryName -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue; " ^
  "  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $run.FullName; exit $LASTEXITCODE " ^
  "} finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }"
if errorlevel 1 (
    echo.
    echo   Setup could not finish. Make sure PAI-Windows.zip is in your Downloads folder and try again.
    pause
    exit /b 1
)
