import { useReducer } from 'react'
import type { MarkColor } from '../lib/marks'
import type { TableData } from '../types'

export type TableState = TableData

export type TableAction =
  | { type: 'load'; data: TableData }
  | { type: 'editCell'; row: number; col: number; value: string }
  | { type: 'editHeader'; col: number; value: string }
  | { type: 'insertRow'; at: number }
  | { type: 'deleteRow'; row: number }
  | { type: 'addColumn' }
  | { type: 'deleteColumn'; col: number }
  /** cells: [행, 열] 목록. color '' 는 강조 지우기 */
  | { type: 'setMarks'; cells: [number, number][]; color: MarkColor }

const emptyRow = (width: number) => Array<string>(width).fill('')

// rows 와 marks 는 항상 같은 모양을 유지한다. 바뀐 행만 새 배열로 만들어 행 컴포넌트 memo 가 유지되게 한다.
function reducer(state: TableState, action: TableAction): TableState {
  switch (action.type) {
    case 'load':
      return action.data
    case 'editCell': {
      if (state.rows[action.row]?.[action.col] === action.value) return state
      const rows = state.rows.slice()
      const row = rows[action.row].slice()
      row[action.col] = action.value
      rows[action.row] = row
      return { ...state, rows }
    }
    case 'editHeader': {
      const headers = state.headers.slice()
      headers[action.col] = action.value
      return { ...state, headers }
    }
    case 'insertRow': {
      const rows = state.rows.slice()
      const marks = state.marks.slice()
      rows.splice(action.at, 0, emptyRow(state.headers.length))
      marks.splice(action.at, 0, emptyRow(state.headers.length))
      return { ...state, rows, marks }
    }
    case 'deleteRow':
      return {
        ...state,
        rows: state.rows.filter((_, i) => i !== action.row),
        marks: state.marks.filter((_, i) => i !== action.row),
      }
    case 'addColumn':
      return {
        headers: [...state.headers, `열 ${state.headers.length + 1}`],
        rows: state.rows.map((r) => [...r, '']),
        marks: state.marks.map((r) => [...r, '']),
      }
    case 'deleteColumn': {
      const without = (r: string[]) => r.filter((_, i) => i !== action.col)
      return {
        headers: without(state.headers),
        rows: state.rows.map(without),
        marks: state.marks.map(without),
      }
    }
    case 'setMarks': {
      const marks = state.marks.slice()
      const copied = new Set<number>()
      let changed = false
      for (const [r, c] of action.cells) {
        if (marks[r]?.[c] === undefined || marks[r][c] === action.color) continue
        if (!copied.has(r)) {
          marks[r] = marks[r].slice()
          copied.add(r)
        }
        marks[r][c] = action.color
        changed = true
      }
      return changed ? { ...state, marks } : state
    }
  }
}

export function useTable() {
  return useReducer(reducer, { headers: [], rows: [], marks: [] })
}
