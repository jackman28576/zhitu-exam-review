// 后端智能体冒烟测试：在终端里直接跑完整条流水线（不经过前端）。
// 用法：node scripts/smoke-agents.mjs [fixture.pdf] [--pages a-b] [--reject]
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

try {
  process.loadEnvFile(path.resolve('.env.local'))
} catch {
  /* 环境变量已由外部提供 */
}

const { fetchAndParsePdfUrl } = await import('../netlify/functions/lib/pdf-url.mjs')
const gate = await import('../netlify/functions/lib/agents/gate.mjs')
const outline = await import('../netlify/functions/lib/agents/outline.mjs')
const extract = await import('../netlify/functions/lib/agents/extract.mjs')
const map = await import('../netlify/functions/lib/agents/map.mjs')
const explain = await import('../netlify/functions/lib/agents/explain.mjs')
const quiz = await import('../netlify/functions/lib/agents/quiz.mjs')
const review = await import('../netlify/functions/lib/agents/review.mjs')

const args = process.argv.slice(2)
const file = args.find((a) => !a.startsWith('--')) || 'public/samples/sample-handout.pdf'
const mode = args.find((a) => a.startsWith('--'))
let parsed
if (mode === '--url') {
  parsed = await fetchAndParsePdfUrl(file)
} else {
  parsed = await (await import('../netlify/functions/lib/pdf-url.mjs')).parsePdfBuffer(fs.readFileSync(file))
}
const pages = parsed.pages.map((p) => ({ page: p.page, text: p.text }))
const totalChars = pages.reduce((n, p) => n + p.text.replace(/\s/g, '').length, 0)
console.log(`\n== 文档：${file}｜${pages.length} 页｜${totalChars} 字 ==`)
for (const p of pages) console.log(`  P${p.page}: ${p.text.replace(/\s+/g, ' ').slice(0, 76)}`)

const step = async (name, fn) => {
  const t = Date.now()
  const out = await fn()
  console.log(`\n== ${name}（${Date.now() - t}ms）==`)
  return out
}

const g = await step('识卷', () => gate.run({ fileName: path.basename(file), pages }))
console.log(JSON.stringify(g.result, null, 1))
if (!g.result.isHandout) {
  console.log('\n→ 判定不是讲义，流程终止（前端显示“暂不支持此功能”）')
  process.exit(0)
}

const o = await step('拆章', () => outline.run({ pages, title: g.result.title }))
console.log(o.result.docTitle, o.result.chapters, o.meta)

const SKIP = /(本章)?(小结|总结|回顾|知识梳理|思维导图|习题|思考题|复习题|自测题|参考答案|参考文献|目录|附录|序言|前言|引言)\s*$/
const ex = await step('提炼', async () => {
  const all = []
  for (const ch of o.result.chapters) {
    if (SKIP.test(ch.title.replace(/^[\d.．、\s]+/, ''))) {
      console.log(`  ${ch.title}: 回顾/练习类章节，跳过`)
      continue
    }
    const cp = pages.filter((p) => p.page >= ch.startPage && p.page <= ch.endPage)
    const r = await extract.run({ chapterTitle: ch.title, pages: cp })
    if (r.error) {
      console.log('  ! extract error', ch.title, r.error)
      continue
    }
    console.log(`  ${ch.title}: ${r.result.points.length} 个点`)
    for (const p of r.result.points) all.push({ ...p, chapterId: ch.id })
  }
  return all
})
let i = 0
let points = ex.map((p) => ({ ...p, id: `p${++i}` }))
if (points.length > 30) {
  const drop = new Set(points.filter((p) => p.importance === '了解').slice(0, points.length - 30))
  points = points.filter((p) => !drop.has(p)).slice(0, 30).map((p, k) => ({ ...p, id: `p${k + 1}` }))
}
console.log(`  合计 ${points.length} 个知识点`)
for (const p of points) console.log(`  [${p.id}] ${p.title} · P${p.page} · ${p.importance} · “${p.quote.slice(0, 24)}”`)

const m = await step('归图', () => map.run({ docTitle: o.result.docTitle, chapters: o.result.chapters, points }))
console.log(JSON.stringify(m.result, null, 1), m.meta)

// order & explain
const order = []
const byId = new Map(points.map((p) => [p.id, p]))
for (const grp of m.result.groups) for (const br of grp.branches) for (const id of br.pointIds) order.push(id)
const ordered = order.map((id) => byId.get(id)).filter(Boolean)

const exps = await step('开讲', async () => {
  const out = []
  for (let k = 0; k < ordered.length; k += 6) {
    const batch = ordered.slice(k, k + 6)
    const need = new Set(batch.map((p) => p.page))
    const ctx = pages.filter((p) => need.has(p.page))
    const r = await explain.run({ points: batch, pages: ctx })
    if (r.error) { console.log(' ! explain error', r.error); continue }
    out.push(...r.result.explanations)
    console.log(`  批次 ${k / 6 + 1}: ${r.result.explanations.length} 条`)
  }
  return out
})
const expById = new Map(exps.map((e) => [e.pointId, e]))
for (const p of ordered.slice(0, 4)) console.log(`  [${p.id}] ${p.title} → ${expById.get(p.id)?.explain}｜考点：${expById.get(p.id)?.examTip}`)

const qz = await step('出题', async () => {
  const half = Math.ceil(ordered.length / 2)
  const [a, b] = await Promise.all([
    quiz.run({ docTitle: o.result.docTitle, points: ordered.slice(0, half).map((p) => ({ ...p, explain: expById.get(p.id)?.explain || p.gist })), count: 6 }),
    ordered.length > 4
      ? quiz.run({ docTitle: o.result.docTitle, points: ordered.slice(half).map((p) => ({ ...p, explain: expById.get(p.id)?.explain || p.gist })), count: 6 })
      : Promise.resolve({ result: { questions: [] } }),
  ])
  return [...(a.result?.questions || []), ...(b.result?.questions || [])].map((q, idx) => ({ ...q, id: `q${idx + 1}` }))
})
for (const q of qz) {
  console.log(`  [${q.id}] (${q.type}) ${q.stem}`)
  if (q.options.length) console.log(`        ${q.options.map((o, k) => String.fromCharCode(65 + k) + '. ' + o).join('  ')}`)
  console.log(`        答案：${q.type === 'fill' ? q.accepted.join(' / ') : q.answer.map((k) => String.fromCharCode(65 + k)).join('')} ｜ ${q.explanation.slice(0, 50)}`)
}

const rv = await step('审校', () =>
  review.run({
    docTitle: o.result.docTitle,
    pages,
    points: ordered.map((p) => ({ ...p, explain: expById.get(p.id)?.explain || '', examTip: expById.get(p.id)?.examTip || '' })),
    questions: qz,
  }),
)
console.log(JSON.stringify(rv.result.report, null, 1))
console.log('pageFixes:', rv.result.pointPageFixes, '定稿题目数:', rv.result.questions.length)
