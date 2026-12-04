import io

from pypdf import PdfReader, PdfWriter


def _pdf(pages=2, rotate=0) -> bytes:
    w = PdfWriter()
    for _ in range(pages):
        p = w.add_blank_page(width=200, height=300)
        if rotate:
            p.rotate(rotate)
    buf = io.BytesIO()
    w.write(buf)
    return buf.getvalue()


def _put(client, name="문서.pdf", content=None, item_id=None):
    url = "/api/vault/items" if item_id is None else f"/api/vault/items/{item_id}/versions"
    res = client.post(url, files={"file": (name, content or _pdf(), "application/pdf")})
    assert res.status_code == 201, res.text
    return res.json()


def test_note_crud(client):
    up = _put(client)
    vid = up["version"]["id"]
    base = f"/api/vault/versions/{vid}/notes"
    assert client.get(base).json() == []

    res = client.post(base, json={"page": 2, "x": 10.5, "y": 250})
    assert res.status_code == 201
    note = res.json()
    assert note["text"] == "" and note["color"] == "yellow" and note["collapsed"] is False
    client.post(base, json={"page": 1, "x": 5, "y": 100, "text": "첫 쪽", "color": "blue"})

    res = client.patch(f"/api/vault/notes/{note['id']}", json={"text": "확인 필요", "x": 20, "collapsed": True})
    assert res.json()["text"] == "확인 필요" and res.json()["x"] == 20 and res.json()["y"] == 250
    assert res.json()["collapsed"] is True

    notes = client.get(base).json()
    assert [(n["page"], n["text"]) for n in notes] == [(1, "첫 쪽"), (2, "확인 필요")]  # 페이지 순
    # 버전 정보에 메모 수
    detail = client.get(f"/api/vault/items/{up['item']['id']}").json()
    assert detail["versions"][0]["note_count"] == 2

    assert client.delete(f"/api/vault/notes/{note['id']}").status_code == 204
    assert client.delete(f"/api/vault/notes/{note['id']}").status_code == 404
    assert len(client.get(base).json()) == 1


def test_validation_and_non_pdf(client):
    vid = _put(client)["version"]["id"]
    base = f"/api/vault/versions/{vid}/notes"
    assert client.post(base, json={"page": 0, "x": 1, "y": 1}).status_code == 422
    assert client.post(base, json={"page": 1, "x": 1, "y": 1, "color": "black"}).status_code == 422
    assert client.post(base, json={"page": 1, "x": 1, "y": 1, "text": "가" * 5001}).status_code == 422
    txt = client.post("/api/vault/items", files={"file": ("a.txt", b"hi", "text/plain")}).json()
    assert client.get(f"/api/vault/versions/{txt['version']['id']}/notes").status_code == 400
    assert client.get("/api/vault/versions/9999/notes").status_code == 404


def test_trash_hides_and_version_delete_cascades(client):
    up = _put(client)
    item_id, v1 = up["item"]["id"], up["version"]["id"]
    note = client.post(f"/api/vault/versions/{v1}/notes", json={"page": 1, "x": 1, "y": 1}).json()
    client.delete(f"/api/vault/items/{item_id}")
    assert client.patch(f"/api/vault/notes/{note['id']}", json={"text": "x"}).status_code == 404
    assert client.get(f"/api/vault/versions/{v1}/notes").status_code == 404
    client.post(f"/api/trash/vault/{item_id}/restore")
    assert len(client.get(f"/api/vault/versions/{v1}/notes").json()) == 1  # 복원하면 메모도 돌아옴

    v2 = _put(client, content=_pdf(3), item_id=item_id)["version"]["id"]
    client.delete(f"/api/vault/versions/{v1}")
    assert client.get(f"/api/vault/notes/{note['id']}").status_code in (404, 405)
    assert client.patch(f"/api/vault/notes/{note['id']}", json={"text": "x"}).status_code == 404
    assert client.get(f"/api/vault/versions/{v2}/notes").json() == []


def test_copy_from_other_version_clamps_pages(client):
    up = _put(client, content=_pdf(5))
    item_id, v1 = up["item"]["id"], up["version"]["id"]
    for page in (1, 5):
        client.post(f"/api/vault/versions/{v1}/notes", json={"page": page, "x": 3, "y": 4, "text": f"p{page}"})
    v2 = _put(client, content=_pdf(2), item_id=item_id)["version"]["id"]
    res = client.post(f"/api/vault/versions/{v2}/notes/copy?source={v1}")
    assert res.status_code == 200
    assert sorted((n["page"], n["text"]) for n in res.json()) == [(1, "p1"), (2, "p5")]
    assert len(client.get(f"/api/vault/versions/{v1}/notes").json()) == 2  # 원래 버전은 그대로
    # 다른 항목의 버전에서는 못 가져온다
    other = _put(client, name="다른.pdf")["version"]["id"]
    assert client.post(f"/api/vault/versions/{v2}/notes/copy?source={other}").status_code == 400


