import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Locator, Page, TestInfo } from '@stablyai/playwright-test'
import { expect } from '@stablyai/playwright-test'
import { waitForActiveWorktree, waitForSessionReady } from './store'

export const RECOVERY_RECIPE_NAME = 'Drogon Session Recovery'
export const RECOVERY_RECIPE_RELATIVE_PATH = path.join('.mentu', 'recipes', 'drogon-session-recovery.json')

function quoteForShell(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`
}

export function recoveryRecipe(): Record<string, unknown> {
  const nodeScript = [
    "const fs=require('node:fs')",
    "if(fs.existsSync('.drogon-session-first')){fs.writeFileSync('recovery-artifact.txt','good\\n')}else{fs.writeFileSync('.drogon-session-first','first\\n');fs.writeFileSync('recovery-artifact.txt','bad\\n')}",
    "console.log('DROGON_RECOVERY_COMPLETE')"
  ].join(';')
  return {
    name: RECOVERY_RECIPE_NAME,
    description: 'Deterministic verification failure followed by an explicit UI retry.',
    type: 'sequence',
    backend: 'shell',
    cloud: { enabled: false },
    x_drogon_acceptance: { unknown: true, preserve: true },
    steps: [
      {
        label: 'recover',
        backend: 'shell',
        prompt: `${quoteForShell(process.execPath)} -e ${quoteForShell(nodeScript)}`,
        completion_keyword: 'DROGON_RECOVERY_COMPLETE',
        timeout: 30,
        expected_changes: ['.drogon-session-first', 'recovery-artifact.txt'],
        x_step_acceptance: { preserve: true },
        verify: { grep_present: [{ file: 'recovery-artifact.txt', pattern: 'good', min: 1 }] }
      }
    ]
  }
}

export async function activeWorkspacePath(page: Page): Promise<string> {
  return page.evaluate(() => {
    const state = window.__store?.getState()
    const activeId = state?.activeWorktreeId
    if (!state || !activeId) throw new Error('No active workspace for the Mentu E2E fixture.')
    for (const worktrees of Object.values(state.worktreesByRepo)) {
      const active = worktrees.find((candidate) => candidate.id === activeId)
      if (active) return active.path
    }
    throw new Error('Active workspace path was not found.')
  })
}

export async function writeRecoveryRecipe(page: Page): Promise<string> {
  await waitForSessionReady(page)
  await waitForActiveWorktree(page)
  const workspace = await activeWorkspacePath(page)
  const recipePath = path.join(workspace, RECOVERY_RECIPE_RELATIVE_PATH)
  await mkdir(path.dirname(recipePath), { recursive: true })
  await writeFile(recipePath, `${JSON.stringify(recoveryRecipe(), null, 2)}\n`, 'utf8')
  return recipePath
}

export async function removeRecoveryRecipe(recipePath: string): Promise<void> {
  const workspace = path.resolve(path.dirname(recipePath), '..', '..')
  await Promise.all([
    rm(recipePath, { force: true }),
    rm(path.join(workspace, '.drogon-session-first'), { force: true }),
    rm(path.join(workspace, 'recovery-artifact.txt'), { force: true })
  ]).catch(() => {})
}

export async function openMentuPanel(page: Page): Promise<Locator> {
  const panel = page.locator('[data-testid="mentu-panel"]')
  if (!(await panel.isVisible())) {
    const direct = page.getByRole('button', { name: 'Mentu', exact: true }).first()
    if (await direct.isVisible()) {
      await direct.click()
    } else {
      const toggle = page.getByRole('button', { name: /Toggle right sidebar/ }).first()
      if (await toggle.isVisible()) await toggle.click()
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

export async function selectRecoveryRecipe(page: Page, surface: Locator): Promise<void> {
  const selector = surface.locator('[role="combobox"]').first()
  await selector.click()
  await page.getByRole('option', { name: RECOVERY_RECIPE_NAME, exact: true }).click()
}

export async function openNativeMentuTab(page: Page, panel: Locator): Promise<Locator> {
  await panel.getByRole('button', { name: 'Open full tab', exact: true }).click()
  const pane = page.locator('[data-testid="recipe-pane"]')
  await expect(pane).toBeVisible({ timeout: 30_000 })
  await expect(pane.locator('[data-testid="recipe-graph"]')).toBeVisible({ timeout: 30_000 })
  return pane
}

export async function captureMentuScreenshot(page: Page, testInfo: TestInfo, label: string): Promise<string> {
  const configuredDirectory = process.env.DROGON_SESSION_MENTU_E2E_SCREENSHOT_DIR
  const directory = configuredDirectory ?? testInfo.outputDir
  await mkdir(directory, { recursive: true })
  const suffix = testInfo.testId.replaceAll(/[^A-Za-z0-9_-]/g, '_')
  const target = path.join(directory, `${suffix}-${label}.png`)
  await page.screenshot({ path: target, fullPage: true })
  return target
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
  if (!target) return
  await mkdir(path.dirname(target), { recursive: true })
  const existing = await readFile(target, 'utf8').then((value) => JSON.parse(value) as Record<string, unknown>).catch(() => ({}))
  const casesById = new Map<string, Record<string, unknown>>()
  for (const entry of [...((existing.cases as Record<string, unknown>[] | undefined) ?? []), ...((result.cases as Record<string, unknown>[] | undefined) ?? [])]) {
    if (typeof entry.id === 'string') casesById.set(entry.id, entry)
  }
  const screenshots = [...new Set([...(Array.isArray(existing.screenshots) ? existing.screenshots : []), ...(Array.isArray(result.screenshots) ? result.screenshots : [])])]
  const actualRunIds = [...new Set([...(Array.isArray(existing.actualRunIds) ? existing.actualRunIds : []), ...(Array.isArray(result.actualRunIds) ? result.actualRunIds : [])])]
  const states = { ...((existing.states as Record<string, unknown> | undefined) ?? {}), ...((result.states as Record<string, unknown> | undefined) ?? {}) }
  await writeFile(target, `${JSON.stringify({ ...existing, ...result, cases: [...casesById.values()], screenshots, actualRunIds, states }, null, 2)}\n`, 'utf8')
}

export async function readArtifact(recipePath: string): Promise<string> {
  const workspace = path.resolve(recipePath, '..', '..', '..')
  return readFile(path.join(workspace, 'recovery-artifact.txt'), 'utf8')
}
