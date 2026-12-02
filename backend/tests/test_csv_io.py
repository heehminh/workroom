from app import csv_io


def test_utf8_bom_and_quotes():
    raw = '\ufeff이름,메모\n홍길동,"쉼표, 그리고\n줄바꿈"\n'.encode("utf-8")
    p = csv_io.parse(raw)
    assert p.encoding == "utf-8"
    assert p.headers == ["이름", "메모"]
    assert p.rows == [["홍길동", "쉼표, 그리고\n줄바꿈"]]


def test_cp949_detection():
    p = csv_io.parse("이름,나이\n김철수,30\n".encode("cp949"))
    assert p.encoding == "cp949"
    assert p.rows == [["김철수", "30"]]


def test_delimiter_detection():
    assert csv_io.parse(b"a;b;c\n1;2;3\n").delimiter == ";"
    assert csv_io.parse(b"a\tb\n1\t2\n").delimiter == "\t"
    assert csv_io.parse(b"a,b\n1,2\n").delimiter == ","


def test_ragged_rows_are_padded():
    p = csv_io.parse(b"a,b\n1\n1,2,3\n")
    assert p.headers == ["a", "b", "\uc5f4 3"]
    assert p.rows == [["1", "", ""], ["1", "2", "3"]]


def test_roundtrip():
    headers, rows = ["a", "b"], [['x,"y"', "line1\nline2"]]
    p = csv_io.parse(csv_io.to_csv_bytes(headers, rows))
    assert (p.headers, p.rows) == (headers, rows)
