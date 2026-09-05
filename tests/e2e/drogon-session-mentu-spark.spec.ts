import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readFile, readdir, realpath, rm } from 'node:fs/promises'
import path from 'node:path'
import { expect, test as base } from './helpers/orca-app'
import {
  activeWorkspacePath,
  captureMentuScreenshot,
  expectMentuTextFits,
  openMentuPanel,
  openNativeMentuTab,
  writeE2EResult
} from './helpers/drogon-session-mentu'

const ENABLED = process.env.DROGON_MENTU_LIVE_E2E === '1'
const MODEL = 'qwen3.6-35b-a3b-nvfp4-fast'
type LiveFixture = {
  shell: string
  workspace: string
  inputName: string
  artifactName: string
  inputHash: string
  profileDirectory: string
  launcherDirectory: string
  invocationLog: string
  runtime: { executable: string; sha256: string }
}

function evidenceRoot(): string {
  const result = process.env.DROGON_SESSION_MENTU_E2E_RESULT
  if (!result) {
    throw new Error('Live E2E requires an attempt-owned result path')
  }
  return path.join(path.dirname(result), 'live-e2e')
}

const test = base.extend<{ liveFixture: LiveFixture | null }>({
  liveFixture: async ({ testRepoPath, registerPostElectronShutdownCleanup }, provideFixture) => {
    if (!ENABLED) {
      await provideFixture(null)
      return
    }
    const raw = execFileSync(
      process.execPath,
      ['config/scripts/drogon-mentu-session/live-fixture.mjs', testRepoPath, evidenceRoot()],
      { encoding: 'utf8', timeout: 60_000 }
    )
    const fixture = JSON.parse(raw) as LiveFixture
    registerPostElectronShutdownCleanup(() =>
      rm(fixture.profileDirectory, { recursive: true, force: true })
    )
    await provideFixture(fixture)
  },
  launchEnv: async ({ liveFixture }, provideFixture) => {
    const credentials = Object.fromEntries(
      Object.keys(process.env)
        .filter((key) => /API[_-]?KEY|AUTH|TOKEN|SECRET|PASSWORD|CREDENTIAL/i.test(key))
        .map((key) => [key, undefined])
    )
    await provideFixture({
      ...credentials,
      ...(liveFixture
        ? {
            SHELL: liveFixture.shell,
            PATH: [
              liveFixture.launcherDirectory,
              path.dirname(process.execPath),
              '/opt/homebrew/bin',
              '/usr/bin',
              '/bin'
            ].join(path.delimiter),
            DROGON_SPARK_TRANSPORT_KEY: process.env.DROGON_MENTU_TRANSPORT_KEY
          }
        : {})
    })
  }
})
test.use({ minimumSeededWorktreeCount: 1 })

