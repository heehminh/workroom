import io
from datetime import date, datetime

from openpyxl import Workbook, load_workbook
from openpyxl.styles import PatternFill

from app import xlsx_io

XLSX = xlsx_io.XLSX_MEDIA_TYPE


def _book(*sheets) -> bytes:
    """sheets: (title, [[값...], ...]) 여러 개"""
    wb = Workbook()
    wb.remove(wb.active)
    for title, grid in sheets:
        ws = wb.create_sheet(title)
        for row in grid:
            ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _post(client, raw, name="book.xlsx", **data):
    return client.post("/api/files", files={"file": (name, raw, XLSX)}, data=data)


def test_import_values_as_text(client):
    raw = _book(("데이터", [
        ["이름", "수량", "가격", "날짜", "시각", "참", None],
        ["사과", 3, 1.5, datetime(2026, 1, 2), datetime(2026, 1, 2, 9, 30), True],
        ["배", 10.0, 0.1 + 0.2, date(2026, 3, 4), None, False, None],
        [None, None, None, None, None, None, None],
    ]))
    res = _post(client, raw)
    assert res.status_code == 201, res.text
    f = res.json()
    assert f["name"] == "book.xlsx" and f["encoding"] == "xlsx"
    # 끝의 빈 열·빈 행은 잘리고, 값은 보이는 모양의 글자로
    assert f["headers"] == ["이름", "수량", "가격", "날짜", "시각", "참"]
    assert f["rows"] == [
        ["사과", "3", "1.5", "2026-01-02", "2026-01-02 09:30:00", "TRUE"],
        ["배", "10", "0.3", "2026-03-04", "", "FALSE"],
    ]


def test_formula_cached_value_and_fill_marks(client):
    wb = Workbook()
    ws = wb.active
    ws.append(["a", "b"])
    ws.append([1, "=A2*2"])
    ws["A2"].fill = PatternFill(fill_type="solid", fgColor="FFFFF3A3")  # 노란 강조와 같은 색
    ws["B2"].fill = PatternFill(fill_type="solid", fgColor="FF123456")  # 모르는 색은 무시
    buf = io.BytesIO()
    wb.save(buf)
    f = _post(client, buf.getvalue()).json()
    # openpyxl 로 만든 파일엔 계산해 둔 값이 없으므로 수식 칸은 비어 있다 (엑셀로 저장한 파일엔 값이 있음)
    assert f["rows"] == [["1", ""]]
    assert f["marks"] == [["yellow", ""]]


def test_sheets_and_pick(client):
    raw = _book(("첫", [["a"], ["1"]]), ("빈", []), ("둘째", [["x", "y"], ["2", "3"], ["4", "5"]]))
    res = client.post("/api/files/sheets", files={"file": ("book.xlsx", raw, XLSX)})
    assert res.json() == [{"name": "첫", "rows": 1, "cols": 1}, {"name": "둘째", "rows": 2, "cols": 2}]
    f = _post(client, raw, sheet="둘째").json()
    assert f["name"] == "book (둘째).xlsx"
    assert f["headers"] == ["x", "y"] and f["rows"] == [["2", "3"], ["4", "5"]]
    # 시트를 안 고르면 값이 있는 첫 시트
    assert _post(client, raw).json()["headers"] == ["a"]
    assert _post(client, raw, sheet="없음").status_code == 400


def test_rejects_bad_files(client):
    assert _post(client, b"\xd0\xcf\x11\xe0 old", name="old.xls").status_code == 400
    assert _post(client, b"PK\x03\x04 broken").status_code == 400
    assert _post(client, _book(("s", []))).status_code == 400
    res = client.post("/api/files/sheets", files={"file": ("a.csv", b"a,b\n1,2", "text/csv")})
    assert res.status_code == 400


def test_export_round_trip(client, upload):
    f = upload("코드,금액,메모,비율\n007,1200,=SUM(A1),0.50\n12345678901234567,-3.25,\x01제어,1.5\n".encode(), "목록.csv")
    marks = [["", "red", "", ""], ["", "", "", "blue"]]
    client.put(f"/api/files/{f['id']}/draft", json={"headers": f["headers"], "rows": f["rows"], "marks": marks})
    res = client.get(f"/api/files/{f['id']}/export?format=xlsx")
    assert res.status_code == 200
    assert res.headers["content-type"] == XLSX
    assert "filename*=UTF-8''%EB%AA%A9%EB%A1%9D.xlsx" in res.headers["content-disposition"]  # 목록.xlsx

    ws = load_workbook(io.BytesIO(res.content)).active
    assert ws.title == "목록"
    assert [c.value for c in ws[2]] == ["007", 1200, "=SUM(A1)", "0.50"]  # 앞자리 0, 끝자리 0 은 글자 그대로
    assert ws["C2"].data_type == "s"  # 수식이 아니라 글자
    assert [c.value for c in ws[3]] == ["12345678901234567", -3.25, "제어", 1.5]
    assert ws["B2"].fill.fgColor.rgb == "FFFFD2D2"
    assert ws.freeze_panes == "A2"

    # 다시 올리면 같은 표 (제어 문자만 빠짐), 강조도 그대로
    back = _post(client, res.content, name="목록.xlsx").json()
    assert back["rows"] == [["007", "1200", "=SUM(A1)", "0.50"], ["12345678901234567", "-3.25", "제어", "1.5"]]
    assert back["marks"] == marks

    # CSV 로 받을 때 이름이 '목록.xlsx.csv' 가 되지 않는다
    res = client.get(f"/api/files/{back['id']}/export")
    assert "%EB%AA%A9%EB%A1%9D.csv" in res.headers["content-disposition"]


def test_version_export_xlsx(client, upload):
    f = upload(b"a,b\n1,2\n", "v.csv")
    vid = client.get(f"/api/files/{f['id']}/versions").json()[0]["id"]
    res = client.get(f"/api/versions/{vid}/export?format=xlsx")
    assert res.status_code == 200
    assert "v_v1.xlsx" in res.headers["content-disposition"]
    assert [c.value for c in load_workbook(io.BytesIO(res.content)).active[2]] == [1, 2]
    assert client.get(f"/api/versions/{vid}/export?format=pdf").status_code == 422


def test_sheet_title_sanitized():
    assert xlsx_io.sheet_title("a/b:c*d?[e]") == "a_b_c_d__e_"
    assert len(xlsx_io.sheet_title("가" * 50)) == 31
    assert xlsx_io.sheet_title("''") == "Sheet1"
