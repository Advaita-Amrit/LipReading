$ErrorActionPreference = 'Stop'
$repoRoot = $PSScriptRoot
$python = Join-Path $repoRoot '.venv\Scripts\python.exe'

if (-not (Test-Path -LiteralPath $python)) {
    throw "Project environment not found. Expected: $python"
}

Set-Location $repoRoot
$port = 8000
while ($true) {
    $probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
    try {
        $probe.Start()
        $probe.Stop()
        break
    } catch {
        $port++
    } finally {
        if ($probe) { $probe.Stop() }
    }
}

Write-Host "Starting the English model API at http://127.0.0.1:$port. First startup may take a few minutes while the model loads."
& $python -u -m uvicorn api:app --host 127.0.0.1 --port $port --log-level info
