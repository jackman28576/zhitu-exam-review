// 扫描件 OCR：用 pdf.js 把页面渲染成图片，再交给 tesseract.js 在浏览器本机识别文字（实验性）。
// 识别引擎与语言模型（fast 版：中文约 1.7 MB、英文约 2 MB）首次使用时从 CDN 下载，之后由浏览器缓存。
import { createWorker } from 'tesseract.js'
import { cleanPageText, renderPageToCanvas, sessionPageCount } from './pdf'
import type { PdfPage } from './types'

export const OCR_MAX_PAGES = 30
const LANG_PATH = 'https://tessdata.projectnaptha.com/4.0.0_fast'

export type OcrProgress = (done: number, total: number, label: string) => void

export async function ocrCurrentPdf(onProgress: OcrProgress): Promise<PdfPage[]> {
  const total = Math.min(sessionPageCount(), OCR_MAX_PAGES)
  if (!total) throw new Error('没有可以识别的 PDF 页面。')
  let page = 0
  onProgress(0, total, '正在准备 OCR 识别引擎（首次需联网下载约 4 MB 语言模型）…')
  const worker = await createWorker(['chi_sim', 'eng'], 1, {
    langPath: LANG_PATH,
    logger: (m: { status?: string; progress?: number }) => {
      if (page && m.status === 'recognizing text') {
        const pct = Math.round((Number(m.progress) || 0) * 100)
        onProgress(page - 1, total, `正在识别第 ${page}/${total} 页… ${Math.min(99, pct)}%`)
      }
    },
  })
  try {
    const pages: PdfPage[] = []
    for (let i = 1; i <= total; i++) {
      page = i
      onProgress(i - 1, total, `正在识别第 ${i}/${total} 页…`)
      const canvas = await renderPageToCanvas(i, 1700)
      if (!canvas) throw new Error(`第 ${i} 页渲染失败，无法识别。`)
      const { data } = await worker.recognize(canvas)
      pages.push({ page: i, text: cleanPageText(String(data?.text || '')) })
      canvas.width = 0
      canvas.height = 0
    }
    return pages
  } finally {
    try {
      await worker.terminate()
    } catch {
      /* ignore */
    }
  }
}
