# 知图 · 考前复习助手

> 释放 AI Agent 潜力 · 课后作业 —— 一个由七个智能体协作完成考前复习的 Web App。

上传一份 PDF 讲义，「知图」会把它变成三样东西：**一张知识点思维导图**、**一份按导图顺序排列、带原文页码的精讲清单**、**一套可以直接在网页上作答的自测题**。如果上传的不是讲义，第一位智能体会把它拦下，直接提示 **“暂不支持此功能”**，不生成任何内容。

- 在线体验：https://zhitu-exam-review.netlify.app
- 源码仓库：https://github.com/jackman28576/zhitu-exam-review

![落地页](docs/screenshots/01-landing.png)

---

## 功能

- **上传 PDF 讲义**：拖拽或点选（≤ 20 MB），也可以粘贴 PDF 链接导入（服务端抓取并解析，≤ 15 MB、≤ 150 页，阻止内网地址）。
- **不是讲义就说不**：个人简历、合同、发票、小说、论文、试卷等都会提示“暂不支持此功能”，并说明它被识别成了什么、为什么。
- **知识点思维导图**：根 → 分组 → 分支 → 知识点，经典双翼布局；可拖拽、滚轮缩放、收起分组、下载 SVG；叶子上带掌握度圆点与页码。
- **知识点清单**：严格按导图顺序列出，每条包含：一句话核心、通俗讲解、考点提示、小例子、原文依据与页码。**点页码即可翻回讲义原文页**（浏览器内渲染原始 PDF 页面）。三档掌握度标记（已掌握 / 模糊 / 不会）与筛选。
- **自测题**：单选、多选、判断、填空混合出题；即时判分、解析、对应知识点与原文页码；结束后给出成绩报告、分题型统计与错题回顾，可“再做一次”或“换一套题”。答错的题会自动把对应知识点标成“不会”。
- **审校报告**：交付前逐条核验页码与引文（规则引擎），并由审校智能体复核每道题的答案与讲解；自动修正或移出有问题的题，修正与存疑项如实记录。审校的模型复核使用**独立的审校模型**（`LLM_REVIEW_MODEL`，线上配置为 `deepseek-v4-pro`），避免用同一个模型“自己复核自己”。
- **结果缓存**：同一份讲义再次生成时，已完成的环节直接复用服务端缓存（Netlify Blobs，默认 7 天），秒回且不再消耗模型额度；结果页会显示“本次复用缓存 N 处”。
- **导出 / 导入**：结果页可导出可离线打开、可直接打印或另存为 PDF 的复习包网页（含导图大纲、精讲、自测题答案与解析、审校报告），也能再次导入；另可导出 JSON 数据备份。首页“导入复习包文件”可还原复习包（换设备也能带走）。
- **断点续跑**：生成过程被刷新、断网打断时，首页会出现“继续上次未完成的讲义”；已完成的环节命中缓存直接复用，只补跑没做完的部分。
- **版面感知的 PDF 提取**：按坐标还原行、代码块缩进、公式与跨列间隔；纯图片/扫描件会被识卷拦下，并在结果页提供“尝试 OCR 文字识别（实验性）”，用 tesseract.js 在浏览器本机识别（首次需联网下载约 4 MB 语言模型，最多 30 页）。
- **智能体工作记录**：七个环节各自的结论、用时、模型调用次数、消耗 tokens 和逐条工作日志，全部可点开查看；复用缓存的环节会标明“本次复用缓存，未重新调用模型”。
- **进度留在本机**：掌握度与最近一次复习包存在浏览器 localStorage，刷新不丢；首页可以“恢复上次的复习包”。

---

## 七个智能体与工作流

