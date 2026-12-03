import type { DocDetail, DocFolder, DocSummary, DocVersionDetail, DocVersionSummary } from '../types'
import { request } from './client'

export type ExportFormat = 'docx' | 'hwpx'

/** 가져올 수 있는 파일 (서버 routers/docs.py 의 IMPORTERS 와 맞출 것) */
export const IMPORT_EXTENSIONS = ['.docx', '.hwpx', '.hwp']

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const docsApi = {
  list: () => request<DocSummary[]>('/api/docs'),
  get: (id: number) => request<DocDetail>(`/api/docs/${id}`),
  create: (name?: string, content = '', folderId: number | null = null) =>
    request<DocDetail>('/api/docs', json('POST', { name, content, folder_id: folderId })),
  saveDraft: (id: number, content: string) => request<DocSummary>(`/api/docs/${id}/draft`, json('PUT', { content })),
  /** Word(.docx)·한/글(.hwpx, .hwp) 파일로 새 문서 */
  importFile: (file: File, folderId: number | null = null) => {
    const form = new FormData()
    form.append('file', file)
    if (folderId !== null) form.append('folder_id', String(folderId))
    return request<DocDetail>('/api/docs/import', { method: 'POST', body: form })
  },
  exportUrl: (id: number, format: ExportFormat) => `/api/docs/${id}/export?format=${format}`,
  versionExportUrl: (vid: number, format: ExportFormat) => `/api/doc-versions/${vid}/export?format=${format}`,
  rename: (id: number, name: string) => request<DocSummary>(`/api/docs/${id}`, json('PATCH', { name })),
  remove: (id: number) => request<void>(`/api/docs/${id}`, { method: 'DELETE' }),
  /** 다른 폴더로 (null = 폴더 밖으로) */
  move: (id: number, folderId: number | null) =>
    request<DocSummary>(`/api/docs/${id}/folder`, json('PUT', { folder_id: folderId })),

  /** 목록 순서 전체 저장: 폴더 순서, (문서, 폴더) 순서 */
  saveLayout: (folders: number[], docs: { id: number; folder_id: number | null }[]) =>
    request<void>('/api/doc-layout', json('PUT', { folders, docs })),
  listFolders: () => request<DocFolder[]>('/api/doc-folders'),
  createFolder: (name: string) => request<DocFolder>('/api/doc-folders', json('POST', { name })),
  renameFolder: (id: number, name: string) => request<DocFolder>(`/api/doc-folders/${id}`, json('PATCH', { name })),
  removeFolder: (id: number) => request<void>(`/api/doc-folders/${id}`, { method: 'DELETE' }),

  listVersions: (id: number) => request<DocVersionSummary[]>(`/api/docs/${id}/versions`),
  saveVersion: (id: number, note: string) =>
    request<DocVersionSummary>(`/api/docs/${id}/versions`, json('POST', { note })),
  getVersion: (vid: number) => request<DocVersionDetail>(`/api/doc-versions/${vid}`),
  restoreVersion: (vid: number) => request<DocVersionSummary>(`/api/doc-versions/${vid}/restore`, { method: 'POST' }),
  deleteVersion: (vid: number) => request<void>(`/api/doc-versions/${vid}`, { method: 'DELETE' }),
}
