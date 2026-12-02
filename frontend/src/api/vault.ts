import type { VaultItem, VaultItemDetail, VaultStats, VaultTag, VaultUploadResult } from '../types'
import { ApiError, request } from './client'

interface UploadOptions {
  /** 지정하면 이 항목의 새 버전으로 올린다. 없으면 같은 이름의 항목에 쌓이거나 새 항목이 된다. */
  itemId?: number
  note?: string
  /** 새 항목이 만들어질 때 붙일 태그 */
  tags?: string[]
  /** 0 ~ 1 */
  onProgress?: (ratio: number) => void
}

/** fetch 는 업로드 진행률을 알려주지 않아서 XMLHttpRequest 를 쓴다. */
function upload(file: File, { itemId, note, tags, onProgress }: UploadOptions = {}): Promise<VaultUploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', itemId === undefined ? '/api/vault/items' : `/api/vault/items/${itemId}/versions`)
    xhr.responseType = 'json'
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response as VaultUploadResult)
      else {
        const detail = (xhr.response as { detail?: unknown } | null)?.detail
        reject(new ApiError(xhr.status, typeof detail === 'string' ? detail : `업로드 실패 (${xhr.status})`))
      }
    }
    xhr.onerror = () => reject(new ApiError(0, '서버에 연결할 수 없습니다.'))
    const form = new FormData()
    form.append('file', file)
    if (note) form.append('note', note)
    for (const tag of tags ?? []) form.append('tags', tag)
    xhr.send(form)
  })
}

export interface VaultItemPatch {
  name?: string
  note?: string
  /** 주면 태그를 통째로 바꾼다 */
  tags?: string[]
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const vaultApi = {
  stats: () => request<VaultStats>('/api/vault/stats'),
  list: (q = '', tag = '') =>
    request<VaultItem[]>(`/api/vault/items?${new URLSearchParams({ q, tag }).toString()}`),
  tags: () => request<VaultTag[]>('/api/vault/tags'),
  get: (id: number) => request<VaultItemDetail>(`/api/vault/items/${id}`),
  update: (id: number, patch: VaultItemPatch) =>
    request<VaultItem>(`/api/vault/items/${id}`, json('PATCH', patch)),
  remove: (id: number) => request<void>(`/api/vault/items/${id}`, { method: 'DELETE' }),
  removeVersion: (versionId: number) => request<void>(`/api/vault/versions/${versionId}`, { method: 'DELETE' }),
  upload,

  downloadUrl: (versionId: number) => `/api/vault/versions/${versionId}/download`,
  viewUrl: (versionId: number) => `/api/vault/versions/${versionId}/download?inline=true`,
}
