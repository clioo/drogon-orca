import { CalendarClock, Play, Plus, Zap } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getAgentLabel } from '@/lib/agent-catalog'
import type { DrogonBot, DrogonBotsSnapshot } from '../../../../shared/drogon-bot-contract'
import { DrogonBotAvatar } from './DrogonBotAvatar'

export function BotResponsibilityCard({
  bot,
  history,
  onAddResponsibility,
  onDelete,
  onRunResponsibility,
  onLaunch
}: {
  bot: DrogonBot
  history: DrogonBotsSnapshot['history']
  onAddResponsibility: () => void
  onDelete: () => void
  onRunResponsibility: (responsibilityId: string) => void
  onLaunch: () => void
}): React.JSX.Element {
  const botHistory = history.filter((entry) => entry.responsibilityRun.botId === bot.id)
  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-sm">
              <DrogonBotAvatar
                preset={bot.characterPreset}
                alt={`${bot.displayIdentity.displayName} avatar`}
                className="size-9"
              />
              <span className="truncate">{bot.displayIdentity.displayName}</span>
              {bot.characterPreset !== 'none' ? (
                <Badge variant="outline">{bot.characterPreset}</Badge>
              ) : null}
            </CardTitle>
            <CardDescription className="mt-2">
              {bot.displayIdentity.title ?? 'Persistent Drogon identity'}
              {bot.displayIdentity.handle ? ` · @${bot.displayIdentity.handle}` : ''}
            </CardDescription>
            <Button className="mt-3" variant="outline" size="sm" onClick={onLaunch}>
              <Play />
              Launch session
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={onDelete}>
            Delete
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-5 pt-6">
        <div className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">Harness</p>
            <p className="mt-1 font-medium">{getAgentLabel(bot.harnessPolicy.defaultHarness)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Model policy</p>
            <p className="mt-1 font-medium">
              {bot.harnessPolicy.explicitModel ?? 'Harness default'}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Session</p>
            <p className="mt-1 font-medium">
              {bot.currentSession ? 'Active and rotatable' : 'No session yet'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {bot.responsibilities.map((responsibility) => (
            <div
              key={responsibility.id}
              className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs"
            >
              {responsibility.kind === 'scheduled' ? (
                <CalendarClock className="size-3.5 text-muted-foreground" aria-hidden />
              ) : (
                <Zap className="size-3.5 text-muted-foreground" aria-hidden />
              )}
              <span>{responsibility.name}</span>
              <Badge variant="outline">
                {responsibility.kind === 'scheduled' ? 'scheduled' : 'reactive'}
              </Badge>
              {responsibility.kind === 'scheduled' ? (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Run ${responsibility.name}`}
                  disabled={!responsibility.enabled}
                  onClick={() => onRunResponsibility(responsibility.id)}
                >
                  <Play />
                </Button>
              ) : (
                <span className="text-muted-foreground">
                  {responsibility.trigger.kind === 'reactive' && responsibility.trigger.event
                    ? `Waiting for ${responsibility.trigger.event}`
                    : 'Event adapter not connected'}
                </span>
              )}
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={onAddResponsibility}>
            <Plus />
            Add responsibility
          </Button>
        </div>
        <div className="border-t border-border pt-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium">Responsibility history</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Links to actual automation runs and Mentu evidence.
              </p>
            </div>
            <Badge variant="secondary">{botHistory.length}</Badge>
          </div>
          {botHistory.length ? (
            <div className="mt-3 space-y-2">
              {botHistory.slice(0, 3).map((entry) => (
                <div
                  key={entry.responsibilityRun.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs"
                >
                  <span>{entry.responsibility?.name ?? 'Removed responsibility'}</span>
                  <span className="text-muted-foreground">
                    {entry.automationRun
                      ? `${entry.automationRun.status} · ${entry.automationRun.id}`
                      : entry.responsibilityRun.recipe?.runId
                        ? `Mentu run ${entry.responsibilityRun.recipe.runId}`
                        : 'Recorded'}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
