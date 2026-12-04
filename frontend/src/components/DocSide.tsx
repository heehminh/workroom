import { useEffect, useRef } from 'react'
import { formatRelative } from '../lib/format'
import { applyAnchor, readAnchor, type ScrollAnchor } from '../lib/scrollAnchor'
import type { DocDetail, DocFolder, DocSummary } from '../types'
import { DocPreview } from './DocEditor'

interface Props {
  /** 오른쪽에 보이는 문서 (불러오는 중이면 null) */
  doc: DocDetail | null
  /** 고를 수 있는 문서 (왼쪽에서 편집 중인 문서는 빠져 있다) */
  choices: DocSummary[]
  folders: DocFolder[]
  onPick: (id: number) => void
  /** 보고 있던 자리를 넘겨 준다 (왼쪽 편집기가 같은 자리에서 열리게) */
  onSwap: (at: ScrollAnchor | null) => void
  /** 이 문서를 처음 띄울 때 스크롤할 자리 (자리 바꾸기로 왼쪽에서 넘어온 문서) */
  startAt?: { id: number; at: ScrollAnchor } | null
  onClose: () => void
}

/** 나란히 보기: 오른쪽에 다른 문서를 읽기 전용으로 띄운다. '⇄ 여기서 편집'으로 왼쪽과 바꾼다. */
export function DocSide({ doc, choices, folders, onPick, onSwap, onClose, startAt }: Props) {
  const scroll = useRef<HTMLDivElement>(null)
  const docId = doc?.id
  // 왼쪽에서 넘어온 문서는 보던 자리로. 미리보기가 그려질 때까지 몇 프레임 기다린다
  useEffect(() => {
    if (!startAt || startAt.id !== docId) return
    let tries = 0
    let frame = requestAnimationFrame(function step() {
      if (!applyAnchor(scroll.current, startAt.at) && ++tries < 30) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [startAt, docId])

  const groups = [
    ...folders.map((f) => ({ label: f.name, docs: choices.filter((d) => d.folder_id === f.id) })),
    {
      label: folders.length ? '폴더 없음' : '',
      docs: choices.filter((d) => d.folder_id === null || !folders.some((f) => f.id === d.folder_id)),
    },
  ].filter((g) => g.docs.length)

  return (
    <section className="doc-side" aria-label="나란히 보기">
      <header className="doc-side-head">
        <select
          className="fmt-select"
          aria-label="옆에 볼 문서"
          value={doc?.id ?? ''}
          onChange={(e) => onPick(Number(e.target.value))}
        >
          {!doc && <option value="">불러오는 중…</option>}
          {groups.map((g) =>
            g.label ? (
              <optgroup key={g.label} label={g.label}>
                {g.docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </optgroup>
            ) : (
              g.docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))
            ),
          )}
        </select>
        <span className="badge" title="오른쪽 문서는 보기만 합니다. 고치려면 '여기서 편집'을 누르세요.">
          읽기 전용
        </span>
        {doc && <span className="muted small">{formatRelative(doc.updated_at)} 수정</span>}
        <span className="doc-side-actions">
          <button type="button" className="btn small" onClick={() => onSwap(readAnchor(scroll.current))} disabled={!doc} title="이 문서를 왼쪽에서 편집하고, 지금 편집 중인 문서를 오른쪽에 둡니다">
            ⇄ 여기서 편집
          </button>
          <button type="button" className="icon-btn" aria-label="나란히 보기 닫기" title="닫기" onClick={onClose}>
            ×
          </button>
        </span>
      </header>
      <div ref={scroll} className="doc-scroll doc-side-scroll">
        {doc && <DocPreview key={`${doc.id}:${doc.updated_at}`} content={doc.content} />}
      </div>
    </section>
  )
}
