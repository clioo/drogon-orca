import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { startCountedSparkProxy } from '../drogon-mentu-session/spark-proxy.mjs'
import { createAttemptJournal } from '../drogon-mentu-session/attempt-journal.mjs'
import { comparisonArmPolicy, comparisonSnapshot } from './budget.mjs'

export async function startComparisonProxy({
  upstreamBaseUrl,
  upstreamApiKey,
  model,
  policy,
  ledgerPath
}) {
  if (!ledgerPath) {
    throw new Error('Comparison requires an attempt-owned journal directory.')
  }
  const directory = path.dirname(ledgerPath)
  await mkdir(directory, { recursive: true })
  const admittedArms = new Set()
  const snapshots = {}
  let active = null
  let closed = false
  const closeArm = async () => {
    if (!active) {
      return
    }
    const current = active
    try {
      await current.proxy.close()
      snapshots[current.arm] = current.proxy.snapshot()
    } finally {
      current.exchanges.close()
      active = null
    }
  }
  return {
    async openArm(arm) {
      if (closed || active || admittedArms.has(arm) || !['baseline', 'mentu'].includes(arm)) {
        throw new Error('Comparison arms must run once each, serially, without budget resets.')
      }
      admittedArms.add(arm)
      const exchanges = createAttemptJournal(path.join(directory, `${arm}-exchanges.jsonl`))
      try {
        const proxy = await startCountedSparkProxy({
          upstreamBaseUrl,
          upstreamApiKey,
          model,
          policy: comparisonArmPolicy(policy),
          journalPath: path.join(directory, `${arm}-attempts.jsonl`),
          onFixtureExchange: (exchange) => exchanges.append({ ...exchange, arm })
        })
        active = { arm, proxy, exchanges }
        return { baseUrl: proxy.baseUrl, secret: proxy.clientSecret }
      } catch (error) {
        exchanges.close()
        throw error
      }
    },
    closeArm,
    snapshot() {
      if (active) {
        throw new Error('Close and join the active arm before collecting its receipts.')
      }
      return { ...comparisonSnapshot(snapshots, policy), ledgerPath }
    },
    async close() {
      closed = true
      await closeArm()
    }
  }
}
