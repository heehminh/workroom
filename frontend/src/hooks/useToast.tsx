import { useCallback, useRef, useState } from 'react'

type ToastState = { message: string; kind: 'info' | 'error' } | null

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** 화면 아래에 잠깐 뜨는 알림. notify(메시지), fail(에러) 로 띄우고 toastElement 를 그린다. */
export function useToast() {
  const [toast, setToast] = useState<ToastState>(null)
  const timer = useRef<number | undefined>(undefined)

  const notify = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    setToast({ message, kind })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(null), kind === 'error' ? 6000 : 3000)
  }, [])
  const fail = useCallback((e: unknown) => notify(errorMessage(e), 'error'), [notify])

  const toastElement = toast && <div className={`toast ${toast.kind}`}>{toast.message}</div>
  return { notify, fail, toastElement }
}
