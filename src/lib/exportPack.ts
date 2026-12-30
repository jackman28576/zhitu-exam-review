// 复习包导出 / 导入：导出一个可离线打开、可直接打印（或另存为 PDF）的网页文件，数据同时内嵌在 HTML 里可再次导入；
// 也可以只导出 JSON 备份。
import type { MapNode, MasteryMap, Question, SourceDoc, StudyPack } from './types'

export interface PackFile {
  app: 'zhitu-exam-review'
  version: 1
  exportedAt: number
  pack: StudyPack
  source?: SourceDoc | null
  mastery?: MasteryMap
}

const MASTERY_LABEL: Record<string, string> = { known: '已掌握', fuzzy: '模糊', unknown: '不会' }
const TYPE_LABEL: Record<string, string> = { single: '单选', multiple: '多选', judge: '判断', fill: '填空' }
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

export function exportFileName(pack: StudyPack, ext: 'html' | 'json'): string {
  const safe = String(pack.doc.title || '复习包').replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 40) || '复习包'
  return `知图复习包-${safe}.${ext}`
}

export function buildPackObject(pack: StudyPack, source?: SourceDoc | null, mastery?: MasteryMap): PackFile {
  return { app: 'zhitu-exam-review', version: 1, exportedAt: Date.now(), pack, source: source || null, mastery: mastery || {} }
}

export function buildPackJson(pack: StudyPack, source?: SourceDoc | null, mastery?: MasteryMap): string {
  return JSON.stringify(buildPackObject(pack, source, mastery), null, 2)
}

function answerText(q: Question): string {
  if (q.type === 'fill') return (q.accepted || []).join(' / ')
  if (q.type === 'judge') return q.answer?.[0] === 0 ? '正确' : '错误'
  return (q.answer || []).map((i) => String.fromCharCode(65 + i)).join('')
}

function optionsHtml(q: Question): string {
  if (q.type === 'fill' || !q.options.length) return ''
  const ans = new Set(q.answer || [])
  return `<ol class="opts">${q.options
    .map((o, i) => `<li class="${ans.has(i) ? 'is-answer' : ''}"><span class="letter">${String.fromCharCode(65 + i)}</span>${esc(o)}</li>`)
    .join('')}</ol>`
}

function outlineHtml(root: MapNode, pack: StudyPack): string {
  const pById = new Map(pack.points.map((p) => [p.id, p]))
  const walk = (n: MapNode): string => {
    if (n.kind === 'leaf') {
      const p = n.pointId ? pById.get(n.pointId) : undefined
      return `<li class="ol-leaf">${esc(p?.title || n.label)}${p ? `<span class="ol-pg">P${p.page}</span>` : ''}</li>`
    }
    const cls = n.kind === 'root' ? 'ol-root' : n.kind === 'group' ? 'ol-group' : 'ol-branch'
    return `<li class="${cls}"><span class="ol-label">${esc(n.label)}</span>${n.children.length ? `<ul>${n.children.map(walk).join('')}</ul>` : ''}</li>`
  }
  return `<ul class="outline">${walk(root)}</ul>`
}

