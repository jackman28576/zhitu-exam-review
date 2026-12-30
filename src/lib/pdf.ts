import * as pdfjs from 'pdfjs-dist'
import workerSource from 'pdfjs-dist/build/pdf.worker.min.mjs?raw'
import type { PdfPage, SourceDoc, SourceKind } from './types'

// 把 pdf.js 的 worker 内联进包里：普通网页版与单文件网页版（file:// 直接打开）都能用，不再依赖单独的 worker 文件
pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
export const MAX_PAGES = 150

// 当前会话的 PDF 文档对象（用于“翻回原文页”时渲染 canvas），不进入状态仓库
let sessionPdf: pdfjs.PDFDocumentProxy | null = null
let sessionBytes: Uint8Array | null = null

export function hasRenderablePdf() {
  return Boolean(sessionPdf)
}
export function getSessionBytes() {
  return sessionBytes
}

/** 当前文档没有可渲染的 PDF 字节（链接导入 / 恢复存档）时清掉旧文档缓存 */
export function clearSessionPdf() {
  if (sessionPdf) {
    try {
      void (sessionPdf as unknown as { destroy?: () => Promise<void> }).destroy?.()
    } catch {
      /* ignore */
    }
  }
  sessionPdf = null
  sessionBytes = null
}

// 版面感知的文本拼接（与后端 netlify/functions/lib/text.mjs 保持一致）：
// 按 y 归并成行、按 x 间隙区分词间空格与跨列间隔、按行首 x 还原缩进，尽量保留代码/公式/列表的层次。
function textFromItems(items: unknown[]): string {
  const lines: { y: number; h: number; x0: number; end: number; parts: string[] }[] = []
  let cur: { y: number; h: number; x0: number; end: number; parts: string[] } | null = null
  const flush = () => {
    if (cur && cur.parts.length) lines.push(cur)
    cur = null
  }
  const pushItem = (it: { str: string; transform?: number[]; width?: number }) => {
    const tr = it.transform || []
    const x = typeof tr[4] === 'number' ? tr[4] : 0
    const y = typeof tr[5] === 'number' ? tr[5] : 0
    const h = Math.abs(tr[3]) || Math.abs(tr[0]) || 10
    const w = typeof it.width === 'number' && it.width > 0 ? it.width : it.str.length * h * 0.5
    if (cur && Math.abs(y - cur.y) <= Math.max(2, 0.45 * Math.min(h, cur.h))) {
      const gap = x - cur.end
      if (gap > h * 2.2) cur.parts.push('\u00A0')
      else if (gap > Math.max(1.2, h * 0.28)) cur.parts.push(' ')
      cur.end = Math.max(cur.end, x + w)
      cur.h = Math.max(cur.h, h)
    } else {
      flush()
      cur = { y, h, x0: x, end: x + w, parts: [] }
    }
    cur.parts.push(it.str)
  }
  for (const raw of items) {
    const it = raw as { str?: string; transform?: number[]; width?: number; hasEOL?: boolean } | null
    if (!it || typeof it.str !== 'string') continue
    if (it.str) pushItem({ str: it.str, transform: it.transform, width: it.width })
    if (it.hasEOL) flush()
  }
  flush()
  if (!lines.length) return ''
  // 以出现最多的行首位置（中位数）作为正文左边距，正文行不缩进，标题/代码/列表相对它缩进
  const xs = lines.map((l) => l.x0).sort((a, b) => a - b)
  const base = xs[Math.floor(xs.length / 2)]
  const out = lines.map((l) => {
    const dx = l.x0 - base
    let indent = dx > l.h * 0.9 ? Math.min(12, Math.round(dx / (l.h * 0.55))) : 0
    if (indent < 2) indent = 0
    const body = l.parts.join('').replace(/^[ \t]+|[ \t]+$/g, '')
    return ' '.repeat(indent) + body
  })
  return cleanPageText(out.join('\n'))
}

