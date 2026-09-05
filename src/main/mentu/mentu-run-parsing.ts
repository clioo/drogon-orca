import type {
  MentuJsonObject,
  MentuHookRunRecord,
  MentuRunEvent,
  MentuRunRecord,
  MentuRunState,
  MentuStepRunRecord,
  MentuStepStateRecord
} from '../../shared/mentu-recipe-contract'

export function isMentuJsonObject(value: unknown): value is MentuJsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function objectValue(value: MentuJsonObject, key: string): MentuJsonObject | undefined {
  return isMentuJsonObject(value[key]) ? value[key] : undefined
}

function stringArrayValue(value: MentuJsonObject, key: string): string[] | undefined {
  return Array.isArray(value[key]) && value[key].every((item) => typeof item === 'string')
    ? [...(value[key] as string[])]
    : undefined
}

function requiredString(value: MentuJsonObject, key: string): string | null {
  return typeof value[key] === 'string' ? value[key] : null
}

function requiredInteger(value: MentuJsonObject, key: string): number | null {
  return typeof value[key] === 'number' &&
    Number.isFinite(value[key]) &&
    Number.isInteger(value[key])
    ? value[key]
    : null
}

function requiredBoolean(value: MentuJsonObject, key: string): boolean | null {
  return typeof value[key] === 'boolean' ? value[key] : null
}

function reportedToken(
  value: MentuJsonObject,
  key: string,
  usageKnown: boolean
): number | undefined {
  if (
    typeof value[key] !== 'number' ||
    !Number.isInteger(value[key]) ||
    !Number.isFinite(value[key]) ||
    value[key] < 0 ||
    (!usageKnown && value[key] === 0)
  ) {
    return undefined
  }
  return value[key]
}

function optionalInteger(value: MentuJsonObject, ...keys: string[]): number | undefined {
  for (const key of keys) {
    if (typeof value[key] === 'number' && Number.isInteger(value[key]) && value[key] >= 0) {
      return value[key]
    }
  }
  return undefined
}

function parseHookRecord(value: unknown): MentuHookRunRecord | null {
  if (!isMentuJsonObject(value)) {
    return null
  }
  const event = requiredString(value, 'event')
  const command = requiredString(value, 'command')
  const exitCode = requiredInteger(value, 'exit_code')
  const outputFile = requiredString(value, 'output_file')
  const errorFile = requiredString(value, 'error_file')
  return event !== null &&
    command !== null &&
    exitCode !== null &&
    outputFile !== null &&
    errorFile !== null
    ? { event, command, exit_code: exitCode, output_file: outputFile, error_file: errorFile }
    : null
}

function parseStepRecord(value: unknown): MentuStepRunRecord | null {
  if (!isMentuJsonObject(value) || typeof value.label !== 'string') {
    return null
  }
  const backend = requiredString(value, 'backend')
  const exitCode = requiredInteger(value, 'exit_code')
  const localComplete = requiredBoolean(value, 'local_complete')
  const durationSeconds = requiredInteger(value, 'duration_seconds')
  const attempts = requiredInteger(value, 'attempts')
  const outputFile = requiredString(value, 'output_file')
  const errorFile = requiredString(value, 'error_file')
  if (
    backend === null ||
    exitCode === null ||
    localComplete === null ||
    durationSeconds === null ||
    attempts === null ||
    outputFile === null ||
    errorFile === null
  ) {
    return null
  }
  const usageKnown = value.usage_known === true || value.usageKnown === true
  const inputTokens = reportedToken(value, 'input_tokens', usageKnown)
  const outputTokens = reportedToken(value, 'output_tokens', usageKnown)
  let hooks: MentuHookRunRecord[] | undefined
  if (value.hooks !== undefined && value.hooks !== null) {
    if (!Array.isArray(value.hooks)) {
      return null
    }
    const parsedHooks = value.hooks.map(parseHookRecord)
    if (parsedHooks.some((hook) => hook === null)) {
      return null
    }
    hooks = parsedHooks as MentuHookRunRecord[]
  }
  return {
    label: value.label,
    backend,
    ...(typeof value.model === 'string' ? { model: value.model } : {}),
    exit_code: exitCode,
    ...(typeof value.outcome === 'string' ? { outcome: value.outcome } : {}),
    ...(typeof value.completion_method === 'string'
      ? { completion_method: value.completion_method }
      : {}),
    local_complete: localComplete,
    ...(typeof value.cloud_complete === 'boolean' ? { cloud_complete: value.cloud_complete } : {}),
    ...(typeof value.trust_score === 'number' ? { trust_score: value.trust_score } : {}),
    duration_seconds: durationSeconds,
    attempts,
    ...(optionalInteger(value, 'invocation_count', 'invocationCount') !== undefined
      ? { invocation_count: optionalInteger(value, 'invocation_count', 'invocationCount') }
      : {}),
    ...(typeof value.usage_known === 'boolean'
      ? { usage_known: value.usage_known }
      : typeof value.usageKnown === 'boolean'
        ? { usage_known: value.usageKnown }
        : {}),
    ...(inputTokens !== undefined ? { input_tokens: inputTokens } : {}),
    ...(outputTokens !== undefined ? { output_tokens: outputTokens } : {}),
    output_file: outputFile,
    error_file: errorFile,
    ...(objectValue(value, 'git') ? { git: objectValue(value, 'git') } : {}),
    ...(objectValue(value, 'verification')
      ? { verification: objectValue(value, 'verification') }
      : {}),
    ...(objectValue(value, 'drift') ? { drift: objectValue(value, 'drift') } : {}),
    ...(stringArrayValue(value, 'warnings')
      ? { warnings: stringArrayValue(value, 'warnings') }
      : {}),
    ...(hooks ? { hooks } : {})
  }
}

