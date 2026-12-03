"""문서 편집기 DB 접근. SQL 은 이 파일에만 둔다. (구조는 repo.py 의 CSV 파일/버전과 같다)"""
import sqlite3
from html.parser import HTMLParser
from typing import Literal

from .repo import now

DocVersionKind = Literal["create", "import", "save", "restore"]

_SUMMARY_COLUMNS = """
    d.id, d.name, d.folder_id, d.position, d.chars, d.dirty, d.created_at, d.updated_at,
    (SELECT COUNT(*) FROM doc_versions v WHERE v.doc_id = d.id) AS version_count
"""
_VERSION_COLUMNS = "id, doc_id, version_no, kind, note, chars, created_at"


class _TextExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts: list[str] = []

    def handle_data(self, data):
        self.parts.append(data)


def plain_text(html: str) -> str:
    """HTML 에서 글자만 뽑는다 (글자 수 세기용)"""
    parser = _TextExtractor()
    parser.feed(html)
    parser.close()
    return "".join(parser.parts)


def count_chars(html: str) -> int:
    """공백을 뺀 글자 수"""
    return sum(1 for ch in plain_text(html) if not ch.isspace())


def _summary(row: sqlite3.Row) -> dict:
    d = dict(row)
    d["dirty"] = bool(d["dirty"])
    return d


# ---------- 문서 ----------

def list_docs(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        f"SELECT {_SUMMARY_COLUMNS} FROM docs d WHERE d.deleted_at IS NULL ORDER BY d.position, d.id DESC"
    ).fetchall()
    return [_summary(r) for r in rows]


def get_doc(conn: sqlite3.Connection, doc_id: int) -> dict | None:
    row = conn.execute(
        f"""SELECT {_SUMMARY_COLUMNS}, d.content,
               (SELECT id FROM doc_versions v WHERE v.doc_id = d.id ORDER BY version_no DESC LIMIT 1)
                   AS latest_version_id
            FROM docs d WHERE d.id = ? AND d.deleted_at IS NULL""",
        (doc_id,),
    ).fetchone()
    return _summary(row) if row else None


