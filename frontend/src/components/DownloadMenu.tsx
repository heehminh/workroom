import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'

export interface MenuItem {
  label: ReactNode
  onClick: () => void
  title?: string
  /** 이 항목 위에 구분선 */
  divider?: boolean
}

interface MenuProps {
  items: MenuItem[]
  label?: ReactNode
  /** 단추 모양 (기본: '다운로드 ▾' 같은 보통 단추) */
  buttonClass?: string
  /** 화살표(▾) 없이 label 만 */
  bare?: boolean
  ariaLabel?: string
  title?: string
}

/** '다운로드 ▾' 단추와 펼침 목록. 바깥을 누르거나 Esc 로 닫힌다. */
export function DownloadMenu({ items, label = '다운로드', buttonClass = 'btn', bare = false, ariaLabel, title }: MenuProps) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div className="menu" ref={box}>
      <button
        type="button"
        className={buttonClass}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={title}
        onClick={() => setOpen((o) => !o)}
      >
        {label}
        {!bare && ' ▾'}
      </button>
      {open && (
        <div className="menu-list" role="menu">
          {items.map((it, i) => (
            <Fragment key={i}>
              {it.divider && <hr />}
              <button
                role="menuitem"
                title={it.title}
                onClick={() => {
                  setOpen(false)
                  it.onClick()
                }}
              >
                {it.label}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  )
}
