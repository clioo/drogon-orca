import { realpath } from 'node:fs/promises'
import type { MentuEffectiveStepRoute } from '../../shared/mentu-session-approval'
import type { MentuSessionInputResolution } from './mentu-session-inputs'
import { mentuAdapterRoute } from './mentu-session-provider-route'

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function parseMentuPlanRoutes(output: string, inputs: MentuSessionInputResolution) {
  const raw: unknown = JSON.parse(output)
  const steps: MentuEffectiveStepRoute[] = []
  const visit = async (plan: unknown, prefix: string): Promise<string> => {
    const node = inputs.nodes.find((item) => item.prefix === prefix)
    if (
      !node ||
      !object(plan) ||
      plan.version !== 1 ||
      typeof plan.digest !== 'string' ||
      typeof plan.source !== 'string' ||
      !Array.isArray(plan.steps) ||
      !Array.isArray(plan.children)
    ) {
      throw new Error('Mentu returned an incomplete execution plan.')
    }
    if ((await realpath(plan.source)) !== node.path) {
      throw new Error('Mentu plan source changed during review.')
    }
    const recipe = node.document.recipe
    if (
      plan.steps.length !== (recipe.steps?.length ?? 0) ||
      plan.children.length !== (recipe.recipes?.length ?? 0)
    ) {
      throw new Error('Mentu plan does not match the reviewed recipe tree.')
    }
    for (const [index, item] of plan.steps.entries()) {
      if (
        !object(item) ||
        item.label !== recipe.steps?.[index]?.label ||
        typeof item.backend !== 'string'
      ) {
        throw new Error('Mentu returned an invalid effective step.')
      }
      const route = mentuAdapterRoute(item.backend, recipe.providers)
      steps.push({
        label: `${prefix.slice(5)}${String(item.label)}`,
        backend: item.backend,
        adapter: route.adapter,
        ...(route.provider ? { provider: route.provider } : {}),
        ...(typeof item.model === 'string' ? { model: item.model } : {})
      })
    }
    for (const [index, child] of plan.children.entries()) {
      const definition = recipe.recipes![index]!
      await visit(child, `${prefix}${definition.label ?? definition.recipe}.`)
    }
    return plan.digest
  }
  return { digest: await visit(raw, 'root.'), steps }
}
