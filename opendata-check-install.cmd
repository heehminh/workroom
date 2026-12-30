@echo off
rem Check check-opendata at login and every day at 09:00, and repair Docker if it does not start.
rem Registers a task in Task Scheduler. Undo with opendata-check-uninstall.cmd
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\check-opendata.ps1" -Install
