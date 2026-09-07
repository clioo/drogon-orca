#!/usr/bin/env node
// J1 backbone: add project, create workspace, open a terminal, run a command,
// agent-state indicator. Split into j1-before (setup + live state) and
// j1-after (asserts workspace + terminal tab survive an app restart between
// the two phases; the coordinator restarts the app, this script never does).
//
// The "agent" is fixture-agent.sh (prints + sleeps, sets the synthetic
// spinner title). No agent CLI ever runs.

import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createFixtureRepo, writeFixtureAgentScript } from './fixture-repos.mjs'
import {
  createStepRecorder,
  dismissFirstRunNotices,
  ensureNoAgentAutoLaunch,
  focusVisibleTerminalInput,
  pollFor,
  visibleTerminalViewport
} from './cdp-session.mjs'

const J1_FILES = {
  'README.md': '# Drogon J1 fixture\n\nBackbone journey project.\n',
  'src/app.ts': 'export const app = "j1 fixture"\n',
  'notes.txt': 'j1 fixture notes\n'
}

async function addProject(page, repoPath) {
  await ensureNoAgentAutoLaunch(page)
  const repoId = await page.evaluate(async (targetPath) => {
    const result = await window.api.repos.add({ path: targetPath })
    if ('error' in result) {
      throw new Error(result.error)
    }
    return result.repo.id
  }, repoPath)
  await pollFor(
    page,
    async () =>
      page.evaluate(async (id) => {
        const store = window.__store
        if (!store) {
          return false
        }
        await store.getState().fetchRepos()
        const repo = store.getState().repos.find((candidate) => candidate.id === id)
        if (!repo) {
          return false
        }
        await store.getState().updateRepo(repo.id, { externalWorktreeVisibility: 'show' })
        return true
      }, repoId),
    { timeoutMs: 30_000, message: `repo did not load: ${repoPath}` }
  )
  const worktreeId = await pollFor(
    page,
    async () =>
      page.evaluate(async (id) => {
        const store = window.__store
        if (!store) {
          return null
        }
        await store.getState().fetchWorktrees(id)
        const worktrees = store.getState().worktreesByRepo[id] ?? []
        const primary = worktrees.find((entry) => entry.isMainWorktree) ?? worktrees[0]
        if (!primary) {
          return null
        }
        store.getState().setActiveWorktree(primary.id)
        return primary.id
      }, repoId),
    { timeoutMs: 30_000, message: `worktree did not load for repo: ${repoPath}` }
  )
  return { repoId, worktreeId }
}

// Wait until the visible terminal pane accepts keyboard input. Type-ahead
// into a live PTY is buffered, so reaching the focused textarea is the only
// readiness gate a dev build (no __paneManagers) can offer.
async function waitForTerminalInput(page, timeoutMs = 45_000) {
  return pollFor(page, async () => focusVisibleTerminalInput(page), {
    timeoutMs,
    message: 'Visible terminal pane never accepted keyboard focus'
  })
}

