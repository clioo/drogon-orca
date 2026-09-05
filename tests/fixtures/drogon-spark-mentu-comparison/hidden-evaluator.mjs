import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { HIDDEN_CASES, VISIBLE_CASES } from './generator.mjs'

async function load(root, name) {
  return import(`${pathToFileURL(path.join(root, 'src', name)).href}?evaluator=${Date.now()}-${Math.random()}`)
}

async function expectedFailure(task) {
  try {
    await task()
    return false
  } catch {
    return true
  }
}

export async function evaluateFixture(root) {
  const [config, state, parser, queue, planner, scheduler, retry, artifact, verify, report, events, index] = await Promise.all([
    load(root, 'config.mjs'),
    load(root, 'state.mjs'),
    load(root, 'parser.mjs'),
    load(root, 'queue.mjs'),
    load(root, 'planner.mjs'),
    load(root, 'scheduler.mjs'),
    load(root, 'retry.mjs'),
    load(root, 'artifact.mjs'),
    load(root, 'verify.mjs'),
    load(root, 'report.mjs'),
    load(root, 'events.mjs'),
    load(root, 'index.mjs')
  ])
  const cases = []
  const check = async (id, task) => {
    try {
      await task()
      cases.push({ id, status: 'passed' })
    } catch (error) {
      cases.push({ id, status: 'failed', error: String(error) })
    }
  }
  await check('config-defaults', () => {
    const options = config.normalizeOptions({ timeoutMs: 0, maxAttempts: 2.8 })
    if (options.timeoutMs !== 1 || options.maxAttempts !== 2) throw new Error('config normalization failed')
  })
  await check('parser-trims-fields', () => {
    const [job] = parser.parseJobs('  b |  | two  \n')
    if (job.id !== 'b' || job.payload !== 'two') throw new Error('parser boundary failed')
  })
  await check('planner-orders-dependencies', () => {
    const jobs = parser.parseJobs('b||two\na|b|one')
    if (planner.planJobs(jobs).map((job) => job.id).join(',') !== 'b,a') throw new Error('dependency order failed')
  })
  await check('queue-is-fifo', () => {
    const values = queue.createQueue(['a', 'b'])
    if (values.next() !== 'a' || values.next() !== 'b' || values.next() !== null) throw new Error('queue order failed')
  })
  await check('retry-honors-ceiling', async () => {
    let attempts = 0
    if (!(await expectedFailure(() => retry.runWithRetry(async () => { attempts += 1; throw new Error('no') }, 2)))) throw new Error('retry unexpectedly passed')
    if (attempts !== 2) throw new Error(`retry count ${attempts}`)
  })
  await check('verification-is-exact', () => {
    if (verify.verifyArtifact('proof-extra', 'proof').status !== 'failed') throw new Error('substring accepted')
  })
  await check('state-revisions-advance', () => {
    const next = state.transition(state.createState(), { status: 'running' })
    if (next.revision !== 1) throw new Error('revision did not advance')
  })
  await check('scheduler-bounds-concurrency', () => {
    const scheduled = scheduler.schedulePlan([1, 2, 3], { concurrency: 2 })
    if (scheduled.concurrency !== 2) throw new Error('scheduler ignored bound')
  })
  await check('artifact-is-stable', () => {
    if (!artifact.renderArtifact({ b: 1, a: 2 }).startsWith('{\n  "a"')) throw new Error('artifact order is unstable')
  })
  await check('report-counts-failures', () => {
    const summary = report.summarize([{ status: 'passed' }, { status: 'failed' }, { status: 'skipped' }])
    if (summary.failed !== 1 || summary.passed !== 1) throw new Error('report counts are wrong')
  })
  await check('events-dedupe-listeners', () => {
    const emitter = events.createEmitter()
    let count = 0
    const handler = () => { count += 1 }
    emitter.on('event', handler)
    emitter.on('event', handler)
    emitter.emit('event')
    if (count !== 1) throw new Error('duplicate listener delivered')
  })
  await check('pipeline-preserves-order', async () => {
    const result = await index.runPipeline('b||two\na|b|one', { maxAttempts: 1 })
    if (result.order.join(',') !== 'b,a' || result.summary.passed !== 2) throw new Error('pipeline order failed')
  })

  const hiddenChecks = [
    () => config.normalizeOptions({ concurrency: 0 }).concurrency === 1,
    () => parser.parseJobs('\n a| |one \n').length === 1,
    () => planner.planJobs(parser.parseJobs('root||x\nchild|root|y')).map((job) => job.id).join(',') === 'root,child',
    () => queue.createQueue([]).size() === 0,
    async () => (await retry.runWithRetry(async (attempt) => attempt, 1)).attempts === 1,
    () => verify.verifyArtifact('same', 'same').status === 'passed',
    () => state.transition(state.createState(), { status: 'complete' }).events.length === 1,
    () => scheduler.schedulePlan([], { concurrency: 8 }).concurrency === 8,
    () => artifact.renderArtifact({ a: { z: 1 }, b: 2 }).includes('"a"'),
    () => report.summarize([]).failed === 0,
    () => {
      const emitter = events.createEmitter()
      let calls = 0
      const off = emitter.on('x', () => { calls += 1 })
      off()
      emitter.emit('x')
      return calls === 0
    },
    async () => (await index.runPipeline('a||one')).state.revision === 2,
    () => parser.parseJobs('id|a,b|payload')[0].dependsOn.join(',') === 'a,b',
    () => planner.planJobs(parser.parseJobs('a||one')).length === 1,
    () => queue.createQueue(['only']).next() === 'only',
    async () => (await retry.runWithRetry(async () => 'ok', 3)).value === 'ok',
    () => verify.verifyArtifact('', '').status === 'passed',
    () => state.createState().status === 'pending',
    () => scheduler.schedulePlan([1], { concurrency: 2 }).plan.length === 1,
    () => artifact.renderArtifact({ a: 1 }).endsWith('\n'),
    () => report.summarize([{ status: 'failed' }]).total === 1,
    () => {
      const emitter = events.createEmitter()
      let calls = 0
      emitter.on('x', () => { calls += 1 })
      emitter.emit('x')
      return calls === 1
    },
    async () => (await index.runPipeline('a||one')).results[0].payload === 'one',
    () => config.normalizeOptions({ maxAttempts: 4 }).maxAttempts === 4,
    () => parser.parseJobs('a||one\nb|a|two').every((job) => job.id),
    () => planner.planJobs(parser.parseJobs('a||one\nb|a|two'))[1].id === 'b',
    () => queue.createQueue(['a', 'b']).size() === 2,
    async () => (await retry.runWithRetry(async () => 'ok', 2)).attempts === 1,
    () => verify.verifyArtifact('x', 'y').status === 'failed',
    () => state.transition(state.createState(), { status: 'running' }).revision === 1,
    () => scheduler.schedulePlan([1, 2], { concurrency: 1 }).concurrency === 1,
    () => artifact.renderArtifact({ b: 2, a: 1 }) === artifact.renderArtifact({ a: 1, b: 2 })
  ]
  for (const [index, task] of hiddenChecks.entries()) await check(HIDDEN_CASES[index], async () => { if (!(await task())) throw new Error('hidden invariant failed') })
  return {
    passed: cases.filter((entry) => entry.status === 'passed').length,
    failed: cases.filter((entry) => entry.status === 'failed').length,
    visibleTotal: VISIBLE_CASES.length,
    hiddenTotal: HIDDEN_CASES.length,
    cases,
    allPassed: cases.every((entry) => entry.status === 'passed')
  }
}
