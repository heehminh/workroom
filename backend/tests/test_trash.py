from datetime import datetime, timedelta, timezone

from app import trash
from app.db import connect

SAMPLE = "이름,점수\n가,1\n".encode()


def vault_put(client, name, content=b"data"):
    res = client.post("/api/vault/items", files={"file": (name, content, "application/octet-stream")})
    assert res.status_code == 201, res.text
    return res.json()["item"]


def test_deleted_file_goes_to_trash_and_restores_with_history(client, upload):
    f = upload(SAMPLE, "성적.csv")
    client.post(f"/api/files/{f['id']}/versions", json={"note": "두 번째"})
    assert client.delete(f"/api/files/{f['id']}").status_code == 204

    assert client.get("/api/files").json() == []
    assert client.get(f"/api/files/{f['id']}").status_code == 404
    entries = client.get("/api/trash").json()
    assert [(e["kind"], e["name"]) for e in entries] == [("file", "성적.csv")]
    assert "버전 2개" in entries[0]["detail"]
    deleted = datetime.fromisoformat(entries[0]["deleted_at"].replace("Z", "+00:00"))
    purge_at = datetime.fromisoformat(entries[0]["purge_at"].replace("Z", "+00:00"))
    assert purge_at - deleted == timedelta(days=30)

    assert client.post(f"/api/trash/file/{f['id']}/restore").json() == {"name": "성적.csv"}
    assert client.get("/api/trash").json() == []
    assert len(client.get(f"/api/files/{f['id']}/versions").json()) == 2


def test_purge_and_empty(client, upload):
    f = upload(SAMPLE)
    item = vault_put(client, "a.pdf")
    client.delete(f"/api/files/{f['id']}")
    client.delete(f"/api/vault/items/{item['id']}")
    # 휴지통에 없는 것은 완전 삭제 불가 (실수로 바로 지우지 않게)
    other = upload(SAMPLE, "other.csv")
    assert client.delete(f"/api/trash/file/{other['id']}").status_code == 404

    assert client.delete(f"/api/trash/file/{f['id']}").status_code == 204
    assert [e["kind"] for e in client.get("/api/trash").json()] == ["vault"]
    assert client.post(f"/api/trash/file/{f['id']}/restore").status_code == 404

    assert client.delete("/api/trash").status_code == 204
    assert client.get("/api/trash").json() == []
    assert client.get("/api/vault/stats").json()["disk_bytes"] == 0


def test_vault_restore_renames_on_conflict_and_new_upload_is_separate(client):
    old = vault_put(client, "계약서.pdf", b"old")
    client.delete(f"/api/vault/items/{old['id']}")
    # 휴지통에 있는 항목과 같은 이름으로 올리면 새 항목이 된다
    new = vault_put(client, "계약서.pdf", b"new")
    assert new["id"] != old["id"] and new["version_count"] == 1

    assert client.post(f"/api/trash/vault/{old['id']}/restore").json() == {"name": "계약서 (복원).pdf"}
    names = sorted(i["name"] for i in client.get("/api/vault/items").json())
    assert names == ["계약서 (복원).pdf", "계약서.pdf"]


def test_trashed_item_versions_hidden(client):
    item = vault_put(client, "a.txt")
    vid = client.get(f"/api/vault/items/{item['id']}").json()["versions"][0]["id"]
    client.delete(f"/api/vault/items/{item['id']}")
    assert client.get(f"/api/vault/versions/{vid}/download").status_code == 404
    assert client.get("/api/vault/stats").json()["item_count"] == 0


def test_expired_entries_are_purged(client, upload, tmp_path):
    f = upload(SAMPLE)
    client.delete(f"/api/files/{f['id']}")
    conn = connect(tmp_path / "test.db")
    try:
        later = datetime.now(timezone.utc) + timedelta(days=29)
        assert trash.purge_expired(conn, tmp_path / "files", 30, now=later) == 0
        later = datetime.now(timezone.utc) + timedelta(days=31)
        assert trash.purge_expired(conn, tmp_path / "files", 30, now=later) == 1
    finally:
        conn.close()
    assert client.get("/api/trash").json() == []