test('launches a real Pi read through Mentu and preserves verifiable session evidence', async ({
  orcaPage,
  liveFixture
}, info) => {
  test.skip(!ENABLED, 'Spark is enabled only by the explicit live orchestrator gate.')
  test.setTimeout(300_000)
  if (!liveFixture) {
    throw new Error('The live fixture was not prepared')
  }
  const workspace = await realpath(await activeWorkspacePath(orcaPage))
  expect(workspace).toBe(liveFixture.workspace)
  const screenshots: string[] = []
  const artifacts: string[] = []
  const cases: Record<string, unknown>[] = []
  const runIds: string[] = []
  const runRoot = path.join(workspace, '.mentu', 'runs')
  const root = evidenceRoot()
  try {
    const panel = await openMentuPanel(orcaPage)
    await panel.getByRole('combobox').click()
    await orcaPage
      .getByRole('option', { name: 'Drogon Live Pi Mentu Acceptance', exact: true })
      .click()
    const pane = await openNativeMentuTab(orcaPage, panel)
    await pane.getByRole('tab', { name: 'Run', exact: true }).click()
    await pane.getByRole('button', { name: 'Review Run', exact: true }).click()
    await expect(pane.getByTestId('mentu-review')).toContainText('Ready')
    await expect(pane.getByTestId('mentu-review')).toContainText(MODEL)
    const reviewedScope = await orcaPage.evaluate(() =>
      Object.values(window.__store!.getState().mentuRuntimeBySessionKey)
        .map((value) => value.admission?.review?.scope)
        .find(Boolean)
    )
    expect(reviewedScope?.pi?.path).toBe(path.join(liveFixture.launcherDirectory, 'pi'))
    expect(reviewedScope?.runner.path).toBe(await realpath(liveFixture.runtime.executable))
    expect(reviewedScope?.runner.sha256).toBe(liveFixture.runtime.sha256)
    await expectMentuTextFits(pane)
    await expectMentuTextFits(panel)
    screenshots.push(await captureMentuScreenshot(orcaPage, info, 'live-reviewed'))
    await pane.getByRole('button', { name: 'Approve & run', exact: true }).click()
    await expect
      .poll(
        async () => {
          const ids = (await readdir(runRoot).catch(() => [])).filter((name) =>
            name.startsWith('run_')
          )
          expect(ids.length).toBeLessThanOrEqual(1)
          if (!ids[0]) {
            return 'waiting'
          }
          if (!runIds.length) {
            runIds.push(ids[0])
          }
          const run = await readFile(path.join(runRoot, ids[0], 'run.json'), 'utf8')
            .then(JSON.parse)
            .catch(() => null)
          return run?.outcome === 'ok' || run?.outcome === 'failed' ? 'finished' : 'waiting'
        },
        { timeout: 240_000 }
      )
      .toBe('finished')
    const completedRun = JSON.parse(
      await readFile(path.join(runRoot, runIds[0], 'run.json'), 'utf8')
    )
    expect(completedRun.outcome).toBe('ok')
    const input = await readFile(path.join(workspace, liveFixture.inputName))
    const artifact = await readFile(path.join(workspace, liveFixture.artifactName))
    expect(artifact.equals(input)).toBe(true)
    expect(createHash('sha256').update(input).digest('hex')).toBe(liveFixture.inputHash)
    await pane.getByRole('tab', { name: 'Evidence', exact: true }).click()
    await expect(pane.getByTestId('recipe-evidence')).toContainText(runIds[0])
    await expect(pane.getByTestId('recipe-evidence')).toContainText('inspect-fixture')
    await expect(pane.getByTestId('recipe-evidence')).toContainText('materialize-artifact')
    await expect(pane.getByTestId('recipe-evidence')).toContainText('Verification: 0 errors')
    await panel.getByRole('tab', { name: 'Evidence', exact: true }).click()
    await expect(panel).toContainText(runIds[0])
    for (const surface of [pane, panel]) {
      await expectMentuTextFits(surface, 'recipe-evidence')
      await expect(surface.getByRole('tab', { name: 'Evidence', exact: true })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    }
    screenshots.push(await captureMentuScreenshot(orcaPage, info, 'live-panel-and-tab'))
    await orcaPage.reload()
    await expect(orcaPage.getByTestId('recipe-pane')).toBeVisible({ timeout: 30_000 })
    await orcaPage
      .getByTestId('recipe-pane')
      .getByRole('tab', { name: 'Evidence', exact: true })
      .click()
    await expect(orcaPage.getByTestId('recipe-pane')).toContainText(runIds[0])
    await expect(orcaPage.getByTestId('recipe-pane')).toContainText('Verification: 0 errors')
    await expect(orcaPage.getByTestId('mentu-panel')).toBeVisible({ timeout: 30_000 })
    await expect(orcaPage.getByTestId('mentu-panel')).toContainText(runIds[0])
    screenshots.push(await captureMentuScreenshot(orcaPage, info, 'live-after-reload'))
    cases.push({
      id: 'panel-tab-run-identity',
      status: 'passed',
      runId: runIds[0],
      runner: reviewedScope?.runner
    })
  } catch (error) {
    cases.push({ id: 'live-electron-journey', status: 'failed', error: String(error) })
    screenshots.push(await captureMentuScreenshot(orcaPage, info, 'live-failure'))
    throw error
  } finally {
    for (const name of [liveFixture.inputName, liveFixture.artifactName]) {
      const target = path.join(root, name)
      await copyFile(path.join(workspace, name), target)
        .then(() => artifacts.push(target))
        .catch((error) => {
          if (error.code !== 'ENOENT') {
            throw error
          }
        })
    }
    for (const id of runIds) {
      const targetRoot = path.join(root, id)
      await mkdir(targetRoot, { recursive: true })
      for (const entry of await readdir(path.join(runRoot, id), { withFileTypes: true })) {
        if (!entry.isFile()) {
          continue
        }
        const target = path.join(targetRoot, entry.name)
        await copyFile(path.join(runRoot, id, entry.name), target)
        artifacts.push(target)
      }
    }
    await writeE2EResult({
      cases,
      actualRunIds: runIds,
      screenshots,
      artifacts,
      fixturePath: path.join(root, 'fixture.json'),
      inputName: liveFixture.inputName,
      artifactName: liveFixture.artifactName
    })
  }
})
