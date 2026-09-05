import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store'
import { launchDrogonBotSession } from '@/lib/launch-drogon-bot-session'
import type {
  DrogonBot,
  DrogonBotCreateInput,
  DrogonBotResponsibilityCreateInput,
  DrogonBotsSnapshot
} from '../../../../shared/drogon-bot-contract'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { isTuiAgent } from '../../../../shared/tui-agent-config'
import { drogonBotDisplayName } from '../../../../shared/drogon-bot-characters'
import {
  EMPTY_BOT_FORM,
  EMPTY_RESPONSIBILITY_FORM,
  type BotForm,
  type ResponsibilityForm
} from './bots-page-model'

export type BotsPageControllerProps = {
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

export function useBotsPageController(props: BotsPageControllerProps) {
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
      const loaded = await (props.loadSnapshot ?? (() => window.api.bots.list()))()
      const detected: TuiAgent[] = [...loaded.availableHarnesses]
      if (!detected.length && !props.loadSnapshot) {
        const discovered = await window.api.preflight.detectAgents().catch(() => [])
        detected.push(...(discovered.filter((agent) => isTuiAgent(agent)) as TuiAgent[]))
      }
      const next = { ...loaded, availableHarnesses: [...new Set(detected)] }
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
    // This page intentionally reloads only on mount or an explicit refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.key === 'Escape' &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement)
      ) {
        if (showBotForm) {
          setShowBotForm(false)
        } else if (showResponsibilityForm) {
          setShowResponsibilityForm(false)
        } else {
          closeBotsPage()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeBotsPage, showBotForm, showResponsibilityForm])

  const harnesses = useMemo<readonly TuiAgent[]>(
    () => snapshot?.availableHarnesses ?? [],
    [snapshot?.availableHarnesses]
  )
  useEffect(() => {
    const firstHarness = harnesses[0]
    if (firstHarness && !harnesses.includes(botForm.harness)) {
      setBotForm((current) => ({ ...current, harness: firstHarness }))
    }
  }, [botForm.harness, harnesses])
  const selectedBot =
    snapshot?.bots.find((bot) => bot.id === selectedBotId) ?? snapshot?.bots[0] ?? null

  const createBot = async (): Promise<void> => {
    if (busy) {
      return
    }
    if (!harnesses.includes(botForm.harness)) {
      setActionError('Install or refresh a supported harness before creating a Bot.')
      return
    }
    setBusy(true)
    setActionError(null)
    try {
      const created = await (props.createBot ?? ((input) => window.api.bots.create(input)))({
        characterPreset: botForm.preset,
        displayIdentity: {
          displayName: drogonBotDisplayName(botForm.displayName, botForm.preset),
          handle: botForm.handle || null,
          title: botForm.title || null
        },
        harnessPolicy: {
          defaultHarness: botForm.harness,
          explicitModel: botForm.model.trim() || null
        },
        instructions: botForm.instructions,
        memories: botForm.memories
          .split('\n')
          .map((memory) => memory.trim())
          .filter(Boolean),
        responsibilities: [],
        currentSession: null
      })
      setSelectedBotId(created.id)
      setShowBotForm(false)
      setBotForm({ ...EMPTY_BOT_FORM, harness: harnesses[0] ?? botForm.harness })
      await load()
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
      await load()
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
      await (props.deleteBot ?? ((botId) => window.api.bots.delete(botId)))(id)
      await load()
    } catch (deleteError) {
      setActionError(errorMessage(deleteError))
    } finally {
      setBusy(false)
    }
  }

  const runResponsibility = async (botId: string, responsibilityId: string): Promise<void> => {
    setBusy(true)
    setActionError(null)
    try {
      await (props.runResponsibility ?? ((args) => window.api.bots.runResponsibility(args)))({
        botId,
        responsibilityId
      })
      await load()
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
      await load()
    } catch (launchError) {
      setActionError(errorMessage(launchError))
    } finally {
      setBusy(false)
    }
  }

  return {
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
    refresh: load,
    createBot,
    createResponsibility,
    deleteBot,
    runResponsibility,
    launchBot
  }
}
