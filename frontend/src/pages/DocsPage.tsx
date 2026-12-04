import type { Editor } from '@tiptap/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { docsApi, IMPORT_EXTENSIONS, type ExportFormat } from '../api/docs'
import { DocEditor, DocPreview } from '../components/DocEditor'
import { DocMemos } from '../components/DocMemos'
import { DocSide } from '../components/DocSide'
import { DocTree, type DocPlace } from '../components/DocTree'
import { DownloadMenu } from '../components/DownloadMenu'
import { SaveVersionDialog } from '../components/SaveVersionDialog'
import { STATUS_TEXT, useAutosave } from '../hooks/useAutosave'
import { useStoredFlag } from '../hooks/useStoredFlag'
import { useToast } from '../hooks/useToast'
import { formatDateTime, formatRelative } from '../lib/format'
import { readAnchor, type ScrollAnchor } from '../lib/scrollAnchor'
import type { OpenRequest, DocDetail, DocFolder, DocSummary, DocVersionDetail, DocVersionKind, DocVersionSummary } from '../types'

const VERSION_KIND: Record<DocVersionKind, string> = { create: '새 문서', import: '가져옴', save: '저장', restore: '복원' }
const LAST_DOC_KEY = 'workroom:last-doc'
const SPLIT_KEY = 'workroom:split-doc'
const FORMATS: { id: ExportFormat; label: string }[] = [
  { id: 'docx', label: 'Word (.docx)' },
  { id: 'hwpx', label: '한글 (.hwpx)' },
]
const IMPORT_ACCEPT = IMPORT_EXTENSIONS.join(',')


function readLastDoc(): number | null {
  try {
    const v = Number(localStorage.getItem(LAST_DOC_KEY))
    return Number.isInteger(v) && v > 0 ? v : null
  } catch {
    return null
  }
}
function readSplit(): number | null {
  try {
    const v = Number(localStorage.getItem(SPLIT_KEY))
    return Number.isInteger(v) && v > 0 ? v : null
  } catch {
    return null
  }
}
function writeSplit(id: number | null) {
  try {
    if (id === null) localStorage.removeItem(SPLIT_KEY)
    else localStorage.setItem(SPLIT_KEY, String(id))
  } catch {
    /* 무시 */
  }
}
function writeLastDoc(id: number | null) {
  try {
    if (id === null) localStorage.removeItem(LAST_DOC_KEY)
    else localStorage.setItem(LAST_DOC_KEY, String(id))
  } catch {
    /* 저장소를 못 써도 동작에는 지장 없음 */
  }
}

