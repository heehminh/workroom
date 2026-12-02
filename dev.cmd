@echo off
rem Dev mode with hot reload:
rem   backend   http://127.0.0.1:%WORKROOM_PORT% (default 8765, uvicorn --reload)
rem   frontend  http://localhost:5173  (Vite; proxies /api to the backend)  <- open this one
setlocal
cd /d "%~dp0"
set NODE_USE_SYSTEM_CA=1
if not defined WORKROOM_PORT if defined CSV_VIEWER_PORT set WORKROOM_PORT=%CSV_VIEWER_PORT%
if not defined WORKROOM_PORT set WORKROOM_PORT=8765

start "workroom backend" cmd /k "cd /d %~dp0backend && .venv\Scripts\python -m uvicorn app.main:app --reload --host 127.0.0.1 --port %WORKROOM_PORT%"
cd frontend
call npm run dev -- --open
