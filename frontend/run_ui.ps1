$ErrorActionPreference = 'Stop'
$apiLauncher = Join-Path (Split-Path $PSScriptRoot -Parent) 'run_api.ps1'
& $apiLauncher
