import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import type { MentuSelectedSkillSnapshot } from '../../shared/mentu-session-approval'
import { insideMentuWorkspace } from './mentu-session-input-snapshots'
import { mentuSessionDigest } from './mentu-session-digest'

export async function snapshotMentuSkill(
  selectedPath: string
): Promise<MentuSelectedSkillSnapshot> {
  const root = await realpath(selectedPath)
  const files: NonNullable<MentuSelectedSkillSnapshot['files']> = []
  const ancestors = new Set<string>()
  let bytesRead = 0
  let entries = 0
  const visit = async (candidate: string): Promise<void> => {
    if (++entries > 256) {
      throw new Error('Selected Pi skill exceeds the 256-entry review limit.')
    }
    const canonical = await realpath(candidate)
    if (!insideMentuWorkspace(root, canonical) || ancestors.has(canonical)) {
      throw new Error('Selected Pi skill contains an escaping or cyclic symlink.')
    }
    const info = await stat(canonical)
    if (info.isDirectory()) {
      ancestors.add(canonical)
      for (const entry of (await readdir(canonical)).sort()) {
        await visit(path.join(candidate, entry))
      }
      ancestors.delete(canonical)
    } else if (info.isFile()) {
      if (info.size > 4_194_304 || bytesRead + info.size > 16_777_216) {
        throw new Error('Selected Pi skill exceeds the 16 MiB review limit.')
      }
      const bytes = await readFile(canonical)
      bytesRead += bytes.byteLength
      if (bytes.byteLength > 4_194_304 || bytesRead > 16_777_216) {
        throw new Error('Selected Pi skill grew during review.')
      }
      files.push({
        path: candidate,
        digest: mentuSessionDigest({ canonical, content: bytes.toString('base64') }),
        bytes: bytes.byteLength
      })
    } else {
      throw new Error('Selected Pi skill is not a regular file or directory.')
    }
  }
  await visit(root)
  return {
    label: path.basename(selectedPath),
    path: root,
    source: 'recipe',
    files,
    digest: mentuSessionDigest({ selectedPath, root, files })
  }
}
