"""자동 백업 상태 확인과 수동 백업."""
import asyncio

import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Request

from ..backup import BackupService
from ..backup_export import export_selected
from ..deps import get_db
from ..schemas import BackupSelection, BackupSelectionResult, BackupStatus

router = APIRouter(prefix="/api/backup", tags=["backup"])


def _service(request: Request) -> BackupService:
    return request.app.state.backup


@router.get("", response_model=BackupStatus)
def status(request: Request):
    return _service(request).status()


@router.post("", response_model=BackupStatus)
async def backup_now(request: Request):
    service = _service(request)
    if not service.enabled:
        raise HTTPException(409, "백업이 꺼져 있습니다 (WORKROOM_BACKUP_DIR=off).")
    try:
        await asyncio.to_thread(service.run)
    except Exception as e:
        raise HTTPException(500, f"백업 실패: {e}")
    return service.status()


@router.post("/selected", response_model=BackupSelectionResult)
def backup_selected(body: BackupSelection, request: Request, conn: sqlite3.Connection = Depends(get_db)):
    """고른 것만 열어 볼 수 있는 이름으로 zip 하나에 (백업 폴더/선택 백업). snapshot 이면 복원용 전체 백업도 함께."""
    service = _service(request)
    if not service.enabled:
        raise HTTPException(409, "백업이 꺼져 있습니다 (WORKROOM_BACKUP_DIR=off).")
    if not (body.tables or body.docs or body.vault or body.snapshot):
        raise HTTPException(400, "백업할 것을 하나 이상 고르세요.")
    try:
        export = None
        if body.tables or body.docs or body.vault:
            export = export_selected(
                conn, service.files_dir, service.backup_dir, body.tables, body.docs, body.vault, service.keep,
            )
        if body.snapshot:
            service.run()  # 동기 함수라 FastAPI 가 스레드에서 돌린다
    except Exception as e:
        raise HTTPException(500, f"백업 실패: {e}")
    return {"export": export, "status": service.status()}
