import crypto from 'node:crypto'
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { REPO_ROOT } from './drogon-mentu-session/paths.mjs'
import { SESSION_POLICY } from './drogon-mentu-session/policy.mjs'
import {
  buildPiChildEnvironment,
  createPiProfileDirectory,
  stripProviderCredentials,
  writePiLauncher
} from './drogon-mentu-session/pi-isolation.mjs'
import { assertPiCompleted } from './drogon-mentu-session/live-proof.mjs'
import { isSuccessfulProcess, runBounded } from './drogon-mentu-session/bounded-process.mjs'
import { resolveRealPi } from './drogon-mentu-session/live.mjs'
import { createProxyClient, startCountedSparkProxy } from './drogon-mentu-session/spark-proxy.mjs'
import { createAttemptJournal } from './drogon-mentu-session/attempt-journal.mjs'
import {
  buildGenerationParameters,
  summarizeCatalog
} from './drogon-spark-generation-live-evidence.mjs'
import {
  PRE_FLIGHT_COMPLETION,
  PRE_FLIGHT_MAX_OUTPUT_TOKENS
} from './drogon-spark-generation-preflight-constants.mjs'
import {
  buildSparkGenerationModelsConfig,
  freshRunId,
  pickContextWindowFromCatalog
} from './drogon-spark-generation-preflight.mjs'
import { proveGenerationToolChain } from './drogon-spark-generation-tool-chain-proof.mjs'

// The one approved live inference target for this preflight: a private DGX Spark
// endpoint. No cloud fallback and no other upstream is ever substituted.
const LIVE_SPARK_UPSTREAM_URL = 'http://100.85.64.21:9292/v1'
const LIVE_SPARK_UPSTREAM_API_KEY = 'local'

function requireLiveGenerationApproval(environment) {
  if (
    environment.DROGON_MENTU_LIVE_APPROVED !== 'yes' ||
    environment.DROGON_MENTU_SESSION_APPROVED !== 'yes'
  ) {
    throw new Error(
      'Live Spark generation preflight requires DROGON_MENTU_LIVE_APPROVED=yes and DROGON_MENTU_SESSION_APPROVED=yes.'
    )
  }
}

async function persistFailureRecord({ artifactDirectory, error, evidence, proxy }) {
  let snapshot = evidence.snapshot ?? null
  try {
    snapshot = proxy ? proxy.snapshot() : snapshot
  } catch (snapshotError) {
    snapshot = { snapshotError: String(snapshotError) }
  }
  try {
    await writeFile(
      path.join(artifactDirectory, 'failure.json'),
      `${JSON.stringify(
        { error: String(error), at: new Date().toISOString(), evidence: { ...evidence, snapshot } },
        null,
        2
      )}\n`
    )
  } catch (writeError) {
    console.error(
      `Failed to persist the live Spark generation failure record: ${String(writeError)}`
    )
  }
}

