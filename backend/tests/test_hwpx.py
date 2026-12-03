"""한/글(.hwpx, .hwp) 가져오기·내보내기, 문서 틀이 지워졌을 때의 대비"""
import io
import zipfile

from docx.opc.exceptions import PackageNotFoundError
from hwpx import HwpxDocument, templates
from hwpx.hwp5.writer import write_hwp5

from app import docx_io, hwpx_io

HWPX = "application/hwp+zip"
DOT = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAAABJRU5ErkJggg=="
RICH = (
    '<h2>보고</h2><p style="text-align: center">가운데 <strong>굵게</strong> <em>기울임</em> <u>밑줄</u> <s>취소</s> '
    '<mark>형광</mark> <a href="https://example.com">링크</a> 뒤<br>둘째 줄</p>'
    "<ul><li><p>첫째</p><ul><li><p>안쪽</p></li></ul></li><li><p>둘째</p></li></ul><ol><li><p>하나</p></li></ol>"
    '<table><tbody><tr><th><p>항목</p></th><th colspan="2"><p>값</p></th></tr>'
    "<tr><td><p>a</p></td><td><p>b</p></td><td><p>c</p></td></tr></tbody></table>"
    f'<img src="data:image/png;base64,{DOT}">'
)


def create(client, name, content):
    res = client.post("/api/docs", json={"name": name, "content": content})
    assert res.status_code == 201, res.text
    return res.json()


def test_hwpx_export_is_valid_and_imports_back(client):
    d = create(client, "보고서", RICH)
    res = client.get(f"/api/docs/{d['id']}/export?format=hwpx")
    assert res.status_code == 200 and res.headers["content-type"] == HWPX
    assert "filename*=UTF-8''%EB%B3%B4%EA%B3%A0%EC%84%9C.hwpx" in res.headers["content-disposition"]
    assert HwpxDocument.open(res.content).validate().ok

    imp = client.post("/api/docs/import", files={"file": ("보고서 사본.hwpx", res.content, HWPX)})
    assert imp.status_code == 201, imp.text
    html = imp.json()["content"]
    assert imp.json()["name"] == "보고서 사본"
    for part in ('<p style="text-align: center">가운데', "<strong>굵게</strong>", "<em>기울임</em>", "<u>밑줄</u>",
                 "<s>취소</s>", "<mark>형광</mark>", '<a href="https://example.com">링크</a> 뒤', "<br>둘째 줄",
                 "<ul><li><p>첫째</p><ul><li><p>안쪽</p></li></ul></li><li><p>둘째</p></li></ul>",
                 "<ol><li><p>하나</p></li></ol>", 'colspan="2"', "data:image/png;base64,"):
        assert part in html, (part, html)
    assert not html.startswith("<p></p>")  # 빈 첫 줄이 생기지 않는다


def test_outline_paragraphs_import_as_headings():
    doc = HwpxDocument.new()
    doc.add_heading("큰 제목", level=1)
    doc.add_heading("작은 제목", level=2)
    doc.add_heading("4단계", level=4)
    doc.add_paragraph("본문")
    html = hwpx_io.hwpx_to_html(doc.to_bytes())
    assert html == "<h1>큰 제목</h1><h2>작은 제목</h2><p>4단계</p><p>본문</p>", html


def test_old_hwp_import_and_version_export(client):
    data = hwpx_io.html_to_hwpx("<p>옛 <strong>형식</strong></p><table><tbody><tr><td><p>칸</p></td></tr></tbody></table>")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        hwp = write_hwp5({n: z.read(n) for n in z.namelist()})
    imp = client.post("/api/docs/import", files={"file": ("옛문서.hwp", hwp, "application/x-hwp")})
    assert imp.status_code == 201, imp.text
    assert "<strong>형식</strong>" in imp.json()["content"] and "<td><p>칸</p></td>" in imp.json()["content"]

    v = client.get(f"/api/docs/{imp.json()['id']}/versions").json()[0]
    res = client.get(f"/api/doc-versions/{v['id']}/export?format=hwpx")
    assert res.status_code == 200 and "v1.hwpx" in res.headers["content-disposition"]
    assert client.get(f"/api/doc-versions/{v['id']}/export?format=pdf").status_code == 422


def test_bad_hwpx_and_unknown_type(client):
    bad = client.post("/api/docs/import", files={"file": ("깨진.hwpx", b"not a zip", HWPX)})
    assert bad.status_code == 400 and "한/글 파일을 읽을 수 없습니다" in bad.json()["detail"]
    other = client.post("/api/docs/import", files={"file": ("메모.txt", b"x", "text/plain")})
    assert other.status_code == 400 and ".hwpx" in other.json()["detail"]


def test_exports_survive_missing_template_files(monkeypatch):
    """문서 파일을 지우는 프로그램이 라이브러리 안의 default.docx / Skeleton.hwpx 를 지운 경우"""
    def gone():
        raise FileNotFoundError("Skeleton.hwpx")
    monkeypatch.setattr(templates, "blank_document_bytes", gone)
    data = hwpx_io.html_to_hwpx("<p>틀 없이</p>")
    assert "틀 없이" in hwpx_io.hwpx_to_html(data)

    real = docx_io.Document
    def document(src=None):
        if src is None:
            raise PackageNotFoundError("default.docx")
        return real(src)
    monkeypatch.setattr(docx_io, "Document", document)
    assert "틀 없이" in docx_io.docx_to_html(docx_io.html_to_docx("<p>틀 없이</p>"))
