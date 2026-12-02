import { useReducer } from 'react'
import { moveItem } from '../lib/array'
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
  /** 여러 셀의 값을 한 번에 바꾼다 (범위 지우기, 채우기, 찾아 바꾸기). cells: [행, 열, 값] */
  | { type: 'setCells'; cells: [number, number, string][] }
  /**
   * 붙여넣기. values 의 i번째 줄을 rows[i] 행의 col 열부터 쓴다.
   * rows[i] 가 -1 이거나 없으면 표 끝에 새 행을 만들어 쓰고, 열이 모자라면 열을 늘린다.
   */
  | { type: 'pasteBlock'; rows: number[]; col: number; values: string[][] }
  /** 행 순서를 바꾼다 (정렬 적용). order: 새 순서대로 늘어놓은 기존 행 번호 (모든 행이 한 번씩) */
  | { type: 'reorderRows'; order: number[] }
  /** 열 하나를 from 위치에서 to 위치로 옮긴다 (값·강조 색 함께) */
  | { type: 'moveColumn'; from: number; to: number }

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
    case 'setCells': {
      const rows = state.rows.slice()
      const copied = new Set<number>()
      let changed = false
      for (const [r, c, value] of action.cells) {
        if (rows[r]?.[c] === undefined || rows[r][c] === value) continue
        if (!copied.has(r)) {
          rows[r] = rows[r].slice()
          copied.add(r)
        }
        rows[r][c] = value
        changed = true
      }
      return changed ? { ...state, rows } : state
    }
    case 'pasteBlock': {
      const blockWidth = Math.max(0, ...action.values.map((v) => v.length))
      if (!action.values.length || !blockWidth) return state
      // 열이 모자라면 늘린다
      let next = state
      while (next.headers.length < action.col + blockWidth) next = applyEdit(next, { type: 'addColumn' })
      const width = next.headers.length
      const rows = next.rows.slice()
      const marks = next.marks.slice()
      action.values.forEach((line, i) => {
        let r = action.rows[i] ?? -1
        if (r < 0 || r >= rows.length) {
          rows.push(emptyRow(width))
          marks.push(emptyRow(width))
          r = rows.length - 1
        } else {
          rows[r] = rows[r].slice()
        }
        line.forEach((value, j) => {
          rows[r][action.col + j] = value
        })
      })
      return { headers: next.headers, rows, marks }
    }
    case 'moveColumn': {
      const { from, to } = action
      const width = state.headers.length
      if (from === to || from < 0 || to < 0 || from >= width || to >= width) return state
      return {
        headers: moveItem(state.headers, from, to),
        rows: state.rows.map((r) => moveItem(r, from, to)),
        marks: state.marks.map((r) => moveItem(r, from, to)),
      }
    }
    case 'reorderRows': {
      if (action.order.length !== state.rows.length || action.order.every((r, i) => r === i)) return state
      return {
        ...state,
        rows: action.order.map((r) => state.rows[r]),
        marks: action.order.map((r) => state.marks[r]),
      }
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
