import { lstat, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import type {
  MentuExecutionOwner,
  MentuInvalidRunResult,
  MentuRunEvidence,
  MentuRunReadResult
} from '../../shared/mentu-recipe-contract'
import { classifyMentuRunStatus, LOCAL_RUN_EVIDENCE } from '../../shared/mentu-recipe-contract'
import {
  readMentuJson,
  readMentuOutput,
  readMentuQuarantine,
  resolveMentuEvidencePath,
  resolveRunReference
} from './mentu-run-evidence-files'
import {
  isMentuJsonObject,
  parseMentuRunEvent,
  parseMentuRunRecord,
  parseMentuRunState
} from './mentu-run-parsing'

function pathInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate)
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  )
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string') ? [...value] : []
}

function hasStepWarnings(step: MentuRunEvidence['run']['value']['steps'][number]): boolean {
  const verification = step.verification
  const drift = step.drift
  return (
    step.outcome === 'warn_bookkeeping' ||
    (step.warnings?.length ?? 0) > 0 ||
    stringArray(step.git?.quarantine_files).length > 0 ||
    stringArray(verification?.warnings).length > 0 ||
    stringArray(drift?.unexpected_paths).length > 0
  )
}

function hostObservationForRun(
  status: MentuRunEvidence['status']
): MentuRunEvidence['hostObservation'] {
  if (status === 'running') {
    return 'live'
  }
  if (status === 'successful' || status === 'warning' || status === 'failed') {
    return 'exited'
  }
  return 'unverifiable'
}

