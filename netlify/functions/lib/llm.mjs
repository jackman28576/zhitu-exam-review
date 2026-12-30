// LLM 调用封装：OpenAI 兼容 /chat/completions，JSON 输出 + 校验重试

export function env(key, fallback = '') {
  try {
    if (typeof Netlify !== 'undefined' && Netlify.env && typeof Netlify.env.get === 'function') {
      const v = Netlify.env.get(key)
      if (v) return v
    }
  } catch {
    /* ignore */
  }
  return process.env[key] || fallback
}

export function llmConfig() {
  const model = env('LLM_MODEL', 'deepseek-chat')
  return {
    apiKey: env('DEEPSEEK_API_KEY'),
    baseUrl: env('LLM_BASE_URL', 'https://api.deepseek.com').replace(/\/+$/, ''),
    model,
    // 审校默认换一个模型，避免“自己复核自己”；未配置时与主模型相同
    reviewModel: env('LLM_REVIEW_MODEL') || model,
  }
}

export class AgentError extends Error {
  constructor(code, message, status = 500) {
    super(message)
    this.code = code
    this.status = status
  }
}

function extractJson(text) {
  let t = String(text ?? '').trim()
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try {
    return JSON.parse(t)
  } catch {
    const i = t.indexOf('{')
    const j = t.lastIndexOf('}')
    if (i >= 0 && j > i) {
      return JSON.parse(t.slice(i, j + 1))
    }
    throw new Error('输出不是合法 JSON')
  }
}

/** 单次调用，返回解析后的 JSON 与用量；model 可指定另一个模型（如审校用），reasoningEffort 控制思考强度（low/high/max） */
export async function chatJSON({ system, user, maxTokens = 1800, temperature = 0.2, timeoutMs = 50000, model: modelOverride, reasoningEffort }) {
  const { apiKey, baseUrl, model } = llmConfig()
  if (!apiKey) throw new AgentError('llm_not_configured', '服务端尚未配置模型密钥（DEEPSEEK_API_KEY）。', 503)
  const useModel = modelOverride || model
  const body = {
    model: useModel,
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      { role: 'user', content: user },
    ],
    response_format: { type: 'json_object' },
    max_tokens: maxTokens,
    temperature,
    // reasoningEffort：low / high / max 走思考强度参数；off 关闭思考模式（最快、最省）
    ...(reasoningEffort === 'off' ? { thinking: { type: 'disabled' } } : reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
    stream: false,
  }
  const t0 = Date.now()
  let res
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (e) {
    throw new AgentError('llm_unreachable', `模型接口请求失败：${e?.name === 'TimeoutError' ? '超时' : e?.message || e}`, 504)
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    if (res.status === 429) throw new AgentError('llm_rate_limited', '模型接口限流，请稍后再试。', 429)
    throw new AgentError('llm_http_error', `模型接口返回 ${res.status}：${text.slice(0, 160)}`, 502)
  }
  const data = await res.json()
  const choice = data?.choices?.[0]
  const content = choice?.message?.content ?? ''
  const usage = data?.usage || {}
  let parsed
  try {
    parsed = extractJson(content)
  } catch (e) {
    throw new AgentError('llm_bad_json', `模型输出无法解析为 JSON（finish_reason=${choice?.finish_reason || '?'}）`, 502)
  }
  return {
    data: parsed,
    meta: {
      model: data?.model || useModel,
      calls: 1,
      promptTokens: usage.prompt_tokens || 0,
      completionTokens: usage.completion_tokens || 0,
      ms: Date.now() - t0,
    },
  }
}

/**
 * 调用模型并校验；校验或解析失败时把错误反馈给模型重试（最多 attempts 次）。
 * validate(data) 返回 { ok: true, value } 或 { ok: false, error: '...' }
 */
export async function runStructured({ system, user, validate, attempts = 3, maxTokens = 1800, temperature = 0.2, model }) {
  let note = ''
  let lastErr = ''
  let totalMeta = { model: '', calls: 0, promptTokens: 0, completionTokens: 0 }
  for (let i = 1; i <= attempts; i++) {
    const prompt = note
      ? `${user}\n\n注意：你上一次的输出没有通过校验（${note}）。请严格按照要求的 JSON 结构重新输出，只输出 JSON。`
      : user
    let out
    try {
      out = await chatJSON({ system, user: prompt, maxTokens, temperature, model })
    } catch (e) {
      lastErr = e.message
      if (e.code === 'llm_bad_json') {
        note = '输出不是合法 JSON'
        continue
      }
      throw e
    }
    totalMeta.model = out.meta.model
    totalMeta.calls += 1
    totalMeta.promptTokens += out.meta.promptTokens
    totalMeta.completionTokens += out.meta.completionTokens
    const v = validate(out.data)
    if (v.ok) {
      return { value: v.value, meta: { ...totalMeta, attempts: i } }
    }
    note = v.error
    lastErr = v.error
  }
  throw new AgentError('agent_invalid_output', `智能体连续 ${attempts} 次输出未通过校验：${lastErr}`, 502)
}
