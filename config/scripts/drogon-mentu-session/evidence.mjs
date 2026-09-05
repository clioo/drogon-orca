import crypto from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { REPO_ROOT, SESSION_REPORT_ROOT, assertPathInside, pathInside } from './paths.mjs'

const execFileAsync = promisify(execFile)
const MAX_CAPTURED_OUTPUT = 4096
const MAX_LOG_OUTPUT = 256 * 1024

async function existingEvidencePath(root, candidate, label) {
  const absolute = assertPathInside(root, candidate, label)
  const [resolvedRoot, resolvedCandidate] = await Promise.all([realpath(root), realpath(absolute)])
  return assertPathInside(resolvedRoot, resolvedCandidate, label)
}
const HASH_EXCLUDED_PARTS = new Set([
  '.git',
  'node_modules',
  'out',
  'dist',
  'coverage',
  'test-results',
  'playwright-report',
  '.mentu/reports',
  '.mentu/cache'
])

function digest() {
  return crypto.createHash('sha256')
}

function relativeKey(root, candidate) {
  return path.relative(root, candidate).split(path.sep).join('/')
}

function excluded(relativePath, excludedParts = HASH_EXCLUDED_PARTS) {
  return [...excludedParts].some(
    (part) => relativePath === part || relativePath.startsWith(`${part}/`)
  )
}

async function walkFiles(root, current = root, output = [], excludedParts = HASH_EXCLUDED_PARTS) {
  let entries
  try {
    entries = await readdir(current, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return output
    }
    throw error
  }
  for (const entry of entries) {
    const absolute = path.join(current, entry.name)
    const relative = relativeKey(root, absolute)
    if (excluded(relative, excludedParts)) {
      continue
    }
    if (entry.isDirectory()) {
      await walkFiles(root, absolute, output, excludedParts)
    } else if (entry.isFile()) {
      output.push(absolute)
    } else if (entry.isSymbolicLink()) {
      const target = await readFile(absolute, 'utf8').catch(() => '')
      output.push({ absolute, link: target })
    }
  }
  return output
}

export async function hashFiles(root, paths, { excludedParts = HASH_EXCLUDED_PARTS } = {}) {
  const hash = digest()
  const entries = []
  for (const candidate of paths) {
    const absolute = path.resolve(root, candidate)
    const metadata = await stat(absolute).catch(() => null)
    if (!metadata) {
      continue
    }
    const files = metadata.isDirectory()
      ? await walkFiles(root, absolute, [], excludedParts)
      : [absolute]
    for (const file of files) {
      if (typeof file === 'object') {
        entries.push({ path: relativeKey(root, file.absolute), link: file.link })
        continue
      }
      entries.push({ path: relativeKey(root, file), bytes: await readFile(file) })
    }
  }
  entries.sort((left, right) => left.path.localeCompare(right.path))
  for (const entry of entries) {
    hash.update(entry.path)
    hash.update('\0')
    hash.update(entry.link ?? entry.bytes)
    hash.update('\0')
  }
  return hash.digest('hex')
}

export async function sourceTreeDigest(root = REPO_ROOT) {
  const sourcePaths = [
    'package.json',
    'pnpm-lock.yaml',
    'src',
    'config',
    'tests',
    '.mentu/mentu-runtime-lock.json'
  ]
  // Typechecks rewrite these caches without changing an input to the tested application.
  const excludedParts = new Set([
    ...HASH_EXCLUDED_PARTS,
    ...['node', 'tc.cli', 'tc.web', 'web'].map((name) => `config/tsconfig.${name}.tsbuildinfo`)
  ])
  return hashFiles(root, sourcePaths, { excludedParts })
}

export async function buildTreeDigest(root = REPO_ROOT, buildPaths = ['out']) {
  if (
    !Array.isArray(buildPaths) ||
    buildPaths.some(
      (candidate) =>
        typeof candidate !== 'string' ||
        path.isAbsolute(candidate) ||
        !pathInside(root, path.resolve(root, candidate))
    )
  ) {
    return null
  }
  const existing = []
  for (const candidate of buildPaths) {
    if (await stat(path.resolve(root, candidate)).catch(() => null)) {
      existing.push(candidate)
    }
  }
  if (existing.length !== buildPaths.length) {
    return null
  }
  const excludedParts = new Set(
    [...HASH_EXCLUDED_PARTS].filter(
      (part) =>
        !buildPaths.some((candidate) => candidate === part || candidate.startsWith(`${part}/`))
    )
  )
  return hashFiles(root, existing, { excludedParts })
}

