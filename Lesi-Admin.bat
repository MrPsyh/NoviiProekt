@echo off
chcp 65001 >nul
title Lesi Admin
cd /d "%~dp0"
where node >nul 2>nul || (echo Установи Node.js с https://nodejs.org и запусти снова & start https://nodejs.org & pause & exit /b)
if not exist node_modules\qrcode (echo Первый запуск: ставлю зависимости... & call npm install --omit=dev --no-audit --no-fund)
node admin\server.js
pause
