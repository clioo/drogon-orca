import { realpath } from 'node:fs/promises'
import type {
  MentuJsonObject,
  MentuRecipeDocument,
  MentuWorkspaceTarget
} from '../../shared/mentu-recipe-contract'
import type {
  MentuExecutionOverrides,
  MentuSelectedProfileSnapshot,
  MentuSessionInputSnapshot
} from '../../shared/mentu-session-approval'
import { loadMentuRecipeFile, resolveSafeMentuRecipePath } from './mentu-recipe-files'
import {
  addMentuSubstitutions,
  asMentuObject,
  mentuStepPolicy,
  mentuStringList,
  profileFromMentuDocument,
  promptSnapshotForMentuStep
} from './mentu-session-input-snapshots'
import { mentuSessionDigest } from './mentu-session-digest'
import { snapshotMentuPiProfile } from './mentu-session-pi-profile'

export { mentuSessionDigest } from './mentu-session-digest'

export type MentuSessionInputResolution = {
  root: MentuRecipeDocument
  nodes: { document: MentuRecipeDocument; path: string; prefix: string }[]
  inputs: MentuSessionInputSnapshot[]
  substitutions: { key: string; digest: string }[]
  policy: {
    backend?: string
    model?: string
    cloud: boolean
    maxParallel?: number
    allowedTools: string[]
    disallowedTools: string[]
    policyDigest: string
  }
  treeDigest: string
  profile?: MentuSelectedProfileSnapshot
  piRequired: boolean
}

export type MentuSessionInputFailure = { message: string; code: string }

export type MentuSessionInputResult =
  | { ok: true; value: MentuSessionInputResolution }
  | { ok: false; failure: MentuSessionInputFailure }