// Runs the tiny read/write/final tool proof against the real DGX Spark endpoint
// through the real Pi runtime, exactly once per invocation. Never part of the
// deterministic test suite: it makes a live network call and costs real tokens.
export async function runSparkGenerationLivePreflight({
  model = SESSION_POLICY.model,
  environment = process.env,
  reportRoot = path.join(REPO_ROOT, '.mentu', 'reports', 'spark-generation-preflight-live')
} = {}) {
  requireLiveGenerationApproval(environment)
  const startedAt = Date.now()
  // Every invocation gets its own fresh, never-reused subdirectory: a failed
  // attempt's evidence is retained rather than overwritten by the next run.
  const artifactDirectory = path.join(reportRoot, freshRunId('run'))
  await mkdir(artifactDirectory, { recursive: true })

  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-spark-preflight-live-'))
  const workspace = await mkdtemp(path.join(root, 'workspace-'))
  const solverRoot = path.join(workspace, 'solver')
  const profileDirectory = await createPiProfileDirectory()
  const fixture = `fixture-${crypto.randomUUID()}`
  const readFixturePath = 'input/fixture.txt'
  const writeFixturePath = 'generation-output.txt'
  let proxy
  let exchangeJournal
  const exchanges = []
  // Populated progressively so any failure -- even one before the process ever
  // runs -- still leaves real, partial evidence on disk instead of just an
  // error string.
  const evidence = {
    mode: 'live-spark',
    model,
    artifactDirectory,
    upstream: LIVE_SPARK_UPSTREAM_URL
  }

  try {
    await mkdir(path.join(solverRoot, 'tmp'), { recursive: true })
    await mkdir(path.join(solverRoot, 'input'), { recursive: true })
    await writeFile(path.join(solverRoot, readFixturePath), fixture, { mode: 0o600 })
    await writeFile(path.join(artifactDirectory, 'fixture-input.txt'), fixture)

    const policy = { ...SESSION_POLICY, maxOutputTokens: PRE_FLIGHT_MAX_OUTPUT_TOKENS, model }
    // The budget journal (journalPath) only records byte/token counts and
    // timestamps. Every raw request and response body is separately preserved
    // here as structured read/write/readback/final proof, both durably on disk
    // and in memory for this run's own tool-evidence check below.
    exchangeJournal = createAttemptJournal(
      path.join(artifactDirectory, 'inference-exchanges.jsonl')
    )
    proxy = await startCountedSparkProxy({
      upstreamBaseUrl: LIVE_SPARK_UPSTREAM_URL,
      upstreamApiKey: LIVE_SPARK_UPSTREAM_API_KEY,
      model,
      policy,
      journalPath: path.join(artifactDirectory, 'inference-attempts.jsonl'),
      startedAt,
      onFixtureExchange: (exchange) => {
        exchangeJournal.append(exchange)
        exchanges.push(exchange)
      }
    })
    const client = createProxyClient({
      baseUrl: proxy.baseUrl,
      clientSecret: proxy.clientSecret,
      model
    })

    const modelsResponse = await client.models()
    evidence.catalogHttpStatus = modelsResponse.response.status
    if (modelsResponse.response.status !== 200) {
      throw new Error(`Live Spark model catalog returned HTTP ${modelsResponse.response.status}.`)
    }
    const catalog = JSON.parse(modelsResponse.text)
    evidence.catalog = catalog
    const catalogSummary = summarizeCatalog(catalog, model)
    if (!catalogSummary.modelIds.includes(model)) {
      throw new Error(`Exact model ${model} was not present in the live Spark catalog.`)
    }
    const catalogContextWindow = pickContextWindowFromCatalog(catalog, model)
    evidence.catalogContextWindow = catalogContextWindow
    evidence.generationParameters = buildGenerationParameters({
      model,
      maxOutputTokens: PRE_FLIGHT_MAX_OUTPUT_TOKENS,
      contextWindow: catalogContextWindow,
      explicitQwenControl: true
    })

    const modelConfig = buildSparkGenerationModelsConfig({
      proxyBaseUrl: proxy.baseUrl,
      model,
      maxOutputTokens: PRE_FLIGHT_MAX_OUTPUT_TOKENS,
      contextWindow: catalogContextWindow,
      explicitQwenControl: true
    })

    const realPi = await resolveRealPi(environment)
    const launcherDirectory = path.join(workspace, 'launcher')
    // Written by the launcher into the temp workspace; copied into the durable
    // artifactDirectory below before that workspace is removed in `finally`.
    // (Must not equal the copy destination -- copying a file onto itself
    // preserves nothing.)
    const invocationLog = path.join(workspace, 'pi-invocations.jsonl')

    await writeFile(
      path.join(profileDirectory, 'models.json'),
      `${JSON.stringify(modelConfig, null, 2)}\n`,
      { mode: 0o600 }
    )
    await writeFile(
      path.join(profileDirectory, 'settings.json'),
      `${JSON.stringify(
        {
          retry: {
            enabled: false,
            maxRetries: 0,
            provider: { maxRetries: 0, timeoutMs: 900_000 }
          },
          compaction: { enabled: false },
          packages: [],
          extensions: [],
          skills: []
        },
        null,
        2
      )}\n`,
      { mode: 0o600 }
    )
    await writeFile(path.join(profileDirectory, 'auth.json'), '{}\n', {
      mode: 0o600
    })

    const { launcher } = await writePiLauncher({
      launcherDirectory,
      piExecutable: realPi.executable,
      piRoot: realPi.packageRoot,
      solverRoot,
      profileDirectory,
      proxyPort: Number(new URL(proxy.baseUrl).port),
      invocationLog
    })

    const childEnvironment = buildPiChildEnvironment({
      baseEnvironment: stripProviderCredentials(environment),
      profileDirectory,
      solverRoot,
      launcherDirectory,
      transportSecret: proxy.clientSecret,
      proxyBaseUrl: proxy.baseUrl
    })

    const remainingMs = () => Math.max(1, policy.deadlineMs - (Date.now() - startedAt))
    const processResult = await runBounded(
      launcher,
      [
        '--mode',
        'json',
        '--print',
        '--provider',
        'spark',
        '--model',
        model,
        '--no-session',
        '--no-extensions',
        '--no-skills',
        '--no-context-files',
        '--no-prompt-templates',
        '--no-approve',
        '--no-themes',
        '--thinking',
        'off',
        '--tools',
        'read,write',
        `Read ${JSON.stringify(readFixturePath)}. Write its exact content to ${JSON.stringify(writeFixturePath)}. Read ${JSON.stringify(writeFixturePath)} back to confirm it matches exactly. Then, with no acknowledgement, preamble, or explanation before or after it, reply with exactly ${JSON.stringify(PRE_FLIGHT_COMPLETION)}.`
      ],
      {
        cwd: solverRoot,
        env: childEnvironment,
        timeoutMs: Math.min(180_000, remainingMs()),
        maxOutputBytes: 1024 * 1024
      }
    )

    // Persist every piece of raw and derived evidence -- process transcript,
    // invocation log, budget snapshot, and the actual read/write/readback
    // result -- before any assertion below can throw, so a failed or
    // malformed completion still leaves full proof on disk, not just an error
    // string.
    await writeFile(path.join(artifactDirectory, 'pi-stdout.jsonl'), processResult.stdout)
    await writeFile(path.join(artifactDirectory, 'pi-stderr.log'), processResult.stderr)
    await cp(invocationLog, path.join(artifactDirectory, 'pi-invocations.jsonl'), {
      errorOnExist: false,
      force: false
    }).catch((error) => {
      evidence.invocationLogCopyError = String(error)
    })

    const writtenContent = await readFile(path.join(solverRoot, writeFixturePath), 'utf8').catch(
      () => null
    )
    if (writtenContent !== null) {
      await writeFile(path.join(artifactDirectory, 'generation-output.txt'), writtenContent)
    }
    const fileReadWriteVerified = writtenContent === fixture

    // Real tool-call proof, independent of the file-system check above: an
    // actual provider-issued read(input) -> write(output) -> read(output)
    // chain, each field bound to its own tool_call_id, in strict order, and
    // cross-checked against Pi's own tool-execution events (not a claimed
    // success alone, and not an independent OR across unrelated calls).
    const proof = proveGenerationToolChain({
      exchanges,
      piStdout: processResult.stdout,
      expectedReadPath: readFixturePath,
      expectedWritePath: writeFixturePath,
      expectedValue: fixture
    })
    const toolProofVerified = proof.complete
    const snapshot = proxy.snapshot()
    evidence.snapshot = snapshot

    let completion = null
    let completionError = null
    try {
      completion = assertPiCompleted(processResult, PRE_FLIGHT_COMPLETION, { exact: true })
    } catch (error) {
      completionError = String(error)
    }

    const receipt = {
      ...evidence,
      completion: completion ?? { completed: false, error: completionError },
      finishReasons: completion?.finishReasons ?? null,
      readWriteVerified: fileReadWriteVerified && toolProofVerified,
      fileReadWriteVerified,
      toolProof: proof,
      preflightPolicy: {
        maxOutputTokens: PRE_FLIGHT_MAX_OUTPUT_TOKENS,
        maxRequests: policy.maxRequests
      },
      evidence: {
        stdoutFile: 'pi-stdout.jsonl',
        stderrFile: 'pi-stderr.log',
        exchangesFile: 'inference-exchanges.jsonl',
        invocationsFile: 'pi-invocations.jsonl',
        fixtureInputFile: 'fixture-input.txt',
        generationOutputFile: writtenContent !== null ? 'generation-output.txt' : null
      },
      process: {
        exitCode: processResult.exitCode,
        signal: processResult.signal,
        timedOut: processResult.timedOut,
        durationMs: processResult.durationMs,
        stdoutTruncated: processResult.stdoutTruncated,
        stderrTruncated: processResult.stderrTruncated
      }
    }
    await writeFile(
      path.join(artifactDirectory, 'preflight-receipt.json'),
      `${JSON.stringify(receipt, null, 2)}\n`
    )

    if (completionError || !isSuccessfulProcess(processResult) || !receipt.readWriteVerified) {
      throw new Error(
        completionError ??
          `Live Spark generation preflight did not prove the full read/write/readback/final chain through matched tool evidence: ${proof.reasons.join('; ') || 'file readback mismatch'}`
      )
    }
    return receipt
  } catch (error) {
    await persistFailureRecord({ artifactDirectory, error, evidence, proxy })
    throw error
  } finally {
    exchangeJournal?.close()
    const cleanupErrors = []
    if (proxy) {
      try {
        await proxy.close()
      } catch (error) {
        cleanupErrors.push(String(error))
      }
    }
    for (const directory of [profileDirectory, workspace, root]) {
      try {
        await rm(directory, { recursive: true, force: true })
      } catch (error) {
        cleanupErrors.push(String(error))
      }
    }
    if (cleanupErrors.length) {
      console.error(`Live Spark generation preflight cleanup errors: ${cleanupErrors.join('; ')}`)
      await writeFile(
        path.join(artifactDirectory, 'cleanup-errors.json'),
        `${JSON.stringify(cleanupErrors, null, 2)}\n`
      ).catch(() => {})
    }
    // artifactDirectory lives under reportRoot, outside the temp root, and is
    // intentionally retained -- including on failure -- as durable evidence.
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runSparkGenerationLivePreflight()
    .then(() => {
      process.exitCode = 0
    })
    .catch((error) => {
      console.error(error)
      process.exitCode = 1
    })
}
