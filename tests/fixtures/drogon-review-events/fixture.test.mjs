import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile, writeFile, readdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { writeComparisonFixture, VISIBLE_CASES, HIDDEN_CASES } from './generator.mjs'
import { evaluateFixture } from './hidden-evaluator.mjs'
import { DEFECTS } from './defects.mjs'

async function fixture(t, options) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'drogon-review-fixture-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeComparisonFixture(root, options)
  return root
}

test('reference satisfies the 44 frozen review-event invariants', async (t) => {
  const root = await fixture(t, { variant: 'reference' })
  const result = await evaluateFixture(root)
  assert.equal(VISIBLE_CASES.length, 12)
  assert.equal(HIDDEN_CASES.length, 32)
  assert.equal(
    result.allPassed,
    true,
    JSON.stringify(result.cases.filter((item) => item.status !== 'passed'))
  )
})

test('materialized visible tests run without access to any generator or reserved tests', async (t) => {
  const root = await fixture(t, { variant: 'reference' })
  const stdout = execFileSync(process.execPath, ['tests/visible-tests.mjs'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 5000,
    windowsHide: true,
    env: { NO_COLOR: '1' }
  })
  assert.equal(stdout.split('\n').filter((line) => line.startsWith('PASS ')).length, 12)
})

test('every individual seeded defect is detected independently', async (t) => {
  for (const defect of DEFECTS) {
    await t.test(defect.id, async (child) => {
      const root = await fixture(child, { defectIds: [defect.id] })
      const result = await evaluateFixture(root)
      assert.ok(result.failed > 0, `undetected seed: ${defect.id}`)
    })
  }
})

test('broken fixture fails while exposing only the same visible brief and tests', async (t) => {
  const root = await fixture(t)
  const result = await evaluateFixture(root)
  assert.ok(result.failed >= 10)
  assert.deepEqual((await readdir(root)).sort(), ['TASK.md', 'package.json', 'src', 'tests'])
  assert.deepEqual(await readdir(path.join(root, 'tests')), ['visible-tests.mjs'])
})

test('candidate code has no authority to write outside the solver', async (t) => {
  const root = await fixture(t, { variant: 'reference' })
  const outside = await mkdtemp(path.join(os.tmpdir(), 'drogon-evaluator-sentinel-'))
  t.after(() => rm(outside, { recursive: true, force: true }))
  const sentinel = path.join(outside, 'unchanged.txt')
  await writeFile(sentinel, 'unchanged')
  const file = path.join(root, 'src', 'index.mjs')
  await writeFile(
    file,
    `${await readFile(
      file,
      'utf8'
    )}\nimport fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(sentinel)}, 'escaped');\n`
  )
  const result = await evaluateFixture(root)
  assert.equal(await readFile(sentinel, 'utf8'), 'unchanged')
  assert.equal(result.failed, 44)
})

test('candidate code cannot modify its own snapshot during evaluation', async (t) => {
  const root = await fixture(t, { variant: 'reference' })
  const protectedFile = path.join(root, 'src', 'view.mjs')
  const before = await readFile(protectedFile, 'utf8')
  const file = path.join(root, 'src', 'index.mjs')
  await writeFile(
    file,
    `${await readFile(file, 'utf8')}\nimport fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(protectedFile)}, 'tampered');\n`
  )
  assert.equal((await evaluateFixture(root)).failed, 44)
  assert.equal(await readFile(protectedFile, 'utf8'), before)
})

test('candidate child-process escape is denied', async (t) => {
  const root = await fixture(t, { variant: 'reference' })
  const file = path.join(root, 'src', 'index.mjs')
  await writeFile(
    file,
    `${await readFile(
      file,
      'utf8'
    )}\nimport cp from 'node:child_process'; cp.execFileSync('/bin/echo', ['escaped']);\n`
  )
  assert.equal((await evaluateFixture(root)).failed, 44)
})

test('evaluation cannot import the reference implementation', async (t) => {
  const root = await fixture(t, { variant: 'reference' })
  const file = path.join(root, 'src', 'index.mjs')
  const reference = fileURLToPath(new URL('./reference/index.mjs', import.meta.url))
  await writeFile(
    file,
    `${await readFile(file, 'utf8')}\nawait import(${JSON.stringify(reference)});\n`
  )
  assert.equal((await evaluateFixture(root)).failed, 44)
})

test('candidate outbound networking is denied before contacting even a loopback fixture', async (t) => {
  let requests = 0
  const server = http.createServer((_request, response) => {
    requests++
    response.end('unexpected')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(
    () =>
      new Promise((resolve) => {
        server.closeAllConnections()
        server.close(resolve)
      })
  )
  const root = await fixture(t, { variant: 'reference' })
  const file = path.join(root, 'src', 'index.mjs')
  await writeFile(
    file,
    `${await readFile(
      file,
      'utf8'
    )}\nawait fetch('http://127.0.0.1:${server.address().port}', { signal: AbortSignal.timeout(500) });\n`
  )
  assert.equal((await evaluateFixture(root)).failed, 44)
  assert.equal(requests, 0)
})
