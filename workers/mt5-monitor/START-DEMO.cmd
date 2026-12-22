@echo off
setlocal
title Coyn Booster - Verified Trail Demo
set "CB_DEMO_BASKET=YES"
powershell.exe -NoProfile -File "%LOCALAPPDATA%\CoynBoosterOutbound\app\Start-Outbound.ps1" -AllowOneShotDemoOrders
pause
