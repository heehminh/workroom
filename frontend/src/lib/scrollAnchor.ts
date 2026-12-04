/**
 * 문서에서 '보고 있던 자리'를 기억했다가 다른 칸(편집기/미리보기)에서 같은 자리로 스크롤한다.
 * 두 칸 모두 같은 확장으로 그리므로 본문(.doc-content)의 맨 위 단락 순서가 같다.
 */
export interface ScrollAnchor {
  /** 화면 맨 위에 걸친 단락 번호 (본문 바로 아래 자식 순서) */
  index: number
  /** 그 단락에서 화면 위로 지나간 비율 (0~1) */
  into: number
}

function blocks(scroll: HTMLElement): HTMLElement[] {
  const content = scroll.querySelector('.doc-content')
  return content ? (Array.from(content.children) as HTMLElement[]) : []
}

/** 지금 화면 맨 위에 보이는 자리 */
export function readAnchor(scroll: HTMLElement | null | undefined): ScrollAnchor | null {
  if (!scroll) return null
  const top = scroll.getBoundingClientRect().top
  const list = blocks(scroll)
  const index = list.findIndex((b) => b.getBoundingClientRect().bottom > top + 1)
  if (index < 0) return null
  const r = list[index].getBoundingClientRect()
  const into = r.height > 0 ? Math.min(1, Math.max(0, (top - r.top) / r.height)) : 0
  return { index, into }
}

/** 기억한 자리로 스크롤. 본문이 아직 없으면 false */
export function applyAnchor(scroll: HTMLElement | null | undefined, a: ScrollAnchor): boolean {
  if (!scroll) return false
  const list = blocks(scroll)
  if (!list.length) return false
  const b = list[Math.min(a.index, list.length - 1)]
  const r = b.getBoundingClientRect()
  const top = scroll.getBoundingClientRect().top
  scroll.scrollTop += r.top - top + a.into * r.height
  return true
}
