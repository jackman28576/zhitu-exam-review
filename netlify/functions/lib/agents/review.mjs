// 审校 · 质检：规则核验（页码 / 引文 / 题目结构）+ 模型复核（答案与讲解）
// 模型复核优先用独立的审校模型（LLM_REVIEW_MODEL，如更擅长推理的 deepseek-v4-pro），避免“自己复核自己”
import { chatJSON, env, llmConfig } from '../llm.mjs'
import { clip, locateQuote, norm, reviewDigest } from '../text.mjs'

/** 校验前端传来的规范题目结构；不合法返回 null */
function validateCanonical(q, validIds) {
  if (!q || typeof q !== 'object') return null
  const type = q.type
  if (!['single', 'multiple', 'judge', 'fill'].includes(type)) return null
  const stem = clip(q.stem || '', 400)
  if (stem.length < 6) return null
  const explanation = clip(q.explanation || '', 400)
  if (explanation.length < 10) return null
  if (!validIds.has(q.pointId)) return null
  const difficulty = ['基础', '进阶', '挑战'].includes(q.difficulty) ? q.difficulty : '基础'
  const options = Array.isArray(q.options) ? q.options.map((o) => clip(String(o ?? ''), 160)).filter(Boolean) : []
  if (type === 'single' || type === 'multiple') {
    if (type === 'single' && options.length < 3) return null
    if (type === 'multiple' && options.length < 4) return null
    if (new Set(options.map(norm)).size !== options.length) return null
    const ans = Array.isArray(q.answer) ? [...new Set(q.answer.map(Number))].sort((a, b) => a - b) : []
    if (ans.some((i) => !Number.isInteger(i) || i < 0 || i >= options.length)) return null
    if (type === 'single' && ans.length !== 1) return null
    if (type === 'multiple' && ans.length < 2) return null
    return { ...q, type, stem, options, answer: ans, accepted: null, explanation, difficulty }
  }
  if (type === 'judge') {
    const a = Array.isArray(q.answer) ? q.answer : []
    if (a.length !== 1 || ![0, 1].includes(a[0])) return null
    return { ...q, type, stem, options: ['正确', '错误'], answer: [a[0]], accepted: null, explanation, difficulty }
  }
  const acc = Array.isArray(q.accepted) ? q.accepted.map((a) => norm(a)).filter((a) => a.length >= 1 && a.length <= 40) : []
  if (!acc.length) return null
  return { ...q, type, stem, options: [], answer: null, accepted: [...new Set(acc)].slice(0, 4), explanation, difficulty }
}

const SYSTEM = `你是「审校」，负责在复习包交付前做最后核验。请逐项检查下面给出的知识点与题目：

1. 每道题的答案是否正确（以知识点中的原文依据和讲解为准），解析与答案是否一致；
   单选题必须只有一个正确选项，多选题必须至少有两个正确选项，判断题陈述是否成立，填空题答案是否与题干匹配。
2. 知识点讲解与考点提示是否与原文依据有明显矛盾或知识性错误。
只报告你有把握的问题，不要吹毛求疵，也不要改动本来就正确的答案。

只输出 JSON：
{
  "questionFixes":[{"id":"q3","issue":"不超过 30 字的错误说明","correctedAnswer":"B","correctedExplanation":"可选，仅当原解析也与答案不符时给出新的解析"}],
  "contentWarnings":[{"pointId":"p4","issue":"不超过 40 字的提醒"}],
  "summary":"一句话审校结论，不超过 40 字"
}
correctedAnswer 的写法：单选/多选填选项字母（如 "B"、"AC"）；判断填 "对" 或 "错"；填空填一个可接受答案（字符串）。
只有答案确实错误时才给出 questionFixes；没有问题就返回空数组。`

function parseLetters(raw) {
  const s = String(raw ?? '').toUpperCase().replace(/[^A-F]/g, '')
  return [...new Set(s.split(''))].sort().map((ch) => ch.charCodeAt(0) - 65)
}
function parseJudge(raw) {
  const s = String(raw ?? '').trim().toLowerCase()
  if (['对', '正确', 'true', 't', '√', 'yes', 'y', 'a'].includes(s)) return 0
  if (['错', '错误', 'false', 'f', '×', 'x', 'no', 'n', 'b'].includes(s)) return 1
  return null
}

