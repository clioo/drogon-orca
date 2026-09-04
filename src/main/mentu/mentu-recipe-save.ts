import { stat } from 'node:fs/promises'
import path from 'node:path'
import {
  parseMentuRecipeJson,
  serializeMentuRecipeDocument,
  type MentuJsonObject,
  type MentuRecipeDocument,
  type MentuRecipeSaveRequest,
  type MentuRecipeSaveResult,
  type MentuWorkspaceTarget
} from '../../shared/mentu-recipe-contract'
import { writeFileAtomicallyIfUnchanged } from '../codex-accounts/fs-utils'
import { resolveMentuHostRoute } from './mentu-host-route'
import {
  loadMentuRecipeFile,
  MAX_MENTU_RECIPE_SOURCE_BYTES,
  resolveSafeMentuRecipePath
} from './mentu-recipe-files'

function isJsonObject(value: unknown): value is MentuJsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isRecipeDocument(value: unknown): value is MentuRecipeDocument {
  if (!isJsonObject(value)) {
    return false
  }
  return typeof value.path === 'string' && isJsonObject(value.recipe) && isJsonObject(value.raw)
}

export async function saveMentuRecipe(
  target: MentuWorkspaceTarget,
  request: MentuRecipeSaveRequest
): Promise<MentuRecipeSaveResult> {
  if (
    typeof request.recipe !== 'string' ||
    typeof request.expectedSource !== 'string' ||
    !isRecipeDocument(request.document)
  ) {
    return {
      status: 'invalid',
      path: path.resolve(target.workspacePath, '.mentu', 'recipes'),
      issues: [{ path: '$', message: 'Malformed Mentu recipe save request.' }]
    }
  }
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
      message: 'Recipe saving belongs to the execution host.'
    }
  }
  if (Buffer.byteLength(request.expectedSource, 'utf8') > MAX_MENTU_RECIPE_SOURCE_BYTES) {
    return {
      status: 'invalid',
      path: request.document.path,
      issues: [{ path: '$', message: 'Expected recipe source exceeds the 1 MiB safety limit.' }]
    }
  }
  const recipePath = await resolveSafeMentuRecipePath(target.workspacePath, request.recipe)
  if (!recipePath) {
    return {
      status: 'invalid',
      path: path.resolve(target.workspacePath, '.mentu', 'recipes', request.recipe),
      issues: [
        {
          path: '$',
          message: `Mentu recipe reference is outside .mentu/recipes: ${request.recipe}`
        }
      ]
    }
  }
  if (path.resolve(request.document.path) !== recipePath) {
    return {
      status: 'invalid',
      path: recipePath,
      issues: [{ path: '$.path', message: 'Recipe document path does not match the save target.' }]
    }
  }
  let serialized: MentuJsonObject
  try {
    serialized = serializeMentuRecipeDocument(request.document)
  } catch {
    return {
      status: 'invalid',
      path: recipePath,
      issues: [{ path: '$.document', message: 'Recipe document is not serializable JSON.' }]
    }
  }
  const parsed = parseMentuRecipeJson(serialized)
  if (!parsed.ok) {
    return { status: 'invalid', path: recipePath, issues: parsed.issues, raw: parsed.raw }
  }
  const nextSource = `${JSON.stringify(serialized, null, 2)}\n`
  if (Buffer.byteLength(nextSource, 'utf8') > MAX_MENTU_RECIPE_SOURCE_BYTES) {
    return {
      status: 'invalid',
      path: recipePath,
      issues: [{ path: '$', message: 'Updated recipe source exceeds the 1 MiB safety limit.' }],
      raw: serialized
    }
  }
  try {
    const mode = (await stat(recipePath)).mode & 0o777
    const saved = writeFileAtomicallyIfUnchanged(recipePath, request.expectedSource, nextSource, {
      mode
    })
    if (!saved) {
      return {
        status: 'conflict',
        path: recipePath,
        message: 'The recipe changed on disk. Reload it before saving your edits.'
      }
    }
    const loaded = await loadMentuRecipeFile(recipePath)
    return loaded.status === 'valid' ? { status: 'saved', document: loaded.document } : loaded
  } catch (error) {
    return {
      status: 'unavailable',
      owner: resolved.route.owner,
      message: error instanceof Error ? error.message : 'Recipe could not be saved.'
    }
  }
}
