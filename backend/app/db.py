"""SQLite 연결과 스키마 마이그레이션.

스키마를 바꿀 때는 MIGRATIONS 리스트 끝에 SQL을 **추가**만 한다.
(기존 항목을 수정하면 이미 만들어진 DB와 어긋난다.)
DB의 PRAGMA user_version 에 적용된 마이그레이션 개수가 기록된다.
"""
import sqlite3
from pathlib import Path

MIGRATIONS: list[str] = [
    # 1: 초기 스키마
    """
    CREATE TABLE files (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        name         TEXT    NOT NULL,
        delimiter    TEXT    NOT NULL DEFAULT ',',
        encoding     TEXT    NOT NULL DEFAULT 'utf-8',
        headers      TEXT    NOT NULL,              -- JSON 배열 (작업 중인 초안)
        rows         TEXT    NOT NULL,              -- JSON 2차원 배열 (작업 중인 초안)
        row_count    INTEGER NOT NULL DEFAULT 0,
        col_count    INTEGER NOT NULL DEFAULT 0,
        dirty        INTEGER NOT NULL DEFAULT 0,    -- 마지막 버전 이후 변경 여부
        version_seq  INTEGER NOT NULL DEFAULT 0,    -- 다음 버전 번호 발급용
        created_at   TEXT    NOT NULL,
        updated_at   TEXT    NOT NULL
    );

    CREATE TABLE versions (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        file_id     INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        version_no  INTEGER NOT NULL,
        kind        TEXT    NOT NULL CHECK (kind IN ('upload', 'save', 'restore')),
        note        TEXT    NOT NULL DEFAULT '',
        headers     TEXT    NOT NULL,
        rows        TEXT    NOT NULL,
        row_count   INTEGER NOT NULL DEFAULT 0,
        col_count   INTEGER NOT NULL DEFAULT 0,
        summary     TEXT    NOT NULL,               -- JSON: 직전 버전 대비 변경 요약
        created_at  TEXT    NOT NULL,
        UNIQUE (file_id, version_no)
    );

    CREATE INDEX idx_versions_file ON versions(file_id, version_no DESC);
    """,
    # 2: 셀 강조 색 (rows 와 같은 모양의 JSON 2차원 배열, '' = 강조 없음)
    """
    ALTER TABLE files    ADD COLUMN marks TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE versions ADD COLUMN marks TEXT NOT NULL DEFAULT '[]';
    """,
]


def connect(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def migrate(conn: sqlite3.Connection) -> None:
    current = conn.execute("PRAGMA user_version").fetchone()[0]
    for index, sql in enumerate(MIGRATIONS[current:], start=current + 1):
        with conn:
            conn.executescript(sql)
            conn.execute(f"PRAGMA user_version = {index}")
