#!/usr/bin/env node
// J5 palette: the command palette opens by its shortcut, quick-open finds a
// fixture file, and jumping between two workspaces works.
//
// Testability note: both chords (palette, quick-open) are handled ONLY in the
// main process (before-input-event → IPC → openModal). Synthetic CDP input
// bypasses that path and there is no renderer fallback, so over CDP the
// dialogs never open from the chord: palette-opens and quick-open-finds-file
// fail with evidence and stay red. The palette UI itself (search, worktree
// rows, switching) is exercised through its genuine Search-button path in
// palette-search and jump-workspaces, so a real keyboard would turn the whole
// journey green without changing a line: the downstream flows are identical.

import { createFixtureRepo } from './fixture-repos.mjs'
import {
  createStepRecorder,
  dismissFirstRunNotices,
  ensureNoAgentAutoLaunch,
  pollFor,
  pressShortcut
} from './cdp-session.mjs'

const PALETTE_PLACEHOLDER = 'Search chats, terminals, worktrees, settings, and actions...'

function paletteDialog(page) {
  return page.getByRole('dialog', { name: 'Jump to...' })
}

function quickOpenDialog(page) {
  return page.getByRole('dialog', { name: 'Go to file' })
}

function worktreeRow(page, worktreeId) {
  return paletteDialog(page).locator(`[cmdk-item][data-value="worktree:${worktreeId}"]`)
}

async function openPaletteViaButton(page) {
  await page.getByRole('button', { name: /^Search worktrees/ }).click()
  await paletteDialog(page).waitFor({ state: 'visible', timeout: 10_000 })
}

async function closePalette(page) {
  await page.keyboard.press('Escape').catch(() => undefined)
  await paletteDialog(page)
    .waitFor({ state: 'hidden', timeout: 10_000 })
    .catch(() => undefined)
}

// Palette chord: Mod+J on macOS, Mod+Shift+J elsewhere (keybindings
// definitions-core-1). Quick-open is Mod+P everywhere.
async function isMac(page) {
  return page.evaluate(() => navigator.userAgent.includes('Mac'))
}