export async function readMentuRunEvidence(args: {
  workspacePath: string
  runId: string
  owner: MentuExecutionOwner
}): Promise<MentuRunReadResult> {
  const runsRoot = path.resolve(args.workspacePath, '.mentu', 'runs')
  const runDir = path.resolve(runsRoot, args.runId)
  if (!pathInside(runsRoot, runDir) || !/^run_[A-Za-z0-9_-]+$/.test(args.runId)) {
    return {
      status: 'invalid',
      owner: args.owner,
      hostObservation: 'live',
      message: 'Invalid Mentu run id.',
      runPath: runDir
    } satisfies MentuInvalidRunResult
  }
  const workspaceReal = await realpath(args.workspacePath).catch(() => null)
  const runsRootReal = await realpath(runsRoot).catch(() => null)
  const runDirReal = await realpath(runDir).catch(() => null)
  if (
    !workspaceReal ||
    !runsRootReal ||
    !runDirReal ||
    !pathInside(workspaceReal, runsRootReal) ||
    !pathInside(runsRootReal, runDirReal)
  ) {
    return {
      status: 'unavailable',
      owner: args.owner,
      hostObservation: 'unverifiable',
      message: 'Mentu run evidence is outside the workspace run root.'
    }
  }
  const safeRunDir = runDirReal
  const runFile = path.join(safeRunDir, 'run.json')
  const safeRunFile = await resolveMentuEvidencePath(safeRunDir, runFile)
  if (!safeRunFile) {
    return {
      status: 'unavailable',
      owner: args.owner,
      hostObservation: 'unverifiable',
      message: 'Mentu run.json is outside the workspace run root.'
    }
  }
  let rawText: string
  try {
    rawText = await readFile(safeRunFile, 'utf8')
  } catch (error) {
    return {
      status: 'unavailable',
      owner: args.owner,
      hostObservation: 'unverifiable',
      message:
        error instanceof Error
          ? `Mentu run evidence is unavailable: ${error.message}`
          : 'Mentu run evidence is unavailable.'
    }
  }
  let parsedRun: unknown
  try {
    parsedRun = JSON.parse(rawText)
  } catch (error) {
    return {
      status: 'invalid',
      owner: args.owner,
      hostObservation: 'live',
      message:
        error instanceof Error
          ? `run.json is invalid JSON: ${error.message}`
          : 'run.json is invalid JSON.',
      runPath: safeRunFile
    }
  }
  if (!isMentuJsonObject(parsedRun)) {
    return {
      status: 'invalid',
      owner: args.owner,
      hostObservation: 'live',
      message: 'run.json is not a JSON object.',
      runPath: safeRunFile
    }
  }
  const run = parseMentuRunRecord(parsedRun)
  if (!run) {
    return {
      status: 'invalid',
      owner: args.owner,
      hostObservation: 'live',
      message: 'run.json does not match the Mentu run record schema.',
      runPath: safeRunFile
    }
  }
  if (run.run_id !== args.runId) {
    return {
      status: 'invalid',
      owner: args.owner,
      hostObservation: 'live',
      message: 'run.json run_id does not match the requested run id.',
      runPath: safeRunFile
    }
  }
  const eventsReference = run.events_file ?? 'events.jsonl'
  const eventsPath = resolveRunReference(safeRunDir, eventsReference)
  const events: MentuRunEvidence['events'] = []
  const invalidEventLines: string[] = []
  const safeEventsPath = eventsPath ? await resolveMentuEvidencePath(safeRunDir, eventsPath) : null
  if (safeEventsPath) {
    try {
      for (const line of (await readFile(safeEventsPath, 'utf8')).split(/\r?\n/)) {
        if (!line.trim()) {
          continue
        }
        try {
          const raw = JSON.parse(line) as unknown
          if (!isMentuJsonObject(raw)) {
            throw new Error('not_object')
          }
          const event = parseMentuRunEvent(raw)
          if (!event) {
            throw new Error('invalid_event')
          }
          events.push({ value: event, raw })
        } catch {
          invalidEventLines.push(line)
        }
      }
    } catch {
      invalidEventLines.push(`[unreadable:${eventsReference}]`)
    }
  } else if (!eventsPath || (await lstat(eventsPath).catch(() => null))) {
    invalidEventLines.push(`[unsafe_reference:${eventsReference}]`)
  }
  const stateReference = run.state_file ?? 'state.json'
  const statePath = resolveRunReference(safeRunDir, stateReference)
  const safeStatePath = statePath ? await resolveMentuEvidencePath(safeRunDir, statePath) : null
  const rawState = safeStatePath ? await readMentuJson(safeStatePath) : null
  const parsedState = rawState ? parseMentuRunState(rawState) : null
  const baselineReference = run.baseline_file ?? 'baseline.json'
  const baselinePath = resolveRunReference(safeRunDir, baselineReference)
  const safeBaselinePath = baselinePath
    ? await resolveMentuEvidencePath(safeRunDir, baselinePath)
    : null
  const rawBaseline = safeBaselinePath ? await readMentuJson(safeBaselinePath) : null
  const outputs: MentuRunEvidence['outputs'] = {}
  for (const step of run.steps) {
    outputs[step.label] = {
      stdout: await readMentuOutput(safeRunDir, step.output_file),
      stderr: await readMentuOutput(safeRunDir, step.error_file)
    }
  }
  const hookOutputs: MentuRunEvidence['hookOutputs'] = []
  const readHookOutputs = async (
    scope: 'run' | 'step',
    stepLabel: string | undefined,
    hooks: MentuRunEvidence['run']['value']['hooks'] | undefined
  ): Promise<void> => {
    for (const [index, hook] of (hooks ?? []).entries()) {
      hookOutputs.push({
        scope,
        ...(stepLabel ? { stepLabel } : {}),
        event: hook.event,
        index,
        stdout: await readMentuOutput(safeRunDir, hook.output_file),
        stderr: await readMentuOutput(safeRunDir, hook.error_file)
      })
    }
  }
  await readHookOutputs('run', undefined, run.hooks)
  for (const step of run.steps) {
    await readHookOutputs('step', step.label, step.hooks)
  }
  const status = classifyMentuRunStatus(run.outcome, run.steps.some(hasStepWarnings))
  const quarantineMetadata = run.steps.flatMap((step) => {
    const git = step.git
    const files = stringArray(git?.quarantine_files)
    return files.length > 0 && git ? [{ stepLabel: step.label, files, raw: git }] : []
  })
  return {
    evidence: LOCAL_RUN_EVIDENCE,
    commitmentProtocol: { kind: 'not-present', label: 'No formal Commitment Protocol record' },
    status,
    owner: args.owner,
    hostObservation: hostObservationForRun(status),
    run: { value: run, raw: parsedRun },
    events,
    invalidEventLines,
    state: parsedState && rawState ? { value: parsedState, raw: rawState } : null,
    baseline: rawBaseline && safeBaselinePath ? { raw: rawBaseline, path: safeBaselinePath } : null,
    outputs,
    hookOutputs,
    quarantine: await readMentuQuarantine(path.join(safeRunDir, 'quarantine'), safeRunDir),
    quarantineMetadata
  }
}
