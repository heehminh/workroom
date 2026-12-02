import { useEffect, useRef, useState } from 'react'
import { backupApi } from '../api/backup'
import { errorMessage } from '../hooks/useToast'
import { formatBytes, formatDateTime, formatRelative } from '../lib/format'
import type { BackupStatus } from '../types'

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
    setOpen(true)
    backupApi.status().then(setStatus).catch((e) => setError(errorMessage(e)))
  }

  const runNow = async () => {
    setBusy(true)
    setError(null)
    try {
      setStatus(await backupApi.runNow())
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

      <dialog ref={dialog} className="dialog" onClose={() => setOpen(false)}>
        <div className="dialog-head">
          <h2>자동 백업</h2>
          <button className="icon-btn" title="닫기" onClick={() => setOpen(false)}>
            ×
          </button>
        </div>
        {status && !status.enabled && (
          <p className="muted small">
            백업이 꺼져 있습니다. 환경변수 <code>CSV_VIEWER_BACKUP_DIR</code> 를 <code>off</code> 가 아닌 폴더로 두고 서버를 다시
            켜세요.
          </p>
        )}
        {status?.enabled && (
          <>
            <p className="muted small">
              서버가 켜져 있으면 {status.interval_hours}시간마다 표 데이터(DB)와 보관함 파일을 아래 폴더에 복사합니다. DB
              스냅샷은 최근 {status.keep}개까지 남깁니다.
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
            </dl>
            {status.last_error && <p className="backup-error small">마지막 백업 실패: {status.last_error}</p>}
            <p className="muted small">복원 방법은 백업 폴더의 「복원 방법.txt」에 있습니다.</p>
          </>
        )}
        {error && <p className="backup-error small">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => setOpen(false)}>
            닫기
          </button>
          {status?.enabled && (
            <button type="button" className="btn primary" disabled={busy || status.running} onClick={runNow}>
              {busy || status.running ? '백업 중…' : '지금 백업'}
            </button>
          )}
        </div>
      </dialog>
    </>
  )
}