| 次序 | 代号 | 职责 | 输入 → 输出 | 校验与兜底 |
| --- | --- | --- | --- | --- |
| 1 | **识卷** | 讲义鉴别 | 全文统计 + 封面/跨页采样 → `isHandout / docType / subject / title / confidence / reason` | 文字过少直接判不支持；`isHandout=false` 立即终止流水线 |
| 2 | **拆章** | 结构解析 | 每页标题线索 → 3–12 个连续章节（页码不重叠） | 越界页码钳制、去重叠；失败时整篇作为一章 |
| 3 | **提炼** | 知识点挖掘 | 每章原文（超 9000 字自动分段，4 路并发）→ 每章 3–5 个知识点：名称、页码、原文依据、核心、关键词、层级 | 依据原文定位校准页码；跳过“本章小结 / 习题”等回顾类章节；总量控制在 30 条以内 |
| 4 | **归图** | 导图架构 | 全部知识点 → 根 / 分组 / 分支 / 叶子 与复习顺序 | 强制每个知识点恰好出现一次；原始输出覆盖不足 60% 判失败重试；失败时按章节兜底 |
| 5 | **开讲** | 知识点讲解 | 分组原文 + 知识点（3 路并发）→ 讲解、考点提示、小例子 | 缺失的用一句话核心兜底 |
| 6 | **出题** | 自测命题 | 分两批并发（每批 6 道：单选 3、多选 1、判断 1、填空 1）→ 规范题目结构 | 严格规范化选项、答案、解析；不合法的题丢弃并重试 |
| 7 | **审校** | 页码与答案核验 | 规则：逐条比对页码、引文与题目结构；模型（默认换用独立审校模型 `LLM_REVIEW_MODEL`）：复核答案、解析与讲解 | 自动改正页码；答案有误且有把握时更正，存疑则移出题单；审校失败不阻断交付 |

```
                 ┌─ 不是讲义 ──▶ “暂不支持此功能”（流程终止，不生成任何内容）
PDF ─▶ 识卷 ─────┤
                 └─ 是讲义 ─▶ 拆章 ─▶ 提炼（逐章并发）─▶ 归图 ─▶ 开讲（分组并发）─▶ 出题（分批并发）─▶ 审校 ─▶ 复习包
```

**“智能体”落在代码里是什么样子**：每个智能体对应后端一个独立路由 `/api/agent/<代号>`，有自己的系统提示词、输出 JSON 结构校验函数和重试策略——校验不通过时会把具体错误反馈给模型重来（最多 3 次）。前端的总控（`src/lib/orchestrator.ts`）按 DAG 调度流水线、控制并发、把每一步实时推给界面；任何一环失败都会走兜底或降级，而不是整单失败。

---

## 界面一览

| 运行中：七个智能体实时接力 | 非讲义：直接提示“暂不支持此功能” |
| --- | --- |
| ![运行中](docs/screenshots/03-running.png) | ![暂不支持此功能](docs/screenshots/02-unsupported.png) |

| 思维导图（可拖拽 / 缩放 / 收起 / 下载 SVG） | 审校报告 |
| --- | --- |
| ![思维导图](docs/screenshots/04-result-map.png) | ![审校报告](docs/screenshots/05-review-drawer.png) |

| 知识点清单（按导图顺序、带页码与掌握度） | 点页码翻回讲义原文页 |
| --- | --- |
| ![知识点清单](docs/screenshots/06-result-list.png) | ![原文页](docs/screenshots/07-page-drawer.png) |

| 自测题作答 | 答完看成绩与错题回顾 |
| --- | --- |
| ![自测题](docs/screenshots/09-quiz-feedback.png) | ![成绩报告](docs/screenshots/10-quiz-report.png) |

---

## 技术栈

- **前端**：React 19 · TypeScript · Vite · zustand · pdfjs-dist（浏览器内提取逐页文字、渲染原文页）· tesseract.js（扫描件 OCR，实验性）
- **后端**：Netlify Functions v2（Node ESM 单入口 `netlify/functions/api.mjs`）：`/api/agent/*`、`/api/parse-pdf`、`/api/health`、`/api/stats`（管理口令保护的用量统计）
- **存储**：Netlify Blobs（`@netlify/blobs`）——智能体结果缓存、每日额度计数与用量统计；本地开发无 Blobs 环境时自动退回进程内存
- **模型**：DeepSeek `deepseek-chat`（现由 deepseek-flash 提供服务）负责六个环节，审校复核使用独立的 `deepseek-v4-pro`（`LLM_REVIEW_MODEL`）；OpenAI 兼容 `/chat/completions`，JSON 模式，可通过 `LLM_BASE_URL` / `LLM_MODEL` 换成任意兼容服务
- **测试**：Vitest 单元测试（`npm test`）+ GitHub Actions CI（`.github/workflows/ci.yml`：typecheck → 单测 → build）+ Playwright 端到端（真实模型）
- **设计**：自定义设计变量（`src/styles/tokens.css`）——“讲义批注”风格：冷调纸面、墨黑、圆珠笔钴蓝、荧光笔黄；思源黑体（按需子集，剔除 4.7 MB 全量 extra 子集后回退系统字体）+ Archivo；无 UI 组件库、无图表库，导图与图标全部手写 SVG

