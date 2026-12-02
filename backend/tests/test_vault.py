import hashlib

import pytest

from app import config

PDF = b"%PDF-1.4\n" + b"x" * 2000 + b"\n%%EOF\n"


@pytest.fixture
def put(client):
    def _put(name: str, content: bytes, ctype: str = "application/octet-stream", note: str = ""):
        res = client.post("/api/vault/items", files={"file": (name, content, ctype)}, data={"note": note})
        assert res.status_code == 201, res.text
        return res.json()
    return _put


def blob_files(tmp_path):
    root = tmp_path / "files"
    return sorted(p for p in root.rglob("*") if p.is_file() and p.parent.name != "tmp")


def test_upload_and_download_roundtrip(client, put, tmp_path):
    r = put("보고서.pdf", PDF, note="3분기")
    assert r["status"] == "created"
    item, v = r["item"], r["version"]
    assert item["name"] == "보고서.pdf" and item["note"] == "3분기" and item["version_count"] == 1
    assert v["content_type"] == "application/pdf" and v["previewable"] is True
    assert v["size"] == len(PDF) and v["sha256"] == hashlib.sha256(PDF).hexdigest()

    res = client.get(f"/api/vault/versions/{v['id']}/download")
    assert res.content == PDF
    assert res.headers["content-type"] == "application/pdf"
    assert res.headers["content-disposition"].startswith("attachment")
    assert res.headers["x-content-type-options"] == "nosniff"

    res = client.get(f"/api/vault/versions/{v['id']}/download?inline=true")
    assert res.headers["content-disposition"].startswith("inline")


def test_dangerous_types_never_inline(client, put):
    v = put("page.html", b"<script>alert(1)</script>", "text/html")["version"]
    assert v["previewable"] is False
    res = client.get(f"/api/vault/versions/{v['id']}/download?inline=true")
    assert res.headers["content-disposition"].startswith("attachment")


def test_same_name_creates_version_and_identical_content_is_skipped(client, put):
    first = put("a.pdf", PDF)
    second = put("A.PDF", PDF + b"more")  # 이름은 대소문자 무시
    assert second["status"] == "new_version" and second["item"]["id"] == first["item"]["id"]
    assert second["version"]["version_no"] == 2

    same = put("a.pdf", PDF + b"more")
    assert same["status"] == "unchanged" and same["item"]["version_count"] == 2

    detail = client.get(f"/api/vault/items/{first['item']['id']}").json()
    assert [v["version_no"] for v in detail["versions"]] == [2, 1]
    # 이전 버전도 원본 그대로 받을 수 있다
    assert client.get(f"/api/vault/versions/{first['version']['id']}/download").content == PDF


def test_upload_new_version_to_specific_item(client, put):
    item = put("계약서.pdf", PDF)["item"]
    res = client.post(f"/api/vault/items/{item['id']}/versions", files={"file": ("계약서_수정.pdf", PDF + b"2")})
    body = res.json()
    assert body["status"] == "new_version" and body["item"]["name"] == "계약서.pdf"
    assert body["version"]["original_name"] == "계약서_수정.pdf"


def test_dedup_and_cleanup_of_blobs(client, put, tmp_path):
    a = put("a.bin", b"same")
    b = put("b.bin", b"same")
    assert len(blob_files(tmp_path)) == 1  # 같은 내용은 한 번만 저장
    assert client.get("/api/vault/stats").json() == {"item_count": 2, "version_count": 2, "disk_bytes": 4}

    # 지우면 휴지통으로 가고, 완전히 지울 때 아무도 안 쓰는 파일만 디스크에서 지운다
    client.delete(f"/api/vault/items/{a['item']['id']}")
    client.delete(f"/api/trash/vault/{a['item']['id']}")
    assert len(blob_files(tmp_path)) == 1  # b 가 아직 쓰는 중
    client.delete(f"/api/vault/items/{b['item']['id']}")
    assert len(blob_files(tmp_path)) == 1  # 휴지통에 있는 동안은 남아 있음
    client.delete(f"/api/trash/vault/{b['item']['id']}")
    assert blob_files(tmp_path) == []