export async function sha256File(filePath) {
  const hash = digest()
  hash.update(await readFile(filePath))
  return hash.digest('hex')
}

async function gitHead(root) {
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: root })
    return stdout.trim()
  } catch {
    return null
  }
}

export function redactText(value) {
  return String(value)
    .replace(/(bearer\s+)[^\s,"'}]+/gi, '$1[REDACTED]')
    .replace(
      /((?:authorization|api[_-]?key|token|secret|password)["']?\s*[:=]\s*["']?)[^\s,"'}]+/gi,
      '$1[REDACTED]'
    )
    .replace(/sk-[A-Za-z0-9._-]+/g, '[REDACTED]')
}

export function boundedOutput(value, limit = MAX_CAPTURED_OUTPUT) {
  const text = redactText(value ?? '')
  return text.length <= limit ? text : `${text.slice(0, limit)}\n[output truncated]`
}

export async function captureCommandOutput(attemptRoot, manifest, entry) {
  const logId = crypto.randomUUID()
  const captured = {}
  for (const stream of ['stdout', 'stderr']) {
    const text = redactText(entry[stream] ?? '')
    const relative = `logs/command-${logId}.${stream}.log`
    const target = path.join(attemptRoot, relative)
    await writeFile(target, boundedOutput(text, MAX_LOG_OUTPUT), { flag: 'wx', mode: 0o600 })
    manifest.artifacts.push({
      label: `command-${logId}-${stream}`,
      path: relative,
      required: true,
      sha256: await sha256File(target)
    })
    captured[stream] = boundedOutput(text)
    captured[`${stream}Truncated`] =
      Boolean(entry[`${stream}Truncated`]) || text.length > MAX_CAPTURED_OUTPUT
    captured[`${stream}Capture`] = {
      path: relative,
      truncated: Boolean(entry[`${stream}Truncated`]) || text.length > MAX_LOG_OUTPUT
    }
  }
  return captured
}

export async function createAttempt({
  phase,
  reportRoot = SESSION_REPORT_ROOT,
  root = REPO_ROOT,
  policy,
  commandLine,
  exactModel = null,
  exactVersions = {},
  transport = 'none',
  skipped = []
}) {
  const timestamp = new Date().toISOString().replace(/[-:.TZ]/g, '')
  const attemptId = `attempt-${timestamp}-${crypto.randomUUID()}`
  const attemptRoot = assertPathInside(
    reportRoot,
    path.join(reportRoot, phase, attemptId),
    'attempt directory'
  )
  await mkdir(path.join(attemptRoot, 'logs'), { recursive: true })
  await mkdir(path.join(attemptRoot, 'screenshots'), { recursive: true })
  const manifest = {
    schemaVersion: 1,
    harness: 'drogon-mentu-session-validation',
    phase,
    attemptId,
    status: 'RUNNING',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    root: path.resolve(root),
    commandLine: commandLine ?? process.argv.slice(2),
    source: { gitHead: await gitHead(root), treeDigest: await sourceTreeDigest(root) },
    build: { paths: ['out'], treeDigest: null },
    exactModel,
    exactVersions,
    transport,
    policy: policy ? { ...policy } : null,
    commands: [],
    cases: [],
    artifacts: [],
    actualRunIds: [],
    inference: { attempts: 0, forwardedAttempts: 0, unknownUsageAttempts: 0, usage: null },
    skipped,
    evidenceRoot: attemptRoot
  }
  await writeManifest(attemptRoot, manifest, reportRoot)

  return {
    attemptRoot,
    manifest,
    async command(entry) {
      const captured = await captureCommandOutput(attemptRoot, manifest, entry)
      manifest.commands.push({
        ...entry,
        command: Array.isArray(entry.command) ? entry.command : [entry.command],
        ...captured,
        recordedAt: new Date().toISOString()
      })
      await writeManifest(attemptRoot, manifest, reportRoot)
    },
    async caseResult(id, status, details = {}) {
      const existing = manifest.cases.find((entry) => entry.id === id)
      const result = { ...details, id, status, recordedAt: new Date().toISOString() }
      if (existing) {
        Object.assign(existing, result)
      } else {
        manifest.cases.push(result)
      }
      await writeManifest(attemptRoot, manifest, reportRoot)
    },
    async artifact(label, filePath, { required = true } = {}) {
      const absolute = assertPathInside(attemptRoot, filePath, `artifact ${label}`)
      const resolved = await existingEvidencePath(attemptRoot, absolute, `artifact ${label}`)
      const entry = {
        label,
        path: path.relative(attemptRoot, absolute).split(path.sep).join('/'),
        required,
        sha256: await sha256File(resolved)
      }
      manifest.artifacts.push(entry)
      await writeManifest(attemptRoot, manifest, reportRoot)
      return entry
    },
    async finalize(status, { inference, actualRunIds, buildPaths = ['out'] } = {}) {
      manifest.status = status
      manifest.updatedAt = new Date().toISOString()
      manifest.actualRunIds = [
        ...new Set([...(manifest.actualRunIds ?? []), ...(actualRunIds ?? [])])
      ]
      manifest.inference = inference ?? manifest.inference
      manifest.build.treeDigest = await buildTreeDigest(root, buildPaths)
      await writeManifest(attemptRoot, manifest, reportRoot)
      return manifest
    }
  }
}

export async function writeManifest(attemptRoot, manifest, reportRoot = SESSION_REPORT_ROOT) {
  const target = assertPathInside(
    reportRoot,
    path.join(attemptRoot, 'manifest.json'),
    'manifest path'
  )
  await writeFile(target, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
}

export async function readManifest(manifestPath, reportRoot = SESSION_REPORT_ROOT) {
  const absolute = await existingEvidencePath(reportRoot, manifestPath, 'manifest path')
  return JSON.parse(await readFile(absolute, 'utf8'))
}

export async function verifyArtifactHashes(manifest, { reportRoot = SESSION_REPORT_ROOT } = {}) {
  const failures = []
  if (!manifest || !Array.isArray(manifest.artifacts)) {
    return ['manifest artifacts are missing or invalid']
  }
  let attemptRoot
  try {
    attemptRoot = await existingEvidencePath(
      reportRoot,
      manifest.evidenceRoot,
      'manifest evidence root'
    )
  } catch (error) {
    return [String(error)]
  }
  for (const artifact of manifest.artifacts ?? []) {
    try {
      const target = await existingEvidencePath(
        attemptRoot,
        path.join(attemptRoot, artifact.path),
        `artifact ${artifact.label}`
      )
      const actual = await sha256File(target).catch(() => null)
      if (!actual || actual !== artifact.sha256) {
        failures.push(`${artifact.label}: artifact hash mismatch or missing`)
      }
    } catch (error) {
      failures.push(String(error))
    }
  }
  return failures
}

export async function verifyManifest(
  manifest,
  {
    requiredCases = [],
    reportRoot = SESSION_REPORT_ROOT,
    root = REPO_ROOT,
    requireBuild = false,
    expectedPolicy = null,
    manifestPath = null,
    expectedPhase,
    expectedStatus
  } = {}
) {
  const failures = []
  if (!manifest || typeof manifest !== 'object') {
    return ['manifest is missing or invalid']
  }
  if (manifest.schemaVersion !== 1) {
    failures.push('unsupported manifest schema')
  }
  if (expectedPhase && manifest.phase !== expectedPhase) {
    failures.push('unexpected manifest phase')
  }
  if (expectedStatus && manifest.status !== expectedStatus) {
    failures.push('unexpected manifest status')
  }
  if (!manifest.attemptId || !manifest.createdAt || !manifest.updatedAt) {
    failures.push('missing freshness fields')
  }
  const createdAt = Date.parse(manifest.createdAt)
  const updatedAt = Date.parse(manifest.updatedAt)
  if (!Number.isFinite(createdAt) || !Number.isFinite(updatedAt) || updatedAt < createdAt) {
    failures.push('manifest timestamps are invalid or out of order')
  }
  if (!Array.isArray(manifest.artifacts) || manifest.artifacts.length === 0) {
    failures.push('required evidence artifacts are missing')
  }
  if (
    requiredCases.length > 0 &&
    (!Array.isArray(manifest.commands) ||
      !manifest.commands.some(
        (entry) =>
          Array.isArray(entry.command) &&
          entry.command.length > 0 &&
          entry.exitCode === 0 &&
          !entry.signal &&
          !entry.timedOut
      ))
  ) {
    failures.push('successful execution command evidence is missing')
  }
  if (
    typeof manifest.evidenceRoot !== 'string' ||
    manifest.evidenceRoot !== path.resolve(manifest.evidenceRoot)
  ) {
    failures.push('evidence root must be absolute')
  }
  try {
    assertPathInside(reportRoot, manifest.evidenceRoot, 'manifest evidence root')
  } catch {
    failures.push('evidence root escapes report root')
  }
  if (manifest.evidenceRoot && manifest.attemptId !== path.basename(manifest.evidenceRoot)) {
    failures.push('attempt id does not match its evidence directory')
  }
  if (
    manifestPath &&
    path.resolve(path.dirname(manifestPath)) !== path.resolve(manifest.evidenceRoot ?? '')
  ) {
    failures.push('manifest evidence root does not match its manifest path')
  }
  if (expectedPolicy && JSON.stringify(manifest.policy) !== JSON.stringify(expectedPolicy)) {
    failures.push('manifest policy does not match the approved policy')
  }
  const artifactPaths = new Set()
  for (const artifact of manifest.artifacts ?? []) {
    if (
      typeof artifact.path !== 'string' ||
      artifact.path.length === 0 ||
      artifactPaths.has(artifact.path)
    ) {
      failures.push('manifest contains a duplicate or missing artifact path')
    }
    artifactPaths.add(artifact.path)
    if (artifact.required !== true) {
      failures.push(`required artifact is not marked required: ${artifact.label ?? artifact.path}`)
    }
    if (typeof artifact.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(artifact.sha256)) {
      failures.push(`artifact hash is invalid: ${artifact.label ?? artifact.path}`)
    }
  }
  if (
    typeof manifest.source?.gitHead === 'string' &&
    manifest.source.gitHead !== (await gitHead(root))
  ) {
    failures.push('tested Git head does not match the evidence manifest')
  }
  const actualSourceDigest = await sourceTreeDigest(root)
  if (manifest.source?.treeDigest !== actualSourceDigest) {
    failures.push('source digest does not match the tested source tree')
  }
  if (requireBuild) {
    const declaredBuildPaths = manifest.build?.paths
    if (!Array.isArray(declaredBuildPaths) || declaredBuildPaths.length === 0) {
      failures.push('build paths are missing')
    }
    if (JSON.stringify(declaredBuildPaths) !== JSON.stringify(['out'])) {
      failures.push('build paths are not the fresh desktop output')
    }
    const actualBuildDigest = await buildTreeDigest(root, declaredBuildPaths ?? ['out'])
    if (!actualBuildDigest || actualBuildDigest !== manifest.build?.treeDigest) {
      failures.push('build digest is missing or stale')
    }
  }
  const caseIds = new Set(
    (manifest.cases ?? []).filter((entry) => entry.status === 'passed').map((entry) => entry.id)
  )
  for (const required of requiredCases) {
    if (!caseIds.has(required)) {
      failures.push(`required case is missing or not passed: ${required}`)
    }
  }
  failures.push(...(await verifyArtifactHashes(manifest, { reportRoot })))
  return failures
}

export function updateInferenceFromSnapshot(manifest, snapshot) {
  manifest.inference = {
    startedAt: snapshot.startedAt,
    active: snapshot.active,
    attempts: snapshot.attempts,
    forwardedAttempts: snapshot.forwardedAttempts,
    unknownUsageAttempts: snapshot.unknownUsageAttempts,
    usage: snapshot.usage?.known ? snapshot.usage : null,
    receipts: (snapshot.receipts ?? []).map((receipt) => ({
      ...receipt,
      usage: { ...receipt.usage }
    })),
    upstreamEndpoint: snapshot.upstreamEndpoint ?? null,
    requestLog: (snapshot.requestLog ?? []).map((entry) => ({ ...entry }))
  }
  return manifest
}
