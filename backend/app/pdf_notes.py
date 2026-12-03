"""PDF 메모지: 페이지 수 읽기, 메모를 PDF 주석(스티커 메모)으로 넣은 사본 만들기 (pypdf).
메모 좌표는 PDF 좌표계(pt, 왼쪽 아래 원점, 회전 전)로 저장되어 있어서 그대로 쓴다."""
import io
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from pypdf.annotations import Text
from pypdf.errors import PdfReadError
from pypdf.generic import ArrayObject, FloatObject, NameObject, TextStringObject

# 화면 메모지 색과 같은 계열 (0~1 RGB)
NOTE_RGB = {
    "yellow": (1.0, 0.85, 0.2),
    "green": (0.45, 0.8, 0.45),
    "blue": (0.45, 0.65, 1.0),
    "pink": (1.0, 0.55, 0.7),
    "purple": (0.7, 0.55, 1.0),
}
ICON = 22  # 주석 아이콘 크기 (pt)
_NO_ZOOM_NO_ROTATE = 8 | 16


class PdfError(ValueError):
    """사용자에게 그대로 보여 줄 수 있는 오류"""


def _reader(path: Path) -> PdfReader:
    try:
        reader = PdfReader(path)
        if reader.is_encrypted and not reader.decrypt(""):
            raise PdfError("암호가 걸린 PDF 라서 메모를 넣을 수 없습니다.")
        len(reader.pages)  # 페이지 목록이 깨진 파일은 여기서 걸러진다
        return reader
    except PdfError:
        raise
    except (PdfReadError, OSError, ValueError, KeyError, TypeError) as e:
        raise PdfError("PDF 파일을 읽을 수 없습니다.") from e


def page_count(path: Path) -> int:
    return len(_reader(path).pages)


def annotated(path: Path, notes: list[dict]) -> bytes:
    """원본에 메모를 스티커 메모 주석으로 넣은 PDF (원본 파일은 그대로)"""
    reader = _reader(path)
    writer = PdfWriter(clone_from=reader)
    n_pages = len(writer.pages)
    for n in notes:
        text = n["text"].strip()
        if not text:
            continue
        page = min(max(n["page"], 1), n_pages) - 1
        x, y = n["x"], n["y"]
        annot = Text(rect=(x, y - ICON, x + ICON, y), text=text, open=False, flags=_NO_ZOOM_NO_ROTATE)
        annot[NameObject("/C")] = ArrayObject(FloatObject(c) for c in NOTE_RGB.get(n["color"], NOTE_RGB["yellow"]))
        annot[NameObject("/T")] = TextStringObject("내 작업실")
        annot[NameObject("/Name")] = NameObject("/Comment")
        writer.add_annotation(page, annot)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()
