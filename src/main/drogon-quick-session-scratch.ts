import { randomUUID } from 'node:crypto'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { getAppEnvironment } from '../shared/app-environment'
import { isPathInsideOrEqual } from '../shared/cross-platform-path'
import { parseExecutionHostId, type ExecutionHostId } from '../shared/execution-host'
import type { DrogonQuickSession } from '../shared/drogon-quick-session'
import { authorizeExternalPath } from './ipc/filesystem-auth'
import { getSshFilesystemProvider } from './providers/ssh-filesystem-dispatch'

const QUICK_SESSION_ROOT = 'drogon-quick-sessions'
const QUICK_SESSION_MARKER = '.orca-quick-session.json'
const QUICK_SESSION_MARKER_OWNER = 'orca'

export type DrogonQuickSessionScratch = {
  path: string
  executionHostId: ExecutionHostId
  connectionId: string | null
}

export type DrogonQuickSessionScratchInspection = {
  pathExists: boolean
  ownershipValid: boolean
  hostReachable: boolean
}

function remoteJoin(parent: string, child: string): string {
  return /^(?:[A-Za-z]:[\\/]|.*\\)/.test(parent)
    ? path.win32.join(parent, child)
    : path.posix.join(parent, child)
}

function remoteDirname(value: string): string {
  return value.includes('\\') ? path.win32.dirname(value) : path.posix.dirname(value)
}

function remoteBasename(value: string): string {
  return value.includes('\\') ? path.win32.basename(value) : path.posix.basename(value)
}

function localQuickSessionRoot(): string {
  return path.join(getAppEnvironment().getPath('userData'), QUICK_SESSION_ROOT)
}

function markerContent(sessionId: string): string {
  return JSON.stringify({ owner: QUICK_SESSION_MARKER_OWNER, workspaceId: sessionId })
}

function markerMatches(value: string, sessionId: string): boolean {
  try {
    const marker = JSON.parse(value) as { owner?: unknown; workspaceId?: unknown }
    return marker.owner === QUICK_SESSION_MARKER_OWNER && marker.workspaceId === sessionId
  } catch {
    return false
  }
}

async function createLocalScratch(
  sessionId: string,
  executionHostId: ExecutionHostId
): Promise<DrogonQuickSessionScratch> {
  const root = localQuickSessionRoot()
  await mkdir(root, { recursive: true, mode: 0o700 })
  const directory = await mkdtemp(path.join(root, 'session-'))
  try {
    await chmod(directory, 0o700)
    await writeFile(path.join(directory, QUICK_SESSION_MARKER), markerContent(sessionId))
    authorizeExternalPath(directory)
    return { path: directory, executionHostId, connectionId: null }
  } catch (error) {
    await rm(directory, { recursive: true, force: true }).catch(() => {})
    throw error
  }
}

async function createRemoteScratch(
  sessionId: string,
  executionHostId: ExecutionHostId,
  connectionId: string
): Promise<DrogonQuickSessionScratch> {
  const provider = getSshFilesystemProvider(connectionId)
  if (!provider?.getTempDir) {
    throw new Error('quick_session_remote_filesystem_unavailable')
  }
  const root = remoteJoin(await provider.getTempDir(), QUICK_SESSION_ROOT)
  await provider.createDir(root)
  let directory: string | null = null
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const candidate = remoteJoin(root, `session-${randomUUID()}`)
    try {
      await provider.createDirNoClobber(candidate)
      directory = candidate
      break
    } catch (error) {
      if (attempt === 3) {
        throw error
      }
    }
  }
  if (!directory) {
    throw new Error('quick_session_remote_directory_create_failed')
  }
  try {
    await provider.writeFile(remoteJoin(directory, QUICK_SESSION_MARKER), markerContent(sessionId))
    return { path: directory, executionHostId, connectionId }
  } catch (error) {
    await provider.deletePath(directory, true).catch(() => {})
    throw error
  }
}

export async function createDrogonQuickSessionScratch(
  sessionId: string,
  executionHostId: ExecutionHostId,
  connectionId: string | null
): Promise<DrogonQuickSessionScratch> {
  const parsed = parseExecutionHostId(executionHostId)
  if (!parsed) {
    throw new Error('quick_session_execution_host_invalid')
  }
  if (parsed.kind === 'ssh') {
    if (connectionId !== parsed.targetId) {
      throw new Error('quick_session_connection_owner_mismatch')
    }
    return createRemoteScratch(sessionId, executionHostId, connectionId)
  }
  if (parsed.kind === 'runtime' && connectionId) {
    return createRemoteScratch(sessionId, executionHostId, connectionId)
  }
  if (parsed.kind === 'local' && connectionId) {
    throw new Error('quick_session_connection_owner_mismatch')
  }
  return createLocalScratch(sessionId, executionHostId)
}

