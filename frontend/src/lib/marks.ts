// 셀 강조 색. 백엔드 app/table.py 의 MARK_COLORS 와 맞춰야 한다.
// 실제 색은 index.css 의 .mark-<이름> 에서 정한다.
export const MARK_COLORS = [
  { id: 'yellow', label: '노랑' },
  { id: 'green', label: '초록' },
  { id: 'blue', label: '파랑' },
  { id: 'red', label: '빨강' },
  { id: 'purple', label: '보라' },
] as const

/** '' = 강조 없음 */
export type MarkColor = (typeof MARK_COLORS)[number]['id'] | ''
