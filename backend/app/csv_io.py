"""CSV 읽기/쓰기. 인코딩과 구분자를 자동 감지한다."""
import csv
import io
from dataclasses import dataclass

# 앞에서부터 시도. cp949 는 EUC-KR 의 상위 호환(엑셀 한글 CSV 기본값).
ENCODINGS = ("utf-8-sig", "cp949")
DELIMITERS = (",", ";", "\t", "|")


@dataclass
class ParsedCsv:
    headers: list[str]
    rows: list[list[str]]
    delimiter: str
    encoding: str


def decode(raw: bytes) -> tuple[str, str]:
    for encoding in ENCODINGS:
        try:
            return raw.decode(encoding), ("utf-8" if encoding == "utf-8-sig" else encoding)
        except UnicodeDecodeError:
            continue
    # 어떤 바이트든 디코딩되는 최후의 수단
    return raw.decode("latin-1"), "latin-1"


def detect_delimiter(text: str) -> str:
    """앞쪽 몇 줄을 각 후보로 파싱해, 열 개수가 1보다 크고 가장 일정한 구분자를 고른다."""
    sample = text[:64 * 1024]
    best, best_score = ",", -1.0
    for delim in DELIMITERS:
        widths = [len(r) for _, r in zip(range(20), csv.reader(io.StringIO(sample, newline=""), delimiter=delim))]
        if not widths or max(widths) <= 1:
            continue
        consistency = widths.count(widths[0]) / len(widths)
        score = consistency * 1000 + widths[0]
        if score > best_score:
            best, best_score = delim, score
    return best


def normalize(headers: list[str], rows: list[list[str]]) -> tuple[list[str], list[list[str]]]:
    """모든 행의 길이를 맞춘다. 헤더보다 긴 행이 있으면 헤더를 늘린다."""
    width = max([len(headers), *(len(r) for r in rows)], default=0)
    headers = list(headers) + [f"열 {i + 1}" for i in range(len(headers), width)]
    rows = [list(r) + [""] * (width - len(r)) for r in rows]
    return headers, rows


def parse(raw: bytes) -> ParsedCsv:
    text, encoding = decode(raw)
    delimiter = detect_delimiter(text)
    records = list(csv.reader(io.StringIO(text, newline=""), delimiter=delimiter))
    # 완전히 빈 줄은 버린다 (파일 끝 개행 등)
    records = [r for r in records if any(cell != "" for cell in r)]
    if not records:
        return ParsedCsv([], [], delimiter, encoding)
    headers, rows = normalize(records[0], records[1:])
    return ParsedCsv(headers, rows, delimiter, encoding)


def to_csv_bytes(headers: list[str], rows: list[list[str]], delimiter: str = ",") -> bytes:
    """엑셀에서 한글이 깨지지 않도록 UTF-8 BOM 을 붙여서 내보낸다."""
    buf = io.StringIO(newline="")
    writer = csv.writer(buf, delimiter=delimiter, lineterminator="\r\n")
    writer.writerow(headers)
    writer.writerows(rows)
    return buf.getvalue().encode("utf-8-sig")