def test_delete_version_rules(client, put, tmp_path):
    v1 = put("a.txt", b"one", "text/plain")["version"]
    assert client.delete(f"/api/vault/versions/{v1['id']}").status_code == 409  # 마지막 버전은 못 지움
    v2 = put("a.txt", b"two", "text/plain")["version"]
    assert client.delete(f"/api/vault/versions/{v1['id']}").status_code == 204
    assert client.get(f"/api/vault/versions/{v1['id']}/download").status_code == 404
    assert len(blob_files(tmp_path)) == 1
    assert client.get(f"/api/vault/versions/{v2['id']}/download").content == b"two"


def test_rename_note_and_search(client, put):
    item = put("견적서.xlsx", b"PK..")["item"]
    put("사진.png", b"\x89PNG", "image/png")
    updated = client.patch(f"/api/vault/items/{item['id']}", json={"note": "A사 견적"}).json()
    assert updated["note"] == "A사 견적" and updated["name"] == "견적서.xlsx"
    assert client.patch(f"/api/vault/items/{item['id']}", json={"name": "   "}).status_code == 400

    assert [i["name"] for i in client.get("/api/vault/items", params={"q": "A사"}).json()] == ["견적서.xlsx"]
    assert [i["name"] for i in client.get("/api/vault/items", params={"q": "사진"}).json()] == ["사진.png"]
    assert client.get("/api/vault/items", params={"q": "%"}).json() == []  # LIKE 특수문자는 글자 그대로
    assert len(client.get("/api/vault/items").json()) == 2


def test_too_large_upload_is_rejected_and_cleaned(client, tmp_path, monkeypatch):
    monkeypatch.setattr(config, "MAX_VAULT_UPLOAD_BYTES", 10)
    res = client.post("/api/vault/items", files={"file": ("big.bin", b"x" * 11)})
    assert res.status_code == 413
    assert blob_files(tmp_path) == [] and list((tmp_path / "files" / "tmp").iterdir()) == []
    assert client.get("/api/vault/items").json() == []


def test_tags_edit_filter_and_counts(client, put):
    a = put("계약서.pdf", PDF)["item"]
    b = put("영수증.png", b"png")["item"]
    assert a["tags"] == []

    # 정리: 공백·# 제거, 대소문자 무시 중복 제거, 이름순 정렬
    res = client.patch(f"/api/vault/items/{a['id']}", json={"tags": [" #계약 ", "2026", "계약", "  ", "Tax"]})
    assert res.json()["tags"] == ["2026", "Tax", "계약"]
    client.patch(f"/api/vault/items/{b['id']}", json={"tags": ["tax", "영수증"]})

    tags = client.get("/api/vault/tags").json()
    assert {t["tag"].lower(): t["count"] for t in tags} == {"2026": 1, "tax": 2, "계약": 1, "영수증": 1}

    names = lambda **params: [i["name"] for i in client.get("/api/vault/items", params=params).json()]
    assert sorted(names(tag="TAX")) == ["계약서.pdf", "영수증.png"]  # 대소문자 무시
    assert names(tag="계약") == ["계약서.pdf"]
    assert names(q="영수") == ["영수증.png"]  # 이름
    assert names(q="2026") == ["계약서.pdf"]  # 태그도 검색됨
    assert names(tag="tax", q="계약") == ["계약서.pdf"]

    # 이름·메모만 바꾸면 태그는 그대로, 빈 목록이면 모두 제거
    assert client.patch(f"/api/vault/items/{a['id']}", json={"note": "메모"}).json()["tags"] == ["2026", "Tax", "계약"]
    assert client.patch(f"/api/vault/items/{a['id']}", json={"tags": []}).json()["tags"] == []

    # 휴지통에 간 항목의 태그는 개수에서 빠짐
    client.delete(f"/api/vault/items/{b['id']}")
    assert client.get("/api/vault/tags").json() == []


def test_upload_with_tags_only_for_new_items(client):
    def up(name, content, tags):
        return client.post(
            "/api/vault/items", files={"file": (name, content)}, data={"tags": tags}
        ).json()

    first = up("a.txt", b"1", ["업무", "중요"])
    assert first["status"] == "created" and first["item"]["tags"] == ["업무", "중요"]
    second = up("a.txt", b"2", ["다른태그"])
    assert second["status"] == "new_version" and second["item"]["tags"] == ["업무", "중요"]