export function parseMentuRunRecord(raw: MentuJsonObject): MentuRunRecord | null {
  if (
    typeof raw.run_id !== 'string' ||
    typeof raw.recipe_name !== 'string' ||
    typeof raw.started_at !== 'string' ||
    typeof raw.outcome !== 'string' ||
    typeof raw.cloud_mode !== 'string' ||
    !Array.isArray(raw.steps) ||
    !Array.isArray(raw.hooks)
  ) {
    return null
  }
  const steps = raw.steps.map(parseStepRecord)
  const hooks = raw.hooks.map(parseHookRecord)
  if (steps.some((step) => step === null) || hooks.some((hook) => hook === null)) {
    return null
  }
  return {
    run_id: raw.run_id,
    recipe_name: raw.recipe_name,
    started_at: raw.started_at,
    ...(typeof raw.ended_at === 'string' ? { ended_at: raw.ended_at } : {}),
    outcome: raw.outcome,
    ...(typeof raw.cloud_run_id === 'string' ? { cloud_run_id: raw.cloud_run_id } : {}),
    cloud_mode: raw.cloud_mode,
    steps: steps as MentuStepRunRecord[],
    hooks: hooks as MentuHookRunRecord[],
    ...(typeof raw.recipe_ref === 'string' ? { recipe_ref: raw.recipe_ref } : {}),
    ...(typeof raw.events_file === 'string' ? { events_file: raw.events_file } : {}),
    ...(typeof raw.state_file === 'string' ? { state_file: raw.state_file } : {}),
    ...(typeof raw.baseline_file === 'string' ? { baseline_file: raw.baseline_file } : {})
  }
}

export function parseMentuRunEvent(raw: MentuJsonObject): MentuRunEvent | null {
  if (
    typeof raw.id !== 'string' ||
    typeof raw.run_id !== 'string' ||
    typeof raw.sequence !== 'number' ||
    !Number.isInteger(raw.sequence) ||
    typeof raw.timestamp !== 'string' ||
    typeof raw.kind !== 'string' ||
    typeof raw.recipe_name !== 'string'
  ) {
    return null
  }
  if (raw.data !== undefined && raw.data !== null && !objectValue(raw, 'data')) {
    return null
  }
  const data = objectValue(raw, 'data')
  const stringData =
    data && Object.values(data).every((value) => typeof value === 'string')
      ? (Object.fromEntries(Object.entries(data)) as Record<string, string>)
      : null
  if (data && stringData === null) {
    return null
  }
  return {
    id: raw.id,
    run_id: raw.run_id,
    sequence: raw.sequence,
    timestamp: raw.timestamp,
    kind: raw.kind,
    recipe_name: raw.recipe_name,
    ...(typeof raw.step_label === 'string' ? { step_label: raw.step_label } : {}),
    ...(typeof raw.backend === 'string' ? { backend: raw.backend } : {}),
    ...(typeof raw.status === 'string' ? { status: raw.status } : {}),
    ...(typeof raw.message === 'string' ? { message: raw.message } : {}),
    ...(stringData !== null ? { data: stringData } : {}),
    raw
  }
}

function parseStateRecord(value: unknown): MentuStepStateRecord | null {
  if (
    !isMentuJsonObject(value) ||
    typeof value.label !== 'string' ||
    typeof value.state !== 'string'
  ) {
    return null
  }
  const attempts = requiredInteger(value, 'attempts')
  const updatedAt = requiredString(value, 'updated_at')
  if (attempts === null || updatedAt === null) {
    return null
  }
  return {
    label: value.label,
    state: value.state,
    attempts,
    updated_at: updatedAt,
    ...(typeof value.last_outcome === 'string' ? { last_outcome: value.last_outcome } : {}),
    ...(typeof value.last_message === 'string' ? { last_message: value.last_message } : {})
  }
}

export function parseMentuRunState(raw: MentuJsonObject): MentuRunState | null {
  if (
    typeof raw.run_id !== 'string' ||
    typeof raw.recipe_name !== 'string' ||
    typeof raw.recipe_ref !== 'string' ||
    typeof raw.started_at !== 'string' ||
    typeof raw.updated_at !== 'string' ||
    !isMentuJsonObject(raw.vars) ||
    !isMentuJsonObject(raw.steps)
  ) {
    return null
  }
  const parsedSteps = Object.entries(raw.steps).map(([label, value]) => [
    label,
    parseStateRecord(value)
  ])
  if (parsedSteps.some(([, step]) => step === null)) {
    return null
  }
  const vars = Object.entries(raw.vars)
  if (vars.some(([, value]) => typeof value !== 'string')) {
    return null
  }
  return {
    run_id: raw.run_id,
    recipe_name: raw.recipe_name,
    recipe_ref: raw.recipe_ref,
    started_at: raw.started_at,
    updated_at: raw.updated_at,
    ...(typeof raw.backend === 'string' ? { backend: raw.backend } : {}),
    ...(typeof raw.model === 'string' ? { model: raw.model } : {}),
    vars: Object.fromEntries(vars) as Record<string, string>,
    steps: Object.fromEntries(parsedSteps) as Record<string, MentuStepStateRecord>
  }
}
