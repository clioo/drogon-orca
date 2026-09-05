import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { expect } = require('@stablyai/playwright-test')

export const RUN_TIMEOUT_MS = 45_000
export const REASONABLE_TIMEOUT_MS = 30_000
const POLL_INTERVAL_MS = 250
const OUTPUT_LIMIT = 12_000

export function boundedText(value, max = OUTPUT_LIMIT) {
  const text = String(value ?? '')
  return text.length <= max ? text : `${text.slice(0, max)}\n[output truncated]`
}

export function runCommand(command, args, { cwd, timeoutMs } = {}) {
  try {
    const stdout = execFileSync(command, args, {
      encoding: 'utf8',
      cwd,
      timeout: timeoutMs ?? 30_000
    })
    return {
      command: [command, ...args],
      exitCode: 0,
      stdout: boundedText(stdout),
      stderr: '',
      timedOut: false
    }
  } catch (error) {
    return {
      command: [command, ...args],
      exitCode: Number(error.status ?? error.code ?? 1),
      stdout: boundedText(error.stdout?.toString()),
      stderr: boundedText(error.stderr?.toString() ?? String(error)),
      timedOut: Boolean(error.signal)
    }
  }
}

export async function waitFor(condition, { timeoutMs = RUN_TIMEOUT_MS, label = 'condition' } = {}) {
  const started = Date.now()
  let lastError
  while (Date.now() - started <= timeoutMs) {
    try {
      const value = await condition()
      if (value) {
        return value
      }
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => {
      const timeout = setTimeout(resolve, POLL_INTERVAL_MS)
      timeout.unref?.()
    })
  }
  if (lastError) {
    throw new Error(`${label} timed out: ${String(lastError)}`)
  }
  throw new Error(`${label} timed out after ${timeoutMs}ms`)
}

export function listRunDirs(workspaceRoot) {
  const runRoot = path.join(workspaceRoot, '.mentu', 'runs')
  if (!existsSync(runRoot)) {
    return []
  }
  return readdirSync(runRoot)
    .filter((name) => name.startsWith('run_'))
    .map((name) => path.join(runRoot, name))
    .sort()
}

export function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'))
}

export function readText(filePath) {
  return readFileSync(filePath, 'utf8')
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')
}

export async function screenshot(page, directory, name) {
  const target = path.join(directory, `${name}.png`)
  await page.screenshot({ path: target, fullPage: true, animations: 'disabled' })
  return target
}

export async function openMentuPanel(page) {
  const panel = page.locator('[data-testid="mentu-panel"]')
  if (!(await panel.isVisible({ timeout: 500 }).catch(() => false))) {
    const direct = page.getByRole('button', { name: 'Mentu', exact: true }).first()
    if (await direct.isVisible().catch(() => false)) {
      await direct.click()
    } else {
      const sidebarToggle = page.getByRole('button', { name: /Toggle right sidebar/ }).first()
      if (await sidebarToggle.isVisible().catch(() => false)) {
        await sidebarToggle.click()
      }
      const moreTabs = page.getByRole('button', { name: 'More sidebar tabs', exact: true }).first()
      if (await moreTabs.isVisible().catch(() => false)) {
        await moreTabs.click()
        await page.getByRole('menuitem', { name: 'Mentu', exact: true }).click()
      } else {
        await direct.click()
      }
    }
  }
  await expect(panel).toBeVisible({ timeout: REASONABLE_TIMEOUT_MS })
  return panel
}

export async function openNativeMentuTab(page, panel) {
  await panel.getByRole('button', { name: 'Open full tab', exact: true }).click()
  const pane = page.locator('[data-testid="recipe-pane"]')
  await expect(pane).toBeVisible({ timeout: REASONABLE_TIMEOUT_MS })
  await expect(pane.locator('[data-testid="recipe-graph"]')).toBeVisible({
    timeout: REASONABLE_TIMEOUT_MS
  })
  return pane
}