/** 문서 이름 입력. 바깥에서 이름이 바뀌면 key 로 새로 만든다. */
function TitleInput({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [value, setValue] = useState(name)
  const commit = () => {
    const trimmed = value.trim()
    if (trimmed && trimmed !== name) onRename(trimmed)
    else setValue(name)
  }
  return (
    <input
      className="title-input"
      value={value}
      aria-label="문서 이름"
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

/** 다운로드 형식 고르기 (Word / 한글). 바깥을 누르거나 Esc 로 닫힌다. */
/** 버전 내용 미리보기 (읽기 전용) */
function PreviewDialog({ version, onClose, onRestore }: {
  version: DocVersionDetail | null
  onClose: () => void
  onRestore: (v: DocVersionSummary) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (version && !d.open) d.showModal()
    else if (!version && d.open) d.close()
  }, [version])
  return (
    <dialog ref={dialog} className="dialog wide doc-preview-dialog" onClose={onClose}>
      {version && (
        <>
          <div className="dialog-head">
            <h2>
              v{version.version_no} 미리보기{' '}
              <span className="muted small">{formatDateTime(version.created_at)}</span>
            </h2>
          </div>
          {version.note && <p className="version-note">{version.note}</p>}
          <div className="doc-preview-body">
            <DocPreview key={version.id} content={version.content} />
          </div>
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={onClose}>
              닫기
            </button>
            <button type="button" className="btn primary" onClick={() => onRestore(version)}>
              이 버전으로 복원
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}

/**
 * 문서 편집기: 서식 있는 글을 쓰고 자동 저장한다. 표 편집과 같은 방식으로
 * '버전 저장'으로 기록을 남기고, 지우면 휴지통으로 간다.
 */
export function DocsPage({ active, openRequest }: { active: boolean; openRequest: OpenRequest | null }) {
  const [docs, setDocs] = useState<DocSummary[]>([])
  const [folders, setFolders] = useState<DocFolder[]>([])
  const [current, setCurrent] = useState<DocDetail | null>(null)
  const currentRef = useRef<DocDetail | null>(null)
  useEffect(() => {
    currentRef.current = current
  }, [current])
  const [html, setHtml] = useState('')
  /** 불러올 때마다 올려서 편집기를 새로 만든다 (실행 취소 기록도 함께 초기화) */
  const [loadSeq, setLoadSeq] = useState(0)
  const [showHistory, setShowHistoryState] = useState(false)
  /** 메모 패널 (기록 패널과 같은 자리라 하나만 연다). 열림/닫힘은 이 브라우저에 기억 */
  const [showMemos, setShowMemos] = useStoredFlag('workroom:doc-memos', false)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [activeMemo, setActiveMemo] = useState<string | null>(null)
  const [focusMemo, setFocusMemo] = useState<string | null>(null)
  const setShowHistory = (next: boolean | ((prev: boolean) => boolean)) =>
    setShowHistoryState((prev) => {
      const v = typeof next === 'function' ? next(prev) : next
      if (v) setShowMemos(false)
      return v
    })
  const toggleMemos = () =>
    setShowMemos((prev) => {
      if (!prev) setShowHistoryState(false)
      return !prev
    })
  const onMemo = useCallback(
    (id: string, created: boolean) => {
      setShowHistoryState(false)
      setShowMemos(true)
      setActiveMemo(id)
      if (created) setFocusMemo(id)
    },
    [setShowMemos],
  )
  const clearFocusMemo = useCallback(() => setFocusMemo(null), [])
  const [versions, setVersions] = useState<DocVersionSummary[]>([])
  const [versionsSeq, setVersionsSeq] = useState(0)
  const [preview, setPreview] = useState<DocVersionDetail | null>(null)
  const [saveOpen, setSaveOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [dragging, setDragging] = useState(false)
  /** 나란히 보기: 오른쪽에 띄운 문서 (null = 닫힘). 이 브라우저에 기억해서 다시 열면 그대로 */
  const [splitId, setSplitIdState] = useState<number | null>(readSplit)
  const [sideDoc, setSideDoc] = useState<DocDetail | null>(null)
  const splitRef = useRef(splitId)
  const setSplitId = useCallback((id: number | null) => {
    splitRef.current = id
    setSplitIdState(id)
    writeSplit(id)
  }, [])
  const importInput = useRef<HTMLInputElement>(null)
  const triedLast = useRef(false)
  const { notify, fail, toastElement } = useToast()

  const refreshDocs = useCallback(() => {
    docsApi.list().then(setDocs).catch(() => {})
  }, [])
  const refreshFolders = useCallback(() => {
    docsApi.listFolders().then(setFolders).catch(() => {})
  }, [])
  const autosave = useAutosave(current?.id ?? null, html, docsApi.saveDraft, refreshDocs)
  const reloadVersions = () => setVersionsSeq((n) => n + 1)

  const load = useCallback(
    (doc: DocDetail) => {
      autosave.reset()
      setCurrent(doc)
      setHtml(doc.content)
      setLoadSeq((n) => n + 1)
      setActiveMemo(null)
      writeLastDoc(doc.id)
    },
    [autosave],
  )

  /** 나란히 보기 자리 바꾸기: 왼쪽 편집기 / 오른쪽 미리보기가 처음 열릴 때 스크롤할 자리 */
  const editorScroll = useRef<HTMLDivElement>(null)
  const [editorStart, setEditorStart] = useState<ScrollAnchor | null>(null)
  const [sideStart, setSideStart] = useState<{ id: number; at: ScrollAnchor } | null>(null)

  const openDoc = useCallback(
    async (id: number, at?: ScrollAnchor | null) => {
      try {
        await autosave.flush()
      } catch (e) {
        fail(e)
        return
      }
      try {
        const doc = await docsApi.get(id)
        // 오른쪽에 보던 문서를 왼쪽에서 열면 자리를 바꾼다 (저장이 끝난 뒤라 오른쪽에 최신 내용이 보인다)
        const prev = currentRef.current
        if (id === splitRef.current) {
          setSplitId(prev && prev.id !== id ? prev.id : null)
          // 왼쪽에서 보던 자리는 오른쪽으로 따라간다
          const left = readAnchor(editorScroll.current)
          setSideStart(prev && left ? { id: prev.id, at: left } : null)
        }
        setEditorStart(at ?? null)
        load(doc)
      } catch (e) {
        fail(e)
      }
    },
    [autosave, load, fail, setSplitId],
  )

  // 화면이 보일 때마다 목록을 새로 읽는다. 처음에는 마지막으로 연 문서를 다시 연다.
  useEffect(() => {
    if (!active) return
    refreshFolders()
    docsApi
      .list()
      .then((list) => {
        setDocs(list)
        if (triedLast.current) return
        triedLast.current = true
        const last = readLastDoc()
        const target = list.find((d) => d.id === last) ?? list[0]
        if (target) void openDoc(target.id)
      })
      .catch(fail)
  }, [active, fail, openDoc, refreshFolders])

  // 전체 검색에서 고른 문서를 연다. 처음 열 때의 '마지막 문서 다시 열기'가 덮어쓰지 않게 먼저 표시한다
  const handledSeq = useRef(0)
  useEffect(() => {
    if (!openRequest || openRequest.seq === handledSeq.current) return
    handledSeq.current = openRequest.seq
    triedLast.current = true
    void openDoc(openRequest.id)
  }, [openRequest, openDoc])

  // 오른쪽 문서 불러오기 (없어졌으면 닫는다)
  useEffect(() => {
    if (splitId === null) return
    let alive = true
    docsApi
      .get(splitId)
      .then((d) => alive && setSideDoc(d))
      .catch(() => alive && setSplitId(null))
    return () => {
      alive = false
      setSideDoc(null)
    }
  }, [splitId, setSplitId])

  const toggleSplit = () => {
    if (splitId !== null) return setSplitId(null)
    const others = docs.filter((d) => d.id !== current?.id)
    const remembered = others.find((d) => d.id === readSplit())
    const pick = remembered ?? others[0]
    if (!pick) return notify('옆에 띄울 다른 문서가 없습니다.', 'error')
    setSplitId(pick.id)
  }

  useEffect(() => {
    if (!showHistory || !current) return
    docsApi.listVersions(current.id).then(setVersions).catch(fail)
  }, [showHistory, current, versionsSeq, fail])

  const onChange = useCallback(
    (next: string) => {
      setHtml(next)
      autosave.schedule()
    },
    [autosave],
  )

  // 새 문서·가져온 문서는 지금 열어 둔 문서와 같은 폴더에 (폴더 메뉴의 '이 폴더에 새 문서'는 그 폴더에)
  const currentFolder = current ? (docs.find((d) => d.id === current.id)?.folder_id ?? null) : null

  const createDoc = async (folderId: number | null = currentFolder) => {
    try {
      await autosave.flush()
      const doc = await docsApi.create(undefined, '', folderId)
      load(doc)
      refreshDocs()
    } catch (e) {
      fail(e)
    }
  }

  const importFile = async (file: File) => {
    const lower = file.name.toLowerCase()
    if (!IMPORT_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      notify('Word(.docx)나 한글(.hwpx, .hwp) 파일만 가져올 수 있습니다.', 'error')
      return
    }
    setImporting(true)
    try {
      await autosave.flush()
      const doc = await docsApi.importFile(file, currentFolder)
      load(doc)
      refreshDocs()
      notify(`'${file.name}'을(를) 가져왔습니다.`)
    } catch (e) {
      fail(e)
    } finally {
      setImporting(false)
    }
  }

  /** 지금 화면의 내용이 서버에 저장된 뒤 Word·한글 파일로 내려받는다 */
  const download = async (format: ExportFormat) => {
    if (!current) return
    try {
      await autosave.flush()
      const a = document.createElement('a')
      a.href = docsApi.exportUrl(current.id, format)
      a.download = ''
      a.click()
    } catch (e) {
      fail(e)
    }
  }

  const rename = async (name: string) => {
    if (!current) return
    try {
      const s = await docsApi.rename(current.id, name)
      setCurrent((c) => (c && c.id === s.id ? { ...c, name: s.name } : c))
      refreshDocs()
    } catch (e) {
      fail(e)
    }
  }

  const deleteDoc = async (d: DocSummary) => {
    if (!confirm(`'${d.name}'을(를) 휴지통으로 옮길까요? 30일 안에는 휴지통에서 되살릴 수 있습니다.`)) return
    try {
      if (current?.id === d.id) {
        await autosave.flush()
        autosave.reset()
      }
      await docsApi.remove(d.id)
      if (splitId === d.id) setSplitId(null)
      if (current?.id === d.id) {
        setCurrent(null)
        setHtml('')
        writeLastDoc(null)
      }
      refreshDocs()
      notify(`'${d.name}'을(를) 휴지통으로 옮겼습니다.`)
    } catch (e) {
      fail(e)
    }
  }

  const moveDoc = async (docId: number, folderId: number | null) => {
    try {
      await docsApi.move(docId, folderId)
      refreshDocs()
      refreshFolders()
    } catch (e) {
      fail(e)
    }
  }

  // 순서 바꾸기: 화면을 먼저 바꾸고 저장한다. 실패하면 서버 순서로 되돌린다.
  const saveLayout = async (folderIds: number[], places: DocPlace[]) => {
    const byId = new Map(docs.map((d) => [d.id, d]))
    setDocs(places.flatMap((x, i) => {
      const d = byId.get(x.id)
      return d ? [{ ...d, folder_id: x.folder_id, position: i }] : []
    }))
    setFolders((fs) => folderIds.flatMap((id, i) => fs.filter((f) => f.id === id).map((f) => ({ ...f, position: i }))))
    try {
      await docsApi.saveLayout(folderIds, places)
    } catch (e) {
      fail(e)
      refreshDocs()
      refreshFolders()
    }
  }

  const createFolder = async (name: string) => {
    try {
      await docsApi.createFolder(name)
      refreshFolders()
    } catch (e) {
      fail(e)
    }
  }

  const renameFolder = async (f: DocFolder, name: string) => {
    try {
      await docsApi.renameFolder(f.id, name)
      refreshFolders()
    } catch (e) {
      fail(e)
    }
  }

  const deleteFolder = async (f: DocFolder) => {
    const n = docs.filter((d) => d.folder_id === f.id).length
    const msg = n
      ? `'${f.name}' 폴더를 지울까요? 안의 문서 ${n}개는 지워지지 않고 '폴더 없음'으로 옮겨집니다.`
      : `'${f.name}' 폴더를 지울까요?`
    if (!confirm(msg)) return
    try {
      await docsApi.removeFolder(f.id)
      refreshFolders()
      refreshDocs()
      notify(`'${f.name}' 폴더를 지웠습니다.`)
    } catch (e) {
      fail(e)
    }
  }

  const saveVersion = async (note: string) => {
    if (!current) return
    try {
      await autosave.flush()
      const v = await docsApi.saveVersion(current.id, note)
      setSaveOpen(false)
      refreshDocs()
      reloadVersions()
      notify(`v${v.version_no}을(를) 저장했습니다.`)
    } catch (e) {
      fail(e)
    }
  }

  const restoreVersion = async (v: DocVersionSummary) => {
    if (!current) return
    if (!confirm(`v${v.version_no}(으)로 복원할까요? 지금 내용은 새 버전으로 남지 않으니, 필요하면 먼저 버전 저장하세요.`)) return
    try {
      await autosave.flush()
      const restored = await docsApi.restoreVersion(v.id)
      load(await docsApi.get(current.id))
      setPreview(null)
      refreshDocs()
      reloadVersions()
      notify(`v${v.version_no}을(를) 복원해 v${restored.version_no}(으)로 저장했습니다.`)
    } catch (e) {
      fail(e)
    }
  }

  const deleteVersion = async (v: DocVersionSummary) => {
    if (!confirm(`v${v.version_no}을(를) 기록에서 지울까요?`)) return
    try {
      await docsApi.deleteVersion(v.id)
      refreshDocs()
      reloadVersions()
    } catch (e) {
      fail(e)
    }
  }

  const showVersion = async (v: DocVersionSummary) => {
    try {
      setPreview(await docsApi.getVersion(v.id))
    } catch (e) {
      fail(e)
    }
  }

  // 인쇄 (메뉴의 'PDF / 인쇄' 또는 Ctrl+P): 이 화면이 보일 때만 문서 본문만 찍히게 한다.
  //   html[data-print=doc] 이 붙어 있는 동안 index.css 의 @media print 규칙이 나머지 화면을 숨긴다.
  //   PDF 로 저장할 때 기본 파일 이름이 되도록 창 제목을 잠시 문서 이름으로 바꾼다.
  useEffect(() => {
    if (!active || !current) return
    const root = document.documentElement
    let savedTitle = document.title
    const before = () => {
      if (root.dataset.print) return // 이미 인쇄 중 (beforeprint 가 두 번 올 때가 있다)
      savedTitle = document.title
      root.dataset.print = 'doc'
      document.title = current.name
    }
    const after = () => {
      if (!root.dataset.print) return
      delete root.dataset.print
      document.title = savedTitle
    }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
      after()
    }
  }, [active, current])

  // Ctrl+S: 버전 저장 (이 화면이 보일 때만)
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 's') return
      e.preventDefault()
      if (current && !document.querySelector('dialog[open]')) setSaveOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, current])

  const summary = current ? docs.find((d) => d.id === current.id) : undefined

  return (
    <div
      className={`app docs ${(showHistory || showMemos) && current ? 'with-history' : ''} ${splitId !== null && current ? 'with-split' : ''}`}
      hidden={!active}
      // 창 어디든 .docx·.hwpx·.hwp 를 끌어다 놓으면 가져오기
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        setDragging(false)
        void importFile(e.dataTransfer.files[0])
      }}
    >
      <aside className="sidebar">
        <button className="btn primary block" onClick={() => void createDoc()}>
          새 문서
        </button>
        <button
          className="btn block"
          disabled={importing}
          title="Word(.docx)나 한글(.hwpx, .hwp) 파일로 새 문서 만들기. 창에 끌어다 놓아도 됩니다."
          onClick={() => importInput.current?.click()}
        >
          {importing ? '가져오는 중…' : 'Word·한글 가져오기'}
        </button>
        <input
          ref={importInput}
          type="file"
          accept={IMPORT_ACCEPT}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void importFile(file)
            e.target.value = ''
          }}
        />
        <DocTree
          docs={docs}
          folders={folders}
          currentId={current?.id ?? null}
          onOpen={(id) => void openDoc(id)}
          onDelete={(d) => void deleteDoc(d)}
          onMove={(id, folderId) => void moveDoc(id, folderId)}
          onCreateFolder={(name) => void createFolder(name)}
          onRenameFolder={(f, name) => void renameFolder(f, name)}
          onDeleteFolder={(f) => void deleteFolder(f)}
          onNewDocIn={(folderId) => void createDoc(folderId)}
          onLayout={(folderIds, places) => void saveLayout(folderIds, places)}
          extraDocItems={(d) =>
            current && d.id !== current.id && d.id !== splitId
              ? [{ label: '옆에 열기 (나란히 보기)', onClick: () => setSplitId(d.id) }]
              : []
          }
        />
      </aside>

      <main className="main">
        {current ? (
          <>
            <header className="toolbar">
              <TitleInput key={current.name} name={current.name} onRename={rename} />
              <span
                className={`status ${autosave.status === 'error' ? 'error' : ''}`}
                title={autosave.status === 'error' ? '서버가 켜져 있는지 확인하세요. 다음 편집 때 다시 시도합니다.' : undefined}
              >
                {summary?.dirty && (
                  <span className="badge warn" title="마지막 버전 이후 바뀐 내용이 있습니다. '버전 저장'으로 기록에 남기세요.">
                    버전 미저장
                  </span>
                )}
                {STATUS_TEXT[autosave.status]}
              </span>
              <div className="toolbar-actions">
                <button
                  className="btn"
                  onClick={toggleSplit}
                  aria-pressed={splitId !== null}
                  title="다른 문서를 오른쪽에 띄워 나란히 봅니다"
                >
                  나란히 보기
                </button>
                <button className="btn" onClick={toggleMemos} aria-pressed={showMemos} title="메모 패널 열기·닫기">
                  메모
                </button>
                <button className="btn" onClick={() => setShowHistory((s) => !s)} aria-pressed={showHistory}>
                  기록
                </button>
                <DownloadMenu
                  items={[
                    ...FORMATS.map((f) => ({ label: f.label, onClick: () => void download(f.id) })),
                    {
                      label: (
                        <>
                          PDF / 인쇄 <span className="muted small">Ctrl+P</span>
                        </>
                      ),
                      title: "인쇄 창에서 'PDF로 저장'을 고르면 PDF 파일이 됩니다",
                      onClick: () => window.print(),
                      divider: true,
                    },
                  ]}
                />
                <button className="btn primary" onClick={() => setSaveOpen(true)} title="Ctrl+S">
                  버전 저장
                </button>
              </div>
            </header>
            <DocEditor
              key={`${current.id}:${loadSeq}`}
              initialContent={html}
              onChange={onChange}
              startAt={editorStart}
              scrollRef={editorScroll}
              onEditor={setEditor}
              onMemo={onMemo}
            />
          </>
        ) : (
          <div className="empty">
            <div className="empty-box">
              <h1>문서</h1>
              <p className="muted">서식 있는 글을 쓰고, 자동 저장과 버전 기록으로 지킵니다.</p>
              <p className="muted small">Word(.docx)나 한글(.hwpx, .hwp) 파일을 이 창에 끌어다 놓으면 가져옵니다.</p>
              <div className="empty-actions">
                <button className="btn primary" onClick={() => void createDoc()}>
                  새 문서 만들기
                </button>
                <button className="btn" onClick={() => importInput.current?.click()}>
                  Word·한글 가져오기
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {splitId !== null && current && (
        <DocSide
          doc={sideDoc && sideDoc.id === splitId ? sideDoc : null}
          choices={docs.filter((d) => d.id !== current.id)}
          folders={folders}
          onPick={setSplitId}
          onSwap={(at) => void openDoc(splitId, at)}
          startAt={sideStart}
          onClose={() => setSplitId(null)}
        />
      )}

      {showMemos && !showHistory && current && editor && !editor.isDestroyed && (
        <DocMemos editor={editor} activeId={activeMemo} onActive={setActiveMemo} focusId={focusMemo} onFocused={clearFocusMemo} />
      )}

      {showHistory && current && (
        <aside className="history">
          <h2 className="section-title">편집 기록</h2>
          <p className="muted small">'버전 저장'을 누를 때마다 여기에 남습니다. 보기로 내용을 확인하고 복원할 수 있습니다.</p>
          <ol className="version-list">
            {versions.map((v, i) => {
              const prev = versions[i + 1]
              const delta = prev ? v.chars - prev.chars : null
              return (
                <li key={v.id}>
                  <div className="version-head">
                    <strong>v{v.version_no}</strong>
                    <span className={`badge kind-${v.kind}`}>{VERSION_KIND[v.kind]}</span>
                    {i === 0 && <span className="badge latest">최신</span>}
                    <time className="muted small" title={formatDateTime(v.created_at)}>
                      {formatRelative(v.created_at)}
                    </time>
                  </div>
                  {v.note && <p className="version-note">{v.note}</p>}
                  <div className="chips">
                    {delta !== null && (
                      <span className="chip">{delta === 0 ? '글자 수 같음' : delta > 0 ? `+${delta.toLocaleString()}자` : `−${(-delta).toLocaleString()}자`}</span>
                    )}
                    <span className="muted small">{v.chars.toLocaleString()}자</span>
                  </div>
                  <div className="version-actions">
                    <button className="btn small" onClick={() => void showVersion(v)}>
                      보기
                    </button>
                    <button className="btn small" onClick={() => void restoreVersion(v)}>
                      복원
                    </button>
                    {FORMATS.map((f) => (
                      <a key={f.id} className="btn small" href={docsApi.versionExportUrl(v.id, f.id)} download title={`이 버전을 ${f.label}로 다운로드`}>
                        {f.id === 'docx' ? 'Word' : '한글'}
                      </a>
                    ))}
                    <button className="btn small danger" onClick={() => void deleteVersion(v)}>
                      삭제
                    </button>
                  </div>
                </li>
              )
            })}
          </ol>
        </aside>
      )}

      <SaveVersionDialog open={saveOpen} onClose={() => setSaveOpen(false)} onSave={saveVersion} />
      <PreviewDialog version={preview} onClose={() => setPreview(null)} onRestore={(v) => void restoreVersion(v)} />
      {dragging && (
        <div className="drop-overlay" onDragLeave={() => setDragging(false)}>Word·한글 파일을 놓으면 새 문서로 가져옵니다
        </div>
      )}
      {toastElement}
    </div>
  )
}
