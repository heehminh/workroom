import type { BackupSelection, BackupSelectionResult, BackupStatus } from '../types'
import { request } from './client'

export const backupApi = {
  status: () => request<BackupStatus>('/api/backup'),
  runNow: () => request<BackupStatus>('/api/backup', { method: 'POST' }),
  /** 고른 것만 원래 이름으로 zip 하나에 (+ 복원용 전체 백업) */
  runSelected: (sel: BackupSelection) =>
    request<BackupSelectionResult>('/api/backup/selected', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sel),
    }),
}
