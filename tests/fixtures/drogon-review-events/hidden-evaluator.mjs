import { execFile } from 'node:child_process'
import { realpath, readdir, lstat } from 'node:fs/promises'
import { promisify } from 'node:util'
import path from 'node:path'
import { VISIBLE } from './visible-cases.mjs'
import { HIDDEN } from './hidden-cases.mjs'

const execute = promisify(execFile)
const directory = import.meta.dirname
const caseIds = [...VISIBLE, ...HIDDEN].map(([id]) => id)
export async function assertSolverTreeNoLinks(root) {
  for (const name of await readdir(root)) {
    const file = path.join(root, name)
    const info = await lstat(file)
    if (info.isSymbolicLink()) {
      throw new Error('Solver source cannot contain symlinks')
    }
    if (info.isDirectory()) {
      await assertSolverTreeNoLinks(file)
    }
  }
}

export async function evaluateFixture(root) {
  if (process.platform !== 'darwin') {
    throw new Error(
      'Evaluator isolation requires macOS sandbox-exec; unsupported hosts fail closed'
    )
  }
  root = await realpath(root)
  await assertSolverTreeNoLinks(root)
  const node = await realpath(process.execPath)
  const runtime = path.dirname(node)
  const source = path.join(root, 'src')
  const evaluatorFiles = [
    'evaluator-child.mjs',
    'visible-cases.mjs',
    'hidden-cases.mjs',
    'case-support.mjs'
  ].map((name) => path.join(directory, name))
  const readPaths = [runtime, source, ...evaluatorFiles]
  const filter = (value) => `(subpath ${JSON.stringify(value)})`
  const sandbox = `(version 1)(deny default)(import "system.sb")
(allow process-exec)(allow sysctl-read)(allow file-read-metadata)
(allow file-map-executable ${filter(runtime)})
(allow file-read* ${[runtime, source].map(filter).join(' ')} ${evaluatorFiles.map((file) => `(literal ${JSON.stringify(file)})`).join(' ')})`
  const args = [
    '-p',
    sandbox,
    node,
    '--permission',
    ...readPaths.map((value) => `--allow-fs-read=${value}`),
    path.join(directory, 'evaluator-child.mjs'),
    root
  ]
  const { stdout } = await execute('/usr/bin/sandbox-exec', args, {
    cwd: root,
    timeout: 15000,
    maxBuffer: 128 * 1024,
    windowsHide: true,
    env: { PATH: `${runtime}:/usr/bin:/bin`, OPENSSL_CONF: '/dev/null', NO_COLOR: '1' }
  })
  const { cases } = JSON.parse(stdout)
  if (
    !Array.isArray(cases) ||
    cases.length !== caseIds.length ||
    cases.some(
      (entry, i) => entry.id !== caseIds[i] || !['passed', 'failed'].includes(entry.status)
    )
  ) {
    throw new Error('Invalid evaluator receipts')
  }
  const passed = cases.filter((entry) => entry.status === 'passed').length
  return {
    cases,
    passed,
    failed: cases.length - passed,
    allPassed: passed === cases.length,
    visibleTotal: VISIBLE.length,
    hiddenTotal: HIDDEN.length
  }
}
