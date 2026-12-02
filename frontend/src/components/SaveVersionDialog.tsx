import { useEffect, useRef, useState } from 'react'

interface Props {
  open: boolean
  onClose: () => void
  onSave: (note: string) => Promise<void>
}

export function SaveVersionDialog({ open, onClose, onSave }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) {
      setNote('')
      d.showModal()
    } else if (!open && d.open) {
      d.close()
    }
  }, [open])

  const submit = async () => {
    setBusy(true)
    try {
      await onSave(note.trim())
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} className="dialog" onClose={onClose}>
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <h2>버전 저장</h2>
        <p className="muted small">현재 내용을 편집 기록에 남깁니다. 나중에 이 시점으로 복원할 수 있습니다.</p>
        <label className="field">
          <span>메모 (선택)</span>
          <input
            autoFocus
            maxLength={500}
            placeholder="예: 3월 매출 수정"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? '저장 중…' : '저장'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
