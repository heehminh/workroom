"""문서 폴더(대분류) API. 폴더를 지워도 안의 문서는 지워지지 않고 폴더 없음으로 돌아간다."""
import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from .. import docs_repo
from ..deps import get_db
from ..schemas import DocFolder, DocFolderCreate, DocLayout

router = APIRouter(prefix="/api/doc-folders", tags=["docs"])
layout_router = APIRouter(prefix="/api/doc-layout", tags=["docs"])
NOT_FOUND = "폴더를 찾을 수 없습니다."


@router.get("", response_model=list[DocFolder])
def list_folders(conn: sqlite3.Connection = Depends(get_db)):
    return docs_repo.list_folders(conn)


@router.post("", response_model=DocFolder, status_code=201)
def create_folder(body: DocFolderCreate, conn: sqlite3.Connection = Depends(get_db)):
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "폴더 이름을 비울 수 없습니다.")
    return docs_repo.get_folder(conn, docs_repo.create_folder(conn, name))


@router.patch("/{folder_id}", response_model=DocFolder)
def rename_folder(folder_id: int, body: DocFolderCreate, conn: sqlite3.Connection = Depends(get_db)):
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "폴더 이름을 비울 수 없습니다.")
    if not docs_repo.rename_folder(conn, folder_id, name):
        raise HTTPException(404, NOT_FOUND)
    return docs_repo.get_folder(conn, folder_id)


@router.delete("/{folder_id}", status_code=204)
def delete_folder(folder_id: int, conn: sqlite3.Connection = Depends(get_db)):
    if not docs_repo.delete_folder(conn, folder_id):
        raise HTTPException(404, NOT_FOUND)


@layout_router.put("", status_code=204)
def set_layout(body: DocLayout, conn: sqlite3.Connection = Depends(get_db)):
    """문서 목록의 순서(폴더 순서, 문서 순서와 들어 있는 폴더)를 한 번에 저장한다."""
    doc_ids = [d.id for d in body.docs]
    if len(set(doc_ids)) != len(doc_ids) or len(set(body.folders)) != len(body.folders):
        raise HTTPException(400, "같은 항목이 두 번 들어 있습니다.")
    folders = docs_repo.folder_ids(conn)
    if not set(body.folders) <= folders or any(d.folder_id is not None and d.folder_id not in folders for d in body.docs):
        raise HTTPException(404, NOT_FOUND)
    if not set(doc_ids) <= docs_repo.live_doc_ids(conn):
        raise HTTPException(404, "문서를 찾을 수 없습니다.")
    docs_repo.set_layout(conn, body.folders, [(d.id, d.folder_id) for d in body.docs])
