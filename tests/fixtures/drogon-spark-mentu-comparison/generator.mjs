import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { DEFECTS } from './defects.mjs'
import { REFERENCE_MODULES } from './reference-solution.mjs'

export const FIXTURE_VERSION = 'drogon-spark-mentu-comparison-v1'

const BROKEN_REPLACEMENTS = Object.freeze({
  'queue-lifo': ["values.shift() ?? null", "values.pop() ?? null"],
  'parser-whitespace': ["id: id.trim(), dependsOn: depends.split(',').map((value) => value.trim()).filter(Boolean), payload: payload.trim()", "id, dependsOn: depends.split(',').filter(Boolean), payload"],
  'planner-dependency-order': ["for (const job of jobs) visit(job.id)", "for (const job of [...jobs].sort((left, right) => left.id.localeCompare(right.id))) ordered.push(job)"],
  'retry-off-by-one': ["attempt <= maxAttempts", "attempt <= maxAttempts + 1"],
  'verify-substring': ["actual === expected", "actual.includes(expected)"],
  'state-revision': ["revision: state.revision + 1", "revision: state.revision"],
  'scheduler-limit': ["concurrency: Math.max(1, Math.floor(concurrency))", "concurrency: plan.length"],
  'report-failure-count': ["result.status === 'failed'", "result.status !== 'passed'"],
  'event-duplicate': ["if (!current.includes(handler)) current.push(handler)", "current.push(handler)"],
  'artifact-order': ["return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)))", "return value"]
})

export const VISIBLE_CASES = Object.freeze([
  'config-defaults',
  'parser-trims-fields',
  'planner-orders-dependencies',
  'queue-is-fifo',
  'retry-honors-ceiling',
  'verification-is-exact',
  'state-revisions-advance',
  'scheduler-bounds-concurrency',
  'artifact-is-stable',
  'report-counts-failures',
  'events-dedupe-listeners',
  'pipeline-preserves-order'
])

export const HIDDEN_CASES = Object.freeze([
  ...Array.from({ length: 32 }, (_, index) => `hidden-edge-${String(index + 1).padStart(2, '0')}`)
])

export function visibleTestsSource() {
  return `import { normalizeOptions } from '../src/config.mjs'
import { transition, createState } from '../src/state.mjs'
import { parseJobs } from '../src/parser.mjs'
import { createQueue } from '../src/queue.mjs'
import { planJobs } from '../src/planner.mjs'
import { schedulePlan } from '../src/scheduler.mjs'
import { runWithRetry } from '../src/retry.mjs'
import { renderArtifact } from '../src/artifact.mjs'
import { verifyArtifact } from '../src/verify.mjs'
import { summarize } from '../src/report.mjs'
import { createEmitter } from '../src/events.mjs'
import { runPipeline } from '../src/index.mjs'

const cases = [
  ['config-defaults', () => {
    const options = normalizeOptions({ timeoutMs: 0, maxAttempts: 2.8 })
    if (options.timeoutMs !== 1 || options.maxAttempts !== 2) throw Error('config normalization failed')
  }],
  ['parser-trims-fields', () => {
    const [job] = parseJobs('  b |  | two  \\n')
    if (job.id !== 'b' || job.payload !== 'two') throw Error('parser boundary failed')
  }],
  ['planner-orders-dependencies', () => {
    const jobs = parseJobs('b||two\\na|b|one')
    if (planJobs(jobs).map((job) => job.id).join(',') !== 'b,a') throw Error('dependency order failed')
  }],
  ['queue-is-fifo', () => {
    const queue = createQueue(['a', 'b'])
    if (queue.next() !== 'a' || queue.next() !== 'b' || queue.next() !== null) throw Error('queue order failed')
  }],
  ['retry-honors-ceiling', async () => {
    let attempts = 0
    try { await runWithRetry(async () => { attempts += 1; throw Error('expected') }, 2) } catch {}
    if (attempts !== 2) throw Error('retry ceiling failed')
  }],
  ['verification-is-exact', () => {
    if (verifyArtifact('proof-extra', 'proof').status !== 'failed') throw Error('substring accepted')
  }],
  ['state-revisions-advance', () => {
    if (transition(createState(), { status: 'running' }).revision !== 1) throw Error('revision failed')
  }],
  ['scheduler-bounds-concurrency', () => {
    if (schedulePlan([1, 2, 3], { concurrency: 2 }).concurrency !== 2) throw Error('scheduler bound failed')
  }],
  ['artifact-is-stable', () => {
    if (!renderArtifact({ b: 1, a: 2 }).startsWith('{\\n  "a"')) throw Error('artifact order failed')
  }],
  ['report-counts-failures', () => {
    const summary = summarize([{ status: 'passed' }, { status: 'failed' }, { status: 'skipped' }])
    if (summary.failed !== 1 || summary.passed !== 1) throw Error('report count failed')
  }],
  ['events-dedupe-listeners', () => {
    const emitter = createEmitter()
    let count = 0
    const handler = () => { count += 1 }
    emitter.on('event', handler)
    emitter.on('event', handler)
    emitter.emit('event')
    if (count !== 1) throw Error('event dedupe failed')
  }],
  ['pipeline-preserves-order', async () => {
    const result = await runPipeline('b||two\\na|b|one', { maxAttempts: 1 })
    if (result.order.join(',') !== 'b,a' || result.summary.passed !== 2) throw Error('pipeline order failed')
  }]
]

let failed = 0
for (const [id, check] of cases) {
  try {
    await check()
    console.log('PASS', id)
  } catch (error) {
    failed += 1
    console.error('FAIL', id, error instanceof Error ? error.message : String(error))
  }
}
if (failed) process.exitCode = 1
`
}

export function brokenModules() {
  const modules = Object.fromEntries(Object.entries(REFERENCE_MODULES).map(([name, source]) => [name, source]))
  for (const defect of DEFECTS) {
    const [correct, broken] = BROKEN_REPLACEMENTS[defect.id]
    if (!modules[defect.module]?.includes(correct)) throw new Error(`Fixture replacement is stale: ${defect.id}`)
    modules[defect.module] = modules[defect.module].replace(correct, broken)
  }
  return modules
}

export function fixtureManifest(variant) {
  return {
    fixtureVersion: FIXTURE_VERSION,
    variant,
    moduleCount: Object.keys(REFERENCE_MODULES).length,
    defectIds: DEFECTS.map((defect) => defect.id),
    visibleCaseIds: [...VISIBLE_CASES],
    hiddenCaseIds: [...HIDDEN_CASES],
    hiddenEvaluator: 'tests/fixtures/drogon-spark-mentu-comparison/hidden-evaluator.mjs',
    referenceSolution: 'tests/fixtures/drogon-spark-mentu-comparison/reference-solution.mjs'
  }
}

export async function writeComparisonFixture(root, { variant = 'broken' } = {}) {
  const modules = variant === 'reference' ? REFERENCE_MODULES : brokenModules()
  await mkdir(path.join(root, 'src'), { recursive: true })
  await mkdir(path.join(root, 'tests'), { recursive: true })
  await writeFile(path.join(root, 'package.json'), `${JSON.stringify({ type: 'module', private: true }, null, 2)}\n`)
  for (const [name, source] of Object.entries(modules)) await writeFile(path.join(root, 'src', name), source)
  await writeFile(path.join(root, 'fixture-manifest.json'), `${JSON.stringify(fixtureManifest(variant), null, 2)}\n`)
  return { root, variant, manifest: fixtureManifest(variant), modules }
}

export async function readFixtureManifest(root) {
  return JSON.parse(await readFile(path.join(root, 'fixture-manifest.json'), 'utf8'))
}
