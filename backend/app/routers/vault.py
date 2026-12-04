"""파일 보관함 API: 아무 파일이나 올려 두고 원본 그대로 다시 받는다."""
import mimetypes
import sqlite3
from pathlib import PurePath

from fastapi import APIRouter, Depends, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse

from .. import config, vault_repo
from ..blobs import BlobStore, TooLarge
from ..deps import get_db
from ..schemas import VaultItem, VaultItemDetail, VaultItemUpdate, VaultStats, VaultTag, VaultUploadResult

router = APIRouter(prefix="/api/vault", tags=["vault"])

# 운영체제 설정에 따라 결과가 달라지지 않도록 자주 쓰는 형식은 직접 정해 둔다
mimetypes.add_type("application/pdf", ".pdf")
mimetypes.add_type("text/plain", ".txt")
mimetypes.add_type("text/csv", ".csv")


def get_blobs(request: Request) -> BlobStore:
    return BlobStore(request.app.state.files_dir)


def _require_item(conn: sqlite3.Connection, item_id: int) -> dict:
    item = vault_repo.get_item(conn, item_id)
    if item is None:
        raise HTTPException(404, "보관함 항목을 찾을 수 없습니다.")
    return item


def _content_type(name: str, declared: str | None) -> str:
    guessed, _ = mimetypes.guess_type(name)
    ctype = guessed or declared or "application/octet-stream"
    return ctype.split(";")[0].strip().lower()


# PDF 는 끝에 %%EOF 가 있어야 한다. 변환·다운로드가 끝나기 전에 올리면 앞부분만 들어와서 열리지 않는다.
PDF_TAIL = 4096


def _pdf_complete(path) -> bool:
    with open(path, "rb") as f:
        f.seek(0, 2)
        f.seek(max(0, f.tell() - PDF_TAIL))
        return b"%%EOF" in f.read()


def _size_text(size: int) -> str:
    return f"{size / 1024 / 1024:.1f}MB" if size >= 1024 * 1024 else f"{max(1, round(size / 1024))}KB"


async def _store_upload(
    conn: sqlite3.Connection, blobs: BlobStore, file: UploadFile, item_id: int | None, note: str,
    tags: list[str] | None = None,
) -> dict:
    name = PurePath(file.filename or "").name.strip()
    if not name:
        raise HTTPException(400, "파일 이름이 없습니다.")
    try:
        sha, size = await blobs.save(file.read, config.MAX_VAULT_UPLOAD_BYTES)
    except TooLarge:
        raise HTTPException(413, f"파일이 너무 큽니다 (최대 {config.MAX_VAULT_UPLOAD_BYTES // 1024 // 1024}MB).")
    # 보관함은 어떤 파일이든 받는다. 다만 잘린 PDF 는 열리지 않으므로 알려 준다
    warning = None
    if _content_type(name, file.content_type) == "application/pdf" and not _pdf_complete(blobs.path_for(sha)):
        warning = (
            f"'{name}' 은(는) 끝까지 저장되지 않은 PDF 같습니다 ({_size_text(size)} 에서 끊김). "
            "변환이나 다운로드가 끝나기 전에 올렸다면, 완성된 파일을 다시 올려 새 버전을 만드세요."
        )

    try:
        status = "new_version"
        if item_id is None:
            item_id = vault_repo.find_item_by_name(conn, name)
        if item_id is None:
            item_id = vault_repo.create_item(conn, name, note, tags)
            status = "created"
        else:
            latest = _require_item(conn, item_id)["latest"]
            if latest and latest["sha256"] == sha:
                return {"status": "unchanged", "item": vault_repo.get_item(conn, item_id), "version": latest, "warning": warning}
        version_id = vault_repo.add_version(
            conn, item_id, original_name=name, content_type=_content_type(name, file.content_type),
            size=size, sha256=sha,
        )
    except BaseException:
        # DB 기록에 실패했고 다른 버전도 이 파일을 쓰지 않으면 디스크에서 지운다
        if not vault_repo.sha_in_use(conn, sha):
            blobs.delete(sha)
        raise
    return {
        "status": status,
        "item": vault_repo.get_item(conn, item_id),
        "version": vault_repo.get_version(conn, version_id),
        "warning": warning,
    }


@router.get("/stats", response_model=VaultStats)
def stats(conn: sqlite3.Connection = Depends(get_db)):
    return vault_repo.stats(conn)


