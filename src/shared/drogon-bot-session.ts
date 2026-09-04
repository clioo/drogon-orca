import type { DrogonBot, DrogonBotSession } from './drogon-bot-contract'

export function rotateDrogonBotSession(
  bot: DrogonBot,
  session: Omit<DrogonBotSession, 'rotatedAt'>
): DrogonBot {
  const now = Date.now()
  return {
    ...bot,
    currentSession: {
      ...session,
      sessionId: session.sessionId,
      rotatedAt: bot.currentSession ? now : null
    },
    updatedAt: now
  }
}
