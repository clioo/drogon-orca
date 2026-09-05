import crypto from 'node:crypto'
import { chmod, mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { REPO_ROOT } from './paths.mjs'

const UUID = '[A-Fa-f0-9-]{36}'

function subpath(value) {
  return `(subpath ${JSON.stringify(value)})`
}

function profileName(directory) {
  return path.basename(directory)
}

export function buildPiSandboxProfile({
  piRoot,
  solverRoot,
  profileDirectory,
  proxyPort,
  runtimePaths = [path.dirname(process.execPath), '/opt/homebrew/Cellar', '/bin', '/usr/bin']
}) {
  const executablePaths = [...new Set([...runtimePaths, piRoot])]
  return [
    '(version 1)',
    '(deny default)',
    '(import "system.sb")',
    '(allow process-exec process-fork)',
    '(allow sysctl-read)',
    '(allow file-read-metadata)',
    '(allow signal (target same-sandbox))',
    `(allow file-map-executable ${executablePaths.map(subpath).join(' ')})`,
    `(allow file-read* ${executablePaths.map(subpath).join(' ')})`,
    `(allow file-read* file-write* ${subpath(solverRoot)})`,
    `(allow file-read* file-write* ${subpath(profileDirectory)})`,
    `(allow network-outbound (remote tcp "localhost:${proxyPort}"))`
  ].join('\n')
}

export async function createPiProfileDirectory() {
  const directory = path.join(os.tmpdir(), `mentu-pi-${crypto.randomUUID()}`)
  await mkdir(directory, { recursive: true, mode: 0o700 })
  await chmod(directory, 0o700)
  return directory
}

export async function validatePiProfileDirectory(directory) {
  const resolved = await realpath(directory)
  const temporaryRoot = await realpath(os.tmpdir())
  const details = await stat(resolved)
  if (
    path.dirname(resolved) !== temporaryRoot ||
    !new RegExp(`^mentu-pi-${UUID}$`).test(profileName(resolved)) ||
    !details.isDirectory() ||
    (details.mode & 0o077) !== 0 ||
    (typeof process.getuid === 'function' && details.uid !== process.getuid())
  ) {
    throw new Error(`Pi profile is not an owned private generated directory: ${directory}`)
  }
  return resolved
}

export function buildPiModelsConfig({ proxyBaseUrl, model }) {
  return {
    providers: {
      spark: {
        api: 'openai-completions',
        baseUrl: `${proxyBaseUrl}/v1`,
        apiKey: '$DROGON_SPARK_TRANSPORT_KEY',
        compat: {
          maxTokensField: 'max_tokens',
          supportsDeveloperRole: false,
          supportsReasoningEffort: false,
          supportsStore: false,
          supportsUsageInStreaming: true
        },
        models: [
          {
            id: model,
            name: model,
            reasoning: false,
            input: ['text'],
            contextWindow: 32_768,
            maxTokens: 2_048,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
          }
        ]
      }
    }
  }
}

export async function writePiProfile({ profileDirectory, proxyBaseUrl, model }) {
  const directory = await validatePiProfileDirectory(profileDirectory)
  await mkdir(path.join(directory, 'sessions'), { recursive: true, mode: 0o700 })
  const files = {
    'models.json': buildPiModelsConfig({ proxyBaseUrl, model }),
    'settings.json': {
      retry: { enabled: false, maxRetries: 0, provider: { maxRetries: 0, timeoutMs: 900_000 } },
      compaction: { enabled: false },
      packages: [],
      extensions: [],
      skills: []
    },
    'auth.json': {}
  }
  for (const [name, value] of Object.entries(files)) {
    await writeFile(path.join(directory, name), `${JSON.stringify(value, null, 2)}\n`, {
      mode: 0o600
    })
  }
  return directory
}

export function stripProviderCredentials(environment) {
  const sanitized = { ...environment }
  for (const name of Object.keys(sanitized)) {
    if (name === 'DROGON_SPARK_UPSTREAM_URL' || /(?:API[_-]?KEY|AUTH|TOKEN|SECRET|PASSWORD|CREDENTIAL|ACCESS[_-]?KEY)/i.test(name)) {
      delete sanitized[name]
    }
  }
  return sanitized
}

export function buildPiChildEnvironment({
  baseEnvironment = process.env,
  profileDirectory,
  solverRoot,
  launcherDirectory,
  transportSecret,
  proxyBaseUrl
}) {
  const environment = stripProviderCredentials(baseEnvironment)
  return {
    ...environment,
    PATH: `${launcherDirectory}${path.delimiter}${path.dirname(process.execPath)}${path.delimiter}/opt/homebrew/bin${path.delimiter}/usr/bin${path.delimiter}/bin`,
    HOME: profileDirectory,
    PI_CODING_AGENT_DIR: profileDirectory,
    PI_CODING_AGENT_SESSION_DIR: path.join(profileDirectory, 'sessions'),
    DROGON_SPARK_TRANSPORT_KEY: transportSecret,
    DROGON_SPARK_PROXY_URL: proxyBaseUrl,
    PI_TELEMETRY: '0',
    NO_COLOR: '1',
    CI: '1',
    TMPDIR: path.join(solverRoot, 'tmp'),
    OPENSSL_CONF: '/dev/null',
    ELECTRON_RUN_AS_NODE: undefined
  }
}

export async function writePiLauncher({
  launcherDirectory,
  piExecutable,
  piRoot,
  solverRoot,
  profileDirectory,
  proxyPort,
  invocationLog
}) {
  await mkdir(launcherDirectory, { recursive: true, mode: 0o700 })
  const profile = buildPiSandboxProfile({ piRoot, solverRoot, profileDirectory, proxyPort })
  const source = `#!${process.execPath}
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const configured = process.env.PI_CODING_AGENT_DIR
if (!configured) throw new Error('Drogon Pi launcher requires PI_CODING_AGENT_DIR')
const directory = fs.realpathSync(configured)
const info = fs.statSync(directory)
if (path.dirname(directory) !== fs.realpathSync(os.tmpdir()) || !/^mentu-pi-[A-Fa-f0-9-]{36}$/.test(path.basename(directory)) || !info.isDirectory() || (info.mode & 0o077) !== 0 || (typeof process.getuid === 'function' && info.uid !== process.getuid())) throw new Error('Unexpected generated Pi profile')
fs.appendFileSync(${JSON.stringify(invocationLog)}, JSON.stringify({ pid: process.pid, ppid: process.ppid, profile: path.basename(directory), at: new Date().toISOString() }) + '\\n')
if (typeof process.execve !== 'function') throw new Error('This launcher requires Node process.execve')
let sandbox = ${JSON.stringify(profile)}
sandbox += '\\n(allow file-read* file-write* (subpath ' + JSON.stringify(directory) + '))'
process.execve('/usr/bin/sandbox-exec', ['sandbox-exec', '-p', sandbox, ${JSON.stringify(process.execPath)}, ${JSON.stringify(piExecutable)}, ...process.argv.slice(2)], { ...process.env, OPENSSL_CONF: '/dev/null' })
`
  const launcher = path.join(launcherDirectory, process.platform === 'win32' ? 'pi.cmd' : 'pi')
  if (process.platform === 'win32') {
    throw new Error('The approved Pi sandbox uses macOS sandbox-exec and cannot run on Windows.')
  }
  await writeFile(launcher, source, { mode: 0o700 })
  await chmod(launcher, 0o700)
  return { launcher, profile, profileDigest: crypto.createHash('sha256').update(profile).digest('hex') }
}

export async function readPrototypeContract(root = REPO_ROOT) {
  const sourcePath = path.join(root, '.mentu', 'cache', 'goal-pi-isolation-probe.mjs')
  const source = await readFile(sourcePath, 'utf8')
  const required = ['process.execve', 'sandbox-exec', 'same-sandbox', 'terminationBarrier', 'inference_requests: 0']
  const missing = required.filter((marker) => !source.includes(marker))
  if (missing.length) {
    throw new Error(`The approved Pi isolation prototype is incomplete: ${missing.join(', ')}`)
  }
  return { path: sourcePath, sha256: crypto.createHash('sha256').update(source).digest('hex') }
}

export function assertPiUsesApprovedAdapter(route) {
  if (route?.api !== 'pi') {
    throw new Error('A tool-using child must use the approved native Pi adapter.')
  }
  if (route?.api === 'http' || route?.runner === 'http') {
    throw new Error('A direct HTTP request cannot be labelled as Pi.')
  }
  return route
}
