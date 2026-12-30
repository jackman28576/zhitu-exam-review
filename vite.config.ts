import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

// 本地开发/预览时，把 /api/* 交给与 Netlify Functions 完全相同的处理器
// （netlify/functions/api.mjs），保证本地与线上行为一致。
function localApi(): Plugin {
  const mount = (server: { middlewares: { use: (fn: unknown) => void } }) => {
    server.middlewares.use(async (req: any, res: any, next: () => void) => {
      const url: string = req.url || ''
      if (!url.startsWith('/api/')) return next()
      try {
        const mod = await import(
          pathToFileURL(path.resolve(process.cwd(), 'netlify/functions/api.mjs')).href +
            `?t=${Date.now()}`
        )
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c))
        const body = chunks.length ? Buffer.concat(chunks) : undefined
        const headers = new Headers()
        for (const [k, v] of Object.entries(req.headers)) {
          if (typeof v === 'string') headers.set(k, v)
          else if (Array.isArray(v)) headers.set(k, v.join(', '))
        }
        const request = new Request('http://localhost' + url, {
          method: req.method,
          headers,
          body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
        })
        const response: Response = await mod.default(request, {})
        res.statusCode = response.status
        response.headers.forEach((v, k) => res.setHeader(k, v))
        const buf = Buffer.from(await response.arrayBuffer())
        res.end(buf)
      } catch (err: any) {
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ error: { code: 'local_dev_error', message: String(err?.stack || err) } }))
      }
    })
  }
  return {
    name: 'zhitu-local-api',
    configureServer(server) {
      mount(server as any)
    },
    configurePreviewServer(server) {
      mount(server as any)
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of [
    'DEEPSEEK_API_KEY',
    'LLM_BASE_URL',
    'LLM_MODEL',
    'LLM_REVIEW_MODEL',
    'LLM_REVIEW_EFFORT',
    'ALLOW_PRIVATE_FETCH',
    'AGENT_CACHE_DAYS',
    'DAILY_GLOBAL_MODEL_CALLS',
    'DAILY_GLOBAL_TOKENS',
    'DAILY_IP_MODEL_CALLS',
    'DAILY_IP_TOKENS',
    'ALLOWED_ORIGINS',
    'ADMIN_TOKEN',
  ]) {
    if (env[key] && !process.env[key]) process.env[key] = env[key]
  }
  return {
    plugins: [react(), localApi(), standaloneGlobals()],
    server: { host: '127.0.0.1', port: 5173, strictPort: true },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true },
    build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  }
})

// 构建“单文件网页版”时（ZHITU_STANDALONE_API_BASE=https://…）向页面注入线上后端地址；
// 普通构建不设置该环境变量，页面仍然走同源 /api。
function standaloneGlobals(): Plugin {
  return {
    name: 'zhitu-standalone-globals',
    transformIndexHtml(html) {
      const base = process.env.ZHITU_STANDALONE_API_BASE
      if (!base) return html
      const b = JSON.stringify(base.replace(/\/+$/, ''))
      return html.replace(
        '</head>',
        `    <script>window.__ZHITU_API_BASE__=${b};window.__ZHITU_SAMPLE_BASE__=${b};</script>\n  </head>`,
      )
    },
  }
}