const PAGE_CSS = `
:root{--ink:#15181d;--ink2:#3c424c;--ink3:#6a717c;--line:#d8dbd3;--line2:#ebede7;--paper:#ffffff;--cobalt:#1d3fbf;--cobalt-bg:#eef2ff;--ok:#0c8578;--ok-bg:#e6f5f3;--warn:#b7791f;--warn-bg:#fdf6e3;--bad:#b42318;--bad-bg:#fdecea}
*{box-sizing:border-box}
html{background:#f1f2ee}
body{margin:0;padding:32px 16px 56px;font:15px/1.8 "Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui,-apple-system,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
.sheet{max-width:860px;margin:0 auto;background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:44px 52px 40px;box-shadow:0 1px 2px rgba(21,24,29,.05),0 12px 32px rgba(21,24,29,.06)}
.top{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:8px;color:var(--ink3);font-size:12.5px}
.brand{font-weight:800;color:var(--ink);letter-spacing:.02em}
h1{font-size:30px;line-height:1.25;font-weight:850;letter-spacing:-.01em;margin:6px 0 8px;overflow-wrap:anywhere}
.meta{color:var(--ink3);font-size:13.5px;margin:0 0 14px}
.meta b{color:var(--ink2);font-weight:650}
.verdict{display:flex;gap:10px;align-items:flex-start;background:var(--ok-bg);color:#0a5f56;border-radius:10px;padding:10px 14px;font-size:13.5px;line-height:1.65;margin:0 0 26px}
.verdict b{flex:none}
h2{font-size:19px;font-weight:800;margin:34px 0 14px;padding-bottom:8px;border-bottom:2px solid var(--ink);letter-spacing:-.005em}
h2:first-of-type{margin-top:8px}
.outline{list-style:none;margin:0;padding:0}
.outline ul{list-style:none;margin:4px 0 4px 18px;padding:0 0 0 14px;border-left:1px solid var(--line)}
.outline li{position:relative;padding:2px 0}
.ol-root>.ol-label{display:inline-block;background:var(--ink);color:#fff;border-radius:7px;padding:2px 10px;font-weight:750}
.ol-group>.ol-label{font-weight:750}
.ol-branch>.ol-label{font-weight:650;color:var(--ink2)}
.ol-leaf{font-size:14px;color:var(--ink2)}
.ol-pg{display:inline-block;margin-left:8px;font-size:11.5px;color:var(--cobalt);font-weight:700;font-variant-numeric:tabular-nums}
.pt{padding:16px 0 14px;border-top:1px solid var(--line2)}
.pt:first-of-type{border-top:0;padding-top:4px}
.pt h3{font-size:16.5px;font-weight:750;line-height:1.45;margin:0 0 6px;display:flex;gap:8px;align-items:baseline}
.pt-no{flex:none;color:var(--ink3);font-size:12.5px;font-variant-numeric:tabular-nums;font-weight:700}
.tags{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 8px}
.tag{display:inline-block;font-size:11.5px;font-weight:650;border-radius:5px;padding:1px 7px;background:#f1f2ee;color:var(--ink2)}
.tag.core{background:#fdecea;color:#a3221a}
.tag.often{background:var(--warn-bg);color:#8a5a12}
.tag.know{background:#eef1f6;color:#4b5563}
.kw{color:var(--ink3);font-size:12px}
.gist{font-weight:700;margin:0 0 6px}
dl{margin:0}
dt{font-size:11.5px;font-weight:750;color:var(--ink3);letter-spacing:.04em;margin-top:8px}
dd{margin:2px 0 0;color:var(--ink2)}
dd.quote{color:var(--ink2);font-size:13.5px;border-left:3px solid var(--line);padding-left:10px}
.q{padding:14px 0 12px;border-top:1px solid var(--line2)}
.q:first-of-type{border-top:0}
.q-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px}
.q-no{font-weight:800;font-variant-numeric:tabular-nums}
.q-type{font-size:11.5px;font-weight:700;color:var(--cobalt);background:var(--cobalt-bg);border-radius:5px;padding:1px 7px}
.q-diff{font-size:11.5px;color:var(--ink3)}
.q-stem{font-weight:650;margin:0 0 6px;white-space:pre-wrap}
.opts{list-style:none;margin:0 0 8px;padding:0;display:grid;gap:4px}
.opts li{display:flex;gap:8px;font-size:14px;color:var(--ink2)}
.opts .letter{flex:none;width:20px;height:20px;border-radius:50%;border:1px solid var(--line);display:inline-flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:700;color:var(--ink3);line-height:1}
.opts li.is-answer{color:var(--ink);font-weight:650}
.opts li.is-answer .letter{background:var(--ok);border-color:var(--ok);color:#fff}
.answer{margin:6px 0 0;font-size:13.5px;background:#f7f8f5;border-radius:8px;padding:8px 12px;color:var(--ink2)}
.answer b{color:var(--ok)}
.ref{color:var(--ink3);font-size:12px;margin-left:6px}
.fixes{margin:0;padding:0;list-style:none}
.fixes li{padding:7px 0;border-top:1px solid var(--line2);font-size:13.5px;color:var(--ink2)}
.fixes li:first-child{border-top:0}
.fixes b{color:var(--ink)}
.fixes .kind{display:inline-block;min-width:44px;font-size:11.5px;font-weight:700;color:var(--cobalt)}
.issues li{color:var(--ink2);font-size:13.5px;margin:4px 0}
.foot{margin-top:36px;padding-top:14px;border-top:1px solid var(--line);color:var(--ink3);font-size:12px;line-height:1.7}
.print-tip{max-width:860px;margin:0 auto 14px;color:var(--ink3);font-size:12.5px;text-align:center}
@media (max-width:640px){body{padding:12px 8px 32px}.sheet{padding:24px 18px 22px;border-radius:10px}h1{font-size:24px}}
@media print{html{background:#fff}body{padding:0;font-size:12.5px}.sheet{max-width:none;border:0;border-radius:0;box-shadow:none;padding:0}.print-tip{display:none}.pt,.q,.fixes li{break-inside:avoid}h2{break-after:avoid}}
`

