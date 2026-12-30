// 构建“单文件网页版”：把 JS、CSS、字体、pdf.js worker 全部内联进一个 HTML 文件，双击即可在浏览器打开。
// 用法：node scripts/build-standalone.mjs [--out 输出.html] [--base https://zhitu-exam-review.netlify.app]
// 说明：单文件版通过 window.__ZHITU_API_BASE__ 调用线上后端（/api/* 已允许跨域），需要联网才能真正生成内容。
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const argOf = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : ''
}
const BASE = (argOf('--base') || 'https://zhitu-exam-review.netlify.app').replace(/\/+$/, '')
const OUT_DIR = 'dist-standalone'
const OUT_FILE = path.resolve(ROOT, argOf('--out') || path.join(OUT_DIR, '知图-考前复习助手.html'))

rmSync(path.join(ROOT, OUT_DIR), { recursive: true, force: true })
const build = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', OUT_DIR, '--emptyOutDir'], {
  cwd: ROOT,
  env: { ...process.env, ZHITU_STANDALONE_API_BASE: BASE },
  stdio: 'inherit',
})
if (build.status !== 0) process.exit(build.status || 1)

const dist = path.join(ROOT, OUT_DIR)
let html = readFileSync(path.join(dist, 'index.html'), 'utf8')
const assetFile = (url) => path.join(dist, url.replace(/^\/+/, ''))

// 1) JS 内联
const scriptTag = /<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/
const scriptMatch = html.match(scriptTag)
if (!scriptMatch) throw new Error('index.html 中找不到入口脚本')
const js = readFileSync(assetFile(scriptMatch[1]), 'utf8')
const inlineJs = `<script type="module">\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`
html = html.replace(scriptTag, () => inlineJs)

// 2) CSS 内联，并把其中的字体文件转成 data URI
const linkTag = /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/
const linkMatch = html.match(linkTag)
if (!linkMatch) throw new Error('index.html 中找不到样式表')
let css = readFileSync(assetFile(linkMatch[1]), 'utf8')
const fontRefs = [...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1].replace(/^['"]|['"]$/g, ''))
const inlinedFonts = new Set()
for (const ref of fontRefs) {
  if (!/\.woff2?(\?|$)/.test(ref)) continue
  const file = assetFile(ref)
  if (!existsSync(file)) throw new Error('找不到字体文件：' + ref)
  const mime = /\.woff2/.test(ref) ? 'font/woff2' : 'font/woff'
  const dataUri = `data:${mime};base64,${readFileSync(file).toString('base64')}`
  css = css.split(`url(${ref})`).join(`url(${dataUri})`)
  inlinedFonts.add(ref)
}
html = html.replace(linkTag, () => `<style>\n${css}\n</style>`)

// 3) favicon 内联（可选）
html = html.replace(/href="\/favicon\.svg"/, () => {
  const f = path.join(dist, 'public', 'favicon.svg')
  const file = existsSync(f) ? f : path.join(ROOT, 'public', 'favicon.svg')
  return `href="data:image/svg+xml;base64,${readFileSync(file).toString('base64')}"`
})

// 4) 旧浏览器兜底：不支持 ES 模块的浏览器不会执行入口脚本，给明确提示而不是白屏
const fallback =
  '<noscript><div style="font:16px/1.7 system-ui,sans-serif;padding:48px 20px;text-align:center;color:#15181d">知图需要启用 JavaScript 才能运行，请在浏览器设置里允许 JavaScript 后刷新。</div></noscript>' +
  '<script nomodule>(function(){var d=document.createElement("div");d.style.cssText="font:16px/1.7 system-ui,sans-serif;padding:48px 20px;text-align:center;color:#15181d";d.textContent="当前浏览器版本过旧，无法运行知图。请用新版 Edge 或 Chrome 打开这个文件。";document.body.appendChild(d)})();</script>'
// 注意：内联后的 JS 字符串里也含 "<body>" 字样（导出复习包的网页模板），必须从最后一个 </head> 之后找真正的 body 标签
const headEnd = html.lastIndexOf('</head>')
if (headEnd < 0) throw new Error('index.html 中找不到 </head>')
const headPart = html.slice(0, headEnd)
let bodyPart = html.slice(headEnd)
if (!/<body[^>]*>/.test(bodyPart)) throw new Error('index.html 中找不到 <body>')
bodyPart = bodyPart.replace(/<body([^>]*)>/, (m, attrs) => `<body${attrs}>${fallback}`)
html = headPart + bodyPart

// 5) 自检：不能再残留对 /assets/ 或外部文件的引用
const leftovers = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1])
if (leftovers.length) throw new Error('单文件里仍有外部引用：' + leftovers.join(', '))

mkdirSync(path.dirname(OUT_FILE), { recursive: true })
writeFileSync(OUT_FILE, html, 'utf8')
const kb = (n) => Math.round(n / 1024) + ' KB'
console.log(`\n单文件网页版已生成：${OUT_FILE}`)
console.log(`大小 ${kb(Buffer.byteLength(html, 'utf8'))}（内联字体 ${inlinedFonts.size} 个，后端地址 ${BASE}）`)
rmSync(dist, { recursive: true, force: true })
