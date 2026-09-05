import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import runtimeLock from '../../../.mentu/mentu-runtime-lock.json'
import { getAppEnvironment, hasAppEnvironment } from '../../shared/app-environment'
import type {
  MentuExecutableIdentity,
  MentuRunnerIdentity
} from '../../shared/mentu-session-approval'

export const MENTU_RUNTIME_LOCK = {
  revision: runtimeLock.revision,
  version: runtimeLock.version,
  sha256: runtimeLock.sha256,
  platform: runtimeLock.platform
} as const

export const MENTU_RUNTIME_LOCK_DIGEST = createHash('sha256')
  .update(JSON.stringify(MENTU_RUNTIME_LOCK))
  .digest('hex')

function appRoot(): string | null {
  if (!hasAppEnvironment()) {
    return null
  }
  try {
    return getAppEnvironment().getAppPath()
  } catch {
    return null
  }
}

function resourcesRoot(): string | null {
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
  return resourcesPath && path.isAbsolute(resourcesPath) ? resourcesPath : null
}

function executableNames(): string[] {
  return process.platform === 'win32'
    ? ['mentu-recipes.exe', 'mentu-recipes.cmd', 'mentu-recipes']
    : ['mentu-recipes']
}

/** Resolve only the application-owned pinned runtime, never a workspace binary or PATH entry. */
export function resolvePinnedMentuExecutable(): string {
  const roots = [appRoot(), resourcesRoot()].filter((value): value is string => Boolean(value))
  const candidates = roots.flatMap((root) => [
    ...executableNames().map((name) =>
      path.join(root, '.mentu', 'runtime', MENTU_RUNTIME_LOCK.revision, 'bin', name)
    ),
    ...executableNames().map((name) =>
      path.join(root, 'mentu-runtime', MENTU_RUNTIME_LOCK.revision, 'bin', name)
    )
  ])
  const fallbackRoot = roots[0] ?? path.dirname(process.execPath)
  return (
    candidates.find((candidate) => existsSync(candidate)) ??
    path.join(
      fallbackRoot,
      'mentu-runtime',
      MENTU_RUNTIME_LOCK.revision,
      'bin',
      executableNames()[0]!
    )
  )
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export async function identityForExecutable(
  executable: string,
  version?: string
): Promise<MentuExecutableIdentity> {
  const canonicalPath = await realpath(executable)
  const info = await stat(canonicalPath)
  if (!info.isFile()) {
    throw new Error(`Executable is not a file: ${executable}`)
  }
  return {
    path: canonicalPath,
    ...(version ? { version } : {}),
    sha256: sha256(await readFile(canonicalPath))
  }
}

export async function pinnedRunnerIdentity(
  command = resolvePinnedMentuExecutable()
): Promise<MentuRunnerIdentity> {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') {
    throw new Error(
      `The approved Mentu runtime is unavailable on ${process.platform}-${process.arch}.`
    )
  }
  const identity = await identityForExecutable(command, MENTU_RUNTIME_LOCK.version)
  if (identity.sha256 !== MENTU_RUNTIME_LOCK.sha256) {
    throw new Error('The application-owned Mentu runtime does not match the approved runtime lock.')
  }
  return {
    ...identity,
    revision: MENTU_RUNTIME_LOCK.revision,
    lockSha256: MENTU_RUNTIME_LOCK_DIGEST
  }
}

function commandLookup(): string {
  return process.platform === 'win32' ? 'where.exe' : 'which'
}

async function resolveCommandIdentity(
  runProcess: (spec: {
    program: string
    args?: readonly string[]
    cwd?: string
    timeoutMs?: number
    maxOutputBytes?: number
  }) => Promise<{ code: number | null; stdout: string; stderr: string }>,
  workspacePath: string,
  name: string
): Promise<MentuExecutableIdentity | null> {
  const located = await runProcess({
    program: commandLookup(),
    args: [name],
    cwd: workspacePath,
    timeoutMs: 5_000,
    maxOutputBytes: 64 * 1024
  })
  if (located.code !== 0) {
    return null
  }
  const executable = located.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0)
  if (!executable) {
    return null
  }
  const resolvedExecutable = path.isAbsolute(executable)
    ? executable
    : path.resolve(workspacePath, executable)
  const versionResult = await runProcess({
    program: resolvedExecutable,
    args: ['--version'],
    cwd: workspacePath,
    timeoutMs: 5_000,
    maxOutputBytes: 64 * 1024
  })
  if (versionResult.code !== 0) {
    return null
  }
  const version = versionResult.stdout.trim().split(/\r?\n/)[0]?.slice(0, 160)
  return identityForExecutable(resolvedExecutable, version || undefined)
}

export async function resolvePiIdentity(
  runProcess: Parameters<typeof resolveCommandIdentity>[0],
  workspacePath: string
): Promise<MentuExecutableIdentity | null> {
  const [pi, node] = await Promise.all([
    resolveCommandIdentity(runProcess, workspacePath, 'pi'),
    resolveCommandIdentity(runProcess, workspacePath, 'node')
  ])
  if (!pi || !node) {
    return null
  }
  return { ...pi, runtime: node }
}
