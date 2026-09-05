import { spawn, spawnSync } from 'node:child_process'
import process from 'node:process'

const OUTPUT_LIMIT = 256 * 1024

function commandFor(name) {
  if (process.platform === 'win32' && ['pnpm', 'npx'].includes(name)) {
    return `${name}.cmd`
  }
  return name
}

function appendLimited(chunks, chunk, state) {
  if (state.bytes >= state.limit) {
    state.truncated = true
    return
  }
  const buffer = Buffer.from(chunk)
  const remaining = state.limit - state.bytes
  const kept = buffer.subarray(0, remaining)
  chunks.push(kept)
  state.bytes += kept.length
  if (kept.length < buffer.length) {
    state.truncated = true
  }
}

function terminateTree(child) {
  if (child.pid === undefined) {
    return
  }
  if (process.platform === 'win32') {
    spawnSync('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true
    })
    return
  }
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    try {
      process.kill(child.pid, 'SIGTERM')
    } catch {
      // The process exited between the timeout and the signal.
    }
  }
}

function forceTerminateTree(child) {
  if (child.pid === undefined) {
    return
  }
  if (process.platform === 'win32') {
    spawnSync('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true
    })
    return
  }
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    try {
      process.kill(child.pid, 'SIGKILL')
    } catch {
      // The process exited between the graceful and forceful termination.
    }
  }
}

export function runBounded(
  command,
  args = [],
  {
    cwd,
    env = process.env,
    timeoutMs = 120_000,
    input,
    label = command,
    maxOutputBytes = OUTPUT_LIMIT
  } = {}
) {
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== 'string')) {
    throw new TypeError(`${label}: child arguments must be strings.`)
  }
  if (
    !Number.isSafeInteger(maxOutputBytes) ||
    maxOutputBytes < 1 ||
    maxOutputBytes > 64 * 1024 * 1024
  ) {
    throw new TypeError(`${label}: capture limit must be between 1 byte and 64 MiB.`)
  }
  const startedAt = Date.now()
  const stdout = []
  const stderr = []
  const stdoutState = { bytes: 0, truncated: false, limit: maxOutputBytes }
  const stderrState = { bytes: 0, truncated: false, limit: maxOutputBytes }
  const child = spawn(commandFor(command), args, {
    cwd,
    env: { ...env, ELECTRON_RUN_AS_NODE: undefined },
    shell: false,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  })
  child.stdout.on('data', (chunk) => appendLimited(stdout, chunk, stdoutState))
  child.stderr.on('data', (chunk) => appendLimited(stderr, chunk, stderrState))
  if (input !== undefined) {
    child.stdin.end(input)
  } else {
    child.stdin.end()
  }

  return new Promise((resolve) => {
    let timedOut = false
    let settled = false
    let escalation
    const timeout = setTimeout(() => {
      timedOut = true
      terminateTree(child)
      escalation = setTimeout(() => forceTerminateTree(child), 2_000)
    }, timeoutMs)
    const finish = (code, signal) => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timeout)
      clearTimeout(escalation)
      const result = {
        command: [commandFor(command), ...args],
        cwd,
        exitCode: code,
        signal,
        timedOut,
        durationMs: Date.now() - startedAt,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
        stdoutTruncated: stdoutState.truncated,
        stderrTruncated: stderrState.truncated
      }
      resolve(result)
    }
    child.once('close', finish)
    child.once('error', (error) => {
      if (!settled) {
        clearTimeout(timeout)
        clearTimeout(escalation)
        settled = true
        resolve({
          command: [commandFor(command), ...args],
          cwd,
          exitCode: null,
          signal: null,
          timedOut,
          durationMs: Date.now() - startedAt,
          stdout: Buffer.concat(stdout).toString('utf8'),
          stderr: `${Buffer.concat(stderr).toString('utf8')}${error.message}`,
          stdoutTruncated: stdoutState.truncated,
          stderrTruncated: stderrState.truncated
        })
      }
    })
  })
}

export function isSuccessfulProcess(result) {
  return result.exitCode === 0 && result.signal === null && !result.timedOut
}
