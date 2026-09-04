import type { DrogonBotCharacterPreset } from './drogon-bot-contract'

export const DROGON_BOT_CHARACTERS = [
  { value: 'arya', label: 'Arya Stark' },
  { value: 'tyrion', label: 'Tyrion Lannister' },
  { value: 'jon-snow', label: 'Jon Snow' },
  { value: 'daenerys', label: 'Daenerys Targaryen' },
  { value: 'varys', label: 'Varys' },
  { value: 'ned-stark', label: 'Ned Stark' },
  { value: 'samwell', label: 'Samwell Tarly' },
  { value: 'cersei', label: 'Cersei Lannister' },
  { value: 'jaime', label: 'Jaime Lannister' },
  { value: 'sansa', label: 'Sansa Stark' },
  { value: 'bran', label: 'Bran Stark' },
  { value: 'brienne', label: 'Brienne of Tarth' },
  { value: 'the-hound', label: 'The Hound' },
  { value: 'melisandre', label: 'Melisandre' },
  { value: 'robb', label: 'Robb Stark' },
  { value: 'oberyn', label: 'Oberyn Martell' },
  { value: 'hodor', label: 'Hodor' }
] as const satisfies readonly { value: DrogonBotCharacterPreset; label: string }[]

export function drogonBotDisplayName(name: string, preset: DrogonBotCharacterPreset): string {
  return name.trim() || DROGON_BOT_CHARACTERS.find((entry) => entry.value === preset)?.label || ''
}
