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
