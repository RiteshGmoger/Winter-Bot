param(
    [Parameter(Mandatory = $true)]
    [string] $Installer
)

$ErrorActionPreference = 'Stop'
if (Get-Process -Name Notepad,pai -ErrorAction SilentlyContinue) {
    throw 'Close PAI and Notepad before running the installer smoke test.'
}
$install = Start-Process -FilePath (Resolve-Path -LiteralPath $Installer).Path -ArgumentList '/S' -Wait -PassThru
if ($install.ExitCode -ne 0) { throw "The installer exited with code $($install.ExitCode)" }

$app = Join-Path $env:LOCALAPPDATA 'PAI/pai.exe'
if (-not (Test-Path -LiteralPath $app)) { throw "PAI did not install to $app" }
$directory = Split-Path -Parent $app
$required = @('pai-node.exe', 'pai-voice.exe', 'pai-hands.exe', 'sidecar/sidekick.mjs',
    'msvcp140.dll', 'msvcp140_1.dll', 'vcruntime140.dll', 'vcruntime140_1.dll', 'onnxruntime.dll')
foreach ($name in $required) {
    if (-not (Test-Path -LiteralPath (Join-Path $directory $name) -PathType Leaf)) { throw "PAI is missing $name" }
}

$node = Join-Path $directory 'pai-node.exe'
$hands = Join-Path $directory 'pai-hands.exe'
$voice = Join-Path $directory 'pai-voice.exe'
& $node --version
if ($LASTEXITCODE -ne 0) { throw 'The bundled Node runtime failed to start' }
& $hands --self-test
if ($LASTEXITCODE -ne 0) { throw 'The installed desktop helper failed its self-test' }
& $hands --smoke
if ($LASTEXITCODE -ne 0) { throw 'The installed desktop helper could not work with Notepad' }
& $voice --test-ort
if ($LASTEXITCODE -ne 0) { throw 'The installed voice helper could not run ONNX Runtime' }

$data = Join-Path ([System.IO.Path]::GetTempPath()) ('PAI-smoke-' + [guid]::NewGuid())
$oldData = $env:PAI_DATA_DIR
$env:PAI_DATA_DIR = $data
$run = $null
try {
    New-Item -ItemType Directory -Path $data | Out-Null
    $run = Start-Process -FilePath $app -PassThru
    $logs = Join-Path $data 'PAI/Data/logs'
    for ($i = 0; $i -lt 60 -and -not $run.HasExited; $i++) {
        Start-Sleep -Seconds 1
        if (Get-ChildItem $logs -Filter *.log -ErrorAction SilentlyContinue | Select-String -Pattern ' start .*"platform":"win32"' -Quiet) {
            Write-Host 'PAI started its installed sidecar with a new user profile.'
            return
        }
    }
    if (Test-Path $logs) { Get-ChildItem $logs -Filter *.log | Get-Content -Tail 20 }
    throw 'The installed PAI did not start its sidecar'
} finally {
    if ($run -and -not $run.HasExited) { taskkill /PID $run.Id /T /F | Out-Null }
    $env:PAI_DATA_DIR = $oldData
    Remove-Item -LiteralPath $data -Recurse -Force -ErrorAction SilentlyContinue
}
