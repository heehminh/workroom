import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 개발 중에는 /api 요청을 FastAPI 로 넘긴다. 포트는 dev.cmd 의 WORKROOM_PORT 와 같아야 한다.
const apiPort = process.env.WORKROOM_PORT ?? process.env.CSV_VIEWER_PORT ?? '8765'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': `http://127.0.0.1:${apiPort}`,
    },
  },
})
