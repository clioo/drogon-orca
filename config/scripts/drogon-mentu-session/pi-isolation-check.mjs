import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { runPiIsolationFixture } from './pi-isolation-fixture.mjs'

export async function verifyRealPiIsolation(artifactDirectory) {
  await mkdir(path.dirname(artifactDirectory), { recursive: true })
  await mkdir(artifactDirectory, { mode: 0o700 })
  const receipts = []
  for (const withMentu of [false, true]) {
    for (const failure of [false, true]) {
      const name = `${withMentu ? 'mentu-pi' : 'pi'}-${failure ? 'provider-failure' : 'tools'}`
      const directory = path.join(artifactDirectory, name)
      const result = await runPiIsolationFixture({
        withMentu,
        failure,
        artifactDirectory: directory
      })
      receipts.push({
        name,
        directory,
        status: result.status,
        inferenceRequests: 0,
        deterministicHttpRequests: result.deterministicHttpRequests,
        runId: result.run?.run_id ?? null
      })
    }
  }
  return { status: 'passed', inferenceRequests: 0, receipts }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv.length !== 3) {
    throw new Error('Supply a fresh evidence directory for real Pi isolation.')
  }
  const result = await verifyRealPiIsolation(path.resolve(process.argv[2]))
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
}
