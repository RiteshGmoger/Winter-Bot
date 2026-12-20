#Requires -Version 5.1
<#
  PAI One-Command Windows Installer (x64 Windows 10 / 11)
  Run from PowerShell:
    irm https://riteshgmoger.github.io/PAI/install.ps1 | iex
  Or locally after downloading PAI-Windows.zip into Downloads:
    powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
#>
param(
    [string] $SourceUrl = $env:PAI_DOWNLOAD_URL,
    [switch] $Repair
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$expectedExeSha = '256375c6de4e9911bfa0eb775b29921091b328dd96b5f43dda9e0f18c33832aa'
$defaultZipUrl = 'https://github.com/RiteshGmoger/PAI/releases/latest/download/PAI-Windows.zip'
$defaultExeUrl = 'https://github.com/RiteshGmoger/PAI/releases/latest/download/PAI_0.1.60_x64-setup.exe'

$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($env:OS -ne 'Windows_NT' -or $arch -ne 'AMD64') {
    throw 'PAI for Windows requires 64-bit (x64) Windows 10 or Windows 11.'
}

Write-Host ''
Write-Host '  PAI · Personal AI Assistant (v0.1.60)' -ForegroundColor Cyan
Write-Host '  Checking local downloads and preparing installation...' -ForegroundColor Gray

$freeBytes = (Get-PSDrive -Name ($env:TEMP.Substring(0, 1)) -ErrorAction SilentlyContinue).Free
if ($freeBytes -and $freeBytes -lt 2GB) {
    throw 'Less than 2 GB of free disk space in TEMP. Free up disk space and run setup again.'
}

function Test-ValidZip([string] $Path) {
    $item = Get-Item -LiteralPath $Path -ErrorAction SilentlyContinue
    if (-not $item -or $item.Length -lt 1048576) { return $false }
    $stream = [IO.File]::OpenRead($Path)
    try {
        $buf = New-Object byte[] 4
        if ($stream.Read($buf, 0, 4) -lt 4) { return $false }
        return ($buf[0] -eq 0x50 -and $buf[1] -eq 0x4B -and $buf[2] -eq 0x03 -and $buf[3] -eq 0x04)
    } finally {
        $stream.Dispose()
    }
}

function Expand-ZipFast([string] $ZipPath, [string] $OutDir) {
    try {
        Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction Stop
        [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path -LiteralPath $ZipPath).Path, $OutDir)
    } catch {
        Expand-Archive -LiteralPath $ZipPath -DestinationPath $OutDir -Force
    }
}

$tempRoot = Join-Path ([IO.Path]::GetTempPath()) ('PAI-install-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null

try {
    $downloads = Join-Path $HOME 'Downloads'
    $partial = Get-ChildItem -LiteralPath $downloads -Filter 'PAI-Windows.zip.*' -ErrorAction SilentlyContinue |
        Where-Object { $_.Extension -in '.crdownload', '.part', '.partial' } | Select-Object -First 1
    if ($partial) {
        throw "PAI-Windows.zip is still downloading in your browser ($($partial.Name)). Wait for the download to finish, then run this command again."
    }

    $localZip = @(
        (Join-Path (Get-Location) 'PAI-Windows.zip'),
        (Join-Path $downloads 'PAI-Windows.zip')
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1

    $localExe = @(
        (Join-Path (Get-Location) 'PAI_0.1.60_x64-setup.exe'),
        (Join-Path (Get-Location) 'Windows\PAI_0.1.60_x64-setup.exe'),
        (Join-Path $downloads 'PAI_0.1.60_x64-setup.exe')
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1

    $localScript = @(
        (Join-Path (Get-Location) 'Windows\Install-PAI.ps1'),
        (Join-Path (Get-Location) 'Install-PAI.ps1')
    ) | Where-Object { (Test-Path -LiteralPath $_ -PathType Leaf) -and (Test-Path -LiteralPath (Join-Path (Split-Path $_ -Parent) 'SHA256.txt')) } | Select-Object -First 1

    if ($localScript) {
        Write-Host "  Found extracted PAI installer at $localScript" -ForegroundColor Green
        $argsList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $localScript)
        if ($Repair) { $argsList += '-Repair' }
        & powershell.exe @argsList
        if ($LASTEXITCODE) { throw 'PAI setup reported an error.' }
        return
    }

    if (-not $localZip -and -not $localExe) {
        $urls = @()
        if ($SourceUrl) { $urls += $SourceUrl }
        $urls += @($defaultZipUrl, $defaultExeUrl)
        foreach ($u in $urls) {
            $isZip = $u -match '\.zip($|\?)'
            $dest = Join-Path $tempRoot ($(if ($isZip) { 'PAI-Windows.zip' } else { 'PAI_0.1.60_x64-setup.exe' }))
            try {
                Write-Host "  Downloading $u ..." -ForegroundColor Cyan
                Invoke-WebRequest -Uri $u -OutFile $dest -UseBasicParsing
                if ($isZip) { $localZip = $dest } else { $localExe = $dest }
                break
            } catch {
                Remove-Item -LiteralPath $dest -Force -ErrorAction SilentlyContinue
            }
        }
    }

    if ($localZip) {
        if (-not (Test-ValidZip $localZip)) {
            throw "The file at $localZip is incomplete or not a valid ZIP archive. Re-download PAI-Windows.zip and try again."
        }
        Write-Host "  Extracting $localZip ..." -ForegroundColor Cyan
        $extractDir = Join-Path $tempRoot 'extracted'
        Expand-ZipFast $localZip $extractDir
        $script = Get-ChildItem -LiteralPath $extractDir -Recurse -Filter 'Install-PAI.ps1' | Select-Object -First 1
        if (-not $script) { throw 'Install-PAI.ps1 was not found inside PAI-Windows.zip.' }
        Get-ChildItem -LiteralPath $script.DirectoryName -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue
        $argsList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $script.FullName)
        if ($Repair) { $argsList += '-Repair' }
        & powershell.exe @argsList
        if ($LASTEXITCODE) { throw 'PAI setup failed.' }
        Write-Host '  PAI is installed and opening now!' -ForegroundColor Green
        return
    }

    if ($localExe) {
        Write-Host '  Verifying SHA-256 checksum...' -ForegroundColor Cyan
        $actualSha = (Get-FileHash -LiteralPath $localExe -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actualSha -ne $expectedExeSha) {
            throw "SHA-256 mismatch for installer (expected $expectedExeSha, got $actualSha)."
        }
        Write-Host '  Running PAI setup...' -ForegroundColor Cyan
        $proc = Start-Process -FilePath $localExe -ArgumentList '/S' -Wait -PassThru
        if ($proc.ExitCode -ne 0) { throw "PAI installer exited with code $($proc.ExitCode)." }
        $appExe = Join-Path $env:LOCALAPPDATA 'PAI\pai.exe'
        if (Test-Path -LiteralPath $appExe) {
            Start-Process -FilePath $appExe -ArgumentList '--panel'
        }
        Write-Host '  PAI is installed and opening now!' -ForegroundColor Green
        return
    }

    throw 'Could not find PAI-Windows.zip in Downloads or download it automatically. Download PAI-Windows.zip from the website into Downloads and run this command again.'
} finally {
    if (Test-Path -LiteralPath $tempRoot) {
        Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}
