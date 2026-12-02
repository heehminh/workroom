import type { DocDetail, DocSummary, DocVersionDetail, DocVersionSummary } from '../types'
import { request } from './client'

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const docsApi = {
  list: () => request<DocSummary[]>('/api/docs'),
  get: (id: number) => request<DocDetail>(`/api/docs/${id}`),
  create: (name?: string, content = '') => request<DocDetail>('/api/docs', json('POST', { name, content })),
  saveDraft: (id: number, content: string) => request<DocSummary>(`/api/docs/${id}/draft`, json('PUT', { content })),
  importDocx: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request<DocDetail>('/api/docs/import', { method: 'POST', body: form })
  },
  exportUrl: (id: number) => `/api/docs/${id}/export`,
  versionExportUrl: (vid: number) => `/api/doc-versions/${vid}/export`,
  rename: (id: number, name: string) => request<DocSummary>(`/api/docs/${id}`, json('PATCH', { name })),
  remove: (id: number) => request<void>(`/api/docs/${id}`, { method: 'DELETE' }),

  listVersions: (id: number) => request<DocVersionSummary[]>(`/api/docs/${id}/versions`),
  saveVersion: (id: number, note: string) =>
    request<DocVersionSummary>(`/api/docs/${id}/versions`, json('POST', { note })),
  getVersion: (vid: number) => request<DocVersionDetail>(`/api/doc-versions/${vid}`),
  restoreVersion: (vid: number) => request<DocVersionSummary>(`/api/doc-versions/${vid}/restore`, { method: 'POST' }),
  deleteVersion: (vid: number) => request<void>(`/api/doc-versions/${vid}`, { method: 'DELETE' }),
}
