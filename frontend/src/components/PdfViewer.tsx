import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentProxy, PageViewport, RenderTask } from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { pdfNotesApi, type PdfNotePatch } from '../api/pdfNotes'
import { vaultApi } from '../api/vault'
import { useStoredFlag } from '../hooks/useStoredFlag'
import { readPdfPosition, writePdfPosition } from '../lib/pdfPosition'
import { useToast } from '../hooks/useToast'
import type { NoteColor, PdfNote, VaultVersion } from '../types'
import { DownloadMenu } from './DownloadMenu'

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc

// 한글 등 CID 글꼴(cmaps), 기본 14 글꼴, 스캔 이미지 해독기(wasm). 빌드할 때 /pdfjs/ 로 복사된다 (vite.config.ts)
const ASSETS = '/pdfjs/'
const COLORS: { id: NoteColor; label: string }[] = [
  { id: 'yellow', label: '노랑' },
  { id: 'green', label: '초록' },
  { id: 'blue', label: '파랑' },
  { id: 'pink', label: '분홍' },
  { id: 'purple', label: '보라' },
]
const NOTE_WIDTH = 200
/** 메모지 크기 범위 (서버와 같게) */
const NOTE_MIN = { w: 140, h: 60 }
const NOTE_MAX = { w: 800, h: 1200 }
const SAVE_DELAY = 600
const MIN_SCALE = 0.25
const MAX_SCALE = 4
const MAX_CANVAS_PIXELS = 16_000_000

interface Props {
  itemName: string
  version: VaultVersion
  /** 같은 항목의 다른 버전 (메모 가져오기용) */
  versions: VaultVersion[]
  onClose: () => void
}

/** 메모 위치(PDF 좌표) → 페이지 위 화면 좌표 */
function toScreen(vp: PageViewport, n: { x: number; y: number }) {
  const [left, top] = vp.convertToViewportPoint(n.x, n.y)
  return { left, top }
}

