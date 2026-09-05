import path from 'node:path'

import { responseCalls } from './drogon-mentu-session/live-proof.mjs'

function canonicalPath(value) {
  return typeof value === 'string' ? path.normalize(value) : null
}

function safeParseArgs(rawArguments) {
  try {
    return JSON.parse(rawArguments ?? '{}')
  } catch {
    return null
  }
}

function toolResultText(result) {
  if (result == null) {
    return ''
  }
  if (typeof result === 'string') {
    return result
  }
  if (Array.isArray(result.content)) {
    return result.content
      .filter((part) => part?.type === 'text')
      .map((part) => part.text)
      .join('')
  }
  return JSON.stringify(result)
}

function messageText(content) {
  return typeof content === 'string' ? content : JSON.stringify(content ?? '')
}

// Pi's own local tool-execution event stream is an independent ground truth,
// separate from what the provider-facing exchange claims: one real invocation
// per toolCallId, correlated across its 'tool_execution_start' and
// 'tool_execution_end' events. isError and args are kept raw (not coerced) so
// a caller can require an explicit `false`/exact match rather than treating a
// missing field as a pass. A duplicate start, a duplicate end, an end with no
// prior start, or an end whose toolName disagrees with its own start is real
// physical contradiction in Pi's own record -- never silently merged/last-
// write-wins, always marked `invalid` so it can never corroborate anything.
export function parsePiToolEvents(stdout) {
  const events = new Map()
  const invalid = new Set()
  for (const line of (stdout ?? '').split('\n')) {
    if (!line.trim()) {
      continue
    }
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    if (!event?.toolCallId) {
      continue
    }
    const existing = events.get(event.toolCallId) ?? {}
    if (event.type === 'tool_execution_start') {
      if (existing.hasStart) {
        invalid.add(event.toolCallId)
      }
      events.set(event.toolCallId, {
        ...existing,
        toolName: event.toolName,
        args: event.args,
        hasStart: true
      })
    }
    if (event.type === 'tool_execution_end') {
      if (existing.hasEnd || !existing.hasStart) {
        invalid.add(event.toolCallId)
      }
      if (existing.hasStart && existing.toolName !== event.toolName) {
        invalid.add(event.toolCallId)
      }
      events.set(event.toolCallId, {
        ...existing,
        toolName: existing.toolName ?? event.toolName,
        resultText: toolResultText(event.result),
        isError: event.isError,
        hasEnd: true
      })
    }
  }
  for (const id of invalid) {
    events.set(id, { ...events.get(id), invalid: true })
  }
  return events
}

// Ground truth for which calls actually happened comes from the provider's
// own response bodies (via the shared `responseCalls` parser), never from the
// outgoing request history alone -- a replayed request is something the
// client asserts about itself, not something the provider corroborated. A
// real provider issues a given tool_call_id exactly once, in one response;
// seeing it again in a second response -- even with identical name/args -- is
// itself a re-issuance the provider never actually made and is rejected. This
// is distinct from, and does not affect, the same id ordinarily reappearing
// across many later *requests* as the growing history is replayed back.
function collectIssuedCalls(exchanges) {
  const calls = new Map()
  const reasons = []
  exchanges.forEach((exchange, turn) => {
    for (const raw of responseCalls(exchange)) {
      if (!raw?.id) {
        continue
      }
      if (calls.has(raw.id)) {
        reasons.push(`tool_call_id ${raw.id} was issued by more than one provider response`)
        continue
      }
      calls.set(raw.id, {
        id: raw.id,
        name: raw.function?.name,
        args: safeParseArgs(raw.function?.arguments),
        issuedTurn: turn
      })
    }
  })
  return { calls: [...calls.values()], reasons }
}

