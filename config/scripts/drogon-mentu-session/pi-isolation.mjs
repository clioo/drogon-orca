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
  readOnlyPaths = [],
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
    `(allow network-outbound (remote tcp "localhost:${proxyPort}"))`,
    ...readOnlyPaths.map((value) => `(deny file-write* ${subpath(value)})`)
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

export function buildPiModelsConfig({ proxyBaseUrl, model, maxOutputTokens = 2_048 }) {
  if (!Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 1) {
    throw new Error('Pi requires a positive output token setting.')
  }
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
            maxTokens: maxOutputTokens,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
          }
        ]
      }
    }
  }
}

export async function writePiProfile({ profileDirectory, proxyBaseUrl, model, maxOutputTokens }) {
  const directory = await validatePiProfileDirectory(profileDirectory)
  await mkdir(path.join(directory, 'sessions'), { recursive: true, mode: 0o700 })
  const files = {
    'models.json': buildPiModelsConfig({ proxyBaseUrl, model, maxOutputTokens }),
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
    if (
      name === 'DROGON_SPARK_UPSTREAM_URL' ||
      /(?:API[_-]?KEY|AUTH|TOKEN|SECRET|PASSWORD|CREDENTIAL|ACCESS[_-]?KEY)/i.test(name)
    ) {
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
  const keys = new Set(['LANG', 'LC_ALL', 'USER', 'LOGNAME'])
  const environment = Object.fromEntries(
    Object.entries(baseEnvironment).filter(([key]) => keys.has(key))
  )
  return {
    ...environment,
    PATH: `${launcherDirectory}${path.delimiter}${path.dirname(process.execPath)}${path.delimiter}/opt/homebrew/bin${path.delimiter}/usr/bin${path.delimiter}/bin`,
    HOME: profileDirectory,
    SHELL: '/bin/bash',
    PI_CODING_AGENT_DIR: profileDirectory,
    PI_CODING_AGENT_SESSION_DIR: path.join(profileDirectory, 'sessions'),
    DROGON_SPARK_TRANSPORT_KEY: transportSecret,
    DROGON_SPARK_PROXY_URL: proxyBaseUrl,
    PI_TELEMETRY: '0',
    PI_OFFLINE: '1',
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
  invocationLog,
  readOnlyPaths = []
}) {
  if (process.platform !== 'darwin') {
    throw new Error('The approved Pi isolation requires macOS sandbox-exec.')
  }
  await mkdir(launcherDirectory, { recursive: true, mode: 0o700 })
  const temporaryRoot = await realpath(os.tmpdir())
  const profile = buildPiSandboxProfile({
    piRoot: await realpath(piRoot),
    solverRoot: await realpath(solverRoot),
    profileDirectory: await validatePiProfileDirectory(profileDirectory),
    proxyPort,
    readOnlyPaths
  })
  const source = `#!${process.execPath}
const fs = require('node:fs')
const path = require('node:path')
const version = process.argv.length === 3 && process.argv[2] === '--version'
const configured = process.env.PI_CODING_AGENT_DIR
if (!configured && !version) throw new Error('Drogon Pi launcher requires PI_CODING_AGENT_DIR')
let directory
if (!version) {
  directory = fs.realpathSync(configured)
  const info = fs.statSync(directory)
  if (path.dirname(directory) !== ${JSON.stringify(temporaryRoot)} || !/^mentu-pi-[A-Fa-f0-9-]{36}$/.test(path.basename(directory)) || !info.isDirectory() || (info.mode & 0o077) !== 0 || (typeof process.getuid === 'function' && info.uid !== process.getuid())) throw new Error('Unexpected generated Pi profile')
}
fs.appendFileSync(${JSON.stringify(invocationLog)}, JSON.stringify({ pid: process.pid, ppid: process.ppid, kind: version ? 'version' : 'agent', profile: directory ? path.basename(directory) : null, at: new Date().toISOString() }) + '\\n')
if (typeof process.execve !== 'function') throw new Error('This launcher requires Node process.execve')
let sandbox = ${JSON.stringify(profile)}
if (directory) sandbox += '\\n(allow file-read* file-write* (subpath ' + JSON.stringify(directory) + '))'
process.execve('/usr/bin/sandbox-exec', ['sandbox-exec', '-p', sandbox, ${JSON.stringify(process.execPath)}, ${JSON.stringify(piExecutable)}, ...process.argv.slice(2)], { ...process.env, ...(directory ? { HOME: directory } : {}), PI_OFFLINE: '1', OPENSSL_CONF: '/dev/null' })
`
  const launcher = path.join(launcherDirectory, 'pi')
  await writeFile(launcher, source, { mode: 0o700 })
  await chmod(launcher, 0o700)
  return {
    launcher,
    profile,
    profileDigest: crypto.createHash('sha256').update(profile).digest('hex')
  }
}

export async function readPiIsolationContract(root = REPO_ROOT) {
  const files = [
    'pi-isolation.mjs',
    'pi-isolation-fixture.mjs',
    'pi-fixture-provider.mjs',
    'pi-fixture-recipe.mjs',
    'pi-isolation-check.mjs'
  ].map((name) => path.join('config', 'scripts', 'drogon-mentu-session', name))
  const digest = crypto.createHash('sha256')
  for (const file of files) {
    digest
      .update(file)
      .update('\0')
      .update(await readFile(path.join(root, file)))
      .update('\0')
  }
  return { files, sha256: digest.digest('hex') }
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
