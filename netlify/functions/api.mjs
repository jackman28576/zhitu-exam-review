// 知图 · 后端入口（Netlify Functions v2）。本地开发时由 vite 插件以同一份处理函数挂载 /api/*。
import { AgentError, env, llmConfig } from './lib/llm.mjs'
import { fetchAndParsePdfUrl } from './lib/pdf-url.mjs'
import { cacheGet, cacheKey, cacheSet, cacheTtlMs } from './lib/cache.mjs'
import { adminAuthorized, originAllowed, quotaCheck, quotaRecord, recordCacheHit, usageToday } from './lib/guard.mjs'
import * as gate from './lib/agents/gate.mjs'
import * as outline from './lib/agents/outline.mjs'
import * as extract from './lib/agents/extract.mjs'
import * as map from './lib/agents/map.mjs'
import * as explain from './lib/agents/explain.mjs'
import * as quiz from './lib/agents/quiz.mjs'
import * as review from './lib/agents/review.mjs'

export const config = { path: '/api/*' }

const AGENTS = { gate, outline, extract, map, explain, quiz, review }

// 允许单文件网页版（用 file:// 打开，Origin 为 null）跨域调用线上后端；接口本身公开、无凭据、按来源 + 限流 + 每日额度约束
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '600',
}

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS },
  })

// 简单的滑动窗口限流（单实例内存级，挡住误用与脚本刷量；跨实例的额度由 guard.mjs 的每日配额负责）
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

function checkOrigin(req) {
  const origin = req.headers.get('origin')
  const host = req.headers.get('host') || ''
  if (!originAllowed(origin, host)) {
    throw new AgentError('bad_origin', '这个网页没有权限调用知图接口。', 403)
  }
}

const modelFor = (agentId, cfg) => (agentId === 'review' ? cfg.reviewModel : cfg.model)

export default async function handler(req) {
  const url = new URL(req.url)
  const path = url.pathname.replace(/\/+$/, '') || '/'
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  try {
    if (path === '/api/health') {
      const cfg = llmConfig()
      return json(200, {
        ok: true,
        configured: Boolean(cfg.apiKey),
        model: cfg.model,
        reviewModel: cfg.reviewModel,
        cacheDays: Math.round(cacheTtlMs() / (24 * 3600 * 1000)),
        service: 'zhitu-exam-review',
      })
    }

    if (path === '/api/stats') {
      if (!adminAuthorized(req, url)) return json(404, { error: { code: 'not_found', message: '没有这个接口：' + path } })
      return json(200, { result: await usageToday() })
    }

    if (path === '/api/parse-pdf') {
      if (req.method !== 'POST') return json(405, { error: { code: 'method', message: '仅支持 POST' } })
      checkOrigin(req)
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
      const agentId = m[1]
      const agent = AGENTS[agentId]
      if (!agent) return json(404, { error: { code: 'not_found', message: `未知智能体：${agentId}` } })
      checkOrigin(req)
      const key = clientKey(req, 'agent')
      if (key) rateLimit(key, 160, 10 * 60 * 1000)
      const body = await readJson(req)

      // 同一输入 + 同一模型 → 直接复用缓存结果，不调用模型、不计额度
      const model = modelFor(agentId, llmConfig())
      const ck = cacheKey(agentId, model, body)
      const hit = await cacheGet(ck)
      if (hit) {
        await recordCacheHit()
        return json(200, { result: hit.result, meta: { ...(hit.meta || {}), cached: true } })
      }

      await quotaCheck(key ? key.split(':')[1] : null)
      const out = await agent.run(body)
      if (out.error) return json(400, { error: { code: 'bad_input', message: out.error } })
      if (out.result !== undefined && (out.meta?.calls || 0) > 0) {
        await cacheSet(ck, { result: out.result, meta: out.meta })
        await quotaRecord(key ? key.split(':')[1] : null, agentId, out.meta)
      }
      return json(200, { result: out.result, meta: out.meta || {} })
    }

    return json(404, { error: { code: 'not_found', message: `没有这个接口：${path}` } })
  } catch (e) {
    if (e instanceof AgentError) return json(e.status || 500, { error: { code: e.code, message: e.message } })
    console.error('[api] unexpected error', e)
    return json(500, { error: { code: 'internal', message: '服务器开小差了，请稍后重试。' } })
  }
}
