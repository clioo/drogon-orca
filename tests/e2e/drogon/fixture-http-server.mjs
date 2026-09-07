#!/usr/bin/env node
// Local HTTP fixture server for the J4 browser journey.
//
// Why runner-owned: the journey needs two deterministic pages with distinct
// titles and body markers so "the page renders" and "address-bar navigation
// works" are asserted on guest content, not on the address bar echoing input.

import { createServer } from 'node:http'

function renderPage({ title, marker, body }) {
  return `<!doctype html><html><head><title>${title}</title></head><body><h1>${marker}</h1><p>${body}</p></body></html>`
}

export async function startFixtureHttpServer(host = '127.0.0.1') {
  const pages = {
    '/first': {
      title: 'Drogon Journey First',
      marker: 'DROGON_JOURNEY_FIRST_PAGE',
      body: 'First fixture page for the browser journey.'
    },
    '/second': {
      title: 'Drogon Journey Second',
      marker: 'DROGON_JOURNEY_SECOND_PAGE',
      body: 'Second fixture page reached through the address bar.'
    }
  }
  const server = createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', `http://${host}`).pathname
    const page = pages[pathname]
    if (!page) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('not found')
      return
    }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end(renderPage(page))
  })
  await new Promise((resolve) => server.listen(0, host, resolve))
  const { port } = server.address()
  return {
    firstUrl: `http://${host}:${port}/first`,
    secondUrl: `http://${host}:${port}/second`,
    pages,
    close: () =>
      new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  }
}
