import { useEffect, useRef, useState } from 'react'

export type PickKind = 't' | 'd' | 'v'

export interface PickItem {
  /** 'kind:id' (예: 'd:12') */
  key: string
  name: string
  /** 이름 옆에 작게 (문서 폴더, 파일 크기 등) */
  hint?: string
}

export interface PickGroup {
  kind: PickKind
  label: string
  items: PickItem[]
}

/** 일부만 골랐을 때 '-' 로 보이는 체크박스 */
function Check({
  checked,
  partial = false,
  onChange,
  label,
  children,
  className,
}: {
  checked: boolean
  partial?: boolean
  onChange: (v: boolean) => void
  label?: string
  children?: React.ReactNode
  className?: string
}) {
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (box.current) box.current.indeterminate = partial
  }, [partial])
  return (
    <label className={className}>
      <input ref={box} type="checkbox" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  )
}

interface Props {
  groups: PickGroup[] | null
  selected: Set<string>
  onChange: (next: Set<string>) => void
  snapshot: boolean
  onSnapshot: (v: boolean) => void
}

/** 백업할 것 고르기: 모두 선택 / 종류별 전체 / 하나씩 */
export function BackupPicker({ groups, selected, onChange, snapshot, onSnapshot }: Props) {
  const [closed, setClosed] = useState<PickKind[]>([])
  const all = groups?.flatMap((g) => g.items.map((i) => i.key)) ?? []
  const picked = all.filter((k) => selected.has(k)).length

  const setMany = (keys: string[], on: boolean) => {
    const next = new Set(selected)
    keys.forEach((k) => (on ? next.add(k) : next.delete(k)))
    onChange(next)
  }

  return (
    <fieldset className="backup-pick">
      <legend className="section-title">백업할 것</legend>
      <div className="backup-pick-head">
        <Check
          checked={all.length > 0 && picked === all.length && snapshot}
          partial={(picked > 0 || snapshot) && !(picked === all.length && snapshot)}
          onChange={(on) => {
            setMany(all, on)
            onSnapshot(on)
          }}
          className="backup-check strong"
        >
          모두 선택
        </Check>
        <span className="muted small">
          {groups ? `${all.length}개 중 ${picked}개` : '목록을 불러오는 중…'}
        </span>
      </div>

      <Check checked={snapshot} onChange={onSnapshot} className="backup-check backup-snapshot">
        <span>
          복원용 전체 백업
          <span className="muted small"> · 표·문서·보관함 전부를 되돌릴 수 있게 (자동 백업과 같음)</span>
        </span>
      </Check>

      {groups && (
        <div className="backup-pick-list">
          {groups.map((g) => {
            const keys = g.items.map((i) => i.key)
            const n = keys.filter((k) => selected.has(k)).length
            const open = !closed.includes(g.kind)
            return (
              <section key={g.kind} className="backup-group">
                <div className="backup-group-head">
                  <Check
                    checked={keys.length > 0 && n === keys.length}
                    partial={n > 0 && n < keys.length}
                    onChange={(on) => setMany(keys, on)}
                    label={`${g.label} 모두`}
                    className="backup-check strong"
                  >
                    {g.label}
                    <span className="muted small">
                      {' '}
                      {n}/{keys.length}
                    </span>
                  </Check>
                  {keys.length > 0 && (
                    <button
                      type="button"
                      className="icon-btn small"
                      aria-expanded={open}
                      aria-label={`${g.label} ${open ? '접기' : '펼치기'}`}
                      onClick={() => setClosed((c) => (open ? [...c, g.kind] : c.filter((k) => k !== g.kind)))}
                    >
                      {open ? '▾' : '▸'}
                    </button>
                  )}
                </div>
                {keys.length === 0 && <p className="muted small backup-empty">없음</p>}
                {open && keys.length > 0 && (
                  <ul>
                    {g.items.map((it) => (
                      <li key={it.key}>
                        <Check checked={selected.has(it.key)} onChange={(on) => setMany([it.key], on)} className="backup-check">
                          <span className="backup-name" title={it.name}>
                            {it.name}
                          </span>
                          {it.hint && <span className="muted small backup-hint">{it.hint}</span>}
                        </Check>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      )}
    </fieldset>
  )
}
