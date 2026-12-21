// 模型接口：OpenAI 兼容的 /chat/completions，和本地 mock。
// 密钥只按路径读进内存，不打印、不写盘；错误信息里也不带请求头。
// 真实（付费）调用必须显式传 allowPaid: true（命令行 --allow-paid），否则直接报错，免得误花钱。
'use strict'
const fs = require('fs')
const path = require('path')

// 粗估 token：汉字和全角符号按 1 个，其余按 4 个字符 1 个。只用来做预算封顶，偏保守
function estimateTokens(text) {
  let cjk = 0, other = 0
  for (const ch of String(text)) { if (/[　-鿿＀-￯]/.test(ch)) cjk++; else other++ }
  return cjk + Math.ceil(other / 4)
}

class Budget {
  // price: 每百万 token 的美元价；limit: 美元封顶（0 或不给 = 不封顶，仅 mock 可用）
  constructor({ limitUsd = 0, priceIn = 0, priceOut = 0 } = {}) {
    Object.assign(this, { limitUsd, priceIn, priceOut, spentUsd: 0, tokensIn: 0, tokensOut: 0, calls: 0 })
  }
  cost(tin, tout) { return (tin * this.priceIn + tout * this.priceOut) / 1e6 }
  // 调用前检查：已花 + 这一次的上限估算 超过封顶就拒绝
  check(estIn, maxOut) {
    if (!this.limitUsd) return
    const next = this.spentUsd + this.cost(estIn, maxOut)
    if (next > this.limitUsd) {
      const e = new Error(`预算封顶：已花约 $${this.spentUsd.toFixed(4)}，这次最多再花 $${this.cost(estIn, maxOut).toFixed(4)}，会超过 $${this.limitUsd}`)
      e.code = 'BUDGET'
      throw e
    }
  }
  add(tin, tout) { this.tokensIn += tin; this.tokensOut += tout; this.calls++; this.spentUsd += this.cost(tin, tout) }
  summary() { return { calls: this.calls, tokensIn: this.tokensIn, tokensOut: this.tokensOut, estUsd: +this.spentUsd.toFixed(6), limitUsd: this.limitUsd } }
}

// mock：source 可以是
//  - 目录：按 meta.id 读 <目录>/<id>.md（被测回答用）；两轮题第二轮读 <目录>/<id>.turn2.md；
//  - JSON 文件：[{ id?, kind?, turn?, match?, reply }]，按顺序取第一条 id/kind 相符且 match 子串出现在用户消息里的；
//  - 函数 (messages, meta) => reply（selftest 用）。
function mockProvider(source, name = 'mock') {
  let rules = null
  if (typeof source === 'string' && fs.existsSync(source) && fs.statSync(source).isFile()) rules = JSON.parse(fs.readFileSync(source, 'utf8'))
  return {
    name: 'mock', model: name, paid: false,
    async chat(messages, opts = {}) {
      const meta = opts.meta || {}
      const user = messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n')
      let reply
      if (typeof source === 'function') reply = await source(messages, meta)
      else if (rules) {
        const hit = rules.find((r) => (!r.id || r.id === meta.id) && (!r.kind || r.kind === meta.kind) && (!r.turn || r.turn === (meta.turn || 1)) && (!r.match || user.includes(r.match)))
        reply = hit ? hit.reply : undefined
      } else {
        const f = path.join(source, meta.turn === 2 ? `${meta.id}.turn2.md` : `${meta.id}.md`)
        reply = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : undefined
      }
      if (reply === undefined) { const e = new Error(`mock 没有 ${meta.kind || ''}:${meta.id || ''}${meta.turn === 2 ? '（第二轮）' : ''} 的回答`); e.code = 'MOCK_MISSING'; throw e }
      return { text: String(reply), usage: { prompt_tokens: estimateTokens(messages.map((m) => m.content).join('')), completion_tokens: estimateTokens(reply) }, raw: null }
    },
  }
}

