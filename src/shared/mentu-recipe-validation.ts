import type {
  MentuJsonObject,
  MentuJsonValue,
  MentuRecipeDefinition,
  MentuRecipeNode,
  MentuRecipeParseResult,
  MentuRecipeStep,
  MentuRecipeType,
  MentuRecipeUnknownFields,
  MentuRecipeValidationIssue
} from './mentu-recipe-contract'
import { validateMentuRecipeDependencies } from './mentu-recipe-dependencies'
import {
  MENTU_RECIPE_NODE_FIELDS,
  MENTU_RECIPE_ROOT_FIELDS,
  MENTU_RECIPE_STEP_FIELDS
} from './mentu-recipe-fields'
import { parseMentuVerifyRequirements } from './mentu-recipe-verify-validation'

const LABEL = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const TYPES = new Set<MentuRecipeType>(['sequence', 'formula', 'compound', 'pipeline', 'parallel'])
function object(value: unknown): value is MentuJsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function string(value: unknown): value is string {
  return typeof value === 'string'
}

function clone<T extends MentuJsonValue>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function unknown(value: MentuJsonObject, known: Set<string>): MentuJsonObject {
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !known.has(key))
      .map(([key, item]) => [key, clone(item)])
  )
}

function strings(
  value: unknown,
  path: string,
  issues: MentuRecipeValidationIssue[]
): string[] | undefined {
  if (value === undefined) {
    return undefined
  }
  if (!Array.isArray(value) || value.some((item) => !string(item))) {
    issues.push({ path, message: 'must be an array of strings' })
    return undefined
  }
  return [...value]
}

function stringMap(
  value: unknown,
  path: string,
  issues: MentuRecipeValidationIssue[]
): Record<string, string> | undefined {
  if (value === undefined) {
    return undefined
  }
  if (!object(value)) {
    issues.push({ path, message: 'must be an object of strings' })
    return undefined
  }
  const result: Record<string, string> = {}
  for (const [key, item] of Object.entries(value)) {
    if (!string(item)) {
      issues.push({ path: `${path}.${key}`, message: 'must be a string' })
    } else {
      result[key] = item
    }
  }
  return result
}

function number(
  value: unknown,
  path: string,
  issues: MentuRecipeValidationIssue[]
): number | undefined {
  if (value === undefined) {
    return undefined
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    issues.push({ path, message: 'must be an integer' })
    return undefined
  }
  return value
}

