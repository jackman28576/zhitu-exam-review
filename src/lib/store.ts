import { create } from 'zustand'
import { api, ApiError } from './api'
import { runPipeline, regenerateQuiz, type PipelineEvent } from './orchestrator'
import { loadPdfFromFile, loadSamplePdf, clearSessionPdf, hasRenderablePdf, sampleHandoutUrl } from './pdf'
import { nextSampleIndex, readSampleIndex, sampleAt, writeSampleIndex } from './samples'
import { isAnswerCorrect } from './grade'
import { parsePackFile } from './exportPack'
import { ocrCurrentPdf } from './ocr'
import type {
  AgentId,
  AgentRun,
  GateResult,
  Mastery,
  MasteryMap,
  Question,
  QuizPhase,
  SourceDoc,
  StudyPack,
  ViewTab,
} from './types'
import { AGENT_ORDER } from './agentInfo'

export type Stage = 'idle' | 'reading' | 'running' | 'unsupported' | 'done' | 'error'

export type DrawerState =
  | { kind: 'page'; page: number; quote?: string }
  | { kind: 'point'; pointId: string }
  | { kind: 'agent'; agentId: AgentId }
  | { kind: 'review' }
  | null

export interface AnswerState {
  /** 单选/多选/判断：选项下标数组；填空：字符串 */
  value: number[] | string
  checked: boolean
  correct: boolean
}

export interface QuizState {
  questions: Question[]
  index: number
  answers: Record<string, AnswerState>
  phase: QuizPhase
  regenerating: boolean
  error: string | null
}

const LAST_KEY = 'zhitu:last-session-v1'
const INPROGRESS_KEY = 'zhitu:inprogress-v1'
const masteryKey = (fp: string) => `zhitu:mastery:${fp}`

function idleRuns(): Record<AgentId, AgentRun> {
  return Object.fromEntries(AGENT_ORDER.map((id) => [id, { id, status: 'idle', steps: [] }])) as unknown as Record<AgentId, AgentRun>
}

const emptyQuiz = (): QuizState => ({ questions: [], index: 0, answers: {}, phase: 'idle', regenerating: false, error: null })

function loadMastery(fp: string): MasteryMap {
  try {
    const raw = localStorage.getItem(masteryKey(fp))
    if (raw) return JSON.parse(raw) as MasteryMap
  } catch {
    /* ignore */
  }
  return {}
}
function saveMastery(fp: string, m: MasteryMap) {
  try {
    localStorage.setItem(masteryKey(fp), JSON.stringify(m))
  } catch {
    /* ignore */
  }
}

interface StoredSession {
  pack: StudyPack
  source: SourceDoc
  runs: Record<AgentId, AgentRun>
}

