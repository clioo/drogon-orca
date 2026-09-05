import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { runBounded } from './drogon-mentu-session/bounded-process.mjs'

export const SPARK_MODEL = 'qwen3.6-35b-a3b-nvfp4-fast'
const UPSTREAM = 'http://100.85.64.21:9292/v1'
const REPORT_ROOT = path.resolve(import.meta.dirname, '../../.mentu/reports/local-workers')

export function workerArguments({ cwd, baseUrl }) {
  const route = new URL(baseUrl)
  assert.equal(route.hostname, '127.0.0.1')
  assert.equal(route.protocol, 'http:')
  const provider = `{name="DGX Spark",base_url=${JSON.stringify(baseUrl)},env_key="DGX_WORKER_PROXY_KEY",requires_openai_auth=false,wire_api="responses",supports_websockets=false,request_max_retries=0,stream_max_retries=0,stream_idle_timeout_ms=180000}`
  const config = {
    model_provider: '"dgx_spark"',
    'model_providers.dgx_spark': provider,
    model_context_window: '131072',
    model_supports_reasoning_summaries: 'false',
    model_reasoning_summary: '"none"',
    web_search: '"disabled"',
    'features.multi_agent': 'false',
    'otel.exporter': '"none"',
    'otel.trace_exporter': '"none"',
    'otel.metrics_exporter': '"none"',
    'sandbox_workspace_write.network_access': 'false'
  }
  return [
    'exec',
    '--ignore-user-config',
    '--ephemeral',
    '--skip-git-repo-check',
    '--model',
    SPARK_MODEL,
    '--sandbox',
    'workspace-write',
    '--cd',
    cwd,
    '--json',
    '--color',
    'never',
    ...Object.entries(config).flatMap(([k, v]) => ['-c', `${k}=${v}`]),
    '-'
  ]
}

function responseUsage(body) {
  let usage = null
  for (const line of body.split('\n')) {
    if (!line.startsWith('data:')) {
      continue
    }
    try {
      const event = JSON.parse(line.slice(5).trim())
      if (event.response?.usage) {
        usage = event.response.usage
      }
    } catch {
      /* Non-JSON SSE terminators carry no usage. */
    }
  }
  try {
    usage ??= JSON.parse(body).usage ?? null
  } catch {
    /* Streaming response. */
  }
  return usage
}

