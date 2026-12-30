import { useApp } from '../lib/store'
import { AGENT_INFO, AGENT_ORDER } from '../lib/agentInfo'
import type { AgentId } from '../lib/types'
import AgentStrip from './AgentStrip'
import TopBar from './TopBar'
import { AgentGlyph, IconCheck, IconX } from './Icons'

const HEADLINES: Record<AgentId, string> = {
  gate: '先确认，这是不是一份课程讲义',
  outline: '正在摸清讲义的章节结构',
  extract: '逐节通读，提炼知识点',
  map: '把知识点组织成一张导图',
  explain: '为每个知识点撰写讲解',
  quiz: '围绕知识点出一套自测题',
  review: '交付前，最后核验一遍',
}

export default function RunningView() {
  const runs = useApp((s) => s.runs)
  const source = useApp((s) => s.source)
  const active = AGENT_ORDER.find((id) => runs[id].status === 'running')
  const finished = AGENT_ORDER.filter((id) => ['done', 'rejected', 'error'].includes(runs[id].status)).length

  return (
    <div className="workspace">
      <TopBar
        title={source?.fileName}
        meta={
          <span className="ws-doc-meta">
            {source?.pageCount} 页 · {source?.totalChars.toLocaleString()} 字
          </span>
        }
      />
      <main className="container ws-main">
        <section className="ws-intro">
          <div className="ws-intro-text">
            <p className="ws-eyebrow">
              <span className="live-dot" aria-hidden="true" />
              智能体协作中 · 已完成 {finished}/7
            </p>
            <h1 className="ws-title">{active ? HEADLINES[active] : '智能体协作中…'}</h1>
            <p className="ws-sub" aria-live="polite">
              {active ? runs[active].summary || AGENT_INFO[active].blurb : '正在准备…'}
            </p>
          </div>
          <div className="ws-count" aria-hidden="true">
            <span className="ws-count-num num">{finished}</span>
            <span className="ws-count-total num">/ 7</span>
          </div>
        </section>

        <AgentStrip />

        <section className="board" aria-label="智能体工作看板">
          {AGENT_ORDER.map((id, i) => {
            const info = AGENT_INFO[id]
            const run = runs[id]
            const dur = run.startedAt && run.endedAt ? ((run.endedAt - run.startedAt) / 1000).toFixed(1) : null
            return (
              <div key={id} className={`board-row is-${run.status}`}>
                <span className="br-index num">{String(i + 1).padStart(2, '0')}</span>
                <span className="br-glyph">
                  <AgentGlyph id={id} size={19} />
                </span>
                <div className="br-main">
                  <div className="br-head">
                    <span className="br-name">{info.name}</span>
                    <span className="br-role">{info.role}</span>
                  </div>
                  <div className="br-line">
                    {run.status === 'idle' ? '等待上游智能体' : run.status === 'running' ? run.summary || info.blurb : run.summary || info.blurb}
                  </div>
                  {run.status === 'running' && run.steps.length > 0 && (
                    <ul className="br-steps">
                      {run.steps.slice(-3).map((s, k) => (
                        <li key={k}>{s}</li>
                      ))}
                    </ul>
                  )}
                  {run.status === 'error' && <div className="br-err">{run.error}</div>}
                </div>
                <div className="br-right">
                  {run.status === 'running' && (
                    <span className="br-state">
                      <i className="live-dot small" aria-hidden="true" />
                      <span className="num">
                        {run.progress ? `${run.progress[0]} / ${run.progress[1]}` : '进行中'}
                      </span>
                    </span>
                  )}
                  {run.status === 'done' && (
                    <>
                      {dur && <span className="br-dur num">{dur}s</span>}
                      <span className="br-ok" aria-label="已完成">
                        <IconCheck size={15} />
                      </span>
                    </>
                  )}
                  {run.status === 'error' && (
                    <span className="br-bad" aria-label="出错">
                      <IconX size={14} />
                    </span>
                  )}
                  {run.status === 'rejected' && <span className="tag tag-warn">已拦截</span>}
                </div>
                {run.status === 'running' && run.progress && run.progress[1] > 0 && (
                  <span className="br-progress" aria-hidden="true">
                    <i style={{ width: `${(run.progress[0] / run.progress[1]) * 100}%` }} />
                  </span>
                )}
              </div>
            )
          })}
        </section>

        <p className="run-note">整个流程通常只需半分钟。点击任意智能体，可以查看它此刻在做什么。</p>
      </main>
    </div>
  )
}
