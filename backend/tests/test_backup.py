import os
import sqlite3
import time
import zipfile
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.backup import BackupService
from app.main import create_app

SAMPLE = "이름,점수\n가,1\n".encode()


def make_client(tmp_path, backup_dir):
    app = create_app(
        db_path=tmp_path / "test.db", frontend_dist=tmp_path / "no-dist", files_dir=tmp_path / "files",
        backup_dir=backup_dir,
    )
    return TestClient(app)


def wait_for(cond, timeout=5.0):
    end = time.time() + timeout
    while time.time() < end:
        if cond():
            return True
        time.sleep(0.05)
    return False


def test_backup_on_startup_and_contents(tmp_path):
    target = tmp_path / "backup"
    with make_client(tmp_path, target) as client:
        # 시작하자마자 첫 백업 (백업이 하나도 없으므로)
        assert wait_for(lambda: client.get("/api/backup").json()["count"] == 1)
        client.post("/api/files", files={"file": ("a.csv", SAMPLE, "text/csv")})
        client.post("/api/vault/items", files={"file": ("doc.pdf", b"%PDF-1 content")})

        status = client.post("/api/backup").json()
        assert status["enabled"] and status["last_error"] is None
        assert status["dir"] == str(target) and status["last"]["name"].startswith("workroom-")

    # zip 안의 DB 는 그대로 열리고 최신 내용이 들어 있다
    latest = sorted(target.glob("workroom-*.zip"))[-1]
    with zipfile.ZipFile(latest) as zf:
        zf.extract("workroom.db", tmp_path / "restore")
    conn = sqlite3.connect(tmp_path / "restore" / "workroom.db")
    assert conn.execute("SELECT name FROM files").fetchall() == [("a.csv",)]
    conn.close()
    # 보관함 파일도 같은 구조로 복사됨, 복원 안내 파일
    copied = [p for p in (target / "files").rglob("*") if p.is_file()]
    assert len(copied) == 1 and copied[0].read_bytes() == b"%PDF-1 content"
    assert (target / "복원 방법.txt").exists()
    assert not list(target.glob("*.partial"))


def test_keep_limit_and_due(tmp_path):
    db = tmp_path / "test.db"
    sqlite3.connect(db).close()
    service = BackupService(db, tmp_path / "files", tmp_path / "backup", keep=3, interval_hours=24)
    assert service.is_due()
    for i in range(5):
        path = service.run()
        # 이름이 초 단위라 겹치지 않게 이름을 바꿔 둔다 (오래된 순)
        path.rename(path.with_name(f"workroom-2026010{i}-000000.zip"))
    service.run()
    names = [p.name for p in service.snapshots()]
    assert len(names) == 3 and names[1:] == ["workroom-20260104-000000.zip", "workroom-20260103-000000.zip"]

    assert not service.is_due()
    newest = service.snapshots()[0]
    old = (datetime.now(timezone.utc) - timedelta(hours=25)).timestamp()
    os.utime(newest, (old, old))
    assert service.is_due()


def test_disabled_and_error_reporting(tmp_path):
    with make_client(tmp_path, None) as client:
        assert client.get("/api/backup").json()["enabled"] is False
        assert client.post("/api/backup").status_code == 409

    # 쓸 수 없는 위치 (파일이 이미 그 이름으로 있음) → 오류가 상태에 남는다
    blocker = tmp_path / "not-a-dir"
    blocker.write_text("x")
    with make_client(tmp_path, blocker) as client:
        res = client.post("/api/backup")
        assert res.status_code == 500
        assert client.get("/api/backup").json()["last_error"]


def test_selected_backup_has_readable_files(tmp_path):
    """골라서 백업: 고른 것만, 원래 이름으로 (표=csv, 문서=docx, 보관함=원본). 겹치는 이름·지워진 항목 처리."""
    import io

    from docx import Document

    target = tmp_path / "backup"
    with make_client(tmp_path, target) as client:
        assert wait_for(lambda: client.get("/api/backup").json()["count"] == 1)
        t1 = client.post("/api/files", files={"file": ("매출.csv", SAMPLE, "text/csv")}).json()["id"]
        t2 = client.post("/api/files", files={"file": ("고르지않음.csv", SAMPLE, "text/csv")}).json()["id"]
        folder = client.post("/api/doc-folders", json={"name": "회의/기록"}).json()["id"]
        d1 = client.post("/api/docs", json={"name": "회의록", "content": "<p>안건</p>", "folder_id": folder}).json()["id"]
        d2 = client.post("/api/docs", json={"name": "회의록", "content": "<p>둘째</p>", "folder_id": folder}).json()["id"]
        v1 = client.post("/api/vault/items", files={"file": ("계약서.pdf", b"%PDF-1 content\n%%EOF")}).json()["item"]["id"]
        gone = client.post("/api/docs", json={"name": "지울 것"}).json()["id"]
        client.delete(f"/api/docs/{gone}")

        before = client.get("/api/backup").json()["count"]
        res = client.post("/api/backup/selected", json={
            "tables": [t1], "docs": [d1, d2, gone], "vault": [v1], "snapshot": False,
        })
        assert res.status_code == 200, res.text
        body = res.json()
        exp = body["export"]
        assert (exp["tables"], exp["docs"], exp["vault"], exp["skipped"]) == (1, 2, 1, 1)
        assert body["status"]["count"] == before  # 복원용 백업은 안 만듦
        assert body["status"]["last_export"]["name"] == exp["name"]

        # 아무것도 안 골랐으면 400, 복원용만 고르면 스냅샷만
        assert client.post("/api/backup/selected", json={"snapshot": False}).status_code == 400
        res = client.post("/api/backup/selected", json={"snapshot": True}).json()
        assert res["export"] is None and res["status"]["count"] == before + 1

    zips = list((target / "선택 백업").glob("백업-*.zip"))
    assert len(zips) == 1
    with zipfile.ZipFile(zips[0]) as zf:
        names = sorted(zf.namelist())
        assert names == ["문서/회의_기록/회의록 (2).docx", "문서/회의_기록/회의록.docx", "보관함/계약서.pdf", "표/매출.csv"], names
        assert zf.read("보관함/계약서.pdf") == b"%PDF-1 content\n%%EOF"
        assert "가,1" in zf.read("표/매출.csv").decode("utf-8-sig")
        texts = {Document(io.BytesIO(zf.read(n))).paragraphs[0].text for n in names if n.endswith(".docx")}
        assert texts == {"안건", "둘째"}
    assert not list((target / "선택 백업").glob("*.partial"))
