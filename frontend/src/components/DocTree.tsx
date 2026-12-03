import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import { formatRelative } from '../lib/format'
import type { DocFolder, DocSummary } from '../types'
import { DownloadMenu, type MenuItem } from './DownloadMenu'

const COLLAPSED_KEY = 'workroom:doc-folders-collapsed'
/** 문서를 끌 때 dataTransfer 에 싣는 형식 (파일 끌어다 놓기와 구별) */
export const DOC_DRAG_TYPE = 'application/x-workroom-doc'

function readCollapsed(): number[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []
  } catch {
    return []
  }
}
function writeCollapsed(ids: number[]) {
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(ids))
  } catch {
    /* 저장소를 못 써도 동작에는 지장 없음 */
  }
}

/** 이름 입력 칸: Enter 로 확정, Esc 나 빈 값이면 취소 */
function NameInput({ initial, label, onDone }: { initial: string; label: string; onDone: (name: string | null) => void }) {
  const [value, setValue] = useState(initial)
  const finished = useRef(false) // Enter 뒤에 오는 blur 로 두 번 부르지 않게
  const finish = (name: string | null) => {
    if (finished.current) return
    finished.current = true
    onDone(name)
  }
  return (
    <input
      className="folder-name-input"
      aria-label={label}
      autoFocus
      maxLength={100}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => finish(value.trim() || null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(value.trim() || null)
        else if (e.key === 'Escape') finish(null)
      }}
    />
  )
}

interface Props {
  docs: DocSummary[]
  folders: DocFolder[]
  currentId: number | null
  onOpen: (id: number) => void
  onDelete: (doc: DocSummary) => void
  onMove: (docId: number, folderId: number | null) => void
  onCreateFolder: (name: string) => void
  onRenameFolder: (folder: DocFolder, name: string) => void
  onDeleteFolder: (folder: DocFolder) => void
  onNewDocIn: (folderId: number | null) => void
  /** 문서 줄의 ⋯ 메뉴에 덧붙일 항목 */
  extraDocItems?: (doc: DocSummary) => MenuItem[]
}

