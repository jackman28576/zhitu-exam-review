import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../lib/store'
import { AGENT_INFO } from '../lib/agentInfo'
import { hasRenderablePdf, renderPdfPage } from '../lib/pdf'
import type { Mastery, StudyPack } from '../lib/types'
import { MASTERY_LABEL, importanceClass } from '../lib/ui'
import { STATUS_TEXT } from './AgentStrip'
import { AgentGlyph, IconChevronLeft, IconChevronRight, IconEye, IconShield, IconX } from './Icons'

function findCrumb(pack: StudyPack, pointId: string): { group: string; branch: string; colorIndex: number } | null {
  for (const g of pack.map.root.children) {
    for (const b of g.children) {
      for (const leaf of b.children) {
        if (leaf.pointId === pointId) return { group: g.label, branch: b.label, colorIndex: g.colorIndex ?? 0 }
      }
    }
  }
  return null
}

/* ---------- 原文页 ---------- */

function highlight(text: string, quote?: string): ReactNode {
  if (!quote) return text
  let needle = quote.trim()
  if (!needle) return text
  let i = text.indexOf(needle)
  if (i < 0) {
    needle = needle.slice(0, Math.min(18, needle.length))
    i = needle.length >= 8 ? text.indexOf(needle) : -1
  }
  if (i < 0) return text
  return (
    <>
      {text.slice(0, i)}
      <mark className="pg-mark">{text.slice(i, i + needle.length)}</mark>
      {text.slice(i + needle.length)}
    </>
  )
}

function PageView({ page, quote }: { page: number; quote?: string }) {
  const source = useApp((s) => s.source)
  const openDrawer = useApp((s) => s.openDrawer)
  const total = source?.pageCount || 1
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [render, setRender] = useState(hasRenderablePdf())
  const [rendering, setRendering] = useState(false)

  useEffect(() => {
    if (!render) return
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    setRendering(true)
    const width = Math.max(280, Math.min(640, (boxRef.current?.clientWidth || 600) - 44))
    renderPdfPage(page, canvas, width)
      .then((ok) => {
        if (cancelled) return
        setRendering(false)
        if (!ok) setRender(false)
      })
      .catch(() => {
        if (cancelled) return
        setRendering(false)
        setRender(false)
      })
    return () => {
      cancelled = true
    }
  }, [page, render])

  useEffect(() => {
    setRender(hasRenderablePdf())
  }, [source])

  const pageText = source?.pages.find((p) => p.page === page)?.text || ''

  return (
    <>
      <header className="dw-head">
        <p className="dw-crumb">原文</p>
        <div className="pg-title-row">
          <h2 className="dw-title">第 {page} 页</h2>
          <span className="pg-total num">共 {total} 页</span>
          <div className="pg-nav">
            <button type="button" className="pg-nav-btn" disabled={page <= 1} onClick={() => openDrawer({ kind: 'page', page: page - 1 })} aria-label="上一页">
              <IconChevronLeft size={18} />
            </button>
            <button type="button" className="pg-nav-btn" disabled={page >= total} onClick={() => openDrawer({ kind: 'page', page: page + 1 })} aria-label="下一页">
              <IconChevronRight size={18} />
            </button>
          </div>
        </div>
      </header>

      <div className="dw-body thin-scroll">
        {quote && (
          <div className="pg-quote">
            <span className="pg-quote-label">原文依据</span>
            <span>“{quote}”</span>
          </div>
        )}
        <div className="pg-sheet" ref={boxRef}>
          {render ? (
            <>
              <canvas ref={canvasRef} className="pg-canvas" aria-label={`第 ${page} 页原文`} />
              {rendering && <div className="pg-loading">正在渲染原文页…</div>}
            </>
          ) : (
            <div className="pg-text">{pageText ? highlight(pageText, quote) : '这一页没有可显示的文字。'}</div>
          )}
        </div>
        {!render && <p className="pg-note">当前文档没有保留原始版面（链接导入或恢复的存档），这里显示的是提取出的原文文字。</p>}
      </div>
    </>
  )
}

/* ---------- 知识点 ---------- */

const MASTERY_OPTIONS: { value: Mastery; label: string }[] = [
  { value: 'known', label: MASTERY_LABEL.known },
  { value: 'fuzzy', label: MASTERY_LABEL.fuzzy },
  { value: 'unknown', label: MASTERY_LABEL.unknown },
]

