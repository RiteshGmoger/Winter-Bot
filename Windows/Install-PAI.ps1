#Requires -Version 5.1
param([switch] $Repair)

$ErrorActionPreference = 'Stop'
$uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\PAI'
$coreFiles = @('pai.exe', 'pai-node.exe', 'pai-hands.exe', 'pai-voice.exe',
    'sidecar\sidekick.mjs', 'sidecar\agentrun.mjs', 'onnxruntime.dll',
    'msvcp140.dll', 'msvcp140_1.dll', 'vcruntime140.dll', 'vcruntime140_1.dll')
$model = 'models\parakeet-tdt-0.6b-v3-int8'
$offlineFiles = @("$model\ready.json", "$model\encoder-model.int8.onnx",
    "$model\decoder_joint-model.int8.onnx", "$model\vocab.txt")

function Get-WebView2Version {
    $path = 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
    $versions = foreach ($hive in 'LocalMachine', 'CurrentUser') {
        foreach ($view in 'Registry32', 'Registry64') {
            $root = [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive, $view)
            try {
                $key = $root.OpenSubKey($path)
                if ($null -eq $key) { continue }
                try {
                    $version = $null
                    if ([version]::TryParse([string] $key.GetValue('pv'), [ref] $version) -and $version -gt [version] '0.0.0.0') {
                        $version
                    }
                } finally {
                    $key.Dispose()
                }
            } finally {
                $root.Dispose()
            }
        }
    }
    $versions | Sort-Object -Descending | Select-Object -First 1
}

function Get-PaiRegistration {
    $entry = Get-ItemProperty -LiteralPath $uninstallKey -ErrorAction SilentlyContinue
    $location = Join-Path $env:LOCALAPPDATA 'PAI'
    if ($entry.InstallLocation) { $location = $entry.InstallLocation.Trim('"') }
    $version = $null
    [void] [version]::TryParse([string] $entry.DisplayVersion, [ref] $version)
    [pscustomobject] @{ Location = $location; Version = $version }
}

function Test-PaiFiles([string] $Location, [string[]] $Files) {
    foreach ($name in $Files) {
        if (-not (Test-Path -LiteralPath (Join-Path $Location $name) -PathType Leaf)) { return $false }
    }
    return $true
}

function Stop-InstalledPai([string] $Location) {
    foreach ($name in 'pai', 'roamies') {
        $app = Join-Path $Location "$name.exe"
        $running = @(Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $app })
        if (-not $running.Count) { continue }
        Start-Process -FilePath $app -ArgumentList '--quit' -WorkingDirectory $Location
        Wait-Process -InputObject $running -Timeout 20 -ErrorAction SilentlyContinue
        if ($running | Where-Object { -not $_.HasExited }) {
            throw 'Quit PAI using its tray menu, then run setup again.'
        }
    }
    foreach ($helper in 'pai-node', 'pai-voice', 'pai-hands') {
        $bin = Join-Path $Location "$helper.exe"
        $orphans = @(Get-Process -Name $helper -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $bin })
        if ($orphans.Count) {
            Stop-Process -InputObject $orphans -Force -ErrorAction SilentlyContinue
            Wait-Process -InputObject $orphans -Timeout 5 -ErrorAction SilentlyContinue
        }
    }
}

function Get-VerifiedInstaller([string] $Name) {
    $path = Join-Path $PSScriptRoot $Name
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw "Missing $Name. Use Extract All on the complete PAI ZIP and try again."
    }
    Unblock-File -LiteralPath $path -ErrorAction SilentlyContinue
    $entry = Select-String -LiteralPath $manifest -Pattern ('^([a-f0-9]{64})  ' + [regex]::Escape($Name) + '$') | Select-Object -First 1
    if (-not $entry -or (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $entry.Matches[0].Groups[1].Value) {
        throw "The SHA-256 check failed for $Name. Get a fresh copy of the PAI ZIP."
    }
    return $path
}

try {
    $architecture = $env:PROCESSOR_ARCHITEW6432
    if (-not $architecture) { $architecture = $env:PROCESSOR_ARCHITECTURE }
    if ($env:OS -ne 'Windows_NT' -or $architecture -ne 'AMD64') {
        throw 'This PAI package requires x64 Windows 10 or 11.'
    }

    $manifest = Join-Path $PSScriptRoot 'SHA256.txt'
    $package = Select-String -LiteralPath $manifest -Pattern '^[a-f0-9]{64}  (PAI_(\d+\.\d+\.\d+)_x64-setup\.exe)$' |
        Sort-Object { [version] $_.Matches[0].Groups[2].Value } -Descending | Select-Object -First 1
    if (-not $package) { throw 'The checksum file does not list a PAI installer.' }
    $packageVersion = [version] $package.Matches[0].Groups[2].Value
    $installed = Get-PaiRegistration
    $complete = Test-PaiFiles $installed.Location ($coreFiles + $offlineFiles)
    $upgrade = -not $installed.Version -or $installed.Version -lt $packageVersion
    $installer = $null
    if ($installed.Version -gt $packageVersion) {
        if (-not (Test-PaiFiles $installed.Location $coreFiles)) {
            throw "PAI $($installed.Version) needs repair. Use the installer for that version."
        }
        Write-Host "PAI $($installed.Version) is already installed."
    } elseif ($upgrade -or $Repair -or -not $complete) {
        $installer = Get-VerifiedInstaller $package.Matches[0].Groups[1].Value
    }

    $webView2 = Get-WebView2Version
    if (-not $webView2) {
        Write-Host 'Installing Microsoft Edge WebView2 from the package. This can take a few minutes.'
        $runtime = Get-VerifiedInstaller 'MicrosoftEdgeWebView2RuntimeInstallerX64.exe'
        $result = Start-Process -FilePath $runtime -ArgumentList '/silent', '/install' -Wait -PassThru
        $webView2 = Get-WebView2Version
        if (-not $webView2) {
            throw "WebView2 setup did not register the runtime (exit code $($result.ExitCode)). See Windows - Start Here.txt."
        }
    }
    Write-Host "WebView2 $webView2 is available."

    if ($installer) {
        Stop-InstalledPai $installed.Location
        Write-Host "Installing PAI $packageVersion for this Windows user."
        $result = Start-Process -FilePath $installer -ArgumentList '/P' -Wait -PassThru
        if ($result.ExitCode -ne 0) {
            throw "PAI setup exited with code $($result.ExitCode). Try the manual installation in Windows - Start Here.txt."
        }
        $installed = Get-PaiRegistration
        if ($installed.Version -ne $packageVersion -or -not (Test-PaiFiles $installed.Location ($coreFiles + $offlineFiles))) {
            throw 'PAI setup could not verify the installed files. Run setup again from the complete ZIP.'
        }
    }

    Write-Host 'Opening PAI. Next time, search for PAI in the Start menu.'
    Start-Process -FilePath (Join-Path $installed.Location 'pai.exe') -WorkingDirectory $installed.Location
    exit 0
} catch {
    Write-Error $_.Exception.Message -ErrorAction Continue
    exit 1
}
