/**
 * Host half of the Qwen-Image studio bundle.
 *
 * Registers same-origin API routes under /api/qwen-image-studio/ that proxy
 * image generation to the OpenAI-compatible gateway of the DSH-managed model
 * chosen in the studio. Generated PNGs and a small JSON history live under
 * <home>/work/qwen-images; set QWEN_IMAGE_DIR to choose another directory.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const IMG_DIR = process.env.QWEN_IMAGE_DIR && process.env.QWEN_IMAGE_DIR.trim()
  ? path.resolve(process.env.QWEN_IMAGE_DIR.trim())
  : path.join(os.homedir(), 'work', 'qwen-images')
const HISTORY_FILE = path.join(IMG_DIR, 'history.json')
const HISTORY_CAP = 200
const REQUEST_TIMEOUT_MS = 75000

const MODEL_CACHE = new Map() // base -> { id, at }
const MODEL_CACHE_TTL_MS = 600000

/**
 * Resolve the model id for a request base: prefer the cached id, otherwise ask
 * the OpenAI-compatible server's /v1/models. Returns undefined when neither is
 * available, letting the server use its own default.
 */
async function resolveModelId(base) {
  const hit = MODEL_CACHE.get(base)
  if (hit && Date.now() - hit.at < MODEL_CACHE_TTL_MS) return hit.id
  try {
    const r = await fetch(base + '/v1/models', { signal: AbortSignal.timeout(5000) })
    const j = await r.json().catch(() => null)
    const id = j && Array.isArray(j.data) && j.data[0] && j.data[0].id
    if (id) {
      MODEL_CACHE.set(base, { id, at: Date.now() })
      return id
    }
  } catch {
    // Unreachable right now; caller still tries the request.
  }
  return hit ? hit.id : undefined
}

/** Extract the running model name from a "Model mismatch" 400 body. */
function modelMismatchFix(base, status, j) {
  if (status !== 400) return undefined
  const message = j && j.error && j.error.message ? String(j.error.message) : ''
  const m = /server is running '([^']+)'/.exec(message)
  if (!m) return undefined
  MODEL_CACHE.set(base, { id: m[1], at: Date.now() })
  return m[1]
}

async function postJson(url, payload, extraHeaders) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(extraHeaders || {}) },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  const text = await r.text().catch(() => '')
  let j = null
  try { j = text ? JSON.parse(text) : null } catch { /* non-JSON error body */ }
  return { ok: r.status >= 200 && r.status < 300, status: r.status, j, text }
}

async function postRaw(url, body, contentType, extraHeaders) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': contentType, ...(extraHeaders || {}) },
    body,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  const text = await r.text().catch(() => '')
  let j = null
  try { j = text ? JSON.parse(text) : null } catch { /* non-JSON error body */ }
  return { ok: r.status >= 200 && r.status < 300, status: r.status, j, text }
}

/** Short printable description of an upstream error response (JSON or plain text). */
function responsePreview(resp) {
  if (resp.j !== null && resp.j !== undefined) {
    const encoded = JSON.stringify(resp.j)
    if (encoded !== '{}') return encoded.slice(0, 240)
  }
  return String(resp.text || '').trim().slice(0, 240) || '{}'
}

/** Read the live pi-ai provider profile that backs one DSH-managed model route. */
function dshProviderProfile(ctx, provider) {
  const fromValue = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
    if (value.providers && typeof value.providers === 'object'
      && Object.prototype.hasOwnProperty.call(value.providers, provider)) {
      const profile = value.providers[provider]
      return profile && typeof profile === 'object' ? profile : undefined
    }
    if (value.provider === provider
      && (typeof value.baseURL === 'string' || typeof value.apiKeyEnv === 'string'
        || typeof value.api === 'string' || Array.isArray(value.models))) {
      return value
    }
    return undefined
  }

  try {
    const settings = ctx.get('settings')
    if (settings && typeof settings.describe === 'function') {
      for (const descriptor of settings.describe()) {
        const found = fromValue(descriptor && descriptor.value)
        if (found) return found
      }
    }
  } catch {
    // Settings is optional; try the config editor entry list below.
  }
  try {
    const editor = ctx.get('configEditor')
    const rows = editor && typeof editor.configuration === 'function' ? editor.configuration() : []
    for (const row of rows) {
      const entry = row && row.entry
      const name = entry && entry.options && entry.options.name
      if (typeof name !== 'string' || !name.startsWith('@deepseek-ai/dsh-llm-pi-ai')) continue
      const found = fromValue(entry.fiber && entry.fiber.effectiveConfig)
        || fromValue(row.override) || fromValue(row.inherited)
      if (found) return found
    }
  } catch {
    // No readable provider configuration.
  }
  return undefined
}

