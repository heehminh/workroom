import { useCallback, useEffect, useState } from 'react'
import { trashApi } from '../api/trash'
import { useToast } from '../hooks/useToast'
import { formatDateTime, formatRelative } from '../lib/format'
import type { TrashEntry } from '../types'

const KIND_LABEL: Record<TrashEntry['kind'], string> = { file: '표', doc: '문서', vault: '보관함' }

/** 남은 날짜 (예: "29일 남음", "오늘 삭제") */
function remaining(purgeAt: string): string {
  const days = Math.floor((new Date(purgeAt).getTime() - Date.now()) / 86_400_000)
  return days >= 1 ? `${days}일 남음` : '곧 삭제'
}

/** 지운 CSV 파일, 문서, 보관함 항목. 복원하거나 완전히 지운다. */
export function TrashPage({ active }: { active: boolean }) {
  const [entries, setEntries] = useState<TrashEntry[] | null>(null)
  const { notify, fail, toastElement } = useToast()

  const refresh = useCallback(async () => {
    setEntries(await trashApi.list())
  }, [])

  // 화면이 보일 때마다 새로 읽는다 (다른 탭에서 지웠을 수 있음)
  useEffect(() => {
    if (active) trashApi.list().then(setEntries).catch(fail)
  }, [active, fail])

  const restore = async (e: TrashEntry) => {
    try {
      const { name } = await trashApi.restore(e)
      await refresh()
      const where = { file: '표 편집으로', doc: '문서로', vault: '파일 보관함으로' }[e.kind]
      notify(name === e.name ? `'${name}'을(를) ${where} 복원했습니다.` : `같은 이름이 있어 '${name}'(으)로 복원했습니다.`)
    } catch (err) {
      fail(err)
    }
  }

  const purge = async (e: TrashEntry) => {
    if (!confirm(`'${e.name}'을(를) 완전히 삭제할까요? 되돌릴 수 없습니다.`)) return
    try {
      await trashApi.purge(e)
      await refresh()
    } catch (err) {
      fail(err)
    }
  }

  const empty = async () => {
    if (!entries?.length) return
    if (!confirm(`휴지통의 ${entries.length}개 항목을 모두 완전히 삭제할까요? 되돌릴 수 없습니다.`)) return
    try {
      await trashApi.empty()
      await refresh()
      notify('휴지통을 비웠습니다.')
    } catch (err) {
      fail(err)
    }
  }

  return (
    <div className="vault" hidden={!active}>
      <main className="vault-main">
        <header className="vault-header">
          <div>
            <h1>휴지통</h1>
            <p className="muted small">지운 표·문서·보관함 파일은 30일 동안 여기 있다가 자동으로 완전히 삭제됩니다.</p>
          </div>
          <button className="btn danger" disabled={!entries?.length} onClick={empty}>
            휴지통 비우기
          </button>
        </header>

        {entries && entries.length === 0 ? (
          <div className="empty">
            <div className="empty-box">
              <p className="muted">휴지통이 비어 있습니다.</p>
            </div>
          </div>
        ) : (
          <div className="vault-list-wrap">
            <table className="vault-list trash-list">
              <thead>
                <tr>
                  <th>이름</th>
                  <th>종류</th>
                  <th>내용</th>
                  <th>지운 때</th>
                  <th>자동 삭제</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {entries?.map((e) => (
                  <tr key={`${e.kind}-${e.id}`}>
                    <td>
                      <span className="vault-name-text">{e.name}</span>
                    </td>
                    <td>
                      <span className="badge">{KIND_LABEL[e.kind]}</span>
                    </td>
                    <td className="muted small">{e.detail}</td>
                    <td className="muted small" title={formatDateTime(e.deleted_at)}>
                      {formatRelative(e.deleted_at)}
                    </td>
                    <td className="muted small" title={formatDateTime(e.purge_at)}>
                      {remaining(e.purge_at)}
                    </td>
                    <td className="trash-actions">
                      <button className="btn small" onClick={() => restore(e)}>
                        복원
                      </button>
                      <button className="btn small danger" onClick={() => purge(e)}>
                        완전 삭제
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
      {toastElement}
    </div>
  )
}
