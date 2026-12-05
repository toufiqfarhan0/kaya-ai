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
if (-not $env:SITELENS_DB_PATH) {
    $env:SITELENS_DB_PATH = Join-Path $Root "data\sitelens.db"
}
$dbTarget = $env:SITELENS_DB_PATH
if (-not [System.IO.Path]::IsPathRooted($dbTarget)) {
    $dbTarget = Join-Path $Root $dbTarget
}
if (-not (Test-Path $dbTarget)) {
    Write-Host "Seeding Project Horizon SQLite database at $dbTarget..."
    & $Py -m app.db.seed
}

if (-not $env:SITELENS_CORS_ORIGINS) {
    $env:SITELENS_CORS_ORIGINS = "http://127.0.0.1:$WebPort,http://localhost:$WebPort"
} else {
    $origins = @($env:SITELENS_CORS_ORIGINS -split "," | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    foreach ($o in @("http://127.0.0.1:$WebPort", "http://localhost:$WebPort")) {
        if ($origins -notcontains $o) {
            $origins += $o
        }
    }
    $env:SITELENS_CORS_ORIGINS = ($origins -join ",")
}

Write-Host "Starting SiteLens FastAPI backend on http://127.0.0.1:$ApiPort ..."
$apiProc = Start-Process -FilePath $Py -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "$ApiPort" -WorkingDirectory (Join-Path $Root "backend") -PassThru

$healthUrl = "http://127.0.0.1:$ApiPort/api/v1/health"
$ready = $false
for ($i = 0; $i -lt 40; $i++) {
    if ($apiProc.HasExited) {
        throw "SiteLens API exited unexpectedly with code $($apiProc.ExitCode)."
    }
    try {
        $resp = Invoke-RestMethod -Uri $healthUrl -Method Get -TimeoutSec 2
        if ($resp.status -eq "ok") {
            $ready = $true
            break
        }
    } catch {
        Start-Sleep -Milliseconds 250
    }
}
if (-not $ready) {
    if ($apiProc -and -not $apiProc.HasExited) {
        Stop-Process -Id $apiProc.Id -Force
    }
    throw "SiteLens API did not become healthy at $healthUrl within timeout."
}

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
