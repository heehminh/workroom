"""API 요청/응답 모델."""
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from .table import normalize_marks


class TableData(BaseModel):
    headers: list[str]
    rows: list[list[str]]
    # 셀 강조 색. rows 와 같은 모양, '' = 강조 없음 (생략하면 전부 없음)
    marks: list[list[str]] = Field(default_factory=list)

    @model_validator(mode="after")
    def _normalize(self):
        # 모든 행 길이를 헤더 길이에 맞춘다 (모자라면 빈칸, 넘치면 자름)
        width = len(self.headers)
        self.rows = [(r + [""] * width)[:width] for r in self.rows]
        self.marks = normalize_marks(self.marks, len(self.rows), width)
        return self


class DiffSummary(BaseModel):
    cells_changed: int
    headers_changed: int
    rows_added: int
    rows_removed: int
    cols_added: int
    cols_removed: int
    marks_changed: int = 0  # 이 필드가 생기기 전에 저장된 버전은 0


class FileSummary(BaseModel):
    id: int
    name: str
    row_count: int
    col_count: int
    dirty: bool
    version_count: int
    created_at: str
    updated_at: str


class FileDetail(FileSummary, TableData):
    delimiter: str
    encoding: str
    latest_version_id: int | None


class VersionSummary(BaseModel):
    id: int
    file_id: int
    version_no: int
    kind: Literal["upload", "save", "restore"]
    note: str
    row_count: int
    col_count: int
    summary: DiffSummary
    created_at: str


class VersionDetail(VersionSummary, TableData):
    pass


class SaveVersionRequest(BaseModel):
    note: str = Field(default="", max_length=500)


class RenameRequest(BaseModel):
    name: str = Field(min_length=1, max_length=255)
