"""자동 백업 상태 확인과 수동 백업."""
import asyncio

from fastapi import APIRouter, HTTPException, Request

from ..backup import BackupService
from ..schemas import BackupStatus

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
        raise HTTPException(409, "백업이 꺼져 있습니다 (CSV_VIEWER_BACKUP_DIR=off).")
    try:
        await asyncio.to_thread(service.run)
    except Exception as e:
        raise HTTPException(500, f"백업 실패: {e}")
    return service.status()
