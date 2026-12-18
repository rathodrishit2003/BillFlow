@echo off
setlocal
cd /d "%~dp0"
title BillFlow - Smart Invoicing ^& WhatsApp Gateway
echo ============================================================
echo           Starting BillFlow Workspace ^& Gateway
echo ============================================================
echo.
echo Dashboard UI: http://localhost:2785
echo Wi-Fi LAN UI: http://10.125.98.200:2785
echo API Docs:     http://10.125.98.200:2785/api/docs
echo.
where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js is not installed or is not available in PATH.
  pause
  exit /b 1
)

if not exist "dist\main.js" (
  echo Built server was not found. Building the project first...
  call npm run build:all
  if errorlevel 1 (
    echo ERROR: Build failed. Review the messages above.
    pause
    exit /b 1
  )
)

powershell -NoProfile -Command "try { Invoke-RestMethod -Uri 'http://127.0.0.1:2785/api/health' -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 (
  echo OpenWA is already running. Opening the dashboard...
  start "" http://localhost:2785
  exit /b 0
)

echo The dashboard will open after the server is ready.
echo Press Ctrl+C anytime to stop the server.
echo ============================================================
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 60; $i++) { try { $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:2785/api/health' -TimeoutSec 2; if ($response.StatusCode -eq 200) { Start-Process 'http://localhost:2785'; exit } } catch {} Start-Sleep -Seconds 2 }"
node "dist\main.js"
echo.
echo OpenWA stopped. Review any error messages above.
pause
