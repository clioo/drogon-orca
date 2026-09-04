import { beforeEach, describe, expect, it, vi } from 'vitest'

const { handleMock, removeHandlerMock, isTrustedUIRendererMock } = vi.hoisted(() => ({
  handleMock: vi.fn(),
  removeHandlerMock: vi.fn(),
  isTrustedUIRendererMock: vi.fn()
}))

vi.mock('electron', () => ({
  ipcMain: { handle: handleMock, removeHandler: removeHandlerMock }
}))

vi.mock('../ipc/ui', () => ({
  isTrustedUIRenderer: isTrustedUIRendererMock
}))

vi.mock('../ipc/repos/repos-changed-notification', () => ({
  notifyReposChanged: vi.fn()
}))

import { registerWriteThatDownBridgeHandlers } from './write-that-down-bridge'

type RegisteredHandler = (event: { sender: unknown }, args?: unknown) => unknown

function registeredHandler(channel: string): RegisteredHandler {
  const call = handleMock.mock.calls.find(([registeredChannel]) => registeredChannel === channel)
  if (!call) {
    throw new Error(`Missing handler for ${channel}`)
  }
  return call[1] as RegisteredHandler
}

describe('Write That Down IPC boundary', () => {
  beforeEach(() => {
    handleMock.mockReset()
    removeHandlerMock.mockReset()
    isTrustedUIRendererMock.mockReset()
    registerWriteThatDownBridgeHandlers({} as never, {} as never)
  })

  it.each(['meetings:list', 'meetings:mount'])(
    'rejects an untrusted sender on %s',
    async (channel) => {
      isTrustedUIRendererMock.mockReturnValue(false)
      const handler = registeredHandler(channel)

      await expect(
        Promise.resolve().then(() => handler({ sender: { id: 42 } }, {}))
      ).rejects.toThrow('Unauthorized Meetings IPC sender')
    }
  )

  it('rejects malformed policy input instead of silently using a default', () => {
    isTrustedUIRendererMock.mockReturnValue(true)
    const handler = registeredHandler('meetings:list')

    expect(() =>
      handler(
        { sender: { id: 1 } },
        { harnessPolicy: { agent: 'not-an-agent', model: null, agentArgs: null, source: 'blank' } }
      )
    ).toThrow()
  })
})
