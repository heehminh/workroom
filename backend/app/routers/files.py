import sqlite3
from pathlib import PurePath
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, Form, HTTPException, Response, UploadFile
from fastapi.concurrency import run_in_threadpool

from .. import config, csv_io, repo, xlsx_io
from ..deps import get_db
from ..schemas import (
    FileDetail, FileSummary, RenameRequest, SaveVersionRequest, SheetInfo, TableData, VersionSummary,
)

Format = Literal["csv", "xlsx"]

router = APIRouter(prefix="/api/files", tags=["files"])


def _require_file(conn: sqlite3.Connection, file_id: int) -> dict:
    f = repo.get_file(conn, file_id)
    if f is None:
        raise HTTPException(404, "파일을 찾을 수 없습니다.")
    return f


@router.get("", response_model=list[FileSummary])
def list_files(conn: sqlite3.Connection = Depends(get_db)):
    return repo.list_files(conn)


async def _read_upload(file: UploadFile) -> bytes:
    raw = await file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(raw) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"파일이 너무 큽니다 (최대 {config.MAX_UPLOAD_BYTES // 1024 // 1024}MB).")
    if PurePath(file.filename or "").suffix.lower() == ".xls" or raw[:4] == bytes.fromhex("d0cf11e0"):
        raise HTTPException(400, "엑셀 97-2003 형식(.xls)은 열 수 없습니다. 엑셀에서 .xlsx 로 저장해서 올려 주세요.")
    return raw


@router.post("/sheets", response_model=list[SheetInfo])
async def list_sheets(file: UploadFile):
    """엑셀 파일의 (값이 있는) 시트 목록. 여러 개면 화면에서 하나를 골라 sheet 로 다시 올린다."""
    raw = await _read_upload(file)
    if not xlsx_io.is_xlsx(raw):
        raise HTTPException(400, "엑셀(.xlsx) 파일이 아닙니다.")
    try:
        return await run_in_threadpool(xlsx_io.sheet_info, raw)
    except xlsx_io.XlsxError as e:
        raise HTTPException(400, str(e)) from e


@router.post("", response_model=FileDetail, status_code=201)
async def upload_file(
    file: UploadFile, sheet: str | None = Form(default=None), conn: sqlite3.Connection = Depends(get_db),
):
    raw = await _read_upload(file)
    name = PurePath(file.filename or "untitled.csv").name
    if xlsx_io.is_xlsx(raw):
        try:
            title, headers, rows, marks = await run_in_threadpool(xlsx_io.read, raw, sheet)
        except xlsx_io.XlsxError as e:
            raise HTTPException(400, str(e)) from e
        if sheet is not None:  # 여러 시트 중 하나를 골랐으면 이름에 시트를 붙인다
            p = PurePath(name)
            name = f"{p.stem} ({title}){p.suffix}"
        file_id = repo.create_file(
            conn, name=name, headers=headers, rows=rows, delimiter=",", encoding="xlsx", marks=marks,
        )
        return repo.get_file(conn, file_id)
    parsed = csv_io.parse(raw)
    if not parsed.headers:
        raise HTTPException(400, "비어 있는 CSV 파일입니다.")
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
async def export_file(file_id: int, format: Format = "csv", conn: sqlite3.Connection = Depends(get_db)):
    f = _require_file(conn, file_id)
    return await table_response(stem(f["name"]), f, format)


_KNOWN_SUFFIXES = {".csv", ".tsv", ".txt", ".xlsx", ".xlsm"}


def stem(name: str) -> str:
    """내려받을 파일 이름의 몸통 (book.xlsx → book, data.csv → data)"""
    p = PurePath(name)
    return p.stem if p.suffix.lower() in _KNOWN_SUFFIXES else name


async def table_response(base: str, table: dict, format: Format) -> Response:
    """table: headers, rows, marks (파일 또는 버전), delimiter 는 CSV 일 때만 쓴다"""
    if format == "xlsx":
        content = await run_in_threadpool(xlsx_io.write, base, table["headers"], table["rows"], table["marks"])
        media_type, name = xlsx_io.XLSX_MEDIA_TYPE, base + ".xlsx"
    else:
        content = csv_io.to_csv_bytes(table["headers"], table["rows"], table.get("delimiter", ","))
        media_type, name = "text/csv; charset=utf-8", base + ".csv"
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )
