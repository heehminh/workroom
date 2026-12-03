import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import { formatRelative } from '../lib/format'
import type { DocFolder, DocSummary } from '../types'
import { DownloadMenu, type MenuItem } from './DownloadMenu'

const COLLAPSED_KEY = 'workroom:doc-folders-collapsed'
/** 문서를 끌 때 dataTransfer 에 싣는 형식 (파일 끌어다 놓기와 구별) */
export const DOC_DRAG_TYPE = 'application/x-workroom-doc'
const FOLDER_DRAG_TYPE = 'application/x-workroom-folder'

export interface DocPlace {
  id: number
  folder_id: number | null
}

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
  /** 순서 바꾸기: 폴더 순서와 (문서, 폴더) 순서 전체 */
  onLayout: (folderIds: number[], docs: DocPlace[]) => void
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
  /** 끌고 있는 것 */
  const [dragging, setDragging] = useState<{ kind: 'doc' | 'folder'; id: number } | null>(null)
  /** 놓을 자리 표시: 이 문서/폴더의 위(after=false) 또는 아래(after=true) */
  const [mark, setMark] = useState<{ kind: 'doc' | 'folder'; id: number; after: boolean } | null>(null)

  const folderIds = p.folders.map((f) => f.id)
  const groupOf = (d: DocSummary) => (d.folder_id !== null && folderIds.includes(d.folder_id) ? d.folder_id : null)
  const places = (): DocPlace[] => p.docs.map((d) => ({ id: d.id, folder_id: groupOf(d) }))

  /** 문서를 옮긴다: target 문서의 위/아래, target 이 없으면 그 폴더의 맨 끝 */
  const placeDoc = (id: number, folderId: number | null, target?: { id: number; after: boolean }) => {
    const list = places().filter((x) => x.id !== id)
    let at: number
    if (target) {
      at = list.findIndex((x) => x.id === target.id) + (target.after ? 1 : 0)
    } else {
      const last = list.map((x) => x.folder_id).lastIndexOf(folderId)
      at = last < 0 ? list.length : last + 1
    }
    list.splice(at, 0, { id, folder_id: folderId })
    p.onLayout(folderIds, list)
  }

  /** 같은 폴더 안에서 한 칸 위/아래로 */
  const stepDoc = (d: DocSummary, dir: -1 | 1) => {
    const group = places().filter((x) => x.folder_id === groupOf(d))
    const i = group.findIndex((x) => x.id === d.id)
    const other = group[i + dir]
    if (other) placeDoc(d.id, groupOf(d), { id: other.id, after: dir === 1 })
  }

  const placeFolder = (id: number, target: { id: number; after: boolean }) => {
    const list = folderIds.filter((x) => x !== id)
    list.splice(list.indexOf(target.id) + (target.after ? 1 : 0), 0, id)
    p.onLayout(list, places())
  }

  const endDrag = () => {
    setDragging(null)
    setMark(null)
    setDropTarget(null)
  }

  const toggle = (id: number) => {
    const next = collapsed.includes(id) ? collapsed.filter((x) => x !== id) : [...collapsed, id]
    setCollapsed(next)
    writeCollapsed(next)
  }

  const dropProps = (folderId: number | null) => {
    const key = folderId ?? 'none'
    return {
      onDragOver: (e: DragEvent) => {
        if (e.dataTransfer.types.includes(FOLDER_DRAG_TYPE)) {
          if (folderId === null || dragging?.id === folderId) return
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          setMark({ kind: 'folder', id: folderId, after: e.clientY > r.top + Math.min(r.height / 2, 18) })
          return
        }
        if (!e.dataTransfer.types.includes(DOC_DRAG_TYPE)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setDropTarget(key)
        setMark(null)
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget((t) => (t === key ? null : t))
      },
      onDrop: (e: DragEvent) => {
        const fid = Number(e.dataTransfer.getData(FOLDER_DRAG_TYPE))
        if (fid) {
          const m = mark
          endDrag()
          e.preventDefault()
          if (folderId !== null && fid !== folderId && m?.kind === 'folder') placeFolder(fid, { id: folderId, after: m.after })
          return
        }
        const id = Number(e.dataTransfer.getData(DOC_DRAG_TYPE))
        endDrag()
        if (!id) return
        e.preventDefault()
        e.stopPropagation()
        placeDoc(id, folderId) // 폴더 머리(또는 빈 곳)에 놓으면 그 폴더 맨 끝으로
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
    const group = p.docs.filter((x) => groupOf(x) === groupOf(d))
    const idx = group.findIndex((x) => x.id === d.id)
    const orderItems: MenuItem[] = [
      ...(idx > 0 ? [{ label: '위로', onClick: () => stepDoc(d, -1) }] : []),
      ...(idx < group.length - 1 ? [{ label: '아래로', onClick: () => stepDoc(d, 1) }] : []),
    ]
    const sections = [extra, orderItems, moveItems].filter((sec) => sec.length)
    const items: MenuItem[] = [
      ...sections.flatMap((sec, si) => sec.map((it, i) => (si > 0 && i === 0 ? { ...it, divider: true } : it))),
      { label: '휴지통으로', onClick: () => p.onDelete(d), divider: sections.length > 0 },
    ]
    const marked = mark?.kind === 'doc' && mark.id === d.id ? (mark.after ? 'drop-after' : 'drop-before') : ''
    const classes = [d.id === p.currentId && 'active', marked, dragging?.kind === 'doc' && dragging.id === d.id && 'dragging']
    return (
      <li
        key={d.id}
        className={classes.filter(Boolean).join(' ') || undefined}
        draggable
        onDragStart={(e) => {
          e.stopPropagation()
          e.dataTransfer.setData(DOC_DRAG_TYPE, String(d.id))
          e.dataTransfer.effectAllowed = 'move'
          setDragging({ kind: 'doc', id: d.id })
        }}
        onDragEnd={endDrag}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(DOC_DRAG_TYPE) || dragging?.id === d.id) return
          e.preventDefault()
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          setMark({ kind: 'doc', id: d.id, after: e.clientY > r.top + r.height / 2 })
          setDropTarget(null)
        }}
        onDrop={(e) => {
          const id = Number(e.dataTransfer.getData(DOC_DRAG_TYPE))
          const m = mark
          endDrag()
          if (!id || !m || m.kind !== 'doc') return
          e.preventDefault()
          e.stopPropagation()
          if (id !== d.id) placeDoc(id, groupOf(d), { id: d.id, after: m.after })
        }}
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
        const fi = folderIds.indexOf(f.id)
        const fmark = mark?.kind === 'folder' && mark.id === f.id ? (mark.after ? 'drop-after' : 'drop-before') : ''
        return (
          <section key={f.id} className={`doc-folder ${dropTarget === f.id ? 'drop' : ''} ${fmark}`} {...dropProps(f.id)}>
            <div
              className="doc-folder-head"
              draggable={renaming !== f.id}
              onDragStart={(e) => {
                e.dataTransfer.setData(FOLDER_DRAG_TYPE, String(f.id))
                e.dataTransfer.effectAllowed = 'move'
                setDragging({ kind: 'folder', id: f.id })
              }}
              onDragEnd={endDrag}
            >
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
                  ...(fi > 0
                    ? [{ label: '폴더를 위로', onClick: () => placeFolder(f.id, { id: folderIds[fi - 1], after: false }), divider: true }]
                    : []),
                  ...(fi < folderIds.length - 1
                    ? [{ label: '폴더를 아래로', onClick: () => placeFolder(f.id, { id: folderIds[fi + 1], after: true }), divider: fi === 0 }]
                    : []),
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
