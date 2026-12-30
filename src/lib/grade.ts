import type { Question } from './types'

function normalizeText(s: string) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。、；：？！“”‘’"'（）()《》〈〉【】\[\]{}…—–\-·.,;:?!~`|/\\_]/g, '')
}

export function isAnswerCorrect(q: Question, value: number[] | string): boolean {
  if (q.type === 'fill') {
    const v = normalizeText(String(value))
    return v.length > 0 && (q.accepted || []).some((a) => normalizeText(a) === v)
  }
  const picked = [...new Set(value as number[])].sort((a, b) => a - b)
  const ans = [...(q.answer || [])].sort((a, b) => a - b)
  return picked.length === ans.length && picked.every((x, i) => x === ans[i])
}
