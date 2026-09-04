import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Page } from '@stablyai/playwright-test'
import { test, expect } from './helpers/orca-app'
import { waitForActiveWorktree, waitForSessionReady } from './helpers/store'

const recipeRelativePath = path.join('.mentu', 'recipes', 'drogon-dev-day-e2e.json')
const meetingsFixtureParent = mkdtempSync(path.join(os.tmpdir(), 'drogon-meetings-e2e-'))
const meetingsFixtureRoot = path.join(meetingsFixtureParent, 'Transcripts')
const fakeHarnessRoot = mkdtempSync(path.join(os.tmpdir(), 'drogon-harness-e2e-'))
const fakeHarnessNames = ['claude', 'codex'] as const
const fakeHarnessSource = `
const args = process.argv.slice(2)
if (args.includes('--version') || args.includes('-V')) {
  process.stdout.write('codex-cli 0.0.0-e2e\\n')
  process.exit(0)
}
if (args.includes('app-server')) {
  process.stderr.write("error: unrecognized subcommand 'app-server'\\n")
  process.exit(2)
}
process.stdout.write('DROGON_E2E_CODEX_READY\\n')
process.stdin.resume()
setInterval(() => {}, 60_000)
`

const inheritedPathEntries = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
const executableSuffixes = process.platform === 'win32' ? ['', '.cmd', '.exe', '.bat'] : ['']

function findExecutableOnInheritedPath(name: string): string | null {
  for (const directory of inheritedPathEntries) {
    for (const suffix of executableSuffixes) {
      const candidate = path.join(directory, `${name}${suffix}`)
      if (existsSync(candidate)) {
        return candidate
      }
    }
  }
  return null
}

const mentuRecipesExecutable = findExecutableOnInheritedPath('mentu-recipes')
if (!mentuRecipesExecutable) {
  throw new Error('The Drogon journey E2E test requires mentu-recipes on PATH.')
}

const harnessFreePath = inheritedPathEntries.filter(
  (directory) =>
    !fakeHarnessNames.some((harness) =>
      executableSuffixes.some((suffix) => existsSync(path.join(directory, `${harness}${suffix}`)))
    )
)
const fakeHarnessScript = path.join(fakeHarnessRoot, 'fake-harness.js')
writeFileSync(fakeHarnessScript, fakeHarnessSource)

if (process.platform === 'win32') {
  writeFileSync(
    path.join(fakeHarnessRoot, 'mentu-recipes.cmd'),
    `@echo off\r\n"${mentuRecipesExecutable}" %*\r\n`
  )
} else {
  symlinkSync(mentuRecipesExecutable, path.join(fakeHarnessRoot, 'mentu-recipes'))
}

let fakeHarnessesInstalled = false

function installFakeHarnesses(): void {
  if (fakeHarnessesInstalled) {
    return
  }
  fakeHarnessesInstalled = true
  if (process.platform === 'win32') {
    for (const harness of fakeHarnessNames) {
      writeFileSync(
        path.join(fakeHarnessRoot, `${harness}.cmd`),
        `@echo off\r\n"${process.execPath}" "${fakeHarnessScript}" %*\r\n`
      )
    }
    return
  }
  for (const harness of fakeHarnessNames) {
    const executable = path.join(fakeHarnessRoot, harness)
    writeFileSync(executable, `#!/bin/sh\nexec "${process.execPath}" "${fakeHarnessScript}" "$@"\n`)
    chmodSync(executable, 0o755)
  }
}

test.use({
  launchEnv: { PATH: [fakeHarnessRoot, ...harnessFreePath].join(path.delimiter) },
  orcaAppExtraEnv: { WTD_OUTPUT_DIR: meetingsFixtureRoot }
})

test.afterAll(() => {
  rmSync(meetingsFixtureParent, { recursive: true, force: true })
  rmSync(fakeHarnessRoot, { recursive: true, force: true })
})

