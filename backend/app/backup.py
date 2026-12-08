"""자동 백업: DB 스냅샷(zip)과 보관함 파일을 다른 폴더(기본: OneDrive)에 복사한다.

백업 폴더 구조:
    workroom-20261202-093000.zip     DB 스냅샷 (최근 keep 개만 남김)
    files/ab/abcdef...               보관함 파일 내용 (data/files 와 같은 구조)
    복원 방법.txt

- 보관함 파일은 이름이 내용 해시라서 한 번 저장되면 바뀌지 않는다. 그래서 백업 폴더에 없는 것만 복사한다
  (매일 전체를 복사하지 않음). 원본에서 지운 파일도 백업 폴더에는 남겨 둔다 — 예전 DB 스냅샷이 쓸 수 있으므로.
- zip 은 임시 이름으로 다 쓴 뒤 이름을 바꾼다 (OneDrive 가 쓰다 만 파일을 올리지 않게).
"""
import asyncio
import logging
import shutil
import sqlite3
import tempfile
import threading
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

log = logging.getLogger("workroom.backup")

PREFIX = "workroom-"
DB_NAME_IN_ZIP = "workroom.db"

RESTORE_HELP = """내 작업실 백업 복원 방법
========================

1. 서버를 끈다 (자동 실행 중이면 stop.cmd, 아니면 start.cmd 창을 닫기).
2. 되돌릴 날짜의 workroom-YYYYMMDD-HHMMSS.zip 을 연다.
   안의 workroom.db 를 프로젝트의 backend\\data\\workroom.db 에 덮어쓴다.
   (이름을 바꾸기 전에 만든 zip 에는 csv_viewer.db 가 들어 있다. 꺼내서 workroom.db 로 이름을 바꿔 덮어쓰면 된다)
   backend\\data 에 workroom.db-wal, workroom.db-shm 파일이 있으면 지운다.
3. 이 폴더의 files 폴더를 backend\\data\\files 에 복사한다 (같은 이름은 덮어써도, 건너뛰어도 된다).
4. 서버를 다시 켠다.
"""


def unique_name(folder: Path, prefix: str, suffix: str) -> str:
    """prefix-날짜-시각.suffix. 같은 초에 두 번 만들면 덮어쓰지 않게 _2, _3 을 붙인다"""
    stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
    name, n = f"{prefix}{stamp}{suffix}", 1
    while (folder / name).exists():
        n += 1
        name = f"{prefix}{stamp}_{n}{suffix}"  # _ 는 . 보다 뒤라 이름순 정렬에서도 나중 것
    return name


