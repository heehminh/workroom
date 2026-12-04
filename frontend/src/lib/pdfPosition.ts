/**
 * PDF 를 보던 자리 (버전마다). 다시 열면 같은 확대 비율·같은 자리에서 시작한다.
 * 이 브라우저에만 기억하고, 오래된 것부터 지워서 최근 100개만 남긴다.
 */
export interface PdfPosition {
  /** 화면 맨 위에 걸친 페이지 (0부터) */
  page: number
  /** 그 페이지에서 화면 위로 지나간 비율 (0~1) */
  into: number
  scale: number
}

const KEY = 'workroom:pdf-pos'
const MAX = 100

type Store = Record<string, PdfPosition & { t: number }>

function readStore(): Store {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Store) : {}
  } catch {
    return {}
  }
}

export function readPdfPosition(versionId: number): PdfPosition | null {
  const p = readStore()[versionId]
  if (!p || !Number.isFinite(p.page) || !Number.isFinite(p.into) || !Number.isFinite(p.scale) || p.scale <= 0) return null
  return { page: p.page, into: p.into, scale: p.scale }
}

export function writePdfPosition(versionId: number, pos: PdfPosition) {
  try {
    const store = readStore()
    store[versionId] = { ...pos, t: Date.now() }
    const keys = Object.keys(store)
    if (keys.length > MAX) {
      keys
        .sort((a, b) => store[a].t - store[b].t)
        .slice(0, keys.length - MAX)
        .forEach((k) => delete store[k])
    }
    localStorage.setItem(KEY, JSON.stringify(store))
  } catch {
    /* 저장소를 못 쓰면 기억하지 않는다 */
  }
}
