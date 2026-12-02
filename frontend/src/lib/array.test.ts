import { describe, expect, it } from 'vitest'
import { indexAfterMove, moveItem } from './array'

describe('moveItem / indexAfterMove', () => {
  const items = ['a', 'b', 'c', 'd']

  it('앞으로, 뒤로 옮기기', () => {
    expect(moveItem(items, 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveItem(items, 3, 1)).toEqual(['a', 'd', 'b', 'c'])
    expect(items).toEqual(['a', 'b', 'c', 'd']) // 원본은 그대로
  })

  it('indexAfterMove 는 moveItem 결과와 일치한다', () => {
    for (const [from, to] of [
      [0, 2],
      [3, 1],
      [1, 1],
    ]) {
      const moved = moveItem(items, from, to)
      items.forEach((item, i) => expect(moved[indexAfterMove(i, from, to)]).toBe(item))
    }
  })
})
