export interface SampleHandout {
  id: string
  file: string
  label: string
  fileName: string
}

export const SAMPLE_HANDOUTS: SampleHandout[] = [
  {
    id: 'ds',
    file: 'sample-handout.pdf',
    label: '数据结构与算法 · 第 4 章 树与二叉树',
    fileName: '示例讲义 · 数据结构与算法 第4章.pdf',
  },
  {
    id: 'network',
    file: 'sample-network.pdf',
    label: '计算机网络 · 第 3 章 数据链路层',
    fileName: '示例讲义 · 计算机网络 第3章 数据链路层.pdf',
  },
  {
    id: 'calculus',
    file: 'sample-calculus.pdf',
    label: '高等数学 · 第 2 章 导数与微分',
    fileName: '示例讲义 · 高等数学 第2章 导数与微分.pdf',
  },
  {
    id: 'python',
    file: 'sample-python.pdf',
    label: 'Python 程序设计 · 第 5 章 函数与模块',
    fileName: '示例讲义 · Python 程序设计 第5章 函数与模块.pdf',
  },
  {
    id: 'probability',
    file: 'sample-probability.pdf',
    label: '概率论与数理统计 · 第 4 章 随机变量的数字特征',
    fileName: '示例讲义 · 概率论与数理统计 第4章 随机变量的数字特征.pdf',
  },
]

export const SAMPLE_INDEX_KEY = 'zhitu:sample-v1'

export function normalizeSampleIndex(v: number, total = SAMPLE_HANDOUTS.length): number {
  if (!Number.isFinite(v) || total <= 0) return 0
  return ((Math.trunc(v) % total) + total) % total
}

export function sampleAt(index: number): SampleHandout {
  return SAMPLE_HANDOUTS[normalizeSampleIndex(index)]
}

export function nextSampleIndex(index: number, total = SAMPLE_HANDOUTS.length): number {
  return normalizeSampleIndex(index + 1, total)
}

export function readSampleIndex(): number {
  try {
    if (typeof localStorage === 'undefined') return 0
    const raw = localStorage.getItem(SAMPLE_INDEX_KEY)
    if (raw == null || raw === '') return 0
    return normalizeSampleIndex(Number(raw))
  } catch {
    return 0
  }
}

export function writeSampleIndex(index: number): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(SAMPLE_INDEX_KEY, String(normalizeSampleIndex(index)))
  } catch {
    /* 隐私模式或存储被禁用时忽略，下次仍从第一份开始 */
  }
}
