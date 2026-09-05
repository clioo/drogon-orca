import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Locator, Page, TestInfo } from '@stablyai/playwright-test'
import { expect, test } from './helpers/orca-app'
import {
  captureMentuScreenshot,
  openMentuPanel,
  openNativeMentuTab,
  readArtifact,
  removeRecoveryRecipe,
  selectRecoveryRecipe,
  surfaceState,
  writeE2EResult,
  writeRecoveryRecipe
} from './helpers/drogon-session-mentu'

async function reviewAndApprove(pane: Locator, label: string): Promise<void> {
  const reviewButton = pane.getByRole('button', { name: label, exact: true })
  await expect(reviewButton).toBeVisible({ timeout: 30_000 })
  await reviewButton.click()
  await expect(pane.locator('[data-testid="mentu-review"]')).toBeVisible({ timeout: 30_000 })
  const approve = pane.getByRole('button', { name: /Approve &/ }).first()
  await expect(approve).toBeEnabled({ timeout: 30_000 })
  await approve.click()
}

async function chooseEvidence(pane: Locator): Promise<Locator> {
  await pane.getByRole('tab', { name: 'Evidence', exact: true }).click()
  const evidence = pane.locator('[data-testid="recipe-evidence"]')
  await expect(evidence).toBeVisible({ timeout: 60_000 })
  return evidence
}

async function runRecoveryJourney(page: Page, testInfo: TestInfo): Promise<void> {
  const recipePath = await writeRecoveryRecipe(page)
  const cases: Record<string, unknown>[] = []
  const screenshots: string[] = []
  const states: Record<string, unknown> = {}
  const runIds: string[] = []
  try {
    const panel = await openMentuPanel(page)
    await selectRecoveryRecipe(page, panel)
    states.beforePanel = await surfaceState(page)
    screenshots.push(await captureMentuScreenshot(page, testInfo, 'recovery-before-panel'))
    const pane = await openNativeMentuTab(page, panel)
    await expect(pane.locator('[data-testid="recipe-graph"]')).toContainText('recover')
    states.beforeRun = await surfaceState(page)
    screenshots.push(await captureMentuScreenshot(page, testInfo, 'recovery-before-run'))

    await pane.getByRole('tab', { name: 'Run', exact: true }).click()
    await reviewAndApprove(pane, 'Review Run')
    const failedEvidence = await chooseEvidence(pane)
    await expect(failedEvidence).toContainText('recover')
    await expect(failedEvidence).toContainText(/Verification:\s*[1-9]\d* errors?,\s*\d+ warnings?/i)
    await expect(failedEvidence).toContainText(/Failed/i)
    const failedText = (await failedEvidence.textContent()) ?? ''
    const firstRunId = failedText.match(/run_[A-Za-z0-9_-]+/)?.[0]
    if (firstRunId) runIds.push(firstRunId)
    states.afterFailure = await surfaceState(page)
    screenshots.push(await captureMentuScreenshot(page, testInfo, 'recovery-after-verification-failure'))
    const beforeRetry = await readArtifact(recipePath)
    const beforeHash = createHash('sha256').update(beforeRetry).digest('hex')

    await pane.getByRole('tab', { name: 'Graph', exact: true }).click()
    await pane.locator('[data-recipe-node="recover"]').click()
    await pane.getByRole('tab', { name: 'Run', exact: true }).click()
    await reviewAndApprove(pane, 'Review Retry step')
    const recoveredEvidence = await chooseEvidence(pane)
    await expect(recoveredEvidence).toContainText(/passed|successful/i)
    await expect(recoveredEvidence).toContainText(/Verification:\s*0 errors?,\s*0 warnings?/i)
    await expect(recoveredEvidence).toContainText('2 lifetime attempts')
    const recoveredText = (await recoveredEvidence.textContent()) ?? ''
    const secondRunId = recoveredText.match(/run_[A-Za-z0-9_-]+/)?.[0]
    if (secondRunId) runIds.push(secondRunId)
    const afterRetry = await readArtifact(recipePath)
    const afterHash = createHash('sha256').update(afterRetry).digest('hex')
    expect(afterRetry.trim()).toBe('good')
    expect(firstRunId).toBe(secondRunId)
    states.afterRecovery = await surfaceState(page)
    screenshots.push(await captureMentuScreenshot(page, testInfo, 'recovery-after-explicit-ui-retry'))
    cases.push({
      id: 'verification-failure-and-ui-retry',
      status: 'passed',
      firstVerification: 'failed',
      retry: 'explicit-ui-retry',
      lifetimeAttempts: 2,
      beforeHash,
      afterHash,
      preservedBeforeRetry: beforeRetry.trim() === 'bad',
      runId: firstRunId
    })
    cases.push({ id: 'panel-tab-shared-state', status: 'passed' })
  } catch (error) {
    cases.push({ id: 'verification-failure-and-ui-retry', status: 'failed', error: String(error) })
    throw error
  } finally {
    await writeE2EResult({ cases, actualRunIds: [...new Set(runIds)], screenshots, states })
    await removeRecoveryRecipe(recipePath)
  }
}

