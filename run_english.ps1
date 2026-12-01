param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$VideoPath
)

$ErrorActionPreference = 'Stop'
$repoRoot = $PSScriptRoot
$python = Join-Path $repoRoot '.venv\Scripts\python.exe'

if (-not (Test-Path -LiteralPath $python)) {
    throw "Project environment not found. Expected: $python"
}

$video = (Resolve-Path -LiteralPath $VideoPath).Path.Replace('\', '/')
& $python (Join-Path $repoRoot 'infer.py') `
    'config_filename=configs/LRS3_V_WER19.1.ini' `
    "data_filename=$video" `
    'detector=mediapipe' `
    'gpu_idx=-1'

exit $LASTEXITCODE
