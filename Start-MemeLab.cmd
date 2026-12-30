@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js from https://nodejs.org/ to use the live terminal.
  echo To practice offline now, open MemeLab-Demo.html.
  pause
  exit /b 1
)
echo Keep this window open while using MemeLab. Press Ctrl+C to stop.
node scripts/local-server.mjs --open --port 8787
if errorlevel 1 pause
