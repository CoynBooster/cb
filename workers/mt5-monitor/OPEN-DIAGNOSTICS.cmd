@echo off
setlocal
title Coyn Booster — Read-Only VPS Diagnostics
echo ============================================================
echo   Coyn Booster — Read-Only VPS Diagnostics
echo   No orders, no journal edits, no secrets printed.
echo ============================================================
echo.

set "ROOT=%LOCALAPPDATA%\CoynBoosterOutbound"
set "PY=%ROOT%\venv\Scripts\python.exe"
if not exist "%PY%" set "PY=python"

set "SCRIPT=%~dp0vps_diagnostics.py"
set "OUT=%~dp0diagnostic-report.txt"

"%PY%" "%SCRIPT%" --install-dir "%ROOT%" --incident-date 2026-12-22 --out "%OUT%"
echo.
if exist "%OUT%" (
  echo Report saved to: %OUT%
  echo You can copy/paste or upload diagnostic-report.txt in chat.
) else (
  echo Could not write diagnostic-report.txt. Please screenshot the output above.
)
echo.
pause
endlocal