```
zhitu/
├─ src/
│  ├─ lib/            # types 数据契约 · orchestrator 总控调度 · store 状态 · pdf 解析与渲染 · api 客户端
│  │                  # grade 判分 · exportPack 导出/导入 · ocr 扫描件识别
│  ├─ components/     # Landing · RunningView · UnsupportedView · ResultView · MindMap · KnowledgeList · Quiz · Drawer …
│  └─ styles/         # tokens.css · base.css · 各视图样式 · 生成的字体样式
├─ netlify/functions/
│  ├─ api.mjs         # 路由：/api/health · /api/parse-pdf · /api/agent/<id> · /api/stats
│  └─ lib/            # llm 调用与校验重试 · text 文本工具 · pdf-url · store（Blobs/内存）· cache 结果缓存 · guard 来源校验/额度/统计 · agents/ 七个智能体
├─ public/samples/    # 5 份轮换的示例讲义（数据结构与算法、计算机网络、高等数学、Python 程序设计、概率论与数理统计）
├─ tests/             # 测试素材（讲义 ×2、非讲义 ×4、扫描件 ×1）· unit/ 单元测试 · e2e_flows.py · shots/
├─ scripts/           # smoke-agents.mjs（终端直跑流水线）· build-standalone.mjs · make_fixtures.py · make_extra_handouts.py · make_scanned_fixture.py · gen-font-css.mjs
├─ .github/workflows/ # ci.yml：typecheck + 单测 + build
└─ netlify.toml · vite.config.ts · .env.example
```

---

## 本地运行

需要 Node.js ≥ 20。

```powershell
npm install
Copy-Item .env.example .env.local    # 填入 DEEPSEEK_API_KEY
npm run dev                          # 打开 http://127.0.0.1:5173
```

本地开发时，Vite 把 `/api/*` 直接交给与线上完全相同的 `netlify/functions/api.mjs` 处理，无需额外后端进程。

环境变量（`.env.local` 或 Netlify 站点环境变量）：

| 变量 | 说明 |
| --- | --- |
| `DEEPSEEK_API_KEY` | 模型接口密钥（仅存在服务端，不会进入网页） |
| `LLM_BASE_URL` | 默认 `https://api.deepseek.com` |
| `LLM_MODEL` | 默认 `deepseek-chat`（现由 deepseek-flash 提供服务） |
| `LLM_REVIEW_MODEL` | 审校复核使用的独立模型；不填则与 `LLM_MODEL` 相同。线上配置为 `deepseek-v4-pro` |
| `LLM_REVIEW_EFFORT` | 审校模型的思考强度（`low` / `high` / `max` / `off`），默认 `low`，避免大讲义审校超时；`off` 关闭思考模式最快最省 |
| `ALLOW_PRIVATE_FETCH` | 仅本地调试链接导入时设为 `1`，线上切勿开启 |
| `AGENT_CACHE_DAYS` | 智能体结果缓存天数，默认 `7`；设 `0` 关闭缓存 |
| `DAILY_GLOBAL_MODEL_CALLS` / `DAILY_GLOBAL_TOKENS` | 全站每日额度上限（默认 1200 次模型调用 / 400 万 tokens，按北京时间切日） |
| `DAILY_IP_MODEL_CALLS` / `DAILY_IP_TOKENS` | 单个 IP 每日额度上限（默认 220 次 / 50 万 tokens） |
| `ALLOWED_ORIGINS` | 额外允许跨站调用接口的来源（逗号分隔）；同源页面与单文件网页版（`Origin: null`）默认放行 |
| `ADMIN_TOKEN` | `GET /api/stats` 用量统计接口的口令（请求头 `x-admin-token` 或 `?token=`）；不设则接口关闭 |

---

## 部署

项目已按 Netlify 配置好（`netlify.toml`：`npm run build` → `dist`，函数目录 `netlify/functions`；`pdfjs-dist` 外置交给运行时解析，并用 `included_files` 显式带上它运行时动态加载的 `pdf.worker.mjs`、`cmaps/`、`standard_fonts/`，否则「PDF 链接导入」在线上会解析失败）：

```powershell
npx netlify-cli login
npx netlify-cli init            # 关联或新建站点
npx netlify-cli env:set DEEPSEEK_API_KEY=<你的 key>
npx netlify-cli deploy --build --prod
```

也可以把仓库连接到 Netlify 自动发布，只需在站点设置里添加上面的环境变量。新站点若被 Netlify 默认的访问保护拦住（返回 `Login Redirect` / 401），在站点设置的访问控制里关闭登录要求即可。

---

