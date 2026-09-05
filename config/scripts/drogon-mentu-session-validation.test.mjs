import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { runValidationCommand } from './drogon-mentu-session-validation.mjs'
import {
  assertBudgetSnapshot,
  BudgetViolation,
  createBudgetController,
  mergeUniqueUsageReceipts
} from './drogon-mentu-session/budget.mjs'
import {
  validateApprovalAdmission,
  validateEvidenceContract,
  validateRecipeDocument,
  validateTransportPolicy,
  validateVerificationRecovery,
  stableDigest
} from './drogon-mentu-session/contract-validation.mjs'
import {
  buildTreeDigest,
  createAttempt,
  sourceTreeDigest
} from './drogon-mentu-session/evidence.mjs'
import {
  buildPiModelsConfig,
  buildPiSandboxProfile,
  buildPiChildEnvironment,
  readPiIsolationContract,
  stripProviderCredentials,
  assertPiUsesApprovedAdapter,
  validatePiProfileDirectory
} from './drogon-mentu-session/pi-isolation.mjs'
import {
  DETERMINISTIC_CASES,
  SESSION_POLICY,
  assertSessionPolicy
} from './drogon-mentu-session/policy.mjs'
import { readRuntimeLock, resolveApprovedRuntime } from './drogon-mentu-session/runtime.mjs'
import { configuredSparkEndpoint } from './drogon-mentu-session/spark-endpoint.mjs'

test('keeps the live policy pinned to the approved external controls', () => {
  assertSessionPolicy()
  assert.equal(SESSION_POLICY.maxRequests, 16)
  assert.equal(SESSION_POLICY.maxConcurrent, 1)
  assert.equal(SESSION_POLICY.maxRetries, 0)
  assert.equal(SESSION_POLICY.maxOutputTokens, 2048)
  assert.equal(SESSION_POLICY.maxRequestInputBytes, 64 * 1024)
  assert.equal(SESSION_POLICY.maxCumulativeInputBytes, 1024 * 1024)
  assert.equal(SESSION_POLICY.model, 'qwen3.6-35b-a3b-nvfp4-fast')
  assert.equal(DETERMINISTIC_CASES.length, 16)
})

test('exposes every validation command without executing a phase during import', () => {
  assert.equal(typeof runValidationCommand, 'function')
})

test('refuses wrong models, providers, endpoints, retries, and output caps before forwarding', () => {
  const controller = createBudgetController(SESSION_POLICY, { id: () => 'attempt-1' })
  let forwarded = 0
  const forward = (input) => {
    const admission = controller.beginAttempt(input)
    forwarded += 1
    admission.finish({ status: 'forwarded' })
  }
  const valid = {
    provider: 'spark',
    model: SESSION_POLICY.model,
    targetUrl: 'http://127.0.0.1:8000/v1/chat/completions',
    input: 100,
    maxOutputTokens: 128
  }
  forward(valid)
  for (const input of [
    { ...valid, requestId: 'wrong-model', model: 'other' },
    { ...valid, requestId: 'wrong-provider', provider: 'anthropic' },
    {
      ...valid,
      requestId: 'wrong-endpoint',
      targetUrl: 'https://api.example.test/v1/chat/completions'
    },
    { ...valid, requestId: 'retry', retryOf: 'attempt-1' },
    { ...valid, requestId: 'too-many-output', maxOutputTokens: 2049 }
  ]) {
    assert.throws(() => forward(input), BudgetViolation)
  }
  assert.equal(forwarded, 1)
})

test('enforces input, cumulative, concurrency, duplicate, and count limits', () => {
  const small = { ...SESSION_POLICY, maxRequests: 2, maxCumulativeInputBytes: 150 }
  const controller = createBudgetController(small)
  const common = {
    provider: 'spark',
    model: small.model,
    targetUrl: 'http://localhost:1/v1/chat/completions',
    maxOutputTokens: 1
  }
  const first = controller.beginAttempt({ ...common, requestId: 'a', input: 100 })
  assert.throws(
    () => controller.beginAttempt({ ...common, requestId: 'b', input: 1 }),
    (error) => error.code === 'concurrency'
  )
  first.finish({ status: 'forwarded' })
  assert.throws(
    () => controller.beginAttempt({ ...common, requestId: 'a', input: 1 }),
    (error) => error.code === 'duplicate'
  )
  assert.throws(
    () => controller.beginAttempt({ ...common, requestId: 'b', input: 51 }),
    (error) => error.code === 'cumulative-input'
  )
  const second = controller.beginAttempt({ ...common, requestId: 'b', input: 50 })
  second.finish({ status: 'forwarded' })
  assert.throws(
    () => controller.beginAttempt({ ...common, requestId: 'c', input: 1 }),
    (error) => error.code === 'request-count'
  )
  assertBudgetSnapshot(controller.snapshot(), small)
})

