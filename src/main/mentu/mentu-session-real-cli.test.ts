import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { MentuRuntime } from './mentu-runtime'
import { MENTU_RUNTIME_LOCK } from './mentu-runtime-identity'
import { parseMentuRecipeJson } from '../../shared/mentu-recipe-validation'
import { runProcess } from '../../shared/child-process/run-process'
import type { MentuSessionExecutionRequest } from '../../shared/mentu-session-approval'

const command = path.resolve(
  '.mentu',
  'runtime',
  MENTU_RUNTIME_LOCK.revision,
  'bin',
  'mentu-recipes'
)
const records: Record<string, unknown>[] = []
const nodePath = process.execPath
const environment = {
  PATH: `${path.dirname(nodePath)}${path.delimiter}${process.env.PATH ?? ''}`,
  SHELL: '/bin/bash',
  TMPDIR: os.tmpdir(),
  DROGON_CONTRACT_FIXTURE_KEY: 'local-fixture-only',
  OPENSSL_CONF: '/dev/null'
}

async function fixture() {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'drogon-real-session-contract-'))
  )
  await mkdir(path.join(root, '.mentu', 'recipes'), { recursive: true })
  await mkdir(path.join(root, '.mentu', 'prompts'), { recursive: true })
  const calls: Record<string, unknown>[] = []
  const prerequisites: Record<string, unknown>[] = []
  records.push({ case: 'fixture-prerequisites', root, prerequisites })
  const runtime = new MentuRuntime({
    command,
    runProcess: async (spec) => {
      const result = await runProcess({ ...spec, env: environment })
      calls.push({
        program: spec.program,
        args: spec.args,
        code: result.code,
        stdout: result.stdout,
        stderr: result.stderr
      })
      return result
    }
  })
  const request: MentuSessionExecutionRequest = {
    sessionId: 'real-cli-contract-fixture',
    intent: 'run',
    recipe: 'demo',
    workspace: { workspacePath: root, workspaceKind: 'folder', workspaceKey: `folder:${root}` }
  }
  const save = async (recipe: unknown, name = 'demo') => {
    await writeFile(path.join(root, '.mentu', 'recipes', `${name}.json`), JSON.stringify(recipe))
    prerequisites.push({ name, drogonParse: parseMentuRecipeJson(recipe) })
    for (const args of [
      ['check', name],
      ['doctor', name, '--strict']
    ]) {
      const result = await runProcess({
        program: command,
        args,
        cwd: root,
        env: environment,
        timeoutMs: 10_000,
        maxOutputBytes: 1_000_000
      })
      prerequisites.push({ args, code: result.code, stdout: result.stdout, stderr: result.stderr })
      expect(result.code, result.stdout + result.stderr).toBe(0)
    }
    const plan = await runProcess({
      program: command,
      args: ['plan', name, '--workspace', root],
      cwd: root,
      env: environment,
      timeoutMs: 10_000,
      maxOutputBytes: 1_000_000
    })
    prerequisites.push({
      args: ['plan', name],
      code: plan.code,
      stdout: plan.stdout,
      stderr: plan.stderr
    })
    expect(plan.code, plan.stdout + plan.stderr).toBe(0)
  }
  return { root, runtime, request, save, calls }
}

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
const step = (text = 'contract-proof') => ({
  label: 'exercise',
  backend: 'shell',
  timeout: 10,
  prompt: `${quote(nodePath)} -e ${quote(`require('fs').writeFileSync('result.txt',${JSON.stringify(text)});console.log('CONTRACT_COMPLETE')`)}`,
  expected_changes: ['result.txt'],
  completion_keyword: 'CONTRACT_COMPLETE',
  verify: { grep_present: [{ file: 'result.txt', pattern: text, min: 1 }] }
})
const recipe = (text?: string) => ({
  name: 'demo',
  type: 'sequence',
  cloud: { enabled: false },
  steps: [step(text)]
})

