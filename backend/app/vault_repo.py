"""파일 보관함 DB 접근. SQL 은 이 파일에만 둔다."""
import sqlite3

from .repo import now

# 브라우저에서 바로 열어도 안전한 형식. HTML·SVG 등 스크립트를 담을 수 있는 형식은 넣지 않는다.
PREVIEWABLE_TYPES = frozenset({
    "application/pdf",
    "image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp",
    "text/plain",
})

_VERSION_COLUMNS = "id, item_id, version_no, original_name, content_type, size, sha256, created_at"


def _version(row: sqlite3.Row | None) -> dict | None:
    if row is None:
        return None
    d = dict(row)
    d["previewable"] = d["content_type"] in PREVIEWABLE_TYPES
    return d


def _item(conn: sqlite3.Connection, row: sqlite3.Row) -> dict:
    d = dict(row)
    d.pop("version_seq", None)
    d["latest"] = _version(conn.execute(
        f"SELECT {_VERSION_COLUMNS} FROM vault_versions WHERE item_id = ? ORDER BY version_no DESC LIMIT 1",
        (d["id"],),
    ).fetchone())
    return d


_ITEM_COLUMNS = """
    i.id, i.name, i.note, i.version_seq, i.created_at, i.updated_at,
    (SELECT COUNT(*) FROM vault_versions v WHERE v.item_id = i.id) AS version_count
"""


def list_items(conn: sqlite3.Connection, query: str = "") -> list[dict]:
    sql = f"SELECT {_ITEM_COLUMNS} FROM vault_items i WHERE i.deleted_at IS NULL"
    params: tuple = ()
    if query:
        # LIKE 의 특수문자(% _)는 글자 그대로 찾도록 이스케이프
        pattern = "%" + query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        sql += " AND (i.name LIKE ? ESCAPE '\\' OR i.note LIKE ? ESCAPE '\\')"
        params = (pattern, pattern)
    sql += " ORDER BY i.updated_at DESC, i.id DESC"
    return [_item(conn, r) for r in conn.execute(sql, params).fetchall()]


def get_item(conn: sqlite3.Connection, item_id: int) -> dict | None:
    row = conn.execute(
        f"SELECT {_ITEM_COLUMNS} FROM vault_items i WHERE i.id = ? AND i.deleted_at IS NULL", (item_id,)
    ).fetchone()
    return _item(conn, row) if row else None


def find_item_by_name(conn: sqlite3.Connection, name: str) -> int | None:
    row = conn.execute(
        "SELECT id FROM vault_items WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL ORDER BY id LIMIT 1",
        (name,),
    ).fetchone()
    return row["id"] if row else None


def list_versions(conn: sqlite3.Connection, item_id: int) -> list[dict]:
    rows = conn.execute(
        f"SELECT {_VERSION_COLUMNS} FROM vault_versions WHERE item_id = ? ORDER BY version_no DESC",
        (item_id,),
    ).fetchall()
    return [_version(r) for r in rows]


def get_version(conn: sqlite3.Connection, version_id: int) -> dict | None:
    return _version(conn.execute(
        f"""SELECT {_VERSION_COLUMNS} FROM vault_versions
            WHERE id = ? AND item_id IN (SELECT id FROM vault_items WHERE deleted_at IS NULL)""",
        (version_id,),
    ).fetchone())


def create_item(conn: sqlite3.Connection, name: str, note: str = "") -> int:
    ts = now()
    with conn:
        cur = conn.execute(
            "INSERT INTO vault_items (name, note, created_at, updated_at) VALUES (?, ?, ?, ?)",
            (name, note, ts, ts),
        )
    return cur.lastrowid


