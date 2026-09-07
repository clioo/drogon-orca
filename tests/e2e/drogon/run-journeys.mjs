#!/usr/bin/env node
// Runner for the Drogon fidelity journeys (J1/J2/J4/J5).
//
// Attaches over CDP to an already-running app — a Drogon dev instance or,
// by changing only the endpoint, the installed Orca — and drives the same
// steps against both. Never launches the app.
//
// Usage:
//   node tests/e2e/drogon/run-journeys.mjs \
//     --cdp ws://127.0.0.1:PORT/devtools/page/TARGET \
//     --out /tmp/drogon-journeys \
//     --journeys j1,j2,j4,j5
//
// J1 persistence is split: run `--journeys j1-before`, restart the app
// (same profile), then `--journeys j1-after` with the same --out.
// `--journeys j1` runs both phases back-to-back without a restart.
//
// Env: DROGON_CDP_URL (fallback for --cdp), ORCA_DEV_USER_DATA_PATH
// (recorded for the J4 CLI probe).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { connectOverCdp, findRendererPage } from './cdp-session.mjs'
import { j1After, j1Before } from './j1-workspace-terminal.mjs'
import { runJ2 } from './j2-source-control.mjs'
import { runJ4 } from './j4-browser.mjs'
import { runJ5 } from './j5-palette.mjs'

const JOURNEY_ALIASES = {
  j1: ['j1-before', 'j1-after'],
  'j1-before': ['j1-before'],
  'j1-after': ['j1-after'],
  j2: ['j2'],
  j4: ['j4'],
  j5: ['j5']
}

function parseArgs(argv) {
  const args = { cdp: null, out: null, journeys: null, repoRoot: process.cwd(), profile: null }
  for (let i = 0; i < argv.length; i += 1) {
    const [flag, inlineValue] = argv[i].split(/=(.*)/)
    const value = inlineValue ?? argv[i + 1]
    const consume = () => {
      if (inlineValue === undefined) {
        i += 1
      }
    }
    switch (flag) {
      case '--cdp':
        args.cdp = value
        consume()
        break
      case '--out':
        args.out = value
        consume()
        break
      case '--journeys':
        args.journeys = value
        consume()
        break
      case '--repo-root':
        args.repoRoot = value
        consume()
        break
      case '--profile':
        args.profile = value
        consume()
        break
      case '--help':
        console.log(
          'Usage: run-journeys.mjs --cdp <ws|http url> --out <dir> [--journeys j1,j2,j4,j5] [--repo-root <dir>] [--profile <dir>]'
        )
        process.exit(0)
        break
      default:
        break
    }
  }
  return args
}

async function runPhase(page, phase, outDir, manifest, journeyOptions) {
  switch (phase) {
    case 'j1-before':
      await j1Before(page, outDir, manifest, journeyOptions)
      break
    case 'j1-after':
      await j1After(page, outDir, manifest, journeyOptions)
      break
    case 'j2':
      await runJ2(page, outDir, manifest, journeyOptions)
      break
    case 'j4':
      await runJ4(page, outDir, manifest, journeyOptions)
      break
    case 'j5':
      await runJ5(page, outDir, manifest, journeyOptions)
      break
    default:
      throw new Error(`Unhandled phase: ${phase}`)
  }
}

function loadManifest(outDir) {
  const manifestPath = path.join(outDir, 'manifest.json')
  if (existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (parsed && typeof parsed === 'object') {
        parsed.steps ??= []
        parsed.fixtures ??= {}
        return parsed
      }
    } catch {
      // Corrupt manifest: start fresh rather than mixing runs.
    }
  }
  return { createdAt: new Date().toISOString(), steps: [], fixtures: {} }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const endpoint = args.cdp ?? process.env.DROGON_CDP_URL
  if (!endpoint) {
    console.error('Missing endpoint: pass --cdp ws://... or set DROGON_CDP_URL')
    process.exit(2)
  }
  if (!args.out) {
    console.error('Missing --out <dir>')
    process.exit(2)
  }
  const requested = (args.journeys ?? 'j1,j2,j4,j5')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  const unknown = requested.filter((entry) => !JOURNEY_ALIASES[entry])
  if (unknown.length > 0) {
    console.error(`Unknown journeys: ${unknown.join(', ')} (want j1,j1-before,j1-after,j2,j4,j5)`)
    process.exit(2)
  }
  const phases = requested.flatMap((entry) => JOURNEY_ALIASES[entry])

  const outDir = path.resolve(args.out)
  mkdirSync(outDir, { recursive: true })
  const manifest = loadManifest(outDir)
  manifest.endpoint = endpoint

  const saveManifest = () => {
    writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  }
  const journeyOptions = {
    onRecord: () => saveManifest(),
    repoRoot: args.repoRoot,
    profileDir: args.profile ?? process.env.ORCA_DEV_USER_DATA_PATH ?? ''
  }

  // Why slice: manifest.steps is the cumulative audit log across runs sharing
  // --out (j1-before/j1-after are separate invocations). The summary and exit
  // code cover only the phases THIS invocation ran.
  const stepsBefore = manifest.steps.length
  const browser = await connectOverCdp(endpoint)
  const phaseErrors = []
  try {
    const page = await findRendererPage(browser)
    // Why front: Monaco only mounts line DOM for a laid-out viewport. A
    // backgrounded window stops producing frames, so view-line assertions
    // (J2 diff) and screenshots would see stale paint without this.
    await page.bringToFront().catch(() => undefined)
    await page.waitForTimeout(1000)
    for (const phase of phases) {
      try {
        await runPhase(page, phase, outDir, manifest, journeyOptions)
      } catch (error) {
        // Why continue: one failing journey must not hide the evidence of
        // the rest; the summary and exit code still report the failure.
        phaseErrors.push(`${phase}: ${error?.message ?? error}`)
      } finally {
        // Why finally: a failing phase must still leave its fixture paths
        // behind for diagnosis and for later phases sharing this --out dir.
        saveManifest()
      }
    }
  } finally {
    await browser.close().catch(() => undefined)
  }
  if (phaseErrors.length > 0) {
    console.log(`phase errors:\n${phaseErrors.join('\n')}`)
  }

  const runSteps = manifest.steps.slice(stepsBefore)
  const passed = runSteps.filter((step) => step.status === 'passed').length
  const failed = runSteps.filter((step) => step.status !== 'passed')
  const summary = {
    endpoint,
    outDir,
    phases,
    passed,
    failed: failed.length,
    failures: failed.map((step) => ({
      journey: step.journey,
      step: step.step,
      name: step.name,
      error: step.error,
      screenshot: step.screenshot,
      selector: step.selector
    }))
  }
  writeFileSync(path.join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`)
  writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(
    `journeys: ${phases.join(', ')} — ${passed} passed, ${failed.length} failed — ${outDir}`
  )
  for (const failure of summary.failures) {
    console.log(`FAIL ${failure.journey}/${failure.name}: ${failure.error} [${failure.screenshot}]`)
  }
  process.exit(failed.length > 0 ? 1 : 0)
}

await main()
