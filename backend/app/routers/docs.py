"""문서 편집기 API: 문서 목록·초안 자동 저장·버전 기록, Word·한/글 가져오기·내보내기. (구조는 /api/files, /api/versions 와 같다)"""
import sqlite3
from typing import Literal
from pathlib import PurePath
from urllib.parse import quote

from fastapi import APIRouter, Depends, Form, HTTPException, Response, UploadFile
from fastapi.concurrency import run_in_threadpool

from .. import config, docs_repo, docx_io, hwpx_io
from ..deps import get_db
from ..schemas import (
    DocCreate, DocDetail, DocDraft, DocMove, DocSummary, DocVersionDetail, DocVersionSummary, RenameRequest, SaveVersionRequest,
)

router = APIRouter(prefix="/api/docs", tags=["docs"])
versions_router = APIRouter(prefix="/api/doc-versions", tags=["docs"])

NOT_FOUND = "문서를 찾을 수 없습니다."


def _require_doc(conn: sqlite3.Connection, doc_id: int) -> dict:
    doc = docs_repo.get_doc(conn, doc_id)
    if doc is None:
        raise HTTPException(404, NOT_FOUND)
    return doc


Format = Literal["docx", "hwpx"]

EXPORTERS = {
    "docx": (docx_io.html_to_docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    "hwpx": (hwpx_io.html_to_hwpx, "application/hwp+zip"),
}

# 가져올 수 있는 확장자 → (변환 함수, 그 형식이 읽지 못할 때 나는 오류)
IMPORTERS = {
    ".docx": (docx_io.docx_to_html, docx_io.DocxError),
    ".hwpx": (hwpx_io.hwpx_to_html, hwpx_io.HwpxError),
    ".hwp": (hwpx_io.hwpx_to_html, hwpx_io.HwpxError),
}


def _export_response(html: str, name: str, fmt: Format) -> Response:
    convert, media_type = EXPORTERS[fmt]
    filename = f"{name}.{fmt}"
    return Response(
        convert(html, name),
        media_type=media_type,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"},
    )


def _require_version(conn: sqlite3.Connection, version_id: int) -> dict:
    v = docs_repo.get_version(conn, version_id)
    if v is None:
        raise HTTPException(404, "버전을 찾을 수 없습니다.")
    return v


@router.get("", response_model=list[DocSummary])
def list_docs(conn: sqlite3.Connection = Depends(get_db)):
    return docs_repo.list_docs(conn)


@router.post("", response_model=DocDetail, status_code=201)
def create_doc(body: DocCreate, conn: sqlite3.Connection = Depends(get_db)):
    doc_id = docs_repo.create_doc(conn, body.name.strip() or "제목 없는 문서", body.content, folder_id=body.folder_id)
    return docs_repo.get_doc(conn, doc_id)


@router.post("/import", response_model=DocDetail, status_code=201)
async def import_document(
    file: UploadFile, folder_id: int | None = Form(default=None), conn: sqlite3.Connection = Depends(get_db),
):
    """Word(.docx)·한/글(.hwpx, .hwp) 파일로 새 문서를 만든다."""
    filename = PurePath(file.filename or "문서").name
    suffix = PurePath(filename).suffix.lower()
    if suffix not in IMPORTERS:
        raise HTTPException(
            400, "Word(.docx)나 한/글(.hwpx, .hwp) 파일만 가져올 수 있습니다. (.doc 는 Word 에서 .docx 로 저장한 뒤 올려 주세요)"
        )
    raw = await file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(raw) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"파일이 너무 큽니다 (최대 {config.MAX_UPLOAD_BYTES // 1024 // 1024}MB).")
    convert, error = IMPORTERS[suffix]
    try:
        html = await run_in_threadpool(convert, raw)  # 큰 파일 변환이 다른 요청을 막지 않게
    except error as e:
        raise HTTPException(400, str(e)) from e
    name = PurePath(filename).stem.strip() or "가져온 문서"
    doc_id = docs_repo.create_doc(conn, name, html, kind="import", note=f"{filename}에서 가져옴", folder_id=folder_id)
    return docs_repo.get_doc(conn, doc_id)


