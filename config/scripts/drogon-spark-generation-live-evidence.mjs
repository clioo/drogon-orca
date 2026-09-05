import { PRE_FLIGHT_MAX_OUTPUT_TOKENS } from './drogon-spark-generation-preflight-constants.mjs'

// The exact generation-time controls sent to Spark, kept as one durable,
// retained record independent of the request bodies themselves.
export function buildGenerationParameters({
  model,
  maxOutputTokens = PRE_FLIGHT_MAX_OUTPUT_TOKENS,
  contextWindow,
  explicitQwenControl = true
}) {
  return {
    model,
    maxOutputTokens,
    contextWindow,
    stream: true,
    streamOptions: { includeUsage: true },
    chatTemplateKwargs: explicitQwenControl ? { enableThinking: false } : null,
    thinkingCliFlag: 'off'
  }
}

// Reduces a raw /v1/models catalog to the exact-model membership check and the
// single matched entry, without discarding the full raw catalog (the caller
// retains that separately as evidence).
export function summarizeCatalog(catalog, model) {
  const entries = Array.isArray(catalog?.data) ? catalog.data : []
  return {
    modelIds: entries.map((entry) => entry?.id).filter((id) => typeof id === 'string'),
    matched: entries.find((entry) => entry?.id === model) ?? null
  }
}
