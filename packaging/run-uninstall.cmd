@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0QiShuiMusicPlugins-Uninstall.ps1"
exit /b %errorlevel%
