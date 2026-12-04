import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table'
import TextAlign from '@tiptap/extension-text-align'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import { EditorContent, Extension, useEditor, useEditorState, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Selection } from '@tiptap/pm/state'
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { addMemo, MemoMark } from '../lib/memoMark'
import { applyAnchor, type ScrollAnchor } from '../lib/scrollAnchor'

/** 토글 제목에서 Enter: 내용 첫 줄이 비어 있으면 새 줄을 만들지 않고 그 줄로 간다 (빈 줄이 남지 않게) */
const ToggleEnter = Extension.create({
  name: 'toggleEnter',
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { $head, empty } = editor.state.selection
        if (!empty || $head.parent.type.name !== 'detailsSummary') return false
        const details = $head.node(-1)
        const first = details.childCount > 1 ? details.child(1).firstChild : null
        if (!details.attrs.open || !first || first.type.name !== 'paragraph' || first.content.size > 0) return false
        return editor.commands.setTextSelection($head.after() + 2) // 제목 뒤 → 내용 안 → 첫 줄 안
      },
    }
  },
})

/** 서식 편집기에 쓰는 확장. 미리보기(읽기 전용)도 같은 것을 써야 모양이 같다. */
const DOC_EXTENSIONS = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    // 링크는 항상 새 탭으로 연다 (편집 중에는 Ctrl+클릭)
    link: { openOnClick: false, autolink: true, HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' } },
  }),
  Highlight,
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  Image.configure({ allowBase64: true }),
  TableKit.configure({ table: { resizable: true } }),
  CharacterCount,
  MemoMark,
  // 토글 (접었다 펴는 블록). 열림/닫힘도 문서에 저장한다
  Details.configure({
    persist: true,
    openWithoutDelay: true,
    HTMLAttributes: { class: 'toggle' },
    renderToggleButton: ({ element, isOpen }) => {
      element.className = 'toggle-btn'
      element.setAttribute('aria-label', isOpen ? '토글 접기' : '토글 펼치기')
      element.setAttribute('aria-expanded', String(isOpen))
      element.title = isOpen ? '접기' : '펼치기'
    },
  }),
  DetailsSummary,
  DetailsContent,
  ToggleEnter,
]

interface Props {
  /** 처음 내용 (HTML). 문서를 바꿀 때는 key 를 바꿔 새로 만든다. */
  initialContent: string
  onChange: (html: string) => void
  /** 열자마자 이 자리로 스크롤하고 그 화면 맨 위 줄에 커서를 둔다 (나란히 보기에서 자리 바꿀 때) */
  startAt?: ScrollAnchor | null
  /** 스크롤 칸 (지금 보는 자리를 읽을 때) */
  scrollRef?: RefObject<HTMLDivElement | null>
  /** 편집기가 만들어지면 알려 준다 (메모 패널이 쓴다) */
  onEditor?: (editor: Editor | null) => void
  /** 메모를 새로 달았거나 본문의 메모를 눌렀을 때 */
  onMemo?: (id: string, created: boolean) => void
}

