import type { Importance, Mastery } from './types'

export function importanceClass(i: Importance): string {
  return i === '核心' ? 'tag tag-core' : i === '常考' ? 'tag tag-exam' : 'tag tag-know'
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export const MASTERY_LABEL: Record<Mastery, string> = {
  known: '已掌握',
  fuzzy: '模糊',
  unknown: '不会',
}
