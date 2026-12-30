import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PdfPage, SourceDoc, SourceKind } from './types'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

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

function textFromItems(items: unknown[]): string {
  let out = ''
  let lastY: number | null = null
  let lastH = 10
  for (const raw of items) {
    const it = raw as { str?: string; transform?: number[]; hasEOL?: boolean }
    if (!it || typeof it.str !== 'string') continue
    const tr = it.transform || []
    const y = typeof tr[5] === 'number' ? tr[5] : null
    const h = Math.abs(tr[3]) || 10
    if (lastY !== null && y !== null && Math.abs(y - lastY) > Math.max(3, 0.6 * Math.min(h, lastH))) out += '\n'
    out += it.str
    if (it.hasEOL) out += '\n'
    if (y !== null) {
      lastY = y
      lastH = h
    }
  }
  return cleanPageText(out)
}

export function cleanPageText(s: string): string {
  return s
    .replace(/\r/g, '')
    .replace(/([\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g, '$1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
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

export async function loadSamplePdf(url = '/samples/sample-handout.pdf', fileName = '示例讲义 · 数据结构与算法 第4章.pdf'): Promise<SourceDoc> {
  const res = await fetch(url)
  if (!res.ok) throw new Error('示例讲义加载失败，请稍后重试。')
  const buf = new Uint8Array(await res.arrayBuffer())
  return loadPdfFromBytes(buf, fileName, 'sample')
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
