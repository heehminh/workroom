import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from .. import repo
from ..deps import get_db
from ..schemas import VersionDetail, VersionSummary
from .files import Format, stem, table_response

router = APIRouter(prefix="/api/versions", tags=["versions"])


def _require_version(conn: sqlite3.Connection, version_id: int) -> dict:
    v = repo.get_version(conn, version_id)
    if v is None:
        raise HTTPException(404, "버전을 찾을 수 없습니다.")
    return v


@router.get("/{version_id}", response_model=VersionDetail)
def get_version(version_id: int, conn: sqlite3.Connection = Depends(get_db)):
    return _require_version(conn, version_id)


@router.post("/{version_id}/restore", response_model=VersionSummary, status_code=201)
def restore_version(version_id: int, conn: sqlite3.Connection = Depends(get_db)):
    new_id = repo.restore_version(conn, version_id)
    if new_id is None:
        raise HTTPException(404, "버전을 찾을 수 없습니다.")
    return repo.get_version(conn, new_id)


@router.delete("/{version_id}", status_code=204)
def delete_version(version_id: int, conn: sqlite3.Connection = Depends(get_db)):
    if not repo.delete_version(conn, version_id):
        raise HTTPException(404, "버전을 찾을 수 없습니다.")


@router.get("/{version_id}/export")
async def export_version(version_id: int, format: Format = "csv", conn: sqlite3.Connection = Depends(get_db)):
    v = _require_version(conn, version_id)
    f = repo.get_file(conn, v["file_id"])
    return await table_response(f"{stem(f['name'])}_v{v['version_no']}", {**v, "delimiter": f["delimiter"]}, format)
