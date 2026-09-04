import type { TuiAgent } from './tui-agent'
import type { Automation, AutomationRun } from './automations-types'
import type { MentuRunReadResult } from './mentu-run-contract'
import type { SetupDecision } from './worktree/create-types'
import { isTuiAgent } from './tui-agent-config'

export type DrogonBotCharacterPreset =
  | 'none'
  | 'arya'
  | 'tyrion'
  | 'jon-snow'
  | 'daenerys'
  | 'varys'
  | 'ned-stark'
  | 'samwell'
  | 'cersei'
  | 'jaime'
  | 'sansa'
  | 'bran'
  | 'brienne'
  | 'the-hound'
  | 'melisandre'
  | 'robb'
  | 'oberyn'
  | 'hodor'

export type DrogonBotDisplayIdentity = {
  displayName: string
  handle: string | null
  title: string | null
}

/** A Bot's model policy is deliberately separate from the harness default. */
export type DrogonBotHarnessModelPolicy = {
  defaultHarness: TuiAgent
  explicitModel: string | null
}

export type DrogonBotSession = {
  sessionId: string
  harness: TuiAgent
  model: string | null
  startedAt: number
  rotatedAt: number | null
}

export type DrogonBotResponsibilityKind = 'reactive' | 'scheduled'

export type DrogonBotRecipeLink = {
  /** The recipe reference returned by Mentu discovery/load/run. */
  recipeRef: string
  /** The actual Mentu run id, when this responsibility has run. */
  runId: string | null
  /** The actual evidence path returned by Mentu, when available. */
  evidencePath: string | null
}

export type DrogonBotResponsibilityTrigger =
  | { kind: 'reactive'; event: string | null }
  | { kind: 'scheduled'; automationId: string }

export type DrogonBotResponsibility = {
  id: string
  name: string
  instructions: string
  kind: DrogonBotResponsibilityKind
  trigger: DrogonBotResponsibilityTrigger
  enabled: boolean
  recipe: DrogonBotRecipeLink | null
  createdAt: number
  updatedAt: number
}

export type DrogonBot = {
  id: string
  characterPreset: DrogonBotCharacterPreset
  displayIdentity: DrogonBotDisplayIdentity
  harnessPolicy: DrogonBotHarnessModelPolicy
  instructions: string
  memories: string[]
  responsibilities: DrogonBotResponsibility[]
  currentSession: DrogonBotSession | null
  createdAt: number
  updatedAt: number
}

export type DrogonBotCreateInput = Omit<
  DrogonBot,
  'id' | 'responsibilities' | 'currentSession' | 'createdAt' | 'updatedAt'
> & {
  responsibilities?: DrogonBotResponsibility[]
  currentSession?: DrogonBotSession | null
}

export type DrogonBotUpdateInput = Partial<
  Pick<
    DrogonBot,
    | 'characterPreset'
    | 'displayIdentity'
    | 'harnessPolicy'
    | 'instructions'
    | 'memories'
    | 'responsibilities'
  >
>

export type DrogonBotResponsibilityCreateInput = {
  name: string
  instructions: string
  kind: DrogonBotResponsibilityKind
  event?: string | null
  enabled?: boolean
  recipe?: DrogonBotRecipeLink | null
  schedule?: {
    projectId: string
    workspaceMode: 'existing' | 'new_per_run'
    workspaceId?: string | null
    baseBranch?: string | null
    timezone: string
    rrule: string
    dtstart: number
    precheck?: { command: string; timeoutSeconds: number } | null
    setupDecision?: SetupDecision
    reuseSession?: boolean
  }
}

export type DrogonBotResponsibilityRun = {
  id: string
  botId: string
  responsibilityId: string
  automationId: string | null
  automationRunId: string | null
  startedAt: number
  endedAt: number | null
  recipe: DrogonBotRecipeLink | null
  /** Host observation is evidence; it is not synthesized into automation status. */
  hostObservation: 'live' | 'exited' | 'unverifiable' | null
}

export type DrogonBotHistoryEntry = {
  responsibilityRun: DrogonBotResponsibilityRun
  responsibility: DrogonBotResponsibility | null
  automation: Automation | null
  automationRun: AutomationRun | null
}

export type DrogonBotsSnapshot = {
  bots: DrogonBot[]
  history: DrogonBotHistoryEntry[]
  availableHarnesses: TuiAgent[]
}

export const DEFAULT_DROGON_BOT_HARNESS: TuiAgent = 'codex'

export function normalizeDrogonBotRecipeLink(value: unknown): DrogonBotRecipeLink | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const candidate = value as Record<string, unknown>
  const recipeRef = typeof candidate.recipeRef === 'string' ? candidate.recipeRef.trim() : ''
  if (!recipeRef) {
    return null
  }
  return {
    recipeRef,
    runId: typeof candidate.runId === 'string' && candidate.runId ? candidate.runId : null,
    evidencePath:
      typeof candidate.evidencePath === 'string' && candidate.evidencePath
        ? candidate.evidencePath
        : null
  }
}

