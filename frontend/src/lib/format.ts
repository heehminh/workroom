import type { DiffSummary, VersionKind } from '../types'

const dateTime = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})
const relative = new Intl.RelativeTimeFormat('ko', { numeric: 'auto' })

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso))
}

export function formatRelative(iso: string): string {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000
  const abs = Math.abs(seconds)
  if (abs < 60) return '방금'
  if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute')
  if (abs < 86400) return relative.format(Math.round(seconds / 3600), 'hour')
  if (abs < 86400 * 7) return relative.format(Math.round(seconds / 86400), 'day')
  return formatDateTime(iso)
}

export const KIND_LABEL: Record<VersionKind, string> = {
  upload: '업로드',
  save: '저장',
  restore: '복원',
}

/** 변경 요약을 짧은 문구 목록으로. 변경이 없으면 빈 배열. */
export function summaryChips(s: DiffSummary): string[] {
  const chips: string[] = []
  if (s.cells_changed) chips.push(`셀 ${s.cells_changed}개 수정`)
  if (s.headers_changed) chips.push(`헤더 ${s.headers_changed}개 수정`)
  if (s.rows_added) chips.push(`행 +${s.rows_added}`)
  if (s.rows_removed) chips.push(`행 −${s.rows_removed}`)
  if (s.cols_added) chips.push(`열 +${s.cols_added}`)
  if (s.cols_removed) chips.push(`열 −${s.cols_removed}`)
  if (s.marks_changed) chips.push(`강조 ${s.marks_changed}개 변경`)
  return chips
}
