import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Plus, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store'
import { launchDrogonBotSession } from '@/lib/launch-drogon-bot-session'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { isTuiAgent } from '../../../../shared/tui-agent-config'
import type {
  DrogonBot,
  DrogonBotCreateInput,
  DrogonBotResponsibilityCreateInput,
  DrogonBotsSnapshot
} from '../../../../shared/drogon-bot-contract'
import { BotResponsibilityCard } from './BotResponsibilityCard'
import { BotFormCard, ResponsibilityFormCard } from './BotsPageForms'
import { BotLoadingState, BotsEmptyState, BotsErrorState } from './BotsPageStates'
import {
  EMPTY_BOT_FORM,
  EMPTY_RESPONSIBILITY_FORM,
  type BotForm,
  type ResponsibilityForm
} from './bots-page-model'

export type BotsPageProps = {
  loadSnapshot?: () => Promise<DrogonBotsSnapshot>
  createBot?: (input: DrogonBotCreateInput) => Promise<DrogonBot>
  deleteBot?: (id: string) => Promise<{ removed: boolean; id: string }>
  createResponsibility?: (args: {
    botId: string
    input: DrogonBotResponsibilityCreateInput
  }) => Promise<unknown>
  runResponsibility?: (args: { botId: string; responsibilityId: string }) => Promise<unknown>
  launchBotSession?: (bot: DrogonBot, worktreeId: string) => Promise<void>
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export default function BotsPage(props: BotsPageProps = {}): React.JSX.Element {
  const closeBotsPage = useAppStore((state) => state.closeBotsPage)
  const activeWorktreeId = useAppStore((state) => state.activeWorktreeId)
  const [snapshot, setSnapshot] = useState<DrogonBotsSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showBotForm, setShowBotForm] = useState(false)
  const [showResponsibilityForm, setShowResponsibilityForm] = useState(false)
  const [botForm, setBotForm] = useState<BotForm>(EMPTY_BOT_FORM)
  const [responsibilityForm, setResponsibilityForm] =
    useState<ResponsibilityForm>(EMPTY_RESPONSIBILITY_FORM)
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const load = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const loaded = (await (
        props.loadSnapshot ?? (() => window.api.bots.list())
      )()) as DrogonBotsSnapshot
      const detected: TuiAgent[] = [...loaded.availableHarnesses]
      if (!detected.length && !props.loadSnapshot) {
        const discovered = await window.api.preflight.detectAgents().catch(() => [])
        detected.push(...(discovered.filter((agent) => isTuiAgent(agent)) as TuiAgent[]))
      }
      const next: DrogonBotsSnapshot = { ...loaded, availableHarnesses: detected }
      setSnapshot(next)
      setSelectedBotId((current) => current ?? next.bots[0]?.id ?? null)
    } catch (loadError) {
      setError(errorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // Load is intentionally stable for the page lifetime; refresh invokes the same function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.key === 'Escape' &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement)
      ) {
        closeBotsPage()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeBotsPage])

  const harnesses = useMemo<readonly TuiAgent[]>(() => {
    const available = snapshot?.availableHarnesses ?? []
    return available.length ? available : ['codex']
  }, [snapshot?.availableHarnesses])
  const selectedBot =
    snapshot?.bots.find((bot) => bot.id === selectedBotId) ?? snapshot?.bots[0] ?? null
  const refresh = async (): Promise<void> => load()

  const createBot = async (): Promise<void> => {
    setBusy(true)
    setActionError(null)
    try {
      await (props.createBot ?? ((input: DrogonBotCreateInput) => window.api.bots.create(input)))({
        characterPreset: botForm.preset,
        displayIdentity: {
          displayName: botForm.displayName,
          handle: botForm.handle || null,
          title: botForm.title || null
        },
        harnessPolicy: {
          defaultHarness: botForm.harness,
          explicitModel: botForm.explicitModel || null
        },
        instructions: botForm.instructions,
        memories: botForm.memories
          .split('\n')
          .map((memory) => memory.trim())
          .filter(Boolean),
        responsibilities: [],
        currentSession: null
      })
      setShowBotForm(false)
      setBotForm({ ...EMPTY_BOT_FORM, harness: harnesses[0] ?? 'codex' })
      await refresh()
    } catch (createError) {
      setActionError(errorMessage(createError))
    } finally {
      setBusy(false)
    }
  }

  const createResponsibility = async (): Promise<void> => {
    if (!selectedBot) {
      return
    }
    setBusy(true)
    setActionError(null)
    try {
      const input: DrogonBotResponsibilityCreateInput = {
        name: responsibilityForm.name,
        instructions: responsibilityForm.instructions,
        kind: responsibilityForm.kind,
        event: responsibilityForm.event || null,
        ...(responsibilityForm.kind === 'scheduled'
          ? {
              schedule: {
                projectId: responsibilityForm.projectId,
                workspaceMode: 'new_per_run' as const,
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                rrule: responsibilityForm.rrule,
                dtstart: responsibilityForm.dtstart
                  ? new Date(responsibilityForm.dtstart).getTime()
                  : Date.now() + 60 * 60 * 1000
              }
            }
          : {})
      }
      await (props.createResponsibility ?? ((args) => window.api.bots.createResponsibility(args)))({
        botId: selectedBot.id,
        input
      })
      setShowResponsibilityForm(false)
      setResponsibilityForm(EMPTY_RESPONSIBILITY_FORM)
      await refresh()
    } catch (responsibilityError) {
      setActionError(errorMessage(responsibilityError))
    } finally {
      setBusy(false)
    }
  }

  const deleteBot = async (id: string): Promise<void> => {
    setBusy(true)
    setActionError(null)
    try {
      await (props.deleteBot ?? ((botId: string) => window.api.bots.delete(botId)))(id)
      await refresh()
    } catch (deleteError) {
      setActionError(errorMessage(deleteError))
    } finally {
      setBusy(false)
    }
  }

  const runResponsibility = async (responsibilityId: string): Promise<void> => {
    if (!selectedBot) {
      return
    }
    setBusy(true)
    setActionError(null)
    try {
      await (props.runResponsibility ?? ((args) => window.api.bots.runResponsibility(args)))({
        botId: selectedBot.id,
        responsibilityId
      })
      await refresh()
    } catch (runError) {
      setActionError(errorMessage(runError))
    } finally {
      setBusy(false)
    }
  }

  const launchBot = async (bot: DrogonBot): Promise<void> => {
    if (!activeWorktreeId) {
      setActionError('Open a workspace before launching a Bot session.')
      return
    }
    setBusy(true)
    setActionError(null)
    try {
      await (props.launchBotSession ?? launchDrogonBotSession)(bot, activeWorktreeId)
      await refresh()
    } catch (launchError) {
      setActionError(errorMessage(launchError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-5 py-3">
        <Button variant="outline" size="sm" onClick={closeBotsPage} className="shrink-0 gap-1.5">
          <ArrowLeft className="size-3.5" />
          Back
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold">Bots</h1>
          <p className="truncate text-xs text-muted-foreground">
            Persistent identities with reactive and scheduled responsibilities.
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => void refresh()}
          aria-label="Refresh Bots"
          disabled={loading}
        >
          <RefreshCw className={loading ? 'animate-spin' : ''} />
        </Button>
        <Button size="sm" onClick={() => setShowBotForm(true)}>
          <Plus />
          New Bot
        </Button>
      </header>
      <div className="flex-1 overflow-y-auto scrollbar-sleek">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-5 sm:p-7">
          <div>
            <h2 className="text-base font-semibold">Your Bots</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              Bots keep their identity and memory across harness sessions. Optional character
              presets only shape the Bot&apos;s description; they do not change Orca&apos;s visual
              system.
            </p>
          </div>
          {actionError ? (
            <div
              className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {actionError}
            </div>
          ) : null}
          {showBotForm ? (
            <BotFormCard
              form={botForm}
              harnesses={harnesses}
              busy={busy}
              onChange={(updates) => setBotForm((current) => ({ ...current, ...updates }))}
              onCancel={() => setShowBotForm(false)}
              onSubmit={() => void createBot()}
            />
          ) : null}
          {loading ? (
            <BotLoadingState />
          ) : error ? (
            <BotsErrorState error={error} onRetry={() => void refresh()} />
          ) : snapshot?.bots.length ? (
            <div className="space-y-4" role="list" aria-label="Bots">
              {snapshot.bots.map((bot) => (
                <div
                  key={bot.id}
                  role="listitem"
                  className={selectedBot?.id === bot.id ? 'rounded-xl ring-1 ring-ring/40' : ''}
                  onClick={() => setSelectedBotId(bot.id)}
                >
                  <BotResponsibilityCard
                    bot={bot}
                    history={snapshot.history}
                    onAddResponsibility={() => {
                      setSelectedBotId(bot.id)
                      setShowResponsibilityForm(true)
                    }}
                    onDelete={() => void deleteBot(bot.id)}
                    onRunResponsibility={(id) => {
                      setSelectedBotId(bot.id)
                      void runResponsibility(id)
                    }}
                    onLaunch={() => void launchBot(bot)}
                  />
                </div>
              ))}
            </div>
          ) : (
            <BotsEmptyState onCreate={() => setShowBotForm(true)} />
          )}
          {selectedBot && showResponsibilityForm ? (
            <ResponsibilityFormCard
              form={responsibilityForm}
              busy={busy}
              onChange={(updates) =>
                setResponsibilityForm((current) => ({ ...current, ...updates }))
              }
              onCancel={() => setShowResponsibilityForm(false)}
              onSubmit={() => void createResponsibility()}
            />
          ) : null}
        </div>
      </div>
    </main>
  )
}