/** 그림 파일을 base64 로 본문에 넣는다 (서버에 따로 저장하지 않으므로 큰 그림은 문서가 무거워진다) */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function DocEditor({ initialContent, onChange, startAt, scrollRef, onEditor, onMemo }: Props) {
  const onMemoRef = useRef(onMemo)
  useEffect(() => {
    onMemoRef.current = onMemo
  })
  const imageInput = useRef<HTMLInputElement>(null)
  const ownScroll = useRef<HTMLDivElement>(null)
  const scroll = scrollRef ?? ownScroll
  const editor = useEditor({
    extensions: [...DOC_EXTENSIONS, Placeholder.configure({
        // 토글 제목이 비어 있으면 '토글 제목' (나머지는 빈 문서의 첫 줄에만 보인다: CSS)
        includeChildren: true,
        showOnlyCurrent: false,
        placeholder: ({ node }) => (node.type.name === 'detailsSummary' ? '토글 제목' : '여기에 내용을 쓰세요…'),
      })],
    content: initialContent,
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
    editorProps: {
      attributes: { class: 'doc-content', spellcheck: 'false' },
      // 편집 중 링크는 Ctrl(⌘)+클릭으로 새 탭에서 연다
      handleClick: (_view, _pos, event) => {
        const target = event.target as HTMLElement
        const a = target.closest('a')
        if (a?.href && (event.ctrlKey || event.metaKey)) {
          window.open(a.href, '_blank', 'noopener,noreferrer')
          return true
        }
        // 메모가 붙은 글자를 누르면 메모 패널에서 그 메모를 보여 준다 (커서는 그대로 놓인다)
        const memo = target.closest('[data-memo-id]')?.getAttribute('data-memo-id')
        if (memo) onMemoRef.current?.(memo, false)
        return false
      },
    },
  })

  useEffect(() => {
    if (!onEditor) return
    onEditor(editor)
    return () => onEditor(null)
  }, [editor, onEditor])

  const memo = () => {
    if (!editor) return
    const id = addMemo(editor)
    if (id) onMemoRef.current?.(id, true)
    else alert('메모를 달 글자를 먼저 선택하세요.')
  }
  // Ctrl+Alt+M (Word 와 같은 단축키)
  const memoKey = useRef(memo)
  useEffect(() => {
    memoKey.current = memo
  })
  useEffect(() => {
    if (!editor) return
    const dom = editor.view.dom
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && !e.shiftKey && e.code === 'KeyM') {
        e.preventDefault()
        memoKey.current()
      }
    }
    dom.addEventListener('keydown', onKey)
    return () => dom.removeEventListener('keydown', onKey)
  }, [editor])

  // 처음 한 번만: 보던 자리로 스크롤 → 화면 맨 위 줄에 커서
  const startRef = useRef(startAt)
  useEffect(() => {
    const at = startRef.current
    startRef.current = null
    if (!editor || !at) return
    const frame = requestAnimationFrame(() => {
      const box = scroll.current
      if (!box || !applyAnchor(box, at)) return editor.commands.focus('start')
      const content = box.querySelector('.doc-content')
      const r = (content ?? box).getBoundingClientRect()
      const top = Math.max(r.top, box.getBoundingClientRect().top) + 24
      // 글 시작 x (본문 안쪽 여백 바로 다음) → 그 줄 맨 앞에 커서
      const textLeft = (content?.firstElementChild ?? content ?? box).getBoundingClientRect().left
      const hit = editor.view.posAtCoords({ left: textLeft + 1, top })
      const before = box.scrollTop
      editor
        .chain()
        .command(({ tr }) => {
          if (hit) tr.setSelection(Selection.near(tr.doc.resolve(hit.pos)))
          return true
        })
        .focus(undefined, { scrollIntoView: false })
        .run()
      box.scrollTop = before
    })
    return () => cancelAnimationFrame(frame)
  }, [editor, scroll])

  const insertImage = async (file: File) => {
    if (!file.type.startsWith('image/')) return
    if (file.size > MAX_IMAGE_BYTES) {
      alert('그림이 너무 큽니다 (최대 5MB).')
      return
    }
    editor?.chain().focus().setImage({ src: await readAsDataUrl(file), alt: file.name }).run()
  }

  if (!editor) return null
  return (
    <div className="doc-editor">
      <FormatBar editor={editor} onPickImage={() => imageInput.current?.click()} onMemo={memo} />
      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void insertImage(file)
          e.target.value = ''
        }}
      />
      <div
        ref={scroll}
        className="doc-scroll"
        onClick={(e) => {
          // 종이 바깥 빈 곳을 눌러도 본문 끝으로 커서가 가게
          if (e.target === e.currentTarget) editor.chain().focus('end').run()
        }}
      >
        <EditorContent editor={editor} className="doc-page" />
      </div>
      <WordCount editor={editor} />
    </div>
  )
}

