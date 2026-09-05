export const DEFECTS = Object.freeze([
  { id: 'queue-lifo', module: 'queue.mjs', description: 'The queue removes the newest item first.' },
  { id: 'parser-whitespace', module: 'parser.mjs', description: 'Job fields are not trimmed at the parser boundary.' },
  { id: 'planner-dependency-order', module: 'planner.mjs', description: 'Planning emits lexical input order instead of dependency order.' },
  { id: 'retry-off-by-one', module: 'retry.mjs', description: 'Retry permits one attempt beyond the declared ceiling.' },
  { id: 'verify-substring', module: 'verify.mjs', description: 'Verification accepts a substring instead of an exact artifact.' },
  { id: 'state-revision', module: 'state.mjs', description: 'State transitions fail to advance the revision.' },
  { id: 'scheduler-limit', module: 'scheduler.mjs', description: 'The scheduler drops the concurrency limit.' },
  { id: 'report-failure-count', module: 'report.mjs', description: 'Report summaries miscount failed results.' },
  { id: 'event-duplicate', module: 'events.mjs', description: 'Registering the same listener twice duplicates delivery.' },
  { id: 'artifact-order', module: 'artifact.mjs', description: 'Artifact serialization depends on object insertion order.' }
])
