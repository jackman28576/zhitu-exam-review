import { describe, it, expect, beforeEach } from 'vitest'
import { cacheGet, cacheKey, cacheSet } from '../../netlify/functions/lib/cache.mjs'
import { __resetKvForTests } from '../../netlify/functions/lib/store.mjs'
import { adminAuthorized, dayKey, estimateCostCNY, originAllowed, quotaDecision, quotaLimits } from '../../netlify/functions/lib/guard.mjs'

beforeEach(() => {
  __resetKvForTests()
  delete process.env.AGENT_CACHE_DAYS
  delete process.env.ADMIN_TOKEN
  delete process.env.DAILY_GLOBAL_TOKENS
})

describe('结果缓存', () => {
  it('缓存键与对象字段顺序无关，随智能体 / 模型 / 内容变化', () => {
    const a = cacheKey('gate', 'deepseek-chat', { pages: [{ page: 1, text: 'x' }], fileName: 'a.pdf' })
    const b = cacheKey('gate', 'deepseek-chat', { fileName: 'a.pdf', pages: [{ text: 'x', page: 1 }] })
    expect(a).toBe(b)
    expect(cacheKey('outline', 'deepseek-chat', { fileName: 'a.pdf' })).not.toBe(cacheKey('gate', 'deepseek-chat', { fileName: 'a.pdf' }))
    expect(cacheKey('review', 'deepseek-v4-pro', { x: 1 })).not.toBe(cacheKey('review', 'deepseek-flash', { x: 1 }))
    expect(cacheKey('gate', 'deepseek-chat', { a: 1 })).not.toBe(cacheKey('gate', 'deepseek-chat', { a: 2 }))
  })

  it('写入后可读出；AGENT_CACHE_DAYS=0 时关闭缓存', async () => {
    expect(await cacheSet('k1', { result: { ok: 1 }, meta: { calls: 1 } })).toBe(true)
    expect((await cacheGet('k1')).result.ok).toBe(1)
    process.env.AGENT_CACHE_DAYS = '0'
    expect(await cacheGet('k1')).toBeNull()
    expect(await cacheSet('k2', { result: {} })).toBe(false)
  })
})

describe('来源校验', () => {
  it('允许同源、单文件网页版（Origin=null）与无 Origin；拒绝其它网站', () => {
    expect(originAllowed(null, 'zhitu-exam-review.netlify.app')).toBe(true)
    expect(originAllowed('null', 'zhitu-exam-review.netlify.app')).toBe(true)
    expect(originAllowed('https://zhitu-exam-review.netlify.app', 'zhitu-exam-review.netlify.app')).toBe(true)
    expect(originAllowed('http://127.0.0.1:5173', '127.0.0.1:5173')).toBe(true)
    expect(originAllowed('https://evil.example.com', 'zhitu-exam-review.netlify.app')).toBe(false)
    expect(originAllowed('https://zhitu-exam-review.netlify.app.evil.com', 'zhitu-exam-review.netlify.app')).toBe(false)
    expect(originAllowed('javascript:alert(1)', 'zhitu-exam-review.netlify.app')).toBe(false)
  })
})

describe('每日额度', () => {
  const lim = { globalCalls: 100, globalTokens: 1000, ipCalls: 10, ipTokens: 100 }
  it('未超额返回 null，全站或单 IP 超额给出维度', () => {
    expect(quotaDecision({ modelCalls: 1 }, { modelCalls: 1 }, lim)).toBeNull()
    expect(quotaDecision({ modelCalls: 100 }, {}, lim)).toEqual({ scope: 'global' })
    expect(quotaDecision({ tokens: 1000 }, {}, lim)).toEqual({ scope: 'global' })
    expect(quotaDecision({}, { tokens: 100 }, lim)).toEqual({ scope: 'ip' })
    expect(quotaDecision({}, { modelCalls: 10 }, lim)).toEqual({ scope: 'ip' })
  })
  it('dayKey 按北京时间（UTC+8）切日', () => {
    expect(dayKey(Date.UTC(2026, 11, 29, 16, 30))).toBe('2026-12-30')
    expect(dayKey(Date.UTC(2026, 11, 29, 15, 59))).toBe('2026-12-29')
  })
  it('额度默认值合理且可被环境变量覆盖', () => {
    const d = quotaLimits()
    expect(d.globalTokens).toBe(4000000)
    expect(d.ipTokens).toBe(500000)
    process.env.DAILY_GLOBAL_TOKENS = '12345'
    expect(quotaLimits().globalTokens).toBe(12345)
  })
})

describe('费用估算', () => {
  it('按模型分别计价：pro 的单价高于 flash', () => {
    const flash = estimateCostCNY({ 'deepseek-flash': { promptTokens: 1_000_000, completionTokens: 0 } }, 0, 0)
    const pro = estimateCostCNY({ 'deepseek-v4-pro': { promptTokens: 1_000_000, completionTokens: 0 } }, 0, 0)
    expect(flash).toBeCloseTo(2, 5)
    expect(pro).toBeCloseTo(9.4, 5)
    const mixed = estimateCostCNY({ 'deepseek-flash': { promptTokens: 1_000_000, completionTokens: 1_000_000 }, 'deepseek-v4-pro': { promptTokens: 0, completionTokens: 1_000_000 } }, 0, 0)
    expect(mixed).toBeCloseTo(2 + 8 + 28.2, 5)
  })
  it('没有分模型数据时退回 flash 单价', () => {
    expect(estimateCostCNY(undefined, 0, 1_000_000)).toBeCloseTo(8, 5)
  })
})

describe('管理员鉴权', () => {
  it('未配置 ADMIN_TOKEN 时一律拒绝；配置后需携带正确 token', () => {
    const url = new URL('http://localhost/api/stats')
    expect(adminAuthorized(new Request(url), url)).toBe(false)
    process.env.ADMIN_TOKEN = 'secret-token'
    expect(adminAuthorized(new Request(url), url)).toBe(false)
    const wrong = new Request(url, { headers: { 'x-admin-token': 'wrong-token' } })
    expect(adminAuthorized(wrong, url)).toBe(false)
    const ok = new Request(url, { headers: { 'x-admin-token': 'secret-token' } })
    expect(adminAuthorized(ok, url)).toBe(true)
  })
})
