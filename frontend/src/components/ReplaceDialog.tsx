import { useEffect, useRef, useState } from 'react'
import { countMatches, type ReplaceOptions } from '../lib/replace'

interface Props {
  open: boolean
  headers: string[]
  rows: string[][]
  onClose: () => void
  /** 모두 바꾸기. 바뀐 곳의 수를 돌려준다 */
  onReplaceAll: (opts: ReplaceOptions) => number
}

export function ReplaceDialog({ open, headers, rows, onClose, onReplaceAll }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [opts, setOpts] = useState<ReplaceOptions>({ find: '', replace: '', matchCase: false, wholeCell: false, col: null })
  const [result, setResult] = useState('')
  const set = (patch: Partial<ReplaceOptions>) => {
    setOpts((o) => ({ ...o, ...patch }))
    setResult('')
  }

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])

  // 열 구성이 바뀌어 고른 열이 없어지면 "모든 열"로
  const col = opts.col !== null && opts.col < headers.length ? opts.col : null
  const effective = { ...opts, col }
  const matches = open ? countMatches(rows, effective) : null

  return (
    <dialog ref={dialog} className="dialog" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!matches?.cells) return
          const n = onReplaceAll(effective)
          setResult(`${n.toLocaleString()}곳을 바꿨습니다. (Ctrl+Z 로 되돌리기)`)
        }}
      >
        <h2>찾아 바꾸기</h2>
        <label className="field">
          <span>찾을 내용</span>
          <input autoFocus value={opts.find} onChange={(e) => set({ find: e.target.value })} />
        </label>
        <label className="field">
          <span>바꿀 내용 (비우면 지우기)</span>
          <input value={opts.replace} onChange={(e) => set({ replace: e.target.value })} />
        </label>
        <label className="field">
          <span>대상 열</span>
          <select value={col ?? ''} onChange={(e) => set({ col: e.target.value === '' ? null : Number(e.target.value) })}>
            <option value="">모든 열</option>
            {headers.map((h, i) => (
              <option key={i} value={i}>
                {h || `${i + 1}번째 열`}
              </option>
            ))}
          </select>
        </label>
        <div className="checks">
          <label>
            <input type="checkbox" checked={opts.matchCase} onChange={(e) => set({ matchCase: e.target.checked })} /> 대소문자
            구분
          </label>
          <label>
            <input type="checkbox" checked={opts.wholeCell} onChange={(e) => set({ wholeCell: e.target.checked })} /> 셀
            전체가 같을 때만
          </label>
        </div>
        <p className="muted small" aria-live="polite">
          {result ||
            (opts.find
              ? `일치하는 셀 ${matches?.cells.toLocaleString() ?? 0}개 (${matches?.occurrences.toLocaleString() ?? 0}곳)`
              : '찾을 내용을 입력하세요.')}
        </p>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            닫기
          </button>
          <button type="submit" className="btn primary" disabled={!matches?.cells}>
            모두 바꾸기
          </button>
        </div>
      </form>
    </dialog>
  )
}