/** 문서 목록: 폴더(대분류) 아래에 문서. 문서를 폴더로 끌어다 놓거나 ⋯ 메뉴로 옮긴다. */
export function DocTree(p: Props) {
  const [collapsed, setCollapsed] = useState<number[]>(readCollapsed)
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState<number | null>(null)
  /** 끌고 있는 문서가 올라가 있는 폴더 ('none' = 폴더 없음) */
  const [dropTarget, setDropTarget] = useState<number | 'none' | null>(null)

  const toggle = (id: number) => {
    const next = collapsed.includes(id) ? collapsed.filter((x) => x !== id) : [...collapsed, id]
    setCollapsed(next)
    writeCollapsed(next)
  }

  const dropProps = (folderId: number | null) => {
    const key = folderId ?? 'none'
    return {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(DOC_DRAG_TYPE)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setDropTarget(key)
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget((t) => (t === key ? null : t))
      },
      onDrop: (e: DragEvent) => {
        const id = Number(e.dataTransfer.getData(DOC_DRAG_TYPE))
        setDropTarget(null)
        if (!id) return
        e.preventDefault()
        e.stopPropagation()
        const doc = p.docs.find((d) => d.id === id)
        if (doc && doc.folder_id !== folderId) p.onMove(id, folderId)
      },
    }
  }

  const docItem = (d: DocSummary): ReactNode => {
    const moveItems: MenuItem[] = [
      ...p.folders
        .filter((f) => f.id !== d.folder_id)
        .map((f) => ({ label: `📁 ${f.name}(으)로 옮기기`, onClick: () => p.onMove(d.id, f.id) })),
      ...(d.folder_id !== null ? [{ label: '폴더 밖으로 꺼내기', onClick: () => p.onMove(d.id, null) }] : []),
    ]
    const extra = p.extraDocItems?.(d) ?? []
    const items: MenuItem[] = [
      ...extra,
      ...moveItems.map((it, i) => (i === 0 && extra.length ? { ...it, divider: true } : it)),
      { label: '휴지통으로', onClick: () => p.onDelete(d), divider: extra.length + moveItems.length > 0 },
    ]
    return (
      <li
        key={d.id}
        className={d.id === p.currentId ? 'active' : undefined}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DOC_DRAG_TYPE, String(d.id))
          e.dataTransfer.effectAllowed = 'move'
        }}
        onDragEnd={() => setDropTarget(null)}
      >
        <button className="file-item" onClick={() => p.onOpen(d.id)}>
          <span className="file-name">
            {d.dirty && <span className="dot" title="버전으로 저장하지 않은 변경사항" />}
            {d.name}
          </span>
          <span className="file-meta">
            {d.chars.toLocaleString()}자 · 버전 {d.version_count} · {formatRelative(d.updated_at)}
          </span>
        </button>
        <DownloadMenu items={items} label="⋯" bare buttonClass="icon-btn" ariaLabel={`'${d.name}' 메뉴`} title="옮기기·지우기" />
      </li>
    )
  }

  const loose = p.docs.filter((d) => d.folder_id === null || !p.folders.some((f) => f.id === d.folder_id))

  return (
    <div className="doc-tree">
      <div className="doc-tree-head">
        <h2 className="section-title">문서</h2>
        <button type="button" className="icon-btn" title="새 폴더" aria-label="새 폴더" onClick={() => setAdding(true)}>
          ＋📁
        </button>
      </div>
      {adding && (
        <NameInput
          initial="새 폴더"
          label="새 폴더 이름"
          onDone={(name) => {
            setAdding(false)
            if (name) p.onCreateFolder(name)
          }}
        />
      )}

      {p.folders.map((f) => {
        const open = !collapsed.includes(f.id)
        const inside = p.docs.filter((d) => d.folder_id === f.id)
        return (
          <section key={f.id} className={`doc-folder ${dropTarget === f.id ? 'drop' : ''}`} {...dropProps(f.id)}>
            <div className="doc-folder-head">
              <button
                type="button"
                className="folder-toggle"
                aria-expanded={open}
                onClick={() => toggle(f.id)}
                onDoubleClick={() => setRenaming(f.id)}
                title="펼치기/접기 (두 번 누르면 이름 바꾸기)"
              >
                <span className="folder-caret" aria-hidden>
                  {open ? '▾' : '▸'}
                </span>
                {renaming === f.id ? null : <span className="folder-name">{f.name}</span>}
                <span className="folder-count">{inside.length}</span>
              </button>
              {renaming === f.id && (
                <NameInput
                  initial={f.name}
                  label="폴더 이름"
                  onDone={(name) => {
                    setRenaming(null)
                    if (name && name !== f.name) p.onRenameFolder(f, name)
                  }}
                />
              )}
              <DownloadMenu
                label="⋯"
                bare
                buttonClass="icon-btn"
                ariaLabel={`'${f.name}' 폴더 메뉴`}
                items={[
                  { label: '이 폴더에 새 문서', onClick: () => p.onNewDocIn(f.id) },
                  { label: '이름 바꾸기', onClick: () => setRenaming(f.id) },
                  { label: '폴더 삭제', onClick: () => p.onDeleteFolder(f), divider: true },
                ]}
              />
            </div>
            {open &&
              (inside.length ? (
                <ul className="file-list">{inside.map(docItem)}</ul>
              ) : (
                <p className="folder-empty muted small">문서를 여기로 끌어다 놓으세요</p>
              ))}
          </section>
        )
      })}

      {p.folders.length > 0 ? (
        <section className={`doc-folder loose ${dropTarget === 'none' ? 'drop' : ''}`} {...dropProps(null)}>
          <div className="doc-folder-head">
            <span className="folder-toggle static">
              <span className="folder-name muted">폴더 없음</span>
              <span className="folder-count">{loose.length}</span>
            </span>
          </div>
          {loose.length > 0 && <ul className="file-list">{loose.map(docItem)}</ul>}
        </section>
      ) : p.docs.length === 0 ? (
        <p className="muted small">아직 문서가 없습니다.</p>
      ) : (
        <ul className="file-list">{loose.map(docItem)}</ul>
      )}
    </div>
  )
}
