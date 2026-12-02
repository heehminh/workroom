@echo off
rem Stop starting the CSV Viewer server at login (removes the Startup shortcut).
rem The server that is running now keeps running; use stop.cmd to stop it.
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -Command "$lnk=Join-Path ([Environment]::GetFolderPath('Startup')) 'CSV Viewer.lnk'; if (Test-Path $lnk) { Remove-Item $lnk; Write-Host 'Autostart removed.' } else { Write-Host 'Autostart was not installed.' }"
echo To stop the running server: stop.cmd
