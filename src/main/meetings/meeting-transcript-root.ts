import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { writeFileAtomically } from '../codex-accounts/fs-utils'

export function readMeetingTranscriptRoot(configFile: string): string | null {
  try {
    const config = JSON.parse(readFileSync(configFile, 'utf8')) as { transcriptRoot?: unknown }
    return typeof config.transcriptRoot === 'string' && isAbsolute(config.transcriptRoot)
      ? config.transcriptRoot
      : null
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw new Error('Could not read the Drogon meeting folder setting.', { cause: error })
  }
}

export function saveMeetingTranscriptRoot(configFile: string, transcriptRoot: string): void {
  if (!isAbsolute(transcriptRoot)) {
    throw new Error('Choose an absolute transcript folder.')
  }
  writeFileAtomically(configFile, `${JSON.stringify({ transcriptRoot }, null, 2)}\n`)
}
