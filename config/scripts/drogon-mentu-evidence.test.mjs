import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises'
import {
  buildTreeDigest,
  sourceTreeDigest,
  readManifest,
  verifyManifest,
  createAttempt,
  verifyArtifactHashes
} from './drogon-mentu-session/evidence.mjs'
import { startCountedSparkProxy, createProxyClient } from './drogon-mentu-session/spark-proxy.mjs'
import { SESSION_POLICY, DETERMINISTIC_CASES } from './drogon-mentu-session/policy.mjs'
import { configuredSparkEndpoint } from './drogon-mentu-session/spark-endpoint.mjs'
import {
  latestManifest,
  verifyDeterministic,
  verifyClosingReport
} from './drogon-mentu-session/report-verification.mjs'
import { acceptsEvidenceRevision } from './drogon-mentu-session/evidence-source-revision.mjs'
import { archiveRecordedSource } from './drogon-spark-mentu-comparison/recorded-source.mjs'

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-evidence-audit-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  for (const name of ['src', 'config', 'tests', 'out', 'dist', 'reports']) {
    await mkdir(path.join(root, name))
  }
  await writeFile(path.join(root, 'package.json'), '{}')
  await writeFile(path.join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n')
  await writeFile(path.join(root, 'out', 'app.js'), 'version-one')
  return root
}

test('build fingerprint changes when the rendered application changes', async (t) => {
  const root = await fixture(t)
  const before = await buildTreeDigest(root)
  await writeFile(path.join(root, 'out', 'app.js'), 'version-two')
  const after = await buildTreeDigest(root)
  assert.notEqual(before, after)
})

test('acceptance permits a descendant evidence report, never source or recipe changes', async (t) => {
  const root = await fixture(t)
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  git('init', '-q')
  git('config', 'user.name', 'Evidence fixture')
  git('config', 'user.email', 'fixture@example.invalid')
  git('config', 'commit.gpgsign', 'false')
  git('add', '.')
  git('commit', '-qm', 'Tested source')
  await mkdir(path.join(root, '.mentu'), { recursive: true })
  await writeFile(path.join(root, '.mentu/mentu-runtime-lock.json'), '{}')
  // The archive contract requires the same tracked inputs as a real acceptance run.
  for (const file of ['src/app.ts', 'config/build.mjs', 'tests/input.mjs']) {
    await writeFile(path.join(root, file), 'tested input\n')
  }
  git('add', '.')
  git('commit', '-qm', 'Archive inputs')
  const archivedHead = git('rev-parse', 'HEAD')
  const archivedDigest = await sourceTreeDigest(root)
  assert.equal(await acceptsEvidenceRevision(root, archivedHead), true)
  assert.equal(await acceptsEvidenceRevision(root, null), false)
  await mkdir(path.join(root, '.mentu/reports'), { recursive: true })
  await writeFile(path.join(root, '.mentu/reports/readiness.md'), 'Reviewed actual evidence.\n')
  git('add', '.')
  git('commit', '-qm', 'Evidence review')
  assert.equal(await acceptsEvidenceRevision(root, archivedHead), true)
  await writeFile(path.join(root, 'src/app.ts'), 'different tested source\n')
  git('add', '.')
  git('commit', '-qm', 'Source change')
  assert.equal(await acceptsEvidenceRevision(root, archivedHead), false)
  const snapshot = await archiveRecordedSource(root, archivedHead)
  try {
    assert.equal(snapshot.treeDigest, archivedDigest)
    assert.notEqual(snapshot.treeDigest, await sourceTreeDigest(root))
    assert.equal(git('rev-parse', 'HEAD') === archivedHead, false)
  } finally {
    await snapshot.cleanup()
  }
  await assert.rejects(archiveRecordedSource(root, 'HEAD'), /exact committed source revision/)
  const beforeRecipe = git('rev-parse', 'HEAD')
  await mkdir(path.join(root, '.mentu/recipes'), { recursive: true })
  await writeFile(path.join(root, '.mentu/recipes/changed.json'), '{}')
  git('add', '.')
  git('commit', '-qm', 'Recipe change')
  assert.equal(await acceptsEvidenceRevision(root, beforeRecipe), false)
  assert.equal(await acceptsEvidenceRevision(root, 'f'.repeat(40)), false)
})

