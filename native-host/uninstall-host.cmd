@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall-host.ps1"
echo.
echo Native Messaging host uninstalled cleanly.
pause
