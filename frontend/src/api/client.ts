import type { FileDetail, FileSummary, SheetInfo, TableData, VersionDetail, VersionSummary } from '../types'

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  if (!res.ok) {
    let message = `요청 실패 (${res.status})`
    try {
      const body = await res.json()
      if (typeof body.detail === 'string') message = body.detail
    } catch {
      /* 본문이 JSON 이 아님 */
    }
    throw new ApiError(res.status, message)
  }
  return (res.status === 204 ? undefined : await res.json()) as T
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export type TableFormat = 'csv' | 'xlsx'
export const TABLE_FORMATS: { id: TableFormat; label: string }[] = [
  { id: 'csv', label: 'CSV (.csv)' },
  { id: 'xlsx', label: '엑셀 (.xlsx)' },
]
/** 표 편집에 올릴 수 있는 파일 */
export const TABLE_ACCEPT = '.csv,.tsv,.txt,.xlsx,.xlsm,text/csv'
export const isExcel = (name: string) => /\.xls[xm]$/i.test(name)

export const api = {
  listFiles: () => request<FileSummary[]>('/api/files'),
  getFile: (id: number) => request<FileDetail>(`/api/files/${id}`),
  /** sheet: 엑셀에서 가져올 시트 (안 주면 값이 있는 첫 시트) */
  uploadFile: (file: File, sheet?: string) => {
    const form = new FormData()
    form.append('file', file)
    if (sheet !== undefined) form.append('sheet', sheet)
    return request<FileDetail>('/api/files', { method: 'POST', body: form })
  },
  /** 엑셀 파일의 값이 있는 시트 목록 */
  listSheets: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request<SheetInfo[]>('/api/files/sheets', { method: 'POST', body: form })
  },
  saveDraft: (id: number, data: TableData) => request<FileSummary>(`/api/files/${id}/draft`, json('PUT', data)),
  renameFile: (id: number, name: string) => request<FileSummary>(`/api/files/${id}`, json('PATCH', { name })),
  deleteFile: (id: number) => request<void>(`/api/files/${id}`, { method: 'DELETE' }),

  listVersions: (fileId: number) => request<VersionSummary[]>(`/api/files/${fileId}/versions`),
  saveVersion: (fileId: number, note: string) =>
    request<VersionSummary>(`/api/files/${fileId}/versions`, json('POST', { note })),
  getVersion: (id: number) => request<VersionDetail>(`/api/versions/${id}`),
  restoreVersion: (id: number) => request<VersionSummary>(`/api/versions/${id}/restore`, { method: 'POST' }),
  deleteVersion: (id: number) => request<void>(`/api/versions/${id}`, { method: 'DELETE' }),

  fileExportUrl: (id: number, format: TableFormat = 'csv') => `/api/files/${id}/export?format=${format}`,
  versionExportUrl: (id: number, format: TableFormat = 'csv') => `/api/versions/${id}/export?format=${format}`,
}
