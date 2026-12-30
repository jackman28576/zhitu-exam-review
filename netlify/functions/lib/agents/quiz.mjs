// 出题 · 自测题：围绕给定知识点出一批题（单选 / 多选 / 判断 / 填空）
import { runStructured, AgentError } from '../llm.mjs'
import { clip, norm, uniqBy } from '../text.mjs'

const SYSTEM = `你是「出题」，负责根据知识点清单出一套考前自测题。

要求：
1. 每题只考查一个主要知识点，并在 pointId 中写出对应的知识点 id；尽量覆盖不同的知识点。
2. 单选题有且只有一个正确选项，干扰项要似是而非；多选题至少有两个正确选项；判断题的陈述必须明确；填空题的答案是简短、唯一的词、公式或数值（不超过 14 字），可在数组中给出 1–3 个等价写法。
3. 选项不要带 "A." 之类前缀（系统会自动编号），选项之间不得互相包含或重复。
4. 解析 explanation 说明为什么选它、其它选项错在哪里，60–120 字。
5. 难度 difficulty 从“基础 / 进阶 / 挑战”中选。
6. 题干用中文、表述完整，不要出现“根据上文”“本文中”之类脱离语境的字眼。
7. 只考查给定材料中的知识，答案必须确定无疑。

输出格式（只输出 JSON）：
{
 "questions": [
  {"type":"single","stem":"...","options":["...","...","...","..."],"answer":"B","explanation":"...","pointId":"p3","difficulty":"基础"},
  {"type":"multiple","stem":"...","options":["...","...","...","..."],"answer":"AC","explanation":"...","pointId":"p5","difficulty":"进阶"},
  {"type":"judge","stem":"...","options":[],"answer":"对","explanation":"...","pointId":"p8","difficulty":"基础"},
  {"type":"fill","stem":"...____...","options":[],"answer":["答案1","等价写法"],"explanation":"...","pointId":"p2","difficulty":"基础"}
 ]
}`

const stripPrefix = (s) => String(s || '').replace(/^\s*[A-Fa-f][\.\、\:：\)）]\s*/, '').trim()

function parseAnswerLetters(raw) {
  const s = String(Array.isArray(raw) ? raw.join('') : raw || '').toUpperCase().replace(/[^A-F]/g, '')
  return [...new Set(s.split(''))].sort().map((ch) => ch.charCodeAt(0) - 65)
}

function parseJudge(raw) {
  const s = String(Array.isArray(raw) ? raw[0] : raw ?? '').trim().toLowerCase()
  if (['对', '正确', 'true', 't', '√', 'yes', 'y', 'a'].includes(s)) return 0
  if (['错', '错误', 'false', 'f', '×', 'x', 'no', 'n', 'b'].includes(s)) return 1
  return null
}

/** 把模型原始题目转为规范结构；不合法返回 null */
export function normalizeQuestion(raw, validPointIds) {
  if (!raw || typeof raw !== 'object') return null
  const type = raw.type
  if (!['single', 'multiple', 'judge', 'fill'].includes(type)) return null
  const stem = clip(raw.stem || '', 400)
  if (stem.length < 6) return null
  const explanation = clip(raw.explanation || '', 400)
  if (explanation.length < 10) return null
  const pointId = validPointIds.has(raw.pointId) ? raw.pointId : null
  if (!pointId) return null
  const difficulty = ['基础', '进阶', '挑战'].includes(raw.difficulty) ? raw.difficulty : '基础'

  if (type === 'single' || type === 'multiple') {
    let options = Array.isArray(raw.options) ? raw.options.map((o) => stripPrefix(typeof o === 'string' ? o : String(o ?? ''))).filter(Boolean) : []
    options = options.map((o) => clip(o, 120))
    if (type === 'single' && options.length < 3) return null
    if (type === 'multiple' && options.length < 4) return null
    if (options.length > 6) options = options.slice(0, 6)
    if (new Set(options.map(norm)).size !== options.length) return null
    const idx = parseAnswerLetters(raw.answer)
    if (type === 'single') {
      if (idx.length !== 1 || idx[0] >= options.length) return null
      return { type, stem, options, answer: idx, accepted: null, explanation, pointId, difficulty }
    }
    if (idx.length < 2 || idx.some((i) => i >= options.length)) return null
    return { type, stem, options, answer: idx, accepted: null, explanation, pointId, difficulty }
  }
  if (type === 'judge') {
    const i = parseJudge(raw.answer)
    if (i === null) return null
    return { type, stem, options: ['正确', '错误'], answer: [i], accepted: null, explanation, pointId, difficulty }
  }
  // fill
  const rawAns = Array.isArray(raw.answer) ? raw.answer : [raw.answer]
  const accepted = uniqBy(
    rawAns.map((a) => norm(a)).filter((a) => a.length >= 1 && a.length <= 40),
    (x) => x,
  ).slice(0, 4)
  if (!accepted.length) return null
  return { type, stem, options: [], answer: null, accepted, explanation, pointId, difficulty }
}

export async function run(payload) {
  const points = Array.isArray(payload?.points) ? payload.points : []
  if (!points.length) return { error: '缺少知识点' }
  const count = Math.max(1, Math.min(8, Number(payload?.count) || 6))
  const validIds = new Set(points.map((p) => p.id))
  const avoid = Array.isArray(payload?.avoid) ? payload.avoid.map((s) => clip(s, 60)).filter(Boolean) : []

  const list = points
    .map((p) => `[${p.id}] ${p.title}（第 ${p.page} 页）\n  讲解：${clip(p.explain || p.gist || '', 150)}`)
    .join('\n')
  const plan =
    count >= 5
      ? `共出 ${count} 道：单选题 3 道、多选题 1 道、判断题 1 道、填空题 ${count - 5} 道（若为 1 道）。`
      : `共出 ${count} 道：至少包含 1 道单选题和 1 道判断题，其余题型自定。`
  const avoidText = avoid.length ? `\n\n请避开以下已有的题干，换角度、换考法出题：\n${avoid.map((s) => `- ${s}`).join('\n')}` : ''

  const user = `讲义：${clip(payload?.docTitle || '讲义', 30)}\n\n【可考查的知识点】\n${list}\n\n${plan}${avoidText}\n\n请出题。`

  const { value, meta } = await runStructured({
    system: SYSTEM,
    user,
    attempts: 3,
    maxTokens: Math.min(3200, 500 + count * 340),
    temperature: 0.5,
    validate: (data) => {
      const arr = Array.isArray(data?.questions) ? data.questions : null
      if (!arr || !arr.length) return { ok: false, error: '缺少非空的 questions 数组' }
      const ok = arr.map((q) => normalizeQuestion(q, validIds)).filter(Boolean)
      if (ok.length < Math.max(1, Math.floor(count * 0.6))) {
        return { ok: false, error: `${arr.length} 道题中只有 ${ok.length} 道结构合法（检查 type/options/answer/explanation/pointId 是否符合要求）` }
      }
      return { ok: true, value: ok }
    },
  })

  const deduped = uniqBy(value, (q) => norm(q.stem)).slice(0, count)
  if (!deduped.length) throw new AgentError('quiz_empty', '没有生成出合法的题目，请重试。', 502)
  return { result: { questions: deduped }, meta }
}
