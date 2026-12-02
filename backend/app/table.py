"""표 데이터 공통 규칙."""

# 셀 강조 색 이름. 실제 색은 프론트엔드 CSS(.mark-<이름>)에서 정한다. '' 는 강조 없음.
MARK_COLORS = frozenset({"yellow", "green", "blue", "red", "purple"})


def normalize_marks(marks: list[list[str]] | None, n_rows: int, width: int) -> list[list[str]]:
    """강조 행렬을 rows 와 같은 모양(n_rows x width)으로 맞추고, 모르는 색은 지운다."""
    marks = marks or []
    out = []
    for r in range(n_rows):
        row = marks[r] if r < len(marks) else []
        out.append([(row[c] if c < len(row) and row[c] in MARK_COLORS else "") for c in range(width)])
    return out
