"""예전 이름(csv_viewer) 데이터를 새 이름(workroom)으로 옮기기"""
import sqlite3

from fastapi.testclient import TestClient

from app.legacy import migrate_backup_dir, migrate_db_file
from app.main import create_app


def test_old_db_is_renamed_on_startup(tmp_path):
    data = tmp_path / "data"
    data.mkdir()
    old = data / "csv_viewer.db"
    conn = sqlite3.connect(old)
    conn.execute("CREATE TABLE marker (v TEXT)")
    conn.execute("INSERT INTO marker VALUES ('예전 데이터')")
    conn.commit()
    conn.close()
    (data / "csv_viewer.db-wal").write_bytes(b"")

    new = data / "workroom.db"
    app = create_app(db_path=new, frontend_dist=tmp_path / "x", files_dir=data / "files", backup_dir=None)
    with TestClient(app) as c:
        assert c.get("/api/files").status_code == 200
    assert not old.exists() and not (data / "csv_viewer.db-wal").exists()
    assert sqlite3.connect(new).execute("SELECT v FROM marker").fetchone() == ("예전 데이터",)


def test_db_rename_skips_when_new_exists_or_custom_name(tmp_path):
    (tmp_path / "csv_viewer.db").write_bytes(b"old")
    (tmp_path / "workroom.db").write_bytes(b"new")
    assert migrate_db_file(tmp_path / "workroom.db") is False
    assert (tmp_path / "workroom.db").read_bytes() == b"new"
    assert migrate_db_file(tmp_path / "test.db") is False  # 환경변수로 다른 이름을 준 경우


def test_backup_dir_and_zips_are_renamed(tmp_path):
    old = tmp_path / "CSV Viewer Backup"
    (old / "files").mkdir(parents=True)
    (old / "csv_viewer-20261201-090000.zip").write_bytes(b"z")
    new = tmp_path / "내 작업실 백업"
    assert migrate_backup_dir(new) is True
    assert not old.exists()
    assert sorted(p.name for p in new.iterdir()) == ["files", "workroom-20261201-090000.zip"]
    assert migrate_backup_dir(new) is False  # 두 번째는 할 일 없음
    assert migrate_backup_dir(None) is False
