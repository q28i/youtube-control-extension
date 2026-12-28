@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-host.ps1"
if %ERRORLEVEL% NEQ 0 (
  echo Installation failed.
  pause
  exit /b %ERRORLEVEL%
)
echo.
echo Native Messaging host installed for Chrome, Edge, and Brave.
pause
