from app.docs_repo import count_chars


def create(client, name="회의록", content="<p>안녕하세요</p>"):
    res = client.post("/api/docs", json={"name": name, "content": content})
    assert res.status_code == 201, res.text
    return res.json()


def test_count_chars_ignores_tags_and_spaces():
    assert count_chars("<h1>제목</h1><p>가 나 <strong>다</strong></p>") == 5
    assert count_chars("") == 0


def test_create_edit_versions_restore(client):
    d = create(client)
    assert d["chars"] == 5 and d["version_count"] == 1 and d["dirty"] is False
    assert [v["kind"] for v in client.get(f"/api/docs/{d['id']}/versions").json()] == ["create"]

    # 초안 자동 저장 → dirty
    res = client.put(f"/api/docs/{d['id']}/draft", json={"content": "<p>안녕하세요 반갑습니다</p>"})
    assert res.json()["dirty"] is True and res.json()["chars"] == 10
    v2 = client.post(f"/api/docs/{d['id']}/versions", json={"note": "인사 추가"}).json()
    assert v2["version_no"] == 2 and v2["note"] == "인사 추가" and v2["chars"] == 10
    assert client.get(f"/api/docs/{d['id']}").json()["dirty"] is False

    # v1 로 복원 → 내용이 돌아오고 restore 버전이 생김
    v1 = client.get(f"/api/docs/{d['id']}/versions").json()[-1]
    restored = client.post(f"/api/doc-versions/{v1['id']}/restore").json()
    assert restored["kind"] == "restore" and restored["version_no"] == 3
    assert client.get(f"/api/docs/{d['id']}").json()["content"] == "<p>안녕하세요</p>"
    assert client.get(f"/api/doc-versions/{v2['id']}").json()["content"] == "<p>안녕하세요 반갑습니다</p>"

    assert client.delete(f"/api/doc-versions/{v2['id']}").status_code == 204
    assert [v["version_no"] for v in client.get(f"/api/docs/{d['id']}/versions").json()] == [3, 1]


def test_rename_list_and_trash(client):
    a = create(client, "가 문서")
    create(client, "나 문서")
    assert client.patch(f"/api/docs/{a['id']}", json={"name": "새 이름"}).json()["name"] == "새 이름"
    assert {d["name"] for d in client.get("/api/docs").json()} == {"새 이름", "나 문서"}

    assert client.delete(f"/api/docs/{a['id']}").status_code == 204
    assert [d["name"] for d in client.get("/api/docs").json()] == ["나 문서"]
    assert client.get(f"/api/docs/{a['id']}").status_code == 404
    entry = [e for e in client.get("/api/trash").json() if e["kind"] == "doc"][0]
    assert entry["name"] == "새 이름" and "버전 1개" in entry["detail"]

    assert client.post(f"/api/trash/doc/{a['id']}/restore").json() == {"name": "새 이름"}
    assert client.get(f"/api/docs/{a['id']}").status_code == 200
    client.delete(f"/api/docs/{a['id']}")
    assert client.delete(f"/api/trash/doc/{a['id']}").status_code == 204
    assert client.post(f"/api/trash/doc/{a['id']}/restore").status_code == 404


def test_default_name_and_validation(client):
    d = client.post("/api/docs", json={}).json()
    assert d["name"] == "제목 없는 문서" and d["content"] == ""
    assert client.put(f"/api/docs/{d['id']}/draft", json={}).status_code == 422
    assert client.put("/api/docs/9999/draft", json={"content": ""}).status_code == 404
