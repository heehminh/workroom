def _doc(client, name, folder_id=None):
    res = client.post("/api/docs", json={"name": name, "folder_id": folder_id})
    assert res.status_code == 201, res.text
    return res.json()


def test_folder_crud_and_doc_move(client):
    assert client.get("/api/doc-folders").json() == []
    a = client.post("/api/doc-folders", json={"name": " 업무 "}).json()
    b = client.post("/api/doc-folders", json={"name": "개인"}).json()
    assert a["name"] == "업무" and a["doc_count"] == 0
    assert [f["name"] for f in client.get("/api/doc-folders").json()] == ["업무", "개인"]  # 만든 순서
    assert client.post("/api/doc-folders", json={"name": "  "}).status_code == 400

    d1 = _doc(client, "보고서", a["id"])
    d2 = _doc(client, "일기")
    assert d1["folder_id"] == a["id"] and d2["folder_id"] is None
    assert _doc(client, "없는 폴더", 999)["folder_id"] is None  # 없는 폴더면 폴더 없이

    res = client.put(f"/api/docs/{d2['id']}/folder", json={"folder_id": b["id"]})
    assert res.status_code == 200 and res.json()["folder_id"] == b["id"]
    assert client.put(f"/api/docs/{d2['id']}/folder", json={"folder_id": 999}).status_code == 404
    assert client.put("/api/docs/999/folder", json={"folder_id": None}).status_code == 404
    folders = {f["name"]: f for f in client.get("/api/doc-folders").json()}
    assert folders["업무"]["doc_count"] == 1 and folders["개인"]["doc_count"] == 1

    assert client.patch(f"/api/doc-folders/{a['id']}", json={"name": "회사"}).json()["name"] == "회사"
    assert client.patch("/api/doc-folders/999", json={"name": "x"}).status_code == 404

    # 폴더를 지워도 문서는 남고 폴더 없음으로
    assert client.delete(f"/api/doc-folders/{a['id']}").status_code == 204
    assert client.delete(f"/api/doc-folders/{a['id']}").status_code == 404
    assert client.get(f"/api/docs/{d1['id']}").json()["folder_id"] is None


def test_trashed_doc_returns_without_deleted_folder(client):
    f = client.post("/api/doc-folders", json={"name": "임시"}).json()
    d = _doc(client, "메모", f["id"])
    client.delete(f"/api/docs/{d['id']}")
    assert client.get("/api/doc-folders").json()[0]["doc_count"] == 0  # 휴지통 것은 안 셈
    client.delete(f"/api/doc-folders/{f['id']}")
    client.post(f"/api/trash/doc/{d['id']}/restore")
    assert client.get(f"/api/docs/{d['id']}").json()["folder_id"] is None


def test_import_into_folder(client):
    import io

    from app.docx_io import _new_document  # 빈 틀 파일이 지워진 PC 에서도 동작

    f = client.post("/api/doc-folders", json={"name": "가져온 것"}).json()
    buf = io.BytesIO()
    doc = _new_document()
    doc.add_paragraph("안녕")
    doc.save(buf)
    res = client.post("/api/docs/import", files={"file": ("a.docx", buf.getvalue())}, data={"folder_id": str(f["id"])})
    assert res.status_code == 201 and res.json()["folder_id"] == f["id"]


def test_layout_order(client):
    a, b, c = (_doc(client, n) for n in ("가", "나", "다"))
    assert [d["name"] for d in client.get("/api/docs").json()] == ["다", "나", "가"]  # 새 문서는 맨 위
    f1 = client.post("/api/doc-folders", json={"name": "F1"}).json()
    f2 = client.post("/api/doc-folders", json={"name": "F2"}).json()

    # 내용을 고쳐도 순서는 그대로 (예전처럼 맨 위로 올라가지 않는다)
    client.put(f"/api/docs/{a['id']}/draft", json={"content": "<p>x</p>"})
    assert [d["name"] for d in client.get("/api/docs").json()] == ["다", "나", "가"]

    res = client.put("/api/doc-layout", json={
        "folders": [f2["id"], f1["id"]],
        "docs": [{"id": a["id"], "folder_id": f1["id"]}, {"id": c["id"], "folder_id": None}, {"id": b["id"], "folder_id": f1["id"]}],
    })
    assert res.status_code == 204
    docs = client.get("/api/docs").json()
    assert [(d["name"], d["folder_id"]) for d in docs] == [("가", f1["id"]), ("다", None), ("나", f1["id"])]
    assert [f["name"] for f in client.get("/api/doc-folders").json()] == ["F2", "F1"]

    bad = {"folders": [], "docs": [{"id": a["id"], "folder_id": None}, {"id": a["id"], "folder_id": None}]}
    assert client.put("/api/doc-layout", json=bad).status_code == 400
    assert client.put("/api/doc-layout", json={"folders": [999], "docs": []}).status_code == 404
    assert client.put("/api/doc-layout", json={"folders": [], "docs": [{"id": 999, "folder_id": None}]}).status_code == 404
    assert client.put("/api/doc-layout", json={"folders": [], "docs": [{"id": a["id"], "folder_id": 999}]}).status_code == 404


def test_migration_keeps_recent_order(tmp_path):
    """position 이 생기기 전 DB: 최근 수정순 그대로 순서가 매겨진다"""
    import sqlite3

    from app import db

    conn = sqlite3.connect(tmp_path / "old.db")
    conn.row_factory = sqlite3.Row
    for i, sql in enumerate(db.MIGRATIONS[:8], start=1):
        conn.executescript(sql)
        conn.execute(f"PRAGMA user_version = {i}")
    for name, ts in (("오래됨", "2026-01-01T00:00:00Z"), ("최근", "2026-03-01T00:00:00Z"), ("중간", "2026-02-01T00:00:00Z")):
        conn.execute("INSERT INTO docs (name, content, created_at, updated_at) VALUES (?, '', ?, ?)", (name, ts, ts))
    conn.commit()
    db.migrate(conn)
    names = [r[0] for r in conn.execute("SELECT name FROM docs ORDER BY position")]
    assert names == ["최근", "중간", "오래됨"]