function writeFixtureRecipe(workspacePath: string): string {
  const recipePath = path.join(workspacePath, recipeRelativePath)
  mkdirSync(path.dirname(recipePath), { recursive: true })
  writeFileSync(
    recipePath,
    `${JSON.stringify(
      {
        name: 'Drogon Dev Day',
        description: 'A deterministic local recipe for the Drogon journey.',
        type: 'sequence',
        backend: 'shell',
        x_drogon_fixture: { preserve: true },
        steps: [
          {
            label: 'prepare',
            prompt: "printf 'PREPARE_COMPLETE\\n'",
            completion_keyword: 'PREPARE_COMPLETE',
            timeout: 30,
            x_step_fixture: { preserve: true }
          },
          {
            label: 'verify',
            depends_on: ['prepare'],
            prompt: "printf 'VERIFY_COMPLETE\\n'",
            completion_keyword: 'VERIFY_COMPLETE',
            timeout: 30
          }
        ]
      },
      null,
      2
    )}\n`,
    'utf8'
  )
  return recipePath
}

async function activeWorkspaceDetails(page: Page): Promise<{
  path: string
  repoId: string
}> {
  return await page.evaluate(() => {
    const state = window.__store?.getState()
    const activeId = state?.activeWorktreeId
    if (!state || !activeId) {
      throw new Error('The E2E workspace session is not active.')
    }
    for (const worktrees of Object.values(state.worktreesByRepo)) {
      const worktree = worktrees.find((candidate) => candidate.id === activeId)
      if (worktree) {
        return { path: worktree.path, repoId: worktree.repoId }
      }
    }
    throw new Error('The active workspace could not be resolved.')
  })
}

async function throwRecoverableUiErrorDetails(page: Page): Promise<void> {
  const crashDialog = page.getByRole('dialog', { name: /hit a recoverable UI error/i })
  if (!(await crashDialog.isVisible())) {
    return
  }
  const diagnosticText = (await crashDialog.locator('pre').textContent())?.trim()
  throw new Error(
    `Drogon reported a recoverable UI error.${diagnosticText ? `\n\n${diagnosticText}` : ''}`
  )
}

async function expectDrogonPresentationCopy(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toContainText(/\bOrca\b/)
  const upstreamBrandAttributes = await page
    .locator('[aria-label], [title], [placeholder]')
    .evaluateAll((nodes) =>
      nodes.flatMap((node) =>
        ['aria-label', 'title', 'placeholder']
          .map((attribute) => node.getAttribute(attribute))
          .filter((value): value is string => Boolean(value && /\bOrca\b/.test(value)))
      )
    )
  expect(upstreamBrandAttributes).toEqual([])
}

