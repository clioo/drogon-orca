import { ipcMain } from 'electron'
import { isTrustedUIRenderer } from './ui'
import type { Store } from '../persistence'
import { BotService } from '../bots/bot-service'
import type { AutomationService } from '../automations/service'
import {
  parseBotCreate,
  parseBotId,
  parseBotSession,
  parseBotUpdate,
  parseResponsibilityCreate
} from './bot-schemas'

export function registerBotHandlers(store: Store, automations: AutomationService): void {
  const service = new BotService(store, automations)
  const handle = <Args extends unknown[], Result>(
    channel: string,
    listener: (...args: Args) => Result
  ): void => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!isTrustedUIRenderer(event.sender)) {
        throw new Error('Unauthorized Bots IPC sender')
      }
      return listener(...(args as Args))
    })
  }
  handle('bots:list', () => service.snapshot())
  handle<[unknown], ReturnType<BotService['create']>>('bots:create', (input) =>
    service.create(parseBotCreate(input))
  )
  handle<[{ id: unknown; updates: unknown }], ReturnType<BotService['update']>>(
    'bots:update',
    (args) => service.update(parseBotId(args.id), parseBotUpdate(args.updates))
  )
  handle<[unknown], ReturnType<BotService['delete']>>('bots:delete', (id) =>
    service.delete(parseBotId(id))
  )
  handle<[{ id: unknown; session: unknown }], ReturnType<BotService['rotateSession']>>(
    'bots:rotateSession',
    (args) => service.rotateSession(parseBotId(args.id), parseBotSession(args.session))
  )
  handle<[{ botId: unknown; input: unknown }], ReturnType<BotService['createResponsibility']>>(
    'bots:createResponsibility',
    (args) =>
      service.createResponsibility(parseBotId(args.botId), parseResponsibilityCreate(args.input))
  )
  handle<
    [{ botId: unknown; responsibilityId: unknown }],
    ReturnType<BotService['runResponsibility']>
  >('bots:runResponsibility', (args) =>
    service.runResponsibility(parseBotId(args.botId), parseBotId(args.responsibilityId))
  )
}
