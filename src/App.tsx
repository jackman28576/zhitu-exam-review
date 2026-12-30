import { useApp } from './lib/store'
import Drawer from './components/Drawer'
import Landing from './components/Landing'
import ResultView from './components/ResultView'
import RunningView from './components/RunningView'
import UnsupportedView from './components/UnsupportedView'
import { IconRefresh, IconUpload, LogoMark } from './components/Icons'

function ReadingView({ note }: { note: string | null }) {
  return (
    <div className="state-view">
      <header className="site-head">
        <div className="container site-head-inner">
          <div className="brand">
            <LogoMark size={30} />
            <span className="brand-name">知图</span>
            <span className="brand-sub">考前复习助手</span>
          </div>
        </div>
      </header>
      <main className="container state-main">
        <div className="state-pulse" aria-hidden="true">
          <LogoMark size={54} />
        </div>
        <p className="state-title">正在读取 PDF</p>
        <p className="state-sub">{note || '正在逐页提取文字…'}</p>
      </main>
    </div>
  )
}

function ErrorView() {
  const error = useApp((s) => s.error)
  const source = useApp((s) => s.source)
  const reset = useApp((s) => s.reset)
  const retry = useApp((s) => s.retry)
  return (
    <div className="state-view">
      <header className="site-head">
        <div className="container site-head-inner">
          <button type="button" className="brand brand-btn" onClick={reset}>
            <LogoMark size={30} />
            <span className="brand-name">知图</span>
            <span className="brand-sub">考前复习助手</span>
          </button>
        </div>
      </header>
      <main className="container state-main">
        <div className="state-card panel">
          <p className="state-card-kicker">出了点问题</p>
          <h1 className="state-card-title">{error || '处理失败了，请稍后重试。'}</h1>
          <div className="state-actions">
            {source && (
              <button type="button" className="btn btn-primary" onClick={() => void retry()}>
                <IconRefresh size={17} />
                重试一次
              </button>
            )}
            <button type="button" className={source ? 'btn btn-ghost' : 'btn btn-primary'} onClick={reset}>
              <IconUpload size={17} />
              重新上传讲义
            </button>
          </div>
        </div>
      </main>
    </div>
  )
}

export default function App() {
  const stage = useApp((s) => s.stage)
  const busyNote = useApp((s) => s.busyNote)

  return (
    <div className="app">
      {stage === 'idle' && <Landing />}
      {stage === 'reading' && <ReadingView note={busyNote} />}
      {stage === 'running' && <RunningView />}
      {stage === 'unsupported' && <UnsupportedView />}
      {stage === 'done' && <ResultView />}
      {stage === 'error' && <ErrorView />}
      <Drawer />
    </div>
  )
}
