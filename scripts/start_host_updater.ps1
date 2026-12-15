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

$py = if (Get-Command py -ErrorAction SilentlyContinue) { "py" } else { "python" }
& $py (Join-Path $PSScriptRoot "host_updater_daemon.py")
