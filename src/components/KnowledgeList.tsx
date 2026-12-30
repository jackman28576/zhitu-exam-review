import { useState } from 'react'
import { useApp } from '../lib/store'
import type { PointFull } from '../lib/types'
import { MASTERY_LABEL, importanceClass, pad2 } from '../lib/ui'
import { IconArrowRight } from './Icons'

type Filter = 'all' | 'core' | 'todo' | 'ok'

const MASTERY_OPTIONS: { value: 'known' | 'fuzzy' | 'unknown'; label: string }[] = [
  { value: 'known', label: MASTERY_LABEL.known },
  { value: 'fuzzy', label: MASTERY_LABEL.fuzzy },
  { value: 'unknown', label: MASTERY_LABEL.unknown },
]

function PointItem({ p, idx, colorIndex, showBranch }: { p: PointFull; idx: number; colorIndex: number; showBranch?: string }) {
  const mastery = useApp((s) => s.mastery[p.id])
  const setMastery = useApp((s) => s.setMastery)
  const openDrawer = useApp((s) => s.openDrawer)
  const m = mastery

  return (
    <article className={`kp is-${m || 'none'}`} id={`kp-${p.id}`} style={{ ['--gc' as string]: `var(--b${colorIndex})`, ['--gcs' as string]: `var(--b${colorIndex}-soft)` }}>
      <div className="kp-rail" aria-hidden="true">
        <span className="kp-idx num">{pad2(idx + 1)}</span>
        <span className="kp-line" />
      </div>
      <div className="kp-body">
        <header className="kp-head">
          <div className="kp-title-wrap">
            <h3 className="kp-title">{p.title}</h3>
            <span className={importanceClass(p.importance)}>{p.importance}</span>
            {p.keywords.length > 0 && <span className="kp-keywords">{p.keywords.join(' · ')}</span>}
          </div>
          <div className="kp-tools">
            <button
              type="button"
              className="page-chip"
              onClick={() => openDrawer({ kind: 'page', page: p.page, quote: p.quote })}
              title={`翻回原文第 ${p.page} 页`}
            >
              P.{p.page}
            </button>
            <div className="mastery" role="group" aria-label={`「${p.title}」掌握程度`}>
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
        </header>

        {showBranch && <div className="kp-branch">{showBranch}</div>}

        <p className="kp-gist">{p.gist}</p>
        <p className="kp-explain">{p.explain}</p>

        {p.examTip && (
          <div className="kp-tip">
            <span className="kp-tip-label">考点</span>
            <span>{p.examTip}</span>
          </div>
        )}
        {p.example && (
          <div className="kp-example">
            <span className="kp-tip-label">例</span>
            <span>{p.example}</span>
          </div>
        )}
        {p.quote && (
          <div className="kp-quote">
            <span className="kp-quote-text">“{p.quote}”</span>
            <button type="button" className="kp-quote-link" onClick={() => openDrawer({ kind: 'page', page: p.page, quote: p.quote })}>
              翻回原文 P.{p.page}
              <IconArrowRight size={13} />
            </button>
          </div>
        )}
      </div>
    </article>
  )
}

export default function KnowledgeList() {
  const pack = useApp((s) => s.pack)
  const mastery = useApp((s) => s.mastery)
  const [filter, setFilter] = useState<Filter>('all')
  if (!pack) return null

  const byId = new Map(pack.points.map((p) => [p.id, p]))
  const idxById = new Map(pack.points.map((p, i) => [p.id, i]))
  const match = (p: PointFull) =>
    filter === 'all' ? true : filter === 'core' ? p.importance === '核心' : filter === 'ok' ? mastery[p.id] === 'known' : mastery[p.id] !== 'known'

  const counts = {
    all: pack.points.length,
    core: pack.points.filter((p) => p.importance === '核心').length,
    todo: pack.points.filter((p) => mastery[p.id] !== 'known').length,
    ok: pack.points.filter((p) => mastery[p.id] === 'known').length,
  }
  const chips: { id: Filter; label: string; n: number }[] = [
    { id: 'all', label: '全部', n: counts.all },
    { id: 'core', label: '核心考点', n: counts.core },
    { id: 'todo', label: '还没掌握', n: counts.todo },
    { id: 'ok', label: '已掌握', n: counts.ok },
  ]

  const sections = pack.map.root.children
    .map((g) => {
      const branches = g.children
        .map((b) => ({
          node: b,
          points: b.children
            .map((leaf) => (leaf.pointId ? byId.get(leaf.pointId) : undefined))
            .filter((p): p is PointFull => Boolean(p))
            .filter(match),
        }))
        .filter((b) => b.points.length > 0)
      return { node: g, branches, count: branches.reduce((n, b) => n + b.points.length, 0) }
    })
    .filter((s) => s.count > 0)

  return (
    <div className="kl">
      <div className="kl-bar">
        <div className="kl-chips" role="group" aria-label="筛选知识点">
          {chips.map((c) => (
            <button key={c.id} type="button" className={`chip${filter === c.id ? ' is-on' : ''}`} aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
              {c.label}
              <span className="chip-n num">{c.n}</span>
            </button>
          ))}
        </div>
        <span className="kl-order">按思维导图的顺序排列</span>
      </div>

      {sections.length === 0 && (
        <div className="kl-empty">
          <p>{filter === 'ok' ? '还没有标记为“已掌握”的知识点。读完一条觉得稳了，就点一下“已掌握”。' : '这个筛选下暂时没有知识点。'}</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilter('all')}>
            查看全部知识点
          </button>
        </div>
      )}

      {sections.map((s) => {
        const ci = s.node.colorIndex ?? 0
        return (
          <section key={s.node.id} className="kg" style={{ ['--gc' as string]: `var(--b${ci})`, ['--gcs' as string]: `var(--b${ci}-soft)` }}>
            <div className="kg-head">
              <span className="kg-swatch" aria-hidden="true" />
              <h2 className="kg-title">{s.node.label}</h2>
              <span className="kg-count num">{s.count} 个知识点</span>
            </div>
            {s.branches.map((b) => (
              <div key={b.node.id} className="kb">
                {s.branches.length > 1 && (
                  <div className="kb-head">
                    <span className="kb-dash" aria-hidden="true" />
                    <span className="kb-title">{b.node.label}</span>
                    <span className="kb-count num">{b.points.length}</span>
                  </div>
                )}
                {b.points.map((p) => (
                  <PointItem key={p.id} p={p} idx={idxById.get(p.id) ?? 0} colorIndex={ci} showBranch={undefined} />
                ))}
              </div>
            ))}
          </section>
        )
      })}
    </div>
  )
}
