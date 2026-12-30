import { useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { useApp } from '../lib/store'
import { AGENT_INFO, AGENT_ORDER } from '../lib/agentInfo'
import { SAMPLE_HANDOUTS, nextSampleIndex, readSampleIndex, sampleAt, writeSampleIndex } from '../lib/samples'
import { AgentGlyph, IconArrowRight, IconLink, IconUpload, LogoMark } from './Icons'

function isValidHttpUrl(s: string): boolean {
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

export default function Landing() {
  const ingestFile = useApp((s) => s.ingestFile)
  const ingestSample = useApp((s) => s.ingestSample)
  const ingestUrl = useApp((s) => s.ingestUrl)
  const restoreStored = useApp((s) => s.restoreStored)
  const hasStored = useApp((s) => s.hasStored)
  const resumeDoc = useApp((s) => s.resumeDoc)
  const resumeInterrupted = useApp((s) => s.resumeInterrupted)
  const importPackFile = useApp((s) => s.importPackFile)

  const inputRef = useRef<HTMLInputElement>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [url, setUrl] = useState('')
  const [urlErr, setUrlErr] = useState<string | null>(null)
  const [importErr, setImportErr] = useState<string | null>(null)
  const [sampleIdx, setSampleIdx] = useState<number>(() => readSampleIndex())
  const sample = sampleAt(sampleIdx)

  const cycleSample = () => {
    const next = nextSampleIndex(sampleIdx)
    writeSampleIndex(next)
    setSampleIdx(next)
  }

  const pickFile = () => inputRef.current?.click()

  const onImportFile = async (file: File) => {
    setImportErr(null)
    try {
      await importPackFile(file)
    } catch (e) {
      setImportErr((e as Error)?.message || '导入失败，请确认文件是知图导出的复习包。')
    }
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDrag(false)
    const file = e.dataTransfer.files?.[0]
    if (file) void ingestFile(file)
  }

  const onDropzoneKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      pickFile()
    }
  }

  const submitUrl = () => {
    const v = url.trim()
    if (!v) {
      setUrlErr('先粘贴一个 PDF 链接。')
      return
    }
    if (!isValidHttpUrl(v)) {
      setUrlErr('请输入以 http:// 或 https:// 开头的链接。')
      return
    }
    setUrlErr(null)
    void ingestUrl(v)
  }

  return (
    <div className="landing">
      <header className="site-head">
        <div className="container site-head-inner">
          <div className="brand">
            <LogoMark size={30} />
            <span className="brand-name">知图</span>
            <span className="brand-sub">考前复习助手</span>
          </div>
          <span className="head-note">释放 AI Agent 潜力 · 课程作业</span>
        </div>
      </header>

      <main>
        <section className="hero container">
          <div className="hero-copy">
            <p className="hero-kicker">上传一份 PDF 讲义</p>
            <h1 className="hero-title">
              把讲义拆成
              <br />
              <span className="hero-mark">一张知识地图</span>。
            </h1>
            <p className="hero-lead">
              七个智能体分工协作：先辨认它是不是讲义，再拆章、提炼、归图、开讲、出题，最后由审校逐条核对页码与答案。
            </p>

            <div className="upload-panel">
              <div
                className={`dropzone${drag ? ' is-drag' : ''}`}
                role="button"
                tabIndex={0}
                aria-label="上传 PDF 讲义"
                onClick={pickFile}
                onKeyDown={onDropzoneKey}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDrag(true)
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={onDrop}
              >
                <span className="dropzone-icon">
                  <IconUpload size={22} />
                </span>
                <span className="dropzone-text">
                  <span className="dropzone-title">把 PDF 讲义拖到这里，或点击选择文件</span>
                  <span className="dropzone-sub">支持文字版 PDF（扫描件可试 OCR）· 单份不超过 20 MB · 建议 60 页以内</span>
                </span>
                <span className="btn btn-primary dropzone-btn">选择 PDF 文件</span>
                <input
                  ref={inputRef}
                  className="sr-only"
                  type="file"
                  accept="application/pdf,.pdf"
                  tabIndex={-1}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void ingestFile(f)
                    e.target.value = ''
                  }}
                />
              </div>

              <div className="url-row">
                <label className="url-field">
                  <IconLink size={17} />
                  <input
                    type="url"
                    inputMode="url"
                    placeholder="或粘贴一个 PDF 链接，例如 https://…/lecture.pdf"
                    value={url}
                    aria-label="PDF 链接"
                    aria-invalid={Boolean(urlErr)}
                    onChange={(e) => {
                      setUrl(e.target.value)
                      if (urlErr) setUrlErr(null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') submitUrl()
                    }}
                  />
                </label>
                <button type="button" className="btn btn-ghost" onClick={submitUrl}>
                  导入链接
                </button>
              </div>
              {urlErr && (
                <p className="url-err" role="alert">
                  {urlErr}
                </p>
              )}

              <div className="upload-foot">
                <span>没有现成的讲义？</span>
                <button type="button" className="link-btn" onClick={() => void ingestSample()}>
                  用示例讲义试试 <IconArrowRight size={14} />
                </button>
                {resumeDoc && (
                  <>
                    <span className="foot-dot">·</span>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => void resumeInterrupted()}
                      title={`继续生成《${resumeDoc.fileName}》：已完成的环节直接复用缓存，只补跑没做完的部分`}
                    >
                      继续上次未完成的讲义
                    </button>
                  </>
                )}
                {hasStored && (
                  <>
                    <span className="foot-dot">·</span>
                    <button type="button" className="link-btn" onClick={restoreStored}>
                      恢复上次的复习包
                    </button>
                  </>
                )}
                <span className="foot-dot">·</span>
                <button type="button" className="link-btn" onClick={() => importRef.current?.click()} title="导入知图导出的复习包网页文件（.html）或数据备份（.json）">
                  导入复习包文件
                </button>
                <input
                  ref={importRef}
                  className="sr-only"
                  type="file"
                  accept=".html,.json,text/html,application/json"
                  tabIndex={-1}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void onImportFile(f)
                    e.target.value = ''
                  }}
                />
              </div>
              <div className="sample-row">
                <span className="sample-pos">
                  示例轮换 {sampleIdx + 1}/{SAMPLE_HANDOUTS.length}
                </span>
                <span className="sample-name">{sample.label}</span>
                <button type="button" className="link-btn" onClick={cycleSample}>
                  换一份
                </button>
              </div>
              {importErr && (
                <p className="url-err" role="alert">
                  {importErr}
                </p>
              )}
            </div>
          </div>

          <div className="hero-art" aria-hidden="true">
            <div className="specimen-paper">
              <div className="sp-head">数据结构与算法 · 第 4 章</div>
              <div className="sp-title">4.2 二叉树的性质</div>
              <p className="sp-line">
                性质 1　在二叉树的第 i 层上至多有 2<sup>i−1</sup> 个结点（i ≥ 1）。
              </p>
              <p className="sp-line">
                <span className="hil-strip">
                  性质 2　深度为 k 的二叉树至多有 2<sup>k</sup> − 1 个结点。
                </span>
              </p>
              <p className="sp-line">
                性质 3　对任何一棵二叉树，若叶子结点数为 n<sub>0</sub>，度为 2 的结点数为 n<sub>2</sub>，则 n
                <sub>0</sub> = n<sub>2</sub> + 1。
              </p>
              <p className="sp-line sp-faded">
                由性质 2 可知，满二叉树含有 2<sup>k</sup> − 1 个结点，因此它一定是完全二叉树……
              </p>
              <div className="sp-folio">— 4 —</div>
              <div className="sp-flag">必考</div>
              <div className="sp-tab">P.04</div>
            </div>

            <div className="specimen-map">
              <div className="sm-caption">
                <LogoMark size={15} />
                <span>思维导图 · 自动生成</span>
              </div>
              <svg viewBox="0 0 400 224" className="sm-svg" role="presentation">
                <path d="M104 116 C118 116 118 45 132 45" stroke="#1d3fbf" strokeWidth="2" fill="none" strokeLinecap="round" />
                <path d="M104 116 C118 116 118 177 132 177" stroke="#0c8578" strokeWidth="2" fill="none" strokeLinecap="round" />
                <path d="M256 45 C266 45 266 27 276 27" stroke="#1d3fbf" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity=".65" />
                <path d="M256 45 C266 45 266 63 276 63" stroke="#1d3fbf" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity=".65" />
                <path d="M216 177 C246 177 246 159 276 159" stroke="#0c8578" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity=".65" />
                <path d="M216 177 C246 177 246 195 276 195" stroke="#0c8578" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity=".65" />

                <rect x="0" y="96" width="104" height="40" rx="10" fill="#15181d" />
                <text x="52" y="121.5" textAnchor="middle" fill="#f1f2ee" fontSize="14" fontWeight="800">树与二叉树</text>

                <rect x="132" y="29" width="124" height="32" rx="8" fill="#1d3fbf" />
                <text x="194" y="50" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="750">二叉树的性质</text>

                <rect x="132" y="161" width="84" height="32" rx="8" fill="#0c8578" />
                <text x="174" y="182" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="750">遍历</text>

                <rect x="276" y="14" width="118" height="26" rx="7" fill="#fdfbe6" stroke="#1d3fbf" strokeWidth="1.5" />
                <text x="287" y="31.5" fill="#15181d" fontSize="12" fontWeight="650">性质 2</text>
                <text x="383" y="31.5" textAnchor="end" fill="#1d3fbf" fontSize="11" fontWeight="750">P.4</text>

                <rect x="276" y="50" width="118" height="26" rx="7" fill="#fcfcfa" stroke="#d8dbd3" />
                <text x="287" y="67.5" fill="#15181d" fontSize="12" fontWeight="600">n₀ = n₂ + 1</text>

                <rect x="276" y="146" width="118" height="26" rx="7" fill="#fcfcfa" stroke="#d8dbd3" />
                <text x="287" y="163.5" fill="#15181d" fontSize="12" fontWeight="600">先序遍历</text>

                <rect x="276" y="182" width="118" height="26" rx="7" fill="#fcfcfa" stroke="#d8dbd3" />
                <text x="287" y="199.5" fill="#15181d" fontSize="12" fontWeight="600">层序遍历</text>
              </svg>
            </div>

            <div className="specimen-stamp">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
              审校 · 页码已核验
            </div>
          </div>
        </section>

        <section className="roster-section container">
          <div className="roster-head">
            <h2>七个智能体，一条复习流水线</h2>
            <p>前一个智能体的输出，就是下一个智能体的输入。点开任意环节，都能看到它做了什么。</p>
          </div>
          <ol className="roster">
            {AGENT_ORDER.map((id, i) => {
              const a = AGENT_INFO[id]
              return (
                <li key={id} className="roster-item">
                  <div className="ri-top">
                    <span className="ri-index num">{String(i + 1).padStart(2, '0')}</span>
                    <AgentGlyph id={id} size={20} />
                  </div>
                  <div className="ri-name">{a.name}</div>
                  <div className="ri-role">{a.role}</div>
                  <p className="ri-blurb">{a.blurb}</p>
                </li>
              )
            })}
          </ol>
        </section>

        <section className="how container">
          <div className="how-item">
            <span className="how-num">1</span>
            <div>
              <h3>上传讲义，等一分钟</h3>
              <p>七个智能体依次接力，生成过程实时可见。不是讲义的文件会直接提示“暂不支持此功能”。</p>
            </div>
          </div>
          <div className="how-item">
            <span className="how-num">2</span>
            <div>
              <h3>先看导图，再看清单</h3>
              <p>在思维导图上理清知识框架，再按导图顺序逐条读讲解；每一条都标着原文页码，点一下就能翻回讲义核对。</p>
            </div>
          </div>
          <div className="how-item">
            <span className="how-num">3</span>
            <div>
              <h3>做一套自测，收好错题</h3>
              <p>单选、多选、判断、填空混合出题，答完立刻看解析；答错的题会自动标回对应的知识点。</p>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-foot">
        <div className="container site-foot-inner">
          <span>知图 · 考前复习助手</span>
          <span>七位智能体由 DeepSeek 驱动 · 生成内容仅供复习参考，请以讲义原文为准</span>
        </div>
      </footer>
    </div>
  )
}
