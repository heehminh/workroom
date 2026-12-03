"""보관함 PDF 위에 붙이는 메모지 API. 메모는 버전마다 따로 저장되고, 원본 PDF 파일은 바꾸지 않는다."""
import sqlite3
from pathlib import PurePath
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.concurrency import run_in_threadpool

from .. import pdf_notes, vault_repo
from ..blobs import BlobStore
from ..deps import get_db
from ..schemas import PdfNote, PdfNoteCreate, PdfNoteUpdate
from .vault import get_blobs

router = APIRouter(prefix="/api/vault", tags=["pdf-notes"])


def _require_pdf(conn: sqlite3.Connection, version_id: int) -> dict:
    v = vault_repo.get_version(conn, version_id)
    if v is None:
        raise HTTPException(404, "버전을 찾을 수 없습니다.")
    if v["content_type"] != "application/pdf":
        raise HTTPException(400, "PDF 파일에만 메모를 붙일 수 있습니다.")
    return v


def _pdf_path(blobs: BlobStore, v: dict):
    path = blobs.path_for(v["sha256"])
    if not path.exists():
        raise HTTPException(410, "파일이 디스크에서 사라졌습니다. backend/data/files 폴더를 확인하세요.")
    return path


def _require_note(conn: sqlite3.Connection, note_id: int) -> dict:
    note = vault_repo.get_note(conn, note_id)
    if note is None:
        raise HTTPException(404, "메모를 찾을 수 없습니다.")
    return note


@router.get("/versions/{version_id}/notes", response_model=list[PdfNote])
def list_notes(version_id: int, conn: sqlite3.Connection = Depends(get_db)):
    _require_pdf(conn, version_id)
    return vault_repo.list_notes(conn, version_id)


@router.post("/versions/{version_id}/notes", response_model=PdfNote, status_code=201)
def create_note(version_id: int, body: PdfNoteCreate, conn: sqlite3.Connection = Depends(get_db)):
    _require_pdf(conn, version_id)
    note_id = vault_repo.create_note(
        conn, version_id, page=body.page, x=body.x, y=body.y, text=body.text, color=body.color
    )
    return vault_repo.get_note(conn, note_id)


@router.patch("/notes/{note_id}", response_model=PdfNote)
def update_note(note_id: int, body: PdfNoteUpdate, conn: sqlite3.Connection = Depends(get_db)):
    if not vault_repo.update_note(conn, note_id, body.model_dump(exclude_unset=True)):
        raise HTTPException(404, "메모를 찾을 수 없습니다.")
    return _require_note(conn, note_id)


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: int, conn: sqlite3.Connection = Depends(get_db)):
    if not vault_repo.delete_note(conn, note_id):
        raise HTTPException(404, "메모를 찾을 수 없습니다.")


@router.post("/versions/{version_id}/notes/copy", response_model=list[PdfNote])
async def copy_notes(
    version_id: int, source: int, conn: sqlite3.Connection = Depends(get_db), blobs: BlobStore = Depends(get_blobs),
):
    """같은 항목의 다른 버전(source)에 붙인 메모를 이 버전으로 복사한다."""
    target = _require_pdf(conn, version_id)
    src = _require_pdf(conn, source)
    if src["item_id"] != target["item_id"] or source == version_id:
        raise HTTPException(400, "같은 항목의 다른 버전에서만 가져올 수 있습니다.")
    try:
        pages = await run_in_threadpool(pdf_notes.page_count, _pdf_path(blobs, target))
    except pdf_notes.PdfError as e:
        raise HTTPException(400, str(e)) from e
    vault_repo.copy_notes(conn, source, version_id, pages)
    return vault_repo.list_notes(conn, version_id)


@router.get("/versions/{version_id}/annotated")
async def download_annotated(
    version_id: int, conn: sqlite3.Connection = Depends(get_db), blobs: BlobStore = Depends(get_blobs),
):
    """메모를 PDF 주석(스티커 메모)으로 넣은 사본을 내려받는다."""
    v = _require_pdf(conn, version_id)
    path = _pdf_path(blobs, v)
    notes = vault_repo.list_notes(conn, version_id)
    try:
        content = await run_in_threadpool(pdf_notes.annotated, path, notes)
    except pdf_notes.PdfError as e:
        raise HTTPException(400, str(e)) from e
    name = f"{PurePath(v['original_name']).stem} (메모).pdf"
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"},
    )
