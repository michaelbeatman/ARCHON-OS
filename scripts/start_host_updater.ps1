$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

$envFile = Join-Path $RepoRoot ".env"
$hasSecret = $false
if (Test-Path $envFile) {
    $hasSecret = [bool](Select-String -Path $envFile -Pattern "^ARCHON_HOST_UPDATER_SECRET=.+" -Quiet)
}
if (-not $hasSecret -and -not $env:ARCHON_HOST_UPDATER_SECRET) {
    $bytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $secret = [BitConverter]::ToString($bytes).Replace("-", "").ToLowerInvariant()
    Add-Content -Path $envFile -Value "`nARCHON_HOST_UPDATER_SECRET=$secret"
    Write-Host "[Host-Updater] Neues ARCHON_HOST_UPDATER_SECRET in .env eingetragen."
}

$pyCandidates = @(
    (Join-Path $RepoRoot ".venv\Scripts\python.exe"),
    (Join-Path $RepoRoot "venv\Scripts\python.exe")
)
$py = $pyCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $py) {
    $cmd = Get-Command python -ErrorAction SilentlyContinue | Where-Object { $_.Source -notlike "*\Microsoft\WindowsApps\*" } | Select-Object -First 1
    if ($cmd) { $py = $cmd.Source }
}
if (-not $py) {
    $cmd = Get-Command py -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { $py = $cmd.Source }
}
if (-not $py) {
    throw "Kein gueltiges Python gefunden (.venv\Scripts\python.exe fehlt)."
}

if (-not $env:ARCHON_HOST_UPDATER_BIND) {
    $env:ARCHON_HOST_UPDATER_BIND = "127.0.0.1"
}
Write-Host "[Host-Updater] Nutze Python: $py (Bind: $env:ARCHON_HOST_UPDATER_BIND)"
& $py (Join-Path $PSScriptRoot "host_updater_daemon.py")
