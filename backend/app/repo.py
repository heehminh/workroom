"""DB 접근 계층. SQL 은 이 파일에만 둔다."""
import json
import sqlite3
from datetime import datetime, timezone
from typing import Literal

from .diff import EMPTY_SUMMARY, summarize
from .table import normalize_marks

VersionKind = Literal["upload", "save", "restore"]
Matrix = list[list[str]]

_FILE_SUMMARY_COLUMNS = """
    f.id, f.name, f.row_count, f.col_count, f.dirty, f.created_at, f.updated_at,
    (SELECT COUNT(*) FROM versions v WHERE v.file_id = f.id) AS version_count
"""
_VERSION_SUMMARY_COLUMNS = (
    "id, file_id, version_no, kind, note, row_count, col_count, summary, created_at"
)


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _dump(value) -> str:
    return json.dumps(value, ensure_ascii=False)


def _load_table(d: dict) -> None:
    """DB 행(dict)의 headers/rows/marks JSON 을 풀고, marks 모양을 rows 에 맞춘다."""
    d["headers"] = json.loads(d["headers"])
    d["rows"] = json.loads(d["rows"])
    d["marks"] = normalize_marks(json.loads(d["marks"]), len(d["rows"]), len(d["headers"]))


def _file_summary(row: sqlite3.Row) -> dict:
    d = dict(row)
    d["dirty"] = bool(d["dirty"])
    return d


def _version(row: sqlite3.Row) -> dict:
    d = dict(row)
    d["summary"] = json.loads(d["summary"])
    if "headers" in d:
        _load_table(d)
    return d


# ---------- files ----------

def list_files(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        f"SELECT {_FILE_SUMMARY_COLUMNS} FROM files f ORDER BY f.updated_at DESC, f.id DESC"
    ).fetchall()
    return [_file_summary(r) for r in rows]


def get_file(conn: sqlite3.Connection, file_id: int) -> dict | None:
    row = conn.execute(
        f"""SELECT {_FILE_SUMMARY_COLUMNS}, f.delimiter, f.encoding, f.headers, f.rows, f.marks,
               (SELECT id FROM versions v WHERE v.file_id = f.id
                ORDER BY version_no DESC LIMIT 1) AS latest_version_id
            FROM files f WHERE f.id = ?""",
        (file_id,),
    ).fetchone()
    if row is None:
        return None
    d = _file_summary(row)
    _load_table(d)
    return d


def create_file(
    conn: sqlite3.Connection, *, name: str, headers: list[str], rows: Matrix,
    delimiter: str, encoding: str,
) -> int:
    ts = now()
    marks = normalize_marks([], len(rows), len(headers))
    with conn:
        cur = conn.execute(
            """INSERT INTO files (name, delimiter, encoding, headers, rows, marks, row_count, col_count,
                                  created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (name, delimiter, encoding, _dump(headers), _dump(rows), _dump(marks),
             len(rows), len(headers), ts, ts),
        )
        file_id = cur.lastrowid
        _insert_version(conn, file_id, "upload", "원본 업로드", headers, rows, marks)
    return file_id


def save_draft(
    conn: sqlite3.Connection, file_id: int, headers: list[str], rows: Matrix, marks: Matrix
) -> bool:
    with conn:
        cur = conn.execute(
            """UPDATE files SET headers = ?, rows = ?, marks = ?, row_count = ?, col_count = ?,
                                dirty = 1, updated_at = ?
               WHERE id = ?""",
            (_dump(headers), _dump(rows), _dump(marks), len(rows), len(headers), now(), file_id),
        )
    return cur.rowcount > 0


def rename_file(conn: sqlite3.Connection, file_id: int, name: str) -> bool:
    with conn:
        cur = conn.execute(
            "UPDATE files SET name = ?, updated_at = ? WHERE id = ?", (name, now(), file_id)
        )
    return cur.rowcount > 0


def delete_file(conn: sqlite3.Connection, file_id: int) -> bool:
    with conn:
        cur = conn.execute("DELETE FROM files WHERE id = ?", (file_id,))
    return cur.rowcount > 0


# ---------- versions ----------

def list_versions(conn: sqlite3.Connection, file_id: int) -> list[dict]:
    rows = conn.execute(
        f"SELECT {_VERSION_SUMMARY_COLUMNS} FROM versions WHERE file_id = ? ORDER BY version_no DESC",
        (file_id,),
    ).fetchall()
    return [_version(r) for r in rows]


def get_version(conn: sqlite3.Connection, version_id: int) -> dict | None:
    row = conn.execute(
        f"SELECT {_VERSION_SUMMARY_COLUMNS}, headers, rows, marks FROM versions WHERE id = ?",
        (version_id,),
    ).fetchone()
    return _version(row) if row else None


def save_version(conn: sqlite3.Connection, file_id: int, note: str) -> int | None:
    """현재 초안을 새 버전으로 기록한다."""
    f = get_file(conn, file_id)
    if f is None:
        return None
    with conn:
        version_id = _insert_version(conn, file_id, "save", note, f["headers"], f["rows"], f["marks"])
    return version_id


def restore_version(conn: sqlite3.Connection, version_id: int) -> int | None:
    """버전 내용을 초안으로 되돌리고, 그 사실을 새 버전으로 기록한다."""
    v = get_version(conn, version_id)
    if v is None:
        return None
    with conn:
        conn.execute(
            """UPDATE files SET headers = ?, rows = ?, marks = ?, row_count = ?, col_count = ?,
                                updated_at = ?
               WHERE id = ?""",
            (_dump(v["headers"]), _dump(v["rows"]), _dump(v["marks"]),
             len(v["rows"]), len(v["headers"]), now(), v["file_id"]),
        )
        new_id = _insert_version(
            conn, v["file_id"], "restore", f"v{v['version_no']}에서 복원",
            v["headers"], v["rows"], v["marks"],
        )
    return new_id


def delete_version(conn: sqlite3.Connection, version_id: int) -> bool:
    with conn:
        cur = conn.execute("DELETE FROM versions WHERE id = ?", (version_id,))
    return cur.rowcount > 0


def _insert_version(
    conn: sqlite3.Connection, file_id: int, kind: VersionKind, note: str,
    headers: list[str], rows: Matrix, marks: Matrix,
) -> int:
    """트랜잭션 안에서 호출해야 한다. 직전 버전과 비교한 요약을 함께 저장하고 dirty 를 끈다."""
    prev_row = conn.execute(
        "SELECT headers, rows, marks FROM versions WHERE file_id = ? ORDER BY version_no DESC LIMIT 1",
        (file_id,),
    ).fetchone()
    if prev_row:
        prev = dict(prev_row)
        _load_table(prev)
        summary = summarize(prev["headers"], prev["rows"], headers, rows, prev["marks"], marks)
    else:
        summary = EMPTY_SUMMARY
    conn.execute(
        "UPDATE files SET version_seq = version_seq + 1, dirty = 0, updated_at = ? WHERE id = ?",
        (now(), file_id),
    )
    (version_no,) = conn.execute("SELECT version_seq FROM files WHERE id = ?", (file_id,)).fetchone()
    cur = conn.execute(
        """INSERT INTO versions (file_id, version_no, kind, note, headers, rows, marks,
                                 row_count, col_count, summary, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (file_id, version_no, kind, note, _dump(headers), _dump(rows), _dump(marks),
         len(rows), len(headers), _dump(summary), now()),
    )
    return cur.lastrowid
