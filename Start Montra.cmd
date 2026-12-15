@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1 || (echo Install Node.js 24 LTS from nodejs.org and open this file again. & pause & exit /b 1)
if not exist "node_modules\vite\bin\vite.js" (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 (pause & exit /b 1)
)
call npm.cmd run dev -- --open --host 127.0.0.1
if errorlevel 1 pause
