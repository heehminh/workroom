import { describe, expect, it } from 'vitest'
import { parseTsv, toTsv } from './clipboard'

describe('클립보드 TSV', () => {
  it('엑셀에서 복사한 범위를 읽는다 (끝의 줄바꿈 무시)', () => {
    expect(parseTsv('a\tb\r\n1\t2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })

  it('따옴표로 감싼 칸 안의 줄바꿈·탭·따옴표를 살린다', () => {
    expect(parseTsv('"줄1\n줄2"\t"탭\t포함"\t"말 ""인용"""\nx\ty\tz')).toEqual([
      ['줄1\n줄2', '탭\t포함', '말 "인용"'],
      ['x', 'y', 'z'],
    ])
  })

  it('중간에 따옴표가 있는 평범한 값은 그대로 둔다', () => {
    expect(parseTsv('5" 화면\t"따옴표로 시작')).toEqual([['5" 화면', '"따옴표로 시작']])
  })

  it('빈 칸과 한 칸짜리 값', () => {
    expect(parseTsv('a\t\tc')).toEqual([['a', '', 'c']])
    expect(parseTsv('값')).toEqual([['값']])
    expect(parseTsv('')).toEqual([['']])
  })

  it('toTsv 로 만든 텍스트를 다시 읽으면 원래 값이 된다', () => {
    const values = [
      ['a', 'b\tc', 'd\ne'],
      ['"q"', '', '평범'],
    ]
    expect(parseTsv(toTsv(values))).toEqual(values)
  })
})
