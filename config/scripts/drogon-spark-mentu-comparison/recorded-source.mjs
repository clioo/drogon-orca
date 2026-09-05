import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { SOURCE_PATHS, sourceTreeDigest } from '../drogon-mentu-session/evidence.mjs'

const execFileAsync = promisify(execFile)

export async function archiveRecordedSource(root, revision) {
  if (typeof revision !== 'string' || !/^[a-f0-9]{40,64}$/.test(revision)) {
    throw new Error('Historical verification requires an exact committed source revision.')
  }
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'drogon-recorded-comparison-'))
  const source = path.join(temporary, 'source')
  const archive = path.join(temporary, 'source.tar')
  const cleanup = () => rm(temporary, { recursive: true, force: true })
  const options = { cwd: root, timeout: 120_000, maxBuffer: 1_048_576 }
  try {
    await mkdir(source)
    await execFileAsync(
      'git',
      ['archive', '--format=tar', `--output=${archive}`, revision, '--', ...SOURCE_PATHS],
      options
    )
    await execFileAsync('tar', ['-xf', archive, '-C', source], options)
    return { root: source, revision, treeDigest: await sourceTreeDigest(source), cleanup }
  } catch (error) {
    await cleanup()
    throw error
  }
}
