@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "tools\node.exe" (
  "tools\node.exe" sodas.js
) else (
  where python >nul 2>nul
  if %errorlevel%==0 (
    node sodas.js
  ) else (
    node sodas.js
  )
)
pause
