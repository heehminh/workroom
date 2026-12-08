// 백엔드 app/schemas.py 와 맞춰야 한다.

export interface TableData {
  headers: string[]
  rows: string[][]
  /** 셀 강조 색. rows 와 같은 모양, '' = 강조 없음 (lib/marks.ts) */
  marks: string[][]
}

export interface DiffSummary {
  cells_changed: number
  headers_changed: number
  rows_added: number
  rows_removed: number
  cols_added: number
  cols_removed: number
  marks_changed: number
}

export interface FileSummary {
  id: number
  name: string
  row_count: number
  col_count: number
  dirty: boolean
  version_count: number
  created_at: string
  updated_at: string
}

export interface FileDetail extends FileSummary, TableData {
  delimiter: string
  encoding: string
  latest_version_id: number | null
}

export type VersionKind = 'upload' | 'save' | 'restore'

export interface VersionSummary {
  id: number
  file_id: number
  version_no: number
  kind: VersionKind
  note: string
  row_count: number
  col_count: number
  summary: DiffSummary
  created_at: string
}

export interface VersionDetail extends VersionSummary, TableData {}

// ---------- 파일 보관함 (backend/app/schemas.py 의 Vault* 와 맞출 것) ----------

export interface VaultVersion {
  id: number
  item_id: number
  version_no: number
  original_name: string
  content_type: string
  size: number
  sha256: string
  /** 브라우저에서 바로 볼 수 있는 형식 (PDF, 이미지, 텍스트) */
  previewable: boolean
  created_at: string
  /** PDF 메모지 수 */
  note_count: number
}

export interface VaultItem {
  id: number
  name: string
  note: string
  tags: string[]
  version_count: number
  latest: VaultVersion | null
  created_at: string
  updated_at: string
}

export interface VaultItemDetail extends VaultItem {
  versions: VaultVersion[]
}

export interface VaultUploadResult {
  status: 'created' | 'new_version' | 'unchanged'
  item: VaultItem
  version: VaultVersion
  /** 올리긴 했지만 알려 줄 문제 (예: 끝이 잘린 PDF) */
  warning?: string | null
}

export interface VaultTag {
  tag: string
  count: number
}

export interface VaultStats {
  item_count: number
  version_count: number
  disk_bytes: number
}

// ---------- 휴지통 ----------

export interface TrashEntry {
  /** file: 표 편집 CSV / vault: 보관함 항목 / doc: 문서 */
  kind: 'file' | 'vault' | 'doc'
  id: number
  name: string
  detail: string
  deleted_at: string
  /** 이 시각이 지나면 자동으로 완전히 삭제 */
  purge_at: string
}

// ---------- 백업 ----------

export interface BackupStatus {
  enabled: boolean
  /** 백업 폴더 (꺼져 있으면 null) */
  dir: string | null
  keep: number
  interval_hours: number
  /** 남아 있는 DB 스냅샷 수 */
  count: number
  last: { name: string; size: number; created_at: string } | null
  running: boolean
  last_error: string | null
  /** 골라서 백업한 zip 중 가장 최근 것 */
  last_export?: { name: string; size: number; created_at: string } | null
}

export interface BackupSelection {
  tables: number[]
  docs: number[]
  vault: number[]
  /** 복원용 전체 백업(DB + 보관함 원본)도 함께 */
  snapshot: boolean
}

export interface BackupSelectionResult {
  export: {
    path: string
    name: string
    size: number
    tables: number
    docs: number
    vault: number
    /** 그 사이 지워져서 건너뛴 항목 */
    skipped: number
  } | null
  status: BackupStatus
}

// ---------- 문서 편집기 ----------

export interface DocSummary {
  id: number
  name: string
  /** 들어 있는 폴더 (null = 폴더 없음) */
  folder_id: number | null
  /** 목록 순서 (작을수록 위) */
  position: number
  /** 공백 제외 글자 수 */
  chars: number
  dirty: boolean
  version_count: number
  created_at: string
  updated_at: string
}

export interface DocDetail extends DocSummary {
  /** 본문 HTML */
  content: string
  latest_version_id: number | null
}

export type DocVersionKind = 'create' | 'import' | 'save' | 'restore'

export interface DocVersionSummary {
  id: number
  doc_id: number
  version_no: number
  kind: DocVersionKind
  note: string
  chars: number
  created_at: string
}

export interface DocVersionDetail extends DocVersionSummary {
  content: string
}

/** 전체 검색 결과 (backend/app/schemas.py SearchHit) */
export interface SearchHit {
  kind: 'file' | 'doc' | 'vault'
  id: number
  name: string
  where: 'name' | 'header' | 'cell' | 'body' | 'note' | 'tag'
  snippet: string
  label: string
  row: number | null
  col: number | null
}

/** 검색 결과를 눌렀을 때 그 화면에 보내는 "이것을 열어라" 요청. seq 가 바뀔 때마다 한 번 처리한다. */
export interface OpenRequest {
  kind: SearchHit['kind']
  id: number
  /** 표에서 셀·머리글로 찾았으면 표 검색칸에 넣을 검색어 */
  query: string
  seq: number
}

/** 엑셀 파일의 시트 (rows 는 머리글 뺀 행 수) */
export interface SheetInfo {
  name: string
  rows: number
  cols: number
}

// ---------- PDF 메모지 ----------

export type NoteColor = 'yellow' | 'green' | 'blue' | 'pink' | 'purple'

/** x, y: 메모지 왼쪽 위 모서리, PDF 좌표계(pt, 왼쪽 아래 원점, 페이지 회전 전) */
export interface PdfNote {
  id: number
  version_id: number
  page: number
  x: number
  y: number
  text: string
  color: NoteColor
  collapsed: boolean
  /** 모서리를 끌어 늘린 크기 (화면 px). null = 기본 크기 */
  width: number | null
  height: number | null
  created_at: string
  updated_at: string
}

/** 문서 폴더 (대분류) */
export interface DocFolder {
  id: number
  name: string
  position: number
  doc_count: number
  created_at: string
  updated_at: string
}
