import { useEffect, useMemo, useRef, useState } from 'react'
import { MARK_COLORS } from '../lib/marks'
import { diffTables, groupOf, type Change, type ChangeGroup } from '../lib/tableDiff'
import type { TableData } from '../types'

export interface DiffRequest {
  /** 예: "v2 → v3" */
  title: string
  before: TableData
  after: TableData
}

interface Props {
  request: DiffRequest | null
  onClose: () => void
}

/** 화면에 한 번에 그리는 최대 줄 수 (아주 큰 변경도 멈추지 않게) */
const MAX_ROWS = 500

const TABS: { id: ChangeGroup | 'all'; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'value', label: '값' },
  { id: 'mark', label: '강조' },
  { id: 'structure', label: '행·열' },
]

const markLabel = (id: string) => (id ? (MARK_COLORS.find((m) => m.id === id)?.label ?? id) : '없음')

/** 두 표의 차이를 셀 단위 목록으로 보여주는 대화상자 */
export function DiffDialog({ request, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState<ChangeGroup | 'all'>('all')
  // 새 비교를 열면 '전체' 탭부터
  const [shownRequest, setShownRequest] = useState(request)
  if (shownRequest !== request) {
    setShownRequest(request)
    setTab('all')
  }

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (request && !d.open) d.showModal()
    else if (!request && d.open) d.close()
  }, [request])

  const changes = useMemo(() => (request ? diffTables(request.before, request.after) : []), [request])
  const counts = useMemo(() => {
    const c = { all: changes.length, value: 0, mark: 0, structure: 0 }
    for (const ch of changes) c[groupOf(ch)]++
    return c
  }, [changes])
  const shown = tab === 'all' ? changes : changes.filter((c) => groupOf(c) === tab)

  const colName = (col: number, which: 'before' | 'after' = 'after') => {
    const headers = which === 'after' ? request?.after.headers : request?.before.headers
    return headers?.[col] || `${col + 1}번째 열`
  }

  const describe = (c: Change): { kind: string; where: string; before: string; after: string } => {
    switch (c.kind) {
      case 'cell':
        return { kind: '값', where: `${c.row + 1}행 · ${colName(c.col)}`, before: c.before, after: c.after }
      case 'header':
        return { kind: '열 이름', where: `${c.col + 1}번째 열`, before: c.before, after: c.after }
      case 'mark':
        return { kind: '강조', where: `${c.row + 1}행 · ${colName(c.col)}`, before: markLabel(c.before), after: markLabel(c.after) }
      case 'rowAdded':
        return { kind: '행 추가', where: `${c.row + 1}행`, before: '', after: c.values.join(' | ') }
      case 'rowRemoved':
        return { kind: '행 삭제', where: `${c.row + 1}행`, before: c.values.join(' | '), after: '' }
      case 'colAdded':
        return { kind: '열 추가', where: `${c.col + 1}번째 열`, before: '', after: c.header }
      case 'colRemoved':
        return { kind: '열 삭제', where: `${c.col + 1}번째 열`, before: colName(c.col, 'before'), after: '' }
    }
  }

  return (
    <dialog ref={dialog} className="dialog wide" onClose={onClose}>
      {request && (
        <>
          <div className="dialog-head">
            <h2>변경 내역 · {request.title}</h2>
            <button className="icon-btn" title="닫기" onClick={onClose}>
              ×
            </button>
          </div>
          <p className="muted small">행·열은 위치(번호) 기준으로 비교합니다.</p>
          <div className="diff-tabs" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                className={`btn small${tab === t.id ? ' active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                {t.label} {counts[t.id]}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="diff-empty muted">변경 사항이 없습니다.</p>
          ) : (
            <div className="diff-scroll">
              <table className="diff-table">
                <thead>
                  <tr>
                    <th>종류</th>
                    <th>위치</th>
                    <th>이전</th>
                    <th>이후</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.slice(0, MAX_ROWS).map((c, i) => {
                    const d = describe(c)
                    return (
                      <tr key={i} className={`diff-${groupOf(c)}`}>
                        <td className="nowrap">{d.kind}</td>
                        <td className="nowrap">{d.where}</td>
                        <td className="before">{d.before || <span className="muted">(빈 칸)</span>}</td>
                        <td className="after">{d.after || <span className="muted">(빈 칸)</span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {shown.length > MAX_ROWS && (
                <p className="muted small">외 {(shown.length - MAX_ROWS).toLocaleString()}건은 생략했습니다.</p>
              )}
            </div>
          )}
        </>
      )}
    </dialog>
  )
}
