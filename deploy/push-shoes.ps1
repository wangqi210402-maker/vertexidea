# Sync the current git HEAD to the live host and publish with a matched release stamp.
#
#   pwsh -File deploy/push-shoes.ps1
#   pwsh -File deploy/push-shoes.ps1 -Migrations @('packages/db/migrations/0020_sms_settings.sql')
#
# Requires SSH host alias `mainland` (ddideo.com). FAIL path: bare `vite build` on the host without this script.
param(
  [string]$RepoRoot = "",
  [string]$SshHost = "mainland",
  [string[]]$Migrations = @()
)

$ErrorActionPreference = "Stop"

if (-not $RepoRoot) {
  $RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
}

Set-Location $RepoRoot

$tar = Join-Path $env:TEMP "vi-src.tar"
$remoteCmd = Join-Path $env:TEMP "vi-remote-publish.sh"
if (Test-Path $tar) { Remove-Item $tar -Force }
if (Test-Path $remoteCmd) { Remove-Item $remoteCmd -Force }

Write-Host "ARCHIVE $RepoRoot -> $tar"
git archive --format=tar --output=$tar HEAD
if (-not (Test-Path $tar)) { throw "git archive failed" }

$migLine = ""
if ($Migrations.Count -gt 0) {
  $quoted = $Migrations | ForEach-Object { "'" + ($_ -replace "'", "'\''") + "'" }
  $migLine = ($quoted -join " ")
}

@(
  "#!/usr/bin/env bash"
  "set -euo pipefail"
  "cd /opt/vertexidea"
  "tar -xf /tmp/vi-src.tar"
  "rm -f /tmp/vi-src.tar"
  "test -f deploy/remote-publish.sh"
  "sed -i 's/\r`$//' deploy/remote-publish.sh"
  "bash deploy/remote-publish.sh $migLine"
) | Set-Content -Path $remoteCmd -Encoding ascii

Write-Host "UPLOAD archive + publish script"
scp -o ConnectTimeout=30 $tar "${SshHost}:/tmp/vi-src.tar"
scp -o ConnectTimeout=30 $remoteCmd "${SshHost}:/tmp/vi-remote-publish.sh"

Write-Host "PUBLISH on $SshHost"
ssh -o ConnectTimeout=30 $SshHost "sed -i 's/\r`$//' /tmp/vi-remote-publish.sh; bash /tmp/vi-remote-publish.sh"

Remove-Item $tar, $remoteCmd -Force -ErrorAction SilentlyContinue
Write-Host "DONE"
