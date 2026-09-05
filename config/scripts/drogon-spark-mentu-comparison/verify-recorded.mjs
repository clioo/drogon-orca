import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { verifyComparison } from '../drogon-spark-mentu-comparison.mjs'
import { COMPARISON_REPORT_ROOT, REPO_ROOT } from '../drogon-mentu-session/paths.mjs'
import { archiveRecordedSource } from './recorded-source.mjs'

export async function verifyRecordedComparison({
  revision,
  root = REPO_ROOT,
  reportRoot = COMPARISON_REPORT_ROOT
}) {
  const snapshot = await archiveRecordedSource(root, revision)
  try {
    const result = await verifyComparison({ root: snapshot.root, reportRoot })
    const receiptRoot = path.join(reportRoot, 'historical', `attempt-${Date.now()}-${randomUUID()}`)
    await mkdir(receiptRoot, { recursive: true })
    const receipt = {
      schemaVersion: 1,
      scope: 'Historical experiment audit; not acceptance of the current application build.',
      status: result.status,
      testedRevision: revision,
      sourceTreeDigest: snapshot.treeDigest,
      preparedPath: result.preparedPath,
      runPath: result.runPath,
      reportPath: result.reportPath,
      verificationPath: path.join(result.attemptRoot, 'manifest.json'),
      failures: result.failures,
      inferenceRequests: 0
    }
    const receiptPath = path.join(receiptRoot, 'verification.json')
    await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, { flag: 'wx' })
    return { ...receipt, receiptPath }
  } finally {
    await snapshot.cleanup()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] !== '--source-revision' || process.argv.length !== 4) {
    throw new Error('Usage: verify-recorded.mjs --source-revision <full-commit-sha>')
  }
  const result = await verifyRecordedComparison({ revision: process.argv[3] })
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  if (result.status !== 'PASSED') {
    process.exitCode = 1
  }
}
