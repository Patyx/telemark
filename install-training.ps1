# Telemark training (fork): installs or updates everything and puts a launcher on the Desktop.
# Run in PowerShell:
#   irm https://raw.githubusercontent.com/Patyx/telemark/training-mode/install-training.ps1 | iex
# It installs Git and Node.js with winget when they are missing (Windows may ask for permission),
# pnpm with npm, clones or updates the game in %USERPROFILE%\telemark, and installs its packages.

$ErrorActionPreference = 'Stop'
$repo = 'https://github.com/Patyx/telemark.git'
$branch = 'training-mode'
$dir = Join-Path $env:USERPROFILE 'telemark'

function Update-SessionPath {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
    [Environment]::GetEnvironmentVariable('Path', 'User')
}

function Test-Command($name) {
  return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

function Install-WithWinget($id, $what) {
  if (-not (Test-Command 'winget')) {
    throw "$what is missing and winget is not available. Install $what by hand, then run this again."
  }
  Write-Host "Installing $what..." -ForegroundColor Cyan
  winget install --id $id -e --silent --accept-package-agreements --accept-source-agreements
  Update-SessionPath
}

function Test-NodeVersion {
  if (-not (Test-Command 'node')) { return $false }
  $parts = (node -v).TrimStart('v').Split('.')
  $major = [int]$parts[0]
  $minor = [int]$parts[1]
  return ($major -gt 26) -or ($major -eq 26 -and $minor -ge 12)
}

if (-not (Test-Command 'git')) { Install-WithWinget 'Git.Git' 'Git' }
if (-not (Test-NodeVersion)) { Install-WithWinget 'OpenJS.NodeJS' 'Node.js' }
if (-not (Test-NodeVersion)) {
  throw 'Node.js 26.12.1 or newer is needed. Close this window, open a new PowerShell and run the line again.'
}

if (-not (Test-Command 'pnpm.cmd')) {
  Write-Host 'Installing pnpm...' -ForegroundColor Cyan
  # npm.cmd, not npm: the .ps1 wrappers are blocked where PowerShell scripts are not allowed.
  npm.cmd install -g pnpm@12
  Update-SessionPath
}

if (Test-Path (Join-Path $dir '.git')) {
  Write-Host "Updating $dir..." -ForegroundColor Cyan
  git -C $dir pull --ff-only
} else {
  Write-Host "Downloading the game to $dir..." -ForegroundColor Cyan
  git clone -b $branch $repo $dir
}

Push-Location $dir
try {
  Write-Host 'Installing the game packages...' -ForegroundColor Cyan
  pnpm.cmd install --frozen-lockfile
} finally {
  Pop-Location
}

$desktop = [Environment]::GetFolderPath('Desktop')
$launcher = Join-Path $desktop 'Telemark Training.bat'
$lines = @('@echo off', "call `"$dir\start-training.bat`"")
Set-Content -Path $launcher -Value $lines -Encoding ASCII
Write-Host ''
Write-Host "Done. Start the game with 'Telemark Training' on your Desktop." -ForegroundColor Green