def create_doc(
    conn: sqlite3.Connection, name: str, content: str = "", kind: DocVersionKind = "create", note: str = "새 문서",
    folder_id: int | None = None,
) -> int:
    """문서를 만들고 첫 버전(v1)을 기록한다. 없는 폴더를 주면 폴더 없이 만든다."""
    if folder_id is not None and get_folder(conn, folder_id) is None:
        folder_id = None
    ts = now()
    with conn:
        # 새 문서는 맨 위에
        (first,) = conn.execute("SELECT COALESCE(MIN(position), 1) FROM docs").fetchone()
        cur = conn.execute(
            """INSERT INTO docs (name, content, chars, folder_id, position, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (name, content, count_chars(content), folder_id, first - 1, ts, ts),
        )
        doc_id = cur.lastrowid
        _insert_version(conn, doc_id, kind, note, content)
    return doc_id


def save_draft(conn: sqlite3.Connection, doc_id: int, content: str) -> bool:
    with conn:
        cur = conn.execute(
            """UPDATE docs SET content = ?, chars = ?, dirty = 1, updated_at = ?
               WHERE id = ? AND deleted_at IS NULL""",
            (content, count_chars(content), now(), doc_id),
        )
    return cur.rowcount > 0


def rename_doc(conn: sqlite3.Connection, doc_id: int, name: str) -> bool:
    with conn:
        cur = conn.execute(
            "UPDATE docs SET name = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL", (name, now(), doc_id)
        )
    return cur.rowcount > 0


# ---------- 휴지통 ----------

def trash_doc(conn: sqlite3.Connection, doc_id: int) -> bool:
    with conn:
        cur = conn.execute("UPDATE docs SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL", (now(), doc_id))
    return cur.rowcount > 0


def list_trashed_docs(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        f"SELECT {_SUMMARY_COLUMNS}, d.deleted_at FROM docs d WHERE d.deleted_at IS NOT NULL ORDER BY d.deleted_at DESC"
    ).fetchall()
    return [_summary(r) for r in rows]


def restore_doc(conn: sqlite3.Connection, doc_id: int) -> str | None:
    with conn:
        cur = conn.execute("UPDATE docs SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL", (doc_id,))
    if not cur.rowcount:
        return None
    return conn.execute("SELECT name FROM docs WHERE id = ?", (doc_id,)).fetchone()[0]


def purge_doc(conn: sqlite3.Connection, doc_id: int) -> bool:
    with conn:
        cur = conn.execute("DELETE FROM docs WHERE id = ? AND deleted_at IS NOT NULL", (doc_id,))
    return cur.rowcount > 0


def expired_trashed_docs(conn: sqlite3.Connection, before: str) -> list[int]:
    return [r[0] for r in conn.execute(
        "SELECT id FROM docs WHERE deleted_at IS NOT NULL AND deleted_at < ?", (before,)
    )]


# ---------- 버전 ----------

_LIVE_DOC = "doc_id IN (SELECT id FROM docs WHERE deleted_at IS NULL)"


def list_versions(conn: sqlite3.Connection, doc_id: int) -> list[dict]:
    rows = conn.execute(
        f"SELECT {_VERSION_COLUMNS} FROM doc_versions WHERE doc_id = ? ORDER BY version_no DESC", (doc_id,)
    ).fetchall()
    return [dict(r) for r in rows]


def get_version(conn: sqlite3.Connection, version_id: int) -> dict | None:
    row = conn.execute(
        f"SELECT {_VERSION_COLUMNS}, content FROM doc_versions WHERE id = ? AND {_LIVE_DOC}", (version_id,)
    ).fetchone()
    return dict(row) if row else None


def save_version(conn: sqlite3.Connection, doc_id: int, note: str) -> int | None:
    doc = get_doc(conn, doc_id)
    if doc is None:
        return None
    with conn:
        return _insert_version(conn, doc_id, "save", note, doc["content"])


def restore_version(conn: sqlite3.Connection, version_id: int) -> int | None:
    v = get_version(conn, version_id)
    if v is None:
        return None
    with conn:
        conn.execute(
            "UPDATE docs SET content = ?, chars = ?, updated_at = ? WHERE id = ?",
            (v["content"], v["chars"], now(), v["doc_id"]),
        )
        return _insert_version(conn, v["doc_id"], "restore", f"v{v['version_no']}에서 복원", v["content"])


def delete_version(conn: sqlite3.Connection, version_id: int) -> bool:
    with conn:
        cur = conn.execute(f"DELETE FROM doc_versions WHERE id = ? AND {_LIVE_DOC}", (version_id,))
    return cur.rowcount > 0


def _insert_version(conn: sqlite3.Connection, doc_id: int, kind: DocVersionKind, note: str, content: str) -> int:
    """트랜잭션 안에서 호출. 새 버전 번호를 발급하고 dirty 를 끈다."""
    ts = now()
    conn.execute("UPDATE docs SET version_seq = version_seq + 1, dirty = 0, updated_at = ? WHERE id = ?", (ts, doc_id))
    (version_no,) = conn.execute("SELECT version_seq FROM docs WHERE id = ?", (doc_id,)).fetchone()
    cur = conn.execute(
        """INSERT INTO doc_versions (doc_id, version_no, kind, note, content, chars, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (doc_id, version_no, kind, note, content, count_chars(content), ts),
    )
    return cur.lastrowid


def search_sources(conn: sqlite3.Connection) -> list[dict]:
    """검색용: 휴지통에 없는 문서 전부 (본문 HTML 포함). 글자만 뽑아 찾는 일은 search.py 가 한다."""
    rows = conn.execute(
        "SELECT id, name, content, updated_at FROM docs WHERE deleted_at IS NULL ORDER BY updated_at DESC, id DESC"
    ).fetchall()
    return [dict(r) for r in rows]


# ---------- 폴더 (대분류) ----------

_FOLDER_COLUMNS = """f.id, f.name, f.position, f.created_at, f.updated_at,
    (SELECT COUNT(*) FROM docs d WHERE d.folder_id = f.id AND d.deleted_at IS NULL) AS doc_count"""


def list_folders(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(f"SELECT {_FOLDER_COLUMNS} FROM doc_folders f ORDER BY f.position, f.id").fetchall()
    return [dict(r) for r in rows]


def get_folder(conn: sqlite3.Connection, folder_id: int) -> dict | None:
    row = conn.execute(f"SELECT {_FOLDER_COLUMNS} FROM doc_folders f WHERE f.id = ?", (folder_id,)).fetchone()
    return dict(row) if row else None


def create_folder(conn: sqlite3.Connection, name: str) -> int:
    """맨 뒤에 새 폴더"""
    ts = now()
    with conn:
        (last,) = conn.execute("SELECT COALESCE(MAX(position), -1) FROM doc_folders").fetchone()
        cur = conn.execute(
            "INSERT INTO doc_folders (name, position, created_at, updated_at) VALUES (?, ?, ?, ?)",
            (name, last + 1, ts, ts),
        )
    return cur.lastrowid


def rename_folder(conn: sqlite3.Connection, folder_id: int, name: str) -> bool:
    with conn:
        cur = conn.execute("UPDATE doc_folders SET name = ?, updated_at = ? WHERE id = ?", (name, now(), folder_id))
    return cur.rowcount > 0


def delete_folder(conn: sqlite3.Connection, folder_id: int) -> bool:
    """폴더만 지운다. 안의 문서(휴지통 것 포함)는 폴더 없음으로."""
    with conn:
        conn.execute("UPDATE docs SET folder_id = NULL WHERE folder_id = ?", (folder_id,))
        cur = conn.execute("DELETE FROM doc_folders WHERE id = ?", (folder_id,))
    return cur.rowcount > 0


def move_doc(conn: sqlite3.Connection, doc_id: int, folder_id: int | None) -> bool:
    """문서를 다른 폴더로 (None = 폴더 없음). 수정 시각은 바꾸지 않는다 (내용이 바뀐 게 아니므로)."""
    with conn:
        cur = conn.execute(
            "UPDATE docs SET folder_id = ? WHERE id = ? AND deleted_at IS NULL", (folder_id, doc_id)
        )
    return cur.rowcount > 0


def set_layout(conn: sqlite3.Connection, folder_ids: list[int], docs: list[tuple[int, int | None]]) -> None:
    """목록 순서를 통째로 정한다. folder_ids: 폴더 순서, docs: (문서 id, 폴더 id) 순서.
    호출하는 쪽에서 id 가 모두 있는지 확인한다."""
    ts = now()
    with conn:
        for pos, fid in enumerate(folder_ids):
            conn.execute("UPDATE doc_folders SET position = ? WHERE id = ?", (pos, fid))
        for pos, (did, fid) in enumerate(docs):
            conn.execute("UPDATE docs SET position = ?, folder_id = ? WHERE id = ?", (pos, fid, did))
        if folder_ids:
            conn.execute("UPDATE doc_folders SET updated_at = ? WHERE id = ?", (ts, folder_ids[0]))


def live_doc_ids(conn: sqlite3.Connection) -> set[int]:
    return {r[0] for r in conn.execute("SELECT id FROM docs WHERE deleted_at IS NULL")}


def folder_ids(conn: sqlite3.Connection) -> set[int]:
    return {r[0] for r in conn.execute("SELECT id FROM doc_folders")}
