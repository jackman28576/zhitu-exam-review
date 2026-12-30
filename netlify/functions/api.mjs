// 知图 · 后端入口（Netlify Functions v2）。本地开发时由 vite 插件以同一份处理函数挂载 /api/*。
import { AgentError, llmConfig } from './lib/llm.mjs'
import { fetchAndParsePdfUrl } from './lib/pdf-url.mjs'
import * as gate from './lib/agents/gate.mjs'
import * as outline from './lib/agents/outline.mjs'
import * as extract from './lib/agents/extract.mjs'
import * as map from './lib/agents/map.mjs'
import * as explain from './lib/agents/explain.mjs'
import * as quiz from './lib/agents/quiz.mjs'
import * as review from './lib/agents/review.mjs'

export const config = { path: '/api/*' }

const AGENTS = { gate, outline, extract, map, explain, quiz, review }

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })

// 简单的滑动窗口限流（单实例内存级，足以挡住误用与脚本刷量）
const buckets = new Map()
function rateLimit(key, limit, windowMs) {
  const now = Date.now()
  const b = buckets.get(key)
  if (!b || now > b.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return
  }
  b.count += 1
  if (b.count > limit) throw new AgentError('rate_limited', '请求太频繁了，请稍等片刻再试。', 429)
}

async function readJson(req) {
  const len = Number(req.headers.get('content-length') || 0)
  if (len > 5 * 1024 * 1024) throw new AgentError('too_large', '请求内容过大。', 413)
  const text = await req.text()
  if (text.length > 5 * 1024 * 1024) throw new AgentError('too_large', '请求内容过大。', 413)
  try {
    return JSON.parse(text || '{}')
  } catch {
    throw new AgentError('bad_json', '请求体不是合法 JSON。', 400)
  }
}

function clientKey(req, scope) {
  const ip = req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || ''
  // 本地开发（无代理头）不限流
  if (!ip) return null
  return `${scope}:${ip.split(',')[0].trim()}`
}

export default async function handler(req) {
  const url = new URL(req.url)
  const path = url.pathname.replace(/\/+$/, '') || '/'
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 })
  try {
    if (path === '/api/health') {
      const cfg = llmConfig()
      return json(200, { ok: true, configured: Boolean(cfg.apiKey), model: cfg.model, service: 'zhitu-exam-review' })
    }

    if (path === '/api/parse-pdf') {
      if (req.method !== 'POST') return json(405, { error: { code: 'method', message: '仅支持 POST' } })
      const key = clientKey(req, 'pdf')
      if (key) rateLimit(key, 12, 10 * 60 * 1000)
      const body = await readJson(req)
      const parsed = await fetchAndParsePdfUrl(body?.url)
      const totalChars = parsed.pages.reduce((n, p) => n + p.text.replace(/\s/g, '').length, 0)
      return json(200, { result: { ...parsed, totalChars } })
    }

    const m = path.match(/^\/api\/agent\/([a-z]+)$/)
    if (m) {
      if (req.method !== 'POST') return json(405, { error: { code: 'method', message: '仅支持 POST' } })
      const agent = AGENTS[m[1]]
      if (!agent) return json(404, { error: { code: 'not_found', message: `未知智能体：${m[1]}` } })
      const key = clientKey(req, 'agent')
      if (key) rateLimit(key, 160, 10 * 60 * 1000)
      const body = await readJson(req)
      const out = await agent.run(body)
      if (out.error) return json(400, { error: { code: 'bad_input', message: out.error } })
      return json(200, { result: out.result, meta: out.meta || {} })
    }

    return json(404, { error: { code: 'not_found', message: `没有这个接口：${path}` } })
  } catch (e) {
    if (e instanceof AgentError) return json(e.status || 500, { error: { code: e.code, message: e.message } })
    console.error('[api] unexpected error', e)
    return json(500, { error: { code: 'internal', message: '服务器开小差了，请稍后重试。' } })
  }
}
