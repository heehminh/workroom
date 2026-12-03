import { useEffect, useRef } from 'react'
import type { SheetInfo } from '../types'

interface Props {
  /** 고를 파일과 시트들. null 이면 닫힘 */
  pick: { fileName: string; sheets: SheetInfo[] } | null
  onClose: () => void
  onPick: (sheet: string) => void
}

/** 시트가 여러 개인 엑셀 파일을 올릴 때 가져올 시트를 고른다 */
export function SheetPickerDialog({ pick, onClose, onPick }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (pick && !d.open) d.showModal()
    else if (!pick && d.open) d.close()
  }, [pick])

  return (
    <dialog ref={dialog} className="dialog sheet-picker" onClose={onClose} aria-label="시트 고르기">
      <h2>시트 고르기</h2>
      <p className="muted small">
        '{pick?.fileName}'에 시트가 {pick?.sheets.length}개 있습니다. 가져올 시트를 고르세요. 첫 줄이 머리글이 됩니다.
      </p>
      <ul className="sheet-list">
        {pick?.sheets.map((s) => (
          <li key={s.name}>
            <button type="button" onClick={() => onPick(s.name)}>
              <span className="sheet-name">{s.name}</span>
              <span className="muted small">
                {s.rows.toLocaleString()}행 × {s.cols}열
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onClose}>
          취소
        </button>
      </div>
    </dialog>
  )
}