/** 한 페이지: 보일 때만 그린다. 확대가 바뀌면 다시 그린다. */
function PdfPage({ doc, index, viewport, children, onPagePointer, pageRef }: {
  doc: PDFDocumentProxy
  index: number
  viewport: PageViewport
  children: React.ReactNode
  onPagePointer: (e: React.MouseEvent<HTMLDivElement>, index: number) => void
  pageRef: (el: HTMLDivElement | null) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver((entries) => setVisible(entries.some((e) => e.isIntersecting)), {
      rootMargin: '800px 0px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible) return
    let task: RenderTask | null = null
    let cancelled = false
    void doc.getPage(index + 1).then((page) => {
      const c = canvas.current
      if (cancelled || !c) return
      let ratio = window.devicePixelRatio || 1
      const area = viewport.width * viewport.height * ratio * ratio
      if (area > MAX_CANVAS_PIXELS) ratio *= Math.sqrt(MAX_CANVAS_PIXELS / area)
      c.width = Math.floor(viewport.width * ratio)
      c.height = Math.floor(viewport.height * ratio)
      task = page.render({
        canvas: c,
        viewport,
        transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
      })
      task.promise.catch(() => {
        /* 취소됨 */
      })
    })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, index, viewport, visible])

  return (
    <div
      ref={(el) => {
        box.current = el
        pageRef(el)
      }}
      className="pdf-page"
      data-page={index + 1}
      style={{ width: viewport.width, height: viewport.height }}
      onClick={(e) => onPagePointer(e, index)}
      onDoubleClick={(e) => onPagePointer(e, index)}
    >
      <canvas ref={canvas} style={{ width: viewport.width, height: viewport.height }} />
      {children}
    </div>
  )
}

/** 메모지 하나. 머리 부분을 끌어 옮기고, 글은 바로 고친다. */
function NoteCard({ note, viewport, active, onChange, onMove, onDelete, onFocus }: {
  note: PdfNote
  viewport: PageViewport
  active: boolean
  onChange: (patch: PdfNotePatch, saveNow?: boolean) => void
  onMove: (left: number, top: number) => void
  onDelete: () => void
  onFocus: () => void
}) {
  const pos = toScreen(viewport, note)
  const [drag, setDrag] = useState<{ dx: number; dy: number; left: number; top: number } | null>(null)
  /** 모서리를 끄는 중인 크기 */
  const [size, setSize] = useState<{ x0: number; y0: number; w0: number; h0: number; w: number; h: number } | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLTextAreaElement>(null)
  const width = note.width ?? NOTE_WIDTH

  useEffect(() => {
    if (active && !note.collapsed) text.current?.focus()
  }, [active, note.collapsed])

  const start = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ dx: e.clientX - pos.left, dy: e.clientY - pos.top, left: pos.left, top: pos.top })
  }
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return
    const w = note.collapsed ? 28 : width
    const left = Math.min(Math.max(e.clientX - drag.dx, 0), viewport.width - w)
    const top = Math.min(Math.max(e.clientY - drag.dy, 0), viewport.height - 24)
    setDrag({ ...drag, left, top })
  }
  const end = () => {
    if (!drag) return
    if (Math.abs(drag.left - pos.left) > 1 || Math.abs(drag.top - pos.top) > 1) onMove(drag.left, drag.top)
    setDrag(null)
  }

  // 오른쪽 아래 모서리를 끌어 크기 바꾸기 → 놓으면 저장
  const sizeStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = card.current?.getBoundingClientRect()
    if (!r) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    setSize({ x0: e.clientX, y0: e.clientY, w0: r.width, h0: r.height, w: r.width, h: r.height })
  }
  const sizeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!size) return
    const w = Math.min(Math.max(size.w0 + e.clientX - size.x0, NOTE_MIN.w), NOTE_MAX.w)
    const h = Math.min(Math.max(size.h0 + e.clientY - size.y0, NOTE_MIN.h), NOTE_MAX.h)
    setSize({ ...size, w, h })
  }
  const sizeEnd = () => {
    if (!size) return
    if (Math.abs(size.w - size.w0) > 1 || Math.abs(size.h - size.h0) > 1) {
      onChange({ width: Math.round(size.w), height: Math.round(size.h) }, true)
    }
    setSize(null)
  }

  const style = { left: drag?.left ?? pos.left, top: drag?.top ?? pos.top }
  const handlers = { onPointerDown: start, onPointerMove: move, onPointerUp: end, onPointerCancel: end }

  if (note.collapsed) {
    return (
      <div
        className={`pdf-note collapsed note-${note.color}`}
        style={style}
        data-note={note.id}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        {...handlers}
      >
        <button
          type="button"
          className="note-icon"
          title={note.text || '빈 메모'}
          aria-label="메모 펼치기"
          onClick={() => onChange({ collapsed: false }, true)}
        >
          ✎
        </button>
      </div>
    )
  }
  return (
    <div
      ref={card}
      className={`pdf-note note-${note.color} ${active ? 'active' : ''} ${note.height || size ? 'sized' : ''}`}
      style={{ ...style, width: size?.w ?? width, height: size?.h ?? note.height ?? undefined }}
      data-note={note.id}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="note-head" {...handlers} title="끌어서 옮기기">
        <span className="note-colors">
          {COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`note-dot note-${c.id}`}
              aria-label={`${c.label}으로`}
              aria-pressed={note.color === c.id}
              onClick={() => onChange({ color: c.id }, true)}
            />
          ))}
        </span>
        <button type="button" className="note-btn" aria-label="메모 접기" title="접기" onClick={() => onChange({ collapsed: true }, true)}>
          –
        </button>
        <button type="button" className="note-btn" aria-label="메모 삭제" title="삭제" onClick={onDelete}>
          ×
        </button>
      </div>
      <textarea
        ref={text}
        value={note.text}
        placeholder="메모를 쓰세요"
        aria-label="메모 내용"
        maxLength={5000}
        onFocus={onFocus}
        onChange={(e) => onChange({ text: e.target.value })}
        onBlur={() => onChange({}, true)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape') e.currentTarget.blur()
        }}
      />
      <div
        className="note-grip"
        title="끌어서 크기 바꾸기"
        aria-hidden
        onPointerDown={sizeStart}
        onPointerMove={sizeMove}
        onPointerUp={sizeEnd}
        onPointerCancel={sizeEnd}
      />
    </div>
  )
}

/**
 * 보관함 PDF 보기 + 메모지. 원본 PDF 는 그대로 두고 메모는 버전마다 따로 저장한다.
 * 메모 위치는 PDF 좌표로 저장해서 확대·회전과 상관없이 같은 자리에 붙는다.
 */
