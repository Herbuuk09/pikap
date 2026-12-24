@echo off
chcp 65001 >nul
title Pikap Mobil Onizleme
cd /d "%~dp0"
node mobil\onizleme.cjs
pause
