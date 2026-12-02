@echo off
rem Start the Workroom server automatically when you log in to Windows.
rem Adds a shortcut to your Startup folder that runs the server in the background
rem (no console window), then starts the server now if it is not running.
rem Port: WORKROOM_PORT (default 8765). Undo with autostart-uninstall.cmd
setlocal
cd /d "%~dp0"
set NODE_USE_SYSTEM_CA=1
if not defined WORKROOM_PORT if defined CSV_VIEWER_PORT set WORKROOM_PORT=%CSV_VIEWER_PORT%
if not defined WORKROOM_PORT set WORKROOM_PORT=8765

if not exist backend\.venv\Scripts\pythonw.exe (
  echo Run setup.cmd first.
  exit /b 1
)
if not exist frontend\dist\index.html (
  pushd frontend
  call npm run build || exit /b 1
  popd
)

set "CSVV_PYW=%~dp0backend\.venv\Scripts\pythonw.exe"
set "CSVV_SCRIPT=%~dp0backend\run_server.py"
set "CSVV_DIR=%~dp0backend"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$q=[char]34; $lnk=Join-Path ([Environment]::GetFolderPath('Startup')) 'Workroom.lnk'; $old=Join-Path ([Environment]::GetFolderPath('Startup')) 'CSV Viewer.lnk'; if (Test-Path $old) { Remove-Item $old }; $s=(New-Object -ComObject WScript.Shell).CreateShortcut($lnk); $s.TargetPath=$env:CSVV_PYW; $s.Arguments=$q+$env:CSVV_SCRIPT+$q+' --port '+$env:WORKROOM_PORT; $s.WorkingDirectory=$env:CSVV_DIR; $s.Description='Workroom server'; $s.Save(); Write-Host ('Shortcut: '+$lnk)" || goto :error

curl.exe -s -o nul -m 2 http://127.0.0.1:%WORKROOM_PORT%/api/health
if errorlevel 1 (
  start "" "%CSVV_PYW%" "%CSVV_SCRIPT%" --port %WORKROOM_PORT%
  echo Server started in the background.
) else (
  echo Server is already running.
)
echo.
echo Autostart installed. Open http://127.0.0.1:%WORKROOM_PORT%
echo Log: backend\data\server.log   Stop: stop.cmd   Remove: autostart-uninstall.cmd
exit /b 0

:error
echo Failed to create the startup shortcut.
exit /b 1
