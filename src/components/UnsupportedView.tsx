import { useApp } from '../lib/store'
import { hasRenderablePdf } from '../lib/pdf'
import AgentStrip from './AgentStrip'
import TopBar from './TopBar'
import { AgentGlyph, IconUpload } from './Icons'

export default function UnsupportedView() {
  const gate = useApp((s) => s.gate)
  const source = useApp((s) => s.source)
  const reset = useApp((s) => s.reset)
  const ingestSample = useApp((s) => s.ingestSample)
  const openDrawer = useApp((s) => s.openDrawer)
  const ocrRunning = useApp((s) => s.ocrRunning)
  const ocrNote = useApp((s) => s.ocrNote)
  const ocrError = useApp((s) => s.ocrError)
  const ocrScanned = useApp((s) => s.ocrScanned)
  if (!gate) return null
  const scanned = gate.docType.includes('无法识别') || /扫描件|图片版/.test(gate.reason)
  const canOcr = scanned && hasRenderablePdf()

  return (
    <div className="workspace">
      <TopBar title={source?.fileName} meta={<span className="ws-doc-meta">{source?.pageCount} 页</span>} />
      <main className="container ws-main">
        <section className="unsupported">
          <div className="uns-mark">
            <span className="uns-icon">
              <AgentGlyph id="gate" size={22} />
            </span>
            <span className="tag tag-warn">识卷 · 已拦截</span>
          </div>
          <h1 className="uns-title">暂不支持此功能</h1>
          <p className="uns-lead">
            《{source?.fileName}》看起来是一份<span className="uns-type">「{gate.docType}」</span>，不是课程讲义。
          </p>

          <div className="uns-reason panel">
            <div className="uns-reason-main">
              <span className="uns-reason-label">识卷的判断</span>
              <span className="uns-reason-text">{gate.reason}</span>
            </div>
            <div className="uns-reason-conf">
              <span className="uns-reason-label">置信度</span>
              <span className="num uns-conf-num">{Math.round(gate.confidence * 100)}%</span>
            </div>
          </div>

          {scanned && (
            <div className="ocr-box panel">
              <p className="ocr-title">这是扫描件或纯图片 PDF</p>
              <p className="ocr-text">
                页面里没有可复制的文字，识卷读不到内容。可以在这台设备上直接尝试 OCR 文字识别（实验性：首次需联网下载约 4 MB 语言模型，最多 30 页；公式、手写体和复杂版面识别有限）。也可以先用 WPS / Adobe 等工具把讲义转成文字版 PDF 再上传。
              </p>
              {canOcr ? (
                <button type="button" className="btn btn-primary" disabled={ocrRunning} onClick={() => void ocrScanned()}>
                  {ocrRunning ? ocrNote || '正在识别…' : '尝试 OCR 文字识别（实验性）'}
                </button>
              ) : (
                <p className="ocr-note">链接导入的扫描件没有原始文件，请改为直接上传 PDF 后再试 OCR。</p>
              )}
              {ocrRunning && ocrNote && canOcr && (
                <p className="ocr-note" aria-live="polite">
                  {ocrNote}
                </p>
              )}
              {ocrError && (
                <p className="url-err" role="alert">
                  {ocrError}
                </p>
              )}
            </div>
          )}

          <p className="uns-hint">
            请上传课程讲义、复习提纲或课件导出的 PDF。没有现成的讲义？可以先用示例讲义走一遍完整流程。
          </p>

          <div className="uns-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={reset}>
              <IconUpload size={18} />
              重新上传讲义
            </button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => void ingestSample()}>
              用示例讲义试试
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => openDrawer({ kind: 'agent', agentId: 'gate' })}>
              查看识卷的工作记录
            </button>
          </div>
        </section>

        <div className="uns-strip">
          <AgentStrip compact />
        </div>
      </main>
    </div>
  )
}
