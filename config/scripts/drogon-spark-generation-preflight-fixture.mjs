import assert from 'node:assert/strict'
import http from 'node:http'

import { SESSION_POLICY } from './drogon-mentu-session/policy.mjs'
import {
  PRE_FLIGHT_CONTEXT_PREFERRED,
  PRE_FLIGHT_MAX_OUTPUT_TOKENS
} from './drogon-spark-generation-preflight-constants.mjs'

function toEventLine(payload) {
  return `data: ${JSON.stringify(payload)}\n\n`
}

function streamFixture(response, toolAction, expectedModel, completionText, record) {
  response.writeHead(200, { 'content-type': 'text/event-stream' })
  record.contentType = 'text/event-stream'
  record.responseText = ''
  const write = (text) => {
    record.responseText += text
    response.write(text)
  }
  const emit = (chunk, finish_reason = null) => {
    write(
      toEventLine({
        id: 'preflight-fixture',
        object: 'chat.completion.chunk',
        created: 1,
        model: expectedModel,
        choices: [
          {
            index: 0,
            delta: chunk,
            finish_reason
          }
        ]
      })
    )
  }

  if (toolAction) {
    emit({
      role: 'assistant',
      tool_calls: [
        {
          index: 0,
          id: toolAction.id,
          type: 'function',
          function: {
            name: toolAction.name,
            arguments: JSON.stringify(toolAction.args)
          }
        }
      ]
    })
    emit({}, 'tool_calls')
  } else {
    emit({ role: 'assistant', content: completionText })
    emit({}, 'stop')
  }

  // OpenAI's stream_options.include_usage puts usage on a final chunk with an
  // empty choices array, not nested inside a choice.
  write(
    toEventLine({
      id: 'preflight-fixture',
      object: 'chat.completion.chunk',
      created: 1,
      model: expectedModel,
      choices: [],
      usage: {
        prompt_tokens: 16,
        completion_tokens: 24,
        total_tokens: 40
      }
    })
  )
  write('data: [DONE]\n\n')
  response.end()
}

export function formatModelCatalog({
  model = SESSION_POLICY.model,
  contextWindow = PRE_FLIGHT_CONTEXT_PREFERRED
}) {
  return {
    object: 'list',
    data: [
      {
        id: model,
        object: 'model',
        context_window: contextWindow,
        created: 0,
        owned_by: 'local-fixture',
        max_completion_tokens: PRE_FLIGHT_MAX_OUTPUT_TOKENS
      }
    ]
  }
}

export async function startSparkGenerationFixtureProvider({
  expectedModel,
  expectedMaxOutputTokens,
  completionText,
  readFixturePath,
  readFixtureValue,
  writeFixturePath,
  requests,
  exchanges,
  errors
}) {
  const catalog = formatModelCatalog({
    model: expectedModel,
    contextWindow: PRE_FLIGHT_CONTEXT_PREFERRED
  })
  const toolPlan = [
    {
      id: 'read-input-for-preflight',
      name: 'read',
      args: { path: readFixturePath }
    },
    {
      id: 'write-from-preflight',
      name: 'write',
      args: {
        path: writeFixturePath,
        content: readFixtureValue
      }
    },
    {
      // A distinct call from the input read, targeting the just-written output
      // path: the actual readback proof, not a reuse of the input read.
      id: 'read-output-for-preflight',
      name: 'read',
      args: { path: writeFixturePath }
    }
  ]
  const server = http.createServer(async (request, response) => {
    try {
      if (request.url === '/v1/models' && request.method === 'GET') {
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify(catalog))
        return
      }
      if (request.url !== '/v1/chat/completions' || request.method !== 'POST') {
        response.writeHead(405, { 'content-type': 'application/json' })
        response.end('{"error":"method-not-allowed"}')
        return
      }

      const chunks = []
      for await (const chunk of request) {
        chunks.push(chunk)
      }
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      requests.push(payload)
      assert.equal(payload.model, expectedModel)
      assert.equal(payload.max_tokens, expectedMaxOutputTokens)
      assert.equal(Array.isArray(payload.tools), true)
      assert.equal(payload.tools.length, 2)
      assert.equal(payload.stream, true)
      assert.equal(
        payload.chat_template_kwargs?.enable_thinking,
        false,
        'qwen-chat-template control must explicitly disable thinking'
      )
      const action = toolPlan[requests.length - 1]
      const record = { request: payload, responseStatus: 200 }
      exchanges.push(record)
      streamFixture(response, action, expectedModel, completionText, record)
    } catch (error) {
      errors.push(String(error))
      if (!response.headersSent) {
        response.writeHead(400, { 'content-type': 'application/json' })
      }
      response.end('{"error":"preflight-fixture-invalid"}')
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))

  return {
    endpoint: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections()
        server.close(resolve)
      }),
    catalog
  }
}
