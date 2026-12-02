import type { BackupStatus } from '../types'
import { request } from './client'

export const backupApi = {
  status: () => request<BackupStatus>('/api/backup'),
  runNow: () => request<BackupStatus>('/api/backup', { method: 'POST' }),
}
