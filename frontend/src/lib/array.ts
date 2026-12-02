/** from 위치의 항목을 꺼내 to 위치에 넣은 새 배열 */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const out = items.slice()
  const [item] = out.splice(from, 1)
  out.splice(to, 0, item)
  return out
}

/** from → to 로 항목을 옮겼을 때, 원래 index 에 있던 항목의 새 위치 */
export function indexAfterMove(index: number, from: number, to: number): number {
  if (index === from) return to
  if (from < index && index <= to) return index - 1
  if (to <= index && index < from) return index + 1
  return index
}
