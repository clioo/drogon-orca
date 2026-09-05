import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assertPiCompleted,
  assertLivePrompt,
  assertLiveReadProof,
  responseCalls
} from './drogon-mentu-session/live-proof.mjs'
import { runBounded } from './drogon-mentu-session/bounded-process.mjs'

test('paired solver completion requires a real normal termination and its keyword', () => {
  const result = {
    exitCode: 0,
    timedOut: false,
    stdoutTruncated: false,
    stdout: JSON.stringify({
      type: 'agent_end',
      messages: [
        {
          role: 'assistant',
          stopReason: 'stop',
          content: [{ type: 'text', text: 'Report. COMPARISON_COMPLETE' }]
        }
      ]
    })
  }
  assert.throws(() => assertPiCompleted(result, 'COMPARISON_COMPLETE'))
  assert.equal(assertPiCompleted(result, 'COMPARISON_COMPLETE', { exact: false }).completed, true)
  assert.throws(() => assertPiCompleted(result, 'MISSING', { exact: false }))
  assert.throws(() =>
    assertPiCompleted({ ...result, stdoutTruncated: true }, 'COMPARISON_COMPLETE', { exact: false })
  )
})

test('larger transcript capture is explicit and never hides truncation', async () => {
  const result = await runBounded(
    process.execPath,
    ['-e', 'process.stdout.write("x".repeat(20))'],
    { maxOutputBytes: 10 }
  )
  assert.equal(result.stdout.length, 10)
  assert.equal(result.stdoutTruncated, true)
  assert.throws(() => runBounded(process.execPath, [], { maxOutputBytes: Infinity }))
})

test('Pi exit zero without a successful structured completion is not a pass', () => {
  const result = { exitCode: 0, timedOut: false, stdoutTruncated: false, stdout: 'READY' }
  assert.throws(() => assertPiCompleted(result))
  const completed = (stopReason) =>
    JSON.stringify({
      type: 'agent_end',
      messages: [{ role: 'assistant', stopReason, content: [{ type: 'text', text: 'READY' }] }]
    })
  for (const stop of ['error', 'aborted', 'length', 'toolUse']) {
    assert.throws(() => assertPiCompleted({ ...result, stdout: completed(stop) }))
  }
  assert.deepEqual(assertPiCompleted({ ...result, stdout: completed('stop') }), {
    completed: true,
    text: 'READY',
    finishReasons: ['stop']
  })
})

const challenge = {
  inputName: 'input.txt',
  workspace: '/tmp/solver',
  input: 'read-challenge-12345678901234567890\n'
}
const call = { id: 'read-1', function: { name: 'read', arguments: '{"path":"input.txt"}' } }
const exchange = (messages, calls = []) => ({
  attemptId: 'fixture-only',
  responseStatus: 200,
  contentType: 'application/json',
  request: { messages },
  responseText: JSON.stringify({ choices: [{ message: { tool_calls: calls } }] })
})
const messages = [
  { role: 'assistant', tool_calls: [call] },
  { role: 'tool', tool_call_id: call.id, content: challenge.input }
]

test('literal prompt evidence starts at the UI boundary, not the earlier Pi probe', () => {
  const prompt = 'Read input.txt.'
  const probe = exchange([{ role: 'user', content: 'READY' }])
  const ui = exchange([{ role: 'user', content: [{ type: 'text', text: prompt }] }])
  assertLivePrompt([probe, ui], prompt, { startIndex: 1 })
  assertLivePrompt([ui], prompt)
  assert.throws(() => assertLivePrompt([probe, ui], prompt))
  assert.throws(() => assertLivePrompt([probe], prompt, { startIndex: 1 }))
  const wrapped = exchange([{ role: 'user', content: `<file>${prompt}</file>` }])
  assert.throws(() => assertLivePrompt([probe, wrapped, ui], prompt, { startIndex: 1 }))
})

test('read evidence needs an earlier provider call and its actual returned challenge', () => {
  assert.throws(() => assertLiveReadProof([exchange(messages)], challenge))
  assert.throws(() =>
    assertLiveReadProof(
      [exchange([], [call]), exchange([{ role: 'assistant', content: challenge.input }])],
      challenge
    )
  )
  assert.equal(
    assertLiveReadProof([exchange([], [call]), exchange(messages)], challenge).callId,
    'read-1'
  )
  const leaked = exchange([{ role: 'user', content: challenge.input }], [call])
  assert.throws(() => assertLiveReadProof([leaked, exchange(messages)], challenge), /leaked/)
  const wrong = { ...call, function: { ...call.function, arguments: '{"path":"elsewhere.txt"}' } }
  assert.throws(() => assertLiveReadProof([exchange([], [wrong]), exchange(messages)], challenge))
})

test('read evidence reconstructs streamed tool argument fragments', () => {
  const chunks = [
    {
      choices: [
        {
          index: 0,
          delta: {
            tool_calls: [
              { index: 0, id: call.id, function: { name: 'read', arguments: '{"path":' } }
            ]
          }
        }
      ]
    },
    {
      choices: [
        { index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '"input.txt"}' } }] } }
      ]
    }
  ]
  const first = {
    ...exchange([]),
    contentType: 'text/event-stream',
    responseText: `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('')}data: [DONE]\n\n`
  }
  assert.equal(assertLiveReadProof([first, exchange(messages)], challenge).tool, 'read')
})

test('responseCalls reads a non-streamed provider response verbatim, by id', () => {
  const calls = responseCalls(exchange([], [call]))
  assert.equal(calls.length, 1)
  assert.equal(calls[0].id, call.id)
  assert.equal(calls[0].function.name, 'read')
  assert.equal(calls[0].function.arguments, '{"path":"input.txt"}')
})

test('responseCalls reassembles a streamed provider response from its delta fragments, keyed by id', () => {
  const chunks = [
    {
      choices: [
        {
          index: 0,
          delta: {
            tool_calls: [
              { index: 0, id: call.id, function: { name: 'read', arguments: '{"path":' } }
            ]
          }
        }
      ]
    },
    {
      choices: [
        { index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '"input.txt"}' } }] } }
      ]
    }
  ]
  const streamed = {
    ...exchange([]),
    contentType: 'text/event-stream',
    responseText: `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('')}data: [DONE]\n\n`
  }
  const calls = responseCalls(streamed)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].id, call.id)
  assert.equal(calls[0].function.name, 'read')
  assert.equal(calls[0].function.arguments, '{"path":"input.txt"}')
})

test('responseCalls returns nothing for a plain-text completion with no tool_calls', () => {
  const finalOnly = exchange([])
  finalOnly.responseText = JSON.stringify({
    choices: [{ message: { role: 'assistant', content: 'READY' } }]
  })
  assert.deepEqual(responseCalls(finalOnly), [])
})
