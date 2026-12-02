import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useGridLayout } from '../hooks/useGridLayout'
import { indexAfterMove } from '../lib/array'
import type { TableAction } from '../hooks/useTable'
import { parseTsv, toTsv } from '../lib/clipboard'
import { computeView, isActiveFilter, sortIndices, type ColumnFilter, type SortSpec } from '../lib/view'
import { FilterPopover } from './FilterPopover'
import { MARK_COLORS, type MarkColor } from '../lib/marks'
import type { TableData } from '../types'

const PAGE_SIZE = 100

/** 화면(현재 페이지) 기준 셀 위치. pos = 페이지 안에서 몇 번째 행인지 */
interface CellPos {
  pos: number
  col: number
}

/**
 * 선택 범위: anchor 에서 focus 까지의 사각형. 행 전체 선택은 col 을 0 ~ Infinity 로 둔다.
 * all 이면 pos 가 현재 페이지가 아니라 보이는 전체 행(모든 페이지) 기준이다 — 열 전체 선택에 쓴다.
 */
interface Selection {
  anchor: CellPos
  focus: CellPos
  all?: boolean
}

/** 0 → A, 25 → Z, 26 → AA (엑셀식 열 이름) */
function columnLetter(c: number): string {
  let s = ''
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

interface Props {
  headers: string[]
  rows: string[][]
  marks: string[][]
  /** 이 표와 다른 셀을 "바뀐 셀"로 표시한다 (기본: 마지막 저장 버전). */
  baseline: TableData | null
  query: string
  dispatch: Dispatch<TableAction>
  /** 열 너비·첫 열 고정 설정을 기억할 localStorage 키 (파일마다 다르게) */
  layoutKey: string
}

/** 너비를 정한 열의 스타일. 정하지 않았으면 내용에 맞춘다 */
function widthStyle(width: number | null | undefined): CSSProperties | undefined {
  return width ? { width, minWidth: width, maxWidth: width } : undefined
}

export function DataGrid({ headers, rows, marks, baseline, query, dispatch, layoutKey }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const { layout, setWidth, removeColumn, moveColumn: moveLayoutColumn, setFreeze } = useGridLayout(layoutKey)

  // ---- 열 필터와 정렬 (보기만 바꾼다. "정렬 적용"을 눌러야 데이터 순서가 바뀐다)
  const [filters, setFilters] = useState<Record<number, ColumnFilter>>({})
  const [sort, setSort] = useState<SortSpec | null>(null)
  const [filterEdit, setFilterEdit] = useState<{ col: number; x: number; y: number } | null>(null)
  // 열이 추가·삭제되면 열 번호가 어긋나므로 정렬·필터를 지운다
  const [structWidth, setStructWidth] = useState(headers.length)
  if (structWidth !== headers.length) {
    setStructWidth(headers.length)
    setFilters({})
    setSort(null)
    setFilterEdit(null)
  }
  const activeFilterCount = Object.values(filters).filter(isActiveFilter).length

  // 화면에 보일 행 번호 목록 (검색어 + 열 필터 + 정렬).
  // 셀을 고칠 때마다 다시 계산하면 편집 중인 행이 사라지거나 자리를 옮기므로,
  // 조건이나 행 개수가 바뀔 때만 다시 계산한다.
  const viewSpec = JSON.stringify([query, filters, sort])
  const [view, setView] = useState(() => ({
    spec: viewSpec,
    length: rows.length,
    visible: computeView(rows, query, filters, sort),
  }))
  let visible = view.visible
  if (view.spec !== viewSpec || view.length !== rows.length) {
    visible = computeView(rows, query, filters, sort)
    setView({ spec: viewSpec, length: rows.length, visible })
  }

  // 조건이 바뀌면 첫 페이지로
  const [paging, setPaging] = useState({ spec: viewSpec, page: 0 })
  const page = paging.spec === viewSpec ? paging.page : 0
  const setPage = (p: number) => setPaging({ spec: viewSpec, page: p })

  const closeFilter = useCallback(() => setFilterEdit(null), [])

  // ---- 열 구조 바꾸기 (너비·정렬·필터도 함께 맞춘다)
  const deleteColumn = (c: number) => {
    const hasData = rows.some((r) => r[c] !== '')
    if (hasData && !confirm(`'${headers[c] || `${c + 1}번째 열`}' 열을 삭제할까요?`)) return
    dispatch({ type: 'deleteColumn', col: c })
    removeColumn(c)
  }

  const moveColumn = (from: number, to: number) => {
    if (to < 0 || to >= headers.length) return
    dispatch({ type: 'moveColumn', from, to })
    moveLayoutColumn(from, to, headers.length)
    setFilters((all) => {
      const next: Record<number, ColumnFilter> = {}
      for (const [col, f] of Object.entries(all)) next[indexAfterMove(Number(col), from, to)] = f
      return next
    })
    setSort((s) => s && { ...s, col: indexAfterMove(s.col, from, to) })
    setSel(null)
  }

  // 머리글 오른쪽 경계를 끌어서 너비 조절
  const startResize = (e: ReactPointerEvent<HTMLDivElement>, col: number) => {
    e.preventDefault()
    const handle = e.currentTarget
    const startX = e.clientX
    const startWidth = (handle.parentElement as HTMLElement).getBoundingClientRect().width
    handle.setPointerCapture(e.pointerId)
    const onMove = (ev: PointerEvent) => setWidth(col, startWidth + ev.clientX - startX)
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove)
      handle.removeEventListener('pointerup', onUp)
    }
    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('pointerup', onUp)
  }

  const cycleSort = (col: number) =>
    setSort((s) => (s?.col !== col ? { col, dir: 'asc' } : s.dir === 'asc' ? { col, dir: 'desc' } : null))

  const applySortToData = () => {
    if (!sort) return
    dispatch({ type: 'reorderRows', order: sortIndices(rows, rows.map((_, i) => i), sort) })
    setSort(null)
  }

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)
  const pageRows = visible.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  // ---- 셀 선택 (강조 색을 칠할 범위). 페이지나 검색어가 바뀌면 선택을 지운다.
  const [sel, setSel] = useState<Selection | null>(null)
  const viewKey = `${viewSpec}|${safePage}`
  const [selKey, setSelKey] = useState(viewKey)
  if (selKey !== viewKey) {
    setSelKey(viewKey)
    // 열 전체 선택은 페이지만 넘길 때는 유지한다
    const onlyPageChanged = selKey.slice(0, selKey.lastIndexOf('|')) === viewSpec
    if (!(sel?.all && onlyPageChanged)) setSel(null)
  }

  /** 선택 위치(pos)가 가리키는 행 목록: 현재 페이지 또는 (열 전체 선택이면) 보이는 모든 행 */
  const selRows = sel?.all ? visible : pageRows
  const rect = sel && {
    r1: Math.min(sel.anchor.pos, sel.focus.pos),
    r2: Math.min(Math.max(sel.anchor.pos, sel.focus.pos), selRows.length - 1),
    c1: Math.min(sel.anchor.col, sel.focus.col),
    c2: Math.min(Math.max(sel.anchor.col, sel.focus.col), headers.length - 1),
  }
  const selectedCount = rect ? Math.max(0, rect.r2 - rect.r1 + 1) * Math.max(0, rect.c2 - rect.c1 + 1) : 0
  /** 화면의 페이지 안 위치를 선택 좌표로 바꿀 때 더할 값 */
  const selOffset = sel?.all ? safePage * PAGE_SIZE : 0
  const isColumnSelected = (c: number) =>
    !!sel?.all && !!rect && rect.r1 === 0 && rect.r2 === visible.length - 1 && c >= rect.c1 && c <= rect.c2

  // 셀에 포커스가 가면 그 셀 하나를 선택
  const onCellFocus = useCallback((pos: number, col: number) => {
    setSel({ anchor: { pos, col }, focus: { pos, col } })
  }, [])

  // Shift+클릭: 기존 선택에서 그 셀까지 범위를 늘린다 (포커스는 옮기지 않음)
  const onCellMouseDown = useCallback((e: MouseEvent, pos: number, col: number) => {
    if (!e.shiftKey) return
    e.preventDefault()
    setSel((prev) => ({ anchor: prev && !prev.all ? prev.anchor : { pos, col }, focus: { pos, col } }))
  }, [])

  // 행 번호 클릭: 행 전체 선택 (Shift+클릭이면 여러 행)
  const onRowSelect = useCallback((e: MouseEvent, pos: number) => {
    const shift = e.shiftKey
    setSel((prev) => ({
      anchor: { pos: shift && prev && !prev.all ? prev.anchor.pos : pos, col: 0 },
      focus: { pos, col: Infinity },
    }))
  }, [])

  // 열 머리(A, B, C…) 클릭: 열 전체 선택 — 모든 페이지의 보이는 행 (Shift+클릭이면 여러 열)
  const onColSelect = useCallback((e: MouseEvent, col: number) => {
    const shift = e.shiftKey
    setSel((prev) => ({
      anchor: { pos: 0, col: shift && prev ? prev.anchor.col : col },
      focus: { pos: Infinity, col },
      all: true,
    }))
  }, [])

  const applyMark = (color: MarkColor) => {
    if (!rect || !selectedCount) return
    const cells: [number, number][] = []
    for (let p = rect.r1; p <= rect.r2; p++) {
      for (let c = rect.c1; c <= rect.c2; c++) cells.push([selRows[p], c])
    }
    dispatch({ type: 'setMarks', cells, color })
  }

  // Alt+1~5: 강조 색 칠하기, Alt+0: 강조 지우기.
  // 행 번호를 클릭하면 셀에서 포커스가 빠지므로 창 전체에서 키를 받는다.
  const applyMarkRef = useRef(applyMark)
  useLayoutEffect(() => {
    applyMarkRef.current = applyMark
  })
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || !/^Digit[0-5]$/.test(e.code)) return
      if (document.querySelector('dialog[open]')) return
      if (!container.current?.offsetParent) return // 표가 화면에 안 보이면 (다른 탭) 무시
      e.preventDefault()
      const n = Number(e.code.slice(5))
      applyMarkRef.current(n === 0 ? '' : MARK_COLORS[n - 1].id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---- 클립보드: 범위 복사·잘라내기·붙여넣기, Delete 로 범위 지우기
  // 행 번호를 클릭하면 포커스가 셀 밖으로 나가므로 문서 전체에서 받고, 최신 값은 ref 로 읽는다.
  // selRows: 선택 좌표가 가리키는 행 / selStart: 그 첫 행이 visible 에서 몇 번째인지
  const selStart = sel?.all ? 0 : safePage * PAGE_SIZE
  const live = useRef({ rect, selRows, visible, selStart, all: !!sel?.all, rows, selectedCount, dispatch })
  useLayoutEffect(() => {
    live.current = { rect, selRows, visible, selStart, all: !!sel?.all, rows, selectedCount, dispatch }
  })
  useEffect(() => {
    /** 표가 보이고, 포커스가 셀이거나 아무 입력칸도 아닐 때만 표가 처리한다 */
    const gridOwnsKeys = () => {
      if (!container.current?.offsetParent || document.querySelector('dialog[open]')) return false
      const el = document.activeElement
      if (el instanceof HTMLTextAreaElement && el.classList.contains('cell')) return true
      return !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
    }
    const focusedCell = () => {
      const el = document.activeElement
      return el instanceof HTMLTextAreaElement && el.classList.contains('cell') ? el : null
    }
    const selectedCells = () => {
      const { rect: r, selRows: pr } = live.current
      const cells: [number, number][] = []
      if (!r) return cells
      for (let pos = r.r1; pos <= r.r2; pos++) for (let c = r.c1; c <= r.c2; c++) cells.push([pr[pos], c])
      return cells
    }
    const clearSelection = () =>
      live.current.dispatch({ type: 'setCells', cells: selectedCells().map(([r, c]) => [r, c, ''] as [number, number, string]) })

    const copy = (e: ClipboardEvent, cut: boolean) => {
      const { rect: r, selRows: pr, rows: data, selectedCount: count } = live.current
      if (!r || !count || !gridOwnsKeys()) return
      const cellEl = focusedCell()
      // 셀 하나에서 글자 일부를 골랐으면 브라우저 기본 동작 (그 글자만 복사)
      if (count === 1 && cellEl && cellEl.selectionStart !== cellEl.selectionEnd) return
      const values: string[][] = []
      for (let pos = r.r1; pos <= r.r2; pos++) values.push(data[pr[pos]].slice(r.c1, r.c2 + 1))
      e.clipboardData?.setData('text/plain', toTsv(values))
      e.preventDefault()
      if (cut) clearSelection()
    }
    const onCopy = (e: ClipboardEvent) => copy(e, false)
    const onCut = (e: ClipboardEvent) => copy(e, true)

    const onPaste = (e: ClipboardEvent) => {
      const { rect: r, visible: vis, selStart: startIndex, all, selectedCount: count, dispatch: send } = live.current
      const text = e.clipboardData?.getData('text/plain')
      if (!r || !count || text == null || !gridOwnsKeys()) return
      const block = parseTsv(text)
      if (block.length === 1 && block[0].length === 1) {
        // 값 하나: 셀 하나에 붙일 땐 기본 동작(커서 위치에 끼워 넣기), 여러 칸을 골랐으면 전부 채운다
        if (count === 1 && focusedCell()) return
        e.preventDefault()
        send({ type: 'setCells', cells: selectedCells().map(([row, c]) => [row, c, block[0][0]] as [number, number, string]) })
        return
      }
      e.preventDefault()
      // 화면에 보이는 행 순서대로 붙인다 (검색으로 걸러진 행은 건너뜀). 모자라면 표 끝에 행을 만든다.
      const start = startIndex + r.r1
      const targets = block.map((_, i) => vis[start + i] ?? -1)
      send({ type: 'pasteBlock', rows: targets, col: r.c1, values: block })
      const width = Math.max(...block.map((line) => line.length))
      setSel({ anchor: { pos: r.r1, col: r.c1 }, focus: { pos: r.r1 + block.length - 1, col: r.c1 + width - 1 }, all })
    }

    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      if (live.current.selectedCount <= 1 || !gridOwnsKeys()) return
      e.preventDefault()
      clearSelection()
    }

    document.addEventListener('copy', onCopy)
    document.addEventListener('cut', onCut)
    document.addEventListener('paste', onPaste)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('cut', onCut)
      document.removeEventListener('paste', onPaste)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  // Enter: 아래 칸 / Shift+Enter: 위 칸 / Alt+Enter: 셀 안 줄바꿈 / Esc: 편집 끝내기
  // (행 컴포넌트 memo 가 유지되도록 참조가 바뀌지 않는 함수로 만든다)
  const onCellKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      const el = e.currentTarget
      const pos = Number(el.dataset.pos)
      const row = Number(el.dataset.row)
      const col = Number(el.dataset.col)
      if (e.key === 'Enter' && e.altKey) {
        e.preventDefault()
        const { selectionStart: start, selectionEnd: end, value } = el
        dispatch({ type: 'editCell', row, col, value: value.slice(0, start) + '\n' + value.slice(end) })
        requestAnimationFrame(() => el.setSelectionRange(start + 1, start + 1))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const target = pos + (e.shiftKey ? -1 : 1)
        container.current
          ?.querySelector<HTMLTextAreaElement>(`textarea[data-pos="${target}"][data-col="${col}"]`)
          ?.focus()
      } else if (e.key === 'Escape') {
        el.blur()
      }
    },
    [dispatch],
  )

  const baseHeaders = baseline?.headers
  const isHeaderChanged = (c: number) => !!baseHeaders && headers[c] !== baseHeaders[c]

  return (
    <div className="grid-wrap">
      <div className="mark-bar">
        <span className="mark-bar-label">강조</span>
        {MARK_COLORS.map((m, i) => (
          <button
            key={m.id}
            className={`swatch mark-${m.id}`}
            title={`${m.label} (Alt+${i + 1})`}
            aria-label={`${m.label}으로 강조`}
            disabled={!selectedCount}
            // 버튼을 눌러도 편집 중인 셀의 포커스가 유지되게
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyMark(m.id)}
          />
        ))}
        <button
          className="btn small"
          title="강조 지우기 (Alt+0)"
          disabled={!selectedCount}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyMark('')}
        >
          지우기
        </button>
        <span className="muted small mark-bar-hint">
          {selectedCount > 1
            ? `${selectedCount.toLocaleString()}개 셀 선택됨`
            : 'Shift+클릭으로 범위 선택 · 행 번호·열 머리(A, B…) 클릭으로 행·열 선택 · Ctrl+C/X/V 로 범위 복사·붙여넣기'}
        </span>
        <label className="freeze-toggle small" title="가로로 스크롤해도 첫 번째 열이 보이게 고정">
          <input type="checkbox" checked={layout.freeze} onChange={(e) => setFreeze(e.target.checked)} /> 첫 열 고정
        </label>
      </div>

      {(sort || activeFilterCount > 0) && (
        <div className="view-bar">
          <span>
            {sort && (
              <>
                정렬: <strong>{headers[sort.col] || `${sort.col + 1}번째 열`}</strong> {sort.dir === 'asc' ? '오름차순' : '내림차순'}
              </>
            )}
            {sort && activeFilterCount > 0 && ' · '}
            {activeFilterCount > 0 && (
              <>
                필터 <strong>{activeFilterCount}개</strong> 적용 중 ({visible.length.toLocaleString()}행 표시)
              </>
            )}
          </span>
          {sort && (
            <button className="btn small" onClick={applySortToData} title="보이는 순서대로 실제 데이터의 행 순서를 바꿉니다">
              정렬 순서를 데이터에 적용
            </button>
          )}
          <button
            className="btn small"
            onClick={() => {
              setSort(null)
              setFilters({})
            }}
          >
            모두 해제
          </button>
        </div>
      )}

      <div className="grid-scroll" ref={container}>
        <table className="grid">
          <thead>
            <tr>
              <th
                className="rownum corner"
                title="클릭: 표 전체 선택"
                onClick={() => setSel({ anchor: { pos: 0, col: 0 }, focus: { pos: Infinity, col: Infinity }, all: true })}
              >
                #
              </th>
              {headers.map((h, c) => (
                <th
                  key={c}
                  className={
                    [isHeaderChanged(c) && 'changed', layout.freeze && c === 0 && 'frozen', isColumnSelected(c) && 'col-selected']
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                  style={widthStyle(layout.widths[c])}
                >
                  <button
                    type="button"
                    className="col-select"
                    title="클릭: 열 전체 선택 (Shift+클릭: 여러 열)"
                    aria-label={`${h || c + 1} 열 선택`}
                    onClick={(e) => onColSelect(e, c)}
                  >
                    {columnLetter(c)}
                  </button>
                  <div className="th-inner">
                    <input
                      className="header-input"
                      value={h}
                      aria-label={`${c + 1}번째 열 이름`}
                      onChange={(e) => dispatch({ type: 'editHeader', col: c, value: e.target.value })}
                    />
                    <button
                      className={`icon-btn view-btn${sort?.col === c ? ' on' : ''}`}
                      title="정렬 (오름차순 → 내림차순 → 해제)"
                      aria-label={`${h || c + 1} 열 정렬`}
                      onClick={() => cycleSort(c)}
                    >
                      {sort?.col === c ? (sort.dir === 'asc' ? '▲' : '▼') : '⇅'}
                    </button>
                    <button
                      className={`icon-btn view-btn${isActiveFilter(filters[c]) ? ' on' : ''}`}
                      title="필터"
                      aria-label={`${h || c + 1} 열 필터`}
                      onClick={(e) => {
                        const r = e.currentTarget.getBoundingClientRect()
                        setFilterEdit({ col: c, x: r.left, y: r.bottom + 4 })
                      }}
                    >
                      ⏷
                    </button>
                    <span className="col-tools">
                      <button
                        className="icon-btn"
                        title="왼쪽으로 옮기기"
                        aria-label={`${h || c + 1} 열 왼쪽으로`}
                        disabled={c === 0}
                        onClick={() => moveColumn(c, c - 1)}
                      >
                        ‹
                      </button>
                      <button
                        className="icon-btn"
                        title="오른쪽으로 옮기기"
                        aria-label={`${h || c + 1} 열 오른쪽으로`}
                        disabled={c === headers.length - 1}
                        onClick={() => moveColumn(c, c + 1)}
                      >
                        ›
                      </button>
                      <button
                        className="icon-btn danger"
                        title="열 삭제"
                        aria-label={`${h || c + 1} 열 삭제`}
                        onClick={() => deleteColumn(c)}
                      >
                        ×
                      </button>
                    </span>
                  </div>
                  <div
                    className="col-resizer"
                    title="끌어서 너비 조절 · 더블클릭하면 자동 너비"
                    onPointerDown={(e) => startResize(e, c)}
                    onDoubleClick={() => setWidth(c, null)}
                  />
                </th>
              ))}
              <th className="add-col">
                <button className="icon-btn" title="열 추가" onClick={() => dispatch({ type: 'addColumn' })}>
                  +
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((rowIndex, pos) => {
              const inSel = !!rect && pos + selOffset >= rect.r1 && pos + selOffset <= rect.r2
              return (
                <GridRow
                  key={rowIndex}
                  pos={pos}
                  rowIndex={rowIndex}
                  row={rows[rowIndex]}
                  marks={marks[rowIndex]}
                  baseRow={baseline ? (baseline.rows[rowIndex] ?? null) : undefined}
                  baseMarks={baseline?.marks[rowIndex]}
                  baseWidth={baseHeaders?.length ?? 0}
                  selFrom={inSel ? rect.c1 : -1}
                  selTo={inSel ? rect.c2 : -1}
                  widths={layout.widths}
                  freeze={layout.freeze}
                  dispatch={dispatch}
                  onKeyDown={onCellKeyDown}
                  onCellFocus={onCellFocus}
                  onCellMouseDown={onCellMouseDown}
                  onRowSelect={onRowSelect}
                />
              )
            })}
          </tbody>
        </table>
        {visible.length === 0 && (
          <p className="grid-empty">
            {rows.length ? '검색·필터 조건에 맞는 행이 없습니다.' : '행이 없습니다. 아래에서 행을 추가하세요.'}
          </p>
        )}
      </div>

      <footer className="grid-footer">
        <button className="btn" onClick={() => dispatch({ type: 'insertRow', at: rows.length })}>
          + 행 추가
        </button>
        <span className="muted">
          {visible.length !== rows.length ? `${visible.length.toLocaleString()} / ` : ''}
          {rows.length.toLocaleString()}행 · {headers.length}열
        </span>
        {pageCount > 1 && (
          <nav className="pager">
            <button className="btn" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
              이전
            </button>
            <span>
              {safePage + 1} / {pageCount}
            </span>
            <button className="btn" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>
              다음
            </button>
          </nav>
        )}
      </footer>

      {filterEdit && (
        <FilterPopover
          key={filterEdit.col}
          columnName={headers[filterEdit.col] || `${filterEdit.col + 1}번째 열`}
          filter={filters[filterEdit.col]}
          x={filterEdit.x}
          y={filterEdit.y}
          onApply={(f) => {
            setFilters((all) => ({ ...all, [filterEdit.col]: f }))
            setFilterEdit(null)
          }}
          onClear={() => {
            setFilters((all) => {
              const next = { ...all }
              delete next[filterEdit.col]
              return next
            })
            setFilterEdit(null)
          }}
          onClose={closeFilter}
        />
      )}
    </div>
  )
}

