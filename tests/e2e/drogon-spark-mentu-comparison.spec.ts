import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Locator, Page, TestInfo } from '@stablyai/playwright-test'
import { expect, test } from './helpers/orca-app'
import { createTerminalTabFromMenu } from './helpers/terminal-tab-menu'
import { execInTerminal, waitForActivePanePtyId, waitForTerminalOutput } from './helpers/terminal'
import {
  activeWorkspacePath,
  captureMentuScreenshot,
  openMentuPanel,
  openNativeMentuTab,
  surfaceState,
  writeE2EResult
} from './helpers/drogon-session-mentu'

const COMPARISON_RECIPE_NAME = 'Drogon Spark Mentu Comparison'
const MODEL = 'qwen3.6-35b-a3b-nvfp4-fast'
const ENABLED = process.env.DROGON_SPARK_MENTU_COMPARISON_E2E === '1'
const ARM = process.env.DROGON_COMPARISON_ARM
const BASELINE_PROMPT =
  process.env.DROGON_COMPARISON_BASELINE_PROMPT ??
  'Analyze TASK.md and form a repair plan. Repair the fixture in place. Run node tests/visible-tests.mjs and correct failures. Write DELIVERY.md with the exact checks and outcomes.'

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`
}

async function waitForArtifact(filePath: string, timeoutMs: number): Promise<string> {
  let content = ''
  await expect
    .poll(
      async () => {
        content = await readFile(filePath, 'utf8').catch(() => '')
        return content
      },
      {
        timeout: timeoutMs,
        message: `Comparison artifact did not appear: ${path.basename(filePath)}`
      }
    )
    .toMatch(/\S/)
  return content
}

function artifactHash(content: string): string {
  return createHash('sha256').update(content).digest('hex')
}

async function approveComparisonRun(pane: Locator): Promise<void> {
  await pane.getByRole('tab', { name: 'Run', exact: true }).click()
  await pane.getByRole('button', { name: 'Review Run', exact: true }).click()
  const review = pane.locator('[data-testid="mentu-review"]')
  await expect(review).toContainText(MODEL)
  await expect(review).toContainText('provider spark')
  await pane.getByRole('button', { name: 'Approve & run', exact: true }).click()
}

async function comparisonRecipeSource(solverRoot: string): Promise<string> {
  const sourcePath = process.env.DROGON_COMPARISON_RECIPE_SOURCE
  if (!sourcePath) {
    throw new Error('The comparison E2E recipe source is not configured.')
  }
  const recipe = JSON.parse(await readFile(sourcePath, 'utf8')) as Record<string, unknown>
  recipe.name = COMPARISON_RECIPE_NAME
  recipe.steps = (recipe.steps as Record<string, unknown>[]).map((step) => ({
    ...step,
    dir: solverRoot
  }))
  return `${JSON.stringify(recipe, null, 2)}\n`
}

async function runBaseline(page: Page, testInfo: TestInfo): Promise<void> {
  const solverRoot = process.env.DROGON_COMPARISON_BASELINE_WORKSPACE
  if (!solverRoot) {
    throw new Error('The comparison baseline workspace is not configured.')
  }
  const deliveryPath = path.join(solverRoot, 'DELIVERY.md')
  const screenshots: string[] = []
  const states: Record<string, unknown> = {}
  const cases: Record<string, unknown>[] = []
  try {
    await expect(page.locator('body')).toBeVisible()
    const tabId = await createTerminalTabFromMenu(page)
    states.before = await surfaceState(page)
    screenshots.push(await captureMentuScreenshot(page, testInfo, 'comparison-baseline-before'))
    const ptyId = await waitForActivePanePtyId(page)
    const args = [
      '--mode',
      'json',
      '--print',
      '--provider',
      'spark',
      '--model',
      MODEL,
      '--no-session',
      '--no-extensions',
      '--no-skills',
      '--no-context-files',
      '--no-prompt-templates',
      '--no-approve',
      '--no-themes',
      '--thinking',
      'off',
      '--tools',
      'read,write,edit,bash',
      BASELINE_PROMPT
    ]
      .map(shellQuote)
      .join(' ')
    await execInTerminal(page, ptyId, `cd ${shellQuote(solverRoot)} && pi ${args}`)
    await waitForArtifact(deliveryPath, 90 * 60 * 1000)
    await waitForTerminalOutput(page, 'DELIVERY', 30_000, 12_000).catch(() => {})
    states.after = await surfaceState(page)
    screenshots.push(await captureMentuScreenshot(page, testInfo, 'comparison-baseline-after'))
    const delivery = await readFile(deliveryPath, 'utf8')
    cases.push({
      id: 'comparison-baseline-cdp',
      status: 'passed',
      tabId,
      artifactHash: artifactHash(delivery)
    })
  } catch (error) {
    cases.push({ id: 'comparison-baseline-cdp', status: 'failed', error: String(error) })
    throw error
  } finally {
    await writeE2EResult({ arm: 'baseline', cases, screenshots, states })
  }
}

async function runMentu(page: Page, testInfo: TestInfo): Promise<void> {
  const solverRoot = process.env.DROGON_COMPARISON_MENTU_WORKSPACE
  if (!solverRoot) {
    throw new Error('The comparison Mentu workspace is not configured.')
  }
  const recipePath = path.join(
    await activeWorkspacePath(page),
    '.mentu',
    'recipes',
    'drogon-spark-mentu-comparison.json'
  )
  const deliveryPath = path.join(solverRoot, 'DELIVERY.md')
  const screenshots: string[] = []
  const states: Record<string, unknown> = {}
  const cases: Record<string, unknown>[] = []
  try {
    await mkdir(path.dirname(recipePath), { recursive: true })
    await writeFile(recipePath, await comparisonRecipeSource(solverRoot), 'utf8')
    const panel = await openMentuPanel(page)
    const selector = panel.locator('[role="combobox"]').first()
    await selector.click()
    await page.getByRole('option', { name: COMPARISON_RECIPE_NAME, exact: true }).click()
    states.before = await surfaceState(page)
    screenshots.push(await captureMentuScreenshot(page, testInfo, 'comparison-mentu-before'))
    const pane = await openNativeMentuTab(page, panel)
    await approveComparisonRun(pane)
    const evidence = pane.locator('[data-testid="recipe-evidence"]')
    await pane.getByRole('tab', { name: 'Evidence', exact: true }).click()
    await expect(evidence).toBeVisible({ timeout: 90 * 60 * 1000 })
    await expect(evidence).toContainText('analyze')
    await expect(evidence).toContainText('repair')
    await expect(evidence).toContainText('verify')
    await expect(evidence).toContainText('deliver')
    const evidenceText = (await evidence.textContent()) ?? ''
    const runId = evidenceText.match(/run_[A-Za-z0-9_-]+/)?.[0]
    expect(runId).toBeTruthy()
    await expect(page.locator('[data-testid="mentu-panel"]')).toContainText(runId ?? '')
    await expect(pane).toContainText(runId ?? '')
    const delivery = await waitForArtifact(deliveryPath, 90 * 60 * 1000)
    states.after = await surfaceState(page)
    screenshots.push(await captureMentuScreenshot(page, testInfo, 'comparison-mentu-after'))
    cases.push({
      id: 'comparison-mentu-cdp',
      status: 'passed',
      runId,
      artifactHash: artifactHash(delivery)
    })
  } catch (error) {
    cases.push({ id: 'comparison-mentu-cdp', status: 'failed', error: String(error) })
    throw error
  } finally {
    await writeE2EResult({
      arm: 'mentu',
      cases,
      actualRunIds: cases.flatMap((entry) =>
        typeof entry.runId === 'string' ? [entry.runId] : []
      ),
      screenshots,
      states
    })
    await rm(recipePath, { force: true }).catch(() => {})
  }
}

test('captures the real direct-Pi comparison arm through Electron CDP', async ({
  orcaPage
}, testInfo) => {
  test.skip(
    !ENABLED || ARM !== 'baseline',
    'The comparison orchestrator enables the baseline arm explicitly.'
  )
  test.setTimeout(90 * 60 * 1000)
  await runBaseline(orcaPage, testInfo)
})

test('captures the real Mentu-Pi comparison arm through Electron CDP', async ({
  orcaPage
}, testInfo) => {
  test.skip(
    !ENABLED || ARM !== 'mentu',
    'The comparison orchestrator enables the Mentu arm explicitly.'
  )
  test.setTimeout(90 * 60 * 1000)
  await runMentu(orcaPage, testInfo)
})
