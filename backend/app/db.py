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
    # 3: 파일 보관함. 파일 내용은 디스크(blobs.py)에, 여기엔 목록과 버전 정보만 둔다.
    """
    CREATE TABLE vault_items (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        name         TEXT    NOT NULL,              -- 표시 이름. 같은 이름으로 올리면 새 버전이 된다
        note         TEXT    NOT NULL DEFAULT '',
        version_seq  INTEGER NOT NULL DEFAULT 0,
        created_at   TEXT    NOT NULL,
        updated_at   TEXT    NOT NULL
    );
    CREATE INDEX idx_vault_items_name ON vault_items(name COLLATE NOCASE);

    CREATE TABLE vault_versions (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        item_id        INTEGER NOT NULL REFERENCES vault_items(id) ON DELETE CASCADE,
        version_no     INTEGER NOT NULL,
        original_name  TEXT    NOT NULL,            -- 올릴 때의 파일 이름
        content_type   TEXT    NOT NULL,
        size           INTEGER NOT NULL,
        sha256         TEXT    NOT NULL,            -- 디스크의 파일 이름 (내용 해시)
        created_at     TEXT    NOT NULL,
        UNIQUE (item_id, version_no)
    );
    CREATE INDEX idx_vault_versions_item ON vault_versions(item_id, version_no DESC);
    CREATE INDEX idx_vault_versions_sha ON vault_versions(sha256);
    """,
    # 4: 휴지통. 지우면 deleted_at 만 기록하고, 보관 기간(config.TRASH_DAYS)이 지나면 실제로 지운다.
    """
    ALTER TABLE files       ADD COLUMN deleted_at TEXT;
    ALTER TABLE vault_items ADD COLUMN deleted_at TEXT;
    """,
    # 5: 보관함 태그 (항목 하나에 여러 개). 대소문자는 구분하지 않는다.
    """
    CREATE TABLE vault_tags (
        item_id  INTEGER NOT NULL REFERENCES vault_items(id) ON DELETE CASCADE,
        tag      TEXT    NOT NULL COLLATE NOCASE,
        PRIMARY KEY (item_id, tag)
    );
    CREATE INDEX idx_vault_tags_tag ON vault_tags(tag);
    """,
    # 6: 문서 편집기. 본문은 HTML (편집기가 쓰는 제한된 태그만). 구조는 files/versions 와 같다.
    """
    CREATE TABLE docs (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        name         TEXT    NOT NULL,
        content      TEXT    NOT NULL DEFAULT '',  -- 작업 중인 초안 (HTML)
        chars        INTEGER NOT NULL DEFAULT 0,   -- 글자 수 (공백 제외, 목록 표시용)
        dirty        INTEGER NOT NULL DEFAULT 0,
        version_seq  INTEGER NOT NULL DEFAULT 0,
        created_at   TEXT    NOT NULL,
        updated_at   TEXT    NOT NULL,
        deleted_at   TEXT
    );

    CREATE TABLE doc_versions (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        doc_id      INTEGER NOT NULL REFERENCES docs(id) ON DELETE CASCADE,
        version_no  INTEGER NOT NULL,
        kind        TEXT    NOT NULL CHECK (kind IN ('create', 'import', 'save', 'restore')),
        note        TEXT    NOT NULL DEFAULT '',
        content     TEXT    NOT NULL,
        chars       INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT    NOT NULL,
        UNIQUE (doc_id, version_no)
    );
    CREATE INDEX idx_doc_versions_doc ON doc_versions(doc_id, version_no DESC);
    """,
    # 7: PDF 위에 붙이는 메모지 (버전마다, 좌표는 PDF 좌표계 pt — 왼쪽 아래가 원점)
    """
    CREATE TABLE vault_notes (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        version_id  INTEGER NOT NULL REFERENCES vault_versions(id) ON DELETE CASCADE,
        page        INTEGER NOT NULL,              -- 1부터
        x           REAL    NOT NULL,              -- 메모지 왼쪽 위 모서리
        y           REAL    NOT NULL,
        text        TEXT    NOT NULL DEFAULT '',
        color       TEXT    NOT NULL DEFAULT 'yellow',
        collapsed   INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT    NOT NULL,
        updated_at  TEXT    NOT NULL
    );
    CREATE INDEX idx_vault_notes_version ON vault_notes(version_id, page);
    """,
    # 8: 문서 폴더 (대분류). 폴더를 지우면 안의 문서는 '폴더 없음'으로 돌아간다.
    """
    CREATE TABLE doc_folders (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT    NOT NULL,
        position    INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT    NOT NULL,
        updated_at  TEXT    NOT NULL
    );
    ALTER TABLE docs ADD COLUMN folder_id INTEGER REFERENCES doc_folders(id) ON DELETE SET NULL;
    CREATE INDEX idx_docs_folder ON docs(folder_id);
    """,
    # 9: 문서 순서 (목록에서 끌어서 바꾼다). 처음엔 지금 보이던 순서(최근 수정순)로 채운다.
    """
    ALTER TABLE docs ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
    UPDATE docs SET position = (
        SELECT COUNT(*) FROM docs d2
        WHERE d2.updated_at > docs.updated_at OR (d2.updated_at = docs.updated_at AND d2.id > docs.id)
    );
    """,
    # 10: PDF 메모지 크기 (화면 px, 모서리를 끌어 늘린 만큼). NULL = 기본 크기
    """
    ALTER TABLE vault_notes ADD COLUMN width REAL;
    ALTER TABLE vault_notes ADD COLUMN height REAL;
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
