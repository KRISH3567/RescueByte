# Start RescueByte FastAPI Backend (Single-Process MVP at http://localhost:8000)
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location (Join-Path $Root "backend")

if (-not (Test-Path ".\.venv\Scripts\python.exe")) {
    throw "Virtual environment missing. Run setup in README or PLAN first."
}

Write-Host "Applying Alembic migrations..."
.\.venv\Scripts\alembic.exe upgrade head

Write-Host "Starting RescueByte API on http://localhost:8000 (Docs: http://localhost:8000/docs)"
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
