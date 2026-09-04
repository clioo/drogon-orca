import { basename, join } from 'node:path'
import {
  createWriteThatDownTranscriptId,
  isWriteThatDownDateFolderName,
  parseWriteThatDownTranscriptFilename,
  parseWriteThatDownTranscriptMarkdown,
  type WriteThatDownTranscript,
  type WriteThatDownTranscriptFilename
} from '../../shared/drogon-meeting-contract'
import { pathStats, type BridgeFileSystem, type DirectoryEntry } from './write-that-down-filesystem'

const TRANSCRIPT_PREVIEW_CHARACTERS = 4000

function fallbackTranscriptTitle(fileName: string): string {
  return basename(fileName, '.md').replace(/^\d{2}-\d{2}_/, '') || 'Untitled meeting'
}

function failedTranscript(
  folderPath: string,
  dateFolder: string,
  fileName: string,
  filename: WriteThatDownTranscriptFilename,
  reason: WriteThatDownTranscript['failureReason'],
  preview = ''
): WriteThatDownTranscript {
  const filePath = join(folderPath, fileName)
  return {
    id: createWriteThatDownTranscriptId(filePath),
    title: fallbackTranscriptTitle(fileName),
    fileName,
    filePath,
    folderPath,
    dateFolder,
    durationMinutes: filename.durationMinutes,
    status: 'failed',
    preview,
    ...(reason ? { failureReason: reason } : {})
  }
}

async function readTranscript(
  fileSystem: BridgeFileSystem,
  folderPath: string,
  dateFolder: string,
  entry: DirectoryEntry,
  maxTranscriptBytes: number
): Promise<WriteThatDownTranscript | null> {
  if (!entry.isFile()) {
    return null
  }
  const filename = parseWriteThatDownTranscriptFilename(entry.name)
  if (!filename) {
    return null
  }
  const filePath = join(folderPath, entry.name)
  const stats = await pathStats(fileSystem, filePath)
  if (!stats?.isFile()) {
    return null
  }
  if (stats.size > maxTranscriptBytes) {
    return failedTranscript(folderPath, dateFolder, entry.name, filename, 'oversized-transcript')
  }
  let content: string
  try {
    content = await fileSystem.readFile(filePath)
  } catch {
    return failedTranscript(folderPath, dateFolder, entry.name, filename, 'unreadable-transcript')
  }
  const parsed = parseWriteThatDownTranscriptMarkdown(content, dateFolder, filename)
  if (!parsed) {
    return failedTranscript(
      folderPath,
      dateFolder,
      entry.name,
      filename,
      'malformed-transcript',
      content.slice(0, TRANSCRIPT_PREVIEW_CHARACTERS)
    )
  }
  return {
    id: createWriteThatDownTranscriptId(filePath),
    title: parsed.title,
    fileName: entry.name,
    filePath,
    folderPath,
    dateFolder,
    durationMinutes: parsed.durationMinutes,
    status: parsed.durationMinutes === null ? 'recording' : 'saved',
    preview: content.slice(0, TRANSCRIPT_PREVIEW_CHARACTERS)
  }
}

async function readDateFolder(
  fileSystem: BridgeFileSystem,
  root: string,
  dateEntry: DirectoryEntry,
  maxTranscriptBytes: number
): Promise<WriteThatDownTranscript[]> {
  if (!dateEntry.isDirectory() || !isWriteThatDownDateFolderName(dateEntry.name)) {
    return []
  }
  const folderPath = join(root, dateEntry.name)
  let transcriptEntries: DirectoryEntry[]
  try {
    transcriptEntries = await fileSystem.readdir(folderPath)
  } catch {
    return []
  }
  const transcripts: WriteThatDownTranscript[] = []
  for (const entry of transcriptEntries) {
    const transcript = await readTranscript(
      fileSystem,
      folderPath,
      dateEntry.name,
      entry,
      maxTranscriptBytes
    )
    if (transcript) {
      transcripts.push(transcript)
    }
  }
  return transcripts
}

export async function discoverWriteThatDownTranscripts(
  fileSystem: BridgeFileSystem,
  root: string,
  maxTranscriptBytes: number
): Promise<WriteThatDownTranscript[]> {
  let dateEntries: DirectoryEntry[]
  try {
    dateEntries = await fileSystem.readdir(root)
  } catch {
    return []
  }
  const meetings: WriteThatDownTranscript[] = []
  for (const entry of dateEntries) {
    meetings.push(...(await readDateFolder(fileSystem, root, entry, maxTranscriptBytes)))
  }
  return meetings.sort((left, right) => right.filePath.localeCompare(left.filePath))
}