export async function waitForReviewReady(pane) {
  await expect(pane.locator('[data-testid="mentu-review"]')).toContainText('Ready', {
    timeout: RUN_TIMEOUT_MS
  })
}

export async function seedWorkspace(page, app, workspaceRoot, workspaceName) {
  // Why: the empty-state Landing button opens the "add-repo" wizard dialog
  // (AddRepoStartSteps), whose Radix DialogTitle reads "Add a project" — not
  // "Add Project" (that string only labels the trigger button and the separate
  // confirm-add-project-from-folder dialog, which a clean single git repo never reaches).
  const addProject = page.getByRole('button', { name: /^Add Project$/i }).first()
  await expect(addProject).toBeVisible({ timeout: REASONABLE_TIMEOUT_MS })
  await app.evaluate(({ dialog }, selectedPath) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [selectedPath],
      bookmarks: []
    })
  }, workspaceRoot)
  await addProject.click()

  const dialog = page.getByRole('dialog', { name: /^Add a project$/i })
  await expect(dialog).toBeVisible({ timeout: REASONABLE_TIMEOUT_MS })
  // Why: the button's accessible name is "Browse folder" + its description
  // text concatenated, so an anchored exact match never resolves.
  await dialog.getByRole('button', { name: /Browse folder/i }).click()

  // Why: a plain single git repo has no nested-repo ambiguity, so
  // useAddRepoLocalFolderFlow adds it and closes the dialog with no further
  // confirmation step.
  await expect(dialog).toBeHidden({ timeout: REASONABLE_TIMEOUT_MS })
  // Why: the added-project toast and the sidebar row both render the exact
  // name, so a strict single-match locator is ambiguous; take the first
  // visible occurrence rather than assert which surface renders it.
  await expect(page.getByText(new RegExp(`^${escapeRegExp(workspaceName)}$`)).first()).toBeVisible({
    timeout: REASONABLE_TIMEOUT_MS
  })
}

export function buildRecoveryRecipe(recipePath, { recipeName, recipeLabel }) {
  const program =
    "const fs=require('node:fs'); const first=fs.existsSync('recovery-first.txt'); if (!first) fs.writeFileSync('recovery-first.txt','first'); fs.writeFileSync('recovery-proof.txt',first?'good\\n':'bad\\n'); console.log('RECOVERY_COMPLETE')"
  const recipe = {
    name: recipeName,
    description: 'A deliberate verification failure with explicit retry.',
    type: 'sequence',
    backend: 'shell',
    steps: [
      {
        label: recipeLabel,
        prompt: `${JSON.stringify(process.execPath)} -e ${JSON.stringify(program)}`,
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
            `${JSON.stringify(process.execPath)} -e ${JSON.stringify(
              "require('node:assert/strict').equal(require('node:fs').readFileSync('recovery-proof.txt','utf8').trim(),'good')"
            )}`
          ]
        }
      }
    ]
  }
  mkdirSync(path.dirname(recipePath), { recursive: true })
  writeFileSync(recipePath, `${JSON.stringify(recipe, null, 2)}\n`, 'utf8')
}

export function createDisposableWorkspace(workspacePrefix) {
  const root = mkdtempSync(path.join(os.tmpdir(), `${workspacePrefix}-`))
  mkdirSync(root, { recursive: true })
  writeFileSync(path.join(root, 'README.md'), '# Installed Drogon Mentu acceptance workspace\n')
  execFileSync('git', ['init'], { cwd: root, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.email', 'mentu-qa@local'], {
    cwd: root,
    stdio: 'ignore'
  })
  execFileSync('git', ['config', 'user.name', 'Mentu QA'], {
    cwd: root,
    stdio: 'ignore'
  })
  execFileSync('git', ['add', 'README.md'], { cwd: root, stdio: 'ignore' })
  execFileSync('git', ['commit', '-m', 'Seed acceptance workspace'], {
    cwd: root,
    stdio: 'ignore'
  })
  return root
}
