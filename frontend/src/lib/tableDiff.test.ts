import { describe, expect, it } from 'vitest'
import type { TableData } from '../types'
import { diffTables, groupOf } from './tableDiff'

const t = (headers: string[], rows: string[][], marks?: string[][]): TableData => ({
  headers,
  rows,
  marks: marks ?? rows.map((r) => r.map(() => '')),
})

describe('diffTables', () => {
  it('같으면 변경 없음', () => {
    const a = t(['x'], [['1']])
    expect(diffTables(a, a)).toEqual([])
  })

  it('셀 값, 머리글, 강조 색 변경', () => {
    const before = t(['이름', '점수'], [['가', '1'], ['나', '2']])
    const after = t(['이름', '점수(점)'], [['가', '10'], ['나', '2']], [['', ''], ['red', '']])
    expect(diffTables(before, after)).toEqual([
      { kind: 'header', col: 1, before: '점수', after: '점수(점)' },
      { kind: 'cell', row: 0, col: 1, before: '1', after: '10' },
      { kind: 'mark', row: 1, col: 0, before: '', after: 'red' },
    ])
  })

  it('행·열 추가와 삭제', () => {
    const before = t(['a', 'b'], [['1', '2'], ['3', '4'], ['5', '6']])
    const after = t(['a', 'b', 'c'], [['1', '2', 'x']])
    const changes = diffTables(before, after)
    expect(changes).toEqual([
      { kind: 'colAdded', col: 2, header: 'c' },
      { kind: 'rowRemoved', row: 1, values: ['3', '4'] },
      { kind: 'rowRemoved', row: 2, values: ['5', '6'] },
    ])
    expect(changes.map(groupOf)).toEqual(['structure', 'structure', 'structure'])
  })
})
