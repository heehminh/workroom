import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { api, isExcel, type TableFormat } from '../api/client'
import { DataGrid } from '../components/DataGrid'
import { DiffDialog, type DiffRequest } from '../components/DiffDialog'
import { HistoryPanel } from '../components/HistoryPanel'
import { ReplaceDialog } from '../components/ReplaceDialog'
import { SaveVersionDialog } from '../components/SaveVersionDialog'
import { SheetPickerDialog } from '../components/SheetPickerDialog'
import { Sidebar } from '../components/Sidebar'
import { Toolbar } from '../components/Toolbar'
import { useAutosave } from '../hooks/useAutosave'
import { useToast } from '../hooks/useToast'
import { useTable, type TableAction } from '../hooks/useTable'
import { planReplace, type ReplaceOptions } from '../lib/replace'
import type { FileDetail, FileSummary, OpenRequest, SheetInfo, TableData, VersionDetail, VersionSummary } from '../types'

const LAST_FILE_KEY = 'workroom:last-file'

/** 표 밖의 입력칸(파일 이름, 검색 등)에 입력 중인지 */
function isTypingOutsideGrid(): boolean {
  const el = document.activeElement
  const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
  return typing && !el.closest('.grid-wrap')
}

export function CsvEditor({ active, openRequest }: { active: boolean; openRequest: OpenRequest | null }) {
  const [files, setFiles] = useState<FileSummary[]>([])
  const [current, setCurrent] = useState<FileDetail | null>(null)
  const { table, dispatch, canUndo, canRedo } = useTable()
  const [versions, setVersions] = useState<VersionSummary[]>([])
  const [latest, setLatest] = useState<TableData | null>(null) // 마지막 버전 내용 (강조 기준)
  const [compare, setCompare] = useState<VersionDetail | null>(null) // 사용자가 고른 비교 버전
  const [dirty, setDirty] = useState(false)
  const [query, setQuery] = useState('')
  const [loadSeq, setLoadSeq] = useState(0)
  const [saveOpen, setSaveOpen] = useState(false)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [diff, setDiff] = useState<DiffRequest | null>(null)
  // 좁은 화면에서는 기록 패널이 표 위에 겹쳐 뜨므로 처음엔 닫아 둔다 (index.css 의 1100px 기준과 같게)
  const [showHistory, setShowHistory] = useState(() => window.innerWidth > 1100)
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const { notify, fail, toastElement } = useToast()

  const refreshFiles = useCallback(() => {
    api.listFiles().then(setFiles).catch(fail)
  }, [fail])

  const autosave = useAutosave(current?.id ?? null, table, api.saveDraft, refreshFiles)
  const { schedule } = autosave

  /** 사용자 편집: 표를 바꾸고 자동 저장을 예약한다. */
  const edit = useCallback(
    (action: TableAction) => {
      dispatch(action)
      schedule()
      setDirty(true)
    },
    [dispatch, schedule],
  )

  /** 서버에서 파일을 다시 읽어 화면에 올린다 (대기 중인 자동 저장은 버린다). */
  const loadFile = useCallback(
    async (id: number) => {
      const [file, vs] = await Promise.all([api.getFile(id), api.listVersions(id)])
      const latestVersion = vs.length ? await api.getVersion(vs[0].id) : null
      autosave.reset()
      setCurrent(file)
      dispatch({ type: 'load', data: { headers: file.headers, rows: file.rows, marks: file.marks } })
      setVersions(vs)
      setLatest(latestVersion)
      setCompare(null)
      setDirty(file.dirty)
      setQuery('')
      setLoadSeq((n) => n + 1)
      try {
        localStorage.setItem(LAST_FILE_KEY, String(id))
      } catch {
        /* 저장소 사용 불가 */
      }
    },
    [autosave, dispatch],
  )

  /** 현재 편집 내용을 먼저 저장한 뒤 다른 파일을 연다. */
  const openFile = useCallback(
    async (id: number) => {
      try {
        await autosave.flush()
      } catch {
        if (!confirm('현재 편집 내용을 저장하지 못했습니다. 그래도 이동할까요?')) return
      }
      try {
        await loadFile(id)
      } catch (e) {
        fail(e)
      }
    },
    [autosave, loadFile, fail],
  )

  // 전체 검색에서 고른 파일을 연다. 셀·머리글에서 찾았으면 표 검색칸에 검색어를 넣어 그 행만 보이게
  const openedByRequest = useRef(false)
  const handledSeq = useRef(0)
  useEffect(() => {
    if (!openRequest || openRequest.seq === handledSeq.current) return
    handledSeq.current = openRequest.seq
    openedByRequest.current = true
    const { id, query: q } = openRequest
    void (async () => {
      if (current?.id !== id) await openFile(id)
      setQuery(q)
    })()
  }, [openRequest, current, openFile])

  // 휴지통 탭에서 복원했을 수 있으니, 이 화면으로 돌아올 때 파일 목록을 다시 읽는다
  useEffect(() => {
    if (active) refreshFiles()
  }, [active, refreshFiles])

  // 첫 화면: 파일 목록을 읽고 마지막으로 보던 파일을 연다
  useEffect(() => {
    api
      .listFiles()
      .then((list) => {
        setFiles(list)
        let lastId: number | null = null
        try {
          lastId = Number(localStorage.getItem(LAST_FILE_KEY)) || null
        } catch {
          /* 무시 */
        }
        const target = list.find((f) => f.id === lastId) ?? list[0]
        // 그사이 검색 결과로 다른 파일을 열었으면 덮어쓰지 않는다
        if (target && !openedByRequest.current) return loadFile(target.id)
      })
      .catch(fail)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 시트가 여러 개인 엑셀 파일: 고를 때까지 들고 있는다
  const [sheetPick, setSheetPick] = useState<{ file: File; fileName: string; sheets: SheetInfo[] } | null>(null)

  const upload = async (file: File, sheet?: string) => {
    setUploading(true)
    try {
      await autosave.flush().catch(() => {})
      if (sheet === undefined && isExcel(file.name)) {
        const sheets = await api.listSheets(file)
        if (sheets.length > 1) {
          setSheetPick({ file, fileName: file.name, sheets })
          return
        }
      }
      const created = await api.uploadFile(file, sheet)
      refreshFiles()
      await loadFile(created.id)
      const kind = created.encoding === 'xlsx' ? '엑셀' : created.encoding
      notify(`'${created.name}' 업로드 완료 (${created.row_count.toLocaleString()}행, ${kind})`)
    } catch (e) {
      fail(e)
    } finally {
      setUploading(false)
    }
  }

  const deleteFile = async (f: FileSummary) => {
    const msg = `'${f.name}'을(를) 휴지통으로 옮길까요?\n편집 기록도 함께 옮겨지고, 휴지통에서 30일 안에 복원할 수 있습니다.`
    if (!confirm(msg)) return
    try {
      if (f.id === current?.id) autosave.reset()
      await api.deleteFile(f.id)
      const list = await api.listFiles()
      setFiles(list)
      notify(`'${f.name}'을(를) 휴지통으로 옮겼습니다.`)
      if (f.id === current?.id) {
        if (list[0]) await loadFile(list[0].id)
        else {
          setCurrent(null)
          setVersions([])
          dispatch({ type: 'load', data: { headers: [], rows: [], marks: [] } })
        }
      }
    } catch (e) {
      fail(e)
    }
  }

  const saveVersion = async (note: string) => {
    if (!current) return
    const snapshot: TableData = table
    try {
      await autosave.flush()
      const v = await api.saveVersion(current.id, note)
      setLatest(snapshot)
      setDirty(false)
      setSaveOpen(false)
      setVersions(await api.listVersions(current.id))
      refreshFiles()
      notify(`v${v.version_no} 저장됨`)
    } catch (e) {
      fail(e)
    }
  }

  const restoreVersion = async (v: VersionSummary) => {
    if (!current) return
    const warn = dirty ? '\n버전으로 저장하지 않은 현재 변경사항은 사라집니다.' : ''
    if (!confirm(`v${v.version_no} 내용으로 되돌릴까요?${warn}`)) return
    try {
      autosave.reset()
      const restored = await api.restoreVersion(v.id)
      await loadFile(current.id)
      refreshFiles()
      notify(`v${v.version_no}을(를) 복원해 v${restored.version_no}로 기록했습니다.`)
    } catch (e) {
      fail(e)
    }
  }

  const deleteVersion = async (v: VersionSummary) => {
    if (!current) return
    if (!confirm(`v${v.version_no} 기록을 삭제할까요? 되돌릴 수 없습니다.`)) return
    try {
      await api.deleteVersion(v.id)
      const vs = await api.listVersions(current.id)
      setVersions(vs)
      if (compare?.id === v.id) setCompare(null)
      if (versions[0]?.id === v.id) setLatest(vs.length ? await api.getVersion(vs[0].id) : null)
      refreshFiles()
    } catch (e) {
      fail(e)
    }
  }

  const compareWith = async (v: VersionSummary | null) => {
    try {
      setCompare(v ? await api.getVersion(v.id) : null)
    } catch (e) {
      fail(e)
    }
  }

  const showChanges = async (v: VersionSummary, prev: VersionSummary) => {
    try {
      const [after, before] = await Promise.all([api.getVersion(v.id), api.getVersion(prev.id)])
      setDiff({ title: `v${prev.version_no} → v${v.version_no}`, before, after })
    } catch (e) {
      fail(e)
    }
  }

  const showUnsaved = () => {
    const base = latest ?? { headers: [], rows: [], marks: [] }
    const title = versions[0] ? `v${versions[0].version_no} → 현재 편집본` : '현재 편집본'
    setDiff({ title, before: base, after: table })
  }

  const rename = async (name: string) => {
    if (!current) return
    try {
      const updated = await api.renameFile(current.id, name)
      setCurrent({ ...current, name: updated.name })
      refreshFiles()
    } catch (e) {
      fail(e)
    }
  }

  const download = async (format: TableFormat) => {
    if (!current) return
    try {
      await autosave.flush()
      const a = document.createElement('a')
      a.href = api.fileExportUrl(current.id, format)
      a.download = ''
      a.click()
    } catch (e) {
      fail(e)
    }
  }

  // 단축키 (이 화면이 보일 때만)
  //   Ctrl+S: 버전 저장, Ctrl+H: 찾아 바꾸기
  //   Ctrl+Z: 실행 취소, Ctrl+Y / Ctrl+Shift+Z: 다시 실행
  //     표 밖의 입력칸(파일 이름, 검색)에서는 그 칸의 기본 동작을 그대로 둔다.
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 's' || key === 'h') {
        e.preventDefault()
        if (current && !document.querySelector('dialog[open]')) (key === 's' ? setSaveOpen : setReplaceOpen)(true)
        return
      }
      if (key !== 'z' && key !== 'y') return
      if (!current || document.querySelector('dialog[open]') || isTypingOutsideGrid()) return
      e.preventDefault()
      edit({ type: key === 'y' || e.shiftKey ? 'redo' : 'undo' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, current, edit])

  const replaceAll = (opts: ReplaceOptions): number => {
    const plan = planReplace(table.rows, opts)
    if (plan.cells.length) edit({ type: 'setCells', cells: plan.cells })
    return plan.occurrences
  }

  // 창 어디든 CSV·엑셀 파일을 끌어다 놓으면 업로드
  const dragProps = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      setDragging(true)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setDragging(false)
      const file = e.dataTransfer.files[0]
      if (file) void upload(file)
    },
  }

  return (
    <div className={`app ${showHistory && current ? 'with-history' : ''}`} hidden={!active} {...dragProps}>
      <Sidebar
        files={files}
        currentId={current?.id ?? null}
        uploading={uploading}
        onUpload={upload}
        onOpen={openFile}
        onDelete={deleteFile}
      />

      <main className="main">
        {current ? (
          <>
            <Toolbar
              name={current.name}
              query={query}
              status={autosave.status}
              dirty={dirty}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={() => edit({ type: 'undo' })}
              onRedo={() => edit({ type: 'redo' })}
              showHistory={showHistory}
              onRename={rename}
              onQuery={setQuery}
              onDownload={download}
              onReplace={() => setReplaceOpen(true)}
              onSaveVersion={() => setSaveOpen(true)}
              onToggleHistory={() => setShowHistory((s) => !s)}
              onShowUnsaved={showUnsaved}
            />
            {compare && (
              <div className="banner">
                <span>
                  <strong>v{compare.version_no}</strong>과(와) 비교 중 — 달라진 셀 모서리에 주황색 표시가 됩니다.
                </span>
                <button className="btn small" onClick={() => setCompare(null)}>
                  비교 해제
                </button>
              </div>
            )}
            <DataGrid
              key={`${current.id}-${loadSeq}`}
              headers={table.headers}
              rows={table.rows}
              marks={table.marks}
              baseline={compare ?? latest}
              query={query}
              dispatch={edit}
              layoutKey={`workroom:layout:${current.id}`}
            />
          </>
        ) : (
          <div className="empty">
            <div className="empty-box">
              <h1>CSV·엑셀 파일을 올려 주세요</h1>
              <p className="muted">
                파일을 이 창에 끌어다 놓거나 왼쪽의 <strong>CSV·엑셀 업로드</strong> 버튼을 누르세요.
                <br />
                CSV 는 UTF-8 / EUC-KR 인코딩과 쉼표·세미콜론·탭 구분자를 자동으로 인식합니다.
                <br />
                엑셀(.xlsx)은 시트가 여러 개면 하나를 골라 가져옵니다.
              </p>
            </div>
          </div>
        )}
      </main>

      {current && showHistory && (
        <HistoryPanel
          versions={versions}
          compareId={compare?.id ?? null}
          onCompare={compareWith}
          onRestore={restoreVersion}
          onDelete={deleteVersion}
          onShowChanges={showChanges}
        />
      )}

      <DiffDialog request={diff} onClose={() => setDiff(null)} />

      <SheetPickerDialog
        pick={sheetPick}
        onClose={() => setSheetPick(null)}
        onPick={(name) => {
          const file = sheetPick?.file
          setSheetPick(null)
          if (file) void upload(file, name)
        }}
      />
      <SaveVersionDialog open={saveOpen} onClose={() => setSaveOpen(false)} onSave={saveVersion} />
      <ReplaceDialog
        open={replaceOpen}
        headers={table.headers}
        rows={table.rows}
        onClose={() => setReplaceOpen(false)}
        onReplaceAll={replaceAll}
      />

      {dragging && <div className="drop-overlay" onDragLeave={() => setDragging(false)}>여기에 놓으면 업로드합니다</div>}
      {toastElement}
    </div>
  )
}
