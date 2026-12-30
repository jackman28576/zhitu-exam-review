// 总控：在浏览器里按 DAG 调度 7 个智能体（识卷 → 拆章 → 提炼‖ → 归图 → 开讲‖ → 出题‖ → 审校）
import { api, ApiError } from './api'
import type {
  AgentId,
  AgentMeta,
  AgentStatus,
  Chapter,
  ExplainResult,
  GateResult,
  MapNode,
  MapResult,
  PdfPage,
  Point,
  PointFull,
  Question,
  RawMindMap,
  RawPoint,
  ReviewReport,
  StudyPack,
  SourceDoc,
} from './types'

export type PipelineEvent =
  | { type: 'start'; agent: AgentId }
  | { type: 'step'; agent: AgentId; text: string; summary?: string; progress?: [number, number] }
  | { type: 'done'; agent: AgentId; summary: string; meta?: AgentMeta; status?: AgentStatus }
  | { type: 'error'; agent: AgentId; message: string }
  | { type: 'rejected'; agent: AgentId; summary: string }
  | { type: 'gate'; gate: GateResult }
  | { type: 'chapters'; chapters: Chapter[] }
  | { type: 'pack'; pack: StudyPack }

type Emit = (e: PipelineEvent) => void

const isAbort = (e: unknown) => e instanceof ApiError && e.code === 'aborted'

function norm(s: string) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。、；：？！“”‘’"'（）()《》〈〉【】\[\]{}…—–\-·.,;:?!~`|/\\_]/g, '')
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++
      if (i >= items.length) return
      results[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return results
}

function newMeta(): AgentMeta & { calls: number; promptTokens: number; completionTokens: number } {
  return { calls: 0, promptTokens: 0, completionTokens: 0, cached: true }
}
function addMeta(acc: AgentMeta & { calls: number; promptTokens: number; completionTokens: number }, m?: AgentMeta) {
  if (!m) return
  acc.model = m.model || acc.model
  acc.calls = (acc.calls || 0) + (m.calls || 0)
  acc.promptTokens = (acc.promptTokens || 0) + (m.promptTokens || 0)
  acc.completionTokens = (acc.completionTokens || 0) + (m.completionTokens || 0)
  if (m.attempts) acc.attempts = (acc.attempts || 0) + m.attempts
  // 分批次并行的智能体：所有批次都命中缓存才算“复用缓存”
  acc.cached = Boolean(acc.cached) && Boolean(m.cached)
}

export function fingerprintOf(doc: SourceDoc, title: string): string {
  const s = `${doc.fileName}|${doc.pageCount}|${doc.totalChars}|${title}|${doc.pages[0]?.text.slice(0, 80) || ''}`
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return 'pk' + (h >>> 0).toString(36) + doc.pageCount.toString(36)
}

function chunkPages(pages: PdfPage[], budget = 9000): PdfPage[][] {
  const chunks: PdfPage[][] = []
  let cur: PdfPage[] = []
  let size = 0
  for (const p of pages) {
    const len = p.text.length + 12
    if (cur.length && size + len > budget) {
      chunks.push(cur)
      cur = []
      size = 0
    }
    cur.push(p)
    size += len
  }
  if (cur.length) chunks.push(cur)
  return chunks
}

function fallbackRawMap(docTitle: string, points: Point[], chapters: Chapter[]): RawMindMap {
  const groups: RawMindMap['groups'] = []
  for (const ch of chapters) {
    const ids = points.filter((p) => p.chapterId === ch.id).map((p) => p.id)
    if (!ids.length) continue
    const label = (ch.title || '分组').replace(/^\s*第?[\d.．]+\s*/, '').slice(0, 16) || '分组'
    groups.push({ label, branches: [{ label: '要点', pointIds: ids }] })
  }
  if (!groups.length) groups.push({ label: '要点', branches: [{ label: '要点', pointIds: points.map((p) => p.id) }] })
  return { rootLabel: docTitle.slice(0, 26), groups }
}

const leafIdsOf = (n: MapNode): string[] => (n.kind === 'leaf' && n.pointId ? [n.pointId] : n.children.flatMap(leafIdsOf))

