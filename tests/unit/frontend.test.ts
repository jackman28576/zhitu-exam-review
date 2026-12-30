import { describe, it, expect } from 'vitest'
import { isAnswerCorrect } from '../../src/lib/grade'
import { buildMapTree, fingerprintOf, quizSummary } from '../../src/lib/orchestrator'
import { buildPackHtml, buildPackJson, exportFileName, parsePackFile } from '../../src/lib/exportPack'
import { SAMPLE_HANDOUTS, nextSampleIndex, normalizeSampleIndex, readSampleIndex, sampleAt, writeSampleIndex } from '../../src/lib/samples'
import type { Point, PointFull, Question, RawMindMap, SourceDoc, StudyPack } from '../../src/lib/types'

const point: Point = {
  id: 'p1',
  chapterId: 'c1',
  title: '二叉树的性质',
  page: 4,
  quote: '深度为 k 的二叉树至多有 2^k − 1 个结点',
  gist: '深度为 k 的二叉树至多有 2^k − 1 个结点。',
  keywords: ['二叉树', '性质'],
  importance: '核心',
}
const fullPoint: PointFull = { ...point, explain: '由性质 2 可知……', examTip: '注意 k ≥ 1', example: 'k = 3 时有 7 个结点' }
const question: Question = {
  id: 'q1',
  type: 'single',
  stem: '深度为 k 的二叉树至多有多少个结点？',
  options: ['2^k', '2^k − 1', '2k'],
  answer: [1],
  accepted: null,
  explanation: '由性质 2 可知至多有 2^k − 1 个结点。',
  pointId: 'p1',
  difficulty: '基础',
}
const fillQ: Question = { ...question, id: 'q2', type: 'fill', stem: '叶子结点数 n0 与度为 2 的结点数 n2 的关系是 n0 = ____。', options: [], answer: null, accepted: ['n2+1', 'n₂+1'], explanation: '由性质 3 可知 n0 = n2 + 1。' }

function makePack(title = '第4章 树与二叉树'): StudyPack {
  const raw: RawMindMap = { rootLabel: title, groups: [{ label: '基本概念', branches: [{ label: '树', pointIds: ['p1', 'p-missing'] }] }] }
  const map = buildMapTree(raw, title, [point])
  return {
    fingerprint: 'pk-test',
    createdAt: 1798600000000,
    doc: { title, subject: '数据结构与算法', fileName: 'sample.pdf', pageCount: 15, totalChars: 11224, sourceKind: 'sample' },
    gate: { isHandout: true, docType: '课程讲义', subject: '数据结构与算法', title, confidence: 0.98, reason: '包含章节结构与例题。' },
    chapters: [{ id: 'c1', title: '第 4 章', startPage: 1, endPage: 15 }],
    points: [fullPoint],
    map,
    quiz: [question, fillQ],
    review: {
      fixes: [{ kind: 'answer', targetId: 'q1', targetLabel: '深度为 k 的二叉树……', note: '答案已更正：原答案有误' }],
      issues: [{ kind: 'content', targetId: 'p1', targetLabel: '二叉树的性质', severity: 'warn', note: '注意 k 的取值范围' }],
      stats: { pointsChecked: 1, pagesVerified: 1, quotesVerified: 1, questionsChecked: 2, questionsVerified: 2 },
      summary: '核验完成',
    },
  }
}
const source: SourceDoc = { kind: 'sample', fileName: 'sample.pdf', pageCount: 2, pages: [{ page: 1, text: '第一页' }, { page: 2, text: '第二页' }], totalChars: 6 }

describe('判分', () => {
  it('填空忽略空白与标点', () => {
    expect(isAnswerCorrect(fillQ, ' n2 + 1 ')).toBe(true)
    expect(isAnswerCorrect(fillQ, 'N2+1')).toBe(true)
    expect(isAnswerCorrect(fillQ, 'n2')).toBe(false)
    expect(isAnswerCorrect(fillQ, '')).toBe(false)
  })
  it('单选/多选/判断按选项集合判分', () => {
    expect(isAnswerCorrect(question, [1])).toBe(true)
    expect(isAnswerCorrect(question, [0])).toBe(false)
    expect(isAnswerCorrect(question, [1, 2])).toBe(false)
    const multi: Question = { ...question, type: 'multiple', options: ['A', 'B', 'C', 'D'], answer: [0, 2] }
    expect(isAnswerCorrect(multi, [2, 0])).toBe(true)
    expect(isAnswerCorrect(multi, [0])).toBe(false)
    const judge: Question = { ...question, type: 'judge', options: ['正确', '错误'], answer: [0] }
    expect(isAnswerCorrect(judge, [0])).toBe(true)
    expect(isAnswerCorrect(judge, [1])).toBe(false)
  })
})

