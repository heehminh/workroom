import { useId, useRef, useState } from 'react'
import { vaultApi, type VaultItemPatch } from '../api/vault'
import { fileBadge, formatBytes, formatDateTime, formatRelative } from '../lib/format'
import type { VaultItemDetail, VaultTag, VaultVersion } from '../types'

interface Props {
  detail: VaultItemDetail
  /** 자동 완성에 쓸 전체 태그 */
  allTags: VaultTag[]
  onUpdate: (patch: VaultItemPatch) => void
  onUploadVersion: (file: File) => void
  onDelete: () => void
  onDeleteVersion: (v: VaultVersion) => void
  /** PDF 를 열어 메모지를 붙인다 */
  onOpenPdf: (v: VaultVersion) => void
  onClose: () => void
}

const isPdf = (v: VaultVersion) => v.content_type === 'application/pdf'
const noteLabel = (v: VaultVersion) => (v.note_count ? `메모 ${v.note_count}` : '메모')

/** 오른쪽 상세 패널: 미리보기, 이름·메모 편집, 버전 목록 */
export function VaultDetail({ detail, allTags, onUpdate, onUploadVersion, onDelete, onDeleteVersion, onOpenPdf, onClose }: Props) {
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
        {latest && isPdf(latest) && (
          <button className="btn primary" onClick={() => onOpenPdf(latest)} title="앱 안에서 열고 메모지를 붙입니다">
            열기 · 메모{latest.note_count ? ` ${latest.note_count}` : ''}
          </button>
        )}
        {latest && (
          <a className={`btn ${isPdf(latest) ? '' : 'primary'}`} href={vaultApi.downloadUrl(latest.id)} download>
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

      <div className="field">
        <span>태그</span>
        <TagEditor tags={detail.tags} allTags={allTags} onChange={(tags) => onUpdate({ tags })} />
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
              {isPdf(v) && (
                <button className="btn small" onClick={() => onOpenPdf(v)} title="이 버전을 열고 메모지를 붙입니다">
                  {noteLabel(v)}
                </button>
              )}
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

interface TagEditorProps {
  tags: string[]
  allTags: VaultTag[]
  onChange: (tags: string[]) => void
}

/** 태그 칩 + 입력칸. Enter·쉼표로 추가, ×로 제거, 빈 칸에서 Backspace 로 마지막 태그 제거 */
function TagEditor({ tags: saved, allTags, onChange: save }: TagEditorProps) {
  const [text, setText] = useState('')
  const listId = useId()
  // 서버 응답을 기다리지 않고 바로 반영 (빠르게 여러 개를 넣어도 앞의 것이 사라지지 않게).
  // 서버에서 받은 목록이 바뀌면 그걸로 맞춘다.
  const [tags, setTags] = useState(saved)
  const [savedKey, setSavedKey] = useState(saved.join('\n'))
  if (savedKey !== saved.join('\n')) {
    setSavedKey(saved.join('\n'))
    setTags(saved)
  }
  const onChange = (next: string[]) => {
    setTags(next)
    save(next)
  }
  const has = (t: string) => tags.some((x) => x.toLowerCase() === t.toLowerCase())

  /** 여러 개를 한 번에 추가 (중복·빈 것은 건너뜀) */
  const add = (...raws: string[]) => {
    setText('')
    const next = [...tags]
    for (const raw of raws) {
      const tag = raw.trim().replace(/^#+/, '').trim()
      if (tag && !next.some((x) => x.toLowerCase() === tag.toLowerCase())) next.push(tag)
    }
    if (next.length !== tags.length) onChange(next)
  }

  return (
    <div className="tag-editor">
      {tags.map((t) => (
        <span key={t} className="tag-chip on">
          #{t}
          <button type="button" className="tag-remove" aria-label={`${t} 태그 빼기`} onClick={() => onChange(tags.filter((x) => x !== t))}>
            ×
          </button>
        </span>
      ))}
      <input
        value={text}
        list={listId}
        aria-label="태그 추가"
        placeholder={tags.length ? '태그 추가' : '태그 추가 (Enter)'}
        onChange={(e) => {
          const v = e.target.value
          // 쉼표를 치면 그 앞까지를 태그로
          if (v.includes(',')) {
            const parts = v.split(',')
            add(...parts.slice(0, -1))
            setText(parts[parts.length - 1])
          } else setText(v)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add(text)
          } else if (e.key === 'Backspace' && !text && tags.length) {
            onChange(tags.slice(0, -1))
          }
        }}
        onBlur={() => text.trim() && add(text)}
      />
      <datalist id={listId}>
        {allTags
          .filter((t) => !has(t.tag))
          .map((t) => (
            <option key={t.tag} value={t.tag} />
          ))}
      </datalist>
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
