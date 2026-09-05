import type { MentuCommandResult } from '../../shared/mentu-recipe-contract'
import type { MentuSessionExecutionRequest } from '../../shared/mentu-session-approval'
import { invalidMentuResult, mentuOwnerFor, unavailableMentuResult } from './mentu-cli-process'

export function mentuSessionOperation(
  request: MentuSessionExecutionRequest
): MentuCommandResult['operation'] {
  return request.intent
}

export function mentuSessionOwner(request: MentuSessionExecutionRequest) {
  return mentuOwnerFor(request.workspace)
}

export function mentuSessionCommandFailure(
  request: MentuSessionExecutionRequest,
  status: 'invalid' | 'unavailable' | 'busy',
  message: string,
  admission?: MentuCommandResult['admission']
): MentuCommandResult {
  const result =
    status === 'unavailable'
      ? unavailableMentuResult(mentuSessionOperation(request), mentuSessionOwner(request), message)
      : invalidMentuResult(mentuSessionOperation(request), mentuSessionOwner(request), message)
  return {
    ...result,
    ...(status === 'busy' ? { status: 'busy' as const } : {}),
    ...(admission ? { admission } : {})
  }
}
