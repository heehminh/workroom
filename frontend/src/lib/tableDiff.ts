// 두 표의 셀 단위 변경 목록. 행·열은 위치(번호) 기준으로 비교한다 (백엔드 app/diff.py 의 요약과 같은 기준).
import type { TableData } from '../types'

export type Change =
  | { kind: 'header'; col: number; before: string; after: string }
  | { kind: 'cell'; row: number; col: number; before: string; after: string }
  | { kind: 'mark'; row: number; col: number; before: string; after: string }
  | { kind: 'rowAdded'; row: number; values: string[] }
  | { kind: 'rowRemoved'; row: number; values: string[] }
  | { kind: 'colAdded'; col: number; header: string }
  | { kind: 'colRemoved'; col: number; header: string }

export type ChangeGroup = 'value' | 'mark' | 'structure'

export function groupOf(c: Change): ChangeGroup {
  if (c.kind === 'cell' || c.kind === 'header') return 'value'
  if (c.kind === 'mark') return 'mark'
  return 'structure'
}

export function diffTables(before: TableData, after: TableData): Change[] {
  const changes: Change[] = []
  const commonCols = Math.min(before.headers.length, after.headers.length)
  const commonRows = Math.min(before.rows.length, after.rows.length)

  for (let c = 0; c < commonCols; c++) {
    if (before.headers[c] !== after.headers[c])
      changes.push({ kind: 'header', col: c, before: before.headers[c], after: after.headers[c] })
  }
  for (let c = commonCols; c < after.headers.length; c++) changes.push({ kind: 'colAdded', col: c, header: after.headers[c] })
  for (let c = commonCols; c < before.headers.length; c++)
    changes.push({ kind: 'colRemoved', col: c, header: before.headers[c] })

  for (let r = 0; r < commonRows; r++) {
    for (let c = 0; c < commonCols; c++) {
      const b = before.rows[r][c]
      const a = after.rows[r][c]
      if (b !== a) changes.push({ kind: 'cell', row: r, col: c, before: b, after: a })
      const bm = before.marks[r]?.[c] ?? ''
      const am = after.marks[r]?.[c] ?? ''
      if (bm !== am) changes.push({ kind: 'mark', row: r, col: c, before: bm, after: am })
    }
  }
  for (let r = commonRows; r < after.rows.length; r++) changes.push({ kind: 'rowAdded', row: r, values: after.rows[r] })
  for (let r = commonRows; r < before.rows.length; r++) changes.push({ kind: 'rowRemoved', row: r, values: before.rows[r] })
  return changes
}