function openaiProvider({ baseUrl, model, keyFile, keyEnv, allowPaid = false, timeoutMs = 180000, maxTokens = 2000 }) {
  if (!allowPaid) throw new Error('openai 提供者会真调接口、可能产生费用：真调接口要加 --allow-paid，并设 --budget-usd、--price-in、--price-out')
  if (!baseUrl || !model || !(keyFile || keyEnv)) throw new Error('openai 提供者需要 --base-url、--model，以及 --key-env（存 key 的环境变量名）或 --key-file（存 key 的文件）')
  let key
  if (keyEnv) { key = process.env[keyEnv]; if (!key) throw new Error(`环境变量 ${keyEnv} 没有设置`) }
  else key = fs.readFileSync(keyFile.replace(/^~(?=\/)/, process.env.HOME || ''), 'utf8').trim()
  key = String(key).trim()
  const url = baseUrl.replace(/\/+$/, '') + '/chat/completions'
  return {
    name: 'openai', model, paid: true, maxTokens,
    async chat(messages, opts = {}) {
      const body = { model, messages, temperature: opts.temperature ?? 0, max_tokens: opts.maxTokens || maxTokens }
      if (opts.reasoningEffort) {
        body.reasoning_effort = opts.reasoningEffort
        if (/^deepseek-/.test(model)) {
          body.thinking = { type: 'enabled' }
          delete body.temperature
        }
      }
      if (opts.jsonMode) body.response_format = { type: 'json_object' }
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), opts.timeoutMs || timeoutMs)
      let res, txt
      try {
        res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body), signal: ctl.signal })
        txt = await res.text()
      } finally { clearTimeout(timer) }
      if (!res.ok) throw new Error(`接口返回 ${res.status}：${txt.slice(0, 300)}`)
      const j = JSON.parse(txt)
      return { text: j.choices && j.choices[0] && j.choices[0].message ? j.choices[0].message.content || '' : '', usage: j.usage || null, raw: { id: j.id, model: j.model, finish_reason: j.choices && j.choices[0] && j.choices[0].finish_reason } }
    },
  }
}

// 带预算的一次调用：调用前按估算检查，调用后按接口回报的 usage（没有就用估算）记账
async function callWithBudget(provider, budget, messages, opts = {}) {
  const estIn = estimateTokens(messages.map((m) => m.content).join(''))
  const maxOut = opts.maxTokens || provider.maxTokens || 2000
  budget.check(estIn, maxOut)
  const r = await provider.chat(messages, opts)
  const tin = r.usage && r.usage.prompt_tokens != null ? r.usage.prompt_tokens : estIn
  const tout = r.usage && r.usage.completion_tokens != null ? r.usage.completion_tokens : estimateTokens(r.text)
  budget.add(tin, tout)
  return Object.assign(r, { tokensIn: tin, tokensOut: tout })
}

function makeProvider(o) {
  if (o.provider === 'mock') return mockProvider(o.mock, o.model || 'mock')
  if (o.provider === 'openai') return openaiProvider({ baseUrl: o.baseUrl, model: o.model, keyFile: o.keyFile, keyEnv: o.keyEnv, allowPaid: o.allowPaid, maxTokens: o.maxTokens })
  throw new Error(`不认识的提供者：${o.provider}（只有 demo、mock、openai）`)
}

// 简单并发池
async function pool(items, n, fn) {
  const out = new Array(items.length)
  let i = 0
  let stop = null
  const worker = async () => {
    while (i < items.length && !stop) {
      const k = i++
      try { out[k] = await fn(items[k], k) } catch (e) { if (e.code === 'BUDGET') { stop = e; break } out[k] = { error: e.message } }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, n) }, worker))
  return { results: out, stopped: stop }
}

module.exports = { makeProvider, mockProvider, openaiProvider, callWithBudget, Budget, estimateTokens, pool }
