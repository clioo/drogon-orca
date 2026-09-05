import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import {
  writeComparisonFixture,
  REFERENCE_MODULES,
  brokenModules,
  visibleTestsSource
} from './generator.mjs'
import { evaluateFixture } from './hidden-evaluator.mjs'
import { DEFECTS } from './defects.mjs'
import { COMPARISON_BRIEF } from './brief.mjs'
import { VISIBLE } from './visible-cases.mjs'
import { HIDDEN } from './hidden-cases.mjs'

const digest = (value) => createHash('sha256').update(value).digest('hex')

export async function validateReferenceAndSeeds() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'drogon-review-preregister-'))
  try {
    const evaluate = async (name, options) => {
      const fixture = await writeComparisonFixture(path.join(directory, name), options)
      return evaluateFixture(fixture.root)
    }
    const reference = await evaluate('reference', { variant: 'reference' })
    if (!reference.allPassed) {
      throw new Error('Reference solution failed frozen cases')
    }
    const broken = await evaluate('broken')
    const seeds = []
    for (const { id } of DEFECTS) {
      const result = await evaluate(id, { defectIds: [id] })
      if (!result.failed) {
        throw new Error(`Undetected seed ${id}`)
      }
      seeds.push({
        id,
        failures: result.cases.filter((item) => item.status === 'failed').map(({ id }) => id)
      })
    }
    return {
      reference,
      broken,
      seeds,
      hashes: {
        reference: digest(JSON.stringify(REFERENCE_MODULES)),
        broken: digest(JSON.stringify(brokenModules())),
        visible: digest(visibleTestsSource()),
        brief: digest(COMPARISON_BRIEF),
        cases: digest(
          [...VISIBLE, ...HIDDEN]
            .map(([id, check]) => `${String(id)}\n${check.toString()}`)
            .join('\n')
        )
      }
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
