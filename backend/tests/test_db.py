import json

from app import repo
from app.db import MIGRATIONS, connect, migrate


def test_migrates_v1_database_with_existing_data(tmp_path):
    """강조 기능 이전(스키마 1) DB 를 열어도 기존 데이터가 유지되고 marks 가 채워진다."""
    path = tmp_path / "old.db"
    conn = connect(path)
    conn.executescript(MIGRATIONS[0])
    conn.execute("PRAGMA user_version = 1")
    conn.execute(
        """INSERT INTO files (name, headers, rows, row_count, col_count, version_seq, created_at, updated_at)
           VALUES ('a.csv', ?, ?, 1, 2, 1, 't', 't')""",
        (json.dumps(["x", "y"]), json.dumps([["1", "2"]])),
    )
    conn.execute(
        """INSERT INTO versions (file_id, version_no, kind, headers, rows, summary, created_at)
           VALUES (1, 1, 'upload', ?, ?, ?, 't')""",
        (json.dumps(["x", "y"]), json.dumps([["1", "2"]]), json.dumps({"cells_changed": 0})),
    )
    conn.commit()

    migrate(conn)

    assert conn.execute("PRAGMA user_version").fetchone()[0] == len(MIGRATIONS)
    f = repo.get_file(conn, 1)
    assert f["rows"] == [["1", "2"]] and f["marks"] == [["", ""]]
    assert repo.get_version(conn, 1)["marks"] == [["", ""]]