function PointView({ pointId }: { pointId: string }) {
  const pack = useApp((s) => s.pack)
  const mastery = useApp((s) => s.mastery[pointId])
  const setMastery = useApp((s) => s.setMastery)
  const openDrawer = useApp((s) => s.openDrawer)
  if (!pack) return null
  const p = pack.points.find((x) => x.id === pointId)
  if (!p) return null
  const crumb = findCrumb(pack, pointId)
  const ci = crumb?.colorIndex ?? 0
  const m = mastery

  return (
    <>
      <header className="dw-head" style={{ ['--gc' as string]: `var(--b${ci})` }}>
        <p className="dw-crumb">
          <span className="pd-dot" aria-hidden="true" />
          {crumb ? `${crumb.group} · ${crumb.branch}` : '知识点'}
        </p>
        <h2 className="dw-title">{p.title}</h2>
        <div className="pd-tags">
          <span className={importanceClass(p.importance)}>{p.importance}</span>
          <button type="button" className="page-chip" onClick={() => openDrawer({ kind: 'page', page: p.page, quote: p.quote })}>
            P.{p.page}
          </button>
          {p.keywords.map((k) => (
            <span key={k} className="tag tag-know">
              {k}
            </span>
          ))}
        </div>
      </header>

      <div className="dw-body thin-scroll">
        <p className="pd-gist">{p.gist}</p>

        <section className="pd-block">
          <h3>讲解</h3>
          <p>{p.explain}</p>
        </section>

        {p.examTip && (
          <section className="pd-block pd-tip">
            <h3>考点提示</h3>
            <p>{p.examTip}</p>
          </section>
        )}

        {p.example && (
          <section className="pd-block">
            <h3>例子</h3>
            <p>{p.example}</p>
          </section>
        )}

        {p.quote && (
          <blockquote className="pd-quote">
            <span className="pd-quote-label">原文 P.{p.page}</span>
            “{p.quote}”
          </blockquote>
        )}

        <div className="pd-actions">
          <button type="button" className="btn btn-primary" onClick={() => openDrawer({ kind: 'page', page: p.page, quote: p.quote })}>
            <IconEye size={17} />
            翻回原文 P.{p.page}
          </button>
          <div className="mastery" role="group" aria-label="掌握程度">
            {MASTERY_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                className={`ms ms-${o.value}${m === o.value ? ' is-on' : ''}`}
                aria-pressed={m === o.value}
                onClick={() => setMastery(p.id, m === o.value ? null : o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}

/* ---------- 智能体工作记录 ---------- */

function AgentView({ agentId }: { agentId: keyof typeof AGENT_INFO }) {
  const run = useApp((s) => s.runs[agentId])
  const info = AGENT_INFO[agentId]
  const dur = run.startedAt && run.endedAt ? ((run.endedAt - run.startedAt) / 1000).toFixed(1) + ' s' : '—'
  const meta = run.meta
  const tokens = meta ? (meta.promptTokens || 0) + (meta.completionTokens || 0) : 0

  return (
    <>
      <header className="dw-head">
        <p className="dw-crumb">智能体工作记录</p>
        <div className="ad-head">
          <span className={`ad-glyph is-${run.status}`}>
            <AgentGlyph id={agentId} size={22} />
          </span>
          <div>
            <h2 className="dw-title">{info.name}</h2>
            <p className="ad-role">{info.role}</p>
          </div>
        </div>
      </header>

      <div className="dw-body thin-scroll">
        <p className="ad-blurb">{info.blurb}</p>

        <div className="ad-stats">
          <div>
            <span className="ad-stat-label">状态</span>
            <span className={`ad-stat-value is-${run.status}`}>{STATUS_TEXT[run.status]}</span>
          </div>
          <div>
            <span className="ad-stat-label">用时</span>
            <span className="ad-stat-value num">{dur}</span>
          </div>
          <div>
            <span className="ad-stat-label">模型调用</span>
            <span className="ad-stat-value num">{meta?.cached ? '0 次（复用缓存）' : `${meta?.calls ?? 0} 次`}</span>
          </div>
          <div>
            <span className="ad-stat-label">消耗 tokens</span>
            <span className="ad-stat-value num">{tokens.toLocaleString()}</span>
          </div>
        </div>

        {run.summary && (
          <section className="ad-section">
            <h3>结论</h3>
            <p className="ad-summary">{run.summary}</p>
          </section>
        )}
        {run.error && (
          <section className="ad-section">
            <h3>错误</h3>
            <p className="ad-error">{run.error}</p>
          </section>
        )}

        <section className="ad-section">
          <h3>工作记录</h3>
          {run.steps.length === 0 ? (
            <p className="ad-empty">{run.status === 'idle' ? '还没有轮到它上场。' : '暂无记录。'}</p>
          ) : (
            <ol className="ad-steps">
              {run.steps.map((s, i) => (
                <li key={i}>
                  <span className="ad-step-dot" aria-hidden="true" />
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        {meta?.model && (
          <p className="ad-model">
            模型：{meta.model}
            {meta.cached
              ? ' · 本次复用缓存，未重新调用模型'
              : meta.promptTokens
                ? ` · 输入 ${meta.promptTokens.toLocaleString()} tokens · 输出 ${(meta.completionTokens || 0).toLocaleString()} tokens`
                : ''}
          </p>
        )}
      </div>
    </>
  )
}

/* ---------- 审校报告 ---------- */

function ReviewView() {
  const pack = useApp((s) => s.pack)
  if (!pack) return null
  const r = pack.review
  const s = r.stats
  return (
    <>
      <header className="dw-head">
        <p className="dw-crumb">
          <IconShield size={14} /> 审校报告
        </p>
        <h2 className="dw-title">交付前的最后一遍核验</h2>
      </header>
      <div className="dw-body thin-scroll">
        <p className="rv-summary">{r.summary}</p>

        <div className="rv-stats">
          <div className="rv-stat">
            <b className="num">
              {s.pagesVerified}
              <small>/{s.pointsChecked}</small>
            </b>
            <span>页码得到原文佐证</span>
          </div>
          <div className="rv-stat">
            <b className="num">
              {s.questionsVerified}
              <small>/{s.questionsChecked}</small>
            </b>
            <span>题目通过复核</span>
          </div>
          <div className="rv-stat">
            <b className="num">{r.fixes.length}</b>
            <span>处自动修正</span>
          </div>
        </div>

        <section className="ad-section">
          <h3>修正记录</h3>
          {r.fixes.length === 0 ? (
            <p className="ad-empty">没有需要修正的地方。</p>
          ) : (
            <ul className="rv-list">
              {r.fixes.map((f, i) => (
                <li key={i}>
                  <span className="rv-kind">{f.kind === 'page' ? '页码' : f.kind === 'answer' ? '答案' : '移出'}</span>
                  <div>
                    <b>{f.targetLabel}</b>
                    <p>{f.note}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ad-section">
          <h3>提醒</h3>
          {r.issues.length === 0 ? (
            <p className="ad-empty">没有存疑的内容。</p>
          ) : (
            <ul className="rv-list">
              {r.issues.map((it, i) => (
                <li key={i}>
                  <span className={`rv-kind is-${it.severity}`}>{it.kind === 'quiz' ? '题目' : it.kind === 'content' ? '内容' : '说明'}</span>
                  <div>
                    <b>{it.targetLabel}</b>
                    <p>{it.note}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="rv-note">页码与引文由规则引擎逐条比对原文；答案、解析与讲解由审校智能体复核。修正与存疑项都会如实记录在这里。</p>
      </div>
    </>
  )
}

/* ---------- 抽屉外壳 ---------- */

export default function Drawer() {
  const drawer = useApp((s) => s.drawer)
  const close = useApp((s) => s.closeDrawer)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!drawer) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [drawer, close])

  if (!drawer) return null

  const label =
    drawer.kind === 'page' ? '原文页' : drawer.kind === 'point' ? '知识点讲解' : drawer.kind === 'agent' ? '智能体工作记录' : '审校报告'

  return (
    <div className="drawer-root">
      <div className="drawer-backdrop" onClick={close} aria-hidden="true" />
      <aside className={`drawer drawer-${drawer.kind}`} role="dialog" aria-modal="true" aria-label={label}>
        <button ref={closeRef} type="button" className="drawer-close" onClick={close} aria-label="关闭">
          <IconX size={18} />
        </button>
        {drawer.kind === 'page' && <PageView page={drawer.page} quote={drawer.quote} />}
        {drawer.kind === 'point' && <PointView pointId={drawer.pointId} />}
        {drawer.kind === 'agent' && <AgentView agentId={drawer.agentId} />}
        {drawer.kind === 'review' && <ReviewView />}
      </aside>
    </div>
  )
}
