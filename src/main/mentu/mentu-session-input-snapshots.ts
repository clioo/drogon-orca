import { readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import type {
  MentuJsonObject,
  MentuRecipeDocument,
  MentuRecipeStep
} from '../../shared/mentu-recipe-contract'
import type {
  MentuSelectedProfileSnapshot,
  MentuSelectedSkillSnapshot,
  MentuSessionInputSnapshot
} from '../../shared/mentu-session-approval'
import { mentuSessionDigest } from './mentu-session-digest'

export function insideMentuWorkspace(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate)
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  )
}

export function asMentuObject(value: unknown): MentuJsonObject | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as MentuJsonObject)
    : null
}

export function mentuStringList(value: unknown): string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
    ? [...(value as string[])]
    : []
}

export function profileFromMentuDocument(
  document: MentuRecipeDocument,
  explicit: MentuSelectedProfileSnapshot | undefined
): MentuSelectedProfileSnapshot | undefined {
  if (explicit) {
    return explicit
  }
  const rawProfile = document.raw.profile
  const rawSkills = document.raw.skills
  if (rawProfile === undefined && rawSkills === undefined) {
    return undefined
  }
  const skills: MentuSelectedSkillSnapshot[] = Array.isArray(rawSkills)
    ? rawSkills.map((skill, index) => ({
        label:
          typeof skill === 'string'
            ? skill
            : asMentuObject(skill)?.name && typeof asMentuObject(skill)?.name === 'string'
              ? (asMentuObject(skill)?.name as string)
              : `skill-${index + 1}`,
        digest: mentuSessionDigest(skill),
        source: 'recipe' as const
      }))
    : []
  return {
    label: typeof rawProfile === 'string' ? rawProfile : 'Recipe-selected profile',
    digest: mentuSessionDigest(rawProfile ?? null),
    skills
  }
}

export function mentuStepPolicy(step: MentuRecipeStep): MentuJsonObject {
  return {
    label: step.label,
    ...(step.backend ? { backend: step.backend } : {}),
    ...(step.model ? { model: step.model } : {}),
    ...(step.allowed_tools ? { allowed_tools: step.allowed_tools } : {}),
    ...(step.disallowed_tools ? { disallowed_tools: step.disallowed_tools } : {}),
    ...(step.timeout !== undefined ? { timeout: step.timeout } : {}),
    ...(step.max_retries !== undefined ? { max_retries: step.max_retries } : {}),
    ...(step.max_output_tokens !== undefined ? { max_output_tokens: step.max_output_tokens } : {})
  }
}

async function mentuFileSnapshot(
  filePath: string,
  kind: MentuSessionInputSnapshot['kind']
): Promise<MentuSessionInputSnapshot | null> {
  const canonical = await realpath(filePath).catch(() => null)
  const info = canonical ? await stat(canonical).catch(() => null) : null
  if (!canonical || !info?.isFile() || info.size > 4_194_304) {
    return null
  }
  const bytes = await readFile(canonical).catch(() => null)
  if (!bytes || bytes.byteLength > 4_194_304) {
    return null
  }
  return {
    kind,
    path: canonical,
    digest: mentuSessionDigest(bytes.toString('base64')),
    bytes: bytes.byteLength
  }
}

export async function promptSnapshotForMentuStep(
  workspacePath: string,
  recipePath: string,
  step: MentuRecipeStep
): Promise<MentuSessionInputSnapshot | null> {
  if (step.prompt !== undefined) {
    return {
      kind: 'prompt-file',
      path: `${recipePath}#prompt:${step.label}`,
      digest: mentuSessionDigest(step.prompt),
      bytes: Buffer.byteLength(step.prompt, 'utf8')
    }
  }
  if (
    !step.prompt_file ||
    path.isAbsolute(step.prompt_file) ||
    path.win32.isAbsolute(step.prompt_file) ||
    step.prompt_file.includes('\0') ||
    step.prompt_file.startsWith('~')
  ) {
    return null
  }
  const roots = [
    path.join(workspacePath, '.mentu', 'prompts'),
    path.join(os.homedir(), '.mentu', 'prompts')
  ]
  for (const root of roots) {
    const canonicalRoot = await realpath(root).catch(() => null)
    if (!canonicalRoot) {
      continue
    }
    const candidate = path.resolve(root, step.prompt_file)
    const canonical = await realpath(candidate).catch(() => null)
    if (!canonical || !insideMentuWorkspace(canonicalRoot, canonical)) {
      continue
    }
    const snapshot = await mentuFileSnapshot(candidate, 'prompt-file')
    if (snapshot && insideMentuWorkspace(canonicalRoot, snapshot.path)) {
      return snapshot
    }
  }
  return null
}

export function addMentuSubstitutions(
  values: Record<string, string> | undefined,
  prefix: string,
  destination: { key: string; digest: string }[]
): void {
  for (const [key, value] of Object.entries(values ?? {}).sort(([left], [right]) =>
    left.localeCompare(right)
  )) {
    destination.push({ key: `${prefix}${key}`, digest: mentuSessionDigest(value) })
  }
}
