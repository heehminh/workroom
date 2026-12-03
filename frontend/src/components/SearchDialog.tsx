import { useEffect, useRef, useState } from 'react'
import { searchApi } from '../api/search'
import type { SearchHit } from '../types'

interface Props {
  open: boolean
  onClose: () => void
  onPick: (hit: SearchHit, query: string) => void
}

const KIND_LABEL: Record<SearchHit['kind'], string> = { file: '표', doc: '문서', vault: '보관함' }
const WHERE_LABEL: Record<SearchHit['where'], string> = {
  name: '이름',
  header: '머리글',
  cell: '셀',
  body: '본문',
  note: '메모',
  tag: '태그',
}

/** 글 속의 검색어를 굵게 (HTML 로 넣지 않고 글자 조각으로 나눈다) */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim().toLowerCase()
  if (!q) return <>{text}</>
  const parts: { s: string; hit: boolean }[] = []
  const lower = text.toLowerCase()
  let i = 0
  while (i < text.length) {
    const j = lower.indexOf(q, i)
    if (j < 0) {
      parts.push({ s: text.slice(i), hit: false })
      break
    }
    if (j > i) parts.push({ s: text.slice(i, j), hit: false })
    parts.push({ s: text.slice(j, j + q.length), hit: true })
    i = j + q.length
  }
  return (
    <>
      {parts.map((p, k) => (p.hit ? <mark key={k}>{p.s}</mark> : <span key={k}>{p.s}</span>))}
    </>
  )
}

/**
 * 표·문서·보관함을 한 번에 찾는 창 (Ctrl+K).
 * ↑↓ 로 고르고 Enter 로 연다. Esc 로 닫는다 (dialog 기본 동작).
 */
export function SearchDialog({ open, onClose, onPick }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [cursor, setCursor] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      input.current?.select()
    } else if (!open && d.open) {
      d.close()
    }
  }, [open])

  // 입력이 멈추고 0.2초 뒤에 찾는다. 앞선 요청은 취소 (늦게 온 옛 결과가 덮어쓰지 않게)
  useEffect(() => {
    if (!open) return
    const q = query.trim()
    if (!q) {
      const t = window.setTimeout(() => setHits(null), 0)
      return () => window.clearTimeout(t)
    }
    const ctrl = new AbortController()
    const t = window.setTimeout(() => {
      searchApi
        .search(q, ctrl.signal)
        .then((r) => {
          setHits(r)
          setCursor(0)
          setError('')
        })
        .catch((e: unknown) => {
          if ((e as Error).name !== 'AbortError') setError((e as Error).message)
        })
    }, 200)
    return () => {
      window.clearTimeout(t)
      ctrl.abort()
    }
  }, [query, open])

  // 고른 결과가 보이도록 스크롤
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  const pick = (hit: SearchHit | undefined) => {
    if (!hit) return
    onPick(hit, query.trim())
  }

  return (
    <dialog ref={dialog} className="dialog search-dialog" onClose={onClose}>
      <input
        ref={input}
        className="search-input"
        type="search"
        placeholder="표·문서·보관함에서 찾기"
        aria-label="전체 검색"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // 검색 칸은 Esc 를 받으면 글자만 지우므로, 바로 창을 닫는다
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
            return
          }
          if (!hits?.length) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const n = hits.length
            setCursor((c) => (c + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
          } else if (e.key === 'Enter') {
            e.preventDefault()
            pick(hits[cursor])
          }
        }}
      />
      {error && <p className="search-empty error">{error}</p>}
      {!error && hits && hits.length === 0 && <p className="search-empty muted">찾은 것이 없습니다.</p>}
      {!error && !hits && (
        <p className="search-empty muted small">
          표의 이름·머리글·셀, 문서의 이름·본문, 보관함의 이름·메모·태그에서 찾습니다. ↑↓ 로 고르고 Enter 로 엽니다.
        </p>
      )}
      {hits && hits.length > 0 && (
        <ul className="search-results" role="listbox" aria-label="검색 결과" ref={list}>
          {hits.map((h, i) => (
            <li
              key={`${h.kind}-${h.id}-${h.where}-${h.row ?? ''}-${h.col ?? ''}`}
              role="option"
              aria-selected={i === cursor}
              onMouseMove={() => setCursor(i)}
              onClick={() => pick(h)}
            >
              <span className={`badge search-kind kind-${h.kind}`}>{KIND_LABEL[h.kind]}</span>
              <span className="search-main">
                <span className="search-name">
                  <Highlight text={h.name} query={query} />
                </span>
                {h.snippet && (
                  <span className="search-snippet">
                    <Highlight text={h.snippet} query={query} />
                  </span>
                )}
              </span>
              <span className="search-where muted small">{h.label || WHERE_LABEL[h.where]}</span>
            </li>
          ))}
        </ul>
      )}
    </dialog>
  )
}
