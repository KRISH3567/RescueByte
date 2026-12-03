# Start Unified RescueByte Website (Frontend + Connected Backend at http://localhost:3000)
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"

if (-not (Test-Path (Join-Path $BackendDir ".venv\Scripts\python.exe"))) {
    throw "Backend virtual environment missing. Run setup first."
}
if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    throw "Frontend node_modules missing. Run 'npm install' inside frontend/ first."
}

New-Item -ItemType Directory -Force -Path (Join-Path $BackendDir "data") | Out-Null

Write-Host "Applying database migrations..."
Push-Location $BackendDir
try {
    .\.venv\Scripts\alembic.exe upgrade head
} finally {
    Pop-Location
}

Write-Host "Starting RescueByte API internally on http://127.0.0.1:8000..."
$backendProc = Start-Process -FilePath (Join-Path $BackendDir ".venv\Scripts\uvicorn.exe") `
    -ArgumentList "app.main:app --host 127.0.0.1 --port 8000" `
    -WorkingDirectory $BackendDir `
    -PassThru `
    -WindowStyle Hidden

try {
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        try {
            $res = Invoke-WebRequest -Uri "http://127.0.0.1:8000/api/v1/health" -UseBasicParsing -TimeoutSec 2
            if ($res.StatusCode -eq 200) { break }
        } catch {}
    }

    if (-not (Test-Path (Join-Path $FrontendDir ".next"))) {
        Write-Host "Building production Next.js bundle..."
        Push-Location $FrontendDir
        try { npm run build } finally { Pop-Location }
    }

    Write-Host "RescueByte is live at: http://localhost:3000"
    Push-Location $FrontendDir
    try {
        npm run start
    } finally {
        Pop-Location
    }
} finally {
    if ($backendProc -and -not $backendProc.HasExited) {
        Stop-Process -Id $backendProc.Id -Force
    }
}
