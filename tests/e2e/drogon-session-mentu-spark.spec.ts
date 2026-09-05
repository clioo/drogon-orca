import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Locator, TestInfo } from '@stablyai/playwright-test'
import { expect, test } from './helpers/orca-app'
import {
  activeWorkspacePath,
  captureMentuScreenshot,
  openMentuPanel,
  openNativeMentuTab,
  surfaceState,
  writeE2EResult
} from './helpers/drogon-session-mentu'

const MODEL = 'qwen3.6-35b-a3b-nvfp4-fast'
const LIVE_ENABLED = process.env.DROGON_MENTU_LIVE_E2E === '1'

function quoteForShell(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`
}

function liveRecipe(): Record<string, unknown> {
  const materializeScript = [
    "const fs=require('node:fs')",
    "if(fs.readFileSync('drogon-live-input.txt','utf8').trim()!=='DROGON_LIVE_FIXTURE')throw Error('fixture mismatch')",
    "fs.writeFileSync('drogon-live-artifact.txt','DROGON_LIVE_ARTIFACT\\n')",
    "console.log('DROGON_LIVE_ARTIFACT_COMPLETE')"
  ].join(';')
  return {
    name: 'Drogon Live Pi Mentu Acceptance',
    description: 'One real Pi read-tool step followed by a deterministic local artifact step.',
    type: 'sequence',
    cloud: { enabled: false },
    providers: {
      spark: {
        api: 'pi',
        base_url: `${process.env.DROGON_MENTU_TRANSPORT_URL}/v1`,
        api_key_env: 'DROGON_SPARK_TRANSPORT_KEY',
        model: MODEL
      }
    },
    x_drogon_live_acceptance: { countedTransport: true, exactModel: MODEL },
    steps: [
      {
        label: 'inspect-fixture',
        backend: 'spark',
        prompt:
          'Use the read tool exactly once on drogon-live-input.txt. Report the marker and do not write files.',
        allowed_tools: ['read'],
        max_output_tokens: 128,
        timeout: 120,
        expected_changes: [],
        completion_keyword: 'DROGON_LIVE_FIXTURE'
      },
      {
        label: 'materialize-artifact',
        backend: 'shell',
        depends_on: ['inspect-fixture'],
        prompt: `${quoteForShell(process.execPath)} -e ${quoteForShell(materializeScript)}`,
        timeout: 30,
        expected_changes: ['drogon-live-artifact.txt'],
        completion_keyword: 'DROGON_LIVE_ARTIFACT_COMPLETE',
        verify: {
          grep_present: [
            { file: 'drogon-live-artifact.txt', pattern: 'DROGON_LIVE_ARTIFACT', min: 1 }
          ]
        }
      }
    ]
  }
}

async function approveRun(pane: Locator): Promise<void> {
  await pane.getByRole('tab', { name: 'Run', exact: true }).click()
  await pane.getByRole('button', { name: 'Review Run', exact: true }).click()
  const review = pane.locator('[data-testid="mentu-review"]')
  await expect(review).toContainText(MODEL)
  await expect(review).toContainText('provider spark')
  await expect(review).toContainText(/Owner:/)
  await pane.getByRole('button', { name: 'Approve & run', exact: true }).click()
}

test('launches one real Pi Mentu recipe through counted Spark and verifies the artifact', async ({
  orcaPage
}, testInfo: TestInfo) => {
  test.skip(!LIVE_ENABLED, 'Spark is enabled only by the live orchestrator gate.')
  const workspace = await activeWorkspacePath(orcaPage)
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`
  const inputPath = path.join(workspace, `drogon-live-input-${suffix}.txt`)
  const artifactPath = path.join(workspace, `drogon-live-artifact-${suffix}.txt`)
  const recipePath = path.join(workspace, '.mentu', 'recipes', `drogon-live-${suffix}.json`)
  const recipe = liveRecipe()
  const steps = recipe.steps as Record<string, unknown>[]
  steps[0].prompt = `Use the read tool exactly once on ${path.basename(inputPath)}. Report the marker and do not write files.`
  steps[0].expected_changes = []
  steps[1].prompt = `${quoteForShell(process.execPath)} -e ${quoteForShell(
    [
      "const fs=require('node:fs')",
      `if(fs.readFileSync(${JSON.stringify(path.basename(inputPath))},'utf8').trim()!=='DROGON_LIVE_FIXTURE')throw Error('fixture mismatch')`,
      `fs.writeFileSync(${JSON.stringify(path.basename(artifactPath))},'DROGON_LIVE_ARTIFACT\\n')`,
      "console.log('DROGON_LIVE_ARTIFACT_COMPLETE')"
    ].join(';')
  )}`
  steps[1].expected_changes = [path.basename(artifactPath)]
  steps[1].verify = {
    grep_present: [{ file: path.basename(artifactPath), pattern: 'DROGON_LIVE_ARTIFACT', min: 1 }]
  }
  const cases: Record<string, unknown>[] = []
  const screenshots: string[] = []
  const states: Record<string, unknown> = {}
  const runIds: string[] = []
  try {
    await writeFile(inputPath, 'DROGON_LIVE_FIXTURE\n', 'utf8')
    await mkdir(path.dirname(recipePath), { recursive: true })
    await writeFile(recipePath, `${JSON.stringify(recipe, null, 2)}\n`, 'utf8')
    const panel = await openMentuPanel(orcaPage)
    const selector = panel.locator('[role="combobox"]').first()
    await selector.click()
    await orcaPage
      .getByRole('option', { name: 'Drogon Live Pi Mentu Acceptance', exact: true })
      .click()
    states.before = await surfaceState(orcaPage)
    screenshots.push(await captureMentuScreenshot(orcaPage, testInfo, 'live-before-run'))
    const pane = await openNativeMentuTab(orcaPage, panel)
    await approveRun(pane)
    const evidence = pane.locator('[data-testid="recipe-evidence"]')
    await pane.getByRole('tab', { name: 'Evidence', exact: true }).click()
    await expect(evidence).toBeVisible({ timeout: 180_000 })
    await expect(evidence).toContainText('inspect-fixture')
    await expect(evidence).toContainText('materialize-artifact')
    await expect(evidence).toContainText(/passed|successful/i)
    const evidenceText = (await evidence.textContent()) ?? ''
    const runId = evidenceText.match(/run_[A-Za-z0-9_-]+/)?.[0]
    expect(runId).toBeTruthy()
    if (runId) {
      runIds.push(runId)
    }
    await panel.getByRole('tab', { name: 'Evidence', exact: true }).click()
    await expect(panel).toContainText(runId ?? '')
    await expect(pane).toContainText(runId ?? '')
    const artifact = await readFile(artifactPath, 'utf8')
    const artifactHash = createHash('sha256').update(artifact).digest('hex')
    expect(artifact.trim()).toBe('DROGON_LIVE_ARTIFACT')
    states.after = await surfaceState(orcaPage)
    screenshots.push(await captureMentuScreenshot(orcaPage, testInfo, 'live-after-run'))
    cases.push({ id: 'ui-launched-mentu-read-only-tool', status: 'passed', runId, artifactHash })
    cases.push({ id: 'panel-tab-run-identity', status: 'passed', runId })
    cases.push({
      id: 'deterministic-artifact-verification',
      status: 'passed',
      artifactVerified: true,
      artifactHash
    })
  } catch (error) {
    cases.push({ id: 'ui-launched-mentu-read-only-tool', status: 'failed', error: String(error) })
    throw error
  } finally {
    await writeE2EResult({
      cases,
      actualRunIds: [...new Set(runIds)],
      screenshots,
      states,
      artifactVerified: cases.some(
        (entry) => entry.id === 'deterministic-artifact-verification' && entry.status === 'passed'
      )
    })
    await Promise.all([
      rm(inputPath, { force: true }),
      rm(artifactPath, { force: true }),
      rm(recipePath, { force: true })
    ])
  }
})