function step(
  value: unknown,
  index: number,
  issues: MentuRecipeValidationIssue[]
): MentuRecipeStep | null {
  const path = `steps[${index}]`
  if (!object(value)) {
    issues.push({ path, message: 'must be an object' })
    return null
  }
  if (!string(value.label) || !LABEL.test(value.label)) {
    issues.push({ path: `${path}.label`, message: 'must match the safe recipe label format' })
  }
  if (value.prompt === undefined && value.prompt_file === undefined) {
    issues.push({ path, message: 'requires prompt or prompt_file' })
  }
  if (value.prompt !== undefined && !string(value.prompt)) {
    issues.push({ path: `${path}.prompt`, message: 'must be a string' })
  }
  if (value.prompt_file !== undefined && !string(value.prompt_file)) {
    issues.push({ path: `${path}.prompt_file`, message: 'must be a string' })
  }
  if (value.thinking !== undefined && !string(value.thinking)) {
    issues.push({ path: `${path}.thinking`, message: 'must be a string' })
  }
  const env = stringMap(value.env, `${path}.env`, issues)
  const timeout = number(value.timeout, `${path}.timeout`, issues)
  const dependsOn = strings(value.depends_on, `${path}.depends_on`, issues)
  const maxRetries = number(value.max_retries, `${path}.max_retries`, issues)
  const retryBackoff = number(value.retry_backoff_ms, `${path}.retry_backoff_ms`, issues)
  const maxOutputBytes = number(value.max_output_bytes, `${path}.max_output_bytes`, issues)
  const maxOutputTokens = number(value.max_output_tokens, `${path}.max_output_tokens`, issues)
  const allowedTools = strings(value.allowed_tools, `${path}.allowed_tools`, issues)
  const disallowedTools = strings(value.disallowed_tools, `${path}.disallowed_tools`, issues)
  const expectedChanges = strings(value.expected_changes, `${path}.expected_changes`, issues)
  const verification = parseMentuVerifyRequirements(value.verify, `${path}.verify`, issues)
  return {
    label: string(value.label) ? value.label : '',
    ...(string(value.backend) ? { backend: value.backend } : {}),
    ...(string(value.model) ? { model: value.model } : {}),
    ...(string(value.prompt) ? { prompt: value.prompt } : {}),
    ...(string(value.prompt_file) ? { prompt_file: value.prompt_file } : {}),
    ...(string(value.dir) ? { dir: value.dir } : {}),
    ...(env ? { env } : {}),
    ...(timeout !== undefined ? { timeout } : {}),
    ...(string(value.completion_keyword) ? { completion_keyword: value.completion_keyword } : {}),
    ...(dependsOn ? { depends_on: dependsOn } : {}),
    ...(maxRetries !== undefined ? { max_retries: maxRetries } : {}),
    ...(retryBackoff !== undefined ? { retry_backoff_ms: retryBackoff } : {}),
    ...(maxOutputBytes !== undefined ? { max_output_bytes: maxOutputBytes } : {}),
    ...(string(value.reasoning) ? { reasoning: value.reasoning } : {}),
    ...(string(value.thinking) ? { thinking: value.thinking } : {}),
    ...(maxOutputTokens !== undefined ? { max_output_tokens: maxOutputTokens } : {}),
    ...(allowedTools ? { allowed_tools: allowedTools } : {}),
    ...(disallowedTools ? { disallowed_tools: disallowedTools } : {}),
    ...(expectedChanges ? { expected_changes: expectedChanges } : {}),
    ...(verification ? { verify: verification } : {})
  }
}

function node(
  value: unknown,
  index: number,
  issues: MentuRecipeValidationIssue[]
): MentuRecipeNode | null {
  const path = `recipes[${index}]`
  if (!object(value)) {
    issues.push({ path, message: 'must be an object' })
    return null
  }
  if (!string(value.recipe) || value.recipe.length === 0) {
    issues.push({ path: `${path}.recipe`, message: 'must be a non-empty string' })
  }
  if (value.label !== undefined && !string(value.label)) {
    issues.push({ path: `${path}.label`, message: 'must be a string' })
  }
  const dependsOn = strings(value.depends_on, `${path}.depends_on`, issues)
  const vars = stringMap(value.vars, `${path}.vars`, issues)
  return {
    ...(string(value.label) ? { label: value.label } : {}),
    recipe: string(value.recipe) ? value.recipe : '',
    ...(dependsOn ? { depends_on: dependsOn } : {}),
    ...(vars ? { vars } : {})
  }
}

export class MentuRecipeValidationError extends Error {
  constructor(readonly issues: MentuRecipeValidationIssue[]) {
    super(issues[0] ? `${issues[0].path}: ${issues[0].message}` : 'Invalid Mentu recipe')
    this.name = 'MentuRecipeValidationError'
  }
}

