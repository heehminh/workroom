// 엑셀·구글 시트와 주고받는 클립보드 형식 (탭으로 칸, 줄바꿈으로 행을 나눈 텍스트).
// 칸 안에 탭·줄바꿈·따옴표가 있으면 큰따옴표로 감싸고 따옴표는 두 번 쓴다 (엑셀과 같은 규칙).

export function toTsv(values: string[][]): string {
  const quote = (v: string) => (/[\t\r\n"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  return values.map((row) => row.map(quote).join('\t')).join('\r\n')
}

export function parseTsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let i = 0
  let atFieldStart = true

  while (i < text.length) {
    const ch = text[i]
    if (atFieldStart && ch === '"') {
      // 따옴표로 감싼 칸: 닫는 따옴표까지 그대로 읽는다
      const close = findClosingQuote(text, i + 1)
      if (close !== -1) {
        field = text.slice(i + 1, close).replace(/""/g, '"')
        i = close + 1
        atFieldStart = false
        continue
      }
    }
    atFieldStart = false
    if (ch === '\t') {
      row.push(field)
      field = ''
      atFieldStart = true
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      atFieldStart = true
    } else {
      field += ch
    }
    i++
  }
  // 마지막 줄 (엑셀은 끝에 줄바꿈을 붙이므로, 그 경우 빈 줄은 만들지 않는다)
  if (!atFieldStart || row.length || field) {
    row.push(field)
    rows.push(row)
  }
  return rows.length ? rows : [['']]
}

/** 닫는 따옴표 위치. 그 뒤가 탭·줄바꿈·끝이 아니면 따옴표로 감싼 칸이 아닌 것으로 보고 -1 */
function findClosingQuote(text: string, from: number): number {
  let i = from
  while (i < text.length) {
    if (text[i] === '"') {
      if (text[i + 1] === '"') {
        i += 2
        continue
      }
      const next = text[i + 1]
      return next === undefined || next === '\t' || next === '\n' || next === '\r' ? i : -1
    }
    i++
  }
  return -1
}
