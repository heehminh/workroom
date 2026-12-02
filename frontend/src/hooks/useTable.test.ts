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

describe('여러 셀 편집', () => {
  it('setCells 는 한 번에 바꾸고 실행 취소도 한 번에 된다', () => {
    let h = run({
      type: 'setCells',
      cells: [
        [0, 0, ''],
        [1, 1, ''],
      ],
    })
    expect(h.present.rows).toEqual([
      ['', '2'],
      ['3', ''],
    ])
    h = tableReducer(h, { type: 'undo' })
    expect(h.present).toBe(data)
  })

  it('pasteBlock 은 지정한 행에 쓰고, 모자란 행·열은 늘린다', () => {
    const h = run({
      type: 'pasteBlock',
      rows: [1],
      col: 1,
      values: [
        ['x', 'y'],
        ['p', 'q'],
      ],
    })
    expect(h.present.headers).toEqual(['a', 'b', '열 3'])
    expect(h.present.rows).toEqual([
      ['1', '2', ''],
      ['3', 'x', 'y'],
      ['', 'p', 'q'],
    ])
    expect(h.present.marks).toHaveLength(3)
    expect(h.present.marks[2]).toEqual(['', '', ''])
    expect(h.past).toHaveLength(1)
  })

  it('pasteBlock 은 떨어진 행(필터로 걸러진 행)에도 순서대로 쓴다', () => {
    const h = run({ type: 'pasteBlock', rows: [1, 0], col: 0, values: [['A'], ['B']] })
    expect(h.present.rows.map((r) => r[0])).toEqual(['B', 'A'])
  })
})

describe('행 순서 바꾸기', () => {
  it('reorderRows 는 값과 강조 색을 함께 옮긴다', () => {
    let h = run({ type: 'setMarks', cells: [[1, 0]], color: 'red' }, { type: 'reorderRows', order: [1, 0] })
    expect(h.present.rows).toEqual([
      ['3', '4'],
      ['1', '2'],
    ])
    expect(h.present.marks[0][0]).toBe('red')
    h = tableReducer(h, { type: 'undo' })
    expect(h.present.rows[0]).toEqual(['1', '2'])
  })

  it('순서가 그대로면 기록하지 않는다', () => {
    expect(run({ type: 'reorderRows', order: [0, 1] }).past).toHaveLength(0)
  })
})

describe('열 이동', () => {
  it('moveColumn 은 머리글·값·강조 색을 함께 옮기고 되돌릴 수 있다', () => {
    let h = run({ type: 'setMarks', cells: [[0, 0]], color: 'blue' }, { type: 'moveColumn', from: 0, to: 1 })
    expect(h.present.headers).toEqual(['b', 'a'])
    expect(h.present.rows).toEqual([
      ['2', '1'],
      ['4', '3'],
    ])
    expect(h.present.marks[0]).toEqual(['', 'blue'])
    h = tableReducer(h, { type: 'undo' })
    expect(h.present.headers).toEqual(['a', 'b'])
  })

  it('범위를 벗어나거나 제자리면 무시', () => {
    expect(run({ type: 'moveColumn', from: 0, to: 5 }).past).toHaveLength(0)
    expect(run({ type: 'moveColumn', from: 1, to: 1 }).past).toHaveLength(0)
  })
})
