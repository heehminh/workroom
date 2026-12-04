import { lazy, Suspense, useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { vaultApi, type VaultItemPatch } from '../api/vault'
import { VaultDetail } from '../components/VaultDetail'

// pdf.js 는 크니까 PDF 를 열 때만 받는다
const PdfViewer = lazy(() => import('../components/PdfViewer'))
import { errorMessage, useToast } from '../hooks/useToast'
import { fileBadge, formatBytes, formatDateTime, formatRelative } from '../lib/format'
import type { OpenRequest, VaultItem, VaultItemDetail, VaultStats, VaultTag, VaultUploadResult, VaultVersion } from '../types'

interface UploadEntry {
  key: number
  name: string
  progress: number
  error?: string
}

let uploadKey = 0

export function VaultPage({ active, openRequest }: { active: boolean; openRequest: OpenRequest | null }) {
  const [items, setItems] = useState<VaultItem[]>([])
  const [stats, setStats] = useState<VaultStats | null>(null)
  const [query, setQuery] = useState('')
  const [tags, setTags] = useState<VaultTag[]>([])
  /** 목록을 이 태그로 거른다 ('' = 전체) */
  const [tag, setTag] = useState('')
  const [detail, setDetail] = useState<VaultItemDetail | null>(null)
  const [pdfVersion, setPdfVersion] = useState<VaultVersion | null>(null)
  const [uploads, setUploads] = useState<UploadEntry[]>([])
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const { notify, fail, toastElement } = useToast()

  const filterRef = useRef({ query, tag })
  useEffect(() => {
    filterRef.current = { query, tag }
  })

  const refresh = useCallback(async () => {
    const allTags = await vaultApi.tags()
    // 고른 태그가 더 이상 어느 파일에도 없으면 (태그를 지웠거나 파일을 지움) 전체 보기로
    let current = filterRef.current.tag
    if (current && !allTags.some((t) => t.tag.toLowerCase() === current.toLowerCase())) {
      current = ''
      setTag('')
    }
    const [list, s] = await Promise.all([vaultApi.list(filterRef.current.query.trim(), current), vaultApi.stats()])
    setTags(allTags)
    setItems(list)
    setStats(s)
  }, [])

  // 화면이 보일 때, 그리고 검색어·태그가 바뀔 때 (입력이 멈추고 0.2초 뒤) 목록을 다시 읽는다
  useEffect(() => {
    if (!active) return
    const t = window.setTimeout(() => refresh().catch(fail), 200)
    return () => window.clearTimeout(t)
  }, [active, query, tag, refresh, fail])

  const openDetail = useCallback(
    async (id: number) => {
      try {
        setDetail(await vaultApi.get(id))
      } catch (e) {
        fail(e)
      }
    },
    [fail],
  )

  // 전체 검색에서 고른 항목의 상세를 연다 (지금 걸어 둔 태그·검색 조건에 안 보이는 항목이어도 id 로 연다)
  const handledSeq = useRef(0)
  useEffect(() => {
    if (!openRequest || openRequest.seq === handledSeq.current) return
    handledSeq.current = openRequest.seq
    setPdfVersion(null)
    void openDetail(openRequest.id)
  }, [openRequest, openDetail])

  /** 파일을 하나씩 차례로 올린다. itemId 를 주면 그 항목의 새 버전으로 올린다. */
  const uploadFiles = async (files: File[], itemId?: number) => {
    if (!files.length) return
    const results: VaultUploadResult[] = []
    for (const file of files) {
      const key = ++uploadKey
      setUploads((u) => [...u, { key, name: file.name, progress: 0 }])
      try {
        const result = await vaultApi.upload(file, {
          itemId,
          // 태그로 거른 상태에서 올리면 새 파일에 그 태그를 붙인다
          tags: tag ? [tag] : undefined,
          onProgress: (progress) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, progress } : x))),
        })
        results.push(result)
        setUploads((u) => u.filter((x) => x.key !== key))
      } catch (e) {
        setUploads((u) => u.map((x) => (x.key === key ? { ...x, error: errorMessage(e) } : x)))
      }
    }
    try {
      await refresh()
      // 하나만 올렸으면 그 항목을, 아니면 열려 있던 항목을 다시 연다
      const focusId = results.length === 1 ? results[0].item.id : detail?.id
      if (focusId !== undefined) await openDetail(focusId)
    } catch (e) {
      fail(e)
    }
    const warnings = results.flatMap((r) => (r.warning ? [r.warning] : []))
    if (warnings.length) notify(warnings.join('\n'), 'error')
    else if (results.length) notify(summarize(results))
  }

  const update = async (patch: VaultItemPatch) => {
    if (!detail) return
    try {
      await vaultApi.update(detail.id, patch)
      await Promise.all([openDetail(detail.id), refresh()])
    } catch (e) {
      fail(e)
    }
  }

  const removeItem = async () => {
    if (!detail) return
    if (!confirm(`'${detail.name}'을(를) 휴지통으로 옮길까요?\n휴지통에서 30일 안에 복원할 수 있습니다.`)) return
    try {
      await vaultApi.remove(detail.id)
      setDetail(null)
      await refresh()
      notify('휴지통으로 옮겼습니다.')
    } catch (e) {
      fail(e)
    }
  }

  const removeVersion = async (v: VaultVersion) => {
    if (!detail) return
    if (!confirm(`v${v.version_no} (${v.original_name})을(를) 삭제할까요? 되돌릴 수 없습니다.`)) return
    try {
      await vaultApi.removeVersion(v.id)
      await Promise.all([openDetail(detail.id), refresh()])
    } catch (e) {
      fail(e)
    }
  }

  const dragProps = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      setDragging(true)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setDragging(false)
      void uploadFiles(Array.from(e.dataTransfer.files))
    },
  }

  return (
    <div className={`vault ${detail ? 'with-detail' : ''}`} hidden={!active} {...dragProps}>
      <main className="vault-main">
        <header className="vault-header">
          <div>
            <h1>파일 보관함</h1>
            {stats && (
              <p className="muted small">
                {stats.item_count.toLocaleString()}개 파일 · 버전 {stats.version_count.toLocaleString()}개 · 사용 용량{' '}
                {formatBytes(stats.disk_bytes)}
              </p>
            )}
          </div>
          <input
            className="search"
            type="search"
            placeholder="이름·메모·태그 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn primary" onClick={() => fileInput.current?.click()}>
            파일 올리기
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              void uploadFiles(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
        </header>

        {uploads.length > 0 && (
          <ul className="upload-queue">
            {uploads.map((u) => (
              <li key={u.key} className={u.error ? 'error' : undefined}>
                <span className="upload-name">{u.name}</span>
                {u.error ? (
                  <>
                    <span className="small">{u.error}</span>
                    <button
                      className="icon-btn"
                      title="닫기"
                      onClick={() => setUploads((list) => list.filter((x) => x.key !== u.key))}
                    >
                      ×
                    </button>
                  </>
                ) : (
                  <progress value={u.progress} max={1} />
                )}
              </li>
            ))}
          </ul>
        )}

        {tags.length > 0 && (
          <div className="tag-bar" role="group" aria-label="태그로 거르기">
            <button className={`tag-chip${tag === '' ? ' on' : ''}`} aria-pressed={tag === ''} onClick={() => setTag('')}>
              전체
            </button>
            {tags.map((t) => {
              const on = t.tag.toLowerCase() === tag.toLowerCase()
              return (
                <button
                  key={t.tag}
                  className={`tag-chip${on ? ' on' : ''}`}
                  aria-pressed={on}
                  onClick={() => setTag(on ? '' : t.tag)}
                >
                  #{t.tag} <span className="tag-count">{t.count}</span>
                </button>
              )
            })}
          </div>
        )}

        {items.length === 0 ? (
          <div className="empty">
            <div className="empty-box">
              {query || tag ? (
                <p className="muted">
                  {[tag && `#${tag} 태그`, query && `'${query}' 검색`].filter(Boolean).join(', ')}에 맞는 파일이
                  없습니다.
                </p>
              ) : (
                <>
                  <h1>보관할 파일을 올려 주세요</h1>
                  <p className="muted">
                    PDF, 이미지, 문서 등 어떤 파일이든 이 창에 끌어다 놓거나 <strong>파일 올리기</strong>를 누르세요.
                    <br />
                    같은 이름으로 다시 올리면 새 버전으로 쌓이고, 이전 버전도 언제든 받을 수 있습니다.
                  </p>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="vault-list-wrap">
            <table className="vault-list">
              <thead>
                <tr>
                  <th>이름</th>
                  <th className="num">크기</th>
                  <th className="num">버전</th>
                  <th>수정</th>
                  <th aria-label="동작" />
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className={item.id === detail?.id ? 'active' : undefined}
                    onClick={() => openDetail(item.id)}
                  >
                    <td>
                      <div className="vault-name">
                        <span className="file-badge">{fileBadge(item.name)}</span>
                        <div className="vault-name-text">
                          <span className="file-name">{item.name}</span>
                          {item.note && <span className="muted small vault-note">{item.note}</span>}
                          {item.tags.length > 0 && (
                            <span className="item-tags">
                              {item.tags.map((t) => (
                                <button
                                  key={t}
                                  className="tag-chip small"
                                  title={`#${t} 태그만 보기`}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setTag(t)
                                  }}
                                >
                                  #{t}
                                </button>
                              ))}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="num">{item.latest ? formatBytes(item.latest.size) : '-'}</td>
                    <td className="num">v{item.latest?.version_no ?? '-'}</td>
                    <td className="muted small" title={formatDateTime(item.updated_at)}>
                      {formatRelative(item.updated_at)}
                    </td>
                    <td className="row-buttons" onClick={(e) => e.stopPropagation()}>
                      {item.latest?.previewable && (
                        <a className="btn small" href={vaultApi.viewUrl(item.latest.id)} target="_blank" rel="noreferrer">
                          보기
                        </a>
                      )}
                      {item.latest && (
                        <a className="btn small" href={vaultApi.downloadUrl(item.latest.id)} download>
                          다운로드
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {detail && (
        <VaultDetail
          detail={detail}
          allTags={tags}
          onUpdate={update}
          onUploadVersion={(file) => void uploadFiles([file], detail.id)}
          onDelete={removeItem}
          onDeleteVersion={removeVersion}
          onOpenPdf={setPdfVersion}
          onClose={() => setDetail(null)}
        />
      )}

      {detail && pdfVersion && (
        <Suspense fallback={<div className="pdf-viewer pdf-loading muted">PDF 보기를 불러오는 중…</div>}>
          <PdfViewer
            key={pdfVersion.id}
            itemName={detail.name}
            version={pdfVersion}
            versions={detail.versions}
            onClose={() => {
              setPdfVersion(null)
              void openDetail(detail.id) // 메모 수 새로 고침
            }}
          />
        </Suspense>
      )}

      {dragging && (
        <div className="drop-overlay" onDragLeave={() => setDragging(false)}>
          여기에 놓으면 보관함에 올립니다
        </div>
      )}
      {toastElement}
    </div>
  )
}

function summarize(results: VaultUploadResult[]): string {
  if (results.length === 1) {
    const r = results[0]
    if (r.status === 'created') return `'${r.item.name}' 올렸습니다.`
    if (r.status === 'new_version') return `'${r.item.name}'의 새 버전 v${r.version.version_no}로 저장했습니다.`
    return `'${r.item.name}'은(는) 최신 버전과 내용이 같아 건너뛰었습니다.`
  }
  const count = (s: VaultUploadResult['status']) => results.filter((r) => r.status === s).length
  const parts = [
    count('created') && `새 파일 ${count('created')}개`,
    count('new_version') && `새 버전 ${count('new_version')}개`,
    count('unchanged') && `변경 없음 ${count('unchanged')}개`,
  ].filter(Boolean)
  return `${results.length}개 올림 (${parts.join(', ')})`
}
