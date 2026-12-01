$ErrorActionPreference = 'Stop'
$apiLauncher = Join-Path $PSScriptRoot 'run_api.ps1'
& $apiLauncher
