"""환경 설정. 환경변수로 덮어쓸 수 있다."""
import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent

# SQLite DB 파일 경로 (기본: backend/data/csv_viewer.db)
DB_PATH = Path(os.environ.get("CSV_VIEWER_DB", BACKEND_DIR / "data" / "csv_viewer.db"))

# 빌드된 프론트엔드 경로. 존재하면 FastAPI가 정적 파일로 함께 서빙한다.
FRONTEND_DIST = Path(os.environ.get("CSV_VIEWER_FRONTEND", PROJECT_DIR / "frontend" / "dist"))

# 업로드 최대 크기 (바이트)
MAX_UPLOAD_BYTES = int(os.environ.get("CSV_VIEWER_MAX_UPLOAD", 50 * 1024 * 1024))
