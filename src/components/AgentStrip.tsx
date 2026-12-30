import { useApp } from '../lib/store'
import { AGENT_INFO, AGENT_ORDER } from '../lib/agentInfo'
import type { AgentStatus } from '../lib/types'
import { AgentGlyph, IconCheck, IconX } from './Icons'

export const STATUS_TEXT: Record<AgentStatus, string> = {
  idle: '等待中',
  running: '进行中',
  done: '已完成',
  error: '出错',
  rejected: '已拦截',
}

export default function AgentStrip({ compact = false }: { compact?: boolean }) {
  const runs = useApp((s) => s.runs)
  const openDrawer = useApp((s) => s.openDrawer)
  const drawer = useApp((s) => s.drawer)
  const openId = drawer?.kind === 'agent' ? drawer.agentId : null

  return (
    <ol className={`strip${compact ? ' strip-compact' : ''}`} aria-label="智能体流水线">
      {AGENT_ORDER.map((id) => {
        const info = AGENT_INFO[id]
        const run = runs[id]
        const state = run.status
        return (
          <li key={id} className={`strip-item is-${state}${openId === id ? ' is-open' : ''}`}>
            <button
              type="button"
              className="strip-btn"
              onClick={() => openDrawer({ kind: 'agent', agentId: id })}
              aria-label={`${info.name} · ${info.role}（${STATUS_TEXT[state]}）`}
              title={`${info.name} · ${info.role}`}
            >
              <span className="strip-dot">
                {state === 'done' ? <IconCheck size={15} /> : state === 'rejected' || state === 'error' ? <IconX size={14} /> : <AgentGlyph id={id} size={16} />}
              </span>
              <span className="strip-name">{info.name}</span>
              {!compact && <span className="strip-role">{info.role}</span>}
            </button>
          </li>
        )
      })}
    </ol>
  )
}
