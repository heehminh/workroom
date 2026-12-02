@echo off
rem Dev mode with hot reload:
rem   backend   http://127.0.0.1:%CSV_VIEWER_PORT% (default 8765, uvicorn --reload)
rem   frontend  http://localhost:5173  (Vite; proxies /api to the backend)  <- open this one
setlocal
cd /d "%~dp0"
set NODE_USE_SYSTEM_CA=1
if not defined CSV_VIEWER_PORT set CSV_VIEWER_PORT=8765

start "csv-viewer backend" cmd /k "cd /d %~dp0backend && .venv\Scripts\python -m uvicorn app.main:app --reload --host 127.0.0.1 --port %CSV_VIEWER_PORT%"
cd frontend
call npm run dev -- --open