export function buildMapTree(raw: RawMindMap, docTitle: string, points: Point[]): MapResult {
  const byId = new Map(points.map((p) => [p.id, p]))
  const used = new Set<string>()
  const order: string[] = []
  const groups: MapNode[] = []
  raw.groups.forEach((g, gi) => {
    const branches: MapNode[] = []
    g.branches.forEach((b, bi) => {
      const leaves: MapNode[] = []
      for (const pid of b.pointIds) {
        const p = byId.get(pid)
        if (!p || used.has(pid)) continue
        used.add(pid)
        order.push(pid)
        leaves.push({ id: `leaf-${pid}`, label: p.title, kind: 'leaf', pointId: pid, children: [] })
      }
      if (leaves.length) branches.push({ id: `b-${gi}-${bi}`, label: b.label || '要点', kind: 'branch', children: leaves })
    })
    if (branches.length) groups.push({ id: `g-${gi}`, label: g.label || '分组', kind: 'group', colorIndex: gi % 6, children: branches })
  })
  const missing = points.filter((p) => !used.has(p.id))
  if (missing.length) {
    const leaves: MapNode[] = missing.map((p) => {
      used.add(p.id)
      order.push(p.id)
      return { id: `leaf-${p.id}`, label: p.title, kind: 'leaf', pointId: p.id, children: [] }
    })
    const gi = groups.length
    groups.push({
      id: `g-${gi}`,
      label: '补充要点',
      kind: 'group',
      colorIndex: gi % 6,
      children: [{ id: `b-${gi}-0`, label: '易漏考点', kind: 'branch', children: leaves }],
    })
  }
  const root: MapNode = { id: 'root', label: (raw.rootLabel || docTitle).slice(0, 26), kind: 'root', children: groups }
  return { root, order }
}

function fallbackReview(note: string): ReviewReport {
  return {
    fixes: [],
    issues: [{ kind: 'content', targetId: '-', targetLabel: '审校', severity: 'info', note }],
    stats: { pointsChecked: 0, pagesVerified: 0, quotesVerified: 0, questionsChecked: 0, questionsVerified: 0 },
    summary: '审校未完成，请以讲义原文为准。',
  }
}

const QUESTION_TYPE_SHORT: Record<string, string> = { single: '单选', multiple: '多选', judge: '判断', fill: '填空' }
export function quizSummary(questions: Question[]): string {
  const c: Record<string, number> = {}
  for (const q of questions) c[q.type] = (c[q.type] || 0) + 1
  const parts = (['single', 'multiple', 'judge', 'fill'] as const).filter((t) => c[t]).map((t) => `${QUESTION_TYPE_SHORT[t]} ${c[t]}`)
  return `共 ${questions.length} 道：${parts.join(' · ')}`
}

export interface PipelineResult {
  outcome: 'done' | 'unsupported'
  gate: GateResult
  pack?: StudyPack
}