export async function runJ5(page, outDir, manifest, options = {}) {
  const record = createStepRecorder({
    page,
    outDir,
    onRecord: options.onRecord ?? null,
    journey: 'j5',
    manifest
  })

  await record.step(
    'fixtures',
    async () => {
      const token = Date.now().toString(36)
      const repoPath = createFixtureRepo('drogon-j5', {
        'README.md': '# Drogon J5 fixture\n\nPalette journey project.\n',
        [`palette-target-${token}.ts`]: `export const paletteTarget = "${token}"\n`,
        'src/other.ts': 'export const other = true\n'
      })
      manifest.fixtures.j5 = { repoPath, target: `palette-target-${token}.ts`, token }
      return manifest.fixtures.j5
    },
    { selector: 'n/a (runner-side fixture)' }
  )
  const fixtures = manifest.fixtures.j5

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
      const mainWorktreeId = await pollFor(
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
            await store.getState().fetchWorktrees(id)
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
      fixtures.mainWorktreeId = mainWorktreeId
      return { repoId, mainWorktreeId }
    },
    { selector: '[role="option"][data-worktree-id]' }
  )

  // Why non-fatal: the chord cannot fire over CDP (see header note), but the
  // palette UI below must still be verified. The failure stays recorded.
  await record
    .step(
      'palette-opens',
      async () => {
        // The real chord; needs main-process input routing (see header note).
        await pressShortcut(page, 'j', (await isMac(page)) ? {} : { shift: true })
        await paletteDialog(page).waitFor({ state: 'visible', timeout: 10_000 })
        await paletteDialog(page)
          .getByPlaceholder(PALETTE_PLACEHOLDER)
          .waitFor({ state: 'visible', timeout: 10_000 })
        await closePalette(page)
        return { shortcut: 'CmdOrCtrl(+Shift)+J', dialog: 'Jump to...' }
      },
      { selector: '[role="dialog"][aria-label="Jump to..."]' }
    )
    .catch(() => null)

  await record.step(
    'palette-search',
    async () => {
      // Same dialog as the chord would open, reached through its Search
      // button so the search UI itself is verified over CDP.
      await openPaletteViaButton(page)
      const { displayName, mainWorktreeId } = await page.evaluate(() => {
        const state = window.__store?.getState()
        const match = Object.values(state?.worktreesByRepo ?? {})
          .flat()
          .find((entry) => entry.id === state?.activeWorktreeId)
        return {
          displayName: match?.displayName ?? '',
          mainWorktreeId: state?.activeWorktreeId ?? ''
        }
      })
      fixtures.mainWorktreeId = mainWorktreeId
      const query = (displayName || fixtures.token).slice(0, 24)
      await paletteDialog(page).getByPlaceholder(PALETTE_PLACEHOLDER).fill(query)
      await worktreeRow(page, mainWorktreeId).waitFor({ state: 'visible', timeout: 15_000 })
      await closePalette(page)
      return { query, mainWorktreeId, openedVia: 'search-button' }
    },
    { selector: '[cmdk-item][data-value^="worktree:"]' }
  )

  // Why non-fatal: same CDP input limitation as palette-opens.
  await record
    .step(
      'quick-open-finds-file',
      async () => {
        // The real chord (Mod+P); needs main-process input routing.
        await pressShortcut(page, 'p')
        const dialog = quickOpenDialog(page)
        await dialog.waitFor({ state: 'visible', timeout: 10_000 })
        const input = dialog.locator('input[placeholder="Go to file..."]')
        await input.fill(fixtures.target)
        const row = dialog.getByRole('option').filter({ hasText: 'palette-target-' }).first()
        await row.waitFor({ state: 'visible', timeout: 15_000 })
        await row.click()
        await pollFor(
          page,
          async () => {
            const header = await page
              .locator('.editor-header-path')
              .first()
              .textContent()
              .catch(() => '')
            return header?.includes('palette-target-') ? true : null
          },
          { timeoutMs: 20_000, message: 'quick-open did not open the fixture file' }
        )
        return { target: fixtures.target }
      },
      { selector: '[role="dialog"][aria-label="Go to file"]' }
    )
    .catch(() => null)

  await record.step(
    'jump-workspaces',
    async () => {
      const secondName = `drogon-j5-${fixtures.token}`
      await page.getByRole('button', { name: 'New workspace', exact: true }).click()
      const createDialog = page.getByRole('dialog', { name: /Create (Workspace|Worktree)/i })
      await createDialog.waitFor({ state: 'visible', timeout: 15_000 })
      await createDialog.getByPlaceholder(/Type a name/i).fill(secondName)
      await createDialog.getByRole('button', { name: /Create (Workspace|Worktree)/i }).click()
      await createDialog.waitFor({ state: 'hidden', timeout: 20_000 })
      const secondWorktreeId = await pollFor(
        page,
        async () =>
          page.evaluate((name) => {
            const match = Object.values(window.__store?.getState().worktreesByRepo ?? {})
              .flat()
              .find((entry) => entry.displayName === name)
            return match?.id ?? null
          }, secondName),
        { timeoutMs: 30_000, message: `second workspace never appeared: ${secondName}` }
      )
      fixtures.secondWorktreeId = secondWorktreeId

      // Creating the workspace activates it, so go back to the first one: the
      // palette jump below must perform a real switch. This positioning is
      // setup (the jump itself is asserted on the DOM below), so no DOM
      // wait here — main-worktree rows carry no selection attribute.
      await dismissFirstRunNotices(page)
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
          }, fixtures.mainWorktreeId),
        { timeoutMs: 15_000, message: 'could not switch back to the first workspace' }
      )

      // Jump to the second workspace through the palette, by name — opened
      // via the Search button (chord coverage lives in palette-opens).
      await openPaletteViaButton(page)
      await paletteDialog(page).getByPlaceholder(PALETTE_PLACEHOLDER).fill(secondName)
      await worktreeRow(page, secondWorktreeId).waitFor({ state: 'visible', timeout: 10_000 })
      await worktreeRow(page, secondWorktreeId).click()
      await pollFor(
        page,
        async () =>
          page.evaluate(
            (id) => (window.__store?.getState().activeWorktreeId === id ? true : null),
            secondWorktreeId
          ),
        { timeoutMs: 15_000, message: 'palette did not switch to the second workspace' }
      )
      const current = page.locator(
        `[role="option"][data-worktree-id="${secondWorktreeId}"][aria-current="page"]`
      )
      await current
        .first()
        .scrollIntoViewIfNeeded()
        .catch(() => undefined)
      await current.first().waitFor({ state: 'visible', timeout: 15_000 })
      return {
        first: fixtures.mainWorktreeId,
        second: secondWorktreeId,
        openedVia: 'search-button'
      }
    },
    { selector: '[cmdk-item][data-value^="worktree:"]' }
  )
}