describe('导图与摘要', () => {
  it('buildMapTree 保证每个知识点恰好出现一次，未知/重复 id 被忽略', () => {
    const map = buildMapTree({ rootLabel: 'x', groups: [{ label: 'g', branches: [{ label: 'b', pointIds: ['p1', 'p1', 'nope'] }] }] }, 'x', [point])
    expect(map.order).toEqual(['p1'])
    const leaves = JSON.stringify(map.root)
    expect(leaves.split('"pointId":"p1"').length - 1).toBe(1)
  })
  it('buildMapTree 把导图漏掉的知识点放进“补充要点”', () => {
    const map = buildMapTree({ rootLabel: 'x', groups: [] }, 'x', [point])
    expect(map.root.children[0].label).toBe('补充要点')
    expect(map.order).toEqual(['p1'])
  })
  it('quizSummary 统计题型', () => {
    expect(quizSummary([question, fillQ])).toBe('共 2 道：单选 1 · 填空 1')
  })
  it('fingerprintOf 对同一份讲义稳定、对不同讲义不同', () => {
    const a = fingerprintOf(source, '树')
    expect(a).toBe(fingerprintOf({ ...source }, '树'))
    expect(a).not.toBe(fingerprintOf(source, '图'))
    expect(a).not.toBe(fingerprintOf({ ...source, pages: [{ page: 1, text: '别的' }, { page: 2, text: '' }] }, '树'))
  })
})

describe('复习包导出 / 导入', () => {
  it('导出网页包含完整内容与可再导入的内嵌数据', () => {
    const pack = makePack()
    const html = buildPackHtml(pack, source, { p1: 'known' })
    expect(html).toContain('<!doctype html>')
    expect(html).toContain('第4章 树与二叉树')
    expect(html).toContain('二叉树的性质')
    expect(html).toContain('参考答案：B')
    expect(html).toContain('参考答案：n2+1 / n₂+1')
    expect(html).toContain('已掌握')
    expect(html).toContain('id="zhitu-pack-data"')
    const back = parsePackFile(html)
    expect(back.pack.doc.title).toBe(pack.doc.title)
    expect(back.pack.points).toEqual(pack.points)
    expect(back.pack.quiz).toEqual(pack.quiz)
    expect(back.source?.pages).toHaveLength(2)
    expect(back.mastery).toEqual({ p1: 'known' })
  })
  it('导出 JSON 可原样导入', () => {
    const pack = makePack()
    const back = parsePackFile(buildPackJson(pack, source, { p1: 'fuzzy' }))
    expect(back.pack.map.root.label).toBe(pack.map.root.label)
    expect(back.mastery).toEqual({ p1: 'fuzzy' })
  })
  it('HTML 转义：标题与题干里的脚本标签不会注入页面', () => {
    const pack = makePack('<script>alert(1)</script>')
    const html = buildPackHtml(pack, source)
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(parsePackFile(html).pack.doc.title).toBe('<script>alert(1)</script>')
  })
  it('格式不对时抛出中文错误', () => {
    expect(() => parsePackFile('<html><body>随便一个网页</body></html>')).toThrow(/没有知图复习包数据/)
    expect(() => parsePackFile('{坏 json')).toThrow(/合法的 JSON/)
    expect(() => parsePackFile('{"hello":1}')).toThrow(/缺少必要内容|不是知图/)
    expect(() => parsePackFile('')).toThrow()
  })
  it('导出文件名去掉非法字符', () => {
    expect(exportFileName(makePack('第4章 树/二叉树:性质?'), 'html')).toBe('知图复习包-第4章 树 二叉树 性质.html')
    expect(exportFileName(makePack(''), 'json')).toBe('知图复习包-复习包.json')
  })
})

describe('示例讲义轮换', () => {
  it('至少 5 份示例，文件名与展示名不重复，且以原始示例开头', () => {
    expect(SAMPLE_HANDOUTS.length).toBe(5)
    expect(SAMPLE_HANDOUTS[0].file).toBe('sample-handout.pdf')
    expect(new Set(SAMPLE_HANDOUTS.map((s) => s.file)).size).toBe(SAMPLE_HANDOUTS.length)
    expect(new Set(SAMPLE_HANDOUTS.map((s) => s.fileName)).size).toBe(SAMPLE_HANDOUTS.length)
    for (const s of SAMPLE_HANDOUTS) {
      expect(s.file).toMatch(/^sample-[a-z]+\.pdf$/)
      expect(s.label.length).toBeGreaterThan(4)
      expect(s.fileName.endsWith('.pdf')).toBe(true)
    }
  })
  it('下一份索引循环回到开头，越界与非法值被归一化', () => {
    expect(nextSampleIndex(0, 5)).toBe(1)
    expect(nextSampleIndex(3, 5)).toBe(4)
    expect(nextSampleIndex(4, 5)).toBe(0)
    expect(normalizeSampleIndex(-1, 5)).toBe(4)
    expect(normalizeSampleIndex(11, 5)).toBe(1)
    expect(normalizeSampleIndex(Number.NaN, 5)).toBe(0)
    expect(normalizeSampleIndex(2, 0)).toBe(0)
    expect(sampleAt(4).file).toBe('sample-probability.pdf')
    expect(sampleAt(5).file).toBe('sample-handout.pdf')
    expect(sampleAt(-1).file).toBe('sample-probability.pdf')
  })
  it('没有 localStorage 时读写不报错，默认从第一份开始', () => {
    expect(readSampleIndex()).toBe(0)
    expect(() => writeSampleIndex(3)).not.toThrow()
  })
})
