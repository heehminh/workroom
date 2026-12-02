import { useState } from 'react'
import type { SaveStatus } from '../hooks/useAutosave'

const STATUS_TEXT: Record<SaveStatus, string> = {
  idle: '',
  pending: '편집 중…',
  saving: '저장 중…',
  saved: '자동 저장됨',
  error: '자동 저장 실패',
}

interface Props {
  name: string
  query: string
  status: SaveStatus
  dirty: boolean
  showHistory: boolean
  onRename: (name: string) => void
  onQuery: (q: string) => void
  onDownload: () => void
  onSaveVersion: () => void
  onToggleHistory: () => void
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
          <span className="badge warn" title="마지막 버전 이후 변경사항이 있습니다. '버전 저장'을 눌러 기록에 남기세요.">
            버전 미저장
          </span>
        )}
        {STATUS_TEXT[p.status]}
      </span>
      <div className="toolbar-actions">
        <button className="btn" onClick={p.onToggleHistory} aria-pressed={p.showHistory}>
          기록
        </button>
        <button className="btn" onClick={p.onDownload}>
          다운로드
        </button>
        <button className="btn primary" onClick={p.onSaveVersion} title="Ctrl+S">
          버전 저장
        </button>
      </div>
    </header>
  )
}
