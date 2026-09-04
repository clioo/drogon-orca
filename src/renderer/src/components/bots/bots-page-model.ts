import type { TuiAgent } from '../../../../shared/tui-agent'

export const PRESETS = [
  { value: 'none', label: 'No character preset' },
  { value: 'arya', label: 'Arya-inspired' },
  { value: 'tyrion', label: 'Tyrion-inspired' },
  { value: 'samwell', label: 'Samwell-inspired' },
  { value: 'daenerys', label: 'Daenerys-inspired' }
] as const

export type BotForm = {
  displayName: string
  handle: string
  title: string
  preset: (typeof PRESETS)[number]['value']
  harness: TuiAgent
  explicitModel: string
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
  explicitModel: '',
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
