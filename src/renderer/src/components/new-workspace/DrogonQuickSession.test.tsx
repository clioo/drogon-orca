// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DrogonQuickSession } from './DrogonQuickSession'
import { NewWorkspaceComposerFooter } from './NewWorkspaceComposerFooter'

afterEach(() => cleanup())

describe('DrogonQuickSession', () => {
  it('keeps Workspace Session primary and Quick Session secondary', () => {
    const onCreate = vi.fn()
    const onCreateQuickSession = vi.fn()
    render(
      <NewWorkspaceComposerFooter
        createError={null}
        onCreate={onCreate}
        createDisabled={false}
        creating={false}
        primaryActionLabel="Workspace Session"
        onCreateQuickSession={onCreateQuickSession}
        quickSessionDisabled={false}
        quickSessionCreating={false}
        submitShortcutModifierLabel="⌘"
      />
    )

    const buttons = screen.getAllByRole('button')
    expect(buttons[0]?.textContent).toContain('Workspace Session')
    expect(buttons[0]?.getAttribute('data-primary-action')).toBe('workspace-session')
    expect(buttons[1]?.getAttribute('data-secondary-action')).toBe('quick-session')
    expect(onCreate).not.toHaveBeenCalled()
    expect(onCreateQuickSession).not.toHaveBeenCalled()
  })

  it('invokes the restrained secondary action and exposes its purpose', async () => {
    const onCreate = vi.fn()
    const user = userEvent.setup()
    render(<DrogonQuickSession onCreate={onCreate} />)

    const quickButton = screen.getByRole('button', { name: 'Start Quick Session' })
    expect(quickButton.getAttribute('data-secondary-action')).toBe('quick-session')
    expect(quickButton.getAttribute('title')).toContain('scratch folder')
    await user.click(quickButton)
    expect(onCreate).toHaveBeenCalledOnce()
  })

  it('disables itself while the existing harness is being launched', () => {
    render(<DrogonQuickSession onCreate={vi.fn()} creating />)
    expect(screen.getByRole('button', { name: 'Start Quick Session' })).toHaveProperty(
      'disabled',
      true
    )
  })
})
