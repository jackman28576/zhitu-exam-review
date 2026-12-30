import type { ReactNode } from 'react'
import { useApp } from '../lib/store'
import { IconRefresh, LogoMark } from './Icons'

export default function TopBar({ title, meta }: { title?: string; meta?: ReactNode }) {
  const reset = useApp((s) => s.reset)
  return (
    <header className="ws-head">
      <div className="container ws-head-inner">
        <div className="ws-head-left">
          <button type="button" className="brand brand-btn" onClick={reset} title="回到首页">
            <LogoMark size={26} />
            <span className="brand-name">知图</span>
          </button>
          {title && (
            <>
              <span className="ws-sep" aria-hidden="true">
                /
              </span>
              <div className="ws-doc">
                <span className="ws-doc-title">{title}</span>
                {meta}
              </div>
            </>
          )}
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>
          <IconRefresh size={15} />
          <span>换一份讲义</span>
        </button>
      </div>
    </header>
  )
}
