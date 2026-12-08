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


class SheetInfo(BaseModel):
    name: str
    rows: int
    cols: int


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


# ---------- 파일 보관함 ----------

class VaultVersion(BaseModel):
    id: int
    item_id: int
    version_no: int
    original_name: str
    content_type: str
    size: int
    sha256: str
    previewable: bool  # 브라우저에서 바로 볼 수 있는 형식인지 (PDF, 이미지, 텍스트)
    created_at: str
    note_count: int = 0  # PDF 메모지 수


class VaultItem(BaseModel):
    id: int
    name: str
    note: str
    tags: list[str] = []
    version_count: int
    latest: VaultVersion | None
    created_at: str
    updated_at: str


class VaultItemDetail(VaultItem):
    versions: list[VaultVersion]


class VaultUploadResult(BaseModel):
    # created: 새 항목 / new_version: 같은 이름의 기존 항목에 버전 추가 / unchanged: 최신 버전과 내용이 같아 건너뜀
    status: Literal["created", "new_version", "unchanged"]
    item: VaultItem
    version: VaultVersion
    # 올리긴 했지만 알려 줄 문제 (예: 끝이 잘린 PDF)
    warning: str | None = None


class VaultItemUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    note: str | None = Field(default=None, max_length=2000)
    tags: list[str] | None = None  # 주면 태그를 통째로 바꾼다


class VaultTag(BaseModel):
    tag: str
    count: int


class VaultStats(BaseModel):
    item_count: int
    version_count: int
    disk_bytes: int


# ---------- 전체 검색 ----------

class SearchHit(BaseModel):
    kind: Literal["file", "doc", "vault"]
    id: int
    name: str
    where: Literal["name", "header", "cell", "body", "note", "tag"]  # 어디서 찾았나
    snippet: str  # 찾은 곳 앞뒤 글자 (이름에서 찾았으면 빈 문자열)
    label: str = ""  # 예: "3행 B열"
    row: int | None = None
    col: int | None = None


# ---------- 휴지통 ----------

class TrashEntry(BaseModel):
    kind: Literal["file", "vault", "doc"]  # file: 표 편집 CSV / vault: 보관함 항목 / doc: 문서
    id: int
    name: str
    detail: str  # 예: "120행 · 5열 · 버전 3개", "1.2MB · 버전 2개"
    deleted_at: str
    purge_at: str  # 이 시각이 지나면 자동으로 완전히 삭제


class TrashRestoreResult(BaseModel):
    name: str  # 복원된 이름 (같은 이름이 있으면 바뀔 수 있음)


# ---------- 백업 ----------

class BackupSnapshot(BaseModel):
    name: str
    size: int
    created_at: str


class BackupStatus(BaseModel):
    enabled: bool
    dir: str | None
    keep: int
    interval_hours: float
    count: int  # 남아 있는 DB 스냅샷 수
    last: BackupSnapshot | None
    running: bool
    last_error: str | None
    last_export: BackupSnapshot | None = None  # 골라서 백업한 zip 중 가장 최근 것


class BackupSelection(BaseModel):
    """골라서 백업: 고른 표·문서·보관함 항목 id. snapshot = 복원용 전체 백업(DB + 보관함 원본)도 함께"""
    tables: list[int] = Field(default_factory=list, max_length=10_000)
    docs: list[int] = Field(default_factory=list, max_length=10_000)
    vault: list[int] = Field(default_factory=list, max_length=10_000)
    snapshot: bool = True


class BackupExport(BaseModel):
    path: str
    name: str
    size: int
    tables: int
    docs: int
    vault: int
    skipped: int  # 그 사이 지워져서 건너뛴 항목


class BackupSelectionResult(BaseModel):
    export: BackupExport | None  # 아무것도 고르지 않았으면 None
    status: BackupStatus


# ---------- 문서 편집기 ----------

# 본문 HTML 최대 길이 (그림을 넣으면 base64 로 들어가 커진다)
MAX_DOC_CHARS = 30_000_000


class DocSummary(BaseModel):
    id: int
    name: str
    folder_id: int | None = None
    position: int = 0  # 목록 순서 (작을수록 위)
    chars: int  # 공백 제외 글자 수
    dirty: bool
    version_count: int
    created_at: str
    updated_at: str


class DocDetail(DocSummary):
    content: str  # HTML
    latest_version_id: int | None


class DocCreate(BaseModel):
    name: str = Field(default="제목 없는 문서", min_length=1, max_length=255)
    content: str = Field(default="", max_length=MAX_DOC_CHARS)
    folder_id: int | None = None


class DocMove(BaseModel):
    folder_id: int | None  # None = 폴더 없음


class DocFolder(BaseModel):
    id: int
    name: str
    position: int
    doc_count: int
    created_at: str
    updated_at: str


class DocLayoutItem(BaseModel):
    id: int
    folder_id: int | None


class DocLayout(BaseModel):
    """문서 목록 순서 전체: 폴더 순서와 (문서, 폴더) 순서"""
    folders: list[int] = Field(max_length=1000)
    docs: list[DocLayoutItem] = Field(max_length=100_000)


class DocFolderCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class DocDraft(BaseModel):
    content: str = Field(max_length=MAX_DOC_CHARS)


class DocVersionSummary(BaseModel):
    id: int
    doc_id: int
    version_no: int
    kind: Literal["create", "import", "save", "restore"]
    note: str
    chars: int
    created_at: str


class DocVersionDetail(DocVersionSummary):
    content: str


# ---------- PDF 메모지 ----------

NoteColor = Literal["yellow", "green", "blue", "pink", "purple"]
_COORD = 100_000  # PDF 좌표 (pt) 범위 제한


# PDF 메모지 크기 범위 (화면 px)
NOTE_MIN_WIDTH, NOTE_MAX_WIDTH = 140, 800
NOTE_MIN_HEIGHT, NOTE_MAX_HEIGHT = 60, 1200


class PdfNote(BaseModel):
    id: int
    version_id: int
    page: int
    x: float
    y: float
    text: str
    color: NoteColor
    collapsed: bool
    # 늘려 놓은 크기 (화면 px). None = 기본 크기
    width: float | None = None
    height: float | None = None
    created_at: str
    updated_at: str


class PdfNoteCreate(BaseModel):
    page: int = Field(ge=1, le=100_000)
    x: float = Field(ge=-_COORD, le=_COORD)
    y: float = Field(ge=-_COORD, le=_COORD)
    text: str = Field(default="", max_length=5000)
    color: NoteColor = "yellow"


class PdfNoteUpdate(BaseModel):
    page: int | None = Field(default=None, ge=1, le=100_000)
    x: float | None = Field(default=None, ge=-_COORD, le=_COORD)
    y: float | None = Field(default=None, ge=-_COORD, le=_COORD)
    text: str | None = Field(default=None, max_length=5000)
    color: NoteColor | None = None
    collapsed: bool | None = None
    width: float | None = Field(default=None, ge=NOTE_MIN_WIDTH, le=NOTE_MAX_WIDTH)
    height: float | None = Field(default=None, ge=NOTE_MIN_HEIGHT, le=NOTE_MAX_HEIGHT)
