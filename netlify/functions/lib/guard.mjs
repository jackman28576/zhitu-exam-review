// 接口防刷：来源校验 + 每日额度（按 IP 与全站）+ 用量统计（本地不依赖 Blobs 时退回进程内存）
import crypto from 'node:crypto'
import { AgentError, env } from './llm.mjs'
import { kvBackend, kvGet, kvSet, withLock } from './store.mjs'

const USAGE_STORE = 'zhitu-usage'
const USAGE_TTL = 4 * 24 * 3600 * 1000

/** 按北京时间（UTC+8）切日 */
export function dayKey(t = Date.now()) {
  return new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

/**
 * 浏览器跨站调用校验：允许同源页面、单文件网页版（file:// 的 Origin 为 null）与 ALLOWED_ORIGINS 里登记的来源；
 * 其它网站的页面不能拿知图接口当免费代理。没有 Origin 的非浏览器客户端由限流与每日额度约束。
 */
export function originAllowed(origin, reqHost) {
  if (!origin) return true
  if (origin === 'null') return true
  const extra = env('ALLOWED_ORIGINS', '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (extra.includes(origin)) return true
  try {
    const o = new URL(origin)
    if (o.protocol !== 'http:' && o.protocol !== 'https:') return false
    const host = String(reqHost || '').toLowerCase()
    if (host && o.host.toLowerCase() === host) return true
    // 同一站点的其它域名（Netlify 预览/分支部署等）
    if (/\.netlify\.app$/i.test(o.hostname) && o.hostname.toLowerCase().startsWith('zhitu-exam-review')) return true
  } catch {
    /* ignore */
  }
  return false
}

export function quotaLimits() {
  const num = (k, d) => {
    const n = Number(env(k, ''))
    return Number.isFinite(n) && n > 0 ? n : d
  }
  return {
    globalCalls: num('DAILY_GLOBAL_MODEL_CALLS', 1200),
    globalTokens: num('DAILY_GLOBAL_TOKENS', 4_000_000),
    ipCalls: num('DAILY_IP_MODEL_CALLS', 220),
    ipTokens: num('DAILY_IP_TOKENS', 500_000),
  }
}

/** 纯函数：判断是否超额，返回 null 或超额的维度 */
export function quotaDecision(globalUsage, ipUsage, limits) {
  const g = globalUsage || {}
  const u = ipUsage || {}
  if ((g.modelCalls || 0) >= limits.globalCalls || (g.tokens || 0) >= limits.globalTokens) return { scope: 'global' }
  if ((u.modelCalls || 0) >= limits.ipCalls || (u.tokens || 0) >= limits.ipTokens) return { scope: 'ip' }
  return null
}

async function mutateGlobal(day, fn) {
  return withLock(`usage:${day}`, async () => {
    const key = `day:${day}:global`
    const cur = (await kvGet(USAGE_STORE, key)) || {}
    const next = fn({ ...cur })
    await kvSet(USAGE_STORE, key, next, USAGE_TTL)
    return next
  })
}

/** 模型调用前检查额度；requests 计数（缓存命中不计）在这里累加 */
export async function quotaCheck(ip) {
  if (!ip) return
  const day = dayKey()
  const lim = quotaLimits()
  const [g, u] = await Promise.all([kvGet(USAGE_STORE, `day:${day}:global`), kvGet(USAGE_STORE, `day:${day}:ip:${ip}`)])
  const over = quotaDecision(g, u, lim)
  if (over) {
    const message = over.scope === 'global' ? '今天站点的生成额度已经用完了，明天再来吧。' : '今天这台设备的使用额度已用完，明天再来吧。'
    throw new AgentError('quota_exceeded', message, 429)
  }
  await mutateGlobal(day, (d) => ({ ...d, requests: (Number(d.requests) || 0) + 1 }))
}

export async function recordCacheHit() {
  await mutateGlobal(dayKey(), (d) => ({ ...d, cacheHits: (Number(d.cacheHits) || 0) + 1 }))
}

/** 模型调用成功后记账：全站 token / 调用次数 + 单 IP 用量 */
export async function quotaRecord(ip, agentId, meta) {
  const calls = Number(meta?.calls || 0)
  const pt = Number(meta?.promptTokens || 0)
  const ct = Number(meta?.completionTokens || 0)
  if (!calls && !pt && !ct) return
  const day = dayKey()
  await mutateGlobal(day, (d) => {
    const byAgent = { ...(d.byAgent || {}), [agentId]: ((d.byAgent || {})[agentId] || 0) + 1 }
    const modelKey = String(meta?.model || 'default')
    const byModel = { ...(d.byModel || {}) }
    const bm = byModel[modelKey] || { calls: 0, promptTokens: 0, completionTokens: 0 }
    byModel[modelKey] = { calls: bm.calls + 1, promptTokens: bm.promptTokens + pt, completionTokens: bm.completionTokens + ct }
    return {
      ...d,
      modelRequests: (Number(d.modelRequests) || 0) + 1,
      modelCalls: (Number(d.modelCalls) || 0) + calls,
      promptTokens: (Number(d.promptTokens) || 0) + pt,
      completionTokens: (Number(d.completionTokens) || 0) + ct,
      tokens: (Number(d.tokens) || 0) + pt + ct,
      byAgent,
      byModel,
    }
  })
  if (ip) {
    await withLock(`usage:${day}`, async () => {
      const key = `day:${day}:ip:${ip}`
      const cur = (await kvGet(USAGE_STORE, key)) || {}
      await kvSet(USAGE_STORE, key, { modelCalls: (Number(cur.modelCalls) || 0) + calls, tokens: (Number(cur.tokens) || 0) + pt + ct }, USAGE_TTL)
    })
  }
}

const round4 = (n) => Math.round(n * 10000) / 10000

// 高峰时段单价（元 / 百万 tokens，按 DeepSeek 官网价折算；空闲时段减半）。
// 这里按“输入全部缓存未命中”估算，是费用上限（实际通常更低）。
const PRICE_PEAK_CNY = {
  flash: { input: 2, output: 8 },
  pro: { input: 9.4, output: 28.2 },
}

export function estimateCostCNY(byModel, promptTokens, completionTokens) {
  const keys = byModel && typeof byModel === 'object' ? Object.keys(byModel) : []
  if (keys.length) {
    let sum = 0
    for (const name of keys) {
      const v = byModel[name] || {}
      const p = /pro/i.test(name) ? PRICE_PEAK_CNY.pro : PRICE_PEAK_CNY.flash
      sum += ((Number(v.promptTokens) || 0) * p.input + (Number(v.completionTokens) || 0) * p.output) / 1_000_000
    }
    return sum
  }
  return (promptTokens * PRICE_PEAK_CNY.flash.input + completionTokens * PRICE_PEAK_CNY.flash.output) / 1_000_000
}

export async function usageToday() {
  const day = dayKey()
  const g = (await kvGet(USAGE_STORE, `day:${day}:global`)) || {}
  const prompt = Number(g.promptTokens) || 0
  const completion = Number(g.completionTokens) || 0
  let peak
  const byModel = g.byModel && typeof g.byModel === 'object' && Object.keys(g.byModel).length ? g.byModel : null
  if (byModel) {
    // 分模型计价；升级前没有模型明细的旧数据按 flash 单价补齐
    let mp = 0
    let mc = 0
    for (const v of Object.values(byModel)) {
      mp += Number(v?.promptTokens) || 0
      mc += Number(v?.completionTokens) || 0
    }
    peak = estimateCostCNY(byModel, 0, 0) + (Math.max(0, prompt - mp) * PRICE_PEAK_CNY.flash.input + Math.max(0, completion - mc) * PRICE_PEAK_CNY.flash.output) / 1_000_000
  } else {
    peak = estimateCostCNY(null, prompt, completion)
  }
  return {
    day,
    storage: kvBackend(),
    requests: Number(g.requests) || 0,
    modelRequests: Number(g.modelRequests) || 0,
    modelCalls: Number(g.modelCalls) || 0,
    cacheHits: Number(g.cacheHits) || 0,
    promptTokens: prompt,
    completionTokens: completion,
    tokens: prompt + completion,
    byAgent: g.byAgent || {},
    byModel: byModel || {},
    limits: quotaLimits(),
    estCostPeakCNY: round4(peak),
    estCostOffPeakCNY: round4(peak / 2),
  }
}

export function adminAuthorized(req, url) {
  const expected = env('ADMIN_TOKEN')
  if (!expected) return false
  const got = String(req.headers.get('x-admin-token') || url.searchParams.get('token') || '')
  const a = Buffer.from(got)
  const b = Buffer.from(expected)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
