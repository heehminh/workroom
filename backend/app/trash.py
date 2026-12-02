"""휴지통: 표 편집 파일, 보관함 항목, 문서를 함께 다룬다. (SQL 은 repo.py / vault_repo.py / docs_repo.py 에 있다)"""
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import docs_repo, repo, vault_repo
from .blobs import BlobStore


def _parse(ts: str) -> datetime:
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _format_bytes(n: int) -> str:
    size = float(n)
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024 or unit == "GB":
            return f"{size:.0f}{unit}" if unit == "B" else f"{size:.1f}{unit}"
        size /= 1024
    return f"{n}B"


def list_entries(conn: sqlite3.Connection, keep_days: int) -> list[dict]:
    """휴지통 목록 (최근에 지운 것부터)"""
    entries = []
    for f in repo.list_trashed_files(conn):
        entries.append({
            "kind": "file", "id": f["id"], "name": f["name"], "deleted_at": f["deleted_at"],
            "detail": f"{f['row_count']:,}행 · {f['col_count']}열 · 버전 {f['version_count']}개",
        })
    for item in vault_repo.list_trashed_items(conn):
        latest = item["latest"]
        size = _format_bytes(latest["size"]) if latest else "-"
        entries.append({
            "kind": "vault", "id": item["id"], "name": item["name"], "deleted_at": item["deleted_at"],
            "detail": f"{size} · 버전 {item['version_count']}개",
        })
    for d in docs_repo.list_trashed_docs(conn):
        entries.append({
            "kind": "doc", "id": d["id"], "name": d["name"], "deleted_at": d["deleted_at"],
            "detail": f"{d['chars']:,}자 · 버전 {d['version_count']}개",
        })
    for e in entries:
        e["purge_at"] = _iso(_parse(e["deleted_at"]) + timedelta(days=keep_days))
    entries.sort(key=lambda e: e["deleted_at"], reverse=True)
    return entries


def restore(conn: sqlite3.Connection, kind: str, entry_id: int) -> str | None:
    """복원한 이름을 돌려준다. 휴지통에 없으면 None."""
    if kind == "file":
        if not repo.restore_file(conn, entry_id):
            return None
        return repo.get_file(conn, entry_id)["name"]
    if kind == "doc":
        return docs_repo.restore_doc(conn, entry_id)
    return vault_repo.restore_item(conn, entry_id)


def purge(conn: sqlite3.Connection, files_dir: Path, kind: str, entry_id: int) -> bool:
    """완전히 지운다. 보관함 항목은 다른 곳에서 쓰지 않는 파일 내용도 디스크에서 지운다."""
    if kind == "file":
        return repo.purge_file(conn, entry_id)
    if kind == "doc":
        return docs_repo.purge_doc(conn, entry_id)
    orphaned = vault_repo.purge_item(conn, entry_id)
    if orphaned is None:
        return False
    blobs = BlobStore(files_dir)
    for sha in orphaned:
        blobs.delete(sha)
    return True


def purge_all(conn: sqlite3.Connection, files_dir: Path) -> int:
    """휴지통 비우기. 지운 개수를 돌려준다."""
    return sum(purge(conn, files_dir, e["kind"], e["id"]) for e in list_entries(conn, 0))


def purge_expired(conn: sqlite3.Connection, files_dir: Path, keep_days: int, now: datetime | None = None) -> int:
    """보관 기간이 지난 항목을 완전히 지운다. 지운 개수를 돌려준다."""
    before = _iso((now or datetime.now(timezone.utc)) - timedelta(days=keep_days))
    count = 0
    for file_id in repo.expired_trashed_files(conn, before):
        count += purge(conn, files_dir, "file", file_id)
    for item_id in vault_repo.expired_trashed_items(conn, before):
        count += purge(conn, files_dir, "vault", item_id)
    for doc_id in docs_repo.expired_trashed_docs(conn, before):
        count += purge(conn, files_dir, "doc", doc_id)
    return count