/**
 * Resolve a DSH-managed model to the gateway base URL and headers used by the
 * existing request path. `base` is the URL without its trailing /v1, because
 * the code below appends /v1/images/... itself.
 */
async function dshTarget(ctx, provider, model) {
  const profile = dshProviderProfile(ctx, provider)
  if (!profile) return { ok: false, error: `找不到 DSH 模型 ${provider} / ${model} 对应的服务商配置` }
  const api = typeof profile.api === 'string' ? profile.api : ''
  if (api && api !== 'openai-completions') {
    return { ok: false, error: `DSH 模型 ${provider} / ${model} 使用 ${api} 协议，暂不支持生图请求` }
  }
  const raw = typeof profile.baseURL === 'string' ? profile.baseURL.trim().replace(/\/+$/, '') : ''
  if (!raw) return { ok: false, error: `DSH 服务商 ${provider} 没有配置 baseURL` }
  const base = /\/v1$/i.test(raw) ? raw.slice(0, -3) : raw
  const headers = {}
  if (profile.headers && typeof profile.headers === 'object') {
    for (const [name, value] of Object.entries(profile.headers)) {
      if (typeof value === 'string') headers[name] = value
    }
  }
  const apiKeyEnv = typeof profile.apiKeyEnv === 'string' ? profile.apiKeyEnv.trim() : ''
  if (apiKeyEnv) {
    let hit
    try {
      hit = await ctx.get('credentials')?.resolve?.(apiKeyEnv)
    } catch {
      hit = undefined
    }
    if (!hit || typeof hit.value !== 'string' || hit.value.length === 0) {
      return { ok: false, error: `DSH 凭据 ${apiKeyEnv} 未配置，无法调用 ${provider} / ${model}` }
    }
    headers.Authorization = `Bearer ${hit.value}`
  }
  return { ok: true, base, model, headers }
}

/** Enumerate the models DSH currently manages through its registered LLM adapters. */
async function listDshModels(ctx) {
  const models = []
  try {
    const llm = ctx.get('llm')
    if (!llm) return models
    const providers = await llm.listProviders()
    for (const p of providers || []) {
      try {
        const infos = await llm.listModels(p.id)
        for (const m of infos || []) {
          models.push({ provider: p.id, id: m.id, name: m.name || m.id })
        }
      } catch {
        // This provider's catalog is unavailable; the other providers still list.
      }
    }
  } catch {
    // No LLM service in this composition.
  }
  return models
}

async function handleModels(ctx) {
  return json(200, { ok: true, models: await listDshModels(ctx) })
}

function json(status, value) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}

function readHistory() {
  try {
    const parsed = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function appendHistory(entry) {
  try {
    fs.mkdirSync(IMG_DIR, { recursive: true })
    const next = [entry, ...readHistory()].slice(0, HISTORY_CAP)
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(next, null, 1))
  } catch {
    // History is best-effort; generation itself already succeeded.
  }
}

/** Delete one history entry and its PNG file. Missing files are treated as already deleted. */
async function handleDelete(request) {
  let body
  try {
    body = await request.json()
  } catch {
    return json(400, { ok: false, error: '请求体不是合法 JSON' })
  }
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!/^[A-Za-z0-9._-]+\.png$/.test(name)) {
    return json(400, { ok: false, error: '非法文件名' })
  }
  const imgDir = path.resolve(IMG_DIR)
  const filePath = path.join(imgDir, name)
  if (!filePath.startsWith(imgDir + path.sep)) {
    return json(400, { ok: false, error: '非法路径' })
  }

  const before = readHistory()
  const next = before.filter(entry => !entry || entry.file !== name)
  let removedFile = false
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath)
      removedFile = true
    }
  } catch (error) {
    return json(500, { ok: false, error: '删除图片文件失败: ' + (error && error.message ? error.message : error) })
  }
  try {
    if (next.length !== before.length) {
      fs.writeFileSync(HISTORY_FILE, JSON.stringify(next, null, 1))
    }
  } catch (error) {
    return json(500, { ok: false, error: '删除历史记录失败: ' + (error && error.message ? error.message : error) })
  }
  return json(200, { ok: true, removedHistory: next.length !== before.length, removedFile, entries: next })
}

