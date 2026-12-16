@echo off
chcp 65001 >nul
title Karaoke Gia Dinh - Server
cd /d "%~dp0"

if not exist "node_modules" (
  echo Dang cai dat thu vien lan dau, vui long cho...
  call npm install
)

echo.
echo Dang khoi dong phan mem Karaoke Gia Dinh...
start "" http://localhost:3000
node server.js
pause
