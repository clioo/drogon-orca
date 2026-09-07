#!/usr/bin/env node
// Deterministic fixture repos for the Drogon fidelity journeys.
//
// Why tmpdir: the journeys must never touch the user's real projects, so
// every fixture repo is created under os.tmpdir() with fixed file names and
// contents (git init, a few files, one commit). Only the parent directory is
// unique per run; the recorded paths flow into the journey manifest.

import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const FIXTURE_GIT_NAME = 'Drogon Journey'
export const FIXTURE_GIT_EMAIL = 'drogon-journey@example.invalid'

// Synthetic spinner Cursor title: the app treats /^[\u2800-\u28ff] Cursor Agent$/
// as Cursor identity (isCursorAgentTitle), emitted here by a plain shell
// script. No agent CLI runs; no model inference happens.
export const FIXTURE_AGENT_TITLE = '⠋ Cursor Agent'
export const FIXTURE_AGENT_READY = 'DROGON_FIXTURE_AGENT_READY'

function git(repoPath, args) {
  return execFileSync('git', args, { cwd: repoPath, stdio: 'pipe', encoding: 'utf8' })
}

export function createFixtureRepo(prefix, files) {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), `${prefix}-`)))
  git(dir, ['init'])
  git(dir, ['config', 'user.email', FIXTURE_GIT_EMAIL])
  git(dir, ['config', 'user.name', FIXTURE_GIT_NAME])
  for (const [relativePath, content] of Object.entries(files)) {
    const fullPath = path.join(dir, relativePath)
    mkdirSync(path.dirname(fullPath), { recursive: true })
    writeFileSync(fullPath, content)
  }
  git(dir, ['add', '-A'])
  git(dir, ['commit', '-m', 'Fixture commit for Drogon journey'])
  return dir
}

// Plain shell script stand-in for an agent: prints a ready marker, sets the
// synthetic agent OSC title so the agent-state indicator lights up, then
// sleeps while holding the pane (a returning prompt would repaint the title).
export function writeFixtureAgentScript(dir) {
  const scriptPath = path.join(dir, 'fixture-agent.sh')
  writeFileSync(
    scriptPath,
    `#!/bin/sh\nprintf '${FIXTURE_AGENT_READY}\\r\\n'\nprintf '\\033]0;${FIXTURE_AGENT_TITLE}\\007'\nsleep 600\n`
  )
  chmodSync(scriptPath, 0o755)
  return scriptPath
}

export function gitStatusPorcelain(repoPath) {
  return git(repoPath, ['status', '--porcelain'])
}

export function gitHeadSubject(repoPath) {
  return git(repoPath, ['show', '-s', '--format=%s', 'HEAD']).trim()
}

export function gitLogSubjects(repoPath, count = 5) {
  return git(repoPath, ['log', `--max-count=${count}`, '--format=%s'])
    .trim()
    .split('\n')
}