test('source fingerprint ignores only compiler bookkeeping, not build inputs', async (t) => {
  const root = await fixture(t)
  const before = await sourceTreeDigest(root)
  for (const name of ['node', 'tc.cli', 'tc.web', 'web']) {
    await writeFile(path.join(root, 'config', `tsconfig.${name}.tsbuildinfo`), 'compiler cache')
  }
  assert.equal(await sourceTreeDigest(root), before)
  for (const name of ['src/app.ts', 'config/tsconfig.node.json', 'tests/new.test.ts']) {
    const previous = await sourceTreeDigest(root)
    await writeFile(path.join(root, name), 'changed input')
    assert.notEqual(await sourceTreeDigest(root), previous, name)
  }
  const previous = await sourceTreeDigest(root)
  await mkdir(path.join(root, '.mentu'))
  await writeFile(path.join(root, '.mentu/mentu-runtime-lock.json'), '{"revision":"new"}')
  assert.notEqual(await sourceTreeDigest(root), previous, 'compiled runtime identity')
})

test('all case labels alone cannot prove a completed acceptance run', async (t) => {
  const root = await fixture(t)
  const reportRoot = path.join(root, 'reports')
  const manifest = {
    schemaVersion: 1,
    phase: 'deterministic',
    status: 'PASSED',
    attemptId: 'assertions-without-execution',
    createdAt: 'not-a-timestamp',
    updatedAt: 'not-a-timestamp',
    evidenceRoot: reportRoot,
    source: { treeDigest: await sourceTreeDigest(root) },
    build: { paths: ['out', 'dist'], treeDigest: await buildTreeDigest(root) },
    cases: DETERMINISTIC_CASES.map((id) => ({ id, status: 'passed' })),
    commands: [],
    artifacts: [],
    actualRunIds: []
  }
  const failures = await verifyManifest(manifest, {
    root,
    reportRoot,
    requiredCases: DETERMINISTIC_CASES,
    expectedPhase: 'deterministic',
    expectedStatus: 'PASSED',
    requireBuild: true
  })
  assert.ok(failures.length > 0, 'must reject missing execution evidence and invalid dates')
})

test('manifest reader does not call an undefined boundary function', async () => {
  await assert.rejects(
    readManifest('/not-an-evidence-manifest.json'),
    (error) => error.name !== 'ReferenceError'
  )
})

test('configured Tailscale Spark can be the upstream without any inference', async (t) => {
  const proxy = await startCountedSparkProxy({
    upstreamBaseUrl: 'http://100.85.64.21:9292/v1',
    upstreamApiKey: 'local',
    model: SESSION_POLICY.model,
    policy: SESSION_POLICY
  })
  t.after(() => proxy.close())
  assert.equal(proxy.snapshot().attempts, 0)
})

test('OpenAI-compatible base path is resolved only once', async (t) => {
  const paths = []
  const upstream = http.createServer((request, response) => {
    paths.push(request.url)
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ data: [{ id: SESSION_POLICY.model }] }))
  })
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve))
  t.after(
    () =>
      new Promise((resolve) => {
        upstream.closeAllConnections()
        upstream.close(resolve)
      })
  )
  const proxy = await startCountedSparkProxy({
    upstreamBaseUrl: `http://127.0.0.1:${upstream.address().port}/v1`,
    upstreamApiKey: 'fixture',
    model: SESSION_POLICY.model,
    policy: SESSION_POLICY
  })
  t.after(() => {
    proxy.server.closeAllConnections()
    return proxy.close()
  })
  const response = await fetch(`${proxy.baseUrl}/v1/models`)
  assert.equal(response.status, 200)
  assert.deepEqual(paths, ['/v1/models'])
})