def _iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class BackupService:
    def __init__(self, db_path: Path, files_dir: Path, backup_dir: Path | None, keep: int, interval_hours: float):
        self.db_path = db_path
        self.files_dir = files_dir
        self.backup_dir = backup_dir
        self.keep = max(1, keep)
        self.interval = timedelta(hours=interval_hours)
        self.last_error: str | None = None
        self._lock = threading.Lock()

    @property
    def enabled(self) -> bool:
        return self.backup_dir is not None

    # ---------- 조회 ----------

    def snapshots(self) -> list[Path]:
        """DB 스냅샷 zip (최신 것부터)"""
        if not self.backup_dir or not self.backup_dir.is_dir():
            return []
        return sorted(self.backup_dir.glob(f"{PREFIX}*.zip"), key=lambda p: p.name, reverse=True)

    def status(self) -> dict:
        snaps = self.snapshots()
        last = snaps[0] if snaps else None
        return {
            "enabled": self.enabled,
            "dir": str(self.backup_dir) if self.backup_dir else None,
            "keep": self.keep,
            "interval_hours": self.interval.total_seconds() / 3600,
            "count": len(snaps),
            "last": {"name": last.name, "size": last.stat().st_size, "created_at": _iso(last.stat().st_mtime)}
            if last else None,
            "running": self._lock.locked(),
            "last_error": self.last_error,
            "last_export": self._last_export(),
        }

    def _last_export(self) -> dict | None:
        """골라서 백업한 zip 중 가장 최근 것 (backup_export 가 만든다)"""
        from .backup_export import EXPORT_DIR, PREFIX as EXPORT_PREFIX

        if not self.backup_dir:
            return None
        found = sorted((self.backup_dir / EXPORT_DIR).glob(f"{EXPORT_PREFIX}*.zip"), key=lambda p: p.name, reverse=True)
        if not found:
            return None
        st = found[0].stat()
        return {"name": found[0].name, "size": st.st_size, "created_at": _iso(st.st_mtime)}

    def is_due(self, now: datetime | None = None) -> bool:
        snaps = self.snapshots()
        if not snaps:
            return True
        last = datetime.fromtimestamp(snaps[0].stat().st_mtime, timezone.utc)
        return (now or datetime.now(timezone.utc)) - last >= self.interval

    # ---------- 백업 ----------

    def run(self) -> Path:
        """지금 백업한다. 만든 zip 경로를 돌려준다. 동시에 두 번 돌지 않는다."""
        if not self.backup_dir:
            raise RuntimeError("백업이 꺼져 있습니다 (WORKROOM_BACKUP_DIR=off).")
        with self._lock:
            try:
                path = self._run(self.backup_dir)
                self.last_error = None
                return path
            except Exception as e:
                self.last_error = f"{type(e).__name__}: {e}"
                log.exception("백업 실패")
                raise

    def run_if_due(self) -> Path | None:
        if not self.enabled or not self.is_due():
            return None
        return self.run()

    def _run(self, target: Path) -> Path:
        target.mkdir(parents=True, exist_ok=True)
        name = unique_name(target, PREFIX, ".zip")
        final = target / name
        partial = target / (name + ".partial")

        # 1) DB 스냅샷: 서버가 쓰는 중이어도 일관된 사본을 만드는 SQLite 백업 API 사용
        with tempfile.TemporaryDirectory() as tmp:
            snap = Path(tmp) / DB_NAME_IN_ZIP
            src = sqlite3.connect(self.db_path)
            dst = sqlite3.connect(snap)
            try:
                src.backup(dst)
            finally:
                dst.close()
                src.close()
            with zipfile.ZipFile(partial, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                zf.write(snap, DB_NAME_IN_ZIP)
        partial.replace(final)

        # 2) 보관함 파일: 백업에 없는 것만 복사
        copied = 0
        if self.files_dir.is_dir():
            for src_file in self.files_dir.rglob("*"):
                rel = src_file.relative_to(self.files_dir)
                if not src_file.is_file() or rel.parts[0] == "tmp":
                    continue
                dest = target / "files" / rel
                if dest.exists() and dest.stat().st_size == src_file.stat().st_size:
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                tmp_dest = dest.with_name(dest.name + ".partial")
                shutil.copyfile(src_file, tmp_dest)
                tmp_dest.replace(dest)
                copied += 1

        # 3) 오래된 스냅샷 정리, 복원 안내
        for old in self.snapshots()[self.keep:]:
            old.unlink(missing_ok=True)
        for stale in target.glob(f"{PREFIX}*.zip.partial"):
            stale.unlink(missing_ok=True)
        (target / "복원 방법.txt").write_text(RESTORE_HELP, encoding="utf-8-sig")

        log.info("백업 완료: %s (보관함 파일 %d개 새로 복사)", final, copied)
        return final

    # ---------- 주기 실행 ----------

    async def loop(self, on_tick=None, check_every: float = 3600) -> None:
        """서버가 켜져 있는 동안 check_every 초마다 확인해서, 마지막 백업이 interval 보다 오래됐으면 백업한다."""
        while True:
            if on_tick:
                try:
                    await asyncio.to_thread(on_tick)
                except Exception:
                    log.exception("주기 작업 실패")
            try:
                await asyncio.to_thread(self.run_if_due)
            except Exception:
                pass  # run() 이 last_error 에 기록함. 다음 주기에 다시 시도
            await asyncio.sleep(check_every)
