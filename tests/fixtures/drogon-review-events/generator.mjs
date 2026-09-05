import { readFileSync, readdirSync } from 'node:fs'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFECTS } from './defects.mjs'
import { COMPARISON_BRIEF } from './brief.mjs'
import { VISIBLE } from './visible-cases.mjs'
import { HIDDEN } from './hidden-cases.mjs'
import { scenario } from './case-support.mjs'

const referenceRoot = fileURLToPath(new URL('./reference/', import.meta.url))
export const REFERENCE_MODULES = Object.freeze(
  Object.fromEntries(
    readdirSync(referenceRoot)
      .filter((name) => name.endsWith('.mjs'))
      .sort()
      .map((name) => [name, readFileSync(path.join(referenceRoot, name), 'utf8')])
  )
)
export const FIXTURE_VERSION = 'drogon-review-events-v2'
export const VISIBLE_CASES = Object.freeze(VISIBLE.map(([id]) => id))
export const HIDDEN_CASES = Object.freeze(HIDDEN.map(([id]) => id))

export function brokenModules(defectIds = DEFECTS.map(({ id }) => id)) {
  const modules = { ...REFERENCE_MODULES }
  for (const id of defectIds) {
    const defect = DEFECTS.find((item) => item.id === id)
    if (!defect || modules[defect.module].split(defect.from).length !== 2) {
      throw new Error(`Invalid mutation ${id}`)
    }
    modules[defect.module] = modules[defect.module].replace(defect.from, defect.to)
  }
  return modules
}

export function visibleTestsSource() {
  const cases = VISIBLE.map(([id, check]) => `[${JSON.stringify(id)}, ${check.toString()}]`).join(
    ',\n'
  )
  return `import assert from 'node:assert/strict'
import { createProcessor } from '../src/index.mjs'
${scenario.toString()}
let failures = 0
for (const [id, check] of [${cases}]) {
  try { await check(scenario(createProcessor), assert); console.log('PASS', id) }
  catch (error) { failures++; console.error('FAIL', id, error.message) }
}
if (failures) process.exitCode = 1
`
}

export function fixtureManifest(variant) {
  return {
    fixtureVersion: FIXTURE_VERSION,
    variant,
    moduleCount: Object.keys(REFERENCE_MODULES).length,
    defectIds: DEFECTS.map(({ id }) => id),
    visibleCaseIds: VISIBLE_CASES,
    hiddenCaseIds: HIDDEN_CASES
  }
}

export async function writeComparisonFixture(root, { variant = 'broken', defectIds } = {}) {
  if (!['broken', 'reference'].includes(variant)) {
    throw new Error('Unknown fixture variant')
  }
  const modules = variant === 'reference' ? REFERENCE_MODULES : brokenModules(defectIds)
  await mkdir(path.join(root, 'src'), { recursive: true })
  await mkdir(path.join(root, 'tests'), { recursive: true })
  for (const [name, source] of Object.entries(modules)) {
    await writeFile(path.join(root, 'src', name), source)
  }
  await writeFile(path.join(root, 'tests', 'visible-tests.mjs'), visibleTestsSource())
  await writeFile(
    path.join(root, 'package.json'),
    `${JSON.stringify(
      { type: 'module', private: true, scripts: { test: 'node tests/visible-tests.mjs' } },
      null,
      2
    )}\n`
  )
  await writeFile(path.join(root, 'TASK.md'), COMPARISON_BRIEF)
  const manifest = fixtureManifest(variant)
  // Seed descriptions and reserved case names stay outside solver workspaces.
  return { root, variant, manifest, modules }
}

export async function readFixtureManifest(root) {
  return JSON.parse(await readFile(path.join(root, 'fixture-manifest.json'), 'utf8'))
}