test('provided proxy client reaches its documented models route', async (t) => {
  const upstream = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ data: [{ id: SESSION_POLICY.model }] }))
  })
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve))
  t.after(
    () =>
      new Promise((resolve) => {
        upstream.closeAllConnections()
        upstream.close(resolve)
      })
  )
  const proxy = await startCountedSparkProxy({
    upstreamBaseUrl: `http://127.0.0.1:${upstream.address().port}`,
    upstreamApiKey: 'fixture',
    model: SESSION_POLICY.model,
    policy: SESSION_POLICY
  })
  t.after(() => {
    proxy.server.closeAllConnections()
    return proxy.close()
  })
  const client = createProxyClient({ ...proxy, model: SESSION_POLICY.model })
  const result = await client.models()
  assert.equal(result.response.status, 200, result.text)
})

async function fabricatedAttempt(t) {
  const root = await fixture(t)
  const reportRoot = path.join(root, 'reports')
  const attempt = await createAttempt({ root, reportRoot, phase: 'deterministic' })
  for (const id of DETERMINISTIC_CASES) {
    await attempt.caseResult(id, 'passed')
  }
  const placeholder = path.join(attempt.attemptRoot, 'placeholder.txt')
  await writeFile(placeholder, 'This is not execution evidence.')
  await attempt.artifact('placeholder', placeholder)
  await attempt.finalize('PASSED')
  return { root, reportRoot, attempt, placeholder }
}

test('the recipe readiness report takes precedence over a previous manual closing summary', async (t) => {
  const { root, reportRoot } = await fabricatedAttempt(t)
  const readiness = path.join(root, '.mentu/reports/session-mentu-readiness.md')
  await mkdir(path.dirname(readiness), { recursive: true })
  await writeFile(readiness, 'deterministic: FAIL\nlive: FAIL\n')
  await writeFile(
    path.join(reportRoot, 'closing-report.json'),
    JSON.stringify({ claims: { deterministic: 'PASSED', live: 'PASSED' } })
  )
  const result = await verifyClosingReport({ root, reportRoot })
  assert.equal(result.ok, false)
  assert.equal(result.report, readiness)
  assert.equal(result.claims.deterministic, 'FAIL')
  assert.equal(result.claims.live, 'FAIL')
})

test('one arbitrary artifact and all labels cannot replace execution receipts', async (t) => {
  const { root, reportRoot, attempt } = await fabricatedAttempt(t)
  const failures = await verifyManifest(attempt.manifest, {
    root,
    reportRoot,
    requiredCases: DETERMINISTIC_CASES,
    requireBuild: true,
    expectedPhase: 'deterministic',
    expectedStatus: 'PASSED'
  })
  assert.ok(failures.length, 'valid timestamps and case labels cannot replace command evidence')
})

test('finalization preserves run IDs already recorded by the real E2E phase', async (t) => {
  const { attempt } = await fabricatedAttempt(t)
  attempt.manifest.actualRunIds.push('run_REAL_FIXTURE_ID')
  await attempt.finalize('PASSED')
  assert.deepEqual(attempt.manifest.actualRunIds, ['run_REAL_FIXTURE_ID'])
})

test('finalize records the default out build path unchanged', async (t) => {
  const { attempt } = await fabricatedAttempt(t)
  await attempt.finalize('PASSED')
  assert.deepEqual(attempt.manifest.build.paths, ['out'])
})

test('finalize records explicit empty build paths instead of relabeling them as out', async (t) => {
  const { attempt } = await fabricatedAttempt(t)
  await attempt.finalize('PASSED', { buildPaths: [] })
  assert.deepEqual(attempt.manifest.build.paths, [])
  assert.notEqual(attempt.manifest.build.treeDigest, null)
})

