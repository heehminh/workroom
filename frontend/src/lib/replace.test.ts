import { describe, expect, it } from 'vitest'
import { countMatches, planReplace, type ReplaceOptions } from './replace'

const rows = [
  ['Apple', 'apple pie', 'APPLE'],
  ['banana', 'apple apple', ''],
]
const opts = (o: Partial<ReplaceOptions>): ReplaceOptions => ({
  find: 'apple',
  replace: '사과',
  matchCase: false,
  wholeCell: false,
  col: null,
  ...o,
})

describe('찾아 바꾸기', () => {
  it('기본: 대소문자 무시, 셀 안의 일부도 모두 바꿈', () => {
    const plan = planReplace(rows, opts({}))
    expect(plan.occurrences).toBe(5)
    expect(plan.cells).toEqual([
      [0, 0, '사과'],
      [0, 1, '사과 pie'],
      [0, 2, '사과'],
      [1, 1, '사과 사과'],
    ])
    expect(countMatches(rows, opts({}))).toEqual({ cells: 4, occurrences: 5 })
  })

  it('대소문자 구분', () => {
    expect(planReplace(rows, opts({ matchCase: true })).cells.map(([r, c]) => [r, c])).toEqual([
      [0, 1],
      [1, 1],
    ])
  })

  it('셀 전체 일치', () => {
    expect(planReplace(rows, opts({ wholeCell: true })).cells).toEqual([
      [0, 0, '사과'],
      [0, 2, '사과'],
    ])
  })

  it('특정 열만', () => {
    expect(planReplace(rows, opts({ col: 2 })).cells).toEqual([[0, 2, '사과']])
  })

  it('정규식 특수 문자와 $ 는 글자 그대로', () => {
    const r = [['1+1=2 (a.b)', 'x']]
    expect(planReplace(r, opts({ find: '(a.b)', replace: '$&$1' })).cells).toEqual([[0, 0, '1+1=2 $&$1']])
    expect(planReplace(r, opts({ find: '1+1' , replace: '2'})).cells).toEqual([[0, 0, '2=2 (a.b)']])
  })

  it('빈 칸으로 바꾸기, 찾을 내용이 비면 아무것도 안 함', () => {
    expect(planReplace(rows, opts({ find: 'banana', replace: '' })).cells).toEqual([[1, 0, '']])
    expect(planReplace(rows, opts({ find: '' })).cells).toEqual([])
  })
})
