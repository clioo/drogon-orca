import { readFile, readdir, realpath } from 'node:fs/promises'
import path from 'node:path'
import type { ElectronApplication } from '@stablyai/playwright-test'
import { expect, test } from './helpers/orca-app'
import { attachRepoAndOpenTerminal, createRestartSession } from './helpers/orca-restart'
import { waitForSessionReady, waitForStartupWorktreeRefresh } from './helpers/store'
import { execInTerminal, waitForActivePanePtyId, waitForTerminalOutput } from './helpers/terminal'
import {
  activeWorkspacePath,
  captureMentuScreenshot,
  expectMentuTextFits,
  openMentuPanel,
  openNativeMentuTab,
  writeE2EResult
} from './helpers/drogon-session-mentu'

const ENABLED = process.env.DROGON_SPARK_MENTU_COMPARISON_E2E === '1'
const quote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`
type ComparisonLaunch = {
  arm: 'baseline' | 'mentu'
  workspace: string
  launcherDirectory: string
  launcher: string
  shell: string
  timeoutMs: number
  baselineRunner: string
  processResultPath: string
  runtime: { executable: string; sha256: string }
}

test('runs one frozen comparison arm in its own real Drogon session', async ({
  testRepoPath
}, info) => {
  test.skip(!ENABLED, 'Only the approved comparison coordinator enables model execution.')
  const configPath = process.env.DROGON_COMPARISON_CONFIG
  if (!configPath) {
    throw new Error('No coordinator-owned comparison launch configuration')
  }
  const config = JSON.parse(await readFile(configPath, 'utf8')) as ComparisonLaunch
  expect(config.workspace).not.toBe(await realpath(testRepoPath))
  test.setTimeout(config.timeoutMs + 60_000)
  const session = createRestartSession(info, {
    SHELL: config.shell,
    PATH: [
      config.launcherDirectory,
      path.dirname(process.execPath),
      '/opt/homebrew/bin',
      '/usr/bin',
      '/bin'
    ].join(path.delimiter),
    DROGON_SPARK_TRANSPORT_KEY: process.env.DROGON_SPARK_TRANSPORT_KEY ?? ''
  })
  let app: ElectronApplication | null = null
  const screenshots: string[] = []
  const actualRunIds: string[] = []
  let passed = false
  let solverSucceeded = false
  let solverOutcome: unknown = null
  let failure: string | null = null
  try {
    const launched = await session.launch()
    app = launched.app
    const page = launched.page
    await waitForSessionReady(page)
    await waitForStartupWorktreeRefresh(page)
    await attachRepoAndOpenTerminal(page, config.workspace)
    expect(await realpath(await activeWorkspacePath(page))).toBe(config.workspace)
    screenshots.push(await captureMentuScreenshot(page, info, `${config.arm}-before`))
    if (config.arm === 'baseline') {
      const ptyId = await waitForActivePanePtyId(page)
      await execInTerminal(
        page,
        ptyId,
        [quote(process.execPath), quote(config.baselineRunner), quote(configPath)].join(' ')
      )
      await expect
        .poll(
          async () =>
            readFile(config.processResultPath, 'utf8')
              .then(JSON.parse)
              .catch(() => null),
          { timeout: config.timeoutMs }
        )
        .not.toBeNull()
      const result = JSON.parse(await readFile(config.processResultPath, 'utf8'))
      await waitForTerminalOutput(page, 'DROGON_BASELINE_FINISHED', 30_000)
      screenshots.push(await captureMentuScreenshot(page, info, 'baseline-finished'))
      solverSucceeded = result.exitCode === 0 && result.completion.completed === true
      solverOutcome = {
        exitCode: result.exitCode,
        signal: result.signal,
        timedOut: result.timedOut,
        completion: result.completion
      }
    } else {
      const panel = await openMentuPanel(page)
      await panel.getByRole('combobox').click()
      await page.getByRole('option', { name: 'Drogon Spark Mentu Comparison', exact: true }).click()
      const pane = await openNativeMentuTab(page, panel)
      await pane.getByRole('tab', { name: 'Run', exact: true }).click()
      await pane.getByRole('button', { name: 'Review Run', exact: true }).click()
      await expect(pane.getByTestId('mentu-review')).toContainText('Ready')
      await expect(pane.getByTestId('mentu-review')).toContainText('qwen3.6-35b-a3b-nvfp4-fast')
      await expectMentuTextFits(pane)
      await expectMentuTextFits(panel)
      const admittedScope = await page.evaluate(() =>
        Object.values(window.__store!.getState().mentuRuntimeBySessionKey)
          .map((entry) => entry.admission?.review?.scope)
          .find(Boolean)
      )
      expect(admittedScope?.pi?.path).toBe(config.launcher)
      expect(admittedScope?.runner.path).toBe(await realpath(config.runtime.executable))
      expect(admittedScope?.runner.sha256).toBe(config.runtime.sha256)
      screenshots.push(await captureMentuScreenshot(page, info, 'mentu-reviewed'))
      await pane.getByRole('button', { name: 'Approve & run', exact: true }).click()
      const runRoot = path.join(config.workspace, '.mentu', 'runs')
      await expect
        .poll(
          async () => {
            const ids = (await readdir(runRoot).catch(() => [])).filter((id) =>
              /^run_[A-Za-z0-9_-]+$/.test(id)
            )
            expect(ids.length).toBeLessThanOrEqual(1)
            if (!ids.length) {
              return false
            }
            if (!actualRunIds.length) {
              actualRunIds.push(ids[0])
            }
            const run = await readFile(path.join(runRoot, ids[0], 'run.json'), 'utf8')
              .then(JSON.parse)
              .catch(() => null)
            return ['ok', 'failed'].includes(run?.outcome)
          },
          { timeout: config.timeoutMs }
        )
        .toBe(true)
      const run = JSON.parse(
        await readFile(path.join(runRoot, actualRunIds[0], 'run.json'), 'utf8')
      )
      await pane.getByRole('tab', { name: 'Evidence', exact: true }).click()
      await expect(pane.getByTestId('recipe-evidence')).toContainText(actualRunIds[0])
      await panel.getByRole('tab', { name: 'Evidence', exact: true }).click()
      await expect(panel.getByTestId('recipe-evidence')).toContainText(actualRunIds[0])
      screenshots.push(await captureMentuScreenshot(page, info, 'mentu-finished'))
      await pane.getByRole('tab', { name: 'Metrics', exact: true }).click()
      await expect(pane.getByTestId('recipe-metrics')).toBeVisible()
      screenshots.push(await captureMentuScreenshot(page, info, 'mentu-measurements'))
      expect(['ok', 'failed']).toContain(run.outcome)
      solverSucceeded = run.outcome === 'ok'
      solverOutcome = {
        outcome: run.outcome,
        steps: run.steps.map((step: { label: string; outcome: string }) => ({
          label: step.label,
          outcome: step.outcome
        }))
      }
    }
    if (solverSucceeded) {
      expect(await readFile(path.join(config.workspace, 'DELIVERY.md'), 'utf8')).toMatch(
        /# Delivery/
      )
    }
    passed = true
  } catch (error) {
    failure = String(error)
    if (app) {
      screenshots.push(
        await captureMentuScreenshot(await app.firstWindow(), info, 'comparison-failure')
      )
    }
    throw error
  } finally {
    try {
      if (app) {
        await session.close(app)
      }
    } finally {
      await session.dispose()
      await writeE2EResult({
        arm: config.arm,
        actualRunIds,
        screenshots,
        solverSucceeded,
        solverOutcome,
        cases: [
          {
            id: `comparison-${config.arm}-cdp`,
            status: passed ? 'passed' : 'failed',
            error: failure
          }
        ]
      })
    }
  }
})