async function inspectLocalScratch(
  identity: DrogonQuickSession
): Promise<DrogonQuickSessionScratchInspection> {
  const root = await realpath(localQuickSessionRoot()).catch(() => null)
  const target = await realpath(identity.scratchDirectory).catch(() => null)
  if (!root || !target || !isPathInsideOrEqual(root, target) || root === target) {
    return { pathExists: target !== null, ownershipValid: false, hostReachable: true }
  }
  const marker = await readFile(path.join(target, QUICK_SESSION_MARKER), 'utf8').catch(() => null)
  const directory = await stat(target).catch(() => null)
  return {
    pathExists: directory?.isDirectory() === true,
    ownershipValid: marker !== null && markerMatches(marker, identity.id),
    hostReachable: true
  }
}

async function inspectRemoteScratch(
  identity: DrogonQuickSession,
  connectionId: string
): Promise<DrogonQuickSessionScratchInspection> {
  const provider = getSshFilesystemProvider(connectionId)
  if (!provider) {
    return { pathExists: false, ownershipValid: false, hostReachable: false }
  }
  const parent = remoteDirname(identity.scratchDirectory)
  if (remoteBasename(parent) !== QUICK_SESSION_ROOT) {
    return { pathExists: false, ownershipValid: false, hostReachable: true }
  }
  try {
    const canonicalRoot = await provider.realpath(parent)
    const canonicalTarget = await provider.realpath(identity.scratchDirectory)
    const marker = await provider.readFile(remoteJoin(canonicalTarget, QUICK_SESSION_MARKER))
    const targetStats = await provider.stat(canonicalTarget)
    return {
      pathExists: targetStats.type === 'directory',
      ownershipValid:
        canonicalRoot !== canonicalTarget &&
        remoteJoin(canonicalRoot, remoteBasename(canonicalTarget)) === canonicalTarget &&
        markerMatches(marker.content, identity.id),
      hostReachable: true
    }
  } catch {
    return { pathExists: false, ownershipValid: false, hostReachable: true }
  }
}

function remoteConnectionFor(identity: DrogonQuickSession): string | null | undefined {
  const parsed = parseExecutionHostId(identity.executionHostId)
  if (!parsed) {
    return undefined
  }
  if (parsed.kind === 'ssh') {
    return identity.connectionId === parsed.targetId ? parsed.targetId : undefined
  }
  if (parsed.kind === 'runtime') {
    return identity.connectionId
  }
  return identity.connectionId === null ? null : undefined
}

export async function inspectDrogonQuickSessionScratch(
  identity: DrogonQuickSession
): Promise<DrogonQuickSessionScratchInspection> {
  const remoteConnection = remoteConnectionFor(identity)
  if (remoteConnection === undefined) {
    return { pathExists: false, ownershipValid: false, hostReachable: true }
  }
  return remoteConnection
    ? inspectRemoteScratch(identity, remoteConnection)
    : inspectLocalScratch(identity)
}

export async function cleanupDrogonQuickSessionScratch(
  identity: DrogonQuickSession
): Promise<void> {
  if (
    identity.status === 'promoted' ||
    identity.scratchOwnership.cleanup !== 'on-explicit-delete'
  ) {
    return
  }
  const remoteConnection = remoteConnectionFor(identity)
  if (remoteConnection === undefined) {
    throw new Error('quick_session_scratch_ownership_invalid')
  }
  if (remoteConnection) {
    const provider = getSshFilesystemProvider(remoteConnection)
    if (!provider) {
      throw new Error('quick_session_remote_filesystem_unavailable')
    }
    const parent = remoteDirname(identity.scratchDirectory)
    if (remoteBasename(parent) !== QUICK_SESSION_ROOT) {
      throw new Error('quick_session_scratch_ownership_invalid')
    }
    const canonicalRoot = await provider.realpath(parent)
    const canonicalTarget = await provider.realpath(identity.scratchDirectory)
    const marker = await provider.readFile(remoteJoin(canonicalTarget, QUICK_SESSION_MARKER))
    if (
      canonicalRoot === canonicalTarget ||
      remoteJoin(canonicalRoot, remoteBasename(canonicalTarget)) !== canonicalTarget ||
      !markerMatches(marker.content, identity.id)
    ) {
      throw new Error('quick_session_scratch_ownership_invalid')
    }
    await provider.deletePath(canonicalTarget, true)
    return
  }
  const root = await realpath(localQuickSessionRoot()).catch(() => null)
  const target = await realpath(identity.scratchDirectory).catch(() => null)
  if (!root || !target) {
    return
  }
  const marker = await readFile(path.join(target, QUICK_SESSION_MARKER), 'utf8')
  if (
    root === target ||
    !isPathInsideOrEqual(root, target) ||
    !markerMatches(marker, identity.id)
  ) {
    throw new Error('quick_session_scratch_ownership_invalid')
  }
  await rm(target, { recursive: true, force: true })
}
