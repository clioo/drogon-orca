import { join } from 'node:path'
import {
  WRITE_THAT_DOWN_CONFIG_RELATIVE_PATH,
  WRITE_THAT_DOWN_DEFAULT_SPEECH_MODEL,
  WRITE_THAT_DOWN_DEFAULT_TRANSCRIPT_ROOT,
  WRITE_THAT_DOWN_MODEL_RELATIVE_ROOT,
  type WriteThatDownAvailability,
  type WriteThatDownModel
} from '../../shared/drogon-meeting-contract'
import {
  directoryHasFile,
  pathStats,
  type BridgeFileSystem,
  type DirectoryEntry
} from './write-that-down-filesystem'

const CONFIG_MAX_BYTES = 256 * 1024
const MODEL_SCAN_MAX_DEPTH = 6
const MODEL_SCAN_MAX_ENTRIES = 4096
const USABLE_WHISPER_WEIGHT_BYTES = 5_000_000

export type ParsedWriteThatDownConfiguration = {
  outputDir: string
  engine: 'default' | 'sherpa' | 'native'
  whisperModel: string
  whisperModelFolder: string | null
  speechModel: string
  configuration: WriteThatDownAvailability['configuration']
  configured: boolean
  invalid: boolean
}

type ModelScanBudget = { entriesLeft: number }

export function expandWriteThatDownPath(value: string, homeDirectory: string): string {
  if (value === '~') {
    return homeDirectory
  }
  if (value.startsWith('~/') || value.startsWith('~\\')) {
    return join(homeDirectory, value.slice(2))
  }
  return value
}

export function writeThatDownConfigPath(homeDirectory: string, override?: string): string {
  return override ?? join(homeDirectory, WRITE_THAT_DOWN_CONFIG_RELATIVE_PATH)
}

export function defaultWriteThatDownAppCandidates(homeDirectory: string): string[] {
  return [
    join('/Applications', 'WriteThatDown.app'),
    join(homeDirectory, 'Applications', 'WriteThatDown.app')
  ]
}

function defaultConfiguration(homeDirectory: string): ParsedWriteThatDownConfiguration {
  return {
    outputDir: expandWriteThatDownPath(WRITE_THAT_DOWN_DEFAULT_TRANSCRIPT_ROOT, homeDirectory),
    engine: 'default',
    whisperModel: 'base',
    whisperModelFolder: null,
    speechModel: WRITE_THAT_DOWN_DEFAULT_SPEECH_MODEL,
    configuration: 'defaults',
    configured: false,
    invalid: false
  }
}

function invalidConfiguration(
  defaults: ParsedWriteThatDownConfiguration
): ParsedWriteThatDownConfiguration {
  return { ...defaults, configuration: 'invalid', configured: true, invalid: true }
}

function applyConfigurationRecord(
  defaults: ParsedWriteThatDownConfiguration,
  record: Record<string, unknown>,
  homeDirectory: string
): void {
  const { outputDir, engine, whisperModel, whisperModelFolder, speechModel } = record
  if (
    (outputDir !== undefined && typeof outputDir !== 'string') ||
    (engine !== undefined && !['default', 'sherpa', 'native'].includes(String(engine))) ||
    (whisperModel !== undefined && typeof whisperModel !== 'string') ||
    (whisperModelFolder !== undefined && typeof whisperModelFolder !== 'string') ||
    (speechModel !== undefined && typeof speechModel !== 'string')
  ) {
    throw new Error('configuration contains an invalid field')
  }
  if (typeof outputDir === 'string' && outputDir.length > 0) {
    defaults.outputDir = expandWriteThatDownPath(outputDir, homeDirectory)
  }
  if (typeof engine === 'string') {
    defaults.engine = engine as ParsedWriteThatDownConfiguration['engine']
  }
  if (typeof whisperModel === 'string' && whisperModel.length > 0) {
    defaults.whisperModel = whisperModel
  }
  if (typeof whisperModelFolder === 'string' && whisperModelFolder.length > 0) {
    defaults.whisperModelFolder = expandWriteThatDownPath(whisperModelFolder, homeDirectory)
  }
  if (typeof speechModel === 'string' && speechModel.length > 0) {
    defaults.speechModel = speechModel
  }
}

function applyEnvironment(
  defaults: ParsedWriteThatDownConfiguration,
  environment: Record<string, string | undefined>,
  homeDirectory: string
): void {
  if (environment.WTD_OUTPUT_DIR) {
    defaults.outputDir = expandWriteThatDownPath(environment.WTD_OUTPUT_DIR, homeDirectory)
  }
  if (environment.WTD_ENGINE && ['default', 'sherpa', 'native'].includes(environment.WTD_ENGINE)) {
    defaults.engine = environment.WTD_ENGINE as ParsedWriteThatDownConfiguration['engine']
  }
  if (environment.WTD_WHISPER_MODEL) {
    defaults.whisperModel = environment.WTD_WHISPER_MODEL
  }
  if (environment.WTD_WHISPER_MODEL_FOLDER) {
    defaults.whisperModelFolder = expandWriteThatDownPath(
      environment.WTD_WHISPER_MODEL_FOLDER,
      homeDirectory
    )
  }
  if (environment.WTD_SPEECH_MODEL) {
    defaults.speechModel = environment.WTD_SPEECH_MODEL
  }
}