function WordCount({ editor }: { editor: Editor }) {
  // 목록·기록의 글자 수(공백 제외)와 맞춘다
  const { chars, withSpaces, words } = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      chars: e.state.doc.textContent.replace(/\s/g, '').length,
      withSpaces: e.storage.characterCount.characters() as number,
      words: e.storage.characterCount.words() as number,
    }),
  })
  return (
    <div className="doc-footer muted small">
      {chars.toLocaleString()}자 (공백 포함 {withSpaces.toLocaleString()}자) · 단어 {words.toLocaleString()}개
    </div>
  )
}

/** 읽기 전용 미리보기 (버전 보기) */
export function DocPreview({ content }: { content: string }) {
  const editor = useEditor({
    extensions: DOC_EXTENSIONS,
    content,
    editable: false,
    editorProps: { attributes: { class: 'doc-content' } },
  })
  return <EditorContent editor={editor} className="doc-page preview" />
}

function Btn(p: { label: string; title: string; on?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className={`fmt-btn${p.on ? ' on' : ''}`}
      title={p.title}
      aria-label={p.label}
      aria-pressed={p.on}
      disabled={p.disabled}
      // 버튼을 눌러도 본문 선택이 풀리지 않게
      onMouseDown={(e) => e.preventDefault()}
      onClick={p.onClick}
    >
      {p.children}
    </button>
  )
}