export function buildPackHtml(pack: StudyPack, source?: SourceDoc | null, mastery: MasteryMap = {}): string {
  const data = JSON.stringify(buildPackObject(pack, source, mastery)).replace(/</g, '\\u003c')
  const stats = pack.review.stats
  const created = new Date(pack.createdAt).toLocaleString('zh-CN', { hour12: false })
  const pointsHtml = pack.points
    .map((p, i) => {
      const m = mastery[p.id]
      const tags = [
        `<span class="tag ${p.importance === '核心' ? 'core' : p.importance === '常考' ? 'often' : 'know'}">${esc(p.importance)}</span>`,
        `<span class="tag">P${p.page}</span>`,
        `<span class="tag">${m ? MASTERY_LABEL[m] : '未标记'}</span>`,
        p.keywords?.length ? `<span class="kw">${p.keywords.map(esc).join(' · ')}</span>` : '',
      ].join('')
      return `<article class="pt">
<h3><span class="pt-no">${String(i + 1).padStart(2, '0')}</span><span>${esc(p.title)}</span></h3>
<div class="tags">${tags}</div>
<p class="gist">${esc(p.gist)}</p>
<dl>
<dt>讲解</dt><dd>${esc(p.explain)}</dd>${p.examTip ? `\n<dt>考点提示</dt><dd>${esc(p.examTip)}</dd>` : ''}${p.example ? `\n<dt>例子</dt><dd>${esc(p.example)}</dd>` : ''}${p.quote ? `\n<dt>原文依据</dt><dd class="quote">“${esc(p.quote)}”（P${p.page}）</dd>` : ''}
</dl>
</article>`
    })
    .join('\n')
  const pById = new Map(pack.points.map((p) => [p.id, p]))
  const quizHtml = pack.quiz
    .map((q, i) => {
      const pt = pById.get(q.pointId)
      return `<article class="q">
<div class="q-head"><span class="q-no">第 ${i + 1} 题</span><span class="q-type">${TYPE_LABEL[q.type] || q.type}</span><span class="q-diff">${esc(q.difficulty || '')}</span></div>
<p class="q-stem">${esc(q.stem)}</p>
${optionsHtml(q)}
<p class="answer"><b>参考答案：${esc(answerText(q))}</b>　${esc(q.explanation)}${pt ? `<span class="ref">对应知识点：${esc(pt.title)}（P${pt.page}）</span>` : ''}</p>
</article>`
    })
    .join('\n')
  const fixesHtml = pack.review.fixes.length
    ? `<ul class="fixes">${pack.review.fixes
        .map(
          (f) =>
            `<li><span class="kind">${f.kind === 'page' ? '页码' : f.kind === 'answer' ? '答案' : '移出'}</span><b>${esc(f.targetLabel)}</b>　${esc(f.note)}</li>`,
        )
        .join('')}</ul>`
    : '<p class="meta">没有需要修正的地方。</p>'
  const issuesHtml = pack.review.issues.length
    ? `<h2>内容提醒</h2><ul class="issues">${pack.review.issues.map((w) => `<li><b>${esc(w.targetLabel)}</b>：${esc(w.note)}</li>`).join('')}</ul>`
    : ''

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>知图复习包 · ${esc(pack.doc.title)}</title>
<style>${PAGE_CSS}</style>
</head>
<body>
<p class="print-tip">这是导出的离线复习包 · 在浏览器里按 Ctrl+P 可打印或“另存为 PDF” · 在知图首页“导入复习包文件”可重新导入</p>
<main class="sheet">
<header>
<div class="top"><span class="brand">知图 · 考前复习助手</span><span>导出时间 ${esc(new Date().toLocaleString('zh-CN', { hour12: false }))}</span></div>
<h1>${esc(pack.doc.title)}</h1>
<p class="meta"><b>${esc(pack.doc.subject)}</b> · ${pack.doc.pageCount} 页 · ${pack.points.length} 个知识点 · ${pack.quiz.length} 道题 · 生成于 ${esc(created)}</p>
<div class="verdict"><b>审校结论</b><span>${esc(pack.review.summary)}（页码核验 ${stats.pagesVerified}/${stats.pointsChecked} · 题目 ${stats.questionsVerified}/${stats.questionsChecked} · 修正 ${pack.review.fixes.length} 处）</span></div>
</header>
<h2>思维导图大纲</h2>
${outlineHtml(pack.map.root, pack)}
<h2>知识点精讲（${pack.points.length} 条）</h2>
${pointsHtml}
<h2>自测题（${pack.quiz.length} 道，附答案与解析）</h2>
${quizHtml || '<p class="meta">本次没有生成题目。</p>'}
<h2>审校报告</h2>
${fixesHtml}
${issuesHtml}
<p class="foot">本复习包由「知图 · 考前复习助手」的七个智能体协作生成，内容经规则与模型双重核验，仍可能有疏漏，请以讲义原文为准。</p>
</main>
<script type="application/json" id="zhitu-pack-data">${data}</script>
</body>
</html>
`
}

/** 读取导出的复习包文件（.html 网页版或 .json 备份）；格式不对时抛出带中文说明的错误 */
export function parsePackFile(text: string): PackFile {
  const s = String(text ?? '')
  const trimmed = s.trim()
  let raw: unknown = null
  if (trimmed.startsWith('{')) {
    try {
      raw = JSON.parse(trimmed)
    } catch {
      throw new Error('文件内容不是合法的 JSON，无法导入。')
    }
  } else {
    const m = s.match(/<script[^>]*id=["']zhitu-pack-data["'][^>]*>([\s\S]*?)<\/script>/i)
    if (!m) throw new Error('这个网页文件里没有知图复习包数据，无法导入。')
    try {
      raw = JSON.parse(m[1])
    } catch {
      throw new Error('复习包数据已损坏，无法导入。')
    }
  }
  if (!raw || typeof raw !== 'object') throw new Error('文件不是知图导出的复习包。')
  const obj = raw as Partial<PackFile> & Partial<StudyPack>
  const pack = ('pack' in obj && obj.pack ? obj.pack : obj) as StudyPack
  if (
    !pack ||
    typeof pack !== 'object' ||
    !pack.doc ||
    typeof pack.doc.title !== 'string' ||
    !Array.isArray(pack.points) ||
    !pack.map ||
    !pack.map.root ||
    !Array.isArray(pack.quiz) ||
    !pack.review ||
    !pack.review.stats
  ) {
    throw new Error('复习包缺少必要内容（标题、知识点、导图、题目或审校报告），无法导入。')
  }
  const src = 'source' in obj ? (obj as PackFile).source : null
  const source = src && Array.isArray(src.pages) ? src : null
  const mastery = 'mastery' in obj && obj.mastery && typeof obj.mastery === 'object' ? (obj as PackFile).mastery : undefined
  return {
    app: 'zhitu-exam-review',
    version: 1,
    exportedAt: Number((obj as PackFile).exportedAt) || Date.now(),
    pack,
    source,
    mastery,
  }
}
