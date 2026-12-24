@echo off
chcp 65001 >nul
title Pikap APK
cd /d "%~dp0"
node mobil\derle.cjs --kur
pause
