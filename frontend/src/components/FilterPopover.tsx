import { useEffect, useRef, useState } from 'react'
import { FILTER_OPS, type ColumnFilter, type FilterOp } from '../lib/view'

interface Props {
  columnName: string
  filter: ColumnFilter | undefined
  /** 화면 기준 위치 (머리글의 필터 버튼 아래) */
  x: number
  y: number
  onApply: (f: ColumnFilter) => void
  onClear: () => void
  onClose: () => void
}

/** 열 필터 조건을 고르는 작은 창. 바깥을 누르거나 Esc 를 누르면 닫힌다. */
export function FilterPopover({ columnName, filter, x, y, onApply, onClear, onClose }: Props) {
  const [op, setOp] = useState<FilterOp>(filter?.op ?? 'contains')
  const [value, setValue] = useState(filter?.value ?? '')
  const box = useRef<HTMLFormElement>(null)
  const needsValue = FILTER_OPS.find((o) => o.op === op)?.needsValue ?? true

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  // 화면 오른쪽·아래로 넘치지 않게
  const left = Math.min(x, window.innerWidth - 260)
  const top = Math.min(y, window.innerHeight - 200)

  return (
    <form
      ref={box}
      className="popover"
      style={{ left, top }}
      onSubmit={(e) => {
        e.preventDefault()
        onApply({ op, value })
      }}
    >
      <strong className="small">'{columnName}' 열 필터</strong>
      <select value={op} onChange={(e) => setOp(e.target.value as FilterOp)} aria-label="조건">
        {FILTER_OPS.map((o) => (
          <option key={o.op} value={o.op}>
            {o.label}
          </option>
        ))}
      </select>
      {needsValue && (
        <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="값" aria-label="값" />
      )}
      <div className="popover-actions">
        <button type="button" className="btn small" onClick={onClear} disabled={!filter}>
          필터 해제
        </button>
        <button type="submit" className="btn small primary">
          적용
        </button>
      </div>
    </form>
  )
}
