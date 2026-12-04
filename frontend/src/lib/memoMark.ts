import { Mark, mergeAttributes, type Editor } from '@tiptap/react'
import type { Mark as PMMark } from '@tiptap/pm/model'

/**
 * 문서 메모 (Word 의 '메모'처럼 글자 범위에 붙는 메모).
 * 본문 HTML 안에 <span data-memo-id data-memo> 로 들어가서 자동 저장·버전·복원·휴지통을 그대로 따른다.
 * 한 메모가 굵게 등으로 여러 조각이 될 수 있어서 항상 id 로 묶어서 다룬다.
 */
export const MemoMark = Mark.create({
  name: 'memo',
  // 메모 끝에서 이어 쳐도 메모가 늘어나지 않게
  inclusive: false,
  // 같은 글자에 메모 여러 개
  excludes: '',
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-memo-id'),
        renderHTML: (a) => ({ 'data-memo-id': a.id }),
      },
      text: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-memo') ?? '',
        // title: 마우스를 올리면 메모 내용 (읽기 전용 미리보기에서도)
        renderHTML: (a) => ({ 'data-memo': a.text, title: a.text ? `메모: ${a.text}` : '메모' }),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'span[data-memo-id]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes({ class: 'doc-memo' }, HTMLAttributes), 0]
  },
})

export interface MemoInfo {
  id: string
  text: string
  /** 메모가 붙은 글자 (앞부분) */
  quote: string
  from: number
  to: number
}

const QUOTE_MAX = 80

/** 본문 순서대로 메모 목록 */
export function listMemos(editor: Editor): MemoInfo[] {
  // 문서를 바꾸는 순간 이전 편집기는 이미 없어졌을 수 있다
  if (editor.isDestroyed) return []
  const type = editor.schema.marks.memo
  const byId = new Map<string, MemoInfo>()
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText) return
    for (const m of node.marks) {
      if (m.type !== type || !m.attrs.id) continue
      const end = pos + node.nodeSize
      const cur = byId.get(m.attrs.id)
      if (!cur) {
        byId.set(m.attrs.id, { id: m.attrs.id, text: m.attrs.text ?? '', quote: node.text ?? '', from: pos, to: end })
      } else {
        if (cur.quote.length < QUOTE_MAX) cur.quote += (pos > cur.to ? ' … ' : '') + (node.text ?? '')
        cur.to = end
      }
    }
  })
  return [...byId.values()].map((m) => ({ ...m, quote: m.quote.length > QUOTE_MAX ? m.quote.slice(0, QUOTE_MAX) + '…' : m.quote }))
}

function eachRange(editor: Editor, id: string, fn: (from: number, to: number, mark: PMMark) => void) {
  if (editor.isDestroyed) return
  const type = editor.schema.marks.memo
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText) return
    const m = node.marks.find((x) => x.type === type && x.attrs.id === id)
    if (m) fn(pos, pos + node.nodeSize, m)
  })
}

/** 선택한 글자에 새 메모. 선택이 없으면 null */
export function addMemo(editor: Editor): string | null {
  const { from, to, empty } = editor.state.selection
  if (empty) return null
  const id = `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const tr = editor.state.tr.addMark(from, to, editor.schema.marks.memo.create({ id, text: '' }))
  editor.view.dispatch(tr)
  return id
}

export function setMemoText(editor: Editor, id: string, text: string) {
  const type = editor.schema.marks.memo
  const tr = editor.state.tr
  eachRange(editor, id, (from, to, mark) => {
    tr.removeMark(from, to, mark)
    tr.addMark(from, to, type.create({ ...mark.attrs, text }))
  })
  if (tr.docChanged) editor.view.dispatch(tr)
}

export function removeMemo(editor: Editor, id: string) {
  const tr = editor.state.tr
  eachRange(editor, id, (from, to, mark) => tr.removeMark(from, to, mark))
  if (tr.docChanged) editor.view.dispatch(tr)
}

/** 커서가 있는 곳의 메모 (여러 개면 가장 안쪽 = 마지막) */
export function memoAtCursor(editor: Editor): string | null {
  if (editor.isDestroyed) return null
  const type = editor.schema.marks.memo
  const { $from } = editor.state.selection
  const marks = [...($from.nodeAfter?.marks ?? []), ...($from.nodeBefore?.marks ?? [])]
  const m = marks.filter((x) => x.type === type).pop()
  return m ? (m.attrs.id as string) : null
}
