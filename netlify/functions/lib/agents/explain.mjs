// 开讲 · 讲解：为每个知识点写通俗讲解、考点提示与小例子
import { runStructured } from '../llm.mjs'
import { clip, norm, pagesBlock } from '../text.mjs'

const SYSTEM = `你是「开讲」，一位善于把知识讲明白的助教。请根据讲义原文，为每个知识点写一段面向考前复习的讲解。

对每个知识点输出：
- explain：70–140 字的讲解。先用一句话点明“它是什么”，再说明关键条件、适用场景或内在逻辑；语言清楚、口语化，像在给同学讲题。必须以讲义原文为依据，可以补充帮助理解的常识性说明，但不得与原文矛盾。
- examTip：不超过 50 字的考点提示——怎么考、常见设问或最容易错的地方。
- example：可选，不超过 80 字的一个小例子或典型考法；没有合适例子就给空字符串 ""。
每个 pointId 都要有对应输出，不遗漏、不重复。

只输出 JSON：
{"explanations":[{"pointId":"p1","explain":"...","examTip":"...","example":"..."}]}`

export async function run(payload) {
  const points = Array.isArray(payload?.points) ? payload.points : []
  const pages = Array.isArray(payload?.pages) ? payload.pages : []
  if (!points.length) return { error: '缺少知识点' }
  const ids = new Set(points.map((p) => p.id))

  const src = pages.length ? pagesBlock(pages, Math.min(5200, 900 * pages.length)) : '（无原文片段，请依据知识点本身作答）'
  const list = points
    .map(
      (p) =>
        `[${p.id}] ${p.title}（第 ${p.page} 页，${p.importance || '常考'}）\n  核心：${p.gist}${p.quote ? `\n  原文：“${clip(p.quote, 50)}”` : ''}`,
    )
    .join('\n')

  const user = `【讲义原文节选】\n${src}\n\n【要讲解的知识点】\n${list}\n\n请为以上 ${points.length} 个知识点分别写讲解。`

  const { value, meta } = await runStructured({
    system: SYSTEM,
    user,
    attempts: 3,
    maxTokens: Math.min(3000, 420 + points.length * 230),
    temperature: 0.35,
    validate: (data) => {
      const arr = Array.isArray(data?.explanations) ? data.explanations : null
      if (!arr || !arr.length) return { ok: false, error: '缺少非空的 explanations 数组' }
      const got = new Set(arr.map((e) => e?.pointId).filter((id) => ids.has(id)))
      if (got.size < Math.ceil(points.length * 0.8)) {
        return { ok: false, error: `只覆盖了 ${got.size}/${points.length} 个 pointId，必须为每个知识点输出一条` }
      }
      const clean = []
      const seen = new Set()
      for (const e of arr) {
        if (!e || !ids.has(e.pointId) || seen.has(e.pointId)) continue
        seen.add(e.pointId)
        const explain = clip(e.explain || '', 320)
        if (explain.length < 12) continue
        clean.push({
          pointId: e.pointId,
          explain,
          examTip: clip(e.examTip || '', 80),
          example: clip(e.example || '', 120),
        })
      }
      if (clean.length < Math.ceil(points.length * 0.8)) return { ok: false, error: '部分 explain 为空或过短' }
      return { ok: true, value: clean }
    },
  })

  // 补齐缺失的知识点（用 gist 兜底）
  const byId = new Map(value.map((e) => [e.pointId, e]))
  const explanations = points.map((p) => {
    const e = byId.get(p.id)
    if (e) return e
    return { pointId: p.id, explain: p.gist || p.title, examTip: '', example: '' }
  })
  // 去重（防御）
  const seen = new Set()
  const final = explanations.filter((e) => {
    const k = norm(e.pointId)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  return { result: { explanations: final }, meta }
}