export async function runLocalWorker({ cwd, prompt, timeoutMs = 600000 }) {
  cwd = await realpath(cwd)
  assert.ok(prompt.trim())
  const report = path.join(REPORT_ROOT, `attempt-${Date.now()}-${crypto.randomUUID()}`)
  await mkdir(report, { recursive: true, mode: 0o700 })
  const receipts = []
  const secret = crypto.randomBytes(24).toString('hex')
  const upstreamKey = process.env.DGX_SPARK_API_KEY || 'local'
  const save = (name, value) =>
    writeFile(path.join(report, name), JSON.stringify(value, null, 2), { mode: 0o600 })
  const catalogResponse = await fetch(`${UPSTREAM}/models`, {
    headers: { authorization: `Bearer ${upstreamKey}` },
    signal: AbortSignal.timeout(12000),
    redirect: 'error'
  })
  assert.equal(catalogResponse.status, 200)
  const catalog = await catalogResponse.json()
  assert.ok(catalog.data?.some((model) => model.id === SPARK_MODEL))
  await save('catalog.json', catalog)
  const server = http.createServer(async (req, res) => {
    const route = req.url
    if (
      req.headers.authorization !== `Bearer ${secret}` ||
      !(
        (req.method === 'GET' && route === '/v1/models') ||
        (req.method === 'POST' && route === '/v1/responses')
      )
    ) {
      res.writeHead(403).end('Local worker route denied')
      return
    }
    let receipt
    try {
      const chunks = []
      let bytes = 0
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes > 4 * 1024 * 1024) {
          throw new Error('Worker request exceeds 4 MiB')
        }
        chunks.push(chunk)
      }
      const body = Buffer.concat(chunks)
      if (req.method === 'POST') {
        assert.equal(JSON.parse(body).model, SPARK_MODEL)
      }
      receipt = {
        route,
        method: req.method,
        model: req.method === 'POST' ? SPARK_MODEL : null,
        startedAt: new Date().toISOString(),
        inputBytes: bytes,
        usage: null
      }
      receipts.push(receipt)
      await save('requests.json', receipts)
      const upstream = await fetch(`${UPSTREAM}${route.slice(3)}`, {
        method: req.method,
        headers: { authorization: `Bearer ${upstreamKey}`, 'content-type': 'application/json' },
        ...(req.method === 'POST' ? { body } : {}),
        redirect: 'error',
        signal: AbortSignal.timeout(180000)
      })
      receipt.status = upstream.status
      res.writeHead(upstream.status, {
        'content-type': upstream.headers.get('content-type') || 'application/json'
      })
      const responseChunks = []
      let responseBytes = 0
      for await (const chunk of upstream.body) {
        responseBytes += chunk.length
        if (responseBytes > 16 * 1024 * 1024) {
          throw new Error('Worker response exceeds 16 MiB')
        }
        responseChunks.push(Buffer.from(chunk))
        res.write(chunk)
      }
      receipt.usage = responseUsage(Buffer.concat(responseChunks).toString('utf8'))
      receipt.finishedAt = new Date().toISOString()
      await save('requests.json', receipts)
      res.end()
    } catch (error) {
      if (receipt) {
        receipt.error = String(error)
        await save('requests.json', receipts)
      }
      if (!res.headersSent) {
        res.writeHead(502)
      }
      res.end('Local Spark worker request failed')
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const args = workerArguments({ cwd, baseUrl: `http://127.0.0.1:${server.address().port}/v1` })
  await save('invocation.json', {
    cwd,
    args,
    upstream: UPSTREAM,
    model: SPARK_MODEL,
    fallback: false
  })
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !/(API.?KEY|TOKEN|SECRET|PASSWORD|AUTH|CREDENTIAL)/i.test(name)
    )
  )
  env.DGX_WORKER_PROXY_KEY = secret
  env.RUST_LOG = 'error'
  let result
  try {
    result = await runBounded('codex', args, {
      cwd,
      env,
      input: prompt,
      timeoutMs,
      maxOutputBytes: 4 * 1024 * 1024
    })
    await writeFile(path.join(report, 'events.jsonl'), result.stdout, { mode: 0o600 })
    await writeFile(path.join(report, 'stderr.txt'), result.stderr, { mode: 0o600 })
    const events = result.stdout.split('\n').flatMap((line) => {
      try {
        return [JSON.parse(line)]
      } catch {
        return []
      }
    })
    const calls = receipts.filter((r) => r.method === 'POST')
    const known =
      calls.length > 0 && calls.every((r) => Number.isSafeInteger(r.usage?.total_tokens))
    const summary = {
      report,
      model: SPARK_MODEL,
      upstream: UPSTREAM,
      exitCode: result.exitCode,
      timedOut: result.timedOut,
      completed:
        events.some((e) => e.type === 'turn.completed') &&
        !events.some((e) => e.type === 'turn.failed'),
      requests: calls.length,
      totalTokens: known ? calls.reduce((sum, r) => sum + r.usage.total_tokens, 0) : null,
      unknownUsageRequests: calls.filter((r) => !r.usage).length,
      toolCalls: events.filter(
        (e) =>
          e.type === 'item.completed' && ['command_execution', 'file_change'].includes(e.item?.type)
      ).length,
      finalText:
        events.findLast((e) => e.type === 'item.completed' && e.item?.type === 'agent_message')
          ?.item?.text ?? null
    }
    await save('result.json', summary)
    return summary
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [cwd, promptFile] = process.argv.slice(2)
  if (!cwd || !promptFile) {
    throw new Error('Usage: node drogon-local-codex-worker.mjs WORKSPACE PROMPT_FILE')
  }
  const result = await runLocalWorker({ cwd, prompt: await readFile(promptFile, 'utf8') })
  console.log(JSON.stringify(result, null, 2))
  if (!result.completed || result.exitCode !== 0 || result.requests === 0) {
    process.exitCode = 1
  }
}