export function parseMentuRecipeJson(input: unknown): MentuRecipeParseResult {
  if (!object(input)) {
    return { ok: false, issues: [{ path: '$', message: 'recipe must be a JSON object' }] }
  }
  const issues: MentuRecipeValidationIssue[] = []
  const type = input.type === undefined ? 'sequence' : input.type
  if (!string(type) || !TYPES.has(type as MentuRecipeType)) {
    issues.push({ path: 'type', message: 'must be a supported Mentu recipe type' })
  }
  if (!string(input.name) || input.name.trim().length === 0) {
    issues.push({ path: 'name', message: 'must be a non-empty string' })
  }
  const steps = Array.isArray(input.steps)
    ? input.steps
        .map((item, index) => step(item, index, issues))
        .filter((item): item is MentuRecipeStep => item !== null)
    : undefined
  const nodes = Array.isArray(input.recipes)
    ? input.recipes
        .map((item, index) => node(item, index, issues))
        .filter((item): item is MentuRecipeNode => item !== null)
    : undefined
  if (!Array.isArray(input.steps)) {
    issues.push({ path: 'steps', message: 'must be an array' })
  }
  if (input.recipes !== undefined && !Array.isArray(input.recipes)) {
    issues.push({ path: 'recipes', message: 'must be an array' })
  }
  const effectiveType = type as MentuRecipeType
  if (
    (effectiveType === 'sequence' || effectiveType === 'formula') &&
    (!steps || steps.length === 0)
  ) {
    issues.push({ path: 'steps', message: 'recipe requires at least one step' })
  }
  if (
    effectiveType !== 'sequence' &&
    effectiveType !== 'formula' &&
    (!nodes || nodes.length === 0)
  ) {
    issues.push({ path: 'recipes', message: 'recipe requires at least one recipe node' })
  }
  if (steps) {
    const labels = steps.map((item) => item.label)
    if (new Set(labels).size !== labels.length) {
      issues.push({ path: 'steps', message: 'step labels must be unique' })
    }
    validateMentuRecipeDependencies(
      labels,
      steps.map((item) => item.depends_on),
      'steps',
      issues
    )
  }
  if (nodes) {
    const labels = nodes.map((item) => item.label ?? item.recipe)
    if (new Set(labels).size !== labels.length) {
      issues.push({ path: 'recipes', message: 'recipe node labels must be unique' })
    }
    validateMentuRecipeDependencies(
      labels,
      nodes.map((item) => item.depends_on),
      'recipes',
      issues
    )
  }
  const env = stringMap(input.env, 'env', issues)
  const maxParallel = number(input.max_parallel, 'max_parallel', issues)
  if (issues.length) {
    return { ok: false, issues, raw: clone(input) }
  }
  const recipe: MentuRecipeDefinition = {
    type: effectiveType,
    name: input.name as string,
    ...(string(input.description) ? { description: input.description } : {}),
    ...(string(input.backend) ? { backend: input.backend } : {}),
    ...(string(input.model) ? { model: input.model } : {}),
    ...(env ? { env } : {}),
    ...(object(input.providers) ? { providers: clone(input.providers) } : {}),
    ...(object(input.cloud) ? { cloud: clone(input.cloud) } : {}),
    ...(object(input.hooks) ? { hooks: clone(input.hooks) } : {}),
    ...(maxParallel !== undefined ? { max_parallel: maxParallel } : {}),
    ...(steps ? { steps } : {}),
    ...(nodes ? { recipes: nodes } : {})
  }
  const raw = clone(input)
  const unknownFields: MentuRecipeUnknownFields = {
    root: unknown(raw, MENTU_RECIPE_ROOT_FIELDS),
    steps: Object.fromEntries(
      (Array.isArray(raw.steps) ? raw.steps : []).map((item, index) => [
        String(index),
        object(item) ? unknown(item, MENTU_RECIPE_STEP_FIELDS) : {}
      ])
    ),
    recipes: Object.fromEntries(
      (Array.isArray(raw.recipes) ? raw.recipes : []).map((item, index) => [
        String(index),
        object(item) ? unknown(item, MENTU_RECIPE_NODE_FIELDS) : {}
      ])
    )
  }
  return { ok: true, recipe, raw, unknownFields }
}

export function validateMentuRecipe(input: unknown): MentuRecipeParseResult {
  return parseMentuRecipeJson(input)
}

export function requireMentuRecipe(input: unknown): MentuRecipeDefinition {
  const result = parseMentuRecipeJson(input)
  if (!result.ok) {
    throw new MentuRecipeValidationError(result.issues)
  }
  return result.recipe
}

export function cloneMentuRecipeJson<T extends MentuJsonValue>(value: T): T {
  return clone(value)
}
