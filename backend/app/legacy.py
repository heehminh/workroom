"""예전 이름(CSV 편집기, csv_viewer)으로 만든 데이터를 새 이름(내 작업실, workroom)으로 옮긴다.

서버가 시작될 때 DB 를 열기 전에 한 번 부른다. 새 이름의 것이 이미 있으면 아무것도 하지 않는다.
"""
import logging
from pathlib import Path

log = logging.getLogger("workroom.legacy")

NEW_DB_NAME = "workroom.db"
OLD_DB_NAME = "csv_viewer.db"
NEW_BACKUP_DIR_NAME = "내 작업실 백업"
OLD_BACKUP_DIR_NAME = "CSV Viewer Backup"
NEW_ZIP_PREFIX = "workroom-"
OLD_ZIP_PREFIX = "csv_viewer-"


def migrate_db_file(db_path: Path) -> bool:
    """data/csv_viewer.db (+ -wal, -shm) → data/workroom.db. 옮겼으면 True."""
    old = db_path.with_name(OLD_DB_NAME)
    if db_path.name != NEW_DB_NAME or db_path.exists() or not old.exists():
        return False
    for suffix in ("-wal", "-shm"):  # 본 파일보다 먼저 (중간에 실패해도 짝이 안 어긋나게)
        side = old.with_name(old.name + suffix)
        if side.exists():
            side.rename(db_path.with_name(db_path.name + suffix))
    old.rename(db_path)
    log.info("DB 파일 이름을 바꿨습니다: %s → %s", old.name, db_path.name)
    return True


def migrate_backup_dir(backup_dir: Path | None) -> bool:
    """'CSV Viewer Backup' 폴더 → '내 작업실 백업', 안의 csv_viewer-*.zip → workroom-*.zip. 옮겼으면 True."""
    if backup_dir is None or backup_dir.name != NEW_BACKUP_DIR_NAME:
        return False
    old = backup_dir.with_name(OLD_BACKUP_DIR_NAME)
    moved = False
    if not backup_dir.exists() and old.is_dir():
        old.rename(backup_dir)
        log.info("백업 폴더 이름을 바꿨습니다: %s → %s", old, backup_dir)
        moved = True
    if backup_dir.is_dir():
        for z in backup_dir.glob(f"{OLD_ZIP_PREFIX}*.zip"):
            target = z.with_name(NEW_ZIP_PREFIX + z.name[len(OLD_ZIP_PREFIX):])
            if not target.exists():
                z.rename(target)
                moved = True
    return moved


def migrate_legacy_names(db_path: Path, backup_dir: Path | None) -> None:
    migrate_db_file(db_path)
    try:
        migrate_backup_dir(backup_dir)
    except OSError as e:  # OneDrive 가 파일을 잡고 있는 등. 백업은 새 폴더에 새로 쌓이므로 서버는 그대로 켠다
        log.warning("예전 백업 폴더를 옮기지 못했습니다: %s", e)
