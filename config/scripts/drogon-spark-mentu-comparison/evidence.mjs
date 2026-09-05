import crypto from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  buildTreeDigest,
  hashFiles,
  sha256File,
  sourceTreeDigest
} from '../drogon-mentu-session/evidence.mjs'
import {
  COMPARISON_REPORT_ROOT,
  REPO_ROOT,
  assertPathInside
} from '../drogon-mentu-session/paths.mjs'

function output(value) {
  const text = String(value ?? '')
  return text.length > 4096 ? `${text.slice(0, 4096)}\n[output truncated]` : text
}

export async function createComparisonAttempt({
  phase,
  root = REPO_ROOT,
  reportRoot = COMPARISON_REPORT_ROOT,
  policy,
  preparedManifest = null
}) {
  const id = `attempt-${Date.now()}-${crypto.randomUUID()}`
  const attemptRoot = assertPathInside(
    reportRoot,
    path.join(reportRoot, phase, id),
    'comparison attempt directory'
  )
  await mkdir(path.join(attemptRoot, 'logs'), { recursive: true })
  const manifest = {
    schemaVersion: 1,
    harness: 'drogon-spark-mentu-comparison',
    phase,
    attemptId: id,
    status: 'RUNNING',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    root: path.resolve(root),
    sourceTreeDigest: await sourceTreeDigest(root),
    buildTreeDigest: await buildTreeDigest(root),
    exactModel: policy?.model ?? null,
    exactVersions: {},
    policy: { ...policy },
    preparedManifest,
    commands: [],
    cases: [],
    artifacts: [],
    arms: {},
    inference: null,
    evidenceRoot: attemptRoot
  }
  const save = async () =>
    writeFile(path.join(attemptRoot, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  await save()
  return {
    attemptRoot,
    manifest,
    async command(entry) {
      manifest.commands.push({
        ...entry,
        stdout: output(entry.stdout),
        stderr: output(entry.stderr),
        at: new Date().toISOString()
      })
      await save()
    },
    async caseResult(id, status, details = {}) {
      const existing = manifest.cases.find((entry) => entry.id === id)
      const result = { id, status, ...details, at: new Date().toISOString() }
      if (existing) {
        Object.assign(existing, result)
      } else {
        manifest.cases.push(result)
      }
      await save()
    },
    async artifact(label, filePath) {
      const absolute = assertPathInside(attemptRoot, filePath, `comparison artifact ${label}`)
      const entry = {
        label,
        path: path.relative(attemptRoot, absolute).split(path.sep).join('/'),
        sha256: await sha256File(absolute)
      }
      manifest.artifacts.push(entry)
      await save()
      return entry
    },
    async finalize(status, values = {}) {
      Object.assign(manifest, values, { status, updatedAt: new Date().toISOString() })
      await save()
      return manifest
    }
  }
}

export async function readComparisonManifest(manifestPath, reportRoot = COMPARISON_REPORT_ROOT) {
  const absolute = assertPathInside(reportRoot, manifestPath, 'comparison manifest path')
  return JSON.parse(await readFile(absolute, 'utf8'))
}

export async function comparisonArtifactDigest(root) {
  return hashFiles(root, ['src', 'tests', 'package.json', 'TASK.md'])
}

export async function verifyComparisonManifest(
  manifest,
  { root = REPO_ROOT, reportRoot = COMPARISON_REPORT_ROOT, expectedPhase, expectedStatus } = {}
) {
  const failures = []
  if (!manifest || typeof manifest !== 'object') {
    return ['comparison manifest is missing or invalid']
  }
  if (manifest.schemaVersion !== 1) {
    failures.push('unsupported comparison manifest schema')
  }
  if (expectedPhase && manifest.phase !== expectedPhase) {
    failures.push('unexpected comparison manifest phase')
  }
  if (expectedStatus && manifest.status !== expectedStatus) {
    failures.push('unexpected comparison manifest status')
  }
  if (!manifest.attemptId || !manifest.createdAt || !manifest.updatedAt) {
    failures.push('comparison manifest is missing freshness fields')
  }
  if (!Array.isArray(manifest.artifacts) || manifest.artifacts.length === 0) {
    failures.push('comparison evidence artifacts are missing')
  }
  let evidenceRoot
  try {
    evidenceRoot = assertPathInside(reportRoot, manifest.evidenceRoot, 'comparison evidence root')
  } catch (error) {
    failures.push(String(error))
  }
  if (manifest.sourceTreeDigest !== (await sourceTreeDigest(root))) {
    failures.push('comparison source digest changed')
  }
  if (evidenceRoot) {
    for (const artifact of manifest.artifacts ?? []) {
      try {
        const artifactPath = assertPathInside(
          evidenceRoot,
          path.join(evidenceRoot, artifact.path),
          `comparison artifact ${artifact.label}`
        )
        if ((await sha256File(artifactPath)) !== artifact.sha256) {
          failures.push(`${artifact.label}: comparison artifact hash mismatch or missing`)
        }
      } catch (error) {
        failures.push(String(error))
      }
    }
  }
  return failures
}
