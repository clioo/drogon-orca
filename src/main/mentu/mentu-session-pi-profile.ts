import os from 'node:os'
import path from 'node:path'
import type {
  MentuExecutionOverrides,
  MentuSelectedProfileSnapshot
} from '../../shared/mentu-session-approval'
import type { MentuSessionInputResolution } from './mentu-session-inputs'
import { mentuSessionDigest } from './mentu-session-digest'
import { mentuAdapterRoute } from './mentu-session-provider-route'
import { snapshotMentuSkill } from './mentu-session-skill-snapshot'

export async function snapshotMentuPiProfile(
  nodes: MentuSessionInputResolution['nodes'],
  workspacePath: string,
  overrides: MentuExecutionOverrides
): Promise<MentuSelectedProfileSnapshot | undefined> {
  const routes: Record<string, unknown>[] = []
  const skills: MentuSelectedProfileSnapshot['skills'] = []
  for (const node of nodes) {
    const recipe = node.document.recipe
    for (const step of recipe.steps ?? []) {
      const backend = step.backend ?? overrides.backend ?? recipe.backend
      if (!backend) {
        continue
      }
      const route = mentuAdapterRoute(backend, recipe.providers)
      if (route.adapter !== 'pi' || !route.config) {
        continue
      }
      const model = step.model ?? overrides.model ?? recipe.model ?? route.config.model
      const selected = route.config.skills ?? []
      if (!Array.isArray(selected) || selected.some((value) => typeof value !== 'string')) {
        throw new Error('Pi provider skills must be explicit paths.')
      }
      const directory = path.resolve(workspacePath, step.dir ?? '.')
      for (const value of selected as string[]) {
        const selectedPath =
          value === '~'
            ? os.homedir()
            : value.startsWith('~/')
              ? path.join(os.homedir(), value.slice(2))
              : path.resolve(directory, value)
        skills.push(await snapshotMentuSkill(selectedPath))
      }
      routes.push({
        label: `${node.prefix}${step.label}`,
        backend,
        model,
        providerDigest: mentuSessionDigest(route.config),
        directory,
        allowedTools: step.allowed_tools ?? ['read', 'bash', 'edit', 'write'],
        disallowedTools: step.disallowed_tools ?? [],
        maxOutputTokens: step.max_output_tokens ?? 16_384
      })
    }
  }
  if (!routes.length) {
    return undefined
  }
  return {
    label: 'Recipe-selected Pi profile',
    skills,
    digest: mentuSessionDigest({
      routes,
      skills,
      discovery: false,
      retry: false,
      compaction: false,
      thinking: 'off'
    })
  }
}
