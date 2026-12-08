import { useEffect, useRef, useState } from 'react'
import { backupApi } from '../api/backup'
import { api } from '../api/client'
import { docsApi } from '../api/docs'
import { vaultApi } from '../api/vault'
import { useStoredFlag } from '../hooks/useStoredFlag'
import { errorMessage } from '../hooks/useToast'
import { formatBytes, formatDateTime, formatRelative } from '../lib/format'
import type { BackupSelectionResult, BackupStatus } from '../types'
import { BackupPicker, type PickGroup } from './BackupPicker'

/** 고르지 않은 항목 ('t:3' 등). 새로 생긴 항목은 기본으로 골라진 채가 되도록 '뺀 것'을 기억한다 */
const UNPICKED_KEY = 'workroom:backup-unpicked'

function readUnpicked(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(UNPICKED_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function writeUnpicked(keys: string[]) {
  try {
    localStorage.setItem(UNPICKED_KEY, JSON.stringify(keys))
  } catch {
    /* 무시 */
  }
}

/** 표·문서·보관함 목록을 한꺼번에 */
async function loadGroups(): Promise<PickGroup[]> {
  const [tables, docs, folders, vault] = await Promise.all([
    api.listFiles(),
    docsApi.list(),
    docsApi.listFolders(),
    vaultApi.list(),
  ])
  const folderName = new Map(folders.map((f) => [f.id, f.name]))
  return [
    { kind: 't', label: '표 편집', items: tables.map((t) => ({ key: `t:${t.id}`, name: t.name, hint: `${t.row_count}행` })) },
    {
      kind: 'd',
      label: '문서',
      items: docs.map((d) => ({
        key: `d:${d.id}`,
        name: d.name,
        hint: d.folder_id !== null ? folderName.get(d.folder_id) : undefined,
      })),
    },
    {
      kind: 'v',
      label: '파일 보관함',
      items: vault.map((v) => ({ key: `v:${v.id}`, name: v.name, hint: v.latest ? formatBytes(v.latest.size) : undefined })),
    },
  ]
}

const idsOf = (keys: Set<string>, kind: string) =>
  [...keys].filter((k) => k.startsWith(kind + ':')).map((k) => Number(k.slice(2)))

/** 상태를 다시 읽는 간격 (서버가 1시간마다 확인하므로 자주 볼 필요 없음) */
const POLL_MS = 5 * 60 * 1000

type Level = 'ok' | 'warn' | 'error' | 'off'

function levelOf(s: BackupStatus | null): Level {
  if (!s || !s.enabled) return 'off'
  if (s.last_error) return 'error'
  if (!s.last) return 'warn'
  // 정해진 간격의 두 배가 넘도록 백업이 없으면 경고 (서버가 오래 꺼져 있었음)
  const age = Date.now() - new Date(s.last.created_at).getTime()
  return age > s.interval_hours * 2 * 3600 * 1000 ? 'warn' : 'ok'
}

/** 상단의 "백업 3시간 전" 표시. 누르면 자세한 상태와 '지금 백업' 버튼이 뜬다. */
export function BackupIndicator() {
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [groups, setGroups] = useState<PickGroup[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [snapshot, setSnapshot] = useStoredFlag('workroom:backup-snapshot', true)
  const [done, setDone] = useState<BackupSelectionResult | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const load = () => backupApi.status().then(setStatus).catch(() => setStatus(null))
    load()
    const t = window.setInterval(load, POLL_MS)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])

  const openDialog = () => {
    setError(null)
    setDone(null)
    setGroups(null)
    setOpen(true)
    backupApi.status().then(setStatus).catch((e) => setError(errorMessage(e)))
    loadGroups()
      .then((g) => {
        // 지난번에 뺀 것만 빼고 모두 골라 둔다 (새 항목은 골라진 채)
        const unpicked = new Set(readUnpicked())
        setSelected(new Set(g.flatMap((x) => x.items.map((i) => i.key)).filter((k) => !unpicked.has(k))))
        setGroups(g)
      })
      .catch((e) => setError(errorMessage(e)))
  }

  const changeSelected = (next: Set<string>) => {
    setSelected(next)
    setDone(null)
    if (groups) writeUnpicked(groups.flatMap((g) => g.items.map((i) => i.key)).filter((k) => !next.has(k)))
  }

  const pickedCount = selected.size
  const canRun = pickedCount > 0 || snapshot

  const runNow = async () => {
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const res = await backupApi.runSelected({
        tables: idsOf(selected, 't'),
        docs: idsOf(selected, 'd'),
        vault: idsOf(selected, 'v'),
        snapshot,
      })
      setStatus(res.status)
      setDone(res)
    } catch (e) {
      setError(errorMessage(e))
      backupApi.status().then(setStatus).catch(() => {})
    } finally {
      setBusy(false)
    }
  }

  const level = levelOf(status)
  const label =
    level === 'off'
      ? '백업 꺼짐'
      : level === 'error'
        ? '백업 오류'
        : status?.last
          ? `백업 ${formatRelative(status.last.created_at)}`
          : '백업 없음'

  return (
    <>
      <button type="button" className={`backup-indicator ${level}`} onClick={openDialog} title="자동 백업 상태">
        <span className="backup-dot" aria-hidden />
        {label}
      </button>

      <dialog ref={dialog} className="dialog backup-dialog" onClose={() => setOpen(false)}>
        <div className="dialog-head">
          <h2>자동 백업</h2>
          <button className="icon-btn" title="닫기" onClick={() => setOpen(false)}>
            ×
          </button>
        </div>
        {status && !status.enabled && (
          <p className="muted small">
            백업이 꺼져 있습니다. 환경변수 <code>WORKROOM_BACKUP_DIR</code> 를 <code>off</code> 가 아닌 폴더로 두고 서버를 다시
            켜세요.
          </p>
        )}
        {status?.enabled && (
          <>
            <p className="muted small">
              서버가 켜져 있으면 {status.interval_hours}시간마다 <strong>전부</strong>(표·문서·보관함)를 복원용으로 아래 폴더에
              백업합니다. 아래에서 고른 것은 「선택 백업」 폴더에 원래 이름(표=.csv, 문서=.docx, 보관함=원본) 그대로 zip 하나로
              담겨서 바로 열어 볼 수 있습니다. 둘 다 최근 {status.keep}개까지 남깁니다.
            </p>
            <dl className="backup-info">
              <dt>폴더</dt>
              <dd>
                <code className="backup-path">{status.dir}</code>
              </dd>
              <dt>마지막 백업</dt>
              <dd>
                {status.last ? (
                  <>
                    {formatDateTime(status.last.created_at)} ({formatRelative(status.last.created_at)}) ·{' '}
                    {formatBytes(status.last.size)}
                  </>
                ) : (
                  '아직 없음'
                )}
              </dd>
              <dt>남은 스냅샷</dt>
              <dd>
                {status.count} / {status.keep}개
              </dd>
              <dt>골라서 백업</dt>
              <dd>
                {status.last_export ? (
                  <>
                    {formatRelative(status.last_export.created_at)} · {formatBytes(status.last_export.size)}
                  </>
                ) : (
                  '아직 없음'
                )}
              </dd>
            </dl>
            <BackupPicker
              groups={groups}
              selected={selected}
              onChange={changeSelected}
              snapshot={snapshot}
              onSnapshot={(v) => {
                setSnapshot(v)
                setDone(null)
              }}
            />
            {status.last_error && <p className="backup-error small">마지막 백업 실패: {status.last_error}</p>}
            <p className="muted small">복원 방법은 백업 폴더의 「복원 방법.txt」에 있습니다.</p>
          </>
        )}
        {error && <p className="backup-error small">{error}</p>}
        {done && (
          <p className="backup-done small" role="status">
            백업했습니다.{' '}
            {done.export &&
              `표 ${done.export.tables} · 문서 ${done.export.docs} · 보관함 ${done.export.vault}개 → 선택 백업/${done.export.name} (${formatBytes(done.export.size)})`}
            {done.export && snapshot && ' + '}
            {snapshot && '복원용 전체 백업'}
            {done.export && done.export.skipped > 0 && ` · 그 사이 지워진 ${done.export.skipped}개는 건너뜀`}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => setOpen(false)}>
            닫기
          </button>
          {status?.enabled && (
            <button type="button" className="btn primary" disabled={busy || status.running || !canRun} onClick={runNow}>
              {busy || status.running
                ? '백업 중…'
                : pickedCount > 0
                  ? `선택한 ${pickedCount}개${snapshot ? ' + 전체' : ''} 백업`
                  : snapshot
                    ? '복원용 전체 백업'
                    : '백업할 것을 고르세요'}
            </button>
          )}
        </div>
      </dialog>
    </>
  )
}
