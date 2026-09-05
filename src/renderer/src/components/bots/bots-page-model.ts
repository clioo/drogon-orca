import type { DrogonBotCharacterPreset } from '../../../../shared/drogon-bot-contract'
import { DROGON_BOT_CHARACTERS } from '../../../../shared/drogon-bot-characters'
import type { TuiAgent } from '../../../../shared/tui-agent'

export const PRESETS = DROGON_BOT_CHARACTERS

export type BotForm = {
  displayName: string
  handle: string
  title: string
  preset: DrogonBotCharacterPreset
  harness: TuiAgent
  model: string
  instructions: string
  memories: string
}

export type ResponsibilityForm = {
  name: string
  instructions: string
  kind: 'reactive' | 'scheduled'
  event: string
  projectId: string
  rrule: string
  dtstart: string
}

export const EMPTY_BOT_FORM: BotForm = {
  displayName: '',
  handle: '',
  title: '',
  preset: 'arya',
  harness: 'codex',
  model: '',
  instructions: '',
  memories: ''
}

export const EMPTY_RESPONSIBILITY_FORM: ResponsibilityForm = {
  name: '',
  instructions: '',
  kind: 'reactive',
  event: '',
  projectId: '',
  rrule: 'FREQ=DAILY;BYHOUR=9;BYMINUTE=0',
  dtstart: ''
}

export function applyBotCharacterPreset(
  form: BotForm,
  preset: DrogonBotCharacterPreset
): Partial<BotForm> {
  // Character style is composed at launch, never written over the user's purpose.
  return { preset, instructions: form.instructions }
}