// A call's result is only ever taken from a real 'tool' message bound to its
// id in a later replayed request -- never assumed from a claimed success. A
// second, differing result for the same id -- whether within one request's
// own message list or across separate requests -- is rejected as conflicting
// evidence rather than silently picked by `find`/overwritten. The same,
// unchanged result verbatim reappearing across many later requests (ordinary
// history replay) remains allowed.
function attachResults(calls, exchanges) {
  const reasons = []
  for (const call of calls) {
    for (let turn = 0; turn < exchanges.length; turn += 1) {
      const messages = exchanges[turn].request?.messages ?? []
      const matches = messages.filter(
        (message) => message?.role === 'tool' && message.tool_call_id === call.id
      )
      if (matches.length === 0) {
        continue
      }
      const distinctTexts = new Set(matches.map((message) => messageText(message.content)))
      if (distinctTexts.size > 1) {
        reasons.push(`conflicting tool results were recorded for tool_call_id ${call.id}`)
      }
      const text = messageText(matches[0].content)
      if (call.resultText === undefined) {
        call.resultText = text
        call.resultTurn = turn
      } else if (call.resultText !== text) {
        reasons.push(`conflicting tool results were recorded for tool_call_id ${call.id}`)
      }
    }
  }
  return reasons
}

function findBoundCall(calls, name, expectedPath, exclude) {
  return calls.find(
    (call) =>
      call.name === name &&
      call.resultTurn !== undefined &&
      call.id !== exclude &&
      canonicalPath(call.args?.path) === canonicalPath(expectedPath)
  )
}

// The dependent call must be issued in a turn whose own request already
// carries the prior call's real result -- proving the result was actually
// consumed before the next call was made, not merely that the prior call was
// started earlier in wall-clock/sequence terms.
function resultAvailableBeforeIssue(exchanges, priorCall, dependentCall) {
  if (!priorCall || !dependentCall) {
    return false
  }
  const requestMessages = exchanges[dependentCall.issuedTurn]?.request?.messages ?? []
  return requestMessages.some(
    (message) =>
      message?.role === 'tool' &&
      message.tool_call_id === priorCall.id &&
      messageText(message.content) === priorCall.resultText
  )
}

function argsMatch(providerArgs, piArgs) {
  if (providerArgs == null || piArgs == null) {
    return false
  }
  const keys = new Set([...Object.keys(providerArgs), ...Object.keys(piArgs)])
  for (const key of keys) {
    if (key === 'path') {
      const left = canonicalPath(providerArgs.path)
      if (left === null || left !== canonicalPath(piArgs.path)) {
        return false
      }
      continue
    }
    if (providerArgs[key] !== piArgs[key]) {
      return false
    }
  }
  return true
}

function piCorroborates(call, piEvents, expectedName) {
  if (!call) {
    return false
  }
  const event = piEvents.get(call.id)
  return Boolean(
    event &&
    !event.invalid &&
    event.hasStart &&
    event.hasEnd &&
    event.toolName === expectedName &&
    event.isError === false &&
    event.resultText === call.resultText &&
    argsMatch(call.args, event.args)
  )
}

