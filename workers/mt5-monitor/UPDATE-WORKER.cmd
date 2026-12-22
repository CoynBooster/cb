@echo off
setlocal
title Coyn Booster - All-Bundle Scalper Update
"%LOCALAPPDATA%\CoynBoosterOutbound\venv\Scripts\python.exe" -I "%~dp0update_worker.py"
pause
