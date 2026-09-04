import { promises as nodeFs } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'

export type DirectoryEntry = {
  name: string
  isDirectory: () => boolean
  isFile: () => boolean
}

export type FileStats = {
  isDirectory: () => boolean
  isFile: () => boolean
  size: number
}

export type BridgeFileSystem = {
  readdir: (path: string) => Promise<DirectoryEntry[]>
  stat: (path: string) => Promise<FileStats>
  readFile: (path: string) => Promise<string>
}

export type ReadableDirectoryState = 'missing' | 'unreadable' | 'readable'

export const defaultWriteThatDownFileSystem: BridgeFileSystem = {
  readdir: async (path) =>
    nodeFs.readdir(path, { withFileTypes: true }) as Promise<DirectoryEntry[]>,
  stat: async (path) => {
    const stats = await nodeFs.stat(path)
    return {
      isDirectory: () => stats.isDirectory(),
      isFile: () => stats.isFile(),
      size: stats.size
    }
  },
  readFile: (path) => nodeFs.readFile(path, 'utf8')
}

export function pathsEqual(left: string, right: string): boolean {
  return resolve(left) === resolve(right)
}

export function pathIsInside(parent: string, child: string): boolean {
  const relativePath = relative(resolve(parent), resolve(child))
  return relativePath === '' || (!relativePath.startsWith('..') && !isAbsolute(relativePath))
}

export async function pathStats(
  fileSystem: BridgeFileSystem,
  targetPath: string
): Promise<FileStats | null> {
  try {
    return await fileSystem.stat(targetPath)
  } catch {
    return null
  }
}

export async function inspectReadableDirectory(
  fileSystem: BridgeFileSystem,
  targetPath: string
): Promise<ReadableDirectoryState> {
  const stats = await pathStats(fileSystem, targetPath)
  if (!stats?.isDirectory()) {
    return 'missing'
  }
  try {
    await fileSystem.readdir(targetPath)
    return 'readable'
  } catch {
    return 'unreadable'
  }
}

export async function directoryHasFile(
  fileSystem: BridgeFileSystem,
  directory: string,
  fileName: string,
  expectedSize?: number
): Promise<boolean> {
  const stats = await pathStats(fileSystem, join(directory, fileName))
  return stats?.isFile() === true && (expectedSize === undefined || stats.size === expectedSize)
}
