#Requires -Version 5.1
<#
.SYNOPSIS
Runs the M1 packaged smoke test on Windows Chrome Stable.

.DESCRIPTION
Verifies a built WXT Chrome ZIP. The script extracts the ZIP into a clean temporary
directory, checks the packaged manifest permissions, then launches Windows Chrome
Stable with a clean temporary profile and runs scripts/smoke-windows-chrome.mjs
against the unpacked release files.

.PARAMETER ZipPath
Path to the built Chrome ZIP. Defaults to the newest .output\web-png-*-chrome.zip.

.PARAMETER ChromePath
Path to chrome.exe. Defaults to the standard Google Chrome install location.

.PARAMETER KeepTemp
Keeps the temporary extraction directory for inspection instead of deleting it.

.EXAMPLE
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/smoke-windows-chrome.ps1
#>
[CmdletBinding()]
param(
  [string]$ZipPath = '',
  [string]$ChromePath = '',
  [switch]$KeepTemp
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$tempDir = $null
$exitCode = 0

function Resolve-RepoPath([string]$value) {
  if ([System.IO.Path]::IsPathRooted($value)) {
    return [System.IO.Path]::GetFullPath($value)
  }
  return [System.IO.Path]::GetFullPath((Join-Path $repoRoot $value))
}

try {
  if ([string]::IsNullOrWhiteSpace($ZipPath)) {
    $zipDir = Join-Path $repoRoot '.output'
    $candidate = Get-ChildItem -LiteralPath $zipDir -Filter 'web-png-*-chrome.zip' -File -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending |
      Select-Object -First 1
    if ($null -eq $candidate) {
      throw "No Chrome ZIP found in $zipDir. Run 'npm run build' and 'npm run zip' first."
    }
    $ZipPath = $candidate.FullName
  } else {
    $ZipPath = Resolve-RepoPath $ZipPath
  }
  if (-not (Test-Path -LiteralPath $ZipPath -PathType Leaf)) {
    throw "Chrome ZIP not found: $ZipPath"
  }

  if ([string]::IsNullOrWhiteSpace($ChromePath)) {
    $candidates = @(
      (Join-Path ${env:ProgramFiles} 'Google\Chrome\Application\chrome.exe'),
      $(if (${env:ProgramFiles(x86)}) { Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe' }),
      (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) }
    $ChromePath = $candidates | Select-Object -First 1
    if (-not $ChromePath) {
      throw 'Google Chrome was not found. Install Windows Chrome Stable or pass -ChromePath.'
    }
  } else {
    $ChromePath = Resolve-RepoPath $ChromePath
    if (-not (Test-Path -LiteralPath $ChromePath -PathType Leaf)) {
      throw "Google Chrome executable not found: $ChromePath"
    }
  }

  $node = Get-Command node -ErrorAction SilentlyContinue
  if ($null -eq $node) {
    throw 'Node.js was not found on PATH.'
  }

  $chromeVersion = (Get-Item -LiteralPath $ChromePath).VersionInfo.ProductVersion
  $zipInfo = Get-Item -LiteralPath $ZipPath
  $zipHash = (Get-FileHash -LiteralPath $ZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
  Write-Host 'Web PNG M1 packaged smoke test'
  Write-Host "  ZIP:     $($zipInfo.FullName) ($($zipInfo.Length) bytes, sha256 $zipHash)"
  Write-Host "  Chrome:  $ChromePath (version $chromeVersion)"
  Write-Host "  Node:    $($node.Source) ($(& node --version))"
  Write-Host ''

  $tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ('webpng-m1-smoke-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tempDir | Out-Null
  $extractDir = Join-Path $tempDir 'extension'
  Expand-Archive -LiteralPath $ZipPath -DestinationPath $extractDir -Force
  $manifestPath = Join-Path $extractDir 'manifest.json'
  if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
    throw "Extracted ZIP has no manifest.json at its root: $extractDir"
  }

  Write-Host 'Step 1/2: verify packaged manifest permissions'
  & node (Join-Path $repoRoot 'scripts\check-manifest-permissions.mjs') $manifestPath
  if ($LASTEXITCODE -ne 0) {
    throw "Manifest permission check failed (exit $LASTEXITCODE)."
  }
  Write-Host ''

  Write-Host 'Step 2/2: run packaged smoke checks in Windows Chrome Stable'
  & node (Join-Path $repoRoot 'scripts\smoke-windows-chrome.mjs') --extension $extractDir --chrome $ChromePath
  if ($LASTEXITCODE -ne 0) {
    throw "Packaged smoke test failed (exit $LASTEXITCODE)."
  }
  Write-Host ''
  Write-Host 'SMOKE PASS: packaged M1 ZIP verified on Windows Chrome Stable.'
} catch {
  [Console]::Error.WriteLine("ERROR: $($_.Exception.Message)")
  $exitCode = 1
} finally {
  if ($null -ne $tempDir -and (Test-Path -LiteralPath $tempDir)) {
    if ($KeepTemp) {
      Write-Host "Kept temporary directory: $tempDir"
    } else {
      Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}
exit $exitCode
