import type {
  DrogonBot,
  DrogonBotCreateInput,
  DrogonBotResponsibilityCreateInput,
  DrogonBotResponsibilityRun,
  DrogonBotSession,
  DrogonBotUpdateInput,
  DrogonBotsSnapshot
} from '../../shared/drogon-bot-contract'
import type { AutomationRun } from '../../shared/automations-types'

export type BotsApi = {
  list: () => Promise<DrogonBotsSnapshot>
  create: (input: DrogonBotCreateInput) => Promise<DrogonBot>
  update: (args: { id: string; updates: DrogonBotUpdateInput }) => Promise<DrogonBot>
  delete: (id: string) => Promise<{ removed: boolean; id: string }>
  rotateSession: (args: {
    id: string
    session: Omit<DrogonBotSession, 'rotatedAt'>
  }) => Promise<DrogonBot>
  createResponsibility: (args: {
    botId: string
    input: DrogonBotResponsibilityCreateInput
  }) => Promise<{
    bot: DrogonBot
    responsibility: DrogonBot['responsibilities'][number]
    automationId: string | null
  }>
  runResponsibility: (args: { botId: string; responsibilityId: string }) => Promise<{
    responsibilityRun: DrogonBotResponsibilityRun
    automationRun: AutomationRun | null
  }>
  recordResponsibilityRun: (
    input: Omit<DrogonBotResponsibilityRun, 'id'>
  ) => Promise<DrogonBotResponsibilityRun>
}
