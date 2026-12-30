// 归图 · 思维导图架构：把知识点组织成 根 → 分组 → 分支 → 叶子 的层次
import { runStructured } from '../llm.mjs'
import { clip, norm, uniqBy } from '../text.mjs'

const SYSTEM = `你是「归图」，负责把零散的知识点组织成一张层次清晰的思维导图。

给定讲义标题和已提炼的知识点（含 id、名称、一句话核心、所属章节），请设计导图的层次：
- 根节点：讲义标题（可精简，不超过 24 字）。
- 一级分组（groups）：3–8 个，按知识模块划分，名称精炼（不超过 14 字），让人一眼看出主题。
- 二级分支（branches）：每个分组下 1–4 个分支，名称不超过 16 字；每个知识点（叶子）必须且只能挂在一个分支下，用 pointIds 列出。
- pointIds 的排列顺序就是复习顺序：分组按由基础到综合排列，同一分支内按由概念到方法、由浅入深的逻辑排列。
- 所有知识点 id 都必须出现且只出现一次，不得新增或改写 id。
- 不要输出空的分支或空的分组。

只输出 JSON：
{"rootLabel":"...","groups":[{"label":"...","branches":[{"label":"...","pointIds":["p1","p2"]}]}]}`

function fallbackMap(docTitle, points, chapters) {
  const chOrder = (chapters || []).map((c) => c.id)
  const groups = []
  for (const cid of chOrder) {
    const ps = points.filter((p) => p.chapterId === cid).map((p) => p.id)
    if (!ps.length) continue
    const ch = (chapters || []).find((c) => c.id === cid)
    groups.push({ label: clip((ch?.title || '分组').replace(/^\s*第?[\d.．]+\s*/, ''), 16) || '分组', branches: [{ label: '要点', pointIds: ps }] })
  }
  if (!groups.length) groups.push({ label: '要点', branches: [{ label: '要点', pointIds: points.map((p) => p.id) }] })
  return { rootLabel: docTitle, groups }
}

function normalize(data, docTitle, points) {
  const valid = new Set(points.map((p) => p.id))
  const used = new Set()
  let groups = []
  for (const g of Array.isArray(data?.groups) ? data.groups : []) {
    if (!g || typeof g !== 'object') continue
    const label = clip(g.label || '', 16) || '分组'
    const branches = []
    for (const b of Array.isArray(g.branches) ? g.branches : []) {
      if (!b || typeof b !== 'object') continue
      const ids = []
      for (const id of Array.isArray(b.pointIds) ? b.pointIds : []) {
        if (valid.has(id) && !used.has(id)) {
          used.add(id)
          ids.push(id)
        }
      }
      if (ids.length) branches.push({ label: clip(b.label || '', 18) || '要点', pointIds: ids })
    }
    if (branches.length) groups.push({ label, branches })
  }
  if (groups.length > 8) {
    const head = groups.slice(0, 7)
    const tail = groups.slice(7)
    const merged = { label: tail[0].label, branches: tail.flatMap((g) => g.branches) }
    groups = [...head, merged]
  }
  // 遗漏的 id 兜底归入最后（或新建“补充要点”）
  const missing = points.filter((p) => !used.has(p.id)).map((p) => p.id)
  if (missing.length) {
    if (groups.length) {
      const last = groups[groups.length - 1]
      last.branches[last.branches.length - 1].pointIds.push(...missing)
    } else {
      groups.push({ label: '要点', branches: [{ label: '要点', pointIds: missing }] })
    }
  }
  // 去重同名的分支
  groups = groups.map((g) => ({ label: clip(g.label, 16), branches: uniqBy(g.branches, (b) => norm(b.label) + '|' + b.pointIds.join(',')) }))
  groups = uniqBy(groups, (g) => norm(g.label))
  return { rootLabel: clip(data?.rootLabel || docTitle, 26) || docTitle, groups }
}

function countLeaves(value) {
  return value.groups.reduce((n, g) => n + g.branches.reduce((m, b) => m + b.pointIds.length, 0), 0)
}

export async function run(payload) {
  const points = Array.isArray(payload?.points) ? payload.points : []
  const chapters = Array.isArray(payload?.chapters) ? payload.chapters : []
  if (!points.length) return { error: '缺少知识点' }
  const docTitle = clip(payload?.docTitle || '讲义', 26) || '讲义'

  const pointLines = points
    .map((p) => `${p.id}｜${clip(p.title, 20)}｜${clip(p.gist, 36)}｜所属：${p.chapterId}`)
    .join('\n')
  const user = `讲义标题：${docTitle}\n章节：${chapters.map((c) => `${c.id}=${c.title}`).join('；') || '（略）'}\n\n知识点列表（id｜名称｜核心｜所属章节）：\n${pointLines}\n\n请为这些知识点设计思维导图结构。`
  try {
    const { value, meta } = await runStructured({
      system: SYSTEM,
      user,
      attempts: 3,
      maxTokens: 1600,
      temperature: 0.2,
      validate: (data) => {
        if (!Array.isArray(data?.groups) || !data.groups.length) return { ok: false, error: '缺少非空的 groups 数组' }
        // 模型原始输出至少要主动覆盖 60% 的知识点，否则视为没认真完成、要求重来
        const rawCovered = rawIds(data, points)
        if (rawCovered < Math.ceil(points.length * 0.6)) {
          return { ok: false, error: `只覆盖了 ${rawCovered}/${points.length} 个知识点 id，必须把每个 id 恰好安排一次` }
        }
        return { ok: true, value: normalize(data, docTitle, points) }
      },
    })
    return { result: value, meta }
  } catch (e) {
    return { result: fallbackMap(docTitle, points, chapters), meta: { calls: 0, fallback: true, error: e.message } }
  }
}

function rawIds(data, points) {
  const valid = new Set(points.map((p) => p.id))
  const s = new Set()
  for (const g of Array.isArray(data?.groups) ? data.groups : []) {
    for (const b of Array.isArray(g?.branches) ? g.branches : []) {
      for (const id of Array.isArray(b?.pointIds) ? b.pointIds : []) if (valid.has(id)) s.add(id)
    }
  }
  return s.size
}