describe.skipIf(process.platform !== 'darwin' || process.arch !== 'arm64' || !existsSync(command))(
  'Real pinned Mentu session contracts (no inference)',
  () => {
    it('reviews, admits and executes an actual shell recipe without Pi', async () => {
      const f = await fixture()
      await f.save(recipe())
      const review = await f.runtime.reviewSession(f.request)
      const record = { case: 'shell', root: f.root, review, calls: f.calls } as Record<
        string,
        unknown
      >
      records.push(record)
      expect(review.status, JSON.stringify(review)).toBe('ready')
      if (review.status !== 'ready') {
        return
      }
      const approval = await f.runtime.approveSession(review.review.reviewId)
      record.approval = approval
      expect(approval.status).toBe('approved')
      if (approval.status !== 'approved') {
        return
      }
      const execution = await f.runtime.executeSession(approval.approval.approvalId)
      record.execution = execution
      expect(execution.exitCode, JSON.stringify(execution)).toBe(0)
      expect(execution.status, JSON.stringify(execution)).toBe('warning')
      expect(execution.run?.evidence).toBeDefined()
      expect(await readFile(path.join(f.root, 'result.txt'), 'utf8')).toBe('contract-proof')
    })

    it('blocks native strict-doctor warnings before approval or launch', async () => {
      const f = await fixture()
      await writeFile(
        path.join(f.root, '.mentu', 'recipes', 'demo.json'),
        JSON.stringify({
          ...recipe(),
          steps: [{ ...step(), allowed_tools: ['read'] }]
        })
      )
      const diagnostic = await f.runtime.doctor({ ...f.request, strict: true })
      expect(diagnostic.exitCode).not.toBe(0)
      expect(diagnostic.status).toBe('failed')
      expect(diagnostic.doctor?.findings.some((finding) => finding.severity === 'warning')).toBe(
        true
      )
      const review = await f.runtime.reviewSession(f.request)
      expect(review.status, JSON.stringify(review)).toBe('invalid')
      expect(review.review?.scope.findings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ severity: 'error', code: 'doctor-failed' })
        ])
      )
      if (review.review) {
        expect((await f.runtime.approveSession(review.review.reviewId)).status).toBe('invalid')
      }
      expect(f.calls.some((call) => (call.args as string[])?.[0] === 'run')).toBe(false)
    })

    it('accepts prompt_file from the real .mentu/prompts root', async () => {
      const f = await fixture()
      const inline = step()
      await writeFile(path.join(f.root, '.mentu', 'prompts', 'task.md'), inline.prompt)
      const { prompt: _prompt, ...rest } = inline
      await f.save({ ...recipe(), steps: [{ ...rest, prompt_file: 'task.md' }] })
      const review = await f.runtime.reviewSession(f.request)
      records.push({ case: 'prompt-file', root: f.root, review, calls: f.calls })
      expect(review.status, JSON.stringify(review)).toBe('ready')
    })

    it('assigns a fresh request key for a newly reviewed run after completion', async () => {
      const f = await fixture()
      await f.save(recipe())
      const first = await f.runtime.reviewSession(f.request)
      if (first.status !== 'ready') {
        throw new Error(JSON.stringify(first))
      }
      const approved = await f.runtime.approveSession(first.review.reviewId)
      if (approved.status !== 'approved') {
        throw new Error(JSON.stringify(approved))
      }
      const completed = await f.runtime.executeSession(approved.approval.approvalId)
      const next = await f.runtime.reviewSession(f.request)
      records.push({
        case: 'new-intent-after-completion',
        root: f.root,
        first,
        completed,
        next,
        calls: f.calls
      })
      expect(next.status, JSON.stringify(next)).toBe('ready')
      if (next.status === 'ready') {
        expect(next.review.scope.requestKey).not.toBe(first.review.scope.requestKey)
      }
    })

    it('can freshly review after a content change invalidates an approval', async () => {
      const f = await fixture()
      await f.save(recipe())
      const first = await f.runtime.reviewSession(f.request)
      expect(first.status, JSON.stringify(first)).toBe('ready')
      if (first.status !== 'ready') {
        return
      }
      const approved = await f.runtime.approveSession(first.review.reviewId)
      if (approved.status !== 'approved') {
        throw new Error('Approval failed')
      }
      await f.save(recipe('updated-proof'))
      const invalidated = await f.runtime.executeSession(approved.approval.approvalId)
      const second = await f.runtime.reviewSession(f.request)
      records.push({
        case: 'invalidation-refresh',
        root: f.root,
        first,
        invalidated,
        second,
        calls: f.calls
      })
      expect(invalidated.admission?.kind).toBe('plan-changed')
      expect(second.status, JSON.stringify(second)).toBe('ready')
      if (second.status === 'ready') {
        expect(second.review.bindingDigest).not.toBe(first.review.bindingDigest)
      }
    })

    it('resolves a real named Pi provider without making an inference request', async () => {
      const f = await fixture()
      await f.save({
        ...recipe(),
        providers: {
          fixture: {
            api: 'pi',
            base_url: 'http://127.0.0.1:9/v1',
            api_key_env: 'DROGON_CONTRACT_FIXTURE_KEY',
            model: 'fixture-isolation'
          }
        },
        steps: [
          {
            ...step(),
            backend: 'fixture',
            prompt: 'This is a review-only fixture. Do not execute.',
            allowed_tools: ['read'],
            max_output_tokens: 256
          }
        ]
      })
      const review = await f.runtime.reviewSession(f.request)
      records.push({ case: 'named-pi', root: f.root, review, calls: f.calls })
      expect(review.status, JSON.stringify(review)).toBe('ready')
      expect(
        review.review?.scope.findings.filter((finding) => finding.code === 'adapter-unavailable')
      ).toEqual([])
      expect(review.review?.scope.pi?.path).toBeTruthy()
      expect(review.review?.scope.pi?.runtime?.path).toBeTruthy()
    })

    it('binds actual provider skill bytes despite a caller-supplied profile digest', async () => {
      const f = await fixture()
      await mkdir(path.join(f.root, 'skills', 'reviewer'), { recursive: true })
      const skill = path.join(f.root, 'skills', 'reviewer', 'SKILL.md')
      await writeFile(
        skill,
        '---\nname: reviewer\ndescription: fixture only\n---\nReview the first contract.'
      )
      await f.save({
        ...recipe(),
        providers: {
          fixture: {
            api: 'pi',
            base_url: 'http://127.0.0.1:9/v1',
            api_key_env: 'DROGON_CONTRACT_FIXTURE_KEY',
            model: 'fixture-isolation',
            skills: ['skills/reviewer']
          }
        },
        steps: [
          { ...step(), backend: 'fixture', prompt: 'Never execute this review-only fixture.' }
        ]
      })
      const request = {
        ...f.request,
        profile: { label: 'Claimed profile', digest: 'caller-claim', skills: [] }
      }
      const first = await f.runtime.reviewSession(request)
      if (first.status !== 'ready') {
        throw new Error(JSON.stringify(first))
      }
      expect(first.review.scope.profile?.digest).not.toBe('caller-claim')
      const approved = await f.runtime.approveSession(first.review.reviewId)
      if (approved.status !== 'approved') {
        throw new Error(JSON.stringify(approved))
      }
      await writeFile(
        skill,
        '---\nname: reviewer\ndescription: fixture only\n---\nDifferent contract.'
      )
      const result = await f.runtime.executeSession(approved.approval.approvalId)
      records.push({
        case: 'skill-content-invalidation',
        root: f.root,
        first,
        result,
        calls: f.calls
      })
      expect(result.admission?.kind).toBe('plan-changed')
      expect(f.calls.some((call) => (call.args as string[])?.[0] === 'run')).toBe(false)
    })

    it('includes real compound child steps in the approval surface', async () => {
      const f = await fixture()
      await f.save({ ...recipe(), name: 'child' }, 'child')
      await f.save({
        name: 'demo',
        type: 'compound',
        steps: [],
        recipes: [{ label: 'child', recipe: 'child' }]
      })
      const review = await f.runtime.reviewSession(f.request)
      records.push({ case: 'compound-routes', root: f.root, review, calls: f.calls })
      expect(review.status, JSON.stringify(review)).toBe('ready')
      expect(review.review?.scope.effectiveSteps.map((item) => item.label)).toContain(
        'child.exercise'
      )
    })
  }
)

afterAll(async () => {
  for (const record of records.filter((item) => item.case === 'fixture-prerequisites')) {
    await rm(String(record.root), { recursive: true, force: true })
  }
})
