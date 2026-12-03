"""엑셀(.xlsx) 가져오기·내보내기 (openpyxl).

가져오기: 시트 하나의 첫 줄 = 머리글, 나머지 = 행. 셀 값은 화면에 보이는 글자처럼 문자열로 바꾼다
(수식은 엑셀이 마지막으로 계산해 둔 값). 셀 배경이 강조 색과 똑같으면 강조로 가져온다.
내보내기: 숫자처럼 생긴 글자는 숫자로 (앞자리 0 · 15자리 넘는 번호는 글자 그대로), 강조는 셀 배경색으로.
"""
import io
import re
import zipfile
from datetime import date, datetime, time

from openpyxl import Workbook, load_workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.utils.exceptions import InvalidFileException

from .csv_io import normalize
from .table import normalize_marks

# 강조 색 = 프론트엔드 라이트 모드 색 (index.css --mark-*)
MARK_HEX = {"yellow": "FFF3A3", "green": "C9F0D3", "blue": "CFE2FF", "red": "FFD2D2", "purple": "E6D8FF"}
_HEX_MARK = {v: k for k, v in MARK_HEX.items()}

MAX_ROWS = 200_000
MAX_COLS = 1_000

XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


class XlsxError(ValueError):
    """사용자에게 그대로 보여 줄 수 있는 오류"""


def is_xlsx(raw: bytes) -> bool:
    return raw[:4] == b"PK\x03\x04"


def _open(raw: bytes):
    try:
        return load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
    except (InvalidFileException, zipfile.BadZipFile, KeyError, OSError) as e:
        raise XlsxError("엑셀 파일을 읽을 수 없습니다. 엑셀에서 .xlsx 로 다시 저장해 보세요.") from e


def _text(v) -> str:
    if v is None:
        return ""
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float):
        if v.is_integer() and abs(v) < 1e15:
            return str(int(v))
        return format(v, ".15g")
    if isinstance(v, datetime):
        if v.time() == time(0):
            return v.date().isoformat()
        return v.isoformat(sep=" ", timespec="seconds")
    if isinstance(v, (date, time)):
        return v.isoformat()
    return str(v)


def _mark(cell) -> str:
    fill = getattr(cell, "fill", None)
    if fill is None or fill.fill_type != "solid":
        return ""
    rgb = fill.fgColor.rgb if fill.fgColor is not None and fill.fgColor.type == "rgb" else None
    if not isinstance(rgb, str):
        return ""
    return _HEX_MARK.get(rgb[-6:].upper(), "")


def _read_grid(ws) -> tuple[list[list[str]], list[list[str]]]:
    """(값, 강조) 행렬. 뒤쪽의 빈 행·빈 열은 잘라 낸다 (서식만 있는 칸 때문에 범위가 커지는 일이 많다)."""
    values: list[list[str]] = []
    marks: list[list[str]] = []
    last_row = -1
    for r, row in enumerate(ws.iter_rows()):
        if r >= MAX_ROWS + 1:
            raise XlsxError(f"행이 너무 많습니다 (최대 {MAX_ROWS:,}행).")
        vals, mks = [], []
        for c, cell in enumerate(row):
            if c >= MAX_COLS:
                break
            vals.append(_text(getattr(cell, "value", None)))
            mks.append(_mark(cell))
        # 줄 끝의 빈 칸은 버린다
        while vals and vals[-1] == "" and mks[-1] == "":
            vals.pop()
            mks.pop()
        values.append(vals)
        marks.append(mks)
        if any(v != "" for v in vals):
            last_row = r
    values, marks = values[: last_row + 1], marks[: last_row + 1]
    width = max((len(v) for v in values), default=0)
    # 값이 하나도 없는 끝 열은 강조만 있어도 버린다
    while width and all(len(v) < width or v[width - 1] == "" for v in values):
        width -= 1
    return [v[:width] for v in values], [m[:width] for m in marks]


def sheet_info(raw: bytes) -> list[dict]:
    """값이 있는 시트 목록 [{name, rows, cols}] (rows 는 머리글 뺀 행 수)"""
    wb = _open(raw)
    try:
        out = []
        for ws in wb.worksheets:
            values, _ = _read_grid(ws)
            if values:
                out.append({"name": ws.title, "rows": len(values) - 1, "cols": max(len(v) for v in values)})
        return out
    finally:
        wb.close()


def read(raw: bytes, sheet: str | None = None) -> tuple[str, list[str], list[list[str]], list[list[str]]]:
    """(시트 이름, 머리글, 행, 강조). sheet 를 안 주면 값이 있는 첫 시트."""
    wb = _open(raw)
    try:
        if sheet is not None:
            if sheet not in wb.sheetnames:
                raise XlsxError(f"'{sheet}' 시트가 없습니다.")
            sheets = [wb[sheet]]
        else:
            sheets = wb.worksheets
        for ws in sheets:
            values, marks = _read_grid(ws)
            if values:
                break
        else:
            raise XlsxError("비어 있는 엑셀 파일입니다.")
        title = ws.title
    finally:
        wb.close()
    headers, rows = normalize(values[0], values[1:])
    return title, headers, rows, normalize_marks(marks[1:], len(rows), len(headers))


# 숫자로 써도 안전한 글자: 앞자리 0 없음(0.5 는 됨), 15자리 이하, 지수 표기 없음.
# 소수 끝자리가 0 이면(1.50) 숫자로 바꾸면 0 이 사라지므로 글자로 둔다
_NUMBER = re.compile(r"-?(?:0|[1-9]\d*)(?:\.\d*[1-9])?")
_SHEET_BAD = re.compile(r"[\[\]:*?/\\]")


def _cell_value(s: str):
    if s != "-0" and _NUMBER.fullmatch(s) and len(s.replace("-", "").replace(".", "")) <= 15:
        return float(s) if "." in s else int(s)
    return ILLEGAL_CHARACTERS_RE.sub("", s)


def sheet_title(name: str) -> str:
    t = _SHEET_BAD.sub("_", name).strip("'").strip()[:31]
    return t or "Sheet1"


def write(name: str, headers: list[str], rows: list[list[str]], marks: list[list[str]] | None = None) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = sheet_title(name)
    bold = Font(bold=True)
    fills = {k: PatternFill(fill_type="solid", fgColor="FF" + v) for k, v in MARK_HEX.items()}
    marks = normalize_marks(marks, len(rows), len(headers))

    for c, h in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=c, value=ILLEGAL_CHARACTERS_RE.sub("", h))
        cell.data_type = "s"  # '=' 로 시작해도 수식으로 바꾸지 않는다
        cell.font = bold
    for r, row in enumerate(rows, start=2):
        mrow = marks[r - 2]
        for c, s in enumerate(row, start=1):
            if s == "" and not mrow[c - 1]:
                continue
            v = _cell_value(s) if s else None
            cell = ws.cell(row=r, column=c, value=v)
            if isinstance(v, str):
                cell.data_type = "s"
            if mrow[c - 1]:
                cell.fill = fills[mrow[c - 1]]

    # 첫 줄 고정, 필터 단추, 대략적인 열 너비 (앞 200행 기준, 한글은 두 칸)
    ws.freeze_panes = "A2"
    if headers:
        ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{len(rows) + 1}"
    for c in range(len(headers)):
        sample = [headers[c], *(row[c] for row in rows[:200])]
        width = max((sum(2 if ord(ch) > 0x2E7F else 1 for ch in s) for s in sample), default=0)
        ws.column_dimensions[get_column_letter(c + 1)].width = min(max(width + 2, 8), 60)

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
