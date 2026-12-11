@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js 22 o mas nuevo. Descargalo de https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\.package-lock.json call npm install
call npm start
pause
