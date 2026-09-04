// @vitest-environment happy-dom

import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DrogonBotsSnapshot } from '../../../../shared/drogon-bot-contract'
import BotsPage from './BotsPage'

const storeMock = vi.hoisted(() => ({
  state: { closeBotsPage: vi.fn() }
}))

vi.mock('@/store', () => ({
  useAppStore: (selector: (state: typeof storeMock.state) => unknown) => selector(storeMock.state)
}))

afterEach(() => {
  cleanup()
  storeMock.state.closeBotsPage.mockReset()
})

const emptySnapshot: DrogonBotsSnapshot = { bots: [], history: [], availableHarnesses: [] }

describe('BotsPage', () => {
  it('renders an actionable empty state', async () => {
    render(<BotsPage loadSnapshot={async () => emptySnapshot} />)
    await waitFor(() => expect(screen.getByText('No Bots yet')).toBeTruthy())
    expect(screen.getByRole('button', { name: 'Create Bot' })).toBeTruthy()
  })

  it('renders a recoverable error state', async () => {
    render(
      <BotsPage
        loadSnapshot={async () => {
          throw new Error('profile unavailable')
        }}
      />
    )
    await waitFor(() => expect(screen.getByText('Bots could not be loaded')).toBeTruthy())
    expect(screen.getByText('profile unavailable')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
  })
})
