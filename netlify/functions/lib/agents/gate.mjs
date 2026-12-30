// 识卷 · 讲义鉴别：判断 PDF 是否为课程讲义；不是则直接拒绝
import { runStructured } from '../llm.mjs'
import { buildGateDigest, clip, docStats } from '../text.mjs'

const SYSTEM = `你是一名严谨的教研助理「识卷」，负责在复习流程开始前鉴别一份 PDF 文档是否为「课程讲义」（课堂讲义、复习提纲、课件导出稿、教材章节等教学材料）。

【属于讲义】通常同时具备：
- 明确的课程或章节结构（如“第 X 章”“4.1 节”等标题层级）；
- 系统讲解学科知识：定义、定理、性质、公式、例题、推导、分类等；
- 常含“学习目标 / 重点难点 / 本章小结 / 课后习题 / 思考题”等教学栏目。

【不属于讲义】的常见文档（遇到即 isHandout=false）：
个人简历、合同/协议、发票/收据/报销单、小说/散文/诗歌等文学作品、新闻/广告/宣传册、产品说明书/用户手册、菜单/价目表、通知/公告/公文/规章制度、纯数据报表、学术论文（无教学结构的原创研究）、只有题目没有讲解的试卷/题库、以及文字残缺无法判断内容的扫描件。
不要因为个别词（如“定义”“例”）就判为讲义；拿不准时从严判为 false。

只输出一个 JSON 对象，不要任何解释或 Markdown：
{
  "isHandout": true 或 false,
  "docType": "文档类型，8 字以内，如：课程讲义 / 个人简历 / 房屋租赁合同 / 增值税发票 / 小说 / 学术论文 / 产品说明书 / 无法识别的文档",
  "subject": "学科或课程名称（讲义才填，如：数据结构与算法；否则 null）",
  "title": "讲义标题或章节名（讲义才填，如：第4章 树与二叉树；否则 null）",
  "confidence": 0.0 到 1.0 的小数,
  "reason": "一句话说明判定依据，不超过 36 字，面向学生，如：包含章节结构、定义、定理与例题，是典型的课程讲义。"
}`

function validate(data) {
  if (typeof data !== 'object' || data === null) return { ok: false, error: '顶层必须是对象' }
  if (typeof data.isHandout !== 'boolean') return { ok: false, error: 'isHandout 必须是布尔值' }
  let docType = clip(data.docType || (data.isHandout ? '课程讲义' : '其他文档'), 16) || '未知文档'
  if (docType.length > 12) docType = docType.slice(0, 12)
  const isHandout = data.isHandout
  let subject = null
  let title = null
  if (isHandout) {
    subject = typeof data.subject === 'string' && data.subject.trim() ? clip(data.subject, 24) : null
    title = typeof data.title === 'string' && data.title.trim() ? clip(data.title, 40) : null
  }
  const confidence = Math.max(0, Math.min(1, Number(data.confidence) || 0))
  const reason = clip(data.reason || (isHandout ? '文档具备课程讲义的结构特征。' : '文档不具备课程讲义的结构特征。'), 60)
  return { ok: true, value: { isHandout, docType, subject, title, confidence, reason } }
}

export async function run(payload) {
  const fileName = clip(payload?.fileName || '', 80)
  const pages = Array.isArray(payload?.pages) ? payload.pages : null
  if (!pages || !pages.length) return { error: '缺少页面文本' }

  const st = docStats(pages)
  // 确定性前置检查：几乎提取不到文字，直接判为不支持
  if (st.totalChars < 120) {
    return {
      result: {
        isHandout: false,
        docType: '无法识别的文档',
        subject: null,
        title: null,
        confidence: 0.9,
        reason: '未能从文件中提取到文字，可能是扫描件或纯图片 PDF。',
      },
      meta: { calls: 0 },
    }
  }

  const digest = buildGateDigest(fileName, pages)
  const user = `请鉴别下面这份文档是否为课程讲义。\n\n${digest}`
  const { value, meta } = await runStructured({ system: SYSTEM, user, validate, attempts: 2, maxTokens: 400, temperature: 0 })
  return { result: value, meta }
}
