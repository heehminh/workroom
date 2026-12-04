import { useCallback, useState } from 'react'

/** 켜고 끄는 값을 이 브라우저에 기억한다 (패널 열림/닫힘 등). 저장소를 못 쓰면 기본값으로 동작 */
export function useStoredFlag(key: string, initial: boolean): [boolean, (next: boolean | ((prev: boolean) => boolean)) => void] {
  const [value, setValue] = useState(() => {
    try {
      const v = localStorage.getItem(key)
      return v === null ? initial : v === '1'
    } catch {
      return initial
    }
  })
  const set = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setValue((prev) => {
        const v = typeof next === 'function' ? next(prev) : next
        try {
          localStorage.setItem(key, v ? '1' : '0')
        } catch {
          /* 무시 */
        }
        return v
      })
    },
    [key],
  )
  return [value, set]
}
