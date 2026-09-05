import assert from 'node:assert/strict'
import test from 'node:test'

import {
  parsePiToolEvents,
  proveGenerationToolChain
} from './drogon-spark-generation-tool-chain-proof.mjs'

const READ_PATH = 'input/fixture.txt'
const WRITE_PATH = 'generation-output.txt'
const VALUE = 'the-real-fixture-bytes'
const BYTES = Buffer.byteLength(VALUE, 'utf8')
const SUCCESS_TEXT = `Successfully wrote ${BYTES} bytes to ${WRITE_PATH}`

function toolCall(id, name, args) {
  return { id, type: 'function', function: { name, arguments: JSON.stringify(args) } }
}

function assistantCall(call) {
  return { role: 'assistant', tool_calls: [call] }
}

function toolResult(id, content) {
  return { role: 'tool', tool_call_id: id, content }
}

// Builds one provider exchange: the request that produced this turn's
// response (the full replayed history so far), plus the real, non-streamed
// provider response body -- the ground truth this module must corroborate
// against, matching the real message shapes observed from a live Pi 0.84.1 +
// Spark run.
function exchangeIssuing(requestMessages, id, name, args) {
  return {
    request: { messages: requestMessages },
    contentType: 'application/json',
    responseText: JSON.stringify({
      choices: [
        {
          message: {
            role: 'assistant',
            tool_calls: [
              { id, type: 'function', function: { name, arguments: JSON.stringify(args) } }
            ]
          }
        }
      ]
    })
  }
}

function exchangeFinal(requestMessages, text) {
  return {
    request: { messages: requestMessages },
    contentType: 'application/json',
    responseText: JSON.stringify({ choices: [{ message: { role: 'assistant', content: text } }] })
  }
}

// Builds a full, correctly-ordered read(input) -> write(output) -> read(output)
// exchange sequence: each call is issued by a distinct provider response, and
// each dependent call's own request already carries the prior call's result.
function buildFullChainExchanges({
  readInputId = 'call_read_input',
  writeId = 'call_write',
  readOutputId = 'call_read_output',
  readInputPath = READ_PATH,
  writePath = WRITE_PATH,
  writeContent = VALUE,
  readInputResult = VALUE,
  writeResult = SUCCESS_TEXT,
  readOutputPath = WRITE_PATH,
  readOutputResult = VALUE,
  includeReadOutput = true,
  finalText = 'READY'
} = {}) {
  const exchanges = []
  let messages = [{ role: 'user', content: 'go' }]
  exchanges.push(exchangeIssuing(messages, readInputId, 'read', { path: readInputPath }))
  messages = [
    ...messages,
    assistantCall(toolCall(readInputId, 'read', { path: readInputPath })),
    toolResult(readInputId, readInputResult)
  ]
  exchanges.push(
    exchangeIssuing(messages, writeId, 'write', { path: writePath, content: writeContent })
  )
  messages = [
    ...messages,
    assistantCall(toolCall(writeId, 'write', { path: writePath, content: writeContent })),
    toolResult(writeId, writeResult)
  ]
  if (includeReadOutput) {
    exchanges.push(exchangeIssuing(messages, readOutputId, 'read', { path: readOutputPath }))
    messages = [
      ...messages,
      assistantCall(toolCall(readOutputId, 'read', { path: readOutputPath })),
      toolResult(readOutputId, readOutputResult)
    ]
  }
  exchanges.push(exchangeFinal(messages, finalText))
  return exchanges
}

// Builds Pi's own local tool-execution event pairs -- the independent ground
// truth this module cross-checks against -- matching the exact shape
// observed in real Pi 0.84.1 stdout ('tool_execution_start'/'tool_execution_end').
function piEvent(toolCallId, toolName, { args, resultText, isError = false } = {}) {
  const events = []
  if (args !== undefined) {
    events.push(JSON.stringify({ type: 'tool_execution_start', toolCallId, toolName, args }))
  }
  if (resultText !== undefined) {
    events.push(
      JSON.stringify({
        type: 'tool_execution_end',
        toolCallId,
        toolName,
        result: { content: [{ type: 'text', text: resultText }] },
        isError
      })
    )
  }
  return events
}

