SAMPLE = "이름,점수\n가,1\n나,2\n".encode("utf-8")


def test_upload_creates_file_and_first_version(client, upload):
    f = upload(SAMPLE)
    assert f["headers"] == ["이름", "점수"]
    assert f["row_count"] == 2 and f["version_count"] == 1 and not f["dirty"]
    versions = client.get(f"/api/files/{f['id']}/versions").json()
    assert [v["kind"] for v in versions] == ["upload"]
    assert client.get("/api/files").json()[0]["id"] == f["id"]


def test_empty_upload_rejected(client):
    res = client.post("/api/files", files={"file": ("e.csv", b"\n\n", "text/csv")})
    assert res.status_code == 400


def test_edit_save_version_and_summary(client, upload):
    f = upload(SAMPLE)
    draft = {"headers": ["이름", "점수", "비고"], "rows": [["가", "10"], ["나", "2"], ["다", "3"]]}
    res = client.put(f"/api/files/{f['id']}/draft", json=draft)
    assert res.json()["dirty"] is True

    detail = client.get(f"/api/files/{f['id']}").json()
    assert detail["rows"][0] == ["가", "10", ""]  # 짧은 행은 채워진다

    v = client.post(f"/api/files/{f['id']}/versions", json={"note": "점수 수정"}).json()
    assert v["version_no"] == 2 and v["note"] == "점수 수정"
    assert v["summary"] == {
        "cells_changed": 1, "headers_changed": 0,
        "rows_added": 1, "rows_removed": 0, "cols_added": 1, "cols_removed": 0,
    }
    assert client.get(f"/api/files/{f['id']}").json()["dirty"] is False


def test_restore_and_export(client, upload):
    f = upload(SAMPLE)
    v1 = client.get(f"/api/files/{f['id']}/versions").json()[0]
    client.put(f"/api/files/{f['id']}/draft", json={"headers": ["x"], "rows": [["y"]]})
    client.post(f"/api/files/{f['id']}/versions", json={})

    restored = client.post(f"/api/versions/{v1['id']}/restore").json()
    assert restored["kind"] == "restore" and restored["version_no"] == 3
    assert client.get(f"/api/files/{f['id']}").json()["headers"] == ["이름", "점수"]

    res = client.get(f"/api/files/{f['id']}/export")
    assert res.content.startswith(b"\xef\xbb\xbf")
    assert res.content.decode("utf-8-sig") == "이름,점수\r\n가,1\r\n나,2\r\n"

    res = client.get(f"/api/versions/{v1['id']}/export")
    assert "sample_v1.csv" in res.headers["content-disposition"]


def test_version_numbers_not_reused_after_delete(client, upload):
    f = upload(SAMPLE)
    v2 = client.post(f"/api/files/{f['id']}/versions", json={}).json()
    assert client.delete(f"/api/versions/{v2['id']}").status_code == 204
    v3 = client.post(f"/api/files/{f['id']}/versions", json={}).json()
    assert v3["version_no"] == 3


def test_rename_and_delete_cascade(client, upload):
    f = upload(SAMPLE)
    assert client.patch(f"/api/files/{f['id']}", json={"name": "새이름.csv"}).json()["name"] == "새이름.csv"
    vid = client.get(f"/api/files/{f['id']}/versions").json()[0]["id"]
    assert client.delete(f"/api/files/{f['id']}").status_code == 204
    assert client.get(f"/api/files/{f['id']}").status_code == 404
    assert client.get(f"/api/versions/{vid}").status_code == 404