export async function runPipeline(doc: SourceDoc, emit: Emit, signal?: AbortSignal): Promise<PipelineResult> {
  const textPages = doc.pages.filter((p) => p.text.trim().length > 0)

  // ───────── 1. 识卷 · 讲义鉴别 ─────────
  emit({ type: 'start', agent: 'gate' })
  emit({ type: 'step', agent: 'gate', text: `通读 ${doc.pageCount} 页 · ${doc.totalChars.toLocaleString()} 字，抽取封面与跨页样本`, summary: '正在鉴别文档类型…' })
  const g = await api.gate({ fileName: doc.fileName, pages: doc.pages }, signal)
  const gate = g.result
  emit({ type: 'gate', gate })
  if (!gate.isHandout) {
    emit({ type: 'rejected', agent: 'gate', summary: `判定为「${gate.docType}」，不是课程讲义` })
    return { outcome: 'unsupported', gate }
  }
  emit({
    type: 'done',
    agent: 'gate',
    summary: `判定为${gate.docType}${gate.subject ? ' · ' + gate.subject : ''}（置信度 ${Math.round(gate.confidence * 100)}%）`,
    meta: g.meta,
  })

  // ───────── 2. 拆章 · 结构解析 ─────────
  emit({ type: 'start', agent: 'outline' })
  emit({ type: 'step', agent: 'outline', text: `扫描 ${doc.pageCount} 页的标题线索`, summary: '正在划分章节…' })
  let docTitle = gate.title || '未命名讲义'
  let chapters: Chapter[] = []
  try {
    const o = await api.outline({ pages: doc.pages, title: gate.title }, signal)
    docTitle = o.result.docTitle || gate.title || '未命名讲义'
    chapters = o.result.chapters
    emit({
      type: 'done',
      agent: 'outline',
      summary: `划分 ${chapters.length} 个章节：${chapters.map((c) => c.title).join('、').slice(0, 46)}${chapters.map((c) => c.title).join('、').length > 46 ? '…' : ''}`,
      meta: o.meta,
    })
  } catch (e) {
    if (isAbort(e)) throw e
    chapters = [{ id: 'c1', title: docTitle.slice(0, 24), startPage: 1, endPage: doc.pageCount }]
    emit({ type: 'done', agent: 'outline', summary: `结构解析未成功，已将全篇作为一个章节处理（${(e as Error).message}）` })
  }
  emit({ type: 'chapters', chapters })

  // ───────── 3. 提炼 · 知识点挖掘（按章节并行） ─────────
  emit({ type: 'start', agent: 'extract' })
  const chIndex = new Map(chapters.map((c, i) => [c.id, i]))
  interface ExtractTask {
    ch: Chapter
    pages: PdfPage[]
    part: number
    parts: number
  }
  const tasks: ExtractTask[] = []
  const SKIP_CHAPTER = /(本章)?(小结|总结|回顾|知识梳理|思维导图|习题|思考题|复习题|自测题|参考答案|参考文献|目录|附录|序言|前言|引言)\s*$/
  for (const ch of chapters) {
    // 小结 / 习题一类章节不产生新知识点，跳过以免重复
    if (SKIP_CHAPTER.test(ch.title.replace(/^[\d.．、\s]+/, ''))) {
      emit({ type: 'step', agent: 'extract', text: `「${ch.title}」是回顾/练习类章节，跳过提炼` })
      continue
    }
    const cp = textPages.filter((p) => p.page >= ch.startPage && p.page <= ch.endPage)
    if (!cp.length) continue
    const chunks = chunkPages(cp, 9000)
    chunks.forEach((pages, i) => tasks.push({ ch, pages, part: i + 1, parts: chunks.length }))
  }
  const collected: (RawPoint & { chapterId: string })[] = []
  const extractMeta = newMeta()
  let doneCount = 0
  let extractFails = 0
  emit({ type: 'step', agent: 'extract', text: `分派 ${tasks.length} 个提炼任务，并发 4 路`, summary: `并行提炼 ${tasks.length} 个任务…`, progress: [0, tasks.length] })
  await mapPool(tasks, 4, async (t) => {
    try {
      const r = await api.extract(
        { chapterTitle: t.parts > 1 ? `${t.ch.title}（第 ${t.part}/${t.parts} 段）` : t.ch.title, pages: t.pages },
        signal,
      )
      addMeta(extractMeta, r.meta)
      for (const p of r.result.points) collected.push({ ...p, chapterId: t.ch.id })
      emit({
        type: 'step',
        agent: 'extract',
        text: `「${t.ch.title}」P${t.pages[0].page}–P${t.pages[t.pages.length - 1].page} → ${r.result.points.length} 个知识点`,
        summary: `已提炼 ${collected.length} 个知识点…`,
        progress: [++doneCount, tasks.length],
      })
    } catch (e) {
      if (isAbort(e)) throw e
      extractFails++
      emit({
        type: 'step',
        agent: 'extract',
        text: `「${t.ch.title}」提炼失败：${(e as Error).message}`,
        progress: [++doneCount, tasks.length],
      })
    }
  })
  // 去重 → 按页码排序 → 编号
  const seenTitle = new Set<string>()
  const mergedRaw = collected.filter((p) => {
    const k = norm(p.title)
    if (!k || seenTitle.has(k)) return false
    seenTitle.add(k)
    return true
  })
  mergedRaw.sort((a, b) => a.page - b.page || (chIndex.get(a.chapterId) ?? 0) - (chIndex.get(b.chapterId) ?? 0))
  // 总量控制：知识点太多会稀释复习重点。先舍弃“了解”层级，再从知识点最多的章节里删减“常考”（每章至少留 2 条）
  const MAX_POINTS = 30
  let kept = mergedRaw
  if (kept.length > MAX_POINTS) {
    const over = kept.length - MAX_POINTS
    const drop = new Set(kept.filter((p) => p.importance === '了解').slice(0, over))
    kept = kept.filter((p) => !drop.has(p))
  }
  if (kept.length > MAX_POINTS) {
    type KeptPoint = (typeof mergedRaw)[number]
    const byChapter = new Map<string, KeptPoint[]>()
    for (const p of kept) {
      const list = byChapter.get(p.chapterId) || []
      list.push(p)
      byChapter.set(p.chapterId, list)
    }
    const removed = new Set<KeptPoint>()
    let total = kept.length
    while (total > MAX_POINTS) {
      let target: KeptPoint[] | null = null
      for (const list of byChapter.values()) if (list.length > 2 && (!target || list.length > target.length)) target = list
      if (!target) break
      let idx = -1
      for (let i = target.length - 1; i >= 0; i--) {
        if (target[i].importance !== '核心') {
          idx = i
          break
        }
      }
      if (idx < 0) idx = target.length - 1
      const [gone] = target.splice(idx, 1)
      removed.add(gone)
      total--
    }
    kept = kept.filter((p) => !removed.has(p))
    if (kept.length > MAX_POINTS) kept = kept.slice(0, MAX_POINTS)
  }
  if (kept.length < mergedRaw.length) {
    emit({ type: 'step', agent: 'extract', text: `共提炼 ${mergedRaw.length} 条，按考点层级保留 ${kept.length} 条` })
  }
  let counter = 0
  const points: Point[] = kept.map((p) => ({ ...p, id: `p${++counter}` }))
  if (!points.length) {
    emit({ type: 'error', agent: 'extract', message: '没有提炼出任何知识点，请重试。' })
    throw new Error('没有提炼出任何知识点，请重试。')
  }
  emit({
    type: 'done',
    agent: 'extract',
    summary: `提炼 ${points.length} 个知识点，覆盖 ${new Set(points.map((p) => p.chapterId)).size} 个章节${extractFails ? `（${extractFails} 个任务失败）` : ''}`,
    meta: extractMeta,
  })

  // ───────── 4. 归图 · 思维导图架构 ─────────
  emit({ type: 'start', agent: 'map' })
  emit({ type: 'step', agent: 'map', text: `收到 ${points.length} 个知识点，按知识模块聚类分组`, summary: '正在组织思维导图…' })
  let rawMap: RawMindMap
  let mapMeta: AgentMeta | undefined
  try {
    const r = await api.map(
      { docTitle, chapters, points: points.map((p) => ({ id: p.id, title: p.title, gist: p.gist, chapterId: p.chapterId })) },
      signal,
    )
    rawMap = r.result
    mapMeta = r.meta
  } catch (e) {
    if (isAbort(e)) throw e
    rawMap = fallbackRawMap(docTitle, points, chapters)
    emit({ type: 'step', agent: 'map', text: `归图未成功（${(e as Error).message}），已按章节生成基础导图` })
  }
  const map = buildMapTree(rawMap, docTitle, points)
  const byId = new Map(points.map((p) => [p.id, p]))
  const ordered = map.order.map((id) => byId.get(id)!).filter(Boolean)
  const branchCount = map.root.children.reduce((n, g) => n + g.children.length, 0)
  emit({
    type: 'done',
    agent: 'map',
    summary: `${map.root.children.length} 个分组 · ${branchCount} 个分支 · ${ordered.length} 个知识点`,
    meta: mapMeta,
  })

  // ───────── 5. 开讲 · 知识点讲解（按分组并行） ─────────
  emit({ type: 'start', agent: 'explain' })
  interface ExplainBatch {
    label: string
    points: Point[]
    pages: PdfPage[]
  }
  const batches: ExplainBatch[] = []
  for (const grp of map.root.children) {
    const ids = leafIdsOf(grp)
    for (let i = 0; i < ids.length; i += 6) {
      const pts = ids.slice(i, i + 6).map((id) => byId.get(id)!).filter(Boolean)
      const need = new Set(pts.map((p) => p.page))
      batches.push({ label: grp.label, points: pts, pages: doc.pages.filter((p) => need.has(p.page)) })
    }
  }
  const explainMeta = newMeta()
  const explById = new Map<string, ExplainResult>()
  let explainDone = 0
  let explainFails = 0
  emit({ type: 'step', agent: 'explain', text: `按 ${map.root.children.length} 个分组拆分 ${batches.length} 个讲解批次，并发 3 路`, summary: '正在撰写讲解…', progress: [0, batches.length] })
  await mapPool(batches, 3, async (b) => {
    try {
      const r = await api.explain(
        {
          points: b.points.map((p) => ({ id: p.id, title: p.title, gist: p.gist, quote: p.quote, page: p.page, importance: p.importance })),
          pages: b.pages,
        },
        signal,
      )
      addMeta(explainMeta, r.meta)
      for (const e of r.result.explanations) explById.set(e.pointId, e)
      emit({
        type: 'step',
        agent: 'explain',
        text: `讲解「${b.label}」${b.points.length} 个知识点`,
        summary: `已完成 ${explById.size}/${ordered.length} 个讲解…`,
        progress: [++explainDone, batches.length],
      })
    } catch (e) {
      if (isAbort(e)) throw e
      explainFails++
      emit({ type: 'step', agent: 'explain', text: `讲解「${b.label}」失败：${(e as Error).message}`, progress: [++explainDone, batches.length] })
    }
  })
  const fullPoints: PointFull[] = ordered.map((p) => {
    const e = explById.get(p.id)
    return { ...p, explain: e?.explain || p.gist, examTip: e?.examTip || '', example: e?.example || '' }
  })
  emit({
    type: 'done',
    agent: 'explain',
    summary: `为 ${fullPoints.filter((p) => explById.has(p.id)).length} 个知识点撰写了讲解与考点提示${explainFails ? `（${explainFails} 批失败，已用核心概括兜底）` : ''}`,
    meta: explainMeta,
  })

  // ───────── 6. 出题 · 自测题（分批并行） ─────────
  emit({ type: 'start', agent: 'quiz' })
  const quizMeta = newMeta()
  const batchesPts = fullPoints.length <= 6 ? [fullPoints] : [fullPoints.slice(0, Math.ceil(fullPoints.length / 2)), fullPoints.slice(Math.ceil(fullPoints.length / 2))]
  const countPer = batchesPts.length === 1 ? Math.min(6, Math.max(3, fullPoints.length)) : 6
  emit({ type: 'step', agent: 'quiz', text: `围绕 ${fullPoints.length} 个知识点，分 ${batchesPts.length} 批命题（每批 ${countPer} 道）`, summary: '正在命题…' })
  const quizParts = await mapPool(batchesPts, 2, async (batch) => {
    try {
      const r = await api.quiz(
        { docTitle, points: batch.map((p) => ({ id: p.id, title: p.title, gist: p.gist, explain: p.explain, page: p.page })), count: countPer },
        signal,
      )
      addMeta(quizMeta, r.meta)
      emit({ type: 'step', agent: 'quiz', text: `一批 ${r.result.questions.length} 道题已拟好（覆盖 P${batch[0].page}–P${batch[batch.length - 1].page}）` })
      return r.result.questions
    } catch (e) {
      if (isAbort(e)) throw e
      emit({ type: 'step', agent: 'quiz', text: `有一批命题失败：${(e as Error).message}` })
      return []
    }
  })
  let quizQuestions: Question[] = quizParts.flat().map((q, i) => ({ ...q, id: `q${i + 1}` }))
  if (quizQuestions.length) {
    emit({ type: 'done', agent: 'quiz', summary: quizSummary(quizQuestions), meta: quizMeta })
  } else {
    emit({ type: 'error', agent: 'quiz', message: '命题没有成功，稍后可在自测页重试。' })
  }

  // ───────── 7. 审校 · 质检 ─────────
  emit({ type: 'start', agent: 'review' })
  emit({ type: 'step', agent: 'review', text: `核对 ${fullPoints.length} 条页码与引文，复核 ${quizQuestions.length} 道题`, summary: '正在核验页码与答案…' })
  let review: ReviewReport
  try {
    const r = await api.review(
      {
        docTitle,
        pages: doc.pages,
        points: fullPoints.map((p) => ({ id: p.id, title: p.title, gist: p.gist, quote: p.quote, explain: p.explain, examTip: p.examTip, page: p.page, importance: p.importance })),
        questions: quizQuestions,
      },
      signal,
    )
    review = r.result.report
    const pageFix = new Map(r.result.pointPageFixes.map((f) => [f.pointId, f.page]))
    if (pageFix.size) for (const p of fullPoints) if (pageFix.has(p.id)) p.page = pageFix.get(p.id)!
    quizQuestions = r.result.questions.map((q, i) => ({ ...q, id: q.id || `q${i + 1}` }))
    emit({
      type: 'done',
      agent: 'review',
      summary: `${review.summary}（页码核验 ${review.stats.pagesVerified}/${review.stats.pointsChecked} · 题目 ${review.stats.questionsVerified}/${review.stats.questionsChecked} · 修正 ${review.fixes.length} 处）`,
      meta: r.meta,
    })
  } catch (e) {
    if (isAbort(e)) throw e
    review = fallbackReview(`审校智能体未完成：${(e as Error).message}。请以讲义原文为准。`)
    emit({ type: 'error', agent: 'review', message: review.issues[0]?.note || '审校未完成' })
  }

  // ───────── 汇总为复习包 ─────────
  const pack: StudyPack = {
    fingerprint: fingerprintOf(doc, docTitle),
    createdAt: Date.now(),
    doc: {
      title: docTitle,
      subject: gate.subject || '课程讲义',
      fileName: doc.fileName,
      pageCount: doc.pageCount,
      totalChars: doc.totalChars,
      sourceKind: doc.kind,
    },
    gate,
    chapters,
    points: fullPoints,
    map,
    quiz: quizQuestions,
    review,
  }
  emit({ type: 'pack', pack })
  return { outcome: 'done', gate, pack }
}