function buildFullChainStdout({
  readInputId = 'call_read_input',
  writeId = 'call_write',
  readOutputId = 'call_read_output',
  readInputResult = VALUE,
  writeResult = SUCCESS_TEXT,
  readOutputResult = VALUE,
  readInputIsError = false,
  writeIsError = false,
  readOutputIsError = false,
  writeArgsContent = VALUE,
  includeReadOutput = true
} = {}) {
  const lines = [
    ...piEvent(readInputId, 'read', {
      args: { path: READ_PATH },
      resultText: readInputResult,
      isError: readInputIsError
    }),
    ...piEvent(writeId, 'write', {
      args: { path: WRITE_PATH, content: writeArgsContent },
      resultText: writeResult,
      isError: writeIsError
    })
  ]
  if (includeReadOutput) {
    lines.push(
      ...piEvent(readOutputId, 'read', {
        args: { path: WRITE_PATH },
        resultText: readOutputResult,
        isError: readOutputIsError
      })
    )
  }
  return `${lines.join('\n')}\n`
}

function prove(exchangesOverrides, stdoutOverrides) {
  return proveGenerationToolChain({
    exchanges: buildFullChainExchanges(exchangesOverrides),
    piStdout: buildFullChainStdout(stdoutOverrides),
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
}

test('proveGenerationToolChain accepts a real, fully bound read(input)->write(output)->read(output)->final chain', () => {
  const proof = prove()
  assert.equal(proof.complete, true, proof.reasons.join('; '))
  assert.deepEqual(proof.reasons, [])
  assert.ok(proof.readInputCall)
  assert.ok(proof.writeCall)
  assert.ok(proof.readOutputCall)
  assert.notEqual(proof.readInputCall.id, proof.readOutputCall.id)
})

test('proveGenerationToolChain rejects a run with no output readback at all (the previously accepted incomplete proof)', () => {
  const proof = prove({ includeReadOutput: false }, { includeReadOutput: false })
  assert.equal(proof.complete, false)
  assert.equal(proof.readOutputCall, null)
  assert.ok(proof.reasons.some((reason) => reason.includes('read(output)')))
})

test('proveGenerationToolChain refuses to credit the input read as its own readback (same call id cannot satisfy both roles)', () => {
  // A single read call whose path happens to equal both the expected input and
  // output path (a degenerate/adversarial case) must not be double-counted as
  // both the input read and the distinct output readback.
  const messages0 = [{ role: 'user', content: 'go' }]
  const exchanges = [exchangeIssuing(messages0, 'call_read_only', 'read', { path: READ_PATH })]
  const messages1 = [
    ...messages0,
    assistantCall(toolCall('call_read_only', 'read', { path: READ_PATH })),
    toolResult('call_read_only', VALUE)
  ]
  exchanges.push(exchangeFinal(messages1, 'READY'))
  const proof = proveGenerationToolChain({
    exchanges,
    piStdout: buildFullChainStdout({ includeReadOutput: false }),
    expectedReadPath: READ_PATH,
    expectedWritePath: READ_PATH,
    expectedValue: VALUE
  })
  assert.equal(
    proof.readOutputCall,
    null,
    'the same call must not satisfy both the input read and the readback'
  )
  assert.equal(proof.complete, false)
})

test('proveGenerationToolChain rejects forged tool evidence: the write resubmits different bytes than were actually read', () => {
  const forgedContent = 'a-different-value'
  const proof = prove(
    {
      writeContent: forgedContent,
      writeResult: `Successfully wrote ${Buffer.byteLength(forgedContent, 'utf8')} bytes to ${WRITE_PATH}`
    },
    { writeArgsContent: forgedContent }
  )
  assert.equal(proof.complete, false)
  assert.equal(proof.writeCall.contentMatch, false)
  assert.ok(proof.reasons.some((reason) => reason.includes('write(output) call did not resubmit')))
})

test('proveGenerationToolChain rejects a write success message that merely contains "success" and the byte count without being the exact canonical confirmation', () => {
  const proof = prove({
    writeResult: `Note: not a real success, but for debugging the byte count is ${BYTES} and this message also says success`
  })
  assert.equal(proof.complete, false)
  assert.equal(proof.writeCall.resultMatch, false)
})

test('proveGenerationToolChain rejects a dangling/spoofed tool result the provider never actually issued as a call', () => {
  const messages0 = [{ role: 'user', content: 'go' }]
  const readExchange = exchangeIssuing(messages0, 'call_read_input', 'read', { path: READ_PATH })
  // No provider response ever issues a call with this id -- a spoofed result
  // injected straight into the replayed request history.
  const spoofedMessages = [
    ...messages0,
    toolResult('call_never_issued', SUCCESS_TEXT),
    assistantCall(toolCall('call_read_input', 'read', { path: READ_PATH })),
    toolResult('call_read_input', VALUE)
  ]
  const proof = proveGenerationToolChain({
    exchanges: [readExchange, exchangeFinal(spoofedMessages, 'READY')],
    piStdout: buildFullChainStdout({ includeReadOutput: false }),
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(
    proof.writeCall,
    null,
    'a dangling tool result must never be credited as a real write, even if a provider response never issued it'
  )
  assert.equal(proof.complete, false)
})

test('proveGenerationToolChain rejects out-of-order calls: the readback issued before the write ever happened', () => {
  let messages = [{ role: 'user', content: 'go' }]
  const exReadInput = exchangeIssuing(messages, 'call_read_input', 'read', { path: READ_PATH })
  messages = [
    ...messages,
    assistantCall(toolCall('call_read_input', 'read', { path: READ_PATH })),
    toolResult('call_read_input', VALUE)
  ]
  // Output readback issued (and apparently succeeding) before the write call.
  const exReadOutput = exchangeIssuing(messages, 'call_read_output', 'read', { path: WRITE_PATH })
  messages = [
    ...messages,
    assistantCall(toolCall('call_read_output', 'read', { path: WRITE_PATH })),
    toolResult('call_read_output', VALUE)
  ]
  const exWrite = exchangeIssuing(messages, 'call_write', 'write', {
    path: WRITE_PATH,
    content: VALUE
  })
  messages = [
    ...messages,
    assistantCall(toolCall('call_write', 'write', { path: WRITE_PATH, content: VALUE })),
    toolResult('call_write', SUCCESS_TEXT)
  ]
  const proof = proveGenerationToolChain({
    exchanges: [exReadInput, exReadOutput, exWrite, exchangeFinal(messages, 'READY')],
    piStdout: buildFullChainStdout(),
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.ordering, false)
  assert.equal(proof.complete, false)
  assert.ok(
    proof.reasons.some((reason) => reason.includes('successful write result before output read'))
  )
})

test('proveGenerationToolChain rejects the write call being issued before the read(input) result was ever returned (source result before dependent write)', () => {
  const messages0 = [{ role: 'user', content: 'go' }]
  const exReadInput = exchangeIssuing(messages0, 'call_read_input', 'read', { path: READ_PATH })
  // The write call is issued in the very next turn, but its own request never
  // actually carries the read(input) result (it is appended only afterward,
  // out of causal order) -- the model could not truly have consumed it yet.
  const exWrite = exchangeIssuing(messages0, 'call_write', 'write', {
    path: WRITE_PATH,
    content: VALUE
  })
  const messages2 = [
    ...messages0,
    assistantCall(toolCall('call_read_input', 'read', { path: READ_PATH })),
    toolResult('call_read_input', VALUE),
    assistantCall(toolCall('call_write', 'write', { path: WRITE_PATH, content: VALUE })),
    toolResult('call_write', SUCCESS_TEXT),
    assistantCall(toolCall('call_read_output', 'read', { path: WRITE_PATH })),
    toolResult('call_read_output', VALUE)
  ]
  const exReadOutput = exchangeIssuing(messages2, 'call_read_output', 'read', { path: WRITE_PATH })
  const proof = proveGenerationToolChain({
    exchanges: [exReadInput, exWrite, exReadOutput, exchangeFinal(messages2, 'READY')],
    piStdout: buildFullChainStdout(),
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.ordering, false)
  assert.equal(proof.complete, false)
  assert.ok(proof.reasons.some((reason) => reason.includes('source result before dependent write')))
})

test("proveGenerationToolChain rejects a chain where the exchange claims success but Pi's own tool execution reports an error", () => {
  const proof = prove({}, { writeIsError: true })
  assert.equal(proof.writeCall.piVerified, false)
  assert.equal(proof.complete, false)
  assert.ok(proof.reasons.some((reason) => reason.includes('does not corroborate the write')))
})

test('proveGenerationToolChain rejects when isError is missing rather than explicitly false (ambiguous Pi record must not pass as success)', () => {
  const exchanges = buildFullChainExchanges()
  const stdout = buildFullChainStdout()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const event = JSON.parse(line)
      if (event.type === 'tool_execution_end' && event.toolCallId === 'call_write') {
        delete event.isError
      }
      return JSON.stringify(event)
    })
    .join('\n')
  const proof = proveGenerationToolChain({
    exchanges,
    piStdout: `${stdout}\n`,
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.writeCall.piVerified, false)
  assert.equal(proof.complete, false)
})

test("proveGenerationToolChain rejects when Pi's own start event records a different path than the provider's declared write args (path tamper attack)", () => {
  const exchanges = buildFullChainExchanges()
  const stdout = buildFullChainStdout()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const event = JSON.parse(line)
      if (event.type === 'tool_execution_start' && event.toolCallId === 'call_write') {
        event.args = { ...event.args, path: 'some/other/path.txt' }
      }
      return JSON.stringify(event)
    })
    .join('\n')
  const proof = proveGenerationToolChain({
    exchanges,
    piStdout: `${stdout}\n`,
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.writeCall.piVerified, false)
  assert.equal(proof.complete, false)
})

test('proveGenerationToolChain rejects duplicated/conflicting evidence: the same tool_call_id issued with different name/args across exchanges', () => {
  const messages0 = [{ role: 'user', content: 'go' }]
  const exReadInput = exchangeIssuing(messages0, 'call_read_input', 'read', { path: READ_PATH })
  // The same id is later re-issued by another provider response with
  // different arguments -- conflicting evidence about what the provider
  // actually said, not a legitimate replay.
  const exConflicting = exchangeIssuing(messages0, 'call_read_input', 'write', {
    path: WRITE_PATH,
    content: VALUE
  })
  const proof = proveGenerationToolChain({
    exchanges: [exReadInput, exConflicting],
    piStdout: buildFullChainStdout({ includeReadOutput: false }),
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.complete, false)
  assert.ok(proof.reasons.some((reason) => reason.includes('more than one provider response')))
})

test('proveGenerationToolChain rejects a tool_call_id re-issued by a second provider response even with identical name/args (a real provider never re-issues an id)', () => {
  const messages0 = [{ role: 'user', content: 'go' }]
  const exReadInput = exchangeIssuing(messages0, 'call_read_input', 'read', { path: READ_PATH })
  const exReissued = exchangeIssuing(messages0, 'call_read_input', 'read', { path: READ_PATH })
  const proof = proveGenerationToolChain({
    exchanges: [exReadInput, exReissued],
    piStdout: buildFullChainStdout({ includeReadOutput: false }),
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.complete, false)
  assert.ok(proof.reasons.some((reason) => reason.includes('more than one provider response')))
})

test("proveGenerationToolChain rejects a duplicate 'tool_execution_start' for the same toolCallId in Pi's own record", () => {
  const exchanges = buildFullChainExchanges()
  const stdout = buildFullChainStdout()
  const duplicatedStart = `${JSON.stringify({
    type: 'tool_execution_start',
    toolCallId: 'call_write',
    toolName: 'write',
    args: { path: WRITE_PATH, content: VALUE }
  })}\n`
  const proof = proveGenerationToolChain({
    exchanges,
    piStdout: stdout + duplicatedStart,
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.writeCall.piVerified, false)
  assert.equal(proof.complete, false)
})

test("proveGenerationToolChain rejects a duplicate 'tool_execution_end' for the same toolCallId in Pi's own record", () => {
  const exchanges = buildFullChainExchanges()
  const stdout = buildFullChainStdout()
  const duplicatedEnd = `${JSON.stringify({
    type: 'tool_execution_end',
    toolCallId: 'call_write',
    toolName: 'write',
    result: { content: [{ type: 'text', text: SUCCESS_TEXT }] },
    isError: false
  })}\n`
  const proof = proveGenerationToolChain({
    exchanges,
    piStdout: stdout + duplicatedEnd,
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.writeCall.piVerified, false)
  assert.equal(proof.complete, false)
})

test("proveGenerationToolChain rejects a 'tool_execution_end' with no prior 'tool_execution_start' for that toolCallId (end-before-start)", () => {
  const exchanges = buildFullChainExchanges()
  const stdout = buildFullChainStdout()
    .split('\n')
    .filter(Boolean)
    .filter((line) => {
      const event = JSON.parse(line)
      return !(event.type === 'tool_execution_start' && event.toolCallId === 'call_write')
    })
    .join('\n')
  const proof = proveGenerationToolChain({
    exchanges,
    piStdout: `${stdout}\n`,
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.writeCall.piVerified, false)
  assert.equal(proof.complete, false)
})

test("proveGenerationToolChain rejects when a 'tool_execution_end' toolName disagrees with its own 'tool_execution_start' toolName", () => {
  const exchanges = buildFullChainExchanges()
  const stdout = buildFullChainStdout()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const event = JSON.parse(line)
      if (event.type === 'tool_execution_end' && event.toolCallId === 'call_write') {
        event.toolName = 'read'
      }
      return JSON.stringify(event)
    })
    .join('\n')
  const proof = proveGenerationToolChain({
    exchanges,
    piStdout: `${stdout}\n`,
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.writeCall.piVerified, false)
  assert.equal(proof.complete, false)
})

test('proveGenerationToolChain allows the ordinary case: a matched tool result reappearing verbatim across many later replayed requests, and within one request only once', () => {
  const proof = prove()
  assert.equal(proof.complete, true, proof.reasons.join('; '))
})

test('proveGenerationToolChain rejects conflicting tool results: the same tool_call_id given two different result contents across requests', () => {
  const messages0 = [{ role: 'user', content: 'go' }]
  const exReadInput = exchangeIssuing(messages0, 'call_read_input', 'read', { path: READ_PATH })
  const messages1 = [
    ...messages0,
    assistantCall(toolCall('call_read_input', 'read', { path: READ_PATH })),
    toolResult('call_read_input', VALUE)
  ]
  const exWrite = exchangeIssuing(messages1, 'call_write', 'write', {
    path: WRITE_PATH,
    content: VALUE
  })
  // A different, divergent replay of the same history restates call_read_input's
  // result with tampered content instead of the original.
  const tamperedMessages = [
    ...messages0,
    assistantCall(toolCall('call_read_input', 'read', { path: READ_PATH })),
    toolResult('call_read_input', 'a-conflicting-different-result'),
    assistantCall(toolCall('call_write', 'write', { path: WRITE_PATH, content: VALUE })),
    toolResult('call_write', SUCCESS_TEXT)
  ]
  const proof = proveGenerationToolChain({
    exchanges: [exReadInput, exWrite, exchangeFinal(tamperedMessages, 'READY')],
    piStdout: buildFullChainStdout({ includeReadOutput: false }),
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.complete, false)
  assert.ok(proof.reasons.some((reason) => reason.includes('conflicting tool results')))
})

test('proveGenerationToolChain rejects two conflicting tool results for the same tool_call_id within a single request (not just across separate requests)', () => {
  const messages0 = [{ role: 'user', content: 'go' }]
  const exReadInput = exchangeIssuing(messages0, 'call_read_input', 'read', { path: READ_PATH })
  // A single request whose own message list carries two different result
  // messages for the same call id -- a tamper that a plain `.find()` would
  // silently hide by only ever inspecting the first match.
  const duplicatedMessages = [
    ...messages0,
    assistantCall(toolCall('call_read_input', 'read', { path: READ_PATH })),
    toolResult('call_read_input', VALUE),
    toolResult('call_read_input', 'a-conflicting-different-result')
  ]
  const proof = proveGenerationToolChain({
    exchanges: [exReadInput, exchangeFinal(duplicatedMessages, 'READY')],
    piStdout: buildFullChainStdout({ includeReadOutput: false }),
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.complete, false)
  assert.ok(proof.reasons.some((reason) => reason.includes('conflicting tool results')))
})

test('proveGenerationToolChain rejects a further tool call issued after the matched output-read result instead of proceeding straight to final', () => {
  const exchanges = buildFullChainExchanges()
  // Insert an extra, unexplained tool call issued after the readback result
  // was already available, instead of the model going straight to final.
  const finalIndex = exchanges.length - 1
  const finalRequestMessages = exchanges[finalIndex].request.messages
  const extraExchange = exchangeIssuing(finalRequestMessages, 'call_extra', 'read', {
    path: READ_PATH
  })
  exchanges.splice(finalIndex, 0, extraExchange)
  const proof = proveGenerationToolChain({
    exchanges,
    piStdout: buildFullChainStdout(),
    expectedReadPath: READ_PATH,
    expectedWritePath: WRITE_PATH,
    expectedValue: VALUE
  })
  assert.equal(proof.finalFollowsReadOutput, false)
  assert.equal(proof.complete, false)
  assert.ok(
    proof.reasons.some((reason) => reason.includes('instead of proceeding to the final completion'))
  )
})

test('proveGenerationToolChain rejects a chain where the readback exchange looks complete but Pi never recorded a matching tool-execution event (exchange-only, unverifiable claim)', () => {
  const proof = prove({}, { includeReadOutput: false })
  assert.equal(
    proof.readOutputCall.resultMatch,
    true,
    'the exchange transcript alone looks correct'
  )
  assert.equal(proof.readOutputCall.piVerified, false, "but Pi's own record never corroborates it")
  assert.equal(proof.complete, false)
})

test('parsePiToolEvents tolerates malformed and unrelated lines without throwing, and ignores lines with no toolCallId', () => {
  const stdout = [
    'not json at all',
    JSON.stringify({ type: 'agent_start' }),
    JSON.stringify({
      type: 'tool_execution_start',
      toolCallId: 'x',
      toolName: 'read',
      args: { path: 'a' }
    }),
    JSON.stringify({
      type: 'tool_execution_end',
      toolCallId: 'x',
      toolName: 'read',
      result: { content: [{ type: 'text', text: 'hello' }] },
      isError: false
    })
  ].join('\n')
  let events
  assert.doesNotThrow(() => {
    events = parsePiToolEvents(stdout)
  })
  assert.equal(events.get('x').resultText, 'hello')
  assert.equal(events.get('x').isError, false)
  assert.equal(events.size, 1)
})