test('keeps missing usage unknown and de-duplicates parent and child receipts', () => {
  const controller = createBudgetController(SESSION_POLICY)
  const common = {
    provider: 'spark',
    model: SESSION_POLICY.model,
    targetUrl: 'http://localhost:1/v1/chat/completions',
    input: 10,
    maxOutputTokens: 1
  }
  const first = controller.beginAttempt({ ...common, requestId: 'same' })
  first.finish({ status: 'forwarded' })
  const snapshot = controller.snapshot()
  assert.equal(snapshot.unknownUsageAttempts, 1)
  assert.equal(snapshot.usage.totalTokens, null)
  const merged = mergeUniqueUsageReceipts(snapshot, { receipts: [{ ...snapshot.receipts[0] }] })
  assert.equal(merged.attempts, 1)
  assert.equal(merged.usage.totalTokens, null)
})

test('validates recipe graphs, evidence ownership, recovery, and approval content', () => {
  const valid = {
    name: 'fixture',
    steps: [
      { label: 'a' },
      { label: 'b', depends_on: ['a'], allowed_tools: ['read'], max_output_tokens: 10 }
    ],
    x_unknown: true
  }
  assert.deepEqual(validateRecipeDocument(valid), [])
  assert.match(
    validateRecipeDocument({ ...valid, steps: [{ label: 'a', depends_on: ['a'] }] }).join('\n'),
    /cycle/
  )
  assert.match(
    validateEvidenceContract({
      runId: 'run_a',
      hostStatus: 'live',
      usage: { known: false, totalTokens: null },
      steps: [{ attempts: [{ attemptId: 'a' }] }],
      parentSummaryAttemptIds: [],
      recovery: { automaticRetry: false, resumePreservedFailedAttempt: true }
    }).join('\n'),
    /^$/
  )
  assert.deepEqual(
    validateVerificationRecovery({
      first: { verification: { status: 'failed' } },
      retry: { kind: 'explicit-ui-retry', verification: { status: 'passed' }, lifetimeAttempts: 2 },
      artifact: { preservedBeforeRetry: true, beforeHash: 'a', hash: 'b' }
    }),
    []
  )
  assert.match(
    validateApprovalAdmission({
      review: { bindingDigest: 'old' },
      approval: { bindingDigest: 'old' },
      currentBindingDigest: 'new',
      currentRoute: { api: 'http' }
    }).join('\n'),
    /stale|HTTP/
  )
})

test('rejects non-loopback transport and preserves exact route checks', () => {
  assert.deepEqual(
    validateTransportPolicy(
      {
        endpoint: 'https://api.example.test/v1/chat/completions',
        provider: 'spark',
        model: SESSION_POLICY.model,
        outputTokens: 1,
        inputBytes: 1
      },
      SESSION_POLICY
    ).includes('transport endpoint is not loopback'),
    true
  )
  assert.deepEqual(
    validateTransportPolicy(
      {
        endpoint: 'http://127.0.0.1:1/v1/chat/completions',
        provider: 'spark',
        model: SESSION_POLICY.model,
        retry: true,
        outputTokens: 1,
        inputBytes: 1
      },
      SESSION_POLICY
    ).includes('retry was admitted'),
    true
  )
})

test('allows only an explicit private Spark upstream while keeping the child transport loopback', () => {
  assert.equal(configuredSparkEndpoint('http://100.85.64.21:9292').hostname, '100.85.64.21')
  assert.throws(
    () => configuredSparkEndpoint('https://api.example.test'),
    /private.*Spark endpoint/
  )
})

