import { readFile, realpath } from 'node:fs/promises'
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
  const safeRunFile = path.join(safeRunDir, 'run.json')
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
  } else {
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
  const hasWarnings = run.steps.some((step) => (step.warnings?.length ?? 0) > 0)
  return {
    evidence: LOCAL_RUN_EVIDENCE,
    commitmentProtocol: { kind: 'not-present', label: 'No formal Commitment Protocol record' },
    status: classifyMentuRunStatus(run.outcome, hasWarnings),
    owner: args.owner,
    hostObservation: 'live',
    run: { value: run, raw: parsedRun },
    events,
    invalidEventLines,
    state: parsedState && rawState ? { value: parsedState, raw: rawState } : null,
    baseline: rawBaseline && safeBaselinePath ? { raw: rawBaseline, path: safeBaselinePath } : null,
    outputs,
    quarantine: await readMentuQuarantine(path.join(safeRunDir, 'quarantine'), safeRunDir)
  }
}