interface RowProps {
  pos: number
  rowIndex: number
  row: string[]
  marks: string[]
  /** undefined: 비교 대상 없음 / null: 비교 대상에 없는 새 행 */
  baseRow: string[] | null | undefined
  baseMarks: string[] | undefined
  baseWidth: number
  /** 이 행에서 선택된 열 범위. 선택되지 않았으면 -1 */
  selFrom: number
  selTo: number
  widths: (number | null)[]
  freeze: boolean
  dispatch: Dispatch<TableAction>
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void
  onCellFocus: (pos: number, col: number) => void
  onCellMouseDown: (e: MouseEvent, pos: number, col: number) => void
  onRowSelect: (e: MouseEvent, pos: number) => void
}

const GridRow = memo(function GridRow(p: RowProps) {
  const { pos, rowIndex, row, marks, baseRow, baseMarks, dispatch } = p

  // 비교 대상과 값 또는 강조 색이 다르면 "바뀐 셀"
  const changed = (c: number) =>
    baseRow === undefined
      ? false
      : baseRow === null || c >= p.baseWidth || baseRow[c] !== row[c] || (baseMarks?.[c] ?? '') !== marks[c]

  const cellClass = (c: number) =>
    [
      marks[c] && `mark-${marks[c]}`,
      changed(c) && 'changed',
      p.selFrom >= 0 && c >= p.selFrom && c <= p.selTo && 'selected',
      p.freeze && c === 0 && 'frozen',
    ]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <tr>
      <td
        className={`rownum${baseRow === null ? ' new' : ''}`}
        title="클릭: 행 선택"
        onClick={(e) => p.onRowSelect(e, pos)}
      >
        <span className="rownum-label">{rowIndex + 1}</span>
        <span className="row-actions">
          <button
            className="icon-btn"
            title="아래에 행 삽입"
            onClick={(e) => {
              e.stopPropagation()
              dispatch({ type: 'insertRow', at: rowIndex + 1 })
            }}
          >
            +
          </button>
          <button
            className="icon-btn danger"
            title="행 삭제"
            onClick={(e) => {
              e.stopPropagation()
              dispatch({ type: 'deleteRow', row: rowIndex })
            }}
          >
            ×
          </button>
        </span>
      </td>
      {row.map((value, c) => (
        <td key={c} className={cellClass(c)}>
          <textarea
            className="cell"
            style={widthStyle(p.widths[c])}
            rows={1}
            spellCheck={false}
            value={value}
            data-pos={pos}
            data-row={rowIndex}
            data-col={c}
            onChange={(e) => dispatch({ type: 'editCell', row: rowIndex, col: c, value: e.target.value })}
            onKeyDown={p.onKeyDown}
            onFocus={() => p.onCellFocus(pos, c)}
            onMouseDown={(e) => p.onCellMouseDown(e, pos, c)}
          />
        </td>
      ))}
      <td className="add-col" />
    </tr>
  )
})