/** 重新出一套题（保留知识点、换题干） */
export async function regenerateQuiz(pack: StudyPack, count = 12): Promise<Question[]> {
  const pts = pack.points
  const half = Math.ceil(pts.length / 2)
  const batchesPts = pts.length <= 6 ? [pts] : [pts.slice(0, half), pts.slice(half)]
  const countPer = batchesPts.length === 1 ? Math.min(6, Math.max(3, pts.length)) : Math.round(count / 2)
  const avoid = pack.quiz.map((q) => q.stem.slice(0, 44))
  const parts = await mapPool(batchesPts, 2, async (batch, i) => {
    const r = await api.quiz({
      docTitle: pack.doc.title,
      points: batch.map((p) => ({ id: p.id, title: p.title, gist: p.gist, explain: p.explain, page: p.page })),
      count: countPer,
      avoid: i === 0 ? avoid.slice(0, 6) : avoid.slice(6),
    })
    return r.result.questions
  })
  let qs: Question[] = parts.flat().map((q, i) => ({ ...q, id: `q${i + 1}` }))
  // 再走一遍审校，确保新题答案也经过核验
  try {
    const r = await api.review({
      docTitle: pack.doc.title,
      pages: [],
      points: pack.points.map((p) => ({ id: p.id, title: p.title, gist: p.gist, quote: p.quote, explain: p.explain, examTip: p.examTip, page: p.page, importance: p.importance })),
      questions: qs,
    })
    qs = r.result.questions.map((q, i) => ({ ...q, id: q.id || `q${i + 1}` }))
  } catch {
    /* 审校失败不阻断新题 */
  }
  return qs
}
