import { useState } from 'react'
import { TABLE_FORMATS, type TableFormat } from '../api/client'
import { STATUS_TEXT, type SaveStatus } from '../hooks/useAutosave'
import { DownloadMenu } from './DownloadMenu'


interface Props {
  name: string
  query: string
  status: SaveStatus
  dirty: boolean
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  showHistory: boolean
  onRename: (name: string) => void
  onQuery: (q: string) => void
  onDownload: (format: TableFormat) => void
  onReplace: () => void
  onSaveVersion: () => void
  onToggleHistory: () => void
  /** 마지막 버전과 현재 편집본의 변경 내역 보기 */
  onShowUnsaved: () => void
}

/** 파일 이름 입력. 바깥에서 이름이 바뀌면 key 로 새로 만들어 값을 맞춘다. */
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
      aria-label="파일 이름"
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

export function Toolbar(p: Props) {
  return (
    <header className="toolbar">
      <TitleInput key={p.name} name={p.name} onRename={p.onRename} />
      <div className="btn-group">
        <button className="btn icon" title="실행 취소 (Ctrl+Z)" aria-label="실행 취소" disabled={!p.canUndo} onClick={p.onUndo}>
          ↶
        </button>
        <button
          className="btn icon"
          title="다시 실행 (Ctrl+Y)"
          aria-label="다시 실행"
          disabled={!p.canRedo}
          onClick={p.onRedo}
        >
          ↷
        </button>
      </div>
      <input
        className="search"
        type="search"
        placeholder="검색"
        value={p.query}
        onChange={(e) => p.onQuery(e.target.value)}
      />
      <span
        className={`status ${p.status === 'error' ? 'error' : ''}`}
        title={p.status === 'error' ? '서버(uvicorn)가 켜져 있는지 확인하세요. 다음 편집 때 다시 시도합니다.' : undefined}
      >
        {p.dirty && (
          <button
            type="button"
            className="badge warn"
            onClick={p.onShowUnsaved}
            title="마지막 버전 이후 변경사항이 있습니다. 누르면 변경 내역을 보여줍니다. '버전 저장'을 눌러 기록에 남기세요."
          >
            버전 미저장
          </button>
        )}
        {STATUS_TEXT[p.status]}
      </span>
      <div className="toolbar-actions">
        <button className="btn" onClick={p.onReplace} title="찾아 바꾸기 (Ctrl+H)">
          바꾸기
        </button>
        <button className="btn" onClick={p.onToggleHistory} aria-pressed={p.showHistory}>
          기록
        </button>
        <DownloadMenu items={TABLE_FORMATS.map((f) => ({ label: f.label, onClick: () => p.onDownload(f.id) }))} />
        <button className="btn primary" onClick={p.onSaveVersion} title="Ctrl+S">
          버전 저장
        </button>
      </div>
    </header>
  )
}
