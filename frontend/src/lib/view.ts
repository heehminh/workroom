// 표를 "어떻게 보여줄지" 계산하는 순수 함수들 (검색, 열 필터, 정렬). 데이터 자체는 바꾸지 않는다.

export type FilterOp = 'contains' | 'equals' | 'notEquals' | 'startsWith' | 'empty' | 'notEmpty' | 'gt' | 'lt'

export interface ColumnFilter {
  op: FilterOp
  value: string
}

export interface SortSpec {
  col: number
  dir: 'asc' | 'desc'
}

export const FILTER_OPS: { op: FilterOp; label: string; needsValue: boolean }[] = [
  { op: 'contains', label: '포함', needsValue: true },
  { op: 'equals', label: '같음', needsValue: true },
  { op: 'notEquals', label: '같지 않음', needsValue: true },
  { op: 'startsWith', label: '~로 시작', needsValue: true },
  { op: 'gt', label: '보다 큼 (>)', needsValue: true },
  { op: 'lt', label: '보다 작음 (<)', needsValue: true },
  { op: 'empty', label: '비어 있음', needsValue: false },
  { op: 'notEmpty', label: '비어 있지 않음', needsValue: false },
]

/** "1,234.5" "-3" " 42 " 같은 값을 숫자로. 숫자가 아니면 null */
export function toNumber(value: string): number | null {
  const s = value.trim().replace(/,/g, '')
  if (!s || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null
  return Number(s)
}

const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })

/** 오름차순 비교. 둘 다 숫자면 숫자로, 아니면 글자로 비교. 빈 칸은 방향과 상관없이 맨 뒤 (compareRows 에서 처리) */
export function compareValues(a: string, b: string): number {
  const na = toNumber(a)
  const nb = toNumber(b)
  if (na !== null && nb !== null) return na - nb
  if (na !== null) return -1 // 숫자를 글자보다 앞에
  if (nb !== null) return 1
  return collator.compare(a, b)
}

export function matchesFilter(value: string, f: ColumnFilter): boolean {
  const v = value.trim().toLowerCase()
  const q = f.value.trim().toLowerCase()
  switch (f.op) {
    case 'contains':
      return v.includes(q)
    case 'equals':
      return v === q
    case 'notEquals':
      return v !== q
    case 'startsWith':
      return v.startsWith(q)
    case 'empty':
      return v === ''
    case 'notEmpty':
      return v !== ''
    case 'gt':
    case 'lt': {
      if (v === '') return false
      const cmp = compareValues(value.trim(), f.value.trim())
      return f.op === 'gt' ? cmp > 0 : cmp < 0
    }
  }
}

/** 조건이 빈 필터(값이 필요한데 비어 있음)는 걸지 않은 것으로 본다 */
export function isActiveFilter(f: ColumnFilter | undefined): f is ColumnFilter {
  if (!f) return false
  const def = FILTER_OPS.find((o) => o.op === f.op)
  return !def?.needsValue || f.value.trim() !== ''
}

/** 정렬 순서대로 행 번호를 늘어놓는다. 같은 값이면 원래 순서 유지 */
export function sortIndices(rows: string[][], indices: number[], sort: SortSpec): number[] {
  const sign = sort.dir === 'asc' ? 1 : -1
  return indices.slice().sort((i, j) => {
    const a = rows[i][sort.col] ?? ''
    const b = rows[j][sort.col] ?? ''
    const ea = a.trim() === ''
    const eb = b.trim() === ''
    if (ea || eb) return ea === eb ? i - j : ea ? 1 : -1
    return sign * compareValues(a, b) || i - j
  })
}

/** 검색어·열 필터·정렬을 적용해 화면에 보일 행 번호 목록을 만든다 */
export function computeView(
  rows: string[][],
  query: string,
  filters: Record<number, ColumnFilter>,
  sort: SortSpec | null,
): number[] {
  const q = query.trim().toLowerCase()
  const active = Object.entries(filters)
    .filter(([, f]) => isActiveFilter(f))
    .map(([col, f]) => [Number(col), f] as const)
  let out: number[] = []
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    if (q && !row.some((cell) => cell.toLowerCase().includes(q))) continue
    if (!active.every(([col, f]) => matchesFilter(row[col] ?? '', f))) continue
    out.push(i)
  }
  if (sort) out = sortIndices(rows, out, sort)
  return out
}
