import type { DrogonBotCharacterPreset } from '../../../shared/drogon-bot-contract'
import aryaAvatarUrl from '../assets/bots/arya.png?url'
import branAvatarUrl from '../assets/bots/bran.png?url'
import brienneAvatarUrl from '../assets/bots/brienne.png?url'
import cerseiAvatarUrl from '../assets/bots/cersei.png?url'
import daenerysAvatarUrl from '../assets/bots/daenerys.png?url'
import hodorAvatarUrl from '../assets/bots/hodor.png?url'
import jaimeAvatarUrl from '../assets/bots/jaime.png?url'
import jonSnowAvatarUrl from '../assets/bots/jon-snow.png?url'
import melisandreAvatarUrl from '../assets/bots/melisandre.png?url'
import nedStarkAvatarUrl from '../assets/bots/ned-stark.png?url'
import oberynAvatarUrl from '../assets/bots/oberyn.png?url'
import robbAvatarUrl from '../assets/bots/robb.png?url'
import samwellAvatarUrl from '../assets/bots/samwell.png?url'
import sansaAvatarUrl from '../assets/bots/sansa.png?url'
import theHoundAvatarUrl from '../assets/bots/the-hound.png?url'
import tyrionAvatarUrl from '../assets/bots/tyrion.png?url'
import varysAvatarUrl from '../assets/bots/varys.png?url'

export const DROGON_BOT_AVATAR_ASSETS: Partial<Record<DrogonBotCharacterPreset, string>> = {
  arya: aryaAvatarUrl,
  cersei: cerseiAvatarUrl,
  jaime: jaimeAvatarUrl,
  sansa: sansaAvatarUrl,
  bran: branAvatarUrl,
  brienne: brienneAvatarUrl,
  'the-hound': theHoundAvatarUrl,
  melisandre: melisandreAvatarUrl,
  robb: robbAvatarUrl,
  oberyn: oberynAvatarUrl,
  hodor: hodorAvatarUrl,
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
