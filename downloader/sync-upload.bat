@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "tools\node.exe" (
  "tools\node.exe" sync_music.js
) else (
  where python >nul 2>nul
  if %errorlevel%==0 (
    node sync_music.js
  ) else (
    node sync_music.js
  )
)
pause
