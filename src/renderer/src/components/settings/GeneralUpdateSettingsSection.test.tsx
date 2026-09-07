// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAppStore } from '../../store'
import { GeneralUpdateSettingsSection } from './GeneralUpdateSettingsSection'

vi.mock('./GeneralRemoteServerUpdates', () => ({ GeneralRemoteServerUpdates: () => null }))
vi.mock('./ReleaseChannelSection', () => ({ ReleaseChannelSection: () => null }))

import type * as DrogonProductModeModule from '../../../../shared/drogon-product-mode'
vi.mock('../../../../shared/drogon-product-mode', async (importOriginal) => {
  const original = await importOriginal<typeof DrogonProductModeModule>()
  const visibility = original.DROGON_PRODUCT_MODE.surfaceVisibility
  // Why: upstream updater-section assertions cover the checks-enabled UI, so
  // the factory opens the gated surfaces; product-off cases flip them back.
  const isVisible = vi.fn((surface: keyof typeof visibility) =>
    surface === 'softwareUpdates' || surface === 'remoteServers' ? true : visibility[surface]
  )
  return { ...original, isDrogonProductSurfaceVisible: isVisible }
})

beforeEach(() => {
  useAppStore.setState({
    updateStatus: { state: 'available', version: '1.4.200', changelog: null }
  })
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      updater: {
        check: vi.fn(),
        download: vi.fn(),
        getVersion: vi.fn().mockResolvedValue('1.4.199')
      }
    }
  })
})

afterEach(() => {
  cleanup()
  useAppStore.setState({ updateStatus: { state: 'idle' } })
})

it('describes the available action as a download', () => {
  render(<GeneralUpdateSettingsSection />)

  expect(screen.getByRole('button', { name: 'Download Update (1.4.200)' })).toBeTruthy()
  expect(screen.getByText(/is available\. Click "Download Update" to download it\./)).toBeTruthy()
  expect(screen.queryByText(/download and install it/)).toBeNull()
})

it('says updates are managed manually when the product gate closes them', async () => {
  const gate = await import('../../../../shared/drogon-product-mode')
  const visibility = gate.DROGON_PRODUCT_MODE.surfaceVisibility
  const mockedGate = vi.mocked(gate.isDrogonProductSurfaceVisible)
  const previousImplementation = mockedGate.getMockImplementation()
  mockedGate.mockImplementation((surface: keyof typeof visibility) => visibility[surface])
  try {
    render(<GeneralUpdateSettingsSection />)

    expect(screen.getByText(/Updates are managed manually in Drogon/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Check for Updates' })).toBeNull()
  } finally {
    if (previousImplementation) {
      mockedGate.mockImplementation(previousImplementation)
    }
  }
})
