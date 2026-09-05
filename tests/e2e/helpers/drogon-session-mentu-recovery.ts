import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import {
  expect,
  type Page,
  type ElectronApplication,
  type TestInfo
} from '@stablyai/playwright-test'
import { expectMentuTextFits, writeE2EResult } from './drogon-session-mentu'

export async function runMentuRecoveryJourney(
  orcaPage: Page,
  electronApp: ElectronApplication,
  info: TestInfo
): Promise<void> {
  const resultPath = process.env.DROGON_SESSION_MENTU_E2E_RESULT
  const outputRoot = resultPath ? path.join(path.dirname(resultPath), 'recovery') : info.outputDir
  mkdirSync(outputRoot, { recursive: true })
  const outputPath = (name: string): string => path.join(outputRoot, name)
  const appPath = await electronApp.evaluate(({ app }) => app.getAppPath())
  const workspace = await orcaPage.evaluate(() => {
    const state = window.__store!.getState()
    const active = Object.values(state.worktreesByRepo)
      .flat()
      .find((w) => w.id === state.activeWorktreeId)
    if (!active) {
      throw new Error('No disposable test workspace')
    }
    return active.path
  })
  const relative = '.mentu/recipes/coordinator-recovery.json'
  const recipePath = path.join(workspace, relative)
  const program =
    "const fs=require('node:fs'); const retry=fs.existsSync('recovery-first.txt'); fs.writeFileSync('recovery-first.txt','first'); fs.writeFileSync('recovery-proof.txt',retry?'good\\n':'bad\\n'); console.log('RECOVERY_COMPLETE')"
  const quote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`
  mkdirSync(path.dirname(recipePath), { recursive: true })
  writeFileSync(
    recipePath,
    JSON.stringify(
      {
        name: 'Coordinator recovery',
        description: 'A deliberate verification failure with explicit recovery.',
        type: 'sequence',
        backend: 'shell',
        steps: [
          {
            label: 'recover',
            prompt: `${quote(process.execPath)} -e ${quote(program)}`,
            completion_keyword: 'RECOVERY_COMPLETE',
            timeout: 30,
            expected_changes: ['recovery-first.txt', 'recovery-proof.txt'],
            verify: {
              grep_present: [
                {
                  file: 'recovery-proof.txt',
                  pattern: 'good',
                  min: 1,
                  description: 'The retry repairs the deliberately invalid artifact.'
                }
              ],
              commands: [
                `${quote(process.execPath)} -e ${quote("require('node:assert/strict').equal(require('node:fs').readFileSync('recovery-proof.txt','utf8').trim(),'good')")}`
              ]
            }
          }
        ]
      },
      null,
      2
    )
  )
  const lock = JSON.parse(
    readFileSync(path.join(appPath, '.mentu', 'mentu-runtime-lock.json'), 'utf8')
  )
  const runner = path.resolve(appPath, lock.executable)
  expect(runner.startsWith(path.join(appPath, '.mentu', 'runtime') + path.sep)).toBe(true)
  expect(createHash('sha256').update(readFileSync(runner)).digest('hex')).toBe(lock.sha256)
  for (const args of [
    ['check', recipePath],
    ['doctor', recipePath, '--strict']
  ]) {
    await info.attach(args[0], {
      body: execFileSync(runner, args, { cwd: workspace, encoding: 'utf8', timeout: 20_000 }),
      contentType: 'text/plain'
    })
  }
  execFileSync('git', ['add', relative], { cwd: workspace })
  execFileSync(
    'git',
    ['-c', 'commit.gpgsign=false', 'commit', '-m', 'Seed real Mentu recovery fixture'],
    { cwd: workspace }
  )

  await orcaPage.getByRole('button', { name: 'New tab', exact: true }).click()
  await orcaPage.getByRole('menuitem', { name: 'Mentu', exact: true }).click()
  const pane = orcaPage.getByTestId('recipe-pane')
  await expect(pane.getByTestId('recipe-graph')).toContainText('recover')
  await pane.getByRole('tab', { name: 'Run', exact: true }).click()
  await pane.getByRole('button', { name: 'Review Run', exact: true }).click()
  await expect(pane.getByTestId('mentu-review')).toContainText('Ready')
  await expectMentuTextFits(pane)
  await pane.getByRole('button', { name: 'Approve & run', exact: true }).click()
  await expect
    .poll(() => {
      try {
        return readFileSync(path.join(workspace, 'recovery-proof.txt'), 'utf8')
      } catch {
        return ''
      }
    })
    .toBe('bad\n')
  const failureStatus = pane.getByTestId('recipe-runtime-status')
  await expect(failureStatus).toContainText('Recipe execution failed:')
  await expect(failureStatus).not.toContainText('Mentu Recipes unavailable:')
  await failureStatus.getByRole('button', { name: 'View evidence', exact: true }).click()
  const evidence = pane.getByTestId('recipe-evidence')
  const runRoot = path.join(workspace, '.mentu', 'runs')
  const runIds = readdirSync(runRoot).filter((name) => name.startsWith('run_'))
  expect(runIds).toHaveLength(1)
  const runId = runIds[0]
  const runDir = path.join(runRoot, runId)
  await expect
    .poll(() => {
      try {
        return JSON.parse(readFileSync(path.join(runDir, 'run.json'), 'utf8')).outcome
      } catch {
        return ''
      }
    })
    .toBe('failed')
  const before = JSON.parse(readFileSync(path.join(runDir, 'run.json'), 'utf8'))
  const beforeEvents = readFileSync(path.join(runDir, 'events.jsonl'), 'utf8')
  writeFileSync(outputPath('before-run.json'), JSON.stringify(before, null, 2))
  writeFileSync(outputPath('before-events.jsonl'), beforeEvents)
  writeFileSync(outputPath('before-state.json'), readFileSync(path.join(runDir, 'state.json')))
  expect(before.outcome).toBe('failed')
  await expect(evidence).toContainText('Verification: 1 error, 1 warning')
  await expect(evidence).toContainText(/failed/i)
  await evidence.getByText('Verification details').click()
  await expect(evidence).toContainText('The retry repairs the deliberately invalid artifact.')
  await orcaPage.screenshot({ path: outputPath('verification-failed.png') })

  await pane.getByRole('tab', { name: 'Graph', exact: true }).click()
  await pane.locator('[data-recipe-node="recover"]').click()
  await pane.getByRole('tab', { name: 'Run', exact: true }).click()
  await pane.getByRole('button', { name: 'Review Retry step', exact: true }).click()
  await expect(pane.getByTestId('mentu-review')).toContainText('Ready')
  await orcaPage.screenshot({ path: outputPath('retry-review.png') })
  await pane.getByRole('button', { name: 'Approve & retry step', exact: true }).click()
  await expect
    .poll(() => readFileSync(path.join(workspace, 'recovery-proof.txt'), 'utf8'))
    .toBe('good\n')
  await pane.getByRole('tab', { name: 'Evidence', exact: true }).click()
  await expect(evidence).toContainText('2 lifetime attempts')
  await expect(evidence).toContainText('Verification: 0 errors')
  const after = JSON.parse(readFileSync(path.join(runDir, 'run.json'), 'utf8'))
  const afterEvents = readFileSync(path.join(runDir, 'events.jsonl'), 'utf8')
  expect(after.outcome).toBe('ok')
  expect(afterEvents.startsWith(beforeEvents)).toBe(true)
  expect(readdirSync(runRoot).filter((name) => name.startsWith('run_'))).toEqual([runId])
  writeFileSync(outputPath('after-run.json'), JSON.stringify(after, null, 2))
  writeFileSync(outputPath('after-state.json'), readFileSync(path.join(runDir, 'state.json')))
  writeFileSync(outputPath('after-events.jsonl'), afterEvents)

  await orcaPage.getByRole('button', { name: 'Mentu', exact: true }).click()
  const panel = orcaPage.getByTestId('mentu-panel')
  await panel.getByRole('tab', { name: 'Evidence', exact: true }).click()
  await expect(panel).toContainText(runId)
  await expect(pane).toContainText(runId)
  await expectMentuTextFits(panel, 'recipe-evidence')
  await expectMentuTextFits(pane, 'recipe-evidence')
  await orcaPage.screenshot({ path: outputPath('recovered-panel-and-tab.png') })
  await orcaPage.reload()
  await expect(orcaPage.getByTestId('recipe-pane')).toBeVisible({ timeout: 30_000 })
  await orcaPage
    .getByTestId('recipe-pane')
    .getByRole('tab', { name: 'Evidence', exact: true })
    .click()
  await expect(orcaPage.getByTestId('recipe-pane')).toContainText(runId, { timeout: 30_000 })
  await expect(orcaPage.getByTestId('recipe-pane')).toContainText('2 lifetime attempts')
  await expect(orcaPage.getByTestId('recipe-pane')).toContainText(
    'Verification: 0 errors, 0 warnings'
  )
  expect(readFileSync(path.join(runDir, 'events.jsonl'), 'utf8')).toBe(afterEvents)
  expect(readdirSync(runRoot).filter((name) => name.startsWith('run_'))).toEqual([runId])
  await orcaPage.screenshot({ path: outputPath('after-renderer-reload.png') })
  const names = [
    'before-run.json',
    'before-state.json',
    'before-events.jsonl',
    'after-run.json',
    'after-state.json',
    'after-events.jsonl'
  ]
  await writeE2EResult({
    actualRunIds: [runId],
    artifacts: names.map((name) => outputPath(name)),
    screenshots: [
      'verification-failed.png',
      'retry-review.png',
      'recovered-panel-and-tab.png',
      'after-renderer-reload.png'
    ].map((name) => outputPath(name)),
    cases: [
      {
        id: 'verification-failure-and-ui-retry',
        status: 'passed',
        runId,
        lifetimeAttempts: 2,
        rawRecords: names.map((name) => outputPath(name))
      },
      { id: 'panel-tab-shared-state', status: 'passed', runId },
      { id: 'renderer-reload-evidence', status: 'passed', runId }
    ]
  })
}
