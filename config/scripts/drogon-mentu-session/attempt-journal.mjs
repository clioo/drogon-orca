import { closeSync, fsyncSync, openSync, writeSync } from 'node:fs'

export function createAttemptJournal(filePath) {
  const descriptor = openSync(filePath, 'wx', 0o600)
  let closed = false
  const append = (record) => {
    if (closed) {
      throw new Error('Attempt journal is closed.')
    }
    const bytes = Buffer.from(`${JSON.stringify(record)}\n`)
    let offset = 0
    while (offset < bytes.length) {
      const written = writeSync(descriptor, bytes, offset)
      if (written === 0) {
        throw new Error('Attempt journal write did not advance.')
      }
      offset += written
    }
    fsyncSync(descriptor)
  }
  return {
    append,
    close: () => {
      if (!closed) {
        closed = true
        closeSync(descriptor)
      }
    }
  }
}
