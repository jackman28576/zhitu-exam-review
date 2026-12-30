// 生成 src/styles/noto-sans-sc.css：沿用 @fontsource-variable/noto-sans-sc 的按需子集，
// 但剔除 4.7 MB 的 “extra” 全量子集（数学符号/生僻字命中它会拖慢首屏，交给系统字体兜底）。
import fs from 'node:fs'
import path from 'node:path'

const pkg = 'node_modules/@fontsource-variable/noto-sans-sc'
const css = fs.readFileSync(path.join(pkg, 'index.css'), 'utf8')
const blocks = css.match(/@font-face\s*\{[^}]*\}/g) || []
const kept = blocks
  .filter((b) => !b.includes('noto-sans-sc-extra-wght-normal.woff2'))
  .map((b) => b.replace(/url\(\.\/files\//g, 'url(../../node_modules/@fontsource-variable/noto-sans-sc/files/'))
const out = `/* 由 scripts/gen-font-css.mjs 生成，请勿手改 */\n${kept.join('\n\n')}\n`
fs.writeFileSync('src/styles/noto-sans-sc.css', out)
console.log('faces kept:', kept.length, 'of', blocks.length, '| css bytes:', out.length)