export async function resolveMentuSessionInputs(args: {
  workspace: MentuWorkspaceTarget
  recipePath: string
  overrides: MentuExecutionOverrides
  profile?: MentuSelectedProfileSnapshot
}): Promise<MentuSessionInputResult> {
  const workspaceReal = await realpath(args.workspace.workspacePath).catch(() => null)
  if (!workspaceReal) {
    return {
      ok: false,
      failure: { code: 'workspace-unavailable', message: 'Workspace is unavailable.' }
    }
  }
  const inputs: MentuSessionInputSnapshot[] = []
  const nodes: MentuSessionInputResolution['nodes'] = []
  const substitutions: { key: string; digest: string }[] = []
  const policies: MentuJsonObject[] = []
  const treeEdges: {
    path: string
    prefix: string
    children: {
      label: string
      recipe: string
      dependsOn: string[]
      vars: { key: string; digest: string }[]
    }[]
  }[] = []
  const visited = new Set<string>()
  let bytesRead = 0
  let piRequired = false
  let selectedProfile: MentuSelectedProfileSnapshot | undefined

  const visit = async (
    recipePath: string,
    document: MentuRecipeDocument,
    prefix: string,
    nodeVars?: Record<string, string>
  ): Promise<MentuSessionInputFailure | null> => {
    if (visited.has(recipePath)) {
      return { code: 'recipe-cycle', message: `Nested recipe cycle at ${recipePath}.` }
    }
    if (nodes.length >= 256 || visited.size >= 32) {
      return {
        code: 'recipe-tree-limit',
        message: 'Recipe exceeds the 256-node or 32-level review limit.'
      }
    }
    visited.add(recipePath)
    nodes.push({ document, path: recipePath, prefix })
    const source = document.source ?? JSON.stringify(document.raw)
    bytesRead += Buffer.byteLength(source, 'utf8')
    inputs.push({
      kind: 'recipe',
      path: recipePath,
      digest: mentuSessionDigest(source),
      bytes: Buffer.byteLength(source, 'utf8')
    })
    addMentuSubstitutions(nodeVars, `${prefix}vars.`, substitutions)
    policies.push(document.raw)
    if (!selectedProfile) {
      selectedProfile = profileFromMentuDocument(document, args.profile)
    }
    treeEdges.push({
      path: recipePath,
      prefix,
      children: (document.recipe.recipes ?? []).map((node) => ({
        label: node.label ?? node.recipe,
        recipe: node.recipe,
        dependsOn: [...(node.depends_on ?? [])],
        vars: Object.entries(node.vars ?? {})
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, value]) => ({ key, digest: mentuSessionDigest(value) }))
      }))
    })
    for (const step of document.recipe.steps ?? []) {
      if (step.backend?.toLowerCase() === 'pi' || document.recipe.backend?.toLowerCase() === 'pi') {
        piRequired = true
      }
      const prompt = await promptSnapshotForMentuStep(
        args.workspace.workspacePath,
        recipePath,
        step
      )
      if (!prompt) {
        return {
          code: 'prompt-input-unavailable',
          message: `Prompt input for ${prefix}${step.label} is unavailable or outside the workspace.`
        }
      }
      inputs.push(prompt)
      bytesRead += prompt.bytes
      policies.push(mentuStepPolicy(step))
    }
    if (bytesRead > 16_777_216) {
      return {
        code: 'recipe-input-limit',
        message: 'Recipe inputs exceed the 16 MiB review limit.'
      }
    }
    for (const node of document.recipe.recipes ?? []) {
      const childPath = await resolveSafeMentuRecipePath(args.workspace.workspacePath, node.recipe)
      if (!childPath) {
        return {
          code: 'child-recipe-unavailable',
          message: `Nested recipe reference is outside .mentu/recipes: ${node.recipe}`
        }
      }
      const child = await loadMentuRecipeFile(childPath)
      if (child.status !== 'valid') {
        return {
          code: 'child-recipe-invalid',
          message: `Nested recipe is invalid: ${node.recipe}`
        }
      }
      const failure = await visit(
        childPath,
        child.document,
        `${prefix}${node.label ?? node.recipe}.`,
        node.vars
      )
      if (failure) {
        return failure
      }
      visited.delete(childPath)
    }
    visited.delete(recipePath)
    return null
  }

  const root = await loadMentuRecipeFile(args.recipePath)
  if (root.status !== 'valid') {
    return {
      ok: false,
      failure: { code: 'recipe-invalid', message: 'The selected recipe is invalid.' }
    }
  }
  addMentuSubstitutions(args.overrides.vars, 'request.vars.', substitutions)
  const failure = await visit(args.recipePath, root.document, 'root.')
  if (failure) {
    return { ok: false, failure }
  }
  const recipeCloud = nodes.some((node) => {
    const rawCloud = asMentuObject(node.document.raw.cloud)
    return rawCloud ? rawCloud.enabled !== false : node.document.raw.cloud === true
  })
  if (args.overrides.cloud === false && recipeCloud) {
    return {
      ok: false,
      failure: {
        code: 'cloud-disable-unsupported',
        message: 'The pinned Mentu CLI cannot disable cloud execution for this recipe.'
      }
    }
  }
  try {
    const piProfile = await snapshotMentuPiProfile(nodes, workspaceReal, args.overrides)
    if (piProfile) {
      selectedProfile = piProfile
      piRequired = true
    }
  } catch (error) {
    return {
      ok: false,
      failure: {
        code: 'pi-profile-unavailable',
        message:
          error instanceof Error ? error.message : 'Selected Pi skills could not be reviewed.'
      }
    }
  }
  const backend = args.overrides.backend ?? root.document.recipe.backend
  const model = args.overrides.model ?? root.document.recipe.model
  const allowedTools = [...new Set(policies.flatMap((item) => mentuStringList(item.allowed_tools)))]
  const disallowedTools = [
    ...new Set(policies.flatMap((item) => mentuStringList(item.disallowed_tools)))
  ]
  const policy = {
    ...(backend ? { backend } : {}),
    ...(model ? { model } : {}),
    cloud: args.overrides.cloud ?? recipeCloud,
    ...(args.overrides.maxParallel !== undefined
      ? { maxParallel: args.overrides.maxParallel }
      : root.document.recipe.max_parallel !== undefined
        ? { maxParallel: root.document.recipe.max_parallel }
        : {}),
    allowedTools: allowedTools.sort(),
    disallowedTools: disallowedTools.sort(),
    policyDigest: mentuSessionDigest({ policies, overrides: args.overrides })
  }
  return {
    ok: true,
    value: {
      root: root.document,
      nodes,
      inputs: inputs.sort((left, right) => left.path.localeCompare(right.path)),
      substitutions: substitutions.sort((left, right) => left.key.localeCompare(right.key)),
      policy,
      treeDigest: mentuSessionDigest({ inputs, substitutions, policies, treeEdges }),
      profile: selectedProfile,
      piRequired
    }
  }
}
