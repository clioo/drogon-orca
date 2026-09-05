import { readFile, readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import {
  parseMentuRecipeJson,
  type MentuRecipeCatalog,
  type MentuRecipeDocument,
  type MentuRecipeLoadResult,
  type MentuRecipeListEntry,
  type MentuRecipeReference,
  type MentuWorkspaceTarget
} from '../../shared/mentu-recipe-contract'
import { resolveMentuHostRoute } from './mentu-host-route'

export const MAX_MENTU_RECIPE_SOURCE_BYTES = 1024 * 1024

function inside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate)
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  )
}

function parseFile(raw: unknown, recipePath: string, source?: string): MentuRecipeLoadResult {
  const parsed = parseMentuRecipeJson(raw)
  if (!parsed.ok) {
    return {
      status: 'invalid',
      path: recipePath,
      issues: parsed.issues,
      ...(parsed.raw ? { raw: parsed.raw } : {})
    }
  }
  const document: MentuRecipeDocument = {
    path: recipePath,
    recipe: parsed.recipe,
    ...(source !== undefined ? { source } : {}),
    raw: parsed.raw,
    unknownFields: parsed.unknownFields
  }
  return { status: 'valid', document }
}

export async function loadMentuRecipeFile(recipePath: string): Promise<MentuRecipeLoadResult> {
  try {
    const info = await stat(recipePath)
    if (info.size > MAX_MENTU_RECIPE_SOURCE_BYTES) {
      return {
        status: 'invalid',
        path: recipePath,
        issues: [{ path: '$', message: 'Recipe source exceeds the 1 MiB safety limit.' }]
      }
    }
    const source = await readFile(recipePath, 'utf8')
    const raw: unknown = JSON.parse(source)
    return parseFile(raw, recipePath, source)
  } catch (error) {
    return {
      status: 'invalid',
      path: recipePath,
      issues: [
        {
          path: '$',
          message: error instanceof Error ? `Invalid JSON: ${error.message}` : 'Invalid JSON.'
        }
      ]
    }
  }
}

export async function resolveSafeMentuRecipePath(
  workspacePath: string,
  reference: string
): Promise<string | null> {
  if (
    !reference ||
    reference.includes('\0') ||
    path.isAbsolute(reference) ||
    path.win32.isAbsolute(reference)
  ) {
    return null
  }
  const root = path.resolve(workspacePath, '.mentu', 'recipes')
  const candidate = path.resolve(
    root,
    reference.toLowerCase().endsWith('.json') ? reference : `${reference}.json`
  )
  if (!inside(root, candidate)) {
    return null
  }
  const workspaceReal = await realpath(workspacePath).catch(() => null)
  const rootReal = await realpath(root).catch(() => null)
  const candidateReal = await realpath(candidate).catch(() => null)
  if (
    !workspaceReal ||
    !rootReal ||
    !inside(workspaceReal, rootReal) ||
    !candidateReal ||
    !inside(rootReal, candidateReal)
  ) {
    return null
  }
  try {
    return (await stat(candidateReal)).isFile() ? candidateReal : null
  } catch {
    return null
  }
}

async function collectRecipeFiles(directory: string, realRoot: string): Promise<string[]> {
  const collected: string[] = []
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const candidate = path.join(directory, entry.name)
    const realCandidate = await realpath(candidate).catch(() => null)
    if (!realCandidate || !inside(realRoot, realCandidate)) {
      continue
    }
    if (entry.isDirectory()) {
      collected.push(...(await collectRecipeFiles(candidate, realRoot)))
      continue
    }
    if (
      (!entry.isFile() && !entry.isSymbolicLink()) ||
      !entry.name.toLowerCase().endsWith('.json')
    ) {
      continue
    }
    const info = await stat(realCandidate).catch(() => null)
    if (info?.isFile()) {
      collected.push(realCandidate)
    }
  }
  return collected
}

export async function discoverMentuRecipes(
  target: MentuWorkspaceTarget
): Promise<MentuRecipeCatalog> {
  const resolved = resolveMentuHostRoute(target)
  const root = path.resolve(target.workspacePath, '.mentu', 'recipes')
  if ('failure' in resolved) {
    return {
      status: 'unavailable',
      owner: resolved.failure.owner,
      root,
      entries: [],
      message: resolved.failure.message
    }
  }
  if (resolved.route.kind === 'ssh' || resolved.route.kind === 'paired-runtime') {
    return {
      status: 'unavailable',
      owner: resolved.route.owner,
      root,
      entries: [],
      message: 'Recipe discovery belongs to the execution host.'
    }
  }
  try {
    await readdir(root, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { status: 'available', owner: resolved.route.owner, root, entries: [] }
    }
    return {
      status: 'unavailable',
      owner: resolved.route.owner,
      root,
      entries: [],
      message: error instanceof Error ? error.message : 'Recipe directory could not be read.'
    }
  }
  const workspaceReal = await realpath(target.workspacePath).catch(() => null)
  const realRoot = await realpath(root).catch(() => null)
  if (!workspaceReal || !realRoot || !inside(workspaceReal, realRoot)) {
    return {
      status: 'unavailable',
      owner: resolved.route.owner,
      root,
      entries: [],
      message: 'Recipe directory is outside the workspace.'
    }
  }
  let recipeFiles: string[]
  try {
    recipeFiles = await collectRecipeFiles(root, realRoot)
  } catch (error) {
    return {
      status: 'unavailable',
      owner: resolved.route.owner,
      root,
      entries: [],
      message: error instanceof Error ? error.message : 'Recipe directory could not be read.'
    }
  }
  const entries: MentuRecipeListEntry[] = []
  for (const recipePath of recipeFiles.sort((left, right) => left.localeCompare(right))) {
    const loaded = await loadMentuRecipeFile(recipePath)
    if (loaded.status === 'valid') {
      entries.push({
        path: recipePath,
        name: loaded.document.recipe.name,
        status: 'valid',
        issues: []
      })
    } else if (loaded.status === 'invalid') {
      entries.push({ path: recipePath, name: null, status: 'invalid', issues: loaded.issues })
    }
  }
  return { status: 'available', owner: resolved.route.owner, root, entries }
}

export async function loadMentuRecipe(
  target: MentuWorkspaceTarget,
  reference: MentuRecipeReference
): Promise<MentuRecipeLoadResult> {
  const resolved = resolveMentuHostRoute(target)
  if ('failure' in resolved) {
    return {
      status: 'unavailable',
      owner: resolved.failure.owner,
      message: resolved.failure.message
    }
  }
  if (resolved.route.kind === 'ssh' || resolved.route.kind === 'paired-runtime') {
    return {
      status: 'unavailable',
      owner: resolved.route.owner,
      message: 'Recipe loading belongs to the execution host.'
    }
  }
  const recipePath = await resolveSafeMentuRecipePath(target.workspacePath, reference.recipe)
  if (!recipePath) {
    return {
      status: 'invalid',
      path: path.resolve(target.workspacePath, '.mentu', 'recipes', reference.recipe),
      issues: [
        {
          path: '$',
          message: `Mentu recipe reference is outside .mentu/recipes: ${reference.recipe}`
        }
      ]
    }
  }
  return loadMentuRecipeFile(recipePath)
}

export async function recipePathForCommand(
  workspacePath: string,
  reference: string
): Promise<string | null> {
  return resolveSafeMentuRecipePath(workspacePath, reference)
}
