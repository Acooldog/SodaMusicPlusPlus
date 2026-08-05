@echo off
setlocal
set "PLUGIN_ROOT=%~dp0"
set "NODE=%PLUGIN_ROOT%tools\node.exe"
set "HELPER=%PLUGIN_ROOT%uninstall-helper.cjs"
for %%I in ("%PLUGIN_ROOT%..") do set "SODA_ROOT=%%~fI"

if not exist "%NODE%" (
  echo Plugin runtime was not found.
  pause
  exit /b 1
)
if not exist "%HELPER%" (
  echo Plugin uninstall helper was not found.
  pause
  exit /b 1
)

"%NODE%" "%HELPER%" --uninstall "%SODA_ROOT%"
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" (
  pause
  exit /b %RESULT%
)

set "CLEANUP=%TEMP%\qishui-plugin-cleanup-%RANDOM%-%RANDOM%.cmd"
> "%CLEANUP%" echo @echo off
>> "%CLEANUP%" echo ping 127.0.0.1 -n 3 ^> nul
>> "%CLEANUP%" echo rd /s /q "%PLUGIN_ROOT%"
>> "%CLEANUP%" echo del /q "%%~f0"
start "" /b "%ComSpec%" /d /c call "%CLEANUP%" ^> nul 2^>^&1
exit /b %RESULT%
