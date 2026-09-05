import type {
  MentuRecipeDefinition,
  MentuRecipeNode,
  MentuRecipeStep,
  MentuRunEvidence
} from '../../../../shared/mentu-recipe-contract'

export type MentuStepRunRecord = MentuRunEvidence['run']['value']['steps'][number]

export type RecipeGraphNode = {
  id: string
  label: string
  kind: 'step' | 'recipe'
  dependencies: string[]
  step?: MentuRecipeStep
  recipeNode?: MentuRecipeNode
  depth: number
}

export type RecipeGraph = {
  valid: boolean
  nodes: RecipeGraphNode[]
  cycle: string[] | null
  issues: string[]
}

function recipeNodeLabel(node: MentuRecipeNode): string {
  return node.label?.trim() || node.recipe
}

/** Projects source recipe steps and child recipes directly into a dependency DAG. */
export function buildRecipeGraph(recipe: MentuRecipeDefinition): RecipeGraph {
  const nodes: RecipeGraphNode[] = []
  const labels = new Map<string, string>()
  const issues: string[] = []
  const addLabel = (label: string, id: string): void => {
    if (labels.has(label)) {
      issues.push(`Duplicate dependency label: ${label}`)
      return
    }
    labels.set(label, id)
  }

  for (const step of recipe.steps ?? []) {
    const id = `step:${step.label}`
    addLabel(step.label, id)
    nodes.push({ id, label: step.label, kind: 'step', dependencies: [], step, depth: 0 })
  }
  for (const [index, recipeNode] of (recipe.recipes ?? []).entries()) {
    const label = recipeNodeLabel(recipeNode)
    const id = `recipe:${label}:${index}`
    addLabel(label, id)
    nodes.push({
      id,
      label,
      kind: 'recipe',
      dependencies: [],
      recipeNode,
      depth: 0
    })
  }

  const nodeByLabel = new Map(nodes.map((node) => [node.label, node]))
  for (const node of nodes) {
    const declaredDependencies = node.step?.depends_on ?? node.recipeNode?.depends_on ?? []
    for (const dependency of declaredDependencies) {
      const dependencyNode = nodeByLabel.get(dependency)
      if (!dependencyNode) {
        issues.push(`${node.label}: unknown dependency ${dependency}`)
        continue
      }
      node.dependencies.push(dependencyNode.id)
    }
  }

  const visiting = new Set<string>()
  const visited = new Set<string>()
  let cycle: string[] | null = null
  const visit = (node: RecipeGraphNode): number => {
    if (cycle) {
      return 0
    }
    if (visiting.has(node.id)) {
      cycle = [node.label]
      return 0
    }
    if (visited.has(node.id)) {
      return node.depth
    }
    visiting.add(node.id)
    let depth = 0
    for (const dependencyId of node.dependencies) {
      const dependency = nodes.find((candidate) => candidate.id === dependencyId)
      if (dependency) {
        depth = Math.max(depth, visit(dependency) + 1)
      }
    }
    visiting.delete(node.id)
    visited.add(node.id)
    node.depth = depth
    return depth
  }
  for (const node of nodes) {
    visit(node)
  }

  return {
    valid: issues.length === 0 && cycle === null,
    nodes: cycle ? [] : nodes,
    cycle,
    issues
  }
}

export function recipeReferenceForCatalogEntry(root: string, recipePath: string): string | null {
  const normalizedRoot = root.replaceAll('\\', '/').replace(/\/+$/, '')
  const normalizedPath = recipePath.replaceAll('\\', '/')
  const prefix = `${normalizedRoot}/`
  if (!normalizedPath.startsWith(prefix)) {
    return null
  }
  const reference = normalizedPath.slice(prefix.length)
  return reference.toLowerCase().endsWith('.json') ? reference.slice(0, -5) : reference
}

/** Orders same-label attempt records oldest to newest using the recorded lifetime attempts count, with array position as a tiebreaker. */
function sortAttemptRecords(steps: MentuStepRunRecord[]): MentuStepRunRecord[] {
  return steps
    .map((step, index) => ({ step, index }))
    .sort((a, b) => {
      const diff = a.step.attempts - b.step.attempts
      return diff !== 0 ? diff : a.index - b.index
    })
    .map(({ step }) => step)
}

/** Every recorded attempt for a step label, oldest first. Empty when there is no evidence or no matching records. */
export function stepAttemptRecords(
  evidence: MentuRunEvidence | null,
  label: string
): MentuStepRunRecord[] {
  if (!evidence) {
    return []
  }
  return sortAttemptRecords(evidence.run.value.steps.filter((step) => step.label === label))
}

/** Groups a run's step records by label, preserving first-seen label order; each group's attempts are oldest first. */
export function groupStepAttempts(
  steps: MentuStepRunRecord[]
): { label: string; attempts: MentuStepRunRecord[] }[] {
  const order: string[] = []
  const byLabel = new Map<string, MentuStepRunRecord[]>()
  for (const step of steps) {
    if (!byLabel.has(step.label)) {
      order.push(step.label)
      byLabel.set(step.label, [])
    }
    byLabel.get(step.label)?.push(step)
  }
  return order.map((label) => ({ label, attempts: sortAttemptRecords(byLabel.get(label) ?? []) }))
}

/** The newest recorded attempt for a step label, per actual Mentu attempt ordering — not necessarily the first match. */
export function nodeRunRecord(
  evidence: MentuRunEvidence | null,
  label: string
): MentuStepRunRecord | null {
  const records = stepAttemptRecords(evidence, label)
  return records.at(-1) ?? null
}
