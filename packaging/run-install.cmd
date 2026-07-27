@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0QiShuiMusicPlugins-Install.ps1"
exit /b %errorlevel%
