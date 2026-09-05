import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { createAttempt, readManifest, verifyManifest } from './evidence.mjs'
import { assertBudgetSnapshot } from './budget.mjs'
import { configuredSparkEndpoint } from './spark-endpoint.mjs'
import {
  DETERMINISTIC_CASES,
  LIVE_CASES,
  SESSION_POLICY,
  SKIPPED_LOCAL_SPARK,
  assertSessionPolicy
} from './policy.mjs'
import { readRuntimeLock } from './runtime.mjs'
import { REPO_ROOT, SESSION_REPORT_ROOT } from './paths.mjs'

export async function latestManifest(reportRoot, phase) {
  const phaseRoot = path.join(reportRoot, phase)
  const entries = await readdir(phaseRoot, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') {
      return []
    }
    throw error
  })
  const latest = entries
    .filter((entry) => entry.name.startsWith('attempt-'))
    .sort((left, right) => right.name.localeCompare(left.name))[0]
  if (!latest) {
    return null
  }
  const manifestPath = path.join(phaseRoot, latest.name, 'manifest.json')
  try {
    return { path: manifestPath, manifest: await readManifest(manifestPath, reportRoot) }
  } catch (error) {
    return { path: manifestPath, manifest: null, error: String(error) }
  }
}

async function verifyStoredPhase({ phase, requiredCases, reportRoot, root, requireBuild }) {
  const candidate = await latestManifest(reportRoot, phase)
  if (!candidate) {
    return { ok: false, failures: [`missing fresh ${phase} manifest`] }
  }
  const failures = await verifyManifest(candidate.manifest, {
    requiredCases,
    reportRoot,
    root,
    requireBuild,
    expectedPolicy: SESSION_POLICY,
    manifestPath: candidate.path,
    expectedPhase: phase,
    expectedStatus: 'PASSED'
  })
  return { ok: failures.length === 0, failures, candidate }
}

export async function verifyDeterministic({
  root = REPO_ROOT,
  reportRoot = SESSION_REPORT_ROOT
} = {}) {
  const attempt = await createAttempt({
    phase: 'verify-deterministic',
    reportRoot,
    root,
    policy: SESSION_POLICY,
    transport: 'none',
    skipped: ['live-model-requests']
  })
  const result = await verifyStoredPhase({
    phase: 'deterministic',
    requiredCases: DETERMINISTIC_CASES,
    reportRoot,
    root,
    requireBuild: true
  })
  if (result.candidate?.manifest?.inference?.attempts) {
    result.failures.push('deterministic evidence contains inference attempts')
  }
  if (
    result.candidate?.manifest?.exactVersions?.mentu !== '0.4.0' ||
    result.candidate?.manifest?.exactVersions?.pi !== '0.84.1'
  ) {
    result.failures.push(
      'deterministic evidence does not identify the tested pinned runtime versions'
    )
  }
  result.ok = result.failures.length === 0
  await attempt.caseResult('deterministic-manifest', result.ok ? 'passed' : 'failed', {
    target: result.candidate?.path ?? null,
    failures: result.failures
  })
  await attempt.finalize(result.ok ? 'PASSED' : 'FAILED', {})
  return { status: result.ok ? 'PASSED' : 'FAILED', attemptRoot: attempt.attemptRoot, ...result }
}

export async function verifyLive({ root = REPO_ROOT, reportRoot = SESSION_REPORT_ROOT } = {}) {
  const attempt = await createAttempt({
    phase: 'verify-live',
    reportRoot,
    root,
    policy: SESSION_POLICY,
    transport: 'counted-loopback-spark-only',
    exactModel: SESSION_POLICY.model
  })
  const result = await verifyStoredPhase({
    phase: 'live',
    requiredCases: LIVE_CASES,
    reportRoot,
    root,
    requireBuild: true
  })
  const manifest = result.candidate?.manifest
  try {
    assertSessionPolicy(manifest?.policy)
  } catch (error) {
    result.failures.push(`live manifest policy is not exact: ${String(error)}`)
  }
  if (manifest && manifest.exactModel !== SESSION_POLICY.model) {
    result.failures.push('live manifest model is not exact')
  }
  if (manifest && manifest.transport !== 'counted-loopback-spark-only') {
    result.failures.push('live manifest does not prove counted transport')
  }
  if (manifest && (manifest.inference?.attempts ?? 0) > SESSION_POLICY.maxRequests) {
    result.failures.push('live manifest exceeds request budget')
  }
  if (
    manifest &&
    (manifest.inference?.unknownUsageAttempts ?? 0) > 0 &&
    manifest.inference?.usage?.known === true
  ) {
    result.failures.push('unknown usage was converted into a total')
  }
  if (manifest && (manifest.actualRunIds ?? []).length === 0) {
    result.failures.push('live manifest has no actual Mentu run id')
  }
  if (
    manifest &&
    (manifest.exactVersions?.mentu !== '0.4.0' || manifest.exactVersions?.pi !== '0.84.1')
  ) {
    result.failures.push('live evidence does not identify the tested pinned runtime versions')
  }
  if (manifest && manifest.exactVersions?.runtimeRevision) {
    const lock = await readRuntimeLock().catch(() => null)
    if (!lock || manifest.exactVersions.runtimeRevision !== lock.revision) {
      result.failures.push('live evidence runtime revision does not match the current lock')
    }
  }
  if (manifest) {
    try {
      assertBudgetSnapshot(manifest.inference, SESSION_POLICY)
      configuredSparkEndpoint(manifest.inference.upstreamEndpoint)
    } catch (error) {
      result.failures.push(`counted inference evidence is invalid: ${String(error)}`)
    }
  }
  if (manifest) {
    for (const skipped of SKIPPED_LOCAL_SPARK) {
      if (!(manifest.skipped ?? []).includes(skipped)) {
        result.failures.push(`missing SKIPPED_LOCAL_SPARK case: ${skipped}`)
      }
    }
  }
  result.ok = result.failures.length === 0
  await attempt.caseResult('live-manifest', result.failures.length === 0 ? 'passed' : 'failed', {
    target: result.candidate?.path ?? null,
    failures: result.failures
  })
  await attempt.finalize(result.failures.length === 0 ? 'PASSED' : 'FAILED', {})
  return {
    status: result.failures.length === 0 ? 'PASSED' : 'FAILED',
    attemptRoot: attempt.attemptRoot,
    ...result
  }
}

