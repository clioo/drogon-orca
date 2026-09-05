import http from 'node:http'
import crypto from 'node:crypto'
import { BudgetViolation, assertBudgetSnapshot, createBudgetController } from './budget.mjs'
import { configuredSparkEndpoint } from './spark-endpoint.mjs'

function localUrl(value, label) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error(`${label} must be an absolute HTTP URL.`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${label} must use HTTP or HTTPS.`)
  }
  if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
    throw new Error(`${label} must be loopback-only; cloud endpoints are refused.`)
  }
  url.pathname = url.pathname.replace(/\/$/, '')
  return url
}

function endpoint(base, suffix) {
  const url = new URL(base.toString())
  url.pathname = `${url.pathname}${suffix}`
  return url
}

async function readBody(request, limit) {
  const chunks = []
  let bytes = 0
  for await (const chunk of request) {
    bytes += chunk.length
    if (bytes > limit) {
      throw new BudgetViolation('request-input', 'The request input exceeds the per-request byte limit.')
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

function parseResponseText(text, contentType) {
  const trimmed = text.trim()
  if (!trimmed) {
    return { value: null, usage: null }
  }
  try {
    const value = JSON.parse(trimmed)
    return { value, usage: value?.usage ?? null }
  } catch {
    if (!contentType.includes('text/event-stream')) {
      return { value: trimmed, usage: null }
    }
  }
  let value = null
  let usage = null
  for (const line of trimmed.split(/\r?\n/)) {
    if (!line.startsWith('data:')) {
      continue
    }
    const payload = line.slice(5).trim()
    if (payload === '[DONE]') {
      continue
    }
    try {
      value = JSON.parse(payload)
      usage = value?.usage ?? usage
    } catch {
      // The proxy preserves the upstream stream; malformed event data has unknown usage.
    }
  }
  return { value, usage }
}

function responseHeaders(response) {
  const headers = {}
  for (const [name, value] of response.headers) {
    if (['content-type', 'cache-control'].includes(name.toLowerCase())) {
      headers[name] = value
    }
  }
  return headers
}

function jsonResponse(response, status, value) {
  const bytes = Buffer.from(JSON.stringify(value))
  response.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'content-length': bytes.length
  })
  response.end(bytes)
}

async function forward(upstream, pathName, { method, headers, body, deadlineMs }) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), deadlineMs)
  try {
    return await fetch(endpoint(upstream, pathName), {
      method,
      headers,
      body,
      redirect: 'error',
      signal: controller.signal
    })
  } finally {
    clearTimeout(timeout)
  }
}

export async function startCountedSparkProxy({
  upstreamBaseUrl,
  upstreamApiKey,
  model,
  policy,
  host = '127.0.0.1',
  port = 0,
  serverSecret = crypto.randomBytes(24).toString('hex'),
  startedAt
}) {
  if (model !== policy.model) {
    throw new Error('The counted Spark proxy must use the exact approved model.')
  }
  if (!upstreamApiKey) {
    throw new Error('The counted Spark proxy requires an explicit upstream API key.')
  }
  const upstream = configuredSparkEndpoint(upstreamBaseUrl)
  const budget = createBudgetController(policy, { startedAt })
  const requestLog = []
  const server = http.createServer(async (request, response) => {
    let requestPath = null
    const requestAttemptId = request.headers['x-drogon-attempt-id']?.toString() || null
    try {
      const requestUrl = new URL(request.url ?? '/', `http://${host}`)
      requestPath = requestUrl.pathname
      if (requestUrl.pathname === '/__drogon_transport__/snapshot' && request.method === 'GET') {
        if (request.headers.authorization !== `Bearer ${serverSecret}`) {
          jsonResponse(response, 403, { error: 'forbidden' })
          return
        }
        jsonResponse(response, 200, { ...budget.snapshot(), requestLog })
        return
      }
      if (requestUrl.pathname !== '/health' && requestUrl.pathname !== '/v1/models' && requestUrl.pathname !== policy.allowedInferencePath) {
        jsonResponse(response, 404, { error: 'path-not-allowlisted' })
        return
      }
      if (requestUrl.pathname === policy.allowedInferencePath && request.method === 'POST') {
        if (request.headers.authorization !== `Bearer ${serverSecret}`) {
          jsonResponse(response, 403, { error: 'transport-authentication-required' })
          return
        }
        const rawBody = await readBody(request, policy.maxRequestInputBytes)
        let payload
        try {
          payload = JSON.parse(rawBody.toString('utf8'))
        } catch {
          jsonResponse(response, 400, { error: 'invalid-json' })
          return
        }
        const maxOutputTokens = payload.max_tokens ?? payload.max_completion_tokens
        const attemptId = requestAttemptId || crypto.randomUUID()
        const admission = budget.beginAttempt({
          requestId: attemptId,
          provider: request.headers['x-drogon-provider']?.toString() || 'spark',
          model: payload.model,
          targetUrl: `http://127.0.0.1${policy.allowedInferencePath}`,
          input: rawBody.length,
          maxOutputTokens,
          retryOf: request.headers['x-drogon-retry-of']?.toString() || null
        })
        let status = 'unknown'
        let usage
        try {
          const upstreamResponse = await forward(upstream, policy.allowedInferencePath, {
            method: 'POST',
            headers: {
              authorization: `Bearer ${upstreamApiKey}`,
              'content-type': 'application/json',
              accept: request.headers.accept?.toString() || 'application/json'
            },
            body: rawBody,
            deadlineMs: policy.deadlineMs
          })
          const contentType = upstreamResponse.headers.get('content-type') ?? ''
          const text = await upstreamResponse.text()
          const parsed = parseResponseText(text, contentType)
          usage = parsed.usage
          status = upstreamResponse.ok ? 'forwarded' : `upstream-${upstreamResponse.status}`
          requestLog.push({
            attemptId,
            status,
            upstreamStatus: upstreamResponse.status,
            upstreamEndpoint: `${upstream.origin}${upstream.pathname}${policy.allowedInferencePath}`,
            usageKnown: usage !== null,
            inputBytes: rawBody.length,
            at: new Date().toISOString()
          })
          const responseBody = Buffer.from(text)
          response.writeHead(upstreamResponse.status, {
            ...responseHeaders(upstreamResponse),
            'content-length': responseBody.length
          })
          response.end(responseBody)
        } catch (error) {
          status = 'transport-error'
          requestLog.push({
            attemptId,
            status,
            upstreamEndpoint: `${upstream.origin}${upstream.pathname}${policy.allowedInferencePath}`,
            usageKnown: false,
            inputBytes: rawBody.length,
            at: new Date().toISOString()
          })
          jsonResponse(response, 502, { error: 'configured-spark-forward-failed' })
        } finally {
          admission.finish({ status, usage })
        }
        return
      }
      const upstreamResponse = await forward(upstream, requestUrl.pathname, {
        method: request.method,
        headers: {
          authorization: `Bearer ${upstreamApiKey}`,
          accept: 'application/json'
        },
        body: undefined,
        deadlineMs: policy.deadlineMs
      })
      const text = await upstreamResponse.text()
      response.writeHead(upstreamResponse.status, {
        ...responseHeaders(upstreamResponse),
        'content-length': Buffer.byteLength(text)
      })
      response.end(text)
    } catch (error) {
      if (requestPath === policy.allowedInferencePath && request.method === 'POST') {
        requestLog.push({ attemptId: requestAttemptId, status: 'rejected', reason: error.code ?? 'transport-rejected', at: new Date().toISOString() })
      }
      const status = error instanceof BudgetViolation ? 429 : 500
      jsonResponse(response, status, { error: error.code ?? 'transport-rejected' })
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('The counted Spark proxy did not receive a TCP address.')
  }
  const baseUrl = `http://${host}:${address.port}`
  return {
    baseUrl,
    clientSecret: serverSecret,
    snapshot: () => {
      const snapshot = budget.snapshot()
      assertBudgetSnapshot(snapshot, policy)
      return { ...snapshot, upstreamEndpoint: `${upstream.origin}${upstream.pathname}`, requestLog: [...requestLog] }
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
    server
  }
}

export function createProxyClient({ baseUrl, clientSecret, model, provider = 'spark' }) {
  const base = localUrl(baseUrl, 'counted proxy URL')
  if (model === undefined) {
    throw new Error('A model is required for the counted proxy client.')
  }
  async function get(pathName) {
    const response = await fetch(endpoint(base, pathName), {
      method: 'GET',
      headers: { accept: 'application/json' },
      redirect: 'error'
    })
    return { response, text: await response.text() }
  }
  return {
    async health() {
      return get('/health')
    },
    async models() {
      return get('/v1/models')
    },
    async chat(messages, { requestId = crypto.randomUUID(), maxOutputTokens = 256 } = {}) {
      const body = JSON.stringify({ model, messages, max_tokens: maxOutputTokens, stream: false })
      const response = await fetch(endpoint(base, '/v1/chat/completions'), {
        method: 'POST',
        headers: {
          authorization: `Bearer ${clientSecret}`,
          'content-type': 'application/json',
          'x-drogon-provider': provider,
          'x-drogon-attempt-id': requestId
        },
        body,
        redirect: 'error'
      })
      return { response, text: await response.text() }
    }
  }
}
