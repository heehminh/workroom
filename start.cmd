@echo off
rem Run the app: built frontend + API on one server.
rem Port: CSV_VIEWER_PORT (default 8765). e.g.  set CSV_VIEWER_PORT=9000 && start.cmd
setlocal
cd /d "%~dp0"
set NODE_USE_SYSTEM_CA=1
if not defined CSV_VIEWER_PORT set CSV_VIEWER_PORT=8765

if not exist backend\.venv (
  echo Run setup.cmd first.
  exit /b 1
)
rem Already running (e.g. autostart)? Just open the browser.
curl.exe -s -o nul -m 2 http://127.0.0.1:%CSV_VIEWER_PORT%/api/health
if not errorlevel 1 (
  echo Server is already running on port %CSV_VIEWER_PORT%.
  start "" http://127.0.0.1:%CSV_VIEWER_PORT%
  exit /b 0
)

if not exist frontend\dist\index.html (
  pushd frontend
  call npm run build || exit /b 1
  popd
)

start "" http://127.0.0.1:%CSV_VIEWER_PORT%
cd backend
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port %CSV_VIEWER_PORT%
