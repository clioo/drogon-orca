import { ipcMain } from 'electron'
import { mentuRuntime } from '../mentu/mentu-runtime'
import { isTrustedUIRenderer } from './ui'
import type {
  MentuCheckRequest,
  MentuDoctorRequest,
  MentuRecipeReference,
  MentuRecipeSaveRequest,
  MentuResumeRequest,
  MentuRetryStepRequest,
  MentuRunRequest,
  MentuWorkspaceTarget
} from '../../shared/mentu-recipe-contract'
import type { MentuSessionExecutionRequest } from '../../shared/mentu-session-approval'

function handleMentuIpc<Args extends unknown[], Result>(
  channel: string,
  listener: (...args: Args) => Result
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedUIRenderer(event.sender)) {
      throw new Error('Unauthorized Mentu IPC sender')
    }
    return listener(...(args as Args))
  })
}

export function registerMentuHandlers(): void {
  const channels = [
    'mentu:capability',
    'mentu:listRecipes',
    'mentu:loadRecipe',
    'mentu:saveRecipe',
    'mentu:check',
    'mentu:doctor',
    'mentu:run',
    'mentu:resume',
    'mentu:retryStep',
    'mentu:readRun',
    'mentu:sessionReview',
    'mentu:sessionApprove',
    'mentu:sessionExecute',
    'mentu:sessionCancel'
  ] as const
  for (const channel of channels) {
    ipcMain.removeHandler(channel)
  }

  handleMentuIpc('mentu:capability', (target?: MentuWorkspaceTarget) =>
    mentuRuntime.detectCapability(target)
  )
  handleMentuIpc('mentu:listRecipes', (target: MentuWorkspaceTarget) =>
    mentuRuntime.discoverRecipes(target)
  )
  handleMentuIpc('mentu:loadRecipe', (args: MentuRecipeReference) =>
    mentuRuntime.loadRecipe(args.workspace, args.recipe)
  )
  handleMentuIpc('mentu:saveRecipe', (args: MentuRecipeSaveRequest) =>
    mentuRuntime.saveRecipe(args)
  )
  handleMentuIpc('mentu:check', (args: MentuCheckRequest) => mentuRuntime.check(args))
  handleMentuIpc('mentu:doctor', (args: MentuDoctorRequest) => mentuRuntime.doctor(args))
  handleMentuIpc('mentu:run', (args: MentuRunRequest) => mentuRuntime.run(args))
  handleMentuIpc('mentu:resume', (args: MentuResumeRequest) => mentuRuntime.resume(args))
  handleMentuIpc('mentu:retryStep', (args: MentuRetryStepRequest) => mentuRuntime.retryStep(args))
  handleMentuIpc('mentu:readRun', (args: MentuResumeRequest) => mentuRuntime.readRun(args))
  handleMentuIpc('mentu:sessionReview', (args: MentuSessionExecutionRequest) =>
    mentuRuntime.reviewSession(args)
  )
  handleMentuIpc('mentu:sessionApprove', (reviewId: string) =>
    mentuRuntime.approveSession(reviewId)
  )
  handleMentuIpc('mentu:sessionExecute', (approvalId: string) =>
    mentuRuntime.executeSession(approvalId)
  )
  handleMentuIpc('mentu:sessionCancel', (approvalId: string) =>
    mentuRuntime.cancelSession(approvalId)
  )
}
