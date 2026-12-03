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

    from docx import Document

    f = client.post("/api/doc-folders", json={"name": "가져온 것"}).json()
    buf = io.BytesIO()
    doc = Document()
    doc.add_paragraph("안녕")
    doc.save(buf)
    res = client.post("/api/docs/import", files={"file": ("a.docx", buf.getvalue())}, data={"folder_id": str(f["id"])})
    assert res.status_code == 201 and res.json()["folder_id"] == f["id"]
