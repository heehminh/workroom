"""앱 진입점: uvicorn app.main:app"""
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from . import config, trash
from .db import connect, migrate
from .routers import files, trash as trash_router, vault, versions


def create_app(
    db_path: Path = config.DB_PATH,
    frontend_dist: Path = config.FRONTEND_DIST,
    files_dir: Path = config.FILES_DIR,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        conn = connect(db_path)
        migrate(conn)
        trash.purge_expired(conn, files_dir, config.TRASH_DAYS)
        conn.close()
        yield

    app = FastAPI(title="CSV Viewer", lifespan=lifespan)
    app.state.db_path = db_path
    app.state.files_dir = files_dir
    app.include_router(files.router)
    app.include_router(versions.router)
    app.include_router(vault.router)
    app.include_router(trash_router.router)

    @app.get("/api/health")
    def health():
        return {"ok": True}

    # 빌드된 프론트엔드가 있으면 같은 서버에서 서빙 (API 라우트 뒤에 마운트해야 함)
    if (frontend_dist / "index.html").exists():
        app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")

    return app


app = create_app()
