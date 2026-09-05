import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { VISIBLE } from './visible-cases.mjs'
import { HIDDEN } from './hidden-cases.mjs'
import { scenario } from './case-support.mjs'

const cases = []
let createProcessor
let loadingError
try {
  ;({ createProcessor } = await import(
    pathToFileURL(path.join(process.argv[2], 'src', 'index.mjs')).href
  ))
} catch (error) {
  loadingError = error.message
}
for (const [id, check] of [...VISIBLE, ...HIDDEN]) {
  try {
    if (loadingError) {
      throw new Error(loadingError)
    }
    await check(scenario(createProcessor), assert)
    cases.push({ id, status: 'passed' })
  } catch (error) {
    cases.push({ id, status: 'failed', error: String(error.message).slice(0, 1000) })
  }
}
process.stdout.write(`${JSON.stringify({ cases })}\n`)
