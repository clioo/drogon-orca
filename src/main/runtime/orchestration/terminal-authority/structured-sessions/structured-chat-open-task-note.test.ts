import { afterEach, expect, it } from 'vitest'
import { OrchestrationDb } from '../../db/orchestration-db'
import { structuredChatOpenTaskNote } from './structured-worker-custody'

const SESSION = '3a4b5c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d'
let db: OrchestrationDb | undefined
afterEach(() => db?.close())

it('names only the delivered, unstopped tasks a chat still owes, and never throws', () => {
  const database = (db = new OrchestrationDb(':memory:'))
  const run = database.createRun({
    objective: 'handover',
    coordinatorHandle: null,
    coordinatorPaneKey: null
  })
  const assign = (status: string) => {
    const { dispatch } = database.createStartingWorkerDispatch({
      creator: { kind: 'system' },
      maxDepth: 10,
      taskId: database.createTask({ spec: status, runId: run.id }).id,
      startOptions: {}
    })
    database.db
      .prepare('UPDATE dispatch_contexts SET assignee_orca_session_id = ?, status = ? WHERE id = ?')
      .run(SESSION, status, dispatch.id)
    return dispatch.id
  }
  const note = () => structuredChatOpenTaskNote(() => database, SESSION, 'orca')

  const undelivered = assign('pending')
  const finished = assign('completed')
  expect(note()).toBeNull()

  const open = assign('dispatched')
  expect(note()).toContain(`orca orchestration brief --dispatch ${open}`)
  expect(note()).not.toContain(undelivered)
  expect(note()).not.toContain(finished)

  database.db
    .prepare("UPDATE worker_dispatches SET state = 'stop_unknown' WHERE dispatch_id = ?")
    .run(open)
  expect(note()).toBeNull()
  expect(
    structuredChatOpenTaskNote(
      () => {
        throw new Error('database is locked')
      },
      SESSION,
      'orca'
    )
  ).toBeNull()
})
