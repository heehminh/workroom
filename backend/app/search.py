"""전체 검색: 표 편집 파일(이름·머리글·셀), 문서(이름·본문 글자), 보관함(이름·메모·태그).
(SQL 은 repo.py / docs_repo.py / vault_repo.py 에 있다. 휴지통에 있는 것은 찾지 않는다)"""
import re
import sqlite3

from . import docs_repo, repo, vault_repo

MIN_QUERY = 1
PER_KIND = 20          # 종류마다 결과 최대 개수
CELL_HITS_PER_FILE = 3  # 한 파일에서 보여 줄 셀 최대 개수
SNIPPET = 30           # 찾은 글자 앞뒤로 보여 줄 글자 수


def _col_letter(i: int) -> str:
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def _snippet(text: str, start: int, length: int) -> str:
    """찾은 곳 앞뒤만 잘라 한 줄로"""
    a = max(0, start - SNIPPET)
    b = min(len(text), start + length + SNIPPET)
    s = " ".join(text[a:b].split())
    return ("…" if a > 0 else "") + s + ("…" if b < len(text) else "")


def _find(text: str, needle: str) -> int:
    return text.casefold().find(needle)


def _search_files(conn, q: str, needle: str) -> list[dict]:
    out = []
    for f in repo.search_candidates(conn, q):
        if _find(f["name"], needle) >= 0:
            out.append({"kind": "file", "id": f["id"], "name": f["name"], "where": "name", "snippet": ""})
        for c, h in enumerate(f["headers"]):
            if isinstance(h, str) and (i := _find(h, needle)) >= 0:
                out.append({"kind": "file", "id": f["id"], "name": f["name"], "where": "header",
                            "snippet": _snippet(h, i, len(needle)), "col": c, "label": f"{_col_letter(c)}열 머리글"})
                break
        hits = 0
        for r, row in enumerate(f["rows"]):
            for c, cell in enumerate(row):
                if isinstance(cell, str) and cell and (i := _find(cell, needle)) >= 0:
                    out.append({"kind": "file", "id": f["id"], "name": f["name"], "where": "cell",
                                "snippet": _snippet(cell, i, len(needle)), "row": r, "col": c,
                                "label": f"{r + 1}행 {_col_letter(c)}열"})
                    hits += 1
                    if hits >= CELL_HITS_PER_FILE:
                        break
            if hits >= CELL_HITS_PER_FILE:
                break
        if len(out) >= PER_KIND:
            break
    return out[:PER_KIND]


# 블록이 끝나는 태그는 줄바꿈으로 (문단끼리 글자가 붙어 엉뚱하게 찾지 않게)
_BLOCK_END = re.compile(r"</(?:p|h[1-6]|li|td|th|tr|blockquote|pre)>|<br\s*/?>", re.I)


def doc_text(html: str) -> str:
    return docs_repo.plain_text(_BLOCK_END.sub("\n", html))


def _search_docs(conn, needle: str) -> list[dict]:
    out = []
    for d in docs_repo.search_sources(conn):
        if _find(d["name"], needle) >= 0:
            out.append({"kind": "doc", "id": d["id"], "name": d["name"], "where": "name", "snippet": ""})
        text = doc_text(d["content"])
        if (i := _find(text, needle)) >= 0:
            out.append({"kind": "doc", "id": d["id"], "name": d["name"], "where": "body",
                        "snippet": _snippet(text, i, len(needle))})
        if len(out) >= PER_KIND:
            break
    return out[:PER_KIND]


def _search_vault(conn, q: str, needle: str) -> list[dict]:
    out = []
    for item in vault_repo.list_items(conn, q)[:PER_KIND]:
        if _find(item["name"], needle) >= 0:
            where, snippet = "name", ""
        elif (i := _find(item["note"] or "", needle)) >= 0:
            where, snippet = "note", _snippet(item["note"], i, len(needle))
        else:
            where, snippet = "tag", " ".join(f"#{t}" for t in item.get("tags", []) if _find(t, needle) >= 0)
        out.append({"kind": "vault", "id": item["id"], "name": item["name"], "where": where, "snippet": snippet})
    return out


def search(conn: sqlite3.Connection, q: str) -> list[dict]:
    q = q.strip()
    if len(q) < MIN_QUERY:
        return []
    needle = q.casefold()
    return _search_files(conn, q, needle) + _search_docs(conn, needle) + _search_vault(conn, q, needle)
