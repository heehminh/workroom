import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import type { TableData } from '../types'

export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

const DELAY_MS = 800

/**
 * 편집 내용을 잠시 뒤 서버 초안(draft)으로 자동 저장한다.
 *
 * - schedule(): 편집할 때마다 호출. 마지막 호출 후 DELAY_MS 가 지나면 저장한다.
 * - flush():    대기 중인 저장을 즉시 보내고 끝날 때까지 기다린다 (실패하면 reject).
 * - reset():    대기 중인 저장을 버린다 (다른 파일을 불러올 때).
 * 저장 요청은 순서가 뒤바뀌지 않도록 하나씩 차례로 보낸다.
 */
export function useAutosave(fileId: number | null, data: TableData, onSaved?: () => void) {
  const [status, setStatus] = useState<SaveStatus>('idle')
  const latest = useRef({ fileId, data, onSaved })
  useLayoutEffect(() => {
    latest.current = { fileId, data, onSaved }
  })
  const pending = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const chain = useRef<Promise<void>>(Promise.resolve())

  const flush = useCallback((): Promise<void> => {
    window.clearTimeout(timer.current)
    if (!pending.current) return chain.current
    pending.current = false

    const run = chain.current.then(async () => {
      const { fileId: id, data: snapshot } = latest.current
      if (id === null) return
      setStatus('saving')
      try {
        await api.saveDraft(id, snapshot)
        setStatus(pending.current ? 'pending' : 'saved')
        latest.current.onSaved?.()
      } catch (e) {
        pending.current = true // 다음 flush 때 다시 시도
        setStatus('error')
        throw e
      }
    })
    chain.current = run.catch(() => {})
    return run
  }, [])

  const schedule = useCallback(() => {
    pending.current = true
    setStatus('pending')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush().catch(() => {}), DELAY_MS)
  }, [flush])

  const reset = useCallback(() => {
    window.clearTimeout(timer.current)
    pending.current = false
    setStatus('idle')
  }, [])

  // 저장되기 전에 창을 닫으려 하면 경고
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pending.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  return useMemo(() => ({ status, schedule, flush, reset }), [status, schedule, flush, reset])
}