## 单文件网页版（可以直接发给别人的一个 HTML）

不想部署、也不想让对方装 Node.js 时，可以把整个前端打成一个 HTML 文件：界面、样式、字体、PDF 解析脚本（含 pdf.js worker）全部内联，后端仍调用已部署的线上接口（`/api/*` 已开放跨域 CORS，示例讲义也允许跨域读取）：

```powershell
node scripts/build-standalone.mjs --out "知图-考前复习助手.html"
# 可选 --base https://你的站点.netlify.app（默认 https://zhitu-exam-review.netlify.app）
```

生成的 HTML（约 8 MB）双击用浏览器打开即可用；因为要联网调用后端，所以需要网络，且消耗的是目标站点环境变量里那把 Key 的额度。页面通过内置的 `window.__ZHITU_API_BASE__` / `window.__ZHITU_SAMPLE_BASE__` 指向线上后端，普通 `npm run build` 的产物不含这两个全局变量、行为不变。旧浏览器（不支持 ES 模块）会看到“请用新版 Edge 或 Chrome 打开”的提示而不是白屏；扫描件 OCR 在单文件版里同样可用（首次需联网下载语言模型）。

---

## 缓存、防刷与用量统计

- **结果缓存**（`netlify/functions/lib/cache.mjs`）：智能体接口按 `sha256(版本 | 智能体 | 模型 | 规范化请求体)` 缓存成功结果（默认 7 天，存 Netlify Blobs；本地开发退回进程内存）。第二次跑同一份讲义时所有环节直接命中缓存、不调用模型也不计额度；命中时响应 `meta.cached = true`，界面显示“本次复用缓存 N 处”。改提示词或返回结构时把 `CACHE_VERSION` 加一即可让旧缓存失效。
- **来源校验**（`lib/guard.mjs`）：浏览器跨站调用只允许同源页面、单文件网页版（`Origin: null`）、`zhitu-exam-review*.netlify.app` 与 `ALLOWED_ORIGINS` 中登记的来源，其它网站的页面会被 403 拒绝；无 Origin 的脚本请求由限流与额度约束。
- **每日额度**：`/api/agent/*` 在调用模型前检查全站与单 IP 的每日模型调用次数与 tokens（北京时间切日，跨实例计数存在 Netlify Blobs），超额返回 429 并提示明天再来；缓存命中不消耗额度。原有按 IP 的 10 分钟滑动窗口限流保留。
- **用量统计**：配置 `ADMIN_TOKEN` 后，`GET /api/stats`（请求头 `x-admin-token: <token>`）返回当天：请求数、模型调用数、缓存命中数、输入/输出 tokens、按智能体与按模型分布、额度上限，以及按公开单价估算的费用上限（分 flash / pro 计价）。未配置或口令错误返回 404。

```powershell
curl.exe -H "x-admin-token: <你的 ADMIN_TOKEN>" https://zhitu-exam-review.netlify.app/api/stats
```

---

## 测试

| 命令 | 作用 |
| --- | --- |
| `npm test` | Vitest 单元测试（29 项）：版面感知文本提取、引文定位、缓存键与读写、来源校验、每日额度、费用估算、判分、导图构建、复习包导出/导入与 HTML 转义、示例讲义列表与轮换 |
| `npm run typecheck` | TypeScript 严格检查 |
| `node scripts/smoke-agents.mjs public/samples/sample-handout.pdf` | 终端直跑完整流水线（解析 → 七个智能体 → 审校） |
| `node scripts/smoke-agents.mjs tests/fixtures/not-handout-resume.pdf` | 验证非讲义会被识卷拦截 |
| `python tests/e2e_flows.py` | 浏览器端到端（先 `npm run dev`，或设 `ZHITU_BASE=https://zhitu-exam-review.netlify.app` 直测线上）：简历 → 暂不支持；操作系统讲义 → 导图 / 清单 / 原文抽屉 / 审校报告 / 答题 / 成绩 / 导出复习包 / 同一讲义再跑一次命中 7 处缓存 / 移动端检查，并在 `tests/shots/` 生成截图 |

CI：`.github/workflows/ci.yml` 在每次 push / PR 时执行 `npm ci` → `npm run typecheck` → `npm test` → `npm run build`（不需要任何密钥）。

**实测结果**（2026-12-30）

