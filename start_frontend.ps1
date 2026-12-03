# Start RescueByte Next.js Frontend at http://localhost:3000
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location (Join-Path $Root "frontend")

if (-not (Test-Path ".\node_modules")) {
    throw "node_modules missing. Run 'npm install' inside frontend/ first."
}

Write-Host "Starting RescueByte Frontend on http://localhost:3000"
npm run dev