/** Projects identifiers from actual Mentu evidence; it never derives a completion status. */
export function linkDrogonBotMentuRun(
  result: MentuRunReadResult,
  evidencePath: string | null = null
): DrogonBotRecipeLink | null {
  if (!('run' in result)) {
    return null
  }
  return {
    recipeRef: result.run.value.recipe_ref ?? result.run.value.recipe_name,
    runId: result.run.value.run_id,
    evidencePath
  }
}

function normalizeResponsibility(value: unknown, now: number): DrogonBotResponsibility | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const candidate = value as Record<string, unknown>
  const id = typeof candidate.id === 'string' ? candidate.id : ''
  const name = typeof candidate.name === 'string' ? candidate.name.trim() : ''
  const kind =
    candidate.kind === 'scheduled' ? 'scheduled' : candidate.kind === 'reactive' ? 'reactive' : null
  if (!id || !name || !kind) {
    return null
  }
  const trigger = candidate.trigger as Record<string, unknown> | undefined
  if (
    trigger?.kind !== kind ||
    (kind === 'scheduled' && typeof trigger.automationId !== 'string')
  ) {
    return null
  }
  return {
    id,
    name,
    instructions: typeof candidate.instructions === 'string' ? candidate.instructions : '',
    kind,
    trigger:
      kind === 'scheduled'
        ? { kind, automationId: trigger?.automationId as string }
        : {
            kind,
            event: typeof trigger?.event === 'string' ? trigger.event : null
          },
    enabled: candidate.enabled !== false,
    recipe: normalizeDrogonBotRecipeLink(candidate.recipe),
    createdAt: typeof candidate.createdAt === 'number' ? candidate.createdAt : now,
    updatedAt: typeof candidate.updatedAt === 'number' ? candidate.updatedAt : now
  }
}

export function normalizeDrogonBot(value: unknown): DrogonBot | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const candidate = value as Record<string, unknown>
  const id = typeof candidate.id === 'string' ? candidate.id : ''
  const identity = candidate.displayIdentity as Record<string, unknown> | undefined
  const policy = candidate.harnessPolicy as Record<string, unknown> | undefined
  const displayName = typeof identity?.displayName === 'string' ? identity.displayName.trim() : ''
  if (!id || !displayName) {
    return null
  }
  const now = Date.now()
  const defaultHarness = isTuiAgent(policy?.defaultHarness)
    ? policy.defaultHarness
    : DEFAULT_DROGON_BOT_HARNESS
  const responsibilities = Array.isArray(candidate.responsibilities)
    ? candidate.responsibilities
        .map((responsibility) => normalizeResponsibility(responsibility, now))
        .filter(
          (responsibility): responsibility is DrogonBotResponsibility => responsibility !== null
        )
    : []
  const sessions = candidate.currentSession as Record<string, unknown> | null | undefined
  const currentSession =
    sessions && typeof sessions.sessionId === 'string' && isTuiAgent(sessions.harness)
      ? {
          sessionId: sessions.sessionId,
          harness: sessions.harness,
          model: typeof sessions.model === 'string' ? sessions.model : null,
          startedAt: typeof sessions.startedAt === 'number' ? sessions.startedAt : now,
          rotatedAt: typeof sessions.rotatedAt === 'number' ? sessions.rotatedAt : null
        }
      : null
  return {
    id,
    characterPreset:
      candidate.characterPreset === 'arya' ||
      candidate.characterPreset === 'tyrion' ||
      candidate.characterPreset === 'jon-snow' ||
      candidate.characterPreset === 'samwell' ||
      candidate.characterPreset === 'daenerys' ||
      candidate.characterPreset === 'varys' ||
      candidate.characterPreset === 'ned-stark' ||
      candidate.characterPreset === 'cersei' ||
      candidate.characterPreset === 'jaime' ||
      candidate.characterPreset === 'sansa' ||
      candidate.characterPreset === 'bran' ||
      candidate.characterPreset === 'brienne' ||
      candidate.characterPreset === 'the-hound' ||
      candidate.characterPreset === 'melisandre' ||
      candidate.characterPreset === 'robb' ||
      candidate.characterPreset === 'oberyn' ||
      candidate.characterPreset === 'hodor'
        ? candidate.characterPreset
        : 'none',
    displayIdentity: {
      displayName,
      handle:
        typeof identity?.handle === 'string'
          ? identity.handle.trim().replace(/^@+/, '') || null
          : null,
      title: typeof identity?.title === 'string' ? identity.title.trim() || null : null
    },
    harnessPolicy: {
      defaultHarness,
      explicitModel:
        typeof policy?.explicitModel === 'string' ? policy.explicitModel.trim() || null : null
    },
    instructions: typeof candidate.instructions === 'string' ? candidate.instructions : '',
    memories: Array.isArray(candidate.memories)
      ? candidate.memories.filter((memory): memory is string => typeof memory === 'string')
      : [],
    responsibilities,
    currentSession,
    createdAt: typeof candidate.createdAt === 'number' ? candidate.createdAt : now,
    updatedAt: typeof candidate.updatedAt === 'number' ? candidate.updatedAt : now
  }
}

export function normalizeDrogonBots(value: unknown): DrogonBot[] {
  return Array.isArray(value)
    ? value.map(normalizeDrogonBot).filter((bot): bot is DrogonBot => bot !== null)
    : []
}
