import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture
def client(tmp_path):
    # backup_dir=None: 테스트가 실제 백업 폴더(OneDrive)에 쓰지 않게
    app = create_app(
        db_path=tmp_path / "test.db", frontend_dist=tmp_path / "no-dist", files_dir=tmp_path / "files", backup_dir=None
    )
    with TestClient(app) as c:
        yield c


@pytest.fixture
def upload(client):
    def _upload(content: bytes, name: str = "sample.csv"):
        res = client.post("/api/files", files={"file": (name, content, "text/csv")})
        assert res.status_code == 201, res.text
        return res.json()
    return _upload