// Proves the full provider-issued read(input) -> write(output) -> read(output)
// -> clean-final chain. Ground truth for which calls happened comes from the
// provider's own response bodies, each field is bound to one specific
// tool_call_id, each dependent call must be issued only after its
// predecessor's real result was already in context, and every call is
// cross-checked against Pi's own independent tool-execution events (exact
// id/name/path/content, isError strictly false) -- never a claimed success
// alone, and never an independent OR across unrelated calls.
export function proveGenerationToolChain({
  exchanges,
  piStdout,
  expectedReadPath,
  expectedWritePath,
  expectedValue
}) {
  const expectedBytes = Buffer.byteLength(expectedValue, 'utf8')
  const piEvents = parsePiToolEvents(piStdout)
  const { calls, reasons: issuedConflicts } = collectIssuedCalls(exchanges ?? [])
  const resultConflicts = attachResults(calls, exchanges ?? [])
  const reasons = [...issuedConflicts, ...resultConflicts]

  const readInputCall = findBoundCall(calls, 'read', expectedReadPath)
  const writeCall = findBoundCall(calls, 'write', expectedWritePath)
  // The output readback must be a distinct call from the input read: reusing
  // the input read as its own "readback" proof is exactly the gap being closed.
  const readOutputCall = findBoundCall(calls, 'read', expectedWritePath, readInputCall?.id)

  if (!readInputCall) {
    reasons.push('no read(input) call with a matching result was found')
  }
  if (!writeCall) {
    reasons.push('no write(output) call with a matching result was found')
  }
  if (!readOutputCall) {
    reasons.push('no distinct read(output) call with a matching result was found (readback)')
  }

  const readInputResultMatch = Boolean(readInputCall) && readInputCall.resultText === expectedValue
  const writeContentMatch = Boolean(writeCall) && writeCall.args?.content === expectedValue
  const writeResultMatch =
    Boolean(writeCall) &&
    writeCall.resultText === `Successfully wrote ${expectedBytes} bytes to ${expectedWritePath}`
  const readOutputResultMatch =
    Boolean(readOutputCall) && readOutputCall.resultText === expectedValue

  if (readInputCall && !readInputResultMatch) {
    reasons.push('read(input) result did not carry the exact expected bytes')
  }
  if (writeCall && !writeContentMatch) {
    reasons.push('write(output) call did not resubmit the exact bytes that were read')
  }
  if (writeCall && !writeResultMatch) {
    reasons.push('write(output) result was not the exact canonical success confirmation')
  }
  if (readOutputCall && !readOutputResultMatch) {
    reasons.push('read(output) result did not carry the exact written bytes back')
  }

  const readBeforeWrite = resultAvailableBeforeIssue(exchanges, readInputCall, writeCall)
  const writeBeforeReadOutput = resultAvailableBeforeIssue(exchanges, writeCall, readOutputCall)
  if (readInputCall && writeCall && !readBeforeWrite) {
    reasons.push(
      'the write(output) call was issued before the read(input) result was in context (source result before dependent write)'
    )
  }
  if (writeCall && readOutputCall && !writeBeforeReadOutput) {
    reasons.push(
      'the read(output) call was issued before the write(output) result was in context (successful write result before output read)'
    )
  }
  const ordering =
    Boolean(readInputCall) &&
    Boolean(writeCall) &&
    Boolean(readOutputCall) &&
    readBeforeWrite &&
    writeBeforeReadOutput

  // Nothing else may be issued after the matched output-read result other
  // than proceeding straight to the final completion (matched output read
  // result before final).
  const callsAfterReadOutputResult = readOutputCall
    ? calls.filter(
        (call) => call.id !== readOutputCall.id && call.issuedTurn >= readOutputCall.resultTurn
      )
    : []
  const finalFollowsReadOutput = Boolean(readOutputCall) && callsAfterReadOutputResult.length === 0
  if (readOutputCall && !finalFollowsReadOutput) {
    reasons.push(
      'a further tool call was issued after the matched output-read result instead of proceeding to the final completion'
    )
  }

  const readInputPiVerified = piCorroborates(readInputCall, piEvents, 'read')
  const writePiVerified = piCorroborates(writeCall, piEvents, 'write')
  const readOutputPiVerified = piCorroborates(readOutputCall, piEvents, 'read')
  if (readInputCall && !readInputPiVerified) {
    reasons.push("Pi's own tool execution record does not corroborate the read(input) exchange")
  }
  if (writeCall && !writePiVerified) {
    reasons.push("Pi's own tool execution record does not corroborate the write(output) exchange")
  }
  if (readOutputCall && !readOutputPiVerified) {
    reasons.push("Pi's own tool execution record does not corroborate the read(output) exchange")
  }

  const complete =
    issuedConflicts.length === 0 &&
    resultConflicts.length === 0 &&
    Boolean(readInputCall) &&
    readInputResultMatch &&
    readInputPiVerified &&
    Boolean(writeCall) &&
    writeContentMatch &&
    writeResultMatch &&
    writePiVerified &&
    Boolean(readOutputCall) &&
    readOutputResultMatch &&
    readOutputPiVerified &&
    ordering &&
    finalFollowsReadOutput

  return {
    complete,
    reasons,
    ordering,
    finalFollowsReadOutput,
    readInputCall: readInputCall
      ? { id: readInputCall.id, resultMatch: readInputResultMatch, piVerified: readInputPiVerified }
      : null,
    writeCall: writeCall
      ? {
          id: writeCall.id,
          contentMatch: writeContentMatch,
          resultMatch: writeResultMatch,
          piVerified: writePiVerified
        }
      : null,
    readOutputCall: readOutputCall
      ? {
          id: readOutputCall.id,
          resultMatch: readOutputResultMatch,
          piVerified: readOutputPiVerified
        }
      : null
  }
}
