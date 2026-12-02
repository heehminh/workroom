import { useRef } from 'react'
import { formatRelative } from '../lib/format'
import type { FileSummary } from '../types'

interface Props {
  files: FileSummary[]
  currentId: number | null
  uploading: boolean
  onUpload: (file: File) => void
  onOpen: (id: number) => void
  onDelete: (file: FileSummary) => void
}

export function Sidebar({ files, currentId, uploading, onUpload, onOpen, onDelete }: Props) {
  const input = useRef<HTMLInputElement>(null)

  return (
    <aside className="sidebar">
      <div className="brand">CSV 편집기</div>
      <button className="btn primary block" disabled={uploading} onClick={() => input.current?.click()}>
        {uploading ? '업로드 중…' : 'CSV 업로드'}
      </button>
      <input
        ref={input}
        type="file"
        accept=".csv,.tsv,.txt,text/csv"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onUpload(file)
          e.target.value = ''
        }}
      />

      <h2 className="section-title">파일</h2>
      {files.length === 0 ? (
        <p className="muted small">아직 업로드한 파일이 없습니다.</p>
      ) : (
        <ul className="file-list">
          {files.map((f) => (
            <li key={f.id} className={f.id === currentId ? 'active' : undefined}>
              <button className="file-item" onClick={() => onOpen(f.id)}>
                <span className="file-name">
                  {f.dirty && <span className="dot" title="저장되지 않은 변경사항" />}
                  {f.name}
                </span>
                <span className="file-meta">
                  {f.row_count.toLocaleString()}행 · {f.col_count}열 · 버전 {f.version_count} ·{' '}
                  {formatRelative(f.updated_at)}
                </span>
              </button>
              <button className="icon-btn danger" title="파일 삭제" onClick={() => onDelete(f)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
