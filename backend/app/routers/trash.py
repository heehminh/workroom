"""휴지통 API: 지운 CSV 파일·보관함 항목을 복원하거나 완전히 지운다."""
import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request

from .. import config, trash
from ..deps import get_db
from ..schemas import TrashEntry, TrashRestoreResult

router = APIRouter(prefix="/api/trash", tags=["trash"])

Kind = Literal["file", "vault", "doc"]


@router.get("", response_model=list[TrashEntry])
def list_trash(request: Request, conn: sqlite3.Connection = Depends(get_db)):
    # 열 때마다 보관 기간이 지난 것부터 정리 (서버를 오래 켜 둬도 30일 규칙이 지켜지게)
    trash.purge_expired(conn, request.app.state.files_dir, config.TRASH_DAYS)
    return trash.list_entries(conn, config.TRASH_DAYS)


@router.post("/{kind}/{entry_id}/restore", response_model=TrashRestoreResult)
def restore(kind: Kind, entry_id: int, conn: sqlite3.Connection = Depends(get_db)):
    name = trash.restore(conn, kind, entry_id)
    if name is None:
        raise HTTPException(404, "휴지통에 없는 항목입니다.")
    return {"name": name}


@router.delete("/{kind}/{entry_id}", status_code=204)
def purge(kind: Kind, entry_id: int, request: Request, conn: sqlite3.Connection = Depends(get_db)):
    if not trash.purge(conn, request.app.state.files_dir, kind, entry_id):
        raise HTTPException(404, "휴지통에 없는 항목입니다.")


@router.delete("", status_code=204)
def empty(request: Request, conn: sqlite3.Connection = Depends(get_db)):
    trash.purge_all(conn, request.app.state.files_dir)
