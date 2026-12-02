@echo off
rem First-time setup: backend venv + frontend packages + frontend build.
setlocal
cd /d "%~dp0"
rem Use the Windows certificate store so npm works behind TLS-inspecting proxies/antivirus.
set NODE_USE_SYSTEM_CA=1

if not exist backend\.venv (
  python -m venv backend\.venv || goto :error
)
backend\.venv\Scripts\python -m pip install -r backend\requirements-dev.txt || goto :error

pushd frontend
call npm install || goto :error
call npm run build || goto :error
popd

echo.
echo Setup complete. Run start.cmd
exit /b 0

:error
echo Setup failed.
exit /b 1
