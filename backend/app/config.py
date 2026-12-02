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

# 휴지통 보관 기간 (일). 지난 항목은 서버가 시작할 때와 휴지통을 열 때 완전히 지운다.
TRASH_DAYS = int(os.environ.get("CSV_VIEWER_TRASH_DAYS", 30))

# 파일 보관함 업로드 최대 크기 (바이트)
MAX_VAULT_UPLOAD_BYTES = int(os.environ.get("CSV_VIEWER_MAX_FILE", 500 * 1024 * 1024))