test('formalizes the approved Pi profile and strips ambient provider credentials', () => {
  const environment = stripProviderCredentials({
    HOME: '/home/test',
    OPENAI_API_KEY: 'secret',
    ANTHROPIC_AUTH_TOKEN: 'secret',
    AWS_ACCESS_KEY_ID: 'secret',
    GOOGLE_APPLICATION_CREDENTIALS: '/private/credentials.json',
    DROGON_SPARK_UPSTREAM_URL: 'http://100.85.64.21:9292',
    PATH: '/bin',
    SAFE: 'yes'
  })
  assert.equal(environment.OPENAI_API_KEY, undefined)
  assert.equal(environment.AWS_ACCESS_KEY_ID, undefined)
  assert.equal(environment.GOOGLE_APPLICATION_CREDENTIALS, undefined)
  assert.equal(environment.DROGON_SPARK_UPSTREAM_URL, undefined)
  assert.equal(environment.SAFE, 'yes')
  const models = buildPiModelsConfig({
    proxyBaseUrl: 'http://127.0.0.1:1234',
    model: SESSION_POLICY.model
  })
  assert.equal(models.providers.spark.api, 'openai-completions')
  assert.equal(models.providers.spark.models[0].id, SESSION_POLICY.model)
  const profile = buildPiSandboxProfile({
    piRoot: '/pi',
    solverRoot: '/solver',
    profileDirectory: '/tmp/mentu-pi-uuid',
    proxyPort: 1234
  })
  assert.match(profile, /deny default/)
  assert.match(profile, /same-sandbox/)
  assert.match(profile, /localhost:1234/)
  assertPiUsesApprovedAdapter({ api: 'pi' })
  assert.throws(() => assertPiUsesApprovedAdapter({ api: 'http' }), /native Pi adapter/)
})

test('uses the locked runtime and cancellation prerequisite evidence', async () => {
  const lock = await readRuntimeLock()
  assert.equal(lock.revision, 'b72a1203d46c1d930be1aead65388ddfbe9a8fc4')
  assert.match(lock.pi_scope, /no inference_budget subsystem or embedded gateway/)
  const runtime = await resolveApprovedRuntime()
  assert.equal(runtime.revision, lock.revision)
  const prototype = await readPiIsolationContract()
  assert.match(prototype.sha256, /^[0-9a-f]{64}$/)
})

test('creates fresh bounded evidence with no secret or private prompt payload', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-harness-evidence-'))
  const reportRoot = path.join(root, 'reports')
  await mkdir(path.join(root, 'src'))
  await writeFile(path.join(root, 'package.json'), '{}')
  await writeFile(path.join(root, 'pnpm-lock.yaml'), '')
  await writeFile(path.join(root, 'src', 'index.js'), 'export const value = 1')
  await mkdir(path.join(root, 'out'))
  await writeFile(path.join(root, 'out', 'index.js'), 'build-v1')
  const attempt = await createAttempt({
    phase: 'test',
    root,
    reportRoot,
    policy: SESSION_POLICY,
    exactModel: SESSION_POLICY.model
  })
  await attempt.command({
    command: ['fixture'],
    exitCode: 0,
    stdout: 'authorization: Bearer secret\n{"api_key":"another-secret"}\nprivate prompt',
    stderr: ''
  })
  assert.equal(attempt.manifest.commands[0].stdout.includes('secret'), false)
  assert.equal(attempt.manifest.commands[0].stdout.includes('private prompt'), true)
  await attempt.finalize('PASSED')
  const digest = await sourceTreeDigest(root)
  assert.match(digest, /^[0-9a-f]{64}$/)
  const buildDigest = await buildTreeDigest(root)
  assert.match(buildDigest, /^[0-9a-f]{64}$/)
  await writeFile(path.join(root, 'out', 'index.js'), 'build-v2')
  assert.notEqual(await buildTreeDigest(root), buildDigest)
  await rm(root, { recursive: true, force: true })
})

test('keeps generated profile directories private when present', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'mentu-pi-not-approved-'))
  await assert.rejects(
    () => validatePiProfileDirectory(directory),
    /owned private generated directory/
  )
  await rm(directory, { recursive: true, force: true })
  assert.equal(
    buildPiChildEnvironment({
      profileDirectory: '/tmp/profile',
      solverRoot: '/tmp/solver',
      launcherDirectory: '/tmp/launcher',
      transportSecret: 'secret',
      proxyBaseUrl: 'http://127.0.0.1:1'
    }).DROGON_SPARK_TRANSPORT_KEY,
    'secret'
  )
})

test('uses order-independent contract digests', () => {
  assert.equal(stableDigest({ b: 2, a: 1 }), stableDigest({ a: 1, b: 2 }))
})
