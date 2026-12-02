import { memo, useCallback, useRef, useState, type Dispatch, type KeyboardEvent } from 'react'
import type { TableAction } from '../hooks/useTable'
import type { TableData } from '../types'

const PAGE_SIZE = 100

interface Props {
  headers: string[]
  rows: string[][]
  /** 이 표와 다른 셀을 강조 표시한다 (기본: 마지막 저장 버전). */
  baseline: TableData | null
  query: string
  dispatch: Dispatch<TableAction>
}

function filterRows(rows: string[][], query: string): number[] {
  const q = query.trim().toLowerCase()
  const all = rows.map((_, i) => i)
  return q ? all.filter((i) => rows[i].some((cell) => cell.toLowerCase().includes(q))) : all
}

export function DataGrid({ headers, rows, baseline, query, dispatch }: Props) {
  const container = useRef<HTMLDivElement>(null)

  // 검색 결과(실제 행 번호 목록).
  // 셀을 고칠 때마다 다시 거르면 편집 중인 행이 사라지므로, 검색어나 행 개수가 바뀔 때만 다시 계산한다.
  const [filter, setFilter] = useState(() => ({ query, length: rows.length, visible: filterRows(rows, query) }))
  let visible = filter.visible
  if (filter.query !== query || filter.length !== rows.length) {
    visible = filterRows(rows, query)
    setFilter({ query, length: rows.length, visible })
  }

  // 검색어가 바뀌면 첫 페이지로
  const [paging, setPaging] = useState({ query, page: 0 })
  const page = paging.query === query ? paging.page : 0
  const setPage = (p: number) => setPaging({ query, page: p })

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)
  const pageRows = visible.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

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
      <div className="grid-scroll" ref={container}>
        <table className="grid">
          <thead>
            <tr>
              <th className="rownum corner">#</th>
              {headers.map((h, c) => (
                <th key={c} className={isHeaderChanged(c) ? 'changed' : undefined}>
                  <div className="th-inner">
                    <input
                      className="header-input"
                      value={h}
                      aria-label={`${c + 1}번째 열 이름`}
                      onChange={(e) => dispatch({ type: 'editHeader', col: c, value: e.target.value })}
                    />
                    <button
                      className="icon-btn danger"
                      title="열 삭제"
                      onClick={() => {
                        const hasData = rows.some((r) => r[c] !== '')
                        if (!hasData || confirm(`'${h || `${c + 1}번째 열`}' 열을 삭제할까요?`))
                          dispatch({ type: 'deleteColumn', col: c })
                      }}
                    >
                      ×
                    </button>
                  </div>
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
            {pageRows.map((rowIndex, pos) => (
              <GridRow
                key={rowIndex}
                pos={pos}
                rowIndex={rowIndex}
                row={rows[rowIndex]}
                baseRow={baseline ? (baseline.rows[rowIndex] ?? null) : undefined}
                baseWidth={baseHeaders?.length ?? 0}
                dispatch={dispatch}
                onKeyDown={onCellKeyDown}
              />
            ))}
          </tbody>
        </table>
        {visible.length === 0 && (
          <p className="grid-empty">{query ? '검색 결과가 없습니다.' : '행이 없습니다. 아래에서 행을 추가하세요.'}</p>
        )}
      </div>

      <footer className="grid-footer">
        <button className="btn" onClick={() => dispatch({ type: 'insertRow', at: rows.length })}>
          + 행 추가
        </button>
        <span className="muted">
          {query ? `${visible.length.toLocaleString()} / ` : ''}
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
    </div>
  )
}

interface RowProps {
  pos: number
  rowIndex: number
  row: string[]
  /** undefined: 비교 대상 없음 / null: 비교 대상에 없는 새 행 */
  baseRow: string[] | null | undefined
  baseWidth: number
  dispatch: Dispatch<TableAction>
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void
}

const GridRow = memo(function GridRow({ pos, rowIndex, row, baseRow, baseWidth, dispatch, onKeyDown }: RowProps) {
  const changed = (c: number) =>
    baseRow === undefined ? false : baseRow === null || c >= baseWidth || baseRow[c] !== row[c]

  return (
    <tr className={baseRow === null ? 'new-row' : undefined}>
      <td className="rownum">
        <span className="rownum-label">{rowIndex + 1}</span>
        <span className="row-actions">
          <button
            className="icon-btn"
            title="아래에 행 삽입"
            onClick={() => dispatch({ type: 'insertRow', at: rowIndex + 1 })}
          >
            +
          </button>
          <button
            className="icon-btn danger"
            title="행 삭제"
            onClick={() => dispatch({ type: 'deleteRow', row: rowIndex })}
          >
            ×
          </button>
        </span>
      </td>
      {row.map((value, c) => (
        <td key={c} className={changed(c) ? 'changed' : undefined}>
          <textarea
            className="cell"
            rows={1}
            spellCheck={false}
            value={value}
            data-pos={pos}
            data-row={rowIndex}
            data-col={c}
            onChange={(e) => dispatch({ type: 'editCell', row: rowIndex, col: c, value: e.target.value })}
            onKeyDown={onKeyDown}
          />
        </td>
      ))}
      <td className="add-col" />
    </tr>
  )
})
