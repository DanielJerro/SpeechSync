$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$GaleneExe = Join-Path $Root "galene\bin\galene.exe"

if (Test-Path $GaleneExe) {
    Write-Host "Starting Galene WebRTC SFU (:8443)..." -ForegroundColor Green
    New-Item -ItemType Directory -Force -Path "$Root\galene\recordings" | Out-Null
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\galene'; & '$GaleneExe' -insecure -http=:8443 -data '$Root\galene\config' -groups '$Root\galene\groups' -recordings '$Root\galene\recordings' -static '$Root\galene\bin\static'"
} else {
    Write-Warning "galene.exe not found at $GaleneExe."
}

Write-Host "Starting SpeechSync AI Backend (:8000) and Frontend (:3000)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\backend'; python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\frontend'; npm run dev"
