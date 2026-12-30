import type {
  AgentMeta,
  Chapter,
  ExplainResult,
  GateResult,
  OutlineResult,
  PdfPage,
  Point,
  Question,
  RawMindMap,
  RawPoint,
  ReviewInput,
  ReviewReport,
} from './types'

export class ApiError extends Error {
  code: string
  status: number
  constructor(message: string, code = 'unknown', status = 0) {
    super(message)
    this.code = code
    this.status = status
  }
}

// 单文件网页版（用 file:// 直接打开）通过 window.__ZHITU_API_BASE__ 指到线上后端；普通网页版为空，走同源 /api
function apiUrl(path: string): string {
  const base =
    typeof window !== 'undefined'
      ? String((window as unknown as { __ZHITU_API_BASE__?: string }).__ZHITU_API_BASE__ || '').replace(/\/+$/, '')
      : ''
  return base ? base + path : path
}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<{ result: T; meta: AgentMeta }> {
  let res: Response
  try {
    res = await fetch(apiUrl(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw new ApiError('已取消', 'aborted', 0)
    throw new ApiError('网络连接失败，请检查网络后重试。', 'network', 0)
  }
  let data: { result?: T; meta?: AgentMeta; error?: { code?: string; message?: string } } | null = null
  try {
    data = await res.json()
  } catch {
    /* ignore */
  }
  if (!res.ok || !data || data.error) {
    const msg = data?.error?.message || `请求失败（HTTP ${res.status}）`
    throw new ApiError(msg, data?.error?.code || 'http', res.status)
  }
  return { result: data.result as T, meta: data.meta || {} }
}

export interface ReviewResponse {
  report: ReviewReport
  pointPageFixes: { pointId: string; page: number }[]
  questions: Question[]
}

export const api = {
  health: () =>
    fetch(apiUrl('/api/health')).then(
      (r) => r.json() as Promise<{ ok: boolean; configured: boolean; model: string; reviewModel?: string; cacheDays?: number }>,
    ),

  gate: (payload: { fileName: string; pages: PdfPage[] }, signal?: AbortSignal) =>
    post<GateResult>('/api/agent/gate', payload, signal),

  outline: (payload: { pages: PdfPage[]; title?: string | null }, signal?: AbortSignal) =>
    post<OutlineResult & { chapters: Chapter[] }>('/api/agent/outline', payload, signal),

  extract: (payload: { chapterTitle: string; pages: PdfPage[] }, signal?: AbortSignal) =>
    post<{ points: RawPoint[] }>('/api/agent/extract', payload, signal),

  map: (payload: { docTitle: string; chapters: Chapter[]; points: Pick<Point, 'id' | 'title' | 'gist' | 'chapterId'>[] }, signal?: AbortSignal) =>
    post<RawMindMap>('/api/agent/map', payload, signal),

  explain: (
    payload: { points: Pick<Point, 'id' | 'title' | 'gist' | 'quote' | 'page' | 'importance'>[]; pages: PdfPage[] },
    signal?: AbortSignal,
  ) => post<{ explanations: ExplainResult[] }>('/api/agent/explain', payload, signal),

  quiz: (
    payload: { docTitle: string; points: { id: string; title: string; gist: string; explain: string; page: number }[]; count: number; avoid?: string[] },
    signal?: AbortSignal,
  ) => post<{ questions: Omit<Question, 'id'>[] }>('/api/agent/quiz', payload, signal),

  review: (payload: ReviewInput, signal?: AbortSignal) => post<ReviewResponse>('/api/agent/review', payload, signal),

  parsePdfUrl: (url: string, signal?: AbortSignal) =>
    post<{ title: string; pageCount: number; pages: PdfPage[]; totalChars: number }>('/api/parse-pdf', { url }, signal),
}
