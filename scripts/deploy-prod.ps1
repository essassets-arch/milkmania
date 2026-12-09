<#
.SYNOPSIS
  One-command production deployment script for Milk Mania (Organic HILLS™).
  Packages clean git HEAD, syncs to Contabo VPS without touching .env,
  removes stale deleted source files, rebuilds Docker services + nginx,
  and verifies all live HTTPS endpoints.

.EXAMPLES
  # Deploy all services (api, admin-web, finance-web, vendor-web, customer-web + nginx)
  .\scripts\deploy-prod.ps1

  # Fast deploy only admin-web and finance-web
  .\scripts\deploy-prod.ps1 -Services admin-web,finance-web

  # Full clean rebuild without Docker cache
  .\scripts\deploy-prod.ps1 -NoCache
#>

[CmdletBinding()]
param(
  [string[]]$Services = @('api', 'admin-web', 'finance-web', 'vendor-web', 'customer-web'),
  [switch]$NoCache,
  [switch]$SkipVerify,
  [string]$VpsHost = $(if ($env:MILKMANIA_VPS_HOST) { $env:MILKMANIA_VPS_HOST } else { 'root@95.111.242.173' }),
  [string]$RemoteDir = '/home/ubuntu/milkmania',
  [string]$LiveBaseUrl = 'https://organic.emperorsmartsolutions.com'
)

$ErrorActionPreference = 'Stop'

# Normalize comma-separated Services if passed as a single string
$ServiceList = @()
foreach ($s in $Services) {
  foreach ($part in ($s -split ',')) {
    $trimmed = $part.Trim()
    if ($trimmed) { $ServiceList += $trimmed }
  }
}

$AllowedServices = @('api', 'admin-web', 'finance-web', 'vendor-web', 'customer-web')
foreach ($svc in $ServiceList) {
  if ($AllowedServices -notcontains $svc) {
    throw "Unknown service '$svc'. Allowed services: $($AllowedServices -join ', ')"
  }
}

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
Push-Location $RepoRoot

$CommitSha = (git rev-parse --short HEAD).Trim()
$ArchiveName = "milkmania-deploy-$CommitSha.tar.gz"
$LocalArchive = Join-Path $RepoRoot $ArchiveName
$RemoteArchive = "/tmp/$ArchiveName"
$RemoteStage = "/tmp/milkmania-stage-$CommitSha"

try {
  Write-Host ""
  Write-Host "=== Milk Mania Production Deploy ===" -ForegroundColor Cyan
  Write-Host "Commit:   $CommitSha"
  Write-Host "Target:   ${VpsHost}:${RemoteDir}"
  Write-Host "Services: $($ServiceList -join ', ') (+ nginx)"
  Write-Host "NoCache:  $($NoCache.IsPresent)"
  Write-Host ""

  $dirty = git status --porcelain
  if ($dirty) {
    Write-Warning "You have uncommitted local changes. Only committed HEAD ($CommitSha) will be deployed."
  }

  # 1. Create clean binary-safe archive from git HEAD (excludes node_modules, .next, .env)
  Write-Host "[1/4] Creating clean archive from git HEAD ($CommitSha)..." -ForegroundColor Yellow
  git archive --format=tar.gz -o $LocalArchive HEAD
  if ($LASTEXITCODE -ne 0) { throw "git archive failed." }

  # 2. Upload archive to VPS
  Write-Host "[2/4] Uploading $ArchiveName to $VpsHost..." -ForegroundColor Yellow
  scp $LocalArchive "${VpsHost}:${RemoteArchive}"
  if ($LASTEXITCODE -ne 0) { throw "scp upload failed." }

  # 3. Extract to staging dir, sync cleanly (deletes stale moved/removed files while preserving .env), build & recreate
  Write-Host "[3/4] Syncing source & rebuilding Docker containers on VPS..." -ForegroundColor Yellow
  $servicesArg = ($ServiceList -join ' ')
  $noCacheArg = if ($NoCache.IsPresent) { '--no-cache' } else { '' }

  $remoteCmd = @"
set -euo pipefail
cd '$RemoteDir'
if [ ! -f .env ]; then
  echo 'ERROR: .env not found in $RemoteDir!' >&2
  exit 1
fi
cp -f .env .env.bak
rm -rf '$RemoteStage'
mkdir -p '$RemoteStage'
tar -xzf '$RemoteArchive' -C '$RemoteStage'
rm -f '$RemoteArchive'

if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete --exclude='.env' --exclude='.env.bak' --exclude='.git' --exclude='uploads' '$RemoteStage/' '$RemoteDir/'
else
  rm -rf apps packages infra scripts
  cp -a '$RemoteStage/.' '$RemoteDir/'
fi
rm -rf '$RemoteStage'

docker compose -f infra/docker-compose.prod.yml --env-file .env build $noCacheArg $servicesArg
docker compose -f infra/docker-compose.prod.yml --env-file .env up -d --force-recreate $servicesArg nginx
echo '=== Container Status ==='
docker compose -f infra/docker-compose.prod.yml --env-file .env ps
"@

  # Normalize CRLF -> LF before sending to Linux bash
  $remoteCmdUnix = $remoteCmd -replace "`r`n", "`n"
  ssh $VpsHost $remoteCmdUnix
  if ($LASTEXITCODE -ne 0) { throw "Remote deployment command failed." }

  # 4. Live HTTPS verification
  if (-not $SkipVerify.IsPresent) {
    Write-Host ""
    Write-Host "[4/4] Verifying live production endpoints..." -ForegroundColor Yellow
    Start-Sleep -Seconds 3
    $checks = @(
      "$LiveBaseUrl/api/v1/health/ready",
      "$LiveBaseUrl/login",
      "$LiveBaseUrl/finance-panel/login",
      "$LiveBaseUrl/vendor/login",
      "$LiveBaseUrl/store"
    )
    $allOk = $true
    foreach ($url in $checks) {
      try {
        $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 15
        Write-Host "  OK  HTTP $($resp.StatusCode) -> $url" -ForegroundColor Green
      } catch {
        $allOk = $false
        Write-Host "  ERR -> $url ($($_.Exception.Message))" -ForegroundColor Red
      }
    }
    if (-not $allOk) {
      Write-Warning "One or more endpoints failed health check. Inspect container logs on VPS."
    }
  }

  Write-Host ""
  Write-Host "Deployment of commit $CommitSha completed!" -ForegroundColor Green
}
finally {
  if (Test-Path $LocalArchive) {
    Remove-Item -Force $LocalArchive -ErrorAction SilentlyContinue
  }
  Pop-Location
}
