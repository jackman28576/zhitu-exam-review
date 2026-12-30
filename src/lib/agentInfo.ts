import type { AgentId } from './types'

export interface AgentInfo {
  id: AgentId
  name: string
  role: string
  blurb: string
}

export const AGENT_ORDER: AgentId[] = ['gate', 'outline', 'extract', 'map', 'explain', 'quiz', 'review']

export const AGENT_INFO: Record<AgentId, AgentInfo> = {
  gate: { id: 'gate', name: '识卷', role: '讲义鉴别', blurb: '先判断这份 PDF 是不是课程讲义；不是就停在这里。' },
  outline: { id: 'outline', name: '拆章', role: '结构解析', blurb: '扫描标题线索，把整份讲义划成连续的章节。' },
  extract: { id: 'extract', name: '提炼', role: '知识点挖掘', blurb: '逐章通读原文，提炼知识点并摘出原文依据。' },
  map: { id: 'map', name: '归图', role: '导图架构', blurb: '把知识点聚成模块与分支，排好复习顺序。' },
  explain: { id: 'explain', name: '开讲', role: '知识点讲解', blurb: '对照原文，为每个知识点写讲解与考点提示。' },
  quiz: { id: 'quiz', name: '出题', role: '自测命题', blurb: '围绕知识点出单选、多选、判断与填空题。' },
  review: { id: 'review', name: '审校', role: '页码与答案核验', blurb: '核对页码、引文与答案，交付前最后把关。' },
}
