// 轻量键值存储：线上用 Netlify Blobs（跨实例、冷启动后仍保留）；
// 本地开发或 Blobs 不可用时退回进程内存（挂在 globalThis 上，vite 中间件重新加载模块也不丢）。
import { getStore } from '@netlify/blobs'
import { env } from './llm.mjs'

const g = globalThis
if (!g.__zhituKv) g.__zhituKv = { memory: new Map(), blobsDead: false, stores: new Map(), locks: new Map() }
const kv = () => g.__zhituKv

const MEMORY_MAX = 500

function blobStore(name) {
  const s = kv()
  if (s.blobsDead || env('ZHITU_DISABLE_BLOBS') === '1') return null
  if (s.stores.has(name)) return s.stores.get(name)
  try {
    const store = getStore({ name, consistency: 'strong' })
    s.stores.set(name, store)
    return store
  } catch {
    s.blobsDead = true
    return null
  }
}

export async function kvGet(name, key) {
  const store = blobStore(name)
  if (store) {
    try {
      const rec = await store.get(key, { type: 'json' })
      if (rec && typeof rec === 'object' && 'v' in rec) {
        if (rec.exp && Date.now() > rec.exp) {
          try {
            await store.delete(key)
          } catch {
            /* ignore */
          }
          return null
        }
        return rec.v
      }
    } catch {
      /* Blobs 读写异常时退回内存 */
    }
  }
  const k = `${name}|${key}`
  const m = kv().memory.get(k)
  if (!m) return null
  if (m.exp && Date.now() > m.exp) {
    kv().memory.delete(k)
    return null
  }
  return m.v
}

export async function kvSet(name, key, value, ttlMs = 0) {
  const exp = ttlMs > 0 ? Date.now() + ttlMs : 0
  const k = `${name}|${key}`
  const mem = kv().memory
  mem.set(k, { v: value, exp })
  if (mem.size > MEMORY_MAX) {
    const oldest = mem.keys().next().value
    if (oldest !== undefined) mem.delete(oldest)
  }
  const store = blobStore(name)
  if (store) {
    try {
      await store.setJSON(key, { v: value, exp })
    } catch {
      /* ignore */
    }
  }
}

/** 同一实例内的串行锁：把“读-改-写”计数排队，避免并发请求互相覆盖（跨实例仍可能有少量误差） */
export async function withLock(key, fn) {
  const s = kv()
  const prev = s.locks.get(key) || Promise.resolve()
  const run = prev.then(fn, fn)
  const done = run.then(
    () => undefined,
    () => undefined,
  )
  s.locks.set(key, done)
  try {
    return await run
  } finally {
    if (s.locks.get(key) === done) s.locks.delete(key)
  }
}

/** 当前实例实际可用的存储后端：线上应为 blobs，本地开发/无 Blobs 环境为 memory */
export function kvBackend() {
  return blobStore('__probe') ? 'blobs' : 'memory'
}

export function __resetKvForTests() {
  const s = kv()
  s.memory.clear()
  s.stores.clear()
  s.blobsDead = false
  s.locks.clear()
}
