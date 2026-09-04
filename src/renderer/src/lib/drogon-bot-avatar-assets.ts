import type { DrogonBotCharacterPreset } from '../../../shared/drogon-bot-contract'
import aryaAvatarUrl from '../assets/bots/arya.png?url'
import daenerysAvatarUrl from '../assets/bots/daenerys.png?url'
import jonSnowAvatarUrl from '../assets/bots/jon-snow.png?url'
import nedStarkAvatarUrl from '../assets/bots/ned-stark.png?url'
import samwellAvatarUrl from '../assets/bots/samwell.png?url'
import tyrionAvatarUrl from '../assets/bots/tyrion.png?url'
import varysAvatarUrl from '../assets/bots/varys.png?url'

export const DROGON_BOT_AVATAR_ASSETS: Partial<Record<DrogonBotCharacterPreset, string>> = {
  arya: aryaAvatarUrl,
  tyrion: tyrionAvatarUrl,
  'jon-snow': jonSnowAvatarUrl,
  daenerys: daenerysAvatarUrl,
  varys: varysAvatarUrl,
  'ned-stark': nedStarkAvatarUrl,
  samwell: samwellAvatarUrl
}

export function getDrogonBotAvatarSrc(preset: DrogonBotCharacterPreset): string | null {
  return DROGON_BOT_AVATAR_ASSETS[preset] ?? null
}