function reportClaims(text, format) {
  if (format === 'json') {
    const value = JSON.parse(text)
    return {
      deterministic: String(value.claims?.deterministic ?? value.deterministic ?? '').toUpperCase(),
      live: String(value.claims?.live ?? value.live ?? '').toUpperCase(),
      cited: Array.isArray(value.citedManifests ?? value.manifests)
        ? [...(value.citedManifests ?? value.manifests)]
        : []
    }
  }
  const read = (name) =>
    text
      .match(new RegExp(`${name}[^\\n]*(PASS(?:ED)?|FAIL(?:ED)?|BLOCKED)`, 'i'))?.[1]
      ?.toUpperCase() ?? ''
  const cited = [
    ...text.matchAll(/(?:\.mentu\/reports\/session-mentu\/[^\s)`>]+\/manifest\.json)/g)
  ].map((match) => match[0])
  return { deterministic: read('deterministic'), live: read('live'), cited }
}

export async function verifyClosingReport({
  root = REPO_ROOT,
  reportRoot = SESSION_REPORT_ROOT
} = {}) {
  const attempt = await createAttempt({
    phase: 'verify-report',
    reportRoot,
    root,
    policy: SESSION_POLICY,
    transport: 'none'
  })
  try {
    const candidates = [
      {
        path: path.join(root, '.mentu', 'reports', 'session-mentu-readiness.md'),
        format: 'markdown'
      },
      { path: path.join(reportRoot, 'closing-report.json'), format: 'json' }
    ]
    let report = null
    for (const candidate of candidates) {
      try {
        report = { ...candidate, text: await readFile(candidate.path, 'utf8') }
        break
      } catch {
        // Try the documented closing report path next.
      }
    }
    if (!report) {
      throw new Error('No closing session-Mentu report exists.')
    }
    if (/output.{0,40}(guarantee|ensur|proves).{0,40}total.{0,20}token/i.test(report.text)) {
      throw new Error('The closing report makes an unsupported total-token guarantee.')
    }
    const deterministic = await verifyStoredPhase({
      phase: 'deterministic',
      requiredCases: DETERMINISTIC_CASES,
      reportRoot,
      root,
      requireBuild: true
    })
    const live = await verifyStoredPhase({
      phase: 'live',
      requiredCases: LIVE_CASES,
      reportRoot,
      root,
      requireBuild: true
    })
    const claims = reportClaims(report.text, report.format)
    const failures = [...deterministic.failures, ...live.failures]
    if (!['PASS', 'PASSED'].includes(claims.deterministic)) {
      failures.push('closing report does not claim deterministic PASS')
    }
    if (!['PASS', 'PASSED'].includes(claims.live)) {
      failures.push('closing report does not claim live PASS')
    }
    const cited = new Set(
      claims.cited
        .filter((entry) => typeof entry === 'string')
        .map((entry) => path.resolve(root, entry))
    )
    for (const candidate of [deterministic.candidate, live.candidate]) {
      if (!candidate || !cited.has(path.resolve(candidate.path))) {
        failures.push('closing report omits a verified phase manifest')
      }
    }
    const result = {
      ok: failures.length === 0,
      failures,
      report: report.path,
      claims,
      deterministic,
      live,
      attemptRoot: attempt.attemptRoot
    }
    await attempt.caseResult('closing-report-claims', result.ok ? 'passed' : 'failed', {
      failures: result.failures,
      report: report.path
    })
    await attempt.finalize(result.ok ? 'PASSED' : 'FAILED', {})
    return result
  } catch (error) {
    const failures = [String(error)]
    await attempt.caseResult('closing-report-claims', 'failed', { failures })
    await attempt.finalize('FAILED', {})
    return { ok: false, failures, attemptRoot: attempt.attemptRoot }
  }
}

export async function verifyAll({ root = REPO_ROOT, reportRoot = SESSION_REPORT_ROOT } = {}) {
  const deterministic = await verifyDeterministic({ root, reportRoot })
  const live = await verifyLive({ root, reportRoot })
  return {
    status: deterministic.status === 'PASSED' && live.status === 'PASSED' ? 'PASSED' : 'FAILED',
    deterministic,
    live
  }
}
