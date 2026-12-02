"""FastAPI 의존성: 요청마다 SQLite 연결을 연다."""
import sqlite3
from collections.abc import Iterator

from fastapi import Request

from .db import connect


def get_db(request: Request) -> Iterator[sqlite3.Connection]:
    conn = connect(request.app.state.db_path)
    try:
        yield conn
    finally:
        conn.close()
