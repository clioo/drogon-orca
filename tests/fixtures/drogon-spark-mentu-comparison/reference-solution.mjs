export const REFERENCE_MODULES = Object.freeze({
  'config.mjs': `export function normalizeOptions(input = {}) {
  const timeoutMs = Number(input.timeoutMs)
  const maxAttempts = Number(input.maxAttempts)
  return {
    timeoutMs: Number.isFinite(timeoutMs) ? Math.max(1, timeoutMs) : 1000,
    maxAttempts: Number.isFinite(maxAttempts) ? Math.max(1, Math.floor(maxAttempts)) : 1,
    concurrency: Number.isFinite(Number(input.concurrency)) ? Math.max(1, Math.floor(Number(input.concurrency))) : 1
  }
}
`,
  'state.mjs': `export function createState() { return { status: 'pending', revision: 0, events: [] } }
export function transition(state, event) {
  return { ...state, status: event.status ?? state.status, revision: state.revision + 1, events: [...state.events, event] }
}
`,
  'parser.mjs': `export function parseJobs(text) {
  return String(text).split(/\\r?\\n/).filter((line) => line.trim()).map((line) => {
    const [id, depends = '', payload = ''] = line.split('|')
    return { id: id.trim(), dependsOn: depends.split(',').map((value) => value.trim()).filter(Boolean), payload: payload.trim() }
  })
}
`,
  'queue.mjs': `export function createQueue(items) {
  const values = [...items]
  return { next: () => values.shift() ?? null, hasNext: () => values.length > 0, size: () => values.length }
}
`,
  'planner.mjs': `export function planJobs(jobs) {
  const byId = new Map(jobs.map((job) => [job.id, job]))
  const visiting = new Set()
  const visited = new Set()
  const ordered = []
  function visit(id) {
    if (visiting.has(id)) throw new Error('dependency cycle')
    if (visited.has(id)) return
    const job = byId.get(id)
    if (!job) throw new Error('unknown dependency: ' + id)
    visiting.add(id)
    for (const dependency of job.dependsOn) visit(dependency)
    visiting.delete(id)
    visited.add(id)
    ordered.push(job)
  }
  for (const job of jobs) visit(job.id)
  return ordered
}
`,
  'scheduler.mjs': `export function schedulePlan(plan, { concurrency = 1 } = {}) {
  return { plan: [...plan], concurrency: Math.max(1, Math.floor(concurrency)) }
}
`,
  'retry.mjs': `export async function runWithRetry(task, maxAttempts = 1) {
  let lastError
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try { return { value: await task(attempt), attempts: attempt } } catch (error) { lastError = error }
  }
  throw lastError
}
`,
  'artifact.mjs': `function sortKeys(key, value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)))
}
export function renderArtifact(value) { return JSON.stringify(value, sortKeys, 2) + '\\n' }
`,
  'verify.mjs': `export function verifyArtifact(actual, expected) {
  return { status: actual === expected ? 'passed' : 'failed', expected, actual }
}
`,
  'report.mjs': `export function summarize(results) {
  return { total: results.length, passed: results.filter((result) => result.status === 'passed').length, failed: results.filter((result) => result.status === 'failed').length }
}
`,
  'events.mjs': `export function createEmitter() {
  const listeners = new Map()
  return {
    on(name, handler) {
      const current = listeners.get(name) ?? []
      if (!current.includes(handler)) current.push(handler)
      listeners.set(name, current)
      return () => listeners.set(name, (listeners.get(name) ?? []).filter((entry) => entry !== handler))
    },
    emit(name, value) { for (const handler of listeners.get(name) ?? []) handler(value) }
  }
}
`,
  'index.mjs': `import { normalizeOptions } from './config.mjs'
import { createState, transition } from './state.mjs'
import { parseJobs } from './parser.mjs'
import { createQueue } from './queue.mjs'
import { planJobs } from './planner.mjs'
import { schedulePlan } from './scheduler.mjs'
import { runWithRetry } from './retry.mjs'
import { renderArtifact } from './artifact.mjs'
import { summarize } from './report.mjs'
export async function runPipeline(text, inputOptions = {}) {
  const options = normalizeOptions(inputOptions)
  const scheduled = schedulePlan(planJobs(parseJobs(text)), options)
  const queue = createQueue(scheduled.plan)
  let state = createState()
  const results = []
  while (queue.hasNext()) {
    const job = queue.next()
    const outcome = await runWithRetry(async () => job.payload, options.maxAttempts)
    results.push({ id: job.id, status: 'passed', payload: outcome.value, attempts: outcome.attempts })
    state = transition(state, { status: 'running', id: job.id })
  }
  state = transition(state, { status: 'complete' })
  return { order: results.map((result) => result.id), results, summary: summarize(results), state, artifact: renderArtifact({ results, summary: summarize(results) }) }
}
`,
  'cli.mjs': `import { runPipeline } from './index.mjs'
export async function runCli(text, options) { return runPipeline(text, options) }
`
})