async function handleGenerate(ctx, request) {
  let body
  try {
    body = await request.json()
  } catch {
    return json(400, { ok: false, error: '请求体不是合法 JSON' })
  }
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt) return json(400, { ok: false, error: 'prompt 不能为空' })

  // The selected DSH-managed model owns the request. The legacy custom-endpoint
  // path below is only used when no DSH model is supplied.
  const provider = typeof body.provider === 'string' ? body.provider.trim() : ''
  const selectedModelId = typeof body.modelId === 'string' ? body.modelId.trim() : ''
  let target
  if (provider || selectedModelId) {
    if (!provider || !selectedModelId) return json(400, { ok: false, error: '缺少 DSH 模型信息' })
    target = await dshTarget(ctx, provider, selectedModelId)
    if (!target.ok) return json(400, { ok: false, error: target.error })
    MODEL_CACHE.set(target.base, { id: target.model, at: Date.now() })
  }
  let custom = typeof body.endpoint === 'string' ? body.endpoint.trim().replace(/\/+$/, '') : ''
  if (custom && !/^https?:\/\/\S+$/i.test(custom)) custom = ''
  const bases = []
  if (target) bases.push(target.base)
  else if (custom) bases.push(custom)
  const sourceLabel = target ? `${provider} / ${target.model}` : ''

  const started = Date.now()
  let lastError = ''
  for (const base of bases) {
    try {
      const modelId = await resolveModelId(base)
      const payload = { prompt, n: 1 }
      if (modelId) payload.model = modelId
      payload.size = /^\d{2,4}x\d{2,4}$/.test(String(body.size || '')) ? body.size : '768x768'
      if (Number.isInteger(body.steps) && body.steps >= 1 && body.steps <= 200) {
        payload.num_inference_steps = body.steps
      }
      if (Number.isInteger(body.seed)) payload.seed = body.seed
      if (typeof body.negativePrompt === 'string' && body.negativePrompt.trim()) {
        payload.negative_prompt = body.negativePrompt.trim()
      }
      const extraHeaders = target && base === target.base ? target.headers : undefined
      let resp = await postJson(base + '/v1/images/generations', payload, extraHeaders)
      const fixed = modelMismatchFix(base, resp.status, resp.j)
      if (fixed) {
        payload.model = fixed
        resp = await postJson(base + '/v1/images/generations', payload, extraHeaders)
      }
      const j = resp.j
      const b64 = j && Array.isArray(j.data) && j.data[0] && j.data[0].b64_json
      if (!resp.ok || !b64) {
        lastError = `${sourceLabel || base}: HTTP ${resp.status} ${responsePreview(resp)}`
        continue
      }
      const elapsedMs = Date.now() - started
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const fileName = `qwen-${stamp}-${Math.random().toString(36).slice(2, 7)}.png`
      fs.mkdirSync(IMG_DIR, { recursive: true })
      const filePath = path.join(IMG_DIR, fileName)
      fs.writeFileSync(filePath, Buffer.from(b64, 'base64'))
      appendHistory({
        time: Date.now(),
        mode: 't2i',
        prompt,
        size: payload.size,
        steps: payload.num_inference_steps ?? null,
        seed: payload.seed ?? null,
        file: fileName,
        ms: elapsedMs,
      })
      return json(200, {
        ok: true,
        image: {
          dataUrl: `data:image/png;base64,${b64}`,
          fileName,
          size: payload.size,
          elapsedMs,
          endpoint: base,
        },
        savedPath: filePath,
      })
    } catch (error) {
      lastError = `${sourceLabel || base}: ${error && error.message ? error.message : error}`
    }
  }
  return json(502, { ok: false, error: '所有 Qwen-Image 端点都失败了;最后错误: ' + lastError })
}

