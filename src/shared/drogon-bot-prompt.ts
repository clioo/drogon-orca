import type {
  DrogonBot,
  DrogonBotCharacterPreset,
  DrogonBotResponsibilityKind,
  DrogonBotRecipeLink
} from './drogon-bot-contract'

const CHARACTER_GUIDANCE: Record<Exclude<DrogonBotCharacterPreset, 'none'>, string> = {
  arya: 'Focused, terse, autonomous, and execution-oriented.',
  tyrion: 'Strategic, incisive, pragmatic, and clear about tradeoffs.',
  'jon-snow': 'Direct, steady, duty-minded, and willing to escalate uncertainty.',
  daenerys: 'Decisive, ambitious, protective of the mission, and outcome-oriented.',
  varys: 'Observant, discreet, evidence-driven, and attentive to hidden dependencies.',
  'ned-stark': 'Principled, candid, reliable, and explicit about commitments.',
  samwell: 'Curious, methodical, well-read, and generous with useful context.'
}

export type DrogonBotResponsibilityPromptContext = {
  name: string
  instructions: string
  kind: DrogonBotResponsibilityKind
  recipe?: DrogonBotRecipeLink | null
}

export function drogonBotCharacterGuidance(preset: DrogonBotCharacterPreset): string | null {
  return preset === 'none' ? null : CHARACTER_GUIDANCE[preset]
}

function identityLines(bot: DrogonBot): string[] {
  return [
    `Name: ${bot.displayIdentity.displayName}`,
    ...(bot.displayIdentity.title ? [`Role: ${bot.displayIdentity.title}`] : []),
    ...(bot.displayIdentity.handle ? [`Handle: @${bot.displayIdentity.handle}`] : [])
  ]
}

export function buildDrogonBotOperatingPrompt(
  bot: DrogonBot,
  responsibility?: DrogonBotResponsibilityPromptContext
): string {
  const characterGuidance = drogonBotCharacterGuidance(bot.characterPreset)
  const memories = bot.memories.map((memory) => memory.trim()).filter(Boolean)
  const sections = [
    ['Persistent Drogon Bot identity', ...identityLines(bot)].join('\n'),
    characterGuidance ? `Suggested working style\n${characterGuidance}` : null,
    `Standing instructions\n${bot.instructions.trim() || 'No standing instructions recorded.'}`,
    memories.length
      ? `Durable memories\n${memories.map((memory) => `- ${memory}`).join('\n')}`
      : null,
    responsibility
      ? [
          `Current ${responsibility.kind} responsibility: ${responsibility.name.trim()}`,
          responsibility.instructions.trim(),
          responsibility.recipe?.recipeRef
            ? `Mentu recipe reference: ${responsibility.recipe.recipeRef}`
            : null
        ]
          .filter(Boolean)
          .join('\n')
      : null
  ].filter((section): section is string => Boolean(section))

  return `${sections.join('\n\n')}\n\nKeep the persistent identity separate from this harness session. Report only evidence you actually observe.`
}
