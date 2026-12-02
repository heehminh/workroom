import { useEffect, useState } from 'react'
import { moveItem } from '../lib/array'

/** 표 모양 설정 (파일마다 이 브라우저에 기억). 데이터가 아니라서 버전 기록에는 들어가지 않는다. */
export interface GridLayout {
  /** 열 너비(px). null 이면 내용에 맞춤 */
  widths: (number | null)[]
  /** 첫 열 고정 */
  freeze: boolean
}

export const MIN_COL_WIDTH = 60
export const MAX_COL_WIDTH = 800

function load(key: string): GridLayout {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<GridLayout> | null
    return {
      widths: Array.isArray(saved?.widths) ? saved.widths.map((w) => (typeof w === 'number' ? w : null)) : [],
      freeze: saved?.freeze === true,
    }
  } catch {
    return { widths: [], freeze: false }
  }
}

export function useGridLayout(storageKey: string) {
  const [layout, setLayout] = useState(() => load(storageKey))

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(layout))
    } catch {
      /* 저장소 사용 불가 */
    }
  }, [storageKey, layout])

  const setWidth = (col: number, width: number | null) =>
    setLayout((l) => {
      const widths = l.widths.slice()
      while (widths.length <= col) widths.push(null)
      widths[col] = width === null ? null : Math.round(Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, width)))
      return { ...l, widths }
    })

  /** 열을 삭제했을 때 그 열의 너비도 지운다 */
  const removeColumn = (col: number) => setLayout((l) => ({ ...l, widths: l.widths.filter((_, i) => i !== col) }))

  /** 열을 옮겼을 때 너비도 함께 옮긴다 */
  const moveColumn = (from: number, to: number, count: number) =>
    setLayout((l) => {
      const widths = l.widths.slice()
      while (widths.length < count) widths.push(null)
      return { ...l, widths: moveItem(widths, from, to) }
    })

  const setFreeze = (freeze: boolean) => setLayout((l) => ({ ...l, freeze }))

  return { layout, setWidth, removeColumn, moveColumn, setFreeze }
}
