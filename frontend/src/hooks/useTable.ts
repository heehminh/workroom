import { useReducer } from 'react'
import type { MarkColor } from '../lib/marks'
import type { TableData } from '../types'

export type TableAction =
  | { type: 'load'; data: TableData }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'editCell'; row: number; col: number; value: string }
  | { type: 'editHeader'; col: number; value: string }
  | { type: 'insertRow'; at: number }
  | { type: 'deleteRow'; row: number }
  | { type: 'addColumn' }
  | { type: 'deleteColumn'; col: number }
  /** cells: [행, 열] 목록. color '' 는 강조 지우기 */
  | { type: 'setMarks'; cells: [number, number][]; color: MarkColor }

/** 편집 기록(실행 취소용)까지 포함한 표 상태 */
export interface TableHistory {
  present: TableData
  past: TableData[]
  future: TableData[]
  /** 직전 편집이 같은 셀(머리글)에 대한 것이면 같은 값. 연속 입력을 실행 취소 한 단계로 묶는 데 쓴다. */
  lastKey: string | null
}

/** 실행 취소로 되돌릴 수 있는 최대 단계 수 */
export const UNDO_LIMIT = 200

const emptyRow = (width: number) => Array<string>(width).fill('')

/**
 * 표 내용을 바꾸는 순수 함수. rows 와 marks 는 항상 같은 모양을 유지한다.
 * 바뀐 행만 새 배열로 만들어 행 컴포넌트 memo 가 유지되게 하고, 변화가 없으면 같은 객체를 돌려준다.
 */
export function applyEdit(state: TableData, action: TableAction): TableData {
  switch (action.type) {
    case 'load':
      return action.data
    case 'undo':
    case 'redo':
      return state // 기록 처리는 tableReducer 에서
    case 'editCell': {
      if (state.rows[action.row]?.[action.col] === undefined) return state
      if (state.rows[action.row][action.col] === action.value) return state
      const rows = state.rows.slice()
      const row = rows[action.row].slice()
      row[action.col] = action.value
      rows[action.row] = row
      return { ...state, rows }
    }
    case 'editHeader': {
      if (state.headers[action.col] === action.value) return state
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

/** 같은 대상을 연속으로 고치는 편집은 실행 취소 한 단계로 묶는다 (글자 하나마다 한 단계가 되지 않게). */
function coalesceKey(action: TableAction): string | null {
  if (action.type === 'editCell') return `cell:${action.row}:${action.col}`
  if (action.type === 'editHeader') return `header:${action.col}`
  return null
}

export function tableReducer(h: TableHistory, action: TableAction): TableHistory {
  switch (action.type) {
    case 'load':
      return { present: action.data, past: [], future: [], lastKey: null }
    case 'undo': {
      if (!h.past.length) return h
      return {
        present: h.past[h.past.length - 1],
        past: h.past.slice(0, -1),
        future: [h.present, ...h.future],
        lastKey: null,
      }
    }
    case 'redo': {
      if (!h.future.length) return h
      return {
        present: h.future[0],
        past: [...h.past, h.present],
        future: h.future.slice(1),
        lastKey: null,
      }
    }
    default: {
      const next = applyEdit(h.present, action)
      if (next === h.present) return h
      const key = coalesceKey(action)
      if (key !== null && key === h.lastKey) return { ...h, present: next, future: [] }
      return { present: next, past: [...h.past, h.present].slice(-UNDO_LIMIT), future: [], lastKey: key }
    }
  }
}

export const emptyHistory: TableHistory = {
  present: { headers: [], rows: [], marks: [] },
  past: [],
  future: [],
  lastKey: null,
}

export function useTable() {
  const [history, dispatch] = useReducer(tableReducer, emptyHistory)
  return {
    table: history.present,
    dispatch,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  }
}
