import { describe, it, expect } from 'vitest'
import { cleanPageText, docStats, locateQuote, textFromPdfItems } from '../../netlify/functions/lib/text.mjs'

// 构造 pdf.js 风格的文本项：transform = [h,0,0,h,x,y]，width 为该项宽度
const item = (str, x, y, w = str.length * 10, h = 10, hasEOL = false) => ({ str, transform: [h, 0, 0, h, x, y], width: w, hasEOL })

describe('版面感知的 PDF 文本提取', () => {
  it('按 y 坐标分行，上下标留在同一行', () => {
    const items = [
      item('深度为 ', 0, 100, 30),
      item('k', 30, 100, 6),
      item(' 的二叉树', 36, 100.5, 50, 7),
      item('至多有 2', 0, 85, 48),
      item('k', 48, 86, 6, 6),
      item(' − 1 个结点。', 54, 85, 70),
    ]
    const text = textFromPdfItems(items)
    expect(text.split('\n')).toHaveLength(2)
    expect(text).toContain('深度为 k 的二叉树')
    expect(text).toContain('至多有 2k − 1 个结点。')
  })

  it('保留代码块缩进，正文行不缩进', () => {
    const rows = [
      item('4.4 遍历算法的实现', 50, 700, 100, 12, true),
      item('正文第一行。', 60, 680, 70, 10, true),
      item('正文第二行。', 60, 665, 70, 10, true),
      item('正文第三行。', 60, 650, 70, 10, true),
      item('void PreOrder(T) {', 60, 635, 170, 10, true),
      item('if (T != NULL) {', 90, 620, 120, 10, true),
      item('visit(T);', 120, 605, 80, 10, true),
    ]
    const out = textFromPdfItems(rows).split('\n')
    const head = out.find((r) => r.includes('4.4')) || ''
    const body = out.find((r) => r.includes('正文第一行')) || ''
    const code = out.find((r) => r.includes('void PreOrder')) || ''
    const inner = out.find((r) => r.includes('if (T')) || ''
    const deep = out.find((r) => r.includes('visit(T)')) || ''
    expect(head.startsWith(' ')).toBe(false)
    expect(body.startsWith(' ')).toBe(false)
    expect(code.startsWith(' ')).toBe(false)
    expect(inner.startsWith('  ')).toBe(true)
    expect(deep.startsWith('    ')).toBe(true)
  })

  it('中文之间的 PDF 空格去掉，跨列大间隔保留', () => {
    expect(cleanPageText('定 义 与 性 质')).toBe('定义与性质')
    const text = textFromPdfItems([item('定义', 0, 100, 20), item('二叉树', 200, 100, 30)])
    expect(text).toBe('定义 二叉树')
    // 普通词间小间隔只补一个空格
    const prose = textFromPdfItems([item('时间复杂度', 0, 100, 50), item('O(n)', 54, 100, 30)])
    expect(prose).toContain('时间复杂度 O(n)')
  })

  it('行尾 hasEOL 触发换行，空字符串项不产生内容', () => {
    const text = textFromPdfItems([item('第一行', 0, 100, 30, 10, true), { str: '', hasEOL: true }, item('第二行', 0, 100, 30)])
    expect(text).toBe('第一行\n第二行')
  })
})

describe('引文定位与文档统计', () => {
  const pages = [
    { page: 1, text: '第一章 绪论\n树是一种非线性结构。' },
    { page: 2, text: '性质 2 深度为 k 的二叉树至多有 2^k − 1 个结点。' },
  ]
  it('locateQuote 找到引文所在页，找不到返回 0', () => {
    expect(locateQuote('深度为 k 的二叉树至多有', pages)).toBe(2)
    expect(locateQuote('树是一种非线性结构', pages)).toBe(1)
    expect(locateQuote('完全不存在的句子', pages)).toBe(0)
  })
  it('docStats 统计字数、标题行与教学特征词', () => {
    const st = docStats(pages)
    expect(st.totalChars).toBeGreaterThan(10)
    expect(st.headingLines).toBeGreaterThanOrEqual(1)
    expect(Object.keys(st.hits).length).toBeGreaterThan(0)
  })
})
