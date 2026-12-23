@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\vite" call npm.cmd ci
if not exist "dist\index.html" call npm.cmd run build
if not exist "dist\index.html" (
  echo Mongle could not be built.
  pause
  exit /b 1
)
node launch.js
if errorlevel 1 pause
