// 前后端共用的数据契约。后端（netlify/functions）以纯 JS 实现，字段与此保持一致。

export type AgentId = 'gate' | 'outline' | 'extract' | 'map' | 'explain' | 'quiz' | 'review'

export type AgentStatus = 'idle' | 'running' | 'done' | 'error' | 'rejected'

export interface AgentMeta {
  model?: string
  calls?: number
  promptTokens?: number
  completionTokens?: number
  attempts?: number
  /** 本次结果来自服务端缓存（没有重新调用模型） */
  cached?: boolean
}

export interface AgentRun {
  id: AgentId
  status: AgentStatus
  startedAt?: number
  endedAt?: number
  /** 运行过程中展示给用户的工作记录（逐条追加） */
  steps: string[]
  summary?: string
  error?: string
  meta?: AgentMeta
  /** 批处理进度：[已完成, 总数] */
  progress?: [number, number]
}

export interface PdfPage {
  /** 1-based 页码，与 PDF 阅读器页码一致 */
  page: number
  text: string
}

export type SourceKind = 'upload' | 'url' | 'sample'

export interface SourceDoc {
  kind: SourceKind
  fileName: string
  pageCount: number
  pages: PdfPage[]
  totalChars: number
}

// ---------- 识卷 · 讲义鉴别 ----------
export interface GateResult {
  isHandout: boolean
  /** 文档类型，如「课程讲义」「个人简历」「房屋租赁合同」「发票」 */
  docType: string
  subject: string | null
  title: string | null
  /** 0..1 */
  confidence: number
  /** 判定理由，一句话，面向用户 */
  reason: string
}

// ---------- 拆章 · 结构解析 ----------
export interface Chapter {
  id: string
  title: string
  startPage: number
  endPage: number
}

export interface OutlineResult {
  docTitle: string
  chapters: Chapter[]
}

// ---------- 提炼 · 知识点挖掘 ----------
export type Importance = '核心' | '常考' | '了解'

export interface RawPoint {
  title: string
  page: number
  /** 原文依据：摘自该页的短句 */
  quote: string
  gist: string
  keywords: string[]
  importance: Importance
}

export interface Point extends RawPoint {
  id: string
  chapterId: string
}

// ---------- 归图 · 思维导图 ----------
export interface RawMindMap {
  rootLabel: string
  groups: {
    label: string
    branches: { label: string; pointIds: string[] }[]
  }[]
}

export type MapNodeKind = 'root' | 'group' | 'branch' | 'leaf'

export interface MapNode {
  id: string
  label: string
  kind: MapNodeKind
  /** 仅叶子节点：对应知识点 id */
  pointId?: string
  /** 仅组节点：分支配色索引 0..5 */
  colorIndex?: number
  children: MapNode[]
}

export interface MapResult {
  root: MapNode
  /** 按导图从左到右、从上到下的叶子顺序排列的知识点 id */
  order: string[]
}

// ---------- 开讲 · 讲解 ----------
export interface ExplainResult {
  pointId: string
  /** 通俗讲解，70–140 字 */
  explain: string
  /** 考点提示 / 易错点，≤ 50 字 */
  examTip: string
  /** 典型例子或例题（可为空字符串） */
  example: string
}

export interface PointFull extends Point {
  explain: string
  examTip: string
  example: string
}

// ---------- 出题 · 自测 ----------
export type QuestionType = 'single' | 'multiple' | 'judge' | 'fill'
export type Difficulty = '基础' | '进阶' | '挑战'

export interface Question {
  id: string
  type: QuestionType
  stem: string
  /** 选项文本（不含 A. 前缀）。fill 题为空数组；judge 题为 ['正确','错误'] */
  options: string[]
  /** single/multiple/judge：正确选项下标（multiple 为升序数组）；fill 题为 null */
  answer: number[] | null
  /** fill 题：可接受的填空答案（已归一化）；其它题为 null */
  accepted: string[] | null
  explanation: string
  /** 关联知识点 id */
  pointId: string
  difficulty: Difficulty
}

export interface QuizResult {
  questions: Question[]
}

// ---------- 审校 · 质检 ----------
export interface ReviewFix {
  kind: 'page' | 'answer' | 'drop'
  targetId: string
  targetLabel: string
  note: string
}

export interface Issue {
  kind: 'content' | 'quiz'
  targetId: string
  targetLabel: string
  severity: 'warn' | 'info'
  note: string
}

export interface ReviewReport {
  fixes: ReviewFix[]
  issues: Issue[]
  stats: {
    pointsChecked: number
    pagesVerified: number
    quotesVerified: number
    questionsChecked: number
    questionsVerified: number
  }
  summary: string
}

/** 发给 /api/agent/review 的载荷（审校需要看全貌） */
export interface ReviewInput {
  docTitle: string
  points: Pick<PointFull, 'id' | 'title' | 'gist' | 'quote' | 'explain' | 'examTip' | 'page' | 'importance'>[]
  questions: Question[]
  pages: PdfPage[]
}

// ---------- 最终复习包 ----------
export interface StudyPack {
  fingerprint: string
  createdAt: number
  doc: {
    title: string
    subject: string
    fileName: string
    pageCount: number
    totalChars: number
    sourceKind: SourceKind
  }
  gate: GateResult
  chapters: Chapter[]
  /** 已按导图顺序排列的完整知识点 */
  points: PointFull[]
  map: MapResult
  quiz: Question[]
  review: ReviewReport
}

// ---------- 掌握度 ----------
export type Mastery = 'known' | 'fuzzy' | 'unknown'
export type MasteryMap = Record<string, Mastery>

export type QuizPhase = 'idle' | 'running' | 'done'

export interface QuizAttempt {
  answers: Record<string, { value: number[] | string; correct: boolean }>
  finishedAt: number
}

// ---------- 界面状态 ----------
export type ViewTab = 'map' | 'list' | 'quiz'
