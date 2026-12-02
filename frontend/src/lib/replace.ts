// 찾아 바꾸기 계산 (순수 함수).

export interface ReplaceOptions {
  find: string
  replace: string
  /** 대소문자 구분 */
  matchCase: boolean
  /** 셀 값 전체가 같을 때만 (아니면 셀 안의 일부도 바꿈) */
  wholeCell: boolean
  /** 대상 열. null 이면 모든 열 */
  col: number | null
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function pattern(opts: ReplaceOptions): RegExp {
  const body = escapeRegExp(opts.find)
  return new RegExp(opts.wholeCell ? `^${body}$` : body, opts.matchCase ? 'g' : 'gi')
}

export interface ReplacePlan {
  /** 바꿀 셀: [행, 열, 새 값] */
  cells: [number, number, string][]
  /** 바뀌는 곳의 수 (한 셀에 여러 번 나오면 여러 곳) */
  occurrences: number
}

/** 무엇이 어떻게 바뀔지 계산한다. 찾을 내용이 비어 있으면 아무것도 바꾸지 않는다. */
export function planReplace(rows: string[][], opts: ReplaceOptions): ReplacePlan {
  const plan: ReplacePlan = { cells: [], occurrences: 0 }
  if (!opts.find) return plan
  const re = pattern(opts)
  rows.forEach((row, r) => {
    row.forEach((value, c) => {
      if (opts.col !== null && c !== opts.col) return
      let count = 0
      // 함수로 바꿔야 바꿀 내용의 $& 같은 글자가 특수 문자로 해석되지 않는다
      const next = value.replace(re, () => {
        count++
        return opts.replace
      })
      if (count) {
        plan.occurrences += count
        if (next !== value) plan.cells.push([r, c, next])
      }
    })
  })
  return plan
}

/** 일치하는 셀 수 (바꿔도 값이 같은 셀 포함) */
export function countMatches(rows: string[][], opts: ReplaceOptions): { cells: number; occurrences: number } {
  if (!opts.find) return { cells: 0, occurrences: 0 }
  const re = pattern(opts)
  let cells = 0
  let occurrences = 0
  rows.forEach((row) =>
    row.forEach((value, c) => {
      if (opts.col !== null && c !== opts.col) return
      const n = value.match(re)?.length ?? 0
      if (n) {
        cells++
        occurrences += n
      }
    }),
  )
  return { cells, occurrences }
}
