"""두 표 사이의 변경 요약 계산. 행/열은 위치(인덱스) 기준으로 비교한다."""
from typing import TypedDict


class DiffSummary(TypedDict):
    cells_changed: int
    headers_changed: int
    rows_added: int
    rows_removed: int
    cols_added: int
    cols_removed: int


def summarize(
    old_headers: list[str], old_rows: list[list[str]],
    new_headers: list[str], new_rows: list[list[str]],
) -> DiffSummary:
    common_cols = min(len(old_headers), len(new_headers))
    common_rows = min(len(old_rows), len(new_rows))
    cells_changed = sum(
        1
        for r in range(common_rows)
        for c in range(common_cols)
        if old_rows[r][c] != new_rows[r][c]
    )
    return DiffSummary(
        cells_changed=cells_changed,
        headers_changed=sum(1 for c in range(common_cols) if old_headers[c] != new_headers[c]),
        rows_added=max(0, len(new_rows) - len(old_rows)),
        rows_removed=max(0, len(old_rows) - len(new_rows)),
        cols_added=max(0, len(new_headers) - len(old_headers)),
        cols_removed=max(0, len(old_headers) - len(new_headers)),
    )


EMPTY_SUMMARY = DiffSummary(
    cells_changed=0, headers_changed=0, rows_added=0, rows_removed=0, cols_added=0, cols_removed=0
)
