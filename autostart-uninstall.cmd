@echo off
rem Stop starting the Workroom server at login (removes the Startup shortcut).
rem The server that is running now keeps running; use stop.cmd to stop it.
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Startup'); $n=0; foreach ($f in 'Workroom.lnk','CSV Viewer.lnk') { $lnk=Join-Path $d $f; if (Test-Path $lnk) { Remove-Item $lnk; $n++ } }; if ($n) { Write-Host 'Autostart removed.' } else { Write-Host 'Autostart was not installed.' }"
echo To stop the running server: stop.cmd
