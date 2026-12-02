import { describe, expect, it } from 'vitest'
import { compareValues, computeView, isActiveFilter, matchesFilter, sortIndices, toNumber } from './view'

const rows = [
  ['서울', '1,200', '가'], // 0
  ['부산', '800', ''], // 1
  ['대구', '', '다'], // 2
  ['서울', '95', '나'], // 3
  ['인천', 'N/A', '라'], // 4
]

describe('숫자 인식', () => {
  it('쉼표·부호·소수를 읽고 숫자가 아니면 null', () => {
    expect(toNumber('1,234.5')).toBe(1234.5)
    expect(toNumber(' -3 ')).toBe(-3)
    expect(toNumber('1e3')).toBe(1000)
    expect(toNumber('12a')).toBeNull()
    expect(toNumber('')).toBeNull()
  })

  it('숫자는 크기로, 글자는 가나다(자연 정렬)로 비교', () => {
    expect(compareValues('95', '1,200')).toBeLessThan(0)
    expect(compareValues('항목2', '항목10')).toBeLessThan(0)
    expect(compareValues('10', '가')).toBeLessThan(0)
  })
})

describe('정렬', () => {
  const all = rows.map((_, i) => i)
  it('오름차순: 숫자 → 글자 → 빈 칸', () => {
    expect(sortIndices(rows, all, { col: 1, dir: 'asc' })).toEqual([3, 1, 0, 4, 2])
  })
  it('내림차순이어도 빈 칸은 맨 뒤', () => {
    expect(sortIndices(rows, all, { col: 1, dir: 'desc' })).toEqual([4, 0, 1, 3, 2])
  })
  it('같은 값은 원래 순서 유지', () => {
    expect(sortIndices(rows, all, { col: 0, dir: 'asc' })).toEqual([2, 1, 0, 3, 4])
  })
})

describe('필터', () => {
  it('조건별 동작 (대소문자·앞뒤 공백 무시)', () => {
    expect(matchesFilter(' Seoul ', { op: 'equals', value: 'seoul' })).toBe(true)
    expect(matchesFilter('서울시', { op: 'startsWith', value: '서울' })).toBe(true)
    expect(matchesFilter('1,200', { op: 'gt', value: '1000' })).toBe(true)
    expect(matchesFilter('800', { op: 'gt', value: '1000' })).toBe(false)
    expect(matchesFilter('', { op: 'lt', value: '1000' })).toBe(false) // 빈 칸은 크기 비교에서 제외
    expect(matchesFilter('', { op: 'empty', value: '' })).toBe(true)
  })

  it('값이 필요한 조건인데 값이 비면 필터를 걸지 않은 것으로 본다', () => {
    expect(isActiveFilter({ op: 'contains', value: ' ' })).toBe(false)
    expect(isActiveFilter({ op: 'notEmpty', value: '' })).toBe(true)
  })
})

describe('보기 계산', () => {
  it('검색어 + 여러 열 필터(모두 만족) + 정렬', () => {
    expect(computeView(rows, '서울', {}, null)).toEqual([0, 3])
    expect(computeView(rows, '', { 0: { op: 'equals', value: '서울' }, 2: { op: 'notEmpty', value: '' } }, null)).toEqual([
      0, 3,
    ])
    expect(computeView(rows, '', { 2: { op: 'notEmpty', value: '' } }, { col: 2, dir: 'desc' })).toEqual([4, 2, 3, 0])
  })
})
