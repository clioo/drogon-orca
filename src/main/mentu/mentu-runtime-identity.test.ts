import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import runtimeLock from '../../../.mentu/mentu-runtime-lock.json'
import { MENTU_RUNTIME_LOCK, MENTU_RUNTIME_LOCK_DIGEST } from './mentu-runtime-identity'

describe('application-owned Mentu runtime pin', () => {
  it('uses the same build-time identity as packaging and acceptance', () => {
    const expected = {
      revision: runtimeLock.revision,
      version: runtimeLock.version,
      sha256: runtimeLock.sha256,
      platform: runtimeLock.platform
    }
    expect(MENTU_RUNTIME_LOCK).toEqual(expected)
    expect(MENTU_RUNTIME_LOCK_DIGEST).toBe(
      createHash('sha256').update(JSON.stringify(expected)).digest('hex')
    )
  })
})
