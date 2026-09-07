#!/usr/bin/env node
// J2 review: open Files, open a fixture file in the editor, modify the file
// on disk, the Changes view shows it, stage + commit through the UI, and the
// commit exists in the fixture repo (verified with git, not the store).

import { appendFileSync } from 'node:fs'
import path from 'node:path'
import { createFixtureRepo, gitHeadSubject, gitStatusPorcelain } from './fixture-repos.mjs'
import { createStepRecorder, ensureNoAgentAutoLaunch, pollFor } from './cdp-session.mjs'

const J2_TARGET = 'src/main.ts'
const J2_FILES = {
  'README.md': '# Drogon J2 fixture\n\nReview journey project.\n',
  'src/main.ts': 'export const main = "j2 fixture"\n'
}

async function openSourceControl(page) {
  await page.evaluate(() => {
    const state = window.__store?.getState()
    state?.setRightSidebarTab('source-control')
    state?.setRightSidebarOpen(true)
  })
  await page.getByRole('button', { name: /^Source Control/ }).click()
  await page
    .getByRole('textbox', { name: 'Commit message' })
    .waitFor({ state: 'visible', timeout: 15_000 })
  await pollFor(
    page,
    async () =>
      page.evaluate(() => {
        const state = window.__store?.getState()
        return state?.activeWorktreeId
          ? Object.hasOwn(state.gitStatusByWorktree, state.activeWorktreeId)
            ? true
            : null
          : null
      }),
    { timeoutMs: 15_000, message: 'automatic Git status refresh did not complete' }
  )
}