- 识卷：`个人简历`、`房屋租赁合同`、`增值税发票`、`小说` 四份非讲义全部拦截；两份讲义全部通过。
- 示例讲义（《数据结构与算法》第 4 章，15 页）→ 26 个知识点、12 道题，页码核验 26/26；端到端耗时约 15–20 秒。
- 《操作系统》第 3 章（10 页）→ 23 个知识点、12 道题，页码核验 23/23。
- 线上（Netlify）复跑端到端全部通过：非讲义提示“暂不支持此功能”、讲义生成导图/清单/原文页/自测与报告、移动端无横向溢出；PDF 链接导入线上可用。
- 单文件网页版用 `file://` 直接打开实测通过：示例讲义跨域加载并生成 28 个知识点、12 道题，页面无报错。
- 审校真实拦下过出题智能体算错数的题（题设“度为 2 的结点 7 个、度为 3 的结点 5 个”，按公式叶子数应为 27 而选项里没有），将其移出题单并记录在审校报告里。
- 升级后复测（2026-12-30 下午）：《操作系统》第 3 章（版面感知提取）→ 24 个知识点、12 道题，审校由 `deepseek-v4-pro` 复核并给出“未发现题目答案或知识点讲解存在有把握的错误”；同一份讲义第二次生成 6.1 秒、7 个环节全部命中缓存；导出复习包 110 KB 并可原样导入；扫描件测试素材 `scanned-handout.pdf`（纯图片、0 字符）被识卷拦截后点 OCR，约 41 秒完成识别并生成 5 个知识点、5 道题；`npm test` 26 项全过。
- 示例讲义轮换（2026-12-30 傍晚）：首页“用示例讲义试试”改为在 5 份讲义间轮换（数据结构与算法 → 计算机网络 → 高等数学 → Python 程序设计 → 概率论与数理统计，选中的序号记在浏览器里，页面显示“示例轮换 2/5”与“换一份”）。线上实测：《计算机网络》第 3 章示例（9 页）→ 21 个知识点、12 道题，首次 61.9 秒，生成后回到首页自动显示下一份（高等数学 3/5）；单文件版 `file://` 下轮换与跨域加载新示例均通过；`npm test` 29 项全过。
- 5 份示例讲义生成：`sample-handout.pdf` 由 `python scripts/make_fixtures.py` 生成；`sample-network.pdf`、`sample-calculus.pdf`、`sample-python.pdf`、`sample-probability.pdf` 由 `python scripts/make_extra_handouts.py` 生成（同时写出到桌面资料夹 08-试传讲义）。

测试素材：`tests/fixtures/handout-os.pdf`（操作系统 · 第 3 章 进程管理）、`not-handout-resume/contract/invoice/novel.pdf`，均由 `python scripts/make_fixtures.py` 生成（Edge 打印为 PDF，带真实文字层）；`tests/fixtures/scanned-handout.pdf` 由 `python scripts/make_scanned_fixture.py` 生成（Pillow 把文字画成图片再存为 PDF，没有文字层，用于验证扫描件拦截与 OCR）。

---

## 已知限制

- PDF 在浏览器本地解析为逐页文字，文字会发送到本站后端与模型接口用于生成；原文件不会上传留档。复习包与掌握度只保存在当前浏览器（换设备请用“导出复习包 / 数据备份”再导入）。
- 服务端结果缓存（默认 7 天）会把各智能体的输出（含讲义片段）暂存在 Netlify Blobs 里以便复用；介意的话可把 `AGENT_CACHE_DAYS` 设为 `0` 关闭。
- 扫描件 / 图片版 PDF 默认被识卷拦下并提示；可点“尝试 OCR 文字识别（实验性）”：首次需联网下载约 4 MB 语言模型，最多 30 页，对公式、手写体和复杂版面识别有限，结果质量明显不如文字版 PDF，最好仍用 WPS / Adobe 等工具转成文字版。
- 公式与图表：版面感知提取能保留代码缩进、公式空格与列表层次，但 PDF 里的图片、矢量图（如树形图、示意图）本身无法转成文字。
- 每日额度与用量统计依赖 Netlify Blobs（本地开发退回进程内存，重启清零）；并发极高时计数可能有少量误差，只作防刷与预算参考。
- 通过链接导入或“恢复上次复习包 / 导入复习包文件”时没有原始 PDF 版面，“翻回原文”显示的是提取出的原文文字；上传与示例讲义（以及 OCR 后的文档）则直接渲染原始页面。
- 内容由大模型生成并经规则与模型双重核验，仍可能有疏漏，请以讲义原文为准。
- 公网演示使用受限的 API Key，并做了来源校验、按 IP 滑动窗口限流与每日额度，请勿滥用。
