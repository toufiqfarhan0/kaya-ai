# One-command SiteLens launcher (Windows PowerShell)
param(
    [int]$ApiPort = 8000,
    [int]$WebPort = 3000
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Py = Join-Path $Root ".venv\Scripts\python.exe"
if (-not (Test-Path $Py)) {
    $Py = "python"
}

$env:PYTHONPATH = Join-Path $Root "backend"
if (-not (Test-Path (Join-Path $Root "data\sitelens.db"))) {
    Write-Host "Seeding Project Horizon SQLite database..."
    & $Py -m app.db.seed
}

Write-Host "Starting SiteLens FastAPI backend on http://127.0.0.1:$ApiPort ..."
$apiProc = Start-Process -FilePath $Py -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "$ApiPort" -WorkingDirectory (Join-Path $Root "backend") -PassThru

Write-Host "Starting SiteLens Next.js UI on http://127.0.0.1:$WebPort/workbench ..."
$env:NEXT_PUBLIC_API_URL = "http://127.0.0.1:$ApiPort"
try {
    Push-Location (Join-Path $Root "web")
    npm run dev -- --port $WebPort
} finally {
    Pop-Location
    if ($apiProc -and -not $apiProc.HasExited) {
        Stop-Process -Id $apiProc.Id -Force
    }
}