def test_annotated_download(client):
    raw = _pdf(2, rotate=90)
    vid = _put(client, content=raw)["version"]["id"]
    base = f"/api/vault/versions/{vid}/notes"
    client.post(base, json={"page": 2, "x": 50, "y": 120, "text": "한글 메모 ✓", "color": "pink"})
    client.post(base, json={"page": 1, "x": 0, "y": 0, "text": "  "})  # 빈 메모는 넣지 않는다
    res = client.get(f"/api/vault/versions/{vid}/annotated")
    assert res.status_code == 200 and res.headers["content-type"] == "application/pdf"
    assert "%EB%AC%B8%EC%84%9C%20%28%EB%A9%94%EB%AA%A8%29.pdf" in res.headers["content-disposition"]  # 문서 (메모).pdf

    reader = PdfReader(io.BytesIO(res.content))
    assert "/Annots" not in reader.pages[0]
    annots = [a.get_object() for a in reader.pages[1]["/Annots"]]
    assert len(annots) == 1
    a = annots[0]
    assert a["/Subtype"] == "/Text" and a["/Contents"] == "한글 메모 ✓"
    assert [float(v) for v in a["/Rect"]] == [50, 98, 72, 120]
    assert [round(float(c), 2) for c in a["/C"]] == [1.0, 0.55, 0.7]
    assert reader.pages[1].rotation == 90  # 원본 회전 유지
    # 원본 파일은 그대로
    vault_raw = client.get(f"/api/vault/versions/{vid}/download").content
    assert vault_raw == raw


def test_broken_pdf(client):
    vid = _put(client, name="깨짐.pdf", content=b"%PDF-1.4 garbage")["version"]["id"]
    client.post(f"/api/vault/versions/{vid}/notes", json={"page": 1, "x": 1, "y": 1, "text": "a"})
    res = client.get(f"/api/vault/versions/{vid}/annotated")
    assert res.status_code == 400 and "읽을 수 없습니다" in res.json()["detail"]


def test_note_size_saved_and_copied(client):
    """모서리를 끌어 늘린 메모지 크기가 저장되고, 다른 버전으로 가져올 때도 따라간다."""
    up = _put(client)
    item_id, v1 = up["item"]["id"], up["version"]["id"]
    note = client.post(f"/api/vault/versions/{v1}/notes", json={"page": 1, "x": 1, "y": 2}).json()
    assert note["width"] is None and note["height"] is None  # 기본 크기

    res = client.patch(f"/api/vault/notes/{note['id']}", json={"width": 320.5, "height": 240})
    assert res.status_code == 200
    assert (res.json()["width"], res.json()["height"]) == (320.5, 240)
    # 글만 고쳐도 크기는 그대로
    client.patch(f"/api/vault/notes/{note['id']}", json={"text": "길게 쓴 메모"})
    n = client.get(f"/api/vault/versions/{v1}/notes").json()[0]
    assert (n["width"], n["height"]) == (320.5, 240)

    # 너무 작거나 큰 크기는 거절
    assert client.patch(f"/api/vault/notes/{note['id']}", json={"width": 10}).status_code == 422
    assert client.patch(f"/api/vault/notes/{note['id']}", json={"height": 99999}).status_code == 422

    v2 = _put(client, content=_pdf(3), item_id=item_id)["version"]["id"]  # 같은 파일은 새 버전이 안 생긴다
    copied = client.post(f"/api/vault/versions/{v2}/notes/copy?source={v1}").json()
    assert (copied[0]["width"], copied[0]["height"]) == (320.5, 240)



def test_truncated_pdf_upload_warns(client):
    """변환·다운로드 중에 올라온(끝이 잘린) PDF 는 저장하되 경고를 돌려준다. 완전한 PDF·다른 파일은 경고 없음."""
    whole = _pdf(3)
    cut = whole[: len(whole) // 2]
    res = client.post("/api/vault/items", files={"file": ("잘림.pdf", cut, "application/pdf")})
    assert res.status_code == 201
    assert "끝까지 저장되지 않은 PDF" in res.json()["warning"]
    item_id = res.json()["item"]["id"]
    # 완성된 파일을 같은 이름으로 다시 올리면 새 버전, 경고 없음 (끝에 줄바꿈이 붙어 있어도)
    res = client.post(f"/api/vault/items/{item_id}/versions", files={"file": ("잘림.pdf", whole + b"\r\n", "application/pdf")})
    assert res.json()["status"] == "new_version" and res.json()["warning"] is None
    res = client.post("/api/vault/items", files={"file": ("메모.txt", b"%PDF-1.4 but text", "text/plain")})
    assert res.json()["warning"] is None
