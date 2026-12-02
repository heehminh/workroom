@echo off
rem Stop the background server started by autostart (backend\data\server.pid).
setlocal
cd /d "%~dp0"
set "PIDFILE=backend\data\server.pid"
if not exist "%PIDFILE%" (
  echo No background server is running.
  exit /b 0
)
set /p SERVER_PID=<"%PIDFILE%"
tasklist /FI "PID eq %SERVER_PID%" /FI "IMAGENAME eq pythonw.exe" | "%SystemRoot%\System32\find.exe" "%SERVER_PID%" >nul
if errorlevel 1 (
  echo Server process %SERVER_PID% is not running.
) else (
  taskkill /PID %SERVER_PID% /T /F >nul && echo Server stopped.
)
del "%PIDFILE%" 2>nul
exit /b 0
