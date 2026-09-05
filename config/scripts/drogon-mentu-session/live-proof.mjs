import assert from 'node:assert/strict'
import path from 'node:path'

export function assertLivePrompt(exchanges, expectedPrompt, { startIndex = 0 } = {}) {
  assert.ok(Number.isSafeInteger(startIndex) && startIndex >= 0)
  const users = exchanges[startIndex]?.request.messages.filter((entry) => entry.role === 'user')
  assert.equal(users?.length, 1, 'The first UI request must contain one original instruction')
  const content = users[0].content
  const delivered =
    typeof content === 'string'
      ? content
      : content
          ?.filter((part) => part.type === 'text')
          .map((part) => part.text)
          .join('')
  assert.equal(
    delivered,
    expectedPrompt,
    'Pi must receive the original recipe instruction, not a file attachment'
  )
}

export function assertPiCompleted(result, expectedText = 'READY', { exact = true } = {}) {
  assert.equal(result.exitCode, 0, result.stderr)
  assert.equal(result.timedOut, false)
  assert.equal(result.stdoutTruncated, false)
  const events = result.stdout
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line))
  const completed = events.findLast((event) => event.type === 'agent_end')
  assert.ok(completed, 'Pi did not emit agent_end')
  const assistant = completed.messages?.filter((message) => message.role === 'assistant') ?? []
  assert.ok(assistant.length, 'Pi emitted no assistant completion')
  assert.ok(
    assistant.every((message) => !['error', 'aborted'].includes(message.stopReason)),
    'Pi reported a provider error'
  )
  const last = assistant.at(-1)
  assert.equal(last.stopReason, 'stop', 'Pi did not finish normally')
  const text = last.content
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('')
  if (exact) {
    assert.equal(text.trim(), expectedText)
  } else {
    assert.ok(text.includes(expectedText), 'Pi completion omitted the required keyword')
  }
  return { completed: true, text, finishReasons: assistant.map((message) => message.stopReason) }
}

export function responseCalls(exchange) {
  const values = exchange.contentType.includes('text/event-stream')
    ? exchange.responseText
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:') && line.slice(5).trim() !== '[DONE]')
        .map((line) => JSON.parse(line.slice(5)))
    : [JSON.parse(exchange.responseText)]
  const calls = new Map()
  for (const value of values) {
    for (const choice of value.choices ?? []) {
      for (const call of choice.message?.tool_calls ?? []) {
        calls.set(call.id, call)
      }
      for (const delta of choice.delta?.tool_calls ?? []) {
        const key = `${choice.index ?? 0}:${delta.index}`
        const call = calls.get(key) ?? { id: '', function: { name: '', arguments: '' } }
        if (delta.id) {
          call.id = delta.id
        }
        call.function.name += delta.function?.name ?? ''
        call.function.arguments += delta.function?.arguments ?? ''
        calls.set(key, call)
      }
    }
  }
  return [...calls.values()]
}

export function assertLiveReadProof(exchanges, { inputName, input, workspace }) {
  assert.ok(input.trim().length > 20, 'The read challenge must be unpredictable')
  const responses = new Map()
  for (const exchange of exchanges) {
    assert.equal(exchange.responseStatus, 200, 'An inference request failed')
    const messages = exchange.request.messages ?? []
    for (const message of messages.filter((entry) =>
      ['system', 'user', 'developer'].includes(entry.role)
    )) {
      assert.ok(
        !JSON.stringify(message.content).includes(input.trim()),
        'The challenge leaked into instructions'
      )
    }
    for (const result of messages.filter((message) => message.role === 'tool')) {
      const call = responses.get(result.tool_call_id)
      if (!call || call.function?.name !== 'read') {
        continue
      }
      const args = JSON.parse(call.function.arguments)
      const target = args.path ?? args.file_path
      if (
        typeof target !== 'string' ||
        path.resolve(workspace, target) !== path.join(workspace, inputName)
      ) {
        continue
      }
      const content =
        typeof result.content === 'string' ? result.content : JSON.stringify(result.content)
      if (!content.includes(input.trim())) {
        continue
      }
      const sent = messages.some(
        (message) =>
          message.role === 'assistant' && message.tool_calls?.some((item) => item.id === call.id)
      )
      assert.ok(sent, 'The tool result was not attached to its assistant call')
      return { tool: 'read', callId: call.id, toolResultAttemptId: exchange.attemptId, inputName }
    }
    for (const call of responseCalls(exchange)) {
      responses.set(call.id, call)
    }
  }
  throw new Error('No provider read call and matching real Pi tool result proved the challenge')
}
