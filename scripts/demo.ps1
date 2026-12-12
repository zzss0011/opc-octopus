# OPC Octopus - local demo (no config, changes nothing)
#
# Usage:
#   .\scripts\demo.cmd
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\demo.ps1 -Lang en
#
# Prints the daily status screen and the monthly letter from the anonymised
# sample ledger in examples\. Needs a Node.js runtime: real node, or the
# DeepSeek Harness executable running as node (ELECTRON_RUN_AS_NODE=1).
#
# NOTE: this file is ASCII on purpose - Windows PowerShell 5.1 reads
# non-BOM files as ANSI and would garble any Chinese text in it.
param(
  [string]$Month = '2026-12',
  [string]$Today = '2026-12-12',
  [string]$Lang = 'zh',
  [int]$Lines = 60
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$demo = Join-Path $root 'scripts\demo.mjs'

function Resolve-Runtime {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if ($node) { return $node.Source }
  $candidates = @()
  if ($env:DSH_EXE) { $candidates += $env:DSH_EXE }
  $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\DeepSeek Harness.exe')
  $candidates += 'C:\Users\greg\DeepSeek Harness\DeepSeek Harness.exe'
  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) {
      $env:ELECTRON_RUN_AS_NODE = '1'
      return $c
    }
  }
  throw 'node not found. Install Node 20+ (https://nodejs.org), or set DSH_EXE to the DeepSeek Harness executable.'
}

$runtime = Resolve-Runtime
$env:DEMO_MONTH = $Month
$env:DEMO_TODAY = $Today
$env:DEMO_LANG = $Lang
$env:DEMO_LINES = "$Lines"

& $runtime $demo
