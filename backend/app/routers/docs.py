"""문서 편집기 API: 문서 목록·초안 자동 저장·버전 기록. (구조는 /api/files, /api/versions 와 같다)"""
import sqlite3
from pathlib import PurePath
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile

from .. import config, docs_repo, docx_io
from ..deps import get_db
from ..schemas import (
    DocCreate, DocDetail, DocDraft, DocSummary, DocVersionDetail, DocVersionSummary, RenameRequest, SaveVersionRequest,
)

router = APIRouter(prefix="/api/docs", tags=["docs"])
versions_router = APIRouter(prefix="/api/doc-versions", tags=["docs"])

NOT_FOUND = "문서를 찾을 수 없습니다."


def _require_doc(conn: sqlite3.Connection, doc_id: int) -> dict:
    doc = docs_repo.get_doc(conn, doc_id)
    if doc is None:
        raise HTTPException(404, NOT_FOUND)
    return doc


DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _docx_response(html: str, name: str) -> Response:
    filename = f"{name}.docx"
    return Response(
        docx_io.html_to_docx(html, name),
        media_type=DOCX_TYPE,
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
    doc_id = docs_repo.create_doc(conn, body.name.strip() or "제목 없는 문서", body.content)
    return docs_repo.get_doc(conn, doc_id)


@router.post("/import", response_model=DocDetail, status_code=201)
async def import_docx(file: UploadFile, conn: sqlite3.Connection = Depends(get_db)):
    """Word(.docx) 파일로 새 문서를 만든다."""
    filename = PurePath(file.filename or "문서.docx").name
    if not filename.lower().endswith(".docx"):
        raise HTTPException(400, "Word(.docx) 파일만 가져올 수 있습니다. (.doc 는 Word 에서 .docx 로 저장한 뒤 올려 주세요)")
    raw = await file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(raw) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"파일이 너무 큽니다 (최대 {config.MAX_UPLOAD_BYTES // 1024 // 1024}MB).")
    try:
        html = docx_io.docx_to_html(raw)
    except docx_io.DocxError as e:
        raise HTTPException(400, str(e)) from e
    name = PurePath(filename).stem.strip() or "가져온 문서"
    doc_id = docs_repo.create_doc(conn, name, html, kind="import", note=f"{filename}에서 가져옴")
    return docs_repo.get_doc(conn, doc_id)


@router.get("/{doc_id}", response_model=DocDetail)
def get_doc(doc_id: int, conn: sqlite3.Connection = Depends(get_db)):
    return _require_doc(conn, doc_id)


@router.get("/{doc_id}/export")
def export_docx(doc_id: int, conn: sqlite3.Connection = Depends(get_db)):
    """현재 본문을 Word(.docx) 로 내려받는다."""
    doc = _require_doc(conn, doc_id)
    return _docx_response(doc["content"], doc["name"])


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
def export_version_docx(version_id: int, conn: sqlite3.Connection = Depends(get_db)):
    v = _require_version(conn, version_id)
    doc = _require_doc(conn, v["doc_id"])
    return _docx_response(v["content"], f"{doc['name']} v{v['version_no']}")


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