@router.get("/tags", response_model=list[VaultTag])
def list_tags(conn: sqlite3.Connection = Depends(get_db)):
    return vault_repo.list_tags(conn)


@router.get("/items", response_model=list[VaultItem])
def list_items(q: str = "", tag: str = "", conn: sqlite3.Connection = Depends(get_db)):
    return vault_repo.list_items(conn, q.strip(), tag.strip())


@router.post("/items", response_model=VaultUploadResult, status_code=201)
async def upload(
    file: UploadFile,
    note: str = Form(default="", max_length=2000),
    tags: list[str] = Form(default=[]),
    conn: sqlite3.Connection = Depends(get_db),
    blobs: BlobStore = Depends(get_blobs),
):
    """파일을 올린다. 같은 이름의 항목이 있으면 그 항목의 새 버전이 된다.
    tags 는 새 항목이 만들어질 때만 붙는다 (기존 항목의 태그는 그대로)."""
    return await _store_upload(conn, blobs, file, None, note.strip(), tags)


@router.get("/items/{item_id}", response_model=VaultItemDetail)
def get_item(item_id: int, conn: sqlite3.Connection = Depends(get_db)):
    item = _require_item(conn, item_id)
    item["versions"] = vault_repo.list_versions(conn, item_id)
    return item


@router.post("/items/{item_id}/versions", response_model=VaultUploadResult, status_code=201)
async def upload_version(
    item_id: int,
    file: UploadFile,
    conn: sqlite3.Connection = Depends(get_db),
    blobs: BlobStore = Depends(get_blobs),
):
    """특정 항목에 새 버전을 올린다 (파일 이름이 달라도 됨)."""
    _require_item(conn, item_id)
    return await _store_upload(conn, blobs, file, item_id, "")


@router.patch("/items/{item_id}", response_model=VaultItem)
def update_item(item_id: int, body: VaultItemUpdate, conn: sqlite3.Connection = Depends(get_db)):
    name = body.name.strip() if body.name is not None else None
    if name == "":
        raise HTTPException(400, "이름을 비울 수 없습니다.")
    note = body.note.strip() if body.note is not None else None
    if not vault_repo.update_item(conn, item_id, name=name, note=note, tags=body.tags):
        raise HTTPException(404, "보관함 항목을 찾을 수 없습니다.")
    return _require_item(conn, item_id)


@router.delete("/items/{item_id}", status_code=204)
def delete_item(item_id: int, conn: sqlite3.Connection = Depends(get_db)):
    """휴지통으로 옮긴다 (파일 내용은 완전히 지울 때까지 남음)."""
    if not vault_repo.trash_item(conn, item_id):
        raise HTTPException(404, "보관함 항목을 찾을 수 없습니다.")


@router.delete("/versions/{version_id}", status_code=204)
def delete_version(
    version_id: int, conn: sqlite3.Connection = Depends(get_db), blobs: BlobStore = Depends(get_blobs)
):
    v = vault_repo.get_version(conn, version_id)
    if v is None:
        raise HTTPException(404, "버전을 찾을 수 없습니다.")
    if _require_item(conn, v["item_id"])["version_count"] <= 1:
        raise HTTPException(409, "마지막 남은 버전입니다. 항목 자체를 삭제하세요.")
    for sha in vault_repo.delete_version(conn, version_id):
        blobs.delete(sha)


@router.get("/versions/{version_id}/download")
def download_version(
    version_id: int,
    inline: bool = False,
    conn: sqlite3.Connection = Depends(get_db),
    blobs: BlobStore = Depends(get_blobs),
):
    """inline=true 이면 브라우저에서 바로 연다 (미리보기 가능한 형식만, 나머지는 항상 다운로드)."""
    v = vault_repo.get_version(conn, version_id)
    if v is None:
        raise HTTPException(404, "버전을 찾을 수 없습니다.")
    path = blobs.path_for(v["sha256"])
    if not path.exists():
        raise HTTPException(410, "파일이 디스크에서 사라졌습니다. backend/data/files 폴더를 확인하세요.")
    return FileResponse(
        path,
        media_type=v["content_type"],
        filename=v["original_name"],
        content_disposition_type="inline" if inline and v["previewable"] else "attachment",
        headers={"X-Content-Type-Options": "nosniff"},
    )
