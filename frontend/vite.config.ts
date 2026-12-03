import react from '@vitejs/plugin-react'
import { cpSync, createReadStream, existsSync, statSync } from 'node:fs'
import { dirname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

// 개발 중에는 /api 요청을 FastAPI 로 넘긴다. 포트는 dev.cmd 의 WORKROOM_PORT 와 같아야 한다.
const apiPort = process.env.WORKROOM_PORT ?? process.env.CSV_VIEWER_PORT ?? '8765'

const here = dirname(fileURLToPath(import.meta.url))
const PDFJS_DIR = resolve(here, 'node_modules/pdfjs-dist')
// 한글 등 CID 글꼴(cmaps), 기본 글꼴, 스캔 이미지 해독기(wasm), 색 프로필(iccs)
const PDFJS_ASSETS = ['cmaps', 'standard_fonts', 'wasm', 'iccs']

/** pdf.js 가 필요할 때 받아 가는 파일들을 /pdfjs/ 아래에 둔다 (빌드: dist 로 복사, 개발: 그대로 내보냄) */
function pdfjsAssets(): Plugin {
  let outDir = 'dist'
  return {
    name: 'pdfjs-assets',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    writeBundle() {
      for (const dir of PDFJS_ASSETS) cpSync(join(PDFJS_DIR, dir), join(outDir, 'pdfjs', dir), { recursive: true })
    },
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const rel = normalize(decodeURIComponent((req.url ?? '').split('?')[0])).replace(/^[\\/]+/, '')
        const file = join(PDFJS_DIR, rel)
        if (!PDFJS_ASSETS.includes(rel.split(/[\\/]/)[0]) || !file.startsWith(PDFJS_DIR) || !existsSync(file) || !statSync(file).isFile()) {
          return next()
        }
        if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm')
        createReadStream(file).pipe(res)
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), pdfjsAssets()],
  build: {
    target: 'es2022',
  },
  server: {
    proxy: {
      '/api': `http://127.0.0.1:${apiPort}`,
    },
  },
})
