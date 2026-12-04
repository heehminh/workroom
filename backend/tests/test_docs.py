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


DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
RICH = (
    '<h1 style="text-align: center">주간 회의</h1>'
    '<p>오늘 <strong>핵심</strong> <em>기울임</em> <u>밑줄</u> <s>취소</s> <mark>형광</mark> '
    '<a href="https://example.com">링크</a><br>둘째 줄</p>'
    "<ul><li><p>첫째</p></li><li><p>둘째</p></li></ul>"
    "<blockquote><p>인용문</p></blockquote><pre><code>a = 1\nb = 2</code></pre><hr>"
    '<table><tbody><tr><th><p>항목</p></th><th colspan="2"><p>값</p></th></tr>'
    "<tr><td><p>a</p></td><td><p>b</p></td><td><p>c</p></td></tr></tbody></table>"
    '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==">'
)


def test_export_then_import_docx_roundtrip(client):
    d = create(client, "회의록", RICH)
    res = client.get(f"/api/docs/{d['id']}/export")
    assert res.status_code == 200
    assert res.headers["content-type"] == DOCX
    assert "filename*=UTF-8''%ED%9A%8C%EC%9D%98%EB%A1%9D.docx" in res.headers["content-disposition"]

    # 내보낸 파일을 다시 가져오면 서식이 살아 있다
    imp = client.post("/api/docs/import", files={"file": ("회의록 사본.docx", res.content, DOCX)})
    assert imp.status_code == 201, imp.text
    doc = imp.json()
    assert doc["name"] == "회의록 사본"
    html = doc["content"]
    for part in ("<h1>주간 회의</h1>", "<strong>핵심</strong>", "<em>기울임</em>", "<u>밑줄</u>", "<s>취소</s>",
                 "<mark>형광</mark>", 'href="https://example.com"', "<li>첫째</li>", "<blockquote>",
                 'colspan="2"', "data:image/png;base64,"):
        assert part in html, (part, html)
    versions = client.get(f"/api/docs/{doc['id']}/versions").json()
    assert versions[0]["kind"] == "import" and versions[0]["note"] == "회의록 사본.docx에서 가져옴"


def test_version_export_and_bad_import(client):
    d = create(client, "기록", "<p>처음</p>")
    v1 = client.get(f"/api/docs/{d['id']}/versions").json()[0]
    client.put(f"/api/docs/{d['id']}/draft", json={"content": "<p>나중</p>"})
    res = client.get(f"/api/doc-versions/{v1['id']}/export")
    assert res.status_code == 200 and "v1.docx" in res.headers["content-disposition"]
    imp = client.post("/api/docs/import", files={"file": ("x.docx", res.content, DOCX)}).json()
    assert "처음" in imp["content"] and "나중" not in imp["content"]

    assert client.post("/api/docs/import", files={"file": ("a.doc", b"old", "application/msword")}).status_code == 400
    bad = client.post("/api/docs/import", files={"file": ("a.docx", b"not a zip", DOCX)})
    assert bad.status_code == 400 and "읽을 수 없습니다" in bad.json()["detail"]
    assert client.get("/api/docs/9999/export").status_code == 404


def test_memo_spans_export_as_word_comments(client):
    """문서 메모(<span data-memo-id>)는 Word 메모로, 한글(.hwpx)에서는 글자만 남는다."""
    import io as _io
    import zipfile as _zip

    from docx import Document as _Document

    html = (
        '<p>앞 <span class="doc-memo" data-memo-id="m1" data-memo="확인 필요">메모 붙은 <strong>글자</strong></span> 뒤</p>'
        '<ul><li><p><span data-memo-id="m2" data-memo="">빈 메모</span></p></li></ul>'
        '<table><tbody><tr><td><p><span data-memo-id="m3" data-memo="칸 메모">칸</span></p></td></tr></tbody></table>'
    )
    doc_id = client.post("/api/docs", json={"name": "메모", "content": html}).json()["id"]

    r = client.get(f"/api/docs/{doc_id}/export?format=docx")
    assert r.status_code == 200
    d = _Document(_io.BytesIO(r.content))
    comments = {c.text: c for c in d.comments}
    assert set(comments) == {"확인 필요", "", "칸 메모"}
    assert comments["확인 필요"].author == "내 작업실"
    body = d.element.body.xml
    assert body.count("commentRangeStart") == 3 and body.count("commentRangeEnd") == 3
    assert "앞 메모 붙은 글자 뒤" in d.paragraphs[0].text

    r = client.get(f"/api/docs/{doc_id}/export?format=hwpx")
    assert r.status_code == 200
    with _zip.ZipFile(_io.BytesIO(r.content)) as z:
        section = z.read("Contents/section0.xml").decode("utf-8")
    assert "메모 붙은 " in section and "칸" in section


def test_toggle_exports_title_and_open_content(client):
    """토글(<details>): Word·한글에는 제목(굵게, ▸)과 내용이 펼친 채로 나온다. 접혀 있어도 내용이 빠지지 않는다."""
    import io as _io
    import zipfile as _zip

    from docx import Document as _Document

    html = (
        '<p>앞</p>'
        '<details class="toggle"><summary>토글 제목</summary>'
        '<div data-type="detailsContent"><p>숨은 내용 하나</p><ul><li><p>목록</p></li></ul></div></details>'
        '<p>뒤</p>'
    )
    doc_id = client.post("/api/docs", json={"name": "토글", "content": html}).json()["id"]
    d = _Document(_io.BytesIO(client.get(f"/api/docs/{doc_id}/export?format=docx").content))
    texts = [p.text for p in d.paragraphs]
    assert texts == ["앞", "▸ 토글 제목", "숨은 내용 하나", "목록", "뒤"], texts
    assert all(r.bold for r in d.paragraphs[1].runs)

    r = client.get(f"/api/docs/{doc_id}/export?format=hwpx")
    assert r.status_code == 200
    with _zip.ZipFile(_io.BytesIO(r.content)) as z:
        section = z.read("Contents/section0.xml").decode("utf-8")
    assert "토글 제목" in section and "숨은 내용 하나" in section and "목록" in section
