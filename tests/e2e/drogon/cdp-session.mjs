#!/usr/bin/env node
// CDP attach + step recording shared by the Drogon fidelity journeys.
//
// Why a shared module: every journey (J1/J2/J4/J5) attaches to an
// already-running app over CDP and records one screenshot plus one JSON
// result per step. One implementation keeps the endpoint handling and the
// result schema identical across journeys.
//
// The app is never launched here: the coordinator starts the Drogon dev
// instance (or points at the installed Orca) and passes its DevTools
// endpoint via --cdp / DROGON_CDP_URL.

import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

export const STEP_TIMEOUT_MS = 60_000
export const POLL_INTERVAL_MS = 250

// Why normalize: the dev log prints a page target
// (ws://127.0.0.1:PORT/devtools/page/...) while connectOverCDP wants the
// browser endpoint. Derive http://127.0.0.1:PORT from either form.
export function normalizeCdpEndpoint(raw) {
  const value = String(raw ?? '').trim()
  if (!value) {
    throw new Error('Missing CDP endpoint: pass --cdp ws://... or set DROGON_CDP_URL')
  }
  const portMatch = value.match(/:(\d+)(?:\/|$)/)
  if (portMatch) {
    return [`http://127.0.0.1:${portMatch[1]}`, value]
  }
  return [value]
}

export async function connectOverCdp(endpoint) {
  const candidates = normalizeCdpEndpoint(endpoint)
  let lastError = null
  for (const candidate of candidates) {
    try {
      return await chromium.connectOverCDP(candidate, { timeout: 30_000 })
    } catch (error) {
      lastError = error
    }
  }
  throw new Error(`Could not attach over CDP (${candidates.join(', ')}): ${lastError?.message}`)
}

// Poll the renderer until a page exposes the Zustand store. The app may
// still be starting (notably right after the coordinator restarts it for
// j1-after), so wait instead of failing on the first pass.
export async function findRendererPage(browser, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs
  let lastCount = 0
  while (Date.now() < deadline) {
    const pages = browser.contexts().flatMap((context) => context.pages())
    lastCount = pages.length
    for (const page of pages) {
      const hasStore = await page.evaluate(() => Boolean(window.__store)).catch(() => false)
      if (hasStore) {
        return page
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`No renderer page with window.__store appeared (${lastCount} pages seen)`)
}

export async function poll(page, fn, { timeoutMs = 15_000, intervalMs = POLL_INTERVAL_MS } = {}) {
  const deadline = Date.now() + timeoutMs
  let last
  while (Date.now() < deadline) {
    try {
      last = await fn()
    } catch {
      last = undefined
    }
    if (last) {
      return last
    }
    await page.waitForTimeout(intervalMs)
  }
  return last
}

export async function pollFor(page, fn, { timeoutMs = 15_000, message = 'condition' } = {}) {
  const result = await poll(page, fn, { timeoutMs })
  if (!result) {
    throw new Error(`Timed out waiting for: ${message}`)
  }
  return result
}

// Platform-aware modifier: Cmd on macOS, Ctrl elsewhere. Mirrors
// tests/e2e/helpers/shortcuts.ts without importing TS.
export async function pressShortcut(page, key, { shift = false } = {}) {
  const isMac = await page.evaluate(() => navigator.userAgent.includes('Mac'))
  const parts = [isMac ? 'Meta' : 'Control']
  if (shift) {
    parts.push('Shift')
  }
  parts.push(key)
  await page.keyboard.press(parts.join('+'))
}

// Focus the visible terminal pane's xterm helper textarea so keyboard input
// reaches the PTY. xterm paints to canvas (no DOM rows) and the serialize
// buffer (__paneManagers) exists only in --mode e2e builds, so PTY output is
// proven through proof files while this picks the laid-out textarea
// (zero-size ones belong to hidden tabs).
export async function focusVisibleTerminalInput(page) {
  return page.evaluate(() => {
    const textareas = [...document.querySelectorAll('.xterm-helper-textarea')]
    const target = textareas.find((el) => el.getBoundingClientRect().width > 0) ?? null
    if (!target) {
      return false
    }
    target.focus()
    return document.activeElement === target
  })
}

export async function visibleTerminalViewport(page) {
  return page.evaluate(() => {
    const screens = [...document.querySelectorAll('.xterm-screen')]
    return screens.some((el) => {
      const rect = el.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    })
  })
}

// Why pinned: the New-workspace composer launches the default agent (a real
// Claude/Codex CLI → real model inference) when one is selected. Journeys
// must never cause inference, so pin the default to a blank terminal before
// creating anything. Mirrors configureGoldenStubAgent's updateSettings setup.
export async function ensureNoAgentAutoLaunch(page) {
  await page.evaluate(async () => {
    const store = window.__store
    if (!store) {
      throw new Error('window.__store is unavailable')
    }
    await store.getState().updateSettings({ defaultTuiAgent: 'blank' })
  })
}

// Best-effort dismissal of first-run education UI (feature tips, setup
// popovers) that can cover the surface under test on a fresh profile. Never
// throws: absence is the common case on reused profiles.
export async function dismissFirstRunNotices(page) {
  const gotIt = page.getByRole('button', { name: 'Got it' })
  if ((await gotIt.count()) > 0) {
    await gotIt
      .first()
      .click()
      .catch(() => undefined)
    await page.waitForTimeout(300)
  }
  // Why: the setup-script popover docks over the project list and intercepts
  // sidebar clicks (and screenshots) until dismissed.
  const dismissSetups = page.getByRole('button', { name: 'Dismiss setup scripts' })
  if ((await dismissSetups.count()) > 0) {
    await dismissSetups
      .first()
      .click()
      .catch(() => undefined)
    await page.waitForTimeout(300)
  }
}

export function stepFileNames(outDir, journey, index, name) {
  const base = `${String(index).padStart(2, '0')}-${name}`
  return {
    screenshot: path.join(outDir, journey, `${base}.png`),
    result: path.join(outDir, journey, `${base}.json`)
  }
}

export function createStepRecorder({ page, outDir, journey, manifest, onRecord = null }) {
  mkdirSync(path.join(outDir, journey), { recursive: true })
  let index = 0
  const steps = manifest.steps ?? []
  manifest.steps = steps

  return {
    async step(name, fn, { selector = null } = {}) {
      index += 1
      const startedAt = Date.now()
      const { screenshot, result } = stepFileNames(outDir, journey, index, name)
      const record = {
        journey,
        step: index,
        name,
        status: 'failed',
        selector,
        startedAt: new Date(startedAt).toISOString(),
        durationMs: 0,
        screenshot: path.relative(outDir, screenshot),
        detail: null,
        error: null
      }
      try {
        record.detail = (await fn()) ?? null
        record.status = 'passed'
      } catch (error) {
        record.error = String(error?.message ?? error)
      }
      record.durationMs = Date.now() - startedAt
      try {
        await page.screenshot({ path: screenshot })
      } catch (error) {
        record.screenshotError = String(error?.message ?? error)
      }
      const { writeFileSync } = await import('node:fs')
      writeFileSync(result, `${JSON.stringify(record, null, 2)}\n`)
      steps.push(record)
      // Why persist here, not just at phase end: a mid-journey failure must
      // still leave the fixture paths (e.g. j1-before state) for the next run.
      await onRecord?.(record)
      if (record.status !== 'passed') {
        throw new Error(`Step ${journey}/${name} failed: ${record.error}`)
      }
      return record.detail
    }
  }
}