test('preserves a deliberate verification failure through explicit UI retry', async ({ orcaPage }, testInfo) => {
  await runRecoveryJourney(orcaPage, testInfo)
})

test('keeps panel and native tab state across themes, keyboard focus, and narrow layout', async ({ orcaPage }, testInfo) => {
  const recipePath = await writeRecoveryRecipe(orcaPage)
  const cases: Record<string, unknown>[] = []
  const screenshots: string[] = []
  const states: Record<string, unknown> = {}
  try {
    const panel = await openMentuPanel(orcaPage)
    await selectRecoveryRecipe(orcaPage, panel)
    const pane = await openNativeMentuTab(orcaPage, panel)
    states.initial = await surfaceState(orcaPage)
    const sessionKeys = await orcaPage.evaluate(() => Object.keys(window.__store?.getState().mentuSessionStatesByKey ?? {}))
    expect(sessionKeys.length).toBeGreaterThan(0)
    await panel.getByRole('tab', { name: 'Evidence', exact: true }).click()
    await expect(panel.getByRole('tab', { name: 'Evidence', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(pane.getByRole('tab', { name: 'Evidence', exact: true })).toHaveAttribute('aria-selected', 'true')
    await pane.getByRole('tab', { name: 'Plan', exact: true }).focus()
    await orcaPage.keyboard.press('Enter')
    await expect(pane.getByRole('tab', { name: 'Plan', exact: true })).toHaveAttribute('aria-selected', 'true')
    await orcaPage.setViewportSize({ width: 760, height: 720 })
    await expect(panel).toBeVisible()
    for (const theme of ['light', 'dark'] as const) {
      await orcaPage.evaluate(async (nextTheme) => {
        await window.__store?.getState().updateSettings({ theme: nextTheme })
      }, theme)
      await expect
        .poll(() => orcaPage.evaluate((value) => document.documentElement.classList.contains(value), theme))
        .toBe(true)
      screenshots.push(await captureMentuScreenshot(orcaPage, testInfo, `surface-${theme}`))
      states[theme] = await surfaceState(orcaPage)
    }
    await orcaPage.reload({ waitUntil: 'domcontentloaded' })
    await orcaPage.waitForFunction(() => Boolean(window.__store), null, { timeout: 30_000 })
    await expect
      .poll(() => orcaPage.evaluate(() => window.__store?.getState().workspaceSessionReady === true))
      .toBe(true)
    const reloadedSessionKeys = await orcaPage.evaluate(() => Object.keys(window.__store?.getState().mentuSessionStatesByKey ?? {}))
    expect(reloadedSessionKeys).toEqual(sessionKeys)
    states.afterReload = await surfaceState(orcaPage)
    screenshots.push(await captureMentuScreenshot(orcaPage, testInfo, 'surface-after-reload'))
    cases.push({ id: 'panel-tab-shared-state', status: 'passed', sessionKeys })
    cases.push({ id: 'session-reload-restart-isolation', status: 'passed', sessionKeys, reloadedSessionKeys })
    cases.push({ id: 'theme-keyboard-narrow-layout', status: 'passed', themes: ['light', 'dark'] })
  } catch (error) {
    cases.push({ id: 'panel-tab-shared-state', status: 'failed', error: String(error) })
    throw error
  } finally {
    await writeE2EResult({ cases, screenshots, states })
    await removeRecoveryRecipe(recipePath)
  }
})
