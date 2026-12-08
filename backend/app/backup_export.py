"""골라서 백업: 고른 표·문서·보관함 파일을 '바로 열어 볼 수 있는' 이름으로 zip 하나에 담는다.

자동 백업(DB 스냅샷 + 해시 이름의 보관함 파일)은 복원용이라 폴더를 열어 봐도 무엇이 들었는지 알기 어렵다.
이 zip 은 사람이 보는 용도다:

    선택 백업/백업-20261208-093000.zip
        표/매출.csv
        문서/회의록.docx            (폴더가 있으면 문서/폴더 이름/회의록.docx)
        보관함/계약서.pdf           (최신 버전)
"""
import re
import sqlite3
import zipfile
from pathlib import Path, PurePath

from . import csv_io, docs_repo, docx_io, repo, vault_repo
from .backup import unique_name

EXPORT_DIR = "선택 백업"
PREFIX = "백업-"
# 이미 압축된 형식은 다시 압축하지 않는다 (시간만 걸림)
_STORED = {".pdf", ".zip", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".mp4", ".mp3", ".xlsx", ".docx", ".pptx", ".hwpx", ".7z"}
_TABLE_SUFFIXES = {".csv", ".tsv", ".txt", ".xlsx", ".xlsm"}
_BAD_CHARS = re.compile(r'[\\/:*?"<>|\x00-\x1f]')


def _safe(name: str, fallback: str) -> str:
    """윈도우에서 쓸 수 없는 글자를 바꾼다"""
    s = _BAD_CHARS.sub("_", name).strip().rstrip(".")
    return s[:150] or fallback


class _Names:
    """zip 안에서 같은 이름이 겹치면 '이름 (2).확장자' 로"""

    def __init__(self) -> None:
        self.used: set[str] = set()

    def take(self, path: str) -> str:
        p = PurePath(path)
        stem, suffix, n = p.stem, p.suffix, 1
        candidate = path
        while candidate.lower() in self.used:
            n += 1
            candidate = str(p.with_name(f"{stem} ({n}){suffix}")).replace("\\", "/")
        self.used.add(candidate.lower())
        return candidate


def export_selected(
    conn: sqlite3.Connection, files_dir: Path, target: Path,
    tables: list[int], docs: list[int], vault: list[int], keep: int,
) -> dict:
    """고른 것을 target/선택 백업/백업-날짜.zip 으로. 없어진(지워진) 항목은 건너뛴다."""
    out_dir = target / EXPORT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    name = unique_name(out_dir, PREFIX, ".zip")
    final = out_dir / name
    partial = out_dir / (name + ".partial")
    names = _Names()
    counts = {"tables": 0, "docs": 0, "vault": 0}
    skipped = 0
    folders = {f["id"]: f["name"] for f in docs_repo.list_folders(conn)}

    try:
        with zipfile.ZipFile(partial, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for file_id in dict.fromkeys(tables):
                f = repo.get_file(conn, file_id)
                if f is None:
                    skipped += 1
                    continue
                p = PurePath(_safe(f["name"], f"표 {file_id}"))
                base = p.stem if p.suffix.lower() in _TABLE_SUFFIXES else p.name
                data = csv_io.to_csv_bytes(f["headers"], f["rows"], f.get("delimiter") or ",")
                zf.writestr(names.take(f"표/{base}.csv"), data)
                counts["tables"] += 1

            for doc_id in dict.fromkeys(docs):
                d = docs_repo.get_doc(conn, doc_id)
                if d is None:
                    skipped += 1
                    continue
                doc_name = _safe(d["name"], f"문서 {doc_id}")
                folder = folders.get(d.get("folder_id"))
                path = f"문서/{_safe(folder, '폴더')}/{doc_name}.docx" if folder else f"문서/{doc_name}.docx"
                zf.writestr(names.take(path), docx_io.html_to_docx(d["content"], d["name"]), zipfile.ZIP_STORED)
                counts["docs"] += 1

            for item_id in dict.fromkeys(vault):
                item = vault_repo.get_item(conn, item_id)
                latest = item and item.get("latest")
                blob = files_dir / latest["sha256"][:2] / latest["sha256"] if latest else None
                if not blob or not blob.is_file():
                    skipped += 1
                    continue
                item_name = _safe(item["name"], f"파일 {item_id}")
                method = zipfile.ZIP_STORED if PurePath(item_name).suffix.lower() in _STORED else zipfile.ZIP_DEFLATED
                zf.write(blob, names.take(f"보관함/{item_name}"), compress_type=method)
                counts["vault"] += 1
        partial.replace(final)
    except BaseException:
        partial.unlink(missing_ok=True)
        raise

    # 오래된 것 정리 (자동 백업과 같은 개수만 남김)
    for old in sorted(out_dir.glob(f"{PREFIX}*.zip"), key=lambda p: p.name, reverse=True)[max(1, keep):]:
        old.unlink(missing_ok=True)
    return {"path": str(final), "name": name, "size": final.stat().st_size, **counts, "skipped": skipped}