export async function j1Before(page, outDir, manifest, options = {}) {
  const record = createStepRecorder({
    page,
    outDir,
    onRecord: options.onRecord ?? null,
    journey: 'j1-before',
    manifest
  })

  const fixtures = await record.step(
    'fixtures',
    async () => {
      const repoPath = createFixtureRepo('drogon-j1', J1_FILES)
      const agentScript = writeFixtureAgentScript(repoPath)
      manifest.fixtures.j1 = {
        repoPath,
        agentScript,
        workspaceName: `drogon-j1-${Date.now().toString(36)}`,
        commandMarker: `drogon-j1-alive-${Date.now()}`
      }
      return manifest.fixtures.j1
    },
    { selector: 'n/a (runner-side fixture)' }
  )
  void fixtures

  await record.step(
    'add-project',
    async () => {
      const { repoId, worktreeId } = await addProject(page, manifest.fixtures.j1.repoPath)
      manifest.fixtures.j1.repoId = repoId
      manifest.fixtures.j1.mainWorktreeId = worktreeId
      const option = page.locator(`[role="option"][data-worktree-id="${worktreeId}"]`)
      await option.first().waitFor({ state: 'visible', timeout: 15_000 })
      return { repoId, worktreeId }
    },
    { selector: '[role="option"][data-worktree-id]' }
  )

  await record.step(
    'create-workspace',
    async () => {
      const name = manifest.fixtures.j1.workspaceName
      await page.getByRole('button', { name: 'New workspace', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: /Create (Workspace|Worktree)/i })
      await dialog.waitFor({ state: 'visible', timeout: 15_000 })
      await dialog.getByPlaceholder(/Type a name/i).fill(name)
      await dialog.getByRole('button', { name: /Create (Workspace|Worktree)/i }).click()
      await dialog.waitFor({ state: 'hidden', timeout: 20_000 })
      const option = page.locator('[role="option"][aria-current="page"]').filter({ hasText: name })
      await option.waitFor({ state: 'visible', timeout: 30_000 })
      const worktreeId = await page.evaluate(() => window.__store?.getState().activeWorktreeId)
      manifest.fixtures.j1.worktreeId = worktreeId
      return { workspaceName: name, worktreeId }
    },
    { selector: '[role="option"][aria-current="page"]' }
  )

  await record.step(
    'terminal-opens',
    async () => {
      const tabsBefore = await page.locator('[data-testid="sortable-tab"]').count()
      await page.getByRole('button', { name: 'New tab' }).first().click()
      await page
        .getByRole('menuitem', { name: /New Terminal/i })
        .first()
        .click()
      await pollFor(
        page,
        async () => {
          const count = await page.locator('[data-testid="sortable-tab"]').count()
          return count > tabsBefore ? true : null
        },
        { timeoutMs: 15_000, message: 'New Terminal did not render a new tab' }
      )
      await waitForTerminalInput(page)
      const hasViewport = await visibleTerminalViewport(page)
      if (!hasViewport) {
        throw new Error('New terminal tab has no visible xterm viewport')
      }
      const tabId = await page.evaluate(() => window.__store?.getState().activeTabId)
      manifest.fixtures.j1.tabId = tabId
      return { tabId }
    },
    { selector: '[data-testid="sortable-tab"]' }
  )

  await record.step(
    'run-command',
    async () => {
      // Why a proof file: dev builds render xterm to canvas with no DOM rows
      // and no __paneManagers buffer, so a marker file the shell writes is the
      // observable proof the typed command executed in the terminal.
      const marker = manifest.fixtures.j1.commandMarker
      const proofPath = path.join(os.tmpdir(), `drogon-j1-proof-${Date.now()}.txt`)
      manifest.fixtures.j1.commandProof = proofPath
      await waitForTerminalInput(page)
      await page.keyboard.type(`echo ${marker} > "${proofPath}"`)
      await page.keyboard.press('Enter')
      await pollFor(
        page,
        async () => {
          try {
            return readFileSync(proofPath, 'utf8').trim() === marker ? true : null
          } catch {
            return existsSync(proofPath) ? true : null
          }
        },
        { timeoutMs: 30_000, message: 'shell never wrote the command proof file' }
      )
      return { marker, proofPath }
    },
    { selector: '.xterm-helper-textarea' }
  )

  await record.step(
    'agent-state',
    async () => {
      const script = manifest.fixtures.j1.agentScript
      await waitForTerminalInput(page)
      await page.keyboard.type(`sh "${script}"`)
      await page.keyboard.press('Enter')
      // The script prints its ready marker then holds the pane with the
      // synthetic spinner title; the indicator below proves the title arrived.
      const indicator = page.locator('[data-testid="tab-agent-activity-indicator"]')
      await indicator.first().waitFor({ state: 'visible', timeout: 30_000 })
      const status = await indicator.first().getAttribute('data-agent-activity-status')
      return { indicator: 'tab-agent-activity-indicator', status }
    },
    { selector: '[data-testid="tab-agent-activity-indicator"]' }
  )
}

export async function j1After(page, outDir, manifest, options = {}) {
  const record = createStepRecorder({
    page,
    outDir,
    onRecord: options.onRecord ?? null,
    journey: 'j1-after',
    manifest
  })
  const fixtures = manifest.fixtures.j1
  if (!fixtures?.workspaceName || !fixtures?.repoPath) {
    throw new Error(
      'j1-after needs the j1-before manifest (run j1-before first with the same --out)'
    )
  }

  await record.step(
    'workspace-restored',
    async () => {
      const restoredId = await pollFor(
        page,
        async () =>
          page.evaluate((name) => {
            const state = window.__store?.getState()
            if (!state || state.workspaceSessionReady !== true) {
              return null
            }
            const match = Object.values(state.worktreesByRepo)
              .flat()
              .find((entry) => entry.displayName === name || entry.path.endsWith(`/${name}`))
            return match?.id ?? null
          }, fixtures.workspaceName),
        { timeoutMs: 60_000, message: `workspace did not rehydrate: ${fixtures.workspaceName}` }
      )
      await dismissFirstRunNotices(page)
      const option = page.locator(`[role="option"][data-worktree-id="${restoredId}"]`)
      await option.first().waitFor({ state: 'visible', timeout: 15_000 })
      await option.first().click()
      return { workspaceName: fixtures.workspaceName, worktreeId: restoredId }
    },
    { selector: '[role="option"][data-worktree-id]' }
  )

  await record.step(
    'terminal-tab-restored',
    async () => {
      const worktreeId = await page.evaluate(() => window.__store?.getState().activeWorktreeId)
      const tabCount = await pollFor(
        page,
        async () =>
          page.evaluate((id) => {
            const tabs = window.__store?.getState().tabsByWorktree?.[id] ?? []
            return tabs.length > 0 ? tabs.length : null
          }, worktreeId),
        { timeoutMs: 30_000, message: 'no terminal tabs were restored for the workspace' }
      )
      const stripCount = await page.locator('[data-testid="sortable-tab"]').count()
      if (stripCount < 1) {
        throw new Error('tab strip shows no restored tabs')
      }
      return { worktreeId, restoredTabs: tabCount, visibleStripTabs: stripCount }
    },
    { selector: '[data-testid="sortable-tab"]' }
  )
}
