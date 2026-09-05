import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { runDeterministic } from './drogon-mentu-session/deterministic.mjs'
import { runLive } from './drogon-mentu-session/live.mjs'
import {
  verifyAll,
  verifyClosingReport,
  verifyDeterministic,
  verifyLive
} from './drogon-mentu-session/report-verification.mjs'

function usage() {
  return 'Usage: node config/scripts/drogon-mentu-session-validation.mjs <deterministic|live|verify-deterministic|verify-live|verify-all|verify-report>'
}

export async function runValidationCommand(command, options = {}) {
  switch (command) {
    case 'deterministic':
      return runDeterministic(options)
    case 'live':
      return runLive(options)
    case 'verify-deterministic':
      return verifyDeterministic(options)
    case 'verify-live':
      return verifyLive(options)
    case 'verify-all':
      return verifyAll(options)
    case 'verify-report':
      return verifyClosingReport(options)
    default:
      throw new Error(usage())
  }
}

async function main() {
  const command = process.argv[2]
  if (!command) {
    throw new Error(usage())
  }
  const result = await runValidationCommand(command)
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  if (result.status && result.status !== 'PASSED' && result.status !== 'pass') {
    process.exitCode = 1
  }
  if (result.ok === false) {
    process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}
