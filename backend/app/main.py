"""앱 진입점: uvicorn app.main:app"""
import asyncio
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from . import config, trash
from .backup import BackupService
from .db import connect, migrate
from .legacy import migrate_legacy_names
from .routers import backup as backup_router, doc_folders, docs, files, pdf_notes as pdf_notes_router, search as search_router, trash as trash_router, vault, versions


def create_app(
    db_path: Path = config.DB_PATH,
    frontend_dist: Path = config.FRONTEND_DIST,
    files_dir: Path = config.FILES_DIR,
    backup_dir: Path | None = config.BACKUP_DIR,
) -> FastAPI:
    backup = BackupService(db_path, files_dir, backup_dir, config.BACKUP_KEEP, config.BACKUP_INTERVAL_HOURS)

    def purge_trash():
        conn = connect(db_path)
        try:
            trash.purge_expired(conn, files_dir, config.TRASH_DAYS)
        finally:
            conn.close()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        migrate_legacy_names(db_path, backup_dir)  # 예전 이름(csv_viewer)의 DB·백업 폴더를 새 이름으로
        conn = connect(db_path)
        migrate(conn)
        conn.close()
        # 1시간마다: 휴지통 정리 + 백업할 때가 됐으면 백업 (시작하자마자 한 번)
        task = asyncio.create_task(backup.loop(on_tick=purge_trash))
        yield
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task

    app = FastAPI(title="내 작업실", lifespan=lifespan)
    app.state.db_path = db_path
    app.state.files_dir = files_dir
    app.state.backup = backup
    app.include_router(files.router)
    app.include_router(versions.router)
    app.include_router(vault.router)
    app.include_router(trash_router.router)
    app.include_router(backup_router.router)
    app.include_router(search_router.router)
    app.include_router(pdf_notes_router.router)
    app.include_router(doc_folders.router)
    app.include_router(doc_folders.layout_router)
    app.include_router(docs.router)
    app.include_router(docs.versions_router)

    @app.get("/api/health")
    def health():
        return {"ok": True}

    # 빌드된 프론트엔드가 있으면 같은 서버에서 서빙 (API 라우트 뒤에 마운트해야 함)
    if (frontend_dist / "index.html").exists():
        app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")

    return app


app = create_app()
