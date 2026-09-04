import { ArrowLeft, Plus, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BotResponsibilityCard } from './BotResponsibilityCard'
import { BotFormCard, ResponsibilityFormCard } from './BotsPageForms'
import { BotLoadingState, BotsEmptyState, BotsErrorState } from './BotsPageStates'
import { useBotsPageController, type BotsPageControllerProps } from './use-bots-page-controller'

export type BotsPageProps = BotsPageControllerProps

export default function BotsPage(props: BotsPageProps = {}): React.JSX.Element {
  const controller = useBotsPageController(props)
  const {
    closeBotsPage,
    snapshot,
    loading,
    error,
    showBotForm,
    setShowBotForm,
    showResponsibilityForm,
    setShowResponsibilityForm,
    botForm,
    setBotForm,
    responsibilityForm,
    setResponsibilityForm,
    selectedBot,
    setSelectedBotId,
    busy,
    actionError,
    harnesses,
    refresh,
    createBot,
    createResponsibility,
    deleteBot,
    runResponsibility,
    launchBot
  } = controller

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
          <RefreshCw className={loading ? 'animate-spin motion-reduce:animate-none' : ''} />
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
              presets suggest a working style without changing Drogon&apos;s visual system.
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
                      void runResponsibility(bot.id, id)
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
