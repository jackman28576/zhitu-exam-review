// 提炼 · 知识点挖掘：从一个章节的正文里提炼知识点，并给出原文依据
import { runStructured } from '../llm.mjs'
import { clip, locateQuote, norm, pagesBlock, toInt, uniqBy } from '../text.mjs'

const SYSTEM = `你是「提炼」，负责从讲义的一节内容中提取考试要点的知识点。

请通读下面的讲义原文（按页标注），提炼其中最重要的知识点，数量控制在 3–5 个（内容较少时可更少）。
要求：
1. 每个知识点是一个可独立考查的概念、性质、方法、公式或结论；不要按句子逐条罗列，也不要把同一主题拆得太碎（如“性质1”和“性质2”可以合并为一条）。
2. title：知识点名称，名词性短语，不超过 16 字（如“二叉树的性质”“先序遍历”）。
3. page：该知识点主要所在的 PDF 页码（整数，只能取下面出现过的页码，取首次系统讲解它的那一页）。
4. quote：从该页原文中逐字摘录的一句完整依据（10–36 字，必须与原文完全一致，不要改写、不要加省略号，不要从句子中间截断）。
5. gist：一句话说清它的核心（不超过 45 字）。
6. keywords：2–4 个关键词。
7. importance：从“核心 / 常考 / 了解”中选一个——“核心”是本节主干概念与定理，“常考”是常见题型涉及的方法，“了解”是辅助性内容。优先保留前两类，辅助性细节最多留一条。
8. 按原文先后顺序输出；只提取原文确实讲了的内容，不要补充原文里没有的知识点。
9. 如果这段内容是本章小结、复习回顾或习题，不要重复提炼前面已经讲过的知识点，只保留其中确有新意或可作为考点的少量内容（可以少于 3 个）。

只输出 JSON：
{"points":[{"title":"...","page":3,"quote":"...","gist":"...","keywords":["..."],"importance":"核心"}]}`

const IMPORTANCE = new Set(['核心', '常考', '了解'])

/** 截取完整的一句作为原文依据，避免从句子中间截断 */
function shortQuote(q, max = 56) {
  const s = String(q || '').replace(/\s+/g, ' ').trim()
  if (s.length <= max) return s
  const head = s.slice(0, max)
  const cut = Math.max(head.lastIndexOf('。'), head.lastIndexOf('；'), head.lastIndexOf('！'), head.lastIndexOf('？'), head.lastIndexOf('，'))
  return cut >= 8 ? head.slice(0, cut) : head
}

function validate(data, pageNums) {
  if (!Array.isArray(data?.points) || !data.points.length) return { ok: false, error: 'points 必须是非空数组' }
  const bad = []
  data.points.forEach((p, i) => {
    if (!p || typeof p.title !== 'string' || !p.title.trim()) bad.push(`第 ${i + 1} 个知识点缺少 title`)
    else if (typeof p.gist !== 'string' || !p.gist.trim()) bad.push(`第 ${i + 1} 个知识点缺少 gist`)
    else if (!pageNums.includes(toInt(p?.page, -1))) bad.push(`第 ${i + 1} 个知识点的 page=${p?.page} 不在给定页码内（只能是 ${pageNums.join('、')}）`)
  })
  if (bad.length) return { ok: false, error: bad.slice(0, 3).join('；') }
  return { ok: true, value: data.points }
}

export async function run(payload) {
  const pages = (Array.isArray(payload?.pages) ? payload.pages : [])
    .map((p) => ({ page: toInt(p.page, 0), text: String(p.text || '') }))
    .filter((p) => p.page > 0)
  if (!pages.length) return { error: '缺少页面文本' }
  const chapterTitle = clip(payload?.chapterTitle || '本节内容', 40)
  const pageNums = pages.map((p) => p.page)

  const user = `章节：${chapterTitle}\n页码范围：第 ${pageNums[0]}–${pageNums[pageNums.length - 1]} 页\n\n${pagesBlock(pages, 9000)}\n\n请提炼这一节的知识点。`
  const { value, meta } = await runStructured({
    system: SYSTEM,
    user,
    attempts: 3,
    maxTokens: 1500,
    temperature: 0.15,
    validate: (data) => validate(data, pageNums),
  })

  // 归一化 + 用原文定位校准页码 / 依据
  const points = []
  for (const raw of value) {
    const title = clip(raw.title, 22)
    if (!title) continue
    let page = toInt(raw.page, pageNums[0])
    if (!pageNums.includes(page)) page = pageNums[0]
    let quote = shortQuote(raw.quote || '', 56)
    let grounded = false
    if (quote) {
      const at = locateQuote(quote, pages)
      if (at) {
        page = at
        grounded = true
      } else {
        quote = ''
      }
    }
    const keywords = Array.isArray(raw.keywords)
      ? uniqBy(
          raw.keywords.map((k) => clip(k, 12)).filter(Boolean),
          norm,
        ).slice(0, 4)
      : []
    const importance = IMPORTANCE.has(raw.importance) ? raw.importance : '常考'
    points.push({
      title,
      page,
      quote: grounded ? quote : '',
      gist: clip(raw.gist, 60),
      keywords,
      importance,
    })
  }
  const deduped = uniqBy(points, (p) => norm(p.title))
  if (!deduped.length) {
    return { error: '未能从该节中提炼出有效知识点' }
  }
  return { result: { points: deduped }, meta }
}