export async function readWriteThatDownConfiguration(
  fileSystem: BridgeFileSystem,
  homeDirectory: string,
  configPath: string,
  environment: Record<string, string | undefined>
): Promise<ParsedWriteThatDownConfiguration> {
  const defaults = defaultConfiguration(homeDirectory)
  const configStats = await pathStats(fileSystem, configPath)
  const configPresent = configStats !== null
  if (configStats) {
    if (!configStats.isFile() || configStats.size > CONFIG_MAX_BYTES) {
      return invalidConfiguration(defaults)
    }
    try {
      const parsed = JSON.parse(await fileSystem.readFile(configPath)) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('configuration must be an object')
      }
      applyConfigurationRecord(defaults, parsed as Record<string, unknown>, homeDirectory)
    } catch {
      return invalidConfiguration(defaults)
    }
  }
  applyEnvironment(defaults, environment, homeDirectory)
  defaults.configured =
    configPresent || Object.keys(environment).some((key) => key.startsWith('WTD_'))
  defaults.configuration = defaults.configured ? 'configured' : 'defaults'
  return defaults
}

async function directoryHasUsableWhisperWeights(
  fileSystem: BridgeFileSystem,
  directory: string,
  budget: ModelScanBudget,
  depth = 0
): Promise<boolean> {
  if (depth > MODEL_SCAN_MAX_DEPTH || budget.entriesLeft <= 0) {
    return false
  }
  let entries: DirectoryEntry[]
  try {
    entries = await fileSystem.readdir(directory)
  } catch {
    return false
  }
  let totalBytes = 0
  for (const entry of entries) {
    budget.entriesLeft -= 1
    if (budget.entriesLeft < 0) {
      return false
    }
    const entryPath = join(directory, entry.name)
    if (entry.isFile()) {
      const stats = await pathStats(fileSystem, entryPath)
      if (!stats?.isFile()) {
        continue
      }
      totalBytes += stats.size
      if (entry.name === 'weight.bin' && stats.size < USABLE_WHISPER_WEIGHT_BYTES) {
        try {
          const head = (await fileSystem.readFile(entryPath)).slice(0, 40)
          if (head.startsWith('version https://git-lfs')) {
            return false
          }
        } catch {
          return false
        }
      }
      continue
    }
    if (
      entry.isDirectory() &&
      (await directoryHasUsableWhisperWeights(fileSystem, entryPath, budget, depth + 1))
    ) {
      return true
    }
  }
  return totalBytes > USABLE_WHISPER_WEIGHT_BYTES
}

export async function inspectWriteThatDownModel(
  fileSystem: BridgeFileSystem,
  configuration: ParsedWriteThatDownConfiguration,
  homeDirectory: string
): Promise<WriteThatDownModel> {
  if (configuration.engine === 'native') {
    return {
      state: 'not-required',
      engine: 'native',
      modelId: null,
      location: null,
      detail: 'not-required'
    }
  }
  if (configuration.engine === 'sherpa') {
    return inspectSherpaModel(fileSystem, configuration, homeDirectory)
  }
  const location =
    configuration.whisperModelFolder ??
    join(
      homeDirectory,
      'Documents/huggingface/models/argmaxinc/whisperkit-coreml',
      configuration.whisperModel
    )
  const available =
    (await pathStats(fileSystem, location))?.isDirectory() === true
      ? await directoryHasUsableWhisperWeights(fileSystem, location, {
          entriesLeft: MODEL_SCAN_MAX_ENTRIES
        })
      : false
  return {
    state: available ? 'available' : 'unavailable',
    engine: 'default',
    modelId: configuration.whisperModel,
    location,
    detail: available ? 'ready' : 'not-downloaded'
  }
}

async function inspectSherpaModel(
  fileSystem: BridgeFileSystem,
  configuration: ParsedWriteThatDownConfiguration,
  homeDirectory: string
): Promise<WriteThatDownModel> {
  if (!/^[A-Za-z0-9._-]+$/.test(configuration.speechModel)) {
    return {
      state: 'unknown',
      engine: 'sherpa',
      modelId: configuration.speechModel,
      location: null,
      detail: 'unknown'
    }
  }
  const location = join(
    homeDirectory,
    WRITE_THAT_DOWN_MODEL_RELATIVE_ROOT,
    configuration.speechModel
  )
  const expectedFiles =
    configuration.speechModel === WRITE_THAT_DOWN_DEFAULT_SPEECH_MODEL
      ? {
          'encoder.int8.onnx': 652_184_281,
          'decoder.int8.onnx': 11_845_275,
          'joiner.int8.onnx': 6_355_277,
          'tokens.txt': 93_939
        }
      : null
  if (!expectedFiles) {
    return {
      state: 'unknown',
      engine: 'sherpa',
      modelId: configuration.speechModel,
      location,
      detail: 'unknown'
    }
  }
  const available = (
    await Promise.all(
      Object.entries(expectedFiles).map(([fileName, expectedSize]) =>
        directoryHasFile(fileSystem, location, fileName, expectedSize)
      )
    )
  ).every(Boolean)
  return {
    state: available ? 'available' : 'unavailable',
    engine: 'sherpa',
    modelId: configuration.speechModel,
    location,
    detail: available ? 'ready' : 'missing-files'
  }
}
