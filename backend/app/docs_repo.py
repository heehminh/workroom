"""문서 편집기 DB 접근. SQL 은 이 파일에만 둔다. (구조는 repo.py 의 CSV 파일/버전과 같다)"""
import sqlite3
from html.parser import HTMLParser
from typing import Literal

from .repo import now

DocVersionKind = Literal["create", "import", "save", "restore"]

_SUMMARY_COLUMNS = """
    d.id, d.name, d.chars, d.dirty, d.created_at, d.updated_at,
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
        f"SELECT {_SUMMARY_COLUMNS} FROM docs d WHERE d.deleted_at IS NULL ORDER BY d.updated_at DESC, d.id DESC"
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
) -> int:
    """문서를 만들고 첫 버전(v1)을 기록한다."""
    ts = now()
    with conn:
        cur = conn.execute(
            "INSERT INTO docs (name, content, chars, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            (name, content, count_chars(content), ts, ts),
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
