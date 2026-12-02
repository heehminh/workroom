import { useReducer } from 'react'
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

function edited(state: TableState, patch: Partial<TableData>): TableState {
  return { ...state, ...patch }
}

function reducer(state: TableState, action: TableAction): TableState {
  switch (action.type) {
    case 'load':
      return { headers: action.data.headers, rows: action.data.rows }
    case 'editCell': {
      if (state.rows[action.row]?.[action.col] === action.value) return state
      const rows = state.rows.slice()
      const row = rows[action.row].slice()
      row[action.col] = action.value
      rows[action.row] = row
      return edited(state, { rows })
    }
    case 'editHeader': {
      const headers = state.headers.slice()
      headers[action.col] = action.value
      return edited(state, { headers })
    }
    case 'insertRow': {
      const rows = state.rows.slice()
      rows.splice(action.at, 0, Array<string>(state.headers.length).fill(''))
      return edited(state, { rows })
    }
    case 'deleteRow':
      return edited(state, { rows: state.rows.filter((_, i) => i !== action.row) })
    case 'addColumn':
      return edited(state, {
        headers: [...state.headers, `열 ${state.headers.length + 1}`],
        rows: state.rows.map((r) => [...r, '']),
      })
    case 'deleteColumn':
      return edited(state, {
        headers: state.headers.filter((_, i) => i !== action.col),
        rows: state.rows.map((r) => r.filter((_, i) => i !== action.col)),
      })
  }
}

export function useTable() {
  return useReducer(reducer, { headers: [], rows: [] })
}
