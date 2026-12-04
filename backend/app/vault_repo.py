"""파일 보관함 DB 접근. SQL 은 이 파일에만 둔다."""
import sqlite3

from .repo import now

# 브라우저에서 바로 열어도 안전한 형식. HTML·SVG 등 스크립트를 담을 수 있는 형식은 넣지 않는다.
PREVIEWABLE_TYPES = frozenset({
    "application/pdf",
    "image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp",
    "text/plain",
})

_VERSION_COLUMNS = """id, item_id, version_no, original_name, content_type, size, sha256, created_at,
    (SELECT COUNT(*) FROM vault_notes n WHERE n.version_id = vault_versions.id) AS note_count"""


def _version(row: sqlite3.Row | None) -> dict | None:
    if row is None:
        return None
    d = dict(row)
    d["previewable"] = d["content_type"] in PREVIEWABLE_TYPES
    return d


MAX_TAGS = 20
MAX_TAG_LENGTH = 30


def normalize_tags(tags: list[str]) -> list[str]:
    """앞뒤 공백·# 제거, 연속 공백 하나로, 빈 것·중복(대소문자 무시) 제거, 개수·길이 제한"""
    result: list[str] = []
    seen: set[str] = set()
    for raw in tags:
        tag = " ".join(raw.strip().lstrip("#").split())[:MAX_TAG_LENGTH]
        if tag and tag.casefold() not in seen:
            seen.add(tag.casefold())
            result.append(tag)
    return result[:MAX_TAGS]


def _tags(conn: sqlite3.Connection, item_id: int) -> list[str]:
    return [r[0] for r in conn.execute(
        "SELECT tag FROM vault_tags WHERE item_id = ? ORDER BY tag COLLATE NOCASE", (item_id,)
    )]


def set_tags(conn: sqlite3.Connection, item_id: int, tags: list[str]) -> None:
    """태그를 통째로 바꾼다 (트랜잭션 안에서 호출해도 됨)."""
    conn.execute("DELETE FROM vault_tags WHERE item_id = ?", (item_id,))
    conn.executemany(
        "INSERT INTO vault_tags (item_id, tag) VALUES (?, ?)", [(item_id, t) for t in normalize_tags(tags)]
    )


def list_tags(conn: sqlite3.Connection) -> list[dict]:
    """휴지통에 없는 항목에 붙은 태그와 개수 (이름순)"""
    rows = conn.execute(
        """SELECT MIN(t.tag) AS tag, COUNT(*) AS count FROM vault_tags t
           JOIN vault_items i ON i.id = t.item_id AND i.deleted_at IS NULL
           GROUP BY t.tag COLLATE NOCASE ORDER BY t.tag COLLATE NOCASE"""
    ).fetchall()
    return [dict(r) for r in rows]


def _item(conn: sqlite3.Connection, row: sqlite3.Row) -> dict:
    d = dict(row)
    d.pop("version_seq", None)
    d["tags"] = _tags(conn, d["id"])
    d["latest"] = _version(conn.execute(
        f"SELECT {_VERSION_COLUMNS} FROM vault_versions WHERE item_id = ? ORDER BY version_no DESC LIMIT 1",
        (d["id"],),
    ).fetchone())
    return d


_ITEM_COLUMNS = """
    i.id, i.name, i.note, i.version_seq, i.created_at, i.updated_at,
    (SELECT COUNT(*) FROM vault_versions v WHERE v.item_id = i.id) AS version_count
"""


def list_items(conn: sqlite3.Connection, query: str = "", tag: str = "") -> list[dict]:
    """query: 이름·메모·태그 검색 / tag: 이 태그가 붙은 항목만 (대소문자 무시)"""
    sql = f"SELECT {_ITEM_COLUMNS} FROM vault_items i WHERE i.deleted_at IS NULL"
    params: tuple = ()
    if query:
        # LIKE 의 특수문자(% _)는 글자 그대로 찾도록 이스케이프
        pattern = "%" + query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        sql += """ AND (i.name LIKE ? ESCAPE '\\' OR i.note LIKE ? ESCAPE '\\'
                   OR EXISTS (SELECT 1 FROM vault_tags t WHERE t.item_id = i.id AND t.tag LIKE ? ESCAPE '\\'))"""
        params = (pattern, pattern, pattern)
    if tag:
        sql += " AND EXISTS (SELECT 1 FROM vault_tags t WHERE t.item_id = i.id AND t.tag = ?)"
        params = (*params, tag)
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


