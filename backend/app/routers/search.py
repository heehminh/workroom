"""전체 검색 API (상단의 검색 / Ctrl+K)"""
import sqlite3

from fastapi import APIRouter, Depends, Query

from .. import search as search_mod
from ..deps import get_db
from ..schemas import SearchHit

router = APIRouter(prefix="/api/search", tags=["search"])


@router.get("", response_model=list[SearchHit])
def search(q: str = Query("", max_length=200), conn: sqlite3.Connection = Depends(get_db)):
    return search_mod.search(conn, q)
