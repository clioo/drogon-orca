import { open, readFile, readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import type {
  MentuJsonObject,
  MentuReferencedOutput,
  MentuRunEvidence
} from '../../shared/mentu-recipe-contract'

const MAX_OUTPUT_BYTES = 512 * 1024
const MAX_QUARANTINE_ENTRIES = 200

function object(value: unknown): value is MentuJsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function inside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate)
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  )
}

export async function readMentuJson(filePath: string): Promise<MentuJsonObject | null> {
  try {
    const value: unknown = JSON.parse(await readFile(filePath, 'utf8'))
    return object(value) ? value : null
  } catch {
    return null
  }
}

export function resolveRunReference(runDir: string, reference: string): string | null {
  if (!reference || path.isAbsolute(reference)) {
    return null
  }
  const candidate = path.resolve(runDir, reference)
  return inside(runDir, candidate) ? candidate : null
}

export async function resolveMentuEvidencePath(
  root: string,
  candidate: string
): Promise<string | null> {
  const rootReal = await realpath(root).catch(() => null)
  const candidateReal = await realpath(candidate).catch(() => null)
  return rootReal && candidateReal && inside(rootReal, candidateReal) ? candidateReal : null
}

async function readBounded(filePath: string): Promise<{ content: string; truncated: boolean }> {
  const handle = await open(filePath, 'r')
  try {
    const info = await handle.stat()
    const byteCount = Math.min(info.size, MAX_OUTPUT_BYTES)
    const buffer = Buffer.alloc(byteCount)
    const { bytesRead } = await handle.read(buffer, 0, byteCount, 0)
    return {
      content: buffer.subarray(0, bytesRead).toString('utf8'),
      truncated: info.size > bytesRead
    }
  } finally {
    await handle.close()
  }
}

export async function readMentuOutput(
  runDir: string,
  reference: string
): Promise<MentuReferencedOutput> {
  const filePath = resolveRunReference(runDir, reference)
  if (!filePath) {
    return { reference, path: null, content: null, error: 'reference_outside_run_directory' }
  }
  try {
    const safePath = await resolveMentuEvidencePath(runDir, filePath)
    if (!safePath) {
      return { reference, path: null, content: null, error: 'reference_outside_run_directory' }
    }
    const result = await readBounded(safePath)
    return {
      reference,
      path: safePath,
      content: result.content,
      ...(result.truncated ? { error: 'content_truncated' } : {})
    }
  } catch (error) {
    return {
      reference,
      path: filePath,
      content: null,
      error: error instanceof Error ? error.message : 'read_failed'
    }
  }
}

export async function readMentuQuarantine(
  quarantineDir: string,
  runDir: string
): Promise<MentuRunEvidence['quarantine']> {
  const entries: MentuRunEvidence['quarantine'] = []
  const safeQuarantineDir = await resolveMentuEvidencePath(runDir, quarantineDir)
  if (!safeQuarantineDir) {
    return entries
  }
  const visit = async (directory: string): Promise<void> => {
    if (entries.length >= MAX_QUARANTINE_ENTRIES) {
      return
    }
    let children
    try {
      children = await readdir(directory, { withFileTypes: true })
    } catch {
      return
    }
    for (const child of children.sort((left, right) => left.name.localeCompare(right.name))) {
      if (entries.length >= MAX_QUARANTINE_ENTRIES) {
        return
      }
      const childPath = path.join(directory, child.name)
      const safeChildPath = await resolveMentuEvidencePath(runDir, childPath)
      if (!safeChildPath) {
        continue
      }
      if (child.isDirectory()) {
        await visit(safeChildPath)
        continue
      }
      if (!child.isFile()) {
        continue
      }
      try {
        const result = await readBounded(safeChildPath)
        entries.push({
          relativePath: path.relative(runDir, safeChildPath),
          size: (await stat(safeChildPath)).size,
          content: result.content,
          ...(result.truncated ? { contentTruncated: true } : {})
        })
      } catch {
        entries.push({ relativePath: path.relative(runDir, safeChildPath), size: 0, content: null })
      }
    }
  }
  await visit(safeQuarantineDir)
  return entries
}
