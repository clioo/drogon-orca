import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Locator, Page, TestInfo } from '@stablyai/playwright-test'
import { expect } from '@stablyai/playwright-test'

export async function activeWorkspacePath(page: Page): Promise<string> {
  return page.evaluate(() => {
    const state = window.__store?.getState()
    const activeId = state?.activeWorktreeId
    if (!state || !activeId) {
      throw new Error('No active workspace for the Mentu E2E fixture.')
    }
    for (const worktrees of Object.values(state.worktreesByRepo)) {
      const active = worktrees.find((candidate) => candidate.id === activeId)
      if (active) {
        return active.path
      }
    }
    throw new Error('Active workspace path was not found.')
  })
}

export async function openMentuPanel(page: Page): Promise<Locator> {
  const panel = page.locator('[data-testid="mentu-panel"]')
  if (!(await panel.isVisible())) {
    const direct = page.getByRole('button', { name: 'Mentu', exact: true }).first()
    if (await direct.isVisible()) {
      await direct.click()
    } else {
      const toggle = page.getByRole('button', { name: /Toggle right sidebar/ }).first()
      if (await toggle.isVisible()) {
        await toggle.click()
      }
      const reopened = page.getByRole('button', { name: 'Mentu', exact: true }).first()
      if (await reopened.isVisible()) {
        await reopened.click()
      } else {
        await page.getByRole('button', { name: 'More sidebar tabs', exact: true }).click()
        await page.getByRole('menuitem', { name: 'Mentu', exact: true }).click()
      }
    }
  }
  await expect(panel).toBeVisible({ timeout: 30_000 })
  return panel
}

export async function openNativeMentuTab(page: Page, panel: Locator): Promise<Locator> {
  await panel.getByRole('button', { name: 'Open full tab', exact: true }).click()
  const pane = page.locator('[data-testid="recipe-pane"]')
  await expect(pane).toBeVisible({ timeout: 30_000 })
  await expect(pane.locator('[data-testid="recipe-graph"]')).toBeVisible({ timeout: 30_000 })
  return pane
}

export async function captureMentuScreenshot(
  page: Page,
  testInfo: TestInfo,
  label: string
): Promise<string> {
  const configuredDirectory = process.env.DROGON_SESSION_MENTU_E2E_SCREENSHOT_DIR
  const directory = configuredDirectory ?? testInfo.outputDir
  await mkdir(directory, { recursive: true })
  const suffix = testInfo.testId.replaceAll(/[^A-Za-z0-9_-]/g, '_')
  const target = path.join(directory, `${suffix}-${label}.png`)
  await page.screenshot({ path: target, fullPage: true, animations: 'disabled' })
  return target
}

export async function expectMentuTextFits(
  surface: Locator,
  testId = 'mentu-review'
): Promise<void> {
  const review = surface.getByTestId(testId)
  await expect(review).toBeVisible()
  const overflow = await review.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    return Array.from(element.querySelectorAll('p')).flatMap((paragraph) => {
      const rect = paragraph.getBoundingClientRect()
      return paragraph.scrollWidth > paragraph.clientWidth + 1 ||
        rect.right > bounds.right + 1 ||
        rect.left < bounds.left - 1
        ? [paragraph.textContent]
        : []
    })
  })
  expect(overflow, `${testId}: every text field must fit its own column and surface`).toEqual([])
}

export async function surfaceState(page: Page): Promise<Record<string, unknown>> {
  const panel = page.locator('[data-testid="mentu-panel"]')
  const pane = page.locator('[data-testid="recipe-pane"]')
  return {
    panelVisible: await panel.isVisible().catch(() => false),
    paneVisible: await pane.isVisible().catch(() => false),
    panelText: (await panel.textContent().catch(() => ''))?.slice(0, 1600) ?? '',
    paneText: (await pane.textContent().catch(() => ''))?.slice(0, 1600) ?? '',
    state: await page.evaluate(() => {
      const value = window.__store?.getState()
      return {
        activeTabId: value?.activeTabId ?? null,
        activeWorktreeId: value?.activeWorktreeId ?? null,
        mentuSessionStates: Object.keys(value?.mentuSessionStatesByKey ?? {}),
        mentuRuntimeStates: Object.keys(value?.mentuRuntimeBySessionKey ?? {})
      }
    })
  }
}

export async function writeE2EResult(result: Record<string, unknown>): Promise<void> {
  const target = process.env.DROGON_SESSION_MENTU_E2E_RESULT
  if (!target) {
    return
  }
  await mkdir(path.dirname(target), { recursive: true })
  const existing: Record<string, unknown> = await readFile(target, 'utf8')
    .then((value) => JSON.parse(value) as Record<string, unknown>)
    .catch(() => ({}))
  const casesById = new Map<string, Record<string, unknown>>()
  for (const entry of [
    ...((existing.cases as Record<string, unknown>[] | undefined) ?? []),
    ...((result.cases as Record<string, unknown>[] | undefined) ?? [])
  ]) {
    if (typeof entry.id === 'string') {
      casesById.set(entry.id, entry)
    }
  }
  const screenshots = [
    ...new Set([
      ...(Array.isArray(existing.screenshots) ? existing.screenshots : []),
      ...(Array.isArray(result.screenshots) ? result.screenshots : [])
    ])
  ]
  const actualRunIds = [
    ...new Set([
      ...(Array.isArray(existing.actualRunIds) ? existing.actualRunIds : []),
      ...(Array.isArray(result.actualRunIds) ? result.actualRunIds : [])
    ])
  ]
  const states = {
    ...(existing.states as Record<string, unknown> | undefined),
    ...(result.states as Record<string, unknown> | undefined)
  }
  await writeFile(
    target,
    `${JSON.stringify({ ...existing, ...result, cases: [...casesById.values()], screenshots, actualRunIds, states }, null, 2)}\n`,
    'utf8'
  )
}
