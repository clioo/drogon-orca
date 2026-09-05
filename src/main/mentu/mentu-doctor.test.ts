import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ProcessSpec } from '../../shared/child-process/run-process'
import { MentuRuntime } from './mentu-runtime'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

async function exercise(stdout: string, code: number, strict: boolean) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-doctor-'))
  roots.push(root)
  await mkdir(path.join(root, '.mentu', 'recipes'), { recursive: true })
  await writeFile(path.join(root, '.mentu', 'recipes', 'demo.json'), '{"name":"demo"}')
  const calls: ProcessSpec[] = []
  const runtime = new MentuRuntime({
    runProcess: async (spec) => {
      calls.push(spec)
      return { code, stdout, stderr: '', signal: null, timedOut: false }
    }
  })
  const result = await runtime.doctor({
    recipe: 'demo',
    workspace: { workspacePath: root },
    strict
  })
  return { result, calls }
}

const warning = JSON.stringify({
  recipe_name: 'demo',
  score: 90,
  findings: [{ severity: 'warning', code: 'boundary-missing', message: 'Missing boundary.' }]
})

describe('Mentu strict doctor gate', () => {
  it('does not downgrade a nonzero strict result to an approvable warning', async () => {
    const { result, calls } = await exercise(warning, 1, true)
    expect(result).toMatchObject({ status: 'failed', exitCode: 1 })
    expect(result.doctor?.findings).toHaveLength(1)
    expect(calls[0]?.args).toContain('--strict')
    expect(calls[0]?.timeoutMs).toBeLessThanOrEqual(30_000)
  })

  it('blocks strict warnings even if the CLI incorrectly exits zero', async () => {
    expect((await exercise(warning, 0, true)).result.status).toBe('failed')
  })

  it('retains informational warnings for a non-strict diagnostic', async () => {
    expect((await exercise(warning, 0, false)).result.status).toBe('warning')
  })

  it('preserves a nonzero process failure with an otherwise passing report', async () => {
    expect((await exercise('{"recipe_name":"demo","findings":[]}', 1, true)).result.status).toBe(
      'failed'
    )
  })

  it.each([
    'not json',
    '{"recipe_name":"demo","findings":[null]}',
    '{"recipe_name":"demo","findings":[{"severity":"warning"}]}',
    '{"recipe_name":"demo","findings":[{"severity":"new-blocker","message":"Unknown"}]}'
  ])('fails closed for an unreviewable strict report: %s', async (stdout) => {
    expect((await exercise(stdout, 0, true)).result.status).toBe('invalid')
  })
})
