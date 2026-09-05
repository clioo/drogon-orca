import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

async function git(root, args) {
  return execFileAsync('git', args, { cwd: root, timeout: 20_000, maxBuffer: 1_048_576 })
}

export async function gitHead(root) {
  try {
    return (await git(root, ['rev-parse', 'HEAD'])).stdout.trim()
  } catch {
    return null
  }
}

export async function acceptsEvidenceRevision(root, testedHead) {
  if (testedHead == null) {
    return (await gitHead(root)) === null
  }
  if (typeof testedHead !== 'string' || !/^[a-f0-9]{40,64}$/.test(testedHead)) {
    return false
  }
  const currentHead = await gitHead(root)
  if (testedHead === currentHead) {
    return true
  }
  try {
    await git(root, ['merge-base', '--is-ancestor', testedHead, 'HEAD'])
    const { stdout } = await git(root, ['diff', '--name-only', '-z', testedHead, 'HEAD', '--'])
    // Only review/report bookkeeping may follow acceptance; source/build hashes still must match.
    const paths = stdout.split('\0').filter(Boolean)
    return paths.every((file) => /^\.mentu\/reports\/[^\0]+\.(?:md|json)$/.test(file))
  } catch {
    return false
  }
}
