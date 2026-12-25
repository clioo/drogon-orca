import type { OpenChatTask } from '../../terminal-authority/structured-sessions/structured-worker-custody'
import type { OrchestrationCliCommand } from './orchestration-cli-command'

export type ChatWorkerTasks = {
  anyOpen: (sessionId: string) => boolean
  /** Tells an agent taking the chat over which tasks it still owes; null for none. */
  takeoverNote: (sessionId: string) => string | null
}

/** Tells an agent taking a chat over which tasks the chat still owes. The chat's history can't: a
 *  long one leaves out a later task's brief, and /clear drops it. */
export function openWorkerTaskNote(
  readTasks: () => readonly OpenChatTask[],
  cli: OrchestrationCliCommand
): string | null {
  try {
    const briefs = readTasks()
      // A pending task's brief is still on its way; a stop the coordinator asked for ends the work.
      .filter(
        ({ status, workerState }) =>
          status === 'dispatched' && workerState !== 'stopping' && workerState !== 'stop_unknown'
      )
      .map(({ dispatchId }) => `\`${cli} orchestration brief --dispatch ${dispatchId}\``)
    return briefs.length > 0
      ? `[Orca: this chat is a worker with an open task, which is now yours. Before you work on it, read its current instructions with ${briefs.join(' and ')}. When it is done, you must report it with the worker_done command in those instructions. If they also arrive as a message, they are the same task.]`
      : null
  } catch {
    // Only a hint: a failed read must not hold up the person's message.
    return null
  }
}
