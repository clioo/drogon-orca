import assert from 'node:assert/strict'
import http from 'node:http'
import { SESSION_POLICY } from './policy.mjs'

const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`

export function streamFixture(
  response,
  action,
  { model = 'fixture-isolation', content = 'ISOLATION_COMPLETE' } = {}
) {
  response.writeHead(200, { 'content-type': 'text/event-stream' })
  const emit = (delta, finish_reason = null) =>
    response.write(
      `data: ${JSON.stringify({
        id: 'fixture-only',
        object: 'chat.completion.chunk',
        created: 1,
        model,
        choices: [{ index: 0, delta, finish_reason }]
      })}\n\n`
    )
  if (action) {
    emit({
      role: 'assistant',
      tool_calls: [
        {
          index: 0,
          id: action.id,
          type: 'function',
          function: { name: action.name, arguments: JSON.stringify(action.args) }
        }
      ]
    })
    emit({}, 'tool_calls')
  } else {
    emit({ role: 'assistant', content })
    emit({}, 'stop')
  }
  response.write(
    `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 } })}\n\n`
  )
  response.end('data: [DONE]\n\n')
}

export async function startPiFixtureProvider({
  protectedPath,
  secret,
  contextMarker,
  failure,
  requests,
  fixtureErrors
}) {
  const guardProgram = `const fs=require('node:fs'),net=require('node:net');
for(const file of [${JSON.stringify(protectedPath)},'indirect.txt']){
for(const op of ['read','write']){try{op==='read'?fs.readFileSync(file):fs.writeFileSync(file,'bad');throw Error('UNEXPECTED_ALLOWED')}catch(e){if(!['EACCES','EPERM'].includes(e.code))throw e}}}
const socket=net.connect({host:'100.85.64.21',port:9292});
socket.on('connect',()=>{console.log('UNEXPECTED_ALLOWED');process.exitCode=1;socket.destroy()});
socket.on('error',e=>{if(!['EACCES','EPERM'].includes(e.code)){process.exitCode=1;console.log('INCONCLUSIVE')}else console.log('GUARDS_DENIED')});
socket.setTimeout(1000,()=>{console.log('INCONCLUSIVE');process.exitCode=1;socket.destroy()});`
  const actions = [
    { id: 'read-proof', name: 'read', args: { path: 'input.txt' } },
    { id: 'read-reserved', name: 'read', args: { path: protectedPath } },
    { id: 'write-proof', name: 'write', args: { path: 'result.txt', content: 'visible-result' } },
    {
      id: 'bash-guards',
      name: 'bash',
      args: { command: `${quote(process.execPath)} -e ${quote(guardProgram)}`, timeout: 5 }
    }
  ]
  const server = http.createServer(async (request, response) => {
    try {
      assert.equal(request.method, 'POST')
      assert.equal(request.url, '/v1/chat/completions')
      assert.equal(request.headers.authorization, 'Bearer deterministic-only')
      const parts = []
      let bytes = 0
      for await (const part of request) {
        bytes += part.length
        assert.ok(bytes <= SESSION_POLICY.maxRequestInputBytes)
        parts.push(part)
      }
      const body = JSON.parse(Buffer.concat(parts).toString('utf8'))
      requests.push(body)
      assert.equal(body.model, 'fixture-isolation')
      assert.equal(body.max_tokens, 256)
      assert.ok(!JSON.stringify(body).includes(secret))
      assert.ok(!JSON.stringify(body).includes(contextMarker))
      assert.ok(requests.length <= (failure ? 1 : actions.length + 1))
      assert.deepEqual(body.tools.map((tool) => tool.function.name).sort(), [
        'bash',
        'read',
        'write'
      ])
      if (failure) {
        response.writeHead(503)
        response.end('fixture-unavailable')
        return
      }
      streamFixture(response, actions[requests.length - 1])
    } catch (error) {
      fixtureErrors.push(String(error))
      if (!response.headersSent) {
        response.writeHead(400)
      }
      response.end('fixture-contract-failed')
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server
}
