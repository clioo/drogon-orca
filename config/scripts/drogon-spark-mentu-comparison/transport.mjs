import http from 'node:http'
import crypto from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  assertComparisonBudgetSnapshot,
  BudgetViolation,
  createComparisonBudget
} from './budget.mjs'
import { configuredSparkEndpoint } from '../drogon-mentu-session/spark-endpoint.mjs'

async function readBody(request, limit) {
  const parts = []
  let size = 0
  for await (const part of request) {
    size += part.length
    if (size > limit) {
      throw new BudgetViolation('input', 'Comparison request input is too large.')
    }
    parts.push(part)
  }
  return Buffer.concat(parts)
}

function writeJson(response, status, value) {
  const body = Buffer.from(JSON.stringify(value))
  response.writeHead(status, { 'content-type': 'application/json', 'content-length': body.length })
  response.end(body)
}

function loadLedger(ledgerPath) {
  if (!ledgerPath) {
    return { receipts: [], reservations: [], startedAt: null }
  }
  try {
    const value = JSON.parse(readFileSync(ledgerPath, 'utf8'))
    if (!Array.isArray(value.receipts) || !Array.isArray(value.reservations)) {
      throw new Error('invalid comparison budget ledger')
    }
    return value
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return { receipts: [], reservations: [], startedAt: null }
    }
    throw error
  }
}

export async function startComparisonProxy({
  upstreamBaseUrl,
  upstreamApiKey,
  model,
  policy,
  host = '127.0.0.1',
  ledgerPath = null
}) {
  if (!upstreamApiKey) {
    throw new Error('Comparison forwarding requires an explicit API key.')
  }
  const upstream = configuredSparkEndpoint(upstreamBaseUrl)
  const secret = crypto.randomBytes(24).toString('hex')
  const ledger = loadLedger(ledgerPath)
  if (ledgerPath) {
    mkdirSync(path.dirname(ledgerPath), { recursive: true })
  }
  ledger.startedAt ??= Date.now()
  const saveLedger = () => {
    if (ledgerPath) {
      writeFileSync(ledgerPath, `${JSON.stringify(ledger, null, 2)}\n`)
    }
  }
  const restoredReservations = ledger.reservations.map((entry) => ({
    ...entry,
    status: 'interrupted',
    usage: { known: false, promptTokens: null, completionTokens: null, totalTokens: null }
  }))
  const budget = createComparisonBudget(policy, {
    startedAt: ledger.startedAt,
    initialReceipts: [...ledger.receipts, ...restoredReservations],
    onAdmission: (reservation) => {
      ledger.reservations.push(reservation)
      saveLedger()
    },
    onReceipt: (receipt) => {
      ledger.reservations = ledger.reservations.filter(
        (entry) => entry.requestId !== receipt.requestId
      )
      ledger.receipts.push(receipt)
      saveLedger()
    }
  })
  saveLedger()
  const endpoint = (pathName) => new URL(`${upstream.toString()}${pathName}`)
  const server = http.createServer(async (request, response) => {
    try {
      const pathName = new URL(request.url ?? '/', `http://${host}`).pathname
      if (!['/health', '/v1/models', '/v1/chat/completions'].includes(pathName)) {
        return writeJson(response, 404, { error: 'path-not-allowlisted' })
      }
      if (pathName === '/v1/chat/completions') {
        if (request.method !== 'POST' || request.headers.authorization !== `Bearer ${secret}`) {
          return writeJson(response, 403, { error: 'transport-authentication-required' })
        }
        const raw = await readBody(request, policy.maxRequestInputBytes)
        const payload = JSON.parse(raw.toString('utf8'))
        const admission = budget.admit({
          arm: request.headers['x-drogon-comparison-arm']?.toString(),
          requestId: request.headers['x-drogon-attempt-id']?.toString() || crypto.randomUUID(),
          model: payload.model,
          provider: request.headers['x-drogon-provider']?.toString() || policy.provider,
          inputBytes: raw.length,
          outputTokens: payload.max_tokens ?? payload.max_completion_tokens
        })
        let status = 'unknown'
        let usage
        try {
          const forwarded = await fetch(endpoint('/v1/chat/completions'), {
            method: 'POST',
            headers: {
              authorization: `Bearer ${upstreamApiKey}`,
              'content-type': 'application/json'
            },
            body: raw,
            redirect: 'error'
          })
          const text = await forwarded.text()
          status = forwarded.ok ? 'forwarded' : `upstream-${forwarded.status}`
          try {
            usage = JSON.parse(text).usage
          } catch {
            usage = undefined
          }
          response.writeHead(forwarded.status, {
            'content-type': forwarded.headers.get('content-type') ?? 'application/json',
            'content-length': Buffer.byteLength(text)
          })
          response.end(text)
        } catch {
          status = 'transport-error'
          writeJson(response, 502, { error: 'configured-spark-forward-failed' })
        } finally {
          admission.finish({ status, usage })
        }
        return
      }
      const forwarded = await fetch(endpoint(pathName), {
        headers: { authorization: `Bearer ${upstreamApiKey}` },
        redirect: 'error'
      })
      const text = await forwarded.text()
      response.writeHead(forwarded.status, {
        'content-type': forwarded.headers.get('content-type') ?? 'application/json',
        'content-length': Buffer.byteLength(text)
      })
      response.end(text)
    } catch (error) {
      writeJson(response, error instanceof BudgetViolation ? 429 : 400, {
        error: error.code ?? 'comparison-request-rejected'
      })
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, host, resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Comparison proxy did not bind a TCP port.')
  }
  const baseUrl = `http://${host}:${address.port}`
  return {
    baseUrl,
    secret,
    client: (arm) => ({
      async health() {
        return fetch(`${baseUrl}/health`)
      },
      async models() {
        return fetch(`${baseUrl}/v1/models`)
      },
      async chat(messages, requestId = crypto.randomUUID()) {
        return fetch(`${baseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${secret}`,
            'content-type': 'application/json',
            'x-drogon-provider': policy.provider,
            'x-drogon-comparison-arm': arm,
            'x-drogon-attempt-id': requestId
          },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: policy.maxOutputTokens,
            stream: false
          }),
          redirect: 'error'
        })
      }
    }),
    snapshot: () => ({
      ...assertComparisonBudgetSnapshot(budget.snapshot(), policy),
      ledgerPath,
      upstreamEndpoint: `${upstream.origin}${upstream.pathname}`
    }),
    close: () => new Promise((resolve) => server.close(() => resolve()))
  }
}