@router.get("/{doc_id}", response_model=DocDetail)
def get_doc(doc_id: int, conn: sqlite3.Connection = Depends(get_db)):
    return _require_doc(conn, doc_id)


@router.get("/{doc_id}/export")
def export_document(doc_id: int, format: Format = "docx", conn: sqlite3.Connection = Depends(get_db)):
    """현재 본문을 Word(.docx) 나 한/글(.hwpx) 로 내려받는다."""
    doc = _require_doc(conn, doc_id)
    return _export_response(doc["content"], doc["name"], format)


@router.put("/{doc_id}/draft", response_model=DocSummary)
def save_draft(doc_id: int, body: DocDraft, conn: sqlite3.Connection = Depends(get_db)):
    if not docs_repo.save_draft(conn, doc_id, body.content):
        raise HTTPException(404, NOT_FOUND)
    return _require_doc(conn, doc_id)


@router.patch("/{doc_id}", response_model=DocSummary)
def rename_doc(doc_id: int, body: RenameRequest, conn: sqlite3.Connection = Depends(get_db)):
    if not docs_repo.rename_doc(conn, doc_id, body.name.strip()):
        raise HTTPException(404, NOT_FOUND)
    return _require_doc(conn, doc_id)


@router.put("/{doc_id}/folder", response_model=DocSummary)
def move_doc(doc_id: int, body: DocMove, conn: sqlite3.Connection = Depends(get_db)):
    """문서를 다른 폴더로 옮긴다 (folder_id 가 null 이면 폴더 밖으로)."""
    if body.folder_id is not None and docs_repo.get_folder(conn, body.folder_id) is None:
        raise HTTPException(404, "폴더를 찾을 수 없습니다.")
    if not docs_repo.move_doc(conn, doc_id, body.folder_id):
        raise HTTPException(404, NOT_FOUND)
    return _require_doc(conn, doc_id)


@router.delete("/{doc_id}", status_code=204)
def delete_doc(doc_id: int, conn: sqlite3.Connection = Depends(get_db)):
    """휴지통으로 옮긴다."""
    if not docs_repo.trash_doc(conn, doc_id):
        raise HTTPException(404, NOT_FOUND)


@router.get("/{doc_id}/versions", response_model=list[DocVersionSummary])
def list_versions(doc_id: int, conn: sqlite3.Connection = Depends(get_db)):
    _require_doc(conn, doc_id)
    return docs_repo.list_versions(conn, doc_id)


@router.post("/{doc_id}/versions", response_model=DocVersionSummary, status_code=201)
def save_version(doc_id: int, body: SaveVersionRequest, conn: sqlite3.Connection = Depends(get_db)):
    version_id = docs_repo.save_version(conn, doc_id, body.note.strip())
    if version_id is None:
        raise HTTPException(404, NOT_FOUND)
    return docs_repo.get_version(conn, version_id)


@versions_router.get("/{version_id}", response_model=DocVersionDetail)
def get_version(version_id: int, conn: sqlite3.Connection = Depends(get_db)):
    return _require_version(conn, version_id)


@versions_router.get("/{version_id}/export")
def export_version(version_id: int, format: Format = "docx", conn: sqlite3.Connection = Depends(get_db)):
    v = _require_version(conn, version_id)
    doc = _require_doc(conn, v["doc_id"])
    return _export_response(v["content"], f"{doc['name']} v{v['version_no']}", format)


@versions_router.post("/{version_id}/restore", response_model=DocVersionSummary, status_code=201)
def restore_version(version_id: int, conn: sqlite3.Connection = Depends(get_db)):
    new_id = docs_repo.restore_version(conn, version_id)
    if new_id is None:
        raise HTTPException(404, "버전을 찾을 수 없습니다.")
    return docs_repo.get_version(conn, new_id)


@versions_router.delete("/{version_id}", status_code=204)
def delete_version(version_id: int, conn: sqlite3.Connection = Depends(get_db)):
    if not docs_repo.delete_version(conn, version_id):
        raise HTTPException(404, "버전을 찾을 수 없습니다.")
