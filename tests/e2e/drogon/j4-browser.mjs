#!/usr/bin/env node
// J4 browser: open the browser pane on a runner-owned local HTTP server, the
// page renders, and address-bar navigation reaches the second page. Guest
// content is read through the webview (what the user sees), never the store.
//
// Extra: when the dev CLI is built, drive `snapshot` through
// config/scripts/orca-dev.mjs against the journey profile and record the
// snapshot. When that is not possible the step is recorded as skipped with
// the reason, not failed.

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { createFixtureRepo } from './fixture-repos.mjs'
import { startFixtureHttpServer } from './fixture-http-server.mjs'
import {
  createStepRecorder,
  dismissFirstRunNotices,
  ensureNoAgentAutoLaunch,
  pollFor
} from './cdp-session.mjs'

async function createBrowserTab(page, worktreeId, url, title) {
  return page.evaluate(
    ({ targetWorktreeId, targetUrl, targetTitle }) => {
      const store = window.__store
      if (!store) {
        return null
      }
      const tab = store.getState().createBrowserTab(targetWorktreeId, targetUrl, {
        title: targetTitle,
        activate: true
      })
      return { id: tab.id }
    },
    { targetWorktreeId: worktreeId, targetUrl: url, targetTitle: title }
  )
}

// Why scan all guests instead of our slot: the overlay slot for a fresh tab
// mounts minutes late (deferred surface mounts), while older tabs' slots
// stay up. Identity comes from the guest URL (each run serves a unique
// port), content from the guest DOM. The step durationMs records the real
// time-to-paint as fidelity data.
async function scanGuestPages(page) {
  return page
    .evaluate(async () => {
      const guests = []
      for (const slot of document.querySelectorAll('[data-browser-overlay-tab-id]')) {
        const webview = slot.querySelector('webview')
        if (!webview) {
          continue
        }
        try {
          const [href, text] = await Promise.all([
            webview.executeJavaScript('location.href'),
            webview.executeJavaScript('document.body ? document.body.innerText : null')
          ])
          guests.push({
            slot: slot.getAttribute('data-browser-overlay-tab-id'),
            href: String(href ?? ''),
            text: typeof text === 'string' ? text : null
          })
        } catch {
          // Guest still committing; seen as absent this sample.
        }
      }
      return guests
    })
    .catch(() => [])
}

async function pollGuestUrl(page, wantUrl, wantMarker, timeoutMs, message) {
  const startedAt = Date.now()
  let samples = 0
  let lastHrefs = []
  try {
    return await pollFor(
      page,
      async () => {
        const guests = await scanGuestPages(page)
        samples += 1
        lastHrefs = guests.map((guest) => guest.href)
        const match = guests.find((guest) => guest.href === wantUrl)
        if (match?.text?.includes(wantMarker)) {
          return { match, samples, waitMs: Date.now() - startedAt }
        }
        return null
      },
      { timeoutMs, message }
    )
  } catch (error) {
    throw new Error(
      `${error?.message} samples=${samples} hrefs=${JSON.stringify(lastHrefs.slice(0, 8))}`
    )
  }
}

async function ensureProject(page, repoPath) {
  await ensureNoAgentAutoLaunch(page)
  return page.evaluate(async (targetPath) => {
    const store = window.__store
    if (!store) {
      throw new Error('window.__store is unavailable')
    }
    const activate = async (repoId) => {
      await store.getState().fetchWorktrees(repoId)
      const worktrees = store.getState().worktreesByRepo[repoId] ?? []
      const primary = worktrees.find((entry) => entry.isMainWorktree) ?? worktrees[0]
      if (!primary) {
        throw new Error('worktree did not load for the project')
      }
      store.getState().setActiveWorktree(primary.id)
      // Why a terminal tab first: the worktree surface (and with it the
      // browser overlay layer that hosts webview slots) materializes around
      // the split layout, which needs a terminal tab. The app auto-creates
      // one on activation, but only after hydration settles; creating it
      // here makes the surface deterministic instead of minutes-late.
      if ((store.getState().tabsByWorktree[primary.id] ?? []).length === 0) {
        store.getState().createTab(primary.id)
      }
      return { repoId, worktreeId: primary.id }
    }
    const existing = store.getState().repos.find((repo) => repo.path === targetPath)
    if (existing) {
      return activate(existing.id)
    }
    const result = await window.api.repos.add({ path: targetPath })
    if ('error' in result) {
      throw new Error(result.error)
    }
    await store.getState().fetchRepos()
    await store.getState().updateRepo(result.repo.id, { externalWorktreeVisibility: 'show' })
    return activate(result.repo.id)
  }, repoPath)
}

