"""문서 편집기 API: 문서 목록·초안 자동 저장·버전 기록. (구조는 /api/files, /api/versions 와 같다)"""
import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from .. import docs_repo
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


@router.get("/{doc_id}", response_model=DocDetail)
def get_doc(doc_id: int, conn: sqlite3.Connection = Depends(get_db)):
    return _require_doc(conn, doc_id)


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