test('takes a workspace session through the Drogon Dev Day journey', async ({
  orcaPage,
  electronApp
}) => {
  await expect(orcaPage.locator('.titlebar-app-name')).toContainText('Drogon')
  await expect(orcaPage.getByRole('button', { name: 'Sessions', exact: true })).toBeVisible()
  await waitForSessionReady(orcaPage)
  await waitForActiveWorktree(orcaPage)
  await expectDrogonPresentationCopy(orcaPage)

  await orcaPage.evaluate(() => window.__store?.getState().openSettingsPage())
  await expect(orcaPage.getByRole('heading', { name: 'General', exact: true })).toBeVisible()
  await expectDrogonPresentationCopy(orcaPage)
  await orcaPage.getByRole('button', { name: 'Back to app', exact: true }).click()
  await expect(orcaPage.getByRole('button', { name: 'Sessions', exact: true })).toBeVisible()

  await orcaPage.getByRole('button', { name: 'New workspace', exact: true }).click()
  const workspaceDialog = orcaPage.getByRole('dialog', { name: /Create (Workspace|Worktree)/i })
  await expect(workspaceDialog).toBeVisible()
  await workspaceDialog.getByPlaceholder(/Type a name/i).fill('Drogon Dev Day Workspace')
  const workspaceAgent = workspaceDialog.locator(
    '[data-agent-combobox-root="true"][role="combobox"]'
  )
  await workspaceAgent.click()
  await orcaPage.getByRole('option', { name: 'Blank Terminal', exact: true }).click()
  await expect(workspaceAgent).toContainText('Blank Terminal')
  try {
    await workspaceDialog
      .getByRole('button', { name: /Create (Workspace|Worktree)/i })
      .click({ timeout: 5_000 })
  } catch (error) {
    await throwRecoverableUiErrorDetails(orcaPage)
    throw error
  }
  await expect(workspaceDialog).toBeHidden({ timeout: 30_000 })
  await expect(
    orcaPage
      .locator('[role="option"][aria-current="page"]')
      .filter({ hasText: 'Drogon Dev Day Workspace' })
  ).toBeVisible({ timeout: 30_000 })
  await throwRecoverableUiErrorDetails(orcaPage)

  const workspace = await activeWorkspaceDetails(orcaPage)
  writeFixtureRecipe(workspace.path)

  await orcaPage.getByRole('button', { name: 'New tab' }).click()
  await orcaPage.getByRole('menuitem', { name: 'Recipe', exact: true }).click()
  await expect(orcaPage.locator('[data-testid="recipe-pane"]')).toBeVisible({ timeout: 15_000 })
  await expect(orcaPage.locator('[data-testid="recipe-graph"]')).toContainText('prepare', {
    timeout: 30_000
  })

  await orcaPage.locator('[data-recipe-node="prepare"]').click()
  await orcaPage.getByLabel('Timeout (seconds)').fill('45')
  await orcaPage.getByRole('button', { name: 'Save to Mentu JSON', exact: true }).click()
  await expect(
    orcaPage.getByRole('button', { name: 'Save to Mentu JSON', exact: true })
  ).toBeEnabled()

  await orcaPage.getByRole('tab', { name: 'Run', exact: true }).click()
  const sourceJson = orcaPage.locator('details').filter({ hasText: 'Source JSON' })
  await sourceJson.locator('summary').click()
  await expect(sourceJson).toContainText('x_drogon_fixture')
  await expect(sourceJson).toContainText('x_step_fixture')
  await expect(sourceJson).toContainText('45')

  await orcaPage.getByRole('button', { name: 'Run', exact: true }).click()
  await orcaPage.getByRole('tab', { name: 'Evidence', exact: true }).click()
  const evidence = orcaPage.locator('[data-testid="recipe-evidence"]')
  await expect(evidence).toBeVisible({ timeout: 30_000 })
  await expect(evidence).toContainText('Local run evidence')
  await expect(evidence).toContainText(/run_[A-Za-z0-9_-]+/)
  await expect(evidence).toContainText('prepare')
  await orcaPage.getByRole('tab', { name: 'Metrics', exact: true }).click()
  await expect(orcaPage.locator('[data-testid="recipe-metrics"]')).toContainText('Duration:')

  installFakeHarnesses()
  await orcaPage.evaluate(async () => {
    await window.__store?.getState().refreshDetectedAgents()
  })
  await orcaPage.getByRole('button', { name: 'Bots', exact: true }).click()
  await expect(orcaPage.getByRole('heading', { name: 'Bots', exact: true })).toBeVisible()
  await orcaPage.getByRole('button', { name: 'New Bot', exact: true }).click()
  await orcaPage.getByRole('textbox', { name: 'Display name' }).fill('Dev Day Bot')
  await orcaPage
    .getByRole('textbox', { name: 'Instructions' })
    .fill('Keep the Dev Day workspace status current.')
  await orcaPage.getByRole('button', { name: 'Save Bot', exact: true }).click()
  await expect(orcaPage.getByText('Dev Day Bot', { exact: true })).toBeVisible()
  const botCard = orcaPage.getByRole('listitem').filter({ hasText: 'Dev Day Bot' })
  await botCard.getByRole('button', { name: 'Launch session', exact: true }).click()
  await expect(botCard).toContainText('Active and rotatable')
  await expectDrogonPresentationCopy(orcaPage)

  await orcaPage.getByRole('button', { name: 'Add responsibility', exact: true }).click()
  await orcaPage.getByRole('textbox', { name: 'Name' }).fill('Daily workspace check')
  await orcaPage.getByLabel('Trigger type').selectOption('scheduled')
  await orcaPage
    .getByRole('textbox', { name: 'Instructions' })
    .fill('Check the current workspace and report its status.')
  await orcaPage.getByRole('textbox', { name: 'Repository id' }).fill(workspace.repoId)
  await orcaPage.getByRole('textbox', { name: 'RRULE' }).fill('FREQ=DAILY')
  await orcaPage.getByRole('button', { name: 'Save responsibility', exact: true }).click()
  await expect(orcaPage.getByText('Daily workspace check', { exact: true })).toBeVisible()
  await orcaPage.getByRole('button', { name: 'Run Daily workspace check', exact: true }).click()
  await expect(botCard).toContainText(
    /(?:pending|dispatching|dispatched|completed|dispatch_failed|skipped_[a-z_]+)\s*·\s*(?:run_[A-Za-z0-9_-]+|[0-9a-f]{8}-[0-9a-f-]{27,})/i,
    {
      timeout: 30_000
    }
  )

  await orcaPage.getByRole('button', { name: 'Meetings', exact: true }).click()
  await expect(
    orcaPage.locator('header').getByRole('heading', { name: 'Meetings', exact: true })
  ).toBeVisible()
  await expect(
    orcaPage.getByText(
      /Transcript folder is unavailable|Write That Down (?:capture is macOS-only|is not installed)/
    )
  ).toBeVisible()

  if (process.platform === 'darwin') {
    const homeBoundary = await electronApp.evaluate(({ app }) => ({
      home: app.getPath('home'),
      isolatedHome: process.env.ORCA_E2E_HOME_DIR ?? null
    }))
    if (
      !homeBoundary.isolatedHome ||
      path.resolve(homeBoundary.home) !== path.resolve(homeBoundary.isolatedHome)
    ) {
      throw new Error('Refusing to create the Write That Down fixture outside isolated E2E HOME.')
    }
    const executablePath = path.join(
      homeBoundary.home,
      'Applications',
      'WriteThatDown.app',
      'Contents',
      'MacOS',
      'WriteThatDown'
    )
    if (existsSync(executablePath)) {
      throw new Error('Refusing to overwrite an existing Write That Down fixture executable.')
    }
    mkdirSync(path.dirname(executablePath), { recursive: true })
    writeFileSync(executablePath, '')
  }
  const dateFolder = path.join(meetingsFixtureRoot, '2026-09-04')
  mkdirSync(dateFolder, { recursive: true })
  writeFileSync(
    path.join(dateFolder, '10-15_5min.md'),
    '# Dev Day Standup\n\n**Date:** 2026-09-04 10:15\n**Duration:** 5 min\n\n## Transcript\n\nThe team agreed to ship the journey.\n',
    'utf8'
  )
  await orcaPage.getByRole('button', { name: 'Refresh meetings' }).click()
  await expect(orcaPage.getByText('Dev Day Standup', { exact: true })).toBeVisible({
    timeout: 15_000
  })
  if (process.platform === 'darwin') {
    await expect(
      orcaPage.getByText('Transcript browsing is enabled; live capture is disabled', {
        exact: true
      })
    ).toBeVisible()
  }
  await orcaPage.getByRole('button', { name: 'Open transcript', exact: true }).click()
  await expect(
    orcaPage.locator('[data-tab-id]').filter({ hasText: '10-15_5min.md' }).first()
  ).toBeVisible({ timeout: 15_000 })
  await expectDrogonPresentationCopy(orcaPage)

  await orcaPage.getByRole('button', { name: 'New workspace', exact: true }).click()
  const quickDialog = orcaPage.getByRole('dialog', { name: /Create (Workspace|Worktree)/i })
  await expect(quickDialog).toBeVisible()
  await quickDialog.getByPlaceholder(/Type a name/i).fill('Drogon Quick Session')
  await quickDialog.getByRole('button', { name: 'Start Quick Session', exact: true }).click()
  await expect(quickDialog).toBeHidden({ timeout: 30_000 })
  await expect(
    orcaPage
      .locator('[role="option"][aria-current="page"]')
      .filter({ hasText: 'Drogon Quick Session' })
  ).toBeVisible({ timeout: 30_000 })
})
