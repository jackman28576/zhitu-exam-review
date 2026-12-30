// 文本处理与校验工具（后端）

export const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。、；：？！“”‘’"'（）()《》〈〉【】\[\]{}…—–\-·.,;:?!~`|/\\_]/g, '')

export const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n) + '…' : t
}

export const toInt = (v, fallback = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(n) : fallback
}

export const uniqBy = (arr, keyFn) => {
  const seen = new Set()
  const out = []
  for (const x of arr) {
    const k = keyFn(x)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(x)
  }
  return out
}

/** 从 PDF 文本项拼出带换行的页面文本（换行判断相对于字号，避免把上下标拆成多行） */
export function textFromPdfItems(items) {
  let out = ''
  let lastY = null
  let lastH = 10
  for (const it of items) {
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

export function cleanPageText(s) {
  return String(s ?? '')
    .replace(/\r/g, '')
    .replace(/([\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g, '$1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** 在一组页面里定位一段引文，返回命中的页码（找不到返回 0） */
export function locateQuote(quote, pages) {
  const q = norm(quote)
  if (q.length < 4) return 0
  for (const p of pages) if (norm(p.text).includes(q)) return p.page
  // 引文可能含省略号拼接的多段
  const frags = String(quote)
    .split(/…+|\.{3,}|——+/)
    .map(norm)
    .filter((f) => f.length >= 6)
  if (frags.length >= 2) {
    for (const p of pages) {
      const t = norm(p.text)
      if (frags.every((f) => t.includes(f))) return p.page
    }
  }
  // 退而求其次：引文的前 8 个归一化字符
  const head = q.slice(0, Math.min(10, q.length))
  if (head.length >= 6) {
    for (const p of pages) if (norm(p.text).includes(head)) return p.page
  }
  return 0
}

// ---------- 各类摘要（把整份文档压缩成给模型看的“线索”） ----------

const HEADING_RE =
  /^\s*(第[一二三四五六七八九十百零〇\d]+\s*[章节讲篇部分单元]|§\s*\d|\d+(\.\d+)*[\s、.．]?\s*[^\d\s]|[一二三四五六七八九十]+\s*[、.．]|（[一二三四五六七八九十]+）|\([一二三四五六七八九十]+\)|chapter\s+\d|chapter\s+[ivx]+)/i

const TEACHING_WORDS = [
  '本章', '学习目标', '教学目标', '重点难点', '教学重点', '定义', '定理', '性质', '公式', '例题', '例1', '例 1',
  '证明', '习题', '思考题', '课后', '小结', '知识点', '考点', '复习', '课时', '课程', '教材', '推导', '概念',
]

export function docStats(pages) {
  const totalChars = pages.reduce((n, p) => n + p.text.replace(/\s/g, '').length, 0)
  const hits = {}
  for (const w of TEACHING_WORDS) {
    const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')
    let c = 0
    for (const p of pages) c += (p.text.match(re) || []).length
    if (c > 0) hits[w] = c
  }
  let headingLines = 0
  for (const p of pages) for (const line of p.text.split('\n')) if (HEADING_RE.test(line)) headingLines++
  return { totalChars, hits, headingLines }
}

export function lineList(text) {
  return text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0)
}

/** 识卷：整份文档的采样摘要 */
export function buildGateDigest(fileName, pages) {
  const n = pages.length
  const st = docStats(pages)
  const avg = n ? Math.round(st.totalChars / n) : 0
  const parts = []
  parts.push(`文件名：${fileName || '（未知）'}`)
  parts.push(`总页数：${n}；可提取文字：${st.totalChars} 字；平均每页 ${avg} 字；标题样式行：${st.headingLines} 处`)
  const hitStr = Object.entries(st.hits)
    .map(([k, v]) => `${k}×${v}`)
    .join('，')
  parts.push(`教学特征词：${hitStr || '无'}`)

  const picked = new Set()
  for (let i = 0; i < Math.min(3, n); i++) picked.add(i)
  if (n > 3) {
    const slots = Math.min(5, n - 3)
    for (let s = 0; s < slots; s++) picked.add(Math.min(n - 1, Math.round(3 + ((n - 4) * s) / Math.max(1, slots - 1))))
  }
  for (const i of [...picked].sort((a, b) => a - b)) {
    const t = pages[i].text
    const isHead = i < 3
    const lim = isHead ? 1100 : 420
    parts.push(`\n【第 ${pages[i].page} 页${t.length > lim ? '（节选）' : ''}】\n${clip(t, lim)}`)
  }
  return parts.join('\n')
}

/** 拆章：每页的标题线索 */
export function buildOutlineDigest(pages) {
  const parts = []
  for (const p of pages) {
    const lines = lineList(p.text)
    if (!lines.length) continue
    const picked = []
    for (const l of lines.slice(0, 3)) picked.push(l)
    for (const l of lines) if (HEADING_RE.test(l)) picked.push(l)
    const uniq = []
    const seen = new Set()
    for (const l of picked) {
      const c = clip(l, 46)
      if (seen.has(c)) continue
      seen.add(c)
      uniq.push(c)
      if (uniq.length >= 12) break
    }
    parts.push(`【第 ${p.page} 页】` + uniq.join(' ｜ '))
  }
  return parts.join('\n')
}

/** 提炼：把几页正文按页标注拼给模型（带预算） */
export function pagesBlock(pages, budget = 9000) {
  const per = Math.max(300, Math.floor(budget / Math.max(1, pages.length)) - 12)
  return pages.map((p) => `【第 ${p.page} 页】\n${clip(p.text, per)}`).join('\n\n')
}

/** 审校：把知识点与题目压成紧凑清单 */
export function reviewDigest(points, questions) {
  const L = []
  L.push('【知识点】')
  for (const p of points) {
    L.push(
      `[${p.id}] ${p.title}｜P${p.page}｜${p.importance}｜核心：${p.gist}｜讲解：${p.explain}｜考点：${p.examTip}${p.quote ? `｜原文：“${clip(p.quote, 46)}”` : ''}`,
    )
  }
  L.push('\n【题目】')
  for (const q of questions) {
    const opt = q.options.length ? '｜选项：' + q.options.map((o, i) => `${String.fromCharCode(65 + i)}.${o}`).join(' ') : ''
    const ans = q.type === 'fill' ? (q.accepted || []).join(' / ') : (q.answer || []).map((i) => String.fromCharCode(65 + i)).join('')
    L.push(
      `[${q.id}] (${q.type}) ${q.stem}${opt}｜答案：${q.type === 'judge' ? (q.answer?.[0] === 0 ? '对' : '错') : ans}｜解析：${q.explanation}｜对应：${q.pointId}`,
    )
  }
  return L.join('\n')
}
