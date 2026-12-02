import sqlite3
from pathlib import PurePath
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile

from .. import config, csv_io, repo
from ..deps import get_db
from ..schemas import FileDetail, FileSummary, RenameRequest, SaveVersionRequest, TableData, VersionSummary

router = APIRouter(prefix="/api/files", tags=["files"])


def _require_file(conn: sqlite3.Connection, file_id: int) -> dict:
    f = repo.get_file(conn, file_id)
    if f is None:
        raise HTTPException(404, "파일을 찾을 수 없습니다.")
    return f


@router.get("", response_model=list[FileSummary])
def list_files(conn: sqlite3.Connection = Depends(get_db)):
    return repo.list_files(conn)


@router.post("", response_model=FileDetail, status_code=201)
async def upload_file(file: UploadFile, conn: sqlite3.Connection = Depends(get_db)):
    raw = await file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(raw) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"파일이 너무 큽니다 (최대 {config.MAX_UPLOAD_BYTES // 1024 // 1024}MB).")
    parsed = csv_io.parse(raw)
    if not parsed.headers:
        raise HTTPException(400, "비어 있는 CSV 파일입니다.")
    name = PurePath(file.filename or "untitled.csv").name
    file_id = repo.create_file(
        conn, name=name, headers=parsed.headers, rows=parsed.rows,
        delimiter=parsed.delimiter, encoding=parsed.encoding,
    )
    return repo.get_file(conn, file_id)


@router.get("/{file_id}", response_model=FileDetail)
def get_file(file_id: int, conn: sqlite3.Connection = Depends(get_db)):
    return _require_file(conn, file_id)


@router.put("/{file_id}/draft", response_model=FileSummary)
def save_draft(file_id: int, body: TableData, conn: sqlite3.Connection = Depends(get_db)):
    if not repo.save_draft(conn, file_id, body.headers, body.rows, body.marks):
        raise HTTPException(404, "파일을 찾을 수 없습니다.")
    return _require_file(conn, file_id)


@router.patch("/{file_id}", response_model=FileSummary)
def rename_file(file_id: int, body: RenameRequest, conn: sqlite3.Connection = Depends(get_db)):
    if not repo.rename_file(conn, file_id, body.name.strip()):
        raise HTTPException(404, "파일을 찾을 수 없습니다.")
    return _require_file(conn, file_id)


@router.delete("/{file_id}", status_code=204)
def delete_file(file_id: int, conn: sqlite3.Connection = Depends(get_db)):
    """휴지통으로 옮긴다. 완전히 지우려면 /api/trash 를 쓴다."""
    if not repo.trash_file(conn, file_id):
        raise HTTPException(404, "파일을 찾을 수 없습니다.")


@router.get("/{file_id}/versions", response_model=list[VersionSummary])
def list_versions(file_id: int, conn: sqlite3.Connection = Depends(get_db)):
    _require_file(conn, file_id)
    return repo.list_versions(conn, file_id)


@router.post("/{file_id}/versions", response_model=VersionSummary, status_code=201)
def save_version(file_id: int, body: SaveVersionRequest, conn: sqlite3.Connection = Depends(get_db)):
    version_id = repo.save_version(conn, file_id, body.note.strip())
    if version_id is None:
        raise HTTPException(404, "파일을 찾을 수 없습니다.")
    return repo.get_version(conn, version_id)


@router.get("/{file_id}/export")
def export_file(file_id: int, conn: sqlite3.Connection = Depends(get_db)):
    f = _require_file(conn, file_id)
    return csv_response(f["name"], f["headers"], f["rows"], f["delimiter"])


def csv_response(name: str, headers: list[str], rows: list[list[str]], delimiter: str) -> Response:
    if not name.lower().endswith(".csv"):
        name += ".csv"
    return Response(
        content=csv_io.to_csv_bytes(headers, rows, delimiter),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )
