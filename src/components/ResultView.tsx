import { useApp } from '../lib/store'
import { AGENT_ORDER } from '../lib/agentInfo'
import { buildPackHtml, buildPackJson, exportFileName } from '../lib/exportPack'
import type { ViewTab } from '../lib/types'
import AgentStrip from './AgentStrip'
import KnowledgeList from './KnowledgeList'
import MindMap from './MindMap'
import Quiz from './Quiz'
import TopBar from './TopBar'
import { IconChevronRight, IconShield } from './Icons'

function downloadText(name: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function MasteryMeter({ total, known, fuzzy, unknown, fresh }: { total: number; known: number; fuzzy: number; unknown: number; fresh: number }) {
  const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`
  return (
    <div className="meter">
      <div className="meter-top">
        <span className="meter-label">复习进度</span>
        <span className="meter-num">
          <b className="num">{known}</b>
          <span className="num"> / {total}</span> 已掌握
        </span>
      </div>
      <div className="meter-bar" role="img" aria-label={`已掌握 ${known}，模糊 ${fuzzy}，不会 ${unknown}，未标记 ${fresh}`}>
        {known > 0 && <i style={{ width: pct(known), background: 'var(--ok)' }} />}
        {fuzzy > 0 && <i style={{ width: pct(fuzzy), background: 'var(--warn)' }} />}
        {unknown > 0 && <i style={{ width: pct(unknown), background: 'var(--bad)' }} />}
      </div>
      <div className="meter-legend">
        <span>
          <i style={{ background: 'var(--ok)' }} />
          已掌握 <b className="num">{known}</b>
        </span>
        <span>
          <i style={{ background: 'var(--warn)' }} />
          模糊 <b className="num">{fuzzy}</b>
        </span>
        <span>
          <i style={{ background: 'var(--bad)' }} />
          不会 <b className="num">{unknown}</b>
        </span>
        <span>
          <i style={{ background: 'var(--line-2)' }} />
          未标记 <b className="num">{fresh}</b>
        </span>
      </div>
    </div>
  )
}

export default function ResultView() {
  const pack = useApp((s) => s.pack)
  const tab = useApp((s) => s.tab)
  const setTab = useApp((s) => s.setTab)
  const mastery = useApp((s) => s.mastery)
  const openDrawer = useApp((s) => s.openDrawer)
  const source = useApp((s) => s.source)
  const runs = useApp((s) => s.runs)
  if (!pack) return null

  const total = pack.points.length
  let known = 0
  let fuzzy = 0
  let unknown = 0
  for (const p of pack.points) {
    const m = mastery[p.id]
    if (m === 'known') known++
    else if (m === 'fuzzy') fuzzy++
    else if (m === 'unknown') unknown++
  }
  const fresh = total - known - fuzzy - unknown
  const stats = pack.review.stats
  const cachedCount = AGENT_ORDER.filter((id) => runs[id]?.meta?.cached).length

  const exportHtml = () => {
    downloadText(exportFileName(pack, 'html'), buildPackHtml(pack, source, mastery), 'text/html;charset=utf-8')
  }
  const exportJson = () => {
    downloadText(exportFileName(pack, 'json'), buildPackJson(pack, source, mastery), 'application/json;charset=utf-8')
  }

  const tabs: { id: ViewTab; label: string; hint: string }[] = [
    { id: 'map', label: '思维导图', hint: `${total} 个知识点` },
    { id: 'list', label: '知识点清单', hint: `已掌握 ${known}/${total}` },
    { id: 'quiz', label: '自测题', hint: pack.quiz.length ? `${pack.quiz.length} 道` : '待生成' },
  ]

  return (
    <div className="workspace">
      <TopBar
        title={pack.doc.title}
        meta={
          <>
            <span className="tag">{pack.doc.subject}</span>
            <span className="ws-doc-meta hide-sm">
              {pack.doc.pageCount} 页 · {total} 个知识点 · {pack.quiz.length} 道题
            </span>
          </>
        }
      />
      <main className="container ws-main">
        <section className="result-head">
          <div className="rh-left">
            <p className="rh-eyebrow">由《{pack.doc.fileName}》生成</p>
            <h1 className="rh-title">{pack.doc.title}</h1>
            <div className="rh-meta">
              <span className="rh-verified">
                <IconShield size={16} />
                审校已核验 {stats.pagesVerified}/{stats.pointsChecked} 条页码
              </span>
              <button type="button" className="rh-link" onClick={() => openDrawer({ kind: 'review' })}>
                查看审校报告
                <IconChevronRight size={13} />
              </button>
              <button type="button" className="rh-link" onClick={exportHtml} title="导出可离线打开、可直接打印或另存为 PDF 的复习包网页文件（也能重新导入知图）">
                导出复习包
              </button>
              <button type="button" className="rh-link" onClick={exportJson} title="导出 JSON 数据备份（含原文页面，可重新导入）">
                备份数据
              </button>
              {cachedCount > 0 && <span className="rh-cached">本次复用缓存 {cachedCount} 处</span>}
            </div>
          </div>
          <div className="rh-right">
            <MasteryMeter total={total} known={known} fuzzy={fuzzy} unknown={unknown} fresh={fresh} />
          </div>
        </section>

        <AgentStrip compact />

        <nav className="tabs" role="tablist" aria-label="复习包内容">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`tab${tab === t.id ? ' is-active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <span className="tab-label">{t.label}</span>
              <span className="tab-hint num">{t.hint}</span>
            </button>
          ))}
        </nav>

        <section className="tab-body" role="tabpanel">
          {tab === 'map' && <MindMap />}
          {tab === 'list' && <KnowledgeList />}
          {tab === 'quiz' && <Quiz />}
        </section>
      </main>
    </div>
  )
}