def add_version(
    conn: sqlite3.Connection, item_id: int, *, original_name: str, content_type: str, size: int, sha256: str,
) -> int:
    ts = now()
    with conn:
        conn.execute(
            "UPDATE vault_items SET version_seq = version_seq + 1, updated_at = ? WHERE id = ?", (ts, item_id)
        )
        (version_no,) = conn.execute("SELECT version_seq FROM vault_items WHERE id = ?", (item_id,)).fetchone()
        cur = conn.execute(
            """INSERT INTO vault_versions (item_id, version_no, original_name, content_type, size, sha256, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (item_id, version_no, original_name, content_type, size, sha256, ts),
        )
    return cur.lastrowid


def update_item(conn: sqlite3.Connection, item_id: int, *, name: str | None, note: str | None) -> bool:
    sets, params = [], []
    if name is not None:
        sets.append("name = ?")
        params.append(name)
    if note is not None:
        sets.append("note = ?")
        params.append(note)
    sets.append("updated_at = ?")
    params.append(now())
    with conn:
        cur = conn.execute(
            f"UPDATE vault_items SET {', '.join(sets)} WHERE id = ? AND deleted_at IS NULL", (*params, item_id)
        )
    return cur.rowcount > 0


def trash_item(conn: sqlite3.Connection, item_id: int) -> bool:
    """휴지통으로 옮긴다. 파일 내용은 완전히 지울 때까지 디스크에 남는다."""
    with conn:
        cur = conn.execute(
            "UPDATE vault_items SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL", (now(), item_id)
        )
    return cur.rowcount > 0


def list_trashed_items(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        f"SELECT {_ITEM_COLUMNS}, i.deleted_at FROM vault_items i WHERE i.deleted_at IS NOT NULL"
        " ORDER BY i.deleted_at DESC"
    ).fetchall()
    return [_item(conn, r) for r in rows]


def restore_item(conn: sqlite3.Connection, item_id: int) -> str | None:
    """휴지통에서 꺼낸다. 그사이 같은 이름의 항목이 생겼으면 이름 뒤에 (복원)을 붙인다. 새 이름을 돌려준다."""
    row = conn.execute(
        "SELECT name FROM vault_items WHERE id = ? AND deleted_at IS NOT NULL", (item_id,)
    ).fetchone()
    if row is None:
        return None
    name = row["name"]
    if find_item_by_name(conn, name) is not None:
        stem, dot, ext = name.rpartition(".")
        name = f"{stem} (복원).{ext}" if dot and stem else f"{name} (복원)"
    with conn:
        conn.execute("UPDATE vault_items SET deleted_at = NULL, name = ? WHERE id = ?", (name, item_id))
    return name


def expired_trashed_items(conn: sqlite3.Connection, before: str) -> list[int]:
    return [r[0] for r in conn.execute(
        "SELECT id FROM vault_items WHERE deleted_at IS NOT NULL AND deleted_at < ?", (before,)
    )]


def purge_item(conn: sqlite3.Connection, item_id: int) -> list[str] | None:
    """휴지통의 항목과 모든 버전을 지우고, 더 이상 아무도 쓰지 않는 파일의 해시 목록을 돌려준다."""
    shas = [r["sha256"] for r in conn.execute(
        "SELECT DISTINCT sha256 FROM vault_versions WHERE item_id = ?", (item_id,)
    )]
    with conn:
        cur = conn.execute("DELETE FROM vault_items WHERE id = ? AND deleted_at IS NOT NULL", (item_id,))
    if cur.rowcount == 0:
        return None
    return [s for s in shas if not sha_in_use(conn, s)]


def delete_version(conn: sqlite3.Connection, version_id: int) -> list[str]:
    """버전 하나를 지우고, 더 이상 쓰지 않는 파일 해시 목록을 돌려준다."""
    v = get_version(conn, version_id)
    if v is None:
        return []
    with conn:
        conn.execute("DELETE FROM vault_versions WHERE id = ?", (version_id,))
        conn.execute("UPDATE vault_items SET updated_at = ? WHERE id = ?", (now(), v["item_id"]))
    return [] if sha_in_use(conn, v["sha256"]) else [v["sha256"]]


def stats(conn: sqlite3.Connection) -> dict:
    items = conn.execute("SELECT COUNT(*) FROM vault_items WHERE deleted_at IS NULL").fetchone()[0]
    versions = conn.execute(
        "SELECT COUNT(*) FROM vault_versions WHERE item_id IN (SELECT id FROM vault_items WHERE deleted_at IS NULL)"
    ).fetchone()[0]
    # 같은 내용은 디스크에 한 번만 저장되므로 해시 기준으로 중복 없이 합한다
    disk = conn.execute(
        "SELECT COALESCE(SUM(size), 0) FROM (SELECT sha256, MAX(size) AS size FROM vault_versions GROUP BY sha256)"
    ).fetchone()[0]
    return {"item_count": items, "version_count": versions, "disk_bytes": disk}


def sha_in_use(conn: sqlite3.Connection, sha256: str) -> bool:
    return conn.execute("SELECT 1 FROM vault_versions WHERE sha256 = ? LIMIT 1", (sha256,)).fetchone() is not None