test('command summaries disclose truncation and retain bounded redacted output artifacts', async (t) => {
  const { attempt, reportRoot } = await fabricatedAttempt(t)
  const stdout = `${'x'.repeat(6000)}\nAuthorization: Bearer fixture-private-key\nfinal result`
  await attempt.command({
    command: ['fixture'],
    exitCode: 0,
    stdout,
    stderr: 'error',
    stdoutTruncated: false,
    stderrTruncated: true
  })
  const command = attempt.manifest.commands.at(-1)
  assert.equal(command.stdoutTruncated, true)
  assert.equal(command.stderrTruncated, true)
  assert.match(command.stdout, /output truncated/)
  assert.equal(command.stdoutCapture.truncated, false)
  assert.equal(command.stderrCapture.truncated, true)
  const fullOutput = await readFile(
    path.join(attempt.attemptRoot, command.stdoutCapture.path),
    'utf8'
  )
  assert.ok(fullOutput.endsWith('final result'))
  assert.ok(!fullOutput.includes('fixture-private-key'))
  assert.deepEqual(await verifyArtifactHashes(attempt.manifest, { reportRoot }), [])
  await attempt.command({ command: ['large-fixture'], stdout: 'y'.repeat(300_000) })
  const bounded = attempt.manifest.commands.at(-1)
  assert.equal(bounded.stdoutCapture.truncated, true)
  assert.ok(
    (await readFile(path.join(attempt.attemptRoot, bounded.stdoutCapture.path))).length < 263_000
  )
})

test('an artifact symlink cannot borrow coordinator data from outside the evidence directory', async (t) => {
  const { root, reportRoot, attempt, placeholder } = await fabricatedAttempt(t)
  const outside = path.join(root, 'outside.txt')
  await writeFile(outside, await readFile(placeholder))
  await rm(placeholder)
  await symlink(outside, placeholder)
  const failures = await verifyArtifactHashes(attempt.manifest, { reportRoot })
  assert.ok(failures.length, 'lexical containment is insufficient for evidence symlinks')
})

test('a malformed latest attempt must not resurrect an older pass', async (t) => {
  const { reportRoot, attempt } = await fabricatedAttempt(t)
  const corruptRoot = path.join(reportRoot, 'deterministic', 'attempt-99999999999999999-latest')
  await mkdir(corruptRoot)
  await writeFile(path.join(corruptRoot, 'manifest.json'), '{unfinished')
  const candidate = await latestManifest(reportRoot, 'deterministic').catch(() => null)
  assert.notEqual(candidate?.path, path.join(attempt.attemptRoot, 'manifest.json'))
})

test('deterministic verifier cannot return passed alongside its inference failure', async (t) => {
  const { root, reportRoot, attempt } = await fabricatedAttempt(t)
  attempt.manifest.policy = SESSION_POLICY
  attempt.manifest.exactVersions = { mentu: '0.4.0', pi: '0.84.1' }
  await attempt.command({ command: ['synthetic-unit-fixture'], exitCode: 0 })
  await attempt.finalize('PASSED', { inference: { attempts: 1 } })
  assert.deepEqual(
    await verifyManifest(attempt.manifest, {
      root,
      reportRoot,
      requiredCases: DETERMINISTIC_CASES,
      requireBuild: true,
      expectedPolicy: SESSION_POLICY,
      expectedPhase: 'deterministic',
      expectedStatus: 'PASSED'
    }),
    []
  )
  const result = await verifyDeterministic({ root, reportRoot })
  assert.equal(result.status, 'FAILED')
  assert.equal(result.ok, false)
})

test('case details cannot override the authoritative id or result', async (t) => {
  const { attempt } = await fabricatedAttempt(t)
  await attempt.caseResult('truthful-case', 'failed', { id: 'wrong-case', status: 'passed' })
  assert.equal(
    attempt.manifest.cases.find((entry) => entry.id === 'truthful-case').status,
    'failed'
  )
  assert.equal(
    attempt.manifest.cases.some((entry) => entry.id === 'wrong-case'),
    false
  )
})

test('artifact registration refuses out-of-bound symlinks before hashing', async (t) => {
  const { root, attempt } = await fabricatedAttempt(t)
  const outside = path.join(root, 'outside-source.txt')
  const link = path.join(attempt.attemptRoot, 'linked.txt')
  await writeFile(outside, 'not evidence')
  await symlink(outside, link)
  await assert.rejects(attempt.artifact('untrusted-link', link), /escapes/)
})

test('an IPv6-looking public hostname is not a private Spark address', () => {
  for (const host of ['fc-provider.example', 'fd-provider.example']) {
    assert.throws(() => configuredSparkEndpoint(`https://${host}`), /private/)
  }
  assert.equal(configuredSparkEndpoint('http://[fd00::1]:9292/v1').hostname, '[fd00::1]')
})
