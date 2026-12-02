import { useRef, useState } from 'react'
import { vaultApi } from '../api/vault'
import { fileBadge, formatBytes, formatDateTime, formatRelative } from '../lib/format'
import type { VaultItemDetail, VaultVersion } from '../types'

interface Props {
  detail: VaultItemDetail
  onUpdate: (patch: { name?: string; note?: string }) => void
  onUploadVersion: (file: File) => void
  onDelete: () => void
  onDeleteVersion: (v: VaultVersion) => void
  onClose: () => void
}

/** 오른쪽 상세 패널: 미리보기, 이름·메모 편집, 버전 목록 */
export function VaultDetail({ detail, onUpdate, onUploadVersion, onDelete, onDeleteVersion, onClose }: Props) {
  const fileInput = useRef<HTMLInputElement>(null)
  const latest = detail.latest

  return (
    <aside className="vault-detail">
      <div className="vault-detail-head">
        <span className="file-badge">{fileBadge(detail.name)}</span>
        {/* key: 다른 항목을 열거나 이름이 바뀌면 입력값을 새로 맞춘다 */}
        <EditableText
          key={`name-${detail.id}-${detail.name}`}
          className="vault-name-input"
          value={detail.name}
          label="이름"
          onCommit={(name) => name && onUpdate({ name })}
        />
        <button className="icon-btn" title="닫기" onClick={onClose}>
          ×
        </button>
      </div>

      {latest && <Preview version={latest} />}

      <div className="vault-detail-actions">
        {latest && (
          <a className="btn primary" href={vaultApi.downloadUrl(latest.id)} download>
            다운로드
          </a>
        )}
        {latest?.previewable && (
          <a className="btn" href={vaultApi.viewUrl(latest.id)} target="_blank" rel="noreferrer">
            새 탭에서 보기
          </a>
        )}
        <button className="btn" onClick={() => fileInput.current?.click()}>
          새 버전 올리기
        </button>
        <button className="btn danger" onClick={onDelete}>
          삭제
        </button>
        <input
          ref={fileInput}
          type="file"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) onUploadVersion(file)
            e.target.value = ''
          }}
        />
      </div>

      <label className="field">
        <span>메모</span>
        <EditableText
          key={`note-${detail.id}-${detail.note}`}
          multiline
          value={detail.note}
          label="메모"
          placeholder="이 파일에 대한 메모 (검색에도 쓰입니다)"
          onCommit={(note) => onUpdate({ note })}
        />
      </label>

      <h2 className="section-title">버전 {detail.versions.length}개</h2>
      <ol className="version-list">
        {detail.versions.map((v, i) => (
          <li key={v.id}>
            <div className="version-head">
              <strong>v{v.version_no}</strong>
              {i === 0 && <span className="badge latest">최신</span>}
              <time className="muted small" title={formatDateTime(v.created_at)}>
                {formatRelative(v.created_at)}
              </time>
            </div>
            <p className="version-note small">
              {v.original_name} · {formatBytes(v.size)}
            </p>
            <div className="version-actions">
              <a className="btn small" href={vaultApi.downloadUrl(v.id)} download>
                다운로드
              </a>
              {v.previewable && (
                <a className="btn small" href={vaultApi.viewUrl(v.id)} target="_blank" rel="noreferrer">
                  보기
                </a>
              )}
              {detail.versions.length > 1 && (
                <button className="btn small danger" onClick={() => onDeleteVersion(v)}>
                  삭제
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>
    </aside>
  )
}

function Preview({ version }: { version: VaultVersion }) {
  if (!version.previewable) {
    return <div className="vault-preview empty-preview muted small">이 형식은 미리보기를 지원하지 않습니다. 다운로드해서 여세요.</div>
  }
  const url = vaultApi.viewUrl(version.id)
  return (
    <div className="vault-preview">
      {version.content_type.startsWith('image/') ? (
        <img src={url} alt={version.original_name} />
      ) : (
        <iframe key={version.id} src={url} title={`${version.original_name} 미리보기`} />
      )}
    </div>
  )
}

interface EditableTextProps {
  value: string
  label: string
  onCommit: (value: string) => void
  multiline?: boolean
  className?: string
  placeholder?: string
}

/** 포커스가 빠지거나 Enter(한 줄일 때)를 누르면 저장하는 입력칸 */
function EditableText({ value, label, onCommit, multiline, className, placeholder }: EditableTextProps) {
  const [text, setText] = useState(value)
  const commit = () => {
    const trimmed = text.trim()
    if (trimmed !== value) onCommit(trimmed)
    if (!trimmed && !multiline) setText(value)
  }
  const common = {
    className,
    value: text,
    placeholder,
    'aria-label': label,
    onBlur: commit,
  }
  return multiline ? (
    <textarea {...common} rows={3} onChange={(e) => setText(e.target.value)} />
  ) : (
    <input
      {...common}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}
