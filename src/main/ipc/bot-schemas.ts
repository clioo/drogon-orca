import { z } from 'zod'
import type {
  DrogonBotCreateInput,
  DrogonBotResponsibilityCreateInput,
  DrogonBotSession,
  DrogonBotUpdateInput
} from '../../shared/drogon-bot-contract'
import { isTuiAgent } from '../../shared/tui-agent-config'

const Id = z.string().trim().min(1).max(16_384)
const Text = z.string().max(262_144)
const OptionalText = z.string().max(16_384).nullable()
const Timestamp = z.number().finite().nonnegative()
const Harness = z.string().refine(isTuiAgent, 'Unsupported Bot harness')
const CharacterPreset = z.enum([
  'none',
  'arya',
  'tyrion',
  'jon-snow',
  'daenerys',
  'varys',
  'ned-stark',
  'samwell',
  'cersei',
  'jaime',
  'sansa',
  'bran',
  'brienne',
  'the-hound',
  'melisandre',
  'robb',
  'oberyn',
  'hodor'
])

const Session = z
  .object({
    sessionId: Id,
    harness: Harness,
    model: z.null(),
    startedAt: Timestamp,
    rotatedAt: Timestamp.nullable()
  })
  .strict()

const DisplayIdentity = z
  .object({
    displayName: z.string().trim().min(1).max(1024),
    handle: OptionalText,
    title: OptionalText
  })
  .strict()

const HarnessPolicy = z
  .object({
    defaultHarness: Harness,
    explicitModel: z.null()
  })
  .strict()

const BotCreate = z
  .object({
    characterPreset: CharacterPreset,
    displayIdentity: DisplayIdentity,
    harnessPolicy: HarnessPolicy,
    instructions: Text,
    memories: z.array(Text).max(1000),
    responsibilities: z.array(z.never()).max(0).optional(),
    currentSession: z.null().optional()
  })
  .strict()

const BotUpdate = z
  .object({
    characterPreset: CharacterPreset.optional(),
    displayIdentity: DisplayIdentity.optional(),
    harnessPolicy: HarnessPolicy.optional(),
    instructions: Text.optional(),
    memories: z.array(Text).max(1000).optional()
  })
  .strict()

const ResponsibilityCreate = z
  .object({
    name: z.string().trim().min(1).max(1024),
    instructions: Text,
    kind: z.enum(['reactive', 'scheduled']),
    event: OptionalText.optional(),
    enabled: z.boolean().optional(),
    schedule: z
      .object({
        projectId: Id,
        workspaceMode: z.enum(['existing', 'new_per_run']),
        workspaceId: Id.nullable().optional(),
        baseBranch: OptionalText.optional(),
        timezone: z.string().trim().min(1).max(1024),
        rrule: z.string().trim().min(1).max(4096),
        dtstart: Timestamp,
        precheck: z
          .object({ command: Text, timeoutSeconds: z.number().int().positive().max(86_400) })
          .strict()
          .nullable()
          .optional(),
        setupDecision: z.enum(['inherit', 'run', 'skip']).optional(),
        reuseSession: z.boolean().optional()
      })
      .strict()
      .optional()
  })
  .strict()
  .superRefine((value, context) => {
    if (value.kind === 'scheduled' && !value.schedule) {
      context.addIssue({
        code: 'custom',
        path: ['schedule'],
        message: 'Scheduled responsibilities require a schedule'
      })
    }
    if (value.kind === 'reactive' && value.schedule) {
      context.addIssue({
        code: 'custom',
        path: ['schedule'],
        message: 'Reactive responsibilities cannot include a schedule'
      })
    }
    if (value.kind === 'scheduled' && value.event) {
      context.addIssue({
        code: 'custom',
        path: ['event'],
        message: 'Scheduled responsibilities cannot include an event trigger'
      })
    }
  })

export function parseBotCreate(value: unknown): DrogonBotCreateInput {
  return BotCreate.parse(value) as DrogonBotCreateInput
}

export function parseBotUpdate(value: unknown): DrogonBotUpdateInput {
  return BotUpdate.parse(value) as DrogonBotUpdateInput
}

export function parseBotSession(value: unknown): Omit<DrogonBotSession, 'rotatedAt'> {
  return Session.omit({ rotatedAt: true }).parse(value) as Omit<DrogonBotSession, 'rotatedAt'>
}

export function parseResponsibilityCreate(value: unknown): DrogonBotResponsibilityCreateInput {
  return ResponsibilityCreate.parse(value) as DrogonBotResponsibilityCreateInput
}

export function parseBotId(value: unknown): string {
  return Id.parse(value)
}
