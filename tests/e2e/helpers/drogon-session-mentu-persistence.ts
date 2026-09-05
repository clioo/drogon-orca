import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  expect,
  type ElectronApplication,
  type Page,
  type TestInfo
} from '@stablyai/playwright-test'
import { attachRepoAndOpenTerminal, createRestartSession } from './orca-restart'
import { ensureTerminalVisible, waitForSessionReady, waitForStartupWorktreeRefresh } from './store'
import {
  captureMentuScreenshot,
  openMentuPanel,
  openNativeMentuTab,
  writeE2EResult
} from './drogon-session-mentu'

async function paneSource(page: Page): Promise<ReturnType<Page['getByLabel']>> {
  const pane = page.getByTestId('recipe-pane')
  await expect(pane).toBeVisible({ timeout: 30_000 })
  await pane.getByRole('tab', { name: 'Run', exact: true }).click()
  const field = pane.getByLabel('Mentu source JSON')
  if (!(await field.isVisible())) {
    await pane.getByText(/^Source JSON \(/).click()
  }
  return field
}

async function panelSource(page: Page): Promise<ReturnType<Page['getByLabel']>> {
  const panel = await openMentuPanel(page)
  const field = panel.getByLabel('Mentu source JSON')
  if (!(await field.isVisible())) {
    await panel.getByText('Sources and settings', { exact: true }).click()
  }
  return field
}

export async function runMentuSessionPersistenceJourney(
  repoPath: string,
  info: TestInfo
): Promise<void> {
  const recipeName = 'Session identity fixture'
  const source = `${JSON.stringify({ name: recipeName, type: 'sequence', x_fixture: 'preserved', steps: [{ label: 'identity-step', backend: 'shell', prompt: 'echo IDENTITY_COMPLETE', completion_keyword: 'IDENTITY_COMPLETE', expected_changes: [], timeout: 5 }] }, null, 2)}\n`
  const recipePath = path.join(repoPath, '.mentu', 'recipes', 'session-identity.json')
  mkdirSync(path.dirname(recipePath), { recursive: true })
  writeFileSync(recipePath, source)
  const draftA = `${source.trimEnd().slice(0, -1)}, "x_session_draft": "SESSION_A_DRAFT" }\n`
  const draftB = `${source.trimEnd().slice(0, -1)}, "x_session_draft": "SESSION_B_DRAFT" }\n`
  const session = createRestartSession(info)
  let app: ElectronApplication | null = null
  const screenshots: string[] = []
  let themesPassed = false
  try {
    const first = await session.launch()
    app = first.app
    const page = first.page
    await waitForSessionReady(page)
    await waitForStartupWorktreeRefresh(page)
    await attachRepoAndOpenTerminal(page, repoPath)
    await ensureTerminalVisible(page)
    await expect(page.getByRole('button', { name: 'New tab', exact: true })).toBeVisible()
    await page.context().tracing.start({ screenshots: true, snapshots: true })
    const panel = await openMentuPanel(page)
    await panel.getByRole('combobox').click()
    await page.getByRole('option', { name: recipeName, exact: true }).click()
    await expect(await panelSource(page)).toHaveValue(source)
    await (await panelSource(page)).fill(draftA)
    const pane = await openNativeMentuTab(page, panel)
    const mentuTabId = await page.getByTestId('recipe-tab').getAttribute('data-tab-id')
    if (!mentuTabId) {
      throw new Error('Mentu tab has no UI identity')
    }
    await expect(await paneSource(page)).toHaveValue(draftA)
    await pane.getByRole('tab', { name: 'Graph', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(pane.getByRole('tab', { name: 'Graph', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await expect(panel.getByRole('tab', { name: 'Plan', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await page.setViewportSize({ width: 1000, height: 760 })
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate(async (value) => {
        await window.__store!.getState().updateSettings({ theme: value })
      }, theme)
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`))
      await expect(pane.getByTestId('recipe-graph')).toContainText('identity-step')
      await expect(await panelSource(page)).toHaveValue(draftA)
      const button = panel.getByRole('button', { name: 'Open full tab', exact: true })
      await expect(button).toBeVisible()
      const bounds = await button.boundingBox()
      expect(bounds).not.toBeNull()
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(1001)
      screenshots.push(await captureMentuScreenshot(page, info, `session-${theme}-narrow`))
    }
    themesPassed = true
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('button', { name: 'New tab', exact: true }).click()
    await page.getByRole('menuitem', { name: /^New Terminal/ }).click()
    const secondTabId = await page
      .locator('[data-testid="sortable-tab"][data-active="true"]')
      .getAttribute('data-tab-id')
    if (!secondTabId || secondTabId === mentuTabId) {
      throw new Error('Second terminal did not get a distinct identity')
    }
    await panel.getByRole('combobox').click()
    await page.getByRole('option', { name: recipeName, exact: true }).click()
    await expect(await panelSource(page)).toHaveValue(source)
    await (await panelSource(page)).fill(draftB)
    await page.locator(`[data-tab-id="${mentuTabId}"]`).click()
    await expect(await paneSource(page)).toHaveValue(draftA)
    await expect(await panelSource(page)).toHaveValue(draftA)
    screenshots.push(await captureMentuScreenshot(page, info, 'session-a-before-reload'))
    await page.reload()
    await waitForSessionReady(page)
    await expect(await paneSource(page)).toHaveValue(draftA)
    screenshots.push(await captureMentuScreenshot(page, info, 'session-a-after-reload'))
    await session.close(app)
    app = null
    const second = await session.launch()
    app = second.app
    await waitForSessionReady(second.page)
    await second.page.context().tracing.start({ screenshots: true, snapshots: true })
    await expect(await paneSource(second.page)).toHaveValue(draftA)
    screenshots.push(await captureMentuScreenshot(second.page, info, 'session-a-after-app-restart'))
    await second.page.locator(`[data-tab-id="${secondTabId}"]`).click()
    await expect(await panelSource(second.page)).toHaveValue(draftB)
    screenshots.push(await captureMentuScreenshot(second.page, info, 'session-b-after-app-restart'))
    await writeE2EResult({
      screenshots,
      cases: [
        {
          id: 'session-reload-restart-isolation',
          status: 'passed',
          workspace: repoPath,
          sameWorkspaceSessions: 2,
          fullAppLaunches: 2,
          rendererReloads: 1
        },
        {
          id: 'theme-keyboard-narrow-layout',
          status: 'passed',
          themes: ['light', 'dark'],
          width: 1000
        }
      ]
    })
  } catch (error) {
    if (app) {
      const failurePage = await app.firstWindow()
      screenshots.push(await captureMentuScreenshot(failurePage, info, 'persistence-failure'))
      await info.attach('persistence-dom', {
        body: await failurePage.locator('body').ariaSnapshot(),
        contentType: 'text/plain'
      })
      await failurePage
        .context()
        .tracing.stop({ path: info.outputPath('persistence-trace.zip') })
        .catch(() => {})
    }
    await writeE2EResult({
      screenshots,
      cases: [
        { id: 'session-reload-restart-isolation', status: 'failed', error: String(error) },
        { id: 'theme-keyboard-narrow-layout', status: themesPassed ? 'passed' : 'failed' }
      ]
    })
    throw error
  } finally {
    try {
      if (app) {
        await session.close(app)
      }
    } finally {
      await session.dispose()
    }
  }
}
