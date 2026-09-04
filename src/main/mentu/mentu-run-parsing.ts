import type {
  MentuJsonObject,
  MentuRunEvent,
  MentuRunRecord,
  MentuRunState,
  MentuStepRunRecord,
  MentuStepStateRecord
} from '../../shared/mentu-recipe-contract'

export function isMentuJsonObject(value: unknown): value is MentuJsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringValue(value: MentuJsonObject, key: string, fallback = ''): string {
  return typeof value[key] === 'string' ? value[key] : fallback
}

function numberValue(value: MentuJsonObject, key: string, fallback = 0): number {
  return typeof value[key] === 'number' && Number.isFinite(value[key]) ? value[key] : fallback
}

function booleanValue(value: MentuJsonObject, key: string, fallback = false): boolean {
  return typeof value[key] === 'boolean' ? value[key] : fallback
}

function objectValue(value: MentuJsonObject, key: string): MentuJsonObject | undefined {
  return isMentuJsonObject(value[key]) ? value[key] : undefined
}

function stringArrayValue(value: MentuJsonObject, key: string): string[] | undefined {
  return Array.isArray(value[key]) && value[key].every((item) => typeof item === 'string')
    ? [...(value[key] as string[])]
    : undefined
}

function parseStepRecord(value: unknown): MentuStepRunRecord | null {
  if (!isMentuJsonObject(value) || typeof value.label !== 'string') {
    return null
  }
  return {
    label: value.label,
    backend: stringValue(value, 'backend'),
    ...(typeof value.model === 'string' ? { model: value.model } : {}),
    exit_code: numberValue(value, 'exit_code'),
    ...(typeof value.outcome === 'string' ? { outcome: value.outcome } : {}),
    ...(typeof value.completion_method === 'string'
      ? { completion_method: value.completion_method }
      : {}),
    local_complete: booleanValue(value, 'local_complete'),
    ...(typeof value.cloud_complete === 'boolean' ? { cloud_complete: value.cloud_complete } : {}),
    ...(typeof value.trust_score === 'number' ? { trust_score: value.trust_score } : {}),
    duration_seconds: numberValue(value, 'duration_seconds'),
    attempts: numberValue(value, 'attempts', 1),
    ...(typeof value.input_tokens === 'number' ? { input_tokens: value.input_tokens } : {}),
    ...(typeof value.output_tokens === 'number' ? { output_tokens: value.output_tokens } : {}),
    output_file: stringValue(value, 'output_file'),
    error_file: stringValue(value, 'error_file'),
    ...(objectValue(value, 'git') ? { git: objectValue(value, 'git') } : {}),
    ...(objectValue(value, 'verification')
      ? { verification: objectValue(value, 'verification') }
      : {}),
    ...(objectValue(value, 'drift') ? { drift: objectValue(value, 'drift') } : {}),
    ...(stringArrayValue(value, 'warnings')
      ? { warnings: stringArrayValue(value, 'warnings') }
      : {})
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
  const steps = raw.steps
    .map(parseStepRecord)
    .filter((step): step is MentuStepRunRecord => step !== null)
  return {
    run_id: raw.run_id,
    recipe_name: raw.recipe_name,
    started_at: raw.started_at,
    ...(typeof raw.ended_at === 'string' ? { ended_at: raw.ended_at } : {}),
    outcome: raw.outcome,
    ...(typeof raw.cloud_run_id === 'string' ? { cloud_run_id: raw.cloud_run_id } : {}),
    cloud_mode: raw.cloud_mode,
    steps,
    hooks: raw.hooks,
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
    typeof raw.timestamp !== 'string' ||
    typeof raw.kind !== 'string' ||
    typeof raw.recipe_name !== 'string'
  ) {
    return null
  }
  const data = objectValue(raw, 'data')
  const stringData =
    data &&
    (Object.fromEntries(
      Object.entries(data).filter(([, value]) => typeof value === 'string')
    ) as Record<string, string>)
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
    ...(stringData ? { data: stringData } : {}),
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
  return {
    label: value.label,
    state: value.state,
    attempts: numberValue(value, 'attempts'),
    updated_at: stringValue(value, 'updated_at'),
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
    typeof raw.updated_at !== 'string'
  ) {
    return null
  }
  const steps = isMentuJsonObject(raw.steps)
    ? Object.fromEntries(
        Object.entries(raw.steps)
          .map(([label, value]) => [label, parseStateRecord(value)])
          .filter((entry): entry is [string, MentuStepStateRecord] => entry[1] !== null)
      )
    : {}
  const vars = objectValue(raw, 'vars')
  return {
    run_id: raw.run_id,
    recipe_name: raw.recipe_name,
    recipe_ref: raw.recipe_ref,
    started_at: raw.started_at,
    updated_at: raw.updated_at,
    ...(typeof raw.backend === 'string' ? { backend: raw.backend } : {}),
    ...(typeof raw.model === 'string' ? { model: raw.model } : {}),
    vars: vars
      ? (Object.fromEntries(
          Object.entries(vars).filter(([, value]) => typeof value === 'string')
        ) as Record<string, string>)
      : {},
    steps
  }
}
