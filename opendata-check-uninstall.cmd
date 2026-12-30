@echo off
rem Remove the Task Scheduler entry added by opendata-check-install.cmd
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\check-opendata.ps1" -Uninstall
