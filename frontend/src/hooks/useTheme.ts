import { useState } from 'react'

/** system: 윈도우 설정을 따름 / light, dark: 강제 */
export type Theme = 'system' | 'light' | 'dark'

/** index.html 의 첫 화면 스크립트도 같은 키를 읽는다 (바꾸면 함께 바꿀 것) */
export const THEME_KEY = 'csv-viewer:theme'

export function readTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY)
    if (v === 'light' || v === 'dark') return v
  } catch {
    /* 저장소 사용 불가 */
  }
  return 'system'
}

/** <html data-theme> 을 바꾸면 index.css 의 color-scheme 이 바뀌고, light-dark() 색이 따라 바뀐다 */
export function applyTheme(theme: Theme) {
  const root = document.documentElement
  if (theme === 'system') delete root.dataset.theme
  else root.dataset.theme = theme
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(readTheme)

  const setTheme = (next: Theme) => {
    setThemeState(next)
    applyTheme(next)
    try {
      if (next === 'system') localStorage.removeItem(THEME_KEY)
      else localStorage.setItem(THEME_KEY, next)
    } catch {
      /* 저장소 사용 불가: 이번 창에서만 적용 */
    }
  }

  return { theme, setTheme }
}
