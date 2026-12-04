import { useEditorState, type Editor } from '@tiptap/react'
import { TextSelection } from '@tiptap/pm/state'
import { useEffect, useRef } from 'react'
import { listMemos, memoAtCursor, removeMemo, setMemoText } from '../lib/memoMark'

interface Props {
  editor: Editor
  /** 강조할 메모 (본문에서 누른 것·방금 단 것) */
  activeId: string | null
  onActive: (id: string | null) => void
  /** 이 메모의 입력 칸에 바로 커서 (방금 단 메모) */
  focusId: string | null
  onFocused: () => void
}

/** 편집기마다 다른 번호 (문서를 바꾸면 편집기가 새로 만들어진다) */
const editorKeys = new WeakMap<Editor, number>()
let nextKey = 0
function keyOf(editor: Editor) {
  let k = editorKeys.get(editor)
  if (k === undefined) editorKeys.set(editor, (k = ++nextKey))
  return k
}

/**
 * 문서 오른쪽 메모 패널: 본문 순서대로 메모를 보여 주고, 고치고, 지운다.
 * useEditorState 는 처음 받은 편집기에 묶이므로, 편집기가 바뀌면 패널을 새로 만든다.
 */
export function DocMemos(props: Props) {
  return <MemoPanel key={keyOf(props.editor)} {...props} />
}

function MemoPanel({ editor, activeId, onActive, focusId, onFocused }: Props) {
  const { memos, cursor } = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ memos: listMemos(e), cursor: memoAtCursor(e) }),
  })
  const current = activeId ?? cursor
  const list = useRef<HTMLOListElement>(null)

  // 방금 단 메모 → 입력 칸에 커서
  useEffect(() => {
    if (!focusId) return
    const box = list.current?.querySelector<HTMLTextAreaElement>(`textarea[data-memo-for="${CSS.escape(focusId)}"]`)
    if (!box) return
    box.focus()
    onFocused()
  }, [focusId, memos, onFocused])

  // 강조된 메모가 목록에서 보이게
  useEffect(() => {
    if (!current) return
    list.current?.querySelector(`[data-memo-item="${CSS.escape(current)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const goTo = (id: string) => {
    const m = memos.find((x) => x.id === id)
    if (!m) return
    onActive(id)
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, m.from, m.to)).scrollIntoView())
    editor.view.focus()
  }

  return (
    <aside className="history doc-memos" aria-label="메모">
      {/* 본문에서 이 메모가 붙은 글자를 진하게 */}
      {current && <style>{`.doc-content [data-memo-id="${CSS.escape(current)}"]{background:var(--memo-active);}`}</style>}
      <h2 className="section-title">메모 {memos.length}개</h2>
      {memos.length === 0 ? (
        <p className="muted small">
          글자를 선택하고 서식 막대의 <strong>💬</strong>(Ctrl+Alt+M)를 누르면 메모가 달립니다. 메모는 문서와 함께 자동 저장되고, Word로 내려받으면
          Word 메모로 들어갑니다.
        </p>
      ) : (
        <ol className="memo-list" ref={list}>
          {memos.map((m) => (
            <li key={m.id} data-memo-item={m.id} className={m.id === current ? 'active' : undefined}>
              <button type="button" className="memo-quote" title="본문에서 보기" onClick={() => goTo(m.id)}>
                {m.quote}
              </button>
              <textarea
                data-memo-for={m.id}
                aria-label="메모 내용"
                placeholder="메모를 쓰세요"
                rows={Math.min(8, Math.max(2, m.text.split('\n').length))}
                value={m.text}
                onFocus={() => onActive(m.id)}
                onChange={(e) => setMemoText(editor, m.id, e.target.value)}
              />
              <div className="memo-actions">
                <button
                  type="button"
                  className="btn small danger"
                  onClick={() => {
                    if (m.text.trim() && !confirm('이 메모를 지울까요? (본문 글자는 그대로)')) return
                    removeMemo(editor, m.id)
                    onActive(null)
                  }}
                >
                  메모 삭제
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </aside>
  )
}
