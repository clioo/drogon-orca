import type { DrogonBotCharacterPreset } from '../../../../shared/drogon-bot-contract'
import { drogonBotCharacterGuidance } from '../../../../shared/drogon-bot-prompt'
import type { TuiAgent } from '../../../../shared/tui-agent'

export const PRESETS = [
  { value: 'none', label: 'No character preset' },
  { value: 'arya', label: 'Arya-inspired' },
  { value: 'tyrion', label: 'Tyrion-inspired' },
  { value: 'jon-snow', label: 'Jon Snow-inspired' },
  { value: 'daenerys', label: 'Daenerys-inspired' },
  { value: 'varys', label: 'Varys-inspired' },
  { value: 'ned-stark', label: 'Ned Stark-inspired' },
  { value: 'samwell', label: 'Samwell-inspired' },
  { value: 'cersei', label: 'Cersei-inspired' },
  { value: 'jaime', label: 'Jaime-inspired' },
  { value: 'sansa', label: 'Sansa-inspired' },
  { value: 'bran', label: 'Bran-inspired' },
  { value: 'brienne', label: 'Brienne-inspired' },
  { value: 'the-hound', label: 'The Hound-inspired' },
  { value: 'melisandre', label: 'Melisandre-inspired' },
  { value: 'robb', label: 'Robb Stark-inspired' },
  { value: 'oberyn', label: 'Oberyn-inspired' },
  { value: 'hodor', label: 'Hodor-inspired' }
] as const

export type BotForm = {
  displayName: string
  handle: string
  title: string
  preset: DrogonBotCharacterPreset
  harness: TuiAgent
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
  preset: 'none',
  harness: 'codex',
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
  const knownGuidance = PRESETS.map((entry) => drogonBotCharacterGuidance(entry.value)).filter(
    Boolean
  )
  const guidance = drogonBotCharacterGuidance(preset) ?? ''
  const shouldApplyGuidance = !form.instructions.trim() || knownGuidance.includes(form.instructions)
  return {
    preset,
    ...(shouldApplyGuidance ? { instructions: guidance } : {})
  }
}
