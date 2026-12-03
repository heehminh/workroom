import { api, TABLE_FORMATS } from '../api/client'
import { formatDateTime, formatRelative, KIND_LABEL, summaryChips } from '../lib/format'
import type { VersionSummary } from '../types'

interface Props {
  versions: VersionSummary[]
  compareId: number | null
  onCompare: (v: VersionSummary | null) => void
  onRestore: (v: VersionSummary) => void
  onDelete: (v: VersionSummary) => void
  /** 이 버전에서 무엇이 바뀌었는지 (바로 이전 버전과 비교) */
  onShowChanges: (v: VersionSummary, prev: VersionSummary) => void
}

export function HistoryPanel({ versions, compareId, onCompare, onRestore, onDelete, onShowChanges }: Props) {
  return (
    <aside className="history">
      <h2 className="section-title">편집 기록</h2>
      <p className="muted small">
        모서리에 주황색 표시가 있는 셀은 {compareId === null ? '마지막으로 저장한 버전' : '선택한 버전'}과 다른
        부분입니다.
      </p>
      <ol className="version-list">
        {versions.map((v, i) => {
          const chips = summaryChips(v.summary)
          const comparing = v.id === compareId
          return (
            <li key={v.id} className={comparing ? 'comparing' : undefined}>
              <div className="version-head">
                <strong>v{v.version_no}</strong>
                <span className={`badge kind-${v.kind}`}>{KIND_LABEL[v.kind]}</span>
                {i === 0 && <span className="badge latest">최신</span>}
                <time className="muted small" title={formatDateTime(v.created_at)}>
                  {formatRelative(v.created_at)}
                </time>
              </div>
              {v.note && <p className="version-note">{v.note}</p>}
              <div className="chips">
                {v.kind === 'upload' && i === versions.length - 1 ? (
                  <span className="chip">원본</span>
                ) : chips.length ? (
                  chips.map((c) => (
                    <span key={c} className="chip">
                      {c}
                    </span>
                  ))
                ) : (
                  <span className="chip">변경 없음</span>
                )}
                <span className="muted small">
                  {v.row_count.toLocaleString()}행 · {v.col_count}열
                </span>
              </div>
              <div className="version-actions">
                {versions[i + 1] && (
                  <button
                    className="btn small"
                    title={`v${versions[i + 1].version_no} → v${v.version_no} 에서 바뀐 셀 목록`}
                    onClick={() => onShowChanges(v, versions[i + 1])}
                  >
                    변경 내역
                  </button>
                )}
                <button className="btn small" onClick={() => onCompare(comparing ? null : v)}>
                  {comparing ? '비교 해제' : '비교'}
                </button>
                <button className="btn small" onClick={() => onRestore(v)}>
                  복원
                </button>
                {TABLE_FORMATS.map((f) => (
                  <a key={f.id} className="btn small" href={api.versionExportUrl(v.id, f.id)} download title={`이 버전을 ${f.label}로 다운로드`}>
                    {f.id === 'csv' ? 'CSV' : '엑셀'}
                  </a>
                ))}
                <button className="btn small danger" onClick={() => onDelete(v)}>
                  삭제
                </button>
              </div>
            </li>
          )
        })}
      </ol>
    </aside>
  )
}
