@echo off
if "%~1"=="" (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0QiShuiMusicPlugins-Install.ps1"
) else (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0QiShuiMusicPlugins-Install.ps1" -SodaRoot "%~1"
)
exit /b %errorlevel%
