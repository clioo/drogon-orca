import type {
  MentuCommandResult,
  MentuRunEvidence,
  MentuRunReadResult
} from '../../../../shared/mentu-recipe-contract'

export function getMentuApi(): typeof window.api.mentu | null {
  return typeof window !== 'undefined' && window.api?.mentu ? window.api.mentu : null
}

export function isRunEvidence(
  value: MentuRunReadResult | MentuCommandResult
): value is MentuRunEvidence {
  return (
    'run' in value && typeof value.run === 'object' && value.run !== null && 'evidence' in value
  )
}
