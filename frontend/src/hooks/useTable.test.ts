import { describe, expect, it } from 'vitest'
import type { TableData } from '../types'
import { emptyHistory, tableReducer, UNDO_LIMIT, type TableAction, type TableHistory } from './useTable'

const data: TableData = {
  headers: ['a', 'b'],
  rows: [
    ['1', '2'],
    ['3', '4'],
  ],
  marks: [
    ['', ''],
    ['', ''],
  ],
}

const run = (...actions: TableAction[]): TableHistory =>
  actions.reduce(tableReducer, tableReducer(emptyHistory, { type: 'load', data }))

describe('실행 취소 / 다시 실행', () => {
  it('편집을 되돌리고 다시 적용한다', () => {
    let h = run({ type: 'insertRow', at: 1 }, { type: 'deleteColumn', col: 0 })
    expect(h.present.headers).toEqual(['b'])
    h = tableReducer(h, { type: 'undo' })
    expect(h.present.headers).toEqual(['a', 'b'])
    expect(h.present.rows).toHaveLength(3)
    h = tableReducer(h, { type: 'undo' })
    expect(h.present).toBe(data)
    h = tableReducer(h, { type: 'redo' })
    expect(h.present.rows).toHaveLength(3)
  })

  it('같은 셀을 연속으로 고치면 한 단계로 묶는다', () => {
    let h = run(
      { type: 'editCell', row: 0, col: 0, value: '1x' },
      { type: 'editCell', row: 0, col: 0, value: '1xy' },
      { type: 'editCell', row: 1, col: 1, value: 'z' },
    )
    expect(h.past).toHaveLength(2)
    h = tableReducer(h, { type: 'undo' })
    expect(h.present.rows[0][0]).toBe('1xy')
    h = tableReducer(h, { type: 'undo' })
    expect(h.present.rows[0][0]).toBe('1')
  })

  it('되돌린 뒤 새로 편집하면 다시 실행 목록은 사라진다', () => {
    let h = run({ type: 'addColumn' })
    h = tableReducer(h, { type: 'undo' })
    expect(h.future).toHaveLength(1)
    h = tableReducer(h, { type: 'insertRow', at: 0 })
    expect(h.future).toHaveLength(0)
  })

  it('변화 없는 편집은 기록에 남기지 않는다', () => {
    const h = run({ type: 'editCell', row: 0, col: 0, value: '1' }, { type: 'setMarks', cells: [[9, 9]], color: 'red' })
    expect(h.past).toHaveLength(0)
  })

  it('파일을 새로 불러오면 기록이 초기화된다', () => {
    const h = tableReducer(run({ type: 'addColumn' }), { type: 'load', data })
    expect(h.past).toHaveLength(0)
  })

  it(`기록은 최대 ${UNDO_LIMIT}단계까지만 남긴다`, () => {
    let h = run()
    for (let i = 0; i < UNDO_LIMIT + 10; i++) h = tableReducer(h, { type: 'insertRow', at: 0 })
    expect(h.past).toHaveLength(UNDO_LIMIT)
  })

  it('강조 색도 되돌린다', () => {
    let h = run({ type: 'setMarks', cells: [[0, 1]], color: 'yellow' })
    expect(h.present.marks[0][1]).toBe('yellow')
    h = tableReducer(h, { type: 'undo' })
    expect(h.present.marks[0][1]).toBe('')
  })
})