export async function run(payload) {
  const points = Array.isArray(payload?.points) ? payload.points : []
  const pages = Array.isArray(payload?.pages) ? payload.pages : []
  const rawQuestions = Array.isArray(payload?.questions) ? payload.questions : []
  if (!points.length) return { error: '缺少知识点' }

  const fixes = []
  const issues = []
  const pointPageFixes = []

  // ---------- 1. 规则核验：页码与引文 ----------
  let pagesVerified = 0
  let quotesVerified = 0
  const fixedPoints = points.map((p) => {
    const cur = { ...p }
    if (!cur.quote) return cur
    const at = locateQuote(cur.quote, pages)
    if (at) {
      quotesVerified++
      if (at !== cur.page) {
        fixes.push({
          kind: 'page',
          targetId: cur.id,
          targetLabel: cur.title,
          note: `页码由 P${cur.page} 更正为 P${at}（依据原文定位）`,
        })
        cur.page = at
        pointPageFixes.push({ pointId: cur.id, page: at })
      }
      pagesVerified++
    }
    return cur
  })

  // ---------- 2. 规则核验：题目结构 ----------
  const validIds = new Set(points.map((p) => p.id))
  const questions = []
  const droppedIds = []
  for (const q of rawQuestions) {
    const n = validateCanonical(q, validIds)
    if (!n) {
      droppedIds.push(q.id)
      fixes.push({ kind: 'drop', targetId: q.id, targetLabel: q.stem ? clip(q.stem, 18) : q.id, note: '结构不完整，已移出题单' })
      continue
    }
    questions.push(n)
  }

  // ---------- 3. 模型复核 ----------
  let summary = ''
  let questionsVerified = questions.length
  let reviewModelName = ''
  const reviewModel = env('LLM_REVIEW_MODEL')
  if (questions.length) {
    const digest = reviewDigest(fixedPoints, questions)
    const user = `讲义：${clip(payload?.docTitle || '讲义', 30)}\n\n${digest}\n\n请审校以上内容。`
    try {
      const { data, meta } = await chatJSON({
        system: SYSTEM,
        user,
        // 推理型审校模型（deepseek-v4-pro）的思考过程也计入 max_tokens，留足预算避免 JSON 被截断；
        // 思考强度默认 low：审校任务不复杂，high 思考会让大讲义超时（Netlify 函数有时长上限）
        maxTokens: reviewModel ? 3200 : 1400,
        temperature: 0.1,
        timeoutMs: 60000,
        model: reviewModel || undefined,
        reasoningEffort: reviewModel ? env('LLM_REVIEW_EFFORT', 'low') : undefined,
      })
      reviewModelName = meta?.model || reviewModel || llmConfig().reviewModel
      const qById = new Map(questions.map((q) => [q.id, q]))
      const toDrop = new Set()
      for (const f of Array.isArray(data?.questionFixes) ? data.questionFixes : []) {
        const q = qById.get(f?.id)
        if (!q) continue
        const note = clip(f.issue || '审校认为答案有误', 50)
        let applied = false
        if (q.type === 'single' || q.type === 'multiple') {
          const idx = parseLetters(f.correctedAnswer)
          const ok = q.type === 'single' ? idx.length === 1 && idx[0] < q.options.length : idx.length >= 2 && idx.every((i) => i < q.options.length)
          if (ok && idx.join(',') !== (q.answer || []).join(',')) {
            q.answer = idx
            applied = true
          }
        } else if (q.type === 'judge') {
          const j = parseJudge(f.correctedAnswer)
          if (j !== null && j !== q.answer?.[0]) {
            q.answer = [j]
            applied = true
          }
        } else if (q.type === 'fill') {
          const rawAns = Array.isArray(f.correctedAnswer) ? f.correctedAnswer : [f.correctedAnswer]
          const acc = rawAns.map(norm).filter((a) => a.length >= 1 && a.length <= 40)
          if (acc.length && acc.join('|') !== (q.accepted || []).join('|')) {
            q.accepted = acc.slice(0, 4)
            applied = true
          }
        }
        if (applied) {
          if (typeof f.correctedExplanation === 'string' && f.correctedExplanation.trim().length >= 10) {
            q.explanation = clip(f.correctedExplanation, 400)
          }
          fixes.push({ kind: 'answer', targetId: q.id, targetLabel: clip(q.stem, 18), note: `答案已更正：${note}` })
        } else {
          // 拿不准的题宁可移出题单，也不把可能错误的答案留给学生
          toDrop.add(q.id)
          fixes.push({ kind: 'drop', targetId: q.id, targetLabel: clip(q.stem, 18), note: `审校存疑，已移出题单：${note}` })
        }
      }
      if (toDrop.size) {
        for (let i = questions.length - 1; i >= 0; i--) if (toDrop.has(questions[i].id)) questions.splice(i, 1)
        questionsVerified = questions.length
      }
      const pById = new Map(fixedPoints.map((p) => [p.id, p]))
      for (const w of Array.isArray(data?.contentWarnings) ? data.contentWarnings : []) {
        const p = pById.get(w?.pointId)
        if (!p) continue
        issues.push({ kind: 'content', targetId: p.id, targetLabel: p.title, severity: 'warn', note: clip(w.issue || '内容存疑', 60) })
      }
      summary = clip(data?.summary || '', 60)
    } catch (e) {
      issues.push({ kind: 'content', targetId: '-', targetLabel: '审校', severity: 'info', note: '模型复核暂不可用，已完成规则核验（页码、引文与题目结构）。' })
    }
  }
  if (!summary) {
    summary = `规则核验完成：${pagesVerified}/${points.length} 个知识点的页码得到原文佐证，${questions.length} 道题目结构合规。`
  }

  const report = {
    fixes,
    issues,
    stats: {
      pointsChecked: points.length,
      pagesVerified,
      quotesVerified,
      questionsChecked: rawQuestions.length,
      questionsVerified,
    },
    summary,
  }
  return {
    result: { report, pointPageFixes, questions },
    meta: { calls: reviewModelName ? 1 : 0, ...(reviewModelName ? { model: reviewModelName } : {}) },
  }
}
