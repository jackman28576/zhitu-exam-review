// 拆章 · 结构解析：把讲义划分为连续的章节，供知识点提炼分工
import { runStructured } from '../llm.mjs'
import { buildOutlineDigest, clip, toInt } from '../text.mjs'

const SYSTEM = `你是「拆章」，负责解析讲义的整体结构，为后续知识点提炼划分章节。

根据每页的标题线索，把整份讲义划分为 3–12 个连续章节（讲义本身只有 1–2 个部分时也可以更少）。
要求：
1. 章节按原文顺序排列，页码不重叠，尽量覆盖全部正文页（封面、目录、习题页可并入相邻章节或跳过）。
2. title 使用讲义原有的章节标题并保留编号（如“4.1 树的基本概念”），不超过 24 字；原文没有标题时根据内容自拟。
3. startPage / endPage 为 1 起始的 PDF 页码，必须是整数且 startPage ≤ endPage。
4. docTitle 为讲义标题（如“第4章 树与二叉树”）。

只输出 JSON：
{"docTitle":"...","chapters":[{"title":"...","startPage":1,"endPage":3}]}`

function normalize(data, pageCount, fallbackTitle) {
  const chapters = []
  const raw = Array.isArray(data?.chapters) ? data.chapters : []
  const seenIds = new Set()
  for (const c of raw) {
    if (!c || typeof c !== 'object') continue
    let s = toInt(c.startPage, 0)
    let e = toInt(c.endPage, 0)
    s = Math.max(1, Math.min(pageCount, s))
    e = Math.max(1, Math.min(pageCount, e))
    if (e < s) {
      const t = s
      s = e
      e = t
    }
    const title = clip(c.title || '', 26).replace(/[。；;，,]+$/, '') || `第 ${chapters.length + 1} 部分`
    chapters.push({ title, startPage: s, endPage: e })
  }
  chapters.sort((a, b) => a.startPage - b.startPage || a.endPage - b.endPage)
  // 去重叠、去重复
  const out = []
  for (const c of chapters) {
    const prev = out[out.length - 1]
    if (prev) {
      if (c.startPage <= prev.endPage) c.startPage = prev.endPage + 1
      if (c.startPage > pageCount) continue
      if (c.endPage < c.startPage) continue
    }
    const key = `${c.startPage}-${c.endPage}-${c.title}`
    if (seenIds.has(key)) continue
    seenIds.add(key)
    out.push(c)
  }
  if (!out.length) {
    out.push({ title: fallbackTitle || '全部内容', startPage: 1, endPage: pageCount })
  }
  // 超过 12 个时合并尾部
  while (out.length > 12) {
    const last = out.pop()
    out[out.length - 1].endPage = last.endPage
  }
  return out.map((c, i) => ({ id: `c${i + 1}`, title: c.title, startPage: c.startPage, endPage: c.endPage }))
}

export async function run(payload) {
  const pages = Array.isArray(payload?.pages) ? payload.pages : []
  if (!pages.length) return { error: '缺少页面文本' }
  const pageCount = pages.length
  const fallbackTitle = clip(payload?.title || '讲义', 26) || '讲义'
  const digest = buildOutlineDigest(pages)

  const user = `讲义标题参考：${fallbackTitle}\n共 ${pageCount} 页。下面是每页的标题线索：\n\n${digest}\n\n请划分章节。`
  try {
    const { value, meta } = await runStructured({
      system: SYSTEM,
      user,
      attempts: 3,
      maxTokens: 1200,
      temperature: 0.1,
      validate: (data) => {
        if (!Array.isArray(data?.chapters) || !data.chapters.length) return { ok: false, error: '缺少非空的 chapters 数组' }
        let bad = 0
        for (const c of data.chapters) {
          if (!c || typeof c.title !== 'string' || !c.title.trim()) bad++
          const s = Number(c?.startPage)
          const e = Number(c?.endPage)
          if (!Number.isFinite(s) || !Number.isFinite(e) || s < 1 || e > pageCount || s > e) bad++
        }
        if (bad > 0) return { ok: false, error: `有 ${bad} 个章节的 title 为空或页码范围不合法（页码须在 1–${pageCount} 之间且 startPage ≤ endPage）` }
        const docTitle = clip(data.docTitle || fallbackTitle, 40)
        return { ok: true, value: { docTitle, chapters: normalize(data, pageCount, fallbackTitle) } }
      },
    })
    return { result: value, meta }
  } catch (e) {
    // 兜底：整份讲义作为一个章节，不阻断流程
    return {
      result: { docTitle: fallbackTitle, chapters: normalize({ chapters: [] }, pageCount, fallbackTitle) },
      meta: { calls: 0, fallback: true, error: e.message },
    }
  }
}
