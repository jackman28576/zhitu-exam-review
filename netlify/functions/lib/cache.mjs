// 智能体结果缓存：同一份讲义（同样的输入）再跑一次时，已完成的环节直接复用，不再调用模型、不再计费。
// 键 = 智能体 + 所用模型 + 规范化后的请求体；TTL 由 AGENT_CACHE_DAYS 控制（默认 7 天，设 0 关闭）。
import crypto from 'node:crypto'
import { env } from './llm.mjs'
import { kvGet, kvSet } from './store.mjs'

const STORE = 'zhitu-agent-cache'
// 改了提示词或返回结构就加一，旧缓存自动作废
export const CACHE_VERSION = 'v1'
const MAX_VALUE_BYTES = 600 * 1024

function stable(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v)
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']'
  const keys = Object.keys(v).sort()
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
}

export function cacheKey(agentId, model, body) {
  const h = crypto.createHash('sha256')
  h.update(`${CACHE_VERSION}|${agentId}|${model || ''}|`)
  h.update(stable(body))
  return 'k:' + h.digest('hex')
}

export function cacheTtlMs() {
  const days = Number(env('AGENT_CACHE_DAYS', '7'))
  return Number.isFinite(days) && days > 0 ? days * 24 * 3600 * 1000 : 0
}

export async function cacheGet(key) {
  if (!cacheTtlMs()) return null
  const rec = await kvGet(STORE, key)
  return rec && typeof rec === 'object' && 'result' in rec ? rec : null
}

export async function cacheSet(key, value) {
  const ttl = cacheTtlMs()
  if (!ttl) return false
  try {
    if (Buffer.byteLength(JSON.stringify(value), 'utf8') > MAX_VALUE_BYTES) return false
  } catch {
    return false
  }
  await kvSet(STORE, key, value, ttl)
  return true
}