function handleHistory() {
  return json(200, { ok: true, entries: readHistory(), imageDir: IMG_DIR })
}

/** Build a multipart/form-data body without dependencies. */
function buildMultipart(fields, files) {
  const boundary = '----qwen-studio-' + Math.random().toString(36).slice(2)
  const parts = []
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`))
  }
  for (const f of files) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${f.name}"; filename="${f.filename}"\r\nContent-Type: ${f.type}\r\n\r\n`))
    parts.push(Buffer.from(f.data))
    parts.push(Buffer.from('\r\n'))
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`))
  return { body: Buffer.concat(parts), contentType: 'multipart/form-data; boundary=' + boundary }
}

async function handleEdit(ctx, request) {
  let body
  try {
    body = await request.json()
  } catch {
    return json(400, { ok: false, error: '请求体不是合法 JSON' })
  }
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt) return json(400, { ok: false, error: 'prompt 不能为空' })

  const raw = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : ''
  if (!raw) return json(400, { ok: false, error: '缺少原图(imageBase64)' })
  const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([\s\S]+)$/.exec(raw)
  const mime = m ? m[1] : 'image/png'
  const b64 = m ? m[2] : raw
  let sourceBytes
  try {
    sourceBytes = Buffer.from(b64, 'base64')
  } catch {
    return json(400, { ok: false, error: '原图 base64 无法解码' })
  }
  if (sourceBytes.length === 0) return json(400, { ok: false, error: '原图内容为空' })
  if (sourceBytes.length > 24 * 1024 * 1024) return json(400, { ok: false, error: '原图超过 24MB 限制' })

  const ext = mime === 'image/jpeg' || mime === 'image/jpg' ? '.jpg' : mime === 'image/webp' ? '.webp' : '.png'
  const sourceFile = [{ name: 'image', filename: 'source' + ext, type: mime, data: sourceBytes }]

  // The selected DSH-managed model owns the request. The legacy custom-endpoint
  // path below is only used when no DSH model is supplied.
  const provider = typeof body.provider === 'string' ? body.provider.trim() : ''
  const selectedModelId = typeof body.modelId === 'string' ? body.modelId.trim() : ''
  let target
  if (provider || selectedModelId) {
    if (!provider || !selectedModelId) return json(400, { ok: false, error: '缺少 DSH 模型信息' })
    target = await dshTarget(ctx, provider, selectedModelId)
    if (!target.ok) return json(400, { ok: false, error: target.error })
    MODEL_CACHE.set(target.base, { id: target.model, at: Date.now() })
  }
  let custom = typeof body.endpoint === 'string' ? body.endpoint.trim().replace(/\/+$/, '') : ''
  if (custom && !/^https?:\/\/\S+$/i.test(custom)) custom = ''
  const bases = []
  if (target) bases.push(target.base)
  else if (custom) bases.push(custom)
  const sourceLabel = target ? `${provider} / ${target.model}` : ''

  const started = Date.now()
  let lastError = ''
  for (const base of bases) {
    try {
      const modelId = await resolveModelId(base)
      const fields = { prompt, n: 1 }
      if (modelId) fields.model = modelId
      if (/^\d{2,4}x\d{2,4}$/.test(String(body.size || ''))) fields.size = body.size
      if (Number.isInteger(body.steps) && body.steps >= 1 && body.steps <= 200) {
        fields.num_inference_steps = body.steps
      }
      if (Number.isInteger(body.seed)) fields.seed = body.seed
      if (typeof body.negativePrompt === 'string' && body.negativePrompt.trim()) {
        fields.negative_prompt = body.negativePrompt.trim()
      }
      if (typeof body.strength === 'number' && body.strength > 0 && body.strength <= 1) {
        fields.strength = body.strength
      }
      const first = buildMultipart(fields, sourceFile)
      const extraHeaders = target && base === target.base ? target.headers : undefined
      let resp = await postRaw(base + '/v1/images/edits', first.body, first.contentType, extraHeaders)
      const fixed = modelMismatchFix(base, resp.status, resp.j)
      if (fixed) {
        fields.model = fixed
        const retry = buildMultipart(fields, sourceFile)
        resp = await postRaw(base + '/v1/images/edits', retry.body, retry.contentType, extraHeaders)
      }
      const j = resp.j
      const b64out = j && Array.isArray(j.data) && j.data[0] && j.data[0].b64_json
      if (!resp.ok || !b64out) {
        lastError = `${sourceLabel || base}: HTTP ${resp.status} ${responsePreview(resp)}`
        continue
      }
      const elapsedMs = Date.now() - started
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const fileName = `qwen-edit-${stamp}-${Math.random().toString(36).slice(2, 7)}.png`
      fs.mkdirSync(IMG_DIR, { recursive: true })
      const filePath = path.join(IMG_DIR, fileName)
      fs.writeFileSync(filePath, Buffer.from(b64out, 'base64'))
      appendHistory({
        time: Date.now(),
        mode: 'i2i',
        prompt,
        size: fields.size ?? null,
        steps: fields.num_inference_steps ?? null,
        seed: fields.seed ?? null,
        strength: fields.strength ?? null,
        src: typeof body.sourceName === 'string' ? body.sourceName : null,
        file: fileName,
        ms: elapsedMs,
      })
      return json(200, {
        ok: true,
        image: {
          dataUrl: `data:image/png;base64,${b64out}`,
          fileName,
          size: fields.size ?? 'auto',
          elapsedMs,
          endpoint: base,
        },
        savedPath: filePath,
      })
    } catch (error) {
      lastError = `${sourceLabel || base}: ${error && error.message ? error.message : error}`
    }
  }
  if (/HTTP (404|405|501)\b/.test(lastError)) {
    return json(502, {
      ok: false,
      error: '图生图失败：当前所选模型的服务商没有提供图像编辑接口（/images/edits 未提供）。该服务商只支持文生图，请改用「文生图」，或改选支持图像编辑的服务商。最后错误: ' + lastError,
    })
  }
  return json(502, { ok: false, error: '所有 Qwen-Image 端点都失败了;最后错误: ' + lastError })
}

function handleFile(request) {
  const url = new URL(request.url)
  const name = url.searchParams.get('name') || ''
  if (!/^[A-Za-z0-9._-]+\.png$/.test(name)) {
    return json(400, { ok: false, error: '非法文件名' })
  }
  const imgDir = path.resolve(IMG_DIR)
  const filePath = path.join(imgDir, name)
  if (!filePath.startsWith(imgDir + path.sep)) {
    return json(400, { ok: false, error: '非法路径' })
  }
  try {
    const bytes = fs.readFileSync(filePath)
    return new Response(bytes, {
      status: 200,
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400, immutable' },
    })
  } catch {
    return json(404, { ok: false, error: '文件不存在' })
  }
}

// Routes register on ctx.connection.fetch, so wait for that service on cold start.
export const inject = ['connection']

export function apply(ctx) {
  const connection = ctx.get('connection')
  if (!connection || !connection.fetch || typeof connection.fetch.register !== 'function') {
    ctx.logger?.warn?.('qwen-image-studio: connection service unavailable, routes not registered')
    return
  }
  const registerRoute = (route, label) => ctx.effect(
    () => connection.fetch.register(route),
    label,
  )
  registerRoute({
      path: '/api/qwen-image-studio/generate',
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: request => handleGenerate(ctx, request),
    }, 'qwen-image-studio: generate route')
  registerRoute({
      path: '/api/qwen-image-studio/edit',
      methods: ['POST'],
      requestBody: 'streaming',
      fetch: request => handleEdit(ctx, request),
    }, 'qwen-image-studio: edit route')
  registerRoute({
      path: '/api/qwen-image-studio/models',
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: () => handleModels(ctx),
    }, 'qwen-image-studio: models route')
  registerRoute({
      path: '/api/qwen-image-studio/delete',
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handleDelete,
    }, 'qwen-image-studio: delete route')
  registerRoute({
      path: '/api/qwen-image-studio/history',
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: handleHistory,
    }, 'qwen-image-studio: history route')
  registerRoute({
      path: '/api/qwen-image-studio/file',
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: handleFile,
    }, 'qwen-image-studio: file route')
}
