"""전체 검색"""


def make_doc(client, name, content):
    res = client.post("/api/docs", json={"name": name, "content": content})
    assert res.status_code == 201
    return res.json()


def kinds(hits):
    return [(h["kind"], h["where"]) for h in hits]


def test_csv_cells_headers_and_names(client, upload):
    f = upload("이름,메모\n홍길동,회의 준비\n김철수,보고서 작성\n".encode("utf-8"), "회원명단.csv")
    hits = client.get("/api/search", params={"q": "보고서"}).json()
    assert hits == [{"kind": "file", "id": f["id"], "name": "회원명단.csv", "where": "cell", "snippet": "보고서 작성",
                     "label": "2행 B열", "row": 1, "col": 1}]
    assert kinds(client.get("/api/search", params={"q": "메모"}).json()) == [("file", "header")]
    assert kinds(client.get("/api/search", params={"q": "명단"}).json()) == [("file", "name")]


def test_docs_search_text_not_markup(client):
    d = make_doc(client, "주간 보고", '<p>오늘 <strong>핵심</strong> 내용 <img src="data:image/png;base64,QUJD"></p>'
                                      '<p>둘째<a href="https://example.com">링크</a></p>')
    hit = client.get("/api/search", params={"q": "핵심 내용"}).json()
    assert hit == [{"kind": "doc", "id": d["id"], "name": "주간 보고", "where": "body",
                    "snippet": "오늘 핵심 내용 둘째링크", "label": "", "row": None, "col": None}]
    for markup in ("strong", "base64", "example.com", "img"):
        assert client.get("/api/search", params={"q": markup}).json() == [], markup
    # 문단 경계를 넘어 붙은 글자로는 찾지 않는다
    assert client.get("/api/search", params={"q": "내용둘째"}).json() == []


def test_vault_and_literal_wildcards(client, upload):
    item = client.post("/api/vault/items", files={"file": ("계약서.pdf", b"%PDF-1.4", "application/pdf")},
                       data={"note": "100% 확정_최종", "tags": ["세금"]}).json()["item"]
    assert kinds(client.get("/api/search", params={"q": "계약"}).json()) == [("vault", "name")]
    assert kinds(client.get("/api/search", params={"q": "0% 확정_"}).json()) == [("vault", "note")]
    assert client.get("/api/search", params={"q": "세금"}).json()[0]["snippet"] == "#세금"
    # % _ 는 글자 그대로
    upload("a,b\nx,y\n".encode(), "abc.csv")
    assert client.get("/api/search", params={"q": "%"}).json()[0]["kind"] == "vault"
    assert all(h["kind"] != "file" for h in client.get("/api/search", params={"q": "_"}).json())
    assert item["id"]


def test_trashed_items_are_not_found(client, upload):
    f = upload("x\n찾을값\n".encode(), "지울표.csv")
    d = make_doc(client, "지울문서", "<p>찾을값</p>")
    v = client.post("/api/vault/items", files={"file": ("찾을값.txt", b"x", "text/plain")}).json()["item"]
    assert {h["kind"] for h in client.get("/api/search", params={"q": "찾을값"}).json()} == {"file", "doc", "vault"}
    client.delete(f"/api/files/{f['id']}")
    client.delete(f"/api/docs/{d['id']}")
    client.delete(f"/api/vault/items/{v['id']}")
    assert client.get("/api/search", params={"q": "찾을값"}).json() == []
    assert client.get("/api/search", params={"q": "  "}).json() == []