export async function runJ4(page, outDir, manifest, { repoRoot, profileDir, onRecord } = {}) {
  const record = createStepRecorder({
    page,
    outDir,
    journey: 'j4',
    manifest,
    onRecord: onRecord ?? null
  })
  const server = await startFixtureHttpServer()
  manifest.fixtures.j4 = { firstUrl: server.firstUrl, secondUrl: server.secondUrl }
  try {
    await record.step(
      'fixtures',
      async () => {
        const repoPath = createFixtureRepo('drogon-j4', {
          'README.md': '# Drogon J4 fixture\n\nBrowser journey project.\n'
        })
        manifest.fixtures.j4.repoPath = repoPath
        return { repoPath, ...manifest.fixtures.j4 }
      },
      { selector: 'n/a (runner-side fixture)' }
    )

    const { worktreeId } = await record.step(
      'add-project',
      async () => ensureProject(page, manifest.fixtures.j4.repoPath),
      { selector: '[role="option"][data-worktree-id]' }
    )

    const { id: browserTabId } = await record.step(
      'open-browser',
      async () => {
        const created = await createBrowserTab(
          page,
          worktreeId,
          manifest.fixtures.j4.firstUrl,
          'Drogon J4 First'
        )
        if (!created?.id) {
          throw new Error('createBrowserTab returned no tab')
        }
        await pollFor(
          page,
          async () =>
            page.evaluate(() =>
              window.__store?.getState().activeTabType === 'browser' ? true : null
            ),
          { timeoutMs: 15_000, message: 'browser tab did not become active' }
        )
        // Why click the strip tab: the overlay slot (and its webview guest)
        // mounts for the focused group. Creating via the store leaves group
        // focus behind, so focus it the way a user would before reading.
        // Browser tabs carry [data-tab-id] with the browser entity id (no
        // sortable-tab testid); store-activate first so the strip reveals it.
        await page.bringToFront().catch(() => undefined)
        await page.evaluate((browserId) => {
          const store = window.__store
          if (!store) {
            throw new Error('window.__store is unavailable')
          }
          const unified = Object.values(store.getState().unifiedTabsByWorktree ?? {})
            .flat()
            .find((tab) => tab.entityId === browserId)
          if (!unified) {
            throw new Error('new browser tab never appeared in the unified tab list')
          }
          store.getState().setActiveTab(unified.id)
          store.getState().setActiveTabType('browser')
        }, created.id)
        const stripTab = page.locator(`[data-tab-id="${created.id}"]`)
        await stripTab.waitFor({ state: 'visible', timeout: 15_000 })
        await stripTab.click()
        await pollFor(
          page,
          async () =>
            page.evaluate(
              (id) => document.querySelector(`[data-browser-overlay-tab-id="${id}"]`) !== null,
              created.id
            ),
          { timeoutMs: 60_000, message: 'overlay slot never mounted for the new browser tab' }
        )
        const addressBar = page.locator('[data-orca-browser-address-bar="true"]')
        await addressBar.first().waitFor({ state: 'visible', timeout: 15_000 })
        await dismissFirstRunNotices(page)
        return { browserTabId: created.id }
      },
      { selector: '[data-orca-browser-address-bar="true"]' }
    )
    manifest.fixtures.j4.browserTabId = browserTabId

    await record.step(
      'page-renders',
      async () => {
        const found = await pollGuestUrl(
          page,
          manifest.fixtures.j4.firstUrl,
          'DROGON_JOURNEY_FIRST_PAGE',
          300_000,
          'first fixture page never rendered in the guest'
        )
        return {
          guestText: (found.match.text ?? '').slice(0, 200),
          slot: (found.match.slot ?? '').slice(0, 8),
          samples: found.samples,
          waitMs: found.waitMs
        }
      },
      { selector: '[data-browser-overlay-tab-id] webview' }
    )

    await record.step(
      'address-bar-navigates',
      async () => {
        const addressBar = page.locator('[data-orca-browser-address-bar="true"]').first()
        await addressBar.click()
        await addressBar.fill(manifest.fixtures.j4.secondUrl)
        await page.keyboard.press('Enter')
        const found = await pollGuestUrl(
          page,
          manifest.fixtures.j4.secondUrl,
          'DROGON_JOURNEY_SECOND_PAGE',
          180_000,
          'address-bar navigation never rendered the second page'
        )
        return {
          guestText: (found.match.text ?? '').slice(0, 200),
          slot: (found.match.slot ?? '').slice(0, 8),
          samples: found.samples,
          waitMs: found.waitMs
        }
      },
      { selector: '[data-orca-browser-address-bar="true"]' }
    )

    await record.step(
      'cli-snapshot',
      async () => {
        const entry = repoRoot ? path.join(repoRoot, 'out', 'cli', 'index.js') : null
        if (!entry || !existsSync(entry)) {
          return { skipped: true, reason: 'dev CLI not built (out/cli/index.js missing)' }
        }
        try {
          const output = execFileSync(
            process.execPath,
            [path.join(repoRoot, 'config', 'scripts', 'orca-dev.mjs'), 'snapshot', '--json'],
            {
              encoding: 'utf8',
              timeout: 60_000,
              env: { ...process.env, ORCA_DEV_USER_DATA_PATH: profileDir ?? '' }
            }
          )
          return { skipped: false, snapshot: output.slice(0, 2000) }
        } catch (error) {
          // Why stderr first: execFileSync's message is just "Command
          // failed: <cmd>"; the pairing failure is in stderr.
          const detail = String(error?.stderr ?? error?.stdout ?? error?.message ?? error)
          return {
            skipped: true,
            reason: `snapshot needs a paired client/host terminal: ${detail.slice(0, 600)}`
          }
        }
      },
      { selector: 'n/a (dev CLI probe)' }
    )
  } finally {
    await server.close()
  }
}
