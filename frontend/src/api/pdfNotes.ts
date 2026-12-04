import type { NoteColor, PdfNote } from '../types'
import { request } from './client'

export type PdfNotePatch = Partial<Pick<PdfNote, 'page' | 'x' | 'y' | 'text' | 'color' | 'collapsed' | 'width' | 'height'>>

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const pdfNotesApi = {
  list: (versionId: number) => request<PdfNote[]>(`/api/vault/versions/${versionId}/notes`),
  create: (versionId: number, note: { page: number; x: number; y: number; text?: string; color?: NoteColor }) =>
    request<PdfNote>(`/api/vault/versions/${versionId}/notes`, json('POST', note)),
  update: (id: number, patch: PdfNotePatch) => request<PdfNote>(`/api/vault/notes/${id}`, json('PATCH', patch)),
  remove: (id: number) => request<void>(`/api/vault/notes/${id}`, { method: 'DELETE' }),
  /** 같은 항목의 다른 버전 메모를 복사해 온다 → 이 버전의 메모 전체 */
  copyFrom: (versionId: number, sourceVersionId: number) =>
    request<PdfNote[]>(`/api/vault/versions/${versionId}/notes/copy?source=${sourceVersionId}`, { method: 'POST' }),
  annotatedUrl: (versionId: number) => `/api/vault/versions/${versionId}/annotated`,
}
