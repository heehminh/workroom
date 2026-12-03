import type { SearchHit } from '../types'
import { request } from './client'

export const searchApi = {
  search: (q: string, signal?: AbortSignal) =>
    request<SearchHit[]>(`/api/search?q=${encodeURIComponent(q)}`, { signal }),
}