export function cleanPageText(s: string): string {
  return s
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => {
      const m = line.match(/^[ \t]*/)
      const lead = Math.min(m ? m[0].length : 0, 12)
      let body = line.slice(m ? m[0].length : 0)
      body = body.replace(/([\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g, '$1')
      body = body.replace(/[ \t]+/g, ' ').replace(/\u00A0+/g, ' ').replace(/[ \t]+$/g, '')
      return body ? ' '.repeat(lead) + body : ''
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

interface OpenResult {
  title: string
  pageCount: number
  pages: PdfPage[]
}

async function openPdf(bytes: Uint8Array): Promise<OpenResult> {
  const task = pdfjs.getDocument({ data: bytes.slice() })
  const pdf = await task.promise
  if (sessionPdf) {
    try {
      await (sessionPdf as unknown as { destroy?: () => Promise<void> }).destroy?.()
    } catch {
      /* ignore */
    }
  }
  sessionPdf = pdf
  const pageCount = pdf.numPages
  const pages: PdfPage[] = []
  for (let i = 1; i <= Math.min(pageCount, MAX_PAGES); i++) {
    const page = await pdf.getPage(i)
    const tc = await page.getTextContent()
    pages.push({ page: i, text: textFromItems(tc.items as unknown[]) })
    page.cleanup()
  }
  let title = ''
  try {
    const md = await pdf.getMetadata()
    title = String((md?.info as { Title?: string } | undefined)?.Title || '').trim()
  } catch {
    /* ignore */
  }
  return { title, pageCount, pages }
}

function toDoc(kind: SourceKind, fileName: string, res: OpenResult): SourceDoc {
  const totalChars = res.pages.reduce((n, p) => n + p.text.replace(/\s/g, '').length, 0)
  return { kind, fileName, pageCount: res.pageCount, pages: res.pages, totalChars }
}

export async function loadPdfFromBytes(bytes: Uint8Array, fileName: string, kind: SourceKind): Promise<SourceDoc> {
  sessionBytes = bytes
  const res = await openPdf(bytes)
  return toDoc(kind, fileName, res)
}

export async function loadPdfFromFile(file: File): Promise<SourceDoc> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
  if (!isPdf) throw new Error('请选择 PDF 文件（.pdf）。')
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('文件超过 20 MB，请压缩后再上传。')
  const buf = new Uint8Array(await file.arrayBuffer())
  try {
    return await loadPdfFromBytes(buf, file.name, 'upload')
  } catch {
    throw new Error('无法打开这个 PDF（文件可能已损坏或被加密）。')
  }
}

export function sampleHandoutUrl(): string {
  const base =
    typeof window !== 'undefined'
      ? String((window as unknown as { __ZHITU_SAMPLE_BASE__?: string }).__ZHITU_SAMPLE_BASE__ || '').replace(/\/+$/, '')
      : ''
  return base + '/samples/sample-handout.pdf'
}

export async function loadSamplePdf(url = sampleHandoutUrl(), fileName = '示例讲义 · 数据结构与算法 第4章.pdf'): Promise<SourceDoc> {
  let res: Response
  try {
    res = await fetch(url)
  } catch {
    throw new Error('连不上知图线上服务，请检查网络后重试。')
  }
  if (!res.ok) throw new Error('示例讲义加载失败，请稍后重试。')
  const buf = new Uint8Array(await res.arrayBuffer())
  return loadPdfFromBytes(buf, fileName, 'sample')
}

/** 当前会话里 PDF 的总页数（没有可渲染文档时返回 0） */
export function sessionPageCount(): number {
  return sessionPdf ? sessionPdf.numPages : 0
}

/** 把指定页渲染到一张离屏 canvas（OCR 用），targetWidth 为输出像素宽度；失败返回 null */
export async function renderPageToCanvas(pageNo: number, targetWidth = 1700): Promise<HTMLCanvasElement | null> {
  if (!sessionPdf) return null
  try {
    const page = await sessionPdf.getPage(pageNo)
    const base = page.getViewport({ scale: 1 })
    const scale = Math.min(3, Math.max(1, targetWidth / base.width))
    const vp = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(vp.width)
    canvas.height = Math.floor(vp.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    await page.render({ canvas, canvasContext: ctx, viewport: vp } as never).promise
    page.cleanup()
    return canvas
  } catch {
    return null
  }
}

// 同一 canvas 上并发渲染会相互打断（React StrictMode 会把 effect 连跑两次）。
// 每次调用领一个递增的“代次”，旧代次在拿到页面后自动让位，绝不碰已经被新代次接管的画布。
interface CanvasRenderState {
  gen: number
  task?: { cancel: () => void }
}
const renderStates = new WeakMap<HTMLCanvasElement, CanvasRenderState>()

/** 把指定页渲染到 canvas（用于「翻回原文」抽屉） */
export async function renderPdfPage(pageNo: number, canvas: HTMLCanvasElement, cssWidth: number): Promise<boolean> {
  if (!sessionPdf) return false
  let st = renderStates.get(canvas)
  if (!st) {
    st = { gen: 0 }
    renderStates.set(canvas, st)
  }
  const gen = ++st.gen
  st.task?.cancel()
  st.task = undefined
  const page = await sessionPdf.getPage(pageNo)
  if (gen !== st.gen) return false
  const base = page.getViewport({ scale: 1 })
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const scale = (cssWidth / base.width) * dpr
  const vp = page.getViewport({ scale })
  canvas.width = Math.floor(vp.width)
  canvas.height = Math.floor(vp.height)
  canvas.style.width = `${cssWidth}px`
  canvas.style.height = `${Math.floor(vp.height / dpr)}px`
  const ctx = canvas.getContext('2d')
  if (!ctx) return false
  const task = page.render({ canvas, canvasContext: ctx, viewport: vp } as never)
  st.task = task
  try {
    await task.promise
    return gen === st.gen
  } catch (e) {
    if ((e as Error)?.name === 'RenderingCancelledException') return false
    throw e
  } finally {
    if (st.task === task) st.task = undefined
  }
}
