<#
  Short college-demo launcher for AgriSense.
  Run from any directory: powershell -ExecutionPolicy Bypass -File scripts\demo.ps1
#>
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root '.venv\Scripts\python.exe'

if (-not (Test-Path $python)) {
  throw "Virtual environment not found at $python. Run the setup steps in README.md first."
}

Write-Host "Starting FastAPI backend on http://localhost:8000 ..." -ForegroundColor Green
Start-Process -FilePath $python `
  -ArgumentList '-m', 'uvicorn', 'backend.app.main:app', '--host', '::', '--port', '8000' `
  -WorkingDirectory $root -WindowStyle Normal

Write-Host "Starting React frontend on http://localhost:5173 ..." -ForegroundColor Green
Start-Process -FilePath 'cmd.exe' `
  -ArgumentList '/c', "cd /d `"$root\frontend`" && npm run dev" `
  -WorkingDirectory $root -WindowStyle Normal

Write-Host "Waiting for the frontend to become ready..." -ForegroundColor Yellow
Start-Sleep -Seconds 6
Start-Process 'http://localhost:5173/demo'

Write-Host "Walkthrough: /demo -> /predict -> /target -> /fields -> /compare -> /report" -ForegroundColor Cyan