export async function runJ2(page, outDir, manifest, options = {}) {
  const record = createStepRecorder({
    page,
    outDir,
    onRecord: options.onRecord ?? null,
    journey: 'j2',
    manifest
  })

  await record.step(
    'fixtures',
    async () => {
      const repoPath = createFixtureRepo('drogon-j2', J2_FILES)
      manifest.fixtures.j2 = {
        repoPath,
        target: J2_TARGET,
        sentinel: `drogon j2 change ${Date.now()}`,
        commitMessage: 'test: drogon j2 journey commit'
      }
      return manifest.fixtures.j2
    },
    { selector: 'n/a (runner-side fixture)' }
  )
  const fixtures = manifest.fixtures.j2

  await record.step(
    'add-project',
    async () => {
      await ensureNoAgentAutoLaunch(page)
      const repoId = await page.evaluate(async (targetPath) => {
        const result = await window.api.repos.add({ path: targetPath })
        if ('error' in result) {
          throw new Error(result.error)
        }
        return result.repo.id
      }, fixtures.repoPath)
      const worktreeId = await pollFor(
        page,
        async () =>
          page.evaluate(async (id) => {
            const store = window.__store
            if (!store) {
              return null
            }
            await store.getState().fetchRepos()
            const repo = store.getState().repos.find((candidate) => candidate.id === id)
            if (!repo) {
              return null
            }
            await store.getState().updateRepo(repo.id, { externalWorktreeVisibility: 'show' })
            await store.getState().fetchWorktrees(repo.id)
            const worktrees = store.getState().worktreesByRepo[id] ?? []
            const primary = worktrees.find((entry) => entry.isMainWorktree) ?? worktrees[0]
            if (!primary) {
              return null
            }
            store.getState().setActiveWorktree(primary.id)
            return primary.id
          }, repoId),
        { timeoutMs: 30_000, message: `repo did not load: ${fixtures.repoPath}` }
      )
      fixtures.repoId = repoId
      fixtures.worktreeId = worktreeId
      return { repoId, worktreeId }
    },
    { selector: '[role="option"][data-worktree-id]' }
  )

  await record.step(
    'open-file',
    async () => {
      await page.getByRole('button', { name: /^Explorer/ }).click()
      const explorer = page.locator('[data-orca-explorer-shell]')
      await explorer.waitFor({ state: 'visible', timeout: 10_000 })
      const fileName = page
        .locator('[data-file-explorer-row-name]')
        .getByText('main.ts', { exact: true })
      if ((await fileName.count()) === 0) {
        // Fixture files live under src/, which starts collapsed: expand it.
        const folder = explorer
          .locator('[data-file-explorer-row]')
          .filter({
            has: page.locator('[data-file-explorer-row-name]').getByText('src', { exact: true })
          })
        await folder.waitFor({ state: 'visible', timeout: 10_000 })
        await folder.click()
      }
      const row = explorer
        .locator('[data-file-explorer-row]')
        .filter({
          has: page.locator('[data-file-explorer-row-name]').getByText('main.ts', { exact: true })
        })
      await row.waitFor({ state: 'visible', timeout: 10_000 })
      await row.click()
      await pollFor(
        page,
        async () => {
          const header = await page
            .locator('.editor-header-path')
            .first()
            .textContent()
            .catch(() => '')
          return header?.includes('main.ts') ? true : null
        },
        { timeoutMs: 20_000, message: 'editor did not open main.ts' }
      )
      const tab = page.locator('[data-tab-id]').filter({ hasText: 'main.ts' }).last()
      await tab.waitFor({ state: 'visible', timeout: 10_000 })
      // Why close the tab: the next step asserts the on-disk change is visible
      // in the diff view. With the editor closed, the sentinel can only reach
      // the DOM through the diff renderer, so the assertion is not tautological.
      await tab.getByRole('button', { name: 'Close tab' }).click()
      return { opened: J2_TARGET }
    },
    { selector: '[data-file-explorer-row]' }
  )

  await record.step(
    'changes-shown',
    async () => {
      appendFileSync(path.join(fixtures.repoPath, fixtures.target), `\n// ${fixtures.sentinel}\n`)
      // Why re-activate: background catalog refreshes can move the selection
      // after setup, and the Changes panel follows the active worktree.
      await pollFor(
        page,
        async () =>
          page.evaluate((id) => {
            const store = window.__store
            if (!store) {
              return null
            }
            store.getState().setActiveWorktree(id)
            return store.getState().activeWorktreeId === id ? true : null
          }, fixtures.worktreeId),
        { timeoutMs: 15_000, message: 'could not re-activate the J2 worktree' }
      )
      await openSourceControl(page)
      const unstagedRow = page
        .locator('[data-testid="source-control-entry"][data-source-control-area="unstaged"]')
        .filter({ hasText: 'main.ts' })
      await unstagedRow.waitFor({ state: 'visible', timeout: 15_000 })
      await unstagedRow.click()
      // Why .view-line text: the Monaco diff tokenizes the line into spans
      // (raw HTML never contains the contiguous sentinel) and body innerText
      // systematically skips Monaco lines in this shell. The editor tab is
      // closed, so the sentinel reaches a view-line only via the diff view.
      // Why the NBSP fold: Monaco renders spaces as U+00A0 in line DOM, so a
      // byte-exact match on the sentinel misses; normalize before comparing.
      await pollFor(
        page,
        async () => {
          const found = await page
            .evaluate(
              (sentinel) =>
                [...document.querySelectorAll('.view-line')].some((el) =>
                  (el.textContent ?? '').replace(/\u00a0/g, ' ').includes(sentinel)
                ),
              fixtures.sentinel
            )
            .catch(() => null)
          return found ? true : null
        },
        { timeoutMs: 60_000, message: 'diff view never showed the on-disk change' }
      )
      return { sentinel: fixtures.sentinel }
    },
    { selector: '[data-testid="source-control-entry"]' }
  )

  await record.step(
    'stage-commit',
    async () => {
      await pollFor(
        page,
        async () =>
          page.evaluate((id) => {
            const store = window.__store
            if (!store) {
              return null
            }
            store.getState().setActiveWorktree(id)
            return store.getState().activeWorktreeId === id ? true : null
          }, fixtures.worktreeId),
        { timeoutMs: 15_000, message: 'could not re-activate the J2 worktree' }
      )
      const unstagedRow = page
        .locator('[data-testid="source-control-entry"][data-source-control-area="unstaged"]')
        .filter({ hasText: 'main.ts' })
      const stageButton = unstagedRow.getByRole('button', { name: 'Stage' })
      await stageButton.focus()
      await stageButton.press('Enter')
      await pollFor(page, async () => unstagedRow.count().then((n) => (n === 0 ? true : null)), {
        timeoutMs: 10_000,
        message: 'unstaged row did not clear after staging'
      })
      const stagedRow = page
        .locator('[data-testid="source-control-entry"][data-source-control-area="staged"]')
        .filter({ hasText: 'main.ts' })
      await stagedRow.waitFor({ state: 'visible', timeout: 10_000 })
      await page.getByRole('textbox', { name: 'Commit message' }).fill(fixtures.commitMessage)
      await page.getByRole('button', { name: 'Commit', exact: true }).click()
      await pollFor(page, async () => ((await stagedRow.count()) === 0 ? true : null), {
        timeoutMs: 20_000,
        message: 'staged row did not clear after commit'
      })
      await pollFor(
        page,
        async () => {
          try {
            return gitStatusPorcelain(fixtures.repoPath) === '' ? true : null
          } catch {
            return null
          }
        },
        { timeoutMs: 20_000, message: 'fixture repo did not become clean' }
      )
      const subject = gitHeadSubject(fixtures.repoPath)
      if (subject !== fixtures.commitMessage) {
        throw new Error(`HEAD subject is ${JSON.stringify(subject)}, expected the journey commit`)
      }
      return { commitMessage: subject }
    },
    { selector: '[data-testid="source-control-entry"]' }
  )
}
