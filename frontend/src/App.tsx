import { lazy, Suspense, useEffect, useState } from 'react'
import { BackupIndicator } from './components/BackupIndicator'
import { SearchDialog } from './components/SearchDialog'
import { useTheme, type Theme } from './hooks/useTheme'
import { CsvEditor } from './pages/CsvEditor'
import { TrashPage } from './pages/TrashPage'
import { VaultPage } from './pages/VaultPage'
import type { OpenRequest, SearchHit } from './types'

// 문서 편집기(TipTap)는 무거워서 따로 불러온다
const DocsPage = lazy(() => import('./pages/DocsPage').then((m) => ({ default: m.DocsPage })))

type Tab = 'csv' | 'docs' | 'vault' | 'trash'

const TABS: { id: Tab; label: string; href: string }[] = [
  { id: 'csv', label: '표 편집', href: '#/' },
  { id: 'docs', label: '문서', href: '#/docs' },
  { id: 'vault', label: '파일 보관함', href: '#/vault' },
  { id: 'trash', label: '휴지통', href: '#/trash' },
]

const THEMES: { id: Theme; label: string; title: string }[] = [
  { id: 'system', label: '자동', title: '윈도우 설정을 따름' },
  { id: 'light', label: '라이트', title: '항상 밝은 화면' },
  { id: 'dark', label: '다크', title: '항상 어두운 화면' },
]

const tabFromHash = (): Tab => {
  const hash = window.location.hash
  return hash === '#/docs' ? 'docs' : hash === '#/vault' ? 'vault' : hash === '#/trash' ? 'trash' : 'csv'
}

/**
 * 상단 탭으로 화면을 전환한다. 주소의 #/docs, #/vault, #/trash 로 현재 탭을 기억해 새로고침해도 유지된다.
 * 모든 화면을 계속 마운트해 둔다 (표 편집 중 탭을 바꿔도 자동 저장·편집 상태가 사라지지 않게).
 */
export default function App() {
  const [tab, setTab] = useState<Tab>(tabFromHash)
  const { theme, setTheme } = useTheme()
  const [searchOpen, setSearchOpen] = useState(false)
  const [openRequest, setOpenRequest] = useState<OpenRequest | null>(null)

  // Ctrl+K: 전체 검색. 표·문서 편집기 안에 커서가 있어도 먼저 받도록 capture 단계에서 듣는다
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      e.stopPropagation()
      setSearchOpen(true)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  /** 검색 결과를 연다: 그 탭으로 옮기고 (주소의 # 가 기준), 그 화면에 "이것을 열어라" 요청을 보낸다 */
  const openHit = (hit: SearchHit, query: string) => {
    setSearchOpen(false)
    window.location.hash = { file: '#/', doc: '#/docs', vault: '#/vault' }[hit.kind]
    setOpenRequest((prev) => ({
      kind: hit.kind,
      id: hit.id,
      query: hit.where === 'cell' || hit.where === 'header' ? query : '',
      seq: (prev?.seq ?? 0) + 1,
    }))
  }

  useEffect(() => {
    const onHash = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <div className="shell">
      <nav className="topnav">
        <a className="brand" href="#/" title="처음 화면(표 편집)으로">
          내 작업실
        </a>
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <a
              key={t.id}
              className="tab"
              role="tab"
              aria-selected={tab === t.id}
              href={t.href}
              title={tab === t.id ? '새로 고침' : undefined}
              onClick={(e) => {
                // 지금 보고 있는 탭을 다시 누르면 새로 고침 (저장 안 된 편집이 있으면 브라우저가 먼저 물어본다)
                if (tab !== t.id) return
                e.preventDefault()
                window.location.reload()
              }}
            >
              {t.label}
            </a>
          ))}
        </div>
        <button type="button" className="search-button" onClick={() => setSearchOpen(true)} title="표·문서·보관함에서 찾기">
          검색 <kbd>Ctrl+K</kbd>
        </button>
        <BackupIndicator />
        <div className="theme-switch" role="radiogroup" aria-label="화면 테마">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={theme === t.id}
              title={t.title}
              onClick={() => setTheme(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </nav>
      <CsvEditor active={tab === 'csv'} openRequest={openRequest?.kind === 'file' ? openRequest : null} />
      <Suspense fallback={null}>
        <DocsPage active={tab === 'docs'} openRequest={openRequest?.kind === 'doc' ? openRequest : null} />
      </Suspense>
      <VaultPage active={tab === 'vault'} openRequest={openRequest?.kind === 'vault' ? openRequest : null} />
      <TrashPage active={tab === 'trash'} />
      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} onPick={openHit} />
    </div>
  )
}