function FormatBar({ editor, onPickImage, onMemo }: { editor: Editor; onPickImage: () => void; onMemo: () => void }) {
  // 커서 위치의 서식 상태만 골라 구독한다 (글자를 칠 때마다 전체를 다시 그리지 않게)
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      block: e.isActive('heading', { level: 1 })
        ? 'h1'
        : e.isActive('heading', { level: 2 })
          ? 'h2'
          : e.isActive('heading', { level: 3 })
            ? 'h3'
            : 'p',
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      highlight: e.isActive('highlight'),
      code: e.isActive('code'),
      link: e.isActive('link'),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      details: e.isActive('details'),
      codeBlock: e.isActive('codeBlock'),
      align: (['center', 'right', 'justify'] as const).find((a) => e.isActive({ textAlign: a })) ?? 'left',
      table: e.isActive('table'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      hasSelection: !e.state.selection.empty,
    }),
  })
  const chain = () => editor.chain().focus()

  const setLink = () => {
    const prev = editor.getAttributes('link').href as string | undefined
    const url = prompt('링크 주소 (비우면 링크 제거)', prev ?? 'https://')
    if (url === null) return
    if (!url.trim() || url.trim() === 'https://') chain().extendMarkRange('link').unsetLink().run()
    else chain().extendMarkRange('link').setLink({ href: url.trim() }).run()
  }

  return (
    <div className="format-bar" role="toolbar" aria-label="서식">
      <div className="btn-group">
        <Btn label="실행 취소" title="실행 취소 (Ctrl+Z)" disabled={!s.canUndo} onClick={() => chain().undo().run()}>
          ↶
        </Btn>
        <Btn label="다시 실행" title="다시 실행 (Ctrl+Y)" disabled={!s.canRedo} onClick={() => chain().redo().run()}>
          ↷
        </Btn>
      </div>
      <select
        className="fmt-select"
        aria-label="문단 스타일"
        value={s.block}
        onChange={(e) => {
          const v = e.target.value
          if (v === 'p') chain().setParagraph().run()
          else chain().setHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run()
        }}
      >
        <option value="p">본문</option>
        <option value="h1">제목 1</option>
        <option value="h2">제목 2</option>
        <option value="h3">제목 3</option>
      </select>
      <div className="btn-group">
        <Btn label="굵게" title="굵게 (Ctrl+B)" on={s.bold} onClick={() => chain().toggleBold().run()}>
          <b>B</b>
        </Btn>
        <Btn label="기울임" title="기울임 (Ctrl+I)" on={s.italic} onClick={() => chain().toggleItalic().run()}>
          <i>I</i>
        </Btn>
        <Btn label="밑줄" title="밑줄 (Ctrl+U)" on={s.underline} onClick={() => chain().toggleUnderline().run()}>
          <u>U</u>
        </Btn>
        <Btn label="취소선" title="취소선" on={s.strike} onClick={() => chain().toggleStrike().run()}>
          <s>S</s>
        </Btn>
        <Btn label="형광펜" title="형광펜" on={s.highlight} onClick={() => chain().toggleHighlight().run()}>
          <span className="fmt-highlight">가</span>
        </Btn>
        <Btn label="코드" title="코드 (글자)" on={s.code} onClick={() => chain().toggleCode().run()}>
          {'</>'}
        </Btn>
        <Btn label="링크" title="링크 넣기·고치기" on={s.link} onClick={setLink}>
          🔗
        </Btn>
      </div>
      <div className="btn-group">
        {(
          [
            ['left', '왼쪽 정렬', '⯇'],
            ['center', '가운데 정렬', '≡'],
            ['right', '오른쪽 정렬', '⯈'],
          ] as const
        ).map(([a, label, icon]) => (
          <Btn key={a} label={label} title={label} on={s.align === a} onClick={() => chain().setTextAlign(a).run()}>
            {icon}
          </Btn>
        ))}
      </div>
      <div className="btn-group">
        <Btn label="글머리 기호 목록" title="글머리 기호 목록" on={s.bullet} onClick={() => chain().toggleBulletList().run()}>
          •≡
        </Btn>
        <Btn label="번호 목록" title="번호 목록" on={s.ordered} onClick={() => chain().toggleOrderedList().run()}>
          1.
        </Btn>
        <Btn label="인용" title="인용" on={s.quote} onClick={() => chain().toggleBlockquote().run()}>
          ❝
        </Btn>
        <Btn
          label="토글"
          title="토글: 접었다 펴는 블록 (선택한 줄을 토글 안에 넣는다. 다시 누르면 풀기)"
          on={s.details}
          onClick={() => (s.details ? chain().unsetDetails().run() : chain().setDetails().updateAttributes('details', { open: true }).run())}
        >
          ▸≡
        </Btn>
        <Btn label="코드 블록" title="코드 블록" on={s.codeBlock} onClick={() => chain().toggleCodeBlock().run()}>
          {'{ }'}
        </Btn>
        <Btn label="구분선" title="구분선" onClick={() => chain().setHorizontalRule().run()}>
          ―
        </Btn>
      </div>
      <div className="btn-group">
        <Btn label="그림 넣기" title="그림 넣기" onClick={onPickImage}>
          🖼
        </Btn>
        <Btn
          label="표 넣기"
          title="표 넣기 (3×3)"
          onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        >
          ▦
        </Btn>
        <Btn
          label="메모 달기"
          title="선택한 글자에 메모 달기 (Ctrl+Alt+M)"
          disabled={!s.hasSelection}
          onClick={onMemo}
        >
          💬
        </Btn>
      </div>
      {s.table && (
        <div className="btn-group table-tools">
          <Btn label="위에 행 추가" title="위에 행 추가" onClick={() => chain().addRowBefore().run()}>
            ↑행
          </Btn>
          <Btn label="아래에 행 추가" title="아래에 행 추가" onClick={() => chain().addRowAfter().run()}>
            ↓행
          </Btn>
          <Btn label="왼쪽에 열 추가" title="왼쪽에 열 추가" onClick={() => chain().addColumnBefore().run()}>
            ←열
          </Btn>
          <Btn label="오른쪽에 열 추가" title="오른쪽에 열 추가" onClick={() => chain().addColumnAfter().run()}>
            →열
          </Btn>
          <Btn label="행 삭제" title="행 삭제" onClick={() => chain().deleteRow().run()}>
            −행
          </Btn>
          <Btn label="열 삭제" title="열 삭제" onClick={() => chain().deleteColumn().run()}>
            −열
          </Btn>
          <Btn label="표 삭제" title="표 삭제" onClick={() => chain().deleteTable().run()}>
            ✕표
          </Btn>
        </div>
      )}
      <Btn label="서식 지우기" title="서식 지우기" onClick={() => chain().unsetAllMarks().clearNodes().run()}>
        ⌫
      </Btn>
    </div>
  )
}