def create_item(conn: sqlite3.Connection, name: str, note: str = "", tags: list[str] | None = None) -> int:
    ts = now()
    with conn:
        cur = conn.execute(
            "INSERT INTO vault_items (name, note, created_at, updated_at) VALUES (?, ?, ?, ?)",
            (name, note, ts, ts),
        )
        if tags:
            set_tags(conn, cur.lastrowid, tags)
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


def update_item(
    conn: sqlite3.Connection, item_id: int, *, name: str | None, note: str | None, tags: list[str] | None = None,
) -> bool:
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
        if cur.rowcount and tags is not None:
            set_tags(conn, item_id, tags)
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


# ---------- PDF 메모지 ----------

_NOTE_COLUMNS = (
    "n.id, n.version_id, n.page, n.x, n.y, n.text, n.color, n.collapsed, n.width, n.height, n.created_at, n.updated_at"
)
# 휴지통에 있는 항목의 메모는 보이지 않게
_LIVE_NOTE = """n.version_id IN (SELECT v.id FROM vault_versions v
                 JOIN vault_items i ON i.id = v.item_id WHERE i.deleted_at IS NULL)"""


def _note(row: sqlite3.Row | None) -> dict | None:
    if row is None:
        return None
    d = dict(row)
    d["collapsed"] = bool(d["collapsed"])
    return d


def list_notes(conn: sqlite3.Connection, version_id: int) -> list[dict]:
    rows = conn.execute(
        f"SELECT {_NOTE_COLUMNS} FROM vault_notes n WHERE n.version_id = ? AND {_LIVE_NOTE}"
        " ORDER BY n.page, n.y DESC, n.x, n.id",
        (version_id,),
    ).fetchall()
    return [_note(r) for r in rows]


def get_note(conn: sqlite3.Connection, note_id: int) -> dict | None:
    return _note(conn.execute(
        f"SELECT {_NOTE_COLUMNS} FROM vault_notes n WHERE n.id = ? AND {_LIVE_NOTE}", (note_id,)
    ).fetchone())


def create_note(
    conn: sqlite3.Connection, version_id: int, *, page: int, x: float, y: float, text: str = "", color: str = "yellow",
) -> int:
    ts = now()
    with conn:
        cur = conn.execute(
            """INSERT INTO vault_notes (version_id, page, x, y, text, color, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (version_id, page, x, y, text, color, ts, ts),
        )
    return cur.lastrowid


_NOTE_FIELDS = ("page", "x", "y", "text", "color", "collapsed", "width", "height")


def update_note(conn: sqlite3.Connection, note_id: int, changes: dict) -> bool:
    fields = {k: v for k, v in changes.items() if k in _NOTE_FIELDS and v is not None}
    if get_note(conn, note_id) is None:
        return False
    if not fields:
        return True
    sets = ", ".join(f"{k} = ?" for k in fields)
    with conn:
        conn.execute(
            f"UPDATE vault_notes SET {sets}, updated_at = ? WHERE id = ?",
            (*(int(v) if isinstance(v, bool) else v for v in fields.values()), now(), note_id),
        )
    return True


def delete_note(conn: sqlite3.Connection, note_id: int) -> bool:
    if get_note(conn, note_id) is None:
        return False
    with conn:
        conn.execute("DELETE FROM vault_notes WHERE id = ?", (note_id,))
    return True


def copy_notes(conn: sqlite3.Connection, from_version: int, to_version: int, page_count: int) -> int:
    """다른 버전의 메모를 복사한다. 페이지 수가 줄었으면 마지막 페이지에 붙인다."""
    notes = list_notes(conn, from_version)
    ts = now()
    with conn:
        for n in notes:
            conn.execute(
                """INSERT INTO vault_notes
                   (version_id, page, x, y, text, color, collapsed, width, height, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (to_version, min(n["page"], page_count), n["x"], n["y"], n["text"], n["color"],
                 int(n["collapsed"]), n["width"], n["height"], ts, ts),
            )
    return len(notes)