export default function PdfViewer({ itemName, version, versions, onClose }: Props) {
  const { notify, fail, toastElement } = useToast()
  const scroller = useRef<HTMLDivElement>(null)
  const pageEls = useRef<(HTMLDivElement | null)[]>([])
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [base, setBase] = useState<PageViewport[]>([]) // scale 1 의 페이지 크기
  const [scale, setScale] = useState<number | null>(null)
  const [loadError, setLoadError] = useState('')
  const [notes, setNotes] = useState<PdfNote[]>([])
  const [adding, setAdding] = useState(false)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  /** 오른쪽 메모 목록 열림/닫힘 (이 브라우저에 기억) */
  const [showList, setShowList] = useStoredFlag('workroom:pdf-notes-list', true)

  // ---- PDF 열기 ----
  useEffect(() => {
    const task = pdfjs.getDocument({
      url: vaultApi.downloadUrl(version.id),
      cMapUrl: ASSETS + 'cmaps/',
      cMapPacked: true,
      standardFontDataUrl: ASSETS + 'standard_fonts/',
      wasmUrl: ASSETS + 'wasm/',
      iccUrl: ASSETS + 'iccs/',
    })
    let alive = true
    task.promise
      .then(async (d) => {
        const vps: PageViewport[] = []
        for (let i = 1; i <= d.numPages; i++) vps.push((await d.getPage(i)).getViewport({ scale: 1 }))
        if (!alive) return
        setDoc(d)
        setBase(vps)
      })
      .catch((e: Error) => {
        if (!alive) return
        setLoadError(
          e.name === 'PasswordException'
            ? '암호가 걸린 PDF 는 열 수 없습니다.'
            : e.name === 'InvalidPDFException'
              ? 'PDF 파일이 잘렸거나 손상되어 열 수 없습니다. 변환·다운로드가 끝나기 전에 올렸다면, 완성된 파일을 같은 이름으로 다시 올려 새 버전을 만드세요.'
              : `PDF 를 열 수 없습니다. (${e.message})`,
        )
      })
    return () => {
      alive = false
      void task.destroy()
    }
  }, [version.id])

  // 처음엔 지난번에 보던 확대·자리, 없으면 너비에 맞춘다
  const resume = useRef(readPdfPosition(version.id))
  const fitWidth = useCallback(() => {
    const el = scroller.current
    if (!el || base.length === 0) return
    const widest = Math.max(...base.map((v) => v.width))
    setScale(Math.min(Math.max((el.clientWidth - 48) / widest, MIN_SCALE), 2))
  }, [base])
  useLayoutEffect(() => {
    if (!base.length || scale !== null) return
    const saved = resume.current
    if (saved) setScale(Math.min(Math.max(saved.scale, MIN_SCALE), MAX_SCALE))
    else fitWidth()
  }, [base, scale, fitWidth])

  const viewports = useMemo(() => base.map((v) => v.clone({ scale: scale ?? 1 })), [base, scale])

  // 페이지 크기가 정해진 뒤 한 번: 보던 자리로
  useLayoutEffect(() => {
    const saved = resume.current
    const el = scroller.current
    if (!saved || !el || scale === null || !viewports.length) return
    const page = pageEls.current[Math.min(saved.page, viewports.length - 1)]
    if (!page) return
    resume.current = null
    const r = page.getBoundingClientRect()
    el.scrollTop += r.top - el.getBoundingClientRect().top + saved.into * r.height
  }, [scale, viewports])

  // 지금 보는 자리 (화면 맨 위에 걸친 페이지와 그 안의 비율)
  const position = useCallback(() => {
    const el = scroller.current
    if (!el || scale === null || resume.current) return null
    const top = el.getBoundingClientRect().top
    const i = pageEls.current.findIndex((p) => p && p.getBoundingClientRect().bottom > top)
    if (i < 0) return null
    const r = pageEls.current[i]!.getBoundingClientRect()
    return { page: i, into: Math.min(1, Math.max(0, (top - r.top) / r.height)), scale }
  }, [scale])
  const saveTimer = useRef(0)
  const savePosition = useCallback(() => {
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      const pos = position()
      if (pos) writePdfPosition(version.id, pos)
    }, 200)
  }, [position, version.id])
  // 확대를 바꿨을 때, 그리고 닫을 때(언마운트) 바로 저장
  const latest = useRef(position)
  useEffect(() => {
    latest.current = position
    savePosition()
  }, [position, savePosition])
  // 레이아웃 정리 단계라야 페이지가 아직 화면에 있어서 자리를 읽을 수 있다
  useLayoutEffect(() => {
    const id = version.id
    return () => {
      window.clearTimeout(saveTimer.current)
      const pos = latest.current()
      if (pos) writePdfPosition(id, pos)
    }
  }, [version.id])

  // 확대를 바꿔도 보던 페이지 위치를 지킨다
  const zoom = (next: number) => {
    const el = scroller.current
    const ratio = el && el.scrollHeight ? el.scrollTop / el.scrollHeight : 0
    setScale(Math.min(Math.max(Math.round(next * 100) / 100, MIN_SCALE), MAX_SCALE))
    requestAnimationFrame(() => {
      if (el) el.scrollTop = ratio * el.scrollHeight
    })
  }

  // 지금 보고 있는 페이지 번호
  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    const mid = el.getBoundingClientRect().top + el.clientHeight / 3
    let page = 1
    pageEls.current.forEach((p, i) => {
      if (p && p.getBoundingClientRect().top <= mid) page = i + 1
    })
    setCurrentPage(page)
    savePosition()
  }

  // ---- 메모 ----
  useEffect(() => {
    pdfNotesApi.list(version.id).then(setNotes).catch(fail)
  }, [version.id, fail])

  // 글 고침은 잠깐 모았다가 저장, 창을 닫거나 다른 곳을 누르면 바로 저장
  const pending = useRef(new Map<number, PdfNotePatch>())
  const timer = useRef<number | undefined>(undefined)
  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    const items = [...pending.current.entries()]
    pending.current.clear()
    for (const [id, patch] of items) pdfNotesApi.update(id, patch).catch(fail)
  }, [fail])
  useEffect(() => {
    // 창이 닫힐 때는 keepalive 로 보내야 끝까지 간다
    const onUnload = () => {
      for (const [id, patch] of pending.current.entries()) {
        void fetch(`/api/vault/notes/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
          keepalive: true,
        })
      }
      pending.current.clear()
    }
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      flush()
    }
  }, [flush])

  const change = (id: number, patch: PdfNotePatch, saveNow = false) => {
    if (Object.keys(patch).length) {
      setNotes((ns) => ns.map((n) => (n.id === id ? { ...n, ...patch } : n)))
      pending.current.set(id, { ...pending.current.get(id), ...patch })
    }
    window.clearTimeout(timer.current)
    if (saveNow) flush()
    else timer.current = window.setTimeout(flush, SAVE_DELAY)
  }

  const addAt = async (pageIndex: number, cssX: number, cssY: number) => {
    const vp = viewports[pageIndex]
    // 메모지가 페이지 밖으로 나가지 않게
    const left = Math.min(Math.max(cssX, 0), Math.max(vp.width - NOTE_WIDTH, 0))
    const top = Math.min(Math.max(cssY, 0), Math.max(vp.height - 120, 0))
    const [x, y] = vp.convertToPdfPoint(left, top)
    try {
      const created = await pdfNotesApi.create(version.id, { page: pageIndex + 1, x, y })
      setNotes((ns) => [...ns, created])
      setActiveId(created.id)
    } catch (e) {
      fail(e)
    }
  }

  const onPagePointer = (e: React.MouseEvent<HTMLDivElement>, index: number) => {
    // 메모 추가 모드에서는 한 번 클릭, 아니면 두 번 클릭으로 붙인다
    if (e.type === 'click' && !adding) return
    if (e.type === 'dblclick' && adding) return
    const rect = e.currentTarget.getBoundingClientRect()
    setAdding(false)
    void addAt(index, e.clientX - rect.left, e.clientY - rect.top)
  }

  const move = (n: PdfNote, left: number, top: number) => {
    const [x, y] = viewports[n.page - 1].convertToPdfPoint(left, top)
    change(n.id, { x, y }, true)
  }

  const remove = async (n: PdfNote) => {
    if (n.text.trim() && !confirm('이 메모를 지울까요?')) return
    pending.current.delete(n.id)
    try {
      await pdfNotesApi.remove(n.id)
      setNotes((ns) => ns.filter((m) => m.id !== n.id))
    } catch (e) {
      fail(e)
    }
  }

  const goTo = (n: PdfNote) => {
    const el = pageEls.current[n.page - 1]
    const vp = viewports[n.page - 1]
    if (!el || !vp || !scroller.current) return
    const { top } = toScreen(vp, n)
    scroller.current.scrollTop += el.getBoundingClientRect().top - scroller.current.getBoundingClientRect().top + top - 80
    if (n.collapsed) change(n.id, { collapsed: false }, true)
    setActiveId(n.id)
  }

  // 메모 가져오기: 메모가 있는 다른 PDF 버전
  const sources = versions.filter((v) => v.id !== version.id && v.content_type === 'application/pdf' && v.note_count > 0)
  const copyFrom = async (src: VaultVersion) => {
    if (!confirm(`v${src.version_no}의 메모 ${src.note_count}개를 이 버전에 복사할까요?`)) return
    try {
      flush()
      const all = await pdfNotesApi.copyFrom(version.id, src.id)
      setNotes(all)
      notify(`v${src.version_no}의 메모를 가져왔습니다.`)
    } catch (e) {
      fail(e)
    }
  }

  const sorted = useMemo(
    () => [...notes].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x),
    [notes],
  )

  // Esc: 메모 추가 모드 취소
  useEffect(() => {
    if (!adding) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setAdding(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [adding])

  return (
    <div className={`pdf-viewer ${showList ? '' : 'list-hidden'}`} role="region" aria-label="PDF 메모">
      <header className="pdf-toolbar">
        <button type="button" className="btn" onClick={onClose}>
          ← 닫기
        </button>
        <div className="pdf-title">
          <strong title={itemName}>{itemName}</strong>
          <span className="muted small">
            v{version.version_no}
            {base.length > 0 && ` · ${currentPage} / ${base.length}쪽`}
          </span>
        </div>
        <div className="btn-group">
          <button type="button" className="btn icon" aria-label="축소" onClick={() => zoom((scale ?? 1) / 1.2)}>
            −
          </button>
          <button type="button" className="btn zoom-label" title="너비에 맞추기" onClick={fitWidth}>
            {Math.round((scale ?? 1) * 100)}%
          </button>
          <button type="button" className="btn icon" aria-label="확대" onClick={() => zoom((scale ?? 1) * 1.2)}>
            +
          </button>
        </div>
        <button
          type="button"
          className={`btn ${adding ? 'primary' : ''}`}
          aria-pressed={adding}
          title="누른 뒤 페이지를 클릭하면 그 자리에 메모지가 붙습니다 (페이지를 두 번 클릭해도 됩니다)"
          onClick={() => setAdding((a) => !a)}
        >
          + 메모
        </button>
        <span className="pdf-toolbar-right">
          <button
            type="button"
            className="btn"
            aria-pressed={showList}
            title={showList ? '메모 목록 닫기' : '메모 목록 열기'}
            onClick={() => setShowList((v) => !v)}
          >
            메모 목록{notes.length > 0 && ` ${notes.length}`}
          </button>
          {sources.length > 0 && (
            <DownloadMenu
              label="메모 가져오기"
              items={sources.map((s) => ({ label: `v${s.version_no}의 메모 ${s.note_count}개`, onClick: () => void copyFrom(s) }))}
            />
          )}
          <DownloadMenu
            items={[
              {
                label: '메모 포함 PDF',
                title: '메모가 PDF 주석으로 들어간 사본 (원본은 그대로)',
                onClick: () => {
                  flush()
                  window.setTimeout(() => (window.location.href = pdfNotesApi.annotatedUrl(version.id)), 300)
                },
              },
              { label: '원본 PDF', onClick: () => (window.location.href = vaultApi.downloadUrl(version.id)) },
            ]}
          />
        </span>
      </header>

      <div className={`pdf-pages ${adding ? 'adding' : ''}`} ref={scroller} onScroll={onScroll}>
        {loadError && <p className="pdf-message error">{loadError}</p>}
        {!loadError && !doc && <p className="pdf-message muted">PDF 를 여는 중…</p>}
        {doc &&
          scale !== null &&
          viewports.map((vp, i) => (
            <PdfPage
              key={i}
              doc={doc}
              index={i}
              viewport={vp}
              onPagePointer={onPagePointer}
              pageRef={(el) => (pageEls.current[i] = el)}
            >
              {notes
                .filter((n) => n.page === i + 1)
                .map((n) => (
                  <NoteCard
                    key={n.id}
                    note={n}
                    viewport={vp}
                    active={activeId === n.id}
                    onFocus={() => setActiveId(n.id)}
                    onChange={(patch, now) => change(n.id, patch, now)}
                    onMove={(left, top) => move(n, left, top)}
                    onDelete={() => void remove(n)}
                  />
                ))}
            </PdfPage>
          ))}
      </div>

      {showList && (
        <aside className="pdf-notes" aria-label="메모 목록">
          <h2 className="section-title">메모 {notes.length}개</h2>
          {notes.length === 0 ? (
            <p className="muted small">
              <strong>+ 메모</strong>를 누르고 페이지를 클릭하거나, 페이지를 두 번 클릭하면 메모지가 붙습니다.
            </p>
          ) : (
            <ul className="pdf-note-list">
              {sorted.map((n) => (
                <li key={n.id}>
                  <button type="button" className={activeId === n.id ? 'active' : undefined} onClick={() => goTo(n)}>
                    <span className={`note-swatch note-${n.color}`} aria-hidden />
                    <span className="muted small">{n.page}쪽</span>
                    <span className="pdf-note-preview">{n.text.trim() || '(빈 메모)'}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      )}
      {toastElement}
    </div>
  )
}
