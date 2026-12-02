import type { TrashEntry } from '../types'
import { request } from './client'

export const trashApi = {
  list: () => request<TrashEntry[]>('/api/trash'),
  restore: (e: TrashEntry) => request<{ name: string }>(`/api/trash/${e.kind}/${e.id}/restore`, { method: 'POST' }),
  purge: (e: TrashEntry) => request<void>(`/api/trash/${e.kind}/${e.id}`, { method: 'DELETE' }),
  empty: () => request<void>('/api/trash', { method: 'DELETE' }),
}
