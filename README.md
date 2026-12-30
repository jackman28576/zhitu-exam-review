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
- **审校报告**：交付前逐条核验页码与引文（规则引擎），并由审校智能体复核每道题的答案与讲解；自动修正或移出有问题的题，修正与存疑项如实记录。
- **智能体工作记录**：七个环节各自的结论、用时、模型调用次数、消耗 tokens 和逐条工作日志，全部可点开查看。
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
| 7 | **审校** | 页码与答案核验 | 规则：逐条比对页码、引文与题目结构；模型：复核答案、解析与讲解 | 自动改正页码；答案有误且有把握时更正，存疑则移出题单；审校失败不阻断交付 |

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

- **前端**：React 19 · TypeScript · Vite · zustand · pdfjs-dist（浏览器内提取逐页文字、渲染原文页）
- **后端**：Netlify Functions v2（Node ESM 单入口 `netlify/functions/api.mjs`）：`/api/agent/*`、`/api/parse-pdf`、`/api/health`
- **模型**：DeepSeek `deepseek-chat`（OpenAI 兼容 `/chat/completions`，JSON 模式）。通过 `LLM_BASE_URL` / `LLM_MODEL` 可换成任意兼容服务
- **设计**：自定义设计变量（`src/styles/tokens.css`）——“讲义批注”风格：冷调纸面、墨黑、圆珠笔钴蓝、荧光笔黄；思源黑体（按需子集，剔除 4.7 MB 全量 extra 子集后回退系统字体）+ Archivo；无 UI 组件库、无图表库，导图与图标全部手写 SVG

```
zhitu/
├─ src/
│  ├─ lib/            # types 数据契约 · orchestrator 总控调度 · store 状态 · pdf 解析与渲染 · api 客户端
│  ├─ components/     # Landing · RunningView · UnsupportedView · ResultView · MindMap · KnowledgeList · Quiz · Drawer …
│  └─ styles/         # tokens.css · base.css · 各视图样式 · 生成的字体样式
├─ netlify/functions/
│  ├─ api.mjs         # 路由：/api/health · /api/parse-pdf · /api/agent/<id>
│  └─ lib/            # llm 调用与校验重试 · 文本工具 · pdf-url · agents/ 七个智能体
├─ public/samples/    # 示例讲义（数据结构与算法 · 第 4 章 树与二叉树）
├─ tests/             # 测试素材（讲义 ×2、非讲义 ×4）· e2e_flows.py · shots/
├─ scripts/           # smoke-agents.mjs（终端直跑流水线）· make_fixtures.py · gen-font-css.mjs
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
| `LLM_MODEL` | 默认 `deepseek-chat` |
| `ALLOW_PRIVATE_FETCH` | 仅本地调试链接导入时设为 `1`，线上切勿开启 |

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

## 测试

| 命令 | 作用 |
| --- | --- |
| `node scripts/smoke-agents.mjs public/samples/sample-handout.pdf` | 终端直跑完整流水线（解析 → 七个智能体 → 审校） |
| `node scripts/smoke-agents.mjs tests/fixtures/not-handout-resume.pdf` | 验证非讲义会被识卷拦截 |
| `python tests/e2e_flows.py` | 浏览器端到端（先 `npm run dev`，或设 `ZHITU_BASE=https://zhitu-exam-review.netlify.app` 直测线上）：简历 → 暂不支持；操作系统讲义 → 导图 / 清单 / 原文抽屉 / 审校报告 / 答题 / 成绩 / 移动端检查，并在 `tests/shots/` 生成截图 |
| `npm run typecheck` | TypeScript 严格检查 |

**实测结果**（2026-12-30）

- 识卷：`个人简历`、`房屋租赁合同`、`增值税发票`、`小说` 四份非讲义全部拦截；两份讲义全部通过。
- 示例讲义（《数据结构与算法》第 4 章，15 页）→ 26 个知识点、12 道题，页码核验 26/26；端到端耗时约 15–20 秒。
- 《操作系统》第 3 章（10 页）→ 23 个知识点、12 道题，页码核验 23/23。
- 线上（Netlify）复跑端到端全部通过：非讲义提示“暂不支持此功能”、讲义生成导图/清单/原文页/自测与报告、移动端无横向溢出；PDF 链接导入线上可用。
- 审校真实拦下过出题智能体算错数的题（题设“度为 2 的结点 7 个、度为 3 的结点 5 个”，按公式叶子数应为 27 而选项里没有），将其移出题单并记录在审校报告里。

测试素材：`tests/fixtures/handout-os.pdf`（操作系统 · 第 3 章 进程管理）、`not-handout-resume/contract/invoice/novel.pdf`，均由 `python scripts/make_fixtures.py` 生成（Edge 打印为 PDF，带真实文字层）。

---

## 已知限制

- PDF 在浏览器本地解析为逐页文字，文字会发送到本站后端与模型接口用于生成；原文件不会上传留档。复习包与掌握度只保存在当前浏览器。
- 扫描件 / 图片版 PDF 提取不到文字，会提示“暂不支持此功能（可能是扫描件）”。
- 通过链接导入或“恢复上次复习包”时没有原始 PDF 版面，“翻回原文”显示的是提取出的原文文字；上传与示例讲义则直接渲染原始页面。
- 内容由大模型生成并经规则与模型双重核验，仍可能有疏漏，请以讲义原文为准。
- 公网演示使用受限的 API Key 并做了按 IP 的简单限流，请勿滥用。