function readStored(): StoredSession | null {
  try {
    const raw = localStorage.getItem(LAST_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as StoredSession
    if (!s?.pack?.points?.length || !s?.source?.pages?.length) return null
    return s
  } catch {
    return null
  }
}

// 生成被中断（刷新/关页/断网）时保留当时的讲义页面，下次可从上次进度继续：
// 已经完成的环节命中服务端缓存会直接复用，只补跑没做完的部分。
interface InprogressSession {
  source: SourceDoc
  startedAt: number
}

function readInprogress(): InprogressSession | null {
  try {
    const raw = localStorage.getItem(INPROGRESS_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as InprogressSession
    const src = s?.source
    if (!src?.pages?.length || typeof src.fileName !== 'string') return null
    return s
  } catch {
    return null
  }
}
function saveInprogress(source: SourceDoc) {
  try {
    localStorage.setItem(INPROGRESS_KEY, JSON.stringify({ source, startedAt: Date.now() }))
  } catch {
    /* 存储已满时忽略 */
  }
}
function clearInprogress() {
  try {
    localStorage.removeItem(INPROGRESS_KEY)
  } catch {
    /* ignore */
  }
}

let controller: AbortController | null = null

export interface AppState {
  stage: Stage
  source: SourceDoc | null
  gate: GateResult | null
  runs: Record<AgentId, AgentRun>
  pack: StudyPack | null
  tab: ViewTab
  drawer: DrawerState
  mastery: MasteryMap
  error: string | null
  busyNote: string | null
  quiz: QuizState
  hasStored: boolean
  /** 上次生成被中断时留下的讲义，可继续生成（已完成的环节走缓存） */
  resumeDoc: SourceDoc | null
  /** 扫描件 OCR（实验性） */
  ocrRunning: boolean
  ocrNote: string | null
  ocrError: string | null

  ingestFile: (file: File) => Promise<void>
  ingestSample: () => Promise<void>
  ingestUrl: (url: string) => Promise<void>
  retry: () => Promise<void>
  restoreStored: () => void
  resumeInterrupted: () => Promise<void>
  importPackFile: (file: File) => Promise<void>
  ocrScanned: () => Promise<void>
  reset: () => void
  setTab: (tab: ViewTab) => void
  openDrawer: (d: DrawerState) => void
  closeDrawer: () => void
  setMastery: (pointId: string, m: Mastery | null) => void
  startQuiz: () => void
  quizSet: (qid: string, value: number[] | string) => void
  quizCheck: (qid: string) => void
  quizNext: () => void
  quizFinish: () => void
  quizRestart: () => void
  quizRegenerate: () => Promise<void>
  quizJump: (index: number) => void
}

export const useApp = create<AppState>((set, get) => {
  const applyEvent = (e: PipelineEvent) => {
    const st = get()
    const now = Date.now()
    const patchRun = (id: AgentId, fn: (r: AgentRun) => AgentRun) =>
      set({ runs: { ...get().runs, [id]: fn(get().runs[id]) } })

    switch (e.type) {
      case 'start':
        patchRun(e.agent, (r) => ({ ...r, status: 'running', startedAt: now, steps: [], summary: undefined, error: undefined, progress: undefined }))
        break
      case 'step':
        patchRun(e.agent, (r) => ({
          ...r,
          steps: [...r.steps, e.text],
          summary: e.summary ?? e.text,
          progress: e.progress,
        }))
        break
      case 'done':
        patchRun(e.agent, (r) => ({
          ...r,
          status: 'done',
          endedAt: now,
          summary: e.summary,
          meta: e.meta ? { ...(r.meta || {}), ...e.meta } : r.meta,
          progress: undefined,
        }))
        break
      case 'error':
        patchRun(e.agent, (r) => ({ ...r, status: 'error', endedAt: now, error: e.message }))
        break
      case 'rejected':
        patchRun(e.agent, (r) => ({ ...r, status: 'rejected', endedAt: now, summary: e.summary }))
        clearInprogress()
        set({ stage: 'unsupported', resumeDoc: null })
        break
      case 'gate':
        set({ gate: e.gate })
        break
      case 'pack': {
        const masteries = loadMastery(e.pack.fingerprint)
        clearInprogress()
        set({
          pack: e.pack,
          stage: 'done',
          mastery: masteries,
          tab: 'map',
          quiz: { ...emptyQuiz(), questions: e.pack.quiz, phase: e.pack.quiz.length ? 'running' : 'idle' },
          hasStored: true,
          resumeDoc: null,
        })
        try {
          if (st.source) localStorage.setItem(LAST_KEY, JSON.stringify({ pack: e.pack, source: st.source, runs: get().runs }))
          localStorage.setItem(masteryKey(e.pack.fingerprint), JSON.stringify(masteries))
        } catch {
          /* 存储已满时忽略 */
        }
        break
      }
    }
  }

  const beginRun = async (doc: SourceDoc) => {
    controller?.abort()
    controller = new AbortController()
    if (doc.kind === 'url') clearSessionPdf()
    saveInprogress(doc)
    set({
      stage: 'running',
      source: doc,
      gate: null,
      pack: null,
      error: null,
      busyNote: null,
      runs: idleRuns(),
      drawer: null,
      mastery: {},
      quiz: emptyQuiz(),
      ocrRunning: false,
      ocrNote: null,
      ocrError: null,
    })
    try {
      await runPipeline(doc, applyEvent, controller.signal)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'aborted') return
      const msg = (e as Error)?.message || '运行失败，请重试。'
      const runs = get().runs
      const running = AGENT_ORDER.find((id) => runs[id].status === 'running') || (runs.gate.status === 'idle' ? 'gate' : null)
      if (running) {
        set({ runs: { ...runs, [running]: { ...runs[running], status: 'error', endedAt: Date.now(), error: msg } } })
      }
      // 保留中断现场：回到首页后可“继续上次未完成的讲义”，已完成环节命中缓存
      set({ stage: 'error', error: msg, resumeDoc: doc })
    }
  }

  const initialStored = typeof window !== 'undefined' ? readStored() : null
  const initialResume = typeof window !== 'undefined' ? readInprogress() : null

  return {
    stage: 'idle',
    source: null,
    gate: null,
    runs: idleRuns(),
    pack: null,
    tab: 'map',
    drawer: null,
    mastery: {},
    error: null,
    busyNote: null,
    quiz: emptyQuiz(),
    hasStored: Boolean(initialStored),
    resumeDoc: initialResume?.source ?? null,
    ocrRunning: false,
    ocrNote: null,
    ocrError: null,

    ingestFile: async (file) => {
      set({ stage: 'reading', busyNote: `正在解析《${file.name}》…`, error: null })
      try {
        const doc = await loadPdfFromFile(file)
        await beginRun(doc)
      } catch (e) {
        set({ stage: 'error', busyNote: null, error: (e as Error)?.message || 'PDF 读取失败。' })
      }
    },

    ingestSample: async () => {
      const idx = readSampleIndex()
      const sample = sampleAt(idx)
      set({ stage: 'reading', busyNote: `正在加载示例讲义《${sample.label}》…`, error: null })
      try {
        const doc = await loadSamplePdf(sampleHandoutUrl(sample.file), sample.fileName)
        writeSampleIndex(nextSampleIndex(idx))
        await beginRun(doc)
      } catch (e) {
        set({ stage: 'error', busyNote: null, error: (e as Error)?.message || '示例讲义加载失败。' })
      }
    },

    ingestUrl: async (rawUrl) => {
      const url = rawUrl.trim()
      if (!/^https?:\/\/\S+$/i.test(url)) {
        set({ stage: 'error', error: '请输入以 http:// 或 https:// 开头的 PDF 链接。' })
        return
      }
      set({ stage: 'reading', busyNote: '正在下载并解析链接中的 PDF…', error: null })
      try {
        const parsed = await api.parsePdfUrl(url)
        const r = parsed.result
        let name = '链接导入.pdf'
        try {
          const u = new URL(url)
          const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '')
          if (last) name = last.toLowerCase().endsWith('.pdf') ? last : `${last}.pdf`
        } catch {
          /* ignore */
        }
        const doc: SourceDoc = { kind: 'url', fileName: name, pageCount: r.pageCount, pages: r.pages, totalChars: r.totalChars }
        await beginRun(doc)
      } catch (e) {
        set({ stage: 'error', busyNote: null, error: (e as Error)?.message || '链接导入失败。' })
      }
    },

    retry: async () => {
      const src = get().source
      if (src) await beginRun(src)
    },

    restoreStored: () => {
      const s = readStored()
      if (!s) {
        set({ hasStored: false })
        return
      }
      clearSessionPdf()
      set({
        stage: 'done',
        source: s.source,
        pack: s.pack,
        gate: s.pack.gate,
        runs: s.runs,
        mastery: loadMastery(s.pack.fingerprint),
        quiz: { ...emptyQuiz(), questions: s.pack.quiz, phase: s.pack.quiz.length ? 'running' : 'idle' },
        tab: 'map',
        error: null,
        hasStored: true,
        ocrRunning: false,
        ocrNote: null,
        ocrError: null,
      })
    },

    resumeInterrupted: async () => {
      const doc = get().resumeDoc
      if (!doc) return
      clearSessionPdf()
      await beginRun(doc)
    },

    importPackFile: async (file) => {
      let text = ''
      try {
        text = await file.text()
      } catch {
        throw new Error('读取文件失败，请重试。')
      }
      const data = parsePackFile(text)
      const pack = data.pack
      const src: SourceDoc =
        data.source && Array.isArray(data.source.pages) && data.source.pages.length
          ? data.source
          : {
              kind: pack.doc.sourceKind || 'upload',
              fileName: pack.doc.fileName || `${pack.doc.title}.pdf`,
              pageCount: pack.doc.pageCount || 0,
              pages: [],
              totalChars: pack.doc.totalChars || 0,
            }
      controller?.abort()
      controller = null
      clearSessionPdf()
      clearInprogress()
      const mastery: MasteryMap = data.mastery && typeof data.mastery === 'object' ? data.mastery : loadMastery(pack.fingerprint)
      saveMastery(pack.fingerprint, mastery)
      try {
        localStorage.setItem(LAST_KEY, JSON.stringify({ pack, source: src, runs: idleRuns() }))
      } catch {
        /* ignore */
      }
      set({
        stage: 'done',
        source: src,
        gate: pack.gate,
        runs: idleRuns(),
        pack,
        mastery,
        quiz: { ...emptyQuiz(), questions: pack.quiz, phase: pack.quiz.length ? 'running' : 'idle' },
        tab: 'map',
        error: null,
        busyNote: null,
        drawer: null,
        hasStored: true,
        resumeDoc: null,
        ocrRunning: false,
        ocrNote: null,
        ocrError: null,
      })
    },

    ocrScanned: async () => {
      const src = get().source
      if (!src || get().ocrRunning) return
      if (!hasRenderablePdf()) {
        set({ ocrError: '链接导入的扫描件没有原始文件，请直接上传 PDF 文件后再试 OCR。' })
        return
      }
      set({ ocrRunning: true, ocrNote: '正在准备 OCR 识别引擎（首次需联网下载约 4 MB 语言模型）…', ocrError: null })
      try {
        const pages = await ocrCurrentPdf((_done, _total, label) => set({ ocrNote: label }))
        const totalChars = pages.reduce((n, p) => n + p.text.replace(/\s/g, '').length, 0)
        if (totalChars < 60) {
          throw new Error('OCR 没有识别出足够的文字：可能是页面太模糊，或讲义超过 30 页上限。可以换更清晰的扫描件，或先用 WPS / Adobe 等工具转成文字版 PDF。')
        }
        const doc: SourceDoc = { kind: src.kind, fileName: src.fileName, pageCount: pages.length, pages, totalChars }
        set({ ocrRunning: false, ocrNote: null })
        await beginRun(doc)
      } catch (e) {
        set({ ocrRunning: false, ocrNote: null, ocrError: (e as Error)?.message || 'OCR 识别失败，请稍后重试。' })
      }
    },

    reset: () => {
      controller?.abort()
      controller = null
      clearInprogress()
      set({
        stage: 'idle',
        source: null,
        gate: null,
        runs: idleRuns(),
        pack: null,
        drawer: null,
        mastery: {},
        error: null,
        busyNote: null,
        quiz: emptyQuiz(),
        tab: 'map',
        resumeDoc: null,
        ocrRunning: false,
        ocrNote: null,
        ocrError: null,
      })
    },

    setTab: (tab) => set({ tab }),
    openDrawer: (drawer) => set({ drawer }),
    closeDrawer: () => set({ drawer: null }),

    setMastery: (pointId, m) => {
      const { pack, mastery } = get()
      if (!pack) return
      const next = { ...mastery }
      if (m === null) delete next[pointId]
      else next[pointId] = m
      saveMastery(pack.fingerprint, next)
      set({ mastery: next })
    },

    startQuiz: () => {
      const { pack, quiz } = get()
      if (!pack?.quiz.length) return
      set({ quiz: { ...quiz, questions: pack.quiz, phase: 'running', index: 0, answers: {}, error: null } })
    },

    quizSet: (qid, value) => {
      const quiz = get().quiz
      if (quiz.answers[qid]?.checked) return
      set({ quiz: { ...quiz, answers: { ...quiz.answers, [qid]: { value, checked: false, correct: false } } } })
    },

    quizCheck: (qid) => {
      const { quiz, pack, mastery } = get()
      const q = quiz.questions.find((x) => x.id === qid)
      const a = quiz.answers[qid]
      if (!q || !a || a.checked) return
      if (q.type === 'fill' && !String(a.value).trim()) return
      if (q.type !== 'fill' && (a.value as number[]).length === 0) return
      const correct = isAnswerCorrect(q, a.value)
      const answers = { ...quiz.answers, [qid]: { ...a, checked: true, correct } }
      set({ quiz: { ...quiz, answers } })
      if (pack) {
        const next: MasteryMap = { ...mastery }
        if (next[q.pointId] === undefined) {
          next[q.pointId] = correct ? 'known' : 'unknown'
          saveMastery(pack.fingerprint, next)
          set({ mastery: next })
        }
      }
    },

    quizNext: () => {
      const quiz = get().quiz
      if (quiz.index >= quiz.questions.length - 1) {
        set({ quiz: { ...quiz, phase: 'done' } })
      } else {
        set({ quiz: { ...quiz, index: quiz.index + 1 } })
      }
    },

    quizFinish: () => set({ quiz: { ...get().quiz, phase: 'done' } }),

    quizRestart: () => {
      const quiz = get().quiz
      set({ quiz: { ...quiz, index: 0, answers: {}, phase: 'running', error: null } })
    },

    quizRegenerate: async () => {
      const { pack, quiz } = get()
      if (!pack || quiz.regenerating) return
      set({ quiz: { ...quiz, regenerating: true, error: null } })
      try {
        const questions = await regenerateQuiz(pack)
        if (!questions.length) throw new Error('没有生成出合法题目，请稍后再试。')
        const newPack = { ...get().pack!, quiz: questions }
        set({
          pack: newPack,
          quiz: { questions, index: 0, answers: {}, phase: 'running', regenerating: false, error: null },
        })
        try {
          const s = readStored()
          if (s) localStorage.setItem(LAST_KEY, JSON.stringify({ ...s, pack: newPack }))
        } catch {
          /* ignore */
        }
      } catch (e) {
        set({ quiz: { ...get().quiz, regenerating: false, error: (e as Error)?.message || '重新出题失败。' } })
      }
    },

    quizJump: (index) => {
      const quiz = get().quiz
      if (index < 0 || index >= quiz.questions.length) return
      set({ quiz: { ...quiz, index } })
    },
  }
})
