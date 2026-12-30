// PDF 链接导入：安全抓取远程 PDF 并提取逐页文字
import dns from 'node:dns/promises'
import net from 'node:net'
import { AgentError, env } from './llm.mjs'
import { textFromPdfItems } from './text.mjs'

const MAX_BYTES = 15 * 1024 * 1024
const MAX_PAGES = 150

function isPrivateIp(ip) {
  const v = String(ip || '').toLowerCase()
  if (net.isIPv4(v)) {
    const [a, b] = v.split('.').map(Number)
    return (
      a === 10 || a === 127 || a === 0 || a === 255 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    )
  }
  if (net.isIPv6(v)) {
    if (v === '::1' || v === '::') return true
    if (v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb')) return true
    const mapped = v.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return isPrivateIp(mapped[1])
    return false
  }
  return true
}

async function assertPublicUrl(u) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new AgentError('bad_url', '只支持 http 或 https 链接。', 400)
  if (env('ALLOW_PRIVATE_FETCH') === '1') return
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new AgentError('blocked_host', '出于安全考虑，不能抓取内网或本机地址。', 400)
  }
  let addrs
  try {
    addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true, verbatim: true })
  } catch {
    throw new AgentError('dns_failed', '无法解析该链接的域名，请检查地址是否正确。', 400)
  }
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw new AgentError('blocked_host', '出于安全考虑，不能抓取内网或本机地址。', 400)
  }
}

async function download(inputUrl) {
  let url
  try {
    url = new URL(String(inputUrl || '').trim())
  } catch {
    throw new AgentError('bad_url', '链接格式不正确。', 400)
  }
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicUrl(url)
    let res
    try {
      res = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZhiTuExamReview/1.0)', Accept: 'application/pdf,*/*;q=0.8' },
      })
    } catch (e) {
      throw new AgentError('fetch_failed', `下载链接失败：${e?.name === 'TimeoutError' ? '超时' : e?.message || e}`, 400)
    }
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location')
      if (!loc) throw new AgentError('fetch_failed', '链接跳转异常。', 400)
      url = new URL(loc, url)
      continue
    }
    if (!res.ok) throw new AgentError('fetch_failed', `链接返回 HTTP ${res.status}，无法下载。`, 400)
    const len = Number(res.headers.get('content-length') || 0)
    if (len > MAX_BYTES) throw new AgentError('too_large', '文件超过 15 MB 上限。', 413)
    const reader = res.body?.getReader()
    if (!reader) throw new AgentError('fetch_failed', '链接没有返回内容。', 400)
    const chunks = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_BYTES) {
        try { await reader.cancel() } catch { /* ignore */ }
        throw new AgentError('too_large', '文件超过 15 MB 上限。', 413)
      }
      chunks.push(Buffer.from(value))
    }
    const buf = Buffer.concat(chunks)
    const head = buf.subarray(0, 1024).toString('latin1')
    if (!head.includes('%PDF-')) throw new AgentError('not_pdf', '这个链接指向的不是 PDF 文件，请换一个直接的 PDF 地址。', 400)
    return buf
  }
  throw new AgentError('fetch_failed', '链接跳转次数过多。', 400)
}

export async function parsePdfBuffer(buf) {
  let pdfjs
  try {
    pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  } catch (e) {
    throw new AgentError('pdf_engine', `PDF 解析引擎加载失败：${e.message}`, 500)
  }
  let doc
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buf),
      useWorkerFetch: false,
      isEvalSupported: false,
      useSystemFonts: true,
      verbosity: 0,
    }).promise
  } catch (e) {
    throw new AgentError('pdf_invalid', '无法打开这个 PDF（可能已损坏或被加密）。', 400)
  }
  try {
    const pageCount = doc.numPages
    const pages = []
    for (let i = 1; i <= Math.min(pageCount, MAX_PAGES); i++) {
      const page = await doc.getPage(i)
      const tc = await page.getTextContent()
      pages.push({ page: i, text: textFromPdfItems(tc.items) })
      page.cleanup()
    }
    let title = ''
    try {
      const md = await doc.getMetadata()
      title = String(md?.info?.Title || '').trim().slice(0, 80)
    } catch { /* ignore */ }
    return { title, pageCount, pages }
  } finally {
    try { await doc.destroy() } catch { /* ignore */ }
  }
}

export async function fetchAndParsePdfUrl(url) {
  const buf = await download(url)
  const parsed = await parsePdfBuffer(buf)
  return parsed
}
