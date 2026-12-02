"""환경 설정. 환경변수로 덮어쓸 수 있다."""
import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent

# SQLite DB 파일 경로 (기본: backend/data/csv_viewer.db)
DB_PATH = Path(os.environ.get("CSV_VIEWER_DB", BACKEND_DIR / "data" / "csv_viewer.db"))

# 빌드된 프론트엔드 경로. 존재하면 FastAPI가 정적 파일로 함께 서빙한다.
FRONTEND_DIST = Path(os.environ.get("CSV_VIEWER_FRONTEND", PROJECT_DIR / "frontend" / "dist"))

# CSV 업로드 최대 크기 (바이트)
MAX_UPLOAD_BYTES = int(os.environ.get("CSV_VIEWER_MAX_UPLOAD", 50 * 1024 * 1024))

# 파일 보관함: 파일 내용을 저장할 폴더 (기본: DB 옆의 files 폴더)
FILES_DIR = Path(os.environ.get("CSV_VIEWER_FILES", DB_PATH.parent / "files"))

# 휴지통 보관 기간 (일). 지난 항목은 서버가 켜져 있는 동안 1시간마다, 그리고 휴지통을 열 때 완전히 지운다.
TRASH_DAYS = int(os.environ.get("CSV_VIEWER_TRASH_DAYS", 30))

# 파일 보관함 업로드 최대 크기 (바이트)
MAX_VAULT_UPLOAD_BYTES = int(os.environ.get("CSV_VIEWER_MAX_FILE", 500 * 1024 * 1024))


def _default_backup_dir() -> Path:
    """OneDrive 가 있으면 그 안에 (PC 가 고장 나도 남도록), 없으면 문서 폴더에"""
    onedrive = os.environ.get("OneDrive")
    base = Path(onedrive) if onedrive and Path(onedrive).is_dir() else Path.home() / "Documents"
    return base / "CSV Viewer Backup"


# 자동 백업 폴더. off 로 두면 백업하지 않는다.
_backup_env = os.environ.get("CSV_VIEWER_BACKUP_DIR", "").strip()
BACKUP_DIR: Path | None = None if _backup_env.lower() == "off" else Path(_backup_env) if _backup_env else _default_backup_dir()

# DB 스냅샷을 최근 몇 개까지 남길지
BACKUP_KEEP = int(os.environ.get("CSV_VIEWER_BACKUP_KEEP", 14))

# 백업 간격 (시간). 서버가 켜져 있는 동안 1시간마다 확인해서 이보다 오래됐으면 백업한다.
BACKUP_INTERVAL_HOURS = float(os.environ.get("CSV_VIEWER_BACKUP_HOURS", 24))
